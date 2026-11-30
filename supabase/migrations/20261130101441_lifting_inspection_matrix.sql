-- A company may supply a checklist override or add a stable category to the lifting register.
alter table public.lifting_category_controls
  drop constraint lifting_category_controls_accessory_code_check,
  add column name_fr text,
  add column name_en text,
  add column updated_at timestamptz;
update public.lifting_category_controls set updated_at = created_at;
alter table public.lifting_category_controls
  alter column updated_at set default now(),
  alter column updated_at set not null,
  add constraint lifting_category_controls_category_check check (
    (accessory_code in ('SH', 'HK', 'SL', 'CH', 'WI', 'RO', 'PU', 'HC', 'AN', 'PN', 'GP')
      and name_fr is null and name_en is null)
    or (accessory_code ~ '^CUSTOM_[0-9a-f]{32}$' and name_fr is not null
      and char_length(name_fr) between 1 and 100
      and (name_en is null or char_length(name_en) between 1 and 100))
  );
create unique index lifting_category_controls_name_idx
  on public.lifting_category_controls (company_id, lower(name_fr)) where name_fr is not null;

alter table public.lifting_inventory
  add column accessory_code text,
  add constraint lifting_inventory_custom_category_check check (accessory_code is null
    or (kind = 'lifting' and accessory_code ~ '^CUSTOM_[0-9a-f]{32}$')),
  add constraint lifting_inventory_custom_category_fk foreign key (company_id, accessory_code)
    references public.lifting_category_controls (company_id, accessory_code);
create index lifting_inventory_custom_category_idx on public.lifting_inventory (company_id, accessory_code)
  where accessory_code is not null;

create or replace function public.lifting_control_codes(p_item jsonb) returns text[]
language sql immutable set search_path = '' as $$
  select case
    when (category.code in ('SH', 'HK', 'SL', 'CH', 'WI', 'RO', 'PU', 'HC', 'AN', 'PN', 'GP')
      or category.code ~ '^CUSTOM_[0-9a-f]{32}$')
      and jsonb_typeof(p_item->'control_points') = 'array' then array(
        select point->>'code'
        from jsonb_array_elements(p_item->'control_points') with ordinality as p(point, position)
        where point->>'code' in ('EG', 'ID', 'V1', 'V2', 'V3', 'V4', 'V5')
        order by position
      )
    else case category.code
      when 'AN' then array['EG','ID'] when 'PN' then array['EG','ID','V1','V2','V3']
      when 'SH' then array['EG','ID','V1'] when 'HK' then array['EG','ID','V1']
      when 'SL' then array['EG','ID','V1','V2','V3','V4','V5']
      when 'CH' then array['EG','ID','V1','V2'] when 'WI' then array['EG','ID','V1','V2']
      when 'PU' then array['EG','ID','V1','V2'] when 'HC' then array['EG','ID','V1','V2','V3','V4']
      when 'TL' then case p_item->>'towing_type'
        when 'chain_bridle' then array['EG','NID','V1','V2']
        when 'textile_line' then array['EG','NID'] when 'towing_wire' then array['EG','NID']
        when 'winch_wire' then array['EG','NID']
        when 'textile_bridle' then array['EG','NID','V1','V2','V3','V4','V5'] else array[]::text[] end
      else array[]::text[] end
    end
  from (select coalesce(p_item->>'accessory_code', public.lifting_accessory_code(p_item->>'material_type')) as code) category;
$$;

create or replace function public.lifting_default_checks(p_item jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_object_agg(code, case
    when not code = any(public.lifting_control_codes(p_item)) then 'na'
    when jsonb_typeof(p_item->'control_points') = 'array'
      and public.lifting_accessory_code(p_item->>'material_type') is distinct from 'TL' then 'pending'
    else 'ok' end)
  from unnest(array['EG', 'ID', 'NID', 'V1', 'V2', 'V3', 'V4', 'V5']) code;
$$;

create or replace function private.capture_lifting_category_controls() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  scope_company_id bigint;
  register_kind text;
  category text := coalesce(new.item_snapshot->>'accessory_code',
    public.lifting_accessory_code(new.item_snapshot->>'material_type'));
  configured public.lifting_category_controls%rowtype;
begin
  if new.checklist_version <> 2 or new.condition <> 'pending' or category is null or category = 'TL' then
    return new;
  end if;

  select company_id, kind into scope_company_id, register_kind
  from public.lifting_inspections where id = new.inspection_id;
  if register_kind is distinct from 'lifting' then
    return new;
  end if;
  -- One key per company avoids opposite lock order when a report contains multiple categories.
  perform pg_advisory_xact_lock(hashtextextended('lifting-matrix:' || scope_company_id, 0));
  select * into configured from public.lifting_category_controls
  where company_id = scope_company_id and accessory_code = category;

  if configured.accessory_code is not null then
    new.item_snapshot := new.item_snapshot || jsonb_build_object('control_points', configured.control_points);
    if configured.name_fr is not null then
      new.item_snapshot := new.item_snapshot || jsonb_build_object(
        'material_type', configured.name_fr, 'accessory_name_en', configured.name_en);
    end if;
    new.checks := public.lifting_default_checks(new.item_snapshot);
  end if;
  return new;
end;
$$;

create function private.normalize_lifting_matrix_points(p_points jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  allowed_codes text[] := array['EG', 'ID', 'V1', 'V2', 'V3', 'V4', 'V5'];
  submitted_point jsonb;
  point_code text;
  point_fr text;
  point_en text;
  points_by_code jsonb := '{}'::jsonb;
  points jsonb;
begin
  if p_points is null or jsonb_typeof(p_points) <> 'array' then
    raise exception using errcode = '22023', message = 'La liste des points de contrôle est invalide.';
  end if;
  if jsonb_array_length(p_points) not between 1 and cardinality(allowed_codes) then
    raise exception using errcode = '22023', message = 'Ajoutez entre un et sept points de contrôle.';
  end if;
  for submitted_point in select value from jsonb_array_elements(p_points) loop
    if jsonb_typeof(submitted_point) <> 'object'
      or jsonb_typeof(submitted_point->'code') is distinct from 'string'
      or jsonb_typeof(submitted_point->'fr') is distinct from 'string'
      or coalesce(jsonb_typeof(submitted_point->'en'), 'null') not in ('string', 'null') then
      raise exception using errcode = '22023', message = 'Chaque point doit comporter un code et un libellé en français.';
    end if;
    point_code := upper(btrim(submitted_point->>'code'));
    point_fr := regexp_replace(submitted_point->>'fr', '^[[:space:]]+|[[:space:]]+$', '', 'g');
    point_en := nullif(regexp_replace(submitted_point->>'en', '^[[:space:]]+|[[:space:]]+$', '', 'g'), '');
    if not (point_code = any(allowed_codes)) then
      raise exception using errcode = '22023', message = 'Choisissez un code EG, ID ou V1 à V5.';
    end if;
    if points_by_code ? point_code then
      raise exception using errcode = '22023', message = 'Chaque code de contrôle ne peut être utilisé qu’une fois.';
    end if;
    if char_length(point_fr) not between 1 and 500 or char_length(point_en) > 500 then
      raise exception using errcode = '22023', message = 'Le libellé français est obligatoire. Chaque libellé est limité à 500 caractères.';
    end if;
    points_by_code := points_by_code || jsonb_build_object(point_code,
      jsonb_build_object('code', point_code, 'fr', point_fr, 'en', coalesce(point_en, point_fr)));
  end loop;

  select jsonb_agg(points_by_code->code order by position) into points
  from unnest(allowed_codes) with ordinality as c(code, position)
  where points_by_code ? code;
  return points;
end;
$$;
revoke all on function private.normalize_lifting_matrix_points(jsonb) from public, anon, authenticated;

create function public.save_lifting_matrix_category(
  p_accessory_code text, p_name_fr text, p_name_en text, p_points jsonb, p_expected_updated_at timestamptz default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  scope_company_id bigint := public.current_planning_company_id();
  creating_custom boolean := p_accessory_code is null;
  category text := p_accessory_code;
  label_fr text;
  label_en text;
  points jsonb;
  configured public.lifting_category_controls%rowtype;
  draft_id bigint;
begin
  if auth.uid() is null or scope_company_id is null
    or not coalesce(public.has_any_role(array['admin', 'direction', 'armement']), false) then
    raise exception using errcode = '42501', message = 'Vous n’avez pas les droits pour définir les points de contrôle.';
  end if;
  if creating_custom then
    category := 'CUSTOM_' || replace(gen_random_uuid()::text, '-', '');
  elsif category !~ '^CUSTOM_[0-9a-f]{32}$' then
    category := public.lifting_accessory_code(category);
    if category is null or category = 'TL' then
      raise exception using errcode = '22023', message = 'Cette catégorie ne fait pas partie des apparaux de levage.';
    end if;
  end if;

  if category ~ '^CUSTOM_[0-9a-f]{32}$' then
    label_fr := nullif(btrim(regexp_replace(p_name_fr, '[[:space:]]+', ' ', 'g')), '');
    label_en := nullif(btrim(regexp_replace(p_name_en, '[[:space:]]+', ' ', 'g')), '');
    if label_fr is null or char_length(label_fr) > 100 or char_length(label_en) > 100 then
      raise exception using errcode = '22023', message = 'Le nom français est obligatoire. Chaque nom est limité à 100 caractères.';
    end if;
    if public.lifting_accessory_code(label_fr) is not null then
      raise exception using errcode = '23505', message = 'Ce nom correspond déjà à une catégorie du registre.';
    end if;
  end if;
  points := private.normalize_lifting_matrix_points(p_points);

  perform pg_advisory_xact_lock(hashtextextended('lifting-matrix:' || scope_company_id, 0));
  select * into configured from public.lifting_category_controls
  where company_id = scope_company_id and accessory_code = category;
  if configured.accessory_code is not null then
    if p_expected_updated_at is null then
      raise exception using errcode = '23505', message = 'Les points de contrôle de cette catégorie ont déjà été définis. Rechargez la page.';
    end if;
    if configured.updated_at is distinct from p_expected_updated_at then
      raise exception using errcode = '40001', message = 'Cette grille a été modifiée depuis un autre appareil. Rechargez-la.';
    end if;
  elsif (category ~ '^CUSTOM_[0-9a-f]{32}$' and not creating_custom) or p_expected_updated_at is not null then
    raise exception using errcode = '22023', message = 'Cette catégorie est introuvable. Rechargez le registre.';
  end if;
  if label_fr is not null and exists (
    select 1 from public.lifting_category_controls where company_id = scope_company_id
      and lower(name_fr) = lower(label_fr) and accessory_code <> category
  ) then
    raise exception using errcode = '23505', message = 'Ce nom correspond déjà à une catégorie du registre.';
  end if;

  insert into public.lifting_category_controls (company_id, accessory_code, control_points, name_fr, name_en, created_by)
  values (scope_company_id, category, points, label_fr, label_en, auth.uid())
  on conflict (company_id, accessory_code) do update
  set control_points = excluded.control_points, name_fr = excluded.name_fr, name_en = excluded.name_en,
    updated_at = clock_timestamp()
  returning * into configured;

  -- Existing snapshots with a checklist keep its codes and descriptions.
  -- Only incomplete GP/RO snapshots ever lacked a checklist before this migration.
  if category in ('GP', 'RO') then
    for draft_id in
      select r.id from public.lifting_inspections r
      where r.company_id = scope_company_id and r.kind = 'lifting' and r.status = 'draft'
        and exists (select 1 from public.lifting_inspection_entries e
          where e.inspection_id = r.id and e.checklist_version = 2 and e.condition = 'pending'
            and public.lifting_accessory_code(e.item_snapshot->>'material_type') = category
            and not (e.item_snapshot ? 'control_points')
            and e.checks = public.lifting_default_checks(e.item_snapshot))
      order by r.id
      for update
    loop
      update public.lifting_inspection_entries e
      set item_snapshot = e.item_snapshot || jsonb_build_object('control_points', points),
          checks = public.lifting_default_checks(e.item_snapshot || jsonb_build_object('control_points', points))
      where e.inspection_id = draft_id and e.checklist_version = 2 and e.condition = 'pending'
        and public.lifting_accessory_code(e.item_snapshot->>'material_type') = category
        and not (e.item_snapshot ? 'control_points')
        and e.checks = public.lifting_default_checks(e.item_snapshot);
      if found then
        update public.lifting_inspections set revision = revision + 1, updated_at = clock_timestamp()
        where id = draft_id;
      end if;
    end loop;
  end if;

  return jsonb_build_object('accessory_code', configured.accessory_code, 'name_fr', configured.name_fr,
    'name_en', configured.name_en, 'control_points', configured.control_points, 'updated_at', configured.updated_at);
end;
$$;
revoke all on function public.save_lifting_matrix_category(text, text, text, jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.save_lifting_matrix_category(text, text, text, jsonb, timestamptz) to authenticated;

-- Keep the one-time setup API available to an older client during deployment.
create or replace function public.save_lifting_category_controls(p_material_type text, p_points jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare category text := public.lifting_accessory_code(p_material_type);
begin
  if category is null or category not in ('GP', 'RO') then
    raise exception using errcode = '22023', message = 'Ce type de matériel ne peut pas recevoir de notice personnalisée.';
  end if;
  return public.save_lifting_matrix_category(category, null, null, p_points)->'control_points';
end;
$$;

create or replace function public.save_lifting_item(p_vessel_id bigint, p_kind text, p_item jsonb, p_id bigint default null)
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

  if p_id is null then
    insert into public.lifting_inventory(company_id, vessel_id, kind, reference, material_type, accessory_code,
      towing_type, description, swl_tonnes, serial_number, location, notes, commissioned_on, created_by, updated_by)
    values(c, p_vessel_id, p_kind, next_number::text, material_label, custom_code,
      case when code = 'TL' then p_item->>'towing_type' end, btrim(p_item->>'description'),
      nullif(p_item->>'swl_tonnes', '')::numeric, coalesce(p_item->>'serial_number', ''), coalesce(p_item->>'location', ''),
      coalesce(p_item->>'notes', ''), coalesce(nullif(p_item->>'commissioned_on', '')::date, (now() at time zone 'Europe/Paris')::date),
      auth.uid(), auth.uid()) returning id into result_id;
  else
    update public.lifting_inventory set kind = p_kind, reference = coalesce(next_number::text, old.reference),
      legacy_reference = case when old.kind <> p_kind and old.legacy_reference = '' then old.reference else old.legacy_reference end,
      material_type = material_label, accessory_code = custom_code,
      towing_type = case when code = 'TL' then p_item->>'towing_type' end, description = btrim(p_item->>'description'),
      swl_tonnes = nullif(p_item->>'swl_tonnes', '')::numeric, serial_number = coalesce(p_item->>'serial_number', ''),
      location = coalesce(p_item->>'location', ''), notes = coalesce(p_item->>'notes', ''),
      updated_by = auth.uid(), updated_at = clock_timestamp() where id = old.id returning id into result_id;
  end if;
  return result_id;
end;
$$;
