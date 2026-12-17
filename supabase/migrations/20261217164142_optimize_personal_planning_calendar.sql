-- Keep per-day conflict rules, but do not rescan all dates for every candidate.
create or replace function private.planning_calendar_days(p_snapshot jsonb, p_company_id bigint, p_person_id bigint)
returns table (work_date date, summary text, location text)
language sql stable security invoker set search_path = ''
as $$
  with assignments as (
    select item from jsonb_array_elements(coalesce(p_snapshot->'assignments', '[]'::jsonb)) item
    where item->>'crew_person_id' = p_person_id::text
      and coalesce(item->>'confirmation_status', 'confirmed') <> 'cancelled'
      and coalesce(item->>'company_id', p_company_id::text) = p_company_id::text
  ), assignment_overrides as materialized (
    select distinct on (day_item->>'slot365', (day_item->>'work_date')::date)
      day_item->>'slot365' as assignment_key, (day_item->>'work_date')::date as work_date,
      day_item->>'sailor_status' as status_label
    from jsonb_array_elements(coalesce(p_snapshot->'days', '[]'::jsonb)) day_item
    where day_item->>'person_id' = p_person_id::text
      and coalesce(day_item->>'company_id', p_company_id::text) = p_company_id::text
      and day_item->>'source_label' = 'seapilot-assignment-note'
    order by day_item->>'slot365', (day_item->>'work_date')::date, (day_item->>'id')::bigint desc
  ), candidates as (
    select day_date::date as work_date,
      coalesce(nullif(day_override.status_label, ''), assignment.item->>'status_label') as status_label,
      assignment.item->>'vessel_name' as vessel_name, 30 as priority,
      coalesce(assignment.item->>'vessel_id', lower(nullif(assignment.item->>'vessel_name', '')), 'unassigned') as vessel_key,
      coalesce(nullif(assignment.item->>'updated_at', '')::timestamptz, 'epoch'::timestamptz) as source_revision,
      (assignment.item->>'id')::bigint as source_id
    from assignments assignment
    cross join lateral generate_series((assignment.item->>'starts_on')::date::timestamp,
      (assignment.item->>'ends_on')::date::timestamp, interval '1 day') day_date
    left join assignment_overrides day_override on day_override.assignment_key = 'assignment:' || (assignment.item->>'id')
      and day_override.work_date = day_date::date
    union all
    select day_date::date, item->>'sailor_status', coalesce(nullif(item->>'vessel_name', ''), item->>'manual_vessel_name'),
      20, coalesce(item->>'vessel_id', lower(nullif(item->>'vessel_name', '')), 'unassigned'), 'epoch'::timestamptz, (item->>'id')::bigint
    from jsonb_array_elements(coalesce(p_snapshot->'periods', '[]'::jsonb)) item
    cross join lateral generate_series((item->>'starts_on')::date::timestamp,
      (item->>'ends_on')::date::timestamp, interval '1 day') day_date
    where item->>'person_id' = p_person_id::text
      and coalesce(item->>'company_id', p_company_id::text) = p_company_id::text
    union all
    select (item->>'work_date')::date, coalesce(nullif(item->>'sailor_status', ''), item->>'day_status'),
      coalesce(nullif(item->>'vessel_name', ''), item->>'manual_vessel_name'), 10,
      coalesce(item->>'vessel_id', lower(nullif(item->>'vessel_name', '')), 'unassigned'), 'epoch'::timestamptz, (item->>'id')::bigint
    from jsonb_array_elements(coalesce(p_snapshot->'days', '[]'::jsonb)) item
    where item->>'person_id' = p_person_id::text
      and coalesce(item->>'company_id', p_company_id::text) = p_company_id::text
      and coalesce(item->>'source_label', '') not in ('seapilot-vessel-location', 'seapilot-assignment-note')
  ), latest_per_vessel as (
    select distinct on (candidate.work_date, candidate.priority, candidate.vessel_key) candidate.*
    from candidates candidate
    where p_snapshot #>> '{scope,company_id}' = p_company_id::text
    order by candidate.work_date, candidate.priority, candidate.vessel_key, candidate.source_revision desc, candidate.source_id desc
  ), ranked as (
    select v.*, max(v.priority) over (partition by v.work_date) as top_priority
    from latest_per_vessel v
  ), sanitized as materialized (
    select selected.work_date, private.planning_calendar_status(selected.status_label) as summary,
      nullif(left(trim(selected.vessel_name), 160), '') as vessel_name
    from ranked selected where selected.priority = selected.top_priority
  )
  select sanitized.work_date,
    case when count(*) > 1 then 'Planning à confirmer' else min(sanitized.summary) end,
    case when count(*) = 1 and min(sanitized.summary) in ('En Mer', 'À terre') then min(sanitized.vessel_name) else null end
  from sanitized group by sanitized.work_date;
$$;

create or replace function private.personal_planning_calendar(p_user_id uuid, p_company_id bigint, p_person_id bigint)
returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  latest_release record;
  person_ids constant jsonb := jsonb_build_object('n', p_person_id, 's', p_person_id::text);
  calendar_events jsonb;
begin
  select release.version_number, release.published_at into latest_release from public.planning_releases release
    where release.company_id = p_company_id order by release.version_number desc limit 1;
  if not found then
    return jsonb_build_object('calendar_name', 'SeaPilot — Mon planning',
      'published_at', null, 'revision', 0, 'events', '[]'::jsonb);
  end if;
  -- Read each immutable release once and select only this person's rows.
  -- Both numeric and string IDs occur in snapshots. The day helper still
  -- validates the snapshot scope, person, company and cancelled assignments.
  with personal_snapshots as (
    select r.version_number,
      jsonb_build_object(
        'scope', jsonb_build_object('company_id', p_company_id),
        'assignments', jsonb_path_query_array(coalesce(s.assignments, '[]'::jsonb),
          '$[*] ? (@.crew_person_id == $n || @.crew_person_id == $s)', person_ids),
        'periods', jsonb_path_query_array(coalesce(s.periods, '[]'::jsonb),
          '$[*] ? (@.person_id == $n || @.person_id == $s)', person_ids),
        'days', jsonb_path_query_array(coalesce(s.days, '[]'::jsonb),
          '$[*] ? (@.person_id == $n || @.person_id == $s)', person_ids)
      ) as snapshot
    from public.planning_releases r
    cross join lateral jsonb_to_record(r.snapshot) as s(scope jsonb, assignments jsonb, periods jsonb, days jsonb)
    where r.company_id = p_company_id and r.version_number <= latest_release.version_number
      and s.scope->>'company_id' = p_company_id::text
  ), revisions as materialized (
    -- An identical personal snapshot cannot change any day. Keeping only
    -- its newest version also handles A -> B -> A and empty publications.
    select snapshot, max(version_number) as version_number
    from personal_snapshots
    group by snapshot
  ), last_seen as (
    select distinct on (d.work_date) d.*, r.version_number
    from revisions r
    cross join lateral private.planning_calendar_days(r.snapshot, p_company_id, p_person_id) d
    order by d.work_date, r.version_number desc
  ), events as (
    -- Preserve durable cancellations, including rest days in the latest release.
    select work_date, case when summary = 'Repos' then 'Planning supprimé' else summary end as summary,
      location, case when version_number = latest_release.version_number and summary <> 'Repos'
        then 'confirmed' else 'cancelled' end as status
    from last_seen
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'uid', encode(extensions.digest(p_user_id::text || ':' || p_company_id::text || ':' || events.work_date::text, 'sha256'), 'hex') || '@seapilot',
    'start_date', events.work_date, 'end_date', events.work_date + 1,
    'summary', events.summary, 'location', events.location, 'status', events.status
  ) order by events.work_date), '[]'::jsonb) into calendar_events from events;

  return jsonb_build_object('calendar_name', 'SeaPilot — Mon planning',
    'published_at', latest_release.published_at, 'revision', latest_release.version_number, 'events', calendar_events);
end;
$$;

revoke all on function private.planning_calendar_days(jsonb,bigint,bigint) from public, anon, authenticated, service_role;
revoke all on function private.personal_planning_calendar(uuid,bigint,bigint) from public, anon, authenticated, service_role;
