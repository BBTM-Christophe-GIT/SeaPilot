-- The calling radar RPC checks the session's company, module rights and vessel scope.
-- Keep aggregate formulas aligned with Home's processPerformance.ts.
create function private.radar_operational_scores(p_company bigint, p_vessels bigint[], p_today date)
returns jsonb
language sql stable security invoker set search_path = ''
as $function$
  with campaign as (
    select date_trunc('year', p_today::timestamp)::date as starts_on,
      (date_trunc('year', p_today::timestamp) + interval '1 year')::date as ends_before,
      extract(year from p_today)::integer as year
  ), requested_vessels as (
    select distinct requested.id
    from unnest(p_vessels) requested(id)
    where requested.id is not null
  ), scoped_vessels as materialized (
    select vessel.id,
      btrim(regexp_replace(lower(regexp_replace(normalize(vessel.name, NFD), U&'[\0300-\036f]', '', 'g')), '[^a-z0-9]+', ' ', 'g')) as name_key
    from public.vessels vessel
    join requested_vessels requested on requested.id = vessel.id
    where vessel.company_id = p_company and vessel.active
  ), vessel_links as materialized (
    -- The explicit ID wins. Only historical rows without one use the name.
    select id, 'id:' || id::text as match_key from scoped_vessels
    union all
    select id, 'name:' || name_key from scoped_vessels where name_key <> ''
  ), purchase_rows as (
    select vessel.id as vessel_id, request.requested_on, request.received_on,
      request.ordered_on, request.expected_delivery_on,
      lower(regexp_replace(normalize(coalesce(request.status, ''), NFD), U&'[\0300-\036f]', '', 'g')) as status,
      lower(regexp_replace(normalize(coalesce(request.approval_status, ''), NFD), U&'[\0300-\036f]', '', 'g')) like '%refus%' as rejected
    from public.purchase_requests request
    join vessel_links vessel on vessel.match_key = coalesce(
      'id:' || request.vessel_id::text,
      'name:' || btrim(regexp_replace(lower(regexp_replace(normalize(request.vessel_name, NFD), U&'[\0300-\036f]', '', 'g')), '[^a-z0-9]+', ' ', 'g'))
    )
    where request.company_id = p_company
      and (request.vessel_id is null or request.vessel_id = any(p_vessels))
  ), purchase_stages as (
    select request.*,
      case
        when request.status like '%a traiter%'
          or (request.status like '%approbation%' and request.status like '%attente%') then 'to_process'
        when request.received_on is not null or request.status ~ 'traitee|recu|termine' then 'completed'
        when request.status like '%reception%' then 'receiving'
        when request.ordered_on is not null or request.status ~ 'cours|commande' then 'ordered'
        when request.expected_delivery_on is not null then 'receiving'
        else 'to_process'
      end as stage
    from purchase_rows request
  ), purchase_scores as (
    select request.vessel_id, round(avg(case
      when request.rejected or request.stage = 'completed' then 100
      when request.expected_delivery_on < p_today or request.stage = 'to_process' then 0
      when request.stage = 'receiving' then 75
      else 60
    end))::integer as score
    from purchase_stages request
    cross join campaign
    where (not request.rejected and request.stage <> 'completed')
      or (request.requested_on >= campaign.starts_on and request.requested_on < campaign.ends_before)
    group by request.vessel_id
  ), certificate_rows as (
    select vessel.id as vessel_id, certificate.expires_on, certificate.planned_on,
      lower(regexp_replace(normalize(coalesce(certificate.status, ''), NFD), U&'[\0300-\036f]', '', 'g')) as status
    from public.fleet_certificates certificate
    join vessel_links vessel on vessel.match_key = coalesce(
      'id:' || certificate.vessel_id::text,
      'name:' || btrim(regexp_replace(lower(regexp_replace(normalize(certificate.vessel_name, NFD), U&'[\0300-\036f]', '', 'g')), '[^a-z0-9]+', ' ', 'g'))
    )
    where certificate.company_id = p_company and certificate.is_active_fleet is distinct from false
      and (certificate.vessel_id is null or certificate.vessel_id = any(p_vessels))
  ), fleet_scores as (
    select certificate.vessel_id, round(avg(case
      when certificate.status ~ 'missing|manquant|pending|a valider|expired|echu|expire'
        or (certificate.expires_on is null and certificate.status !~ '^(valid|valide)$')
        or certificate.expires_on < p_today then 0
      when certificate.expires_on <= p_today + 90 or certificate.status ~ 'renew|revalid' then
        case when certificate.planned_on >= p_today
          and (certificate.expires_on is null or certificate.planned_on <= certificate.expires_on) then 65 else 25 end
      else 100
    end))::integer as score
    from certificate_rows certificate
    group by certificate.vessel_id
  ), scoped_audit_sites as materialized (
    select vessel.id as vessel_id, site.id,
      coalesce(
        (site.anniversary_on + make_interval(years => campaign.year - extract(year from site.anniversary_on)::integer))::date,
        campaign.ends_before - 1
      ) as due_on
    from public.internal_audit_sites site
    join vessel_links vessel on vessel.match_key = coalesce(
      'id:' || site.vessel_id::text,
      'name:' || btrim(regexp_replace(lower(regexp_replace(normalize(site.name, NFD), U&'[\0300-\036f]', '', 'g')), '[^a-z0-9]+', ' ', 'g'))
    )
    cross join campaign
    where site.company_id = p_company
      and (site.vessel_id is null or site.vessel_id = any(p_vessels))
  ), audit_cycle_scores as (
    select site.vessel_id, round(avg(case
      when audit.status = 'completed' and audit.performed_on <= p_today
        and audit.performed_on >= campaign.starts_on and audit.performed_on < campaign.ends_before then 100
      when audit.planned_on >= p_today and audit.planned_on <= site.due_on
        and audit.planned_on >= campaign.starts_on and audit.planned_on < campaign.ends_before then 50
      when audit.status = 'in_progress' and site.due_on >= p_today then 25
      else 0
    end))::integer as score
    from scoped_audit_sites site
    cross join campaign
    left join public.internal_audits audit
      on audit.company_id = p_company and audit.site_id = site.id and audit.year = campaign.year
    group by site.vessel_id
  ), audit_finding_scores as (
    select site.vessel_id, round(avg(case
      when finding.status in ('resolved', 'closed') then 100
      when finding.due_on < p_today then 0
      when finding.status = 'in_progress' then 50
      else 0
    end))::integer as score
    from scoped_audit_sites site
    join public.internal_audits audit on audit.company_id = p_company and audit.site_id = site.id
    join public.internal_audit_findings finding on finding.company_id = audit.company_id and finding.audit_id = audit.id
    cross join campaign
    where finding.status not in ('resolved', 'closed') or audit.year = campaign.year
    group by site.vessel_id
  ), unambiguous_procedure_names as (
    -- Published procedures lack a company or vessel ID. A name must identify
    -- exactly one catalogue vessel across companies, even when only one was requested.
    select candidate.name_key
    from public.vessels vessel
    cross join lateral (select
      btrim(regexp_replace(lower(regexp_replace(normalize(vessel.name, NFD), U&'[\0300-\036f]', '', 'g')), '[^a-z0-9]+', ' ', 'g')) as name_key
    ) candidate
    where candidate.name_key <> ''
      and candidate.name_key in (select scoped.name_key from scoped_vessels scoped)
    group by candidate.name_key
    having count(*) = 1
  ), procedure_scores as (
    select vessel.id as vessel_id, round(avg(case
      when publication.diffusion_on is null or due.due_on < p_today then 0
      when due.due_on > p_today + 90 then 100
      else 50
    end))::integer as score
    from public.published_procedures publication
    join scoped_vessels vessel on vessel.name_key = btrim(regexp_replace(
      lower(regexp_replace(normalize(publication.vessel_name, NFD), U&'[\0300-\036f]', '', 'g')), '[^a-z0-9]+', ' ', 'g'
    ))
    join unambiguous_procedure_names unique_name on unique_name.name_key = vessel.name_key
    cross join lateral (select (publication.diffusion_on + interval '1 year')::date as due_on) due
    where publication.annual_review and publication.status = 'published'
      and lower(coalesce(publication.mime_type, '')) = 'application/pdf'
      and lower(coalesce(publication.file_name, '')) like '%.pdf'
      and ((publication.google_drive_path is not null and publication.drive_sha256 is not null)
        or (publication.storage_bucket = 'procedure-documents' and publication.storage_path like 'published/%'))
    group by vessel.id
  )
  select coalesce(jsonb_object_agg(vessel.id::text, jsonb_build_object(
    'purchases', jsonb_build_object('score', purchase.score, 'criteria', jsonb_build_object('workflow', purchase.score)),
    'fleet', jsonb_build_object('score', fleet.score, 'criteria', jsonb_build_object('documents', fleet.score)),
    'procedures', jsonb_build_object('score', procedure.score, 'criteria', jsonb_build_object('reviews', procedure.score)),
    'internalAudits', jsonb_build_object(
      'score', round((coalesce(cycle.score, 0) * 75 + coalesce(finding.score, 0) * 25)::numeric
        / nullif((case when cycle.score is not null then 75 else 0 end)
          + (case when finding.score is not null then 25 else 0 end), 0))::integer,
      'criteria', jsonb_build_object('cycles', cycle.score, 'findings', finding.score)
    )
  )), '{}'::jsonb)
  from requested_vessels vessel
  left join purchase_scores purchase on purchase.vessel_id = vessel.id
  left join fleet_scores fleet on fleet.vessel_id = vessel.id
  left join procedure_scores procedure on procedure.vessel_id = vessel.id
  left join audit_cycle_scores cycle on cycle.vessel_id = vessel.id
  left join audit_finding_scores finding on finding.vessel_id = vessel.id;
$function$;

revoke all on function private.radar_operational_scores(bigint, bigint[], date) from public, anon, authenticated;
