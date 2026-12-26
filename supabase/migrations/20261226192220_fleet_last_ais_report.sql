-- Retain the last valid AIS report even when the transmitter has gone silent.
-- The date floor rejects placeholder timestamps. It is not a sliding expiry.
-- CREATE OR REPLACE keeps the original grants, private table and manual fixes.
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
      and item->>'provider' in ('vesselfinder','shiptrail')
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

create or replace function sea_operation_private.visible_ais_vessels(p_vessel_ids bigint[])
returns table (vessel_id bigint, latitude double precision, longitude double precision,
  changed_at timestamptz, version bigint, can_edit boolean, ais_latitude double precision,
  ais_longitude double precision, ais_observed_at timestamptz, ais_provider text, ais_mmsi text)
language sql stable security definer set search_path = '' as $$
  with eligible as materialized (
    select v.* from public.companies c cross join lateral sea_operation_private.ais_vessels(c.code) v
    where c.id = (select sea_operation_private.company_id()) and c.active
  )
  select p.*, a.latitude, a.longitude, a.observed_at, a.provider, v.mmsi
  from public.sea_operation_vessel_positions(p_vessel_ids) p
  left join eligible v on v.vessel_id = p.vessel_id
  left join sea_operation_private.ais_positions a
    on a.company_id = v.company_id and a.vessel_id = v.vessel_id and a.mmsi = v.mmsi
    and a.observed_at between timestamptz '2000-01-01 00:00:00+00' and statement_timestamp()
  where (select auth.uid()) is not null;
$$;
