-- Shared annotations must never grant leave or interfere with assignments.
begin;
do $test$
declare
  company bigint;
  foreign_company bigint;
  scope bigint;
  vessel bigint;
  crew bigint;
  roles text[] := array['admin', 'direction', 'armement', 'marin', 'capitaine', 'other-company', 'no-role'];
  actor uuid;
  actors uuid[] := '{}';
  first_day constant date := '2027-03-26';
  last_day constant date := '2027-03-31';
  work_before jsonb;
  leave_before jsonb;
  band_id bigint;
  foreign_id bigint;
  saved jsonb;
  edited jsonb;
  input record;
begin
  assert not has_any_column_privilege('anon', 'public.planning_collective_bands', 'SELECT');
  assert not has_function_privilege('anon',
    'public.save_planning_collective_band(bigint,integer,date,date,text)', 'EXECUTE');
  assert not has_function_privilege('anon',
    'public.delete_planning_collective_band(bigint,integer)', 'EXECUTE');
  assert not has_any_column_privilege('authenticated', 'public.planning_collective_bands', 'INSERT,UPDATE');
  assert not has_table_privilege('authenticated', 'public.planning_collective_bands', 'DELETE,TRUNCATE');
  assert not has_column_privilege('authenticated', 'public.planning_collective_bands', 'company_id', 'SELECT');

  insert into public.companies(code, name)
  values ('collective-band-fixture', 'Collective band fixture') returning id into company;
  insert into public.companies(code, name)
  values ('collective-band-foreign', 'Collective band foreign fixture') returning id into foreign_company;

  for i in 1..cardinality(roles) loop
    scope := case when roles[i] = 'other-company' then foreign_company else company end;
    actor := gen_random_uuid();
    insert into auth.users(id, email) values (actor, actor || '@example.invalid');
    insert into public.profiles(id, email, display_name, active_company_id)
    values (actor, actor || '@example.invalid', 'Collective band fixture', scope)
    on conflict (id) do update set active_company_id = excluded.active_company_id;
    insert into public.company_memberships(company_id, user_id, active)
    values (scope, actor, true) on conflict (company_id, user_id) do update set active = true;
    if roles[i] = 'other-company' then
      -- Even a manager of both companies sees only the currently active one.
      insert into public.company_memberships(company_id, user_id, active)
      values (company, actor, true) on conflict (company_id, user_id) do update set active = true;
      insert into public.user_roles(user_id, company_id, role_key) values (actor, company, 'admin');
    end if;
    if roles[i] <> 'no-role' then
      insert into public.user_roles(user_id, company_id, role_key)
      values (actor, scope, case when roles[i] = 'other-company' then 'admin' else roles[i] end);
    end if;
    actors := array_append(actors, actor);
  end loop;

  insert into public.vessels(company_id, name, acronym, active)
  values (company, 'Collective band vessel', 'CBV', true) returning id into vessel;
  insert into public.people(company_id, user_id, first_name, last_name, function_label, active, hired_on)
  values (company, actors[4], 'Matelot', 'Collective fixture', 'Matelot', true, first_day - 1)
  returning id into crew;
  insert into public.planning_assignments(company_id, vessel_id, crew_person_id,
    starts_on, ends_on, assignment_role, status_label, watch_group, confirmation_status)
  values (company, vessel, crew, first_day + 1, first_day + 2, 'Matelot', 'En Mer', 'QA A', 'confirmed');
  insert into public.planning_absences(company_id, person_id, absence_type, starts_at, ends_at, reason, requested_by)
  values (company, crew, 'illness', '2027-03-30 09:00+02', '2027-03-30 14:00+02', 'Unchanged', actors[4]);
  select jsonb_agg(a order by id) into work_before from public.planning_assignments a where company_id = company;
  select jsonb_agg(a order by id) into leave_before from public.planning_absences a where company_id = company;

  for i in 1..cardinality(roles) loop
    perform set_config('request.jwt.claim.sub', actors[i]::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', actors[i], 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';

    if roles[i] = 'admin' then
      saved := public.save_planning_collective_band(null, null, first_day, last_day, '  Fermeture annuelle  ');
      band_id := (saved->>'id')::bigint;
      assert saved = jsonb_build_object('id', band_id, 'starts_on', first_day, 'ends_on', last_day,
        'label', 'Fermeture annuelle', 'revision', 1), format('Unexpected band: %s', saved);
    end if;

    if i <= 5 then
      assert (select count(id) = 1 from public.planning_collective_bands
        where id = band_id and starts_on = first_day and ends_on = last_day
          and label = 'Fermeture annuelle' and revision = 1),
        format('Band not readable for %s', roles[i]);
    else
      assert not exists(select id from public.planning_collective_bands),
        format('Unauthorized band read for %s', roles[i]);
    end if;

    if roles[i] in ('admin', 'direction', 'armement') then
      -- Adjacent intervals are valid. A one-day band can expand to 366 days.
      saved := public.save_planning_collective_band(null, null, last_day + 1, last_day + 1, roles[i]);
      edited := public.save_planning_collective_band((saved->>'id')::bigint, 1, last_day + 1, last_day + 366, repeat('é', 100));
      assert edited = jsonb_build_object('id', (saved->>'id')::bigint, 'starts_on', last_day + 1,
        'ends_on', last_day + 366, 'label', repeat('é', 100), 'revision', 2);
      begin
        perform public.save_planning_collective_band((saved->>'id')::bigint, 2, last_day, last_day + 1, 'Overlap');
        raise exception 'Edit overlapped the last day of the first band';
      exception when exclusion_violation then null;
      end;
      begin
        perform public.save_planning_collective_band((saved->>'id')::bigint, 1, last_day + 1, last_day + 1, 'Stale edit');
        raise exception 'Stale edit accepted';
      exception when sqlstate '55000' then null;
      end;
      begin
        perform public.delete_planning_collective_band((saved->>'id')::bigint, 1);
        raise exception 'Stale delete accepted';
      exception when sqlstate '55000' then null;
      end;
      assert public.delete_planning_collective_band((saved->>'id')::bigint, 2) = (saved->>'id')::bigint;
      assert not exists(select id from public.planning_collective_bands where id = (saved->>'id')::bigint);
    elsif roles[i] = 'other-company' then
      saved := public.save_planning_collective_band(null, null, first_day, last_day, 'Second company');
      foreign_id := (saved->>'id')::bigint;
      assert (select count(id) = 1 from public.planning_collective_bands where id = foreign_id);
      begin
        perform public.save_planning_collective_band(band_id, 1, first_day - 1, first_day - 1, 'Foreign edit');
        raise exception 'Foreign edit accepted';
      exception when sqlstate '55000' then null;
      end;
      begin
        perform public.delete_planning_collective_band(band_id, 1);
        raise exception 'Foreign delete accepted';
      exception when sqlstate '55000' then null;
      end;
    else
      begin
        perform public.save_planning_collective_band(null, null, first_day - 1, first_day - 1, 'Unauthorized insert');
        raise exception 'Unauthorized insert for %', roles[i];
      exception when insufficient_privilege then null;
      end;
      begin
        perform public.save_planning_collective_band(band_id, 1, first_day, last_day, 'Unauthorized edit');
        raise exception 'Unauthorized edit for %', roles[i];
      exception when insufficient_privilege then null;
      end;
      begin
        perform public.delete_planning_collective_band(band_id, 1);
        raise exception 'Unauthorized delete for %', roles[i];
      exception when insufficient_privilege then null;
      end;
    end if;
    execute 'reset role';
  end loop;

  perform set_config('request.jwt.claim.sub', actors[1]::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', actors[1], 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  assert not exists(select id from public.planning_collective_bands where id = foreign_id);

  for input in select * from (values
    (null::date, last_day, 'No start'),
    (first_day, null, 'No end'),
    (last_day, first_day, 'Reversed'),
    (first_day, first_day + 366, 'Too long'),
    (first_day, last_day, null),
    (first_day, last_day, E' \t\n '),
    (first_day, last_day, repeat('é', 101))
  ) v(day1, day2, caption) loop
    begin
      perform public.save_planning_collective_band(null, null, input.day1, input.day2, input.caption);
      raise exception 'Invalid collective band accepted: %', input;
    exception when invalid_parameter_value then null;
    end;
  end loop;

  begin
    perform public.save_planning_collective_band(band_id, null, first_day, last_day, 'Missing revision');
    raise exception 'Edit accepted without a revision';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.delete_planning_collective_band(band_id, null);
    raise exception 'Delete accepted without a revision';
  exception when invalid_parameter_value then null;
  end;

  for input in select * from (values
    (first_day, last_day), (first_day - 1, first_day), (first_day + 1, first_day + 2),
    (last_day, last_day + 1), (first_day - 1, last_day + 1)
  ) v(day1, day2) loop
    begin
      perform public.save_planning_collective_band(null, null, input.day1, input.day2, 'Overlap');
      raise exception 'Overlapping band accepted: %', input;
    exception when exclusion_violation then null;
    end;
  end loop;
  assert (select count(id) = 1 from public.planning_collective_bands);
  execute 'reset role';
  assert (select jsonb_agg(a order by id) = work_before from public.planning_assignments a where company_id = company),
    'Collective band changed the confirmed work period';
  assert (select jsonb_agg(a order by id) = leave_before from public.planning_absences a where company_id = company),
    'Collective band created or modified an absence';

  -- The existing work stays editable by the Planning team inside the band.
  execute 'set local role authenticated';
  update public.planning_assignments set ends_on = first_day + 3
    where company_id = company and crew_person_id = crew and confirmation_status = 'confirmed';
  assert found, 'The band blocked edits to confirmed work';
  assert exists(select id from public.planning_collective_bands where id = band_id and revision = 1),
    'Changing a work period must preserve its collective band';
  execute 'reset role';
end
$test$;
rollback;
