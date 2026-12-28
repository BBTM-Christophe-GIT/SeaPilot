-- Imported metadata only. File access is always checked by Drive for the
-- viewer's own Google account. No binary, shared token or signed URL is stored.
create table private.vessel_plan_catalog (
  company_id bigint not null,
  vessel_id bigint not null,
  plan_key text not null check (plan_key ~ '^pl_[0-9a-f]{32,64}$'),
  drive_file_id text not null check (length(drive_file_id) between 10 and 256 and drive_file_id ~ '^[A-Za-z0-9_-]+$'),
  title text not null check (length(title) between 1 and 512 and title !~ '^\s|\s$|[[:cntrl:]]'),
  category text not null check (length(category) between 1 and 120 and category !~ '^\s|\s$|[[:cntrl:]]'),
  revision text check (length(revision) <= 120 and revision !~ '[[:cntrl:]]'),
  technical_reference text check (length(technical_reference) <= 255 and technical_reference !~ '[[:cntrl:]]'),
  file_name text not null check (length(file_name) between 1 and 512 and file_name !~ '^\s|\s$|[[:cntrl:]]'),
  size_bytes bigint check (size_bytes between 1 and 9007199254740991),
  source_url text check (length(source_url) <= 4096 and
    source_url ~ '^https://([a-zA-Z0-9-]+[.]sharepoint[.]com|(drive|docs)[.]google[.]com)/[^[:space:][:cntrl:]]+$'),
  active boolean not null default true,
  primary key (company_id,vessel_id,plan_key),
  foreign key (vessel_id,company_id) references public.vessels(id,company_id) on delete cascade
);

-- A schematic represents an equipment type documented by one or more plans.
-- It carries no inferred physical position on the vessel.
create table private.vessel_plan_schematics (
  company_id bigint not null,
  vessel_id bigint not null,
  element_key text not null check (length(element_key) between 1 and 256 and element_key !~ '^\s|\s$|[[:cntrl:]]'),
  element_name text not null check (length(element_name) between 1 and 256 and element_name !~ '^\s|\s$|[[:cntrl:]]'),
  schematic_type text not null check (schematic_type in (
    'pump','valve','engine','generator','tank','winch','crane','switchboard','propeller','rudder','anchor',
    'light','antenna','alarm','ventilation','cooler','bollard','shaft','piping','cylinder','battery','filter','liferaft','other',
    'gearbox','horn','sensor','anode','hook','steering','nozzle','display','radio','anemometer','compass'
  )),
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid default auth.uid(),
  primary key (company_id,vessel_id,element_key),
  foreign key (vessel_id,company_id) references public.vessels(id,company_id) on delete cascade
);

-- Closing a link keeps the original name and author. A subsequent assignment
-- starts a new interval. Null authors identify trusted, offline SQL imports.
create table private.vessel_plan_assignments (
  id uuid primary key default gen_random_uuid(),
  company_id bigint not null,
  vessel_id bigint not null,
  plan_key text not null,
  section text not null check (section in ('machinery','winch','part','tank','lsa','schematic')),
  element_key text not null check (length(element_key) between 1 and 256 and element_key !~ '^\s|\s$|[[:cntrl:]]'),
  element_name text not null check (length(element_name) between 1 and 256 and element_name !~ '^\s|\s$|[[:cntrl:]]'),
  schematic_key text generated always as (case when section = 'schematic' then element_key end) stored,
  assigned_at timestamptz not null default clock_timestamp(),
  assigned_by uuid default auth.uid(),
  removed_at timestamptz,
  removed_by uuid,
  check ((removed_at is null) = (removed_by is null)),
  foreign key (company_id,vessel_id,plan_key)
    references private.vessel_plan_catalog(company_id,vessel_id,plan_key) on delete cascade,
  foreign key (company_id,vessel_id,schematic_key)
    references private.vessel_plan_schematics(company_id,vessel_id,element_key) on delete cascade
);
create unique index vessel_plan_active_assignment_idx
  on private.vessel_plan_assignments(company_id,vessel_id,plan_key,section,element_key) where removed_at is null;
create index vessel_plan_link_history_idx on private.vessel_plan_assignments(company_id,vessel_id,plan_key);
create index vessel_plan_schematic_links_idx on private.vessel_plan_assignments(company_id,vessel_id,schematic_key)
  where schematic_key is not null;

alter table private.vessel_plan_catalog enable row level security;
alter table private.vessel_plan_schematics enable row level security;
alter table private.vessel_plan_assignments enable row level security;
revoke all on private.vessel_plan_catalog, private.vessel_plan_schematics, private.vessel_plan_assignments
  from public, anon, authenticated, service_role;

-- The caller has already passed the home equipment check for this vessel.
-- Keep the LSA register's own visibility rules inside the definer RPCs.
create function private.vessel_plan_lsa_visible(p_company bigint,p_vessel bigint,p_key text)
returns boolean language sql stable security invoker set search_path = '' as $$
  select private.lsa_has_access() and exists (
    select 1 from public.lsa_items i
    where i.id = case when p_key ~ '^[1-9][0-9]{0,17}$' then p_key::bigint end
      and i.company_id = p_company and i.vessel_id = p_vessel and i.deleted_at is null
      and (public.planning_can_read_row(p_company,p_vessel,null,coalesce(i.issued_on,current_date),coalesce(i.expires_on,current_date))
        or public.lsa_can_add_item(p_vessel) or private.can_read_assigned_vessel(p_company,p_vessel))
  );
$$;

create function private.list_vessel_plans(p_vessel_id bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  company bigint := private.home_equipment_company(p_vessel_id,'machinery');
  manager boolean := public.has_company_role(company,array['admin','direction','armement']);
  winches boolean := true;
begin
  begin
    perform private.home_equipment_company(p_vessel_id,'winch');
  exception when insufficient_privilege then
    winches := false;
  end;

  return (
    with plans as materialized (
      select p.* from private.vessel_plan_catalog p
      where p.company_id = company and p.vessel_id = p_vessel_id and p.active
    ), links as materialized (
      select a.plan_key,a.section,a.element_key,a.element_name,a.schematic_key
      from private.vessel_plan_assignments a
      join plans p using (company_id,vessel_id,plan_key)
      where a.company_id = company and a.vessel_id = p_vessel_id and a.removed_at is null
        and (a.section <> 'winch' or winches)
        and (a.section <> 'lsa' or private.vessel_plan_lsa_visible(company,p_vessel_id,a.element_key))
    )
    select jsonb_build_object(
      'can_manage',manager,
      'plans',coalesce((select jsonb_agg(jsonb_build_object(
        'plan_key',p.plan_key,'title',p.title,'category',p.category,'revision',p.revision,
        'technical_reference',p.technical_reference,'file_name',p.file_name,'size_bytes',p.size_bytes,
        'drive_file_id',p.drive_file_id,'source_url',case when manager then p.source_url end
      ) order by p.category,p.title,p.plan_key) from plans p),'[]'::jsonb),
      'assignments',coalesce((select jsonb_agg(jsonb_build_object(
        'plan_key',l.plan_key,'section',l.section,'element_key',l.element_key,'element_name',l.element_name
      ) order by l.plan_key,l.section,l.element_key) from links l),'[]'::jsonb),
      'schematics',coalesce((select jsonb_agg(jsonb_build_object(
        'element_key',s.element_key,'element_name',s.element_name,'schematic_type',s.schematic_type
      ) order by s.element_name,s.element_key) from private.vessel_plan_schematics s
        where s.company_id = company and s.vessel_id = p_vessel_id
          and s.element_key in (select l.schematic_key from links l)),'[]'::jsonb)
    )
  );
end;
$$;

-- Serialize changes on the plan itself, including the first assignment and
-- deactivation during an import. Never accept a company ID from the browser.
create function private.lock_vessel_plan(p_vessel_id bigint,p_plan_key text)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare
  company bigint := private.home_equipment_company(p_vessel_id,'machinery');
begin
  if public.has_company_role(company,array['admin','direction','armement']) is not true then
    raise exception 'Gestion des liens du navire non autorisée.' using errcode = '42501';
  end if;
  perform 1 from private.vessel_plan_catalog p where p.company_id = company
    and p.vessel_id = p_vessel_id and p.plan_key = p_plan_key and p.active for update;
  if not found then
    raise exception 'Plan indisponible pour ce navire.' using errcode = '22023';
  end if;
  return company;
end;
$$;

create function private.set_vessel_plan_assignment(
  p_vessel_id bigint,p_plan_key text,p_section text,p_element_key text,p_element_name text,p_assigned boolean
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  company bigint := private.lock_vessel_plan(p_vessel_id,p_plan_key);
  label text := p_element_name;
begin
  if p_assigned is null or p_section is null or p_section not in ('machinery','winch','part','tank','lsa','schematic')
    or p_element_key is null or length(p_element_key) not between 1 and 256 or p_element_key ~ '^\s|\s$|[[:cntrl:]]'
    or label is null or length(label) not between 1 and 256 or label ~ '^\s|\s$|[[:cntrl:]]' then
    raise exception 'Élément du plan incorrect.' using errcode = '22023';
  end if;
  if p_section = 'winch' then
    perform private.home_equipment_company(p_vessel_id,'winch');
  elsif p_section = 'lsa' and not private.vessel_plan_lsa_visible(company,p_vessel_id,p_element_key) then
    raise exception 'Équipement de sécurité indisponible.' using errcode = '22023';
  end if;

  if not p_assigned then
    update private.vessel_plan_assignments set removed_at = clock_timestamp(),removed_by = auth.uid()
      where company_id = company and vessel_id = p_vessel_id and plan_key = p_plan_key
        and section = p_section and element_key = p_element_key and removed_at is null;
    return true;
  end if;

  -- Mesh names are supplied by the vessel model. IDs from persistent
  -- inventories must resolve against this exact vessel before linking.
  if (p_section = 'part' and p_element_key !~ '^3d-[a-zA-Z0-9_-]+/[^[:space:]]')
    or (p_section = 'winch' and not private.home_valid_winch(p_vessel_id,p_element_key))
    or (p_section = 'machinery' and p_element_key ~* '^[a-f0-9-]{36}$' and not exists (
      select 1 from private.vessel_gear g cross join lateral jsonb_array_elements(g.form->'entries') item
      where g.company_id = company and g.vessel_id = p_vessel_id
        and item->>'kind' in ('crane','capstan') and item->>'id' = p_element_key
    ))
    or (p_section = 'tank' and not exists (
      select 1 from public.vessels v cross join lateral jsonb_array_elements(sea_operation_private.fuel_tank_configuration(v)) tank
      where v.company_id = company and v.id = p_vessel_id and tank->>'key' = p_element_key
    )) then
    raise exception 'Élément introuvable sur ce navire.' using errcode = '22023';
  end if;
  if p_section = 'schematic' then
    select s.element_name into label from private.vessel_plan_schematics s
      where s.company_id = company and s.vessel_id = p_vessel_id and s.element_key = p_element_key;
    if not found then
      raise exception 'Schéma indisponible pour ce navire.' using errcode = '22023';
    end if;
  end if;

  insert into private.vessel_plan_assignments(company_id,vessel_id,plan_key,section,element_key,element_name)
    values(company,p_vessel_id,p_plan_key,p_section,p_element_key,label)
    on conflict (company_id,vessel_id,plan_key,section,element_key) where removed_at is null do nothing;
  return true;
end;
$$;

create function private.create_vessel_plan_schematic(
  p_vessel_id bigint,p_plan_key text,p_element_name text,p_schematic_type text
) returns text language plpgsql security definer set search_path = '' as $$
declare
  company bigint := private.lock_vessel_plan(p_vessel_id,p_plan_key);
  element text := 'sc_' || gen_random_uuid()::text;
begin
  insert into private.vessel_plan_schematics(company_id,vessel_id,element_key,element_name,schematic_type)
    values(company,p_vessel_id,element,p_element_name,p_schematic_type);
  insert into private.vessel_plan_assignments(company_id,vessel_id,plan_key,section,element_key,element_name)
    values(company,p_vessel_id,p_plan_key,'schematic',element,p_element_name);
  return element;
exception when check_violation or not_null_violation then
  raise exception 'Nom ou type du schéma incorrect.' using errcode = '22023';
end;
$$;

create function public.list_vessel_plans(p_vessel_id bigint)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.list_vessel_plans(p_vessel_id);
$$;
create function public.set_vessel_plan_assignment(
  p_vessel_id bigint,p_plan_key text,p_section text,p_element_key text,p_element_name text,p_assigned boolean
) returns boolean language sql security invoker set search_path = '' as $$
  select private.set_vessel_plan_assignment(p_vessel_id,p_plan_key,p_section,p_element_key,p_element_name,p_assigned);
$$;
create function public.create_vessel_plan_schematic(
  p_vessel_id bigint,p_plan_key text,p_element_name text,p_schematic_type text
) returns text language sql security invoker set search_path = '' as $$
  select private.create_vessel_plan_schematic(p_vessel_id,p_plan_key,p_element_name,p_schematic_type);
$$;

revoke all on function private.lock_vessel_plan(bigint,text), private.vessel_plan_lsa_visible(bigint,bigint,text)
  from public, anon, authenticated, service_role;
revoke all on function private.list_vessel_plans(bigint), public.list_vessel_plans(bigint),
  private.set_vessel_plan_assignment(bigint,text,text,text,text,boolean),
  public.set_vessel_plan_assignment(bigint,text,text,text,text,boolean),
  private.create_vessel_plan_schematic(bigint,text,text,text), public.create_vessel_plan_schematic(bigint,text,text,text)
  from public, anon, service_role;
grant execute on function private.list_vessel_plans(bigint), public.list_vessel_plans(bigint),
  private.set_vessel_plan_assignment(bigint,text,text,text,text,boolean),
  public.set_vessel_plan_assignment(bigint,text,text,text,text,boolean),
  private.create_vessel_plan_schematic(bigint,text,text,text), public.create_vessel_plan_schematic(bigint,text,text,text)
  to authenticated;
notify pgrst, 'reload schema';
