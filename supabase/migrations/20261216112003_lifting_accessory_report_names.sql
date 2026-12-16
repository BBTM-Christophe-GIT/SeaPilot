-- The public filename follows the snapshot used to generate the report. The
-- storage key and the original uploaded name are independent of this label.
create function private.lifting_accessory_report_filename(report public.lifting_inspections)
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(nullif(report.vessel_snapshot->>'acronym', ''),
                  nullif(report.vessel_snapshot->>'name', ''), report.vessel_id::text)
    || ' - Registre des Accessoires de Levage - ' || to_char(report.issued_on, 'YYYY-MM-DD')
    || ' - LEV-' || report.id || '.pdf';
$$;

revoke all on function private.lifting_accessory_report_filename(public.lifting_inspections)
  from public, anon, authenticated;

-- Keep the publication checks, private blob lookup and retirement trigger.
-- Normalize the download name even if an older client supplies the previous title.
create or replace function public.publish_lifting_inspection(
  p_id bigint, p_revision integer, p_storage_path text, p_file_name text, p_file_size bigint
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.lifting_inspections%rowtype;
  cert bigint;
  category text;
  label text;
  title_text text;
  download_name text;
begin
  select * into r from public.lifting_inspections where id=p_id for update;
  if r.id is null or r.company_id<>public.current_planning_company_id() or not public.has_any_role(array['admin','direction','armement'])
    then raise exception using errcode='42501',message='La finalisation est réservée à la Direction, à l’Armement et aux administrateurs.'; end if;
  if r.status='published' then return r.certificate_id; end if;
  if r.revision is distinct from p_revision then raise exception 'Le contrôle a changé. Rechargez-le pour générer le rapport à jour.'; end if;
  if not exists(select 1 from public.lifting_inspection_entries where inspection_id=r.id) or exists(
    select 1 from public.lifting_inspection_entries e where e.inspection_id=r.id and
      not public.lifting_entry_ready(e.item_snapshot,e.condition,e.checks,e.observations)
  ) then raise exception 'Terminez tous les contrôles et renseignez les observations pour chaque réserve.'; end if;
  if p_file_size is null or p_file_size<=0 or p_file_size>52428800 or nullif(btrim(p_file_name),'') is null
    or p_storage_path not like r.company_id::text||'/'||coalesce(nullif(r.vessel_snapshot->>'acronym',''),r.vessel_id::text)||'/lifting/'||r.id::text||'/'||r.revision::text||'-%'
    or not exists(select 1 from document_blob_private.objects() where bucket_id='fleet-certificates' and name=p_storage_path and metadata->>'mimetype'='application/pdf' and (metadata->>'size')::bigint=p_file_size)
  then raise exception 'Le PDF doit être stocké sous le navire et la version de ce contrôle.'; end if;

  if r.kind = 'lifting' then
    category := '08-3-accessoires-levage';
    label := '08.3 - Accessoires de levage';
    title_text := 'Registre des Accessoires de Levage';
    download_name := private.lifting_accessory_report_filename(r);
  else
    category := '08-5-remorques';
    label := '08.5 - Remorques';
    title_text := 'Registre de suivi des remorques';
    download_name := p_file_name;
  end if;
  cert := public.create_fleet_certificate_document(
    r.vessel_id, category, label, title_text, p_file_name, download_name,
    p_storage_path, 'application/pdf', p_file_size, r.issued_on, r.expires_on
  );
  update public.fleet_certificates set provider_name=r.inspector_name,notes='Rapport annuel Levage n° '||r.id||'. Consulter les conclusions et réserves du PDF.' where id=cert;
  update public.lifting_inspections set status='published',certificate_id=cert,storage_path=p_storage_path,published_at=clock_timestamp(),published_by=auth.uid(),updated_at=clock_timestamp() where id=r.id;
  return cert;
end;
$$;

-- Only publications still pointing at their own PDF may change the fleet
-- listing. The same rule covers the linked SUROIT import, even when archived.
-- Keep original_file_name (also the SharePoint import key), all storage
-- references, signatures, historical dates and is_active_fleet untouched.
with renamed as (
  update public.fleet_certificates c
  set title = 'Registre des Accessoires de Levage',
      document_title = 'Registre des Accessoires de Levage',
      file_name = private.lifting_accessory_report_filename(i),
      updated_at = clock_timestamp()
  from public.lifting_inspections i
  where i.kind = 'lifting' and i.status = 'published'
    and i.company_id = c.company_id and i.vessel_id = c.vessel_id and i.certificate_id = c.id
    and c.category_key = '08-3-accessoires-levage'
    and c.storage_bucket = 'fleet-certificates' and c.storage_path = i.storage_path
    and lower(btrim(coalesce(nullif(c.document_title, ''), c.title)))
      ~ '^registre des apparaux de levage( - [0-9]{4})?$'
  returning c.id, c.company_id, c.storage_bucket, c.storage_path, c.file_name
)
update public.fleet_certificate_versions v
set normalized_file_name = r.file_name
from renamed r
where v.company_id = r.company_id and v.certificate_id = r.id
  and v.storage_bucket = r.storage_bucket and v.storage_path = r.storage_path;
