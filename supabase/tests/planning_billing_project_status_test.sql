-- Distinguish the commercial project from its operation without changing the timeline.
begin;
do $$
declare
  company bigint;
  foreign_company bigint;
  vessel bigint;
  operation_id bigint;
  project_id bigint;
  actor uuid;
  active_company bigint;
  scope text;
  office_role text;
  saved record;
begin
  select id into strict company from public.companies where code = 'bbtm';
  insert into public.companies (code, name) values ('billing-' || gen_random_uuid(), 'Billing other company') returning id into foreign_company;
  insert into public.vessels (company_id, name, active) values (company, 'Billing test vessel', true) returning id into vessel;
  foreach scope in array array['admin', 'direction', 'armement', 'capitaine', 'marin', 'other-company'] loop
    active_company := case when scope = 'other-company' then foreign_company else company end;
    office_role := case when scope = 'other-company' then 'admin' else scope end;
    actor := gen_random_uuid();
    insert into auth.users(id, email) values (actor, actor || '@example.invalid');
    insert into public.profiles(id, email, display_name, active_company_id)
    values (actor, actor || '@example.invalid', 'Billing test', active_company);
    insert into public.company_memberships(company_id, user_id, active) values (active_company, actor, true)
    on conflict (company_id, user_id) do update set active = true;
    insert into public.user_roles(user_id, company_id, role_key) values (actor, active_company, office_role);
    perform set_config('request.jwt.claim.sub', actor::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', actor, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    if scope = 'admin' then
      select * into strict saved from public.planning_create_quick_project('Billing status fixture', vessel, date '2026-12-10');
      operation_id := saved.id;
      project_id := saved.catalog_project_id;
      execute 'reset role';
      update public.planning_projects set status = 'Validé' where id = operation_id;
      execute 'set local role authenticated';
    end if;
    if scope in ('admin','direction','armement') then
      assert (select catalog_project_billing_excluded from public.planning_operations_view
              where id = operation_id and status = 'Validé' and cancelled_at is null) is true,
        'Validated operation linked to a draft must remain visible and be excluded from billing';
      if scope = 'admin' then
        execute 'reset role';
        update public.projects set status = 'Validé' where id = project_id;
        execute 'set local role authenticated';
        assert (select catalog_project_billing_excluded from public.planning_operations_view where id = operation_id) is false,
          'A validated linked project must be billable again';
        execute 'reset role';
        update public.projects set status = 'Brouillon' where id = project_id;
        update public.planning_projects set status = 'Validé' where id = operation_id;
        execute 'set local role authenticated';
      end if;
    else
      assert not private.planning_catalog_project_billing_excluded(operation_id),
        'A field profile or user in another company cannot look up the commercial exclusion';
      if scope = 'other-company' then
        assert not exists (select from public.planning_operations_view where id = operation_id), 'Other-company operation visible';
      end if;
    end if;
    execute 'reset role';
  end loop;
  assert not has_function_privilege('anon', 'private.planning_catalog_project_billing_excluded(bigint)', 'execute');
end;
$$;
rollback;
