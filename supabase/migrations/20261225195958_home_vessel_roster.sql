-- One bounded read for the home scene. Neither the actor nor the date can be
-- supplied by the browser. Names come from the same authorized planning rows
-- as planning_assignment_overview, without exposing contacts or HR documents.
create function private.home_vessel_roster()
returns table (id bigint, name text, length_overall text, crew jsonb)
language sql stable security definer set search_path = '' as $$
  with actor as materialized (
    select c.id as company_id, public.current_person_id() as person_id,
      (current_timestamp at time zone 'Europe/Paris')::date as today,
      public.has_company_role(c.id, array['admin', 'direction', 'armement']) as office,
      public.has_company_role(c.id, array['capitaine']) as captain
    from public.companies c
    join public.profiles profile on profile.active_company_id = c.id and profile.id = auth.uid()
    join auth.users account on account.id = profile.id and account.deleted_at is null
      and (account.banned_until is null or account.banned_until <= current_timestamp)
      and not coalesce(account.is_anonymous, false)
    join public.company_memberships m on m.user_id = profile.id and m.company_id = c.id and m.active
    where c.active and c.id = public.current_planning_company_id()
      and exists (
        select 1 from public.user_roles r
        join public.role_module_permissions perm on perm.role_key = r.role_key
          and perm.module_key = 'home' and perm.is_visible
        where r.user_id = profile.id and r.company_id = c.id
          and r.role_key in ('admin', 'direction', 'armement', 'capitaine', 'marin')
      )
  ),
  assignments as materialized (
    select a.id, a.vessel_id, a.crew_person_id, a.captain_person_id,
      lower(btrim(coalesce(a.watch_group, ''))) as watch_group, a.assignment_role
    from actor x
    join public.planning_assignments a on a.company_id = x.company_id
      and a.confirmation_status = 'confirmed'
      and current_timestamp >= coalesce(a.starts_at, a.starts_on::timestamp at time zone 'Europe/Paris')
      and current_timestamp < coalesce(a.ends_at, (a.ends_on + 1)::timestamp at time zone 'Europe/Paris')
    where x.office or public.planning_can_read_row(a.company_id, a.vessel_id, a.crew_person_id, a.starts_on, a.ends_on)
  ),
  watches as materialized (
    select distinct a.vessel_id, a.watch_group
    from actor x join public.people p on p.id = x.person_id and p.company_id = x.company_id
      and p.active and (p.hired_on is null or p.hired_on <= x.today) and (p.departed_on is null or p.departed_on >= x.today)
    join assignments a on p.id in (a.crew_person_id, a.captain_person_id)
    where not x.office
  ),
  vessels as materialized (
    select v.id, v.name, v.length_overall
    from actor x join public.vessels v on v.company_id = x.company_id
    where v.active and v.asset_kind = 'vessel' and (v.fleet_exit_on is null or v.fleet_exit_on > x.today)
      and upper(regexp_replace(v.name, '[[:space:]–—-]+', '', 'g')) <> 'BR71'
      and upper(regexp_replace(coalesce(v.acronym, ''), '[[:space:]–—-]+', '', 'g')) <> 'BR71'
      and (x.office or exists (select 1 from watches w where w.vessel_id = v.id))
  ),
  -- An explicit duty (including a one-day replacement) wins over a captain
  -- reference repeated on several crew assignments.
  members as (
    select distinct on (a.vessel_id, participant.person_id)
      a.vessel_id, participant.person_id, btrim(concat_ws(' ', p.first_name, p.last_name)) as display_name,
      case when participant.captain_only then 'Capitaine'
           else coalesce(nullif(btrim(d.function_label), ''), nullif(nullif(btrim(a.assignment_role), 'crew'), ''),
             case when rights.can_open_hr then nullif(btrim(p.function_label), '') end,
             case when a.captain_person_id = p.id then 'Capitaine' else 'Marin' end)
      end as duty, rights.can_open_hr,
      x.office or p.id = x.person_id or (x.captain and public.working_time_captain_can_access_period(
        x.company_id, p.id, x.today, x.today, a.vessel_id)) as can_open_hours
    from actor x cross join assignments a
    join vessels v on v.id = a.vessel_id
    cross join lateral (values (a.crew_person_id, false), (a.captain_person_id, true)) participant(person_id, captain_only)
    join public.people p on p.company_id = x.company_id and p.id = participant.person_id
      and p.active and (p.hired_on is null or p.hired_on <= x.today) and (p.departed_on is null or p.departed_on >= x.today)
    cross join lateral (select x.office or p.id = x.person_id or (x.captain and
      public.captain_shares_watch_with_person(x.company_id, p.id)) as can_open_hr) rights
    left join public.planning_days d on d.company_id = x.company_id and d.work_date = x.today
      and d.source_label = 'seapilot-assignment-note' and d.slot365 = 'assignment:' || a.id::text
    where x.office or exists (select 1 from watches w where w.vessel_id = a.vessel_id and w.watch_group = a.watch_group)
    order by a.vessel_id, participant.person_id, participant.captain_only, d.function_label is null, a.id desc
  )
  select v.id, v.name, v.length_overall, coalesce(jsonb_agg(jsonb_build_object(
    'personId', m.person_id, 'name', m.display_name, 'functionLabel', m.duty,
    'canOpenHr', m.can_open_hr, 'canOpenHours', m.can_open_hours
  ) order by m.person_id) filter (where m.person_id is not null), '[]'::jsonb)
  from vessels v left join members m on m.vessel_id = v.id
  group by v.id, v.name, v.length_overall;
$$;

create function public.home_vessel_roster()
returns table (id bigint, name text, length_overall text, crew jsonb)
language sql stable security invoker set search_path = '' as $$
  select * from private.home_vessel_roster();
$$;

revoke all on function private.home_vessel_roster(), public.home_vessel_roster() from public, anon;
grant execute on function private.home_vessel_roster(), public.home_vessel_roster() to authenticated;
