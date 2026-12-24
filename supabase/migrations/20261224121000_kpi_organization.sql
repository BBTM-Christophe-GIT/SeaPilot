-- One ordered catalogue per company. The JSON contains references, never measurements,
-- objective text, HR records or access grants. Only the two guarded RPCs may access it.
create table qhse_policy_private.kpi_organizations (
  company_id bigint primary key references public.companies(id) on delete restrict,
  config jsonb not null check (jsonb_typeof(config) = 'object'),
  revision integer not null check (revision > 0),
  updated_at timestamptz not null default clock_timestamp(),
  updated_by uuid references public.profiles(id) on delete set null
);
create index kpi_organizations_actor_idx on qhse_policy_private.kpi_organizations(updated_by);
alter table qhse_policy_private.kpi_organizations enable row level security;
revoke all on qhse_policy_private.kpi_organizations from public, anon, authenticated;

create function qhse_policy_private.can_access_kpi(company bigint) returns boolean
language sql stable security invoker set search_path='' as $$
  select public.user_belongs_to_company(company)
    and exists (
      select 1 from public.companies c
      join public.user_roles r on r.company_id = c.id
      join public.role_module_permissions m on m.role_key = r.role_key
      where c.id = company and c.active and r.user_id = auth.uid()
        and m.module_key = 'kpi' and m.is_visible
    );
$$;
revoke all on function qhse_policy_private.can_access_kpi(bigint) from public, anon, authenticated;

create function qhse_policy_private.kpi_organization_snapshot() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  company bigint := public.current_planning_company_id();
  current_row qhse_policy_private.kpi_organizations;
begin
  if not qhse_policy_private.can_access_kpi(company) then
    raise exception 'KPI_PERMISSION_DENIED' using errcode = '42501';
  end if;
  select * into current_row from qhse_policy_private.kpi_organizations where company_id = company;
  if current_row.config is not null and not qhse_policy_private.can_access(company) then
    current_row.config := jsonb_set(current_row.config, '{objectiveProcesses}', '{}'::jsonb);
  end if;
  return jsonb_build_object('config', current_row.config, 'revision', coalesce(current_row.revision, 0),
    'can_edit', public.has_any_role(array['admin','direction']));
end $$;

create function qhse_policy_private.save_kpi_organization(p_config jsonb, p_expected_revision integer)
returns integer language plpgsql security definer set search_path='' as $$
declare
  company bigint := public.current_planning_company_id();
  current_row qhse_policy_private.kpi_organizations;
  process_ids text[] := '{}';
  category_ids text[] := '{}';
  indicator_ids text[] := qhse_policy_private.kpi_indicator_ids();
  item jsonb;
  assignment record;
  new_revision integer;
begin
  if not qhse_policy_private.can_access_kpi(company) or not public.has_any_role(array['admin','direction']) then
    raise exception 'KPI_PERMISSION_DENIED' using errcode = '42501';
  end if;
  -- Also serializes concurrent first saves and objective archival/transfer.
  perform pg_advisory_xact_lock(hashtextextended(company::text || ':qhse-policy-processes', 0));
  select * into current_row from qhse_policy_private.kpi_organizations where company_id = company for update;
  if p_expected_revision is distinct from coalesce(current_row.revision, 0) then
    raise exception 'KPI_REVISION_CHANGED' using errcode = '40001';
  end if;
  if jsonb_typeof(p_config) is distinct from 'object'
    or p_config - array['processes','categories','indicatorCategories','indicatorOrder','objectiveProcesses','targets'] <> '{}'
    or (p_config ? 'targets' and jsonb_typeof(p_config->'targets') is distinct from 'object')
    or jsonb_typeof(p_config->'processes') is distinct from 'array'
    or jsonb_typeof(p_config->'categories') is distinct from 'array'
    or jsonb_typeof(p_config->'indicatorOrder') is distinct from 'array'
    or jsonb_typeof(p_config->'indicatorCategories') is distinct from 'object'
    or jsonb_typeof(p_config->'objectiveProcesses') is distinct from 'object' then
    raise exception 'KPI_INVALID_CONFIG' using errcode = '22023';
  end if;

  -- Clients predating targets must not reset saved thresholds, weights or exclusions.
  if not (p_config ? 'targets') and current_row.config ? 'targets' then
    p_config := jsonb_set(p_config, '{targets}', current_row.config->'targets');
  end if;
  for assignment in select key, value from jsonb_each(p_config->'targets') loop
    item := assignment.value;
    if not (assignment.key = any(indicator_ids)) or jsonb_typeof(item) <> 'object'
      or not (item ?& array['target','weight','direction'])
      or item - array['target','weight','direction'] <> '{}'
      or jsonb_typeof(item->'target') not in ('number','null')
      or jsonb_typeof(item->'weight') <> 'number'
      or jsonb_typeof(item->'direction') <> 'string'
      or item->>'direction' not in ('min','max') then
      raise exception 'KPI_INVALID_TARGET' using errcode = '22023';
    end if;
    -- Null disables the target. Zero remains a valid threshold or weight.
    if (item->>'target')::numeric not between 0 and 1000000000000
      or (item->>'weight')::numeric not between 0 and 1000 then
      raise exception 'KPI_INVALID_TARGET' using errcode = '22023';
    end if;
  end loop;

  for item in select value from jsonb_array_elements(p_config->'processes') loop
    if jsonb_typeof(item) <> 'object' or item - array['id','label'] <> '{}'
      or jsonb_typeof(item->'id') is distinct from 'string' or item->>'id' !~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$'
      or jsonb_typeof(item->'label') is distinct from 'string' or length(item->>'label') > 200 or item->>'label' !~ '[^[:space:]]'
      or item->>'id' = any(process_ids) then
      raise exception 'KPI_INVALID_PROCESS' using errcode = '22023';
    end if;
    process_ids := array_append(process_ids, item->>'id');
  end loop;
  for item in select value from jsonb_array_elements(p_config->'categories') loop
    if jsonb_typeof(item) <> 'object' or item - array['id','label','processId'] <> '{}'
      or jsonb_typeof(item->'id') is distinct from 'string' or item->>'id' !~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$'
      or jsonb_typeof(item->'label') is distinct from 'string' or length(item->>'label') > 200 or item->>'label' !~ '[^[:space:]]'
      or item->>'id' = any(category_ids)
      or jsonb_typeof(item->'processId') is distinct from 'string' or not (item->>'processId' = any(process_ids)) then
      raise exception 'KPI_INVALID_CATEGORY' using errcode = '22023';
    end if;
    category_ids := array_append(category_ids, item->>'id');
  end loop;

  -- Complete permutation and one valid category per catalogue key.
  if jsonb_array_length(p_config->'indicatorOrder') <> cardinality(indicator_ids)
    or not (p_config->'indicatorOrder' @> to_jsonb(indicator_ids))
    or not (p_config->'indicatorCategories' ?& indicator_ids)
    or exists (
      select 1 from jsonb_each(p_config->'indicatorCategories') i
      where not (i.key = any(indicator_ids)) or jsonb_typeof(i.value) <> 'string'
        or not ((i.value #>> '{}') = any(category_ids))
    ) then
    raise exception 'KPI_INVALID_INDICATORS' using errcode = '22023';
  end if;

  -- Users without the policy module cannot see or overwrite its assignments.
  if not qhse_policy_private.can_access(company, true) then
    if p_config->'objectiveProcesses' <> '{}' then
      raise exception 'KPI_PERMISSION_DENIED' using errcode = '42501';
    end if;
    p_config := jsonb_set(p_config, '{objectiveProcesses}', coalesce(current_row.config->'objectiveProcesses', '{}'));
  end if;
  for assignment in select key, value from jsonb_each(p_config->'objectiveProcesses') loop
    if jsonb_typeof(assignment.value) <> 'string' or not ((assignment.value #>> '{}') = any(process_ids))
      or assignment.key !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'KPI_INVALID_ASSIGNMENT' using errcode = '22023';
    end if;
    -- Retain existing assignments after archival. New links require active objectives
    -- and axes in this company, without disclosing foreign objective details.
    if assignment.value is distinct from current_row.config->'objectiveProcesses'->assignment.key and not exists (
      select 1 from public.qhse_policy_objectives o join public.qhse_policy_processes p on p.id = o.process_id
      where o.id = assignment.key::uuid and o.company_id = company and p.company_id = company
        and not o.archived and not p.archived
    ) then
      raise exception 'KPI_INVALID_OBJECTIVE' using errcode = '22023';
    end if;
  end loop;

  insert into qhse_policy_private.kpi_organizations(company_id, config, revision, updated_by)
    values(company, p_config, p_expected_revision + 1, auth.uid())
    on conflict(company_id) do update set config = excluded.config, revision = excluded.revision,
      updated_by = excluded.updated_by, updated_at = clock_timestamp()
    returning revision into new_revision;
  return new_revision;
end $$;

create function public.kpi_organization_snapshot() returns jsonb
language sql stable security invoker set search_path='' as $$
  select qhse_policy_private.kpi_organization_snapshot();
$$;
create function public.kpi_save_organization(p_config jsonb, p_expected_revision integer) returns integer
language sql security invoker set search_path='' as $$
  select qhse_policy_private.save_kpi_organization(p_config, p_expected_revision);
$$;
revoke all on function qhse_policy_private.kpi_organization_snapshot(), qhse_policy_private.save_kpi_organization(jsonb,integer),
  public.kpi_organization_snapshot(), public.kpi_save_organization(jsonb,integer) from public, anon;
grant execute on function qhse_policy_private.kpi_organization_snapshot(), qhse_policy_private.save_kpi_organization(jsonb,integer),
  public.kpi_organization_snapshot(), public.kpi_save_organization(jsonb,integer) to authenticated;

notify pgrst, 'reload schema';
