-- Do not infer the capacity at the time of an older measurement from today's
-- vessel form. The save RPC already holds the vessel lock during this insert.
alter table private.home_tank_changes add column capacity_liters numeric;

create function private.home_capture_tank_capacity() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  select (item->>'capacityLiters')::numeric into new.capacity_liters
  from public.vessels v
  cross join lateral jsonb_array_elements(sea_operation_private.fuel_tank_configuration(v)) item
  where v.id = new.vessel_id and v.company_id = new.company_id and item->>'key' = new.tank_key;
  return new;
end;
$$;
revoke all on function private.home_capture_tank_capacity() from public, anon, authenticated, service_role;
create trigger home_capture_tank_capacity before insert on private.home_tank_changes
  for each row execute function private.home_capture_tank_capacity();

-- A correction rewrites the same date/time slot in the register. Keep just
-- the displaced levels and their original author and timestamps. Changes to
-- baseline metadata alone never constitute a reading.
create table private.home_replaced_readings (
  vessel_id bigint not null,
  company_id bigint not null,
  measured_at timestamptz not null,
  saved_at timestamptz not null,
  saved_by uuid not null,
  levels jsonb not null,
  primary key (vessel_id, saved_at, measured_at),
  foreign key (vessel_id, company_id) references public.vessels(id, company_id) on delete cascade
);
alter table private.home_replaced_readings enable row level security;
revoke all on private.home_replaced_readings from public, anon, authenticated, service_role;

create function private.home_archive_tank_reading() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  insert into private.home_replaced_readings(vessel_id, company_id, measured_at, saved_at, saved_by, levels)
    select old.vessel_id, old.company_id, (old.reading_date + old.reading_time) at time zone 'Europe/Paris',
      old.saved_at, old.saved_by,
      jsonb_object_agg(t->>'key', jsonb_build_object('liters', t->'liters', 'capacityLiters', t->'capacityLiters'))
    from jsonb_array_elements(old.tanks) t;
  return new;
end;
$$;
revoke all on function private.home_archive_tank_reading() from public, anon, authenticated, service_role;
create trigger home_archive_tank_reading after update of saved_at on sea_operation_private.fuel_tank_readings
  for each row when (old.saved_at is distinct from new.saved_at) execute function private.home_archive_tank_reading();

create index home_tank_history_order on private.home_tank_changes(vessel_id, tank_key, changed_at desc, id desc);
create index home_register_history_order on sea_operation_private.fuel_tank_readings(vessel_id, saved_at desc, reading_date desc, reading_time desc);

create function private.home_vessel_tank_history(
  p_vessel_id bigint, p_key text, p_limit integer default 20, p_offset integer default 0
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  vessel public.vessels;
  scan_limit bigint := p_offset::bigint + p_limit;
begin
  if p_limit is null or p_limit not between 1 and 100 or p_offset is null or p_offset < 0 then
    raise exception 'Pagination de l’historique incorrecte.' using errcode = '22023';
  end if;
  select v.* into vessel from private.home_vessel_roster() roster
  join public.vessels v on v.id = roster.id where v.id = p_vessel_id;
  if not found then
    raise exception 'Ce navire ne fait pas partie de votre périmètre.' using errcode = '42501';
  end if;
  if not exists (
    select from jsonb_array_elements(sea_operation_private.fuel_tank_configuration(vessel)) item
    where item->>'key' = p_key
  ) then
    raise exception 'Cette cuve n’est plus disponible dans les soutes du navire.' using errcode = '22023';
  end if;

  -- Sort on the save instant. A backdated register entry retains its own
  -- observation instant, including any subsequently corrected version.
  -- Bound each indexed scan before merging and resolve only the page's authors.
  return (
    with page as materialized (
      select * from (
        (select 'individual' as source, c.id as sequence_no, c.changed_at, c.changed_by,
          c.liters, c.capacity_liters, c.alert, c.comment,
          case when c.liters is not null then c.changed_at end as measured_at
        from private.home_tank_changes c
        where c.company_id = vessel.company_id and c.vessel_id = vessel.id and c.tank_key = p_key
        order by c.changed_at desc, c.id desc limit scan_limit)
        union all
        (select 'register', 0, r.saved_at, r.saved_by,
          (reading.item->>'liters')::numeric, (reading.item->>'capacityLiters')::numeric, null, null,
          (r.reading_date + r.reading_time) at time zone 'Europe/Paris'
        from sea_operation_private.fuel_tank_readings r
        cross join lateral (
          select item from jsonb_array_elements(r.tanks) item where item->>'key' = p_key limit 1
        ) reading
        where r.company_id = vessel.company_id and r.vessel_id = vessel.id
        order by r.saved_at desc, r.reading_date desc, r.reading_time desc limit scan_limit)
        union all
        (select 'register', 0, old.saved_at, old.saved_by, (old.levels->p_key->>'liters')::numeric,
          (old.levels->p_key->>'capacityLiters')::numeric, null, null, old.measured_at
        from private.home_replaced_readings old
        where old.company_id = vessel.company_id and old.vessel_id = vessel.id and old.levels ? p_key
        order by old.saved_at desc, old.measured_at desc limit scan_limit)
      ) history
      order by changed_at desc, sequence_no desc, measured_at desc
      limit p_limit offset p_offset
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', case when h.source = 'individual' then 'individual:' || h.sequence_no
                 else 'register:' || extract(epoch from h.measured_at)::bigint || ':' ||
                   (extract(epoch from h.changed_at) * 1000000)::bigint end,
      'source', h.source, 'changedAt', h.changed_at, 'measuredAt', h.measured_at,
      'author', case when author.name !~* '@|[[:xdigit:]]{8}(-[[:xdigit:]]{4}){3}-[[:xdigit:]]{12}' then author.name end,
      'liters', h.liters, 'capacityLiters', h.capacity_liters, 'levelChanged', h.liters is not null,
      'alert', h.alert, 'comment', h.comment
    ) order by h.changed_at desc, h.sequence_no desc, h.measured_at desc), '[]'::jsonb)
    from page h
    cross join lateral (
      select coalesce(
        (select nullif(btrim(concat_ws(' ', btrim(p.first_name), upper(btrim(p.last_name)))), '')
          from public.people p where p.company_id = vessel.company_id and p.user_id = h.changed_by
          order by p.active desc, p.id limit 1),
        (select nullif(btrim(profile.display_name), '') from public.profiles profile
          where profile.id = h.changed_by and profile.active_company_id = vessel.company_id)
      ) as name
    ) author
  );
end;
$$;

create function public.home_vessel_tank_history(
  p_vessel_id bigint, p_key text, p_limit integer default 20, p_offset integer default 0
) returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.home_vessel_tank_history(p_vessel_id, p_key, p_limit, p_offset);
$$;
revoke all on function private.home_vessel_tank_history(bigint,text,integer,integer),
  public.home_vessel_tank_history(bigint,text,integer,integer) from public, anon, service_role;
grant execute on function private.home_vessel_tank_history(bigint,text,integer,integer),
  public.home_vessel_tank_history(bigint,text,integer,integer) to authenticated;
notify pgrst, 'reload schema';
