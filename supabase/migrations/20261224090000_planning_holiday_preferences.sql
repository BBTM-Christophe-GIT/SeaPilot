-- Keep a single source of truth for profile-level access. This existing
-- invoker function is shared by the read RPC and preference RLS.
alter function public.planning_holiday_permissions() set schema private;

create table public.planning_holiday_preferences (
  company_id bigint not null default public.current_planning_company_id(),
  user_id uuid not null default auth.uid(),
  enabled boolean not null default false,
  primary key (company_id, user_id),
  foreign key (company_id, user_id) references public.company_memberships(company_id, user_id) on delete cascade
);
alter table public.planning_holiday_preferences enable row level security;
revoke all on public.planning_holiday_preferences from public, anon, authenticated;
grant select, insert (enabled), update (enabled) on public.planning_holiday_preferences to authenticated;

-- A suspended profile keeps its choice but cannot read or change it.
-- The same predicate applies to existing rows and to proposed values.
create policy planning_holiday_preferences_own on public.planning_holiday_preferences
for all to authenticated using (
  company_id = (select public.current_planning_company_id())
  and user_id = (select auth.uid())
  and (select (private.planning_holiday_permissions()->>'allowed')::boolean)
);

create function public.planning_holiday_permissions()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.planning_holiday_permissions() || jsonb_build_object('enabled', coalesce((
    select p.enabled from public.planning_holiday_preferences p
    where p.company_id = (select public.current_planning_company_id()) and p.user_id = (select auth.uid())
  ), false));
$$;

create function public.planning_save_holiday_preference(p_enabled boolean)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare saved boolean;
begin
  if p_enabled is null then
    raise exception 'Précisez le choix d’affichage des jours fériés.' using errcode = '22023';
  end if;
  -- The caller cannot supply a different user or company. RLS rejects
  -- this write if none of their current roles grants the holiday button.
  insert into public.planning_holiday_preferences (enabled) values (p_enabled)
    on conflict (company_id, user_id) do update set enabled = excluded.enabled
    returning enabled into saved;
  return saved;
end;
$$;

revoke all on function public.planning_holiday_permissions(), public.planning_save_holiday_preference(boolean)
  from public, anon;
grant execute on function public.planning_holiday_permissions(), public.planning_save_holiday_preference(boolean)
  to authenticated;
notify pgrst, 'reload schema';
