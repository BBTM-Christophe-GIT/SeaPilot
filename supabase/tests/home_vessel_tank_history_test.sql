begin;
do $test$
declare
  tenant bigint;
  outside bigint;
  ship bigint;
  second_ship bigint;
  foreign_ship bigint;
  denied bigint;
  day_key date := (current_timestamp at time zone 'Europe/Paris')::date;
  sailor uuid := '81850000-0000-4000-8000-000000000001';
  captain uuid := '81850000-0000-4000-8000-000000000002';
  manager uuid := '81850000-0000-4000-8000-000000000003';
  tank jsonb;
  history jsonb;
  original jsonb;
  measurements jsonb := '[{"key":"main-1","unit":"liters","value":305},{"key":"main-2","unit":"liters","value":203}]';
begin
  assert not has_function_privilege('anon', 'public.home_vessel_tank_history(bigint,text,integer,integer)', 'execute');
  assert not has_function_privilege('anon', 'private.home_vessel_tank_history(bigint,text,integer,integer)', 'execute');
  assert not has_function_privilege('authenticated', 'private.home_archive_tank_reading()', 'execute');
  assert not has_function_privilege('authenticated', 'private.home_capture_tank_capacity()', 'execute');
  assert not has_table_privilege('authenticated', 'private.home_replaced_readings', 'select,insert,update,delete');
  assert not has_table_privilege('authenticated', 'private.home_tank_changes', 'select,insert,update,delete');
  assert (select relrowsecurity from pg_class where oid = 'private.home_replaced_readings'::regclass);

  insert into public.companies(code, name) values ('tank-history', 'History') returning id into tenant;
  insert into public.companies(code, name) values ('tank-history-outside', 'Other company') returning id into outside;
  insert into auth.users(id, email)
    select ('81850000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
      'history-' || n || '@example.invalid' from generate_series(1, 3) n;
  insert into public.profiles(id, email, display_name, active_company_id)
    select id, email, 'Test BUREAU', tenant from auth.users where id in (sailor, captain, manager);
  insert into public.user_roles(user_id, company_id, role_key)
    values (sailor, tenant, 'marin'), (captain, tenant, 'capitaine'), (manager, tenant, 'admin');
  insert into public.vessels(company_id, name, acronym, active, asset_kind, fuel_tank_capacities_liters)
    values (tenant, 'Main', 'TH1', true, 'vessel', array[500,600]) returning id into ship;
  insert into public.vessels(company_id, name, acronym, active, asset_kind)
    values (tenant, 'Other', 'TH2', true, 'vessel') returning id into second_ship;
  insert into public.vessels(company_id, name, acronym, active, asset_kind)
    values (outside, 'Outside', 'TH3', true, 'vessel') returning id into foreign_ship;
  insert into public.people(company_id, user_id, first_name, last_name, function_label, active) values
    (tenant, sailor, 'Test', 'Sailor', 'Matelot', true), (tenant, captain, 'Test', 'Captain', 'Capitaine', true);
  insert into public.planning_assignments(company_id, vessel_id, crew_person_id, captain_person_id,
    starts_on, ends_on, assignment_role, status_label, watch_group, confirmation_status)
    select tenant, ship, id, (select id from public.people where user_id = captain),
      day_key, day_key, function_label, 'En Mer', 'A', 'confirmed'
    from public.people where company_id = tenant;

  perform set_config('request.jwt.claim.role', 'authenticated', true);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', sailor::text, true);
  assert public.home_vessel_tank_history(ship, 'main-1') = '[]'::jsonb;
  foreach denied in array array[second_ship, foreign_ship] loop
    begin
      perform public.home_vessel_tank_history(denied, 'main-1');
      raise exception 'Out-of-scope history';
    exception when insufficient_privilege then null;
    end;
  end loop;
  begin
    perform public.home_vessel_tank_history(ship, 'main-1', 101, 0);
    raise exception 'Excessive page size';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.home_vessel_tank_history(ship, 'main-1', 20, -1);
    raise exception 'Negative offset';
  exception when invalid_parameter_value then null;
  end;
  tank := public.home_vessel_tanks()->0;
  tank := public.home_save_vessel_tank(ship, 'main-1', 0, 'danger', 'Inspection', tank->>'version');
  perform set_config('request.jwt.claim.sub', captain::text, true);
  perform public.home_save_vessel_tank(ship, 'main-1', 0, 'warning', 'Contrôle', tank->>'version');
  history := public.home_vessel_tank_history(ship, 'main-1');
  assert jsonb_array_length(history) = 2;
  assert history->0 @> '{"author":"Test CAPTAIN","levelChanged":false,"alert":"warning","comment":"Contrôle","liters":null,"measuredAt":null}';
  assert history->1 @> '{"author":"Test SAILOR","levelChanged":true,"alert":"danger","comment":"Inspection","liters":0,"capacityLiters":500}';
  assert history->1->>'changedAt' = history->1->>'measuredAt';
  assert public.home_vessel_tank_history(ship, 'main-2') = '[]'::jsonb;

  -- Update one register slot twice. The original author, observation instant
  -- and amount remain on the displaced version, with the same stable ID.
  perform set_config('request.jwt.claim.sub', manager::text, true);
  perform public.sea_operation_save_fuel_tanks(ship, day_key - 1, time '12:00', null, measurements);
  original := public.home_vessel_tank_history(ship, 'main-1')->0;
  assert original @> '{"source":"register","liters":305,"capacityLiters":500,"alert":null,"comment":null,"levelChanged":true,"author":"Test BUREAU"}';
  assert (original->>'measuredAt')::timestamptz = (day_key - 1 + time '12:00') at time zone 'Europe/Paris';
  assert (original->>'changedAt')::timestamptz > (original->>'measuredAt')::timestamptz;
  perform public.sea_operation_save_fuel_tanks(ship, day_key - 1, time '12:00', 1, jsonb_set(measurements, '{0,value}', '312'));
  execute 'reset role';
  update sea_operation_private.fuel_tank_readings set version = version + 1, superseded = true, saved_at = saved_at
    where vessel_id = ship;
  assert (select count(*) from private.home_replaced_readings where vessel_id = ship) = 1;
  update public.vessels set fuel_tank_capacities_liters = array[550,600] where id = ship;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', sailor::text, true);
  history := public.home_vessel_tank_history(ship, 'main-1');
  assert jsonb_array_length(history) = 4;
  assert history->0 @> '{"source":"register","liters":312,"capacityLiters":500}';
  assert history->1 = original and original->>'id' <> history->0->>'id';
  assert history->3->>'capacityLiters' = '500';
  assert history::text not like '%@%' and history::text not like '%81850000-%';
  assert public.home_vessel_tank_history(ship, 'main-1', 2, 0) || public.home_vessel_tank_history(ship, 'main-1', 2, 2) = history;
  assert public.home_vessel_tank_history(ship, 'main-1', 2, 4) = '[]'::jsonb;
  assert jsonb_array_length(public.home_vessel_tank_history(ship, 'main-2')) = 2;
  execute 'reset role';

  update public.profiles set display_name = email where id = manager;
  update public.vessels set hidden_fuel_tank_keys = array['main-2'] where id = ship;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', captain::text, true);
  history := public.home_vessel_tank_history(ship, 'main-1');
  assert history->0->'author' = 'null'::jsonb and history::text not like '%@%';
  begin
    perform public.home_vessel_tank_history(ship, 'main-2');
    raise exception 'History leaked after hiding a tank';
  exception when invalid_parameter_value then null;
  end;
  execute 'reset role';
  update public.planning_assignments set confirmation_status = 'cancelled' where vessel_id = ship;
  execute 'set local role authenticated';
  begin
    perform public.home_vessel_tank_history(ship, 'main-1');
    raise exception 'History leaked after unassignment';
  exception when insufficient_privilege then null;
  end;
end;
$test$;
rollback;
