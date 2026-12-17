begin;
do $test$
declare
  company bigint;
  foreign_company bigint;
  vessel bigint;
  another_vessel bigint;
  outside_vessel bigint;
  quay bigint;
  actor uuid;
  profile_role text;
  png bytea := decode('89504e470d0a1a0a', 'hex') || convert_to(repeat('fixture', 18), 'UTF8');
  jpg bytea := decode('ffd8ff', 'hex') || convert_to('fixture', 'UTF8');
  pdf bytea := convert_to('%PDF-1.6 test', 'UTF8');
  manual bytea := convert_to('%PDF-1.7 manual', 'UTF8');
  initial jsonb := '{"revision":0,"entries":[],"davit":""}'::jsonb;
  winch jsonb := jsonb_build_object('id', gen_random_uuid(), 'kind', 'winch', 'brand', 'Essai', 'model', 'A', 'swlTonnes', 4.5);
  crane jsonb := jsonb_build_object('id', gen_random_uuid(), 'kind', 'crane', 'brand', 'Essai', 'model', 'B', 'swlTonnes', null);
  original jsonb;
  attached jsonb;
  reordered jsonb;
  updated jsonb;
  invalid jsonb;
  target bigint;
begin
  assert not has_table_privilege('authenticated', 'private.vessel_gear_files', 'INSERT,UPDATE,DELETE,TRUNCATE');
  assert not has_table_privilege('authenticated', 'private.vessel_gear', 'INSERT,UPDATE,DELETE,TRUNCATE');
  assert not has_table_privilege('anon', 'private.vessel_gear_files', 'SELECT');
  assert not has_function_privilege('anon', 'public.save_vessel_gear(bigint,jsonb,jsonb)', 'EXECUTE');
  assert not has_function_privilege('anon', 'public.read_vessel_gear_file(bigint,text)', 'EXECUTE');
  assert not has_function_privilege('anon', 'public.get_vessel_gear(bigint)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'private.store_vessel_gear_file(bigint,bigint,jsonb,boolean)', 'EXECUTE');
  assert not has_function_privilege('anon', 'private.store_vessel_gear_file(bigint,bigint,jsonb,boolean)', 'EXECUTE');
  insert into public.companies(code, name) values ('gear-fixture', 'Gear test') returning id into company;
  insert into public.companies(code, name) values ('gear-other', 'Other') returning id into foreign_company;
  insert into public.vessels(company_id, name, acronym, active) values (company, 'SUROIT', 'G1', true) returning id into vessel;
  insert into public.vessels(company_id, name, acronym, active) values (company, 'LANDEMER', 'G2', true) returning id into another_vessel;
  insert into public.vessels(company_id, name, acronym, active) values (foreign_company, 'LANDEMER', 'G3', true) returning id into outside_vessel;
  insert into public.vessels(company_id, name, acronym, active, asset_kind) values (company, 'QUAI', 'G4', true, 'quay') returning id into quay;

  foreach profile_role in array array['admin', 'direction', 'armement', 'capitaine', 'marin'] loop
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '{}', true);
    actor := gen_random_uuid();
    insert into auth.users(id, email) values (actor, actor::text || '@example.invalid');
    insert into public.profiles(id, email, display_name, active_company_id)
      values (actor, actor::text || '@example.invalid', 'Fixture ' || profile_role, company);
    insert into public.company_memberships(company_id, user_id, active)
      values (company, actor, true) on conflict (company_id, user_id) do update set active = true;
    insert into public.user_roles(user_id, company_id, role_key) values (actor, company, profile_role);
    perform set_config('request.jwt.claim.sub', actor::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', actor, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    if profile_role = 'admin' then
      assert public.get_vessel_gear(vessel) = initial;
      original := public.save_vessel_gear(vessel,
        initial || jsonb_build_object('davit', 'Pivotant', 'entries', jsonb_build_array(
          winch, winch || jsonb_build_object('id', gen_random_uuid()), crane,
          winch || jsonb_build_object('id', gen_random_uuid(), 'kind', 'capstan'))),
        jsonb_build_object('profile', encode(png, 'base64'), 'plan', encode(jpg, 'base64'), 'loadChart', encode(pdf, 'base64')));
      assert original->>'revision' = '1';
      assert decode(public.read_vessel_gear_file(vessel, original->>'planPath'), 'base64') = jpg;
      assert decode(public.read_vessel_gear_file(vessel, original->>'loadChartPath'), 'base64') = pdf;
      begin
        perform public.save_vessel_gear(vessel, initial);
        raise exception 'Lost update allowed';
      exception when sqlstate 'PT409' then null;
      end;
      foreach target in array array[quay, outside_vessel] loop
        begin
          perform public.save_vessel_gear(target, initial);
          raise exception 'Write to inaccessible vessel allowed';
        exception when insufficient_privilege then null;
        end;
      end loop;
      foreach invalid in array array[
        jsonb_build_array(winch, winch),
        jsonb_build_array(crane, crane || jsonb_build_object('id', gen_random_uuid())),
        jsonb_build_array(winch || '{"swlTonnes":0}'), jsonb_build_array(winch - 'model')
      ] loop
        begin
          perform public.save_vessel_gear(vessel, original || jsonb_build_object('entries', invalid));
          raise exception 'Invalid gear accepted';
        exception when invalid_parameter_value then null;
        end;
      end loop;
      begin
        perform public.save_vessel_gear(another_vessel, initial || jsonb_build_object('profilePath', original->>'profilePath'));
        raise exception 'Cross-vessel file injection accepted';
      exception when invalid_parameter_value then null;
      end;
      begin
        perform public.save_vessel_gear(vessel,
          original || jsonb_build_object('entries', jsonb_build_array(crane || jsonb_build_object('id', gen_random_uuid()))));
        raise exception 'Reused former load chart for different crane';
      exception when invalid_parameter_value then null;
      end;
      begin
        perform public.save_vessel_gear(vessel, original, jsonb_build_object('plan', encode(png,'base64'), 'loadChart', encode(png,'base64')));
        raise exception 'PNG chart accepted';
      exception when invalid_parameter_value then null;
      end;
      assert (select count(*) from private.vessel_gear_files where vessel_id = vessel) = 3;
      attached := public.save_vessel_gear(vessel, original || '{"davit":""}'::jsonb,
        jsonb_build_object('manuals', jsonb_build_object(
          winch->>'id', encode(manual, 'base64'),
          original#>>'{entries,1,id}', encode(pdf, 'base64'),
          crane->>'id', encode(manual, 'base64'),
          original#>>'{entries,3,id}', encode(manual, 'base64'),
          'davit', encode(manual, 'base64'))));
      assert attached->>'revision' = '2' and attached->>'loadChartPath' = original->>'loadChartPath';
      assert (select count(distinct value->>'manualPath') from jsonb_array_elements(attached->'entries')) = 4;
      assert decode(public.read_vessel_gear_file(vessel, attached#>>'{entries,0,manualPath}'), 'base64') = manual;
      assert decode(public.read_vessel_gear_file(vessel, attached#>>'{entries,1,manualPath}'), 'base64') = pdf;
      assert decode(public.read_vessel_gear_file(vessel, attached#>>'{entries,2,manualPath}'), 'base64') = manual;
      assert decode(public.read_vessel_gear_file(vessel, attached#>>'{entries,3,manualPath}'), 'base64') = manual;
      assert decode(public.read_vessel_gear_file(vessel, attached->>'davitManualPath'), 'base64') = manual;
      foreach invalid in array array[
        jsonb_set(attached, '{entries,0,manualPath}', attached#>'{entries,1,manualPath}'),
        jsonb_set(attached, '{entries,0,id}', to_jsonb(gen_random_uuid())),
        jsonb_set(attached, '{entries,3,kind}', '"winch"'),
        jsonb_set(attached, '{entries,2,manualPath}', attached->'loadChartPath'),
        jsonb_set(attached, '{davitManualPath}', attached#>'{entries,2,manualPath}')
      ] loop
        begin
          perform public.save_vessel_gear(vessel, invalid);
          raise exception 'Manual path injection accepted';
        exception when invalid_parameter_value then null;
        end;
      end loop;
      foreach invalid in array array[
        '[]'::jsonb,
        jsonb_build_object(gen_random_uuid()::text, encode(manual, 'base64')),
        jsonb_build_object('davit', encode(png, 'base64')),
        jsonb_build_object(winch->>'id', encode(jpg, 'base64')),
        jsonb_build_object(crane->>'id', null)
      ] loop
        begin
          perform public.save_vessel_gear(vessel, attached,
            jsonb_build_object('loadChart', encode(pdf, 'base64'), 'manuals', invalid));
          raise exception 'Invalid manual accepted';
        exception when invalid_parameter_value then null;
        end;
      end loop;
      assert (select count(*) from private.vessel_gear_files where vessel_id = vessel) = 8;
      assert public.get_vessel_gear(vessel) = attached;
      reordered := public.save_vessel_gear(vessel, jsonb_set(attached, '{entries}', jsonb_build_array(
        attached#>'{entries,1}', attached#>'{entries,0}', attached#>'{entries,2}', attached#>'{entries,3}')));
      assert reordered#>'{entries,0}' = attached#>'{entries,1}' and reordered#>'{entries,1}' = attached#>'{entries,0}';
      updated := public.save_vessel_gear(vessel,
        (reordered - 'loadChartPath' - 'davitManualPath') #- '{entries,0,manualPath}',
        jsonb_build_object('profile', encode(jpg,'base64'), 'manuals', jsonb_build_object(winch->>'id', encode(pdf, 'base64'))));
      assert not updated ? 'davitManualPath' and updated#>'{entries,0,manualPath}' is null;
      assert updated#>'{entries,1,manualPath}' <> attached#>'{entries,0,manualPath}';
      assert updated#>'{entries,2,manualPath}' = attached#>'{entries,2,manualPath}';
      assert updated->>'revision' = '4' and updated->>'profilePath' <> original->>'profilePath'
        and not updated ? 'loadChartPath' and updated->>'planPath' = original->>'planPath';
    else
      begin
        perform public.save_vessel_gear(vessel, updated, jsonb_build_object('manuals', jsonb_build_object('davit', encode(manual, 'base64'))));
        raise exception 'Unexpected write for %', profile_role;
      exception when insufficient_privilege then null;
      end;
    end if;
    assert public.get_vessel_gear(outside_vessel) is null;
    assert public.get_vessel_gear(quay) is null;
    assert public.read_vessel_gear_file(another_vessel, original->>'profilePath') is null;
    assert public.read_vessel_gear_file(another_vessel, updated#>>'{entries,1,manualPath}') is null;
    if exists (select 1 from public.vessels where id = vessel) then
      assert public.get_vessel_gear(vessel) = updated;
      assert decode(public.read_vessel_gear_file(vessel, original->>'profilePath'), 'base64') = png;
      assert decode(public.read_vessel_gear_file(vessel, updated#>>'{entries,1,manualPath}'), 'base64') = pdf;
    else
      assert public.get_vessel_gear(vessel) is null;
      assert public.read_vessel_gear_file(vessel, original->>'profilePath') is null;
      assert public.read_vessel_gear_file(vessel, updated#>>'{entries,1,manualPath}') is null;
    end if;
    execute 'reset role';
  end loop;
end;
$test$;
rollback;
