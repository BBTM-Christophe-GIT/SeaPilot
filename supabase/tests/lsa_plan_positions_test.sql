begin;
select no_plan();
select ok(not has_table_privilege('authenticated','public.lsa_items','UPDATE'), 'No direct item updates');
select ok(not has_function_privilege('anon','public.save_lsa_plan_position(bigint,bigint,timestamptz,text,jsonb)','EXECUTE'), 'Anonymous users cannot place markers');
select ok(not has_function_privilege('anon','private.save_lsa_plan_position(bigint,bigint,timestamptz,text,jsonb)','EXECUTE'), 'No private anonymous path');

do $$
declare
  company bigint; other_company bigint; vessel bigint; other_vessel bigint;
  actor uuid; person bigint; role_name text; item bigint; other_item bigint;
  revision timestamptz; prev timestamptz; saved jsonb; before_data jsonb;
  pin jsonb := '{"deck":"main","part":"Pont principal","x":0.44,"y":0.36,"height":3.9}';
  bad jsonb;
begin
  insert into public.companies(code,name) values('lsa-3d-'||gen_random_uuid(),'LSA placement fixture') returning id into company;
  insert into public.companies(code,name) values('lsa-3d-'||gen_random_uuid(),'Other LSA fixture') returning id into other_company;
  insert into public.vessels(company_id,name,acronym,active,asset_kind) values(company,'LE ROZEL','L3D',true,'vessel') returning id into vessel;
  insert into public.vessels(company_id,name,acronym,active,asset_kind) values(other_company,'GOURY','X3D',true,'vessel') returning id into other_vessel;
  insert into public.lsa_items(company_id,vessel_id,vessel_name,title,category_key)
    values(company,vessel,'LE ROZEL','Extincteurs','07-4-gmdss') returning id,updated_at into item,revision;
  insert into public.lsa_items(company_id,vessel_id,vessel_name,title,category_key)
    values(other_company,other_vessel,'GOURY','EPIRB','07-4-gmdss') returning id into other_item;
  select to_jsonb(i)-array['updated_at','plan_positions'] into before_data from public.lsa_items i where i.id=item;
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
    if not exists (select 1 from public.lsa_items i where id=item and plan_positions=jsonb_build_object('ext-0',pin)
        and to_jsonb(i)-array['updated_at','plan_positions']=before_data) then
      raise exception 'Missing or altered inventory item for %',role_name;
    end if;
    execute 'reset role';
  end loop;
end $$;
select pass('Only the company administrator moves and resets markers, preserving inventory, sibling positions and real read permissions');
select * from finish();
rollback;
