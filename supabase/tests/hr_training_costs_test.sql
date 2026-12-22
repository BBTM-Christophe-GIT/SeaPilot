-- Company-scoped fixtures for the actual authenticated and anonymous DB roles.
begin;
set local plpgsql.check_asserts = on;
do $$
declare
  company bigint;
  other_company bigint;
  role_name text;
  actor uuid;
  affected integer;
  costs_fixture jsonb := '{"cfbs":140000,"cgo":80000,"cro":0,"em1":20000,"em2":null,"em3":99999999}';
  invalid_costs jsonb;
  saved jsonb := '{"costs":null,"revision":0}';
  expected bigint := 0;
begin
  insert into public.companies(code,name) values('hr-training-fixture','Training fixture') returning id into company;
  insert into public.companies(code,name) values('hr-training-foreign','Foreign training fixture') returning id into other_company;
  insert into public.hr_training_costs(company_id, costs) values(other_company, costs_fixture);

  foreach role_name in array array['admin','direction','armement','marin','capitaine'] loop
    actor := gen_random_uuid();
    insert into auth.users(id,email) values(actor,'hr-training-' || role_name || '@example.invalid');
    insert into public.profiles(id,email,display_name,active_company_id)
      values(actor,'hr-training-' || role_name || '@example.invalid','Training fixture',company);
    insert into public.user_roles(user_id,company_id,role_key) values(actor,company,role_name);
    insert into public.people(company_id,user_id,first_name,last_name) values(company,actor,'Training',role_name);
    perform set_config('request.jwt.claim.sub', actor::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub',actor,'role','authenticated')::text, true);
    execute 'set local role authenticated';

    if role_name in ('admin','direction','armement') then
      assert public.get_hr_training_costs() = saved, 'Wrong initial or shared company prices';
      if role_name = 'direction' then costs_fixture := costs_fixture || '{"em2":12345}'; end if;
      if role_name = 'armement' then costs_fixture := costs_fixture || '{"em2":null,"cfbs":1}'; end if;
      saved := public.save_hr_training_costs(costs_fixture, expected);
      assert saved = jsonb_build_object('costs', costs_fixture, 'revision', expected + 1), 'Wrong amounts or revision';
      assert exists(select 1 from public.hr_training_costs where company_id = company and updated_by = actor), 'Missing audit identity';
      begin
        perform public.save_hr_training_costs(costs_fixture || '{"cfbs":0}', expected);
        raise exception 'An initial or stale write replaced newer prices';
      exception when serialization_failure then null; end;
      expected := expected + 1;
      begin
        update public.hr_training_costs set costs = costs_fixture where company_id = company;
        raise exception 'Direct update without a revision increment succeeded';
      exception when serialization_failure then null; end;
      begin
        update public.hr_training_costs set costs = '{}', revision = revision + 1 where company_id = company;
        raise exception 'Direct update bypassed price validation';
      exception when invalid_parameter_value then null; end;
      foreach invalid_costs in array array[
        null::jsonb, 'null'::jsonb, '[]'::jsonb, costs_fixture - 'em2', costs_fixture || '{"extra":0}',
        costs_fixture || '{"cro":null}', costs_fixture || '{"cgo":"80000"}', costs_fixture || '{"em2":true}',
        costs_fixture || '{"cfbs":-1}', costs_fixture || '{"em2":1.5}', costs_fixture || '{"em3":100000000}'
      ] loop
        begin
          perform public.save_hr_training_costs(invalid_costs, expected);
          raise exception 'Invalid prices accepted: %', invalid_costs;
        exception when invalid_parameter_value then null; end;
      end loop;
      begin
        perform public.save_hr_training_costs(costs_fixture, null);
        raise exception 'Missing revision accepted';
      exception when invalid_parameter_value then null; end;
      assert public.get_hr_training_costs() = saved, 'A rejected write changed the prices';
    else
      begin
        perform public.get_hr_training_costs();
        raise exception 'Unauthorized role read prices';
      exception when insufficient_privilege then null; end;
      begin
        perform public.save_hr_training_costs(costs_fixture, expected);
        raise exception 'Unauthorized role saved prices';
      exception when insufficient_privilege then null; end;
      assert not exists(select 1 from public.hr_training_costs), 'Unauthorized role read raw prices';
      update public.hr_training_costs set revision = revision + 1 where company_id = company;
      get diagnostics affected = row_count;
      assert affected = 0, 'Unauthorized role updated raw prices';
    end if;
    assert not exists(select 1 from public.hr_training_costs where company_id = other_company), 'Foreign prices leaked';
    update public.hr_training_costs set revision = revision + 1 where company_id = other_company;
    get diagnostics affected = row_count;
    assert affected = 0, 'Foreign prices changed';
    execute 'reset role';
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '{}', true);
  end loop;

  execute 'set local role anon';
  begin
    perform public.get_hr_training_costs();
    raise exception 'Anonymous read succeeded';
  exception when insufficient_privilege then null; end;
  begin
    perform public.save_hr_training_costs(costs_fixture, expected);
    raise exception 'Anonymous save succeeded';
  exception when insufficient_privilege then null; end;
  execute 'reset role';
end $$;
select 'PASS: training costs, cents, revisions, roles and company isolation' as result;
rollback;
