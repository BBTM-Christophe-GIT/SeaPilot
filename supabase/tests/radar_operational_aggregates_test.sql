begin;

do $test$
declare
  company bigint;
  foreign_company bigint;
  vessel bigint;
  empty_vessel bigint;
  ambiguous_vessel bigint;
  foreign_vessel bigint;
  audit_site uuid;
  booked_site uuid;
  audit_template uuid;
  completed_audit uuid;
  previous_audit uuid;
  snapshot jsonb;
  today constant date := '2026-02-28';
  vessel_label constant text := 'Radar fixture — Étoile';
  legacy_label constant text := ' RADAR FIXTURE - Etoile ';
  checklist constant jsonb :=
    '[{"id":"q1","section":"ISM 1","reference":"1.1","question":"Fixture","maxPoints":3,"guidance":""}]';
  answers constant jsonb :=
    '[{"id":"q1","section":"ISM 1","reference":"1.1","question":"Fixture","maxPoints":3,"guidance":"","answer":"conforme","observation":""}]';
  unrated constant jsonb := '{
    "purchases":{"score":null,"criteria":{"workflow":null}},
    "fleet":{"score":null,"criteria":{"documents":null}},
    "procedures":{"score":null,"criteria":{"reviews":null}},
    "internalAudits":{"score":null,"criteria":{"cycles":null,"findings":null}}
  }';
begin
  assert not has_function_privilege('authenticated', 'private.radar_operational_scores(bigint,bigint[],date)', 'execute');
  assert not has_function_privilege('anon', 'private.radar_operational_scores(bigint,bigint[],date)', 'execute');

  insert into public.companies (code, name) values ('radar-operational-fixture', 'Radar operational fixture') returning id into company;
  insert into public.companies (code, name) values ('radar-operational-foreign', 'Foreign radar fixture') returning id into foreign_company;
  insert into public.vessels (company_id, name) values (company, vessel_label) returning id into vessel;
  insert into public.vessels (company_id, name) values (company, 'Radar fixture empty') returning id into empty_vessel;
  insert into public.vessels (company_id, name) values (company, 'Radar fixture — Ambigu') returning id into ambiguous_vessel;
  insert into public.vessels (company_id, name) values (foreign_company, 'RADAR fixture Ambigu') returning id into foreign_vessel;

  insert into public.purchase_requests (company_id, vessel_id, vessel_name, title, status, approval_status,
    requested_on, expected_delivery_on, ordered_on, received_on)
  values
    (company, vessel, null, 'Workflow precedence', 'À traiter', null, today, null, today - 1, today),
    (company, null, legacy_label, 'Expected today', 'Réception', null, today, today, null, null),
    (company, vessel, null, 'Ordered', 'En cours', null, today, today + 1, today, null),
    (company, vessel, null, 'Completed this year', 'Traitée', null, today, null, null, null),
    (company, vessel, null, 'Rejected this year', 'À traiter', 'Refusée', today, null, null, null),
    (company, vessel, null, 'Cancelled after receipt', 'Annulée', 'Approuvée', today, null, today, today),
    (company, vessel, null, 'Cancelled before approval', 'Annulée', null, today, today - 1, null, null),
    (company, vessel, null, 'Old completed excluded', 'Terminée', null, '2025-12-01', null, null, null),
    (company, vessel, null, 'Old open still overdue', 'Réception', null, '2025-12-01', today - 1, null, null),
    (company, empty_vessel, legacy_label, 'Explicit ID wins', 'Traitée', null, today, null, null, null),
    (foreign_company, null, legacy_label, 'Foreign legacy excluded', 'Traitée', null, today, null, null, null);

  insert into public.fleet_certificates (company_id, vessel_id, vessel_name, title, status, expires_on, planned_on, is_active_fleet)
  values
    (company, vessel, null, 'Long validity', 'valid', today + 91, null, true),
    (company, null, legacy_label, 'Booked before expiry', 'valid', today + 90, today + 90, true),
    (company, vessel, null, 'Booking after expiry', 'renew_due', today + 15, today + 16, true),
    (company, vessel, null, 'Missing certificate', 'missing', today + 300, null, true),
    (company, vessel, null, 'Legacy inactive', 'expired', today - 1, null, false),
    (foreign_company, null, legacy_label, 'Foreign certificate excluded', 'valid', today + 300, null, true);

  insert into public.internal_audit_sites (company_id, name, kind, vessel_id)
  values (company, legacy_label, 'vessel', null) returning id into audit_site;
  insert into public.internal_audit_sites (company_id, name, kind, vessel_id, anniversary_on)
  values (company, 'Radar fixture booked site', 'vessel', ambiguous_vessel, '2024-02-29') returning id into booked_site;
  insert into public.internal_audit_templates (company_id, name, rows)
  values (company, 'Radar fixture template', checklist) returning id into audit_template;

  insert into public.internal_audits (company_id, site_id, template_id, template_name, template_version,
    year, planned_on, performed_on, auditor_name, status, rows, completed_at)
  values (company, audit_site, audit_template, 'Radar fixture template', 1, 2026,
    today, today, 'Auditeur fictif', 'completed', answers, now()) returning id into completed_audit;
  insert into public.internal_audits (company_id, site_id, template_id, template_name, template_version, year, planned_on, rows)
  values (company, audit_site, audit_template, 'Radar fixture template', 1, 2025, '2025-12-01', answers) returning id into previous_audit;
  insert into public.internal_audits (company_id, site_id, template_id, template_name, template_version, year, planned_on, rows)
  values (company, booked_site, audit_template, 'Radar fixture template', 1, 2026, today, answers);

  insert into public.internal_audit_findings (company_id, audit_id, question_id, severity, description,
    assignee_role, assignee_vessel_id, assignee_label, opened_on)
  select company, completed_audit, 'q1', 'remark', 'Écart fixture ' || series.n, 'crew', vessel, 'Équipage', today
  from generate_series(1, 11) series(n);
  insert into public.internal_audit_findings (company_id, audit_id, question_id, severity, description,
    assignee_role, assignee_vessel_id, assignee_label, status, opened_on, resolved_at, closed_at)
  values (company, previous_audit, 'q1', 'remark', 'Ancien écart clôturé', 'crew', vessel, 'Équipage', 'closed', '2025-12-01', now(), now());

  insert into public.published_procedures (title, status, vessel_name, annual_review, diffusion_on,
    storage_bucket, storage_path, file_name, mime_type, size_bytes)
  values
    ('Radar fixture current procedure', 'published', legacy_label, true, (today + 91 - interval '1 year')::date,
      'procedure-documents', 'published/radar-fixture/current.pdf', 'current.pdf', 'application/pdf', 100),
    ('Radar fixture due procedure', 'published', vessel_label, true, (today + 90 - interval '1 year')::date,
      'procedure-documents', 'published/radar-fixture/due.pdf', 'due.pdf', 'application/pdf', 100),
    ('Radar fixture missing procedure date', 'published', vessel_label, true, null,
      'procedure-documents', 'published/radar-fixture/undated.pdf', 'undated.pdf', 'application/pdf', 100),
    ('Radar fixture shared name', 'published', 'radar fixture ambigu', true, today,
      'procedure-documents', 'published/radar-fixture/ambiguous.pdf', 'ambiguous.pdf', 'application/pdf', 100);
  insert into public.procedures (title, status, vessel_name, annual_review, diffusion_on)
  values ('Radar fixture private source', 'draft', vessel_label, true, today);

  snapshot := private.radar_operational_scores(company, array[vessel, empty_vessel, ambiguous_vessel, foreign_vessel, vessel, null], today);
  assert snapshot -> vessel::text = '{
    "purchases":{"score":56,"criteria":{"workflow":56}},
    "fleet":{"score":48,"criteria":{"documents":48}},
    "procedures":{"score":50,"criteria":{"reviews":50}},
    "internalAudits":{"score":75,"criteria":{"cycles":100,"findings":0}}
  }'::jsonb, format('Unexpected operational scores: %s', snapshot -> vessel::text);
  assert snapshot -> empty_vessel::text =
    jsonb_set(jsonb_set(unrated, '{purchases,score}', '100'), '{purchases,criteria,workflow}', '100'),
    'A legacy label must not override a different explicit vessel ID';
  assert snapshot -> ambiguous_vessel::text -> 'procedures' = unrated -> 'procedures',
    'Ambiguous historical vessel name must not carry a procedure score';
  assert snapshot -> ambiguous_vessel::text -> 'internalAudits' = '{"score":50,"criteria":{"cycles":50,"findings":null}}',
    'Leap-day anniversary, booking on the due date and absent findings must preserve the audit method';
  assert snapshot -> foreign_vessel::text = unrated,
    'Requesting an ID does not make sources from another company eligible';
  assert snapshot -> vessel::text = private.radar_operational_scores(company, array[vessel], today) -> vessel::text,
    'Scoring the same vessel alone or in a fleet input differs';
  assert private.radar_operational_scores(company, '{}'::bigint[], today) = '{}'::jsonb,
    'Empty input must return an empty object';
end;
$test$;

rollback;
