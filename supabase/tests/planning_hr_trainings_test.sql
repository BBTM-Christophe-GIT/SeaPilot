-- Independent Auth identities exercise live appointment RLS, not UI previews.
begin;
set local time zone 'Europe/Paris';
do $$
declare
  company bigint;
  foreign_company bigint;
  foreign_person bigint;
  ship bigint;
  actors uuid[] := '{}';
  people_ids bigint[] := '{}';
  roles constant text[] := array['admin','direction','armement','capitaine','marin'];
  actor uuid;
  person bigint;
  appointment bigint;
  document bigint;
  all_appointments bigint[];
  expected_rows integer;
  scope text;
begin
  assert not has_function_privilege('anon','public.planning_hr_trainings()','execute'), 'Anonymous calendar access';
  assert (select not prosecdef and provolatile='s' from pg_proc where oid='public.planning_hr_trainings()'::regprocedure),
    'The Planning projection must be read-only and use the caller’s RLS';
  assert not has_function_privilege('anon','public.planning_hr_training_details(bigint,bigint[])','execute'),
    'Anonymous appointment detail access';
  assert (select not prosecdef and provolatile='s' from pg_proc
    where oid='public.planning_hr_training_details(bigint,bigint[])'::regprocedure), 'Detail access must use the caller’s RLS';

  insert into public.companies(code,name) values('hr-calendar-'||gen_random_uuid(),'HR calendar') returning id into company;
  insert into public.companies(code,name) values('hr-calendar-'||gen_random_uuid(),'Other tenant') returning id into foreign_company;
  insert into public.people(company_id,first_name,last_name,active) values(foreign_company,'Other','Tenant',true)
    returning id into foreign_person;
  insert into public.hr_action_plans(company_id,person_id,kind,title,scheduled_on,location)
    values(foreign_company,foreign_person,'training','Foreign training',current_date,'Other office');
  update public.role_module_permissions set is_visible=true where module_key in ('planning','humanResources');

  for i in 1..5 loop
    actor := gen_random_uuid();
    insert into auth.users(id,email) values(actor,actor||'@example.invalid');
    insert into public.profiles(id,email,display_name,active_company_id)
      values(actor,actor||'@example.invalid','Training '||roles[i],company);
    insert into public.company_memberships(company_id,user_id,active) values(company,actor,true)
      on conflict (company_id,user_id) do update set active=true;
    insert into public.user_roles(company_id,user_id,role_key) values(company,actor,roles[i]);
    insert into public.people(company_id,user_id,first_name,last_name,hired_on,active)
      values(company,actor,'Planning',roles[i],current_date-180,true) returning id into person;
    actors := array_append(actors,actor);
    people_ids := array_append(people_ids,person);
    insert into public.hr_action_plans(company_id,person_id,kind,title,status,scheduled_on,scheduled_end_on,completed_on,location,notes)
    values
      (company,person,'training','Formation '||roles[i],'planned',current_date,current_date+2,null,'Private venue','Private notes'),
      (company,person,'certificate','Certificat '||roles[i],'completed',current_date-3,null,current_date-2,'Office','Private notes'),
      (company,person,'medical_visit','Confidential visit','planned',current_date,null,null,'Office',''),
      (company,person,'annual_review','Confidential interview','planned',current_date,null,null,'Office',''),
      (company,person,'training','Cancelled appointment','cancelled',current_date,null,null,'Office',''),
      (company,person,'certificate','No schedule','completed',null,null,current_date-1,'Office','');
    insert into public.hr_documents(company_id,person_id,category_key,title,status)
      values(company,person,'certificate','Brevet '||roles[i],'valid') returning id into document;
    update public.hr_action_plans set document_id=document, owner_name='RH', due_on=current_date+30
      where person_id=person and kind='training' and status='planned';
  end loop;
  select array_agg(id) into all_appointments from public.hr_action_plans where company_id in (company, foreign_company);

  -- Same-watch HR access for the captain must not widen the personal calendar.
  insert into public.vessels(company_id,name,active) values(company,'Training fixture',true) returning id into ship;
  insert into public.planning_assignments(company_id,vessel_id,crew_person_id,captain_person_id,starts_on,ends_on,
    watch_group,confirmation_status,source_label)
  select company,ship,crew,people_ids[4],current_date,current_date+5,'Watch A','confirmed','hr-calendar-test'
  from unnest(array[people_ids[4],people_ids[5]]) as member(crew);

  for i in 1..5 loop
    actor := actors[i];
    person := people_ids[i];
    expected_rows := case when roles[i] in ('admin','direction','armement') then 10 else 2 end;
    perform set_config('request.jwt.claim.sub',actor::text,true);
    perform set_config('request.jwt.claims',json_build_object('sub',actor,'role','authenticated')::text,true);
    execute 'set local role authenticated';
    if roles[i]='capitaine' then
      assert exists(select 1 from public.hr_action_plans where person_id=people_ids[5] and kind='training'),
        'Fixture must allow access to the teammate in HR';
    end if;
    assert (select count(*)=expected_rows from public.planning_hr_trainings()), 'Wrong role or appointment scope';
    assert not exists(select 1 from public.planning_hr_trainings() where person_id=foreign_person), 'Foreign training exposed';
    assert exists(select 1 from public.planning_hr_trainings() t where t.person_id=person
      and to_jsonb(t)=jsonb_build_object('id',t.id,'person_id',person,'title','Formation '||roles[i],
        'starts_on',current_date,'ends_on',current_date+2)), 'Incorrect interval, title or additional private data';
    assert exists(select 1 from public.planning_hr_trainings() where person_id=person and title='Certificat '||roles[i]
      and starts_on=current_date-3 and ends_on=starts_on), 'One-day certificate must use its booked day';
    select id into strict appointment from public.planning_hr_trainings() where person_id=person and title='Formation '||roles[i];
    assert (select count(*)=1 and bool_and(id=appointment and person_id=person and document_title='Brevet '||roles[i]
      and owner_name='RH' and due_on=current_date+30 and location='Private venue' and notes='Private notes')
      from public.planning_hr_training_details(person,array[appointment])), 'Missing or unrelated appointment details';
    assert (select count(*)=2 and bool_and(person_id=person and kind in ('training','certificate'))
      from public.planning_hr_training_details(person,all_appointments)), 'Other HR records leaked into the selected details';
    assert not exists(select 1 from public.planning_hr_training_details(foreign_person,all_appointments)),
      'Foreign details exposed';
    assert (select count(*)=case when roles[i] in ('admin','direction','armement') then 2 else 0 end
      from public.planning_hr_training_details(case when i=5 then people_ids[4] else people_ids[5] end,all_appointments)),
      'Detail access to another employee must follow Planning scope, even on a shared watch';
    execute 'reset role';

    update public.role_module_permissions set is_visible=false where role_key=roles[i] and module_key='humanResources';
    execute 'set local role authenticated';
    assert (select count(*)=expected_rows and bool_and(title='Formation') from public.planning_hr_trainings()),
      'Hidden HR module must not leak appointment titles';
    assert not exists(select 1 from public.planning_hr_training_details(person,all_appointments)), 'Hidden HR details leaked';
    execute 'reset role';
    update public.role_module_permissions set is_visible=true where role_key=roles[i] and module_key='humanResources';

    update public.role_module_permissions set is_visible=false where role_key=roles[i] and module_key='planning';
    execute 'set local role authenticated';
    assert not exists(select 1 from public.planning_hr_trainings()), 'Hidden Planning module still accessible';
    assert not exists(select 1 from public.planning_hr_training_details(person,all_appointments)), 'Hidden Planning details leaked';
    execute 'reset role';
    update public.role_module_permissions set is_visible=true where role_key=roles[i] and module_key='planning';

    delete from public.planning_action_permissions where role_key=roles[i] and action_key='read' returning scope_mode into strict scope;
    execute 'set local role authenticated';
    assert not exists(select 1 from public.planning_hr_trainings()), 'Planning read revocation ignored';
    assert not exists(select 1 from public.planning_hr_training_details(person,all_appointments)), 'Details after read revocation';
    execute 'reset role';
    insert into public.planning_action_permissions(role_key,action_key,scope_mode) values(roles[i],'read',scope);
  end loop;

  -- The last actor is the sailor. Foreign manager roles and shared HR updates
  -- must not expose another person's training or create stale calendar rows.
  insert into public.company_memberships(company_id,user_id,active) values(foreign_company,actor,true);
  insert into public.user_roles(company_id,user_id,role_key) values(foreign_company,actor,'admin');
  update public.hr_action_plans set title='Rescheduled', scheduled_on=current_date+8,scheduled_end_on=current_date+9
    where person_id=person and kind='training' and status='planned' returning id into strict appointment;
  execute 'set local role authenticated';
  assert (select count(*)=2 and bool_and(person_id=person) from public.planning_hr_trainings()), 'Foreign roles grant access';
  assert exists(select 1 from public.planning_hr_trainings() where id=appointment and title='Rescheduled'
    and starts_on=current_date+8 and ends_on=current_date+9), 'Rescheduled training did not move';
  execute 'reset role';
  update public.hr_action_plans set status='cancelled' where id=appointment;
  delete from public.hr_action_plans where person_id=person and kind='certificate';
  execute 'set local role authenticated';
  assert not exists(select 1 from public.planning_hr_trainings()), 'Cancelled or deleted training still visible';
  assert not exists(select 1 from public.planning_hr_training_details(person,all_appointments)), 'Cancelled or deleted details exposed';
  execute 'reset role';

  update public.hr_action_plans set status='planned' where id=appointment;
  update public.company_memberships set active=false where company_id=company and user_id=actor;
  execute 'set local role authenticated';
  assert not exists(select 1 from public.planning_hr_trainings()), 'Inactive membership has training access';
  assert not exists(select 1 from public.planning_hr_training_details(person,all_appointments)), 'Inactive member saw training details';
  execute 'reset role';
end $$;
rollback;
