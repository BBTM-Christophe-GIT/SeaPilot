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
  ('Escale jour 5','Escale affecté',null,4,4,false),
  ('Escale jour 6','Escale affecté',null,5,5,false),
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

do $$
begin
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
end $$;

select set_config('request.jwt.claim.sub','ae5ca1e0-0000-4000-8000-000000000002',true);
do $$
begin
  assert (select array_agg(label order by starts_on) from public.port_call_projects()) =
    array['P90064 — Escale en cours','P90064 — Escale jour 5'], 'Capitaine scope leaked drafts or lost the published itinerary';
end $$;

select set_config('request.jwt.claim.sub','ae5ca1e0-0000-4000-8000-000000000003',true);
do $$
begin
  assert not exists(select 1 from public.port_call_projects()), 'Unassigned Marin can read a project itinerary';
end $$;

select set_config('request.jwt.claim.sub','ae5ca1e0-0000-4000-8000-000000000004',true);
do $$
begin
  assert (select array_agg(label order by label) from public.port_call_projects()) =
    array['Escale brouillon','P90064 — Escale en cours','P90064 — Escale hors affectation','P90064 — Escale jour 5'],
    'Administrator did not receive only the current company scheduled projects in the five-day window';
  assert (select jsonb_array_length(vessels) from public.port_call_projects() where label = 'P90064 — Escale en cours') = 2,
    'Administrator lost a participating vessel';
end $$;

select set_config('request.jwt.claim.sub','ae5ca1e0-0000-4000-8000-000000000005',true);
do $$
begin
  assert (select array_agg(label) from public.port_call_projects()) = array['Escale société distante'], 'A foreign actor can read other-company projects';
end $$;

rollback;
