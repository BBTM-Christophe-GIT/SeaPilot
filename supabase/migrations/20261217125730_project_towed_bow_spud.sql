-- NULL means unknown. No update, default, or backfill is performed on existing assets.
alter table public.project_towed_assets
  add column has_bow boolean,
  add column has_spud boolean;

-- The catalogue remains restricted to the same company and roles as before.
-- Keep privileged table access in the private schema, never in the API wrappers.
create function private.projects_towed_assets()
returns table (
  id bigint, name text, asset_type text, length_overall_m numeric, breadth_overall_m numeric,
  max_draft_m numeric, light_displacement_t numeric, flag text, classification_society text,
  registration_number text, owner_name text, hull_machinery_insurer text, liability_insurer text,
  photo_url text, photo_storage_path text, active boolean, has_bow boolean, has_spud boolean
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  company bigint := public.current_planning_company_id();
begin
  if auth.uid() is null or company is null or public.user_belongs_to_company(company) is not true
    or public.has_any_role(array['admin', 'direction']) is not true then
    raise exception 'Insufficient permission to read towed assets' using errcode = '42501';
  end if;
  return query
    select a.id, a.name, a.asset_type, a.length_overall_m, a.breadth_overall_m,
      a.max_draft_m, a.light_displacement_t, a.flag, a.classification_society,
      a.registration_number, a.owner_name, a.hull_machinery_insurer, a.liability_insurer,
      a.photo_url, a.photo_storage_path, a.active, a.has_bow, a.has_spud
    from public.project_towed_assets a
    where a.company_id = company
    order by a.active desc, a.name;
end;
$$;

-- The two additional result columns require recreating the table-valued RPC.
drop function public.projects_towed_assets();
create function public.projects_towed_assets()
returns table (
  id bigint, name text, asset_type text, length_overall_m numeric, breadth_overall_m numeric,
  max_draft_m numeric, light_displacement_t numeric, flag text, classification_society text,
  registration_number text, owner_name text, hull_machinery_insurer text, liability_insurer text,
  photo_url text, photo_storage_path text, active boolean, has_bow boolean, has_spud boolean
)
language sql stable security invoker set search_path = ''
as $$ select * from private.projects_towed_assets() $$;

-- One write per save keeps the existing audit and timestamp triggers intact.
create function private.projects_save_towed_asset(
  target_towed_asset_id bigint, target_name text, target_asset_type text,
  target_length_overall_m numeric, target_breadth_overall_m numeric,
  target_max_draft_m numeric, target_light_displacement_t numeric,
  target_flag text, target_classification_society text, target_registration_number text,
  target_owner_name text, target_hull_machinery_insurer text, target_liability_insurer text,
  target_photo_url text, target_photo_storage_path text,
  target_has_bow boolean, target_has_spud boolean, set_equipment boolean
)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare
  company bigint := public.current_planning_company_id();
  saved_id bigint;
  normalized_flag text := nullif(upper(trim(target_flag)), '');
  normalized_photo_path text := nullif(trim(target_photo_storage_path), '');
begin
  if auth.uid() is null or company is null or public.user_belongs_to_company(company) is not true
    or public.has_any_role(array['admin', 'direction']) is not true then
    raise exception 'Insufficient permission to save a towed asset' using errcode = '42501';
  end if;
  if nullif(trim(target_name), '') is null then
    raise exception 'Towed asset name is required' using errcode = '22023';
  end if;
  if normalized_flag is not null and normalized_flag !~ '^[A-Z]{2}$' then
    raise exception 'Towed asset flag must contain two letters' using errcode = '22023';
  end if;
  if target_length_overall_m < 0 or target_breadth_overall_m < 0
    or target_max_draft_m < 0 or target_light_displacement_t < 0 then
    raise exception 'Towed asset dimensions cannot be negative' using errcode = '22023';
  end if;
  if normalized_photo_path is not null and (
    target_towed_asset_id is null
    or normalized_photo_path !~ ('^towed-assets/' || target_towed_asset_id::text || '/[^/]+$')
    or not exists (
      select 1 from document_blob_private.objects() object
      where object.bucket_id = 'project-catalog-media' and object.name = normalized_photo_path
    )
  ) then
    raise exception 'Invalid towed-asset photo storage path' using errcode = '22023';
  end if;

  if target_towed_asset_id is null then
    insert into public.project_towed_assets (
      company_id, name, asset_type, length_overall_m, breadth_overall_m, max_draft_m, light_displacement_t,
      flag, classification_society, registration_number, owner_name, hull_machinery_insurer, liability_insurer,
      photo_url, has_bow, has_spud, created_by, updated_by
    ) values (
      company, trim(target_name), nullif(trim(target_asset_type), ''), target_length_overall_m,
      target_breadth_overall_m, target_max_draft_m, target_light_displacement_t,
      normalized_flag, nullif(trim(target_classification_society), ''), nullif(trim(target_registration_number), ''),
      nullif(trim(target_owner_name), ''), nullif(trim(target_hull_machinery_insurer), ''),
      nullif(trim(target_liability_insurer), ''), nullif(trim(target_photo_url), ''),
      target_has_bow, target_has_spud, auth.uid(), auth.uid()
    ) returning id into saved_id;
  else
    update public.project_towed_assets a
    set name = trim(target_name),
        asset_type = nullif(trim(target_asset_type), ''),
        length_overall_m = target_length_overall_m,
        breadth_overall_m = target_breadth_overall_m,
        max_draft_m = target_max_draft_m,
        light_displacement_t = target_light_displacement_t,
        flag = normalized_flag,
        classification_society = nullif(trim(target_classification_society), ''),
        registration_number = nullif(trim(target_registration_number), ''),
        owner_name = nullif(trim(target_owner_name), ''),
        hull_machinery_insurer = nullif(trim(target_hull_machinery_insurer), ''),
        liability_insurer = nullif(trim(target_liability_insurer), ''),
        photo_url = nullif(trim(target_photo_url), ''),
        photo_storage_path = normalized_photo_path,
        has_bow = case when set_equipment then target_has_bow else a.has_bow end,
        has_spud = case when set_equipment then target_has_spud else a.has_spud end,
        updated_by = auth.uid()
    where a.id = target_towed_asset_id and a.company_id = company
    returning id into saved_id;
    if saved_id is null then
      raise exception 'Towed asset not found in the active company' using errcode = 'P0002';
    end if;
  end if;
  return saved_id;
exception when unique_violation then
  raise exception 'A towed asset with this name already exists' using errcode = '23505';
end;
$$;

-- Two different arities, without defaults. Legacy callers omit both flags;
-- new callers can explicitly reset either one to NULL.
create or replace function public.projects_save_towed_asset(
  target_towed_asset_id bigint, target_name text, target_asset_type text,
  target_length_overall_m numeric, target_breadth_overall_m numeric,
  target_max_draft_m numeric, target_light_displacement_t numeric,
  target_flag text, target_classification_society text, target_registration_number text,
  target_owner_name text, target_hull_machinery_insurer text, target_liability_insurer text,
  target_photo_url text, target_photo_storage_path text
)
returns bigint language sql security invoker set search_path = ''
as $$
  select private.projects_save_towed_asset(
    $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, null, null, false
  )
$$;

create function public.projects_save_towed_asset(
  target_towed_asset_id bigint, target_name text, target_asset_type text,
  target_length_overall_m numeric, target_breadth_overall_m numeric,
  target_max_draft_m numeric, target_light_displacement_t numeric,
  target_flag text, target_classification_society text, target_registration_number text,
  target_owner_name text, target_hull_machinery_insurer text, target_liability_insurer text,
  target_photo_url text, target_photo_storage_path text, target_has_bow boolean, target_has_spud boolean
)
returns bigint language sql security invoker set search_path = ''
as $$
  select private.projects_save_towed_asset(
    $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, true
  )
$$;

revoke all on function private.projects_towed_assets(), public.projects_towed_assets(),
  private.projects_save_towed_asset(bigint,text,text,numeric,numeric,numeric,numeric,text,text,text,text,text,text,text,text,boolean,boolean,boolean),
  public.projects_save_towed_asset(bigint,text,text,numeric,numeric,numeric,numeric,text,text,text,text,text,text,text,text),
  public.projects_save_towed_asset(bigint,text,text,numeric,numeric,numeric,numeric,text,text,text,text,text,text,text,text,boolean,boolean)
from public, anon, service_role;
grant execute on function private.projects_towed_assets(), public.projects_towed_assets(),
  private.projects_save_towed_asset(bigint,text,text,numeric,numeric,numeric,numeric,text,text,text,text,text,text,text,text,boolean,boolean,boolean),
  public.projects_save_towed_asset(bigint,text,text,numeric,numeric,numeric,numeric,text,text,text,text,text,text,text,text),
  public.projects_save_towed_asset(bigint,text,text,numeric,numeric,numeric,numeric,text,text,text,text,text,text,text,text,boolean,boolean)
to authenticated;

notify pgrst, 'reload schema';
