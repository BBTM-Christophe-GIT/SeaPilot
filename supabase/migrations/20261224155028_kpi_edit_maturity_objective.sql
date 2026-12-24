-- Keep the existing structured primary owner. Co-pilots are optional,
-- company-scoped labels and do not confer access to a person or vessel.
alter table public.qhse_policy_objectives add column additional_owners jsonb not null default '[]'
  check (jsonb_typeof(additional_owners) = 'array');

do $snapshot$
declare
  previous text := pg_get_functiondef('public.qhse_policy_snapshot()'::regprocedure);
  updated text;
begin
  updated := replace(previous, $old$'indicator_id',o.indicator_id$old$,
    $new$'indicator_id',o.indicator_id,'additional_owners',o.additional_owners$new$);
  if updated = previous then raise exception 'Unexpected QHSE snapshot projection'; end if;
  execute updated;
end $snapshot$;

create function qhse_policy_private.owner_names(p_primary text, p_others jsonb) returns text
language sql stable security invoker set search_path = '' as $$
  select concat_ws(' · ', nullif(btrim(p_primary), ''), string_agg(owner->>'label',' · ' order by pos))
  from jsonb_array_elements(p_others) with ordinality as owners(owner,pos);
$$;

-- Leave earlier immutable entries unchanged. New progress entries snapshot
-- all pilots, including when a follow-up is added from Policy itself.
create or replace function qhse_policy_private.snapshot_owner() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  select qhse_policy_private.owner_names(o.owner_label, o.additional_owners) into new.owner_label
  from public.qhse_policy_objectives o where o.id=new.objective_id and o.company_id=new.company_id;
  return new;
end $$;

-- Existing Policy editors do not send co-pilots. Keep them unless one was
-- promoted to primary owner by the same edit.
create function qhse_policy_private.remove_promoted_owner() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.additional_owners := (
    select coalesce(jsonb_agg(owner order by pos),'[]'::jsonb)
    from jsonb_array_elements(new.additional_owners) with ordinality as owners(owner,pos)
    where lower(owner->>'label') <> lower(btrim(new.owner_label))
      and not (owner->>'kind' = 'person' and new.owner_person_id is not null and (owner->>'id')::bigint = new.owner_person_id)
      and not (owner->>'kind' = 'vessel' and new.owner_vessel_id is not null and (owner->>'id')::bigint = new.owner_vessel_id)
  );
  return new;
end $$;
create trigger qhse_policy_primary_promotion before update of owner_label, owner_person_id, owner_vessel_id
  on public.qhse_policy_objectives for each row when (old.additional_owners <> '[]'::jsonb)
  execute function qhse_policy_private.remove_promoted_owner();

create function qhse_policy_private.resolve_additional_owners(
  p_requested jsonb, p_saved public.qhse_policy_objectives, p_previous public.qhse_policy_objectives
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  today_date date := (now() at time zone 'Europe/Paris')::date;
  result jsonb := '[]';
  item jsonb;
  kind text;
  owner_id bigint;
  label text;
  retained boolean;
begin
  if jsonb_typeof(p_requested) is distinct from 'array' then
    raise exception 'QHSE_POLICY_INVALID_OWNER' using errcode = '22023';
  end if;
  for item in select value from jsonb_array_elements(p_requested) loop
    kind := item->>'kind';
    if jsonb_typeof(item) <> 'object' or item - array['kind','id','label'] <> '{}'
      or kind is null or kind not in ('person','vessel','office')
      or jsonb_typeof(item->'label') is distinct from 'string'
      or (kind = 'office' and jsonb_typeof(item->'id') is distinct from 'null')
      or (kind <> 'office' and (jsonb_typeof(item->'id') is distinct from 'number' or item->>'id' !~ '^[1-9][0-9]*$')) then
      raise exception 'QHSE_POLICY_INVALID_OWNER' using errcode = '22023';
    end if;
    owner_id := (item->>'id')::bigint;
    -- The primary owner can also become a co-pilot. Do not lose existing
    -- assignments solely because a vessel or employee has left since then.
    retained := (kind = 'person' and p_previous.owner_person_id = owner_id)
      or (kind = 'vessel' and p_previous.owner_vessel_id = owner_id)
      or p_previous.additional_owners @> jsonb_build_array(jsonb_build_object('kind',kind,'id',owner_id));
    if kind = 'person' then
      select btrim(p.first_name||' '||p.last_name) into label from public.people p
       where p.company_id = p_saved.company_id and p.id = owner_id and (retained or
         (p.hired_on <= today_date and (p.departed_on is null or p.departed_on > today_date))
         or exists (select 1 from jsonb_array_elements(p.employment_periods) period
           where nullif(period->>'hiredOn','')::date <= today_date
             and coalesce(nullif(period->>'departedOn','')::date, 'infinity'::date) > today_date))
       for share;
    elsif kind = 'vessel' then
      select 'Équipages '||v.name into label from public.vessels v
       where v.company_id = p_saved.company_id and v.id = owner_id and v.asset_kind = 'vessel' and (retained or v.active)
       for share;
    else
      label := btrim(item->>'label');
    end if;
    if label is null or length(label) not between 1 and 200 or label !~ '[^[:space:]]'
      or lower(label) = lower(btrim(p_saved.owner_label))
      or (kind = 'person' and owner_id = p_saved.owner_person_id)
      or (kind = 'vessel' and owner_id = p_saved.owner_vessel_id)
      or exists(select 1 from jsonb_array_elements(result) prior
         where lower(prior->>'label') = lower(label)
            or (prior->>'kind'=kind and (prior->>'id')::bigint=owner_id)) then
      raise exception 'QHSE_POLICY_INVALID_OWNER' using errcode = '22023';
    end if;
    result := result || jsonb_build_array(jsonb_build_object('kind',kind,'id',owner_id,'label',label));
  end loop;
  return result;
end $$;
revoke all on function qhse_policy_private.owner_names(text,jsonb), qhse_policy_private.remove_promoted_owner(),
  qhse_policy_private.resolve_additional_owners(jsonb,public.qhse_policy_objectives,public.qhse_policy_objectives)
  from public, anon, authenticated;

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
  indicator text;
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
      or draft - array['taskId','id','expectedRevision','processId','title','description','ownerLabel','ownerKind',
        'ownerPersonId','ownerVesselId','dueOn','initialProgress','indicatorId','additionalOwners','followup'] <> '{}' then
      raise exception 'KPI_INVALID_OBJECTIVE' using errcode = '22023';
    end if;

    select pos - 1, incoming, prior into task_index, task, stored_task
      from jsonb_array_elements(p_config->'tasks') with ordinality as rows(incoming,pos)
      left join jsonb_array_elements(current_row.config->'tasks') prior on prior->>'id' = incoming->>'id'
      where incoming->>'id' = draft->>'taskId' and incoming->>'task' ~ '[^[:space:]]';
    if not found then raise exception 'KPI_INVALID_OBJECTIVE' using errcode = '22023'; end if;

    objective_id := null;
    previous := null;
    indicator := draft->>'indicatorId';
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
      -- Omission retains an existing indicator. Explicit JSON null detaches it.
      if not (draft ? 'indicatorId') then indicator := previous.indicator_id; end if;
    elsif task ? 'objectiveId' or stored_task ? 'objectiveId' or draft ?| array['expectedRevision','followup']
      or jsonb_typeof(draft->'initialProgress') is distinct from 'number'
      or jsonb_typeof(draft->'ownerKind') <> 'string' then
      raise exception 'KPI_INVALID_OBJECTIVE' using errcode = '22023';
    end if;

    objective_id := qhse_policy_private.save_objective_indicator(
      objective_id, (draft->>'processId')::uuid, draft->>'title', draft->>'description', draft->>'ownerLabel',
      (draft->>'dueOn')::date, (draft->>'initialProgress')::numeric, (draft->>'expectedRevision')::integer,
      draft->>'ownerKind', (draft->>'ownerPersonId')::bigint, (draft->>'ownerVesselId')::bigint, indicator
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
