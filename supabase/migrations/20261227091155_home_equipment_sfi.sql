-- Only manual overrides are persisted. The application resolves the default
-- classification from its catalogue when no row exists for the equipment key.
create table private.home_equipment_sfi (
  company_id bigint not null,
  vessel_id bigint not null,
  equipment text not null check (length(equipment) between 1 and 180
    and equipment ~ '[^[:space:]]' and equipment !~ '[[:cntrl:]]'),
  code text not null check (code ~ '^([0-9]{2}|[0-9]{3}([.][0-9]{3}){0,2})$'),
  updated_at timestamptz not null default now(),
  updated_by uuid not null,
  primary key (company_id,vessel_id,equipment),
  foreign key (vessel_id,company_id) references public.vessels(id,company_id) on delete cascade
);
alter table private.home_equipment_sfi enable row level security;
revoke all on private.home_equipment_sfi from public, anon, authenticated, service_role;

create or replace function private.home_vessel_equipment(p_vessel_id bigint, p_section text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  company bigint := private.home_equipment_company(p_vessel_id,p_section);
  lines jsonb;
begin
  if p_section = 'winch' then
    select jsonb_agg(jsonb_build_object('id',i.id,'reference',i.reference,'description',i.description,
      'service_version',i.service_version,'assignment_version',i.assignment_version,
      'inspection_due_on',i.inspection_due_on,'winch',w.winch) order by i.reference)
    into lines from public.lifting_inventory i
    left join private.home_winch_positions w on w.item_id = i.id and w.vessel_id = i.vessel_id and w.company_id = i.company_id
    where i.company_id = company and i.vessel_id = p_vessel_id and i.active and i.kind = 'towing';
  end if;
  return jsonb_build_object(
    'engine',case when p_section = 'machinery' then (select main_engine from public.vessels where id = p_vessel_id) end,
    'gensets',case when p_section = 'machinery' then (select gensets from public.vessels where id = p_vessel_id) end,
    'gear',coalesce((select jsonb_agg(entry - 'manualPath' order by idx)
      from private.vessel_gear g, jsonb_array_elements(g.form->'entries') with ordinality as e(entry,idx)
      where g.vessel_id = p_vessel_id and g.company_id = company and (entry->>'kind' = 'winch') = (p_section = 'winch')), '[]'),
    'documents',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'equipment',d.equipment,
      'category',d.category,'name',d.name) order by d.created_at desc)
      from private.home_equipment_files d where d.vessel_id = p_vessel_id and d.company_id = company and d.section = p_section),'[]'),
    'lines',coalesce(lines,'[]'),
    'canAssign',p_section = 'winch' and private.lifting_can_manage_items(p_vessel_id)
  ) || case when p_section = 'machinery' then jsonb_build_object(
    'sfi',coalesce((select jsonb_agg(jsonb_build_object('equipment',s.equipment,'code',s.code) order by s.equipment)
      from private.home_equipment_sfi s where s.company_id = company and s.vessel_id = p_vessel_id),'[]'::jsonb)
  ) else '{}'::jsonb end;
end;
$$;

create function private.home_set_equipment_sfi(p_vessel_id bigint, p_equipment text, p_code text, p_expected_code text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  company bigint := private.home_equipment_company(p_vessel_id,'machinery');
  code_format constant text := '^([0-9]{2}|[0-9]{3}([.][0-9]{3}){0,2})$';
begin
  if p_equipment is null or length(p_equipment) not between 1 and 180
    or p_equipment !~ '[^[:space:]]' or p_equipment ~ '[[:cntrl:]]'
    or (p_code is not null and p_code !~ code_format)
    or (p_expected_code is not null and p_expected_code !~ code_format) then
    raise exception 'Équipement ou code SFI incorrect.' using errcode = '22023';
  end if;

  -- Compare and write in the same statement, including concurrent first saves.
  -- A null expected code means the user saw the automatic classification.
  if p_code is null and p_expected_code is null then
    perform 1 where not exists (select 1 from private.home_equipment_sfi
      where company_id = company and vessel_id = p_vessel_id and equipment = p_equipment);
  elsif p_expected_code is null then
    insert into private.home_equipment_sfi(company_id,vessel_id,equipment,code,updated_by)
      values (company,p_vessel_id,p_equipment,p_code,auth.uid())
      on conflict (company_id,vessel_id,equipment) do nothing;
  elsif p_code is null then
    delete from private.home_equipment_sfi
      where company_id = company and vessel_id = p_vessel_id and equipment = p_equipment and code = p_expected_code;
  else
    update private.home_equipment_sfi set code = p_code, updated_at = now(), updated_by = auth.uid()
      where company_id = company and vessel_id = p_vessel_id and equipment = p_equipment and code = p_expected_code;
  end if;
  if not found then
    raise exception 'Le code SFI a changé. Rechargez les équipements.' using errcode = '40001';
  end if;
  return true;
end;
$$;

create function public.home_set_equipment_sfi(p_vessel_id bigint, p_equipment text, p_code text, p_expected_code text)
returns boolean language sql security invoker set search_path = '' as $$
  select private.home_set_equipment_sfi(p_vessel_id,p_equipment,p_code,p_expected_code);
$$;
revoke all on function private.home_set_equipment_sfi(bigint,text,text,text),
  public.home_set_equipment_sfi(bigint,text,text,text) from public, anon, service_role;
grant execute on function private.home_set_equipment_sfi(bigint,text,text,text),
  public.home_set_equipment_sfi(bigint,text,text,text) to authenticated;
notify pgrst, 'reload schema';
