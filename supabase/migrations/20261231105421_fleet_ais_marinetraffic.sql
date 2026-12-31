-- Add MarineTraffic and Kpler without changing observations or the service-only
-- grants on the existing write RPC. The latest valid report wins across feeds.
alter table sea_operation_private.ais_positions
  drop constraint ais_positions_provider_check,
  add constraint ais_positions_provider_check check (provider in ('shiptrail', 'vesselfinder', 'marinetraffic', 'kpler'));

create or replace function public.fleet_ais_store(p_company_code text, p_positions jsonb)
returns integer
language sql security invoker set search_path = '' as $$
  -- Validate fields before casting. A malformed report must not prevent a
  -- valid observation for another ship from being stored.
  with parsed as materialized (
    select item->>'mmsi' as mmsi, item->>'provider' as provider,
      (item->>'latitude')::numeric as lat, (item->>'longitude')::numeric as lon,
      (item->>'observed_at')::timestamptz as observed_at, i
    from jsonb_array_elements(case when jsonb_typeof(p_positions) = 'array' then p_positions else '[]'::jsonb end)
      with ordinality as data(item,i)
    where jsonb_typeof(item->'mmsi') = 'string' and item->>'mmsi' ~ '^[2-7][0-9]{8}$'
      and item->>'provider' in ('vesselfinder','shiptrail','marinetraffic','kpler')
      and jsonb_typeof(item->'latitude') = 'number' and jsonb_typeof(item->'longitude') = 'number'
      and item->>'observed_at' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]+)?(Z|[+]00:00)$'
      and pg_input_is_valid(item->>'observed_at', 'timestamp with time zone')
  ), saved as (
    insert into sea_operation_private.ais_positions as previous
      (company_id, vessel_id, mmsi, latitude, longitude, observed_at, provider)
    select distinct on (v.vessel_id) v.company_id, v.vessel_id, p.mmsi, p.lat, p.lon, p.observed_at, p.provider
    from parsed p join sea_operation_private.ais_vessels(p_company_code) v using (mmsi)
    where p.lat between -90 and 90 and p.lon between -180 and 180 and (p.lat <> 0 or p.lon <> 0)
      and p.observed_at between timestamptz '2000-01-01 00:00:00+00' and statement_timestamp()
    order by v.vessel_id, p.observed_at desc, p.i
    on conflict (vessel_id) do update set mmsi = excluded.mmsi, latitude = excluded.latitude,
      longitude = excluded.longitude, observed_at = excluded.observed_at, provider = excluded.provider
    -- Only compare timestamps belonging to the current radio. Earlier versions
    -- tolerated clock skew, so an invalid future report must not block a valid fix.
    where excluded.observed_at > previous.observed_at or previous.mmsi <> excluded.mmsi
      or previous.observed_at > statement_timestamp()
    returning 1
  )
  select count(*)::integer from saved;
$$;
