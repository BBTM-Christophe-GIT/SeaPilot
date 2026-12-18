-- Store the inputs rather than copying a calculated MBL into the manufacturer's
-- field. Old rows keep their explicit values and acquire the suggested factor.
alter table public.lifting_inventory
  add column length_m numeric
    constraint lifting_inventory_length_valid check (length_m > 0 and length_m <= 100000),
  add column mbl_factor numeric not null default 5
    constraint lifting_inventory_factor_valid check (mbl_factor >= 1 and mbl_factor < 'Infinity'::numeric);

comment on column public.lifting_inventory.length_m is 'Longueur du matériel en mètres si connue.';
comment on column public.lifting_inventory.mbl_factor is
  'Coefficient sans unité pour estimer la rupture à partir de la CMU si mbl_tonnes est vide.';

-- Item operations only. The existing read window (one month either side),
-- Planning visibility and inspection duties do not grant captain writes.
create function private.lifting_can_manage_items(p_vessel_id bigint)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1
    from public.profiles profile
    join auth.users account on account.id = profile.id and account.deleted_at is null
      and (account.banned_until is null or account.banned_until <= current_timestamp)
      and not coalesce(account.is_anonymous, false)
    join public.companies company on company.id = profile.active_company_id and company.active
    join public.company_memberships member on member.company_id = company.id and member.user_id = profile.id and member.active
    join public.vessels vessel on vessel.company_id = company.id and vessel.id = p_vessel_id
      and vessel.asset_kind in ('vessel', 'quay')
    where profile.id = auth.uid() and (
      (public.has_company_role(company.id, array['admin', 'direction', 'armement'])
        and public.lifting_can_access(company.id, vessel.id))
      or (vessel.active and vessel.asset_kind = 'vessel'
        and public.has_company_role(company.id, array['capitaine'])
        and exists (
          select 1 from public.people person
          join public.planning_assignments assignment on assignment.company_id = person.company_id
            and assignment.vessel_id = vessel.id and assignment.confirmation_status = 'confirmed'
            and person.id in (assignment.crew_person_id, assignment.captain_person_id)
          where person.company_id = company.id and person.user_id = profile.id and person.active
            and current_timestamp >= coalesce(assignment.starts_at, assignment.starts_on::timestamp at time zone 'Europe/Paris')
            and current_timestamp < coalesce(assignment.ends_at, (assignment.ends_on + 1)::timestamp at time zone 'Europe/Paris')
        ))
    )
  );
$$;

create function public.lifting_can_manage_items(p_vessel_id bigint)
returns boolean language sql stable security invoker set search_path = '' as $$
  select private.lifting_can_manage_items(p_vessel_id);
$$;

-- An assigned captain can send a physical item to another active vessel of
-- the same company without gaining access to that vessel or its inventory.
create function private.lifting_transfer_destinations(p_source_vessel_id bigint)
returns table(id bigint, company_id bigint, name text, acronym text, length_overall text, asset_kind text)
language sql stable security definer set search_path = '' as $$
  select vessel.id, vessel.company_id, vessel.name, vessel.acronym, vessel.length_overall, vessel.asset_kind
  from public.vessels vessel
  where auth.uid() is not null and private.lifting_can_manage_items(p_source_vessel_id)
    and vessel.company_id = public.current_planning_company_id()
    and vessel.active and vessel.asset_kind = 'vessel' and vessel.id <> p_source_vessel_id;
$$;

create function public.lifting_transfer_destinations(p_source_vessel_id bigint)
returns table(id bigint, company_id bigint, name text, acronym text, length_overall text, asset_kind text)
language sql stable security invoker set search_path = '' as $$
  select * from private.lifting_transfer_destinations(p_source_vessel_id);
$$;

-- Preserve the existing upload scope for certificates of the current service.
-- The next service may only be staged by users who can replace this item.
create function private.lifting_certificate_path_upload(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(auth.uid() is not null
    and p_path ~ '^[0-9]+/[0-9]+/[0-9]+/[1-9][0-9]*/[0-9a-f-]+[.](pdf|jpg|png)$'
    and exists (
      select 1 from public.lifting_inventory item
      where item.company_id::text = split_part(p_path, '/', 1) and item.vessel_id::text = split_part(p_path, '/', 2)
        and item.id::text = split_part(p_path, '/', 3) and (
          (split_part(p_path, '/', 4) = item.service_version::text and public.lifting_can_access(item.company_id, item.vessel_id))
          or (split_part(p_path, '/', 4) = (item.service_version + 1)::text and item.active
            and private.lifting_can_manage_items(item.vessel_id))
        )
    ), false);
$$;

create or replace function public.lifting_certificate_path_upload(p_path text)
returns boolean language sql stable security invoker set search_path = '' as $$
  select private.lifting_certificate_path_upload(p_path);
$$;

create function private.set_lifting_item_active(p_id bigint, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or (p_active and not coalesce(public.has_company_role(
    public.current_planning_company_id(), array['admin','direction','armement']), false)) then
    raise exception using errcode = '42501', message = 'Accès refusé.';
  end if;
  if p_active is null then
    raise exception using errcode = '22004', message = 'Le statut du matériel est obligatoire.';
  end if;
  update public.lifting_inventory set active = p_active, updated_at = clock_timestamp(), updated_by = auth.uid()
    where id = p_id and company_id = public.current_planning_company_id() and private.lifting_can_manage_items(vessel_id);
  if not found then
    raise exception using errcode = '42501', message = 'Matériel introuvable ou accès refusé.';
  end if;
end;
$$;

create or replace function public.set_lifting_item_active(p_id bigint, p_active boolean)
returns void language sql security invoker set search_path = '' as $$
  select private.set_lifting_item_active(p_id, p_active);
$$;

create or replace function private.save_lifting_item(p_vessel_id bigint, p_kind text, p_item jsonb, p_id bigint)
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
  new_length numeric;
  new_factor numeric;
  bridle_load numeric;
  bridle_angle numeric;
begin
  if auth.uid() is null or (p_id is null and not coalesce(public.lifting_can_access(c, p_vessel_id), false))
    or (p_id is not null and not private.lifting_can_manage_items(p_vessel_id))
    or not exists (select 1 from public.vessels
      where id = p_vessel_id and company_id = c and active and asset_kind in ('vessel','quay')) then
    raise exception using errcode = '42501', message = 'Accès refusé à cet inventaire.';
  end if;
  if p_id is not null then
    select * into old from public.lifting_inventory where id = p_id and company_id = c and vessel_id = p_vessel_id for update;
    if old.id is null then raise exception 'Matériel introuvable.'; end if;
    if not old.active and not coalesce(public.has_company_role(c, array['admin','direction','armement']), false) then
      raise exception using errcode = '42501', message = 'Matériel retiré du service.';
    end if;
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
  new_length := case
    when p_item ? 'length_m' then nullif(p_item->>'length_m', '')::numeric
    else old.length_m end;
  new_factor := case
    when p_item ? 'mbl_factor' then coalesce(nullif(p_item->>'mbl_factor', '')::numeric, 5)
    else coalesce(old.mbl_factor, 5) end;
  bridle_load := case
    when p_item ? 'bridle_mbl_tonnes' then nullif(p_item->>'bridle_mbl_tonnes', '')::numeric
    when p_kind = 'lifting' then old.bridle_mbl_tonnes end;
  bridle_angle := case
    when p_item ? 'bridle_mbl_angle_deg' then nullif(p_item->>'bridle_mbl_angle_deg', '')::numeric
    when bridle_load is not null then old.bridle_mbl_angle_deg end;

  if p_id is null then
    insert into public.lifting_inventory(company_id, vessel_id, kind, reference, material_type, accessory_code,
      towing_type, description, swl_tonnes, mbl_tonnes, length_m, mbl_factor, bridle_mbl_tonnes, bridle_mbl_angle_deg,
      serial_number, location, notes, commissioned_on, created_by, updated_by)
    values(c, p_vessel_id, p_kind, next_number::text, material_label, custom_code,
      case when code = 'TL' then p_item->>'towing_type' end, btrim(p_item->>'description'),
      nullif(p_item->>'swl_tonnes', '')::numeric, nullif(p_item->>'mbl_tonnes', '')::numeric,
      new_length, new_factor, bridle_load, bridle_angle,
      coalesce(p_item->>'serial_number', ''), coalesce(p_item->>'location', ''),
      coalesce(p_item->>'notes', ''), coalesce(nullif(p_item->>'commissioned_on', '')::date, (now() at time zone 'Europe/Paris')::date),
      auth.uid(), auth.uid()) returning id into result_id;
  else
    update public.lifting_inventory set kind = p_kind, reference = coalesce(next_number::text, old.reference),
      legacy_reference = case when old.kind <> p_kind and old.legacy_reference = '' then old.reference else old.legacy_reference end,
      material_type = material_label, accessory_code = custom_code,
      towing_type = case when code = 'TL' then p_item->>'towing_type' end, description = btrim(p_item->>'description'),
      swl_tonnes = nullif(p_item->>'swl_tonnes', '')::numeric,
      mbl_tonnes = case when p_item ? 'mbl_tonnes' then nullif(p_item->>'mbl_tonnes', '')::numeric else old.mbl_tonnes end,
      length_m = new_length, mbl_factor = new_factor,
      bridle_mbl_tonnes = bridle_load, bridle_mbl_angle_deg = bridle_angle,
      serial_number = coalesce(p_item->>'serial_number', ''),
      location = coalesce(p_item->>'location', ''), notes = coalesce(p_item->>'notes', ''),
      updated_by = auth.uid(), updated_at = clock_timestamp() where id = old.id returning id into result_id;
  end if;
  return result_id;
end;
$$;

-- Keep the certificate checks, replacement history and new ratings atomic.
create function private.replace_lifting_item(
  p_id bigint, p_service_version integer, p_commissioned_on date, p_certificates jsonb,
  p_mbl_tonnes numeric, p_bridle_mbl_tonnes numeric, p_bridle_mbl_angle_deg numeric,
  p_length_m numeric, p_mbl_factor numeric
) returns void language plpgsql security definer set search_path = '' as $$
declare
  i public.lifting_inventory%rowtype;
  attachment jsonb;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Accès refusé au remplacement.';
  end if;
  select * into i from public.lifting_inventory
    where id = p_id and company_id = public.current_planning_company_id()
      and private.lifting_can_manage_items(vessel_id) for update;
  if i.id is null or not i.active then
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
    length_m = p_length_m, mbl_factor = coalesce(p_mbl_factor, 5),
    bridle_mbl_tonnes = p_bridle_mbl_tonnes, bridle_mbl_angle_deg = p_bridle_mbl_angle_deg,
    replacement_history = replacement_history || jsonb_build_array(jsonb_build_object(
      'replaced_at', clock_timestamp(), 'replaced_by', auth.uid(), 'previous_commissioned_on', i.commissioned_on,
      'previous_length_m', i.length_m, 'previous_mbl_factor', i.mbl_factor,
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
  p_mbl_tonnes numeric, p_bridle_mbl_tonnes numeric, p_bridle_mbl_angle_deg numeric,
  p_length_m numeric, p_mbl_factor numeric
) returns void language sql security invoker set search_path = '' as $$
  select private.replace_lifting_item(p_id, p_service_version, p_commissioned_on, p_certificates,
    p_mbl_tonnes, p_bridle_mbl_tonnes, p_bridle_mbl_angle_deg, p_length_m, p_mbl_factor);
$$;

-- The four-, five- and seven-argument clients all pass through this function.
-- Old signatures never carry the previous physical item's data into a replacement.
create or replace function private.replace_lifting_item(
  p_id bigint, p_service_version integer, p_commissioned_on date, p_certificates jsonb,
  p_mbl_tonnes numeric, p_bridle_mbl_tonnes numeric, p_bridle_mbl_angle_deg numeric
) returns void language sql security invoker set search_path = '' as $$
  select private.replace_lifting_item(p_id, p_service_version, p_commissioned_on, p_certificates,
    p_mbl_tonnes, p_bridle_mbl_tonnes, p_bridle_mbl_angle_deg, null, 5);
$$;

create or replace function private.transfer_lifting_item(
  p_id bigint, p_source_vessel_id bigint, p_target_vessel_id bigint, p_updated_at timestamptz
) returns bigint language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  company bigint := public.current_planning_company_id();
  item public.lifting_inventory%rowtype;
begin
  if actor is null then raise exception using errcode = '42501', message = 'Accès refusé.'; end if;
  if p_id is null or p_id <= 0 or p_source_vessel_id is null or p_source_vessel_id <= 0
    or p_target_vessel_id is null or p_target_vessel_id <= 0 or p_updated_at is null
    or p_source_vessel_id = p_target_vessel_id then
    raise exception using errcode = '22023', message = 'Choisissez un autre navire de destination et rechargez le matériel avant de confirmer.';
  end if;

  select * into item from public.lifting_inventory
    where id = p_id and company_id = company and private.lifting_can_manage_items(vessel_id) for update;
  if item.id is null then
    raise exception using errcode = '42501', message = 'Matériel introuvable ou accès refusé.';
  end if;
  if item.vessel_id is distinct from p_source_vessel_id or item.updated_at is distinct from p_updated_at then
    raise exception using errcode = '40001', message = 'Ce matériel a été modifié ou transféré. Rechargez son inventaire avant de confirmer.';
  end if;
  if not item.active then raise exception using errcode = '22023', message = 'Restaurez ce matériel retiré avant de le transférer.'; end if;

  -- Stable lock order also prevents a destination being deactivated during the move.
  perform vessel.id from public.vessels vessel where vessel.company_id = company
    and vessel.id in (p_source_vessel_id, p_target_vessel_id) order by vessel.id for share;
  if not exists(select 1 from private.lifting_transfer_destinations(p_source_vessel_id) where id = p_target_vessel_id) then
    raise exception using errcode = '42501', message = 'Choisissez un navire actif et accessible de la même société.';
  end if;

  -- Reserve an incoming numeric reference against concurrent/later automatic creation.
  if item.reference ~ '^[0-9]+$' then
    if item.reference::numeric <= 9223372036854775806 then
      insert into public.lifting_inventory_counters(company_id, vessel_id, kind, last_number)
        values(company, p_target_vessel_id, item.kind, item.reference::bigint)
        on conflict(company_id, vessel_id, kind) do update
          set last_number = greatest(public.lifting_inventory_counters.last_number, excluded.last_number);
    end if;
  end if;
  if exists(select 1 from public.lifting_inventory where company_id = company and vessel_id = p_target_vessel_id
    and kind = item.kind and reference = item.reference) then
    raise exception using errcode = '23505', message = 'Cette référence existe déjà dans le registre du navire de destination. Faites corriger les références avant le transfert.';
  end if;
  begin
    update public.lifting_inventory set vessel_id = p_target_vessel_id, assignment_version = assignment_version + 1,
      updated_at = clock_timestamp(), updated_by = actor where id = item.id;
  exception when unique_violation then
    raise exception using errcode = '23505', message = 'Cette référence existe déjà dans le registre du navire de destination. Faites corriger les références avant le transfert.';
  end;
  return item.id;
end $$;

revoke all on function private.lifting_can_manage_items(bigint),
  public.lifting_can_manage_items(bigint),
  private.lifting_transfer_destinations(bigint),
  public.lifting_transfer_destinations(bigint),
  private.lifting_certificate_path_upload(text),
  private.set_lifting_item_active(bigint, boolean),
  private.replace_lifting_item(bigint, integer, date, jsonb, numeric, numeric, numeric, numeric, numeric),
  public.replace_lifting_item(bigint, integer, date, jsonb, numeric, numeric, numeric, numeric, numeric)
  from public, anon, service_role;
grant execute on function private.lifting_can_manage_items(bigint),
  public.lifting_can_manage_items(bigint),
  private.lifting_transfer_destinations(bigint),
  public.lifting_transfer_destinations(bigint),
  private.lifting_certificate_path_upload(text),
  private.set_lifting_item_active(bigint, boolean),
  private.replace_lifting_item(bigint, integer, date, jsonb, numeric, numeric, numeric, numeric, numeric),
  public.replace_lifting_item(bigint, integer, date, jsonb, numeric, numeric, numeric, numeric, numeric)
  to authenticated;

notify pgrst, 'reload schema';
