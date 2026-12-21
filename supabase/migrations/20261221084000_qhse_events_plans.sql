-- Les permis conservent leurs identifiants, signatures et polygones 2D.
-- Sur une maquette, x/y sont les deux axes horizontaux normalisés. La hauteur est en mètres.
alter table public.qhse_work_permits add column point_height double precision
  check (point_height is null or (point_height between -10 and 40 and point_x is not null and plan_key like '3d-%'));
grant insert (point_height), update (point_height) on public.qhse_work_permits to authenticated;

create function private.qhse_plan_keys(p_vessel_id bigint)
returns text[] language sql stable security invoker set search_path = ''
as $$
  with site as (
    select regexp_replace(translate(lower(btrim(location.name)), 'î–—-', 'i   '), '[[:space:]]+', ' ', 'g') as name
    from private.work_permit_locations() location where location.id = p_vessel_id
  )
  select coalesce((select case
    when name = 'goury' then array['pont-principal','pont-superieur','sous-pont-principal','profil','3d-wh','3d-shelter','3d-main','3d-below']
    when name in ('yard le havre','yard du havre') then array['yard-3d','3d-main']
    when name in ('suroit','le rozel') then array['3d-top','3d-bridge','3d-main','3d-below']
    when name = 'landemer' or name ~ '^(l[''’] *)?ile de france$' then array['3d-top','3d-main','3d-below']
    end from site), array[]::text[]);
$$;
revoke all on function private.qhse_plan_keys(bigint) from public, anon;
grant execute on function private.qhse_plan_keys(bigint) to authenticated;

create or replace function private.prepare_work_permit_write()
returns trigger language plpgsql security invoker set search_path = ''
as $$
declare
  allowed_plan_keys text[];
  polygon jsonb;
  vertices jsonb;
  vertex jsonb;
  next_vertex jsonb;
  i integer;
  area numeric;
begin
  if tg_op = 'INSERT' or (new.plan_key, new.exclusion_zones) is distinct from (old.plan_key, old.exclusion_zones) then
    if jsonb_typeof(new.exclusion_zones) is distinct from 'array' then
      raise exception 'Les zones de danger doivent être une liste.' using errcode = '23514';
    end if;
    if jsonb_array_length(new.exclusion_zones) > 30 then
      raise exception 'Un permis peut contenir au maximum 30 zones de danger.' using errcode = '23514';
    end if;

    if new.plan_key is not null or jsonb_array_length(new.exclusion_zones) > 0 then
      allowed_plan_keys := private.qhse_plan_keys(new.vessel_id);
      if new.plan_key is not null and not new.plan_key = any(allowed_plan_keys) then
        raise exception 'Ce plan ne correspond pas au lieu du permis.' using errcode = '23514';
      end if;

      for polygon in select value from jsonb_array_elements(new.exclusion_zones) loop
        vertices := polygon->'points';
        if jsonb_typeof(polygon) is distinct from 'object'
          or jsonb_typeof(polygon->'planKey') is distinct from 'string'
          or not (polygon->>'planKey') = any(allowed_plan_keys)
          or jsonb_typeof(vertices) is distinct from 'array'
        then
          raise exception 'Chaque zone doit être rattachée à un plan de ce lieu.' using errcode = '23514';
        end if;
        if jsonb_array_length(vertices) not between 3 and 40 then
          raise exception 'Une zone doit comporter entre 3 et 40 sommets.' using errcode = '23514';
        end if;

        for vertex in select value from jsonb_array_elements(vertices) loop
          if jsonb_typeof(vertex->'x') is distinct from 'number'
            or jsonb_typeof(vertex->'y') is distinct from 'number'
          then
            raise exception 'Les coordonnées des sommets doivent être numériques.' using errcode = '23514';
          end if;
          if (vertex->>'x')::numeric not between 0 and 1 or (vertex->>'y')::numeric not between 0 and 1 then
            raise exception 'Les sommets doivent être à l’intérieur du plan.' using errcode = '23514';
          end if;
        end loop;

        area := 0;
        for i in 0..jsonb_array_length(vertices) - 1 loop
          vertex := vertices->i;
          next_vertex := vertices->((i + 1) % jsonb_array_length(vertices));
          area := area + (vertex->>'x')::numeric * (next_vertex->>'y')::numeric
            - (vertex->>'y')::numeric * (next_vertex->>'x')::numeric;
        end loop;
        if area = 0 then
          raise exception 'Une zone de danger doit délimiter une surface.' using errcode = '23514';
        end if;
      end loop;
    end if;
  end if;

  if tg_op = 'INSERT' then
    if (new.starts_at at time zone 'Europe/Paris')::date <> (current_timestamp at time zone 'Europe/Paris')::date then
      raise exception 'La date de début doit être celle du jour à Paris.' using errcode = '23514';
    end if;
    return new;
  end if;

  if old.status = 'closed' then
    raise exception 'Un permis clôturé est archivé.' using errcode = '55000';
  end if;

  if (new.starts_at at time zone 'Europe/Paris')::date <> (old.starts_at at time zone 'Europe/Paris')::date then
    raise exception 'La date du permis est fixe.' using errcode = '23514';
  end if;

  -- Opening fields constitute the signed scope. Moving/removing a display pin
  -- inside the same named zone or completing closure checks keeps it intact.
  if old.status in ('open', 'paused') and new.status = old.status
    and (new.title, new.permit_type, new.zone, new.plan_key, new.starts_at, new.checklist_answers, new.exclusion_zones)
      is distinct from
        (old.title, old.permit_type, old.zone, old.plan_key, old.starts_at, old.checklist_answers, old.exclusion_zones)
  then
    if old.status = 'paused' or old.pause_history <> '[]'::jsonb then
      raise exception 'Le périmètre signé d’un permis déjà suspendu ne peut plus être modifié.' using errcode = '55000';
    end if;
    new.status := 'draft';
    new.captain_signed_at := null;
    new.captain_signed_by := null;
    new.captain_signer_name := null;
    new.captain_signature_snapshot := null;
  end if;

  new.updated_at := greatest(clock_timestamp(), old.updated_at + interval '1 microsecond');
  return new;
end;
$$;

-- Les signalements n'ont pas encore de circuit de traitement.
create table public.qhse_events (
  id uuid primary key default gen_random_uuid(),
  company_id bigint not null default public.current_planning_company_id() references public.companies(id),
  vessel_id bigint not null references public.vessels(id),
  kind text not null check (kind in ('accident', 'near_miss', 'hazard')),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  description text not null check (char_length(btrim(description)) between 1 and 5000),
  zone text not null check (char_length(btrim(zone)) between 1 and 250),
  occurred_at timestamptz not null check (isfinite(occurred_at)),
  plan_key text,
  point_x double precision,
  point_y double precision,
  point_height double precision,
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid not null default auth.uid(),
  constraint qhse_event_point check (
    (plan_key is null and point_x is null and point_y is null and point_height is null)
    or (plan_key is not null and point_x is not null and point_y is not null
      and point_x between 0 and 1 and point_y between 0 and 1
      and ((plan_key like '3d-%' and point_height is not null and point_height between -10 and 40)
        or (plan_key not like '3d-%' and point_height is null)))
  )
);
create index qhse_events_location_date_idx on public.qhse_events(company_id, vessel_id, occurred_at desc, id);
alter table public.qhse_events enable row level security;
revoke all on public.qhse_events from public, anon, authenticated;
grant select on public.qhse_events to authenticated;
grant insert (vessel_id, kind, title, description, occurred_at, zone, plan_key, point_x, point_y, point_height)
  on public.qhse_events to authenticated;
create policy qhse_events_read on public.qhse_events for select to authenticated using (
  company_id = (select public.current_planning_company_id())
  and vessel_id in (select location.id from private.work_permit_locations() location)
);
create policy qhse_events_insert on public.qhse_events for insert to authenticated with check (
  company_id = (select public.current_planning_company_id())
  and vessel_id in (select location.id from private.work_permit_locations() location)
  and (plan_key is null or plan_key = any(private.qhse_plan_keys(vessel_id)))
  and created_by = (select auth.uid())
);
