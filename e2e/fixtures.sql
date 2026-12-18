-- Synthetic accounts for the disposable SeaPilotCI database only.
-- This is deliberately not a seed or migration for a deployed environment.
begin;
set local time zone 'Europe/Paris';

insert into public.companies (code, name)
values ('seapilot-browser-ci', 'SeaPilot browser CI'), ('seapilot-browser-other', 'SeaPilot browser other company')
on conflict (code) do nothing;

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
select fixture.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  fixture.email, extensions.crypt('SeaPilot-CI-only-2026!', extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  jsonb_build_object('full_name', fixture.display_name), now(), now(), '', '', '', ''
from (values
  ('c1b00000-0000-4000-8000-000000000001'::uuid, 'marin@seapilot-ci.example.invalid', 'CI MARIN'),
  ('c1b00000-0000-4000-8000-000000000002'::uuid, 'capitaine@seapilot-ci.example.invalid', 'CI CAPITAINE'),
  ('c1b00000-0000-4000-8000-000000000003'::uuid, 'outsider@seapilot-ci.example.invalid', 'CI OUTSIDER'),
  ('c1b00000-0000-4000-8000-000000000004'::uuid, 'foreign@seapilot-ci.example.invalid', 'CI FOREIGN'),
  ('c1b00000-0000-4000-8000-000000000006'::uuid, 'admin@seapilot-ci.example.invalid', 'CI ADMIN')
) fixture(id, email, display_name)
on conflict (id) do update set encrypted_password = excluded.encrypted_password, email_confirmed_at = excluded.email_confirmed_at;

insert into auth.identities (user_id, provider_id, identity_data, provider, created_at, updated_at)
select id, id::text, jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true), 'email', now(), now()
from auth.users where id::text like 'c1b00000-0000-4000-8000-%'
on conflict (provider_id, provider) do nothing;

insert into public.profiles (id, email, display_name, active_company_id)
select actor.id, actor.email, actor.raw_user_meta_data->>'full_name', company.id
from auth.users actor
join public.companies company on company.code = case
  when actor.id = 'c1b00000-0000-4000-8000-000000000004' then 'seapilot-browser-other'
  else 'seapilot-browser-ci' end
where actor.id::text like 'c1b00000-0000-4000-8000-%'
on conflict (id) do update set email = excluded.email, display_name = excluded.display_name,
  active_company_id = excluded.active_company_id;

-- Keep reruns deterministic even if a future Auth trigger pre-creates a profile.
insert into public.company_memberships (company_id, user_id, active)
select active_company_id, id, true
from public.profiles where id::text like 'c1b00000-0000-4000-8000-%'
on conflict (company_id, user_id) do update set active = true;

delete from public.user_roles where user_id::text like 'c1b00000-0000-4000-8000-%';
insert into public.user_roles (user_id, company_id, role_key)
select id, active_company_id, case right(id::text, 1)
  when '2' then 'capitaine' when '6' then 'admin' else 'marin' end
from public.profiles where id::text like 'c1b00000-0000-4000-8000-%'
on conflict do nothing;

insert into public.people (company_id, user_id, first_name, last_name, function_label, sailor_number, hired_on, active)
select active_company_id, id, 'CI', split_part(display_name, ' ', 2),
  case right(id::text, 1) when '2' then 'Capitaine' when '6' then 'Administration' else 'Matelot' end,
  'CI-BROWSER-' || right(id::text, 1), current_date - 730, true
from public.profiles where id::text like 'c1b00000-0000-4000-8000-%'
on conflict (user_id) do nothing;

insert into public.vessels (company_id, name, acronym, active, asset_kind)
select company.id, fixture.name, fixture.acronym, true, 'vessel'
from (values
  ('seapilot-browser-ci', 'CI VESSEL ASSIGNED', 'CI-A'),
  ('seapilot-browser-ci', 'CI VESSEL UNASSIGNED', 'CI-U'),
  ('seapilot-browser-other', 'CI VESSEL FOREIGN', 'CI-F')
) fixture(company_code, name, acronym)
join public.companies company on company.code = fixture.company_code
where not exists (select 1 from public.vessels vessel where vessel.company_id = company.id and vessel.acronym = fixture.acronym);

delete from public.planning_assignments where source_label = 'seapilot_browser_ci';
insert into public.planning_assignments (
  company_id, vessel_id, captain_person_id, crew_person_id, starts_on, ends_on,
  starts_at, ends_at, assignment_role, status_label, confirmation_status, watch_group, source_label
)
select person.company_id, vessel.id, captain.id, person.id, current_date - 60, current_date + 60,
  (current_date - 60)::timestamp at time zone 'Europe/Paris',
  (current_date + 61)::timestamp at time zone 'Europe/Paris',
  person.function_label, 'En Mer', 'confirmed', 'CI Bordée', 'seapilot_browser_ci'
from public.people person
join public.vessels vessel on vessel.company_id = person.company_id and vessel.acronym = 'CI-A'
join public.people captain on captain.sailor_number = 'CI-BROWSER-2'
where person.sailor_number in ('CI-BROWSER-1', 'CI-BROWSER-2');

update public.vessels vessel
set contact_phone = null, contact_email = null, length_overall = '30.4', beam_overall_m = 10.4, draft_m = 3.1,
  registration_number = 'CI PORT CALL 01', imo_number = '9000003'
from public.companies company
where company.id = vessel.company_id and company.code = 'seapilot-browser-ci' and vessel.acronym = 'CI-A';

update public.people person
set phone = '+33 2 00 00 00 02', email = 'captain.port-call@seapilot-ci.example.invalid'
from public.companies company
where company.id = person.company_id and company.code = 'seapilot-browser-ci' and person.sailor_number = 'CI-BROWSER-2';

-- Both onboard profiles may read CI-A. Only the assigned captain can manage these active items.
insert into public.lifting_inventory (company_id, vessel_id, kind, reference, material_type, towing_type, description,
  swl_tonnes, length_m, mbl_tonnes, commissioned_on, source_label)
select vessel.company_id, vessel.id, fixture.kind, fixture.reference, fixture.material, fixture.towing_type,
  fixture.description, 6.5, 12.5, 29, current_date, 'seapilot_browser_ci'
from (values
  ('lifting', '701', 'Élingues / Sangles textiles', null, 'CI LIFTING SLING'),
  ('towing', '702', 'Remorque', 'textile_line', 'CI TOWING LINE')
) fixture(kind, reference, material, towing_type, description)
join public.companies company on company.code = 'seapilot-browser-ci'
join public.vessels vessel on vessel.company_id = company.id and vessel.acronym = 'CI-A'
where not exists (
  select 1 from public.lifting_inventory item
  where item.vessel_id = vessel.id and item.kind = fixture.kind and item.reference = fixture.reference
);

insert into public.fleet_certificates (
  company_id, vessel_id, vessel_name, category_key, category_label, title, document_title,
  status, issued_on, original_file_name, file_name, source_label, storage_bucket, storage_path, mime_type
)
select vessel.company_id, vessel.id, vessel.name, fixture.category_key, fixture.category, fixture.title, fixture.title,
  'valid', current_date - 10, fixture.file_name, fixture.file_name, 'seapilot_browser_port_call', 'fleet-certificates',
  vessel.company_id || '/port-call-ci/' || fixture.file_name, 'application/pdf'
from (values
  ('01-titres-du-navire', 'Titres du navire', 'Certificat d’enregistrement de navire', 'Enregistrement CI.pdf'),
  ('04-assurance', '04 - Assurance', 'Assurance responsabilité CI', 'Assurance responsabilite CI.pdf'),
  ('04-assurance', '04 - Assurance', 'Assurance corps CI', 'Assurance corps CI.pdf')
) fixture(category_key, category, title, file_name)
join public.companies company on company.code = 'seapilot-browser-ci'
join public.vessels vessel on vessel.company_id = company.id and vessel.acronym = 'CI-A'
where not exists (
  select 1 from public.fleet_certificates certificate
  where certificate.company_id = vessel.company_id and certificate.vessel_id = vessel.id
    and certificate.source_label = 'seapilot_browser_port_call' and certificate.file_name = fixture.file_name
);

insert into public.projects (company_id, title, source_label, delivery_port, redelivery_port)
select company.id, 'Trajet de recette Demande d’escale', 'seapilot_browser_port_call', 'Le Havre', 'Cherbourg, quai de France'
from public.companies company
where company.code = 'seapilot-browser-ci' and not exists (
  select 1 from public.projects project
  where project.company_id = company.id and project.source_label = 'seapilot_browser_port_call'
);

insert into public.project_towed_assets (
  company_id, name, asset_type, length_overall_m, breadth_overall_m, max_draft_m,
  light_displacement_t, flag, classification_society, registration_number
)
select company.id, 'CI BARGE ESCALE', 'Barge', 42.2, 11.6, 2.45, 122.6, 'FR', 'Classe CI', 'CI BARGE 01'
from public.companies company
where company.code = 'seapilot-browser-ci' and not exists (
  select 1 from public.project_towed_assets asset where asset.company_id = company.id and asset.name = 'CI BARGE ESCALE'
);

insert into public.project_contracts (company_id, project_id, towed_asset_id, source_label)
select project.company_id, project.id, asset.id, 'seapilot_browser_port_call'
from public.projects project
join public.project_towed_assets asset on asset.company_id = project.company_id and asset.name = 'CI BARGE ESCALE'
where project.source_label = 'seapilot_browser_port_call'
on conflict (project_id, company_id) do update set towed_asset_id = excluded.towed_asset_id;

-- Publish the existing assignments and two adjacent one-day missions for both field profiles.
insert into public.planning_releases (company_id, version_number, snapshot, published_by, published_by_name)
select vessel.company_id, 1 + coalesce((select max(release.version_number)
  from public.planning_releases release where release.company_id = vessel.company_id), 0),
  public.planning_release_snapshot(vessel.company_id) || jsonb_build_object('projects', jsonb_build_array(
    jsonb_build_object('id', 601, 'title', 'P601 - Assistance et remorquage portuaire à Cherbourg',
      'starts_on', current_date, 'ends_on', current_date, 'primary_vessel_id', vessel.id,
      'primary_vessel_name', vessel.name, 'event_type', 'operation', 'status', 'Confirmé', 'catalog_project_id', project.id,
      'source_label', 'seapilot_browser_ci'),
    jsonb_build_object('id', 602, 'title', 'P602 - Inspection et assistance portuaire à Cherbourg',
      'starts_on', current_date + 1, 'ends_on', current_date + 1, 'primary_vessel_id', vessel.id,
      'primary_vessel_name', vessel.name, 'event_type', 'operation', 'status', 'Confirmé', 'catalog_project_id', project.id,
      'source_label', 'seapilot_browser_ci')
  )), 'c1b00000-0000-4000-8000-000000000002'::uuid, 'CI CAPITAINE'
from public.vessels vessel
join public.companies company on company.id = vessel.company_id and company.code = 'seapilot-browser-ci'
join public.projects project on project.company_id = company.id and project.source_label = 'seapilot_browser_port_call'
where vessel.acronym = 'CI-A' and not exists (
  select 1 from public.planning_releases release
  where release.company_id = vessel.company_id and release.snapshot -> 'projects' @> jsonb_build_array(
    jsonb_build_object('source_label', 'seapilot_browser_ci', 'id', 602, 'starts_on', current_date + 1, 'catalog_project_id', project.id)
  )
);

insert into public.working_time_registers (company_id, person_id, period_kind, period_start, period_end, created_by)
select person.company_id, person.id, 'monthly', month.starts_on,
  (month.starts_on + interval '1 month - 1 day')::date, person.user_id
from public.people person
cross join (values
  ((date_trunc('month', now()) - interval '1 month')::date),
  (date_trunc('month', now())::date),
  ((date_trunc('month', now()) + interval '1 month')::date)
) month(starts_on)
where person.sailor_number in ('CI-BROWSER-1', 'CI-BROWSER-2')
on conflict do nothing;

-- The editing guard also applies to fixture inserts. Seed with each owner's identity.
do $fixture$
declare actor record;
begin
  for actor in select id, user_id, company_id, sailor_number from public.people
    where sailor_number in ('CI-BROWSER-1', 'CI-BROWSER-2')
  loop
    perform set_config('request.jwt.claim.sub', actor.user_id::text, true);
    insert into public.working_time_intervals (
      company_id, register_id, person_id, local_work_date, starts_at, ends_at,
      timezone_name, utc_offset_minutes, vessel_id, watch_group, source_type, source_record_key
    )
    select actor.company_id, register.id, actor.id, entry.work_date,
      instant.starts_at, instant.ends_at,
      'Europe/Paris', (extract(epoch from ((instant.starts_at at time zone 'Europe/Paris')
        - (instant.starts_at at time zone 'UTC'))) / 60)::smallint,
      vessel.id, 'CI Bordée', 'migration', concat_ws(':', 'ci-amplitude', actor.id, entry.work_date, phase.starts_at)
    from (values (0), (1), (2), (3)) fixture_day(days_ago)
    cross join lateral (select current_date - fixture_day.days_ago work_date) entry
    join public.working_time_registers register on register.person_id = actor.id
      and register.period_kind = 'monthly' and entry.work_date between register.period_start and register.period_end
    join public.vessels vessel on vessel.company_id = actor.company_id and vessel.acronym = 'CI-A'
    cross join (values (time '08:00', time '12:00'), (time '16:00', time '19:30')) phase(starts_at, ends_at)
    cross join lateral (select (entry.work_date + phase.starts_at) at time zone 'Europe/Paris' starts_at,
      (entry.work_date + phase.ends_at) at time zone 'Europe/Paris' ends_at) instant
    where fixture_day.days_ago < 2 or actor.sailor_number = 'CI-BROWSER-1'
    on conflict do nothing;
  end loop;
  perform set_config('request.jwt.claim.sub', '', true);
end;
$fixture$;

insert into public.dpr_reports (
  company_id, vessel_id, report_date, unlisted_project_name, issuer_user_id,
  issuer_name_snapshot, description, created_by, source_label
)
select vessel.company_id, vessel.id, current_date, fixture.project,
  actor.id, actor.display_name, 'Synthetic report for browser scope checks.', actor.id, 'seapilot'
from (values
  ('CI-A', 'CI VISIBLE REPORT', 'c1b00000-0000-4000-8000-000000000003'::uuid),
  ('CI-U', 'CI UNASSIGNED REPORT', 'c1b00000-0000-4000-8000-000000000003'::uuid),
  ('CI-F', 'CI HIDDEN FOREIGN REPORT', 'c1b00000-0000-4000-8000-000000000004'::uuid)
) fixture(acronym, project, user_id)
join public.vessels vessel on vessel.acronym = fixture.acronym
join public.profiles actor on actor.id = fixture.user_id
where not exists (select 1 from public.dpr_reports report where report.unlisted_project_name = fixture.project);

commit;
