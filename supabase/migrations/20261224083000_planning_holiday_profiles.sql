-- Overrides apply to one profile at a time in the active company. This only
-- controls access to the button. The calendar highlight is a personal choice.
create table public.planning_holiday_profiles (
  company_id bigint not null references public.companies(id) on delete cascade,
  role_key text not null check (role_key in ('admin','direction','armement','capitaine','marin')),
  enabled boolean not null default true,
  primary key (company_id, role_key)
);

alter table public.planning_holiday_profiles enable row level security;
revoke all on public.planning_holiday_profiles from public, anon, authenticated;
grant select, insert (company_id, role_key, enabled), update (enabled)
  on public.planning_holiday_profiles to authenticated;

create policy planning_holiday_profiles_read on public.planning_holiday_profiles
for select to authenticated using (
  company_id = (select public.current_planning_company_id())
  and public.has_company_role(company_id, array['admin','direction','armement','capitaine','marin'])
);
create policy planning_holiday_profiles_insert on public.planning_holiday_profiles
for insert to authenticated with check (
  company_id = (select public.current_planning_company_id())
  and public.has_company_role(company_id, array['admin'])
);
create policy planning_holiday_profiles_update on public.planning_holiday_profiles
for update to authenticated using (
  company_id = (select public.current_planning_company_id())
  and public.has_company_role(company_id, array['admin'])
) with check (
  company_id = (select public.current_planning_company_id())
  and public.has_company_role(company_id, array['admin'])
);

-- A new company or profile needs no seed data. No company access yields null,
-- never a default grant.
create or replace function public.planning_holiday_permissions()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_object_agg(profile.role_key, coalesce(setting.enabled, true))
    || jsonb_build_object('allowed', bool_or(actor.role_key is not null and coalesce(setting.enabled, true)))
  from (values ('admin'), ('direction'), ('armement'), ('capitaine'), ('marin')) profile(role_key)
  left join public.planning_holiday_profiles setting
    on setting.company_id = (select public.current_planning_company_id()) and setting.role_key = profile.role_key
  -- Administrators can read the entire directory. Only their own roles count.
  left join public.user_roles actor on actor.user_id = (select auth.uid())
    and actor.company_id = (select public.current_planning_company_id()) and actor.role_key = profile.role_key
  where (select public.has_company_role(public.current_planning_company_id(),
    array['admin','direction','armement','capitaine','marin']));
$$;

create function public.planning_set_holiday_permission(p_role_key text, p_enabled boolean)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  company bigint := public.current_planning_company_id();
  saved boolean;
begin
  if company is null or public.has_company_role(company, array['admin']) is not true then
    raise exception 'Seul un administrateur peut gérer le bouton Jours fériés.' using errcode = '42501';
  end if;
  insert into public.planning_holiday_profiles (company_id, role_key, enabled)
  values (company, p_role_key, p_enabled)
  on conflict (company_id, role_key) do update set enabled = excluded.enabled
  returning enabled into saved;
  return saved;
end;
$$;

revoke all on function public.planning_holiday_permissions(), public.planning_set_holiday_permission(text,boolean)
  from public, anon;
grant execute on function public.planning_holiday_permissions(), public.planning_set_holiday_permission(text,boolean)
  to authenticated;
notify pgrst, 'reload schema';
