-- The vessel form and its files are committed together. Files never change at
-- an existing path, so saved towing plans can always reopen the original view.
create table private.vessel_gear (
  company_id bigint not null,
  vessel_id bigint primary key,
  form jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid not null,
  foreign key (vessel_id, company_id) references public.vessels(id, company_id) on delete cascade
);
create table private.vessel_gear_files (
  company_id bigint not null,
  vessel_id bigint not null,
  path text primary key,
  content bytea not null check (octet_length(content) between 9 and 10485760),
  created_at timestamptz not null default now(),
  created_by uuid not null,
  foreign key (vessel_id, company_id) references public.vessels(id, company_id) on delete cascade
);
create index vessel_gear_files_vessel_idx on private.vessel_gear_files (vessel_id, company_id);

-- Follow the same invoker vessel RLS as the existing capacity plans. No
-- authenticated role can modify the private tables outside the save RPC.
alter table private.vessel_gear enable row level security;
alter table private.vessel_gear_files enable row level security;
revoke all on private.vessel_gear, private.vessel_gear_files from public, anon, authenticated, service_role;
grant select on private.vessel_gear, private.vessel_gear_files to authenticated;
create policy vessel_gear_read on private.vessel_gear
for select to authenticated using (
  company_id = (select public.current_planning_company_id()) and exists (
    select 1 from public.vessels v where v.id = vessel_gear.vessel_id
      and v.company_id = vessel_gear.company_id and v.asset_kind = 'vessel'
  )
);
create policy vessel_gear_files_read on private.vessel_gear_files
for select to authenticated using (
  company_id = (select public.current_planning_company_id()) and exists (
    select 1 from public.vessels v where v.id = vessel_gear_files.vessel_id
      and v.company_id = vessel_gear_files.company_id and v.asset_kind = 'vessel'
  )
);

create function public.get_vessel_gear(p_vessel_id bigint)
returns jsonb language sql stable security invoker set search_path = ''
as $$
  select coalesce(g.form, '{"revision":0,"entries":[],"davit":""}'::jsonb)
  from public.vessels v
  left join private.vessel_gear g on g.vessel_id = v.id and g.company_id = v.company_id
  where v.id = p_vessel_id and v.asset_kind = 'vessel' and v.company_id = public.current_planning_company_id();
$$;

create function public.read_vessel_gear_file(p_vessel_id bigint, p_path text)
returns text language sql stable security invoker set search_path = ''
as $$
  select translate(encode(f.content, 'base64'), E'\r\n', '')
  from private.vessel_gear_files f where f.vessel_id = p_vessel_id and f.path = p_path;
$$;

create function private.valid_vessel_gear(p_form jsonb)
returns boolean language plpgsql immutable set search_path = ''
as $$
declare
  entry jsonb;
  ids text[] := '{}';
  singletons text[] := '{}';
begin
  if jsonb_typeof(p_form) is distinct from 'object' or octet_length(p_form::text) > 65536
    or p_form - array['revision','davit','entries','profilePath','planPath','loadChartPath'] <> '{}'::jsonb
    or jsonb_typeof(p_form->'revision') is distinct from 'number'
    or jsonb_typeof(p_form->'davit') is distinct from 'string' or length(p_form->>'davit') > 1000
    or jsonb_typeof(p_form->'entries') is distinct from 'array' then
    return false;
  end if;
  for entry in select value from jsonb_array_elements(p_form->'entries') loop
    if jsonb_typeof(entry) is distinct from 'object'
      or entry - array['id','kind','brand','model','swlTonnes'] <> '{}'::jsonb
      or not entry ?& array['id','kind','brand','model','swlTonnes']
      or jsonb_typeof(entry->'id') is distinct from 'string'
      or entry->>'id' !~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
      or entry->>'id' = any(ids)
      or jsonb_typeof(entry->'kind') is distinct from 'string'
      or entry->>'kind' not in ('winch','capstan','crane') or entry->>'kind' = any(singletons)
      or jsonb_typeof(entry->'brand') is distinct from 'string' or length(entry->>'brand') > 250
      or jsonb_typeof(entry->'model') is distinct from 'string' or length(entry->>'model') > 250
      or jsonb_typeof(entry->'swlTonnes') not in ('null','number')
      or (entry->>'swlTonnes')::numeric <= 0 then
      return false;
    end if;
    ids := array_append(ids, entry->>'id');
    if entry->>'kind' <> 'winch' then
      singletons := array_append(singletons, entry->>'kind');
    end if;
  end loop;
  return true;
end;
$$;
revoke all on function private.valid_vessel_gear(jsonb) from public, anon, authenticated, service_role;

create function private.save_vessel_gear(p_vessel_id bigint, p_form jsonb, p_files jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  company bigint := public.current_planning_company_id();
  previous jsonb;
  next_form jsonb;
  crane_id text;
  previous_crane_id text;
  previous_revision integer;
  slot text;
  attachment bytea;
  suffix text;
  new_path text;
  max_bytes integer;
begin
  if auth.uid() is null or company is null or public.has_company_role(company, array['admin']) is not true
    or public.planning_user_can('manage_vessels', company, p_vessel_id) is not true then
    raise exception using errcode = '42501', message = 'VESSEL_GEAR_PERMISSION_DENIED';
  end if;
  -- Serialize first-save as well as subsequent compare-and-swap updates.
  perform 1 from public.vessels v
    where v.id = p_vessel_id and v.company_id = company and v.asset_kind = 'vessel' for update;
  if not found then
    raise exception using errcode = '42501', message = 'VESSEL_GEAR_PERMISSION_DENIED';
  end if;
  if private.valid_vessel_gear(p_form) is not true or jsonb_typeof(p_files) is distinct from 'object'
    or p_files - array['profile','plan','loadChart'] <> '{}'::jsonb then
    raise exception using errcode = '22023', message = 'VESSEL_GEAR_INVALID';
  end if;
  select g.form into previous from private.vessel_gear g where g.vessel_id = p_vessel_id and g.company_id = company;
  previous_revision := coalesce((previous->>'revision')::integer, 0);
  if p_form->'revision' <> to_jsonb(previous_revision) then
    raise exception using errcode = 'PT409', message = 'VESSEL_GEAR_CONFLICT';
  end if;

  next_form := p_form || jsonb_build_object('revision', previous_revision + 1);
  if p_files ? 'loadChart' or p_form ? 'loadChartPath' then
    select value->>'id' into crane_id from jsonb_array_elements(p_form->'entries') where value->>'kind' = 'crane';
    select value->>'id' into previous_crane_id from jsonb_array_elements(previous->'entries') where value->>'kind' = 'crane';
    if crane_id is null or (not p_files ? 'loadChart' and crane_id is distinct from previous_crane_id) then
      raise exception using errcode = '22023', message = 'VESSEL_GEAR_FILE_INVALID';
    end if;
  end if;
  foreach slot in array array['profile','plan','loadChart'] loop
    if p_files ? slot then
      max_bytes := case when slot = 'loadChart' then 10485760 else 5242880 end;
      if jsonb_typeof(p_files->slot) is distinct from 'string'
        or length(p_files->>slot) > ((max_bytes + 2) / 3) * 4 then
        raise exception using errcode = '22023', message = 'VESSEL_GEAR_FILE_INVALID';
      end if;
      attachment := decode(p_files->>slot, 'base64');
      suffix := case
        when slot = 'loadChart' and substr(attachment, 1, 5) = decode('255044462d', 'hex') then '.pdf'
        when slot <> 'loadChart' and substr(attachment, 1, 8) = decode('89504e470d0a1a0a', 'hex') then '.png'
        when slot <> 'loadChart' and substr(attachment, 1, 3) = decode('ffd8ff', 'hex') then '.jpg'
      end;
      if suffix is null or octet_length(attachment) not between 9 and max_bytes then
        raise exception using errcode = '22023', message = 'VESSEL_GEAR_FILE_INVALID';
      end if;
      new_path := p_vessel_id || '/' || gen_random_uuid() || suffix;
      insert into private.vessel_gear_files(company_id, vessel_id, path, content, created_by)
        values (company, p_vessel_id, new_path, attachment, auth.uid());
      next_form := next_form || jsonb_build_object(slot || 'Path', new_path);
    elsif p_form ? (slot || 'Path') and p_form->(slot || 'Path') is distinct from previous->(slot || 'Path') then
      -- A client can retain or clear a reference, never inject or swap one.
      raise exception using errcode = '22023', message = 'VESSEL_GEAR_FILE_INVALID';
    end if;
  end loop;
  insert into private.vessel_gear(company_id, vessel_id, form, updated_by)
    values (company, p_vessel_id, next_form, auth.uid())
    on conflict (vessel_id) do update set form = excluded.form, updated_at = now(), updated_by = excluded.updated_by;
  return next_form;
end;
$$;
create function public.save_vessel_gear(p_vessel_id bigint, p_form jsonb, p_files jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.save_vessel_gear(p_vessel_id, p_form, p_files) $$;

revoke all on function
  private.save_vessel_gear(bigint, jsonb, jsonb), public.save_vessel_gear(bigint, jsonb, jsonb),
  public.read_vessel_gear_file(bigint, text), public.get_vessel_gear(bigint)
from public, anon, service_role;
grant execute on function
  private.save_vessel_gear(bigint, jsonb, jsonb), public.save_vessel_gear(bigint, jsonb, jsonb),
  public.read_vessel_gear_file(bigint, text), public.get_vessel_gear(bigint)
to authenticated;

notify pgrst, 'reload schema';
