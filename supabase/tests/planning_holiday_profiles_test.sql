-- Each profile signs in as a different user. Test the RPC and direct table access.
begin;
do $$
declare
  company bigint;
  other_company bigint;
  actor uuid;
  actors uuid[] := '{}';
  roles constant text[] := array['admin','direction','armement','capitaine','marin'];
  defaults constant jsonb := '{"admin":true,"direction":true,"armement":true,"capitaine":true,"marin":true,"allowed":true,"enabled":false}';
  expected jsonb := defaults || '{"marin":false}'::jsonb;
begin
  assert (select relrowsecurity from pg_class where oid='public.planning_holiday_profiles'::regclass);
  assert not has_table_privilege('anon','public.planning_holiday_profiles','select');
  assert not has_function_privilege('anon','public.planning_holiday_permissions()','execute');
  assert not has_function_privilege('anon','public.planning_set_holiday_permission(text,boolean)','execute');
  assert not has_table_privilege('authenticated','public.planning_holiday_profiles','delete');
  assert not has_column_privilege('authenticated','public.planning_holiday_profiles','company_id','update');
  assert not has_column_privilege('authenticated','public.planning_holiday_profiles','role_key','update');

  insert into public.companies(code,name) values('holiday-'||gen_random_uuid(),'Holiday test') returning id into company;
  insert into public.companies(code,name) values('holiday-'||gen_random_uuid(),'Other tenant') returning id into other_company;
  insert into public.planning_holiday_profiles(company_id,role_key,enabled) values(other_company,'admin',false);
  for i in 1..5 loop
    actor := gen_random_uuid();
    insert into auth.users(id,email) values(actor,actor||'@example.invalid');
    insert into public.profiles(id,email,display_name,active_company_id)
      values(actor,actor||'@example.invalid','Holiday '||roles[i],company);
    insert into public.company_memberships(company_id,user_id,active) values(company,actor,true)
      on conflict (company_id,user_id) do update set active=true;
    insert into public.user_roles(company_id,user_id,role_key) values(company,actor,roles[i]);
    actors := array_append(actors,actor);
  end loop;
  -- The same admin can manage both companies, but only one at a time.
  insert into public.company_memberships(company_id,user_id,active) values(other_company,actors[1],true)
    on conflict (company_id,user_id) do update set active=true;
  insert into public.user_roles(company_id,user_id,role_key) values(other_company,actors[1],'admin');
  insert into public.company_memberships(company_id,user_id,active) values(other_company,actors[5],true)
    on conflict (company_id,user_id) do update set active=true;
  insert into public.user_roles(company_id,user_id,role_key) values(other_company,actors[5],'direction');

  for i in 1..5 loop
    perform set_config('request.jwt.claim.sub',actors[i]::text,true);
    perform set_config('request.jwt.claims',json_build_object('sub',actors[i],'role','authenticated')::text,true);
    execute 'set local role authenticated';
    if i = 1 then
      assert public.planning_holiday_permissions() = defaults, 'Button should be available by default';
      assert not exists(select from public.planning_holiday_profiles), 'Foreign company setting exposed';
      perform public.planning_set_holiday_permission('admin',false);
      assert public.planning_holiday_permissions() = (defaults || '{"admin":false,"allowed":false}'::jsonb),
        'Other users in the directory granted the admin access';
      perform public.planning_set_holiday_permission('admin',true);
      begin
        insert into public.planning_holiday_profiles(company_id,role_key) values(other_company,'marin');
        raise exception 'Admin inserted outside active company';
      exception when insufficient_privilege then null;
      end;
      update public.planning_holiday_profiles set enabled=true where company_id=other_company;
      assert not found, 'Admin updated another company';
      begin
        perform public.planning_set_holiday_permission('unknown',true);
        raise exception 'Unknown profile accepted';
      exception when check_violation then null;
      end;
      assert public.planning_set_holiday_permission('marin',false) = false;
      assert public.planning_set_holiday_permission('marin',true) = true;
      assert public.planning_holiday_permissions() = defaults, 'Unable to re-enable a single profile';
      perform public.planning_set_holiday_permission('marin',false);
    else
      begin
        perform public.planning_set_holiday_permission('marin',true);
        raise exception 'Unexpected write through RPC for %',roles[i];
      exception when insufficient_privilege then null;
      end;
      begin
        insert into public.planning_holiday_profiles(company_id,role_key) values(company,'direction');
        raise exception 'Unexpected direct insert for %',roles[i];
      exception when insufficient_privilege then null;
      end;
      update public.planning_holiday_profiles set enabled=true where company_id=company;
      assert not found, 'Non-admin updated a setting directly';
    end if;
    assert public.planning_holiday_permissions() = (expected || jsonb_build_object('allowed', i<>5)),
      'Unexpected profile configuration or a role from another company';
    assert (select count(*)=2 from public.planning_holiday_profiles), 'Wrong company scope';
    execute 'reset role';
  end loop;

  update public.profiles set active_company_id=other_company where id=actors[1];
  perform set_config('request.jwt.claim.sub',actors[1]::text,true);
  perform set_config('request.jwt.claims',json_build_object('sub',actors[1],'role','authenticated')::text,true);
  execute 'set local role authenticated';
  assert public.planning_holiday_permissions() = (defaults || '{"admin":false,"allowed":false}'::jsonb),
    'Another profile or company must not grant the admin access';
  assert public.planning_set_holiday_permission('admin',true), 'Admin cannot restore its own button';
  assert public.planning_holiday_permissions() = defaults;
  execute 'reset role';

  -- A second role of the same person in the same company can grant access.
  insert into public.user_roles(company_id,user_id,role_key) values(company,actors[5],'armement');
  perform set_config('request.jwt.claim.sub',actors[5]::text,true);
  perform set_config('request.jwt.claims',json_build_object('sub',actors[5],'role','authenticated')::text,true);
  execute 'set local role authenticated';
  assert public.planning_holiday_permissions() = expected, 'A second active role did not grant access';
  execute 'reset role';
end $$;
rollback;
