begin;
do $tracking$
declare
  c bigint;
  foreign_c bigint;
  vessel bigint;
  unassigned bigint;
  foreign_vessel bigint;
  lot bigint;
  sibling bigint;
  archived bigint;
  other_lot bigint;
  internal_lot bigint;
  person bigint;
  actor record;
  captain constant uuid := 'b7300000-0000-4000-8000-000000000001';
  sailor constant uuid := 'b7300000-0000-4000-8000-000000000002';
  manager constant uuid := 'b7300000-0000-4000-8000-000000000003';
  batch constant uuid := 'b7300000-0000-4000-8000-000000000004';
  today date := (current_timestamp at time zone 'Europe/Paris')::date;
  path text;
  snapshot jsonb;
  lines jsonb;
  invalid jsonb;
  order_id bigint;
  response jsonb;
  first_count constant jsonb := '{"designation":"Furosémide","medical_section":"medicines",
    "medical_dotation":"B restreinte","stock_quantity":0,"initialize_stock_quantity":true}';
begin
  assert not has_function_privilege('anon', 'public.pharmacy_tracking(bigint)', 'execute')
    and not has_function_privilege('anon', 'public.record_pharmacy_order(bigint,uuid,date,jsonb)', 'execute')
    and not has_function_privilege('anon', 'public.receive_pharmacy_order(bigint,bigint)', 'execute')
    and not has_function_privilege('anon', 'public.set_pharmacy_assignment(bigint,bigint,text,boolean,integer)', 'execute');
  assert not has_table_privilege('authenticated', 'pharmacy_private.order_lines', 'SELECT')
    and not has_table_privilege('authenticated', 'pharmacy_private.order_batches', 'INSERT')
    and not has_table_privilege('authenticated', 'pharmacy_private.stock_assignment_history', 'UPDATE')
    and not has_table_privilege('authenticated', 'pharmacy_private.stock_assignments', 'SELECT')
    and not has_table_privilege('authenticated', 'pharmacy_private.orderable_stock', 'SELECT');
  assert (select count(*) = 3 and bool_and(relrowsecurity) from pg_class where oid in (
    'pharmacy_private.order_lines'::regclass, 'pharmacy_private.order_batches'::regclass,
    'pharmacy_private.stock_assignment_history'::regclass));

  insert into public.companies(code, name) values ('tracking-test', 'Company fixture') returning id into c;
  insert into public.companies(code, name) values ('tracking-test-other', 'Other company') returning id into foreign_c;
  insert into public.vessels(company_id, name, asset_kind, medical_dotation, medical_emergency_bag)
    values (c, 'TRACKING', 'vessel', 'Dotation B restreinte', true) returning id into vessel;
  insert into public.vessels(company_id, name, asset_kind, medical_dotation)
    values (c, 'TRACKING UNASSIGNED', 'vessel', 'B restreinte') returning id into unassigned;
  insert into public.vessels(company_id, name, asset_kind)
    values (foreign_c, 'TRACKING OTHER', 'vessel') returning id into foreign_vessel;
  insert into public.pharmacy_inventory(company_id, vessel_id, designation, medical_dotation, medical_section, stock_quantity)
    values (c, vessel, 'Ancien nom', 'B restreinte', 'medicines', 12) returning id into lot;
  insert into public.pharmacy_inventory(company_id, vessel_id, designation, medical_dotation, medical_section, stock_quantity)
    values (c, vessel, 'Autre lot', 'B restreinte', 'medicines', 2) returning id into sibling;
  insert into public.pharmacy_inventory(company_id, vessel_id, designation, medical_dotation, medical_section, active)
    values (c, vessel, 'Lot archivé', 'B restreinte', 'medicines', false) returning id into archived;
  insert into public.pharmacy_inventory(company_id, vessel_id, designation, medical_dotation, medical_section)
    values (c, unassigned, 'Ancien nom', 'B restreinte', 'medicines') returning id into other_lot;
  insert into public.pharmacy_inventory(company_id, vessel_id, designation, medical_dotation, medical_section, stock_quantity)
    values (c, vessel, 'Atropine', 'B restreinte', 'medicines', 8) returning id into internal_lot;
  select to_jsonb(i) into snapshot from public.pharmacy_inventory i where i.id = lot;
  for actor in select * from (values (captain,'capitaine'), (sailor,'marin'), (manager,'armement')) fixture(id, role_key)
  loop
    insert into auth.users(id, email) values(actor.id, 'tracking-' || actor.role_key || '@example.invalid');
    insert into public.profiles(id, email, display_name, active_company_id)
      values(actor.id, 'tracking-' || actor.role_key || '@example.invalid', 'Compte ' || actor.role_key, c);
    insert into public.user_roles(company_id, user_id, role_key) values(c, actor.id, actor.role_key);
    insert into public.people(company_id, user_id, first_name, last_name, function_label)
      values(c, actor.id, 'Camille', upper(actor.role_key), 'Fonction RH') returning id into person;
    if actor.id <> manager then
      insert into public.planning_assignments(company_id, vessel_id, crew_person_id, starts_on, ends_on, assignment_role, status_label, confirmation_status)
        values(c, vessel, person, today - 1, today + 1, 'Capitaine', 'En Mer', 'confirmed');
    end if;
    if actor.id = captain then
      path := c || '/' || person || '/tracking.png';
      insert into storage.objects(bucket_id, name, owner_id, metadata)
        values('working-time-signatures', path, actor.id::text, '{"mimetype":"image/png","size":100}');
      insert into public.working_time_profile_signatures(company_id, person_id, version_number, storage_path, mime_type, file_size_bytes, sha256)
        values(c, person, 1, path, 'image/png', 100, repeat('a',64));
    end if;
  end loop;

  perform set_config('request.jwt.claim.sub', captain::text, true);
  execute 'set local role authenticated';
  assert public.pharmacy_tracking(vessel) = '{"assignments":[],"orders":[]}'::jsonb;
  begin
    perform public.pharmacy_tracking(unassigned);
    raise exception 'A captain read another vessel';
  exception when insufficient_privilege then null; end;
  begin
    perform public.set_pharmacy_assignment(vessel, other_lot, 'M004', false, 0);
    raise exception 'A captain linked a stock record on another vessel';
  exception when insufficient_privilege then null; end;
  begin
    perform public.set_pharmacy_assignment(vessel, archived, 'M004', false, 0);
    raise exception 'An archived lot was linked';
  exception when insufficient_privilege then null; end;
  begin
    perform public.set_pharmacy_assignment(vessel, lot, 'E001', false, 0);
    raise exception 'Medical stock was linked to equipment';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.set_pharmacy_assignment(vessel, lot, 'M075', false, 0);
    raise exception 'Code from a different dotation accepted';
  exception when invalid_parameter_value then null; end;
  perform public.set_pharmacy_assignment(vessel, lot, 'M004', false, 0);
  perform public.set_pharmacy_assignment(vessel, sibling, 'M004', false, 0);
  assert jsonb_array_length(public.pharmacy_tracking(vessel)->'assignments') = 2,
    'Two lots can map to the same official article';
  begin
    perform public.save_pharmacy_item(vessel, first_count);
    raise exception 'A new first count ignored a manual link';
  exception when serialization_failure then null; end;
  begin
    perform public.set_pharmacy_assignment(vessel, lot, null, true, 0);
    raise exception 'Outdated revision accepted';
  exception when serialization_failure then null; end;
  perform public.set_pharmacy_assignment(vessel, lot, null, true, 1);
  assert public.pharmacy_tracking(vessel)->'assignments' @> jsonb_build_array(
    jsonb_build_object('item_id', lot, 'catalog_code', null, 'revision', 2));
  perform public.set_pharmacy_assignment(vessel, lot, null, false, 2);
  assert jsonb_array_length(public.pharmacy_tracking(vessel)->'assignments') = 1;
  perform public.set_pharmacy_assignment(vessel, lot, 'M004', false, 0);
  assert public.pharmacy_tracking(vessel)->'assignments' @> jsonb_build_array(
    jsonb_build_object('item_id', lot, 'catalog_code', 'M004', 'revision', 4));
  assert (select to_jsonb(i) = snapshot from public.pharmacy_inventory i where i.id = lot),
    'No manual choice rewrites a source row';

  lines := jsonb_build_array(
    jsonb_build_object('dotation_key','dotation b restreinte','medical_section','medicines','designation','Furosémide',
      'item_id',lot,'catalog_code','M004','quantity',2,'unit','boîte','brand','A','strength','20 mg / 2 ml'),
    jsonb_build_object('dotation_key','dotation b restreinte','medical_section','medicines','designation','Furosémide',
      'catalog_code','M004','quantity',1,'unit','boîte','brand','B','strength','Autre présentation'),
    jsonb_build_object('dotation_key','sac medical d''urgence','medical_section','medicines','designation','Furosémide',
      'catalog_code','M004','quantity',1,'unit','boîte')
  );
  begin
    perform public.record_pharmacy_order(vessel, batch, today - 1, lines);
    raise exception 'A forged issuance date was accepted';
  exception when serialization_failure then null; end;
  foreach invalid in array array['{"quantity":0}'::jsonb, '{"quantity":1.5}', '{"quantity":-1}', '{"quantity":"1"}',
      '{"signer_name":"Faux nom"}', '{"catalog_code":"E001"}', '{"unit":""}', '{"designation":"Article inconnu"}',
      '{"dotation_key":"dotation b"}', jsonb_build_object('item_id', other_lot)]
  loop
    begin
      perform public.record_pharmacy_order(vessel, batch, today, jsonb_build_array(lines->1, (lines->0) || invalid));
      raise exception 'Malformed line accepted: %', invalid;
    exception when invalid_parameter_value or serialization_failure then null; end;
  end loop;
  assert public.pharmacy_tracking(vessel)->'orders' = '[]'::jsonb, 'Invalid lines roll back the entire batch';
  perform public.record_pharmacy_order(vessel, batch, today, lines);
  perform public.record_pharmacy_order(vessel, batch, today, lines);
  response := public.pharmacy_tracking(vessel);
  assert jsonb_array_length(response->'orders') = 3 and response#>>'{orders,0,signer_name}' = 'Camille CAPITAINE'
    and response#>>'{orders,0,signer_function}' = 'Capitaine' and response#>>'{orders,0,issued_on}' = today::text
    and (response#>>'{orders,0,issued_at}')::timestamptz = current_timestamp
    and response#>>'{orders,0,brand}' = 'A' and response#>>'{orders,1,brand}' = 'B'
    and response#>>'{orders,2,dotation_key}' = 'sac medical d''urgence'
    and not (response::text like '%signature%' or response::text like '%' || captain::text || '%'),
    'The signed batch is idempotent and only exposes useful order details';
  order_id := (response#>>'{orders,0,id}')::bigint;
  begin
    perform public.record_pharmacy_order(vessel, batch, today, lines - 1);
    raise exception 'Batch identifier reused for a different order';
  exception when serialization_failure then null; end;

  perform set_config('request.jwt.claim.sub', sailor::text, true);
  assert public.pharmacy_tracking(vessel) = response, 'Authorized sailor can see orders and assignments';
  begin
    perform public.receive_pharmacy_order(vessel, order_id);
    raise exception 'A sailor received a line';
  exception when insufficient_privilege then null; end;
  begin
    perform public.set_pharmacy_assignment(vessel, lot, null, true, 4);
    raise exception 'A sailor modified a link';
  exception when insufficient_privilege then null; end;
  begin
    perform public.record_pharmacy_order(vessel, gen_random_uuid(), today, lines);
    raise exception 'A sailor acting as captain issued a batch';
  exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claim.sub', manager::text, true);
  assert public.pharmacy_tracking(unassigned) = '{"assignments":[],"orders":[]}'::jsonb;
  begin
    perform public.pharmacy_tracking(foreign_vessel);
    raise exception 'Another company’s tracking was exposed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.receive_pharmacy_order(unassigned, order_id);
    raise exception 'A line from another vessel was received';
  exception when insufficient_privilege then null; end;
  begin
    perform public.record_pharmacy_order(vessel, gen_random_uuid(), today, lines);
    raise exception 'A manager issued a batch without a signature';
  exception when check_violation then
    assert sqlerrm like 'Ajoutez une signature%';
  end;
  perform public.receive_pharmacy_order(vessel, order_id);
  perform public.receive_pharmacy_order(vessel, order_id);
  perform set_config('request.jwt.claim.sub', captain::text, true);
  perform public.record_pharmacy_order(vessel, batch, today, lines);
  assert jsonb_array_length(public.pharmacy_tracking(vessel)->'orders') = 2,
    'Receiving one presentation and retrying an issue never reopens a received line';
  assert (select to_jsonb(i) = snapshot from public.pharmacy_inventory i where i.id = lot),
    'Receiving an order must never change onboard quantities';

  perform public.set_pharmacy_assignment(vessel, internal_lot, null, true, 0);
  assert public.save_pharmacy_item(vessel, first_count || '{"designation":"Atropine"}') <> internal_lot,
    'A confirmed internal item with an identical name does not prevent the first regulatory count';
  perform public.record_pharmacy_order(vessel, gen_random_uuid(), today, jsonb_build_array(
    jsonb_build_object('dotation_key','dotation b restreinte','medical_section','medicines','designation','Atropine',
      'item_id',internal_lot,'catalog_code',null,'quantity',2,'unit','boîte')
  ));
  perform public.save_pharmacy_item(vessel, '{"designation":"Autre libellé","medical_section":"medicines","stock_quantity":8}',
    internal_lot, 1);
  response := public.pharmacy_tracking(vessel);
  assert response->'orders' @> jsonb_build_array(jsonb_build_object(
    'item_id', internal_lot, 'designation', 'Atropine', 'catalog_code', null))
    and response->'assignments' @> jsonb_build_array(jsonb_build_object('item_id', internal_lot, 'catalog_code', null)),
    'Renaming an internal item preserves both its explicit decision and the original signed order';

  execute 'reset role';
  assert (select count(*) = 4 and bool_and(changed_by = captain)
    and array_agg(action order by revision) = array['reference','internal','automatic','reference']
    from pharmacy_private.stock_assignment_history where item_id = lot), 'History retains reversals and their actor';
  assert (select received_at is not null and received_by = manager and line->>'brand' = 'A'
    from pharmacy_private.order_lines where id = order_id), 'The original line and its receipt remain in the audit history';
end;
$tracking$;
rollback;
