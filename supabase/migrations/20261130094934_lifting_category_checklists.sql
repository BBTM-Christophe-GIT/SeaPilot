-- Management can define the missing notices for the two known lifting categories.
create table public.lifting_category_controls (
  company_id bigint not null references public.companies(id),
  accessory_code text not null check (accessory_code in ('GP', 'RO')),
  control_points jsonb not null check (jsonb_typeof(control_points) = 'array'),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (company_id, accessory_code)
);

alter table public.lifting_category_controls enable row level security;
revoke all on public.lifting_category_controls from public, anon, authenticated;
grant select on public.lifting_category_controls to authenticated;
create policy lifting_category_controls_read on public.lifting_category_controls
  for select to authenticated
  using (company_id = (select public.current_planning_company_id())
    and (select public.has_any_role(array['admin', 'direction', 'armement', 'capitaine', 'marin'])));

create or replace function public.lifting_control_codes(p_item jsonb) returns text[]
language sql immutable set search_path = '' as $$
  select case public.lifting_accessory_code(p_item->>'material_type')
    when 'AN' then array['EG','ID'] when 'PN' then array['EG','ID','V1','V2','V3']
    when 'SH' then array['EG','ID','V1'] when 'HK' then array['EG','ID','V1']
    when 'SL' then array['EG','ID','V1','V2','V3','V4','V5']
    when 'CH' then array['EG','ID','V1','V2'] when 'WI' then array['EG','ID','V1','V2'] when 'PU' then array['EG','ID','V1','V2']
    when 'HC' then array['EG','ID','V1','V2','V3','V4']
    when 'TL' then case p_item->>'towing_type'
      when 'chain_bridle' then array['EG','NID','V1','V2']
      when 'textile_line' then array['EG','NID'] when 'towing_wire' then array['EG','NID'] when 'winch_wire' then array['EG','NID']
      when 'textile_bridle' then array['EG','NID','V1','V2','V3','V4','V5'] else array[]::text[] end
    else array(
      select point->>'code'
      from jsonb_array_elements(case when jsonb_typeof(p_item->'control_points') = 'array'
        then p_item->'control_points' else '[]'::jsonb end) with ordinality as p(point, position)
      where public.lifting_accessory_code(p_item->>'material_type') in ('GP', 'RO')
        and point->>'code' in ('EG', 'ID', 'V1', 'V2', 'V3', 'V4', 'V5')
      order by position
    ) end;
$$;

create or replace function public.lifting_default_checks(p_item jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_object_agg(code, case
    when not code = any(public.lifting_control_codes(p_item)) then 'na'
    when public.lifting_accessory_code(p_item->>'material_type') in ('GP', 'RO') then 'pending'
    else 'ok' end)
  from unnest(array['EG', 'ID', 'NID', 'V1', 'V2', 'V3', 'V4', 'V5']) code;
$$;

-- The notice and its descriptions belong to the inspection snapshot, not to a mutable lookup.
create function private.capture_lifting_category_controls() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  scope_company_id bigint;
  category text := public.lifting_accessory_code(new.item_snapshot->>'material_type');
  points jsonb;
begin
  if new.checklist_version <> 2 or new.condition <> 'pending'
    or category is null or category not in ('GP', 'RO') then
    return new;
  end if;

  select company_id into scope_company_id
  from public.lifting_inspections where id = new.inspection_id;
  -- Serializes creation with configuring a category to cover drafts started concurrently.
  perform pg_advisory_xact_lock(hashtextextended(
    'lifting-category-controls:' || scope_company_id || ':' || category, 0));
  select control_points into points
  from public.lifting_category_controls
  where company_id = scope_company_id and accessory_code = category;

  if points is not null then
    new.item_snapshot := new.item_snapshot || jsonb_build_object('control_points', points);
    new.checks := public.lifting_default_checks(new.item_snapshot);
  end if;
  return new;
end;
$$;

revoke all on function private.capture_lifting_category_controls() from public, anon, authenticated;
create trigger capture_lifting_category_controls
  before insert on public.lifting_inspection_entries
  for each row execute function private.capture_lifting_category_controls();

create function public.save_lifting_category_controls(p_material_type text, p_points jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  scope_company_id bigint := public.current_planning_company_id();
  category text := public.lifting_accessory_code(p_material_type);
  allowed_codes text[] := array['EG', 'ID', 'V1', 'V2', 'V3', 'V4', 'V5'];
  submitted_point jsonb;
  point_code text;
  point_fr text;
  point_en text;
  points_by_code jsonb := '{}'::jsonb;
  points jsonb;
  draft_id bigint;
begin
  if auth.uid() is null or scope_company_id is null
    or not coalesce(public.has_any_role(array['admin', 'direction', 'armement']), false) then
    raise exception using errcode = '42501', message = 'Vous n’avez pas les droits pour définir les points de contrôle.';
  end if;
  if category is null or category not in ('GP', 'RO') then
    raise exception using errcode = '22023', message = 'Ce type de matériel ne peut pas recevoir de notice personnalisée.';
  end if;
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

  perform pg_advisory_xact_lock(hashtextextended(
    'lifting-category-controls:' || scope_company_id || ':' || category, 0));
  insert into public.lifting_category_controls (company_id, accessory_code, control_points, created_by)
  values (scope_company_id, category, points, auth.uid())
  on conflict (company_id, accessory_code) do nothing;
  if not found then
    raise exception using errcode = '23505', message = 'Les points de contrôle de cette catégorie ont déjà été définis. Rechargez la page.';
  end if;

  -- Share the publication and save lock so a stale edit cannot overwrite the new snapshot.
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
  return points;
end;
$$;

revoke all on function public.save_lifting_category_controls(text, jsonb) from public, anon, authenticated;
grant execute on function public.save_lifting_category_controls(text, jsonb) to authenticated;
