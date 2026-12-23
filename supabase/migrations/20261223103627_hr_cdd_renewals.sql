-- Only renewal PDFs carry these fields. Initial CDD/CDI documents keep their existing format.
alter table public.hr_employment_contracts add constraint hr_cdd_renewal_check check (
  input_data->>'documentKind' is distinct from 'cdd-renewal'
  or (
    contract_type = 'CDD'
    and input_data->'renewalNumber' in ('1'::jsonb, '2'::jsonb)
    and case when
      input_data->>'originalStartDate' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      and input_data->>'previousEndDate' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      and input_data->>'renewalStartDate' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      and input_data->>'renewedEndDate' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      and pg_input_is_valid(input_data->>'originalStartDate', 'date')
      and pg_input_is_valid(input_data->>'previousEndDate', 'date')
      and pg_input_is_valid(input_data->>'renewalStartDate', 'date')
      and pg_input_is_valid(input_data->>'renewedEndDate', 'date')
    then
      (input_data->>'originalStartDate')::date <= (input_data->>'previousEndDate')::date
      and (input_data->>'renewalStartDate')::date = (input_data->>'previousEndDate')::date + 1
      and (input_data->>'renewedEndDate')::date >= (input_data->>'renewalStartDate')::date
    else false end
  ) is true
);

-- A first renewal may have been signed outside SeaPilot. Each number can be filed
-- once per initial CDD, including when two sessions generate it simultaneously.
create unique index hr_cdd_renewal_number_uidx on public.hr_employment_contracts (
  company_id, person_id, (input_data->>'originalStartDate'), (input_data->'renewalNumber')
) where input_data->>'documentKind' = 'cdd-renewal';
