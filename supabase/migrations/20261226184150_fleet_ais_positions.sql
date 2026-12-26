-- One last report per vessel, separate from the signed route and the manual
-- position history. A company can only match its own unambiguous active MMSIs.
create table sea_operation_private.ais_positions (
  vessel_id bigint primary key,
  company_id bigint not null,
  mmsi text not null check (mmsi ~ '^[2-7][0-9]{8}$'),
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  observed_at timestamptz not null check (isfinite(observed_at)),
  provider text not null check (provider in ('shiptrail', 'vesselfinder')),
  check (latitude <> 0 or longitude <> 0),
  foreign key (vessel_id, company_id) references public.vessels(id, company_id) on delete cascade
);
alter table sea_operation_private.ais_positions enable row level security;
revoke all on sea_operation_private.ais_positions from public, anon, authenticated, service_role;
grant select, insert, update on sea_operation_private.ais_positions to service_role;
-- No direct user grants or RLS policies. Authenticated reads must pass through
-- the scoped function below, including when there are no cached reports.

-- A narrow lookup avoids granting service_role access to the full fleet
-- catalogue. Keep this identity check common to polling, writes and reads.
create function sea_operation_private.ais_vessels(p_company_code text)
returns table (company_id bigint, vessel_id bigint, mmsi text)
language sql stable security definer set search_path = '' as $$
  select c.id, min(v.id), btrim(v.mmsi)
  from public.companies c join public.vessels v on v.company_id = c.id
  where c.code = p_company_code and c.active and v.active and v.asset_kind = 'vessel'
    and (v.fleet_exit_on is null or v.fleet_exit_on > (now() at time zone 'Europe/Paris')::date)
    and btrim(v.mmsi) ~ '^[2-7][0-9]{8}$'
  group by c.id, btrim(v.mmsi)
  having count(*) = 1
    and bool_and(upper(regexp_replace(v.name, '[[:space:]–—-]+', '', 'g')) <> 'BR71'
      and upper(regexp_replace(coalesce(v.acronym, ''), '[[:space:]–—-]+', '', 'g')) <> 'BR71');
$$;
create function public.fleet_ais_targets(p_company_code text)
returns table (mmsi text)
language sql stable security invoker set search_path = '' as $$
  select v.mmsi from sea_operation_private.ais_vessels(p_company_code) v order by v.mmsi;
$$;

create function public.fleet_ais_store(p_company_code text, p_positions jsonb)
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
      and p.observed_at between statement_timestamp() - interval '168 hours' and statement_timestamp() + interval '60 seconds'
    order by v.vessel_id, p.observed_at desc, p.i
    on conflict (vessel_id) do update set mmsi = excluded.mmsi, latitude = excluded.latitude,
      longitude = excluded.longitude, observed_at = excluded.observed_at, provider = excluded.provider
    where excluded.observed_at > previous.observed_at
    returning 1
  )
  select count(*)::integer from saved;
$$;
revoke all on function sea_operation_private.ais_vessels(text), public.fleet_ais_targets(text),
  public.fleet_ais_store(text, jsonb) from public, anon, authenticated, service_role;
grant execute on function sea_operation_private.ais_vessels(text), public.fleet_ais_targets(text),
  public.fleet_ais_store(text, jsonb) to service_role;

-- The original RPC explicitly checks auth.uid(), the active company, the
-- Operations grant and private.home_vessel_roster(). Reuse that exact row set
-- once so joining the private radio catalogue never expands a user's scope.
create function sea_operation_private.visible_ais_vessels(p_vessel_ids bigint[])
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
    and a.observed_at between statement_timestamp() - interval '168 hours' and statement_timestamp() + interval '60 seconds'
  where (select auth.uid()) is not null;
$$;

-- Keep the prior RPC available for older clients and share its permissions,
-- row set, optimistic versions and manual reports in a single map request.
-- The radio link comes from the current roster, even without an AIS report.
create function public.sea_operation_vessel_positions_with_ais(p_vessel_ids bigint[])
returns table (vessel_id bigint, latitude double precision, longitude double precision,
  changed_at timestamptz, version bigint, can_edit boolean, ais_latitude double precision,
  ais_longitude double precision, ais_observed_at timestamptz, ais_provider text, ais_mmsi text)
language sql stable security invoker set search_path = '' as $$
  select * from sea_operation_private.visible_ais_vessels(p_vessel_ids);
$$;
revoke all on function public.sea_operation_vessel_positions_with_ais(bigint[]),
  sea_operation_private.visible_ais_vessels(bigint[]) from public, anon, authenticated, service_role;
grant execute on function public.sea_operation_vessel_positions_with_ais(bigint[]),
  sea_operation_private.visible_ais_vessels(bigint[]) to authenticated;
notify pgrst, 'reload schema';
