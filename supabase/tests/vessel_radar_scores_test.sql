-- Check the public endpoint under actual authenticated roles, including the
-- automatically selected single-vessel view. All fixture changes roll back.
begin;
insert into public.role_module_permissions(role_key,module_key,is_visible)
select key, module, true from public.roles
cross join unnest(array['home','humanResources','emergencyExercises','internalAudits','procedures','certificates','purchaseRequests']) module
where key in ('admin','direction','armement','capitaine','marin')
on conflict(role_key,module_key) do update set is_visible=true;

do $test$
declare
  company bigint;
  foreign_company bigint;
  vessel bigint;
  outside bigint;
  other bigint;
  captain bigint;
  person bigint;
  actor uuid;
  role_name text;
  day date := (now() at time zone 'Europe/Paris')::date;
  scores jsonb;
  safety jsonb;
  method_id bigint;
  legacy_id bigint;
  reference jsonb;
  i int;
begin
  perform set_config('request.jwt.claim.sub','',true);
  perform set_config('request.jwt.claims','{}',true);
  if has_function_privilege('anon','public.vessel_radar_scores(bigint[])','EXECUTE')
    or has_function_privilege('anon','private.vessel_radar_scores(bigint[])','EXECUTE')
    or has_function_privilege('anon','public.radar_safety_scores(bigint[])','EXECUTE')
    or has_function_privilege('anon','private.radar_safety_scores(bigint[])','EXECUTE')
    or exists(select 1 from pg_proc f where f.pronamespace='private'::regnamespace
      and f.proname in ('radar_exercise_scores','radar_hr_scores','radar_operational_scores')
      and (has_function_privilege('authenticated', f.oid,'EXECUTE') or has_function_privilege('anon', f.oid,'EXECUTE')))
    then raise exception 'Unprotected vessel scores'; end if;

  insert into public.companies(code,name) values('radar-personas','Radar scores company') returning id into company;
  insert into public.companies(code,name) values('radar-elsewhere','Other company') returning id into foreign_company;
  insert into public.vessels(company_id,name) values(company,'Radar assigned') returning id into vessel;
  insert into public.vessels(company_id,name) values(company,'Radar unassigned') returning id into outside;
  insert into public.vessels(company_id,name) values(foreign_company,'Radar foreign') returning id into other;
  for i in 1..5 loop
    role_name := (array['admin','direction','armement','capitaine','marin'])[i];
    actor := ('bac50000-0000-4000-8000-00000000000'||i)::uuid;
    insert into auth.users(id,email) values(actor,'radar-'||role_name||'@example.invalid');
    insert into public.profiles(id,email,display_name,active_company_id)
      values(actor,'radar-'||role_name||'@example.invalid',role_name,company);
    insert into public.company_memberships(company_id,user_id,active) values(company,actor,true)
      on conflict(company_id,user_id) do update set active=true;
    insert into public.user_roles(user_id,company_id,role_key) values(actor,company,role_name);
    if i >= 4 then
      insert into public.people(company_id,user_id,first_name,last_name,employment_population,hired_on)
        values(company,actor,'PRIVATE','Radar tester '||i,'offshore',day-100) returning id into person;
      if i=4 then captain:=person; end if;
      insert into public.planning_assignments(company_id,vessel_id,crew_person_id,captain_person_id,starts_on,ends_on,confirmation_status,watch_group,status_label)
        values(company,vessel,person,captain,day-38,day+1,'confirmed',case when i=4 then 'A' else 'B' end,'En Mer');
    end if;
  end loop;

  -- The assigned ship matches both CNAM benchmarks. The other ship has the
  -- same hours but no accidents, giving the company scores of 90 instead of 80.
  insert into public.hse_exposure_methodologies(company_id,name,version_label,effective_from)
    values(company,'Radar test','v1',day) returning id into method_id;
  insert into public.hse_exposure_hours(company_id,person_id,exposure_date,population,source_kind,source_record_key,exposure_seconds,methodology_id,vessel_id)
    values(company,person,day,'offshore','manual_adjustment','test:vessel',13482800::bigint*3600,method_id,vessel),
          (company,person,day,'offshore','manual_adjustment','test:outside',13482800::bigint*3600,method_id,outside);
  insert into public.hse_safety_events(company_id,vessel_id,occurred_on,classification,lost_days,title)
    select company,vessel,day,'LWDC',case when n = 1 then 3772 else 0 end,'PRIVATE'
    from generate_series(1,55) n;
  insert into public.hse_safety_events(company_id,vessel_id,occurred_on,classification,lost_days,title)
    values(company,vessel,day,'FAC',99999,'PRIVATE'),
          (company,vessel,day + 1,'FAT',99999,'PRIVATE'),
          (company,vessel,make_date(extract(year from day)::int,1,1) - 1,'LWDC',99999,'PRIVATE');
  insert into public.action_type_catalog(company_id,type_key,label,family,hse_classification)
    values(company,'radar-fixture','Radar fixture','event','LWDC');
  insert into public.action_items(company_id,vessel_id,opened_on,action_type_key,lost_days,title)
    values(company,vessel,day,'radar-fixture',1,'PRIVATE linked');
  insert into public.action_items(company_id,vessel_id,opened_on,action_type_key,lost_days,title)
    values(company,vessel,day,'radar-fixture',1,'PRIVATE legacy') returning id into legacy_id;
  delete from public.hse_safety_events where action_item_id=legacy_id;

  for i in 1..5 loop
    actor := ('bac50000-0000-4000-8000-00000000000'||i)::uuid;
    perform set_config('request.jwt.claim.sub',actor::text,true);
    perform set_config('request.jwt.claims',json_build_object('sub',actor,'role','authenticated')::text,true);
    execute 'set local role authenticated';
    scores := public.vessel_radar_scores(array[vessel, vessel, outside, other, null]);
    safety := public.radar_safety_scores(array[vessel, vessel, outside, other, null]);
    if safety->(vessel::text) is distinct from '{"tfScore":80,"tgScore":80}'::jsonb
      or safety->'scope' is distinct from (case when i<=3 then '{"tfScore":90,"tgScore":90}'::jsonb else '{"tfScore":80,"tgScore":80}'::jsonb end)
      or safety ? other::text or safety::text like '%PRIVATE%'
      or (i<=3 and safety->(outside::text) is distinct from '{"tfScore":100,"tgScore":100}'::jsonb)
      or (i>3 and (safety ? outside::text or public.radar_safety_scores('{}') <> '{}'::jsonb))
      then raise exception 'Safety scope or score failure for actor %: %', i, safety; end if;
    if scores ? other::text or (scores ? outside::text) is distinct from (i<=3)
      or scores::text like '%PRIVATE%' or public.vessel_radar_scores('{}') <> '{}'::jsonb then
      raise exception 'Scope violation for actor %', i;
    end if;
    scores := scores->(vessel::text);
    if i=1 then reference := scores; end if;
    if scores is null or scores is distinct from reference or scores #>> '{humanResources,people}' is distinct from '2'
      or not (scores ?& array['humanResources','emergencyExercises','internalAudits','procedures','fleet','purchases'])
      or (scores->'humanResources') - array['score','people']::text[] <> '{}'::jsonb then
      raise exception 'Vessel parity or disclosure failure for actor %', i;
    end if;
    execute 'reset role';
  end loop;

  update public.role_module_permissions set is_visible=false where role_key='marin' and module_key in ('humanResources','emergencyExercises');
  execute 'set local role authenticated';
  scores := public.vessel_radar_scores(array[vessel])->(vessel::text);
  if scores is null or scores ?| array['humanResources','emergencyExercises'] then raise exception 'Hidden modules leaked'; end if;
  if public.radar_safety_scores(array[vessel]) <> '{}'::jsonb then raise exception 'Hidden safety scores leaked'; end if;
  execute 'reset role';
  update public.company_memberships set active=false where company_id=company and user_id=actor;
  execute 'set local role authenticated';
  if public.vessel_radar_scores(array[vessel]) <> '{}'::jsonb then raise exception 'Inactive account'; end if;
  if public.radar_safety_scores(array[vessel]) <> '{}'::jsonb then raise exception 'Inactive safety account'; end if;
  execute 'reset role';
end $test$;
rollback;
