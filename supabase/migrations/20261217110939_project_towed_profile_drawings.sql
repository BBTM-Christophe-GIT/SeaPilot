-- Legacy images are all plan views. The two projections are versioned
-- independently so replacing one never invalidates an existing drawing.
alter table private.project_towed_drawings
  add column view_kind text not null default 'plan' check (view_kind in ('plan', 'profile'));
drop index private.project_towed_drawings_latest;
create index project_towed_drawings_latest on private.project_towed_drawings
  (company_id, asset_id, view_kind, id desc);

create or replace function private.projects_towed_drawings(p_company_id bigint)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  company bigint := private.towed_drawing_company();
begin
  if p_company_id is not null and p_company_id <> company then
    raise exception using errcode = '42501', message = 'TOWED_DRAWING_PERMISSION_DENIED';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id', a.id, 'name', a.name, 'path', coalesce(p.path, ''), 'profilePath', s.path,
      'lengthOverallM', case when a.length_overall_m > 0 then a.length_overall_m end
    )) order by a.name, a.id), '[]'::jsonb)
    from public.project_towed_assets a
    left join lateral (
      select d.path from private.project_towed_drawings d
      where d.company_id = company and d.asset_id = a.id and d.view_kind = 'plan'
      order by d.id desc limit 1
    ) p on true
    left join lateral (
      select d.path from private.project_towed_drawings d
      where d.company_id = company and d.asset_id = a.id and d.view_kind = 'profile'
      order by d.id desc limit 1
    ) s on true
    where a.company_id = company and a.active and (p.path is not null or s.path is not null)
  );
end;
$$;

-- Lock the asset once. A failed second upload rolls back the first upload.
-- Keep the same authorization and immutable per-asset keys as the old RPC.
create function private.projects_save_towed_drawings(p_asset_id bigint, p_plan text, p_profile text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  company bigint := private.towed_drawing_company();
  projection text;
  encoded text;
  image bytea;
  suffix text;
  image_path text;
  paths jsonb := '{"path":""}'::jsonb;
begin
  perform 1 from public.project_towed_assets a
    where a.id = p_asset_id and a.company_id = company and a.active for update;
  if not found then
    raise exception using errcode = '42501', message = 'TOWED_DRAWING_PERMISSION_DENIED';
  end if;
  if p_plan is null and p_profile is null then
    raise exception using errcode = '22023', message = 'TOWED_DRAWING_INVALID';
  end if;
  foreach projection in array array['plan', 'profile'] loop
    encoded := case when projection = 'plan' then p_plan else p_profile end;
    if encoded is null then
      select d.path into image_path from private.project_towed_drawings d
        where d.company_id = company and d.asset_id = p_asset_id and d.view_kind = projection
        order by d.id desc limit 1;
    else
      if octet_length(encoded) > 6990508 then
        raise exception using errcode = '22023', message = 'TOWED_DRAWING_INVALID';
      end if;
      image := decode(encoded, 'base64');
      suffix := case
        when substr(image, 1, 8) = decode('89504e470d0a1a0a', 'hex') then '.png'
        when substr(image, 1, 3) = decode('ffd8ff', 'hex') then '.jpg'
      end;
      if suffix is null or octet_length(image) not between 9 and 5242880 then
        raise exception using errcode = '22023', message = 'TOWED_DRAWING_INVALID';
      end if;
      image_path := p_asset_id || '/' || gen_random_uuid() || suffix;
      insert into private.project_towed_drawings(company_id, asset_id, view_kind, path, content, created_by)
        values (company, p_asset_id, projection, image_path, image, auth.uid());
    end if;
    if image_path is not null then
      paths := paths || jsonb_build_object(case when projection = 'plan' then 'path' else 'profilePath' end, image_path);
    end if;
  end loop;
  return paths;
end;
$$;

-- Keep the original API and grants for clients that save a plan only.
create or replace function private.projects_save_towed_drawing(p_asset_id bigint, p_image text)
returns text language sql security invoker set search_path = ''
as $$ select private.projects_save_towed_drawings(p_asset_id, p_image, null)->>'path' $$;

create function public.projects_save_towed_drawings(p_asset_id bigint, p_plan text, p_profile text)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.projects_save_towed_drawings(p_asset_id, p_plan, p_profile) $$;

revoke all on function private.projects_save_towed_drawings(bigint,text,text),
  public.projects_save_towed_drawings(bigint,text,text) from public, anon, service_role;
grant execute on function private.projects_save_towed_drawings(bigint,text,text),
  public.projects_save_towed_drawings(bigint,text,text) to authenticated;

notify pgrst, 'reload schema';
