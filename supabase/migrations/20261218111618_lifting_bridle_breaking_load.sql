-- Independent manufacturer's rating for a two-leg junction, never inferred
-- from the axial MBL or SWL. Custom lifting categories may also be shackles.
alter table public.lifting_inventory
  add column bridle_mbl_tonnes numeric,
  add column bridle_mbl_angle_deg numeric,
  add constraint lifting_inventory_valid_bridle_mbl check (
    bridle_mbl_tonnes is null or
    (kind = 'lifting' and bridle_mbl_tonnes > 0 and bridle_mbl_tonnes < 'Infinity'::numeric)
  ),
  add constraint lifting_inventory_valid_bridle_angle check (
    bridle_mbl_angle_deg is null or
    (bridle_mbl_tonnes is not null and bridle_mbl_angle_deg > 0 and bridle_mbl_angle_deg < 180)
  );
comment on column public.lifting_inventory.bridle_mbl_tonnes is
  'Charge de rupture résultante de la manille de jonction pour deux brins selon le fabricant, en tonnes-force.';
comment on column public.lifting_inventory.bridle_mbl_angle_deg is
  'Angle maximal entre les deux brins en degrés pour cette valeur fabricant, facultatif.';

create function private.save_lifting_item(p_vessel_id bigint, p_kind text, p_item jsonb, p_id bigint)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  c bigint := public.current_planning_company_id();
  result_id bigint;
  code text;
  selected_code text := nullif(btrim(p_item->>'accessory_code'), '');
  custom_code text;
  material_label text;
  next_number bigint;
  old public.lifting_inventory%rowtype;
  bridle_load numeric;
  bridle_angle numeric;
begin
  if auth.uid() is null or not coalesce(public.lifting_can_access(c, p_vessel_id), false)
    or (p_id is not null and not coalesce(public.has_any_role(array['admin','direction','armement']), false))
    or not exists (select 1 from public.vessels
      where id = p_vessel_id and company_id = c and active and asset_kind in ('vessel','quay')) then
    raise exception using errcode = '42501', message = 'Accès refusé à cet inventaire.';
  end if;
  if p_id is not null then
    select * into old from public.lifting_inventory where id = p_id and company_id = c and vessel_id = p_vessel_id for update;
    if old.id is null then raise exception 'Matériel introuvable.'; end if;
    if p_item ? 'service_version' and (p_item->>'service_version')::integer is distinct from old.service_version then
      raise exception 'Ce matériel a déjà été remplacé. Rechargez son inventaire.';
    end if;
  end if;

  if selected_code is null and old.accessory_code is not null
    and (p_item->>'material_type' is null or p_item->>'material_type' = old.material_type) then
    selected_code := old.accessory_code;
  end if;
  if selected_code ~ '^CUSTOM_[0-9a-f]{32}$' then
    select name_fr into material_label from public.lifting_category_controls
    where company_id = c and accessory_code = selected_code;
    code := selected_code;
    custom_code := selected_code;
  else
    code := public.lifting_accessory_code(coalesce(selected_code, p_item->>'material_type'));
    material_label := public.lifting_accessory_label(code);
  end if;
  if material_label is null then raise exception 'Choisissez un type d’accessoire de la liste.'; end if;
  if p_kind is null or p_kind not in ('lifting','towing') or (p_kind = 'towing') <> (code = 'TL') then
    raise exception using errcode = '23514', message = 'Les remorques doivent être enregistrées dans le registre Remorques.';
  end if;
  if code = 'TL' and coalesce(p_item->>'towing_type', '') not in ('chain_bridle','textile_line','towing_wire','winch_wire','textile_bridle') then
    raise exception 'Choisissez le type de remorque.';
  end if;
  if p_id is null or old.kind <> p_kind then
    insert into public.lifting_inventory_counters(company_id, vessel_id, kind, last_number) values(c, p_vessel_id, p_kind, 1)
      on conflict(company_id, vessel_id, kind) do update set last_number = public.lifting_inventory_counters.last_number + 1
      returning last_number into next_number;
  end if;
  if p_id is null and nullif(p_item->>'commissioned_on', '')::date > (now() at time zone 'Europe/Paris')::date then
    raise exception 'La mise en service ne peut pas être future.';
  end if;

  -- Old clients omit these keys. Preserve existing ratings on edits. Clearing
  -- the load or moving to the towing register also clears its angle limit.
  bridle_load := case
    when p_item ? 'bridle_mbl_tonnes' then nullif(p_item->>'bridle_mbl_tonnes', '')::numeric
    when p_kind = 'lifting' then old.bridle_mbl_tonnes end;
  bridle_angle := case
    when p_item ? 'bridle_mbl_angle_deg' then nullif(p_item->>'bridle_mbl_angle_deg', '')::numeric
    when bridle_load is not null then old.bridle_mbl_angle_deg end;

  if p_id is null then
    insert into public.lifting_inventory(company_id, vessel_id, kind, reference, material_type, accessory_code,
      towing_type, description, swl_tonnes, mbl_tonnes, bridle_mbl_tonnes, bridle_mbl_angle_deg,
      serial_number, location, notes, commissioned_on, created_by, updated_by)
    values(c, p_vessel_id, p_kind, next_number::text, material_label, custom_code,
      case when code = 'TL' then p_item->>'towing_type' end, btrim(p_item->>'description'),
      nullif(p_item->>'swl_tonnes', '')::numeric, nullif(p_item->>'mbl_tonnes', '')::numeric,
      bridle_load, bridle_angle, coalesce(p_item->>'serial_number', ''), coalesce(p_item->>'location', ''),
      coalesce(p_item->>'notes', ''), coalesce(nullif(p_item->>'commissioned_on', '')::date, (now() at time zone 'Europe/Paris')::date),
      auth.uid(), auth.uid()) returning id into result_id;
  else
    update public.lifting_inventory set kind = p_kind, reference = coalesce(next_number::text, old.reference),
      legacy_reference = case when old.kind <> p_kind and old.legacy_reference = '' then old.reference else old.legacy_reference end,
      material_type = material_label, accessory_code = custom_code,
      towing_type = case when code = 'TL' then p_item->>'towing_type' end, description = btrim(p_item->>'description'),
      swl_tonnes = nullif(p_item->>'swl_tonnes', '')::numeric,
      mbl_tonnes = case when p_item ? 'mbl_tonnes' then nullif(p_item->>'mbl_tonnes', '')::numeric else old.mbl_tonnes end,
      bridle_mbl_tonnes = bridle_load, bridle_mbl_angle_deg = bridle_angle,
      serial_number = coalesce(p_item->>'serial_number', ''),
      location = coalesce(p_item->>'location', ''), notes = coalesce(p_item->>'notes', ''),
      updated_by = auth.uid(), updated_at = clock_timestamp() where id = old.id returning id into result_id;
  end if;
  return result_id;
end;
$$;

create or replace function public.save_lifting_item(p_vessel_id bigint, p_kind text, p_item jsonb, p_id bigint default null)
returns bigint language sql security invoker set search_path = '' as $$
  select private.save_lifting_item(p_vessel_id, p_kind, p_item, p_id);
$$;

-- Keep the certificate checks, replacement history and new ratings atomic.
create function private.replace_lifting_item(
  p_id bigint, p_service_version integer, p_commissioned_on date, p_certificates jsonb,
  p_mbl_tonnes numeric, p_bridle_mbl_tonnes numeric, p_bridle_mbl_angle_deg numeric
) returns void language plpgsql security definer set search_path = '' as $$
declare
  i public.lifting_inventory%rowtype;
  attachment jsonb;
begin
  if auth.uid() is null or not coalesce(public.has_any_role(array['admin','direction','armement']),false) then
    raise exception using errcode = '42501', message = 'Accès refusé au remplacement.';
  end if;
  select * into i from public.lifting_inventory
    where id = p_id and company_id = public.current_planning_company_id() for update;
  if i.id is null or not coalesce(public.lifting_can_access(i.company_id, i.vessel_id), false) or not i.active then
    raise exception using errcode = '42501', message = 'Matériel actif introuvable ou accès refusé.';
  end if;
  if i.service_version is distinct from p_service_version then
    raise exception 'Ce matériel a déjà été remplacé. Rechargez son inventaire.';
  end if;
  if p_commissioned_on is null or p_commissioned_on < i.commissioned_on
    or p_commissioned_on > (now() at time zone 'Europe/Paris')::date then
    raise exception 'Date de mise en service invalide.';
  end if;
  if p_certificates is null or jsonb_typeof(p_certificates) <> 'array' then
    raise exception 'Liste de certificats invalide.';
  end if;
  if jsonb_array_length(p_certificates) = 0 and exists (
    select 1 from public.lifting_item_certificates where item_id = i.id and service_version = i.service_version
  ) then
    raise exception 'Joignez un nouveau certificat pour remplacer les pièces jointes existantes.';
  end if;
  update public.lifting_inventory set commissioned_on = p_commissioned_on, replaced_on = p_commissioned_on,
    last_control_on = null, service_version = service_version + 1, mbl_tonnes = p_mbl_tonnes,
    bridle_mbl_tonnes = p_bridle_mbl_tonnes, bridle_mbl_angle_deg = p_bridle_mbl_angle_deg,
    replacement_history = replacement_history || jsonb_build_array(jsonb_build_object(
      'replaced_at', clock_timestamp(), 'replaced_by', auth.uid(), 'previous_commissioned_on', i.commissioned_on,
      'previous_mbl_tonnes', i.mbl_tonnes, 'previous_bridle_mbl_tonnes', i.bridle_mbl_tonnes,
      'previous_bridle_mbl_angle_deg', i.bridle_mbl_angle_deg, 'previous_last_control_on', i.last_control_on,
      'previous_service_version', i.service_version, 'new_commissioned_on', p_commissioned_on)),
    updated_at = clock_timestamp(), updated_by = auth.uid() where id = i.id;
  for attachment in select value from jsonb_array_elements(p_certificates) loop
    perform public.add_lifting_item_certificate(i.id, attachment->>'storage_path', attachment->>'file_name',
      attachment->>'mime_type', (attachment->>'file_size')::bigint);
  end loop;
end;
$$;

create function public.replace_lifting_item(
  p_id bigint, p_service_version integer, p_commissioned_on date, p_certificates jsonb,
  p_mbl_tonnes numeric, p_bridle_mbl_tonnes numeric, p_bridle_mbl_angle_deg numeric
) returns void language sql security invoker set search_path = '' as $$
  select private.replace_lifting_item(p_id, p_service_version, p_commissioned_on, p_certificates,
    p_mbl_tonnes, p_bridle_mbl_tonnes, p_bridle_mbl_angle_deg);
$$;

-- The four-argument RPC delegates to this one. Neither legacy signature
-- supplies a two-leg rating for the new physical item.
create or replace function public.replace_lifting_item(
  p_id bigint, p_service_version integer, p_commissioned_on date, p_certificates jsonb, p_mbl_tonnes numeric
) returns void language sql security invoker set search_path = '' as $$
  select private.replace_lifting_item(p_id, p_service_version, p_commissioned_on, p_certificates,
    p_mbl_tonnes, null, null);
$$;

revoke all on function private.save_lifting_item(bigint,text,jsonb,bigint),
  private.replace_lifting_item(bigint,integer,date,jsonb,numeric,numeric,numeric),
  public.replace_lifting_item(bigint,integer,date,jsonb,numeric,numeric,numeric)
  from public, anon, service_role;
grant execute on function private.save_lifting_item(bigint,text,jsonb,bigint),
  private.replace_lifting_item(bigint,integer,date,jsonb,numeric,numeric,numeric),
  public.replace_lifting_item(bigint,integer,date,jsonb,numeric,numeric,numeric)
  to authenticated;

notify pgrst, 'reload schema';
