-- Deck drawings are immutable, unlike the replaceable photo of the same asset.
-- A saved plan pins an exact path, including after replacement or archival.
create table private.project_towed_drawings (
  id bigint generated always as identity primary key,
  company_id bigint not null,
  asset_id bigint not null,
  path text not null unique,
  content bytea not null check (octet_length(content) between 9 and 5242880),
  created_at timestamptz not null default now(),
  created_by uuid not null,
  foreign key (asset_id, company_id) references public.project_towed_assets(id, company_id),
  constraint project_towed_drawing_signature check (
    split_part(path, '/', 1) = asset_id::text and (
      (right(path, 4) = '.png' and substr(content, 1, 8) = decode('89504e470d0a1a0a', 'hex'))
      or (right(path, 4) = '.jpg' and substr(content, 1, 3) = decode('ffd8ff', 'hex'))
    )
  )
);
create index project_towed_drawings_latest on private.project_towed_drawings (company_id, asset_id, id desc);
alter table private.project_towed_drawings enable row level security;
revoke all on private.project_towed_drawings from public, anon, authenticated, service_role;
revoke all on sequence private.project_towed_drawings_id_seq from public, anon, authenticated, service_role;

-- Same authorization as projects_towed_assets() and projects_save_towed_asset().
create function private.towed_drawing_company()
returns bigint language plpgsql stable security invoker set search_path = ''
as $$
declare
  company bigint := public.current_planning_company_id();
begin
  if auth.uid() is null or company is null or public.user_belongs_to_company(company) is not true
    or public.has_any_role(array['admin', 'direction']) is not true then
    raise exception using errcode = '42501', message = 'TOWED_DRAWING_PERMISSION_DENIED';
  end if;
  return company;
end;
$$;
revoke all on function private.towed_drawing_company() from public, anon, authenticated, service_role;

create function private.projects_save_towed_drawing(p_asset_id bigint, p_image text)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  company bigint := private.towed_drawing_company();
  image bytea;
  suffix text;
  new_path text;
begin
  perform 1 from public.project_towed_assets a
    where a.id = p_asset_id and a.company_id = company and a.active for update;
  if not found then
    raise exception using errcode = '42501', message = 'TOWED_DRAWING_PERMISSION_DENIED';
  end if;
  if p_image is null or length(p_image) > 6990508 then
    raise exception using errcode = '22023', message = 'TOWED_DRAWING_INVALID';
  end if;
  image := decode(p_image, 'base64');
  suffix := case
    when substr(image, 1, 8) = decode('89504e470d0a1a0a', 'hex') then '.png'
    when substr(image, 1, 3) = decode('ffd8ff', 'hex') then '.jpg'
  end;
  if suffix is null or octet_length(image) not between 9 and 5242880 then
    raise exception using errcode = '22023', message = 'TOWED_DRAWING_INVALID';
  end if;
  new_path := p_asset_id || '/' || gen_random_uuid() || suffix;
  insert into private.project_towed_drawings(company_id, asset_id, path, content, created_by)
    values (company, p_asset_id, new_path, image, auth.uid());
  return new_path;
end;
$$;

create function private.projects_towed_drawings(p_company_id bigint)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  company bigint := private.towed_drawing_company();
begin
  if p_company_id is not null and p_company_id <> company then
    raise exception using errcode = '42501', message = 'TOWED_DRAWING_PERMISSION_DENIED';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'path', d.path)
      order by a.name, a.id), '[]'::jsonb)
    from public.project_towed_assets a
    join lateral (
      select drawing.path from private.project_towed_drawings drawing
      where drawing.company_id = company and drawing.asset_id = a.id
      order by drawing.id desc limit 1
    ) d on true
    where a.company_id = company and a.active
  );
end;
$$;

create function private.projects_read_towed_drawing(p_path text)
returns text language plpgsql stable security definer set search_path = ''
as $$
declare
  company bigint := private.towed_drawing_company();
begin
  return (
    select translate(encode(d.content, 'base64'), E'\r\n', '')
    from private.project_towed_drawings d where d.path = p_path and d.company_id = company
  );
end;
$$;

create function public.projects_save_towed_drawing(p_asset_id bigint, p_image text)
returns text language sql security invoker set search_path = ''
as $$ select private.projects_save_towed_drawing(p_asset_id, p_image) $$;
create function public.projects_towed_drawings(p_company_id bigint default null)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.projects_towed_drawings(p_company_id) $$;
create function public.projects_read_towed_drawing(p_path text)
returns text language sql stable security invoker set search_path = ''
as $$ select private.projects_read_towed_drawing(p_path) $$;

revoke all on function
  private.projects_save_towed_drawing(bigint, text), public.projects_save_towed_drawing(bigint, text),
  private.projects_towed_drawings(bigint), public.projects_towed_drawings(bigint),
  private.projects_read_towed_drawing(text), public.projects_read_towed_drawing(text)
from public, anon, service_role;
grant execute on function
  private.projects_save_towed_drawing(bigint, text), public.projects_save_towed_drawing(bigint, text),
  private.projects_towed_drawings(bigint), public.projects_towed_drawings(bigint),
  private.projects_read_towed_drawing(text), public.projects_read_towed_drawing(text)
to authenticated;

notify pgrst, 'reload schema';
