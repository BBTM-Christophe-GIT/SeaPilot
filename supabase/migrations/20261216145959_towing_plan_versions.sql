-- A plan is bound to one vessel. Saving always appends a new snapshot.
create table public.towing_plan_versions (
  id bigint generated always as identity primary key,
  company_id bigint not null references public.companies(id),
  vessel_id bigint not null references public.vessels(id),
  plan_id uuid not null,
  version integer not null check (version > 0),
  title text not null check (length(btrim(title)) between 1 and 250),
  created_on date not null,
  saved_at timestamptz not null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  created_by uuid not null,
  unique (company_id, plan_id, version)
);

create index towing_plan_versions_vessel_idx
  on public.towing_plan_versions (vessel_id, company_id, saved_at desc, id desc);

alter table public.towing_plan_versions enable row level security;
revoke all on public.towing_plan_versions from public, anon, authenticated;
revoke all on sequence public.towing_plan_versions_id_seq from public, anon, authenticated;
grant select on public.towing_plan_versions to authenticated;

create function private.can_access_towing_plan(p_company_id bigint, p_vessel_id bigint)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null and p_company_id = public.current_planning_company_id()
    and public.has_role('admin')
    and exists (
      select 1 from public.vessels v
      where v.id = p_vessel_id and v.company_id = p_company_id and v.active and v.asset_kind = 'vessel'
        and translate(public.normalize_import_label(v.name), 'îï', 'ii') in ('landemer', 'suroit', 'le rozel')
    );
$$;
revoke all on function private.can_access_towing_plan(bigint, bigint) from public, anon;
grant execute on function private.can_access_towing_plan(bigint, bigint) to authenticated;

create policy towing_plan_versions_admin_read on public.towing_plan_versions
  for select to authenticated using (
    company_id = (select public.current_planning_company_id())
    and private.can_access_towing_plan(company_id, vessel_id)
  );

create function private.save_towing_plan_version(
  p_vessel_id bigint, p_plan_id uuid, p_expected_version integer, p_title text, p_payload jsonb
)
returns public.towing_plan_versions
language plpgsql security definer set search_path = ''
as $$
declare
  company bigint := public.current_planning_company_id();
  actor uuid := auth.uid();
  previous record;
  saved public.towing_plan_versions%rowtype;
  saved_time timestamptz;
begin
  if actor is null or private.can_access_towing_plan(company, p_vessel_id) is not true then
    raise exception using errcode = '42501', message = 'TOWING_PLAN_PERMISSION_DENIED';
  end if;
  if p_plan_id is null or p_expected_version is null or p_expected_version < 0
    or length(btrim(coalesce(p_title, ''))) not between 1 and 250
    or jsonb_typeof(p_payload) is distinct from 'object' then
    raise exception using errcode = '22023', message = 'TOWING_PLAN_INVALID';
  end if;

  -- The first save has no row to lock yet. Serialize only saves of this plan,
  -- then compare the caller's version with the latest committed version.
  perform pg_advisory_xact_lock(hashtextextended('towing-plan:' || company || ':' || p_plan_id, 0));
  select v.vessel_id, v.version, v.created_on into previous
  from public.towing_plan_versions v
  where v.company_id = company and v.plan_id = p_plan_id
  order by v.version desc limit 1;
  if found and previous.vessel_id <> p_vessel_id then
    raise exception using errcode = '42501', message = 'TOWING_PLAN_PERMISSION_DENIED';
  end if;
  if p_expected_version <> coalesce(previous.version, 0) then
    raise exception using errcode = 'PT409', message = 'TOWING_PLAN_VERSION_CONFLICT';
  end if;

  saved_time := clock_timestamp();
  insert into public.towing_plan_versions (
    company_id, vessel_id, plan_id, version, title, created_on, saved_at, payload, created_by
  ) values (
    company, p_vessel_id, p_plan_id, p_expected_version + 1, btrim(p_title),
    coalesce(previous.created_on, (saved_time at time zone 'Europe/Paris')::date), saved_time, p_payload, actor
  ) on conflict (company_id, plan_id, version) do nothing returning * into saved;
  if not found then
    raise exception using errcode = 'PT409', message = 'TOWING_PLAN_VERSION_CONFLICT';
  end if;
  return saved;
end;
$$;
revoke all on function private.save_towing_plan_version(bigint, uuid, integer, text, jsonb) from public, anon;
grant execute on function private.save_towing_plan_version(bigint, uuid, integer, text, jsonb) to authenticated;

create function public.save_towing_plan_version(
  p_vessel_id bigint, p_plan_id uuid, p_expected_version integer, p_title text, p_payload jsonb
)
returns public.towing_plan_versions
language sql security invoker set search_path = ''
as $$
  select private.save_towing_plan_version(p_vessel_id, p_plan_id, p_expected_version, p_title, p_payload);
$$;
revoke all on function public.save_towing_plan_version(bigint, uuid, integer, text, jsonb) from public, anon;
grant execute on function public.save_towing_plan_version(bigint, uuid, integer, text, jsonb) to authenticated;

notify pgrst, 'reload schema';
