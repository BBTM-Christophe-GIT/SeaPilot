-- Turn on the dormant menu only where the existing beta library is already
-- accessible. Leave any site with a customized, visible module untouched.
update public.role_module_permissions p set is_visible = true, updated_at = now()
where p.module_key = 'technicalDocuments' and not p.is_visible
  and not exists (select from public.role_module_permissions where module_key = p.module_key and is_visible)
  and (select count(*) from public.role_module_permissions r where r.role_key = p.role_key
    and r.module_key in ('home','fleet') and r.is_visible) = 2;

alter table private.vessel_plan_catalog
  add column edit_token uuid not null default gen_random_uuid(),
  add column drive_initial_path text,
  add column drive_sha256 text check (drive_sha256 ~ '^[0-9a-f]{64}$');

create or replace function private.list_vessel_plans(p_vessel_id bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  company bigint := private.home_equipment_company(p_vessel_id,'machinery');
  manager boolean := public.has_company_role(company,array['admin','direction','armement']);
  winches boolean := true;
begin
  begin
    perform private.home_equipment_company(p_vessel_id,'winch');
  exception when insufficient_privilege then
    winches := false;
  end;

  return (
    with plans as materialized (
      select p.* from private.vessel_plan_catalog p
      where p.company_id = company and p.vessel_id = p_vessel_id and p.active
        and (p.storage_object_id is null or exists (
          select 1 from storage.objects o where o.id = p.storage_object_id
            and o.bucket_id = 'vessel-plan-files' and o.name = p.storage_path and to_jsonb(o)->>'archived_at' is null
        ))
    ), links as materialized (
      select a.plan_key,a.section,a.element_key,a.element_name,a.schematic_key
      from private.vessel_plan_assignments a
      join plans p using (company_id,vessel_id,plan_key)
      where a.company_id = company and a.vessel_id = p_vessel_id and a.removed_at is null
        and (a.section <> 'winch' or winches)
        and (a.section <> 'lsa' or private.vessel_plan_lsa_visible(company,p_vessel_id,a.element_key))
    )
    select jsonb_build_object(
      'can_manage',manager,
      'plans',coalesce((select jsonb_agg(jsonb_build_object(
        'plan_key',p.plan_key,'title',p.title,'category',p.category,'revision',p.revision,
        'technical_reference',p.technical_reference,'file_name',p.file_name,'size_bytes',p.size_bytes,
        'drive_file_id',p.drive_file_id,'source_url',case when manager then p.source_url end,
        'edit_token',p.edit_token
      ) || case when p.storage_path is null then '{}'::jsonb else jsonb_build_object('storage_path',p.storage_path) end
        order by p.category,p.title,p.plan_key) from plans p),'[]'::jsonb),
      'assignments',coalesce((select jsonb_agg(jsonb_build_object(
        'plan_key',l.plan_key,'section',l.section,'element_key',l.element_key,'element_name',l.element_name
      ) order by l.plan_key,l.section,l.element_key) from links l),'[]'::jsonb),
      'schematics',coalesce((select jsonb_agg(jsonb_build_object(
        'element_key',s.element_key,'element_name',s.element_name,'schematic_type',s.schematic_type
      ) order by s.element_name,s.element_key) from private.vessel_plan_schematics s
        where s.company_id = company and s.vessel_id = p_vessel_id
          and s.element_key in (select l.schematic_key from links l)),'[]'::jsonb)
    )
  );
end;
$$;

create function private.technical_document_company()
returns bigint language plpgsql stable security invoker set search_path = '' as $$
declare company bigint;
begin
  select p.active_company_id into company from public.profiles p
    join public.user_roles r on r.user_id = p.id and r.company_id = p.active_company_id
    join public.role_module_permissions m on m.role_key = r.role_key
    where p.id = auth.uid() and m.module_key = 'technicalDocuments' and m.is_visible limit 1;
  if company is null then raise insufficient_privilege; end if;
  return company;
end;
$$;
revoke all on function private.technical_document_company() from public, anon, authenticated, service_role;

-- Return the same plans and filtered assignments as the 3D workspace, without
-- disclosing any crew data, vessel names or counts outside the current scope.
create function private.technical_document_library()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  company bigint := private.technical_document_company();
  ship record;
  catalogue jsonb;
  result jsonb := '[]';
begin
  for ship in select id,name,length_overall from public.vessels
    where company_id = company and asset_kind = 'vessel' and active loop
    begin
      catalogue := private.list_vessel_plans(ship.id);
      result := result || jsonb_build_array(to_jsonb(ship) || catalogue);
    exception when insufficient_privilege then
      continue;
    end;
  end loop;
  return result;
end;
$$;

create function public.technical_document_library()
returns jsonb language sql security invoker set search_path = '' as $$
  select private.technical_document_library();
$$;

-- The Windows bridge obtains the exact synchronized directory from the server.
-- Only this tenant has a configured Google Drive root.
create function private.technical_document_drive_scope(p_vessel_id bigint, p_category text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  company bigint := private.technical_document_company();
  ship text;
begin
  if private.home_equipment_company(p_vessel_id,'machinery') is distinct from company
    or public.has_company_role(company,array['admin','direction','armement']) is not true
    or not exists(select from public.companies where id = company and code = 'bbtm') then
    raise insufficient_privilege;
  end if;
  select v.name into strict ship from public.vessels v where v.id = p_vessel_id and v.company_id = company;
  if p_category is null or length(p_category) not between 1 and 120
    or p_category ~ '^\s|[.\s]$|[[:cntrl:]<>:"/\\|?*]' or ship ~ '^\s|[.\s]$|[[:cntrl:]<>:"/\\|?*]'
    or p_category ~* '^(con|prn|aux|nul|com[1-9]|lpt[1-9])([.]|$)' then
    raise invalid_parameter_value;
  end if;
  return jsonb_build_object('directory','Plan et documentation technique',
    'folder',ship || '/' || p_category,'root_id','1V5qx2jY4ciATuOb1D6zx87dFOZ9J-roj');
end;
$$;
create function public.technical_document_drive_scope(p_vessel_id bigint, p_category text)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.technical_document_drive_scope(p_vessel_id,p_category);
$$;

-- An upload and a move always create a fresh row. Close the old version only
-- after registration succeeds. Its original and assignment history are retained.
create function private.change_technical_document(
  p_vessel_id bigint, p_plan_key text, p_expected uuid, p_target bigint,
  p_title text, p_category text, p_file jsonb
) returns text language plpgsql security definer set search_path = '' as $$
declare
  company bigint := private.technical_document_company();
  original private.vessel_plan_catalog%rowtype;
  new_key text := 'pl_' || replace(gen_random_uuid()::text,'-','');
  folder text;
  drive_id text := p_file->>'drive_file_id';
  path text := p_file->>'path';
  file_name text := p_file->>'name';
  file_hash text := p_file->>'sha256';
  removed_at_time timestamptz;
begin
  if p_plan_key is null then
    if p_expected is not null or p_file is null or p_target is null or p_target is distinct from p_vessel_id then
      raise invalid_parameter_value;
    end if;
  else
    if private.lock_vessel_plan(p_vessel_id,p_plan_key) is distinct from company then
      raise insufficient_privilege;
    end if;
    select * into strict original from private.vessel_plan_catalog c
      where c.company_id = company and c.vessel_id = p_vessel_id and c.plan_key = p_plan_key;
    if original.edit_token is distinct from p_expected then
      raise exception 'Document déjà modifié.' using errcode = '40001';
    end if;
  end if;
  if p_target is null then
    if p_file is not null or p_title is not null or p_category is not null then
      raise invalid_parameter_value;
    end if;
    new_key := p_plan_key;
  else
    folder := private.technical_document_drive_scope(p_target,p_category)->>'folder';
    if p_file is not null then
      if (length(drive_id) between 10 and 256 and drive_id ~ '^[a-zA-Z0-9_-]+$' and drive_id !~* '^local'
        and file_hash ~ '^[a-f0-9]{64}$' and p_file->>'bytes' ~ '^[1-9][0-9]{0,7}$'
        and file_name ~* '^[^/\\]+[.](pdf|jpe?g|png|webp)$'
        and length(path) <= 500 and left(path,length(folder)+1) = folder || '/'
        and substr(path,length(folder)+2) ~ '^[^/\\[:cntrl:]]+ - [0-9a-f]{12}[.](pdf|jpe?g|png|webp)$'
        and lower(substring(file_name from '[.][^.]+$')) = substring(path from '[.][^.]+$')) is not true then
        raise invalid_parameter_value;
      end if;
      if (p_file->>'bytes')::int > 26214400 then raise invalid_parameter_value; end if;
      perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(drive_id, company));
      if exists (select from private.vessel_plan_catalog c where c.company_id = company and c.drive_file_id = drive_id) then
        raise unique_violation;
      end if;
      insert into private.vessel_plan_catalog(company_id,vessel_id,plan_key,title,category,drive_file_id,
        file_name,size_bytes,drive_initial_path,drive_sha256)
      values(company,p_target,new_key,p_title,p_category,drive_id,file_name,(p_file->>'bytes')::int,path,file_hash);
      if p_plan_key is null then return new_key; end if;
    elsif p_target = p_vessel_id then
      update private.vessel_plan_catalog set title = p_title,category = p_category,edit_token = gen_random_uuid()
        where company_id = company and vessel_id = p_vessel_id and plan_key = p_plan_key;
      return p_plan_key;
    else
      if original.storage_path is not null then raise invalid_parameter_value; end if;
      perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(original.drive_file_id, company));
      if exists (select from private.vessel_plan_catalog c where c.company_id = company and c.vessel_id = p_target
        and c.active and c.drive_file_id = original.drive_file_id) then
        raise unique_violation;
      end if;
      insert into private.vessel_plan_catalog(company_id,vessel_id,plan_key,title,category,drive_file_id,
        file_name,revision,technical_reference,size_bytes,source_url,drive_initial_path,drive_sha256)
      values(company,p_target,new_key,p_title,p_category,original.drive_file_id,original.file_name,original.revision,
        original.technical_reference,original.size_bytes,original.source_url,original.drive_initial_path,original.drive_sha256);
    end if;
  end if;

  if p_target = p_vessel_id then
    insert into private.vessel_plan_assignments(company_id,vessel_id,plan_key,section,element_key,element_name)
      select company_id,vessel_id,new_key,section,element_key,element_name from private.vessel_plan_assignments
      where company_id = company and vessel_id = p_vessel_id and plan_key = p_plan_key and removed_at is null;
  end if;
  removed_at_time := clock_timestamp();
  update private.vessel_plan_assignments set removed_at = removed_at_time, removed_by = auth.uid()
    where company_id = company and vessel_id = p_vessel_id and plan_key = p_plan_key and removed_at is null;
  update private.vessel_plan_catalog set active = false
    where company_id = company and vessel_id = p_vessel_id and plan_key = p_plan_key;
  return new_key;
end;
$$;

create function public.change_technical_document(
  p_vessel_id bigint, p_plan_key text, p_expected uuid, p_target bigint,
  p_title text, p_category text, p_file jsonb
) returns text language sql security invoker set search_path = '' as $$
  select private.change_technical_document(p_vessel_id,p_plan_key,p_expected,p_target,
    p_title,p_category,p_file);
$$;

revoke all on function private.technical_document_library(), public.technical_document_library(),
  private.technical_document_drive_scope(bigint,text), public.technical_document_drive_scope(bigint,text),
  private.change_technical_document(bigint,text,uuid,bigint,text,text,jsonb),
  public.change_technical_document(bigint,text,uuid,bigint,text,text,jsonb) from public, anon, service_role;
grant execute on function private.technical_document_library(), public.technical_document_library(),
  private.technical_document_drive_scope(bigint,text), public.technical_document_drive_scope(bigint,text),
  private.change_technical_document(bigint,text,uuid,bigint,text,text,jsonb),
  public.change_technical_document(bigint,text,uuid,bigint,text,text,jsonb) to authenticated;

notify pgrst, 'reload schema';
