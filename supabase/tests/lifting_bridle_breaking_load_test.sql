-- The manufacturer's combined load is independent from axial MBL and SWL.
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
  towing_spec jsonb := '{"material_type":"Remorque","towing_type":"towing_wire","description":"No junction"}';
  spec jsonb;
  inspection bigint;
  invalid jsonb;
begin
  select id into strict c from public.companies where code = 'bbtm';
  insert into public.vessels(company_id,name,acronym,active,asset_kind)
    values (c,'BRIDLE MBL FIXTURE','BML',true,'vessel') returning id into vessel;

  assert not has_function_privilege('anon','public.replace_lifting_item(bigint,integer,date,jsonb,numeric,numeric,numeric)','EXECUTE');
  assert not has_function_privilege('anon','private.replace_lifting_item(bigint,integer,date,jsonb,numeric,numeric,numeric)','EXECUTE');
  assert not has_function_privilege('anon','private.save_lifting_item(bigint,text,jsonb,bigint)','EXECUTE');
  assert not has_table_privilege('authenticated','public.lifting_inventory','UPDATE');
  for uid,role_name in select * from (values (admin_id,'admin'), (gen_random_uuid(),'capitaine'), (gen_random_uuid(),'marin')) f(id,role_key)
  loop
    insert into auth.users(id,email) values(uid,'bridle-mbl-'||role_name||'@example.invalid');
    insert into public.profiles(id,email,display_name,active_company_id)
      values(uid,'bridle-mbl-'||role_name||'@example.invalid','MBL '||role_name,c);
    insert into public.company_memberships(company_id,user_id,active) values(c,uid,true)
      on conflict(company_id,user_id) do update set active=true;
    insert into public.user_roles(user_id,company_id,role_key) values(uid,c,role_name);
    if uid <> admin_id then
      insert into public.people(company_id,user_id,first_name,last_name,function_label,sailor_number,active)
        values(c,uid,'MBL',role_name,role_name,'BRIDLE-'||role_name,true) returning id into crew_id;
      insert into public.planning_assignments(company_id,vessel_id,crew_person_id,starts_on,ends_on,assignment_role,confirmation_status)
        values(c,vessel,crew_id,today-1,today+1,case when role_name='marin' then 'Matelot' else 'Capitaine' end,'confirmed');
      execute 'set local role authenticated';
      perform set_config('request.jwt.claim.sub',uid::text,true);
      spec := '{"material_type":"Manille","description":"MBL onboard","bridle_mbl_tonnes":19}';
      equipment := public.save_lifting_item(vessel,'lifting',spec);
      assert (select bridle_mbl_tonnes=19 and bridle_mbl_angle_deg is null and mbl_tonnes is null from public.lifting_inventory where id=equipment);
      if role_name = 'capitaine' then
        perform public.save_lifting_item(vessel,'lifting',spec,equipment);
        perform public.replace_lifting_item(equipment,1,today,'[]',8,7,60);
        assert (select service_version=2 and mbl_tonnes=8 from public.lifting_inventory where id=equipment);
      else
        begin
          perform public.save_lifting_item(vessel,'lifting',spec,equipment);
          raise exception 'Marin edit accepted';
        exception when insufficient_privilege then null;
        end;
        begin
          perform public.replace_lifting_item(equipment,1,today,'[]',8,7,60);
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
  spec := '{"material_type":"Manille","description":"Two legs","swl_tonnes":5,"mbl_tonnes":25}';
  equipment := public.save_lifting_item(vessel, 'lifting', spec);
  assert (select bridle_mbl_tonnes is null and bridle_mbl_angle_deg is null from public.lifting_inventory where id = equipment),
    'No inferred two-leg rating';

  perform public.save_lifting_item(vessel, 'lifting', spec || '{"bridle_mbl_tonnes":19.75,"bridle_mbl_angle_deg":65.5}', equipment);
  perform public.save_lifting_item(vessel, 'lifting', spec, equipment);
  assert (select bridle_mbl_tonnes = 19.75 and bridle_mbl_angle_deg = 65.5 and swl_tonnes = 5 and mbl_tonnes = 25
    from public.lifting_inventory where id = equipment), 'Older clients keep both fields';
  inspection := public.start_lifting_inspection(vessel, 'lifting', today, (today + interval '1 year')::date);
  perform public.save_lifting_item(vessel, 'lifting', spec || '{"bridle_mbl_tonnes":null}', equipment);
  assert (select bridle_mbl_tonnes is null and bridle_mbl_angle_deg is null from public.lifting_inventory where id = equipment);
  assert (select (item_snapshot->>'bridle_mbl_tonnes')::numeric = 19.75
    and (item_snapshot->>'bridle_mbl_angle_deg')::numeric = 65.5 from public.lifting_inspection_entries
    where item_id = equipment and inspection_id = inspection), 'Do not change the inspection snapshot';

  for invalid in select value from jsonb_array_elements('[
    {"bridle_mbl_tonnes":0},{"bridle_mbl_tonnes":-1},{"bridle_mbl_tonnes":"NaN"},{"bridle_mbl_tonnes":"Infinity"},
    {"bridle_mbl_angle_deg":60},{"bridle_mbl_tonnes":10,"bridle_mbl_angle_deg":0},
    {"bridle_mbl_tonnes":10,"bridle_mbl_angle_deg":180},{"bridle_mbl_tonnes":10,"bridle_mbl_angle_deg":"NaN"}
  ]') loop
    begin
      perform public.save_lifting_item(vessel, 'lifting', spec || invalid, equipment);
      raise exception 'Invalid two-leg rating accepted %', invalid;
    exception when check_violation then null;
    end;
  end loop;
  begin
    perform public.save_lifting_item(vessel, 'towing', towing_spec || '{"bridle_mbl_tonnes":10}');
    raise exception 'Two-leg rating accepted in the towing register';
  exception when check_violation then null;
  end;

  perform public.save_lifting_item(vessel, 'lifting', spec || '{"bridle_mbl_tonnes":18,"bridle_mbl_angle_deg":60}', equipment);
  begin
    perform public.replace_lifting_item(equipment, 1, today, '[]', 21, null, 55);
    raise exception 'Invalid two-leg replacement accepted';
  exception when check_violation then null;
  end;
  perform public.replace_lifting_item(equipment, 1, today, '[]', 21, 17.5, 50);
  assert (select service_version = 2 and mbl_tonnes = 21 and bridle_mbl_tonnes = 17.5 and bridle_mbl_angle_deg = 50
    and (replacement_history->-1->>'previous_bridle_mbl_tonnes')::numeric = 18
    and (replacement_history->-1->>'previous_bridle_mbl_angle_deg')::numeric = 60
    from public.lifting_inventory where id = equipment), 'Keep the old rating in replacement history';
  begin
    perform public.replace_lifting_item(equipment, 1, today, '[]', 20, 15, 50);
    raise exception 'Stale two-leg replacement accepted';
  exception when raise_exception then assert sqlerrm like 'Ce matériel a déjà%', sqlerrm;
  end;

  perform public.replace_lifting_item(equipment, 2, today, '[]', 23);
  assert (select service_version = 3 and mbl_tonnes = 23 and bridle_mbl_tonnes is null and bridle_mbl_angle_deg is null
    from public.lifting_inventory where id = equipment), 'No inherited two-leg rating on five-argument replacement';
  perform public.save_lifting_item(vessel, 'lifting', spec || '{"bridle_mbl_tonnes":16,"bridle_mbl_angle_deg":90}', equipment);
  perform public.replace_lifting_item(equipment, 3, today, '[]');
  assert (select service_version = 4 and mbl_tonnes is null and bridle_mbl_tonnes is null and bridle_mbl_angle_deg is null
    from public.lifting_inventory where id = equipment), 'No inherited ratings on four-argument replacement';

  perform public.save_lifting_item(vessel, 'lifting', spec || '{"bridle_mbl_tonnes":18,"bridle_mbl_angle_deg":55}', equipment);
  perform public.save_lifting_item(vessel, 'towing', towing_spec, equipment);
  assert (select kind = 'towing' and bridle_mbl_tonnes is null and bridle_mbl_angle_deg is null
    from public.lifting_inventory where id = equipment), 'Moving to towing clears the lifting-only fields';
end
$test$;
rollback;
