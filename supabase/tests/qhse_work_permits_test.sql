begin;

-- A separate project-files storage policy references these columns. Only
-- mirror the hosted grants for this local transaction, as in the HR fixtures.
grant select(bucket_name,object_path,company_id) on public.project_billing_documents to authenticated;

select no_plan();

create temporary table permit_test_actors(label text primary key, actor uuid, person_id bigint, company_id bigint);
create temporary table permit_test_locations(label text primary key, id bigint, company_id bigint);
grant select on permit_test_actors, permit_test_locations to authenticated;

insert into public.companies(code, name, active) values
  ('work-permit-test-a', 'Permis de travaux A', true),
  ('work-permit-test-b', 'Permis de travaux B', true);

do $$
declare
  actor_label text;
  actor uuid;
  company bigint;
  person bigint;
  n integer := 0;
begin
  foreach actor_label in array array['admin', 'direction', 'armement', 'marin', 'capitaine', 'no-signature', 'unassigned', 'foreign-admin', 'temporary-captain'] loop
    n := n + 1;
    actor := ('8da60000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
    select id into strict company from public.companies
    where code = case when actor_label = 'foreign-admin' then 'work-permit-test-b' else 'work-permit-test-a' end;

    insert into auth.users(id, email) values(actor, actor_label || '-work-permit@example.invalid');
    insert into public.profiles(id, email, display_name, active_company_id)
      values(actor, actor_label || '-work-permit@example.invalid', 'Permit fixture ' || actor_label, company);
    insert into public.company_memberships(company_id, user_id, active)
      values(company, actor, true) on conflict (company_id, user_id) do update set active = true;
    insert into public.user_roles(company_id, user_id, role_key) values(company, actor,
      case actor_label when 'foreign-admin' then 'admin' when 'no-signature' then 'capitaine'
        when 'unassigned' then 'marin' when 'temporary-captain' then 'marin' else actor_label end);
    insert into public.people(company_id, user_id, first_name, last_name, active)
      values(company, actor, 'Permit fixture', actor_label, true) returning id into person;
    insert into permit_test_actors values(actor_label, actor, person, company);
  end loop;
end $$;

with locations as (
  insert into public.vessels(company_id, name, active, asset_kind, length_overall)
  select c.id, v.name, true, v.asset_kind, case when v.name = 'GOURY' then '31.45 m' end
  from (values
    ('work-permit-test-a', 'GOURY', 'vessel'),
    ('work-permit-test-a', 'YARD - Le Havre', 'quay'),
    ('work-permit-test-a', 'Work permit fixture office', 'office'),
    ('work-permit-test-b', 'Work permit fixture foreign vessel', 'vessel')
  ) v(company_code, name, asset_kind)
  join public.companies c on c.code = v.company_code
  returning id, company_id, name
)
insert into permit_test_locations select name, id, company_id from locations;

insert into public.planning_assignments(
  company_id, vessel_id, crew_person_id, starts_on, ends_on, starts_at, ends_at, confirmation_status, assignment_role, status_label
)
select a.company_id, v.id, a.person_id, (current_timestamp at time zone 'Europe/Paris')::date - 1,
  (current_timestamp at time zone 'Europe/Paris')::date + 1,
  current_timestamp - interval '1 day', current_timestamp + interval '1 day',
  case when a.label = 'unassigned' then 'provisional' else 'confirmed' end,
  case when a.label in ('capitaine', 'no-signature') then 'Capitaine'
    when a.label = 'temporary-captain' then '2nd Capitaine' else 'Matelot' end, 'En Mer'
from permit_test_actors a
join permit_test_locations v on v.label = 'GOURY'
where a.label in ('marin', 'capitaine', 'no-signature', 'armement', 'unassigned', 'temporary-captain');

insert into public.planning_days(company_id, person_id, vessel_id, work_date, function_label, sailor_status, slot365, source_label)
select a.company_id, a.person_id, assignment.vessel_id, (current_timestamp at time zone 'Europe/Paris')::date,
  'Capitaine', 'En Mer', 'assignment:' || assignment.id, 'seapilot-assignment-note'
from permit_test_actors a join public.planning_assignments assignment on assignment.crew_person_id = a.person_id
where a.label = 'temporary-captain';

insert into public.working_time_profile_signatures(
  company_id, person_id, version_number, storage_bucket, storage_path, mime_type, file_size_bytes, sha256, valid_from, created_by
)
select company_id, person_id, 1, 'working-time-signatures', company_id || '/' || person_id || '/permit-fixture.png',
  'image/png', 128, repeat('b', 64), clock_timestamp() - interval '1 minute', actor
from permit_test_actors where label in ('capitaine', 'temporary-captain');

set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', (select actor::text from permit_test_actors where label = 'admin'), true);

select is(
  (select array_agg(name order by name) from public.list_work_permit_locations()),
  array['GOURY', 'YARD - Le Havre'], 'Administration sees vessels and the Yard in its company'
);

insert into public.qhse_work_permits(vessel_id, title, permit_type, zone, starts_at)
select id, 'Permit fixture Yard', 'grue', 'Quai', date_trunc('day', current_timestamp, 'Europe/Paris')
from permit_test_locations where label = 'YARD - Le Havre';

select set_config('request.jwt.claim.sub', (select actor::text from permit_test_actors where label = 'direction'), true);
select is((select count(*) from public.list_work_permit_locations()), 2::bigint, 'Direction has a fleet scope');
select is((select count(*) from public.qhse_work_permits), 1::bigint, 'Direction reads the Yard permit');

select set_config('request.jwt.claim.sub', (select actor::text from permit_test_actors where label = 'foreign-admin'), true);
select is((select count(*) from public.qhse_work_permits), 0::bigint, 'Another company cannot see the Yard permit');

select set_config('request.jwt.claim.sub', (select actor::text from permit_test_actors where label = 'unassigned'), true);
select is((select count(*) from public.list_work_permit_locations()), 0::bigint, 'A provisional assignment gives no permit access');

select set_config('request.jwt.claim.sub', (select actor::text from permit_test_actors where label = 'armement'), true);
select is((select array_agg(name) from public.list_work_permit_locations()), array['GOURY'], 'Armement sees its confirmed assignment');

select set_config('request.jwt.claim.sub', (select actor::text from permit_test_actors where label = 'marin'), true);
select is((select array_agg(name) from public.list_work_permit_locations()), array['GOURY'], 'Marin sees their assigned vessel');
select is((select count(*) from public.qhse_work_permits), 0::bigint, 'Marin cannot read the Yard permit');
select throws_ok(
  $q$insert into public.qhse_work_permits(vessel_id, title, permit_type, starts_at)
  select id, 'Inaccessible', 'grue', current_timestamp from permit_test_locations where label = 'YARD - Le Havre'$q$,
  '42501', null, 'Marin cannot create a permit on an unassigned site'
);

select throws_ok(
  $q$insert into public.qhse_work_permits(vessel_id, title, permit_type, starts_at)
  select id, 'Future date', 'grue', current_timestamp + interval '1 day' from permit_test_locations where label = 'GOURY'$q$,
  '23514', null, 'New permits are dated today in Paris'
);

insert into public.qhse_work_permits(vessel_id, title, permit_type, zone, plan_key, point_x, point_y, starts_at, exclusion_zones)
select id, 'Permit fixture GOURY', 'grue', 'Salle de travail', 'pont-principal', .3, .4,
  date_trunc('day', current_timestamp, 'Europe/Paris'),
  '[{"planKey":"pont-principal","points":[{"x":0,"y":0},{"x":1,"y":0},{"x":1,"y":1}]},{"planKey":"pont-superieur","points":[{"x":0.1,"y":0},{"x":0.2,"y":0.1},{"x":0.1,"y":0.5}]}]'::jsonb
from permit_test_locations where label = 'GOURY';

select is(
  (select jsonb_array_length(exclusion_zones) from public.qhse_work_permits), 2,
  'Multiple polygons on different plans are persisted'
);

select throws_ok(
  $q$update public.qhse_work_permits
  set exclusion_zones = '[{"planKey":"yard-3d","points":[{"x":0,"y":0},{"x":1,"y":0},{"x":1,"y":1}]}]'$q$,
  '23514', null, 'Polygons must be on a plan of the permit location'
);

select throws_ok(
  $q$update public.qhse_work_permits
  set exclusion_zones = '[{"planKey":"pont-principal","points":[{"x":0,"y":0},{"x":2,"y":0},{"x":1,"y":1}]}]'$q$,
  '23514', null, 'Polygon vertices must be inside the plan'
);

select throws_ok(
  $q$update public.qhse_work_permits set status = 'open'$q$, '42501', null,
  'Direct table edits cannot forge a lifecycle transition'
);

select throws_ok(
  $q$select public.sign_work_permit(id, updated_at) from public.qhse_work_permits$q$,
  '42501', null, 'Marin cannot validate a permit'
);

select set_config('request.jwt.claim.sub', (select actor::text from permit_test_actors where label = 'admin'), true);
select throws_ok(
  $q$select public.sign_work_permit(id, updated_at) from public.qhse_work_permits where title = 'Permit fixture GOURY'$q$,
  '42501', null, 'Fleet access alone does not grant validation'
);

select set_config('request.jwt.claim.sub', (select actor::text from permit_test_actors where label = 'no-signature'), true);
select throws_ok(
  $q$select public.sign_work_permit(id, updated_at) from public.qhse_work_permits$q$,
  '55000', null, 'Assigned Capitaine must have an active signature'
);

select set_config('request.jwt.claim.sub', (select actor::text from permit_test_actors where label = 'capitaine'), true);
select is((select array_agg(name) from public.list_work_permit_locations() where can_sign), array['GOURY'],
  'Only the assigned vessel is signable by Capitaine');

select throws_ok(
  $q$select public.sign_work_permit(id, updated_at - interval '1 microsecond') from public.qhse_work_permits$q$,
  '40001', null, 'An outdated permit cannot be signed'
);

select is(
  (select (public.sign_work_permit(id, updated_at)).status from public.qhse_work_permits),
  'open', 'Assigned Capitaine opens the permit with the stored signature'
);

select ok(
  (select captain_signed_at is not null and captain_signer_name = 'Permit fixture capitaine'
     and captain_signature_snapshot->>'signature_id' is not null and ends_at is null from public.qhse_work_permits),
  'Signature identity is frozen, while the open permit has no end time'
);

select set_config('request.jwt.claim.sub', (select actor::text from permit_test_actors where label = 'marin'), true);
update public.qhse_work_permits set point_x = .5, point_y = .6;
update public.qhse_work_permits set point_x = null, point_y = null, closing_answers = '{"closing-1":"yes"}';
select ok(
  (select status = 'open' and point_x is null and point_y is null from public.qhse_work_permits),
  'Marin can move and remove a display pin without closing the permit'
);

update public.qhse_work_permits set exclusion_zones = '[]';
select ok(
  (select status = 'draft' and captain_signed_at is null from public.qhse_work_permits),
  'A material edit requires a new signature'
);

select set_config('request.jwt.claim.sub', (select actor::text from permit_test_actors where label = 'temporary-captain'), true);
select is((select array_agg(name) from public.list_work_permit_locations() where can_sign), array['GOURY'],
  'The daily Captain override grants signing authority to the Marin account on its vessel');
select is((select (public.sign_work_permit(id, updated_at)).status from public.qhse_work_permits),
  'open', 'A temporary Captain can sign with their own active signature');
select is((select captain_signer_name from public.qhse_work_permits),
  'Permit fixture temporary-captain', 'The signature preserves the temporary Captain identity');

select set_config('request.jwt.claim.sub', (select actor::text from permit_test_actors where label = 'marin'), true);
select is((select (public.pause_work_permit(id, updated_at)).status from public.qhse_work_permits),
  'paused', 'The assigned watch can pause the open permit');
select throws_ok(
  $q$update public.qhse_work_permits set zone = 'Autre'$q$,
  '55000', null, 'The signed scope is preserved while paused'
);
select is((select (public.resume_work_permit(id, updated_at)).status from public.qhse_work_permits),
  'open', 'The assigned watch can resume a paused permit');
select ok(
  (select jsonb_array_length(pause_history) = 1 and paused_seconds >= 0 and paused_at is null from public.qhse_work_permits),
  'Resume records the pause interval and its duration'
);

select is((select (public.pause_work_permit(id, updated_at)).status from public.qhse_work_permits),
  'paused', 'A second pause can be recorded');
select is((select (public.close_work_permit(id, updated_at)).status from public.qhse_work_permits),
  'closed', 'Closing a paused permit archives it');
select ok(
  (select ends_at = closed_at and ends_at >= starts_at and jsonb_array_length(pause_history) = 2
     and pause_history->1->>'ended_with' = 'close' from public.qhse_work_permits),
  'Server closure captures the actual end and finishes the second pause'
);

update public.qhse_work_permits set title = 'Changed archive';
select is((select title from public.qhse_work_permits), 'Permit fixture GOURY', 'Archived permits remain readable and immutable');
select throws_ok(
  $q$delete from public.qhse_work_permits$q$, '42501', null,
  'Removing a pin never grants permission to delete its permit'
);

-- A caller knowing a permit UUID and revision still needs the real company admin role.
select set_config('request.jwt.claim.sub', (select actor::text from permit_test_actors where label = 'admin'), true);
select set_config('test.delete_permit_id', id::text, true),
  set_config('test.delete_permit_updated_at', updated_at::text, true)
from public.qhse_work_permits where title = 'Permit fixture GOURY';

select set_config('request.jwt.claim.sub', (select actor::text from permit_test_actors where label = 'marin'), true);
select throws_ok(
  $q$select public.delete_work_permit(current_setting('test.delete_permit_id')::uuid,
    current_setting('test.delete_permit_updated_at')::timestamptz)$q$,
  '42501', null, 'Marin cannot delete a permit'
);
select is(
  (select array_agg(name || ':' || length_overall) from public.list_work_permit_locations_with_lengths()),
  array['GOURY:31.45 m'], 'Length metadata remains restricted to the assigned vessel'
);

select set_config('request.jwt.claim.sub', (select actor::text from permit_test_actors where label = 'capitaine'), true);
select throws_ok(
  $q$select public.delete_work_permit(current_setting('test.delete_permit_id')::uuid,
    current_setting('test.delete_permit_updated_at')::timestamptz)$q$,
  '42501', null, 'Capitaine cannot delete a permit'
);

select set_config('request.jwt.claim.sub', (select actor::text from permit_test_actors where label = 'direction'), true);
select throws_ok(
  $q$select public.delete_work_permit(current_setting('test.delete_permit_id')::uuid,
    current_setting('test.delete_permit_updated_at')::timestamptz)$q$,
  '42501', null, 'Direction cannot delete a permit despite fleet visibility'
);

select set_config('request.jwt.claim.sub', (select actor::text from permit_test_actors where label = 'foreign-admin'), true);
select throws_ok(
  $q$select public.delete_work_permit(current_setting('test.delete_permit_id')::uuid,
    current_setting('test.delete_permit_updated_at')::timestamptz)$q$,
  '42501', null, 'An admin cannot delete a permit in another company'
);

select set_config('request.jwt.claim.sub', (select actor::text from permit_test_actors where label = 'admin'), true);
select throws_ok(
  $q$select public.delete_work_permit(current_setting('test.delete_permit_id')::uuid,
    current_setting('test.delete_permit_updated_at')::timestamptz - interval '1 microsecond')$q$,
  '40001', null, 'An admin cannot delete an outdated revision'
);
select throws_ok(
  $q$delete from public.qhse_work_permits$q$, '42501', null,
  'Admin deletion still requires the controlled RPC'
);
select lives_ok(
  $q$select public.delete_work_permit(current_setting('test.delete_permit_id')::uuid,
    current_setting('test.delete_permit_updated_at')::timestamptz)$q$,
  'An admin can delete a permit in their company'
);
select is((select count(*) from public.qhse_work_permits where title = 'Permit fixture GOURY'), 0::bigint,
  'The deleted permit no longer appears in archives');
select is((select count(*) from public.qhse_work_permits where title = 'Permit fixture Yard'), 1::bigint,
  'The other permit is preserved');
select is(private.qhse_plan_keys((select id from permit_test_locations where label = 'YARD - Le Havre')),
  array['yard-3d','3d-main'], 'The yard supports its legacy pins and the single interactive quay level');
select lives_ok($q$
  insert into public.qhse_events(vessel_id, kind, title, description, occurred_at, zone, plan_key, point_x, point_y, point_height)
  select id, 'hazard', 'Essai', 'Description', current_timestamp, 'Quai', '3d-main', .45, .32, 0
  from permit_test_locations where label = 'YARD - Le Havre'
$q$, 'The quay accepts a ground-level event on its 3D model');
select throws_ok($q$
  insert into public.qhse_events(vessel_id, kind, title, description, occurred_at, zone, plan_key, point_x, point_y, point_height)
  select id, 'hazard', 'Essai', 'Description', current_timestamp, 'Quai', '3d-below', .45, .32, 0
  from permit_test_locations where label = 'YARD - Le Havre'
$q$, '42501', null, 'The quay rejects a lower deck that exists only on vessels');
select set_config('request.jwt.claim.sub', (select actor::text from permit_test_actors where label = 'marin'), true);
select lives_ok($q$
  insert into public.qhse_events(vessel_id, kind, title, description, occurred_at, zone, plan_key, point_x, point_y, point_height)
  select l.id, k, 'Essai', 'Description', current_timestamp, 'Machine', '3d-below', .45, .32, .95
  from permit_test_locations l cross join unnest(array['accident','near_miss','hazard']) k
  where l.label = 'GOURY'
$q$, 'Assigned crew can report all three kinds without a permit');
select is((select count(*) from public.qhse_events), 3::bigint, 'Crew can read their site register');
select throws_ok($q$
  insert into public.qhse_events(vessel_id, kind, title, description, occurred_at, zone)
  select id, 'hazard', 'Essai', 'Description', current_timestamp, 'Quai' from permit_test_locations where label = 'YARD - Le Havre'
$q$, '42501', null, 'Crew cannot file an event at another site');
select throws_ok($q$
  insert into public.qhse_events(vessel_id, kind, title, description, occurred_at, zone, plan_key, point_x, point_y, point_height)
  select id, 'hazard', 'Essai', 'Description', current_timestamp, 'Pont', '3d-bridge', .45, .32, 3.8
  from permit_test_locations where label = 'GOURY'
$q$, '42501', null, 'A deck of another model cannot be used');
select lives_ok($q$
  insert into public.qhse_work_permits(vessel_id, title, permit_type, zone, starts_at, plan_key, point_x, point_y, point_height, exclusion_zones)
  select id, 'Essai 3D', 'point-chaud', 'Cuisine', current_timestamp, '3d-main', .45, .32, 3.85,
  '[{"planKey":"3d-shelter","points":[{"x":0,"y":0},{"x":0.5,"y":0},{"x":0.25,"y":0.5}]}]'::jsonb
  from permit_test_locations where label = 'GOURY'
$q$, 'A permit can carry a 3D marker and a zone on another deck');
select is((select point_height from public.qhse_work_permits where title = 'Essai 3D'), 3.85::double precision,
  'The marker retains its height');

select set_config('test.accident', (select id::text from public.qhse_events where kind = 'accident'), true);
select set_config('test.near_miss', (select id::text from public.qhse_events where kind = 'near_miss'), true);
select set_config('test.hazard', (select id::text from public.qhse_events where kind = 'hazard'), true);
select set_config('test.media_path', current_setting('test.accident') || '/' || gen_random_uuid()::text, true);
select is((public.qhse_event_followup(current_setting('test.accident')::uuid)->>'can_close')::boolean, false,
  'A real assigned sailor can read but cannot close the incident');
select throws_ok($q$update public.qhse_events set treatment_status='closed'$q$, '42501', null,
  'Incident state is not writable by client');
select throws_ok($q$insert into public.qhse_event_updates(event_id,kind,author_name,body)
  values(current_setting('test.accident')::uuid,'comment','Impostor','Forged comment')$q$, '42501', null,
  'History authors cannot be forged');
select is(public.append_qhse_event_update(current_setting('test.accident')::uuid,'comment','Direct witness')
  ->>'treatment_status', 'untreated', 'A sailor comment does not start treatment');
select is(public.qhse_event_followup(current_setting('test.accident')::uuid)#>>'{entries,0,author_name}',
  'Permit fixture marin', 'Comment records the author from the crew record');
select throws_ok($q$select public.append_qhse_event_update(current_setting('test.accident')::uuid,'closed')$q$,
  '42501', null, 'A sailor cannot close a report');
select lives_ok($q$insert into storage.objects(bucket_id,name,owner_id,metadata)
  values('qhse-event-files', current_setting('test.media_path'), auth.uid()::text, '{"size":155,"mimetype":"video/mp4"}')$q$,
  'The reporter can stage a video for an accessible incident');
select throws_ok($q$select public.append_qhse_event_update(current_setting('test.hazard')::uuid,
  'proof',null,'pont.mp4',current_setting('test.media_path'))$q$, '22023', null,
  'A media file cannot be attached to a different incident');
select throws_ok($q$select public.append_qhse_event_update(current_setting('test.accident')::uuid,
  'media',null,'pont.mp4.exe',current_setting('test.media_path'))$q$, '22023', null,
  'A download cannot masquerade as an executable');
select set_config('request.jwt.claim.sub', (select actor::text from permit_test_actors where label = 'capitaine'), true);
select throws_ok($q$select public.append_qhse_event_update(current_setting('test.accident')::uuid,
  'media',null,'pont.mp4',current_setting('test.media_path'))$q$, '22023', null,
  'A captain cannot claim another person’s upload');
select set_config('request.jwt.claim.sub', (select actor::text from permit_test_actors where label = 'marin'), true);
select is(public.append_qhse_event_update(current_setting('test.accident')::uuid,
  'media',null,'pont.mp4',current_setting('test.media_path'))#>>'{entries,0,file_name}', 'pont.mp4',
  'A sailor can add video evidence');
select set_config('request.jwt.claim.sub', (select actor::text from permit_test_actors where label = 'capitaine'), true);
select is(public.append_qhse_event_update(current_setting('test.near_miss')::uuid,'comment','Observed')
  ->>'treatment_status', 'untreated', 'A captain comment alone does not start treatment');
select is((public.qhse_event_followup(current_setting('test.near_miss')::uuid)->>'can_close')::boolean, true,
  'An assigned captain can close the incident');
select is(public.append_qhse_event_update(current_setting('test.near_miss')::uuid,'closed')->>'treatment_status',
  'closed', 'Closure requires no proof');
select ok(document_blob_private.storage_allowed('read', 'qhse-event-files', current_setting('test.media_path')),
  'The document gateway can evaluate the linked media policy without an object id');
select is((select count(*) from storage.objects where name = current_setting('test.media_path')), 1::bigint,
  'A crew member can retrieve registered evidence');
select set_config('request.jwt.claim.sub', (select actor::text from permit_test_actors where label = 'armement'), true);
select is(public.append_qhse_event_update(current_setting('test.accident')::uuid,'action','First action')
  ->>'treatment_status', 'untreated', 'An action is not a management comment');
select is(public.append_qhse_event_update(current_setting('test.accident')::uuid,'comment','Received')
  ->>'treatment_status', 'ongoing', 'Armement starts processing with a comment');
select is((public.qhse_event_followup(current_setting('test.accident')::uuid)->>'can_close')::boolean, true,
  'Armement can settle an accessible incident');
select set_config('request.jwt.claim.sub', (select actor::text from permit_test_actors where label = 'direction'), true);
select throws_ok($q$select public.append_qhse_event_update(current_setting('test.hazard')::uuid,'comment',E' \n\t')$q$,
  '23514', null, 'A whitespace-only management comment cannot start treatment');
select is(public.append_qhse_event_update(current_setting('test.hazard')::uuid,'comment','Received')
  ->>'treatment_status', 'ongoing', 'Direction starts processing with a comment');
select set_config('test.proof_path', current_setting('test.hazard') || '/' || gen_random_uuid()::text, true);
insert into storage.objects(bucket_id,name,owner_id,metadata)
  values('qhse-event-files', current_setting('test.proof_path'), auth.uid()::text, '{"size":155,"mimetype":"application/pdf"}');
select throws_ok($q$select public.append_qhse_event_update(current_setting('test.hazard')::uuid,
  'media',null,'proof.pdf',current_setting('test.proof_path'))$q$, '22023', null,
  'A document cannot be passed as a photo or video');
select is(public.append_qhse_event_update(current_setting('test.hazard')::uuid,
  'proof',null,'proof.pdf',current_setting('test.proof_path'))#>>'{entries,0,file_name}', 'proof.pdf',
  'Direction can record documentary evidence');
select is(public.append_qhse_event_update(current_setting('test.hazard')::uuid,'closed')->>'treatment_status',
  'closed', 'Direction can settle the incident with proof');
select is(public.append_qhse_event_update(current_setting('test.accident')::uuid,'action','Second action')
  ->>'treatment_status', 'ongoing', 'Further corrective actions preserve the status');
select set_config('request.jwt.claim.sub', (select actor::text from permit_test_actors where label = 'admin'), true);
select is(public.append_qhse_event_update(current_setting('test.accident')::uuid,'closed')->>'treatment_status',
  'closed', 'An administrator may settle the accident');
select is(jsonb_array_length(public.qhse_event_followup(current_setting('test.accident')::uuid)->'entries'), 6,
  'The full history remains available after closure');
select throws_ok($q$select public.append_qhse_event_update(current_setting('test.accident')::uuid,'comment','Stale')$q$,
  '55000', null, 'A stale session cannot change a closed incident');
select throws_ok($q$insert into storage.objects(bucket_id,name,owner_id,metadata)
  values('qhse-event-files', current_setting('test.accident') || '/' || gen_random_uuid()::text,
    auth.uid()::text, '{"size":155,"mimetype":"image/jpeg"}')$q$,
  '42501', null, 'A closed incident rejects new uploads');
select set_config('request.jwt.claim.sub', (select actor::text from permit_test_actors where label = 'unassigned'), true);
select is((select count(*) from public.qhse_events), 0::bigint, 'No access without confirmed assignment');
select is((select count(*) from public.qhse_event_updates), 0::bigint, 'No history outside confirmed assignment');
select throws_ok($q$select public.append_qhse_event_update(current_setting('test.accident')::uuid,'comment','Stale')$q$,
  '42501', null, 'A provisional assignment cannot comment on an incident');
select ok(not document_blob_private.storage_allowed('read', 'qhse-event-files', current_setting('test.media_path')),
  'The document gateway cannot disclose media outside the current assignment');
select is((select count(*) from storage.objects where name = current_setting('test.media_path')), 0::bigint,
  'No evidence outside confirmed assignment');
select set_config('request.jwt.claim.sub', (select actor::text from permit_test_actors where label = 'foreign-admin'), true);
select is((select count(*) from public.qhse_events), 0::bigint, 'Events are isolated by company');
select is(public.qhse_event_followup(current_setting('test.hazard')::uuid), null::jsonb,
  'Incident history is inaccessible across companies');
select throws_ok($q$select public.append_qhse_event_update(current_setting('test.hazard')::uuid,'closed')$q$,
  '42501', null, 'A foreign administrator cannot close an incident');
select * from finish();
rollback;
