begin;
do $test$
declare
  tenant bigint;
  ship bigint;
  sailor constant uuid := '81860000-0000-4000-8000-000000000001';
  captain constant uuid := '81860000-0000-4000-8000-000000000002';
  day_key date := (current_timestamp at time zone 'Europe/Paris')::date;
  water_key constant text := 'capacity-2b52bff4-7466-4f9d-934b-0fac7abf7e89';
  sections jsonb;
  tank jsonb;
  original jsonb;
  inputs jsonb := '[{"key":"main-1","unit":"liters","value":305}]';
begin
  -- The historical CI import contains these four BBTM ships. SUROIT's own
  -- Tank 6 and the newer L'ILE DE FRANCE are absent on an empty install.
  select capacity_sections into strict sections from public.vessels
    where company_id = 1 and id = 1 and name = 'GOURY';
  assert jsonb_array_length(sections) = 1 and sections #>> '{0,name}' = 'Eau douce'
    and jsonb_array_length(sections #> '{0,tanks}') = 3;
  assert (sections #> '{0,tanks}') @> '[
    {"name":"Eau douce machine 50-P","capacityLiters":8090,"showInSoutes":true},
    {"name":"Eau douce machine 50-S","capacityLiters":7920,"showInSoutes":true},
    {"name":"Eau douce du pic avant 10-C","capacityLiters":10150,"showInSoutes":true}
  ]';
  assert (select capacity_sections @> '[{"name":"Eau douce","tanks":[
    {"name":"Eau douce avant FW","capacityLiters":4431,"showInSoutes":true}]}]'
    from public.vessels where company_id = 1 and id = 2 and name = 'LE ROZEL');
  assert (select capacity_sections @> '[{"name":"Eau douce","tanks":[
    {"name":"Réserve totale d’eau douce","capacityLiters":150,"showInSoutes":true}]}]'
    from public.vessels where company_id = 1 and id = 3 and name = 'KROKDUR');
  assert (select capacity_sections @> '[{"name":"Eau douce","tanks":[
    {"name":"Eau douce","capacityLiters":2425,"showInSoutes":true}]}]'
    from public.vessels where company_id = 1 and id = 11 and name = 'LANDEMER');
  assert not exists (
    select 1 from public.vessels v cross join lateral jsonb_array_elements(v.capacity_sections) s
    cross join lateral jsonb_array_elements(s->'tanks') t
    where (v.company_id <> 1 or v.id not in (1, 2, 3, 4, 11, 349))
      and t->>'id' in ('2b52bff4-7466-4f9d-934b-0fac7abf7e89', '94fd788c-a7d5-4703-be37-fe58fde86f3b',
        '1e636d8d-83c2-4cf0-99e1-e0612fd014a6', '3d61fc0c-8596-4b5b-92c9-4e4635229615',
        '1c1ca6a9-ed64-4c26-a13a-1e809a724ec2',
        'd40962d0-7770-48e0-a679-618c3661a81b', '8818c207-2616-4c1d-b1a9-2ae1185a9e26',
        '48901773-e201-41e7-b453-5ef8e99966b5', '2dd2c030-42ab-4b26-a648-a01605789bd5')
  ), 'No plan tank copied to unrelated vessels or companies';

  -- A separate crew and ship avoid relying on existing accounts or soundings.
  insert into public.companies(code, name) values ('water-test', 'Water test') returning id into tenant;
  insert into public.vessels(company_id, name, acronym, active, asset_kind, fuel_tank_capacities_liters)
    values (tenant, 'Water test', 'WT1', true, 'vessel', array[500]) returning id into ship;
  insert into auth.users(id, email)
    values (sailor, 'water-sailor@example.invalid'), (captain, 'water-captain@example.invalid');
  insert into public.profiles(id, email, display_name, active_company_id)
    select id, email, 'Test', tenant from auth.users where id in (sailor, captain);
  insert into public.user_roles(user_id, company_id, role_key)
    values (sailor, tenant, 'marin'), (captain, tenant, 'capitaine');
  insert into public.people(company_id, user_id, first_name, last_name, function_label, active) values
    (tenant, sailor, 'Test', 'Sailor', 'Matelot', true), (tenant, captain, 'Test', 'Captain', 'Capitaine', true);
  insert into public.planning_assignments(company_id, vessel_id, crew_person_id, captain_person_id,
    starts_on, ends_on, assignment_role, status_label, watch_group, confirmation_status)
    select tenant, ship, id, (select id from public.people where user_id = captain),
      day_key - 1, day_key, function_label, 'En Mer', 'A', 'confirmed'
    from public.people where company_id = tenant;

  perform set_config('request.jwt.claim.role', 'authenticated', true);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', captain::text, true);
  original := public.sea_operation_save_fuel_tanks(ship, day_key - 1, time '12:00', null, inputs)->'reading';
  execute 'reset role';
  update public.vessels set capacity_sections = sections where id = ship;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', sailor::text, true);
  assert public.home_vessel_tanks() @> '[{"key":"main-1","liters":305}]';
  assert (select count(*) from jsonb_array_elements(public.home_vessel_tanks()) t
    where t @> '{"sectionName":"Eau douce","liters":null,"levelUpdatedAt":null,"alert":"none"}') = 3;
  select t into strict tank from jsonb_array_elements(public.home_vessel_tanks()) t where t->>'key' = water_key;
  begin
    perform public.home_save_vessel_tank(1, water_key, 0, 'none', '', tank->>'version');
    raise exception 'An identically keyed tank on another company was accessible';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.home_save_vessel_tank(ship, water_key, 8090.001, 'none', '', tank->>'version');
    raise exception 'Accepted more than the plan capacity';
  exception when invalid_parameter_value then null;
  end;
  tank := public.home_save_vessel_tank(ship, water_key, 500, 'warning', 'Appoint', tank->>'version');
  assert tank @> '{"liters":500,"alert":"warning","individualLevel":true}';
  perform set_config('request.jwt.claim.sub', captain::text, true);
  tank := public.home_save_vessel_tank(ship, water_key, 8090, 'none', 'Plein', tank->>'version');
  assert tank @> '{"liters":8090,"alert":"none","individualLevel":true}';
  assert public.home_vessel_tank_history(ship, water_key) @> '[
    {"author":"Test SAILOR","liters":500,"alert":"warning","comment":"Appoint"},
    {"author":"Test CAPTAIN","liters":8090,"alert":"none","comment":"Plein"}
  ]';
  assert public.sea_operation_fuel_tanks(ship, day_key - 1, time '12:00')->'reading' = original;
  assert public.home_vessel_tanks() @> '[{"key":"main-1","liters":305,"individualLevel":false}]';

  -- Complete soundings include visible water tanks but only aggregate fuel.
  select inputs || jsonb_agg(jsonb_build_object('key', 'capacity-' || (t->>'id'), 'unit', 'liters', 'value', 200))
    into inputs from jsonb_array_elements(sections #> '{0,tanks}') t;
  begin
    perform public.sea_operation_save_fuel_tanks(ship, day_key - 1, time '12:00', 1, inputs);
    raise exception 'A new selection overwrote a historical sounding';
  exception when invalid_parameter_value then null;
  end;
  assert (public.sea_operation_save_fuel_tanks(ship, day_key - 1, time '13:00', null, inputs)
    #>> '{reading,mainLiters}')::numeric = 305;
  execute 'reset role';
  assert (select fuel_liters from sea_operation_private.fuel_baselines where vessel_id = ship) = 305;
end;
$test$;
rollback;
