-- Read-only sources for Projects and towing plans. The previous RPC remains
-- available for clients expecting only uploaded drawings.
create function private.projects_towed_drawing_sources(p_company_id bigint)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  company bigint := private.towed_drawing_company();
begin
  if p_company_id is not null and p_company_id <> company then
    raise exception using errcode = '42501', message = 'TOWED_DRAWING_PERMISSION_DENIED';
  end if;
  return (
    with uploaded as (
      select (d->>'id')::bigint as asset_id, d->>'path' as plan_path, d->>'profilePath' as profile_path
      from jsonb_array_elements(private.projects_towed_drawings(company)) as drawings(d)
    ), sources as (
      select a.id, a.name, a.length_overall_m, a.breadth_overall_m, a.max_draft_m, a.has_bow, a.has_spud,
        coalesce(u.plan_path, '') as plan_path, u.profile_path,
        a.length_overall_m > 0 and a.length_overall_m <= 10000
          and a.breadth_overall_m > 0 and a.breadth_overall_m <= a.length_overall_m as can_draw
      from public.project_towed_assets a
      left join uploaded u on u.asset_id = a.id
      where a.company_id = company and a.active
    )
    select coalesce(jsonb_agg(
      jsonb_strip_nulls(jsonb_build_object(
        'id', id, 'name', name, 'path', plan_path, 'profilePath', profile_path,
        'lengthOverallM', case when length_overall_m > 0 and length_overall_m <= 10000 then length_overall_m end
      ))
      -- Add the snapshot after stripping optional file metadata. Explicit
      -- nulls are meaningful here: unknown equipment differs from absent.
      || case when can_draw and (plan_path = '' or profile_path is null) then
        jsonb_build_object('automatic', jsonb_build_object(
          'v', 1, 'length', length_overall_m, 'breadth', breadth_overall_m,
          'draft', case when max_draft_m > 0 and max_draft_m < 'Infinity'::numeric then max_draft_m end,
          'bow', has_bow, 'spud', has_spud
        ))
      else '{}'::jsonb end
      order by name, id
    ), '[]'::jsonb)
    from sources
    where can_draw or plan_path <> '' or profile_path is not null
  );
end;
$$;

create function public.projects_towed_drawing_sources(p_company_id bigint default null)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.projects_towed_drawing_sources(p_company_id) $$;

revoke all on function private.projects_towed_drawing_sources(bigint), public.projects_towed_drawing_sources(bigint)
  from public, anon, service_role;
grant execute on function private.projects_towed_drawing_sources(bigint), public.projects_towed_drawing_sources(bigint)
  to authenticated;

notify pgrst, 'reload schema';
