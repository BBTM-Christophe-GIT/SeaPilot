begin;

insert into public.companies(code, name)
values ('port-call-test', 'Société d’escale'), ('port-call-other', 'Société distincte');

insert into auth.users(id,email)
select ('ae5ca1e0-0000-4000-8000-' || lpad(actor::text,12,'0'))::uuid,
  'escale-' || actor || '@example.invalid'
from generate_series(1,5) actor;

insert into public.profiles(id,email,display_name,active_company_id)
select actor.id,actor.email,'Escale ' || right(actor.id::text,1),company.id
from auth.users actor
join public.companies company on company.code = case when right(actor.id::text,1) = '5'
  then 'port-call-other' else 'port-call-test' end
where actor.id::text like 'ae5ca1e0-%';

insert into public.company_memberships(company_id,user_id,active)
select active_company_id,id,true from public.profiles where id::text like 'ae5ca1e0-%'
on conflict(company_id,user_id) do update set active = true;

insert into public.user_roles(user_id,company_id,role_key)
select id,active_company_id,case right(id::text,1) when '2' then 'capitaine'
  when '4' then 'admin' when '5' then 'admin' else 'marin' end
from public.profiles where id::text like 'ae5ca1e0-%';

insert into public.people(company_id,user_id,first_name,last_name,function_label,active)
select active_company_id,id,'Escale',right(id::text,1),
  case when right(id::text,1) = '2' then 'Capitaine' else 'Matelot' end,true
from public.profiles where id::text like 'ae5ca1e0-%';

insert into public.vessels(company_id,name,asset_kind,active,contact_phone,contact_email)
select company.id,fixture.name,'vessel',true,'+33 1 11 11 11 11',fixture.email
from (values
  ('port-call-test','Escale affecté','vessel-1@example.invalid'),
  ('port-call-test','Escale non affecté','vessel-2@example.invalid'),
  ('port-call-other','Escale autre compagnie','vessel-3@example.invalid')
) fixture(company_code,name,email)
join public.companies company on company.code = fixture.company_code;

insert into public.projects(company_id,title,project_code,delivery_port,redelivery_port,source_label,sharepoint_list_id,sharepoint_item_id)
select id,'Projet de référence Escale','P90064','Brest','Le Havre — Quai de l’Europe','sharepoint','port-call-ci','90064'
from public.companies where code = 'port-call-test';

insert into public.planning_assignments(company_id,vessel_id,crew_person_id,captain_person_id,
  starts_on,ends_on,assignment_role,confirmation_status,watch_group,source_label)
select member.company_id,vessel.id,member.id,captain.id,
  (now() at time zone 'Europe/Paris')::date - 2,(now() at time zone 'Europe/Paris')::date + 4,
  member.function_label,'confirmed','Bordée A','port-call-test'
from public.people member
join public.vessels vessel on vessel.company_id = member.company_id and vessel.name = 'Escale affecté'
join public.people captain on captain.company_id = member.company_id and captain.user_id = 'ae5ca1e0-0000-4000-8000-000000000002'
where member.user_id in ('ae5ca1e0-0000-4000-8000-000000000001','ae5ca1e0-0000-4000-8000-000000000002');

with day as (select (now() at time zone 'Europe/Paris')::date as first_day)
insert into public.planning_projects(company_id,title,catalog_project_id,primary_vessel_id,secondary_vessel_id,
  starts_on,ends_on,cancelled_at,event_type,status,source_label)
select vessel.company_id,fixture.title,project.id,vessel.id,secondary.id,
  day.first_day + fixture.start_offset,day.first_day + fixture.end_offset,
  case when fixture.cancelled then now() end,'operation','Validé','port-call-test'
from (values
  ('Escale en cours','Escale affecté','Escale non affecté',-2,1,false),
  ('Escale jour 5','Escale affecté',null,4,6,false),
  ('Escale jour 6','Escale affecté',null,5,5,false),
  ('Escale jour 7','Escale affecté',null,6,6,false),
  ('Escale jour 8','Escale affecté',null,7,7,false),
  ('Escale terminée','Escale affecté',null,-2,-1,false),
  ('Escale annulée','Escale affecté',null,0,1,true),
  ('Escale hors affectation','Escale non affecté',null,0,1,false),
  ('Escale société distante','Escale autre compagnie',null,0,1,false)
) fixture(title,vessel_name,secondary_name,start_offset,end_offset,cancelled)
join public.vessels vessel on vessel.name = fixture.vessel_name
left join public.vessels secondary on secondary.name = fixture.secondary_name and secondary.company_id = vessel.company_id
left join public.projects project on project.company_id = vessel.company_id and project.project_code = 'P90064'
cross join day;

insert into public.planning_releases(company_id,version_number,snapshot,published_by,published_by_name)
select company.id,1,public.planning_release_snapshot(company.id),actor.id,actor.display_name
from public.companies company
join public.profiles actor on actor.active_company_id = company.id and actor.id in (
  'ae5ca1e0-0000-4000-8000-000000000004','ae5ca1e0-0000-4000-8000-000000000005'
)
where company.code in ('port-call-test','port-call-other');

insert into public.planning_projects(company_id,title,primary_vessel_id,starts_on,ends_on,event_type,status,source_label)
select company_id,'Escale brouillon',id,(now() at time zone 'Europe/Paris')::date,
  (now() at time zone 'Europe/Paris')::date,'operation','Brouillon','port-call-test'
from public.vessels where name = 'Escale affecté';

-- A deliberately off-centre extra vertex distinguishes an area centroid from
-- a vertex average. A second zone must not pull the weather point into the buffer.
update public.projects set location_plan = '{
  "version":1,"etd":"","charts":"","includeInPdf":false,"points":[],"waypoints":[],
  "zones":[
    {"id":"buffer","name":"Zone tampon","vertices":[]},
    {"id":"work","name":"Zone de Travaux","vertices":[
      {"latitude":"49","longitude":"1"},{"latitude":"49","longitude":"1,2"},
      {"latitude":"49","longitude":"3"},{"latitude":"50","longitude":"3"},{"latitude":"50","longitude":"1"}
    ]}
  ]
}'::jsonb where project_code = 'P90064' and sharepoint_list_id = 'port-call-ci';

create temporary table schedule_scope as
select array_agg(id) as ids, min(id) filter (where name = 'Escale affecté') as ship,
  (now() at time zone 'Europe/Paris')::date as first_day
from public.vessels where name in ('Escale affecté','Escale non affecté','Escale autre compagnie');
grant select on schedule_scope to authenticated;

do $$
begin
  assert not has_function_privilege('anon','public.home_vessel_schedule(bigint[])','EXECUTE')
    and not has_function_privilege('anon','private.home_vessel_schedule(bigint[])','EXECUTE'), 'Anonymous fleet schedule';
  assert private.home_project_position('{"zones":[],"points":[{"latitude":"49","longitude":"0"}],"waypoints":[]}'::jsonb)
    = array[49,0]::numeric[], 'Single site lost';
  assert private.home_project_position('{"zones":[{"name":"A"},{"name":"B"}]}'::jsonb) is null,
    'Ambiguous project location should not produce a weather point';
  assert private.home_project_position('{"zones":[{"name":"Zone de travaux","vertices":[
    {"latitude":"49","longitude":"0"},{"latitude":"50","longitude":"1"},{"latitude":"invalid","longitude":"1"}
  ]}]}'::jsonb) is null, 'Incomplete geometry should not produce a weather point';
  assert not has_function_privilege('anon','public.port_call_projects()','EXECUTE'), 'Anonymous users can run the itinerary query';
  assert not has_function_privilege('anon','private.port_call_projects()','EXECUTE'), 'Anonymous users can run the private itinerary query';
end $$;

set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub','ae5ca1e0-0000-4000-8000-000000000001',true);
do $$
declare project record;
begin
  assert (select array_agg(label order by starts_on) from public.port_call_projects()) =
    array['P90064 — Escale en cours','P90064 — Escale jour 5'], 'Marin sees only published projects with an overlapping assignment';
  select * into project from public.port_call_projects() where label = 'P90064 — Escale en cours';
  assert project.departure_port = 'Brest' and project.arrival_port = 'Le Havre — Quai de l’Europe', 'Linked itinerary missing';
  assert jsonb_array_length(project.vessels) = 1 and project.vessels #>> '{0,email}' = 'vessel-1@example.invalid',
    'Marin received contacts for another vessel or lost assigned contact';
  assert not exists(select 1 from public.projects where project_code = 'P90064'), 'Itinerary RPC opened the catalogue';
  assert (select array_agg(day - scope.first_day order by day) from schedule_scope scope
    cross join lateral public.home_vessel_schedule(scope.ids) s) = array[0,1,4], 'Marin sees draft or unassigned dates';
  assert not exists(select 1 from schedule_scope scope cross join lateral public.home_vessel_schedule(scope.ids) s
    where s.vessel_id <> scope.ship or s.project_code is distinct from 'P90064'
      or s.latitude is distinct from 49.5 or s.longitude is distinct from 2), 'Marin weather position or roster scope';
end $$;

select set_config('request.jwt.claim.sub','ae5ca1e0-0000-4000-8000-000000000002',true);
do $$
begin
  assert (select array_agg(label order by starts_on) from public.port_call_projects()) =
    array['P90064 — Escale en cours','P90064 — Escale jour 5'], 'Capitaine scope leaked drafts or lost the published itinerary';
  assert (select array_agg(project_name order by day) from schedule_scope scope
    cross join lateral public.home_vessel_schedule(scope.ids) s)
    = array['Escale en cours','Escale en cours','Escale jour 5'], 'Captain received draft schedule or days after relief';
end $$;

select set_config('request.jwt.claim.sub','ae5ca1e0-0000-4000-8000-000000000003',true);
do $$
begin
  assert not exists(select 1 from public.port_call_projects()), 'Unassigned Marin can read a project itinerary';
  assert not exists(select 1 from schedule_scope scope cross join lateral public.home_vessel_schedule(scope.ids)),
    'Unassigned sailor can read a fleet schedule';
end $$;

select set_config('request.jwt.claim.sub','ae5ca1e0-0000-4000-8000-000000000004',true);
do $$
begin
  assert (select array_agg(label order by label) from public.port_call_projects()) =
    array['Escale brouillon','P90064 — Escale en cours','P90064 — Escale hors affectation','P90064 — Escale jour 5'],
    'Administrator did not receive only the current company scheduled projects in the five-day window';
  assert (select jsonb_array_length(vessels) from public.port_call_projects() where label = 'P90064 — Escale en cours') = 2,
    'Administrator lost a participating vessel';
  assert (select array_agg(day - scope.first_day order by day) from schedule_scope scope
    cross join lateral public.home_vessel_schedule(array[scope.ship]) s) = array[0,0,1,4,5,5,6,6],
    'Office missed the last day or an overlapping occurrence, or leaked another date or vessel';
  assert (select count(*) from schedule_scope scope cross join lateral public.home_vessel_schedule(scope.ids) s
    where project_name = 'Escale en cours') = 4, 'Secondary vessel missing from fleet schedule';
  assert not exists(select 1 from schedule_scope scope cross join lateral public.home_vessel_schedule(scope.ids) s
    where project_name = 'Escale société distante'), 'Cross-company schedule';
end $$;

select set_config('request.jwt.claim.sub','ae5ca1e0-0000-4000-8000-000000000005',true);
do $$
begin
  assert (select array_agg(label) from public.port_call_projects()) = array['Escale société distante'], 'A foreign actor can read other-company projects';
  assert not exists(select 1 from schedule_scope scope cross join lateral public.home_vessel_schedule(array[scope.ship])),
    'Foreign actor can read a fleet schedule';
end $$;

reset role;
select set_config('request.jwt.claim.sub','',true);
create temporary table port_call_contact_fixture as
select project.id as project_id, vessel.id as vessel_id, project.secondary_vessel_id as other_vessel_id, vessel.company_id,
  (now() at time zone 'Europe/Paris')::date as arrival_day,
  (select id from public.planning_projects where title = 'Escale brouillon') as draft_id
from public.planning_projects project
join public.vessels vessel on vessel.id = project.primary_vessel_id
where project.title = 'Escale en cours';
grant select on port_call_contact_fixture to authenticated;

update public.people set phone = '+33 1 11 11 11 12', email = 'original@example.invalid'
where user_id = 'ae5ca1e0-0000-4000-8000-000000000002';

insert into public.people(company_id,first_name,last_name,function_label,active,phone,email)
select fixture.company_id, 'Capitaine', contact.name, contact.rank, true, contact.phone, contact.email
from port_call_contact_fixture fixture
cross join (values
  ('Relève port-call', 'Matelot', '+33 1 11 11 11 13', 'replacement@example.invalid'),
  ('Autre bordée port-call', 'Capitaine', '+33 1 11 11 11 14', 'other-watch@example.invalid')
) contact(name,rank,phone,email);

insert into public.planning_assignments(company_id,vessel_id,crew_person_id,starts_on,ends_on,
  assignment_role,status_label,confirmation_status,watch_group,source_label)
select fixture.company_id,fixture.vessel_id,person.id,fixture.arrival_day,fixture.arrival_day,
  person.function_label,'En Mer','confirmed',
  case when person.last_name = 'Relève port-call' then 'Bordée A' else 'Bordée B' end,
  'port-call-test'
from port_call_contact_fixture fixture
join public.people person on person.company_id = fixture.company_id
where person.last_name in ('Relève port-call','Autre bordée port-call');

insert into public.planning_days(company_id,vessel_id,person_id,work_date,function_label,sailor_status,slot365,source_label)
select fixture.company_id,fixture.vessel_id,person.id,fixture.arrival_day,
  case when person.last_name = 'Relève port-call' then 'Capitaine' else 'Matelot' end,
  'En Mer','assignment:' || assignment.id::text,'seapilot-assignment-note'
from port_call_contact_fixture fixture
join public.planning_assignments assignment on assignment.company_id = fixture.company_id and assignment.vessel_id = fixture.vessel_id
join public.people person on person.id = assignment.crew_person_id and person.company_id = fixture.company_id
where person.last_name = 'Relève port-call' or person.user_id = 'ae5ca1e0-0000-4000-8000-000000000002';

-- A published plan contains the temporary captain. A later live edit has
-- restored the regular captain but is only visible to the office profiles.
insert into public.planning_releases(company_id,version_number,snapshot,published_by,published_by_name)
select fixture.company_id,2,public.planning_release_snapshot(fixture.company_id)
  || jsonb_build_object('projects', previous.snapshot -> 'projects'),actor.id,actor.display_name
from port_call_contact_fixture fixture
join public.planning_releases previous on previous.company_id = fixture.company_id and previous.version_number = 1
join public.profiles actor on actor.active_company_id = fixture.company_id and actor.id = 'ae5ca1e0-0000-4000-8000-000000000004';
delete from public.planning_days day
using port_call_contact_fixture fixture
where day.company_id = fixture.company_id and day.source_label = 'seapilot-assignment-note';

update public.vessels set contact_email = null where id = (select vessel_id from port_call_contact_fixture);

do $$
begin
  assert not has_function_privilege('anon','public.port_call_captain_contact(bigint,bigint,date,text)','EXECUTE'),
    'Anonymous users can run the captain contact query';
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','ae5ca1e0-0000-4000-8000-000000000001',true);
do $$
declare fixture port_call_contact_fixture%rowtype;
begin
  select * into fixture from port_call_contact_fixture;
  assert not exists(select 1 from public.port_call_captain_contact(fixture.project_id, fixture.vessel_id, fixture.arrival_day, 'Bordée A')),
    'Captain contacts were returned when the vessel already had a phone';
end $$;

reset role;
update public.vessels set contact_phone = null where id = (select vessel_id from port_call_contact_fixture);

set local role authenticated;
do $$
declare fixture port_call_contact_fixture%rowtype;
begin
  select * into fixture from port_call_contact_fixture;
  assert (select row(phone,email)::text from public.port_call_captain_contact(
    fixture.project_id, fixture.vessel_id, fixture.arrival_day, 'Bordée A'))
    = row('+33 1 11 11 11 13','replacement@example.invalid')::text, 'Marin did not receive the effective published captain contact';
  assert not exists(select 1 from public.people where email = 'replacement@example.invalid'), 'The signature RPC opened HR data';
  assert not exists(select 1 from public.port_call_captain_contact(fixture.project_id, fixture.vessel_id, fixture.arrival_day, 'Bordée B')),
    'Marin can access another watch even though the issuer has a watch';
  assert not exists(select 1 from public.port_call_captain_contact(fixture.draft_id, fixture.vessel_id, fixture.arrival_day, 'Bordée A')),
    'Marin can access contact data through an unauthorized project';
  assert not exists(select 1 from public.port_call_captain_contact(fixture.project_id, fixture.vessel_id, fixture.arrival_day - 3, 'Bordée A')),
    'Marin can access contact data outside the authorized assignment';
end $$;

select set_config('request.jwt.claim.sub','ae5ca1e0-0000-4000-8000-000000000002',true);
do $$
declare fixture port_call_contact_fixture%rowtype;
begin
  select * into fixture from port_call_contact_fixture;
  assert (select email from public.port_call_captain_contact(fixture.project_id, fixture.vessel_id, fixture.arrival_day, 'Bordée A'))
    = 'replacement@example.invalid', 'Capitaine did not receive the effective published captain contact';
end $$;

select set_config('request.jwt.claim.sub','ae5ca1e0-0000-4000-8000-000000000003',true);
do $$
declare fixture port_call_contact_fixture%rowtype;
begin
  select * into fixture from port_call_contact_fixture;
  assert not exists(select 1 from public.port_call_captain_contact(fixture.project_id, fixture.vessel_id, fixture.arrival_day, 'Bordée A')),
    'Unassigned Marin can access contact data';
end $$;

select set_config('request.jwt.claim.sub','ae5ca1e0-0000-4000-8000-000000000004',true);
do $$
declare fixture port_call_contact_fixture%rowtype;
begin
  select * into fixture from port_call_contact_fixture;
  assert (select email from public.port_call_captain_contact(fixture.project_id, fixture.vessel_id, fixture.arrival_day, 'Bordée A'))
    = 'original@example.invalid', 'Office received stale published captain contact';
  assert (select email from public.port_call_captain_contact(fixture.project_id, fixture.vessel_id, fixture.arrival_day, 'Bordée B'))
    = 'other-watch@example.invalid', 'Office issuer without a watch cannot choose the relevant captain';
end $$;

select set_config('request.jwt.claim.sub','ae5ca1e0-0000-4000-8000-000000000005',true);
do $$
declare fixture port_call_contact_fixture%rowtype;
begin
  select * into fixture from port_call_contact_fixture;
  assert not exists(select 1 from public.port_call_captain_contact(fixture.project_id, fixture.vessel_id, fixture.arrival_day, 'Bordée A')),
    'Foreign actor can access captain contacts';
end $$;

reset role;
select set_config('request.jwt.claim.sub','',true);

insert into public.projects(company_id,title,project_code,source_label,sharepoint_list_id,sharepoint_item_id)
select company_id,'Escale contrat modifié','P90065','sharepoint','port-call-ci','90065'
from port_call_contact_fixture;

insert into public.project_towed_assets(company_id,name,asset_type,length_overall_m,breadth_overall_m,
  max_draft_m,light_displacement_t,flag,classification_society,registration_number,owner_name)
select company_id,asset.name,'Barge',31.25,8.5,2.1,140,'FR','Classe de test','LH 008','Propriétaire privé'
from port_call_contact_fixture cross join (values ('Ponton publié'), ('Ponton de l’opération modifiée')) asset(name);

insert into public.project_contracts(company_id,project_id,towed_asset_id)
select project.company_id, project.id, asset.id
from port_call_contact_fixture fixture
join public.projects project on project.company_id = fixture.company_id and project.project_code in ('P90064','P90065')
join public.project_towed_assets asset on asset.company_id = fixture.company_id
  and asset.name = case project.project_code when 'P90064' then 'Ponton publié' else 'Ponton de l’opération modifiée' end
on conflict (project_id, company_id) do update set towed_asset_id = excluded.towed_asset_id;

update public.planning_projects occurrence set catalog_project_id = project.id
from port_call_contact_fixture fixture
join public.projects project on project.company_id = fixture.company_id and project.project_code = 'P90065'
where occurrence.company_id = fixture.company_id and occurrence.id = fixture.project_id;

do $$
begin
  assert not has_function_privilege('anon','public.port_call_towed_characteristics(bigint,bigint)','EXECUTE'),
    'Anonymous users can run the towed characteristics query';
  assert not has_table_privilege('authenticated','public.project_towed_assets','SELECT'), 'The towed objects catalogue became directly readable';
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','ae5ca1e0-0000-4000-8000-000000000001',true);
do $$
declare fixture port_call_contact_fixture%rowtype; asset record;
begin
  select * into fixture from port_call_contact_fixture;
  select * into asset from public.port_call_towed_characteristics(fixture.project_id, fixture.vessel_id);
  assert asset.name = 'Ponton publié' and asset.asset_type = 'Barge' and asset.length_overall_m = 31.25
    and asset.breadth_overall_m = 8.5 and asset.max_draft_m = 2.1 and asset.light_displacement_t = 140
    and asset.flag = 'FR' and asset.classification_society = 'Classe de test' and asset.registration_number = 'LH 008',
    'Marin did not receive the characteristics of the asset in the published project';
  assert not (to_jsonb(asset) ? 'owner_name'), 'Private owner data leaked into the operational signature';
  assert not exists(select 1 from public.port_call_towed_characteristics(fixture.project_id, fixture.other_vessel_id)),
    'Marin can access a towed object through an unauthorized vessel';
end $$;

select set_config('request.jwt.claim.sub','ae5ca1e0-0000-4000-8000-000000000002',true);
do $$
declare fixture port_call_contact_fixture%rowtype;
begin
  select * into fixture from port_call_contact_fixture;
  assert (select name from public.port_call_towed_characteristics(fixture.project_id, fixture.vessel_id))
    = 'Ponton publié', 'Capitaine did not receive the published towed asset';
end $$;

select set_config('request.jwt.claim.sub','ae5ca1e0-0000-4000-8000-000000000003',true);
do $$
declare fixture port_call_contact_fixture%rowtype;
begin
  select * into fixture from port_call_contact_fixture;
  assert not exists(select 1 from public.port_call_towed_characteristics(fixture.project_id, fixture.vessel_id)),
    'Unassigned Marin can access a towed object';
end $$;

select set_config('request.jwt.claim.sub','ae5ca1e0-0000-4000-8000-000000000004',true);
do $$
declare fixture port_call_contact_fixture%rowtype;
begin
  select * into fixture from port_call_contact_fixture;
  assert (select name from public.port_call_towed_characteristics(fixture.project_id, fixture.vessel_id))
    = 'Ponton de l’opération modifiée', 'Office received stale published towed characteristics';
  assert not exists(select 1 from public.port_call_towed_characteristics(fixture.draft_id, fixture.vessel_id)),
    'A project without a linked asset returned unrelated characteristics';
end $$;

select set_config('request.jwt.claim.sub','ae5ca1e0-0000-4000-8000-000000000005',true);
do $$
declare fixture port_call_contact_fixture%rowtype;
begin
  select * into fixture from port_call_contact_fixture;
  assert not exists(select 1 from public.port_call_towed_characteristics(fixture.project_id, fixture.vessel_id)),
    'Foreign actor can access a towed object from another company';
end $$;

reset role;
do $$
begin
  assert not has_function_privilege('anon', 'public.port_call_harbour_email(text)', 'EXECUTE'),
    'Anonymous users can look up port contacts';
  assert not has_function_privilege('anon', 'public.save_port_call_harbour_email(text,text)', 'EXECUTE'),
    'Anonymous users can save port contacts';
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','ae5ca1e0-0000-4000-8000-000000000001',true);
do $$
begin
  assert public.port_call_harbour_email('name:le havre') is null, 'Unknown port returned an address';
  assert public.save_port_call_harbour_email(' NAME:LE HAVRE ', ' Capitainerie+Escale@port.example.invalid ')
    = 'Capitainerie+Escale@port.example.invalid', 'Marin cannot save the port contact';
  assert public.save_port_call_harbour_email('unlocode:frcer', 'cherbourg@port.example.invalid')
    = 'cherbourg@port.example.invalid', 'Another port cannot store its own address';

  begin
    perform public.save_port_call_harbour_email('name:le havre', E'contact@port.example.invalid\r\nBcc: extra@port.example.invalid');
    raise exception 'An address with a header line was saved';
  exception when check_violation then
    null;
  end;
  begin
    perform public.save_port_call_harbour_email('name:le havre', 'first@port.example.invalid,second@port.example.invalid');
    raise exception 'Multiple addresses were saved';
  exception when check_violation then
    null;
  end;
end $$;

select set_config('request.jwt.claim.sub','ae5ca1e0-0000-4000-8000-000000000002',true);
do $$
begin
  assert public.port_call_harbour_email('name:le havre') = 'Capitainerie+Escale@port.example.invalid',
    'Capitaine cannot retrieve the contact saved by Marin';
  assert public.save_port_call_harbour_email('name:le havre', 'new@port.example.invalid') = 'new@port.example.invalid',
    'Capitaine cannot update the address';
  assert public.port_call_harbour_email('unlocode:frcer') = 'cherbourg@port.example.invalid',
    'Updating one port changed another port address';
end $$;

select set_config('request.jwt.claim.sub','ae5ca1e0-0000-4000-8000-000000000005',true);
do $$
begin
  assert public.port_call_harbour_email('name:le havre') is null, 'Another company can read the address';
  assert public.save_port_call_harbour_email('name:le havre', 'other@port.example.invalid') = 'other@port.example.invalid',
    'Another company cannot maintain its own address for the same port';
end $$;

select set_config('request.jwt.claim.sub','ae5ca1e0-0000-4000-8000-000000000001',true);
do $$
begin
  assert public.port_call_harbour_email('name:le havre') = 'new@port.example.invalid',
    'Another company overwrote the current company address';
end $$;

reset role;
update public.role_module_permissions set is_visible = false where role_key = 'marin' and module_key = 'portCalls';
set local role authenticated;
do $$
begin
  assert public.port_call_harbour_email('name:le havre') is null,
    'A role without Escale access can read port contacts';
  begin
    perform public.save_port_call_harbour_email('name:le havre', 'hidden@port.example.invalid');
    raise exception 'A role without Escale access can update port contacts';
  exception when insufficient_privilege then
    null;
  end;
end $$;

rollback;
