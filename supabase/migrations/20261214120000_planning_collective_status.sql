begin;

create or replace function public.planning_collective_status(
  p_starts_on date,
  p_ends_on date,
  p_absence_type text,
  p_reason text,
  p_expected jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_company_id bigint := public.current_planning_company_id();
  reason text := btrim(coalesce(p_reason, ''));
  ranges jsonb;
  target_person_id bigint;
  target_range record;
  absence_id bigint;
begin
  if auth.uid() is null or target_company_id is null
    or not public.planning_user_can('edit_event', target_company_id, null, p_starts_on, p_ends_on)
    or not public.planning_user_can('request_absence', target_company_id, null, null, null)
    or not public.planning_user_can('review_absence', target_company_id, null, p_starts_on, p_ends_on)
  then
    raise exception using errcode = '42501', message = 'PLANNING_PERMISSION_DENIED: statut collectif.';
  end if;

  if p_starts_on is null or p_ends_on is null
    or p_starts_on < date '0001-01-01' or p_ends_on > date '9999-12-30'
    or p_ends_on < p_starts_on
    or p_absence_type is null or p_absence_type not in ('leave', 'rtt', 'training', 'recovery')
    or length(reason) > 1000
  then
    raise exception using errcode = '22023', message = 'PLANNING_COLLECTIVE_INVALID';
  end if;
  if p_ends_on - p_starts_on >= 366 then
    raise exception using errcode = '22023', message = 'PLANNING_COLLECTIVE_INVALID';
  end if;

  if p_expected is not null then
    -- Block concurrent writes across every source, including inserts into empty
    -- days. Existing Planning and HR mutations need not share an advisory lock.
    -- NOWAIT avoids lock inversion with the individual write paths.
    lock table public.people, public.planning_assignments, public.planning_days,
      public.planning_periods, public.working_time_intervals in share mode nowait;
    lock table public.planning_absences in share row exclusive mode nowait;
  end if;

  with eligible_people as (
    select person.id,
      greatest(p_starts_on, coalesce(person.hired_on, p_starts_on)) as employed_from,
      least(p_ends_on, coalesce(person.departed_on, p_ends_on)) as employed_until,
      regexp_replace(upper(normalize(concat_ws(' ', person.first_name, person.last_name), NFD)), '[^A-Z0-9]+', '', 'g') as first_last,
      regexp_replace(upper(normalize(concat_ws(' ', person.last_name, person.first_name), NFD)), '[^A-Z0-9]+', '', 'g') as last_first
    from public.people person
    where person.company_id = target_company_id
      and person.active
      -- Legacy aggregate crew rows have no employee function.
      and not (
        upper(regexp_replace(normalize(person.first_name, NFD), '[^A-Za-z0-9]+', '', 'g')) in ('EQUIPAGE', 'EQUIPAGES')
        and coalesce(person.function_label, '') !~ '[^[:space:]]'
      )
      and (person.hired_on is null or person.hired_on <= p_ends_on)
      and (person.departed_on is null or person.departed_on >= p_starts_on)
  ), days as (
    select person.id as person_id, person.first_last, person.last_first,
      person.employed_from + offset_day.number as work_date,
      (person.employed_from + offset_day.number)::timestamp at time zone 'Europe/Paris' as day_start,
      (person.employed_from + offset_day.number + 1)::timestamp at time zone 'Europe/Paris' as day_end
    from eligible_people person
    cross join lateral generate_series(0, person.employed_until - person.employed_from) offset_day(number)
  ), signals as (
    select day.person_id, day.work_date,
      coalesce(nullif(btrim(note.sailor_status), ''), assignment.status_label) as status,
      coalesce(note.worked_hours, 0) > 0 as worked
    from days day
    join public.planning_assignments assignment on assignment.company_id = target_company_id
      and day.person_id in (assignment.crew_person_id, assignment.captain_person_id)
      and assignment.confirmation_status <> 'cancelled'
      and day.work_date between assignment.starts_on and assignment.ends_on
    left join public.planning_days note on note.company_id = target_company_id
      and note.source_label = 'seapilot-assignment-note'
      and note.work_date = day.work_date and note.slot365 = 'assignment:' || assignment.id::text
      and day.person_id = assignment.crew_person_id

    union all

    -- Some imported days and periods only carry the crew member's name.
    -- An ambiguous historical name protects every match within the company.
    select day.person_id, day.work_date,
      coalesce(nullif(btrim(recorded.sailor_status), ''), recorded.day_status),
      coalesce(recorded.worked_hours, 0) > 0
    from days day
    join public.planning_days recorded on recorded.company_id = target_company_id
      and recorded.work_date = day.work_date
      and (recorded.person_id = day.person_id or (
        recorded.person_id is null and recorded.crew_name <> '' and
        regexp_replace(upper(normalize(recorded.crew_name, NFD)), '[^A-Z0-9]+', '', 'g') in (day.first_last, day.last_first)
      ))
    where recorded.source_label not in ('seapilot-vessel-location', 'seapilot-assignment-note')
      and (nullif(btrim(recorded.sailor_status), '') is not null
        or nullif(btrim(recorded.day_status), '') is not null or recorded.worked_hours > 0)

    union all

    select day.person_id, day.work_date, period.sailor_status, false
    from days day
    join public.planning_periods period on period.company_id = target_company_id
      and day.work_date between period.starts_on and period.ends_on
      and (period.person_id = day.person_id or (
        period.person_id is null and period.crew_name <> '' and
        regexp_replace(upper(normalize(period.crew_name, NFD)), '[^A-Z0-9]+', '', 'g') in (day.first_last, day.last_first)
      ))
    where nullif(btrim(period.sailor_status), '') is not null

    union all

    select day.person_id, day.work_date, null, true
    from days day
    join public.working_time_intervals recorded on recorded.company_id = target_company_id
      and recorded.person_id = day.person_id and recorded.voided_at is null
      and recorded.starts_at < day.day_end and recorded.ends_at > day.day_start

    union all

    select day.person_id, day.work_date, null, false
    from days day
    join public.planning_absences absence on absence.company_id = target_company_id
      and absence.person_id = day.person_id and absence.status in ('requested', 'approved')
      and absence.starts_at < day.day_end and absence.ends_at > day.day_start
  ), daily_states as (
    select day.person_id, day.work_date,
      case
        when bool_or(signal.worked or
          regexp_replace(upper(normalize(signal.status, NFD)), '[^A-Z0-9]+', '', 'g')
            in ('ENMER', 'ATERRE', 'EMBARQUE', 'EMBARQUEMENT', 'TRAVAILLE', 'EXTRA', 'FORMATION')) then 'work'
        when count(signal.work_date) > 0 then 'occupied'
        else 'available'
      end as state
    from days day
    left join signals signal on signal.person_id = day.person_id and signal.work_date = day.work_date
    group by day.person_id, day.work_date
  ), numbered_states as (
    select person_id, work_date, state,
      work_date - row_number() over (partition by person_id, state order by work_date)::integer as contiguous_group
    from daily_states
  ), contiguous_ranges as (
    select person_id, min(work_date) as starts_on, max(work_date) as ends_on, state
    from numbered_states
    group by person_id, state, contiguous_group
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'personId', person_id, 'startsOn', to_char(starts_on, 'YYYY-MM-DD'),
    'endsOn', to_char(ends_on, 'YYYY-MM-DD'), 'state', state
  ) order by person_id, starts_on), '[]'::jsonb) into ranges
  from contiguous_ranges;

  if p_expected is null then
    return ranges;
  end if;
  if p_expected is distinct from ranges then
    raise exception using errcode = '55000', message = 'PLANNING_COLLECTIVE_STALE';
  end if;

  -- Reuse the individual absence lock before calling its mutator. Other
  -- sessions may have taken that lock but not yet started their table write.
  for target_person_id in
    select distinct (item->>'personId')::bigint
    from jsonb_array_elements(ranges) item where item->>'state' = 'available'
    order by 1
  loop
    if not pg_try_advisory_xact_lock(hashtextextended(target_company_id::text || ':absence:' || target_person_id::text, 0)) then
      raise exception using errcode = '55P03', message = 'PLANNING_COLLECTIVE_BUSY';
    end if;
  end loop;

  for target_range in
    select (item->>'personId')::bigint as person_id,
      (item->>'startsOn')::date as starts_on, (item->>'endsOn')::date as ends_on
    from jsonb_array_elements(ranges) item where item->>'state' = 'available'
    order by person_id, starts_on
  loop
    absence_id := public.save_planning_absence(
      null, target_range.person_id, p_absence_type,
      target_range.starts_on::timestamp at time zone 'Europe/Paris',
      (target_range.ends_on + 1)::timestamp at time zone 'Europe/Paris',
      reason
    );
    perform public.review_planning_absence(absence_id, 'approve', null);
  end loop;

  return ranges;
exception
  when lock_not_available then
    raise exception using errcode = '55P03', message = 'PLANNING_COLLECTIVE_BUSY';
end;
$$;

revoke all on function public.planning_collective_status(date, date, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.planning_collective_status(date, date, text, text, jsonb) to authenticated;
comment on function public.planning_collective_status(date, date, text, text, jsonb) is
  'Preview or apply company-wide approved absences, preserving existing work, statuses and pending or approved absences.';

notify pgrst, 'reload schema';

commit;
