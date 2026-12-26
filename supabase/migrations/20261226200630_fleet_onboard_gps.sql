-- One independently revocable transmitter per ship, including ships without
-- a radio identity. Keep only the latest valid fix and never the raw code.
create table sea_operation_private.vessel_gps (
  vessel_id bigint primary key,
  company_id bigint not null,
  token_digest text unique not null check (token_digest ~ '^[0-9a-f]{64}$'),
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  observed_at timestamptz check (isfinite(observed_at)),
  check (num_nonnulls(latitude, longitude, observed_at) in (0, 3)),
  check (latitude <> 0 or longitude <> 0),
  foreign key (vessel_id, company_id) references public.vessels(id, company_id) on delete cascade
);
alter table sea_operation_private.vessel_gps enable row level security;
revoke all on sea_operation_private.vessel_gps from public, anon, authenticated, service_role;

-- A transmitter must not follow a transfer, even if the ship is later returned.
create function sea_operation_private.release_gps() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from sea_operation_private.vessel_gps where vessel_id = old.id and company_id = old.company_id;
  return new;
end;
$$;
revoke all on function sea_operation_private.release_gps() from public, anon, authenticated, service_role;
create trigger vessel_gps_release before update of company_id, active, asset_kind on public.vessels
  for each row when (new.company_id is distinct from old.company_id or not new.active or new.asset_kind <> 'vessel')
  execute function sea_operation_private.release_gps();

create function sea_operation_private.pair_gps(p_vessel_id bigint, p_revoke boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare
  tenant bigint := sea_operation_private.company_id();
  code text;
begin
  if auth.uid() is null or p_revoke is null or not coalesce(public.has_company_role(tenant, array['admin']), false)
    or not exists (select from public.sea_operation_vessel_positions(array[p_vessel_id]) p
      where p.vessel_id = p_vessel_id and p.can_edit) then
    raise exception 'GPS access denied' using errcode = '42501';
  end if;
  if p_revoke then
    delete from sea_operation_private.vessel_gps where vessel_id = p_vessel_id and company_id = tenant;
    return null;
  end if;
  code := encode(extensions.gen_random_bytes(32), 'hex');
  insert into sea_operation_private.vessel_gps (vessel_id, company_id, token_digest)
  values (p_vessel_id, tenant, encode(sha256(convert_to(code, 'UTF8')), 'hex'))
  on conflict (vessel_id) do update set token_digest = excluded.token_digest,
    latitude = null, longitude = null, observed_at = null;
  return code;
end;
$$;
create function public.fleet_gps_pair(p_vessel_id bigint, p_revoke boolean) returns text
language sql security invoker set search_path = '' as $$
  select sea_operation_private.pair_gps(p_vessel_id, p_revoke);
$$;

-- The server derives the digest from the bearer credential. A sender can
-- never nominate a ship, source, tenant or manual revision. Serialize writes
-- with rotation and revocation, acknowledging duplicates without rewriting.
create function sea_operation_private.store_gps(p_digest text, p_latitude double precision,
  p_longitude double precision, p_observed_at timestamptz) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  target sea_operation_private.vessel_gps;
begin
  if (p_digest ~ '^[0-9a-f]{64}$' and p_latitude between -90 and 90
      and p_longitude between -180 and 180 and (p_latitude <> 0 or p_longitude <> 0)
      and p_observed_at between statement_timestamp() - interval '120 seconds' and statement_timestamp()) is not true then
    return false;
  end if;
  select g.* into target from sea_operation_private.vessel_gps g
    join public.vessels v on v.id = g.vessel_id and v.company_id = g.company_id
    join public.companies c on c.id = g.company_id and c.active
    where g.token_digest = p_digest and v.active and v.asset_kind = 'vessel'
      and (v.fleet_exit_on is null or v.fleet_exit_on > (now() at time zone 'Europe/Paris')::date)
      and upper(regexp_replace(v.name, '[[:space:]–—-]+', '', 'g')) <> 'BR71'
      and upper(regexp_replace(coalesce(v.acronym, ''), '[[:space:]–—-]+', '', 'g')) <> 'BR71'
    for update of g;
  if not found then return false; end if;
  if target.observed_at is null or p_observed_at > target.observed_at then
    update sea_operation_private.vessel_gps set latitude = p_latitude, longitude = p_longitude,
      observed_at = p_observed_at where vessel_id = target.vessel_id;
  end if;
  return true;
end;
$$;
create function public.fleet_gps_store(p_digest text, p_latitude double precision,
  p_longitude double precision, p_observed_at timestamptz) returns boolean
language sql security invoker set search_path = '' as $$
  select sea_operation_private.store_gps(p_digest, p_latitude, p_longitude, p_observed_at);
$$;
revoke all on function public.fleet_gps_store(text,double precision,double precision,timestamptz),
  sea_operation_private.store_gps(text,double precision,double precision,timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.fleet_gps_store(text,double precision,double precision,timestamptz),
  sea_operation_private.store_gps(text,double precision,double precision,timestamptz) to service_role;

-- Retain the AIS RPC's exact company, watch, module and vessel restrictions.
create function sea_operation_private.visible_gps_vessels(p_vessel_ids bigint[])
returns table (vessel_id bigint, latitude double precision, longitude double precision,
  changed_at timestamptz, version bigint, can_edit boolean, ais_latitude double precision,
  ais_longitude double precision, ais_observed_at timestamptz, ais_provider text, ais_mmsi text,
  gps_latitude double precision, gps_longitude double precision, gps_observed_at timestamptz, gps_paired boolean)
language sql stable security definer set search_path = '' as $$
  select p.*, g.latitude, g.longitude, g.observed_at,
    case when p.can_edit and (select public.has_company_role(sea_operation_private.company_id(), array['admin']))
      then g.vessel_id is not null end
  from public.sea_operation_vessel_positions_with_ais(p_vessel_ids) p
  left join sea_operation_private.vessel_gps g
    on g.vessel_id = p.vessel_id and g.company_id = (select sea_operation_private.company_id())
  where (select auth.uid()) is not null;
$$;
create function public.sea_operation_vessel_positions_with_gps(p_vessel_ids bigint[])
returns table (vessel_id bigint, latitude double precision, longitude double precision,
  changed_at timestamptz, version bigint, can_edit boolean, ais_latitude double precision,
  ais_longitude double precision, ais_observed_at timestamptz, ais_provider text, ais_mmsi text,
  gps_latitude double precision, gps_longitude double precision, gps_observed_at timestamptz, gps_paired boolean)
language sql stable security invoker set search_path = '' as $$
  select * from sea_operation_private.visible_gps_vessels(p_vessel_ids);
$$;
revoke all on function public.sea_operation_vessel_positions_with_gps(bigint[]),
  sea_operation_private.visible_gps_vessels(bigint[]), public.fleet_gps_pair(bigint, boolean),
  sea_operation_private.pair_gps(bigint, boolean) from public, anon, authenticated, service_role;
grant execute on function public.sea_operation_vessel_positions_with_gps(bigint[]),
  sea_operation_private.visible_gps_vessels(bigint[]), public.fleet_gps_pair(bigint, boolean),
  sea_operation_private.pair_gps(bigint, boolean) to authenticated;
notify pgrst, 'reload schema';
