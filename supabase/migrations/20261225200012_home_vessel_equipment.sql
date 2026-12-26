-- Small, vessel-scoped index for the home view. No binary is returned until
-- an authorized user explicitly asks for one document.
create table private.home_equipment_files (
  id uuid primary key default gen_random_uuid(),
  company_id bigint not null,
  vessel_id bigint not null,
  section text not null check (section in ('machinery','winch')),
  equipment text not null check (length(btrim(equipment)) between 1 and 180 and equipment !~ '[[:cntrl:]]'),
  category text not null check (category in ('Plan','Procédure','Manuel','Photo','Spécifications')),
  name text not null check (length(name) between 1 and 255 and name !~ '[[:cntrl:]/]' and position(chr(92) in name) = 0),
  content bytea not null check (octet_length(content) between 9 and 10485760),
  created_at timestamptz not null default now(),
  created_by uuid not null,
  foreign key (vessel_id,company_id) references public.vessels(id,company_id) on delete cascade
);
create index home_equipment_files_vessel_idx on private.home_equipment_files(vessel_id,section,created_at desc);
create table private.home_winch_positions (
  company_id bigint not null,
  vessel_id bigint not null,
  winch text not null,
  item_id bigint not null unique references public.lifting_inventory(id) on delete cascade,
  placed_at timestamptz not null default now(),
  placed_by uuid not null,
  primary key (vessel_id,winch),
  foreign key (vessel_id,company_id) references public.vessels(id,company_id) on delete cascade
);
alter table private.home_equipment_files enable row level security;
alter table private.home_winch_positions enable row level security;
revoke all on private.home_equipment_files, private.home_winch_positions from public, anon, authenticated, service_role;

-- A transfer, replacement or withdrawal must release the physical position.
-- Do not update the inventory when placing a line or overwrite its location.
create function private.release_home_winch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from private.home_winch_positions where item_id = old.id;
  return new;
end;
$$;
create trigger release_home_winch after update on public.lifting_inventory for each row
  when (old.kind = 'towing' and (not new.active or new.kind <> old.kind
    or new.service_version <> old.service_version or new.vessel_id <> old.vessel_id))
  execute function private.release_home_winch();

-- Read and write are restricted to the active assignment itself, not the
-- wider preparation window of the main registers.
create function private.home_equipment_company(p_vessel_id bigint, p_section text)
returns bigint language plpgsql stable security invoker set search_path = '' as $$
declare
  company bigint;
  modules text[];
  today date := (current_timestamp at time zone 'Europe/Paris')::date;
begin
  select c.id, array_agg(distinct perm.module_key) into company, modules
  from public.profiles p
  join auth.users u on u.id = p.id and u.deleted_at is null and not coalesce(u.is_anonymous,false)
    and (u.banned_until is null or u.banned_until <= current_timestamp)
  join public.companies c on c.id = p.active_company_id and c.active
  join public.company_memberships m on m.user_id = p.id and m.company_id = c.id and m.active
  join public.user_roles r on r.user_id = p.id and r.company_id = c.id
    and r.role_key in ('admin','direction','armement','capitaine','marin')
  join public.role_module_permissions perm on perm.role_key = r.role_key and perm.is_visible
  join public.vessels v on v.id = p_vessel_id and v.company_id = c.id and v.asset_kind = 'vessel' and v.active
    and (v.fleet_exit_on is null or v.fleet_exit_on > today)
    and upper(regexp_replace(v.name, '[[:space:]–—-]+', '', 'g')) <> 'BR71'
    and upper(regexp_replace(coalesce(v.acronym, ''), '[[:space:]–—-]+', '', 'g')) <> 'BR71'
  where p.id = auth.uid() group by c.id;
  if company is null or not ('home' = any(modules))
    or (case p_section
      when 'machinery' then 'fleet' = any(modules)
      when 'winch' then 'lifting' = any(modules) and private.can_read_lifting_vessel(company,p_vessel_id)
    end) is not true
    or (public.has_company_role(company,array['admin','direction','armement']) is not true and not exists (
      select 1 from public.people person
      join public.planning_assignments a on a.company_id = person.company_id and a.vessel_id = p_vessel_id
        and a.confirmation_status = 'confirmed' and person.id in (a.crew_person_id,a.captain_person_id)
      where person.company_id = company and person.user_id = auth.uid() and person.active
        and (person.hired_on is null or person.hired_on <= today) and (person.departed_on is null or person.departed_on >= today)
        and current_timestamp >= coalesce(a.starts_at, a.starts_on::timestamp at time zone 'Europe/Paris')
        and current_timestamp < coalesce(a.ends_at, (a.ends_on + 1)::timestamp at time zone 'Europe/Paris')
    )) then
    raise exception using errcode = '42501', message = 'Accès refusé aux équipements du navire.';
  end if;
  return company;
end;
$$;

-- A winch is either a named position on the 3D plan, or a persistent vessel
-- gear UUID. The latter is checked against this vessel on every write.
create function private.home_valid_winch(p_vessel_id bigint, p_winch text)
returns boolean language sql stable security invoker set search_path = '' as $$
  select exists (
    select 1 from public.vessels v
    where v.id = p_vessel_id and case regexp_replace(translate(lower(btrim(v.name)), 'î–—-', 'i   '), '[[:space:]]+', ' ', 'g')
      when 'goury' then p_winch in ('Treuil de pont bâbord','Treuil de pont central','Treuil de pont tribord')
      when 'le rozel' then p_winch in ('Treuil de brêlage bâbord','Treuil de brêlage tribord','Treuil de remorquage')
      when 'landemer' then p_winch = 'Treuil de remorquage'
      when 'suroit' then p_winch = 'Treuil de remorquage'
      else false end
    )
    or exists (
      select 1 from private.vessel_gear g, jsonb_array_elements(g.form->'entries') entry
      where g.vessel_id = p_vessel_id and entry->>'kind' = 'winch' and entry->>'id' = p_winch
    );
$$;
revoke all on function private.release_home_winch(), private.home_equipment_company(bigint,text),
  private.home_valid_winch(bigint,text) from public, anon, authenticated, service_role;

create function private.home_vessel_equipment(p_vessel_id bigint, p_section text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  company bigint := private.home_equipment_company(p_vessel_id,p_section);
  lines jsonb;
begin
  if p_section = 'winch' then
    select jsonb_agg(jsonb_build_object('id',i.id,'reference',i.reference,'description',i.description,
      'service_version',i.service_version,'assignment_version',i.assignment_version,
      'inspection_due_on',i.inspection_due_on,'winch',w.winch) order by i.reference)
    into lines from public.lifting_inventory i
    left join private.home_winch_positions w on w.item_id = i.id and w.vessel_id = i.vessel_id and w.company_id = i.company_id
    where i.company_id = company and i.vessel_id = p_vessel_id and i.active and i.kind = 'towing';
  end if;
  return jsonb_build_object(
    'engine',case when p_section = 'machinery' then (select main_engine from public.vessels where id = p_vessel_id) end,
    'gensets',case when p_section = 'machinery' then (select gensets from public.vessels where id = p_vessel_id) end,
    'gear',coalesce((select jsonb_agg(entry - 'manualPath' order by idx)
      from private.vessel_gear g, jsonb_array_elements(g.form->'entries') with ordinality as e(entry,idx)
      where g.vessel_id = p_vessel_id and g.company_id = company and (entry->>'kind' = 'winch') = (p_section = 'winch')), '[]'),
    'documents',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'equipment',d.equipment,
      'category',d.category,'name',d.name) order by d.created_at desc)
      from private.home_equipment_files d where d.vessel_id = p_vessel_id and d.company_id = company and d.section = p_section),'[]'),
    'lines',coalesce(lines,'[]'),
    'canAssign',p_section = 'winch' and private.lifting_can_manage_items(p_vessel_id)
  );
end;
$$;

create function private.home_place_line(p_vessel_id bigint, p_winch text, p_expected bigint, p_item_id bigint,
  p_service_version integer, p_assignment_version integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  company bigint := private.home_equipment_company(p_vessel_id,'winch');
  previous bigint;
begin
  if private.lifting_can_manage_items(p_vessel_id) is not true or p_winch is null then
    raise exception using errcode = '42501', message = 'Accès refusé au placement des remorques.';
  end if;
  if p_item_id is not null then
    perform 1 from public.lifting_inventory i where i.company_id = company and i.vessel_id = p_vessel_id
      and i.kind = 'towing' and i.active and i.id = p_item_id and i.service_version = p_service_version
      and i.assignment_version = p_assignment_version for update;
    if not found or private.home_valid_winch(p_vessel_id,p_winch) is not true then
      raise exception using errcode = '22023', message = 'Remorque ou treuil indisponible.';
    end if;
  end if;
  select item_id into previous from private.home_winch_positions
    where vessel_id = p_vessel_id and company_id = company and winch = p_winch for update;
  if previous is distinct from p_expected then
    raise exception using errcode = 'PT409', message = 'La remorque du treuil a changé.';
  end if;
  delete from private.home_winch_positions where item_id = previous;
  if p_item_id is not null then
    insert into private.home_winch_positions(company_id,vessel_id,winch,item_id,placed_by)
      values (company,p_vessel_id,p_winch,p_item_id,auth.uid());
  end if;
  return true;
exception when unique_violation then
  raise exception using errcode = 'PT409', message = 'Remorque ou treuil déjà occupé.';
end;
$$;

create function private.home_add_equipment_file(p_vessel_id bigint, p_section text, p_equipment text,
  p_category text, p_name text, p_content text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  company bigint := private.home_equipment_company(p_vessel_id,p_section);
  attachment bytea;
  result_id uuid;
begin
  if (p_section = 'winch' and private.home_valid_winch(p_vessel_id,p_equipment) is not true)
      or p_content is null or octet_length(p_content) > 13981016 then
    raise exception using errcode = '22023', message = 'Équipement ou fichier incorrect.';
  end if;
  attachment := decode(p_content,'base64');
  if not (
    (p_name ~* '[.]pdf$' and p_category <> 'Photo' and substr(attachment,1,5) = decode('255044462d','hex'))
    or (octet_length(attachment) <= 5242880 and (
      (p_name ~* '[.]png$' and substr(attachment,1,8) = decode('89504e470d0a1a0a','hex'))
      or (p_name ~* '[.]jpe?g$' and substr(attachment,1,3) = decode('ffd8ff','hex'))
    ))
  ) then raise exception using errcode = '22023', message = 'Format de pièce jointe incorrect.'; end if;
  insert into private.home_equipment_files(company_id,vessel_id,section,equipment,category,name,content,created_by)
    values(company,p_vessel_id,p_section,p_equipment,p_category,p_name,attachment,auth.uid()) returning id into result_id;
  return result_id;
end;
$$;

create function private.home_read_equipment_file(p_vessel_id bigint, p_section text, p_id uuid)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  company bigint := private.home_equipment_company(p_vessel_id,p_section);
begin
  return (select translate(encode(d.content,'base64'),E'\r\n','') from private.home_equipment_files d
    where d.id = p_id and d.company_id = company and d.vessel_id = p_vessel_id and d.section = p_section);
end;
$$;

create function public.home_vessel_equipment(p_vessel_id bigint, p_section text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.home_vessel_equipment(p_vessel_id,p_section);
$$;
create function public.home_place_line(p_vessel_id bigint, p_winch text, p_expected bigint, p_item_id bigint,
  p_service_version integer, p_assignment_version integer)
returns boolean language sql security invoker set search_path = '' as $$
  select private.home_place_line(p_vessel_id,p_winch,p_expected,p_item_id,p_service_version,p_assignment_version);
$$;
create function public.home_add_equipment_file(p_vessel_id bigint, p_section text, p_equipment text,
  p_category text, p_name text, p_content text)
returns uuid language sql security invoker set search_path = '' as $$
  select private.home_add_equipment_file(p_vessel_id,p_section,p_equipment,p_category,p_name,p_content);
$$;
create function public.home_read_equipment_file(p_vessel_id bigint, p_section text, p_id uuid)
returns text language sql stable security invoker set search_path = '' as $$
  select private.home_read_equipment_file(p_vessel_id,p_section,p_id);
$$;
revoke all on function private.home_vessel_equipment(bigint,text), public.home_vessel_equipment(bigint,text),
  private.home_place_line(bigint,text,bigint,bigint,integer,integer), public.home_place_line(bigint,text,bigint,bigint,integer,integer),
  private.home_add_equipment_file(bigint,text,text,text,text,text), public.home_add_equipment_file(bigint,text,text,text,text,text),
  private.home_read_equipment_file(bigint,text,uuid), public.home_read_equipment_file(bigint,text,uuid)
  from public, anon, service_role;
grant execute on function private.home_vessel_equipment(bigint,text), public.home_vessel_equipment(bigint,text),
  private.home_place_line(bigint,text,bigint,bigint,integer,integer), public.home_place_line(bigint,text,bigint,bigint,integer,integer),
  private.home_add_equipment_file(bigint,text,text,text,text,text), public.home_add_equipment_file(bigint,text,text,text,text,text),
  private.home_read_equipment_file(bigint,text,uuid), public.home_read_equipment_file(bigint,text,uuid)
  to authenticated;
notify pgrst, 'reload schema';
