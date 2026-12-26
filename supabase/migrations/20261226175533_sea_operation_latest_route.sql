-- Reuse the same pure parser as the signing check, including the Paris
-- clock changes and older points that only contain a time of day.
grant execute on function sea_operation_private.route_instant(text, timestamptz, integer) to authenticated;

-- An elapsed ETA is a suggested point on the passage plan, not a GPS fix.
-- No signatures, contact details, route descriptions or full routes leave SQL.
create function public.sea_operation_latest_route(p_vessel_id bigint)
returns table (vessel_id bigint, latitude double precision, longitude double precision, point_number text, eta text)
language plpgsql stable security invoker set search_path = '' as $$
declare
  points jsonb;
  anchor timestamptz;
  arrival timestamptz;
  waypoint jsonb;
  instant timestamptz;
  lat numeric;
  lon numeric;
  idx integer;
begin
  if not exists (select from private.home_vessel_roster() r where r.id = p_vessel_id) then return; end if;
  -- sea_operations RLS enforces the company and module grants. A superseded
  -- record is still readable for the register but cannot suggest a position.
  select o.draft->'waypoints', d.departure, sea_operation_private.route_instant(o.draft#>>'{vessel,eta}', null, -1)
    into points, anchor, arrival
    from public.sea_operations o
    cross join lateral (select sea_operation_private.route_instant(o.draft#>>'{vessel,etd}', null, 1) as departure) d
    where o.vessel_id = p_vessel_id and o.status = 'signed' and o.signed_at <= statement_timestamp()
      and o.draft->>'decision' = 'GO' and sea_operation_private.record_is_current(o.id)
      and d.departure <= statement_timestamp()
    order by d.departure desc, o.signed_at desc, o.id desc
    limit 1;
  if not found or jsonb_typeof(points) is distinct from 'array' then return; end if;

  for idx in 0..jsonb_array_length(points) - 1 loop
    waypoint := points->idx;
    instant := sea_operation_private.route_instant(waypoint->>'eta', anchor, 1);
    if instant > statement_timestamp() then exit; end if;
    if instant is null or instant < anchor or instant > arrival then continue; end if;
    anchor := instant;
    lat := sea_operation_private.capture_coordinate(waypoint->>'latitude', 'latitude');
    lon := sea_operation_private.capture_coordinate(waypoint->>'longitude', 'longitude');
    if lat is null or lon is null then continue; end if;
    vessel_id := p_vessel_id;
    latitude := lat;
    longitude := lon;
    point_number := coalesce(nullif(btrim(waypoint->>'number'), ''), (idx + 1)::text);
    eta := to_char(instant at time zone 'Europe/Paris', 'YYYY-MM-DD"T"HH24:MI');
  end loop;
  if vessel_id is not null then return next; end if;
end;
$$;

revoke all on function public.sea_operation_latest_route(bigint) from public, anon, authenticated;
grant execute on function public.sea_operation_latest_route(bigint) to authenticated;
