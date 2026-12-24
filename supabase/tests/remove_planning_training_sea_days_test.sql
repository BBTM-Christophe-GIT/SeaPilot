-- Authenticated calendar edits against a disposable company and real role policies.
begin;
set local time zone 'Europe/Paris';
set local plpgsql.check_asserts = on;

create function pg_temp.expect_training_change(person bigint, actions bigint[], cells jsonb, scenario text)
returns void language plpgsql security invoker as $$
begin
  perform public.remove_planning_training_sea_days(person, actions, cells);
  assert false, 'Unexpectedly removed cells: ' || scenario;
exception when raise_exception then
  assert sqlerrm = 'PLANNING_TRAINING_CHANGED', scenario || ': ' || sqlerrm;
end $$;

do $test$
declare
  company bigint;
  ship bigint;
  sailor bigint;
  other_person bigint;
  actor uuid;
  actors uuid[] := '{}';
  roles constant text[] := array['admin', 'marin', 'capitaine'];
  first_day constant date := '2027-03-26'; -- Paris changes to summer time on the retained rest day.
  course bigint;
  certificate bigint;
  course_ids bigint[];
  duty bigint;
  replacement bigint;
  cells jsonb;
  cell jsonb;
  result jsonb;
  imported_period bigint;
  imported_day bigint;
  imported_course bigint;
  namesake bigint;
  first_day_offset integer;
begin
  assert not has_function_privilege('anon', 'public.remove_planning_training_sea_days(bigint,bigint[],jsonb)', 'execute');
  assert (select not prosecdef from pg_proc
    where oid='public.remove_planning_training_sea_days(bigint,bigint[],jsonb)'::regprocedure);
  insert into public.companies(code,name) values('training-edit-'||gen_random_uuid(),'Training edit fixture') returning id into company;
  insert into public.vessels(company_id,name,active) values(company,'Training vessel',true) returning id into ship;
  for i in 1..3 loop
    actor := gen_random_uuid();
    insert into auth.users(id,email) values(actor,actor||'@example.invalid');
    insert into public.profiles(id,email,display_name,active_company_id)
      values(actor,actor||'@example.invalid','Training edit '||roles[i],company);
    insert into public.company_memberships(company_id,user_id,active) values(company,actor,true)
      on conflict (company_id,user_id) do update set active=true;
    insert into public.user_roles(company_id,user_id,role_key) values(company,actor,roles[i]);
    actors := array_append(actors,actor);
  end loop;
  insert into public.people(company_id,user_id,first_name,last_name,hired_on,active)
    values(company,actors[2],'Léa','Fixture',first_day-100,true) returning id into sailor;
  insert into public.people(company_id,user_id,first_name,last_name,hired_on,active)
    values(company,actors[3],'Autre','Fixture',first_day-100,true) returning id into other_person;
  insert into public.hr_action_plans(company_id,person_id,kind,title,scheduled_on,scheduled_end_on,notes)
    values(company,sailor,'training','Private course',first_day+1,first_day+2,'Private HR details') returning id into course;
  insert into public.hr_action_plans(company_id,person_id,kind,title,scheduled_on)
    values(company,sailor,'certificate','Private course',first_day+3) returning id into certificate;
  course_ids := array[course,certificate];
  insert into public.planning_assignments(company_id,vessel_id,crew_person_id,captain_person_id,starts_on,ends_on,
      starts_at,ends_at,assignment_role,status_label,watch_group,confirmation_status,comments)
    values(company,ship,sailor,other_person,first_day,first_day+4,first_day::timestamp,(first_day+4)::timestamp,
      'Matelot','En Mer','A','confirmed','Keep assignment note') returning id into duty;
  insert into public.planning_days(company_id,vessel_id,person_id,work_date,slot365,sailor_status,comments,source_label)
    select company,ship,sailor,first_day+n,'assignment:'||duty,case when n=2 then 'Repos' else 'En Mer' end,
      'Daily note '||n,'seapilot-assignment-note' from generate_series(0,4) as days(n);
  cell := jsonb_build_object('eventKind','assignment','eventId',duty,'vesselId',ship);
  cells := jsonb_build_array(cell || jsonb_build_object('workDate',first_day+1),
                             cell || jsonb_build_object('workDate',first_day+3));

  -- Neither the sailor with their own calendar nor the captain on the same watch can edit the grid.
  for i in reverse 3..1 loop
    perform set_config('request.jwt.claim.sub',actors[i]::text,true);
    perform set_config('request.jwt.claims',json_build_object('sub',actors[i],'role','authenticated')::text,true);
    execute 'set local role authenticated';
    if i=1 then exit; end if;
    if i=2 then
      assert exists(select 1 from public.planning_hr_trainings() where id=course), 'Missing own calendar fixture';
    end if;
    begin
      perform public.remove_planning_training_sea_days(sailor,course_ids,cells);
      assert false, roles[i]||' could edit the grid';
    exception when insufficient_privilege then null;
      when raise_exception then assert sqlerrm='PLANNING_TRAINING_CHANGED', sqlerrm;
    end;
    execute 'reset role';
  end loop;

  -- The whole request must fail if even one selected day has changed.
  perform pg_temp.expect_training_change(sailor,course_ids,cells || (cell || jsonb_build_object('workDate',first_day+2)), 'rest day');
  perform pg_temp.expect_training_change(sailor,course_ids,cells || (cell || jsonb_build_object('workDate',first_day)), 'outside the course');
  perform pg_temp.expect_training_change(sailor,course_ids,jsonb_set(cells,'{0,vesselId}',to_jsonb(ship+1)), 'wrong vessel');
  perform pg_temp.expect_training_change(other_person,course_ids,cells,'wrong employee');
  update public.hr_action_plans set scheduled_on=first_day+7 where id=certificate;
  perform pg_temp.expect_training_change(sailor,course_ids,cells,'rescheduled appointment');
  update public.hr_action_plans set scheduled_on=first_day+3,status='cancelled' where id=certificate;
  perform pg_temp.expect_training_change(sailor,course_ids,cells,'cancelled appointment');
  update public.hr_action_plans set status='planned' where id=certificate;
  insert into public.planning_assignments(company_id,vessel_id,crew_person_id,starts_on,ends_on,status_label,confirmation_status)
    values(company,ship,sailor,first_day+3,first_day+3,'Repos','confirmed') returning id into replacement;
  perform pg_temp.expect_training_change(sailor,course_ids,cells,'newer partial replacement');
  update public.planning_assignments set confirmation_status='cancelled' where id=replacement;
  perform pg_temp.expect_training_change(sailor,course_ids,cells || cells,'duplicate selection');
  assert exists(select 1 from public.planning_assignments where id=duty and starts_on=first_day and ends_on=first_day+4);
  assert (select count(*)=5 from public.planning_days where company_id=company and slot365='assignment:'||duty);

  result := public.remove_planning_training_sea_days(sailor,course_ids,cells);
  assert result @> '{"deletedCells":2,"affectedAssignments":1,"createdAssignmentSplits":2}'::jsonb, result::text;
  assert (select array_agg(starts_on order by starts_on)=array[first_day,first_day+2,first_day+4]
    and bool_and(starts_on=ends_on and starts_at::time=time '00:00' and ends_at::time=time '23:59:59.999999'
      and ends_at>starts_at and comments='Keep assignment note')
    from public.planning_assignments where company_id=company and confirmation_status='confirmed'),
    'Preserve valid midnight intervals on all three retained days';
  assert (select count(*)=3 from public.planning_days where company_id=company);
  assert (select count(*)=3 and bool_and(d.comments='Daily note '||(d.work_date-first_day)
      and d.sailor_status=case when d.work_date=first_day+2 then 'Repos' else 'En Mer' end)
    from public.planning_days d join public.planning_assignments a
      on d.slot365='assignment:'||a.id and d.work_date=a.starts_on and a.company_id=d.company_id
    where d.company_id=company), 'Keep each daily note and the rest override linked to the correct split';
  assert (select count(*)=2 from public.planning_hr_trainings() where id=any(course_ids)), 'HR actions were removed';
  assert exists(select 1 from public.planning_change_log where company_id=company and action='unassign' and entity_id=duty
    and changed_by=actors[1] and payload->'removed_dates'=to_jsonb(array[first_day+1,first_day+3])), 'Missing grid audit';
  assert not exists(select 1 from public.planning_change_log where company_id=company and payload::text like '%Private%'),
    'Private training data leaked to planning history';
  perform pg_temp.expect_training_change(sailor,course_ids,cells,'already removed');

  -- A historical period may lack a person ID. Require an unambiguous normalized full name.
  execute 'reset role';
  insert into public.hr_action_plans(company_id,person_id,kind,title,scheduled_on,scheduled_end_on)
    values(company,sailor,'training','Imported duty course',first_day+11,first_day+13) returning id into imported_course;
  insert into public.planning_periods(company_id,vessel_id,crew_name,vessel_name,starts_on,ends_on,sailor_status,source_label)
    values(company,ship,'LEA  FIXTURE','Training vessel',first_day+10,first_day+12,'Embarqué','sharepoint')
    returning id into imported_period;
  insert into public.planning_days(company_id,vessel_id,person_id,work_date,day_status,source_label)
    values(company,ship,sailor,first_day+13,'Travaillé','sharepoint') returning id into imported_day;
  cells := jsonb_build_array(
    jsonb_build_object('eventKind','period','eventId',imported_period,'vesselId',ship,'workDate',first_day+11),
    jsonb_build_object('eventKind','day','eventId',imported_day,'vesselId',ship,'workDate',first_day+13));
  insert into public.people(company_id,first_name,last_name,active)
    values(company,'Lea','Fixture',true) returning id into namesake;
  execute 'set local role authenticated';
  perform pg_temp.expect_training_change(sailor,array[imported_course],cells,'ambiguous historical name');
  execute 'reset role';
  delete from public.people where id=namesake;
  execute 'set local role authenticated';
  -- A newly saved manual rest day supersedes either type of historical import
  -- between opening the confirmation dialog and submitting the selection.
  foreach first_day_offset in array array[11,13] loop
    insert into public.planning_assignments(company_id,vessel_id,crew_person_id,starts_on,ends_on,status_label,confirmation_status)
      values(company,ship,sailor,first_day+first_day_offset,first_day+first_day_offset,'Repos','confirmed')
      returning id into replacement;
    perform pg_temp.expect_training_change(sailor,array[imported_course],cells,'new rest over imported duty');
    update public.planning_assignments set confirmation_status='cancelled' where id=replacement;
  end loop;
  result := public.remove_planning_training_sea_days(sailor,array[imported_course],cells);
  assert result @> '{"deletedCells":2,"affectedLegacyEvents":2,"createdLegacySplits":1}'::jsonb, result::text;
  assert not exists(select 1 from public.planning_days where id=imported_day);
  assert (select array_agg(starts_on order by starts_on)=array[first_day+10,first_day+12] and bool_and(starts_on=ends_on)
    from public.planning_periods where company_id=company), 'Only the selected imported dates should change';
  execute 'reset role';
end $test$;
rollback;
