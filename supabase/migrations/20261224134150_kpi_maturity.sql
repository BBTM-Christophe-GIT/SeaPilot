-- Company-wide management matrix. Vessel and project filters do not change the stored year.
create function qhse_policy_private.valid_kpi_maturity(p_config jsonb) returns boolean
language plpgsql immutable strict security invoker set search_path = '' as $$
declare
  item jsonb;
  cells jsonb;
  level_ids text[] := '{}';
  identifier constant text := '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$';
begin
  if jsonb_typeof(p_config) <> 'object' then return false; end if;
  if p_config - array['levels','tasks','pilots'] <> '{}'
    or jsonb_typeof(p_config->'levels') is distinct from 'array'
    or jsonb_typeof(p_config->'tasks') is distinct from 'array'
    or jsonb_typeof(p_config->'pilots') is distinct from 'array' then return false; end if;

  for item in select value from jsonb_array_elements(p_config->'levels') loop
    if jsonb_typeof(item) <> 'object' then return false; end if;
    if item - array['id','label','threshold'] <> '{}'
      or jsonb_typeof(item->'id') is distinct from 'string' or item->>'id' !~ identifier
      or item->>'id' = any(level_ids)
      or jsonb_typeof(item->'label') is distinct from 'string' or item->>'label' !~ '[^[:space:]]'
      or jsonb_typeof(item->'threshold') is distinct from 'number' then return false; end if;
    if (item->>'threshold')::numeric not between 1 and 100 then return false; end if;
    level_ids := array_append(level_ids, item->>'id');
  end loop;
  if cardinality(level_ids) = 0 then return false; end if;

  -- Pilots are suggestions. Historical tasks keep their free-text pilot.
  if exists (select 1 from jsonb_array_elements(p_config->'pilots')
             where jsonb_typeof(value) <> 'string' or value #>> '{}' !~ '[^[:space:]]')
    or jsonb_array_length(p_config->'pilots') <>
      (select count(distinct regexp_replace(value, '^[[:space:]]+|[[:space:]]+$', '', 'g'))
       from jsonb_array_elements_text(p_config->'pilots')) then return false; end if;

  if jsonb_array_length(p_config->'tasks') <>
    (select count(distinct value->>'id') from jsonb_array_elements(p_config->'tasks')) then return false; end if;
  for item in select value from jsonb_array_elements(p_config->'tasks') loop
    if jsonb_typeof(item) <> 'object' then return false; end if;
    if item - array['id','processId','section','category','task','pilot','goals','done'] <> '{}'
      or jsonb_typeof(item->'id') is distinct from 'string' or item->>'id' !~ identifier
      or jsonb_typeof(item->'processId') is distinct from 'string' or item->>'processId' !~ identifier
      or jsonb_typeof(item->'section') is distinct from 'string'
      or jsonb_typeof(item->'category') is distinct from 'string'
      or jsonb_typeof(item->'task') is distinct from 'string'
      or jsonb_typeof(item->'pilot') is distinct from 'string'
      or jsonb_typeof(item->'goals') is distinct from 'array'
      or jsonb_typeof(item->'done') is distinct from 'array' then return false; end if;
    -- An empty category can be retained as a placeholder, without scored cells.
    if item->>'task' !~ '[^[:space:]]'
      and (item->>'category' !~ '[^[:space:]]' or item->'goals' <> '[]' or item->'done' <> '[]') then return false; end if;
    -- Goal and completion checkboxes are independent, both indexed by stable level ID.
    foreach cells in array array[item->'goals', item->'done'] loop
      if jsonb_array_length(cells) <> (
        select count(distinct value) from jsonb_array_elements(cells)
        where jsonb_typeof(value) = 'string' and (value #>> '{}') = any(level_ids)
      ) then return false; end if;
    end loop;
  end loop;
  return true;
end $$;
revoke all on function qhse_policy_private.valid_kpi_maturity(jsonb) from public, anon, authenticated;

create table qhse_policy_private.kpi_maturity (
  company_id bigint not null references public.companies(id) on delete restrict,
  year integer not null check (year between 1 and 9999),
  config jsonb not null check (qhse_policy_private.valid_kpi_maturity(config)),
  revision integer not null check (revision > 0),
  updated_at timestamptz not null default clock_timestamp(),
  updated_by uuid references public.profiles(id) on delete set null,
  primary key (company_id, year)
);
create index kpi_maturity_actor_idx on qhse_policy_private.kpi_maturity(updated_by);
alter table qhse_policy_private.kpi_maturity enable row level security;
revoke all on qhse_policy_private.kpi_maturity from public, anon, authenticated;

create function qhse_policy_private.kpi_maturity_snapshot(p_year integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  company bigint := public.current_planning_company_id();
  current_row qhse_policy_private.kpi_maturity;
begin
  if auth.uid() is null or qhse_policy_private.can_access_kpi(company) is not true then
    raise exception 'KPI_PERMISSION_DENIED' using errcode = '42501';
  end if;
  if p_year is null or p_year not between 1 and 9999 then
    raise exception 'KPI_INVALID_YEAR' using errcode = '22023';
  end if;
  select * into current_row from qhse_policy_private.kpi_maturity where company_id = company and year = p_year;
  return jsonb_build_object('config', current_row.config, 'revision', coalesce(current_row.revision, 0),
    'can_edit', public.has_any_role(array['admin','direction']));
end $$;

create function qhse_policy_private.save_kpi_maturity(p_year integer, p_config jsonb, p_expected_revision integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  company bigint := public.current_planning_company_id();
  new_revision integer;
begin
  if auth.uid() is null or qhse_policy_private.can_access_kpi(company) is not true
    or public.has_any_role(array['admin','direction']) is not true then
    raise exception 'KPI_PERMISSION_DENIED' using errcode = '42501';
  end if;
  if p_year is null or p_year not between 1 and 9999 or p_config is null then
    raise exception 'KPI_INVALID_MATURITY' using errcode = '22023';
  end if;
  -- The primary key arbitrates concurrent first saves. Later writes compare the
  -- expected version in the same statement that takes the row lock.
  if p_expected_revision = 0 then
    insert into qhse_policy_private.kpi_maturity(company_id, year, config, revision, updated_by)
      values (company, p_year, p_config, 1, auth.uid())
      on conflict (company_id, year) do nothing returning revision into new_revision;
  else
    update qhse_policy_private.kpi_maturity
      set config = p_config, revision = revision + 1, updated_at = clock_timestamp(), updated_by = auth.uid()
      where company_id = company and year = p_year and revision = p_expected_revision
      returning revision into new_revision;
  end if;
  if new_revision is null then
    raise exception 'KPI_REVISION_CHANGED' using errcode = '40001';
  end if;
  return new_revision;
exception when check_violation then
  raise exception 'KPI_INVALID_MATURITY' using errcode = '22023';
end $$;

create function public.kpi_maturity_snapshot(p_year integer) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select qhse_policy_private.kpi_maturity_snapshot(p_year);
$$;
create function public.kpi_save_maturity(p_year integer, p_config jsonb, p_expected_revision integer) returns integer
language sql security invoker set search_path = '' as $$
  select qhse_policy_private.save_kpi_maturity(p_year, p_config, p_expected_revision);
$$;
revoke all on function qhse_policy_private.kpi_maturity_snapshot(integer), qhse_policy_private.save_kpi_maturity(integer,jsonb,integer),
  public.kpi_maturity_snapshot(integer), public.kpi_save_maturity(integer,jsonb,integer) from public, anon;
grant execute on function qhse_policy_private.kpi_maturity_snapshot(integer), qhse_policy_private.save_kpi_maturity(integer,jsonb,integer),
  public.kpi_maturity_snapshot(integer), public.kpi_save_maturity(integer,jsonb,integer) to authenticated;

notify pgrst, 'reload schema';
