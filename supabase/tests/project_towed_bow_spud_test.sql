begin;
do $test$
declare
  company bigint;
  foreign_company bigint;
  foreign_asset bigint;
  asset bigint;
  legacy bigint;
  actor uuid;
  profile_role text;
  row_data record;
  rpc record;
begin
  assert (select relrowsecurity from pg_class where oid = 'public.project_towed_assets'::regclass);
  assert not has_table_privilege('authenticated','public.project_towed_assets','SELECT,INSERT,UPDATE,DELETE');
  assert not has_table_privilege('anon','public.project_towed_assets','SELECT,INSERT,UPDATE,DELETE');
  for rpc in
    select p.oid, n.nspname, p.prosecdef, p.pronargdefaults
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('private','public') and p.proname in ('projects_towed_assets','projects_save_towed_asset')
  loop
    assert rpc.nspname <> 'public' or not rpc.prosecdef;
    assert rpc.pronargdefaults = 0;
    assert has_function_privilege('authenticated',rpc.oid,'execute');
    assert not has_function_privilege('anon',rpc.oid,'execute');
  end loop;

  insert into public.companies(code, name) values ('bow-fixture','Bow test') returning id into company;
  insert into public.companies(code, name) values ('bow-other','Other') returning id into foreign_company;
  insert into public.project_towed_assets(company_id, name) values (foreign_company,'Foreign') returning id into foreign_asset;

  foreach profile_role in array array['admin','direction','armement','capitaine','marin'] loop
    perform set_config('request.jwt.claim.sub','',true);
    perform set_config('request.jwt.claims','{}',true);
    actor := gen_random_uuid();
    insert into auth.users(id,email) values (actor,actor::text || '@example.invalid');
    insert into public.profiles(id,email,display_name,active_company_id)
      values (actor,actor::text || '@example.invalid','Bow ' || profile_role,company);
    insert into public.company_memberships(company_id,user_id,active)
      values (company,actor,true) on conflict (company_id,user_id) do update set active = true;
    insert into public.user_roles(user_id,company_id,role_key) values (actor,company,profile_role);
    perform set_config('request.jwt.claim.sub',actor::text,true);
    perform set_config('request.jwt.claims',json_build_object('sub',actor,'role','authenticated')::text,true);
    execute 'set local role authenticated';

    if profile_role in ('admin','direction') then
      assert not exists (select 1 from public.projects_towed_assets() where id = foreign_asset);
      legacy := public.projects_save_towed_asset(null, 'Old ' || profile_role, 'Barge', 22, 7, 1, 120,
        'fr', null, null, null, null, null, null, null);
      select * into strict row_data from public.projects_towed_assets() where id = legacy;
      assert row_data.has_bow is null and row_data.has_spud is null;
      assert row_data.length_overall_m = 22 and row_data.flag = 'FR';

      asset := public.projects_save_towed_asset(
        target_towed_asset_id => null, target_name => 'Ponton ' || profile_role, target_asset_type => 'Ponton',
        target_length_overall_m => 43.25, target_breadth_overall_m => 12, target_max_draft_m => 2,
        target_light_displacement_t => 1100, target_flag => 'fr', target_classification_society => 'Fixture',
        target_registration_number => 'AA', target_owner_name => 'Owner', target_hull_machinery_insurer => 'A',
        target_liability_insurer => 'B', target_photo_url => null, target_photo_storage_path => null,
        target_has_bow => false, target_has_spud => true
      );
      select * into strict row_data from public.projects_towed_assets() where id = asset;
      assert row_data.has_bow is false and row_data.has_spud is true;
      assert row_data.owner_name = 'Owner' and row_data.length_overall_m = 43.25;
      begin
        perform public.projects_save_towed_asset(null,' PONTON ' || profile_role,'Tug',10,3,1,25,
          null,null,null,null,null,null,null,null,true,false);
        raise exception 'Duplicate name silently overwritten';
      exception when unique_violation then null;
      end;
      -- A client using the old signature must never erase the two flags.
      perform public.projects_save_towed_asset(asset,'Renamed ' || profile_role,'Ponton',44,12,2,1100,
        null,null,null,null,null,null,null,null);
      select * into strict row_data from public.projects_towed_assets() where id = asset;
      assert row_data.has_bow is false and row_data.has_spud is true and row_data.length_overall_m = 44;
      perform public.projects_save_towed_asset(asset,'Renamed ' || profile_role,'Ponton',44,12,2,1100,
        null,null,null,null,null,null,null,null,true,null);
      select * into strict row_data from public.projects_towed_assets() where id = asset;
      assert row_data.has_bow is true and row_data.has_spud is null;
      perform public.projects_save_towed_asset(asset,'Renamed ' || profile_role,'Ponton',44,12,2,1100,
        null,null,null,null,null,null,null,null,null,false);
      select * into strict row_data from public.projects_towed_assets() where id = asset;
      assert row_data.has_bow is null and row_data.has_spud is false;
      begin
        perform public.projects_save_towed_asset(foreign_asset,'Foreign changed','Ponton',44,12,2,1100,
          null,null,null,null,null,null,null,null,true,true);
        raise exception 'Unexpected cross-company write';
      exception when no_data_found then null;
      end;
      begin
        perform public.projects_save_towed_asset(asset,'Invalid','Ponton',-1,12,2,1100,
          null,null,null,null,null,null,null,null,true,true);
        raise exception 'Invalid dimension accepted';
      exception when invalid_parameter_value then null;
      end;
      begin
        perform public.projects_save_towed_asset(asset,'Invalid','Ponton',44,12,2,1100,
          null,null,null,null,null,null,null,'towed-assets/0/x.png',true,true);
        raise exception 'Invalid storage key accepted';
      exception when invalid_parameter_value then null;
      end;
    else
      begin
        perform public.projects_towed_assets();
        raise exception 'Unexpected read for %', profile_role;
      exception when insufficient_privilege then null;
      end;
      begin
        perform public.projects_save_towed_asset(asset,'Forbidden','Ponton',44,12,2,1100,
          null,null,null,null,null,null,null,null,true,true);
        raise exception 'Unexpected write for %', profile_role;
      exception when insufficient_privilege then null;
      end;
      begin
        perform public.projects_save_towed_asset(asset,'Forbidden','Ponton',44,12,2,1100,
          null,null,null,null,null,null,null,null);
        raise exception 'Unexpected legacy write for %', profile_role;
      exception when insufficient_privilege then null;
      end;
    end if;
    execute 'reset role';
  end loop;
  assert (select name = 'Foreign' and has_bow is null and has_spud is null
    from public.project_towed_assets where id = foreign_asset);
end;
$test$;
rollback;
