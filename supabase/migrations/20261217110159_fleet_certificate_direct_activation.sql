-- Keep the upload and its version receipt atomic. No human validation is
-- recorded for a direct upload or for the promotion of an earlier submission.
lock table public.fleet_certificates, public.fleet_certificate_versions in share row exclusive mode;

drop function public.validate_fleet_certificate_renewal(bigint);

create or replace function public.submit_fleet_certificate_renewal(
  p_certificate_id bigint,
  p_original_file_name text,
  p_normalized_file_name text,
  p_storage_path text,
  p_mime_type text,
  p_file_size_bytes bigint,
  p_issued_on date,
  p_expires_on date,
  p_notes text default null
)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  company bigint := public.current_planning_company_id();
  next_version_no integer;
  uploaded public.fleet_certificate_versions%rowtype;
begin
  if company is null or not public.has_any_role(array['admin', 'direction', 'armement']) then
    raise exception using errcode = '42501', message = 'Accès refusé.';
  end if;

  -- Serialize uploads before allocating the version number or archiving the previous file.
  perform 1 from public.fleet_certificates
  where id = p_certificate_id and company_id = company
  for update;
  if not found then
    raise exception using errcode = '42501', message = 'Certificat introuvable ou inaccessible.';
  end if;
  if p_issued_on is null then
    raise exception using errcode = '22007', message = 'La date d’émission du document est obligatoire.';
  end if;
  if p_expires_on < p_issued_on then
    raise exception using errcode = '22007', message = 'La date d’échéance ne peut pas être antérieure à la date d’émission.';
  end if;
  if nullif(btrim(p_original_file_name), '') is null or nullif(btrim(p_normalized_file_name), '') is null then
    raise exception using errcode = '22023', message = 'Le nom du document est obligatoire.';
  end if;
  if p_storage_path is null or p_storage_path not like company::text || '/_%' then
    raise exception using errcode = '42501', message = 'Le chemin de stockage ne correspond pas à la société.';
  end if;

  select coalesce(max(version_no), 0) + 1 into next_version_no
  from public.fleet_certificate_versions
  where certificate_id = p_certificate_id and company_id = company;

  update public.fleet_certificate_versions
  set is_current = false, status = 'archived'
  where certificate_id = p_certificate_id and company_id = company and is_current;

  insert into public.fleet_certificate_versions (
    company_id, certificate_id, version_no, status, original_file_name,
    normalized_file_name, storage_bucket, storage_path, mime_type,
    file_size_bytes, issued_on, expires_on, is_current, source_label, uploaded_by
  ) values (
    company, p_certificate_id, next_version_no, 'active', btrim(p_original_file_name),
    btrim(p_normalized_file_name), 'fleet-certificates', p_storage_path, nullif(btrim(p_mime_type), ''),
    p_file_size_bytes, p_issued_on, p_expires_on, true, 'seapilot', auth.uid()
  ) returning * into uploaded;

  -- The company-wide original_file_name on the certificate is a SharePoint
  -- import key. The scanner's original name belongs to the individual version.
  update public.fleet_certificates
  set status = case
        when uploaded.expires_on < current_date then 'expired'
        when uploaded.expires_on <= current_date + 90 then 'renew_due'
        else 'valid'
      end,
      issued_on = uploaded.issued_on,
      expires_on = uploaded.expires_on,
      alarm_on = uploaded.expires_on - 90,
      file_name = uploaded.normalized_file_name,
      storage_bucket = uploaded.storage_bucket,
      storage_path = uploaded.storage_path,
      mime_type = uploaded.mime_type,
      file_size_bytes = uploaded.file_size_bytes,
      source_label = uploaded.source_label,
      file_url = null,
      workflow_status = 'document_received',
      current_version_no = uploaded.version_no,
      renewal_notes = nullif(btrim(p_notes), ''),
      renewed_at = uploaded.created_at,
      updated_at = now()
  where id = p_certificate_id and company_id = company;

  insert into public.fleet_certificate_renewal_events (
    company_id, certificate_id, version_id, event_type, notes, created_by
  ) values (
    company, p_certificate_id, uploaded.id, 'document_received', nullif(btrim(p_notes), ''), auth.uid()
  );

  return uploaded.id;
end;
$$;

revoke all on function public.submit_fleet_certificate_renewal(bigint, text, text, text, text, bigint, date, date, text) from public, anon;
grant execute on function public.submit_fleet_certificate_renewal(bigint, text, text, text, text, bigint, date, date, text) to authenticated;

-- Select only the latest submission per document. A stale submission must
-- never displace a newer current version, even if the parent is out of sync.
create temporary table fleet_renewals_to_activate on commit drop as
select distinct on (v.certificate_id) v.certificate_id, v.id, v.company_id
from public.fleet_certificate_versions v
join public.fleet_certificates c on c.id = v.certificate_id and c.company_id = v.company_id
where v.status = 'pending_validation'
  and v.storage_bucket = 'fleet-certificates'
  and v.storage_path like v.company_id::text || '/_%'
  and v.version_no >= c.current_version_no
  and not exists (
    select 1 from public.fleet_certificate_versions newer
    where newer.certificate_id = v.certificate_id and newer.is_current and newer.version_no > v.version_no
  )
order by v.certificate_id, v.version_no desc;

-- Release the partial unique index on is_current before activating the winners.
update public.fleet_certificate_versions v
set is_current = false, status = 'archived'
where v.status = 'pending_validation' or (v.is_current and exists (
  select 1 from fleet_renewals_to_activate a
  where a.certificate_id = v.certificate_id and a.company_id = v.company_id
));

with activated as (
  update public.fleet_certificate_versions v
  set is_current = true, status = 'active'
  from fleet_renewals_to_activate a
  where v.id = a.id
  returning v.*
)
update public.fleet_certificates c
set status = case
      when v.expires_on < current_date then 'expired'
      when v.expires_on <= current_date + 90 then 'renew_due'
      else 'valid'
    end,
    issued_on = v.issued_on,
    expires_on = v.expires_on,
    alarm_on = v.expires_on - 90,
    file_name = v.normalized_file_name,
    storage_bucket = v.storage_bucket,
    storage_path = v.storage_path,
    mime_type = v.mime_type,
    file_size_bytes = v.file_size_bytes,
    source_label = v.source_label,
    file_url = null,
    workflow_status = case when c.workflow_status in ('planned', 'requested', 'cancelled')
      then c.workflow_status else 'document_received' end,
    current_version_no = v.version_no,
    renewed_at = v.created_at,
    updated_at = now()
from activated v
where c.id = v.certificate_id and c.company_id = v.company_id;

-- Some imported rows have only a status, with no submitted version.
update public.fleet_certificates
set status = case
      when nullif(storage_path, '') is null and nullif(file_url, '') is null then 'missing'
      when expires_on < current_date then 'expired'
      when expires_on <= current_date + 90 then 'renew_due'
      else 'valid'
    end,
    workflow_status = case
      when workflow_status <> 'pending_validation' then workflow_status
      when nullif(storage_path, '') is null and nullif(file_url, '') is null then 'not_started'
      else 'document_received'
    end,
    updated_at = now()
where status = 'pending_validation' or workflow_status = 'pending_validation';

alter table public.fleet_certificates
  drop constraint fleet_certificates_status_check,
  add constraint fleet_certificates_status_check check (status in ('valid', 'renew_due', 'expired', 'missing')),
  drop constraint fleet_certificates_workflow_status_check,
  add constraint fleet_certificates_workflow_status_check check (workflow_status in (
    'not_started', 'due', 'planned', 'requested', 'document_received', 'validated', 'cancelled'
  ));
alter table public.fleet_certificate_versions
  drop constraint fleet_certificate_versions_status_check,
  add constraint fleet_certificate_versions_status_check check (status in ('active', 'archived', 'rejected'));

notify pgrst, 'reload schema';
