-- Independent Auth subjects, including real reader profiles. No permanent test data.
begin;
do $test$
declare
  company bigint;
  other_company bigint;
  axis uuid;
  other_axis uuid;
  objective uuid;
  other_objective uuid;
  actor uuid;
  role_name text;
  indicators text[] := qhse_policy_private.kpi_indicator_ids();
  targets jsonb := '{
    "radar.humanResources.medical":{"target":null,"weight":1,"direction":"min"},
    "radar.emergencyExercises.pharmacy:stock":{"target":99.75,"weight":0.5,"direction":"min"},
    "safety.tf":{"target":0,"weight":0,"direction":"max"},
    "environment.water":{"target":1000000000000,"weight":1000,"direction":"max"}
  }';
  config jsonb;
  invalid jsonb;
  snapshot jsonb;
  rev integer := 0;
begin
  insert into public.companies(code,name) values('kpi-company-'||gen_random_uuid(),'KPI fixture') returning id into company;
  insert into public.companies(code,name) values('kpi-other-'||gen_random_uuid(),'Other company') returning id into other_company;
  insert into public.qhse_policy_processes(company_id,name) values(company,'Safety') returning id into axis;
  insert into public.qhse_policy_processes(company_id,name) values(other_company,'Foreign') returning id into other_axis;
  insert into public.qhse_policy_objectives(company_id,process_id,title,progress)
    values(company,axis,'Safety exercise',35) returning id into objective;
  insert into public.qhse_policy_objectives(company_id,process_id,title)
    values(other_company,other_axis,'Foreign objective') returning id into other_objective;
  update public.role_module_permissions set is_visible=true where module_key in ('qhsePolicy','kpi');

  config := jsonb_build_object(
    'processes','[{"id":"safety","label":"Sécurité"},{"id":"custom-01","label":"Formation"}]'::jsonb,
    'categories','[{"id":"training","processId":"custom-01","label":"Exercices"},{"id":"base","processId":"safety","label":"Général"}]'::jsonb,
    'indicatorCategories',(select jsonb_object_agg(i,case when i='safety.exercises' then 'training' else 'base' end) from unnest(indicators) i),
    'indicatorOrder',to_jsonb(indicators),
    'objectiveProcesses',jsonb_build_object(objective,'custom-01')
  );
  insert into qhse_policy_private.kpi_organizations(company_id,config,revision) values(other_company,config,50);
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
    snapshot := public.kpi_organization_snapshot();
    assert (snapshot->>'can_edit')::boolean=(role_name in ('admin','direction')), 'Wrong real profile permission';
    assert (snapshot->>'revision')::integer=rev, 'Foreign organization or revision leaked';
    if rev=0 then assert snapshot->'config'='null'::jsonb;
    else assert snapshot->'config'=config, 'Organization not shared'; end if;
    begin
      perform * from qhse_policy_private.kpi_organizations;
      raise exception 'Direct table read allowed';
    exception when insufficient_privilege then null; end;
    if role_name in ('admin','direction') then
      foreach invalid in array array[
        config-'categories',
        jsonb_set(config,'{processes,1,id}','"safety"'),
        jsonb_set(config,'{categories,1,processId}','"missing"'),
        jsonb_set(config,'{categories,0,label}','"   "'),
        jsonb_set(config,'{indicatorOrder,0}',to_jsonb(indicators[2])),
        jsonb_set(config,'{indicatorCategories,unknown}','"training"'),
        config #- '{indicatorCategories,safety.tf}',
        jsonb_set(config,'{indicatorCategories,safety.tf}','"missing"'),
        jsonb_set(config,'{targets}','null'),
        jsonb_set(config,'{targets}','[]'),
        jsonb_set(config,'{targets}','{"unknown":{"target":1,"weight":1,"direction":"min"}}'),
        jsonb_set(config,'{targets}','{"safety.tf":null}'),
        jsonb_set(config,'{targets}','{"safety.tf":{"weight":1,"direction":"min"}}'),
        jsonb_set(config,'{targets}','{"safety.tf":{"target":null,"direction":"max"}}'),
        jsonb_set(config,'{targets}','{"safety.tf":{"target":0,"weight":1}}'),
        jsonb_set(config,'{targets}','{"safety.tf":{"target":1,"weight":1,"direction":"max","extra":true}}'),
        jsonb_set(config,'{targets}','{"safety.tf":{"target":"1","weight":1,"direction":"min"}}'),
        jsonb_set(config,'{targets}','{"safety.tf":{"target":-0.1,"weight":1,"direction":"min"}}'),
        jsonb_set(config,'{targets}','{"safety.tf":{"target":1000000000000.1,"weight":1,"direction":"min"}}'),
        jsonb_set(config,'{targets}','{"safety.tf":{"target":1,"weight":1000.1,"direction":"min"}}'),
        jsonb_set(config,'{targets}','{"safety.tf":{"target":null,"weight":-1,"direction":"min"}}'),
        jsonb_set(config,'{targets}','{"safety.tf":{"target":0,"weight":"1","direction":"min"}}'),
        jsonb_set(config,'{targets}','{"safety.tf":{"target":1,"weight":null,"direction":"max"}}'),
        jsonb_set(config,'{targets}','{"safety.tf":{"target":1,"weight":1,"direction":"MAX"}}'),
        jsonb_set(config,'{targets}','{"safety.tf":{"target":1,"weight":1,"direction":null}}'),
        jsonb_set(config,'{objectiveProcesses}',jsonb_build_object(other_objective,'custom-01')),
        jsonb_set(config,'{objectiveProcesses}',jsonb_build_object(objective,'missing'))
      ] loop
        begin
          perform public.kpi_save_organization(invalid,rev);
          raise exception 'Invalid organization accepted';
        exception when invalid_parameter_value then null; end;
      end loop;
      config := jsonb_set(config, '{processes,1,label}', to_jsonb('Formation '||role_name));
      -- The first writer has a legacy payload. The second explicitly disables
      -- the medical target and customises only part of the current catalogue.
      if role_name='direction' then config := jsonb_set(config, '{targets}', targets); end if;
      rev := public.kpi_save_organization(config,rev);
      assert public.kpi_organization_snapshot()->'config'=config;
      begin
        perform public.kpi_save_organization(config,rev-1);
        raise exception 'Stale organization update succeeded';
      exception when serialization_failure then null; end;
      if role_name='admin' then
        perform public.qhse_policy_archive_objective(objective,true,1);
        begin
          perform public.kpi_save_organization(jsonb_set(config,'{objectiveProcesses}',jsonb_build_object(objective,'safety')), rev);
          raise exception 'Archived objective received new assignment';
        exception when invalid_parameter_value then null; end;
      end if;
    else
      begin
        perform public.kpi_save_organization(config,rev);
        raise exception 'Reader changed KPI organization';
      exception when insufficient_privilege then null; end;
    end if;
    execute 'reset role';
    update public.role_module_permissions set is_visible=false where role_key=role_name and module_key='qhsePolicy';
    execute 'set local role authenticated';
    assert public.kpi_organization_snapshot()->'config'->'objectiveProcesses'='{}'::jsonb, 'Hidden policy IDs leaked';
    if role_name='direction' then
      rev := public.kpi_save_organization(jsonb_set(config-'targets','{objectiveProcesses}','{}'),rev);
      assert public.kpi_organization_snapshot()->'config'->'targets'=targets, 'Legacy write reset KPI targets';
    end if;
    execute 'reset role';
    update public.role_module_permissions set is_visible=false where role_key=role_name and module_key='kpi';
    execute 'set local role authenticated';
    begin perform public.kpi_organization_snapshot(); raise exception 'Hidden KPI read'; exception when insufficient_privilege then null; end;
    begin perform public.kpi_save_organization(config,rev); raise exception 'Hidden KPI write'; exception when insufficient_privilege then null; end;
    execute 'reset role';
  end loop;
  assert (select revision=3 and k.config->'objectiveProcesses'->>objective::text='custom-01' from qhse_policy_private.kpi_organizations k where company_id=company);
  assert (select revision=50 from qhse_policy_private.kpi_organizations where company_id=other_company);
  assert (select process_id=axis and progress=35 from public.qhse_policy_objectives where id=objective), 'Policy source mutated';
  assert not has_function_privilege('anon','public.kpi_save_organization(jsonb,integer)','EXECUTE');
  assert not has_function_privilege('anon','public.kpi_organization_snapshot()','EXECUTE');
  assert not has_table_privilege('authenticated','qhse_policy_private.kpi_organizations','SELECT,INSERT,UPDATE,DELETE');
end $test$;
rollback;
select 'KPI_ORGANIZATION_TEST_PASS' as result;
