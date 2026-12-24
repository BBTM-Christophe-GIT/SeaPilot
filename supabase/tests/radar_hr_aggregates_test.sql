begin;

do $$
declare
  today constant date := '2026-04-15';
  company bigint;
  other_company bigint;
  crew_vessel bigint;
  empty_vessel bigint;
  missing_vessel bigint;
  history_vessel bigint;
  foreign_vessel bigint;
  north_crew bigint;
  south_crew bigint;
  missing_crew bigint;
  returning_crew bigint;
  cancelled_crew bigint;
  foreign_crew bigint;
  medical_document bigint;
  result jsonb;
begin
  assert not has_function_privilege('anon', 'private.radar_hr_scores(bigint,bigint[],date)', 'execute'),
    'An anonymous client may not execute the internal HR helper';
  assert not has_function_privilege('authenticated', 'private.radar_hr_scores(bigint,bigint[],date)', 'execute'),
    'An authenticated client may not execute the internal HR helper';
  assert not exists (
    select 1
    from pg_proc routine
    cross join lateral aclexplode(coalesce(routine.proacl, acldefault('f', routine.proowner))) grant_entry
    where routine.oid = 'private.radar_hr_scores(bigint,bigint[],date)'::regprocedure
      and grant_entry.grantee = 0 and grant_entry.privilege_type = 'EXECUTE'
  ), 'The internal HR helper has no PUBLIC execute privilege';
  assert (
    select not routine.prosecdef and routine.provolatile = 's'
    from pg_proc routine
    where routine.oid = 'private.radar_hr_scores(bigint,bigint[],date)'::regprocedure
  ), 'Only the public wrapper may supply elevated privileges';

  insert into public.companies(code, name) values ('radar-hr-test', 'Radar HR fixture') returning id into company;
  insert into public.companies(code, name) values ('radar-hr-foreign', 'Radar HR foreign fixture') returning id into other_company;
  insert into public.vessels(company_id, name) values (company, 'RADAR HR TWO WATCHES') returning id into crew_vessel;
  insert into public.vessels(company_id, name) values (company, 'RADAR HR EMPTY') returning id into empty_vessel;
  insert into public.vessels(company_id, name) values (company, 'RADAR HR NO DOSSIER') returning id into missing_vessel;
  insert into public.vessels(company_id, name) values (company, 'RADAR HR EMPLOYMENT GAP') returning id into history_vessel;
  insert into public.vessels(company_id, name) values (other_company, 'RADAR HR OTHER COMPANY') returning id into foreign_vessel;

  insert into public.people(company_id, first_name, last_name, function_label, hired_on)
  values (company, 'Nord', 'RADAR HR TEST', 'Capitaine', '2025-01-01') returning id into north_crew;
  insert into public.people(company_id, first_name, last_name, function_label, hired_on)
  values (company, 'Sud', 'RADAR HR TEST', 'Matelot', '2025-01-01') returning id into south_crew;
  insert into public.people(company_id, first_name, last_name, function_label, hired_on)
  values (company, 'Dossier', 'RADAR HR TEST', 'Matelot', today) returning id into missing_crew;
  insert into public.people(company_id, first_name, last_name, function_label, hired_on, employment_periods)
  values (company, 'Retour', 'RADAR HR TEST', 'Matelot', '2026-05-01', '[
    {"hiredOn":"2025-01-01","departedOn":"2026-04-15","contractType":"CDD","departureReason":""},
    {"hiredOn":"2026-05-01","departedOn":"","contractType":"CDD","departureReason":""}
  ]'::jsonb) returning id into returning_crew;
  insert into public.people(company_id, first_name, last_name, function_label, hired_on)
  values (company, 'Annulé', 'RADAR HR TEST', 'Matelot', '2025-01-01') returning id into cancelled_crew;
  insert into public.people(company_id, first_name, last_name, function_label, hired_on)
  values (other_company, 'Autre', 'RADAR HR TEST', 'Matelot', '2025-01-01') returning id into foreign_crew;

  -- The aggregate must also handle historical rows whose employment was later revised.
  set local session_replication_role = replica;
  insert into public.planning_assignments(
    company_id, vessel_id, crew_person_id, captain_person_id, starts_on, ends_on,
    starts_at, ends_at, status_label, confirmation_status, watch_group, source_label
  ) values
    (company, crew_vessel, north_crew, north_crew, '2026-04-01', '2026-04-30',
      '2026-04-01 06:00Z', '2026-04-30 18:00Z', 'En Mer', 'confirmed', 'Bordée 1', 'radar-hr-test'),
    (company, crew_vessel, south_crew, north_crew, '2026-04-01', '2026-04-30',
      '2026-04-01 06:00Z', '2026-04-30 18:00Z', 'En Mer', 'provisional', 'Bordée 2', 'radar-hr-test'),
    (company, crew_vessel, cancelled_crew, null, '2026-04-01', '2026-04-30',
      '2026-04-01 06:00Z', '2026-04-30 18:00Z', 'En Mer', 'cancelled', 'Bordée 2', 'radar-hr-test'),
    (company, missing_vessel, missing_crew, null, today, today,
      '2026-04-15 06:00Z', '2026-04-15 18:00Z', 'En Mer', 'confirmed', 'Bordée 1', 'radar-hr-test'),
    (company, history_vessel, returning_crew, null, '2026-04-01', '2026-05-03',
      '2026-04-01 06:00Z', '2026-05-03 18:00Z', 'En Mer', 'confirmed', 'Bordée 1', 'radar-hr-test'),
    (other_company, foreign_vessel, foreign_crew, null, today, today,
      '2026-04-15 06:00Z', '2026-04-15 18:00Z', 'En Mer', 'confirmed', 'Bordée 1', 'radar-hr-test');
  set local session_replication_role = origin;

  insert into public.hr_documents(company_id, person_id, category_key, title, status, expires_on)
  values (company, north_crew, 'medical_visit', 'Aptitude synthétique', 'valid', '2026-06-01')
  returning id into medical_document;
  insert into public.hr_documents(company_id, person_id, category_key, title, status, expires_on) values
    (company, north_crew, 'certificate', 'Brevet valide', 'valid', '2027-01-01'),
    (company, south_crew, 'certificate', 'Brevet échu', 'valid', '2026-04-01');
  insert into public.hr_action_plans(company_id, person_id, document_id, kind, title, due_on, scheduled_on, location) values
    (company, north_crew, medical_document, 'medical_visit', 'Renouvellement réservé', '2026-06-01', '2026-04-20', 'Centre'),
    (company, south_crew, null, 'training', 'Formation réservée', '2026-05-14', '2026-05-06', 'Bureau'),
    (company, south_crew, null, 'annual_review', 'Entretien réservé', null, '2026-05-06', 'Bureau');
  insert into public.annual_reviews(
    company_id, review_year, due_on, employee_person_id, manager_person_id, employee_name_snapshot, manager_name_snapshot,
    status, starts_at, ends_at, meeting_mode, meeting_location, proposed_by_person_id, manager_validated_at
  ) values (
    company, 2026, '2026-12-31', north_crew, south_crew, 'Nord TEST', 'Sud TEST',
    'awaiting_signature', '2026-04-13 08:00Z', '2026-04-13 09:00Z',
    'in_person', 'Bureau', south_crew, '2026-04-14 08:00Z'
  );

  result := private.radar_hr_scores(company, array[crew_vessel, empty_vessel, missing_vessel, history_vessel, foreign_vessel, crew_vessel], today);
  -- Two watches: medical 50, certificates 50, appointments 67, reviews 75.
  assert result = jsonb_build_object(
    crew_vessel::text, '{"humanResources":{"score":60,"people":2}}'::jsonb,
    empty_vessel::text, '{"humanResources":{"score":null,"people":0}}'::jsonb,
    missing_vessel::text, '{"humanResources":{"score":0,"people":1}}'::jsonb,
    history_vessel::text, '{"humanResources":{"score":null,"people":0}}'::jsonb,
    foreign_vessel::text, '{"humanResources":{"score":null,"people":0}}'::jsonb
  ), format('Unexpected HR aggregates for the two watches, empty dossiers or other tenant: %s', result);

  update public.hr_action_plans set location='' where person_id=south_crew and kind='training';
  assert private.radar_hr_scores(company, array[crew_vessel], today)->crew_vessel::text = result->crew_vessel::text,
    'A booked training still counts when the location is unknown';
  update public.hr_action_plans set kind='certificate' where person_id=south_crew and kind='training';
  assert private.radar_hr_scores(company, array[crew_vessel], today)->crew_vessel::text = result->crew_vessel::text,
    'A booked certificate still counts when the location is unknown';
  update public.hr_action_plans set kind='training' where person_id=south_crew and kind='certificate';

  -- The start, not the end, must meet the deadline. The booking stays active
  -- through the last day, including when it has already been in progress.
  update public.hr_action_plans set scheduled_on=today-2, scheduled_end_on=today, due_on=today-2
    where person_id=south_crew and kind='training';
  assert private.radar_hr_scores(company, array[crew_vessel], today)->crew_vessel::text = result->crew_vessel::text,
    'An appointment ending today and starting on its deadline still counts';
  update public.hr_action_plans set scheduled_end_on=today-1 where person_id=south_crew and kind='training';
  assert private.radar_hr_scores(company, array[crew_vessel], today)->crew_vessel::text
    = '{"humanResources":{"score":53,"people":2}}'::jsonb, 'A finished booking no longer counts';
  update public.hr_action_plans set scheduled_end_on=today+3, due_on=today-3
    where person_id=south_crew and kind='training';
  assert private.radar_hr_scores(company, array[crew_vessel], today)->crew_vessel::text
    = '{"humanResources":{"score":53,"people":2}}'::jsonb, 'Starting after the deadline is still too late';
  update public.hr_action_plans set scheduled_end_on=null, due_on=today+1 where person_id=south_crew and kind='training';
  assert private.radar_hr_scores(company, array[crew_vessel], today)->crew_vessel::text
    = '{"humanResources":{"score":53,"people":2}}'::jsonb, 'A missing end date keeps the single-day rule';

  assert (private.radar_hr_scores(company, array[history_vessel], today - 1)->history_vessel::text)
    = '{"humanResources":{"score":0,"people":1}}'::jsonb, 'The last day before departure still counts';
  assert (private.radar_hr_scores(company, array[history_vessel], date '2026-05-01')->history_vessel::text)
    = '{"humanResources":{"score":0,"people":1}}'::jsonb, 'The first day of a subsequent contract counts';
  assert private.radar_hr_scores(company, array[]::bigint[], today) = '{}'::jsonb,
    'Without requested vessels the aggregate is empty';
end;
$$;

rollback;
