create schema marad_private;
revoke all on schema marad_private from public, anon, authenticated, service_role;
grant usage on schema marad_private to authenticated, service_role;

create table marad_private.daily_snapshots (
  company_id bigint not null,
  vessel_id bigint not null,
  checked_at timestamptz not null,
  observed_on date generated always as ((checked_at at time zone 'Europe/Paris')::date) stored,
  jobs jsonb not null,
  parts jsonb not null,
  primary key (company_id, vessel_id, observed_on),
  foreign key (vessel_id, company_id) references public.vessels(id, company_id) on delete cascade
);

alter table marad_private.daily_snapshots enable row level security;
revoke all on table marad_private.daily_snapshots from public, anon, authenticated, service_role;

create function marad_private.valid_counts(summary jsonb, fields text[])
returns boolean
language sql immutable set search_path = ''
as $$
  select case when jsonb_typeof(summary) = 'object' then (
    select count(*) = cardinality(fields) and coalesce(bool_and(key = any(fields) and case
      when jsonb_typeof(value) = 'number' and value::text ~ '^(0|[1-9][0-9]{0,15})$'
      then (value::text)::numeric <= 9007199254740991
      else false
    end), false)
    from jsonb_each(summary)
  ) else false end;
$$;

create function marad_private.record_daily_snapshot(target_company_id bigint, p_vessel_id bigint,
  p_jobs jsonb, p_parts jsonb, p_checked_at timestamptz)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
    select 1
    from private.marad_vessel_settings settings
    join public.companies company on company.id = settings.company_id and company.active
    join public.vessels vessel on vessel.company_id = settings.company_id and vessel.id = p_vessel_id
      and vessel.active and vessel.asset_kind = 'vessel'
    where settings.company_id = target_company_id and vessel.id = any(settings.vessel_ids)
  ) then
    raise exception using errcode = '42501', message = 'Navire hors du périmètre de collecte MARAD.';
  end if;

  if p_checked_at is null or not isfinite(p_checked_at) or p_checked_at > statement_timestamp() + interval '1 minute'
    or (p_checked_at at time zone 'Europe/Paris')::date <> (statement_timestamp() at time zone 'Europe/Paris')::date
    or not marad_private.valid_counts(p_jobs, array['total', 'overdue', 'criticalOverdue', 'aboutToExpire', 'onSchedule', 'noInterval'])
    or not marad_private.valid_counts(p_parts, array['total', 'stockKnown', 'stockCompliant', 'outOfStock', 'belowMinimum', 'criticalShortages']) then
    raise exception using errcode = '22023', message = 'Relevé MARAD du jour invalide.';
  end if;

  if (p_jobs->>'criticalOverdue')::bigint > (p_jobs->>'overdue')::bigint
    or (p_jobs->>'overdue')::bigint + (p_jobs->>'aboutToExpire')::bigint + (p_jobs->>'onSchedule')::bigint
      + (p_jobs->>'noInterval')::bigint > (p_jobs->>'total')::bigint
    or (p_parts->>'stockKnown')::bigint > (p_parts->>'total')::bigint
    or greatest((p_parts->>'outOfStock')::bigint, (p_parts->>'belowMinimum')::bigint, (p_parts->>'criticalShortages')::bigint)
      > (p_parts->>'stockKnown')::bigint - (p_parts->>'stockCompliant')::bigint then
    raise exception using errcode = '22023', message = 'Compteurs MARAD incohérents.';
  end if;

  insert into marad_private.daily_snapshots as stored (company_id, vessel_id, checked_at, jobs, parts)
  values (target_company_id, p_vessel_id, p_checked_at, p_jobs, p_parts)
  on conflict (company_id, vessel_id, observed_on) do update
  set checked_at = excluded.checked_at, jobs = excluded.jobs, parts = excluded.parts
  where stored.checked_at < excluded.checked_at;
  return found;
end;
$$;

create function marad_private.collection_vessels(target_company_id bigint)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', vessel.id, 'name', vessel.name, 'enabled', coalesce(vessel.id = any(settings.vessel_ids), false),
    'recordedToday', snapshot.vessel_id is not null
  ) order by vessel.id), '[]'::jsonb)
  from public.vessels vessel
  join public.companies company on company.id = vessel.company_id and company.active
  left join private.marad_vessel_settings settings on settings.company_id = vessel.company_id
  left join marad_private.daily_snapshots snapshot on snapshot.company_id = vessel.company_id and snapshot.vessel_id = vessel.id
    and snapshot.observed_on = (statement_timestamp() at time zone 'Europe/Paris')::date
  where vessel.company_id = target_company_id and vessel.active and vessel.asset_kind = 'vessel';
$$;

create function marad_private.monthly_history(target_company_id bigint, p_year integer, p_vessel_id bigint)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  allowed_ids bigint[] := private.get_marad_vessel_settings(target_company_id);
begin
  if p_year is null or p_year not between 2026 and extract(year from statement_timestamp() at time zone 'Europe/Paris')::integer then
    raise exception using errcode = '22023', message = 'Année de l’historique MARAD invalide.';
  end if;
  if p_vessel_id is not null then
    if not (p_vessel_id = any(allowed_ids)) then
      raise exception using errcode = '42501', message = 'Navire hors du périmètre MARAD.';
    end if;
    allowed_ids := array[p_vessel_id];
  end if;

  return (
    with scoped as (
      select vessel_id, checked_at, observed_on, jobs, parts
      from marad_private.daily_snapshots
      where company_id = target_company_id and vessel_id = any(allowed_ids)
        and observed_on >= make_date(p_year, 1, 1) and observed_on < make_date(p_year + 1, 1, 1)
    ), coverage as (
      select extract(month from observed_on)::integer as month, observed_on, count(*) as vessel_count
      from scoped
      group by observed_on
    ), chosen as (
      select distinct on (month) month, observed_on
      from coverage
      order by month, vessel_count desc, observed_on desc
    ), groups as (
      select chosen.month, chosen.observed_on,
        jsonb_agg(jsonb_build_object('vesselId', scoped.vessel_id, 'checkedAt', scoped.checked_at,
          'jobs', scoped.jobs, 'parts', scoped.parts) order by scoped.vessel_id) as snapshots
      from chosen join scoped using (observed_on)
      group by chosen.month, chosen.observed_on
    )
    select coalesce(jsonb_agg(jsonb_build_object('month', month, 'observedOn', observed_on,
      'expectedVesselCount', cardinality(allowed_ids), 'snapshots', snapshots) order by month), '[]'::jsonb)
    from groups
  );
end;
$$;

create function public.record_marad_daily_snapshot(target_company_id bigint, p_vessel_id bigint,
  p_jobs jsonb, p_parts jsonb, p_checked_at timestamptz)
returns boolean
language sql security invoker set search_path = ''
as $$ select marad_private.record_daily_snapshot(target_company_id, p_vessel_id, p_jobs, p_parts, p_checked_at); $$;

create function public.get_marad_collection_vessels(target_company_id bigint)
returns jsonb
language sql stable security invoker set search_path = ''
as $$ select marad_private.collection_vessels(target_company_id); $$;

create function public.get_marad_monthly_history(target_company_id bigint, p_year integer, p_vessel_id bigint default null)
returns jsonb
language sql stable security invoker set search_path = ''
as $$ select marad_private.monthly_history(target_company_id, p_year, p_vessel_id); $$;

revoke all on function marad_private.valid_counts(jsonb, text[]),
  marad_private.record_daily_snapshot(bigint, bigint, jsonb, jsonb, timestamptz), marad_private.collection_vessels(bigint),
  marad_private.monthly_history(bigint, integer, bigint), public.record_marad_daily_snapshot(bigint, bigint, jsonb, jsonb, timestamptz),
  public.get_marad_collection_vessels(bigint), public.get_marad_monthly_history(bigint, integer, bigint)
from public, anon, authenticated, service_role;

grant execute on function marad_private.record_daily_snapshot(bigint, bigint, jsonb, jsonb, timestamptz),
  marad_private.collection_vessels(bigint), public.record_marad_daily_snapshot(bigint, bigint, jsonb, jsonb, timestamptz),
  public.get_marad_collection_vessels(bigint)
to service_role;

grant execute on function marad_private.monthly_history(bigint, integer, bigint),
  public.get_marad_monthly_history(bigint, integer, bigint)
to authenticated;

notify pgrst, 'reload schema';
