-- Synthetic authenticated users. No role-switch UI and no production data.
begin;
set local time zone 'UTC';
do $$
declare
  tenant bigint;
  other_tenant bigint;
  main_ship bigint;
  empty_ship bigint;
  foreign_ship bigint;
  excluded_ships bigint[];
  excluded_ship bigint;
  day_assignment bigint;
  day_key date := (current_timestamp at time zone 'Europe/Paris')::date;
  sailor uuid := '81830000-0000-4000-8000-000000000001';
  captain uuid := '81830000-0000-4000-8000-000000000002';
  unassigned uuid := '81830000-0000-4000-8000-000000000006';
  manager uuid;
  sailor_person bigint;
  captain_person bigint;
  people jsonb;
  ids bigint[];
  fix record;
  gps_code text;
  gps_digest text;
  old_digest text;
  observation jsonb := jsonb_build_object('mmsi', '228001001', 'provider', 'shiptrail',
    'latitude', 49.891, 'longitude', 0.3, 'observed_at', statement_timestamp() - interval '1 minute');
  invalid jsonb;
begin
  if has_function_privilege('anon', 'public.home_vessel_roster()', 'execute')
      or has_function_privilege('anon', 'private.home_vessel_roster()', 'execute') then
    raise exception 'anonymous roster access';
  end if;
  if has_function_privilege('anon', 'public.sea_operation_vessel_positions(bigint[])', 'execute')
      or has_function_privilege('anon', 'public.sea_operation_save_vessel_position(bigint,double precision,double precision,bigint)', 'execute')
      or has_table_privilege('authenticated', 'sea_operation_private.vessel_positions', 'update,delete')
      or has_column_privilege('authenticated', 'sea_operation_private.vessel_positions', 'changed_by', 'insert,select')
      or has_column_privilege('authenticated', 'sea_operation_private.vessel_positions', 'changed_at', 'insert') then
    raise exception 'position history or observation metadata exposed';
  end if;
  if has_function_privilege('anon', 'public.sea_operation_vessel_positions_with_ais(bigint[])', 'execute')
      or has_function_privilege('anon', 'sea_operation_private.visible_ais_vessels(bigint[])', 'execute')
      or not (select relrowsecurity from pg_class where oid = 'sea_operation_private.ais_positions'::regclass)
      or has_function_privilege('anon', 'public.fleet_ais_targets(text)', 'execute')
      or has_function_privilege('anon', 'public.fleet_ais_store(text,jsonb)', 'execute')
      or has_function_privilege('authenticated', 'public.fleet_ais_targets(text)', 'execute')
      or has_function_privilege('authenticated', 'public.fleet_ais_store(text,jsonb)', 'execute')
      or has_function_privilege('authenticated', 'sea_operation_private.ais_vessels(text)', 'execute')
      or has_table_privilege('authenticated', 'sea_operation_private.ais_positions', 'insert,update,delete,truncate')
      or has_any_column_privilege('authenticated', 'sea_operation_private.ais_positions', 'select,insert,update')
      or has_any_column_privilege('anon', 'sea_operation_private.ais_positions', 'select,insert,update') then
    raise exception 'AIS ingestion or target list exposed';
  end if;
  if has_function_privilege('anon','public.sea_operation_vessel_positions_with_gps(bigint[])','execute')
      or has_function_privilege('anon','public.fleet_gps_pair(bigint,boolean)','execute')
      or has_function_privilege('anon','public.fleet_gps_store(text,double precision,double precision,timestamptz)','execute')
      or has_function_privilege('authenticated','public.fleet_gps_store(text,double precision,double precision,timestamptz)','execute')
      or has_function_privilege('authenticated','sea_operation_private.store_gps(text,double precision,double precision,timestamptz)','execute')
      or has_any_column_privilege('authenticated','sea_operation_private.vessel_gps','select,insert,update')
      or has_any_column_privilege('anon','sea_operation_private.vessel_gps','select,insert,update')
      or not (select relrowsecurity from pg_class where oid = 'sea_operation_private.vessel_gps'::regclass) then
    raise exception 'GPS access exposed';
  end if;
  insert into public.companies(code, name) values ('roster-test', 'Home roster') returning id into tenant;
  insert into public.companies(code, name) values ('roster-outside', 'Other company') returning id into other_tenant;
  insert into auth.users(id, email)
    select ('81830000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
      'home-roster-' || n || '@example.invalid' from generate_series(1, 6) n;
  insert into public.profiles(id, email, display_name, active_company_id)
    select id, email, 'Home roster', tenant from auth.users where id::text like '81830000-0000-4000-8000-%';
  insert into public.user_roles(user_id, company_id, role_key)
    select id, tenant, case right(id::text, 1)
      when '2' then 'capitaine' when '3' then 'admin' when '4' then 'direction' when '5' then 'armement' else 'marin' end
    from public.profiles where active_company_id = tenant;
  insert into public.vessels(company_id, name, acronym, active, asset_kind)
    values (tenant, 'Main', 'HT1', true, 'vessel') returning id into main_ship;
  insert into public.vessels(company_id, name, acronym, active, asset_kind)
    values (tenant, 'Other', 'HT2', true, 'vessel') returning id into empty_ship;
  insert into public.vessels(company_id, name, acronym, active, asset_kind) values
    (tenant, 'Office', 'HT3', true, 'office'), (tenant, 'Retired', 'HT4', false, 'vessel'),
    (other_tenant, 'Hidden', 'HT5', true, 'vessel');
  select id into strict foreign_ship from public.vessels where company_id = other_tenant and name = 'Hidden';
  -- Active records in the same fixture company must be excluded from the home
  -- APIs even for management. These synthetic variants roll back with the test.
  with excluded as (
    insert into public.vessels(company_id, name, acronym, active, asset_kind) values
      (tenant, 'BR71', 'HT6', true, 'vessel'), (tenant, 'BR 71', 'HT7', true, 'vessel'),
      (tenant, 'BR-71', 'HT8', true, 'vessel'), (tenant, 'Alias', 'br71', true, 'vessel')
    returning id
  ) select array_agg(id) into excluded_ships from excluded;
  -- The company boundary, the active vessel filter and exact MMSI matching
  -- all apply before contacting the provider, as well as when saving reports.
  update public.vessels set mmsi = case
    when id = main_ship then '228001001'
    when id = empty_ship then ' 228001002 '
    when id = foreign_ship then '228001003'
    else (228100000 + id)::text end
  where company_id in (tenant, other_tenant);
  execute 'set local role service_role';
  if (select array_agg(mmsi order by mmsi) from public.fleet_ais_targets('roster-test'))
      is distinct from array['228001001','228001002'] or exists (select from public.fleet_ais_targets('unknown-code')) then
    raise exception 'invalid polling scope';
  end if;
  for invalid in select value from jsonb_array_elements('[
      {"latitude":0,"longitude":0}, {"latitude":91}, {"longitude":181}, {"latitude":"49.5"},
      {"longitude":null}, {"mmsi":"228001003"}, {"mmsi":228001001}, {"provider":"other"},
      {"observed_at":"2025-02-31T12:00:00Z"}, {"observed_at":"infinity"},
      {"observed_at":"1970-01-01T00:00:00Z"}, {"observed_at":"1999-12-31T23:59:59Z"}]'::jsonb)
    union all select jsonb_build_object('observed_at',statement_timestamp() + interval '1 second')
  loop
    if public.fleet_ais_store('roster-test', jsonb_build_array(observation || invalid)) <> 0 then
      raise exception 'accepted invalid AIS report %', invalid;
    end if;
  end loop;
  if public.fleet_ais_store('roster-test', jsonb_build_array(
    observation || jsonb_build_object('observed_at', statement_timestamp() - interval '5 days'),
    observation, observation || '{"latitude":"bad"}'::jsonb,
    observation || jsonb_build_object('mmsi','228001002','provider','vesselfinder',
      'observed_at', statement_timestamp() - interval '90 days'))) <> 2 then
    raise exception 'valid AIS reports missing';
  end if;
  if public.fleet_ais_store('roster-test', jsonb_build_array(observation,
    observation || jsonb_build_object('observed_at',statement_timestamp() - interval '1 day'))) <> 0 then
    raise exception 'old or duplicate reports replaced current AIS';
  end if;
  -- Switching feeds must not relabel an old observation or roll the position back.
  if public.fleet_ais_store('roster-test', jsonb_build_array(
    observation || '{"provider":"marinetraffic"}'::jsonb,
    observation || jsonb_build_object('provider','kpler','observed_at',statement_timestamp() - interval '1 day'))) <> 0 then
    raise exception 'old or duplicate reports from another feed replaced current AIS';
  end if;
  if public.fleet_ais_store('roster-test', jsonb_build_array(observation ||
      jsonb_build_object('provider','marinetraffic','observed_at',statement_timestamp(), 'latitude', 49.95))) <> 1
      or public.fleet_ais_store('roster-outside', jsonb_build_array(observation || '{"mmsi":"228001003"}'::jsonb)) <> 1 then
    raise exception 'missing new AIS report';
  end if;
  execute 'reset role';
  insert into public.people(company_id, user_id, first_name, last_name, function_label, active)
    values (tenant, sailor, 'Fixture', 'Sailor', 'Matelot', true) returning id into sailor_person;
  insert into public.people(company_id, user_id, first_name, last_name, function_label, active)
    values (tenant, captain, 'Fixture', 'Captain', 'Capitaine', true) returning id into captain_person;
  insert into public.people(company_id, user_id, first_name, last_name, function_label, active)
    values (tenant, null, 'Fixture', 'Engineer', 'Chef mécanicien', true),
      (tenant, null, 'Fixture', 'Other watch', 'Matelot', true), (tenant, unassigned, 'Fixture', 'Off', 'Matelot', true);
  -- The latest period is in the future, but the sailor is employed today.
  -- Both the watch lookup and the list shown to others need all periods.
  update public.people set employment_periods = jsonb_build_array(
    jsonb_build_object('hiredOn', day_key - 10, 'departedOn', day_key + 1, 'contractType', '', 'departureReason', ''),
    jsonb_build_object('hiredOn', day_key + 6, 'departedOn', day_key + 40, 'contractType', '', 'departureReason', '')
  ) where id = sailor_person;
  insert into public.planning_assignments(company_id, vessel_id, crew_person_id, captain_person_id,
    starts_on, ends_on, assignment_role, status_label, watch_group, confirmation_status)
    select tenant, main_ship, id, case when last_name <> 'Other watch' then captain_person end,
      day_key, day_key, case when last_name = 'Engineer' then 'Équipage' else function_label end,
      'En Mer', case when last_name = 'Other watch' then 'B' else 'A' end, 'confirmed'
    from public.people where company_id = tenant and last_name <> 'Off';
  select id into day_assignment from public.planning_assignments where company_id = tenant and crew_person_id = sailor_person;
  insert into public.planning_assignments(company_id, vessel_id, crew_person_id, starts_on, ends_on,
    assignment_role, status_label, watch_group, confirmation_status)
    select tenant, empty_ship, p.id, day_key + a.offset_days, day_key + a.offset_days,
      'Matelot', 'En Mer', 'A', a.status from public.people p
      cross join (values (-1, 'confirmed'), (1, 'confirmed'), (0, 'cancelled')) a(offset_days, status)
    where p.user_id = unassigned;

  perform set_config('request.jwt.claim.role', 'authenticated', true);
  execute 'set local role authenticated';
  for manager in select ('81830000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid from generate_series(3, 5) n loop
    perform set_config('request.jwt.claim.sub', manager::text, true);
    select array_agg(id order by id) into ids from public.home_vessel_roster();
    if ids is distinct from array[main_ship, empty_ship] then raise exception 'wrong office fleet: %', ids; end if;
    select array_agg(vessel_id order by vessel_id) into ids
      from public.sea_operation_vessel_positions(ids || excluded_ships || foreign_ship)
      where can_edit and version = 0 and latitude is null and longitude is null and changed_at is null;
    if ids is distinct from array[main_ship, empty_ship] then raise exception 'wrong initial position scope: %', ids; end if;
    select array_agg(vessel_id order by vessel_id) into ids
      from public.sea_operation_vessel_positions_with_ais(ids || excluded_ships || foreign_ship)
      where can_edit and version = 0 and latitude is null and longitude is null and changed_at is null
        and ((ais_provider = 'marinetraffic' and ais_mmsi = '228001001' and ais_latitude = 49.95 and ais_longitude = 0.3
            and ais_observed_at = statement_timestamp())
          or (ais_provider = 'vesselfinder' and ais_mmsi = '228001002' and ais_observed_at = statement_timestamp() - interval '90 days'));
    if ids is distinct from array[main_ship, empty_ship] then
      raise exception 'wrong office AIS scope or report';
    end if;
    if right(manager::text, 1) = '3' then
      foreach excluded_ship in array excluded_ships || foreign_ship loop
        begin
          perform public.fleet_gps_pair(excluded_ship, false);
          raise exception 'out-of-scope GPS pairing accepted';
        exception when insufficient_privilege then null;
        end;
      end loop;
      select * into strict fix from public.sea_operation_vessel_positions_with_gps(array[main_ship,foreign_ship]);
      if fix.gps_paired is distinct from false then raise exception 'GPS not configurable'; end if;
      gps_code := public.fleet_gps_pair(main_ship, false);
      if gps_code is null or gps_code !~ '^[0-9a-f]{64}$' then raise exception 'invalid GPS code'; end if;
      gps_digest := encode(sha256(convert_to(gps_code, 'UTF8')), 'hex');
      execute 'reset role';
      execute 'set local role service_role';
      if public.fleet_gps_store(gps_code, 49, 1, statement_timestamp())
        or public.fleet_gps_store(gps_digest, 49, 1, statement_timestamp() - interval '121 seconds')
        or public.fleet_gps_store(gps_digest, 49, 1, statement_timestamp() + interval '1 second')
        or public.fleet_gps_store(gps_digest, 'NaN', 1, statement_timestamp())
        or public.fleet_gps_store(gps_digest, 0, 0, statement_timestamp())
        or public.fleet_gps_store(gps_digest, 49, null, statement_timestamp())
        or public.fleet_gps_store(gps_digest, 49, 1, null)
        or public.fleet_gps_store(gps_digest, 49, 181, statement_timestamp()) then
        raise exception 'invalid GPS sample accepted';
      end if;
      if not public.fleet_gps_store(gps_digest, 49, 1, statement_timestamp() - interval '120 seconds')
        or not public.fleet_gps_store(gps_digest, 49.8, 1.6, statement_timestamp())
        or not public.fleet_gps_store(gps_digest, 51, 2, statement_timestamp())
        or not public.fleet_gps_store(gps_digest, 51, 2, statement_timestamp() - interval '15 seconds') then
        raise exception 'failed valid GPS upload or retry';
      end if;
      execute 'reset role';
      execute 'set local role authenticated';
    else
      begin
        perform public.fleet_gps_pair(main_ship, false);
        raise exception 'non-admin office user paired GPS';
      exception when insufficient_privilege then null;
      end;
    end if;
    select * into strict fix from public.sea_operation_vessel_positions_with_gps(array[main_ship,foreign_ship] || excluded_ships);
    if fix.vessel_id <> main_ship or fix.gps_latitude is distinct from 49.8::double precision
      or fix.gps_longitude is distinct from 1.6::double precision or fix.gps_observed_at is distinct from statement_timestamp()
      or fix.gps_paired is distinct from (case when right(manager::text, 1) = '3' then true end)
      or fix.version <> 0 or fix.latitude is not null or fix.ais_latitude is distinct from 49.95::double precision then
      raise exception 'wrong office GPS scope, sample or position isolation';
    end if;
    foreach excluded_ship in array excluded_ships loop
      begin
        perform public.home_vessel_equipment(excluded_ship, 'machinery');
        raise exception 'equipment visible on an excluded vessel';
      exception when insufficient_privilege then null;
      end;
    end loop;
    select crew into people from public.home_vessel_roster() where id = main_ship;
    if jsonb_array_length(people) <> 4
        or not people @> '[{"name":"Fixture ENGINEER","functionLabel":"Chef mécanicien"}]'
        or (select crew from public.home_vessel_roster() where id = empty_ship) <> '[]'::jsonb then
      raise exception 'wrong office roster or duplicated captain';
    end if;
  end loop;
  begin
    perform public.sea_operation_save_vessel_position(foreign_ship, 49, 0, 0);
    raise exception 'cross-company position accepted';
  exception when insufficient_privilege then null;
  end;
  select * into strict fix from public.sea_operation_save_vessel_position(main_ship, 49.5, 0.1, 0);
  if fix.version <> 1 or fix.vessel_id <> main_ship or fix.changed_at is null then raise exception 'missing position'; end if;
  begin
    perform public.sea_operation_save_vessel_position(main_ship, 49, null, 1);
    raise exception 'partial coordinates accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.sea_operation_save_vessel_position(main_ship, 'NaN', 0, 1);
    raise exception 'invalid coordinates accepted';
  exception when invalid_parameter_value then null;
  end;
  perform public.save_planning_assignment_day_details(day_assignment, day_key, 'En Mer', '', '2nd Capitaine');

  perform set_config('request.jwt.claim.sub', sailor::text, true);
  select array_agg(id) into ids from public.home_vessel_roster();
  select crew into people from public.home_vessel_roster() where id = main_ship;
  if ids is distinct from array[main_ship] or jsonb_array_length(people) <> 3
      or not people @> '[{"name":"Fixture SAILOR","functionLabel":"2nd Capitaine","canOpenHr":true,"canOpenHours":true}]'
      or not people @> '[{"name":"Fixture CAPTAIN","canOpenHr":false,"canOpenHours":false}]'
      or not people @> '[{"name":"Fixture ENGINEER","functionLabel":"Équipage","canOpenHr":false}]'
      or people::text ilike '%Other watch%' or people::text like '%@%' then
    raise exception 'Marin scope, day duties or teammate privacy incorrect: %, %', ids, people;
  end if;
  if exists (select 1 from public.people where id = captain_person) then raise exception 'HR RLS must remain private'; end if;
  select * into strict fix from public.sea_operation_vessel_positions(array[main_ship, empty_ship]);
  if fix.vessel_id <> main_ship or not fix.can_edit or fix.latitude <> 49.5 or fix.longitude <> 0.1 or fix.version <> 1 then
    raise exception 'wrong sailor position or scope';
  end if;
  select * into strict fix from public.sea_operation_vessel_positions_with_ais(array[main_ship, empty_ship, foreign_ship]);
  if fix.vessel_id <> main_ship or fix.version <> 1 or fix.latitude <> 49.5
    or fix.ais_mmsi is distinct from '228001001' or fix.ais_provider is distinct from 'marinetraffic' then
    raise exception 'wrong sailor AIS scope';
  end if;
  select * into strict fix from public.sea_operation_vessel_positions_with_gps(array[main_ship, empty_ship, foreign_ship]);
  if fix.vessel_id <> main_ship or fix.version <> 1 or fix.gps_paired is not null
    or fix.gps_latitude is distinct from 49.8::double precision then raise exception 'wrong sailor GPS scope'; end if;
  begin
    perform public.fleet_gps_pair(main_ship, true);
    raise exception 'sailor revoked GPS';
  exception when insufficient_privilege then null;
  end;
  begin
    perform mmsi from sea_operation_private.ais_positions;
    raise exception 'direct cache read bypassed vessel scope';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.sea_operation_save_vessel_position(empty_ship, 50, 1, 0);
    raise exception 'unassigned position accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into sea_operation_private.vessel_positions(vessel_id, latitude, longitude, version) values (empty_ship, 50, 1, 1);
    raise exception 'unauthorized position insert bypassed RLS';
  exception when insufficient_privilege then null;
  end;
  perform public.sea_operation_save_vessel_position(main_ship, 50, -1, 1);
  begin
    insert into sea_operation_private.vessel_positions(vessel_id, latitude, longitude, version) values (main_ship, 50, 1, 4);
    raise exception 'forged revision accepted';
  exception when foreign_key_violation then null;
  end;

  perform set_config('request.jwt.claim.sub', captain::text, true);
  select array_agg(id) into ids from public.home_vessel_roster();
  select crew into people from public.home_vessel_roster() where id = main_ship;
  if ids is distinct from array[main_ship] or jsonb_array_length(people) <> 3
      or not people @> '[{"name":"Fixture SAILOR","canOpenHr":true,"canOpenHours":true}]'
      or people::text ilike '%Other watch%' then
    raise exception 'captain must see just the assigned watch: %, %', ids, people;
  end if;
  select * into strict fix from public.sea_operation_vessel_positions(array[main_ship, empty_ship]);
  if fix.vessel_id <> main_ship or not fix.can_edit or fix.latitude <> 50 or fix.longitude <> -1 or fix.version <> 2 then
    raise exception 'wrong captain position or scope';
  end if;
  select * into strict fix from public.sea_operation_vessel_positions_with_ais(array[main_ship, empty_ship, foreign_ship]);
  if fix.vessel_id <> main_ship or fix.version <> 2 or fix.ais_latitude is distinct from 49.95::double precision then
    raise exception 'wrong captain AIS scope';
  end if;
  select * into strict fix from public.sea_operation_vessel_positions_with_gps(array[main_ship, empty_ship, foreign_ship]);
  if fix.vessel_id <> main_ship or fix.version <> 2 or fix.gps_paired is not null
    or fix.gps_latitude is distinct from 49.8::double precision or fix.ais_provider is distinct from 'marinetraffic'
    then raise exception 'wrong captain GPS or AIS scope'; end if;
  begin
    perform public.fleet_gps_pair(main_ship, false);
    raise exception 'captain paired GPS';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.sea_operation_save_vessel_position(main_ship, 49, 0, 1);
    raise exception 'stale change accepted';
  exception when serialization_failure then null;
  end;
  select * into strict fix from public.sea_operation_save_vessel_position(main_ship, null, null, 2);
  if fix.version <> 3 or fix.latitude is not null or fix.longitude is not null or fix.changed_at is null then
    raise exception 'position source not reset';
  end if;

  perform set_config('request.jwt.claim.sub', unassigned::text, true);
  if exists(select from public.home_vessel_roster()) then raise exception 'past, future or cancelled assignment leaked'; end if;
  if exists(select from public.sea_operation_vessel_positions(array[main_ship, empty_ship]))
    or exists(select from public.sea_operation_vessel_positions_with_ais(array[main_ship, empty_ship]))
    or exists(select from public.sea_operation_vessel_positions_with_gps(array[main_ship, empty_ship]))
    or exists(select from sea_operation_private.vessel_positions) then raise exception 'unassigned position leak'; end if;
  execute 'reset role';
  if (select count(*) from sea_operation_private.vessel_positions where vessel_id = main_ship) <> 3
    or not exists(select from sea_operation_private.vessel_positions where vessel_id = main_ship and version = 2 and changed_by = sailor) then
    raise exception 'missing observation history';
  end if;

  update public.role_module_permissions set is_visible = false where module_key = 'seaOperations' and role_key = 'capitaine';
  perform set_config('request.jwt.claim.sub', captain::text, true);
  execute 'set local role authenticated';
  if exists(select from public.sea_operation_vessel_positions(array[main_ship]))
    or exists(select from public.sea_operation_vessel_positions_with_ais(array[main_ship]))
    or exists(select from public.sea_operation_vessel_positions_with_gps(array[main_ship]))
    or exists(select from sea_operation_private.vessel_positions) then raise exception 'position visible after loss of module'; end if;
  begin
    perform public.sea_operation_save_vessel_position(main_ship, 50, 1, 3);
    raise exception 'position editable after loss of module';
  exception when insufficient_privilege then null;
  end;
  execute 'reset role';

  -- The transaction timestamp is fixed throughout the fixture. The roster
  -- must switch at the instant of relief, even within the same Paris day.
  update public.planning_assignments set starts_at = current_timestamp + interval '1 second',
    ends_at = current_timestamp + interval '1 hour' where id = day_assignment;
  perform set_config('request.jwt.claim.sub', sailor::text, true);
  execute 'set local role authenticated';
  if exists(select from public.home_vessel_roster()) then raise exception 'crew visible before boarding'; end if;
  perform set_config('request.jwt.claim.sub', captain::text, true);
  if exists(select from public.home_vessel_roster() where crew::text ilike '%Fixture Sailor%') then
    raise exception 'a future watch member is already on board';
  end if;
  execute 'reset role';
  update public.planning_assignments set starts_at = current_timestamp where id = day_assignment;
  perform set_config('request.jwt.claim.sub', sailor::text, true);
  execute 'set local role authenticated';
  if not exists(select from public.home_vessel_roster() where id = main_ship) then raise exception 'boarding instant excluded'; end if;
  execute 'reset role';
  update public.planning_assignments set starts_at = current_timestamp - interval '1 hour',
    ends_at = current_timestamp where id = day_assignment;
  execute 'set local role authenticated';
  if exists(select from public.home_vessel_roster()) then raise exception 'crew visible at disembarkation'; end if;
  if exists(select from public.sea_operation_vessel_positions(array[main_ship]))
    or exists(select from public.sea_operation_vessel_positions_with_ais(array[main_ship]))
    or exists(select from public.sea_operation_vessel_positions_with_gps(array[main_ship]))
    or exists(select from sea_operation_private.vessel_positions) then raise exception 'position leak at disembarkation'; end if;
  execute 'reset role';

  update public.role_module_permissions set is_visible = false where module_key = 'home' and role_key = 'capitaine';
  perform set_config('request.jwt.claim.sub', captain::text, true);
  execute 'set local role authenticated';
  if exists(select from public.home_vessel_roster()) then raise exception 'home access revoked but roster still visible'; end if;
  execute 'reset role';

  -- The cache must stop matching immediately when the catalogue changes.
  update public.vessels set mmsi = '228001001' where id = empty_ship;
  execute 'set local role service_role';
  if exists (select from public.fleet_ais_targets('roster-test'))
      or public.fleet_ais_store('roster-test', jsonb_build_array(observation ||
        jsonb_build_object('observed_at', statement_timestamp()))) <> 0 then
    raise exception 'ambiguous radio identity accepted';
  end if;
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '81830000-0000-4000-8000-000000000003', true);
  execute 'set local role authenticated';
  if exists (select from public.sea_operation_vessel_positions_with_ais(array[main_ship,empty_ship]) where ais_mmsi is not null)
    then raise exception 'duplicate MMSI still visible'; end if;
  execute 'reset role';
  update public.vessels set mmsi = case when id = main_ship then '002280010' else '22800100X' end
    where id in (main_ship,empty_ship);
  execute 'set local role service_role';
  if exists (select from public.fleet_ais_targets('roster-test')) then raise exception 'invalid polling MMSI'; end if;
  execute 'reset role';
  execute 'set local role authenticated';
  if exists (select from public.sea_operation_vessel_positions_with_ais(array[main_ship,empty_ship]) where ais_mmsi is not null)
    then raise exception 'invalid MMSI still visible'; end if;
  execute 'reset role';
  update public.vessels set mmsi = case when id = main_ship then '228001004' else '228001002' end
    where id in (main_ship,empty_ship);
  update sea_operation_private.ais_positions set observed_at = statement_timestamp() + interval '1 second' where vessel_id = empty_ship;
  execute 'set local role authenticated';
  if (select array_agg(ais_mmsi order by vessel_id) from public.sea_operation_vessel_positions_with_ais(array[main_ship, empty_ship])
        where ais_latitude is null and ais_longitude is null and ais_observed_at is null and ais_provider is null)
          is distinct from array['228001004','228001002'] then
    raise exception 'active radio missing, old identity or future report leaked';
  end if;
  execute 'reset role';
  -- The new radio can have an older last fix than the retired radio. A
  -- formerly tolerated future timestamp cannot block valid incoming data.
  execute 'set local role service_role';
  if public.fleet_ais_store('roster-test', jsonb_build_array(
    observation || '{"mmsi":"228001004","provider":"kpler","observed_at":"2000-01-01T00:00:00Z"}'::jsonb,
    observation || '{"mmsi":"228001002","observed_at":"2020-03-26T14:00:00Z"}'::jsonb)) <> 2 then
    raise exception 'valid historical observation rejected';
  end if;
  execute 'reset role';
  execute 'set local role authenticated';
  select * into strict fix from public.sea_operation_vessel_positions_with_ais(array[main_ship]);
  if fix.ais_provider is distinct from 'kpler' or fix.ais_mmsi is distinct from '228001004'
      or fix.ais_observed_at is distinct from timestamptz '2000-01-01 00:00:00+00'
      or fix.version <> 3 or fix.latitude is not null then
    raise exception 'historical AIS did not survive or changed the manual position';
  end if;
  execute 'reset role';
  update sea_operation_private.ais_positions set observed_at = timestamptz '1970-01-01 00:00:00+00' where vessel_id = empty_ship;
  execute 'set local role authenticated';
  select * into strict fix from public.sea_operation_vessel_positions_with_ais(array[empty_ship]);
  if fix.ais_observed_at is not null or fix.ais_latitude is not null then raise exception 'placeholder date exposed'; end if;
  execute 'reset role';
  delete from sea_operation_private.ais_positions where vessel_id = empty_ship;
  execute 'set local role authenticated';
  select * into strict fix from public.sea_operation_vessel_positions_with_ais(array[empty_ship]);
  if fix.ais_mmsi is distinct from '228001002' or fix.ais_observed_at is not null
      or fix.ais_latitude is not null or fix.ais_longitude is not null or fix.ais_provider is not null then
    raise exception 'the current MMSI must be visible even before the first observation';
  end if;
  old_digest := gps_digest;
  gps_digest := encode(sha256(convert_to(public.fleet_gps_pair(main_ship, false), 'UTF8')), 'hex');
  select * into strict fix from public.sea_operation_vessel_positions_with_gps(array[main_ship]);
  if fix.gps_paired is distinct from true or fix.gps_observed_at is not null then
    raise exception 'GPS replacement retained previous sample';
  end if;
  execute 'reset role';
  execute 'set local role service_role';
  if public.fleet_gps_store(old_digest, 48, 1, statement_timestamp())
      or not public.fleet_gps_store(gps_digest, 48, 1, statement_timestamp()) then
    raise exception 'GPS replacement failed';
  end if;
  execute 'reset role';
  update public.vessels set mmsi = null where id = empty_ship;
  execute 'set local role authenticated';
  if public.fleet_gps_pair(main_ship, true) is not null then raise exception 'revocation returned a code'; end if;
  select * into strict fix from public.sea_operation_vessel_positions_with_gps(array[main_ship]);
  if fix.gps_paired is distinct from false or fix.gps_observed_at is not null then raise exception 'revoked GPS visible'; end if;
  old_digest := gps_digest;
  gps_digest := encode(sha256(convert_to(public.fleet_gps_pair(empty_ship, false), 'UTF8')), 'hex');
  execute 'reset role';
  execute 'set local role service_role';
  if public.fleet_gps_store(old_digest, 48, 1, statement_timestamp())
      or not public.fleet_gps_store(gps_digest, 50, 1, statement_timestamp()) then
    raise exception 'revoked GPS accepted or GPS with no MMSI rejected';
  end if;
  execute 'reset role';
  execute 'set local role authenticated';
  select * into strict fix from public.sea_operation_vessel_positions_with_gps(array[empty_ship]);
  if fix.gps_latitude is distinct from 50::double precision or fix.ais_mmsi is not null then
    raise exception 'GPS requires a radio';
  end if;
  execute 'reset role';
  update public.vessels set active = false where id = empty_ship;
  if exists (select from sea_operation_private.vessel_gps where vessel_id in (main_ship,empty_ship)) then
    raise exception 'withdrawn vessel GPS retained';
  end if;
end $$;
rollback;
