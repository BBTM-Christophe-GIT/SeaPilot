-- A first upload and later renewals use the same RPC, with real company roles and RLS.
begin;

do $test$
declare
  company bigint;
  other_company bigint;
  ship bigint;
  document bigint;
  other_document bigint;
  foreign_document bigint;
  actor uuid;
  employee bigint;
  profile_role text;
  receipt bigint;
  sequence_no integer := 0;
  expiry date;
  expected_status text;
  object_path text;
  download_name text;
  original_name constant text := 'renewal-fixture-scan.pdf';
begin
  assert to_regprocedure('public.validate_fleet_certificate_renewal(bigint)') is null;
  assert not has_function_privilege('anon',
    'public.submit_fleet_certificate_renewal(bigint,text,text,text,text,bigint,date,date,text)', 'execute');
  select id into strict company from public.companies where code = 'bbtm';
  insert into public.companies(code, name) values ('renewal-test', 'Renewal fixture') returning id into other_company;
  insert into public.fleet_certificates(company_id, title)
    values (other_company, 'Foreign document') returning id into foreign_document;
  insert into public.vessels(company_id, name, acronym, active)
    values (company, 'RENEWAL FIXTURE', 'RNF', true) returning id into ship;

  foreach profile_role in array array['admin', 'direction', 'armement', 'capitaine', 'marin'] loop
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '{}', true);
    actor := gen_random_uuid();
    insert into auth.users(id, email) values (actor, actor::text || '@example.invalid');
    insert into public.profiles(id, email, display_name, active_company_id)
      values (actor, actor::text || '@example.invalid', 'Renewal ' || profile_role, company);
    insert into public.company_memberships(company_id, user_id, active)
      values (company, actor, true) on conflict (company_id, user_id) do update set active = true;
    insert into public.user_roles(user_id, company_id, role_key) values (actor, company, profile_role);
    if profile_role in ('capitaine', 'marin') then
      insert into public.people(company_id, user_id, first_name, last_name, function_label, sailor_number, active)
        values (company, actor, 'Renewal', 'Fixture', profile_role, actor::text, true) returning id into employee;
      insert into public.planning_assignments(company_id, vessel_id, crew_person_id, starts_on, ends_on, assignment_role, confirmation_status)
        values (company, ship, employee, current_date - 1, current_date + 1, profile_role, 'confirmed');
    end if;
    perform set_config('request.jwt.claim.sub', actor::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', actor, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';

    if profile_role = 'admin' then
      document := public.create_fleet_certificate_line(ship, '04-assurance', '04 - Assurance', 'Renewal fixture');
      assert (select status = 'missing' and current_version_no = 0 from public.fleet_certificates where id = document);
    end if;
    object_path := company || '/RNF/' || document || '/renewals/' || profile_role || '.pdf';
    download_name := 'RNF - ' || profile_role || '.pdf';

    if profile_role in ('capitaine', 'marin') then
      assert exists (
        select 1 from public.fleet_certificates c
        join public.fleet_certificate_versions v on v.certificate_id = c.id and v.is_current
        where c.id = document and v.id = receipt and c.storage_path = v.storage_path
      ), profile_role || ' cannot read the latest upload on the assigned vessel';
      begin
        perform public.submit_fleet_certificate_renewal(
          document, original_name, download_name, object_path, 'application/pdf', 100, current_date, null
        );
        raise exception 'Onboard role replaced a document';
      exception when insufficient_privilege then null;
      end;
    else
      sequence_no := sequence_no + 1;
      case profile_role
        when 'admin' then expiry := current_date + 91; expected_status := 'valid';
        when 'direction' then expiry := current_date - 1; expected_status := 'expired';
        when 'armement' then expiry := current_date + 90; expected_status := 'renew_due';
      end case;
      receipt := public.submit_fleet_certificate_renewal(
        document, original_name, download_name, object_path, 'application/pdf', 100,
        current_date - 10, expiry, '  Renewal notes  '
      );
      assert exists (
        select 1 from public.fleet_certificates c
        join public.fleet_certificate_versions v on v.certificate_id = c.id
        where c.id = document and c.status = expected_status and c.workflow_status = 'document_received'
          and c.current_version_no = sequence_no and c.renewal_notes = 'Renewal notes'
          and c.issued_on = current_date - 10 and c.expires_on = expiry and c.alarm_on = expiry - 90
          and c.storage_bucket = 'fleet-certificates' and c.storage_path = object_path and c.file_name = download_name
          and c.file_size_bytes = 100 and c.mime_type = 'application/pdf'
          and v.id = receipt and v.is_current and v.status = 'active' and v.version_no = sequence_no
          and v.issued_on = c.issued_on and v.expires_on = c.expires_on and v.storage_path = c.storage_path
          and v.original_file_name = original_name and v.normalized_file_name = c.file_name
          and v.uploaded_by = actor and v.validated_by is null and v.validated_at is null
      ), 'Upload did not immediately become current for ' || profile_role;
      assert (select count(*) = sequence_no - 1 from public.fleet_certificate_versions
        where certificate_id = document and status = 'archived' and not is_current and version_no < sequence_no);
      assert exists (select 1 from public.fleet_certificate_renewal_events
        where certificate_id = document and version_id = receipt and event_type = 'document_received'
          and notes = 'Renewal notes' and created_by = actor);
    end if;

    if profile_role = 'admin' then
      -- Scanners commonly produce the same original filename for unrelated documents.
      other_document := public.create_fleet_certificate_line(ship, '04-assurance', '04 - Assurance', 'Another document');
      perform public.submit_fleet_certificate_renewal(other_document, original_name, 'RNF - Other.pdf',
        company || '/RNF/' || other_document || '/renewals/other.pdf', 'application/pdf', 100, current_date, null);
      assert (select status = 'valid' and expires_on is null and alarm_on is null and current_version_no = 1
        from public.fleet_certificates where id = other_document);
      begin
        perform public.submit_fleet_certificate_renewal(document, original_name, download_name,
          other_company || '/RNF/' || document || '/renewals/other.pdf', 'application/pdf', 100, current_date, null);
        raise exception 'Foreign storage path accepted';
      exception when insufficient_privilege then null;
      end;
      begin
        perform public.submit_fleet_certificate_renewal(foreign_document, original_name, download_name,
          other_company || '/RNF/' || foreign_document || '/renewals/other.pdf', 'application/pdf', 100, current_date, null);
        raise exception 'Foreign certificate updated';
      exception when insufficient_privilege then null;
      end;
      begin
        perform public.submit_fleet_certificate_renewal(document, original_name, download_name,
          object_path || '-invalid.pdf', 'application/pdf', 100, current_date, current_date - 1);
        raise exception 'Inverted dates accepted';
      exception when invalid_datetime_format then null;
      end;
      -- Neither a stale client nor a direct table update may recreate the old step.
      begin
        update public.fleet_certificates set status = 'pending_validation' where id = document;
        raise exception 'Legacy certificate status accepted';
      exception when check_violation then null;
      end;
      begin
        update public.fleet_certificates set workflow_status = 'pending_validation' where id = document;
        raise exception 'Legacy workflow status accepted';
      exception when check_violation then null;
      end;
      begin
        update public.fleet_certificate_versions set status = 'pending_validation' where id = receipt;
        raise exception 'Legacy version status accepted';
      exception when check_violation then null;
      end;
      assert (select is_current and status = 'active' from public.fleet_certificate_versions where id = receipt);
    end if;
    execute 'reset role';
  end loop;

  assert (select count(*) = 3 from public.fleet_certificate_versions where certificate_id = document);
  assert (select count(*) = 3 from public.fleet_certificate_renewal_events where certificate_id = document);
end;
$test$;

rollback;
