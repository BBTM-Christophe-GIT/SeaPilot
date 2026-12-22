-- Deleting a shared category unclassifies every linked plan without changing
-- its company, title or file. Even archived files must not need a new lookup.
create or replace trigger link_fleet_plan_object
  before insert or update of company_id, vessel_id, file_key, object_id on public.fleet_plan_metadata
  for each row execute function private.link_fleet_plan_object();

alter table public.fleet_plan_metadata
  drop constraint fleet_plan_metadata_company_id_category_id_fkey,
  add constraint fleet_plan_metadata_company_id_category_id_fkey
    foreign key (company_id, category_id) references public.fleet_plan_categories(company_id, id)
    on delete set null (category_id);

-- Use the same management scope for all three catalogue operations.
create function private.can_manage_fleet_plan_categories(p_company_id bigint) returns boolean
language sql stable security invoker set search_path = '' as $$
  select public.has_company_role(p_company_id, array['admin']) and exists (
    select 1 from public.vessels v
    where v.company_id = p_company_id and v.asset_kind = 'vessel'
      and public.planning_user_can('manage_vessels', v.company_id, v.id)
  );
$$;
revoke all on function private.can_manage_fleet_plan_categories(bigint) from public, anon;
grant execute on function private.can_manage_fleet_plan_categories(bigint) to authenticated;

alter policy fleet_plan_categories_insert on public.fleet_plan_categories
  with check (private.can_manage_fleet_plan_categories(company_id));
create policy fleet_plan_categories_update on public.fleet_plan_categories for update to authenticated
  using (private.can_manage_fleet_plan_categories(company_id))
  with check (private.can_manage_fleet_plan_categories(company_id));
create policy fleet_plan_categories_delete on public.fleet_plan_categories for delete to authenticated
  using (private.can_manage_fleet_plan_categories(company_id));
grant update(name), delete on public.fleet_plan_categories to authenticated;
