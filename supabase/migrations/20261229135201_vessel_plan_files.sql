-- Files added from the vessel workspace are separate from both the imported
-- Drive library and the fleet certificate files. Keep the existing plan IDs,
-- link history, access checks and schematic workflow for either source.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('vessel-plan-files', 'vessel-plan-files', false, 26214400,
  array['application/pdf','image/jpeg','image/png','image/webp']);

create function private.vessel_plan_file_vessel(p_path text)
returns bigint language sql immutable strict security invoker set search_path = '' as $$
  select case when p_path ~ '^[1-9][0-9]{0,17}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.](pdf|jpe?g|png|webp)$'
    then split_part(p_path,'/',1)::bigint end;
$$;
revoke all on function private.vessel_plan_file_vessel(text) from public, anon, authenticated, service_role;

alter table private.vessel_plan_catalog
  alter column drive_file_id drop not null,
  add column storage_object_id uuid unique references storage.objects(id) on delete restrict,
  add column storage_path text unique,
  add constraint vessel_plan_single_source check (
    (drive_file_id is not null and storage_object_id is null and storage_path is null)
    or (drive_file_id is null and source_url is null and storage_object_id is not null
      and private.vessel_plan_file_vessel(storage_path) is not distinct from vessel_id)
  );

-- Enforce the workspace's actual company, module and current assignment scope.
-- SELECT for a pending file is only needed by Storage's batch removal operation.
-- The document gateway also evaluates Storage policies on virtual rows with
-- only bucket_id, name and owner_id. Resolve the real object ID here.
create function private.vessel_plan_file_allowed(p_path text, p_owner text, p_action text)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  vessel bigint := private.vessel_plan_file_vessel(p_path);
  company bigint;
begin
  if auth.uid() is null or vessel is null then return false; end if;
  company := private.home_equipment_company(vessel,'machinery');
  if p_action = 'read' then
    if exists(select 1 from private.vessel_plan_catalog c
        join storage.objects o on o.id = c.storage_object_id
        where o.bucket_id = 'vessel-plan-files' and o.name = p_path and c.storage_path = p_path
          and to_jsonb(o)->>'archived_at' is null
          and c.vessel_id = vessel and c.company_id = company and c.active) then
      return true;
    end if;
    if storage.allow_only_operation('storage.object.delete_many') is not true then return false; end if;
  end if;
  if p_owner is distinct from auth.uid()::text
      or public.has_company_role(company,array['admin','direction','armement']) is not true then
    return false;
  end if;
  if p_action = 'delete' then
    -- Lock in the same order as add_vessel_plan so a late cleanup cannot
    -- remove a file whose registration just succeeded.
    perform 1 from storage.objects o where o.bucket_id = 'vessel-plan-files'
      and o.name = p_path and o.owner_id = p_owner for update;
    if not found then return false; end if;
  end if;
  return p_action in ('read','insert','delete')
    and not exists(select 1 from private.vessel_plan_catalog c where c.storage_path = p_path);
exception when insufficient_privilege then
  return false;
end;
$$;
revoke all on function private.vessel_plan_file_allowed(text,text,text) from public, anon, service_role;
grant execute on function private.vessel_plan_file_allowed(text,text,text) to authenticated;

-- Restrictive guards isolate this bucket even from policies for other modules.
create policy vessel_plan_files_access on storage.objects for all to authenticated
  using (bucket_id = 'vessel-plan-files') with check (bucket_id = 'vessel-plan-files');
create policy vessel_plan_files_anon on storage.objects as restrictive for all to anon
  using (bucket_id <> 'vessel-plan-files') with check (bucket_id <> 'vessel-plan-files');
create policy vessel_plan_files_insert on storage.objects as restrictive for insert to authenticated
  with check (bucket_id <> 'vessel-plan-files' or private.vessel_plan_file_allowed(name,owner_id,'insert'));
create policy vessel_plan_files_read on storage.objects as restrictive for select to authenticated
  using (bucket_id <> 'vessel-plan-files' or private.vessel_plan_file_allowed(name,owner_id,'read'));
create policy vessel_plan_files_delete on storage.objects as restrictive for delete to authenticated
  using (bucket_id <> 'vessel-plan-files' or private.vessel_plan_file_allowed(name,owner_id,'delete'));
create policy vessel_plan_files_no_replace on storage.objects as restrictive for update to authenticated
  using (bucket_id <> 'vessel-plan-files') with check (bucket_id <> 'vessel-plan-files');

create function private.add_vessel_plan(
  p_vessel_id bigint, p_storage_path text, p_file_name text, p_title text, p_category text
) returns text language plpgsql security definer set search_path = '' as $$
declare
  company bigint := private.home_equipment_company(p_vessel_id,'machinery');
  extension text := split_part(p_storage_path,'.',2);
  file_id uuid;
  file_meta jsonb;
  key text;
begin
  if auth.uid() is null or public.has_company_role(company,array['admin','direction','armement']) is not true then
    raise exception 'Ajout de plans non autorisé.' using errcode = '42501';
  end if;
  if private.vessel_plan_file_vessel(p_storage_path) is distinct from p_vessel_id
      or p_file_name is null or p_file_name ~ '/' or strpos(p_file_name,chr(92)) <> 0
      or length(p_file_name) <= length(extension) + 1
      or lower(right(p_file_name,length(extension) + 1)) <> '.' || extension then
    raise exception 'Nom ou chemin du fichier incorrect.' using errcode = '22023';
  end if;

  -- Resolve the immutable object and its server metadata, never a caller-
  -- supplied object ID, size, MIME type or tenant. Serialize retries by ID.
  select o.id, o.metadata into file_id, file_meta
    from storage.objects o where o.bucket_id = 'vessel-plan-files'
      and o.name = p_storage_path and o.owner_id = auth.uid()::text
      and to_jsonb(o)->>'archived_at' is null for update;
  if not found or (file_meta->>'size' ~ '^[1-9][0-9]{0,7}$') is not true
      or file_meta->>'mimetype' is distinct from (case extension
        when 'pdf' then 'application/pdf' when 'png' then 'image/png'
        when 'webp' then 'image/webp' else 'image/jpeg' end) then
    raise exception 'Fichier du plan indisponible ou format incorrect.' using errcode = '22023';
  end if;
  if (file_meta->>'size')::integer > 26214400 then
    raise exception 'Le fichier dépasse la limite de 25 Mo.' using errcode = '22023';
  end if;

  select c.plan_key into key from private.vessel_plan_catalog c
    where c.company_id = company and c.vessel_id = p_vessel_id and c.active
      and c.storage_path = p_storage_path and c.storage_object_id = file_id;
  if found then return key; end if;

  key := 'pl_' || replace(file_id::text,'-','');
  insert into private.vessel_plan_catalog(company_id,vessel_id,plan_key,storage_object_id,storage_path,
    file_name,title,category,size_bytes)
    values(company,p_vessel_id,key,file_id,p_storage_path,p_file_name,p_title,p_category,(file_meta->>'size')::integer);
  return key;
exception when check_violation or not_null_violation or unique_violation then
  raise exception 'Nom, catégorie ou fichier du plan incorrect.' using errcode = '22023';
end;
$$;

create function public.add_vessel_plan(
  p_vessel_id bigint, p_storage_path text, p_file_name text, p_title text, p_category text
) returns text language sql security invoker set search_path = '' as $$
  select private.add_vessel_plan(p_vessel_id,p_storage_path,p_file_name,p_title,p_category);
$$;
revoke all on function private.add_vessel_plan(bigint,text,text,text,text),
  public.add_vessel_plan(bigint,text,text,text,text) from public, anon, service_role;
grant execute on function private.add_vessel_plan(bigint,text,text,text,text),
  public.add_vessel_plan(bigint,text,text,text,text) to authenticated;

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
        'drive_file_id',p.drive_file_id,'source_url',case when manager then p.source_url end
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

notify pgrst, 'reload schema';
