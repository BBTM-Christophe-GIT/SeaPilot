-- Bind the Administration → Planning switch to the existing audited override.
-- An existing account binding and all current settings remain in force.
create or replace function public.working_time_unrestricted_editing_allowed(p_company_id bigint)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select auth.uid()) is not null
    and p_company_id = public.current_planning_company_id()
    and public.current_person_id() is not null
    and public.user_belongs_to_company(p_company_id)
    and public.has_company_role(p_company_id, array['admin'])
    and exists (
      select 1
      from public.working_time_edit_settings settings
      where settings.company_id = p_company_id
        and settings.unrestricted_editing_enabled
        and settings.authorized_user_id = (select auth.uid())
    ), false);
$$;

create or replace function public.working_time_save_edit_settings(p_unrestricted_editing_enabled boolean)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  company bigint := public.current_planning_company_id();
  actor_user_id uuid := (select auth.uid());
  settings public.working_time_edit_settings%rowtype;
begin
  if actor_user_id is null or company is null
    or not public.user_belongs_to_company(company)
    or not public.has_company_role(company, array['admin']) then
    raise exception using errcode = '42501', message = 'WORKING_TIME_PERMISSION_DENIED: administration du reglage.';
  end if;
  if p_unrestricted_editing_enabled is null then
    raise exception using errcode = '22023', message = 'WORKING_TIME_EDIT_SETTING_INVALID.';
  end if;

  insert into public.working_time_edit_settings (company_id) values (company)
  on conflict (company_id) do nothing;
  select * into settings from public.working_time_edit_settings
  where company_id = company for update;

  if p_unrestricted_editing_enabled and settings.authorized_user_id is null then
    if public.current_person_id() is null then
      raise exception using errcode = '42501', message = 'WORKING_TIME_PROFILE_NOT_LINKED: fiche RH requise.';
    end if;
    update public.working_time_edit_settings
    set authorized_user_id = actor_user_id
    where company_id = company;
  end if;

  if settings.unrestricted_editing_enabled is distinct from p_unrestricted_editing_enabled then
    update public.working_time_edit_settings
    set unrestricted_editing_enabled = p_unrestricted_editing_enabled,
        updated_at = clock_timestamp(), updated_by = actor_user_id
    where company_id = company;
    insert into public.working_time_edit_settings_events (
      company_id, actor_user_id, before_enabled, after_enabled
    ) values (company, actor_user_id, settings.unrestricted_editing_enabled, p_unrestricted_editing_enabled);
  end if;
  return public.working_time_get_edit_settings();
end;
$$;

comment on table public.working_time_edit_settings is
  'Audited company switch for corrections of recorded working time. The existing account binding is retained, or set to the company administrator who first enables it.';
comment on function public.working_time_unrestricted_editing_allowed(bigint) is
  'Internal authorization check for the linked administrator explicitly enabled in the active company.';

create function private.working_time_day_has_recorded_data(p_company_id bigint, p_person_id bigint, p_local_work_date date)
returns boolean language sql stable set search_path = ''
as $$
  select exists (
    select 1 from public.working_time_intervals interval_record
    where interval_record.company_id = p_company_id
      and interval_record.person_id = p_person_id
      and interval_record.local_work_date = p_local_work_date
      and interval_record.voided_at is null
  ) or exists (
    select 1 from public.working_time_day_approvals approval
    where approval.company_id = p_company_id
      and approval.person_id = p_person_id
      and approval.local_work_date = p_local_work_date
      and approval.status in ('submitted', 'validated')
  );
$$;
revoke all on function private.working_time_day_has_recorded_data(bigint, bigint, date)
from public, anon, authenticated;

-- Protect recorded rows independently of the caller, including replacements
-- performed by the XLSM importer. The tables also retain their existing GRANTs
-- and actor/scope checks. Maintenance sessions without a user JWT may migrate data.
create function private.working_time_guard_recorded_data()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is not null
    and not public.working_time_unrestricted_editing_allowed(old.company_id) then
    raise exception using errcode = '42501', message = 'WORKING_TIME_RECORDED_DATA_EDIT_DISABLED.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
revoke all on function private.working_time_guard_recorded_data() from public, anon, authenticated;
create trigger working_time_intervals_04_recorded_data_guard
before update or delete on public.working_time_intervals
for each row execute function private.working_time_guard_recorded_data();
create trigger working_time_day_comments_04_recorded_data_guard
before update or delete on public.working_time_day_comments
for each row execute function private.working_time_guard_recorded_data();

-- Use the same per-person transaction lock as imports. Check all dates before
-- writing the first phase so split shifts can still be recorded in one batch.
create function private.working_time_guard_phase_additions(p_register_id bigint, p_dates date[])
returns void language plpgsql set search_path = ''
as $$
declare
  target public.working_time_registers%rowtype;
begin
  select * into target from public.working_time_registers where id = p_register_id;
  if target.id is null or not public.user_belongs_to_company(target.company_id) then
    return;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(
    'working-time-import:' || target.company_id || ':' || target.person_id, 0
  ));
  perform 1 from public.working_time_registers where id = target.id for update;
  if not public.working_time_unrestricted_editing_allowed(target.company_id)
    and exists (
      select 1 from unnest(p_dates) as proposed(work_date)
      where public.working_time_actor_can_edit_day(target.id, proposed.work_date)
        and private.working_time_day_has_recorded_data(target.company_id, target.person_id, proposed.work_date)
    ) then
    raise exception using errcode = '42501', message = 'WORKING_TIME_RECORDED_DATA_EDIT_DISABLED.';
  end if;
end;
$$;
revoke all on function private.working_time_guard_phase_additions(bigint, date[]) from public, anon, authenticated;

alter function public.save_working_time_interval(bigint, timestamptz, timestamptz, text, bigint, text, text, bigint)
set schema private;
revoke all on function private.save_working_time_interval(bigint, timestamptz, timestamptz, text, bigint, text, text, bigint)
from public, anon, authenticated;

create function public.save_working_time_interval(
  p_register_id bigint,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_timezone_name text,
  p_vessel_id bigint default null,
  p_watch_group text default null,
  p_comment text default null,
  p_interval_id bigint default null
)
returns bigint language plpgsql security definer set search_path = ''
as $$
begin
  if p_interval_id is null and p_starts_at is not null
    and exists (select 1 from pg_catalog.pg_timezone_names zone where zone.name = p_timezone_name) then
    perform private.working_time_guard_phase_additions(
      p_register_id, array[(p_starts_at at time zone p_timezone_name)::date]
    );
  end if;
  return private.save_working_time_interval(
    p_register_id, p_starts_at, p_ends_at, p_timezone_name,
    p_vessel_id, p_watch_group, p_comment, p_interval_id
  );
end;
$$;
revoke all on function public.save_working_time_interval(bigint, timestamptz, timestamptz, text, bigint, text, text, bigint)
from public, anon, authenticated;
grant execute on function public.save_working_time_interval(bigint, timestamptz, timestamptz, text, bigint, text, text, bigint)
to authenticated;
comment on function public.save_working_time_interval(bigint, timestamptz, timestamptz, text, bigint, text, text, bigint) is
  'Records one initial work period and requires the company correction setting for a change to entered hours.';

-- Preserve the latest calculation batching and day-context bodies while
-- adding this guard and the trusted capability returned to the entry screen.
do $migration$
declare
  definition text;
  phase_lock constant text := $sql$  where id = p_register_id
  for update;$sql$;
  phase_date constant text := $sql$  target_local_date := (first_start at time zone p_timezone_name)::date;$sql$;
  context_previous constant text := $sql$'register_id', target_register_id, 'actor_can_edit_day', actor_can_edit,$sql$;
  reset_previous constant text := $sql$  if not public.working_time_unrestricted_editing_allowed(new.company_id) then return new; end if;$sql$;
begin
  definition := replace(pg_get_functiondef(
    'public.save_working_time_phases(bigint,jsonb,text,bigint,text,text)'::regprocedure
  ), chr(13), '');
  if position(phase_lock in definition) = 0 or position(phase_date in definition) = 0
    or position('public.save_working_time_interval(' in definition) = 0 then
    raise exception 'Unexpected working time phase save definition';
  end if;
  definition := replace(definition, phase_lock, $sql$  where id = p_register_id;$sql$);
  definition := replace(definition, phase_date, phase_date || E'\n' || $sql$
  perform private.working_time_guard_phase_additions(
    p_register_id,
    array(
      select distinct (phase_item.starts_at at time zone p_timezone_name)::date
      from jsonb_to_recordset(p_phases) phase_item(starts_at timestamptz)
    )
  );$sql$);
  execute replace(definition, 'public.save_working_time_interval(', 'private.save_working_time_interval(');

  definition := replace(pg_get_functiondef('public.working_time_day_context(bigint,date)'::regprocedure), chr(13), '');
  if (length(definition) - length(replace(definition, context_previous, ''))) / length(context_previous) <> 2 then
    raise exception 'Unexpected working time day context definition';
  end if;
  execute replace(definition, context_previous, $sql$'register_id', target_register_id, 'actor_can_edit_day', actor_can_edit,
    'actor_can_modify_recorded_data', actor_can_edit and public.working_time_unrestricted_editing_allowed(target_person.company_id),
    'day_has_recorded_data', private.working_time_day_has_recorded_data(target_person.company_id, target_person.id, p_local_work_date),$sql$);

  -- The approved XLSM workflow already snapshots replacement evidence and
  -- validates the touched registers. Its reserved batch context must not run
  -- the separate manual correction workflow for each imported phase.
  definition := replace(pg_get_functiondef(
    'private.working_time_unrestricted_edit_reset()'::regprocedure
  ), chr(13), '');
  if position(reset_previous in definition) = 0 then
    raise exception 'Unexpected working time audit definition';
  end if;
  execute replace(definition, reset_previous, $sql$  if current_setting('seapilot.working_time_admin_import_batch_id', true) <> ''
    and exists (
    select 1 from public.working_time_import_batches batch
    where batch.id::text = current_setting('seapilot.working_time_admin_import_batch_id', true)
      and batch.company_id = new.company_id
      and batch.selected_person_id = new.person_id
      and batch.status = 'preview_ready'
  ) then return new; end if;
$sql$ || reset_previous);
end;
$migration$;

notify pgrst, 'reload schema';
