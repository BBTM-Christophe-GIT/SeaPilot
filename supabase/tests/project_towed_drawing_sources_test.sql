begin;
do $test$
declare
  company bigint;
  foreign_company bigint;
  tug bigint;
  actor uuid;
  profile_role text;
  png text := encode(decode('89504e470d0a1a0a00000001', 'hex'), 'base64');
  auto_id bigint;
  plan_id bigint;
  profile_id bigint;
  both_id bigint;
  legacy_id bigint;
  partial_id bigint;
  plan_file jsonb;
  profile_file jsonb;
  pair jsonb;
  legacy_file jsonb;
  partial_file jsonb;
  uploaded jsonb;
  sources jsonb;
  by_name jsonb;
  snapshot jsonb;
begin
  assert not has_function_privilege('anon', 'public.projects_towed_drawing_sources(bigint)', 'execute');
  assert not has_function_privilege('anon', 'private.projects_towed_drawing_sources(bigint)', 'execute');
  assert (select not prosecdef and provolatile = 's' from pg_proc
    where oid = 'public.projects_towed_drawing_sources(bigint)'::regprocedure);
  assert (select prosecdef and provolatile = 's' from pg_proc
    where oid = 'private.projects_towed_drawing_sources(bigint)'::regprocedure);
  assert not has_table_privilege('authenticated', 'public.project_towed_assets', 'select,insert,update,delete');
  assert not has_table_privilege('authenticated', 'private.project_towed_drawings', 'select,insert,update,delete');

  insert into public.companies(code,name) values ('auto-test','Auto test') returning id into company;
  insert into public.companies(code,name) values ('auto-other','Other') returning id into foreign_company;
  insert into public.vessels(company_id,name,acronym,active)
    values (company,'LANDEMER','ATA',true) returning id into tug;
  insert into public.project_towed_assets(company_id,name,length_overall_m,breadth_overall_m,max_draft_m,has_bow,has_spud)
    values (company,'Auto',42.75,10,2.1,true,false) returning id into auto_id;
  insert into public.project_towed_assets(company_id,name,length_overall_m,breadth_overall_m)
    values (company,'Plan',43,12) returning id into plan_id;
  insert into public.project_towed_assets(company_id,name,length_overall_m,breadth_overall_m)
    values (company,'Profile',45,12) returning id into profile_id;
  insert into public.project_towed_assets(company_id,name,length_overall_m,breadth_overall_m)
    values (company,'Both',50,12) returning id into both_id;
  insert into public.project_towed_assets(company_id,name)
    values (company,'Legacy') returning id into legacy_id;
  insert into public.project_towed_assets(company_id,name,length_overall_m)
    values (company,'Partial',18) returning id into partial_id;
  insert into public.project_towed_assets(company_id,name,length_overall_m,breadth_overall_m,max_draft_m,active) values
    (company,'Unknown',16,5,0,true), (company,'Boundary',10000,10000,null,true),
    (company,'Too long',10000.01,12,null,true), (company,'Too wide',40,41,null,true),
    (company,'Zero length',0,8,null,true), (company,'Zero breadth',10,0,null,true),
    (company,'Missing',null,10,null,true), (company,'Archived',42,12,null,false),
    (foreign_company,'Foreign',42,12,null,true);

  foreach profile_role in array array['admin','direction','armement','capitaine','marin'] loop
    perform set_config('request.jwt.claim.sub','',true);
    perform set_config('request.jwt.claims','{}',true);
    actor := gen_random_uuid();
    insert into auth.users(id,email) values (actor,actor::text || '@example.invalid');
    insert into public.profiles(id,email,display_name,active_company_id)
      values (actor,actor::text || '@example.invalid','Auto ' || profile_role,company);
    insert into public.company_memberships(company_id,user_id,active)
      values (company,actor,true) on conflict (company_id,user_id) do update set active = true;
    insert into public.user_roles(user_id,company_id,role_key) values (actor,company,profile_role);
    perform set_config('request.jwt.claim.sub',actor::text,true);
    perform set_config('request.jwt.claims',json_build_object('sub',actor,'role','authenticated')::text,true);
    execute 'set local role authenticated';

    if profile_role in ('admin','direction') then
      if profile_role = 'admin' then
        assert public.projects_towed_drawings(company) = '[]'::jsonb;
        plan_file := public.projects_save_towed_drawings(plan_id, png, null);
        profile_file := public.projects_save_towed_drawings(profile_id, null, png);
        pair := public.projects_save_towed_drawings(both_id, png, png);
        legacy_file := public.projects_save_towed_drawings(legacy_id, png, null);
        partial_file := public.projects_save_towed_drawings(partial_id, null, png);
      end if;
      uploaded := public.projects_towed_drawings(company);
      sources := public.projects_towed_drawing_sources(company);
      assert public.projects_towed_drawing_sources() = sources;
      assert jsonb_array_length(sources) = 8, 'Only eligible, active assets of this company';
      select jsonb_object_agg(d->>'name', d) into by_name from jsonb_array_elements(sources) d;
      assert by_name->'Auto' = jsonb_build_object(
        'id',auto_id,'name','Auto','path','','lengthOverallM',42.75,
        'automatic',jsonb_build_object('v',1,'length',42.75,'breadth',10,'draft',2.1,'bow',true,'spud',false));
      assert by_name->'Unknown'->'automatic' =
        '{"v":1,"length":16,"breadth":5,"draft":null,"bow":null,"spud":null}'::jsonb;
      assert by_name->'Boundary'->'automatic'->'breadth' = '10000'::jsonb;
      assert by_name->'Plan' @> plan_file and not (by_name->'Plan' ? 'profilePath');
      assert by_name->'Plan'->'automatic' =
        '{"v":1,"length":43,"breadth":12,"draft":null,"bow":null,"spud":null}'::jsonb;
      assert by_name->'Profile' @> profile_file and by_name->'Profile'->>'path' = '';
      assert by_name->'Profile'->'automatic'->'length' = '45'::jsonb;
      assert by_name->'Both' @> pair and not (by_name->'Both' ? 'automatic');
      assert by_name->'Legacy' = jsonb_build_object('id',legacy_id,'name','Legacy') || legacy_file;
      assert by_name->'Partial' = jsonb_build_object('id',partial_id,'name','Partial','lengthOverallM',18) || partial_file;
      assert jsonb_array_length(uploaded) = 5 and public.projects_towed_drawings() = uploaded;
      assert not exists (select 1 from jsonb_array_elements(uploaded) d where d ? 'automatic');
      begin
        perform public.projects_towed_drawing_sources(foreign_company);
        raise exception 'Unexpected cross-company list';
      exception when insufficient_privilege then null;
      end;
      if profile_role = 'admin' then
        select saved.payload into snapshot from public.save_towing_plan_version(
          tug, gen_random_uuid(), 0, 'Generated target',
          jsonb_build_object('target', (by_name->'Auto') || '{"kind":"towed","rotation":0,"x":45,"y":134}'::jsonb)
        ) saved;
        assert snapshot->'target'->>'path' = '' and snapshot->'target' @> (by_name->'Auto');
      end if;
    else
      begin
        perform public.projects_towed_drawing_sources();
        raise exception 'Unexpected catalogue read for %', profile_role;
      exception when insufficient_privilege then null;
      end;
      begin
        perform private.projects_towed_drawing_sources(company);
        raise exception 'Unexpected direct read for %', profile_role;
      exception when insufficient_privilege then null;
      end;
    end if;
    execute 'reset role';
  end loop;
  assert (select count(*) = 6 from private.project_towed_drawings where company_id = company),
    'Generated views never write to private file storage';
end;
$test$;
rollback;
