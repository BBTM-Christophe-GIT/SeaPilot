-- Reproducible vessel-level exercise scores. All fixtures roll back.
begin;

do $test$
declare
  company bigint;
  main_vessel bigint;
  second_vessel bigint;
  empty_vessel bigint;
  unrequested_vessel bigint;
  sailor_ids bigint[] := '{}';
  sailor bigint;
  issuer constant uuid := '8c921000-0000-4000-8000-000000000001';
  report record;
  report_id bigint;
  payload jsonb;
  main_result jsonb;
  second_result jsonb;
  empty_result jsonb;
  cutoff constant date := '2026-03-15';
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{}', true);

  insert into public.companies(code, name)
    values ('radar-exercise-scores-fixture', 'Synthetic exercise radar') returning id into company;
  insert into public.vessels(company_id, name) values (company, 'Radar exercise main') returning id into main_vessel;
  insert into public.vessels(company_id, name) values (company, 'Radar exercise second') returning id into second_vessel;
  insert into public.vessels(company_id, name) values (company, 'Radar exercise empty') returning id into empty_vessel;
  insert into public.vessels(company_id, name) values (company, 'Radar exercise not requested') returning id into unrequested_vessel;
  insert into auth.users(id, email) values (issuer, 'radar-exercise-issuer@example.invalid');
  insert into public.profiles(id, email, display_name, active_company_id)
    values (issuer, 'radar-exercise-issuer@example.invalid', 'Synthetic report issuer', company)
    on conflict (id) do update set active_company_id = excluded.active_company_id;

  for i in 1..8 loop
    insert into public.people(company_id, first_name, last_name, employment_population, hired_on)
      values (company, 'Synthetic radar', 'Sailor ' || i, 'offshore', date '2026-01-01') returning id into sailor;
    sailor_ids := array_append(sailor_ids, sailor);
  end loop;

  -- Keep the score arithmetic independent of additions to the exercise catalogue.
  insert into public.emergency_exercise_types(key, label, display_order, active)
    values ('tbt', 'Synthetic TBT outside exercise score', 990, true)
    on conflict (key) do update set active = excluded.active;
  update public.emergency_exercise_types
    set active = key in ('fire-protection', 'abandon-ship', 'anti-pollution', 'tbt');

  insert into public.planning_assignments(company_id, vessel_id, crew_person_id, captain_person_id,
    starts_on, ends_on, confirmation_status, watch_group, status_label)
  select company, main_vessel, sailor_ids[assignment.sailor_index], sailor_ids[8],
    assignment.first_on, assignment.last_on, 'confirmed', assignment.watch, 'En Mer'
  from (values
    (1, date '2026-01-05', date '2026-01-07', 'A'),
    (2, date '2026-01-05', date '2026-01-07', 'A'),
    (3, date '2026-01-12', date '2026-01-14', 'B'),
    (4, date '2026-01-12', date '2026-01-14', 'B'),
    (1, date '2026-02-04', date '2026-02-06', 'A'),
    (2, date '2026-02-04', date '2026-02-06', 'A'),
    (3, date '2026-02-12', date '2026-02-14', 'B'),
    (4, date '2026-02-12', date '2026-02-14', 'B'),
    (5, date '2026-03-13', date '2026-03-22', 'A')
  ) assignment(sailor_index, first_on, last_on, watch);

  insert into public.planning_assignments(company_id, vessel_id, crew_person_id,
    starts_on, ends_on, confirmation_status, watch_group, status_label)
  values
    (company, second_vessel, sailor_ids[6], date '2026-01-22', date '2026-01-23', 'confirmed', 'A', 'En Mer'),
    -- Conflict on a vessel outside the requested output must still suppress presence.
    (company, unrequested_vessel, sailor_ids[1], date '2026-01-07', date '2026-01-07', 'confirmed', 'A', 'En Mer'),
    (company, main_vessel, sailor_ids[7], date '2026-01-10', date '2026-01-11', 'provisional', 'B', 'En Mer');

  insert into public.planning_days(company_id, person_id, vessel_id, work_date, sailor_status, source_label)
  values (company, sailor_ids[2], null, date '2026-02-06', 'A Terre', 'sharepoint');
  insert into public.planning_absences(company_id, person_id, absence_type, starts_at, ends_at, status,
    reason, requested_by, reviewed_by, reviewed_at)
  values (company, sailor_ids[4], 'leave', '2026-01-12 00:00+01', '2026-01-13 00:00+01', 'approved',
    'Synthetic radar absence', issuer, issuer, now());

  for report in select * from (values
    (1, main_vessel, date '2026-01-05', 'validated', false, true, array[1,2,3,7,8],
      array['fire-protection','abandon-ship']),
    (2, main_vessel, date '2026-01-06', 'submitted', false, false, array[1],
      array['fire-protection']),
    (3, main_vessel, date '2026-01-07', 'validated', false, true, array[1],
      array['anti-pollution']),
    (4, main_vessel, date '2026-01-12', 'validated', false, true, array[3,4],
      array['anti-pollution']),
    (5, second_vessel, date '2026-01-22', 'validated', false, false, array[6],
      array['fire-protection']),
    (6, main_vessel, date '2026-02-04', 'draft', false, true, array[2],
      array['fire-protection']),
    (7, main_vessel, date '2026-02-05', 'validated', true, true, array[2],
      array['abandon-ship']),
    (8, main_vessel, date '2026-02-06', 'validated', false, true, array[2],
      array['abandon-ship']),
    (9, main_vessel, date '2026-03-13', 'validated', false, true, array[5],
      array['fire-protection']),
    (10, main_vessel, date '2026-03-20', 'validated', false, true, array[5],
      array['abandon-ship'])
  ) reports(number, vessel_id, report_on, status, deleted, tbt, crew_indexes, exercises) loop
    insert into public.dpr_reports(company_id, vessel_id, report_date, issuer_user_id,
      issuer_name_snapshot, status, dpr_number, submitted_by, submitted_at, validated_by,
      validated_at, deleted_at, deleted_by, deletion_reason)
    values (company, report.vessel_id, report.report_on, issuer, 'Synthetic report issuer',
      report.status, report.number, issuer, now(), issuer, now(),
      case when report.deleted then now() end, case when report.deleted then issuer end,
      case when report.deleted then 'Synthetic deletion' end) returning id into report_id;

    insert into public.dpr_crew_members(dpr_id, company_id, person_id, crew_function, display_name_snapshot)
      select report_id, company, sailor_ids[crew_index], 'execution', 'Synthetic radar crew'
      from unnest(report.crew_indexes) crew_index;
    if report.number = 1 then
      insert into public.dpr_crew_members(dpr_id, company_id, person_id, crew_function, display_name_snapshot)
        values (report_id, company, sailor_ids[1], 'chief-engineer', 'Duplicate synthetic crew function');
    end if;
    insert into public.dpr_emergency_exercises(dpr_id, company_id, exercise_type_key)
      select report_id, company, exercise_key from unnest(report.exercises) exercise_key;
    if report.tbt then
      insert into public.dpr_hse_actions(dpr_id, company_id, tbt_performed, tbt_theme)
        values (report_id, company, true, 'Synthetic radar toolbox');
    end if;
  end loop;

  payload := private.radar_exercise_scores(company, array[main_vessel, second_vessel, empty_vessel, main_vessel], cutoff);
  main_result := payload->main_vessel::text->'emergencyExercises';
  second_result := payload->second_vessel::text->'emergencyExercises';
  empty_result := payload->empty_vessel::text->'emergencyExercises';

  -- Exact payload shape excludes names, personal ids and per-type small counts.
  assert payload - array[main_vessel::text, second_vessel::text, empty_vessel::text] = '{}'::jsonb,
    'Unrequested vessel leaked into the aggregate';
  assert main_result = '{
    "score":25,"criteria":{"fire-protection":25,"abandon-ship":25,"anti-pollution":25},
    "weights":{"fire-protection":40,"abandon-ship":40,"anti-pollution":20},
    "covered":5,"closed":20,"people":4,"tbt":4
  }'::jsonb, format('Main vessel coverage, closed obligations, population or TBT changed: %s', main_result);
  assert second_result = '{
    "score":33,"criteria":{"fire-protection":100,"abandon-ship":0,"anti-pollution":0},
    "weights":{"fire-protection":33.33,"abandon-ship":33.33,"anti-pollution":33.33},
    "covered":1,"closed":3,"people":1,"tbt":0
  }'::jsonb, format('Independent vessel aggregation or rounding changed: %s', second_result);
  assert empty_result = '{
    "score":null,"criteria":{"fire-protection":null,"abandon-ship":null,"anti-pollution":null},
    "weights":{"fire-protection":0,"abandon-ship":0,"anti-pollution":0},
    "covered":0,"closed":0,"people":0,"tbt":0
  }'::jsonb, 'A requested vessel without obligations must still be returned unrated';
  assert payload = jsonb_build_object(
    main_vessel::text, jsonb_build_object('emergencyExercises', main_result),
    second_vessel::text, jsonb_build_object('emergencyExercises', second_result),
    empty_vessel::text, jsonb_build_object('emergencyExercises', empty_result)
  ), 'Unexpected keys outside exercise aggregates';

  main_result := private.radar_exercise_scores(company, array[main_vessel], date '2026-02-01')
    ->main_vessel::text->'emergencyExercises';
  assert main_result = '{
    "score":50,"criteria":{"fire-protection":50,"abandon-ship":50,"anti-pollution":null},
    "weights":{"fire-protection":50,"abandon-ship":50,"anti-pollution":0},
    "covered":4,"closed":8,"people":4,"tbt":3
  }'::jsonb, 'February first closes January only and keeps the Jan-Feb obligation open';

  main_result := private.radar_exercise_scores(company, array[main_vessel], date '2026-01-31')
    ->main_vessel::text->'emergencyExercises';
  assert main_result = empty_result || '{"tbt":3}'::jsonb,
    'On the last day of January, no obligations are closed but TBT remains visible';
end;
$test$;

rollback;
select 'radar_exercise_aggregates_test: passed' as result;