-- publish_lifting_inspection already uploads and validates the private PDF, then
-- creates a certificate and its current version in the same transaction.
-- Retire only the fleet listing. The original inspection, certificate FK, version,
-- file and any attached findings must remain intact for historical consultation.
create function private.retire_previous_lifting_reports(p_company bigint, p_vessel bigint, p_kind text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  latest public.lifting_inspections%rowtype;
  category text;
  legacy_title text;
begin
  if p_kind = 'lifting' then
    category := '08-3-accessoires-levage';
    legacy_title := '^(registre|contrôle interne) des apparaux de levage( - [0-9]{4})?$';
  elsif p_kind = 'towing' then
    category := '08-5-remorques';
    legacy_title := '^(registre( de suivi)?|contrôle interne) des remorques( - [0-9]{4})?$';
  else
    return;
  end if;

  -- Publications of different inspections may race. Re-read the winner after
  -- acquiring the lock. A late entry for a past visit cannot displace it.
  perform pg_advisory_xact_lock(hashtextextended(
    'lifting-report:' || p_company || ':' || p_vessel || ':' || p_kind, 0));

  select i.* into latest
  from public.lifting_inspections i
  join public.fleet_certificates c on c.id = i.certificate_id
    and c.company_id = i.company_id and c.vessel_id = i.vessel_id
    and c.is_active_fleet and c.category_key = category
    and c.storage_bucket = 'fleet-certificates' and c.storage_path = i.storage_path
  where i.company_id = p_company and i.vessel_id = p_vessel
    and i.kind = p_kind and i.status = 'published'
  order by i.issued_on desc, i.published_at desc, i.id desc
  limit 1;

  if not found then return; end if;

  update public.fleet_certificates c
  set is_active_fleet = false, updated_at = clock_timestamp()
  where c.company_id = p_company and c.vessel_id = p_vessel
    and c.is_active_fleet and c.id <> latest.certificate_id
    and (
      (c.category_key = category and c.storage_bucket = 'fleet-certificates'
        and exists (
          select 1 from public.lifting_inspections i
          where i.company_id = p_company and i.vessel_id = p_vessel and i.kind = p_kind
            and i.status = 'published' and i.certificate_id = c.id and i.storage_path = c.storage_path
            and i.issued_on <= latest.issued_on
        ))
      or (
        -- The original SharePoint import used the parent folder and often
        -- omitted issue dates. Never infer a replacement from the folder alone.
        c.source_label = 'sharepoint-iqy' and c.current_version_no = 1
        and c.category_key in ('08-levage', category)
        and lower(btrim(coalesce(nullif(c.document_title, ''), c.title))) ~ legacy_title
        and case when c.issued_on is not null then c.issued_on <= latest.issued_on
                 else c.expires_on <= latest.expires_on end
        and not exists (select 1 from public.lifting_inspections i where i.certificate_id = c.id)
      )
    );
end;
$$;

revoke all on function private.retire_previous_lifting_reports(bigint, bigint, text) from public, anon, authenticated;

-- The existing publication RPC owns the write. No browser role gains any new
-- write access to inspections, certificates or private files.
create function private.lifting_report_after_publication()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform private.retire_previous_lifting_reports(new.company_id, new.vessel_id, new.kind);
  return new;
end;
$$;

revoke all on function private.lifting_report_after_publication() from public, anon, authenticated;

create trigger lifting_report_after_publication
after insert or update of status on public.lifting_inspections
for each row when (new.status = 'published')
execute function private.lifting_report_after_publication();

-- Apply the same rule to existing visits. Skip scopes that have no published PDF.
do $backfill$
declare
  scope record;
begin
  for scope in
    select distinct company_id, vessel_id, kind from public.lifting_inspections
    where status = 'published'
    order by company_id, vessel_id, kind
  loop
    perform private.retire_previous_lifting_reports(scope.company_id, scope.vessel_id, scope.kind);
  end loop;
end;
$backfill$;

-- Historical copies no longer create expiry alerts.
create or replace function public.refresh_planning_notifications(p_reference_date date)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_company_id bigint := public.current_planning_company_id();
  item record;
  affected integer := 0;
begin
  if target_company_id is null or not public.has_any_role(array['admin', 'direction', 'armement']) then
    raise exception using errcode = '42501', message = 'Vous ne pouvez pas actualiser les notifications.';
  end if;
  for item in
    select document.id, document.person_id, null::bigint as vessel_id, document.title, document.expires_on
    from public.hr_documents document
    where document.company_id = target_company_id and document.person_id is not null
      and document.expires_on between p_reference_date and p_reference_date + 30
    union all
    select certificate.id, null::bigint, certificate.vessel_id, certificate.title, certificate.expires_on
    from public.fleet_certificates certificate
    where certificate.company_id = target_company_id and certificate.vessel_id is not null
      and certificate.is_active_fleet
      and certificate.expires_on between p_reference_date and p_reference_date + 30
  loop
    affected := affected + public.planning_queue_notification(target_company_id, 'expiring_certificate',
      case when item.expires_on <= p_reference_date + 7 then 'critical' else 'warning' end,
      'Échéance documentaire', item.title || ' expire le ' || item.expires_on::text,
      'certificate', item.id, item.person_id, item.vessel_id, item.expires_on,
      'certificate:' || coalesce(item.person_id::text, 'vessel:' || item.vessel_id::text) || ':' || item.id || ':' || item.expires_on::text, false);
  end loop;
  return affected;
end;
$$;
