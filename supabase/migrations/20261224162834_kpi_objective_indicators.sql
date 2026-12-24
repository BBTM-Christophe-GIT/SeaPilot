-- The first key remains the legacy indicator_id. Store only the remaining keys,
-- so existing and archived objectives need no rewrite or backfill.
create function qhse_policy_private.valid_indicator_ids(p_ids text[]) returns boolean
language sql immutable strict security invoker set search_path = '' as $$
  select cardinality(p_ids) = 0 or (
    array_ndims(p_ids) = 1 and array_lower(p_ids, 1) = 1
    and p_ids <@ qhse_policy_private.kpi_indicator_ids()
    and cardinality(p_ids) = (select count(distinct value) from unnest(p_ids) ids(value))
  );
$$;
revoke all on function qhse_policy_private.valid_indicator_ids(text[]) from public, anon, authenticated;

alter table public.qhse_policy_objectives
  add column additional_indicator_ids text[] not null default '{}',
  add constraint qhse_policy_indicator_ids check (
    case when indicator_id is null then cardinality(additional_indicator_ids) = 0
         else qhse_policy_private.valid_indicator_ids(array_prepend(indicator_id, additional_indicator_ids)) end
  );

-- Keep the existing invoker's access checks and explicit projection intact.
do $snapshot$
declare
  previous text := pg_get_functiondef('public.qhse_policy_snapshot()'::regprocedure);
  updated text;
begin
  updated := replace(previous, $old$'indicator_id',o.indicator_id$old$,
    $new$'indicator_id',o.indicator_id,'indicator_ids',case when o.indicator_id is null then '{}'::text[]
         else array_prepend(o.indicator_id, o.additional_indicator_ids) end$new$);
  if updated = previous then raise exception 'Expected QHSE indicator projection missing'; end if;
  execute updated;
end $snapshot$;

-- The original metadata-only RPC leaves all links untouched. An explicit
-- single link replaces the entire selection, including when it is cleared.
create or replace function qhse_policy_private.save_objective_indicator(
  p_id uuid, p_process_id uuid, p_title text, p_description text, p_owner_label text, p_due_on date,
  p_initial_progress numeric, p_expected_revision integer, p_owner_kind text,
  p_owner_person_id bigint, p_owner_vessel_id bigint, p_indicator_id text
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  company bigint := public.current_planning_company_id();
  target_id uuid;
begin
  target_id := qhse_policy_private.save_objective(
    p_id, p_process_id, p_title, p_description, p_owner_label, p_due_on, p_initial_progress,
    p_expected_revision, p_owner_kind, p_owner_person_id, p_owner_vessel_id
  );
  update public.qhse_policy_objectives set indicator_id = p_indicator_id, additional_indicator_ids = '{}'
    where id = target_id and company_id = company;
  if not found then raise exception 'QHSE_POLICY_PERMISSION_DENIED' using errcode = '42501'; end if;
  return target_id;
end $$;

-- Policy and KPI writers share the same ordered list, catalogue and revision.
-- The policy writer takes the company lock, checks the role, resolves the
-- owner and records the initial history exactly once.
create function qhse_policy_private.save_objective_indicators(
  p_id uuid, p_process_id uuid, p_title text, p_description text, p_owner_label text, p_due_on date,
  p_initial_progress numeric, p_expected_revision integer, p_owner_kind text,
  p_owner_person_id bigint, p_owner_vessel_id bigint, p_indicator_ids text[]
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  company bigint := public.current_planning_company_id();
  target_id uuid;
begin
  if auth.uid() is null or qhse_policy_private.can_access(company, true) is not true then
    raise exception 'QHSE_POLICY_PERMISSION_DENIED' using errcode = '42501';
  end if;
  if qhse_policy_private.valid_indicator_ids(p_indicator_ids) is not true then
    raise exception 'QHSE_POLICY_INVALID_INDICATORS' using errcode = '22023';
  end if;
  target_id := qhse_policy_private.save_objective(
    p_id, p_process_id, p_title, p_description, p_owner_label, p_due_on, p_initial_progress,
    p_expected_revision, p_owner_kind, p_owner_person_id, p_owner_vessel_id
  );
  update public.qhse_policy_objectives
    set indicator_id = p_indicator_ids[1], additional_indicator_ids = p_indicator_ids[2:]
    where id = target_id and company_id = company;
  if not found then raise exception 'QHSE_POLICY_PERMISSION_DENIED' using errcode = '42501'; end if;
  return target_id;
end $$;

create function public.qhse_policy_save_objective_indicators(
  p_id uuid, p_process_id uuid, p_title text, p_description text, p_owner_label text, p_due_on date,
  p_initial_progress numeric, p_expected_revision integer, p_owner_kind text,
  p_owner_person_id bigint, p_owner_vessel_id bigint, p_indicator_ids text[]
) returns uuid language sql security invoker set search_path = '' as $$
  select qhse_policy_private.save_objective_indicators(
    p_id, p_process_id, p_title, p_description, p_owner_label, p_due_on, p_initial_progress,
    p_expected_revision, p_owner_kind, p_owner_person_id, p_owner_vessel_id, p_indicator_ids
  );
$$;
revoke all on function
  qhse_policy_private.save_objective_indicators(uuid,uuid,text,text,text,date,numeric,integer,text,bigint,bigint,text[]),
  public.qhse_policy_save_objective_indicators(uuid,uuid,text,text,text,date,numeric,integer,text,bigint,bigint,text[])
  from public, anon;
grant execute on function
  qhse_policy_private.save_objective_indicators(uuid,uuid,text,text,text,date,numeric,integer,text,bigint,bigint,text[]),
  public.qhse_policy_save_objective_indicators(uuid,uuid,text,text,text,date,numeric,integer,text,bigint,bigint,text[])
  to authenticated;

-- Keep the existing RPC and its grants. The annual matrix, the policy entry,
-- and any follow-up with evidence must succeed or roll back together.
create or replace function qhse_policy_private.save_kpi_maturity_objectives(
  p_year integer, p_config jsonb, p_expected_revision integer, p_objectives jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  company bigint := public.current_planning_company_id();
  current_row qhse_policy_private.kpi_maturity;
  draft jsonb;
  task_index integer;
  objective_id uuid;
  task jsonb;
  stored_task jsonb;
  indicators text[];
  previous public.qhse_policy_objectives;
  saved public.qhse_policy_objectives;
  followup jsonb;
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
  if exists (
    select 1 from jsonb_array_elements(p_objectives) group by value->>'taskId' having count(*) > 1
  ) then raise exception 'KPI_INVALID_OBJECTIVE' using errcode = '22023'; end if;

  for draft in select value from jsonb_array_elements(p_objectives) loop
    if jsonb_typeof(draft) <> 'object' or jsonb_typeof(draft->'taskId') is distinct from 'string'
      or jsonb_typeof(draft->'processId') is distinct from 'string'
      or jsonb_typeof(draft->'title') is distinct from 'string'
      or not (draft ? 'ownerKind') or jsonb_typeof(draft->'ownerKind') not in ('string','null')
      or jsonb_typeof(draft->'ownerLabel') not in ('string','null')
      or jsonb_typeof(draft->'description') not in ('string','null')
      or jsonb_typeof(draft->'ownerPersonId') not in ('number','null')
      or jsonb_typeof(draft->'ownerVesselId') not in ('number','null')
      or jsonb_typeof(draft->'dueOn') not in ('string','null')
      or jsonb_typeof(draft->'indicatorId') not in ('string','null')
      or jsonb_typeof(draft->'indicatorIds') <> 'array'
      or (draft ? 'indicatorIds' and draft ? 'indicatorId')
      or draft - array['taskId','id','expectedRevision','processId','title','description','ownerLabel','ownerKind',
        'ownerPersonId','ownerVesselId','dueOn','initialProgress','indicatorId','indicatorIds','additionalOwners','followup'] <> '{}' then
      raise exception 'KPI_INVALID_OBJECTIVE' using errcode = '22023';
    end if;

    select pos - 1, incoming, prior into task_index, task, stored_task
      from jsonb_array_elements(p_config->'tasks') with ordinality as rows(incoming,pos)
      left join jsonb_array_elements(current_row.config->'tasks') prior on prior->>'id' = incoming->>'id'
      where incoming->>'id' = draft->>'taskId' and incoming->>'task' ~ '[^[:space:]]';
    if not found then raise exception 'KPI_INVALID_OBJECTIVE' using errcode = '22023'; end if;

    objective_id := null;
    previous := null;
    if draft ? 'id' then
      -- The objective may be newly attached to this task. Its ID must match
      -- the requested matrix, and its own revision is checked by the writer.
      if jsonb_typeof(draft->'id') is distinct from 'string'
        or draft->>'id' is distinct from task->>'objectiveId'
        or jsonb_typeof(draft->'expectedRevision') is distinct from 'number'
        or draft->>'expectedRevision' !~ '^[1-9][0-9]*$'
        or jsonb_typeof(draft->'initialProgress') is distinct from 'null' then
        raise exception 'KPI_INVALID_OBJECTIVE' using errcode = '22023';
      end if;
      objective_id := (draft->>'id')::uuid;
      select o.* into previous from public.qhse_policy_objectives o
        join public.qhse_policy_processes a on a.company_id = o.company_id and a.id = o.process_id
        where o.id = objective_id and o.company_id = company and not o.archived and not a.archived
        for update of o;
      if not found then raise exception 'KPI_INVALID_OBJECTIVE' using errcode = '22023'; end if;
    elsif task ? 'objectiveId' or stored_task ? 'objectiveId' or draft ?| array['expectedRevision','followup']
      or jsonb_typeof(draft->'initialProgress') is distinct from 'number'
      or jsonb_typeof(draft->'ownerKind') <> 'string' then
      raise exception 'KPI_INVALID_OBJECTIVE' using errcode = '22023';
    end if;

    -- A list replaces all links. A legacy null clears them. Only omission
    -- keeps a previous selection. Always reset this value for the next task.
    if draft ? 'indicatorIds' then
      indicators := array(select value from jsonb_array_elements_text(draft->'indicatorIds')
        with ordinality as ids(value, pos) order by pos);
    elsif draft ? 'indicatorId' then
      indicators := case when draft->>'indicatorId' is null then '{}'::text[] else array[draft->>'indicatorId'] end;
    elsif previous.indicator_id is not null then
      indicators := array_prepend(previous.indicator_id, previous.additional_indicator_ids);
    else
      indicators := '{}';
    end if;
    objective_id := qhse_policy_private.save_objective_indicators(
      objective_id, (draft->>'processId')::uuid, draft->>'title', draft->>'description', draft->>'ownerLabel',
      (draft->>'dueOn')::date, (draft->>'initialProgress')::numeric, (draft->>'expectedRevision')::integer,
      draft->>'ownerKind', (draft->>'ownerPersonId')::bigint, (draft->>'ownerVesselId')::bigint, indicators
    );
    select o.* into strict saved from public.qhse_policy_objectives o where o.company_id = company and o.id = objective_id;

    if draft ? 'additionalOwners' then
      update public.qhse_policy_objectives o
        set additional_owners = qhse_policy_private.resolve_additional_owners(draft->'additionalOwners', saved, previous)
        where o.id = objective_id and o.company_id = company returning o.* into strict saved;
    end if;

    if draft ? 'followup' then
      followup := draft->'followup';
      if jsonb_typeof(followup) <> 'object'
        or jsonb_typeof(followup->'progress') is distinct from 'number'
        or jsonb_typeof(followup->'occurredOn') is distinct from 'string'
        or followup->>'occurredOn' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        or jsonb_typeof(followup->'note') is distinct from 'string'
        or jsonb_typeof(followup->'uploadIds') is distinct from 'array'
        or followup - array['progress','occurredOn','note','uploadIds'] <> '{}' then
        raise exception 'KPI_INVALID_FOLLOWUP' using errcode = '22023';
      end if;
      perform qhse_policy_private.add_update_with_attachments(
        objective_id, (followup->>'progress')::numeric, (followup->>'occurredOn')::date,
        followup->>'note', saved.revision,
        array(select token::uuid from jsonb_array_elements_text(followup->'uploadIds') as uploads(token))
      );
    end if;

    -- The policy title is limited to 250 characters. Never truncate a longer
    -- source task when the compact objective title or the responsible changes.
    p_config := jsonb_set(p_config, array['tasks', task_index::text], task || jsonb_build_object(
      'objectiveId', objective_id, 'pilot', qhse_policy_private.owner_names(saved.owner_label, saved.additional_owners),
      'task', case when length(stored_task->>'task') > 250 then stored_task->>'task'
                   when length(task->>'task') > 250 then task->>'task'
                   else saved.title end
    ));
  end loop;
  new_revision := qhse_policy_private.save_kpi_maturity(p_year, p_config, p_expected_revision);
  return jsonb_build_object('config', p_config, 'revision', new_revision);
exception when check_violation or invalid_text_representation or invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range then
  raise exception 'KPI_INVALID_OBJECTIVE' using errcode = '22023';
end $$;

notify pgrst, 'reload schema';
