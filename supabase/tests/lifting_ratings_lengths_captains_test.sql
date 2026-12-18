-- Real accounts with single, company-bound roles and confirmed assignments.
begin;
do $test$
declare
  c bigint;
  other_company bigint;
  source_id bigint;
  destination bigint;
  foreign_ship bigint;
  read_only_ship bigint;
  unsupported bigint;
  actor uuid;
  captain uuid := gen_random_uuid();
  sailor uuid := gen_random_uuid();
  role_name text;
  person bigint;
  today date := (current_timestamp at time zone 'Europe/Paris')::date;
  equipment bigint;
  withdrawn bigint;
  readonly_equipment bigint;
  section text;
  spec jsonb;
  invalid jsonb;
  path text;
  stamp timestamptz;
  other_id bigint;
begin
  select id into strict c from public.companies where code = 'bbtm';
  insert into public.companies(code,name) values('lifting-674','Other') returning id into other_company;
  insert into public.vessels(company_id,name,acronym,active,asset_kind)
    values (c,'RATINGS SOURCE','LRS',true,'vessel') returning id into source_id;
  insert into public.vessels(company_id,name,acronym,active,asset_kind)
    values (c,'RATINGS DESTINATION','LRD',true,'vessel') returning id into destination;
  insert into public.vessels(company_id,name,acronym,active,asset_kind)
    values (c,'RATINGS READ ONLY','LRR',true,'vessel') returning id into read_only_ship;
  insert into public.vessels(company_id,name,acronym,active,asset_kind)
    values (c,'RATINGS QUAY','LRQ',true,'quay') returning id into unsupported;
  insert into public.vessels(company_id,name,acronym,active,asset_kind)
    values (other_company,'RATINGS OTHER','LRO',true,'vessel') returning id into foreign_ship;
  insert into public.lifting_inventory(company_id,vessel_id,kind,reference,material_type,description)
    values(c,read_only_ship,'lifting','17','Manilles','Preparation') returning id into readonly_equipment;
  assert not has_table_privilege('authenticated','public.lifting_inventory','UPDATE');
  assert not has_function_privilege('anon','public.lifting_can_manage_items(bigint)','execute');
  assert not has_function_privilege('anon','public.lifting_transfer_destinations(bigint)','execute');
  assert not has_function_privilege('anon','private.lifting_transfer_destinations(bigint)','execute');
  assert not has_function_privilege('anon','public.replace_lifting_item(bigint,integer,date,jsonb,numeric,numeric,numeric,numeric,numeric)','execute');

  for actor,role_name in select * from (values (captain,'capitaine'), (sailor,'marin')) f(id,role_key)
  loop
    insert into auth.users(id,email) values(actor,actor||'@example.invalid');
    insert into public.profiles(id,email,display_name,active_company_id)
      values(actor,actor||'@example.invalid','Lifting '||role_name,c);
    insert into public.company_memberships(company_id,user_id,active) values(c,actor,true)
      on conflict(company_id,user_id) do update set active=true;
    insert into public.user_roles(user_id,company_id,role_key) values(actor,c,role_name);
    insert into public.people(company_id,user_id,first_name,last_name,function_label,sailor_number,active)
      values(c,actor,'Lifting',role_name,role_name,'RATING-'||role_name,true) returning id into person;
    insert into public.planning_assignments(company_id,vessel_id,crew_person_id,starts_on,ends_on,assignment_role,confirmation_status)
      values(c,source_id,person,today-1,today+1,role_name,'confirmed'),
        (c,read_only_ship,person,today+4,today+7,role_name,'confirmed');
  end loop;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',captain::text,true);
  assert public.lifting_can_manage_items(source_id);
  assert exists(select 1 from public.lifting_transfer_destinations(source_id) where id=destination and company_id=c);
  assert not exists(select 1 from public.lifting_transfer_destinations(source_id) where id in (source_id,foreign_ship,unsupported));
  assert not exists(select 1 from public.lifting_available_vessels() where id=destination);
  assert exists(select 1 from public.lifting_inventory where id=readonly_equipment);
  foreach other_id in array array[read_only_ship,destination,foreign_ship,unsupported] loop
    assert not public.lifting_can_manage_items(other_id);
    assert not exists(select 1 from public.lifting_transfer_destinations(other_id));
  end loop;
  begin
    perform public.save_lifting_item(read_only_ship,'lifting','{"material_type":"Manille","description":"No edit"}',readonly_equipment);
    raise exception 'Grace period authorized edit';
  exception when insufficient_privilege then null; end;
  begin
    perform public.replace_lifting_item(readonly_equipment,1,today,'[]',null,null,null,11,6);
    raise exception 'Grace period authorized replacement';
  exception when insufficient_privilege then null; end;
  begin
    perform public.transfer_lifting_item(readonly_equipment,read_only_ship,destination,current_timestamp);
    raise exception 'Grace period authorized transfer';
  exception when insufficient_privilege then null; end;
  assert not public.lifting_certificate_path_upload(c||'/'||read_only_ship||'/'||readonly_equipment||'/2/'||gen_random_uuid()||'.pdf');

  foreach section in array array['lifting','towing'] loop
    spec := jsonb_build_object('material_type',case when section='lifting' then 'Manilles' else 'Remorque' end,
      'towing_type','towing_wire','description','Tow inventory','swl_tonnes',3.5);
    equipment := public.save_lifting_item(source_id,section,spec);
    assert (select length_m is null and mbl_factor=5 and mbl_tonnes is null from public.lifting_inventory where id=equipment);
    perform public.save_lifting_item(source_id,section,spec||'{"length_m":13.5,"mbl_factor":4.5,"mbl_tonnes":20}',equipment);
    perform public.save_lifting_item(source_id,section,spec,equipment);
    assert (select length_m=13.5 and mbl_factor=4.5 and mbl_tonnes=20 from public.lifting_inventory where id=equipment);
    perform public.save_lifting_item(source_id,section,spec||'{"length_m":null,"mbl_factor":null,"mbl_tonnes":null}',equipment);
    assert (select length_m is null and mbl_factor=5 and mbl_tonnes is null from public.lifting_inventory where id=equipment);
    perform public.save_lifting_item(source_id,section,spec||'{"length_m":25,"mbl_factor":6}',equipment);
    for invalid in select value from jsonb_array_elements('[
      {"length_m":0},{"length_m":-1},{"length_m":"NaN"},{"length_m":100001},
      {"mbl_factor":0.9},{"mbl_factor":"Infinity"},{"mbl_factor":"NaN"}]')
    loop
      begin
        perform public.save_lifting_item(source_id,section,spec||invalid,equipment);
        raise exception 'Invalid data accepted %', invalid;
      exception when check_violation then null; end;
    end loop;
    path := c||'/'||source_id||'/'||equipment||'/2/'||gen_random_uuid()||'.pdf';
    perform set_config('request.jwt.claim.sub',sailor::text,true);
    assert not public.lifting_can_manage_items(source_id);
    assert not exists(select 1 from public.lifting_transfer_destinations(source_id));
    assert not public.lifting_certificate_path_upload(path);
    begin
      perform public.replace_lifting_item(equipment,1,today,'[]',12,null,null,12.5,4);
      raise exception 'Marin replaced equipment';
    exception when insufficient_privilege then null; end;

    perform set_config('request.jwt.claim.sub',captain::text,true);
    assert public.lifting_certificate_path_upload(path);
    insert into storage.objects(bucket_id,name,metadata) values('lifting-certificates',path,'{"mimetype":"application/pdf","size":100}');
    begin
      perform public.replace_lifting_item(equipment,1,today,'[]',12,null,null,-1,4);
      raise exception 'Invalid replacement accepted';
    exception when check_violation then null; end;
    perform public.replace_lifting_item(equipment,1,today,jsonb_build_array(jsonb_build_object(
      'storage_path',path,'file_name','Replacement.pdf','mime_type','application/pdf','file_size',100)),12,null,null,12.5,4);
    assert (select length_m=12.5 and mbl_factor=4 and mbl_tonnes=12 and service_version=2
      and (replacement_history->0->>'previous_length_m')::numeric=25
      and (replacement_history->0->>'previous_mbl_factor')::numeric=6 from public.lifting_inventory where id=equipment);
    assert exists(select 1 from public.lifting_item_certificates where item_id=equipment and service_version=2 and storage_path=path);

    withdrawn := public.save_lifting_item(source_id,section,spec||'{"length_m":3,"mbl_factor":4}');
    perform public.replace_lifting_item(withdrawn,1,today,'[]',15);
    assert (select length_m is null and mbl_factor=5 and mbl_tonnes=15 from public.lifting_inventory where id=withdrawn);
    perform public.set_lifting_item_active(withdrawn,false);
    begin
      perform public.set_lifting_item_active(withdrawn,true);
      raise exception 'Captain restored withdrawn item';
    exception when insufficient_privilege then null; end;
    begin
      perform public.save_lifting_item(source_id,section,spec,withdrawn);
      raise exception 'Captain edited withdrawn item';
    exception when insufficient_privilege then null; end;

    select updated_at into stamp from public.lifting_inventory where id=equipment;
    assert public.transfer_lifting_item(equipment,source_id,destination,stamp)=equipment;
    assert not exists(select 1 from public.lifting_inventory where id=equipment), 'Transfer did not release visibility';
    assert not public.lifting_certificate_path_access(path);
    begin
      perform public.transfer_lifting_item(equipment,destination,source_id,current_timestamp);
      raise exception 'Captain reclaimed from unauthorized destination';
    exception when insufficient_privilege then null; end;
    execute 'reset role';
    assert (select vessel_id=destination and mbl_factor=4 and length_m=12.5 and mbl_tonnes=12
      from public.lifting_inventory where id=equipment);
    execute 'set local role authenticated';
  end loop;

  execute 'reset role';
  update public.planning_assignments set confirmation_status='provisional' where vessel_id=source_id;
  execute 'set local role authenticated';
  assert not public.lifting_can_manage_items(source_id);
  assert not exists(select 1 from public.lifting_transfer_destinations(source_id));
end;
$test$;
rollback;
