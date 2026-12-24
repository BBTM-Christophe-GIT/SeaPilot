-- Authenticated fixtures with independent identities. Always roll back.
begin;
do $test$
declare
  company bigint;
  other_company bigint;
  axis uuid;
  other_axis uuid;
  shared_objective uuid;
  other_objective uuid;
  target uuid;
  actor uuid;
  role_name text;
  snapshot jsonb;
  invalid text[];
  selection text[] := array['safety.tg','brevet.revalidation','safety.tf'];
begin
  insert into public.companies(code,name) values('qhse-kpi-'||gen_random_uuid(),'QHSE KPI fixture') returning id into company;
  insert into public.companies(code,name) values('qhse-kpi-other-'||gen_random_uuid(),'Other company') returning id into other_company;
  insert into public.qhse_policy_processes(company_id,name) values(company,'Safety') returning id into axis;
  insert into public.qhse_policy_processes(company_id,name) values(other_company,'Foreign') returning id into other_axis;
  insert into public.qhse_policy_objectives(company_id,process_id,title,indicator_id)
    values(company,axis,'Shared','safety.tf') returning id into shared_objective;
  insert into public.qhse_policy_objectives(company_id,process_id,title,indicator_id)
    values(other_company,other_axis,'Private','safety.tf') returning id into other_objective;
  update public.role_module_permissions set is_visible=true where module_key='qhsePolicy';

  foreach role_name in array array['admin','direction','armement','capitaine','marin'] loop
    actor := gen_random_uuid();
    insert into auth.users(id,email,raw_user_meta_data) values(actor,actor||'@example.invalid','{"role":"admin"}');
    insert into public.profiles(id,email,display_name,active_company_id) values(actor,actor||'@example.invalid','KPI '||role_name,company);
    insert into public.company_memberships(company_id,user_id,active) values(company,actor,true)
      on conflict (company_id,user_id) do update set active=true;
    insert into public.user_roles(user_id,company_id,role_key) values(actor,company,role_name);
    perform set_config('request.jwt.claim.sub',actor::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','user_metadata',jsonb_build_object('role','admin'))::text,true);
    execute 'set local role authenticated';
    snapshot := public.qhse_policy_snapshot();
    assert exists(select 1 from jsonb_array_elements(snapshot->'objectives') o where (o->>'id')::uuid=shared_objective
      and o->>'indicator_id'='safety.tf' and o->'indicator_ids'='["safety.tf"]'), 'Missing indicator';
    assert not exists(select 1 from jsonb_array_elements(snapshot->'objectives') o where (o->>'id')::uuid=other_objective), 'Foreign indicator leaked';
    begin
      update public.qhse_policy_objectives set indicator_id=null where id=shared_objective;
      raise exception 'Direct link update allowed';
    exception when insufficient_privilege then null; end;
    if role_name in ('admin','direction') then
      target := public.qhse_policy_save_objective_indicator(null,axis,'Training','','Office',null,42,null,'office',null,null,'brevet.revalidation');
      assert (select indicator_id='brevet.revalidation' and progress=42 and revision=1 from public.qhse_policy_objectives where id=target);
      perform public.qhse_policy_save_objective(target,axis,'Legacy','','',null,null,1);
      assert (select indicator_id='brevet.revalidation' and revision=2 from public.qhse_policy_objectives where id=target), 'Legacy RPC erased link';
      begin
        perform public.qhse_policy_save_objective_indicator(target,axis,'Invalid','','',null,null,2,null,null,null,'unknown.key');
        raise exception 'Unknown indicator accepted';
      exception when check_violation then null; end;
      assert (select title='Legacy' and revision=2 from public.qhse_policy_objectives where id=target), 'Failed link partially committed';
      begin
        perform public.qhse_policy_save_objective_indicator(other_objective,axis,'Foreign','','',null,null,1,null,null,null,null);
        raise exception 'Foreign objective unlinked';
      exception when insufficient_privilege then null; end;
      begin
        perform public.qhse_policy_save_objective_indicator(target,axis,'Stale','','',null,null,1,null,null,null,null);
        raise exception 'Stale revision accepted';
      exception when serialization_failure then null; end;
      perform public.qhse_policy_save_objective_indicator(target,axis,'Linked','','',null,null,2,null,null,null,'safety.tg');
      assert (select indicator_id='safety.tg' and revision=3 from public.qhse_policy_objectives where id=target);
      perform public.qhse_policy_save_objective_indicator(target,axis,'Unlinked','','',null,null,3,null,null,null,null);
      assert (select indicator_id is null and revision=4 and progress=42 from public.qhse_policy_objectives where id=target);
      assert (select count(*)=1 from public.qhse_policy_objective_updates where objective_id=target), 'Metadata changed progression history';
      -- The plural RPC accepts a complete ordered selection and rejects
      -- duplicates, malformed arrays and keys outside the KPI catalogue.
      for invalid in select ids from (values
        (null::text[]), (array['safety.tf','safety.tf']), (array['safety.tf',null]),
        (array['safety.tf','unknown.key']), (array[['safety.tf','safety.tg']]), ('[0:0]={safety.tf}'::text[])
      ) bad(ids) loop
        begin
          perform public.qhse_policy_save_objective_indicators(target,axis,'Invalid','','',null,null,4,null,null,null,invalid);
          raise exception 'Invalid list accepted: %', invalid;
        exception when invalid_parameter_value then null; end;
      end loop;
      begin
        perform public.qhse_policy_save_objective_indicators(other_objective,axis,'Foreign','','',null,null,1,null,null,null,selection);
        raise exception 'Foreign objective relinked';
      exception when insufficient_privilege then null; end;
      begin
        perform public.qhse_policy_save_objective_indicators(target,axis,'Stale','','',null,null,3,null,null,null,selection);
        raise exception 'Stale selection accepted';
      exception when serialization_failure then null; end;
      assert (select title='Unlinked' and revision=4 from public.qhse_policy_objectives where id=target);
      perform public.qhse_policy_save_objective_indicators(target,axis,'Linked','','',null,null,4,null,null,null,selection);
      perform public.qhse_policy_save_objective(target,axis,'Legacy','','',null,null,5);
      snapshot := public.qhse_policy_snapshot();
      assert exists(select 1 from jsonb_array_elements(snapshot->'objectives') o where (o->>'id')::uuid=target
        and o->>'indicator_id'=selection[1] and o->'indicator_ids'=to_jsonb(selection)), 'Selection lost or reordered';
      perform public.qhse_policy_save_objective_indicator(target,axis,'Single','','',null,null,6,null,null,null,selection[2]);
      assert (select indicator_id=selection[2] and additional_indicator_ids='{}' and revision=7
        from public.qhse_policy_objectives where id=target), 'Single link left stale indicators';
      perform public.qhse_policy_save_objective_indicators(target,axis,'Linked','','',null,null,7,null,null,null,selection);
      perform public.qhse_policy_save_objective_indicators(target,axis,'Cleared','','',null,null,8,null,null,null,'{}');
      snapshot := public.qhse_policy_snapshot();
      assert exists(select 1 from jsonb_array_elements(snapshot->'objectives') o where (o->>'id')::uuid=target
        and o->'indicator_id'='null' and o->'indicator_ids'='[]' and o->>'revision'='9'), 'List not cleared';
      assert (select count(*)=1 from public.qhse_policy_objective_updates where objective_id=target), 'Links wrote history';
      target := public.qhse_policy_save_objective_indicators(null,axis,'New','','Office',null,10,null,'office',null,null,selection);
      assert (select indicator_id=selection[1] and additional_indicator_ids=selection[2:] and revision=1 and progress=10
        from public.qhse_policy_objectives where id=target), 'Create lost links';
    else
      begin
        perform public.qhse_policy_save_objective_indicator(shared_objective,axis,'Reader','','',null,null,1,null,null,null,null);
        raise exception 'Reader changed KPI';
      exception when insufficient_privilege then null; end;
      begin
        perform public.qhse_policy_save_objective_indicators(shared_objective,axis,'Reader','','',null,null,1,null,null,null,selection);
        raise exception 'Reader changed indicators';
      exception when insufficient_privilege then null; end;
    end if;
    execute 'reset role';
    update public.role_module_permissions set is_visible=false where role_key=role_name and module_key='qhsePolicy';
    execute 'set local role authenticated';
    begin
      perform public.qhse_policy_save_objective_indicator(shared_objective,axis,'Hidden','','',null,null,1,null,null,null,null);
      raise exception 'Hidden module allowed KPI change';
    exception when insufficient_privilege then null; end;
    begin
      perform public.qhse_policy_save_objective_indicators(shared_objective,axis,'Hidden','','',null,null,1,null,null,null,selection);
      raise exception 'Hidden module allowed list change';
    exception when insufficient_privilege then null; end;
    execute 'reset role';
  end loop;
  assert not has_function_privilege('anon','public.qhse_policy_save_objective_indicator(uuid,uuid,text,text,text,date,numeric,integer,text,bigint,bigint,text)','EXECUTE');
  assert not has_function_privilege('anon','public.qhse_policy_save_objective_indicators(uuid,uuid,text,text,text,date,numeric,integer,text,bigint,bigint,text[])','EXECUTE');
  assert not has_function_privilege('anon','qhse_policy_private.save_objective_indicators(uuid,uuid,text,text,text,date,numeric,integer,text,bigint,bigint,text[])','EXECUTE');
  assert not has_function_privilege('authenticated','qhse_policy_private.valid_indicator_ids(text[])','EXECUTE');
end $test$;
rollback;
select 'QHSE_POLICY_INDICATOR_TEST_PASS' as result;
