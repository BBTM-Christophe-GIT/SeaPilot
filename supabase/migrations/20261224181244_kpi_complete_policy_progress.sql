-- Only a newly checked target can finish the task. Removing a target, editing
-- metadata or resaving a completed task after reassessment must not close it.
-- Leave invalid percentages untouched for the policy writers to reject.
create function qhse_policy_private.maturity_task_progress(
  p_year integer, p_task jsonb, p_previous jsonb, p_progress numeric
) returns numeric language sql stable security invoker set search_path = '' as $$
  select case when p_year = extract(year from now() at time zone 'Europe/Paris')::integer
    and p_progress between 0 and 100 and p_progress = round(p_progress, 2)
    and p_task->'goals' <> '[]' and (p_task->'done') @> (p_task->'goals')
    and (p_previous is null or p_previous->'goals' = '[]'
         or not ((p_previous->'done') @> (p_previous->'goals')))
    and not (coalesce(p_previous->'done', '[]'::jsonb) @> (p_task->'goals'))
    then 100 else p_progress end;
$$;
revoke all on function qhse_policy_private.maturity_task_progress(integer,jsonb,jsonb,numeric)
  from public, anon, authenticated;

-- Keep both RPCs, their permissions and optimistic revision checks intact.
do $writers$
declare
  previous text := pg_get_functiondef('qhse_policy_private.save_kpi_maturity_objectives(integer,jsonb,integer,jsonb)'::regprocedure);
  updated text;
  marker text;
begin
  -- Use the initial entry or the user's own follow-up (note, date, evidence)
  -- when available. They must never be followed by a second automatic entry.
  foreach marker in array array[$initial$(draft->>'initialProgress')::numeric$initial$, $followup$(followup->>'progress')::numeric$followup$] loop
    updated := replace(previous, marker,
      'qhse_policy_private.maturity_task_progress(p_year, task, stored_task, ' || marker || ')');
    if previous = updated then raise exception 'Expected policy progress write missing: %', marker; end if;
    previous := updated;
  end loop;
  execute updated;

  -- Both paths reach this point under the company lock, after link validation
  -- and only for editors of both modules. The internal policy writer records
  -- the remaining transitions without recursively rewriting the matrix.
  previous := pg_get_functiondef('qhse_policy_private.save_kpi_maturity(integer,jsonb,integer)'::regprocedure);
  marker := 'p_config := qhse_policy_private.complete_maturity_goals(company, p_config);';
  updated := replace(previous, marker, $complete$perform qhse_policy_private.add_objective_update(
      o.id, 100, (now() at time zone 'Europe/Paris')::date,
      'Tous les niveaux visés de la tâche sont réalisés.', o.revision
    )
    from jsonb_array_elements(p_config->'tasks') incoming
    left join jsonb_array_elements(current_row.config->'tasks') prior on prior->>'id' = incoming->>'id'
    join public.qhse_policy_objectives o on o.company_id = company and o.id = (incoming->>'objectiveId')::uuid
      and not o.archived and o.progress < 100
    join public.qhse_policy_processes a on a.company_id = company and a.id = o.process_id and not a.archived
    where qhse_policy_private.maturity_task_progress(p_year, incoming, prior, o.progress) = 100;
    $complete$ || marker);
  if previous = updated then raise exception 'Expected maturity normalization missing'; end if;
  execute updated;
end $writers$;

notify pgrst, 'reload schema';
