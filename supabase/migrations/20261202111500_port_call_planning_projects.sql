-- Project port details are drawn from the contract catalogue without exposing the
-- catalogue or draft Planning to the field profiles of the current company.
create function private.port_call_projects()
returns table (
  id bigint, label text, starts_on date, ends_on date,
  departure_port text, arrival_port text, vessels jsonb
)
language sql stable security definer set search_path = '' as $$
  with actor as (
    select company.id as company_id, (now() at time zone 'Europe/Paris')::date as first_day,
      public.has_company_role(company.id, array['admin', 'direction', 'armement']) as uses_live_planning
    from (select public.current_planning_company_id() as id) company
    where (select auth.uid()) is not null
      and public.has_company_role(company.id, array['admin', 'direction', 'armement', 'capitaine', 'marin'])
  ),
  occurrences as (
    select actor.company_id, actor.first_day, actor.uses_live_planning, occurrence.id, occurrence.catalog_project_id,
      occurrence.title, occurrence.starts_on, occurrence.ends_on, occurrence.event_type, occurrence.status,
      occurrence.cancelled_at,
      array[occurrence.primary_vessel_id, occurrence.secondary_vessel_id] || array(
        select link.vessel_id from public.planning_operation_vessels link
        where link.company_id = actor.company_id and link.planning_occurrence_id = occurrence.id
      ) as vessel_ids
    from actor
    join public.planning_projects occurrence on occurrence.company_id = actor.company_id
    where actor.uses_live_planning
      and occurrence.starts_on <= actor.first_day + 4
      and coalesce(occurrence.ends_on, occurrence.starts_on) >= actor.first_day

    union all

    select actor.company_id, actor.first_day, actor.uses_live_planning, occurrence.id, occurrence.catalog_project_id,
      occurrence.title, occurrence.starts_on, occurrence.ends_on, occurrence.event_type, occurrence.status,
      occurrence.cancelled_at,
      array[occurrence.primary_vessel_id, occurrence.secondary_vessel_id] || occurrence.vessel_ids
    from actor
    cross join lateral jsonb_to_recordset(
      case when not actor.uses_live_planning then public.latest_planning_release() #> '{snapshot,projects}' end
    ) occurrence(id bigint, catalog_project_id bigint, title text, starts_on date, ends_on date,
      event_type text, status text, cancelled_at timestamptz, primary_vessel_id bigint, secondary_vessel_id bigint, vessel_ids bigint[])
  )
  select occurrence.id,
    case when position(upper(btrim(project.project_code)) in upper(occurrence.title)) = 1 then occurrence.title
      else concat_ws(' — ', nullif(btrim(project.project_code), ''), occurrence.title) end,
    occurrence.starts_on, coalesce(occurrence.ends_on, occurrence.starts_on),
    coalesce(project.delivery_port, ''), coalesce(project.redelivery_port, ''),
    operation_vessels.vessels
  from occurrences occurrence
  left join public.projects project on project.id = occurrence.catalog_project_id
    and project.company_id = occurrence.company_id
  cross join lateral (
    select jsonb_agg(jsonb_build_object(
      'id', vessel.id, 'name', vessel.name, 'lengthOverall', vessel.length_overall,
      'phone', coalesce(vessel.contact_phone, ''), 'email', coalesce(vessel.contact_email, '')
    ) order by vessel.id) as vessels
    from public.vessels vessel
    where vessel.company_id = occurrence.company_id and vessel.active and vessel.asset_kind = 'vessel'
      and vessel.id = any(occurrence.vessel_ids)
      and (occurrence.uses_live_planning or public.planning_can_read_row(occurrence.company_id, vessel.id, null,
        greatest(occurrence.starts_on, occurrence.first_day),
        least(coalesce(occurrence.ends_on, occurrence.starts_on), occurrence.first_day + 4)))
  ) operation_vessels
  where occurrence.starts_on <= occurrence.first_day + 4
    and coalesce(occurrence.ends_on, occurrence.starts_on) >= occurrence.first_day
    and occurrence.cancelled_at is null and lower(btrim(coalesce(occurrence.status, ''))) not in ('annulé', 'annule', 'cancelled')
    and project.archived_at is null
    and (occurrence.event_type = 'operation' or (occurrence.event_type = 'transit' and project.id is not null))
    and operation_vessels.vessels is not null
  order by occurrence.starts_on, occurrence.title, occurrence.id;
$$;

create function public.port_call_projects()
returns table (
  id bigint, label text, starts_on date, ends_on date,
  departure_port text, arrival_port text, vessels jsonb
)
language sql stable security invoker set search_path = '' as $$
  select * from private.port_call_projects();
$$;

revoke all on function private.port_call_projects(), public.port_call_projects() from public, anon, authenticated;
grant execute on function private.port_call_projects(), public.port_call_projects() to authenticated;
notify pgrst, 'reload schema';
