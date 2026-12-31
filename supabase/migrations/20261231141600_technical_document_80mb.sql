create or replace function private.change_technical_document(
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
      if (p_file->>'bytes')::int > 83886080 then raise invalid_parameter_value; end if;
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

notify pgrst, 'reload schema';
