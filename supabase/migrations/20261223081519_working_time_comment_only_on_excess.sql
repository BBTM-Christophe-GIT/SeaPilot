-- Keep the existing entry permissions, correction exception and audit trail.
-- A warning about the remaining margin is not a duration overrun.
do $migration$
declare
  definition text := replace(pg_get_functiondef(
    'private.save_working_time_interval(bigint,timestamptz,timestamptz,text,bigint,text,text,bigint)'::regprocedure
  ), chr(13), '');
  previous constant text := $sql$    and recommendation->>'status' in ('alerte', 'non_conforme')$sql$;
begin
  if (length(definition) - length(replace(definition, previous, ''))) / length(previous) <> 1 then
    raise exception 'Expected interval comment guard missing or ambiguous';
  end if;
  execute replace(definition, previous, $sql$    and exists (
      -- The 24 h maxima can belong to a previous, closed work sequence.
      select 1 from jsonb_to_recordset(recommendation->'calculation_days')
        as d(work_starts_at timestamptz, work_ends_at timestamptz, work_seconds numeric)
      join public.planning_work_rest_policies policy on policy.id = (recommendation->>'policy_id')::bigint
      where d.work_starts_at < p_ends_at and d.work_ends_at > p_starts_at
        and (
          d.work_ends_at - d.work_starts_at > interval '12 hours'
          or (recommendation->>'status' = 'non_conforme' and (
            d.work_seconds > policy.max_work_24h * 3600
            or d.work_ends_at - d.work_starts_at > policy.max_amplitude_hours * interval '1 hour'
            or ((recommendation->'violation_codes') ? 'rest_interval'
              and d.work_seconds > policy.max_interval_between_rests_hours * 3600)
            or (recommendation->'violation_codes') ?| array['work_7d', 'night_work_24h']
          ))
        )
    )$sql$);
end;
$migration$;
