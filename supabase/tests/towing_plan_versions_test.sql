begin;

do $test$
declare
  company bigint;
  other_company bigint;
  landemer bigint;
  suroit bigint;
  rozel bigint;
  inactive bigint;
  unsupported bigint;
  quay bigint;
  foreign_ship bigint;
  forbidden bigint;
  actor uuid;
  employee bigint;
  profile_role text;
  plan uuid := gen_random_uuid();
  old_plan uuid := gen_random_uuid();
  first_save public.towing_plan_versions%rowtype;
  next_save public.towing_plan_versions%rowtype;
  another public.towing_plan_versions%rowtype;
  second_ship public.towing_plan_versions%rowtype;
  changed public.towing_plan_versions%rowtype;
  edited public.towing_plan_versions%rowtype;
  archived public.towing_plan_versions%rowtype;
  action text;
  -- Synthetic bytes only. Long enough to exercise PostgreSQL's base64 wrapping.
  png bytea := decode('89504e470d0a1a0a', 'hex') || convert_to(repeat('fixture', 18), 'UTF8');
  pdf bytea := convert_to('%PDF-1.7 ' || repeat('fixture', 18), 'UTF8');
  assets jsonb;
  ship bigint;
  invalid bytea;
  png_uri text := 'data:image/png;base64,' || translate(encode(png, 'base64'), E'\r\n', '');
  jpeg_uri text := 'data:image/jpeg;base64,' || encode(decode('ffd8ffe000104a464946ffd9', 'hex'), 'base64');
  designs_v1 jsonb := jsonb_build_object(
    'wire', jsonb_build_object('label', 'Câble acier', 'image', png_uri),
    'dyneema_eye', jsonb_build_object('image', jpeg_uri),
    'plate', jsonb_build_object('label', repeat('é', 40))
  );
  bad_designs jsonb;
begin
  assert (select relrowsecurity from pg_class where oid = 'private.towing_plan_assets'::regclass);
  assert not has_table_privilege('anon', 'private.towing_plan_assets', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE');
  assert not has_table_privilege('authenticated', 'private.towing_plan_assets', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE');
  assert not has_table_privilege('service_role', 'private.towing_plan_assets', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE');
  assert not has_function_privilege('anon', 'public.get_towing_plan_assets(bigint)', 'EXECUTE');
  assert not has_function_privilege('anon', 'private.get_towing_plan_assets(bigint)', 'EXECUTE');
  assert not has_table_privilege('anon', 'public.towing_plan_versions', 'SELECT');
  assert not has_function_privilege('anon', 'public.save_towing_plan_version(bigint,uuid,integer,text,jsonb)', 'EXECUTE');
  assert not has_function_privilege('anon', 'private.save_towing_plan_version(bigint,uuid,integer,text,jsonb)', 'EXECUTE');
  assert not has_table_privilege('authenticated', 'public.towing_plan_versions', 'INSERT,UPDATE,DELETE,TRUNCATE');
  assert not has_function_privilege('anon', 'public.manage_towing_plan_version(bigint,bigint,timestamptz,text,text,jsonb)', 'EXECUTE');
  assert not has_function_privilege('anon', 'private.manage_towing_plan_version(bigint,bigint,timestamptz,text,text,jsonb)', 'EXECUTE');
  assert not (select prosecdef from pg_proc where oid = 'public.manage_towing_plan_version(bigint,bigint,timestamptz,text,text,jsonb)'::regprocedure);
  assert not has_table_privilege('anon', 'public.towing_category_symbols', 'SELECT,INSERT,UPDATE,DELETE');
  assert not has_table_privilege('authenticated', 'public.towing_category_symbols', 'DELETE,TRUNCATE');
  assert (select relrowsecurity from pg_class where oid = 'public.towing_symbol_catalogs'::regclass);
  assert not has_table_privilege('anon', 'public.towing_symbol_catalogs', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE');
  assert not has_table_privilege('authenticated', 'public.towing_symbol_catalogs', 'UPDATE,DELETE,TRUNCATE');
  insert into public.companies(code, name) values ('towing-plans', 'Towing fixture') returning id into company;
  insert into public.companies(code, name) values ('towing-plans-other', 'Other fixture') returning id into other_company;
  insert into public.towing_symbol_catalogs(company_id, revision, designs) values (other_company, 1, '{}');
  insert into public.vessels(company_id, name, acronym, active) values (company, 'LANDEMER', 'TL1', true) returning id into landemer;
  insert into public.vessels(company_id, name, acronym, active) values (company, 'SUROIT', 'TL2', true) returning id into suroit;
  insert into public.vessels(company_id, name, acronym, active) values (company, 'LE ROZEL', 'TL3', true) returning id into rozel;
  insert into public.vessels(company_id, name, acronym, active) values (company, 'SUROIT', 'TL4', false) returning id into inactive;
  insert into public.vessels(company_id, name, acronym, active) values (company, 'OTHER', 'TL5', true) returning id into unsupported;
  insert into public.vessels(company_id, name, acronym, active, asset_kind)
    values (company, 'LANDEMER', 'TL6', true, 'quay') returning id into quay;
  insert into public.vessels(company_id, name, acronym, active) values (other_company, 'LANDEMER', 'TL7', true) returning id into foreign_ship;
  insert into private.towing_plan_assets(company_id, asset_key, content) values
    (other_company, 'landemer', png || convert_to('foreign', 'UTF8')),
    (other_company, 'apave', pdf || convert_to('foreign', 'UTF8'));
  begin
    insert into private.towing_plan_assets values (company, 'unknown', png);
    raise exception 'Unexpected asset key accepted';
  exception when check_violation then null;
  end;
  begin
    insert into private.towing_plan_assets values (company, 'apave', png);
    raise exception 'The APAVE attachment must have a PDF signature';
  exception when check_violation then null;
  end;
  foreach invalid in array array[pdf, png || convert_to(repeat('x', 2097152), 'UTF8')] loop
    begin
      insert into private.towing_plan_assets values (company, 'landemer', invalid);
      raise exception 'Wrong signature or oversized vessel drawing accepted';
    exception when check_violation then null;
    end;
  end loop;
  insert into public.towing_plan_versions(company_id, vessel_id, plan_id, version, title, created_on, saved_at, payload, created_by)
    values (company, rozel, old_plan, 1, 'Old', date '2024-01-02', '2024-01-02 10:00Z', '{}', gen_random_uuid()),
           (other_company, foreign_ship, gen_random_uuid(), 1, 'Foreign', current_date, now(), '{}', gen_random_uuid());

  foreach profile_role in array array['admin', 'direction', 'armement', 'capitaine', 'marin'] loop
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '{}', true);
    actor := gen_random_uuid();
    insert into auth.users(id, email) values (actor, actor::text || '@example.invalid');
    insert into public.profiles(id, email, display_name, active_company_id)
      values (actor, actor::text || '@example.invalid', 'Towing ' || profile_role, company);
    insert into public.company_memberships(company_id, user_id, active)
      values (company, actor, true) on conflict (company_id, user_id) do update set active = true;
    insert into public.user_roles(user_id, company_id, role_key) values (actor, company, profile_role);
    if profile_role in ('capitaine', 'marin') then
      insert into public.people(company_id, user_id, first_name, last_name, function_label, sailor_number, active)
        values (company, actor, 'Towing', 'Fixture', profile_role, actor::text, true) returning id into employee;
      insert into public.planning_assignments(company_id, vessel_id, crew_person_id, starts_on, ends_on, assignment_role, confirmation_status)
        values (company, landemer, employee, current_date - 1, current_date + 1, profile_role, 'confirmed');
    end if;
    perform set_config('request.jwt.claim.sub', actor::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', actor, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';

    if profile_role = 'admin' then
      insert into public.towing_category_symbols values (company, 'lifting:SH', 'shackle');
      insert into public.towing_category_symbols values (company, 'lifting:SH', 'plate')
        on conflict (company_id,category) do update set symbol = excluded.symbol;
      assert (select symbol = 'plate' from public.towing_category_symbols where company_id = company and category = 'lifting:SH');
      insert into public.towing_category_symbols values
        (company, 'towing:towing_wire', 'wire'),
        (company, 'towing:textile_line', 'dyneema'),
        (company, 'towing:textile_bridle', 'dyneema');
      update public.towing_category_symbols set symbol = 'dyneema_eye'
        where company_id = company and category = 'towing:textile_bridle';
      assert (select symbol = 'dyneema_eye' from public.towing_category_symbols where company_id = company and category = 'towing:textile_bridle');
      assert (select symbol = 'dyneema' from public.towing_category_symbols where company_id = company and category = 'towing:textile_line');
      assert (select symbol = 'wire' from public.towing_category_symbols where company_id = company and category = 'towing:towing_wire');
      begin
        insert into public.towing_category_symbols values (other_company, 'towing:textile_line', 'dyneema_eye');
        raise exception 'cross-company symbol change';
      exception when insufficient_privilege then null;
      end;
      begin
        insert into public.towing_category_symbols values (company, 'towing:winch_wire', 'bad');
        raise exception 'invalid symbol accepted';
      exception when check_violation then null;
      end;

      assert not exists(select from public.towing_symbol_catalogs where company_id = other_company);
      insert into public.towing_symbol_catalogs(company_id, revision, designs) values
        (company, 1, designs_v1),
        (company, 2, '{"wire":{"label":"Autre dessin"}}'),
        (company, 3, '{}');
      assert (select designs = '{}'::jsonb and revision = 3 and created_at is not null
        from public.towing_symbol_catalogs where company_id = company order by revision desc limit 1);
      assert (select designs = designs_v1 from public.towing_symbol_catalogs where company_id = company and revision = 1);
      begin
        insert into public.towing_symbol_catalogs(company_id, revision, designs) values (company, 3, designs_v1);
        raise exception 'Duplicate revision accepted';
      exception when unique_violation then null;
      end;
      begin
        insert into public.towing_symbol_catalogs(company_id, revision, designs) values (other_company, 2, designs_v1);
        raise exception 'Cross-company catalogue insertion';
      exception when insufficient_privilege then null;
      end;
      begin
        insert into public.towing_symbol_catalogs(company_id, revision, designs) values (company, 0, '{}');
        raise exception 'Non-positive revision accepted';
      exception when check_violation then null;
      end;
      foreach bad_designs in array array[
        '[]'::jsonb, '{"default":{}}', '{"winch":{}}', '{"unknown":{}}', '{"wire":null}',
        '{"wire":{"extra":1}}', '{"wire":{"label":42}}', '{"wire":{"label":""}}', '{"wire":{"label":"   "}}',
        jsonb_build_object('wire', jsonb_build_object('label', repeat('x', 41))),
        '{"wire":{"image":null}}', '{"wire":{"image":"https://example.invalid/file.png"}}',
        '{"wire":{"image":"data:image/svg+xml;base64,PHN2Zz4="}}',
        '{"wire":{"image":"data:image/png;base64,iVBORw0KGgo"}}',
        jsonb_build_object('wire', jsonb_build_object('image', replace(jpeg_uri, 'jpeg', 'png'))),
        jsonb_build_object('wire', jsonb_build_object('image', jpeg_uri || repeat('A', 700000)))
      ] loop
        begin
          insert into public.towing_symbol_catalogs(company_id, revision, designs) values (company, 4, bad_designs);
          raise exception 'Invalid symbol design accepted';
        exception when check_violation then null;
        end;
      end loop;
    else
      assert not exists(select from public.towing_category_symbols);
      assert not exists(select from public.towing_symbol_catalogs);
      begin
        insert into public.towing_symbol_catalogs(company_id, revision, designs) values (company, 4, designs_v1);
        raise exception 'Non-admin saved a catalogue';
      exception when insufficient_privilege then null;
      end;
      begin
        insert into public.towing_category_symbols values (company, 'lifting:RO', 'dyneema_eye');
        raise exception 'unauthorized symbol change';
      exception when insufficient_privilege then null;
      end;
    end if;

    if profile_role = 'admin' then
      begin
        perform content from private.towing_plan_assets;
        raise exception 'Direct access to assets granted';
      exception when insufficient_privilege then null;
      end;
      assert public.get_towing_plan_assets(landemer) = '{"drawing_base64":null,"apave_base64":null}'::jsonb,
        'Returned foreign assets when no local files were installed';
      execute 'reset role';
      insert into private.towing_plan_assets values (company, 'landemer', png || decode('01', 'hex'));
      execute 'set local role authenticated';
      assets := public.get_towing_plan_assets(landemer);
      assert assets->>'drawing_base64' is not null and assets->'apave_base64' = 'null'::jsonb;
      execute 'reset role';
      insert into private.towing_plan_assets values (company, 'apave', pdf);
      execute 'set local role authenticated';
      assets := public.get_towing_plan_assets(suroit);
      assert assets->'drawing_base64' = 'null'::jsonb and decode(assets->>'apave_base64', 'base64') = pdf;
      execute 'reset role';
      insert into private.towing_plan_assets values
        (company, 'suroit', png || decode('02', 'hex')),
        (company, 'le rozel', png || decode('03', 'hex'));
      execute 'set local role authenticated';
      foreach ship in array array[landemer, suroit, rozel] loop
        assets := public.get_towing_plan_assets(ship);
        assert decode(assets->>'drawing_base64', 'base64') =
          png || decode(case ship when landemer then '01' when suroit then '02' else '03' end, 'hex'),
          'Wrong drawing selected for vessel';
        assert decode(assets->>'apave_base64', 'base64') = pdf, 'Wrong shared APAVE report';
        assert assets->>'drawing_base64' !~ '[[:space:]]' and assets->>'apave_base64' !~ '[[:space:]]',
          'Wrapped base64 response';
      end loop;
      assert not exists(select 1 from public.towing_plan_versions where company_id = other_company);
      first_save := public.save_towing_plan_version(landemer, plan, 0, ' Plan ', '{"markers":[1]}');
      assert first_save.version = 1 and first_save.title = 'Plan' and first_save.company_id = company;
      assert first_save.created_by = actor and first_save.created_on = (first_save.saved_at at time zone 'Europe/Paris')::date;
      next_save := public.save_towing_plan_version(landemer, plan, 1, 'Updated', '{"markers":[2]}');
      assert next_save.version = 2 and next_save.id <> first_save.id and next_save.created_on = first_save.created_on;
      assert (select v = first_save from public.towing_plan_versions v where v.id = first_save.id), 'History overwritten';
      next_save := public.save_towing_plan_version(rozel, old_plan, 1, 'New', '{}');
      assert next_save.version = 2 and next_save.created_on = date '2024-01-02', 'Creation date lost';
      perform public.save_towing_plan_version(suroit, gen_random_uuid(), 0, 'Other vessel', '{}');
      foreach forbidden in array array[foreign_ship, inactive, unsupported, quay] loop
        begin
          perform public.get_towing_plan_assets(forbidden);
          raise exception 'Assets returned for an unauthorized vessel';
        exception when insufficient_privilege then
          assert sqlerrm = 'TOWING_PLAN_PERMISSION_DENIED';
        end;
        begin
          perform public.save_towing_plan_version(forbidden, gen_random_uuid(), 0, 'Forbidden', '{}');
          raise exception 'Wrong vessel accepted';
        exception when insufficient_privilege then
          assert sqlerrm = 'TOWING_PLAN_PERMISSION_DENIED';
        end;
      end loop;
      begin
        perform public.save_towing_plan_version(suroit, plan, 2, 'Moved', '{}');
        raise exception 'Cross-vessel move accepted';
      exception when insufficient_privilege then null;
      end;
      begin
        perform public.save_towing_plan_version(landemer, plan, 1, 'Stale', '{}');
        raise exception 'Stale write accepted';
      exception when sqlstate 'PT409' then
        assert sqlerrm = 'TOWING_PLAN_VERSION_CONFLICT';
      end;
      begin
        perform public.save_towing_plan_version(landemer, plan, 2, 'Invalid', '[]');
        raise exception 'Invalid payload accepted';
      exception when invalid_parameter_value then null;
      end;
      assert (select count(*) = 5 from public.towing_plan_versions where company_id = company);

      -- The label of a plan and the title of a version are independent.
      assert first_save.plan_name = 'Plan' and not first_save.is_default and first_save.deleted_at is null;
      assert next_save.plan_name = 'Old', 'Legacy plan lost its name';
      select * into strict next_save from public.towing_plan_versions where plan_id = plan and version = 2;
      assert next_save.plan_name = 'Plan';
      another := public.save_towing_plan_version(landemer, gen_random_uuid(), 0, 'Another', '{}');
      select * into strict second_ship from public.towing_plan_versions where vessel_id = suroit;
      foreach forbidden in array array[suroit, foreign_ship, inactive, unsupported, quay] loop
        begin
          perform public.manage_towing_plan_version(forbidden, first_save.id, first_save.saved_at, 'delete');
          raise exception 'Wrong vessel accepted';
        exception when insufficient_privilege then
          assert sqlerrm = 'TOWING_PLAN_PERMISSION_DENIED';
        end;
      end loop;
      foreach action in array array['unknown', 'rename', 'rename_plan', 'update'] loop
        begin
          perform public.manage_towing_plan_version(landemer, next_save.id, next_save.saved_at, action,
            case action when 'update' then 'Title' when 'rename_plan' then repeat('x', 251) else '  ' end, '[]');
          raise exception 'Invalid request accepted';
        exception when invalid_parameter_value then
          assert sqlerrm = 'TOWING_PLAN_INVALID';
        end;
      end loop;
      foreach action in array array['rename_plan', 'delete_plan'] loop
        begin
          perform public.manage_towing_plan_version(landemer, first_save.id, first_save.saved_at, action, 'Stale');
          raise exception 'Older active version accepted for group mutation';
        exception when sqlstate 'PT409' then
          assert sqlerrm = 'TOWING_PLAN_VERSION_CONFLICT';
        end;
      end loop;

      -- Pinning across plans on one vessel leaves the other vessel untouched.
      perform public.manage_towing_plan_version(suroit, second_ship.id, second_ship.saved_at, 'default');
      perform public.manage_towing_plan_version(landemer, another.id, another.saved_at, 'default');
      perform public.manage_towing_plan_version(landemer, first_save.id, first_save.saved_at, 'default');
      assert (select is_default and saved_at = first_save.saved_at from public.towing_plan_versions where id = first_save.id);
      assert (select not is_default from public.towing_plan_versions where id = another.id);
      assert (select is_default from public.towing_plan_versions where id = second_ship.id);
      perform public.manage_towing_plan_version(landemer, first_save.id, first_save.saved_at, 'rename', ' One ');
      select * into strict changed from public.towing_plan_versions where id = first_save.id;
      assert changed.title = 'One' and changed.plan_name = 'Plan' and changed.payload = first_save.payload;
      assert changed.is_default and changed.saved_at > first_save.saved_at;
      assert (select v = next_save from public.towing_plan_versions v where v.id = next_save.id);
      foreach action in array array['default', 'rename', 'delete', 'update'] loop
        begin
          perform public.manage_towing_plan_version(landemer, first_save.id, first_save.saved_at, action, 'Stale', '{}');
          raise exception 'Stale saved_at accepted';
        exception when sqlstate 'PT409' then
          assert sqlerrm = 'TOWING_PLAN_VERSION_CONFLICT';
        end;
      end loop;
      perform public.manage_towing_plan_version(landemer, changed.id, changed.saved_at, 'update', ' A ', '{"v":1}');
      select * into strict edited from public.towing_plan_versions where id = first_save.id;
      assert edited.version = 1 and edited.title = 'A' and edited.payload = '{"v":1}'::jsonb;
      assert edited.is_default and edited.saved_at > changed.saved_at and edited.created_on = first_save.created_on;

      perform public.manage_towing_plan_version(landemer, next_save.id, next_save.saved_at, 'rename_plan', ' Alpha ');
      assert (select count(*) = 2 and bool_and(plan_name = 'Alpha' and saved_at > edited.saved_at)
        from public.towing_plan_versions where plan_id = plan);
      select * into strict changed from public.towing_plan_versions where id = first_save.id;
      assert changed.title = 'A' and changed.payload = edited.payload and changed.is_default;
      begin
        perform public.manage_towing_plan_version(landemer, next_save.id, next_save.saved_at, 'delete_plan');
        raise exception 'Old group token accepted';
      exception when sqlstate 'PT409' then null;
      end;
      select * into strict next_save from public.towing_plan_versions where plan_id = plan and version = 2;
      assert next_save.title = 'Updated';
      perform public.manage_towing_plan_version(landemer, next_save.id, next_save.saved_at, 'default');
      perform public.manage_towing_plan_version(landemer, next_save.id, next_save.saved_at, 'delete');
      select * into strict archived from public.towing_plan_versions where id = next_save.id;
      assert archived.deleted_at = archived.saved_at and archived.deleted_at > next_save.saved_at;
      assert not archived.is_default and archived.payload = next_save.payload;
      assert not exists(select 1 from public.towing_plan_versions where vessel_id = landemer and is_default);
      foreach action in array array['default', 'rename', 'update', 'delete', 'rename_plan', 'delete_plan'] loop
        begin
          perform public.manage_towing_plan_version(landemer, archived.id, archived.saved_at, action, 'Removed', '{}');
          raise exception 'Removed version accepted';
        exception when sqlstate 'PT409' then null;
        end;
      end loop;
      begin
        perform public.save_towing_plan_version(landemer, plan, 1, 'Reused number', '{}');
        raise exception 'Reused a deleted number';
      exception when sqlstate 'PT409' then null;
      end;
      perform public.manage_towing_plan_version(landemer, changed.id, changed.saved_at, 'rename_plan', 'Beta');
      next_save := public.save_towing_plan_version(landemer, plan, 2, 'Third', '{}');
      assert next_save.version = 3 and next_save.plan_name = 'Beta' and next_save.created_on = first_save.created_on;
      perform public.manage_towing_plan_version(landemer, next_save.id, next_save.saved_at, 'default');
      perform public.manage_towing_plan_version(landemer, next_save.id, next_save.saved_at, 'delete_plan');
      assert (select count(*) = 3 and bool_and(deleted_at is not null and not is_default)
        from public.towing_plan_versions where plan_id = plan);
      assert (select v = archived from public.towing_plan_versions v where v.id = archived.id);
      assert (select v = another from public.towing_plan_versions v where v.id = another.id);
      assert (select is_default from public.towing_plan_versions where id = second_ship.id);
      begin
        perform public.save_towing_plan_version(landemer, plan, 3, 'Resurrected', '{}');
        raise exception 'A deleted plan was reopened';
      exception when sqlstate 'PT409' then null;
      end;
    else
      assert not exists(select 1 from public.towing_plan_versions), 'Non-admin read plan history';
      begin
        perform public.manage_towing_plan_version(landemer, another.id, another.saved_at, 'delete_plan');
        raise exception 'Non-admin managed a plan';
      exception when insufficient_privilege then
        assert sqlerrm = 'TOWING_PLAN_PERMISSION_DENIED';
      end;
      begin
        perform public.get_towing_plan_assets(landemer);
        raise exception 'Non-admin read towing plan assets';
      exception when insufficient_privilege then
        assert sqlerrm = 'TOWING_PLAN_PERMISSION_DENIED';
      end;
      begin
        perform public.save_towing_plan_version(landemer, plan, 2, 'Forbidden', '{}');
        raise exception 'Unauthorized role saved a version';
      exception when insufficient_privilege then
        assert sqlerrm = 'TOWING_PLAN_PERMISSION_DENIED';
      end;
    end if;
    execute 'reset role';
  end loop;
end;
$test$;

rollback;
