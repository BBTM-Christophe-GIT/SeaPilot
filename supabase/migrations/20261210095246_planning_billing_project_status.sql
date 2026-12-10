-- Return only the billing exclusion of the linked project for an office user
-- who can read the operation. Planning readers keep their existing table grants.
create or replace function private.planning_catalog_project_billing_excluded(target_occurrence_id bigint)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.planning_projects o
    join public.projects p on p.id = o.catalog_project_id and p.company_id = o.company_id
    where o.id = target_occurrence_id
      and lower(btrim(p.status)) in ('brouillon', 'draft', 'annulé', 'annule', 'annulée', 'annulee', 'cancelled', 'canceled')
      and public.has_company_role(o.company_id, array['admin', 'direction', 'armement'])
      and (
        public.planning_can_read_row(o.company_id, o.primary_vessel_id, null, coalesce(o.starts_on, current_date), coalesce(o.ends_on, o.starts_on, current_date))
        or (o.secondary_vessel_id is not null and public.planning_can_read_row(o.company_id, o.secondary_vessel_id, null, coalesce(o.starts_on, current_date), coalesce(o.ends_on, o.starts_on, current_date)))
      )
  );
$$;

revoke all on function private.planning_catalog_project_billing_excluded(bigint) from public, anon, authenticated;
grant execute on function private.planning_catalog_project_billing_excluded(bigint) to authenticated;

create or replace view public.planning_operations_view
with (security_invoker = true)
as
select
  occurrence.id,
  occurrence.catalog_project_id,
  occurrence.title,
  occurrence.starts_on,
  occurrence.ends_on,
  occurrence.description,
  occurrence.client_name,
  occurrence.primary_vessel_id,
  occurrence.primary_vessel_name,
  occurrence.secondary_vessel_id,
  occurrence.secondary_vessel_name,
  occurrence.event_type,
  occurrence.responsible_name,
  occurrence.status,
  occurrence.cancelled_at,
  occurrence.cancellation_reason,
  occurrence.source_label,
  coalesce((
    select array_agg(link.vessel_id order by link.position)
    from public.planning_operation_vessels link
    where link.planning_occurrence_id = occurrence.id
  ), array[]::bigint[]) as vessel_ids,
  coalesce((
    select array_agg(vessel.name order by link.position)
    from public.planning_operation_vessels link
    join public.vessels vessel on vessel.id = link.vessel_id
    where link.planning_occurrence_id = occurrence.id
  ), array[]::text[]) as vessel_names,
  case when occurrence.catalog_project_id is null then false
       else private.planning_catalog_project_billing_excluded(occurrence.id)
  end as catalog_project_billing_excluded
from public.planning_projects occurrence;

notify pgrst, 'reload schema';
