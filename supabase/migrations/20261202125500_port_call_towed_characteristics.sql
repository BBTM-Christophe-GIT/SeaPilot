-- Expose navigation characteristics of the asset linked to the visible port
-- call's project. Other catalogue, contract and insurance data stays private.
create function private.port_call_towed_characteristics(p_project_id bigint, p_vessel_id bigint)
returns table (
  name text, asset_type text, length_overall_m numeric, breadth_overall_m numeric,
  max_draft_m numeric, light_displacement_t numeric, flag text, classification_society text,
  registration_number text
)
language sql stable security definer set search_path = '' as $$
  with context as materialized (
    select company.id as company_id,
      public.has_company_role(company.id, array['admin', 'direction', 'armement']) as uses_live_planning
    from (select public.current_planning_company_id() as id) company
    where (select auth.uid()) is not null and exists (
      select 1 from private.port_call_projects() project
      where project.id = p_project_id
        and project.vessels @> jsonb_build_array(jsonb_build_object('id', p_vessel_id))
    )
  ),
  catalogue as (
    select context.company_id, occurrence.catalog_project_id
    from context
    join public.planning_projects occurrence on occurrence.company_id = context.company_id and occurrence.id = p_project_id
    where context.uses_live_planning

    union all

    select context.company_id, occurrence.catalog_project_id
    from context
    cross join lateral jsonb_to_recordset(
      case when not context.uses_live_planning then public.latest_planning_release() #> '{snapshot,projects}' end
    ) occurrence(id bigint, catalog_project_id bigint)
    where occurrence.id = p_project_id
  )
  select asset.name, asset.asset_type, asset.length_overall_m, asset.breadth_overall_m,
    asset.max_draft_m, asset.light_displacement_t, asset.flag, asset.classification_society,
    asset.registration_number
  from catalogue
  join public.project_contracts contract on contract.company_id = catalogue.company_id
    and contract.project_id = catalogue.catalog_project_id and contract.archived_at is null
  join public.project_towed_assets asset on asset.company_id = contract.company_id and asset.id = contract.towed_asset_id
  order by asset.id;
$$;

create function public.port_call_towed_characteristics(p_project_id bigint, p_vessel_id bigint)
returns table (
  name text, asset_type text, length_overall_m numeric, breadth_overall_m numeric,
  max_draft_m numeric, light_displacement_t numeric, flag text, classification_society text,
  registration_number text
)
language sql stable security invoker set search_path = '' as $$
  select * from private.port_call_towed_characteristics(p_project_id, p_vessel_id);
$$;

revoke all on function private.port_call_towed_characteristics(bigint,bigint),
  public.port_call_towed_characteristics(bigint,bigint) from public, anon, authenticated;
grant execute on function private.port_call_towed_characteristics(bigint,bigint),
  public.port_call_towed_characteristics(bigint,bigint) to authenticated;
notify pgrst, 'reload schema';
