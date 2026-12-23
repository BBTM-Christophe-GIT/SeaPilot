begin;

-- As in hr_employment_contract_pdf_signer_test.sql, local Storage policies refer
-- to project metadata across buckets. The fixture grants disappear on rollback.
do $$
declare reference_table text;
begin
  foreach reference_table in array array['project_billing_documents','project_generated_documents','contract_documents'] loop
    assert (select relrowsecurity from pg_class where oid=('public.'||reference_table)::regclass),
      'Project metadata RLS must remain enabled for the CDD fixture';
  end loop;
end $$;
grant select on public.project_billing_documents,public.project_generated_documents,public.contract_documents to authenticated;

-- Every attempt uses a new private PDF to exercise the metadata constraints specifically.
create function pg_temp.issue_test_contract(company bigint, person bigint, kind text, payload jsonb)
returns void language plpgsql security invoker as $$
declare
  path text := company || '/people/' || person || '/' || gen_random_uuid() || '.pdf';
begin
  insert into storage.objects(bucket_id,name,metadata)
    values('hr-employment-contracts',path,'{"mimetype":"application/pdf","size":100}');
  insert into public.hr_employment_contracts(company_id,person_id,contract_type,title,file_name,storage_path,file_size_bytes,input_data)
    values(company,person,kind,'Test','Test.pdf',path,100,payload);
end $$;
grant execute on function pg_temp.issue_test_contract(bigint,bigint,text,jsonb) to authenticated;

do $$
declare
  company bigint;
  person bigint;
  other_person bigint;
  actor uuid := gen_random_uuid();
  first_renewal jsonb := '{"documentKind":"cdd-renewal","renewalNumber":1,
    "originalStartDate":"2026-07-01","previousEndDate":"2026-12-31",
    "renewalStartDate":"2027-01-01","renewedEndDate":"2027-03-31"}';
  second_renewal jsonb := first_renewal || '{"renewalNumber":2,"previousEndDate":"2027-03-31",
    "renewalStartDate":"2027-04-01","renewedEndDate":"2027-06-30"}';
  payload jsonb;
  failed_constraint text;
begin
  select id into strict company from public.companies where code = 'bbtm';
  insert into auth.users(id,email) values(actor,'cdd-renewal-test@example.invalid');
  insert into public.profiles(id,email,display_name,active_company_id)
    values(actor,'cdd-renewal-test@example.invalid','Renewal fixture',company);
  insert into public.user_roles(user_id,company_id,role_key) values(actor,company,'admin');
  insert into public.people(company_id,first_name,last_name,active)
    values(company,'First','Fixture',true) returning id into person;
  insert into public.people(company_id,first_name,last_name,active)
    values(company,'Other','Fixture',true) returning id into other_person;
  perform set_config('request.jwt.claim.sub',actor::text,true);
  perform set_config('request.jwt.claims',json_build_object('sub',actor,'role','authenticated')::text,true);
  execute 'set local role authenticated';

  perform pg_temp.issue_test_contract(company,person,'CDI','{}');
  perform pg_temp.issue_test_contract(company,person,'CDD','{}');
  perform pg_temp.issue_test_contract(company,person,'CDD',first_renewal);
  perform pg_temp.issue_test_contract(company,person,'CDD',second_renewal);
  perform pg_temp.issue_test_contract(company,other_person,'CDD',second_renewal);
  perform pg_temp.issue_test_contract(company,person,'CDD',first_renewal || '{"originalStartDate":"2028-01-01",
    "previousEndDate":"2028-02-28","renewalStartDate":"2028-02-29","renewedEndDate":"2028-02-29"}');

  foreach payload in array array[
    first_renewal || '{"renewedEndDate":"2027-04-30"}',
    second_renewal || '{"renewalNumber":2.0}'
  ] loop
    begin
      perform pg_temp.issue_test_contract(company,person,'CDD',payload);
      raise exception 'Duplicate renewal number accepted';
    exception when unique_violation then
      get stacked diagnostics failed_constraint = constraint_name;
      assert failed_constraint = 'hr_cdd_renewal_number_uidx';
    end;
  end loop;

  foreach payload in array array[
    second_renewal || '{"renewalNumber":3}',
    first_renewal || '{"renewalNumber":"1"}',
    first_renewal - 'renewalNumber',
    first_renewal - 'originalStartDate',
    first_renewal || '{"originalStartDate":"2026-7-01"}',
    first_renewal || '{"originalStartDate":"2026-02-29"}',
    first_renewal || '{"originalStartDate":"2027-01-01"}',
    first_renewal || '{"previousEndDate":null}',
    first_renewal || '{"renewalStartDate":"2027-01-02"}',
    first_renewal || '{"renewedEndDate":"2026-12-31"}'
  ] loop
    begin
      perform pg_temp.issue_test_contract(company,person,'CDD',payload);
      raise exception 'Invalid renewal accepted';
    exception when check_violation then
      get stacked diagnostics failed_constraint = constraint_name;
      assert failed_constraint = 'hr_cdd_renewal_check';
    end;
  end loop;
  begin
    perform pg_temp.issue_test_contract(company,person,'CDI',first_renewal);
    raise exception 'Renewal on a CDI accepted';
  exception when check_violation then
    get stacked diagnostics failed_constraint = constraint_name;
    assert failed_constraint = 'hr_cdd_renewal_check';
  end;
  execute 'reset role';
end $$;
select 'PASS: CDD renewal numbers, dates and unique filing per employee and initial CDD' as result;
rollback;
