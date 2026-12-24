-- Leave planning_hr_trainings() and exports free of private HR fields. Only
-- resolve the appointments selected in an open dialog, under the caller's RLS.
create function public.planning_hr_training_details(p_person_id bigint, p_action_ids bigint[])
returns table (
  id bigint, person_id bigint, title text, starts_on date, ends_on date,
  kind text, status text, due_on date, completed_on date, location text,
  owner_name text, notes text, document_title text, attachment_name text, attachment_path text
)
language sql stable security invoker set search_path = '' as $$
  select t.id, t.person_id, t.title, t.starts_on, t.ends_on,
    a.kind, a.status, a.due_on, a.completed_on, a.location,
    a.owner_name, a.notes, d.title, a.attachment_name, a.attachment_path
  from public.planning_hr_trainings() t
  join public.hr_action_plans a on a.id = t.id and a.person_id = t.person_id
  left join public.hr_documents d on d.id = a.document_id
    and d.company_id = a.company_id and d.person_id = a.person_id
  where t.person_id = p_person_id and t.id = any(p_action_ids)
    -- Planning can show a generic 'Formation' when HR is hidden. In that case
    -- even a guessed ID (or a real title of 'Formation') must return no detail.
    and exists (
      select 1 from public.user_roles r
      join public.role_module_permissions m using (role_key)
      where r.user_id = (select auth.uid())
        and r.company_id = (select public.current_planning_company_id())
        and m.module_key = 'humanResources' and m.is_visible
    )
  order by t.starts_on, t.id;
$$;

revoke all on function public.planning_hr_training_details(bigint, bigint[]) from public, anon;
grant execute on function public.planning_hr_training_details(bigint, bigint[]) to authenticated;

notify pgrst, 'reload schema';
