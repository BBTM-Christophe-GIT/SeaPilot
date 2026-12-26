-- Position reports are independent of passage plans and signed GO / NO GO
-- declarations. A null coordinate pair restores the normal P144 / DPR source.
create table sea_operation_private.vessel_positions (
  vessel_id bigint not null,
  company_id bigint not null default sea_operation_private.company_id(),
  version bigint not null check (version > 0),
  previous_version bigint generated always as (nullif(version - 1, 0)) stored,
  latitude double precision,
  longitude double precision,
  changed_at timestamptz not null default clock_timestamp(),
  changed_by uuid not null default auth.uid(),
  primary key (vessel_id, version),
  foreign key (vessel_id, company_id) references public.vessels(id, company_id) on delete cascade,
  -- Even a direct insert cannot skip revisions. The primary key also serializes
  -- concurrent first reports, without locking or updating the vessel record.
  foreign key (vessel_id, previous_version) references sea_operation_private.vessel_positions(vessel_id, version),
  check ((latitude is null) = (longitude is null)),
  check (latitude between -90 and 90 and longitude between -180 and 180)
);

alter table sea_operation_private.vessel_positions enable row level security;
revoke all on sea_operation_private.vessel_positions from public, anon, authenticated, service_role;
grant select (vessel_id, version, latitude, longitude, changed_at),
  insert (vessel_id, version, latitude, longitude)
  on sea_operation_private.vessel_positions to authenticated;

-- A report can be added by an authorized Operations user on their current
-- watch or by the office. Existing observations cannot be changed or deleted.
create policy vessel_positions_read on sea_operation_private.vessel_positions for select to authenticated
  using (company_id = (select sea_operation_private.company_id())
    and (select sea_operation_private.can_read(sea_operation_private.company_id()))
    and vessel_id in (select r.id from private.home_vessel_roster() r));
create policy vessel_positions_insert on sea_operation_private.vessel_positions for insert to authenticated
  with check (company_id = (select sea_operation_private.company_id())
    and (select sea_operation_private.can_read(sea_operation_private.company_id()))
    and vessel_id in (select r.id from private.home_vessel_roster() r));

create function public.sea_operation_vessel_positions(p_vessel_ids bigint[])
returns table (vessel_id bigint, latitude double precision, longitude double precision,
  changed_at timestamptz, version bigint, can_edit boolean)
language sql stable security invoker set search_path = '' as $$
  select r.id, latest.latitude, latest.longitude, latest.changed_at, coalesce(latest.version, 0), true
  from private.home_vessel_roster() r
  left join lateral (
    select p.latitude, p.longitude, p.changed_at, p.version
    from sea_operation_private.vessel_positions p
    where p.vessel_id = r.id order by p.version desc limit 1
  ) latest on true
  where r.id = any(p_vessel_ids) and (select sea_operation_private.can_read(sea_operation_private.company_id()));
$$;

create function public.sea_operation_save_vessel_position(
  p_vessel_id bigint, p_latitude double precision, p_longitude double precision, p_expected_version bigint
) returns table (vessel_id bigint, latitude double precision, longitude double precision,
  changed_at timestamptz, version bigint, can_edit boolean)
language plpgsql security invoker set search_path = '' as $$
declare
  current_version bigint;
begin
  select p.version into current_version
    from public.sea_operation_vessel_positions(array[p_vessel_id]) p where p.can_edit;
  if not found then
    raise exception 'Ce navire ne fait pas partie de votre périmètre.' using errcode = '42501';
  end if;
  if (p_latitude is null) <> (p_longitude is null)
     or p_latitude not between -90 and 90 or p_longitude not between -180 and 180 then
    raise exception 'Coordonnées du navire invalides.' using errcode = '22023';
  end if;
  if current_version = p_expected_version then
    return query
      insert into sea_operation_private.vessel_positions as p (vessel_id, latitude, longitude, version)
      values (p_vessel_id, p_latitude, p_longitude, current_version + 1)
      on conflict on constraint vessel_positions_pkey do nothing
      returning p.vessel_id, p.latitude, p.longitude, p.changed_at, p.version, true;
    if found then return; end if;
  end if;
  raise exception 'La position a changé. Rechargez la carte avant de continuer.' using errcode = '40001';
end;
$$;

revoke all on function public.sea_operation_vessel_positions(bigint[]),
  public.sea_operation_save_vessel_position(bigint, double precision, double precision, bigint) from public, anon;
grant execute on function public.sea_operation_vessel_positions(bigint[]),
  public.sea_operation_save_vessel_position(bigint, double precision, double precision, bigint) to authenticated;
