begin;
-- Exercise real authenticated RPC scopes, including a sailor without any
-- authority to sign off an Operations at sea fuel baseline.
do $test$
declare
  tenant bigint;
  outside bigint;
  ship bigint;
  second_ship bigint;
  other_ship bigint;
  day_key date := (current_timestamp at time zone 'Europe/Paris')::date;
  sailor uuid := '81840000-0000-4000-8000-000000000001';
  captain uuid := '81840000-0000-4000-8000-000000000002';
  off_watch uuid := '81840000-0000-4000-8000-000000000006';
  manager uuid;
  water_key text := 'capacity-754326eb-3e6c-42e5-b0aa-af21d049abde';
  tanks jsonb;
  tank jsonb;
  previous jsonb;
  bad numeric;
  denied bigint;
begin
  assert not has_function_privilege('anon', 'public.home_vessel_tanks()', 'execute');
  assert not has_function_privilege('anon', 'public.home_save_vessel_tank(bigint,text,numeric,text,text,text)', 'execute');
  assert not has_function_privilege('authenticated', 'private.home_tank_rows(public.vessels)', 'execute');
  assert not has_table_privilege('authenticated', 'private.home_tank_changes', 'select,insert,update,delete');
  assert (select relrowsecurity from pg_class where oid = 'private.home_tank_changes'::regclass);

  insert into public.companies(code, name) values ('tank-test', 'Tank fixture') returning id into tenant;
  insert into public.companies(code, name) values ('tank-outside', 'Other company') returning id into outside;
  insert into auth.users(id, email)
    select ('81840000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
      'tank-' || n || '@example.invalid' from generate_series(1, 6) n;
  insert into public.profiles(id, email, display_name, active_company_id)
    select id, email, 'Tank fixture', tenant from auth.users where id::text like '81840000-0000-4000-8000-%';
  insert into public.user_roles(user_id, company_id, role_key)
    select id, tenant, case right(id::text, 1)
      when '2' then 'capitaine' when '3' then 'admin' when '4' then 'direction' when '5' then 'armement' else 'marin' end
    from public.profiles where active_company_id = tenant;
  insert into public.vessels(company_id, name, acronym, active, asset_kind, fuel_tank_capacities_liters, fuel_tank_names,
    daily_fuel_tank_capacity_liters, capacity_sections)
    values (tenant, 'Main', 'TK1', true, 'vessel', array[500,600], array['Avant','Arrière'], 80,
      '[{"name":"Eau douce","tanks":[
        {"id":"754326eb-3e6c-42e5-b0aa-af21d049abde","name":"Avant","capacityLiters":125.125,"showInSoutes":true},
        {"id":"522e62db-679b-4f38-8cbb-031d5e88b916","name":"Invisible","capacityLiters":300,"showInSoutes":false}]}]')
    returning id into ship;
  insert into public.vessels(company_id, name, acronym, active, asset_kind)
    values (tenant, 'Other', 'TK2', true, 'vessel') returning id into second_ship;
  insert into public.vessels(company_id, name, acronym, active, asset_kind)
    values (outside, 'Outside', 'TK3', true, 'vessel') returning id into other_ship;
  insert into public.people(company_id, user_id, first_name, last_name, function_label, active) values
    (tenant, sailor, 'Test', 'Sailor', 'Matelot', true), (tenant, captain, 'Test', 'Captain', 'Capitaine', true),
    (tenant, off_watch, 'Test', 'Off', 'Matelot', true);
  insert into public.planning_assignments(company_id, vessel_id, crew_person_id, captain_person_id,
    starts_on, ends_on, assignment_role, status_label, watch_group, confirmation_status)
    select tenant, ship, id, (select id from public.people where user_id = captain),
      day_key, day_key, function_label, 'En Mer', 'A', 'confirmed'
    from public.people where company_id = tenant and user_id in (sailor, captain);

  perform set_config('request.jwt.claim.role', 'authenticated', true);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', sailor::text, true);
  tanks := public.home_vessel_tanks();
  assert jsonb_array_length(tanks) = 4 and (tanks->0->>'vesselId')::bigint = ship;
  assert tanks->0 @> '{"key":"main-1","name":"Avant","liters":null,"alert":"none","comment":"","individualLevel":false,"coversMain":true}';
  assert tanks->2 @> '{"key":"day","capacityLiters":80}' and tanks->3 @> '{"sectionName":"Eau douce","capacityLiters":125.125}';
  assert tanks->3->>'key' = water_key and tanks::text not like '%Invisible%';
  foreach denied in array array[second_ship, other_ship] loop
    begin
      perform public.home_save_vessel_tank(denied, 'main-1', 42, 'danger', '', tanks->0->>'version');
      raise exception 'Outside write';
    exception when insufficient_privilege then null;
    end;
  end loop;
  foreach bad in array array[-1, 500.001, 1.0001, 'NaN'::numeric, 'Infinity'::numeric] loop
    begin
      perform public.home_save_vessel_tank(ship, 'main-1', bad, 'none', '', tanks->0->>'version');
      raise exception 'Invalid volume %', bad;
    exception when invalid_parameter_value then null;
    end;
  end loop;
  begin
    perform public.home_save_vessel_tank(ship, 'main-1', 22, 'blue', '', tanks->0->>'version');
    raise exception 'Invalid alert';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.home_save_vessel_tank(ship, 'main-1', 22, 'none', repeat('a',1001), tanks->0->>'version');
    raise exception 'Oversized comment';
  exception when invalid_parameter_value then null;
  end;
  previous := public.home_save_vessel_tank(ship, 'main-1', 0, 'danger', 'Inspection', tanks->0->>'version');
  assert previous @> '{"individualLevel":true,"liters":0,"comment":"Inspection","alert":"danger"}';
  assert previous->>'levelUpdatedAt' is not null;
  assert public.home_vessel_tanks()->1 = tanks->1, 'Another tank was modified';
  tank := public.home_save_vessel_tank(ship, water_key, 125.125, 'warning', 'Eau', tanks->3->>'version');
  assert tank @> '{"liters":125.125,"alert":"warning"}';
  perform set_config('request.jwt.claim.sub', captain::text, true);
  assert public.home_vessel_tanks()->0 = previous;
  begin
    perform public.home_save_vessel_tank(ship, 'main-1', 300, 'none', '', tanks->0->>'version');
    raise exception 'Lost update';
  exception when serialization_failure then null;
  end;
  tank := public.home_save_vessel_tank(ship, 'main-1', null, 'warning', 'Suivi', previous->>'version');
  assert tank->>'levelUpdatedAt' = previous->>'levelUpdatedAt' and tank->>'liters' = '0';
  assert tank->>'version' <> previous->>'version';
  perform set_config('request.jwt.claim.sub', off_watch::text, true);
  assert public.home_vessel_tanks() = '[]'::jsonb;
  begin
    perform public.home_save_vessel_tank(ship, 'main-1', 42, 'none', '', tank->>'version');
    raise exception 'Off-watch write';
  exception when insufficient_privilege then null;
  end;
  for manager in select ('81840000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid from generate_series(3, 5) n loop
    perform set_config('request.jwt.claim.sub', manager::text, true);
    assert jsonb_array_length(public.home_vessel_tanks()) = 5;
    previous := tank;
    tank := public.home_save_vessel_tank(ship, 'main-1', 0, 'danger', 'Inspection', previous->>'version');
    assert tank->>'levelUpdatedAt' = previous->>'levelUpdatedAt';
  end loop;
  execute 'reset role';
  assert not exists(select from sea_operation_private.fuel_tank_readings where vessel_id = ship);
  assert not exists(select from sea_operation_private.fuel_baselines where vessel_id = ship);
  assert (select count(*) from private.home_tank_changes where vessel_id = ship and liters is not null) = 2;

  -- Simulate a previous day's measurement followed by a newer full sounding.
  update private.home_tank_changes set changed_at = current_timestamp - interval '3 days' where vessel_id = ship;
  insert into sea_operation_private.fuel_tank_readings(vessel_id, company_id, reading_date, reading_time, version,
    tanks, main_liters, saved_at, saved_by) values (ship, tenant, day_key - 1, '12:00', 1,
    '[{"key":"main-1","liters":258},{"key":"main-2","liters":312},{"key":"day","liters":4}]', 570, current_timestamp, captain);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', sailor::text, true);
  previous := public.home_vessel_tanks()->0;
  assert previous @> '{"liters":258,"alert":"danger","comment":"Inspection","individualLevel":false}';
  begin
    perform public.home_save_vessel_tank(ship, 'main-1', 190, 'none', '', tank->>'version');
    raise exception 'Ignored a concurrent full sounding';
  exception when serialization_failure then null;
  end;
  tank := public.home_save_vessel_tank(ship, 'main-1', 221, 'none', '', previous->>'version');
  assert tank @> '{"liters":221,"alert":"none","comment":"","individualLevel":true}';
  execute 'reset role';
  update public.vessels set capacity_sections = '[]'::jsonb, hidden_fuel_tank_keys = array['main-2'],
    fuel_tank_names = array['Renommée','Arrière'] where id = ship;
  execute 'set local role authenticated';
  tanks := public.home_vessel_tanks();
  assert jsonb_array_length(tanks) = 2 and tanks->0 @> '{"name":"Renommée","liters":221,"coversMain":false}';
  begin
    perform public.home_save_vessel_tank(ship, 'main-1', 175, 'none', '', tank->>'version');
    raise exception 'Ignored a concurrent change of configuration';
  exception when serialization_failure then null;
  end;
  begin
    perform public.home_save_vessel_tank(ship, water_key, 98, 'warning', '', tank->>'version');
    raise exception 'Removed tank';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.home_save_vessel_tank(ship, 'main-2', 198, 'danger', '', tank->>'version');
    raise exception 'Hidden tank';
  exception when invalid_parameter_value then null;
  end;
end;
$test$;
rollback;
