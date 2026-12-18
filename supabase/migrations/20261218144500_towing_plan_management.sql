-- Archived versions reserve their original number. They remain readable through
-- the existing administrator-only policy to distinguish the latest active
-- version from the highest number ever assigned.
alter table public.towing_plan_versions
  add column is_default boolean not null default false,
  add column deleted_at timestamptz,
  add column plan_name text check (length(btrim(plan_name)) between 1 and 250),
  add constraint towing_plan_default_active check (not is_default or deleted_at is null);

create unique index towing_plan_default_per_vessel
  on public.towing_plan_versions (company_id, vessel_id) where is_default;

create or replace function private.save_towing_plan_version(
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
  group_name text;
begin
  if actor is null or private.can_access_towing_plan(company, p_vessel_id) is not true then
    raise exception using errcode = '42501', message = 'TOWING_PLAN_PERMISSION_DENIED';
  end if;
  if p_plan_id is null or p_expected_version is null or p_expected_version < 0
    or length(btrim(coalesce(p_title, ''))) not between 1 and 250
    or jsonb_typeof(p_payload) is distinct from 'object' then
    raise exception using errcode = '22023', message = 'TOWING_PLAN_INVALID';
  end if;

  -- Serialize all changes on one vessel, including default changes across
  -- plans. The plan lock also protects a first save on competing vessels.
  perform pg_advisory_xact_lock(hashtextextended('towing-vessel:' || company || ':' || p_vessel_id, 0));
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

  if previous.version is null then
    group_name := btrim(p_title);
  else
    select coalesce(v.plan_name, v.title) into group_name
    from public.towing_plan_versions v
    where v.company_id = company and v.vessel_id = p_vessel_id
      and v.plan_id = p_plan_id and v.deleted_at is null
    order by v.version desc limit 1;
    if not found then
      raise exception using errcode = 'PT409', message = 'TOWING_PLAN_VERSION_CONFLICT';
    end if;
  end if;

  saved_time := clock_timestamp();
  insert into public.towing_plan_versions (
    company_id, vessel_id, plan_id, version, title, created_on, saved_at, payload, created_by, plan_name
  ) values (
    company, p_vessel_id, p_plan_id, p_expected_version + 1, btrim(p_title),
    coalesce(previous.created_on, (saved_time at time zone 'Europe/Paris')::date), saved_time, p_payload, actor, group_name
  ) on conflict (company_id, plan_id, version) do nothing returning * into saved;
  if not found then
    raise exception using errcode = 'PT409', message = 'TOWING_PLAN_VERSION_CONFLICT';
  end if;
  return saved;
end;
$$;

create function private.manage_towing_plan_version(
  p_vessel_id bigint, p_id bigint, p_expected_saved_at timestamptz, p_action text,
  p_title text default null, p_payload jsonb default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  company bigint := public.current_planning_company_id();
  target record;
  whole_plan boolean := p_action in ('rename_plan', 'delete_plan');
  changed_at timestamptz;
begin
  if auth.uid() is null or private.can_access_towing_plan(company, p_vessel_id) is not true then
    raise exception using errcode = '42501', message = 'TOWING_PLAN_PERMISSION_DENIED';
  end if;
  if p_id is null or p_expected_saved_at is null or p_action is null
    or p_action not in ('default', 'rename', 'update', 'delete', 'rename_plan', 'delete_plan')
    or (p_action in ('rename', 'rename_plan', 'update') and length(btrim(coalesce(p_title, ''))) not between 1 and 250)
    or (p_action = 'update' and jsonb_typeof(p_payload) is distinct from 'object') then
    raise exception using errcode = '22023', message = 'TOWING_PLAN_INVALID';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('towing-vessel:' || company || ':' || p_vessel_id, 0));
  select v.plan_id, v.version, v.saved_at, v.deleted_at into target
  from public.towing_plan_versions v
  where v.company_id = company and v.vessel_id = p_vessel_id and v.id = p_id
  for update;
  if not found then
    raise exception using errcode = '42501', message = 'TOWING_PLAN_PERMISSION_DENIED';
  end if;
  -- A group operation must be requested on the highest active version at
  -- the time of writing, even if a different version was opened or pinned.
  if target.deleted_at is not null or target.saved_at <> p_expected_saved_at
    or (whole_plan and exists (
      select 1 from public.towing_plan_versions v
      where v.company_id = company and v.vessel_id = p_vessel_id and v.plan_id = target.plan_id
        and v.deleted_at is null and v.version > target.version
    )) then
    raise exception using errcode = 'PT409', message = 'TOWING_PLAN_VERSION_CONFLICT';
  end if;

  if p_action = 'default' then
    -- Pinning a version is not a content edit and must not reorder history.
    update public.towing_plan_versions set is_default = false
      where company_id = company and vessel_id = p_vessel_id and is_default and id <> p_id;
    update public.towing_plan_versions set is_default = true
      where id = p_id and not is_default;
    return;
  end if;

  changed_at := greatest(clock_timestamp(), target.saved_at + interval '1 microsecond');
  if p_action in ('rename', 'update') then
    -- Old versions used the title as a plan label. Keep it when the two
    -- names first diverge. The title column is authoritative on reload.
    update public.towing_plan_versions
      set plan_name = coalesce(plan_name, title), title = btrim(p_title),
          payload = case when p_action = 'update' then p_payload else payload end,
          saved_at = changed_at
      where id = p_id;
  elsif p_action = 'rename_plan' then
    update public.towing_plan_versions
      set plan_name = btrim(p_title), saved_at = changed_at
      where company_id = company and vessel_id = p_vessel_id
        and plan_id = target.plan_id and deleted_at is null;
  else
    update public.towing_plan_versions
      set deleted_at = changed_at, saved_at = changed_at, is_default = false
      where company_id = company and vessel_id = p_vessel_id and plan_id = target.plan_id
        and deleted_at is null and (whole_plan or id = p_id);
  end if;
end;
$$;

create function public.manage_towing_plan_version(
  p_vessel_id bigint, p_id bigint, p_expected_saved_at timestamptz, p_action text,
  p_title text default null, p_payload jsonb default null
)
returns void
language sql security invoker set search_path = ''
as $$
  select private.manage_towing_plan_version(p_vessel_id, p_id, p_expected_saved_at, p_action, p_title, p_payload);
$$;

revoke all on function private.manage_towing_plan_version(bigint,bigint,timestamptz,text,text,jsonb) from public, anon;
revoke all on function public.manage_towing_plan_version(bigint,bigint,timestamptz,text,text,jsonb) from public, anon;
grant execute on function private.manage_towing_plan_version(bigint,bigint,timestamptz,text,text,jsonb) to authenticated;
grant execute on function public.manage_towing_plan_version(bigint,bigint,timestamptz,text,text,jsonb) to authenticated;

notify pgrst, 'reload schema';
