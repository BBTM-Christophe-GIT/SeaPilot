begin;
do $test$
declare
  company bigint;
  foreign_company bigint;
  asset bigint;
  profile_only bigint;
  views jsonb;
  replaced_views jsonb;
  foreign_asset bigint;
  actor uuid;
  profile_role text;
  original text;
  replacement text;
  foreign_path text;
  png bytea := decode('89504e470d0a1a0a', 'hex') || convert_to(repeat('fixture', 18), 'UTF8');
  jpg bytea := decode('ffd8ff', 'hex') || convert_to('fixture', 'UTF8');
  invalid bytea;
begin
  assert (select relrowsecurity from pg_class where oid = 'private.project_towed_drawings'::regclass);
  assert not has_table_privilege('authenticated', 'private.project_towed_drawings', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE');
  assert not has_table_privilege('anon', 'private.project_towed_drawings', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE');
  assert not has_function_privilege('anon', 'public.projects_towed_drawings(bigint)', 'EXECUTE');
  assert not has_function_privilege('anon', 'public.projects_save_towed_drawing(bigint,text)', 'EXECUTE');
  assert not has_function_privilege('anon', 'public.projects_save_towed_drawings(bigint,text,text)', 'EXECUTE');
  assert not has_function_privilege('anon', 'private.projects_save_towed_drawings(bigint,text,text)', 'EXECUTE');
  assert not has_function_privilege('anon', 'public.projects_read_towed_drawing(text)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'private.towed_drawing_company()', 'EXECUTE');
  insert into public.companies(code, name) values ('towed-fixture', 'Towed test') returning id into company;
  insert into public.companies(code, name) values ('towed-other', 'Other') returning id into foreign_company;
  insert into public.project_towed_assets(company_id, name, length_overall_m)
    values (company, 'Ponton', 42.75) returning id into asset;
  insert into public.project_towed_assets(company_id, name, length_overall_m)
    values (company, 'Barge', 0) returning id into profile_only;
  insert into public.project_towed_assets(company_id, name) values (foreign_company, 'Foreign') returning id into foreign_asset;
  foreign_path := foreign_asset || '/' || gen_random_uuid() || '.png';
  insert into private.project_towed_drawings(company_id, asset_id, path, content, created_by)
    values (foreign_company, foreign_asset, foreign_path, png, gen_random_uuid());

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


    if profile_role in ('admin', 'direction') then
      if profile_role = 'admin' then
        assert public.projects_towed_drawings() = '[]'::jsonb;
        original := public.projects_save_towed_drawing(asset, encode(png, 'base64'));
        assert (public.projects_towed_drawings(company)->0->>'path') = original;
      end if;
      replacement := public.projects_save_towed_drawing(asset, encode(jpg, 'base64'));
      assert public.projects_towed_drawings()->0->>'path' = replacement;
      assert public.projects_towed_drawings()->0->'lengthOverallM' = '42.75'::jsonb;
      if profile_role = 'admin' then
        assert public.projects_towed_drawings() = jsonb_build_array(
          jsonb_build_object('id', asset, 'name', 'Ponton', 'path', replacement, 'lengthOverallM', 42.75));
      else
        assert public.projects_towed_drawings()->0->>'profilePath' = replaced_views->>'profilePath';
      end if;
      views := public.projects_save_towed_drawings(asset, null, encode(png, 'base64'));
      assert views->>'path' = replacement;
      assert decode(public.projects_read_towed_drawing(views->>'profilePath'), 'base64') = png;
      begin
        perform public.projects_save_towed_drawings(asset, encode(png, 'base64'), encode(convert_to('invalid', 'UTF8'), 'base64'));
        raise exception 'Unexpected save of a partial pair';
      exception when invalid_parameter_value then null;
      end;
      assert public.projects_towed_drawings(company)->0 @> views;
      replaced_views := public.projects_save_towed_drawings(asset, encode(jpg, 'base64'), encode(jpg, 'base64'));
      assert replaced_views->>'profilePath' <> views->>'profilePath';
      assert replaced_views->>'path' <> views->>'path';
      assert public.projects_towed_drawings(company)->0 @> replaced_views;
      assert decode(public.projects_read_towed_drawing(views->>'profilePath'), 'base64') = png;
      assert decode(public.projects_read_towed_drawing(replaced_views->>'profilePath'), 'base64') = jpg;
      begin
        perform public.projects_save_towed_drawings(foreign_asset, null, encode(jpg, 'base64'));
        raise exception 'Unexpected cross-company profile save';
      exception when insufficient_privilege then null;
      end;
      assert decode(public.projects_read_towed_drawing(original), 'base64') = png;
      assert decode(public.projects_read_towed_drawing(replacement), 'base64') = jpg;
      assert public.projects_read_towed_drawing(foreign_path) is null;
      begin
        perform public.projects_towed_drawings(foreign_company);
        raise exception 'Unexpected cross-company list';
      exception when insufficient_privilege then null;
      end;
      begin
        perform public.projects_save_towed_drawing(foreign_asset, encode(png, 'base64'));
        raise exception 'Unexpected cross-company write';
      exception when insufficient_privilege then null;
      end;
      foreach invalid in array array[convert_to('not an image', 'UTF8'), png || convert_to(repeat('x', 5242880), 'UTF8')] loop
        begin
          perform public.projects_save_towed_drawing(asset, encode(invalid, 'base64'));
          raise exception 'Invalid image accepted';
        exception when invalid_parameter_value then null;
        end;
      end loop;
      if profile_role = 'direction' then
        perform public.projects_archive_towed_asset(asset);
        assert public.projects_towed_drawings(company) = '[]'::jsonb;
        assert decode(public.projects_read_towed_drawing(original), 'base64') = png;
        assert decode(public.projects_read_towed_drawing(replaced_views->>'profilePath'), 'base64') = jpg;
        views := public.projects_save_towed_drawings(profile_only, null, encode(jpg, 'base64'));
        assert views->>'path' = '' and views ? 'profilePath';
        assert public.projects_towed_drawings(company) = jsonb_build_array(
          jsonb_build_object('id', profile_only, 'name', 'Barge') || views);
        begin
          perform public.projects_save_towed_drawing(asset, encode(png, 'base64'));
          raise exception 'Unexpected write to archived asset';
        exception when insufficient_privilege then null;
        end;
      end if;
    else
      begin
        perform public.projects_towed_drawings(company);
        raise exception 'Unexpected list for %', profile_role;
      exception when insufficient_privilege then null;
      end;
      begin
        perform public.projects_read_towed_drawing(original);
        raise exception 'Unexpected read for %', profile_role;
      exception when insufficient_privilege then null;
      end;
      begin
        perform public.projects_save_towed_drawing(asset, encode(png, 'base64'));
        raise exception 'Unexpected write for %', profile_role;
      exception when insufficient_privilege then null;
      end;
      begin
        perform public.projects_save_towed_drawings(profile_only, null, encode(jpg, 'base64'));
        raise exception 'Unexpected profile write for %', profile_role;
      exception when insufficient_privilege then null;
      end;
    end if;
    execute 'reset role';
  end loop;
end;
$test$;
rollback;
