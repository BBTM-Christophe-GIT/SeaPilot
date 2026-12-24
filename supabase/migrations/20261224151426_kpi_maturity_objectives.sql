-- Extend the existing matrix constraint in place. The former payload remains
-- valid, and an objective can only belong to one nonempty task per campaign.
do $validator$
declare
  previous text := pg_get_functiondef('qhse_policy_private.valid_kpi_maturity(jsonb)'::regprocedure);
  updated text;
begin
  updated := replace(previous, $old$'task','pilot','goals','done']$old$,
    $new$'task','pilot','goals','done','objectiveId']$new$);
  if updated = previous then raise exception 'Unexpected task field list'; end if;
  previous := updated;
  updated := replace(previous, $old$for item in select value from jsonb_array_elements(p_config->'tasks') loop$old$,
  $new$if exists (
    select 1 from jsonb_array_elements(p_config->'tasks') where value ? 'objectiveId'
    group by value->>'objectiveId' having count(*) > 1
  ) then return false; end if;
  for item in select value from jsonb_array_elements(p_config->'tasks') loop
    if item ? 'objectiveId' and (
      jsonb_typeof(item->'objectiveId') is distinct from 'string'
      or item->>'objectiveId' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or item->>'task' !~ '[^[:space:]]'
    ) then return false; end if;$new$);
  if updated = previous then raise exception 'Unexpected task validation loop'; end if;
  execute updated;
end $validator$;

create or replace function qhse_policy_private.kpi_maturity_snapshot(p_year integer) returns jsonb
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
  if current_row.config is not null and qhse_policy_private.can_access(company) is not true then
    current_row.config := jsonb_set(current_row.config, '{tasks}', (
      select coalesce(jsonb_agg(task - 'objectiveId' order by pos), '[]'::jsonb)
      from jsonb_array_elements(current_row.config->'tasks') with ordinality as rows(task,pos)
    ));
  end if;
  return jsonb_build_object('config', current_row.config, 'revision', coalesce(current_row.revision, 0),
    'can_edit', public.has_any_role(array['admin','direction']));
end $$;

-- Existing writer: manage references only. The policy's objective and history
-- always survive the removal of a task or the replacement of its link.
create or replace function qhse_policy_private.save_kpi_maturity(p_year integer, p_config jsonb, p_expected_revision integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  company bigint := public.current_planning_company_id();
  current_row qhse_policy_private.kpi_maturity;
  new_revision integer;
begin
  if auth.uid() is null or qhse_policy_private.can_access_kpi(company) is not true
    or public.has_any_role(array['admin','direction']) is not true then
    raise exception 'KPI_PERMISSION_DENIED' using errcode = '42501';
  end if;
  if p_year is null or p_year not between 1 and 9999 or qhse_policy_private.valid_kpi_maturity(p_config) is not true then
    raise exception 'KPI_INVALID_MATURITY' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(company::text||':qhse-policy-processes',0));
  select * into current_row from qhse_policy_private.kpi_maturity where company_id = company and year = p_year for update;
  if p_expected_revision is distinct from coalesce(current_row.revision, 0) then
    raise exception 'KPI_REVISION_CHANGED' using errcode = '40001';
  end if;

  if qhse_policy_private.can_access(company, true) is not true then
    -- Restricted clients receive no objective IDs. Preserve hidden links by
    -- stable task ID when they change levels, ordering or completion.
    if exists (select 1 from jsonb_array_elements(p_config->'tasks') where value ? 'objectiveId')
      or exists (
        select 1 from jsonb_array_elements(current_row.config->'tasks') old_task
        where old_task ? 'objectiveId' and not exists (
          select 1 from jsonb_array_elements(p_config->'tasks') task
          where task->>'id' = old_task->>'id' and task->>'processId' = old_task->>'processId'
            and task->>'task' ~ '[^[:space:]]'
        )
      ) then raise exception 'KPI_PERMISSION_DENIED' using errcode = '42501'; end if;
    p_config := jsonb_set(p_config, '{tasks}', (
      select coalesce(jsonb_agg(case when old_task ? 'objectiveId'
        then task || jsonb_build_object('objectiveId', old_task->'objectiveId')
        else task end order by pos), '[]'::jsonb)
      from jsonb_array_elements(p_config->'tasks') with ordinality as rows(task,pos)
      left join jsonb_array_elements(current_row.config->'tasks') old_task on old_task->>'id' = task->>'id'
    ));
  end if;

  -- Never accept a foreign objective. An existing reference may survive
  -- archival, but must not be assigned to another task or KPI process.
  if exists (
    select 1 from jsonb_array_elements(p_config->'tasks') task
    left join jsonb_array_elements(current_row.config->'tasks') old_task on old_task->>'id' = task->>'id'
    left join public.qhse_policy_objectives o on o.company_id = company and o.id = (task->>'objectiveId')::uuid
    left join public.qhse_policy_processes a on a.company_id = company and a.id = o.process_id
    where task ? 'objectiveId' and (a.id is null or (
      (o.archived or a.archived) and (task->>'objectiveId' is distinct from old_task->>'objectiveId'
                                      or task->>'processId' is distinct from old_task->>'processId')
    ))
  ) then raise exception 'KPI_INVALID_OBJECTIVE' using errcode = '22023'; end if;

  insert into qhse_policy_private.kpi_maturity(company_id, year, config, revision, updated_by)
    values(company, p_year, p_config, p_expected_revision + 1, auth.uid())
    on conflict(company_id, year) do update set config = excluded.config, revision = excluded.revision,
      updated_at = clock_timestamp(), updated_by = excluded.updated_by
    returning revision into new_revision;
  return new_revision;
end $$;

-- One transaction creates the initial policy entries, then saves their UUIDs
-- on the original task rows. Any failure rolls back every entry and its history.
create function qhse_policy_private.save_kpi_maturity_objectives(
  p_year integer, p_config jsonb, p_expected_revision integer, p_objectives jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  company bigint := public.current_planning_company_id();
  current_row qhse_policy_private.kpi_maturity;
  draft jsonb;
  task_index integer;
  objective_id uuid;
  pilot text;
  new_revision integer;
begin
  if auth.uid() is null or qhse_policy_private.can_access_kpi(company) is not true
    or qhse_policy_private.can_access(company, true) is not true then
    raise exception 'KPI_PERMISSION_DENIED' using errcode = '42501';
  end if;
  if p_year is null or p_year not between 1 and 9999 or qhse_policy_private.valid_kpi_maturity(p_config) is not true
    or jsonb_typeof(p_objectives) is distinct from 'array' then
    raise exception 'KPI_INVALID_MATURITY' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(company::text||':qhse-policy-processes',0));
  select * into current_row from qhse_policy_private.kpi_maturity where company_id = company and year = p_year for update;
  if p_expected_revision is distinct from coalesce(current_row.revision, 0) then
    raise exception 'KPI_REVISION_CHANGED' using errcode = '40001';
  end if;
  for draft in select value from jsonb_array_elements(p_objectives) loop
    if jsonb_typeof(draft) <> 'object' or jsonb_typeof(draft->'taskId') is distinct from 'string'
      or jsonb_typeof(draft->'processId') is distinct from 'string'
      or jsonb_typeof(draft->'title') is distinct from 'string'
      or jsonb_typeof(draft->'ownerKind') is distinct from 'string'
      or jsonb_typeof(draft->'ownerLabel') not in ('string','null')
      or jsonb_typeof(draft->'description') not in ('string','null')
      or jsonb_typeof(draft->'ownerPersonId') not in ('number','null')
      or jsonb_typeof(draft->'ownerVesselId') not in ('number','null')
      or jsonb_typeof(draft->'dueOn') not in ('string','null')
      or jsonb_typeof(draft->'indicatorId') not in ('string','null')
      or jsonb_typeof(draft->'initialProgress') is distinct from 'number'
      or draft - array['taskId','processId','title','description','ownerLabel','ownerKind',
        'ownerPersonId','ownerVesselId','dueOn','initialProgress','indicatorId'] <> '{}' then
      raise exception 'KPI_INVALID_OBJECTIVE' using errcode = '22023';
    end if;
    select pos - 1 into task_index from jsonb_array_elements(p_config->'tasks') with ordinality as rows(task,pos)
    where task->>'id' = draft->>'taskId' and not (task ? 'objectiveId') and task->>'task' ~ '[^[:space:]]';
    if not found or exists (
      select 1 from jsonb_array_elements(current_row.config->'tasks') task
      where task->>'id' = draft->>'taskId' and task ? 'objectiveId'
    ) then raise exception 'KPI_INVALID_OBJECTIVE' using errcode = '22023'; end if;

    objective_id := qhse_policy_private.save_objective_indicator(
      null, (draft->>'processId')::uuid, draft->>'title', draft->>'description', draft->>'ownerLabel',
      (draft->>'dueOn')::date, (draft->>'initialProgress')::numeric, null, draft->>'ownerKind',
      (draft->>'ownerPersonId')::bigint, (draft->>'ownerVesselId')::bigint, draft->>'indicatorId'
    );
    select o.owner_label into strict pilot from public.qhse_policy_objectives o where o.company_id = company and o.id = objective_id;
    p_config := jsonb_set(p_config, array['tasks', task_index::text],
      (p_config->'tasks'->task_index) || jsonb_build_object('objectiveId', objective_id, 'pilot', pilot));
  end loop;
  new_revision := qhse_policy_private.save_kpi_maturity(p_year, p_config, p_expected_revision);
  return jsonb_build_object('config', p_config, 'revision', new_revision);
exception when check_violation or invalid_text_representation or invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range then
  raise exception 'KPI_INVALID_OBJECTIVE' using errcode = '22023';
end $$;

create function public.kpi_save_maturity_objectives(
  p_year integer, p_config jsonb, p_expected_revision integer, p_objectives jsonb
) returns jsonb language sql security invoker set search_path = '' as $$
  select qhse_policy_private.save_kpi_maturity_objectives(p_year, p_config, p_expected_revision, p_objectives);
$$;
revoke all on function qhse_policy_private.save_kpi_maturity_objectives(integer,jsonb,integer,jsonb),
  public.kpi_save_maturity_objectives(integer,jsonb,integer,jsonb) from public, anon;
grant execute on function qhse_policy_private.save_kpi_maturity_objectives(integer,jsonb,integer,jsonb),
  public.kpi_save_maturity_objectives(integer,jsonb,integer,jsonb) to authenticated;

notify pgrst, 'reload schema';
