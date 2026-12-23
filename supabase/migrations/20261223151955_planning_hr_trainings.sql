-- Live, read-only calendar items. No assignment, absence or publication is
-- created. The invoker is still bound by hr_action_plans RLS.
create function public.planning_hr_trainings()
returns table (id bigint, person_id bigint, title text, starts_on date, ends_on date)
language sql stable security invoker set search_path = '' as $$
  with actor_roles as (
    select r.role_key
    from public.user_roles r
    where r.user_id = (select auth.uid())
      and r.company_id = (select public.current_planning_company_id())
  ), visible_modules as (
    select m.module_key
    from actor_roles r join public.role_module_permissions m using (role_key)
    where m.is_visible and m.module_key in ('planning', 'humanResources')
  )
  select a.id, a.person_id,
    case when exists (select 1 from visible_modules where module_key = 'humanResources')
      then a.title else 'Formation' end,
    a.scheduled_on, coalesce(a.scheduled_end_on, a.scheduled_on)
  from public.hr_action_plans a
  where a.company_id = (select public.current_planning_company_id())
    and (select public.user_belongs_to_company(public.current_planning_company_id()))
    and exists (select 1 from visible_modules where module_key = 'planning')
    and exists (
      select 1 from actor_roles r join public.planning_action_permissions p using (role_key)
      where p.action_key = 'read'
    )
    -- A training belongs to a person, not a vessel. Only office roles with
    -- company-wide read scope can see others, including on the same watch.
    and (a.person_id = (select public.current_person_id()) or (
      exists (select 1 from actor_roles where role_key in ('admin','direction','armement'))
      and (select public.planning_user_can('read', public.current_planning_company_id()))
    ))
    and a.kind in ('training', 'certificate') and a.status in ('planned', 'completed')
    and a.scheduled_on is not null
  order by a.scheduled_on, a.id;
$$;

revoke all on function public.planning_hr_trainings() from public, anon;
grant execute on function public.planning_hr_trainings() to authenticated;

notify pgrst, 'reload schema';
