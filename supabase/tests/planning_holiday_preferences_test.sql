-- Distinct authenticated accounts, including two sailors with the same role.
begin;
do $$
declare
  company bigint;
  other_company bigint;
  actor uuid;
  actors uuid[] := '{}';
  roles constant text[] := array['admin','direction','armement','capitaine','marin','marin'];
  permissions jsonb;
begin
  assert (select relrowsecurity from pg_class where oid='public.planning_holiday_preferences'::regclass);
  assert not has_function_privilege('anon','public.planning_save_holiday_preference(boolean)','execute');
  assert not has_table_privilege('anon','public.planning_holiday_preferences','select');
  assert not has_table_privilege('authenticated','public.planning_holiday_preferences','delete');
  assert not has_column_privilege('authenticated','public.planning_holiday_preferences','company_id','insert,update');
  assert not has_column_privilege('authenticated','public.planning_holiday_preferences','user_id','insert,update');

  insert into public.companies(code,name) values('holiday-'||gen_random_uuid(),'Holiday test') returning id into company;
  insert into public.companies(code,name) values('holiday-'||gen_random_uuid(),'Other tenant') returning id into other_company;
  for i in 1..6 loop
    actor := gen_random_uuid();
    actors := array_append(actors,actor);
    insert into auth.users(id,email) values(actor,actor||'@example.invalid');
    insert into public.profiles(id,email,display_name,active_company_id)
      values(actor,actor||'@example.invalid','Holiday '||roles[i],company);
    insert into public.company_memberships(company_id,user_id,active) values(company,actor,true)
      on conflict (company_id,user_id) do update set active=true;
    insert into public.user_roles(company_id,user_id,role_key) values(company,actor,roles[i]);
  end loop;
  insert into public.company_memberships(company_id,user_id,active) values(other_company,actors[5],true);
  insert into public.user_roles(company_id,user_id,role_key) values(other_company,actors[5],'direction');

  for i in 1..6 loop
    actor := actors[i];
    perform set_config('request.jwt.claim.sub',actor::text,true);
    perform set_config('request.jwt.claims',json_build_object('sub',actor,'role','authenticated')::text,true);
    execute 'set local role authenticated';
    permissions := public.planning_holiday_permissions();
    assert permissions @> '{"allowed":true,"enabled":false}', 'New accounts must start with highlighting off';
    assert not exists(select from public.planning_holiday_preferences), 'Another account’s choice leaked';
    assert public.planning_save_holiday_preference(true) is true;
    assert public.planning_save_holiday_preference(true) is true;
    assert public.planning_holiday_permissions() = (permissions || '{"enabled":true}'::jsonb),
      'Saving the display choice unexpectedly changed role permissions';
    assert (select count(*)=1 and bool_and(user_id=actor and company_id=company and enabled)
      from public.planning_holiday_preferences), 'Wrong preference owner or duplicate rows';
    assert public.planning_save_holiday_preference(false) is false;
    assert public.planning_holiday_permissions() = permissions, 'Disabling the highlight was not saved';
    if i<>6 then
      perform public.planning_save_holiday_preference(true);
    end if;
    execute 'reset role';
  end loop;

  -- The company administrator cannot read or set another user's choice.
  perform set_config('request.jwt.claim.sub',actors[1]::text,true);
  perform set_config('request.jwt.claims',json_build_object('sub',actors[1],'role','authenticated')::text,true);
  execute 'set local role authenticated';
  assert public.planning_holiday_permissions() @> '{"enabled":true}', 'Choice lost after another session';
  assert (select count(*)=1 from public.planning_holiday_preferences), 'Admin reads personal choices of other users';
  update public.planning_holiday_preferences set enabled=false where user_id=actors[5];
  assert not found, 'Admin modified a sailor’s choice';
  begin
    insert into public.planning_holiday_preferences(user_id,enabled) values(actors[6],true);
    raise exception 'Caller-supplied owner accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.planning_save_holiday_preference(null);
    raise exception 'Null choice accepted';
  exception when invalid_parameter_value then null; end;
  perform public.planning_set_holiday_permission('marin',false);
  execute 'reset role';

  perform set_config('request.jwt.claim.sub',actors[5]::text,true);
  perform set_config('request.jwt.claims',json_build_object('sub',actors[5],'role','authenticated')::text,true);
  execute 'set local role authenticated';
  assert public.planning_holiday_permissions() @> '{"allowed":false,"enabled":false}',
    'Hidden button leaked the choice or another company granted access';
  assert not exists(select from public.planning_holiday_preferences), 'Suspended choice readable directly';
  update public.planning_holiday_preferences set enabled=false;
  assert not found, 'Suspended choice editable directly';
  begin
    perform public.planning_save_holiday_preference(false);
    raise exception 'Suspended choice editable through RPC';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.planning_holiday_preferences(enabled) values(false);
    raise exception 'Suspended direct insert allowed';
  exception when insufficient_privilege then null; end;
  execute 'reset role';

  -- The same account can choose independently in a second company.
  update public.profiles set active_company_id=other_company where id=actors[5];
  execute 'set local role authenticated';
  assert public.planning_holiday_permissions() @> '{"allowed":true,"enabled":false}';
  assert not exists(select from public.planning_holiday_preferences), 'Other company’s preference leaked';
  assert public.planning_save_holiday_preference(false) is false;
  begin
    insert into public.planning_holiday_preferences(company_id,enabled) values(company,false);
    raise exception 'Caller-supplied company accepted';
  exception when insufficient_privilege then null; end;
  execute 'reset role';

  update public.profiles set active_company_id=company where id=actors[5];
  insert into public.user_roles(company_id,user_id,role_key) values(company,actors[5],'capitaine');
  execute 'set local role authenticated';
  assert public.planning_holiday_permissions() @> '{"allowed":true,"enabled":true,"marin":false}',
    'Recovered access through a second local role lost the saved choice';
  execute 'reset role';
  update public.company_memberships set active=false where company_id=company and user_id=actors[5];
  execute 'set local role authenticated';
  assert public.planning_holiday_permissions() is null, 'Inactive member received permissions';
  assert not exists(select from public.planning_holiday_preferences), 'Inactive member reads a choice';
  begin
    perform public.planning_save_holiday_preference(true);
    raise exception 'Inactive member writes a choice';
  exception when insufficient_privilege then null; end;
  execute 'reset role';
  assert (select count(*)=6 and count(*) filter (where enabled)=5
    from public.planning_holiday_preferences where company_id=company), 'A personal choice was overwritten';
  assert (select enabled=false from public.planning_holiday_preferences where company_id=other_company and user_id=actors[5]),
    'The other company’s choice changed';
end $$;
rollback;
