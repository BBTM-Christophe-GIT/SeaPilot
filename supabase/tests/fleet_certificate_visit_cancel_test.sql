-- Exercise real authenticated company roles, including two assigned onboard profiles.
begin;

do $test$
declare
  company bigint;
  other_company bigint;
  ship bigint;
  document bigint;
  other_document bigint;
  provider bigint;
  specialty bigint;
  contact bigint;
  sibling bigint;
  completed bigint;
  foreign_visit bigint;
  visit bigint;
  actor uuid;
  employee bigint;
  profile_role text;
  starts timestamptz := '2031-02-20 09:00+01';
  ends timestamptz := '2031-02-20 11:00+01';
  assignments jsonb;
  previous_token timestamptz;
  before_visit public.fleet_certificate_visits%rowtype;
  after_visit public.fleet_certificate_visits%rowtype;
  before_assignment public.fleet_certificate_visit_providers%rowtype;
  before_link public.fleet_certificate_provider_links%rowtype;
  before_document public.fleet_certificates%rowtype;
  before_sibling public.fleet_certificate_visits%rowtype;
begin
  assert not has_function_privilege('anon', 'public.cancel_fleet_certificate_visit(bigint,timestamptz)', 'execute');
  assert has_function_privilege('authenticated', 'public.cancel_fleet_certificate_visit(bigint,timestamptz)', 'execute');
  select id into strict company from public.companies where code = 'bbtm';
  insert into public.companies(code, name) values ('visit-cancel-test', 'Visit cancellation fixture') returning id into other_company;
  insert into public.vessels(company_id, name, acronym, active)
    values (company, 'VISIT CANCELLATION FIXTURE', 'VCF', true) returning id into ship;
  insert into public.fleet_certificates(company_id, vessel_id, title, planned_on, workflow_status)
    values (company, ship, 'Visit cancellation fixture', current_date + 14, 'planned') returning * into before_document;
  document := before_document.id;
  insert into public.fleet_certificates(company_id, title)
    values (other_company, 'Foreign fixture') returning id into other_document;
  insert into public.fleet_certificate_visits(company_id, certificate_id, scheduled_start, scheduled_end)
    values (other_company, other_document, starts, ends) returning id into foreign_visit;
  insert into public.fleet_certificate_visits(company_id, certificate_id, scheduled_start, scheduled_end, status)
    values (company, document, starts, ends, 'completed') returning id into completed;
  insert into public.fleet_certificate_visits(company_id, certificate_id, scheduled_start, scheduled_end)
    values (company, document, starts, ends) returning * into before_sibling;
  sibling := before_sibling.id;
  insert into public.service_providers(company_id, name)
    values (company, 'Visit cancellation provider') returning id into provider;
  insert into public.service_provider_specialties(company_id, provider_id, name)
    values (company, provider, 'Inspection') returning id into specialty;
  insert into public.service_provider_contacts(company_id, provider_id, full_name, email)
    values (company, provider, 'Contact', 'visit@example.invalid') returning id into contact;
  assignments := jsonb_build_array(jsonb_build_object('providerId', provider, 'specialtyId', specialty,
    'contactId', contact, 'scheduledStart', starts, 'scheduledEnd', ends));

  foreach profile_role in array array['admin', 'direction', 'armement', 'capitaine', 'marin'] loop
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '{}', true);
    actor := gen_random_uuid();
    insert into auth.users(id, email) values (actor, actor::text || '@example.invalid');
    insert into public.profiles(id, email, display_name, active_company_id)
      values (actor, actor::text || '@example.invalid', 'Cancellation ' || profile_role, company);
    insert into public.company_memberships(company_id, user_id, active)
      values (company, actor, true) on conflict (company_id, user_id) do update set active = true;
    insert into public.user_roles(user_id, company_id, role_key) values (actor, company, profile_role);
    if profile_role in ('capitaine', 'marin') then
      insert into public.people(company_id, user_id, first_name, last_name, function_label, sailor_number, active)
        values (company, actor, 'Visit', 'Cancellation', profile_role, actor::text, true) returning id into employee;
      insert into public.planning_assignments(company_id, vessel_id, crew_person_id, starts_on, ends_on, assignment_role, confirmation_status)
        values (company, ship, employee, current_date - 1, current_date + 1, profile_role, 'confirmed');
    end if;
    perform set_config('request.jwt.claim.sub', actor::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', actor, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';

    if profile_role in ('capitaine', 'marin') then
      assert exists (select 1 from public.fleet_certificate_visits where id = sibling);
      begin
        perform public.cancel_fleet_certificate_visit(sibling, before_sibling.updated_at);
        raise exception 'Onboard role cancelled a visit';
      exception when insufficient_privilege then
        assert sqlerrm = 'FLEET_CERTIFICATE_VISIT_PERMISSION_DENIED';
      end;
    else
      visit := public.save_fleet_certificate_visit(document, starts, ends, 'Port', 'Inspection', 'Fixture', assignments);
      select updated_at into strict previous_token from public.fleet_certificate_visits where id = visit;
      perform public.update_fleet_certificate_visit(visit, previous_token, document, starts, ends, 'Port B', 'Inspection', 'New notes', assignments);
      if profile_role = 'direction' then
        execute 'reset role';
        update public.fleet_certificate_visits set status = 'confirmed' where id = visit;
        execute 'set local role authenticated';
      end if;
      select * into strict before_visit from public.fleet_certificate_visits where id = visit;
      select * into strict before_assignment from public.fleet_certificate_visit_providers where visit_id = visit;
      select * into strict before_link from public.fleet_certificate_provider_links where certificate_id = document;
      begin
        perform public.cancel_fleet_certificate_visit(foreign_visit, before_visit.updated_at);
        raise exception 'Manager cancelled a visit of another company';
      exception when insufficient_privilege then
        assert sqlerrm = 'FLEET_CERTIFICATE_VISIT_PERMISSION_DENIED';
      end;
      begin
        perform public.cancel_fleet_certificate_visit(completed, before_visit.updated_at);
        raise exception 'Completed visit cancelled';
      exception when invalid_parameter_value then
        assert sqlerrm = 'FLEET_CERTIFICATE_VISIT_NOT_EDITABLE';
      end;
      begin
        perform public.cancel_fleet_certificate_visit(visit, previous_token);
        raise exception 'Stale cancellation accepted';
      exception when sqlstate 'PT409' then
        assert sqlerrm = 'FLEET_CERTIFICATE_VISIT_CONFLICT';
      end;
      begin
        perform public.cancel_fleet_certificate_visit(visit, null);
        raise exception 'Missing version accepted';
      exception when sqlstate 'PT409' then
        assert sqlerrm = 'FLEET_CERTIFICATE_VISIT_CONFLICT';
      end;
      assert (select v = before_visit from public.fleet_certificate_visits v where v.id = visit);
      assert public.cancel_fleet_certificate_visit(visit, before_visit.updated_at) = visit;
      select * into strict after_visit from public.fleet_certificate_visits where id = visit;
      assert after_visit.status = 'cancelled' and after_visit.updated_at > before_visit.updated_at;
      assert to_jsonb(after_visit) - 'status' - 'updated_at' = to_jsonb(before_visit) - 'status' - 'updated_at',
        'Cancellation changed visit history';
      assert (select a = before_assignment from public.fleet_certificate_visit_providers a where a.visit_id = visit),
        'Cancellation changed the intervention';
      assert (select l = before_link from public.fleet_certificate_provider_links l where l.certificate_id = document),
        'Cancellation changed a document provider link';
      begin
        perform public.cancel_fleet_certificate_visit(visit, after_visit.updated_at);
        raise exception 'Already cancelled visit accepted';
      exception when invalid_parameter_value then
        assert sqlerrm = 'FLEET_CERTIFICATE_VISIT_NOT_EDITABLE';
      end;
      begin
        perform public.update_fleet_certificate_visit(visit, before_visit.updated_at, document, starts, ends, 'Port C', '', '', assignments);
        raise exception 'Concurrent edit restored a cancelled visit';
      exception when invalid_parameter_value then
        assert sqlerrm = 'FLEET_CERTIFICATE_VISIT_NOT_EDITABLE';
      end;
    end if;
    execute 'reset role';
  end loop;

  assert (select c = before_document from public.fleet_certificates c where c.id = document), 'Legacy renewal changed';
  assert (select v = before_sibling from public.fleet_certificate_visits v where v.id = sibling), 'Sibling visit changed';
  assert (select status = 'completed' from public.fleet_certificate_visits where id = completed);
  assert (select status = 'planned' from public.fleet_certificate_visits where id = foreign_visit);
  assert (select count(*) = 3 from public.fleet_certificate_visits where certificate_id = document and status = 'cancelled');
end;
$test$;

rollback;
