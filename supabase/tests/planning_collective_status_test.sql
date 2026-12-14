-- Real JWT roles and Planning tables. All fixtures and writes are rolled back.
begin;

create function pg_temp.reject_collective_review()
returns trigger language plpgsql as $$
begin
  if new.status = 'approved'
    and new.reason = 'collective rollback fixture'
    and new.person_id = current_setting('test.collective_failure_person')::bigint then
    raise exception using errcode = 'P9999', message = 'COLLECTIVE_TEST_REVIEW_FAILURE';
  end if;
  return new;
end;
$$;

create trigger z_collective_rollback_fixture
  before update on public.planning_absences
  for each row execute function pg_temp.reject_collective_review();

do $test$
declare
  company bigint;
  foreign_company bigint;
  vessel bigint;
  other_vessel bigint;
  crew bigint;
  short_contract bigint;
  generic_crew bigint;
  generic_crew_alias bigint;
  person bigint;
  roles text[] := array['admin', 'direction', 'armement', 'marin', 'capitaine'];
  types text[] := array['rtt', 'leave', 'recovery'];
  actors uuid[] := '{}';
  actor uuid;
  first_day constant date := '2027-03-26';
  last_day constant date := '2027-03-31';
  rollback_day constant date := '2027-04-04';
  expected jsonb;
  preview jsonb;
  mutated jsonb;
  result jsonb;
  input record;
  surviving_rows bigint;
  original_work bigint;
  overlapping_request bigint;
begin
  assert not has_function_privilege('anon',
    'public.planning_collective_status(date,date,text,text,jsonb)', 'EXECUTE'),
    'anonymous execution granted';
  assert has_function_privilege('authenticated',
    'public.planning_collective_status(date,date,text,text,jsonb)', 'EXECUTE'),
    'authenticated execution unavailable';

  insert into public.companies(code, name)
  values ('collective-status-fixture', 'Collective status fixture') returning id into company;
  insert into public.companies(code, name)
  values ('collective-status-foreign-fixture', 'Foreign collective fixture') returning id into foreign_company;

  for i in 1..cardinality(roles) loop
    actor := gen_random_uuid();
    insert into auth.users(id, email)
    values (actor, 'collective-status-' || i || '@example.invalid');
    insert into public.profiles(id, email, display_name, active_company_id)
    values (actor, 'collective-status-' || i || '@example.invalid', 'Collective fixture', company)
    on conflict (id) do update set active_company_id = excluded.active_company_id;
    insert into public.company_memberships(company_id, user_id, active)
    values (company, actor, true)
    on conflict (company_id, user_id) do update set active = true;
    insert into public.user_roles(user_id, company_id, role_key)
    values (actor, company, roles[i]);
    actors := array_append(actors, actor);
  end loop;

  insert into public.vessels(company_id, name, acronym, active)
  values (company, 'Collective vessel A', 'CVA', true) returning id into vessel;
  insert into public.vessels(company_id, name, acronym, active)
  values (company, 'Collective vessel B', 'CVB', true) returning id into other_vessel;

  insert into public.people(company_id, user_id, first_name, last_name, function_label, active, hired_on)
  values (company, actors[4], 'Équipages', 'Collective fixture A', 'Matelot', true, first_day - 1)
  returning id into crew;
  -- Imported vessel-wide aliases look active but are not employees. Keep a
  -- fixture with the same first name and a real function to test the boundary.
  insert into public.people(company_id, first_name, last_name, function_label, active, hired_on)
  values (company, 'Équipages', 'GOURY', null, true, first_day - 1)
  returning id into generic_crew;
  insert into public.people(company_id, first_name, last_name, function_label, active, hired_on)
  values (company, ' equipage ', 'Vessel alias', '  ', true, first_day - 1)
  returning id into generic_crew_alias;
  insert into public.people(company_id, user_id, first_name, last_name, active, hired_on, departed_on)
  values (company, actors[5], 'Short employment', 'Collective fixture B', true, first_day + 1, last_day - 1)
  returning id into short_contract;
  insert into public.people(company_id, first_name, last_name, active, hired_on, departed_on)
  values (company, 'Inactive', 'Collective fixture C', false, first_day - 1, null);

  insert into public.people(company_id, first_name, last_name, active, hired_on, departed_on)
  values
    (company, 'Already departed', 'Collective fixture D', true, first_day - 3, first_day - 1),
    (company, 'Not yet hired', 'Collective fixture E', true, last_day + 7, null),
    (foreign_company, 'Other company', 'Collective fixture F', true, first_day, null);

  -- Use an operational assignment, a native non-working status, an imported period
  -- and a cancelled work period on a second vessel.
  insert into public.planning_assignments(company_id, vessel_id, crew_person_id,
    starts_on, ends_on, assignment_role, status_label, watch_group, confirmation_status)
  values (company, vessel, crew, first_day + 1, first_day + 1,
    'Matelot', 'En Mer', 'QA A', 'confirmed') returning id into original_work;
  insert into public.planning_assignments(company_id, vessel_id, crew_person_id,
    starts_on, ends_on, assignment_role, status_label, watch_group, confirmation_status)
  values
    (company, vessel, crew, first_day + 2, first_day + 2,
      'Matelot', 'Congés Paternité', 'QA A', 'confirmed'),
    (company, other_vessel, short_contract, first_day + 2, first_day + 2,
      'Matelot', 'En Mer', 'QA B', 'cancelled');
  insert into public.planning_periods(company_id, crew_name, vessel_id, sailor_status, starts_on, ends_on)
  values (company, 'COLLECTIVE FIXTURE A Equipages', other_vessel, 'Repos', first_day + 3, first_day + 3);

  -- The pending request on a working day must preserve the work badge. The late
  -- evening pending request touches only March 30 in Europe/Paris.
  insert into public.planning_absences(company_id, person_id, absence_type, starts_at, ends_at, reason, requested_by)
  values (company, crew, 'illness', '2027-03-27 12:00+01', '2027-03-27 14:00+01',
    'Pending while working', actors[4]) returning id into overlapping_request;
  insert into public.planning_absences(company_id, person_id, absence_type, starts_at, ends_at, reason, requested_by)
  values (company, crew, 'training', '2027-03-30 23:00+02', '2027-03-31 00:00+02',
    'Pending before midnight', actors[4]);
  insert into public.planning_absences(company_id, person_id, absence_type, starts_at, ends_at,
    reason, requested_by, status, reviewed_by, reviewed_at)
  values (company, short_contract, 'rtt', '2027-03-29 12:00+02', '2027-03-29 14:00+02',
    'Cancelled request', actors[5], 'cancelled', actors[1], now());

  expected := jsonb_build_array(
    jsonb_build_object('personId', crew, 'startsOn', first_day, 'endsOn', first_day, 'state', 'available'),
    jsonb_build_object('personId', crew, 'startsOn', first_day + 1, 'endsOn', first_day + 1, 'state', 'work'),
    jsonb_build_object('personId', crew, 'startsOn', first_day + 2, 'endsOn', first_day + 4, 'state', 'occupied'),
    jsonb_build_object('personId', crew, 'startsOn', last_day, 'endsOn', last_day, 'state', 'available'),
    jsonb_build_object('personId', short_contract, 'startsOn', first_day + 1, 'endsOn', last_day - 1, 'state', 'available')
  );

  for i in 1..cardinality(roles) loop
    perform set_config('request.jwt.claim.sub', actors[i]::text, true);
    perform set_config('request.jwt.claim.role', 'authenticated', true);
    perform set_config('request.jwt.claims', json_build_object('sub', actors[i], 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    if i <= 3 then
      preview := public.planning_collective_status(first_day, last_day, 'leave', null);
      assert preview = expected, format('%s preview differs: %s', roles[i], preview);
    else
      begin
        perform public.planning_collective_status(first_day, last_day, 'leave', null);
        raise exception 'Restricted role previewed the collective operation: %', roles[i];
      exception when insufficient_privilege then null;
      end;
      begin
        perform public.planning_collective_status(first_day, last_day, 'leave', null, expected);
        raise exception 'Restricted role applied the collective operation: %', roles[i];
      exception when insufficient_privilege then null;
      end;
    end if;
    execute 'reset role';
  end loop;
  assert (select count(*) = 3 from public.planning_absences where company_id = company),
    'preview or denied apply wrote an absence';

  perform set_config('request.jwt.claim.sub', actors[1]::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', actors[1], 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  assert public.planning_collective_status(first_day, first_day + 365, 'training', repeat('a', 1000)) is not null,
    '366 inclusive days or 1000-character reason rejected';
  assert public.planning_collective_status(first_day - 21, first_day - 21, 'recovery', null) = '[]'::jsonb,
    'date outside any contract returned people';
  assert public.planning_collective_status(first_day - 21, first_day - 21, 'rtt', null, '[]'::jsonb) = '[]'::jsonb,
    'empty valid apply must return an empty array';

  for input in select * from (values
    (null::date, last_day, 'leave', null::text),
    (last_day, first_day, 'leave', null),
    (first_day, first_day + 366, 'training', null),
    (first_day, last_day, 'illness', null),
    (first_day, last_day, null, null),
    (first_day, last_day, 'leave', repeat('a', 1001))
  ) v(day1, day2, absence_type, reason) loop
    begin
      perform public.planning_collective_status(input.day1, input.day2, input.absence_type, input.reason);
      raise exception 'Invalid collective input accepted: %', input;
    exception when invalid_parameter_value then null;
    end;
  end loop;

  -- Leave out one proposed entry to prove exact comparison before any work.
  mutated := expected - 0;
  begin
    perform public.planning_collective_status(first_day, last_day, 'leave', null, mutated);
    raise exception 'Incomplete expected payload accepted';
  exception when sqlstate '55000' then
    assert sqlerrm like 'PLANNING_COLLECTIVE_STALE%', 'wrong stale error';
  end;
  -- Change only the order to prove exact array comparison.
  mutated := (expected - 0) || jsonb_build_array(expected->0);
  begin
    perform public.planning_collective_status(first_day, last_day, 'leave', null, mutated);
    raise exception 'Reordered expected payload accepted';
  exception when sqlstate '55000' then
    assert sqlerrm like 'PLANNING_COLLECTIVE_STALE%', 'wrong ordering error';
  end;

  perform public.save_planning_absence(null, crew, 'medical_visit',
    '2027-03-26 10:00+01', '2027-03-26 11:00+01', 'New demand after preview');
  begin
    perform public.planning_collective_status(first_day, last_day, 'leave', null, expected);
    raise exception 'Concurrent business change was not detected';
  exception when sqlstate '55000' then
    assert sqlerrm like 'PLANNING_COLLECTIVE_STALE%', 'wrong stale error after conflicting request';
  end;
  execute 'reset role';
  assert (select count(*) = 4 from public.planning_absences where company_id = company),
    'failed apply wrote partially';
  assert (select status = 'requested' from public.planning_absences where id = overlapping_request),
    'existing request was changed';

  execute 'set local role authenticated';
  preview := public.planning_collective_status(first_day, last_day, 'rtt', 'Collective fixture');
  result := public.planning_collective_status(first_day, last_day, 'rtt', 'Collective fixture', preview);
  assert result = preview, 'application must return the exact preview';
  begin
    perform public.planning_collective_status(first_day, last_day, 'rtt', 'Collective fixture', preview);
    raise exception 'replaying the previous preview unexpectedly succeeded';
  exception when sqlstate '55000' then
    assert sqlerrm like 'PLANNING_COLLECTIVE_STALE%', 'wrong stale error after successful application';
  end;
  preview := public.planning_collective_status(first_day, last_day, 'rtt', 'Collective fixture');
  assert not exists (select 1 from jsonb_array_elements(preview) row where row->>'state' = 'available'),
    'repeat preview claims previously applied days are free';
  assert public.planning_collective_status(first_day, last_day, 'rtt', 'Collective fixture', preview) = preview,
    'fresh empty apply did not return the same preview';
  execute 'reset role';

  assert (select count(*) = 2 from public.planning_absences
    where company_id = company and reason = 'Collective fixture' and status = 'approved'
    and absence_type = 'rtt' and requested_by = actors[1] and reviewed_by = actors[1]),
    'successful apply did not save and approve each available range exactly once';
  assert exists (select 1 from public.planning_absences
    where company_id = company and person_id = short_contract and reason = 'Collective fixture'
      and starts_at = '2027-03-27 00:00+01'::timestamptz
      and ends_at = '2027-03-31 00:00+02'::timestamptz),
    'contract bounds or local-day timestamps are incorrect across DST';
  assert exists (select 1 from public.planning_absences
    where company_id = company and person_id = crew and reason = 'Collective fixture'
      and starts_at = '2027-03-31 00:00+02'::timestamptz
      and ends_at = '2027-04-01 00:00+02'::timestamptz),
    'available day after midnight was not written';
  assert (select count(*) = 6 from public.planning_absences where company_id = company)
    and not exists (select 1 from public.planning_absences where company_id = foreign_company),
    'existing blocked days, duplicate or foreign-company rows were changed';
  assert not exists (select 1 from public.planning_absences where person_id in (generic_crew, generic_crew_alias)),
    'an imported generic crew alias received a collective absence';
  assert exists (select 1 from public.planning_assignments where id = original_work and status_label = 'En Mer'),
    'application rewrote an existing work assignment';

  -- Confirm writes use each office role's real review and request permission.
  for i in 2..3 loop
    perform set_config('request.jwt.claim.sub', actors[i]::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', actors[i], 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    preview := public.planning_collective_status(last_day + i, last_day + i, types[i], null);
    assert jsonb_array_length(preview) = 1 and preview->0->>'state' = 'available',
      'office role example requires one available person';
    assert public.planning_collective_status(last_day + i, last_day + i, types[i], null, preview) = preview,
      format('%s could not apply the collective operation', roles[i]);
    execute 'reset role';
    assert exists (select 1 from public.planning_absences
      where company_id = company and status = 'approved' and absence_type = types[i]
        and requested_by = actors[i] and reviewed_by = actors[i] and reason = ''),
      'optional empty reason or review actor was not preserved';
  end loop;
  perform set_config('request.jwt.claim.sub', actors[1]::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', actors[1], 'role', 'authenticated')::text, true);

  insert into public.people(company_id, first_name, last_name, active, hired_on)
  values (company, 'Late rollback fixture', 'Collective fixture G', true, rollback_day)
  returning id into person;
  perform set_config('test.collective_failure_person', person::text, true);
  select count(*) into surviving_rows from public.planning_absences where company_id = company;

  execute 'set local role authenticated';
  preview := public.planning_collective_status(rollback_day, rollback_day, 'training', 'collective rollback fixture');
  assert jsonb_array_length(preview) = 2 and (preview->1->>'personId')::bigint = person,
    'rollback fixture must fail after the first person is processed';
  begin
    perform public.planning_collective_status(rollback_day, rollback_day, 'training', 'collective rollback fixture', preview);
    raise exception 'forced failure was ignored';
  exception when sqlstate 'P9999' then
    assert sqlerrm = 'COLLECTIVE_TEST_REVIEW_FAILURE', 'unexpected review failure';
  end;
  execute 'reset role';
  assert (select count(*) = surviving_rows from public.planning_absences where company_id = company),
    'failure during last review left a partial collective write';
end;
$test$;

rollback;
select 'planning_collective_status_test: passed' as result;
