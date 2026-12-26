-- Keep plans, descriptions and full navigation routes out of the fleet payload.
-- The reference point is in [latitude, longitude] order, rounded to six places.
create function private.home_project_position(plan jsonb) returns numeric[]
language plpgsql immutable strict security invoker set search_path = '' as $$
declare
  zone jsonb;
  vertex jsonb;
  lat numeric; lon numeric; prev_lat numeric; prev_lon numeric;
  min_lat numeric; max_lat numeric; min_lon numeric; max_lon numeric;
  weight numeric; area numeric := 0; cx numeric := 0; cy numeric := 0;
begin
  if jsonb_array_length(plan->'zones') > 0 then
    -- Prefer an explicit work zone to the buffer. Do not guess among multiple sites.
    select case when count(*) = 1 then jsonb_agg(z)->0 end into zone
    from jsonb_array_elements(plan->'zones') z
    where lower(btrim(z->>'name')) in ('zone de travaux','zone travaux')
      or (jsonb_array_length(plan->'zones') = 1 and lower(z->>'name') not like '%tampon%');
    if zone is null or jsonb_array_length(zone->'vertices') < 3 then return null; end if;
    -- Signed polygon moments. Include the closing edge even for an open vertex list.
    for vertex in select value from jsonb_array_elements((zone->'vertices') || (zone->'vertices'->0)) loop
      lat := sea_operation_private.capture_coordinate(vertex->>'latitude', 'latitude');
      lon := sea_operation_private.capture_coordinate(vertex->>'longitude', 'longitude');
      if lat is null or lon is null then return null; end if;
      min_lat := least(min_lat,lat); max_lat := greatest(max_lat,lat);
      min_lon := least(min_lon,lon); max_lon := greatest(max_lon,lon);
      if prev_lat is not null then
        weight := prev_lon * lat - lon * prev_lat;
        area := area + weight;
        cx := cx + (prev_lon + lon) * weight;
        cy := cy + (prev_lat + lat) * weight;
      end if;
      prev_lat := lat; prev_lon := lon;
    end loop;
    if abs(area) < 1e-12 or max_lon - min_lon > 180 then return null; end if;
    lat := cy / (3 * area); lon := cx / (3 * area);
    if lat not between min_lat and max_lat or lon not between min_lon and max_lon then return null; end if;
  else
    if jsonb_array_length(plan->'points') + jsonb_array_length(plan->'waypoints') <> 1 then return null; end if;
    vertex := coalesce(plan->'points'->0, plan->'waypoints'->0);
    lat := sea_operation_private.capture_coordinate(vertex->>'latitude','latitude');
    lon := sea_operation_private.capture_coordinate(vertex->>'longitude','longitude');
    if lat is null or lon is null then return null; end if;
  end if;
  return array[round(lat,6), round(lon,6)];
end;
$$;
revoke all on function private.home_project_position(jsonb) from public, anon, authenticated;

-- Office staff use live occurrences. For the crew, project titles come only
-- from the latest published plan. The private projection can read the catalogue
-- for the code and weather point without opening access to project records.
create function private.home_vessel_schedule(p_vessel_ids bigint[])
returns table(vessel_id bigint, day date, project_code text, project_name text, latitude numeric, longitude numeric)
language sql stable security definer set search_path = '' as $$
  with actor as materialized (
    select company.id as company_id, (now() at time zone 'Europe/Paris')::date as first_day,
      public.has_company_role(company.id,array['admin','direction','armement']) as office
    from (select public.current_planning_company_id() as id) company
    where (select auth.uid()) is not null and sea_operation_private.can_read(company.id)
  ),
  visible_days as materialized (
    select v.id as vessel_id, d.day
    from actor a cross join private.home_vessel_roster() v
    cross join lateral (select a.first_day + i as day from generate_series(0,6) i) d
    where v.id = any(p_vessel_ids)
      and (a.office or public.planning_can_read_row(a.company_id, v.id, null, d.day, d.day))
  ),
  occurrences as (
    select o.id, o.catalog_project_id, o.title, o.starts_on, o.ends_on, o.event_type, o.status, o.cancelled_at,
      array[o.primary_vessel_id, o.secondary_vessel_id] || array(
        select link.vessel_id from public.planning_operation_vessels link
        where link.company_id = a.company_id and link.planning_occurrence_id = o.id
      ) as vessel_ids
    from actor a join public.planning_projects o on o.company_id = a.company_id
    where a.office and o.starts_on <= a.first_day + 6 and coalesce(o.ends_on, o.starts_on) >= a.first_day

    union all

    -- Read only project fields from the latest release, without rebuilding a
    -- full snapshot of assignments, personnel, absences and handovers.
    select o.id, o.catalog_project_id, o.title, o.starts_on, o.ends_on, o.event_type, o.status, o.cancelled_at,
      array[o.primary_vessel_id, o.secondary_vessel_id] || o.vessel_ids
    from actor a
    cross join lateral (
      select r.snapshot from public.planning_releases r
      where not a.office and r.company_id = a.company_id
      order by r.version_number desc limit 1
    ) latest
    cross join lateral jsonb_to_record(latest.snapshot) s(scope jsonb, projects jsonb)
    cross join lateral jsonb_to_recordset(s.projects) o(id bigint, catalog_project_id bigint, title text,
      starts_on date, ends_on date, event_type text, status text, cancelled_at timestamptz,
      primary_vessel_id bigint, secondary_vessel_id bigint, vessel_ids bigint[])
    where s.scope->>'company_id' = a.company_id::text
      and o.starts_on <= a.first_day + 6 and coalesce(o.ends_on, o.starts_on) >= a.first_day
  ),
  visible as materialized (
    select d.vessel_id, d.day, o.id, o.title, o.starts_on, o.catalog_project_id
    from occurrences o join visible_days d on d.vessel_id = any(o.vessel_ids)
      and d.day between o.starts_on and coalesce(o.ends_on, o.starts_on)
    where o.cancelled_at is null and lower(btrim(coalesce(o.status,''))) not in ('annulé','annule','cancelled')
      and (o.event_type = 'operation' or (o.event_type = 'transit' and o.catalog_project_id is not null))
  ),
  sites as materialized (
    select p.id, p.project_code, private.home_project_position(p.location_plan) as point
    from actor a join public.projects p on p.company_id = a.company_id
    where p.archived_at is null and p.id in (select v.catalog_project_id from visible v)
  )
  select v.vessel_id, v.day, coalesce(p.project_code,''), v.title, p.point[1], p.point[2]
  from visible v left join sites p on p.id = v.catalog_project_id
  where v.catalog_project_id is null or p.id is not null
  order by v.vessel_id, v.day, v.starts_on desc, v.id desc;
$$;

create function public.home_vessel_schedule(p_vessel_ids bigint[])
returns table(vessel_id bigint, day date, project_code text, project_name text, latitude numeric, longitude numeric)
language sql stable security invoker set search_path = '' as $$
  select * from private.home_vessel_schedule(p_vessel_ids);
$$;
revoke all on function private.home_vessel_schedule(bigint[]), public.home_vessel_schedule(bigint[]) from public, anon, authenticated;
grant execute on function private.home_vessel_schedule(bigint[]), public.home_vessel_schedule(bigint[]) to authenticated;
notify pgrst, 'reload schema';
