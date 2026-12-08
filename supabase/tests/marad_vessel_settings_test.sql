begin;

-- The original selection is tied to exact active BBTM fleet records.
do $$
begin
  assert (
    select array_agg(vessel.name order by vessel.name)
    from private.marad_vessel_settings settings
    join public.vessels vessel on vessel.company_id = settings.company_id
      and vessel.id = any(settings.vessel_ids)
    where settings.company_id = 1
  ) = array['GOURY', 'LANDEMER', 'LE ROZEL', 'SUROIT'], 'BBTM seed differs from the initial selection';
  assert not has_table_privilege('authenticated', 'private.marad_vessel_settings', 'SELECT,INSERT,UPDATE'),
    'Authenticated users can access the settings table directly';
  assert not has_function_privilege('anon', 'public.get_marad_vessel_settings(bigint)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.set_marad_vessel_settings(bigint,bigint[])', 'EXECUTE'),
    'Anonymous users can call the settings RPCs';
  assert not has_table_privilege('authenticated', 'marad_private.daily_snapshots', 'SELECT,INSERT,UPDATE')
    and not has_table_privilege('service_role', 'marad_private.daily_snapshots', 'SELECT,INSERT,UPDATE'),
    'An API role can bypass the snapshot functions';
  assert not has_function_privilege('anon', 'public.get_marad_monthly_history(bigint,integer,bigint)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'public.record_marad_daily_snapshot(bigint,bigint,jsonb,jsonb,timestamptz)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'public.get_marad_collection_vessels(bigint)', 'EXECUTE'),
    'Snapshot RPC grants expose history or collection to the wrong role';
  assert not has_function_privilege('anon', 'public.get_marad_latest_snapshots(bigint)', 'EXECUTE')
    and not has_function_privilege('service_role', 'public.get_marad_latest_snapshots(bigint)', 'EXECUTE')
    and has_function_privilege('authenticated', 'public.get_marad_latest_snapshots(bigint)', 'EXECUTE'),
    'Latest snapshot RPC grants differ from the authenticated reading scope';
end $$;

create temporary table marad_actors(label text primary key, actor uuid, person_id bigint);
create temporary table marad_companies(label text primary key, id bigint);
create temporary table marad_ships(label text primary key, id bigint);
grant select on marad_actors, marad_companies, marad_ships to authenticated;

with companies as (
  insert into public.companies(code, name, active)
  values ('marad-settings-main', 'MARAD settings tenant', true), ('marad-settings-other', 'MARAD settings other tenant', true)
  returning code, id
)
insert into marad_companies(label, id)
select replace(code, 'marad-settings-', ''), id from companies;

insert into public.role_module_permissions(role_key, module_key, is_visible)
select role_key, 'marad', true from unnest(array['admin', 'direction', 'armement', 'capitaine', 'marin']) roles(role_key)
on conflict (role_key, module_key) do update set is_visible = excluded.is_visible;

do $$
declare
  label text;
  actor_id uuid;
  person_id bigint;
  company_id bigint;
  main_company bigint := (select id from marad_companies where marad_companies.label = 'main');
  other_company bigint := (select id from marad_companies where marad_companies.label = 'other');
  counter int := 0;
begin
  foreach label in array array['admin', 'direction', 'armement', 'marin', 'capitaine', 'other', 'anonymous'] loop
    counter := counter + 1;
    actor_id := ('ab010000-0000-4000-8000-' || lpad(counter::text, 12, '0'))::uuid;
    company_id := case when label = 'other' then other_company else main_company end;
    insert into auth.users(id, email, is_anonymous)
    values (actor_id, label || '-marad-settings@example.invalid', label = 'anonymous');
    insert into public.profiles(id, email, display_name, active_company_id)
    values (actor_id, label || '-marad-settings@example.invalid', 'MARAD settings ' || label, company_id);
    insert into public.user_roles(company_id, user_id, role_key)
    values (company_id, actor_id, case when label in ('other', 'anonymous') then 'admin' else label end);
    insert into public.people(company_id, user_id, first_name, last_name, function_label, active)
    values (company_id, actor_id, 'MARAD settings', label, case when label = 'capitaine' then 'Capitaine' else 'Matelot' end, true)
    returning id into person_id;
    insert into marad_actors values (label, actor_id, person_id);
  end loop;

  -- The second administrator belongs to both companies but is active in the other one.
  insert into public.company_memberships(company_id, user_id, active)
  select main_company, actor, true from marad_actors where marad_actors.label = 'other';
  insert into public.user_roles(company_id, user_id, role_key)
  select main_company, actor, 'admin' from marad_actors where marad_actors.label = 'other';
end $$;

with ships as (
  insert into public.vessels(company_id, name, active, asset_kind)
  select company.id, 'MARAD settings ' || ship.label, ship.label <> 'inactive',
    case when ship.label = 'yard' then 'quay' else 'vessel' end
  from (values ('enabled-a', 'main'), ('enabled-b', 'main'), ('disabled', 'main'),
    ('inactive', 'main'), ('yard', 'main'), ('foreign', 'other')) ship(label, company_label)
  join marad_companies company on company.label = ship.company_label
  returning name, id
)
insert into marad_ships(label, id)
select replace(name, 'MARAD settings ', ''), id from ships;

insert into public.planning_assignments(company_id, vessel_id, crew_person_id, starts_on, ends_on, confirmation_status)
select company.id, ship.id, actor.person_id, current_date + scenario.day_offset, current_date + scenario.day_offset + 1, 'confirmed'
from (values ('marin', 'enabled-a', 0), ('marin', 'disabled', 7), ('capitaine', 'enabled-b', 0))
  scenario(actor_label, ship_label, day_offset)
join marad_actors actor on actor.label = scenario.actor_label
join marad_ships ship on ship.label = scenario.ship_label
cross join marad_companies company
where company.label = 'main';

set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);

do $$
declare
  main_company bigint := (select id from marad_companies where label = 'main');
  other_company bigint := (select id from marad_companies where label = 'other');
  enabled_a bigint := (select id from marad_ships where label = 'enabled-a');
  enabled_b bigint := (select id from marad_ships where label = 'enabled-b');
  expected bigint[] := array(select id from marad_ships where label in ('enabled-a', 'enabled-b') order by id);
  invalid_ids bigint[];
  actor_label text;
begin
  perform set_config('request.jwt.claim.sub', (select actor::text from marad_actors where label = 'admin'), true);
  assert public.get_marad_vessel_settings(main_company) = '{}'::bigint[], 'An unconfigured company enables no vessels';
  assert public.set_marad_vessel_settings(main_company, array[enabled_b, enabled_a]) = expected,
    'Real administrator can save the shared selection';

  for invalid_ids in
    select invalid.ids from (values
      (null::bigint[]),
      (array[[enabled_a, enabled_b]]),
      (array[enabled_a, null]),
      (array[enabled_a, enabled_a]),
      (array[enabled_a, -1]),
      (array[enabled_a, (select id from marad_ships where label = 'inactive')]),
      (array[enabled_a, (select id from marad_ships where label = 'yard')]),
      (array[enabled_a, (select id from marad_ships where label = 'foreign')])
    ) invalid(ids)
  loop
    begin
      perform public.set_marad_vessel_settings(main_company, invalid_ids);
      raise exception 'Invalid selection was accepted';
    exception when invalid_parameter_value then null;
    end;
  end loop;
  assert public.get_marad_vessel_settings(main_company) = expected, 'A rejected update changed the shared selection';

  foreach actor_label in array array['direction', 'armement', 'marin', 'capitaine'] loop
    perform set_config('request.jwt.claim.sub', (select actor::text from marad_actors where label = actor_label), true);
    assert public.get_marad_vessel_settings(main_company) = case actor_label
      when 'marin' then array[enabled_a]
      when 'capitaine' then array[enabled_b]
      else expected
    end, format('Shared selection or real assignment scope is incorrect for %s', actor_label);
    begin
      perform public.set_marad_vessel_settings(main_company, array[enabled_a]);
      raise exception 'Non-administrator changed the shared selection: %', actor_label;
    exception when insufficient_privilege then null;
    end;
  end loop;

  perform set_config('request.jwt.claim.sub', (select actor::text from marad_actors where label = 'other'), true);
  assert public.get_marad_vessel_settings(other_company) = '{}'::bigint[], 'A company inherited another company''s selection';
  begin
    perform public.get_marad_vessel_settings(main_company);
    raise exception 'Cross-company admin could read outside the active company';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.set_marad_vessel_settings(main_company, array[enabled_a]);
    raise exception 'Cross-company admin could write outside the active company';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub', (select actor::text from marad_actors where label = 'anonymous'), true);
  begin
    perform public.get_marad_vessel_settings(main_company);
    raise exception 'A synthetic anonymous account with an admin role gained access';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
grant select on marad_companies, marad_ships to service_role;
set local role service_role;

do $$
declare
  main_company bigint := (select id from marad_companies where label = 'main');
  other_company bigint := (select id from marad_companies where label = 'other');
  enabled_a bigint := (select id from marad_ships where label = 'enabled-a');
  disabled_id bigint := (select id from marad_ships where label = 'disabled');
  latest_at timestamptz := statement_timestamp();
  earlier_at timestamptz := greatest(latest_at - interval '1 minute',
    ((latest_at at time zone 'Europe/Paris')::date::timestamp at time zone 'Europe/Paris'));
  jobs jsonb := '{"total":3,"overdue":1,"criticalOverdue":0,"aboutToExpire":1,"onSchedule":1,"noInterval":0}';
  parts jsonb := '{"total":4,"stockKnown":4,"stockCompliant":3,"outOfStock":0,"belowMinimum":1,"criticalShortages":0}';
begin
  assert public.get_marad_collection_vessels(main_company) @> jsonb_build_array(
    jsonb_build_object('id', enabled_a, 'enabled', true, 'recordedToday', false),
    jsonb_build_object('id', disabled_id, 'enabled', false, 'recordedToday', false)),
    'Collection has lost the full active reference fleet or its selection';
  assert public.record_marad_daily_snapshot(main_company, enabled_a, jobs, parts, earlier_at), 'Trusted collection cannot persist';
  assert public.record_marad_daily_snapshot(main_company, enabled_a, jobs, parts, latest_at) = (latest_at > earlier_at),
    'Newer successful collection should supersede the current daily snapshot';
  assert not public.record_marad_daily_snapshot(main_company, enabled_a, jobs, parts, earlier_at),
    'An older or repeated report overwrote the daily snapshot';
  assert public.get_marad_collection_vessels(main_company) @> jsonb_build_array(
    jsonb_build_object('id', enabled_a, 'recordedToday', true)), 'Daily collection retry cannot skip a successful report';
  begin
    perform public.record_marad_daily_snapshot(main_company, disabled_id, jobs, parts, latest_at);
    raise exception 'Disabled vessel was accepted for collection';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.record_marad_daily_snapshot(other_company, enabled_a, jobs, parts, latest_at);
    raise exception 'Vessel from another company was accepted for collection';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.record_marad_daily_snapshot(main_company, enabled_a, jobs, null, latest_at);
    raise exception 'An unavailable source was accepted as an observation';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.record_marad_daily_snapshot(main_company, enabled_a, jobs || '{"rawField":"sensitive"}', parts, latest_at);
    raise exception 'An unrecognized data field was stored';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.record_marad_daily_snapshot(main_company, enabled_a, jobs || '{"criticalOverdue":999}', parts, latest_at);
    raise exception 'Incoherent counters were accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.record_marad_daily_snapshot(main_company, enabled_a, jobs, parts, latest_at - interval '1 day');
    raise exception 'A date in an earlier Paris day was accepted';
  exception when invalid_parameter_value then null;
  end;
end $$;

reset role;
-- Historical samples created only in the test transaction. The writer cannot backfill dates.
insert into marad_private.daily_snapshots(company_id, vessel_id, checked_at, jobs, parts)
select company.id, ship.id, sample.checked_at::timestamptz,
  '{"total":0,"overdue":0,"criticalOverdue":0,"aboutToExpire":0,"onSchedule":0,"noInterval":0}',
  '{"total":0,"stockKnown":0,"stockCompliant":0,"outOfStock":0,"belowMinimum":0,"criticalShortages":0}'
from (values ('enabled-a', '2026-01-12 08:00+00'), ('enabled-b', '2026-01-12 08:00+00'),
  ('enabled-a', '2026-01-16 08:00+00'), ('enabled-b', '2026-01-16 08:00+00'),
  ('enabled-a', '2026-01-17 08:00+00'), ('enabled-a', '2026-01-31 23:30+00'),
  ('disabled', '2026-02-01 08:00+00')) sample(ship_label, checked_at)
join marad_ships ship on ship.label = sample.ship_label
join marad_companies company on company.label = 'main';

set local role authenticated;
do $$
declare
  main_company bigint := (select id from marad_companies where label = 'main');
  other_company bigint := (select id from marad_companies where label = 'other');
  enabled_a bigint := (select id from marad_ships where label = 'enabled-a');
  enabled_b bigint := (select id from marad_ships where label = 'enabled-b');
  series jsonb;
  latest jsonb;
begin
  perform set_config('request.jwt.claim.sub', (select actor::text from marad_actors where label = 'admin'), true);
  latest := public.get_marad_latest_snapshots(main_company);
  assert jsonb_array_length(latest) = 2 and latest @> jsonb_build_array(
    jsonb_build_object('vesselId', enabled_a, 'jobs', jsonb_build_object('overdue', 1)),
    jsonb_build_object('vesselId', enabled_b, 'checkedAt', '2026-01-16 08:00+00'::timestamptz)),
    'Latest readings should keep each followed vessel’s newest snapshot across different dates';
  series := public.get_marad_monthly_history(main_company, 2026);
  assert series @> jsonb_build_array(jsonb_build_object('month', 1, 'observedOn', '2026-01-16', 'expectedVesselCount', 2,
    'snapshots', jsonb_build_array(jsonb_build_object('vesselId', enabled_a), jsonb_build_object('vesselId', enabled_b)))),
    'January should choose its latest fully covered day over a newer partial day';
  assert series @> jsonb_build_array(jsonb_build_object('month', 2, 'observedOn', '2026-02-01', 'expectedVesselCount', 2,
    'snapshots', jsonb_build_array(jsonb_build_object('vesselId', enabled_a, 'jobs', jsonb_build_object('overdue', 0))))),
    'February should retain Paris day, show a partial report, and preserve a legitimate zero';
  assert not (series @> '[{"month":3}]'), 'A missing month was represented as a result';
  assert public.get_marad_monthly_history(main_company, 2026, enabled_a) @> '[{"month":1,"observedOn":"2026-01-17","expectedVesselCount":1}]',
    'Vessel history should select the latest available day for that vessel';

  perform set_config('request.jwt.claim.sub', (select actor::text from marad_actors where label = 'marin'), true);
  latest := public.get_marad_latest_snapshots(main_company);
  assert jsonb_array_length(latest) = 1 and latest @> jsonb_build_array(jsonb_build_object('vesselId', enabled_a)),
    'Mariner received a saved reading for an unassigned vessel';
  series := public.get_marad_monthly_history(main_company, 2026);
  assert series @> jsonb_build_array(jsonb_build_object('month', 1, 'expectedVesselCount', 1,
    'snapshots', jsonb_build_array(jsonb_build_object('vesselId', enabled_a))))
    and not (series @> jsonb_build_array(jsonb_build_object('snapshots', jsonb_build_array(jsonb_build_object('vesselId', enabled_b))))),
    'Mariner received history for an unassigned vessel';
  begin
    perform public.get_marad_monthly_history(main_company, 2026, enabled_b);
    raise exception 'Mariner can directly request an unassigned vessel';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub', (select actor::text from marad_actors where label = 'capitaine'), true);
  latest := public.get_marad_latest_snapshots(main_company);
  assert jsonb_array_length(latest) = 1 and latest @> jsonb_build_array(jsonb_build_object('vesselId', enabled_b)),
    'Captain received a saved reading for an unassigned vessel';
  series := public.get_marad_monthly_history(main_company, 2026);
  assert series @> jsonb_build_array(jsonb_build_object('month', 1, 'expectedVesselCount', 1,
    'snapshots', jsonb_build_array(jsonb_build_object('vesselId', enabled_b))))
    and not (series @> '[{"month":2}]'), 'Captain received a report outside the assigned scope';

  perform set_config('request.jwt.claim.sub', (select actor::text from marad_actors where label = 'other'), true);
  assert public.get_marad_latest_snapshots(other_company) = '[]', 'An empty scope inherited a saved reading';
  assert public.get_marad_monthly_history(other_company, 2026) = '[]', 'An empty scope inherited history';
  begin
    perform public.get_marad_latest_snapshots(main_company);
    raise exception 'Inactive company context granted a saved reading';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.get_marad_monthly_history(main_company, 2026);
    raise exception 'Inactive company context granted history';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
update public.vessels set active = false where id = (select id from marad_ships where label = 'enabled-a');
update public.role_module_permissions set is_visible = false where module_key = 'marad' and role_key = 'marin';
set local role authenticated;

do $$
declare
  main_company bigint := (select id from marad_companies where label = 'main');
  enabled_b bigint := (select id from marad_ships where label = 'enabled-b');
  latest jsonb;
begin
  perform set_config('request.jwt.claim.sub', (select actor::text from marad_actors where label = 'marin'), true);
  begin
    perform public.get_marad_vessel_settings(main_company);
    raise exception 'Hidden role gained shared settings access';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub', (select actor::text from marad_actors where label = 'admin'), true);
  assert public.get_marad_vessel_settings(main_company) = array[enabled_b], 'An inactive vessel remained visible';
  latest := public.get_marad_latest_snapshots(main_company);
  assert jsonb_array_length(latest) = 1 and latest @> jsonb_build_array(jsonb_build_object('vesselId', enabled_b)),
    'An inactive vessel remained visible in saved readings';
  assert not (public.get_marad_monthly_history(main_company, 2026) @> '[{"month":2}]'),
    'An inactive vessel remained visible in historical reports';
  assert public.set_marad_vessel_settings(main_company, '{}'::bigint[]) = '{}'::bigint[], 'Admin cannot save an empty selection';
  perform set_config('request.jwt.claim.sub', (select actor::text from marad_actors where label = 'direction'), true);
  assert public.get_marad_vessel_settings(main_company) = '{}'::bigint[], 'Clearing the selection did not persist for other users';
  assert public.get_marad_latest_snapshots(main_company) = '[]', 'Clearing the selection did not hide saved readings';
  assert public.get_marad_monthly_history(main_company, 2026) = '[]', 'Clearing the selection did not hide history';
end $$;

rollback;
