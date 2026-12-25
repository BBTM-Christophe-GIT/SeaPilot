begin;
select no_plan();
select ok(not has_table_privilege('authenticated','public.lsa_plan_cabinets','INSERT,UPDATE,DELETE'), 'No direct cabinet writes');
select ok(not has_function_privilege('anon','public.save_lsa_cabinet_position(bigint,text,timestamptz,jsonb)','EXECUTE'), 'No anonymous cabinet placement');
select ok(not has_table_privilege('authenticated','public.lsa_items','UPDATE'), 'No direct item updates');
select ok(not has_function_privilege('anon','public.save_lsa_plan_position(bigint,bigint,timestamptz,text,jsonb)','EXECUTE'), 'Anonymous users cannot place markers');
select ok(not has_function_privilege('anon','private.save_lsa_plan_position(bigint,bigint,timestamptz,text,jsonb)','EXECUTE'), 'No private anonymous path');

do $$
declare
  company bigint; other_company bigint; vessel bigint; other_vessel bigint;
  cabinet_vessel bigint; cabinet_rev timestamptz; cabinet_result jsonb;
  actor uuid; person bigint; role_name text; item bigint; other_item bigint;
  revision timestamptz; prev timestamptz; saved jsonb; before_data jsonb;
  pin jsonb := '{"deck":"main","part":"Pont principal","x":0.44,"y":0.36,"height":3.9}';
  bad jsonb;
  ships text[] := array['KROKDUR','HIRONDELLE DE LA MANCHE','HOLENN EUSA','BBTM TENDER 1','BR71'];
  ship_ids bigint[]; item_ids bigint[]; revisions timestamptz[];
  i integer; ship_id bigint; item_id bigint; item_revision timestamptz;
begin
  insert into public.companies(code,name) values('lsa-3d-'||gen_random_uuid(),'LSA placement fixture') returning id into company;
  insert into public.companies(code,name) values('lsa-3d-'||gen_random_uuid(),'Other LSA fixture') returning id into other_company;
  insert into public.vessels(company_id,name,acronym,active,asset_kind) values(company,'LE ROZEL','L3D',true,'vessel') returning id into vessel;
  insert into public.vessels(company_id,name,acronym,active,asset_kind) values(company,'LANDEMER','LDR',true,'vessel') returning id into cabinet_vessel;
  insert into public.vessels(company_id,name,acronym,active,asset_kind) values(other_company,'GOURY','X3D',true,'vessel') returning id into other_vessel;
  insert into public.lsa_items(company_id,vessel_id,vessel_name,title,category_key)
    values(company,vessel,'LE ROZEL','Extincteurs','07-4-gmdss') returning id,updated_at into item,revision;
  insert into public.lsa_items(company_id,vessel_id,vessel_name,title,category_key)
    values(other_company,other_vessel,'GOURY','EPIRB','07-4-gmdss') returning id into other_item;
  select to_jsonb(inv)-array['updated_at','plan_positions'] into before_data from public.lsa_items inv where inv.id=item;
  for i in 1..cardinality(ships) loop
    insert into public.vessels(company_id,name,acronym,active,asset_kind)
      values(company,ships[i],'D3'||i,true,'vessel') returning id into ship_id;
    insert into public.lsa_items(company_id,vessel_id,vessel_name,title,category_key)
      values(company,ship_id,ships[i],'EPIRB','07-4-gmdss') returning id,updated_at into item_id,item_revision;
    ship_ids[i]:=ship_id;
    item_ids[i]:=item_id;
    revisions[i]:=item_revision;
  end loop;
  foreach role_name in array array['admin','direction','armement','capitaine','marin'] loop
    perform set_config('request.jwt.claim.sub','',true);
    perform set_config('request.jwt.claims','{}',true);
    actor:=gen_random_uuid();
    insert into auth.users(id,email) values(actor,actor::text||'@example.invalid');
    insert into public.profiles(id,email,display_name,active_company_id) values(actor,actor::text||'@example.invalid','LSA '||role_name,company);
    insert into public.company_memberships(company_id,user_id,active) values(company,actor,true) on conflict(company_id,user_id) do update set active=true;
    insert into public.user_roles(user_id,company_id,role_key) values(actor,company,role_name);
    if role_name in ('capitaine','marin') then
      insert into public.people(company_id,user_id,first_name,last_name,function_label,sailor_number,active)
        values(company,actor,'LSA',role_name,case when role_name='capitaine' then 'Capitaine' else 'Matelot' end,actor::text,true) returning id into person;
      insert into public.planning_assignments(company_id,vessel_id,crew_person_id,starts_on,ends_on,assignment_role,confirmation_status)
        values(company,vessel,person,current_date-1,current_date+1,case when role_name='capitaine' then 'Capitaine' else 'Matelot' end,'confirmed');
    end if;
    perform set_config('request.jwt.claim.sub',actor::text,true);
    perform set_config('request.jwt.claims',json_build_object('sub',actor,'role','authenticated')::text,true);
    execute 'set local role authenticated';
    if role_name='admin' then
      begin
        perform public.save_lsa_cabinet_position(vessel,'main',null,pin);
        raise exception 'Cabinet accepted on unrelated vessel';
      exception when insufficient_privilege then null; end;
      begin
        perform public.save_lsa_cabinet_position(cabinet_vessel,'top',null,pin);
        raise exception 'Invented cabinet accepted';
      exception when invalid_parameter_value then null; end;
      begin
        perform public.save_lsa_cabinet_position(cabinet_vessel,'main',null,pin||'{"deck":"hull"}');
        raise exception 'Invalid cabinet deck accepted';
      exception when invalid_parameter_value then null; end;
      begin
        perform public.save_lsa_cabinet_position(cabinet_vessel,'main',null,pin||'{"y":2}');
        raise exception 'Invalid cabinet position accepted';
      exception when invalid_parameter_value then null; end;
      cabinet_result:=public.save_lsa_cabinet_position(cabinet_vessel,'main',null,pin||'{"extra":42}');
      if cabinet_result->'placement' is distinct from pin then raise exception 'Unexpected cabinet result'; end if;
      cabinet_rev:=(cabinet_result->>'updated_at')::timestamptz;
      perform public.save_lsa_cabinet_position(cabinet_vessel,'below',null,pin||'{"deck":"below"}');
      begin
        perform public.save_lsa_cabinet_position(cabinet_vessel,'main',null,pin);
        raise exception 'Concurrent cabinet creation accepted';
      exception when serialization_failure then null; end;
      cabinet_result:=public.save_lsa_cabinet_position(cabinet_vessel,'main',cabinet_rev,null);
      if cabinet_result->'placement' is distinct from 'null'::jsonb then raise exception 'Reset failed'; end if;
      begin
        perform public.save_lsa_cabinet_position(cabinet_vessel,'main',cabinet_rev,pin);
        raise exception 'Stale cabinet revision accepted';
      exception when serialization_failure then null; end;
      if exists (select 1 from public.lsa_items where vessel_id=cabinet_vessel) then
        raise exception 'Unexpected certificate created';
      end if;
    else
      begin
        perform public.save_lsa_cabinet_position(cabinet_vessel,'below',null,pin);
        raise exception 'Cabinet write accepted for %',role_name;
      exception when insufficient_privilege then null; end;
    end if;
    if (exists (select 1 from public.lsa_plan_cabinets where vessel_id=cabinet_vessel and cabinet='below'
      and placement=pin||'{"deck":"below"}')) is distinct from (role_name in ('admin','direction','armement')) then
      raise exception 'Unexpected cabinet visibility for %',role_name;
    end if;
    for i in 1..cardinality(ships) loop
      ship_id:=ship_ids[i];
      if ships[i]='BR71' or role_name not in ('admin','direction') then
        if private.qhse_plan_keys(ship_id) is distinct from array[]::text[] then
          raise exception 'Unexpected QHSE plan available to % on %',role_name,ships[i];
        end if;
      elsif private.qhse_plan_keys(ship_id) is distinct from array['3d-main'] then
        raise exception 'Unexpected QHSE decks for % on %',role_name,ships[i];
      end if;
      if role_name <> 'admin' then
        begin
          perform public.save_lsa_plan_position(ship_id,item_ids[i],revisions[i],'item',pin);
          raise exception 'Non-admin write accepted for % on %',role_name,ships[i];
        exception when insufficient_privilege then null; end;
        continue;
      end if;
      if ships[i]='BR71' then
        begin
          perform public.save_lsa_plan_position(ship_id,item_ids[i],revisions[i],'item',pin);
          raise exception 'BR71 should remain without a 3D plan';
        exception when invalid_parameter_value then null; end;
        continue;
      end if;
      foreach bad in array array[pin||'{"deck":"bridge"}',pin||'{"deck":"below"}',pin||'{"height":30.01}',
                                  pin||'{"height":-5.01}',pin||'{"y":-0.01}',pin||'{"x":1.01}'] loop
        begin
          perform public.save_lsa_plan_position(ship_id,item_ids[i],revisions[i],'item',bad);
          raise exception 'Invalid marker accepted on %',ships[i];
        exception when invalid_parameter_value then null; end;
      end loop;
      saved:=public.save_lsa_plan_position(ship_id,item_ids[i],revisions[i],'item',pin);
      if saved->'plan_positions' is distinct from jsonb_build_object('item',pin) then
        raise exception 'Missing LSA placement on %',ships[i];
      end if;
      revisions[i]:=(saved->>'updated_at')::timestamptz;
      insert into public.qhse_events(vessel_id,kind,title,description,occurred_at,zone,plan_key,point_x,point_y,point_height)
        values(ship_id,'hazard','Avec plan','Essai',current_timestamp,'Pont','3d-main',.44,.36,3.9),
              (ship_id,'hazard','Manuel','Essai',current_timestamp,'Pont',null,null,null,null);
      insert into public.qhse_work_permits(vessel_id,title,permit_type,zone,starts_at,plan_key,point_x,point_y,point_height,exclusion_zones)
        values(ship_id,'Avec plan','point-chaud','Pont',current_timestamp,'3d-main',.44,.36,3.9,
               '[{"planKey":"3d-main","points":[{"x":0,"y":0},{"x":0.5,"y":0},{"x":0.25,"y":0.5}]}]'),
              (ship_id,'Manuel','point-chaud','Pont',current_timestamp,null,null,null,null,'[]');
      begin
        insert into public.qhse_events(vessel_id,kind,title,description,occurred_at,zone,plan_key,point_x,point_y,point_height)
          values(ship_id,'hazard','Hors plan','Essai',current_timestamp,'Pont','3d-below',.44,.36,3.9);
        raise exception 'Unexpected event deck on %',ships[i];
      exception when insufficient_privilege then null; end;
      begin
        insert into public.qhse_work_permits(vessel_id,title,permit_type,zone,starts_at,plan_key,point_x,point_y,point_height)
          values(ship_id,'Hors plan','point-chaud','Pont',current_timestamp,'3d-below',.44,.36,3.9);
        raise exception 'Unexpected work permit deck on %',ships[i];
      exception when check_violation then null; end;
    end loop;
    if role_name = 'admin' then
      foreach bad in array array[pin-'x',pin||'{"deck":"wh"}',pin||'{"x":2}',pin||'{"height":-300}',pin||'{"y":"0.1"}'] loop
        begin
          perform public.save_lsa_plan_position(vessel,item,revision,'item',bad);
          raise exception 'Invalid point accepted';
        exception when invalid_parameter_value then null; end;
      end loop;
      begin
        perform public.save_lsa_plan_position(other_vessel,other_item,revision,'item',pin);
        raise exception 'Another company accepted';
      exception when insufficient_privilege then null; end;
      prev:=revision;
      saved:=public.save_lsa_plan_position(vessel,item,revision,'ext-0',pin);
      revision:=(saved->>'updated_at')::timestamptz;
      begin
        perform public.save_lsa_plan_position(vessel,item,prev,'ext-0',null);
        raise exception 'Stale changes accepted';
      exception when serialization_failure then null; end;
      saved:=public.save_lsa_plan_position(vessel,item,revision,'ext-1',pin||'{"x":0.6}');
      saved:=public.save_lsa_plan_position(vessel,item,(saved->>'updated_at')::timestamptz,'ext-1',null);
      revision:=(saved->>'updated_at')::timestamptz;
    else
      begin
        perform public.save_lsa_plan_position(vessel,item,revision,'ext-0',pin||'{"x":0.4}');
        raise exception 'Non-admin write accepted for %',role_name;
      exception when insufficient_privilege then null; end;
      begin
        perform public.save_lsa_plan_position(vessel,item,revision,'ext-0',null);
        raise exception 'Non-admin reset accepted for %',role_name;
      exception when insufficient_privilege then null; end;
    end if;
    if not exists (select 1 from public.lsa_items inv where id=item and plan_positions=jsonb_build_object('ext-0',pin)
        and to_jsonb(inv)-array['updated_at','plan_positions']=before_data) then
      raise exception 'Missing or altered inventory item for %',role_name;
    end if;
    execute 'reset role';
  end loop;
end $$;
select pass('Only the company administrator moves and resets markers, preserving inventory, sibling positions and real read permissions');
select pass('Single-deck vessels accept main LSA pins and optional QHSE pins on 3d-main only, with no plan for BR71');
select pass('LANDEMER cabinet positions are private, independent, versioned and do not create inventory');
select * from finish();
rollback;
