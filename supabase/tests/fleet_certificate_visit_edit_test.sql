-- Real company memberships and API roles. Every change is rolled back.
begin;

do $test$
declare
  company bigint;
  other_company bigint;
  vessel bigint;
  certificate bigint;
  other_certificate bigint;
  foreign_certificate bigint;
  provider_a bigint;
  provider_b bigint;
  foreign_provider bigint;
  specialty_a bigint;
  specialty_b bigint;
  another_specialty bigint;
  foreign_specialty bigint;
  contact_a bigint;
  actor uuid;
  profile_role text;
  visit bigint;
  sibling bigint;
  original public.fleet_certificate_visits%rowtype;
  existing public.fleet_certificate_visit_providers%rowtype;
  token timestamptz;
  starts timestamptz := '2031-02-20 09:00+01';
  ends timestamptz := '2031-02-20 11:00+01';
  first_assignment jsonb;
  second_assignment jsonb;
  changed jsonb;
  added jsonb;
  invalid jsonb;
  closed_status text;
begin
  assert not has_function_privilege('anon',
    'public.update_fleet_certificate_visit(bigint,timestamptz,bigint,timestamptz,timestamptz,text,text,text,jsonb)', 'execute');
  assert not has_function_privilege('authenticated',
    'private.write_fleet_certificate_visit(boolean,bigint,timestamptz,bigint,timestamptz,timestamptz,text,text,text,jsonb)', 'execute');

  select id into strict company from public.companies where code = 'bbtm';
  insert into public.companies(code, name) values ('visit-edit-test', 'Visit edit fixture') returning id into other_company;
  insert into public.vessels(company_id, name, acronym, active)
    values (company, 'VISIT EDIT FIXTURE', 'VEF', true) returning id into vessel;
  insert into public.fleet_certificates(company_id, vessel_id, title)
    values (company, vessel, 'Visit edit fixture') returning id into certificate;
  insert into public.fleet_certificates(company_id, vessel_id, title)
    values (company, vessel, 'Another document') returning id into other_certificate;
  insert into public.fleet_certificates(company_id, title)
    values (other_company, 'Foreign document') returning id into foreign_certificate;

  insert into public.service_providers(company_id, name) values (company, 'Visit A') returning id into provider_a;
  insert into public.service_providers(company_id, name) values (company, 'Visit B') returning id into provider_b;
  insert into public.service_providers(company_id, name) values (other_company, 'Visit C') returning id into foreign_provider;
  insert into public.service_provider_specialties(company_id, provider_id, name)
    values (company, provider_a, 'A') returning id into specialty_a;
  insert into public.service_provider_specialties(company_id, provider_id, name)
    values (company, provider_b, 'B') returning id into specialty_b;
  insert into public.service_provider_specialties(company_id, provider_id, name)
    values (company, provider_b, 'B2') returning id into another_specialty;
  insert into public.service_provider_specialties(company_id, provider_id, name)
    values (other_company, foreign_provider, 'C') returning id into foreign_specialty;
  insert into public.service_provider_contacts(company_id, provider_id, full_name, email)
    values (company, provider_a, 'Contact A', 'contact-a@example.invalid') returning id into contact_a;
  first_assignment := jsonb_build_object('providerId', provider_a, 'specialtyId', specialty_a, 'contactId', contact_a,
    'scheduledStart', starts, 'scheduledEnd', ends);
  second_assignment := jsonb_build_object('providerId', provider_b, 'specialtyId', specialty_b,
    'scheduledStart', starts + interval '30 minutes', 'scheduledEnd', ends);
  changed := first_assignment || jsonb_build_object('contactId', null,
    'scheduledStart', starts + interval '1 day', 'scheduledEnd', ends + interval '1 day');
  added := changed || jsonb_build_object('providerId', provider_b, 'specialtyId', another_specialty);

  foreach profile_role in array array['admin', 'direction', 'armement', 'capitaine', 'marin'] loop
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '{}', true);
    actor := gen_random_uuid();
    insert into auth.users(id, email) values (actor, actor::text || '@example.invalid');
    insert into public.profiles(id, email, display_name, active_company_id)
      values (actor, actor::text || '@example.invalid', 'Visit fixture ' || profile_role, company);
    insert into public.company_memberships(company_id, user_id, active)
      values (company, actor, true) on conflict (company_id, user_id) do update set active = true;
    insert into public.user_roles(user_id, company_id, role_key) values (actor, company, profile_role);

    if profile_role = 'armement' then
      update public.fleet_certificate_visits set status = 'confirmed' where id = visit;
    end if;
    perform set_config('request.jwt.claim.sub', actor::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', actor, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';

    if profile_role = 'admin' then
      visit := public.save_fleet_certificate_visit(certificate, starts, ends, 'Port A', 'Visit A', '',
        jsonb_build_array(first_assignment, second_assignment));
      sibling := public.save_fleet_certificate_visit(certificate, starts, ends, 'Port A', 'Visit B', '',
        jsonb_build_array(second_assignment));
      select * into strict original from public.fleet_certificate_visits where id = visit;
      select * into strict existing from public.fleet_certificate_visit_providers
        where visit_id = visit and provider_id = provider_a;
      token := original.updated_at;
      assert original.created_by = actor and original.status = 'planned';
      foreach invalid in array array[
        jsonb_build_array(first_assignment || jsonb_build_object('contactId', null), first_assignment),
        jsonb_build_array(first_assignment, second_assignment || jsonb_build_object('contactId', contact_a)),
        jsonb_build_array(first_assignment, second_assignment || jsonb_build_object('specialtyId', specialty_a)),
        jsonb_build_array(first_assignment, second_assignment ||
          jsonb_build_object('providerId', foreign_provider, 'specialtyId', foreign_specialty)),
        jsonb_build_array(first_assignment, changed), '[]'::jsonb
      ] loop
        begin
          perform public.update_fleet_certificate_visit(visit, token, certificate, starts, ends, 'Invalid', '', '', invalid);
          raise exception 'Invalid assignments accepted: %', invalid;
        exception when invalid_parameter_value then
          assert sqlerrm in ('FLEET_CERTIFICATE_VISIT_DUPLICATE_PROVIDER', 'FLEET_CERTIFICATE_VISIT_INVALID',
            'FLEET_CERTIFICATE_VISIT_PROVIDER_INVALID', 'FLEET_CERTIFICATE_VISIT_SCHEDULE_INVALID'), sqlerrm;
        end;
      end loop;
      assert (select v = original from public.fleet_certificate_visits v where v.id = visit), 'Failed edit changed visit';
      assert (select count(*) = 2 from public.fleet_certificate_visit_providers where visit_id = visit), 'Failed edit changed assignments';
      assert (select a = existing from public.fleet_certificate_visit_providers a where a.id = existing.id),
        'Failed edit lost the original contact';
      begin
        perform public.update_fleet_certificate_visit(visit, token, other_certificate, starts, ends, '', '', '', jsonb_build_array(first_assignment));
        raise exception 'Reassigned visit to a different certificate';
      exception when insufficient_privilege then null;
      end;
      begin
        perform public.update_fleet_certificate_visit(visit, token, foreign_certificate, starts, ends, '', '', '', jsonb_build_array(first_assignment));
        raise exception 'Reassigned visit to another company';
      exception when insufficient_privilege then null;
      end;
      begin
        perform public.update_fleet_certificate_visit(null, token, certificate, starts, ends, '', '', '', jsonb_build_array(first_assignment));
        raise exception 'Null edit ID created a new visit';
      exception when insufficient_privilege then null;
      end;
      begin
        perform public.update_fleet_certificate_visit(visit, null, certificate, starts, ends, '', '', '', jsonb_build_array(first_assignment));
        raise exception 'An update bypassed the version check';
      exception when sqlstate 'PT409' then
        assert sqlerrm = 'FLEET_CERTIFICATE_VISIT_CONFLICT';
      end;
      assert visit = public.update_fleet_certificate_visit(visit, token, certificate, starts, ends, 'Port A', 'Updated', '',
        jsonb_build_array(first_assignment, second_assignment));
    elsif profile_role in ('direction', 'armement') then
      select updated_at into strict token from public.fleet_certificate_visits where id = visit;
      assert token > original.updated_at;
      assert visit = public.update_fleet_certificate_visit(
        visit, token, certificate, starts + interval '1 day', ends + interval '1 day',
        ' Port B ', ' Visit C ', ' Updated notes ',
        case when profile_role = 'direction' then jsonb_build_array(changed) else jsonb_build_array(changed, added) end
      );
      assert exists (
        select 1 from public.fleet_certificate_visits v
        where v.id = visit and v.created_by = original.created_by and v.created_at = original.created_at
          and v.status = case profile_role when 'direction' then 'planned' else 'confirmed' end
          and v.certificate_id = certificate and v.updated_at > token
          and v.scheduled_start = starts + interval '1 day' and v.scheduled_end = ends + interval '1 day'
          and v.location = 'Port B' and v.purpose = 'Visit C' and v.notes = 'Updated notes'
      ), 'Edit lost visit metadata or did not update schedule';
      assert (select count(*) = case when profile_role = 'direction' then 1 else 2 end
        from public.fleet_certificate_visit_providers where visit_id = visit);
      assert not exists (select 1 from public.fleet_certificate_visit_providers
        where visit_id = visit and specialty_id = specialty_b), 'Old assignment was not removed';
      assert exists (
        select 1 from public.fleet_certificate_visit_providers
        where visit_id = visit and id = existing.id and created_at = existing.created_at and contact_id is null
          and scheduled_start = starts + interval '1 day' and scheduled_end = ends + interval '1 day'
      ), 'Edited assignment lost identity or schedule';
      assert exists (select 1 from public.fleet_certificate_visit_providers where visit_id = sibling and provider_id = provider_b);
      assert (select count(*) = case when profile_role = 'direction' then 2 else 3 end
        from public.fleet_certificate_provider_links where certificate_id = certificate);
      if profile_role = 'armement' then
        assert exists (select 1 from public.fleet_certificate_visit_providers
          where visit_id = visit and provider_id = provider_b and specialty_id = another_specialty);
      end if;
      begin
        perform public.update_fleet_certificate_visit(visit, token, certificate, starts, ends, '', '', '', jsonb_build_array(first_assignment));
        raise exception 'Stale edit accepted';
      exception when sqlstate 'PT409' then
        assert sqlerrm = 'FLEET_CERTIFICATE_VISIT_CONFLICT';
      end;
      select updated_at into strict token from public.fleet_certificate_visits where id = visit;
      foreach closed_status in array array['cancelled', 'completed'] loop
        execute 'reset role';
        update public.fleet_certificate_visits set status = closed_status where id = sibling;
        execute 'set local role authenticated';
        begin
          perform public.update_fleet_certificate_visit(sibling, token, certificate, starts, ends, '', '', '', jsonb_build_array(first_assignment));
          raise exception 'Closed visit edited';
        exception when invalid_parameter_value then
          assert sqlerrm = 'FLEET_CERTIFICATE_VISIT_NOT_EDITABLE';
        end;
      end loop;
    else
      begin
        perform public.update_fleet_certificate_visit(visit, token, certificate, starts, ends, '', '', '', jsonb_build_array(first_assignment));
        raise exception 'Onboard role edited visit';
      exception when insufficient_privilege then
        assert sqlerrm = 'FLEET_CERTIFICATE_VISIT_PERMISSION_DENIED';
      end;
    end if;
    execute 'reset role';
  end loop;
  assert (select count(*) = 2 from public.fleet_certificate_visits where certificate_id = certificate);
end;
$test$;

rollback;
