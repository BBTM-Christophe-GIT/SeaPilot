-- Isolated Auth subjects and synthetic data for each real role.
begin;
do $test$
<<fixture>>
declare
  company bigint;
  other_company bigint;
  actor uuid;
  role_name text;
  rev integer := 0;
  snapshot jsonb;
  invalid jsonb;
  config jsonb := '{
    "levels":[{"id":"one","label":"A","threshold":1},{"id":"two","label":"B","threshold":75.5}],
    "tasks":[
      {"id":"t1","processId":"quality","section":"Examples","category":"Test","task":"Example","pilot":"Free text","goals":["one"],"done":["two"]},
      {"id":"t2","processId":"custom:1","section":"","category":"Pending","task":"","pilot":"","goals":[],"done":[]}
    ],
    "pilots":["Test A","Test B"]
  }';
  other_year jsonb := '{"levels":[{"id":"only","label":"Test","threshold":100}],"tasks":[],"pilots":[]}';
begin
  insert into public.companies(code,name) values('matrix-a-'||gen_random_uuid(),'Test A') returning id into company;
  insert into public.companies(code,name) values('matrix-b-'||gen_random_uuid(),'Test B') returning id into other_company;
  insert into qhse_policy_private.kpi_maturity(company_id, year, config, revision) values(other_company,2026,other_year,91);
  update public.role_module_permissions set is_visible=(module_key='kpi') where module_key in ('qhsePolicy','kpi');

  foreach role_name in array array['admin','direction','armement','capitaine','marin'] loop
    actor := gen_random_uuid();
    insert into auth.users(id,email,raw_user_meta_data) values(actor,actor||'@example.invalid','{"role":"admin"}');
    insert into public.profiles(id,email,display_name,active_company_id) values(actor,actor||'@example.invalid','Matrix '||role_name,company);
    insert into public.company_memberships(company_id,user_id,active) values(company,actor,true)
      on conflict (company_id,user_id) do update set active=true;
    insert into public.user_roles(user_id,company_id,role_key) values(actor,company,role_name);
    perform set_config('request.jwt.claim.sub',actor::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','user_metadata',jsonb_build_object('role','admin'))::text,true);
    execute 'set local role authenticated';
    snapshot := public.kpi_maturity_snapshot(2026);
    assert (snapshot->>'can_edit')::boolean=(role_name in ('admin','direction')), 'Bad edit permission';
    assert (snapshot->>'revision')::integer=rev, 'Foreign revision leaked';
    if rev=0 then assert snapshot->'config'='null'::jsonb;
    else assert snapshot->'config'=config, 'Company matrix was not shared'; end if;
    assert public.kpi_maturity_snapshot(2028)->'config'='null'::jsonb, 'Wrong year';
    begin
      perform * from qhse_policy_private.kpi_maturity;
      raise exception 'Direct table read allowed';
    exception when insufficient_privilege then null; end;
    if role_name in ('admin','direction') then
      foreach invalid in array array[
        null::jsonb, 'null'::jsonb, '[]'::jsonb, config-'pilots', config||'{"unknown":true}',
        jsonb_set(config,'{levels}','[]'),
        jsonb_set(config,'{levels,0,id}','"two"'),
        jsonb_set(config,'{levels,0,label}','"   "'),
        jsonb_set(config,'{levels,0,threshold}','0.99'),
        jsonb_set(config,'{levels,0,threshold}','100.1'),
        jsonb_set(config,'{levels,0,threshold}','"75"'),
        jsonb_set(config,'{levels,0,extra}','true'),
        jsonb_set(config,'{pilots}','["A", " A "]'),
        jsonb_set(config,'{pilots}','[null]'),
        jsonb_set(config,'{pilots}','[""]'),
        jsonb_set(config,'{tasks,0,id}','"t2"'),
        jsonb_set(config,'{tasks,0,processId}','""'),
        jsonb_set(config,'{tasks,0,section}','false'),
        jsonb_set(config,'{tasks,0,pilot}','null'),
        jsonb_set(config,'{tasks,0,task}','""'),
        jsonb_set(config,'{tasks,0,goals}','["missing"]'),
        jsonb_set(config,'{tasks,0,done}','["two","two"]'),
        jsonb_set(config,'{tasks,0,goals}','[false]'),
        jsonb_set(config,'{tasks,0,done}','null'),
        jsonb_set(config,'{tasks,0,extra}','true'),
        jsonb_set(config,'{tasks,1,category}','" "'),
        jsonb_set(config,'{tasks,1,done}','["one"]'),
        config #- '{tasks,0,goals}'
      ] loop
        begin
          perform public.kpi_save_maturity(2026,invalid,rev);
          raise exception 'Invalid matrix accepted: %', invalid;
        exception when invalid_parameter_value then null; end;
      end loop;
      begin perform public.kpi_maturity_snapshot(null); raise exception 'Missing year accepted'; exception when invalid_parameter_value then null; end;
      begin perform public.kpi_save_maturity(0,config,0); raise exception 'Bad year accepted'; exception when invalid_parameter_value then null; end;
      config := jsonb_set(config,'{tasks,0,pilot}',to_jsonb(role_name));
      rev := public.kpi_save_maturity(2026,config,rev);
      assert public.kpi_maturity_snapshot(2026)->'config'=config;
      begin
        perform public.kpi_save_maturity(2026,other_year,rev-1);
        raise exception 'Stale writer accepted';
      exception when serialization_failure then null; end;
      if role_name='admin' then
        assert public.kpi_save_maturity(2027,other_year,0)=1, 'Year should have its own revision';
      end if;
    else
      begin
        perform public.kpi_save_maturity(2026,config,rev);
        raise exception 'Reader changed matrix';
      exception when insufficient_privilege then null; end;
    end if;
    assert public.kpi_maturity_snapshot(2027)->'config'=other_year;
    execute 'reset role';
    update public.role_module_permissions set is_visible=false where role_key=role_name and module_key='kpi';
    execute 'set local role authenticated';
    begin perform public.kpi_maturity_snapshot(2026); raise exception 'Hidden KPI read'; exception when insufficient_privilege then null; end;
    begin perform public.kpi_save_maturity(2026,config,rev); raise exception 'Hidden KPI write'; exception when insufficient_privilege then null; end;
    execute 'reset role';
  end loop;
  assert (select revision=2 and m.config=fixture.config and updated_by is not null from qhse_policy_private.kpi_maturity m where company_id=company and year=2026);
  assert (select revision=91 and m.config=other_year from qhse_policy_private.kpi_maturity m where company_id=other_company and year=2026);
  assert not has_function_privilege('anon','public.kpi_save_maturity(integer,jsonb,integer)','EXECUTE');
  assert not has_function_privilege('anon','public.kpi_maturity_snapshot(integer)','EXECUTE');
  assert not has_table_privilege('authenticated','qhse_policy_private.kpi_maturity','SELECT,INSERT,UPDATE,DELETE');
end $test$;
rollback;
select 'KPI_MATURITY_TEST_PASS' as result;
