-- Internal aggregate for the company/ship authorization enforced by the radar RPC.
-- Keep the presence rules aligned with private.emergency_exercises_performance.
create function private.radar_exercise_scores(p_company bigint, p_vessels bigint[], p_today date)
returns jsonb
language sql stable security invoker set search_path = ''
as $function$
  with bounds as (
    select date_trunc('year', p_today::timestamp)::date as first_on,
      p_today as last_on,
      extract(month from p_today)::integer as current_month
  ), requested_vessels as (
    select distinct requested.id
    from unnest(p_vessels) requested(id)
    where requested.id is not null
  ), allowed_vessels as materialized (
    select vessel.id
    from public.vessels vessel
    join requested_vessels requested on requested.id = vessel.id
    where vessel.company_id = p_company and vessel.active and vessel.asset_kind = 'vessel'
  ), exercise_types as materialized (
    select exercise.key,
      case when exercise.key in ('fire-protection', 'abandon-ship') then 1 else 2 end as cadence_months
    from public.emergency_exercise_types exercise
    where exercise.active and exercise.key <> 'tbt'
  ), candidate_people as (
    -- Find the people who could contribute to these units, then check their
    -- planning data across every company vessel before attributing presence.
    select assignment.crew_person_id as person_id
    from public.planning_assignments assignment
    join allowed_vessels vessel on vessel.id = assignment.vessel_id
    cross join bounds b
    where assignment.company_id = p_company and assignment.confirmation_status = 'confirmed'
      and assignment.starts_on <= b.last_on and assignment.ends_on >= b.first_on
      and b.last_on >= b.first_on
    union
    select period.person_id
    from public.planning_periods period
    join allowed_vessels vessel on vessel.id = period.vessel_id
    cross join bounds b
    where period.company_id = p_company and period.starts_on <= b.last_on
      and period.ends_on >= b.first_on and b.last_on >= b.first_on
    union
    select day.person_id
    from public.planning_days day
    join allowed_vessels vessel on vessel.id = day.vessel_id
    cross join bounds b
    where day.company_id = p_company and day.work_date between b.first_on and b.last_on
      and day.source_label is distinct from 'seapilot-vessel-location'
  ), allowed_people as materialized (
    select person.id, person.hired_on, person.departed_on, person.employment_periods
    from public.people person
    join candidate_people candidate on candidate.person_id = person.id
    where person.company_id = p_company and person.employment_population = 'offshore'
  ), employment as materialized (
    select person.id, (period->>'hiredOn')::date as hired_on,
      nullif(period->>'departedOn', '')::date as departed_on
    from allowed_people person
    cross join lateral jsonb_array_elements(
      case when jsonb_array_length(person.employment_periods) > 0 then person.employment_periods
        else jsonb_build_array(jsonb_build_object('hiredOn', person.hired_on, 'departedOn', person.departed_on)) end
    ) period
    where coalesce(period->>'hiredOn', '') <> ''
  ), assignment_days as (
    -- A captain named as responsible for the assignment is not onboard evidence.
    select assignment.crew_person_id as person_id, assignment.vessel_id, day.on_day::date as on_day,
      assignment.id as source_id, assignment.updated_at,
      coalesce(nullif(trim(assignment.status_label), ''), 'En Mer') as status
    from public.planning_assignments assignment
    join allowed_people person on person.id = assignment.crew_person_id
    join public.vessels vessel on vessel.id = assignment.vessel_id and vessel.company_id = p_company
    cross join bounds b
    cross join lateral generate_series(
      greatest(b.first_on, coalesce((assignment.starts_at at time zone 'Europe/Paris')::date, assignment.starts_on))::timestamp,
      least(b.last_on, coalesce(((assignment.ends_at - interval '1 microsecond') at time zone 'Europe/Paris')::date, assignment.ends_on))::timestamp,
      interval '1 day'
    ) day(on_day)
    where assignment.company_id = p_company and assignment.confirmation_status = 'confirmed'
      and assignment.starts_on <= b.last_on and assignment.ends_on >= b.first_on
  ), selected_assignments as materialized (
    select distinct on (person_id, vessel_id, on_day) *
    from assignment_days
    order by person_id, vessel_id, on_day, updated_at desc, source_id desc
  ), period_days as (
    select period.person_id, period.vessel_id, day.on_day::date as on_day, 1 as priority,
      period.id as source_id, period.updated_at, period.sailor_status as status
    from public.planning_periods period
    join allowed_people person on person.id = period.person_id
    cross join bounds b
    cross join lateral generate_series(greatest(b.first_on, period.starts_on)::timestamp,
      least(b.last_on, period.ends_on)::timestamp, interval '1 day') day(on_day)
    where period.company_id = p_company and period.starts_on <= b.last_on and period.ends_on >= b.first_on
      and (period.vessel_id is null or exists (
        select 1 from public.vessels vessel where vessel.id = period.vessel_id and vessel.company_id = p_company
      ))
  ), daily_states as (
    select day.person_id, day.vessel_id, day.work_date as on_day, 3 as priority,
      day.id as source_id, day.updated_at, coalesce(nullif(trim(day.sailor_status), ''), day.day_status) as status
    from public.planning_days day
    join allowed_people person on person.id = day.person_id
    cross join bounds b
    where day.company_id = p_company and day.work_date between b.first_on and b.last_on
      and day.source_label is distinct from 'seapilot-vessel-location'
      and (day.vessel_id is null or exists (
        select 1 from public.vessels vessel where vessel.id = day.vessel_id and vessel.company_id = p_company
      ))
      and (day.source_label is distinct from 'seapilot-assignment-note' or exists (
        select 1 from selected_assignments assignment
        where assignment.person_id = day.person_id and assignment.vessel_id = day.vessel_id
          and assignment.on_day = day.work_date and day.slot365 = 'assignment:' || assignment.source_id::text
      ))
  ), sources as (
    select * from period_days
    union all
    select person_id, vessel_id, on_day, 2, source_id, updated_at, status from selected_assignments
    union all
    select * from daily_states
  ), latest_sources as (
    select distinct on (person_id, vessel_id, on_day, priority) *
    from sources
    order by person_id, vessel_id, on_day, priority, updated_at desc, source_id desc
  ), prioritized_sources as (
    select source.*, max(priority) over (partition by person_id, on_day) as effective_priority,
      regexp_replace(translate(upper(coalesce(status, '')), 'ÀÁÂÃÄÅÇÈÉÊËÌÍÎÏÑÒÓÔÕÖÙÚÛÜÝ',
        'AAAAAACEEEEIIIINOOOOOUUUUY'), '[^A-Z0-9]+', '', 'g') as normalized_status
    from latest_sources source
  ), effective_days as (
    select person_id, on_day, min(vessel_id) as vessel_id
    from prioritized_sources
    where priority = effective_priority
    group by person_id, on_day
    having count(distinct vessel_id) = 1 and bool_and(vessel_id is not null)
      and bool_and(normalized_status in ('ENMER', 'EMBARQUE', 'EMBARQUEMENT', 'TRAVAILLE'))
  ), presence_days as materialized (
    select day.person_id, day.vessel_id, day.on_day, extract(month from day.on_day)::integer as month
    from effective_days day
    join allowed_vessels vessel on vessel.id = day.vessel_id
    where exists (
      select 1 from employment employee
      where employee.id = day.person_id and employee.hired_on <= day.on_day
        and (employee.departed_on is null or employee.departed_on > day.on_day)
    ) and not exists (
      select 1 from public.planning_absences absence
      where absence.company_id = p_company and absence.person_id = day.person_id
        and absence.status = 'approved'
        and day.on_day between (absence.starts_at at time zone 'Europe/Paris')::date
          and ((absence.ends_at - interval '1 microsecond') at time zone 'Europe/Paris')::date
    )
  ), unit_months as (
    select distinct person_id, vessel_id, month
    from presence_days
  ), report_participations as materialized (
    -- Reuse the same eligible person/DPR pairs for coverage and TBT.
    select distinct day.person_id, day.vessel_id, day.month, report.id as report_id
    from presence_days day
    join public.dpr_reports report
      on report.company_id = p_company and report.vessel_id = day.vessel_id and report.report_date = day.on_day
      and report.deleted_at is null and report.status in ('submitted', 'validated')
    join public.dpr_crew_members crew
      on crew.company_id = report.company_id and crew.dpr_id = report.id and crew.person_id = day.person_id
  ), covered_months as (
    -- Coverage is boolean. Multiple DPRs or crew functions cannot add obligations.
    select distinct participation.person_id, participation.vessel_id, participation.month, exercise.exercise_type_key as key
    from report_participations participation
    join public.dpr_emergency_exercises exercise
      on exercise.company_id = p_company and exercise.dpr_id = participation.report_id
    join exercise_types active_type on active_type.key = exercise.exercise_type_key
  ), vessel_tbt as (
    select participation.vessel_id, count(*) as tbt
    from report_participations participation
    where exists (
      select 1 from public.dpr_hse_actions action
      where action.company_id = p_company and action.dpr_id = participation.report_id and action.tbt_performed
    )
    group by participation.vessel_id
  ), obligations as materialized (
    -- Month buckets are fixed to the civil year, including Jan–Feb, Mar–Apr, etc.
    -- The current month cannot contribute to any closed obligation.
    select unit.person_id, unit.vessel_id, exercise.key, (unit.month - 1) / exercise.cadence_months as period,
      bool_or(evidence.key is not null) as covered
    from unit_months unit
    cross join exercise_types exercise
    cross join bounds b
    left join covered_months evidence
      on evidence.person_id = unit.person_id and evidence.vessel_id = unit.vessel_id
      and evidence.month = unit.month and evidence.key = exercise.key
    where ((unit.month - 1) / exercise.cadence_months + 1) * exercise.cadence_months < b.current_month
    group by unit.person_id, unit.vessel_id, exercise.key, (unit.month - 1) / exercise.cadence_months
  ), criterion_totals as (
    select vessel_id, key, count(*) as closed, count(*) filter (where covered) as covered
    from obligations
    group by vessel_id, key
  ), vessel_totals as (
    select vessel_id, count(*) as closed, count(*) filter (where covered) as covered,
      count(distinct person_id) as people
    from obligations
    group by vessel_id
  ), vessel_criteria as (
    select vessel.id,
      jsonb_object_agg(exercise.key, round(100.0 * totals.covered / nullif(totals.closed, 0))) as criteria,
      jsonb_object_agg(exercise.key,
        coalesce(round(100.0 * totals.closed / nullif(vessel_totals.closed, 0), 2), 0)) as weights
    from requested_vessels vessel
    cross join exercise_types exercise
    left join criterion_totals totals on totals.vessel_id = vessel.id and totals.key = exercise.key
    left join vessel_totals on vessel_totals.vessel_id = vessel.id
    group by vessel.id
  )
  select coalesce(jsonb_object_agg(vessel.id::text, jsonb_build_object(
    'emergencyExercises', jsonb_build_object(
      'score', round(100.0 * totals.covered / nullif(totals.closed, 0)),
      'criteria', coalesce(criteria.criteria, '{}'::jsonb),
      'weights', coalesce(criteria.weights, '{}'::jsonb),
      'covered', coalesce(totals.covered, 0),
      'closed', coalesce(totals.closed, 0),
      'people', coalesce(totals.people, 0),
      'tbt', coalesce(bonus.tbt, 0)
    )
  )), '{}'::jsonb)
  from requested_vessels vessel
  left join vessel_totals totals on totals.vessel_id = vessel.id
  left join vessel_criteria criteria on criteria.id = vessel.id
  left join vessel_tbt bonus on bonus.vessel_id = vessel.id;
$function$;

revoke all on function private.radar_exercise_scores(bigint, bigint[], date) from public, anon, authenticated;