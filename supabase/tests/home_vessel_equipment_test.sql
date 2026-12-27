begin;
do $test$
declare
  company bigint;
  vessel bigint;
  future_ship bigint;
  other_company bigint;
  other_ship bigint;
  captain uuid := gen_random_uuid();
  sailor uuid := gen_random_uuid();
  officer uuid := gen_random_uuid();
  actor uuid;
  role_name text;
  person bigint;
  today date := (current_timestamp at time zone 'Europe/Paris')::date;
  winch text := 'Treuil de pont bâbord';
  gear_id text := gen_random_uuid()::text;
  item bigint;
  bad_item bigint;
  foreign_item bigint;
  pdf text := encode(convert_to('%PDF-1.7%','utf8'),'base64');
  document uuid;
  data jsonb;
  invalid text;
begin
  select id into strict company from public.companies where code = 'bbtm';
  insert into public.vessels(company_id,name,acronym,active,asset_kind)
    values(company,'GOURY','HEQ',true,'vessel') returning id into vessel;
  insert into public.vessels(company_id,name,acronym,active,asset_kind)
    values(company,'HOME FUTURE','HFU',true,'vessel') returning id into future_ship;
  insert into public.companies(code,name) values('home-sfi-other','Other tenant') returning id into other_company;
  insert into public.vessels(company_id,name,acronym,active,asset_kind)
    values(other_company,'HOME OTHER','HOT',true,'vessel') returning id into other_ship;
  insert into private.vessel_gear(company_id,vessel_id,form,updated_by)
    values(company,vessel,jsonb_build_object('entries',jsonb_build_array(
      jsonb_build_object('id',gear_id,'kind','winch','model','T1','manualPath','private.pdf'))),officer);
  insert into public.lifting_inventory(company_id,vessel_id,kind,reference,material_type,description)
    values(company,vessel,'towing','1','Remorque','Ligne') returning id into item;
  insert into public.lifting_inventory(company_id,vessel_id,kind,reference,material_type,description)
    values(company,vessel,'lifting','2','Manilles','Manille') returning id into bad_item;
  insert into public.lifting_inventory(company_id,vessel_id,kind,reference,material_type,description)
    values(company,future_ship,'towing','3','Remorque','Autre navire') returning id into foreign_item;
  for actor,role_name in select * from (values (captain,'capitaine'),(sailor,'marin'),(officer,'armement')) f(id,role_key) loop
    insert into auth.users(id,email) values(actor,actor||'@example.invalid');
    insert into public.profiles(id,email,display_name,active_company_id)
      values(actor,actor||'@example.invalid','Equipment '||role_name,company);
    insert into public.company_memberships(company_id,user_id,active) values(company,actor,true)
      on conflict (company_id,user_id) do update set active=true;
    insert into public.user_roles(user_id,company_id,role_key) values(actor,company,role_name);
    if actor <> officer then
      insert into public.people(company_id,user_id,first_name,last_name,function_label,sailor_number,active)
        values(company,actor,'Equipment',role_name,role_name,'EQUIP-'||role_name,true) returning id into person;
      insert into public.planning_assignments(company_id,vessel_id,crew_person_id,starts_on,ends_on,assignment_role,confirmation_status)
        values(company,vessel,person,today-1,today+1,role_name,'confirmed'),
          (company,future_ship,person,today+7,today+9,role_name,'confirmed');
    end if;
  end loop;
  assert not has_table_privilege('authenticated','private.home_equipment_files','select');
  assert not has_table_privilege('authenticated','private.home_winch_positions','insert');
  assert not has_table_privilege('authenticated','private.home_equipment_sfi','select,insert,update,delete');
  assert not has_function_privilege('anon','public.home_set_equipment_sfi(bigint,text,text,text)','execute');
  assert not has_function_privilege('anon','private.home_set_equipment_sfi(bigint,text,text,text)','execute');
  assert not has_function_privilege('anon','public.home_vessel_equipment(bigint,text)','execute');
  assert not has_function_privilege('anon','private.home_read_equipment_file(bigint,text,uuid)','execute');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',sailor::text,true);
  data := public.home_vessel_equipment(vessel,'winch');
  assert (data->>'canAssign')::boolean = false;
  assert jsonb_array_length(data->'lines') = 1 and (data#>>'{lines,0,id}')::bigint = item;
  assert data#>>'{gear,0,id}' = gear_id and data#>>'{gear,0,manualPath}' is null;
  begin
    perform public.home_place_line(vessel,winch,null,item,1,1);
    raise exception 'Marin changed placement';
  exception when insufficient_privilege then null; end;
  begin
    perform public.home_vessel_equipment(future_ship,'machinery');
    raise exception 'Preparation window allowed equipment access';
  exception when insufficient_privilege then null; end;
  begin
    perform public.home_set_equipment_sfi(future_ship,'Pompe','701',null);
    raise exception 'Future assignment allowed a sailor to set SFI';
  exception when insufficient_privilege then null; end;
  begin
    perform public.home_add_equipment_file(vessel,'machinery','Pompe','Photo','pompe.png',pdf);
    raise exception 'False image accepted';
  exception when invalid_parameter_value then null; end;
  document := public.home_add_equipment_file(vessel,'machinery','Pompe','Plan','pompe.pdf',pdf);
  data := public.home_vessel_equipment(vessel,'machinery');
  assert data#>>'{documents,0,id}' = document::text and data#>>'{documents,0,category}' = 'Plan';
  assert not (data#>'{documents,0}' ? 'content') and data->'lines' = '[]'::jsonb;
  assert data->'sfi' = '[]'::jsonb;
  foreach invalid in array array[null,'','  ',E'Pompe\n1',repeat('x',181)] loop
    begin
      perform public.home_set_equipment_sfi(vessel,invalid,'701',null);
      raise exception 'Invalid equipment key accepted: %',invalid;
    exception when invalid_parameter_value then null; end;
  end loop;
  foreach invalid in array array['','7','7011','70.001','701.01','701.001.001.001','701x001','abc',' 701',E'701\n'] loop
    begin
      perform public.home_set_equipment_sfi(vessel,'Pompe',invalid,null);
      raise exception 'Invalid SFI accepted: %',invalid;
    exception when invalid_parameter_value then null; end;
  end loop;
  begin
    perform public.home_set_equipment_sfi(vessel,'Pompe','701','');
    raise exception 'Invalid expected SFI accepted';
  exception when invalid_parameter_value then null; end;
  assert public.home_set_equipment_sfi(vessel,'Pompe','70',null);
  assert public.home_set_equipment_sfi(vessel,'Pompe','701','70');
  assert not (public.home_vessel_equipment(vessel,'winch') ? 'sfi');
  perform set_config('request.jwt.claim.sub',captain::text,true);
  data := public.home_vessel_equipment(vessel,'machinery');
  assert data->'sfi' = '[{"equipment":"Pompe","code":"701"}]'::jsonb;
  assert data#>>'{documents,0,equipment}' = data#>>'{sfi,0,equipment}';
  begin
    perform public.home_set_equipment_sfi(future_ship,'Pompe','701',null);
    raise exception 'Future assignment allowed a captain to set SFI';
  exception when insufficient_privilege then null; end;
  begin
    perform public.home_set_equipment_sfi(vessel,'Pompe','702',null);
    raise exception 'Overwrote a concurrent first SFI save';
  exception when serialization_failure then null; end;
  begin
    perform public.home_set_equipment_sfi(vessel,'Pompe',null,null);
    raise exception 'Ignored a concurrent first SFI save on reset';
  exception when serialization_failure then null; end;
  assert public.home_set_equipment_sfi(vessel,'Pompe','701.001','701');
  begin
    perform public.home_set_equipment_sfi(vessel,'Pompe','702','701');
    raise exception 'Stale SFI update succeeded';
  exception when serialization_failure then null; end;
  begin
    perform public.home_set_equipment_sfi(vessel,'Pompe',null,'701');
    raise exception 'Stale SFI reset succeeded';
  exception when serialization_failure then null; end;
  assert public.home_read_equipment_file(vessel,'machinery',document) = pdf;
  assert public.home_read_equipment_file(vessel,'winch',document) is null;
  begin
    perform public.home_read_equipment_file(future_ship,'machinery',document);
    raise exception 'Captain read a different vessel';
  exception when insufficient_privilege then null; end;
  begin
    perform public.home_place_line(vessel,winch,null,foreign_item,1,1);
    raise exception 'Placed a line from another vessel';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.home_place_line(vessel,winch,null,bad_item,1,1);
    raise exception 'Placed a lifting accessory';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.home_place_line(vessel,gen_random_uuid()::text,null,item,1,1);
    raise exception 'Placed on unknown gear';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.home_place_line(vessel,'Treuil de brêlage bâbord',null,item,1,1);
    raise exception 'Placed on a winch belonging to another plan';
  exception when invalid_parameter_value then null; end;
  assert public.home_place_line(vessel,winch,null,item,1,1);
  begin
    perform public.home_place_line(vessel,gear_id,null,item,1,1);
    raise exception 'Placed one line twice';
  exception when sqlstate 'PT409' then null; end;
  begin
    perform public.home_place_line(vessel,winch,null,null,null,null);
    raise exception 'Overwrote a concurrent placement';
  exception when sqlstate 'PT409' then null; end;
  perform set_config('request.jwt.claim.sub',officer::text,true);
  begin
    perform public.home_set_equipment_sfi(other_ship,'Pompe','702',null);
    raise exception 'Armement set an SFI in another company';
  exception when insufficient_privilege then null; end;
  begin
    perform public.home_vessel_equipment(other_ship,'machinery');
    raise exception 'Armement read equipment in another company';
  exception when insufficient_privilege then null; end;
  assert public.home_vessel_equipment(future_ship,'machinery')->'sfi' = '[]'::jsonb;
  assert public.home_set_equipment_sfi(future_ship,'Pompe','999.001.002',null);
  assert public.home_set_equipment_sfi(vessel,'Moteur bâbord','601',null);
  assert public.home_set_equipment_sfi(vessel,'Pompe',null,'701.001');
  assert public.home_set_equipment_sfi(vessel,'Pompe',null,null);
  begin
    perform public.home_set_equipment_sfi(vessel,'Pompe','702','701.001');
    raise exception 'Stale SFI update recreated a deleted override';
  exception when serialization_failure then null; end;
  assert public.home_vessel_equipment(future_ship,'machinery')->'sfi' = '[{"equipment":"Pompe","code":"999.001.002"}]'::jsonb;
  assert public.home_vessel_equipment(vessel,'machinery')->'sfi' = '[{"equipment":"Moteur bâbord","code":"601"}]'::jsonb;
  assert public.home_read_equipment_file(future_ship,'machinery',document) is null;
  assert public.home_vessel_equipment(vessel,'winch')#>>'{lines,0,winch}' = winch;
  assert public.home_place_line(vessel,winch,item,null,null,null);
  assert public.home_place_line(vessel,gear_id,null,item,1,1);
  execute 'reset role';
  update public.lifting_inventory set active=false where id=item;
  assert not exists(select 1 from private.home_winch_positions where item_id=item);
  update public.role_module_permissions set is_visible=false where role_key='marin' and module_key='fleet';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',sailor::text,true);
  begin
    perform public.home_set_equipment_sfi(vessel,'Pompe','701',null);
    raise exception 'Removed fleet module still allowed SFI changes';
  exception when insufficient_privilege then null; end;
  begin
    perform public.home_read_equipment_file(vessel,'machinery',document);
    raise exception 'Removed module still allowed file access';
  exception when insufficient_privilege then null; end;
end;
$test$;
rollback;
