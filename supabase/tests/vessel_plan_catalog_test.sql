begin;
-- The CI bootstrap lacks column privileges required by the historical
-- project-files policy on storage.objects. Keep this grant inside the fixture.
grant select(bucket_name,object_path,company_id) on public.project_billing_documents to authenticated;

do $test$
declare
  company bigint;
  other_company bigint;
  vessel bigint;
  future_ship bigint;
  other_ship bigint;
  admin_id uuid := gen_random_uuid();
  director uuid := gen_random_uuid();
  officer uuid := gen_random_uuid();
  captain uuid := gen_random_uuid();
  sailor uuid := gen_random_uuid();
  actor uuid;
  role_name text;
  person bigint;
  today date := (current_timestamp at time zone 'Europe/Paris')::date;
  plan_a text := 'pl_' || repeat('a',32);
  plan_b text := 'pl_' || repeat('b',64);
  plan_c text := 'pl_' || repeat('c',32);
  plan_d text := 'pl_' || repeat('d',32);
  files constant text := 'vessel-plan-files';
  pdf constant jsonb := '{"size":26214400,"mimetype":"application/pdf"}';
  path text;
  pending text;
  elsewhere text;
  uploaded text;
  bad_path text;
  bad_meta jsonb;
  gear_id text := gen_random_uuid()::text;
  item bigint;
  foreign_item bigint;
  schematic text;
  data jsonb;
  invalid record;
begin
  select id into strict company from public.companies where code = 'bbtm';
  insert into public.vessels(company_id,name,acronym,active,asset_kind,fuel_tank_capacities_liters)
    values(company,'GOURY','VPA',true,'vessel',array[1000]::numeric[]) returning id into vessel;
  insert into public.vessels(company_id,name,acronym,active,asset_kind)
    values(company,'PLANS FUTURE','VPB',true,'vessel') returning id into future_ship;
  insert into public.companies(code,name) values('plans-test-other','Other tenant') returning id into other_company;
  insert into public.vessels(company_id,name,acronym,active,asset_kind)
    values(other_company,'PLANS OTHER','VPC',true,'vessel') returning id into other_ship;
  insert into private.vessel_gear(company_id,vessel_id,form,updated_by)
    values(company,vessel,jsonb_build_object('entries',jsonb_build_array(
      jsonb_build_object('id',gear_id,'kind','crane','model','T1'))),officer);
  insert into public.lsa_items(company_id,vessel_id,title,category_key,issued_on,expires_on)
    values(company,vessel,'Test VHF','07-4-gmdss',today-1,today+1) returning id into item;
  insert into public.lsa_items(company_id,vessel_id,title,category_key,issued_on,expires_on)
    values(company,future_ship,'Autre VHF','07-4-gmdss',today-1,today+1) returning id into foreign_item;

  for actor,role_name in select * from (values (admin_id,'admin'),(director,'direction'),(officer,'armement'),
      (captain,'capitaine'),(sailor,'marin')) f(id,role_key) loop
    insert into auth.users(id,email) values(actor,actor||'@example.invalid');
    insert into public.profiles(id,email,display_name,active_company_id)
      values(actor,actor||'@example.invalid','Plans '||role_name,company);
    insert into public.company_memberships(company_id,user_id,active) values(company,actor,true)
      on conflict (company_id,user_id) do update set active=true;
    insert into public.user_roles(user_id,company_id,role_key) values(actor,company,role_name);
    if actor in (captain,sailor) then
      insert into public.people(company_id,user_id,first_name,last_name,function_label,sailor_number,active)
        values(company,actor,'Plans',role_name,role_name,'PLAN-'||role_name,true) returning id into person;
      insert into public.planning_assignments(company_id,vessel_id,crew_person_id,starts_on,ends_on,assignment_role,confirmation_status)
        values(company,vessel,person,today-1,today+1,role_name,'confirmed'),
          (company,future_ship,person,today+7,today+9,role_name,'confirmed');
    end if;
  end loop;

  -- Simulate a trusted SQL import, including a shared drawing on two ships.
  insert into private.vessel_plan_catalog(company_id,vessel_id,plan_key,title,category,drive_file_id,file_name,
    revision,technical_reference,size_bytes,source_url)
    values(company,vessel,plan_a,'A · Pompe','Machines','drive_test_A','pompe.pdf','B','P-01',35000,
        'https://example.sharepoint.com/sites/test/pompe.pdf'),
      (company,vessel,plan_b,'B · Circuit','Machines','drive_test_B','circuit.dwg',null,null,null,null),
      (company,future_ship,plan_a,'A · Pompe','Machines','drive_test_A','pompe.pdf',null,null,null,null),
      (company,future_ship,plan_c,'C · Autre','Machines','drive_test_C','autre.pdf',null,null,null,null),
      (other_company,other_ship,plan_a,'Autre société','Machines','drive_other_A','pompe.pdf',null,null,null,null);
  insert into private.vessel_plan_catalog(company_id,vessel_id,plan_key,title,category,drive_file_id,file_name,active)
    values(company,vessel,plan_d,'Inactif','Machines','drive_test_D','inactif.pdf',false);
  begin
    update private.vessel_plan_catalog set source_url = 'https://example.sharepoint.com.evil.invalid/test';
    raise exception 'Untrusted source URL accepted';
  exception when check_violation then null; end;
  begin
    update private.vessel_plan_catalog set drive_file_id = 'bad/../path';
    raise exception 'Invalid Drive ID accepted';
  exception when check_violation then null; end;
  begin
    insert into private.vessel_plan_assignments(company_id,vessel_id,plan_key,section,element_key,element_name)
      values(company,vessel,plan_c,'machinery','Pompe','Pompe');
    raise exception 'Cross-vessel plan FK missing';
  exception when foreign_key_violation then null; end;

  assert not has_table_privilege('authenticated','private.vessel_plan_catalog','select,insert,update,delete');
  assert not has_table_privilege('authenticated','private.vessel_plan_assignments','select,insert,update,delete');
  assert not has_table_privilege('authenticated','private.vessel_plan_schematics','select,insert,update,delete');
  assert not has_function_privilege('anon','public.list_vessel_plans(bigint)','execute');
  assert not has_function_privilege('anon','private.list_vessel_plans(bigint)','execute');
  assert not has_function_privilege('anon','public.set_vessel_plan_assignment(bigint,text,text,text,text,boolean)','execute');
  assert not has_function_privilege('anon','public.create_vessel_plan_schematic(bigint,text,text,text)','execute');
  assert not has_function_privilege('authenticated','private.lock_vessel_plan(bigint,text)','execute');
  assert not has_function_privilege('anon','public.add_vessel_plan(bigint,text,text,text,text)','execute');
  assert not has_function_privilege('anon','private.add_vessel_plan(bigint,text,text,text,text)','execute');
  assert exists(select 1 from storage.buckets where id = files and not public and file_size_limit = 26214400
    and allowed_mime_types = array['application/pdf','image/jpeg','image/png','image/webp']);
  path := vessel || '/' || gen_random_uuid() || '.pdf';
  pending := vessel || '/' || gen_random_uuid() || '.png';
  elsewhere := future_ship || '/' || gen_random_uuid() || '.webp';

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  data := public.list_vessel_plans(vessel);
  assert data->>'can_manage' = 'true' and jsonb_array_length(data->'plans') = 2;
  assert data->'assignments' = '[]'::jsonb and data->'schematics' = '[]'::jsonb;
  assert not (data#>'{plans,0}' ? 'storage_path');
  assert data#>>'{plans,0,plan_key}' = plan_a and data#>>'{plans,0,drive_file_id}' = 'drive_test_A'
    and data#>>'{plans,0,source_url}' = 'https://example.sharepoint.com/sites/test/pompe.pdf'
    and data#>>'{plans,0,revision}' = 'B' and data#>>'{plans,0,technical_reference}' = 'P-01'
    and data#>>'{plans,0,size_bytes}' = '35000' and data#>>'{plans,1,file_name}' = 'circuit.dwg';

  for invalid in select * from (values
      (plan_c,'machinery','Pompe'),(plan_d,'machinery','Pompe'),(plan_a,'bad','Pompe'),
      (plan_a,'part','Coursive'),(plan_a,'machinery',''),(plan_a,'machinery',repeat('x',257)),
      (plan_a,'machinery',E'Pompe\n1'),(plan_a,'machinery',gen_random_uuid()::text),
      (plan_a,'lsa',foreign_item::text),(plan_a,'winch','Treuil de brêlage bâbord'),
      (plan_a,'tank','main-99'),(plan_a,'schematic','sc_missing')) f(plan,section,element) loop
    begin
      perform public.set_vessel_plan_assignment(vessel,invalid.plan,invalid.section,invalid.element,'Pompe',true);
      raise exception 'Accepted invalid assignment %',invalid;
    exception when invalid_parameter_value then null; end;
  end loop;
  begin
    perform public.create_vessel_plan_schematic(vessel,plan_a,'Pompe','unsupported');
    raise exception 'Unknown schematic type accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.create_vessel_plan_schematic(vessel,plan_c,'Pompe','pump');
    raise exception 'Cross-vessel schematic accepted';
  exception when invalid_parameter_value then null; end;

  assert public.set_vessel_plan_assignment(vessel,plan_a,'machinery','Pompe','Pompe',true);
  assert public.set_vessel_plan_assignment(vessel,plan_a,'machinery','Pompe','Changed by retry',true);
  assert public.set_vessel_plan_assignment(vessel,plan_b,'machinery','Pompe','Pompe',true);
  assert public.set_vessel_plan_assignment(vessel,plan_a,'machinery',gear_id,'Grue',true);
  assert public.set_vessel_plan_assignment(vessel,plan_a,'part','3d-main/Coursive','Coursive',true);
  assert public.set_vessel_plan_assignment(vessel,plan_a,'winch','Treuil de pont bâbord','Treuil bâbord',true);
  assert public.set_vessel_plan_assignment(vessel,plan_a,'tank','main-1','Cuve',true);
  assert public.set_vessel_plan_assignment(vessel,plan_a,'lsa',item::text,'VHF',true);
  assert jsonb_array_length(public.list_vessel_plans(vessel)->'assignments') = 7;
  assert public.list_vessel_plans(future_ship)->'assignments' = '[]'::jsonb;

  perform set_config('request.jwt.claim.sub',officer::text,true);
  schematic := public.create_vessel_plan_schematic(vessel,plan_a,'Pompe incendie','pump');
  assert schematic like 'sc_%';
  assert public.set_vessel_plan_assignment(vessel,plan_b,'schematic',schematic,'Faux nom',true);
  data := public.list_vessel_plans(vessel);
  assert jsonb_array_length(data->'schematics') = 1 and data#>>'{schematics,0,element_key}' = schematic
    and data#>>'{schematics,0,schematic_type}' = 'pump' and data::text not like '%Faux nom%';
  begin
    perform public.set_vessel_plan_assignment(future_ship,plan_a,'schematic',schematic,'Pompe incendie',true);
    raise exception 'Cross-vessel schematic assignment';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.list_vessel_plans(other_ship);
    raise exception 'Read another tenant';
  exception when insufficient_privilege then null; end;
  begin
    perform public.set_vessel_plan_assignment(other_ship,plan_a,'machinery','Pompe','Pompe',true);
    raise exception 'Wrote to another tenant';
  exception when insufficient_privilege then null; end;

  foreach actor in array array[sailor,captain] loop
    perform set_config('request.jwt.claim.sub',actor::text,true);
    data := public.list_vessel_plans(vessel);
    assert data->>'can_manage' = 'false' and jsonb_array_length(data->'plans') = 2
      and data#>>'{plans,0,source_url}' is null and data#>>'{plans,0,drive_file_id}' = 'drive_test_A'
      and jsonb_array_length(data->'assignments') = 9;
    begin
      perform public.list_vessel_plans(future_ship);
      raise exception 'Future assignment allowed a read';
    exception when insufficient_privilege then null; end;
    begin
      perform public.set_vessel_plan_assignment(vessel,plan_a,'machinery','Pompe','Pompe',false);
      raise exception 'Crew removed a link';
    exception when insufficient_privilege then null; end;
    begin
      perform public.create_vessel_plan_schematic(vessel,plan_a,'Pompe','pump');
      raise exception 'Crew created a schematic';
    exception when insufficient_privilege then null; end;
  end loop;

  perform set_config('request.jwt.claim.sub',director::text,true);
  assert public.set_vessel_plan_assignment(vessel,plan_b,'schematic',schematic,'Pompe incendie',false);
  assert jsonb_array_length(public.list_vessel_plans(vessel)->'schematics') = 1;
  assert public.set_vessel_plan_assignment(vessel,plan_a,'schematic',schematic,'Pompe incendie',false);
  assert public.list_vessel_plans(vessel)->'schematics' = '[]'::jsonb;
  assert public.set_vessel_plan_assignment(vessel,plan_a,'machinery','Pompe','Pompe',false);
  assert public.set_vessel_plan_assignment(vessel,plan_a,'machinery','Pompe','Pompe',false);
  assert jsonb_array_length(public.list_vessel_plans(vessel)->'assignments') = 6;
  assert public.set_vessel_plan_assignment(vessel,plan_a,'machinery','Pompe','Pompe',true);
  execute 'reset role';
  assert (select count(*) = 2 from private.vessel_plan_assignments
    where vessel_id = vessel and plan_key = plan_a and element_key = 'Pompe');
  assert exists(select 1 from private.vessel_plan_assignments where vessel_id = vessel and plan_key = plan_a
    and element_name = 'Pompe' and assigned_by = admin_id and removed_by = director and removed_at >= assigned_at);
  assert exists(select 1 from private.vessel_plan_assignments where vessel_id = vessel and plan_key = plan_a
    and assigned_by = director and removed_at is null and element_key = 'Pompe');

  -- The Storage service sets the owner and metadata; even a known path
  -- must remain unusable until its owner completes registration.
  perform set_config('storage.allow_delete_query','true',true);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  foreach bad_path in array array[other_ship || '/' || gen_random_uuid() || '.pdf',
      vessel || '/../' || gen_random_uuid() || '.png',vessel || '/inventaire.pdf',
      vessel || '/' || gen_random_uuid() || '.html'] loop
    begin
      insert into storage.objects(bucket_id,name,owner_id,metadata) values(files,bad_path,admin_id::text,pdf);
      raise exception 'Accepted forbidden path %',bad_path;
    exception when insufficient_privilege then null; end;
  end loop;
  begin
    insert into storage.objects(bucket_id,name,owner_id,metadata) values(files,path,director::text,pdf);
    raise exception 'Accepted a different uploader';
  exception when insufficient_privilege then null; end;
  insert into storage.objects(bucket_id,name,owner_id,metadata) values(files,path,admin_id::text,pdf),
    (files,pending,admin_id::text,'{"size":200,"mimetype":"image/png"}');
  assert not exists(select 1 from storage.objects where bucket_id = files and name in (path,pending));
  for invalid in select * from (values
      (future_ship,path,'Plan.pdf','Plan','Pont'),(vessel,path,'Plan.jpg','Plan','Pont'),
      (vessel,path,'../Plan.pdf','Plan','Pont'),(vessel,path,'Plan.pdf','','Pont'),
      (vessel,path,'Plan.pdf','Plan',repeat('x',121)),
      (vessel,vessel || '/' || gen_random_uuid() || '.pdf','Plan.pdf','Plan','Pont')
    ) f(ship,location,filename,title,category) loop
    begin
      perform public.add_vessel_plan(invalid.ship,invalid.location,invalid.filename,invalid.title,invalid.category);
      raise exception 'Accepted invalid plan %',invalid;
    exception when invalid_parameter_value then null; end;
  end loop;
  foreach bad_meta in array array['{}','{"size":0,"mimetype":"application/pdf"}',
      '{"size":26214401,"mimetype":"application/pdf"}','{"size":20,"mimetype":"image/jpeg"}']::jsonb[] loop
    bad_path := vessel || '/' || gen_random_uuid() || '.pdf';
    insert into storage.objects(bucket_id,name,owner_id,metadata) values(files,bad_path,admin_id::text,bad_meta);
    begin
      perform public.add_vessel_plan(vessel,bad_path,'Plan.pdf','Plan','Pont');
      raise exception 'Accepted invalid file metadata %',bad_meta;
    exception when invalid_parameter_value then null; end;
  end loop;

  perform set_config('request.jwt.claim.sub',director::text,true);
  begin
    perform public.add_vessel_plan(vessel,path,'Plan.pdf','Plan','Pont');
    raise exception 'A manager registered someone else’s upload';
  exception when invalid_parameter_value then null; end;
  perform set_config('storage.operation','storage.object.delete_many',true);
  delete from storage.objects where bucket_id = files and name = pending;
  assert not found;
  perform set_config('storage.operation','',true);
  insert into storage.objects(bucket_id,name,owner_id,metadata)
    values(files,elsewhere,director::text,'{"size":200,"mimetype":"image/webp"}');
  assert public.add_vessel_plan(future_ship,elsewhere,'Autre.webp','Autre','Pont') like 'pl_%';

  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  uploaded := public.add_vessel_plan(vessel,path,'Vue du pont.PDF','Vue du pont','Pont');
  assert uploaded ~ '^pl_[0-9a-f]{32,64}$';
  assert public.add_vessel_plan(vessel,path,'Vue du pont.PDF','Nouvel essai','Pont') = uploaded;
  data := public.list_vessel_plans(vessel);
  assert jsonb_array_length(data->'plans') = 3 and data#>>'{plans,2,plan_key}' = uploaded
    and data#>>'{plans,2,storage_path}' = path and data#>>'{plans,2,drive_file_id}' is null
    and data#>>'{plans,2,title}' = 'Vue du pont' and data#>>'{plans,2,category}' = 'Pont'
    and data#>>'{plans,2,size_bytes}' = '26214400';
  update storage.objects set metadata = '{}' where bucket_id = files and name = path;
  assert not found;
  perform set_config('storage.operation','storage.object.delete_many',true);
  delete from storage.objects where bucket_id = files and name = path;
  assert not found;
  delete from storage.objects where bucket_id = files and name = pending;
  assert found;
  perform set_config('storage.operation','',true);

  perform set_config('request.jwt.claim.sub',officer::text,true);
  assert public.set_vessel_plan_assignment(vessel,uploaded,'machinery','Pompe','Pompe',true);
  schematic := public.create_vessel_plan_schematic(vessel,uploaded,'Pompe du pont','pump');
  assert public.list_vessel_plans(vessel)#>>'{schematics,0,element_key}' = schematic;
  insert into storage.objects(bucket_id,name,owner_id,metadata)
    values(files,pending,officer::text,'{"size":300,"mimetype":"image/png"}');
  foreach actor in array array[sailor,captain] loop
    perform set_config('request.jwt.claim.sub',actor::text,true);
    assert exists(select 1 from storage.objects where bucket_id = files and name = path);
    assert not exists(select 1 from storage.objects where bucket_id = files and name in (pending,elsewhere));
    assert public.list_vessel_plans(vessel)#>>'{plans,2,storage_path}' = path;
    begin
      insert into storage.objects(bucket_id,name,owner_id,metadata)
        values(files,vessel || '/' || gen_random_uuid() || '.pdf',actor::text,pdf);
      raise exception 'Crew uploaded a file';
    exception when insufficient_privilege then null; end;
    begin
      perform public.add_vessel_plan(vessel,pending,'Autre.png','Autre','Pont');
      raise exception 'Crew registered a plan';
    exception when insufficient_privilege then null; end;
  end loop;
  execute 'reset role';
  begin
    update private.vessel_plan_catalog set drive_file_id = 'drive_test_I' where storage_path = path;
    raise exception 'Plan accepted two sources';
  exception when check_violation then null; end;
  update private.vessel_plan_catalog set active = false where storage_path = path;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  assert not exists(select 1 from storage.objects where bucket_id = files and name = path);
  assert jsonb_array_length(public.list_vessel_plans(vessel)->'plans') = 2;
  begin
    perform public.add_vessel_plan(vessel,path,'Vue du pont.PDF','Plan','Pont');
    raise exception 'A retry reactivated a disabled plan';
  exception when invalid_parameter_value then null; end;
  perform set_config('request.jwt.claim.sub',officer::text,true);
  assert public.add_vessel_plan(vessel,pending,'Autre.png','Autre','Pont') like 'pl_%';
  execute 'reset role';

  update public.role_module_permissions set is_visible=false where role_key='marin' and module_key in ('lifting','lsa');
  update public.role_module_permissions set is_visible=false where role_key='capitaine' and module_key='fleet';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',sailor::text,true);
  assert jsonb_array_length(public.list_vessel_plans(vessel)->'assignments') = 5;
  perform set_config('request.jwt.claim.sub',captain::text,true);
  assert not exists(select 1 from storage.objects where bucket_id = files and name = pending);
  begin
    perform public.list_vessel_plans(vessel);
    raise exception 'Removed fleet module still allowed plan access';
  exception when insufficient_privilege then null; end;
end;
$test$;
rollback;
