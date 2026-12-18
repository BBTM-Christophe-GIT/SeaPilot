-- Exercise both registers and both generations with actual database accounts.
begin;
do $test$
declare
  c bigint;
  vessel bigint;
  crew_id bigint;
  uid uuid;
  role_name text;
  admin_id uuid := gen_random_uuid();
  today date := (now() at time zone 'Europe/Paris')::date;
  equipment bigint;
  register_kind text;
  spec jsonb;
  inspection bigint;
  invalid text;
begin
  select id into strict c from public.companies where code = 'bbtm';
  insert into public.vessels(company_id,name,acronym,active,asset_kind)
    values (c,'MBL TEST VESSEL','MBL',true,'vessel') returning id into vessel;

  assert not has_function_privilege('anon','public.replace_lifting_item(bigint,integer,date,jsonb,numeric)','EXECUTE');
  assert not has_table_privilege('authenticated','public.lifting_inventory','UPDATE');
  for uid,role_name in select * from (values (admin_id,'admin'), (gen_random_uuid(),'capitaine'), (gen_random_uuid(),'marin')) f(id,role_key)
  loop
    insert into auth.users(id,email) values(uid,'mbl-'||role_name||'@example.invalid');
    insert into public.profiles(id,email,display_name,active_company_id)
      values(uid,'mbl-'||role_name||'@example.invalid','MBL '||role_name,c);
    insert into public.company_memberships(company_id,user_id,active) values(c,uid,true)
      on conflict(company_id,user_id) do update set active=true;
    insert into public.user_roles(user_id,company_id,role_key) values(uid,c,role_name);
    if uid <> admin_id then
      insert into public.people(company_id,user_id,first_name,last_name,function_label,sailor_number,active)
        values(c,uid,'MBL',role_name,role_name,'MBL-'||role_name,true) returning id into crew_id;
      insert into public.planning_assignments(company_id,vessel_id,crew_person_id,starts_on,ends_on,assignment_role,confirmation_status)
        values(c,vessel,crew_id,today-1,today+1,case when role_name='marin' then 'Matelot' else 'Capitaine' end,'confirmed');
      execute 'set local role authenticated';
      perform set_config('request.jwt.claim.sub',uid::text,true);
      spec := '{"material_type":"Manille","description":"MBL onboard","mbl_tonnes":19}';
      equipment := public.save_lifting_item(vessel,'lifting',spec);
      assert (select mbl_tonnes=19 and swl_tonnes is null from public.lifting_inventory where id=equipment);
      if role_name = 'capitaine' then
        perform public.save_lifting_item(vessel,'lifting',spec,equipment);
        perform public.replace_lifting_item(equipment,1,today,'[]',8);
        assert (select service_version=2 and mbl_tonnes=8 from public.lifting_inventory where id=equipment);
      else
        begin
          perform public.save_lifting_item(vessel,'lifting',spec,equipment);
          raise exception 'Marin edit accepted';
        exception when insufficient_privilege then null;
        end;
        begin
          perform public.replace_lifting_item(equipment,1,today,'[]',8);
          raise exception 'Marin replacement accepted';
        exception when insufficient_privilege then null;
        end;
      end if;
      execute 'reset role';
      perform set_config('request.jwt.claim.sub','',true);
    end if;
  end loop;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  foreach register_kind in array array['lifting','towing']
  loop
    spec := case when register_kind = 'lifting'
      then '{"material_type":"Manille","description":"MBL lifting","swl_tonnes":5}'::jsonb
      else '{"material_type":"Remorque","towing_type":"towing_wire","description":"MBL towing","swl_tonnes":5}'::jsonb end;
    equipment := public.save_lifting_item(vessel,register_kind,spec);
    assert (select mbl_tonnes is null from public.lifting_inventory where id=equipment), 'Never infer MBL from SWL';
    perform public.save_lifting_item(vessel,register_kind,spec||'{"mbl_tonnes":22.35}',equipment);
    perform public.save_lifting_item(vessel,register_kind,spec,equipment);
    assert (select mbl_tonnes=22.35 and swl_tonnes=5 from public.lifting_inventory where id=equipment), 'Older clients keep MBL';
    inspection := public.start_lifting_inspection(vessel,register_kind,today,(today + interval '1 year')::date);
    perform public.save_lifting_item(vessel,register_kind,spec||'{"mbl_tonnes":null}',equipment);
    assert (select mbl_tonnes is null from public.lifting_inventory where id=equipment);
    assert (select (item_snapshot->>'mbl_tonnes')::numeric=22.35 from public.lifting_inspection_entries
      where item_id=equipment and inspection_id=inspection), 'Do not change the inspection snapshot';

    foreach invalid in array array['0','-1','NaN','Infinity']
    loop
      begin
        perform public.save_lifting_item(vessel,register_kind,spec||jsonb_build_object('mbl_tonnes',invalid),equipment);
        raise exception 'Invalid MBL accepted';
      exception when check_violation then null;
      end;
    end loop;
    perform public.replace_lifting_item(equipment,1,today,'[]',24.5);
    assert (select mbl_tonnes=24.5 and service_version=2 from public.lifting_inventory where id=equipment);
    begin
      perform public.save_lifting_item(vessel,register_kind,spec||'{"mbl_tonnes":22.35,"service_version":1}',equipment);
      raise exception 'Stale item edit accepted';
    exception when raise_exception then assert sqlerrm like 'Ce matériel a déjà%',sqlerrm;
    end;
    perform public.replace_lifting_item(equipment,2,today);
    assert (select mbl_tonnes is null and service_version=3
      and (replacement_history->-1->>'previous_mbl_tonnes')::numeric=24.5 from public.lifting_inventory where id=equipment),
      'Do not copy the MBL of the previous equipment';
  end loop;
end
$test$;
rollback;
