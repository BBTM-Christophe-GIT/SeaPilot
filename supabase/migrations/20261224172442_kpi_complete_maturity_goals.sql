-- Complete only the targeted levels. Existing checks (including manual checks
-- outside the targets), task order and all other matrix fields survive intact.
create function qhse_policy_private.complete_maturity_goals(
  p_company bigint, p_config jsonb, p_objective uuid default null
) returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_set(p_config, '{tasks}', coalesce(jsonb_agg(
    case when axis.id is null or (task->'done') @> (task->'goals') then task
    else jsonb_set(task, '{done}', (task->'done') || (
      select jsonb_agg(goal order by goal_pos)
      from jsonb_array_elements_text(task->'goals') with ordinality as targets(goal, goal_pos)
      where not (task->'done' ? goal)
    )) end order by pos
  ), '[]'::jsonb))
  from jsonb_array_elements(p_config->'tasks') with ordinality as rows(task, pos)
  left join public.qhse_policy_objectives o on o.company_id = p_company and o.id = (task->>'objectiveId')::uuid
    and (p_objective is null or o.id = p_objective) and not o.archived and o.progress = 100
  left join public.qhse_policy_processes axis on axis.company_id = p_company and axis.id = o.process_id and not axis.archived;
$$;
revoke all on function qhse_policy_private.complete_maturity_goals(bigint,jsonb,uuid) from public, anon, authenticated;

-- A combined matrix + follow-up save already owns the company lock. Normalize
-- once, after validating links and revisions, and return the actual stored data.
-- No trigger may advance the matrix revision in the middle of that transaction.
do $writers$
declare
  previous text := pg_get_functiondef('qhse_policy_private.save_kpi_maturity(integer,jsonb,integer)'::regprocedure);
  updated text;
  marker text := 'insert into qhse_policy_private.kpi_maturity(company_id, year, config, revision, updated_by)';
begin
  updated := replace(previous, marker, $normalize$if p_year = extract(year from now() at time zone 'Europe/Paris')::integer
    and qhse_policy_private.can_access(company, true) then
    p_config := qhse_policy_private.complete_maturity_goals(company, p_config);
  end if;
  $normalize$ || marker);
  if previous = updated then raise exception 'Expected maturity write missing'; end if;
  execute updated;

  previous := pg_get_functiondef('qhse_policy_private.save_kpi_maturity_objectives(integer,jsonb,integer,jsonb)'::regprocedure);
  marker := 'new_revision := qhse_policy_private.save_kpi_maturity(p_year, p_config, p_expected_revision);';
  updated := replace(previous, marker, marker || $readback$
  select m.config into strict p_config from qhse_policy_private.kpi_maturity m
    where m.company_id = company and m.year = p_year and m.revision = new_revision;$readback$);
  if previous = updated then raise exception 'Expected combined maturity write missing'; end if;
  execute updated;
end $writers$;

-- Only standalone policy RPCs follow this path. The existing attachment writer
-- checks policy permissions, locks the company and records one history entry.
create function qhse_policy_private.record_policy_progress(
  p_objective_id uuid, p_progress numeric, p_occurred_on date, p_note text,
  p_expected_revision integer, p_upload_ids uuid[]
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  company bigint := public.current_planning_company_id();
  campaign integer := extract(year from now() at time zone 'Europe/Paris')::integer;
  update_id uuid;
  existing jsonb;
  completed jsonb;
begin
  update_id := qhse_policy_private.add_update_with_attachments(
    p_objective_id, p_progress, p_occurred_on, p_note, p_expected_revision, p_upload_ids
  );
  if p_progress = 100 and qhse_policy_private.can_access(company, true)
    and qhse_policy_private.can_access_kpi(company) then
    select m.config into existing from qhse_policy_private.kpi_maturity m
      where m.company_id = company and m.year = campaign
        and exists (select 1 from jsonb_array_elements(m.config->'tasks') task
          where (task->>'objectiveId')::uuid = p_objective_id)
      for update;
    if found then
      completed := qhse_policy_private.complete_maturity_goals(company, existing, p_objective_id);
      if completed is distinct from existing then
        update qhse_policy_private.kpi_maturity set config = completed, revision = revision + 1,
          updated_at = clock_timestamp(), updated_by = auth.uid()
          where company_id = company and year = campaign;
      end if;
    end if;
  end if;
  return update_id;
end $$;
revoke all on function qhse_policy_private.record_policy_progress(uuid,numeric,date,text,integer,uuid[]) from public, anon;
grant execute on function qhse_policy_private.record_policy_progress(uuid,numeric,date,text,integer,uuid[]) to authenticated;

create or replace function public.qhse_policy_add_objective_update(
  p_objective_id uuid, p_progress numeric, p_occurred_on date, p_note text, p_expected_revision integer
) returns uuid language sql security invoker set search_path = '' as $$
  select qhse_policy_private.record_policy_progress(p_objective_id,p_progress,p_occurred_on,p_note,p_expected_revision,'{}');
$$;
create or replace function public.qhse_policy_add_objective_update_with_attachments(
  p_objective_id uuid, p_progress numeric, p_occurred_on date, p_note text, p_expected_revision integer, p_upload_ids uuid[]
) returns uuid language sql security invoker set search_path = '' as $$
  select qhse_policy_private.record_policy_progress(p_objective_id,p_progress,p_occurred_on,p_note,p_expected_revision,p_upload_ids);
$$;

notify pgrst, 'reload schema';
