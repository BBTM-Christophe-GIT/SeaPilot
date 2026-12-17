-- A manual is attached to one stable gear ID (or to the vessel's single davit).
-- Keep all files and the form in the same revision-checked transaction.
create or replace function private.valid_vessel_gear(p_form jsonb)
returns boolean language plpgsql immutable set search_path = ''
as $$
declare
  entry jsonb;
  ids text[] := '{}';
  singletons text[] := '{}';
begin
  if jsonb_typeof(p_form) is distinct from 'object' or octet_length(p_form::text) > 65536
    or p_form - array['revision','davit','entries','profilePath','planPath','loadChartPath','davitManualPath'] <> '{}'::jsonb
    or jsonb_typeof(p_form->'revision') is distinct from 'number'
    or jsonb_typeof(p_form->'davit') is distinct from 'string' or length(p_form->>'davit') > 1000
    or jsonb_typeof(p_form->'entries') is distinct from 'array' then
    return false;
  end if;
  for entry in select value from jsonb_array_elements(p_form->'entries') loop
    if jsonb_typeof(entry) is distinct from 'object'
      or entry - array['id','kind','brand','model','swlTonnes','manualPath'] <> '{}'::jsonb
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

-- Called only by the admin-only save function. Reuse its vessel lock and
-- the existing private file table and read policies for every attachment.
create function private.store_vessel_gear_file(p_company bigint, p_vessel_id bigint, p_file jsonb, p_pdf boolean)
returns text language plpgsql security invoker set search_path = ''
as $$
declare
  max_bytes integer := case when p_pdf then 10485760 else 5242880 end;
  attachment bytea;
  suffix text;
  new_path text;
begin
  if jsonb_typeof(p_file) is distinct from 'string'
    or octet_length(p_file #>> '{}') > ((max_bytes + 2) / 3) * 4 then
    raise exception using errcode = '22023', message = 'VESSEL_GEAR_FILE_INVALID';
  end if;
  attachment := decode(p_file #>> '{}', 'base64');
  suffix := case
    when p_pdf and substr(attachment, 1, 5) = decode('255044462d', 'hex') then '.pdf'
    when not p_pdf and substr(attachment, 1, 8) = decode('89504e470d0a1a0a', 'hex') then '.png'
    when not p_pdf and substr(attachment, 1, 3) = decode('ffd8ff', 'hex') then '.jpg'
  end;
  if suffix is null or octet_length(attachment) not between 9 and max_bytes then
    raise exception using errcode = '22023', message = 'VESSEL_GEAR_FILE_INVALID';
  end if;
  new_path := p_vessel_id || '/' || gen_random_uuid() || suffix;
  insert into private.vessel_gear_files(company_id, vessel_id, path, content, created_by)
    values (p_company, p_vessel_id, new_path, attachment, auth.uid());
  return new_path;
end;
$$;
revoke all on function private.store_vessel_gear_file(bigint,bigint,jsonb,boolean)
  from public, anon, authenticated, service_role;

create or replace function private.save_vessel_gear(p_vessel_id bigint, p_form jsonb, p_files jsonb)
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
  new_path text;
  manuals jsonb;
  entry jsonb;
  idx integer;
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
  manuals := coalesce(p_files->'manuals', '{}'::jsonb);
  if private.valid_vessel_gear(p_form) is not true or jsonb_typeof(p_files) is distinct from 'object'
    or p_files - array['profile','plan','loadChart','manuals'] <> '{}'::jsonb
    or jsonb_typeof(manuals) is distinct from 'object' then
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
      new_path := private.store_vessel_gear_file(company, p_vessel_id, p_files->slot, slot = 'loadChart');
      next_form := next_form || jsonb_build_object(slot || 'Path', new_path);
    elsif p_form ? (slot || 'Path') and p_form->(slot || 'Path') is distinct from previous->(slot || 'Path') then
      -- A client can retain or clear a reference, never inject or swap one.
      raise exception using errcode = '22023', message = 'VESSEL_GEAR_FILE_INVALID';
    end if;
  end loop;
  -- Only actual equipment on the submitted vessel can receive a new file.
  if exists (
    select 1 from jsonb_object_keys(manuals) as m(id)
    where m.id <> 'davit' and not exists (
      select 1 from jsonb_array_elements(p_form->'entries') as e(item) where e.item->>'id' = m.id
    )
  ) then
    raise exception using errcode = '22023', message = 'VESSEL_GEAR_FILE_INVALID';
  end if;
  if p_form ? 'davitManualPath' and p_form->'davitManualPath' is distinct from previous->'davitManualPath' then
    raise exception using errcode = '22023', message = 'VESSEL_GEAR_FILE_INVALID';
  end if;
  if manuals ? 'davit' then
    new_path := private.store_vessel_gear_file(company, p_vessel_id, manuals->'davit', true);
    next_form := jsonb_set(next_form, '{davitManualPath}', to_jsonb(new_path));
  end if;
  for entry, idx in select value, ordinality - 1 from jsonb_array_elements(p_form->'entries') with ordinality loop
    -- A reordered list of winches must keep each manual with its original winch.
    if entry ? 'manualPath' and not exists (
      select 1 from jsonb_array_elements(previous->'entries') as e(item)
      where e.item->>'id' = entry->>'id' and e.item->>'kind' = entry->>'kind'
        and e.item->'manualPath' = entry->'manualPath'
    ) then
      raise exception using errcode = '22023', message = 'VESSEL_GEAR_FILE_INVALID';
    end if;
    if manuals ? (entry->>'id') then
      new_path := private.store_vessel_gear_file(company, p_vessel_id, manuals->(entry->>'id'), true);
      next_form := jsonb_set(next_form, array['entries', idx::text, 'manualPath'], to_jsonb(new_path));
    end if;
  end loop;
  if octet_length(next_form::text) > 65536 then
    raise exception using errcode = '22023', message = 'VESSEL_GEAR_INVALID';
  end if;
  insert into private.vessel_gear(company_id, vessel_id, form, updated_by)
    values (company, p_vessel_id, next_form, auth.uid())
    on conflict (vessel_id) do update set form = excluded.form, updated_at = now(), updated_by = excluded.updated_by;
  return next_form;
end;
$$;

-- CREATE OR REPLACE keeps the original grants and the public RPC signature.
notify pgrst, 'reload schema';
