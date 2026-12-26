-- The home view records one tank at a time. Never manufacture a full sounding
-- with guessed values, or change the fuel baseline used by Operations at sea.
create table private.home_tank_changes (
  id bigint generated always as identity primary key,
  company_id bigint not null,
  vessel_id bigint not null,
  tank_key text not null,
  liters numeric check (liters >= 0 and liters < 'Infinity'::numeric and liters = round(liters, 3)),
  alert text not null check (alert in ('none','warning','danger')),
  comment text not null check (length(comment) <= 1000),
  changed_at timestamptz not null default clock_timestamp(),
  changed_by uuid not null,
  foreign key (vessel_id, company_id) references public.vessels(id, company_id) on delete cascade
);
alter table private.home_tank_changes enable row level security;
revoke all on private.home_tank_changes from public, anon, authenticated, service_role;
revoke all on sequence private.home_tank_changes_id_seq from public, anon, authenticated, service_role;
create index home_tank_changes_latest on private.home_tank_changes(vessel_id, tank_key, id desc);
create index home_tank_changes_measured on private.home_tank_changes(vessel_id, tank_key, id desc) where liters is not null;

-- Both callers supply a vessel already authorized by the home roster. The
-- configuration owns names, capacities, identity, order and visibility.
create function private.home_tank_rows(p_vessel public.vessels)
returns table (tank_order bigint, data jsonb)
language sql stable security invoker set search_path = '' as $$
  with latest as materialized (
    select r.tanks, r.version, (r.reading_date + r.reading_time) at time zone 'Europe/Paris' as observed_at
    from sea_operation_private.fuel_tank_readings r
    where r.company_id = p_vessel.company_id and r.vessel_id = p_vessel.id
      and r.reading_date <= (current_timestamp at time zone 'Europe/Paris')::date
    order by r.reading_date desc, r.reading_time desc limit 1
  ), recorded as materialized (
    select t->>'key' as tank_key, (t->>'liters')::numeric as liters, r.observed_at, r.version
    from latest r cross join lateral jsonb_array_elements(r.tanks) t
  ), combined as (
    select tank.position, tank.item - array['soundingPoints','soundingCode','calibration'] as config,
      (tank.item->>'capacityLiters')::numeric as capacity,
      last_change.id, last_change.alert, last_change.comment, last_change.changed_at,
      r.observed_at, r.version, most_recent.individual,
      case when most_recent.individual then measured.liters else r.liters end as quantity,
      case when most_recent.individual then measured.changed_at else r.observed_at end as level_at
    from jsonb_array_elements(sea_operation_private.fuel_tank_configuration(p_vessel)) with ordinality tank(item, position)
    left join recorded r on r.tank_key = tank.item->>'key'
    left join lateral (
      select c.id, c.alert, c.comment, c.changed_at from private.home_tank_changes c
      where c.vessel_id = p_vessel.id and c.company_id = p_vessel.company_id and c.tank_key = tank.item->>'key'
      order by c.id desc limit 1
    ) last_change on true
    left join lateral (
      select c.liters, c.changed_at from private.home_tank_changes c
      where c.vessel_id = p_vessel.id and c.company_id = p_vessel.company_id and c.tank_key = tank.item->>'key'
        and c.liters is not null
      order by c.id desc limit 1
    ) measured on true
    cross join lateral (
      select measured.changed_at is not null and (r.observed_at is null or measured.changed_at > r.observed_at) as individual
    ) most_recent
  )
  select c.position, c.config || jsonb_build_object(
    'vesselId', p_vessel.id,
    'sectionName', coalesce(c.config->>'sectionName', case when c.config->>'key' = 'day' then 'Caisse journalière' else 'Carburant' end),
    'coversMain', sea_operation_private.fuel_tank_selection_covers_main(p_vessel),
    'liters', case when c.quantity <= coalesce(c.capacity, 10000000) then c.quantity end,
    'alert', coalesce(c.alert, 'none'), 'comment', coalesce(c.comment, ''),
    'updatedAt', greatest(c.changed_at, c.observed_at),
    'levelUpdatedAt', case when c.quantity <= coalesce(c.capacity, 10000000) then c.level_at end,
    'individualLevel', c.individual and c.quantity <= coalesce(c.capacity, 10000000),
    -- An optimistic revision, including changes made outside the home view.
    'version', jsonb_build_array(p_vessel.id, c.config, c.id, extract(epoch from c.observed_at), c.version)::text
  ) from combined c;
$$;
revoke all on function private.home_tank_rows(public.vessels) from public, anon, authenticated, service_role;

create function private.home_vessel_tanks() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(t.data order by v.id, t.tank_order), '[]'::jsonb)
  from private.home_vessel_roster() roster
  join public.vessels v on v.id = roster.id
  cross join lateral private.home_tank_rows(v) t;
$$;

create function private.home_save_vessel_tank(
  p_vessel_id bigint, p_key text, p_liters numeric, p_alert text, p_comment text, p_expected_version text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  vessel public.vessels;
  tank jsonb;
  capacity numeric;
begin
  -- Same serialization point as the full-sounding writer and the vessel form.
  select v.* into vessel from private.home_vessel_roster() roster
    join public.vessels v on v.id = roster.id
    where v.id = p_vessel_id for update of v;
  if not found then
    raise exception 'Ce navire ne fait pas partie de votre périmètre.' using errcode = '42501';
  end if;
  select t.data into tank from private.home_tank_rows(vessel) t where t.data->>'key' = p_key;
  if not found then
    raise exception 'Cette cuve n’est plus disponible dans les soutes du navire.' using errcode = '22023';
  end if;
  if p_expected_version is distinct from tank->>'version' then
    raise exception 'Cette cuve a été modifiée. Rechargez les soutes avant de continuer.' using errcode = '40001';
  end if;
  capacity := coalesce((tank->>'capacityLiters')::numeric, 10000000);
  if p_liters is not null and (p_liters < 0 or p_liters > capacity or p_liters <> round(p_liters, 3)) then
    raise exception 'Le niveau dépasse la capacité de la cuve ou comporte plus de trois décimales.' using errcode = '22023';
  end if;
  if p_alert is null or p_alert not in ('none', 'warning', 'danger') or p_comment is null or length(p_comment) > 1000 then
    raise exception 'Vérifiez le niveau d’alerte et le commentaire (1 000 caractères maximum).' using errcode = '22023';
  end if;
  -- Null or identical liters indicate an annotation only. The previous
  -- measurement retains its observation time, even across a later full reading.
  insert into private.home_tank_changes(company_id, vessel_id, tank_key, liters, alert, comment, changed_by)
    values (vessel.company_id, vessel.id, p_key, nullif(p_liters, (tank->>'liters')::numeric), p_alert, btrim(p_comment), auth.uid());
  return (select t.data from private.home_tank_rows(vessel) t where t.data->>'key' = p_key);
end;
$$;

create function public.home_vessel_tanks() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select private.home_vessel_tanks();
$$;
create function public.home_save_vessel_tank(
  p_vessel_id bigint, p_key text, p_liters numeric, p_alert text, p_comment text, p_expected_version text
) returns jsonb language sql security invoker set search_path = '' as $$
  select private.home_save_vessel_tank(p_vessel_id, p_key, p_liters, p_alert, p_comment, p_expected_version);
$$;
revoke all on function private.home_vessel_tanks(), public.home_vessel_tanks(),
  private.home_save_vessel_tank(bigint,text,numeric,text,text,text),
  public.home_save_vessel_tank(bigint,text,numeric,text,text,text) from public, anon, service_role;
grant execute on function private.home_vessel_tanks(), public.home_vessel_tanks(),
  private.home_save_vessel_tank(bigint,text,numeric,text,text,text),
  public.home_save_vessel_tank(bigint,text,numeric,text,text,text) to authenticated;
notify pgrst, 'reload schema';
