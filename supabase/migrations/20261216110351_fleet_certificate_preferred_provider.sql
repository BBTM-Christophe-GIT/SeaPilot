-- A report's author (provider_name) and the next visit's preferred provider are independent.
create unique index if not exists service_providers_company_id_id_idx
  on public.service_providers (company_id, id);

alter table public.fleet_certificates
  add column preferred_provider_id bigint,
  add constraint fleet_certificates_preferred_provider_fkey
    foreign key (company_id, preferred_provider_id)
    references public.service_providers(company_id, id)
    on delete set null (preferred_provider_id);

create index fleet_certificates_preferred_provider_idx
  on public.fleet_certificates (company_id, preferred_provider_id)
  where preferred_provider_id is not null;

-- Keep the seven-argument RPC for older clients and metadata-only edits.
-- An explicit eighth argument sets or clears the preference in the same transaction.
create function public.update_fleet_certificate_document_metadata(
  p_certificate_id bigint,
  p_vessel_id bigint,
  p_category_key text,
  p_category_label text,
  p_document_title text,
  p_issued_on date,
  p_expires_on date,
  p_preferred_provider_id bigint
)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  target_id bigint;
begin
  -- The existing RPC enforces the manager role, locks the document and updates version dates.
  target_id := public.update_fleet_certificate_document_metadata(
    p_certificate_id, p_vessel_id, p_category_key, p_category_label,
    p_document_title, p_issued_on, p_expires_on
  );

  update public.fleet_certificates as certificate
  set preferred_provider_id = p_preferred_provider_id
  where certificate.id = target_id
    and certificate.company_id = public.current_planning_company_id()
    and (p_preferred_provider_id is null or exists (
      select 1 from public.service_providers as provider
      where provider.id = p_preferred_provider_id
        and provider.company_id = certificate.company_id
        and provider.active and provider.merged_into_provider_id is null
    ));

  if not found then
    raise exception using errcode = '22023', message = 'Prestataire introuvable ou inactif pour cette société.';
  end if;
  return target_id;
end;
$$;

revoke all on function public.update_fleet_certificate_document_metadata(
  bigint, bigint, text, text, text, date, date, bigint
) from public, anon;
grant execute on function public.update_fleet_certificate_document_metadata(
  bigint, bigint, text, text, text, date, date, bigint
) to authenticated;

notify pgrst, 'reload schema';
