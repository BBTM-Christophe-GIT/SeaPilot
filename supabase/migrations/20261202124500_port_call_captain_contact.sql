-- Limit the fallback to the contact fields of the actual captain in a watch
-- the issuer can use for a currently visible port call. People RLS stays in place.
create function private.port_call_captain_contact(p_project_id bigint, p_vessel_id bigint, p_date date, p_watch_group text)
returns table (phone text, email text)
language sql stable security definer set search_path = '' as $$
  with context as materialized (
    select vessel.company_id, public.current_person_id() as issuer_person_id,
      public.has_company_role(vessel.company_id, array['admin', 'direction', 'armement']) as uses_live_planning
    from public.vessels vessel
    where (select auth.uid()) is not null
      and p_date is not null and nullif(btrim(p_watch_group), '') is not null
      and vessel.id = p_vessel_id and vessel.company_id = public.current_planning_company_id()
      and nullif(btrim(vessel.contact_phone), '') is null
      and nullif(btrim(vessel.contact_email), '') is null
      and public.planning_can_read_row(vessel.company_id, vessel.id, null, p_date, p_date)
      and exists (
        select 1 from private.port_call_projects() project
        where project.id = p_project_id and project.vessels @> jsonb_build_array(jsonb_build_object('id', p_vessel_id))
      )
  ),
  release as materialized (
    select public.latest_planning_release() -> 'snapshot' as plan from context where not uses_live_planning
  ),
  assignments as materialized (
    select assignment.crew_person_id, assignment.captain_person_id,
      coalesce(nullif(assignment.watch_group, ''), 'Affectation') as watch_group,
      coalesce(nullif(btrim(day.function_label), ''), assignment.assignment_role) as function_label,
      coalesce(nullif(btrim(day.sailor_status), ''), assignment.status_label) as sailor_status
    from context
    join public.planning_assignments assignment on assignment.company_id = context.company_id
      and assignment.vessel_id = p_vessel_id and p_date between assignment.starts_on and assignment.ends_on
      and assignment.confirmation_status <> 'cancelled'
    left join public.planning_days day on day.company_id = assignment.company_id and day.work_date = p_date
      and day.source_label = 'seapilot-assignment-note' and day.slot365 = 'assignment:' || assignment.id::text
    where context.uses_live_planning

    union all

    select assignment.crew_person_id, assignment.captain_person_id,
      coalesce(nullif(assignment.watch_group, ''), 'Affectation'),
      coalesce(nullif(btrim(day.function_label), ''), assignment.assignment_role),
      coalesce(nullif(btrim(day.sailor_status), ''), assignment.status_label)
    from release
    cross join lateral jsonb_to_recordset(release.plan -> 'assignments') assignment(
      id bigint, vessel_id bigint, crew_person_id bigint, captain_person_id bigint, watch_group text,
      starts_on date, ends_on date, confirmation_status text, assignment_role text, status_label text
    )
    left join lateral jsonb_to_recordset(release.plan -> 'days') day(
      work_date date, source_label text, slot365 text, function_label text, sailor_status text
    ) on day.work_date = p_date and day.source_label = 'seapilot-assignment-note'
      and day.slot365 = 'assignment:' || assignment.id::text
    where assignment.vessel_id = p_vessel_id and p_date between assignment.starts_on and assignment.ends_on
      and assignment.confirmation_status is distinct from 'cancelled'
  ),
  periods as (
    select period.person_id, period.watch_group, period.function_label, period.sailor_status
    from context
    join public.planning_periods period on period.company_id = context.company_id
      and period.vessel_id = p_vessel_id and p_date between period.starts_on and period.ends_on
    where context.uses_live_planning

    union all

    select period.person_id, period.watch_group, period.function_label, period.sailor_status
    from release
    cross join lateral jsonb_to_recordset(release.plan -> 'periods') period(
      person_id bigint, vessel_id bigint, starts_on date, ends_on date,
      watch_group text, function_label text, sailor_status text
    )
    where period.vessel_id = p_vessel_id and p_date between period.starts_on and period.ends_on
  ),
  roster as materialized (
    select crew_person_id as person_id, captain_person_id, watch_group,
      lower(btrim(coalesce(function_label, ''))) as function_label, sailor_status
    from assignments

    union all

    select person_id, null::bigint, coalesce(nullif(watch_group, ''), 'Affectation'),
      lower(btrim(coalesce(function_label, ''))), sailor_status
    from periods
    where not exists (select 1 from assignments where crew_person_id = periods.person_id)
  ),
  selected_watch as materialized (
    select member.*
    from context cross join roster member
    where member.watch_group = p_watch_group and (
      not exists (select 1 from roster issuer where issuer.person_id = context.issuer_person_id)
      or exists (select 1 from roster issuer where issuer.person_id = context.issuer_person_id and issuer.watch_group = p_watch_group)
    )
  ),
  candidates as (
    select person_id, 1 as priority
    from selected_watch
    where function_label in ('capitaine', 'captain', 'commandant')
      and (nullif(btrim(sailor_status), '') is null or public.planning_status_is_working(sailor_status))

    union all

    -- Some legacy rows name a captain without a dedicated rank row. An explicit
    -- alternate duty or absence on the captain's own row invalidates this fallback.
    select member.captain_person_id, 2
    from selected_watch member
    where not exists (
      select 1 from selected_watch recorded
      where recorded.person_id = member.captain_person_id
        and (recorded.function_label not in ('', 'crew', 'equipage', 'équipage', 'marin', 'officier', 'pont', 'machine', 'mécanique', 'mecanique')
          or (nullif(btrim(recorded.sailor_status), '') is not null and not public.planning_status_is_working(recorded.sailor_status)))
    )
  ),
  captain as (
    select min(person_id) as person_id from candidates
    where person_id is not null and priority = (select min(priority) from candidates where person_id is not null)
    having count(distinct person_id) = 1
  )
  select nullif(btrim(person.phone), ''), nullif(btrim(person.email), '')
  from context cross join captain
  join public.people person on person.id = captain.person_id and person.company_id = context.company_id
  where person.active and (person.hired_on is null or person.hired_on <= p_date)
    and (person.departed_on is null or person.departed_on >= p_date);
$$;

create function public.port_call_captain_contact(p_project_id bigint, p_vessel_id bigint, p_date date, p_watch_group text)
returns table (phone text, email text)
language sql stable security invoker set search_path = '' as $$
  select * from private.port_call_captain_contact(p_project_id, p_vessel_id, p_date, p_watch_group);
$$;

revoke all on function private.port_call_captain_contact(bigint,bigint,date,text),
  public.port_call_captain_contact(bigint,bigint,date,text) from public, anon, authenticated;
grant execute on function private.port_call_captain_contact(bigint,bigint,date,text),
  public.port_call_captain_contact(bigint,bigint,date,text) to authenticated;
notify pgrst, 'reload schema';
