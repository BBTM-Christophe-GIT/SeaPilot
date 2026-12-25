-- Keep the existing ACLs and checks. Only the main deck is modelled on these four vessels.
create or replace function private.save_lsa_plan_position(
  p_vessel_id bigint, p_id bigint, p_expected_updated_at timestamptz, p_slot text, p_position jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  company bigint := public.current_planning_company_id();
  item public.lsa_items;
  vessel_name text;
  allowed_decks text[];
  point jsonb;
  saved jsonb;
begin
  if auth.uid() is null or not coalesce(public.has_company_role(company, array['admin']), false)
     or not coalesce(private.can_access_lsa_vessel(company, p_vessel_id), false) then
    raise exception 'Seul un administrateur autorisé peut déplacer un repère LSA.' using errcode = '42501';
  end if;

  select i.* into item from public.lsa_items i
    where i.id = p_id and i.company_id = company and i.vessel_id = p_vessel_id and i.deleted_at is null
    for update;
  if item.id is null or item.updated_at is distinct from p_expected_updated_at or p_expected_updated_at is null then
    raise exception 'Fiche modifiée ou inaccessible. Rechargez le registre avant de réessayer.' using errcode = '40001';
  end if;
  select regexp_replace(regexp_replace(translate(upper(trim(v.name)), 'ÎÏÔÉÈÊ–—-', 'IIOEEE   '), '\s+', ' ', 'g'), '^L[''’] *', '')
    into vessel_name from public.vessels v where v.id = p_vessel_id and v.company_id = company;
  if vessel_name is distinct from regexp_replace(regexp_replace(translate(upper(trim(item.vessel_name)), 'ÎÏÔÉÈÊ–—-', 'IIOEEE   '), '\s+', ' ', 'g'), '^L[''’] *', '') then
    raise exception 'Nom du navire à vérifier avant placement.' using errcode = '22023';
  end if;
  allowed_decks := case
    when vessel_name = 'GOURY' then array['wh','shelter','main','below']
    when vessel_name in ('LE ROZEL','SUROIT') then array['top','bridge','main','below']
    when vessel_name in ('LANDEMER','ILE DE FRANCE') then array['top','main','below']
    when vessel_name in ('KROKDUR','HIRONDELLE DE LA MANCHE','HOLENN EUSA','BBTM TENDER 1') then array['main']
  end;
  -- LE ROZEL has one collective inventory entry for seven portable extinguishers.
  if allowed_decks is null or p_slot is null or
     not (p_slot = 'item' or (vessel_name = 'LE ROZEL' and p_slot ~ '^ext-[0-6]$')) then
    raise exception 'Maquette ou repère non disponible.' using errcode = '22023';
  end if;

  if p_position is not null then
    if not coalesce(jsonb_typeof(p_position) = 'object'
      and jsonb_typeof(p_position->'deck') = 'string' and (p_position->>'deck') = any(allowed_decks)
      and jsonb_typeof(p_position->'part') = 'string' and length(trim(p_position->>'part')) between 1 and 200
      and jsonb_typeof(p_position->'x') = 'number' and jsonb_typeof(p_position->'y') = 'number'
      and jsonb_typeof(p_position->'height') = 'number', false) then
      raise exception 'Pont ou position 3D invalide.' using errcode = '22023';
    end if;
    if (p_position->>'x')::numeric not between 0 and 1 or (p_position->>'y')::numeric not between 0 and 1
       or (p_position->>'height')::numeric not between -5 and 30 then
      raise exception 'Position hors du plan.' using errcode = '22023';
    end if;
    point := jsonb_build_object('deck',p_position->'deck','part',p_position->'part',
      'x',p_position->'x','y',p_position->'y','height',p_position->'height');
  end if;

  update public.lsa_items i set
    plan_positions = case when point is null then i.plan_positions - p_slot
                          else jsonb_set(i.plan_positions, array[p_slot], point) end,
    updated_at = clock_timestamp()
    where i.id = item.id
    returning jsonb_build_object('plan_positions', i.plan_positions, 'updated_at', i.updated_at) into saved;
  return saved;
end;
$$;

-- Work permits and events share the same optional 3D plan key.
create or replace function private.qhse_plan_keys(p_vessel_id bigint)
returns text[] language sql stable security invoker set search_path = ''
as $$
  with site as (
    select regexp_replace(translate(lower(btrim(location.name)), 'î–—-', 'i   '), '[[:space:]]+', ' ', 'g') as name
    from private.work_permit_locations() location where location.id = p_vessel_id
  )
  select coalesce((select case
    when name = 'goury' then array['pont-principal','pont-superieur','sous-pont-principal','profil','3d-wh','3d-shelter','3d-main','3d-below']
    when name in ('yard le havre','yard du havre') then array['yard-3d','3d-main']
    when name in ('suroit','le rozel') then array['3d-top','3d-bridge','3d-main','3d-below']
    when name = 'landemer' or name ~ '^(l[''’] *)?ile de france$' then array['3d-top','3d-main','3d-below']
    when name in ('krokdur','hirondelle de la manche','holenn eusa','bbtm tender 1') then array['3d-main']
    end from site), array[]::text[]);
$$;

-- The two G2 hose stations predate the register. Store overrides separately
-- from certificates so moving a cabinet never creates a regulatory record.
create table public.lsa_plan_cabinets (
  vessel_id bigint not null references public.vessels(id) on delete cascade,
  cabinet text not null check (cabinet in ('main','below')),
  company_id bigint not null references public.companies(id),
  placement jsonb,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (vessel_id,cabinet)
);
create index lsa_plan_cabinets_company_idx on public.lsa_plan_cabinets(company_id);
alter table public.lsa_plan_cabinets enable row level security;
revoke all on table public.lsa_plan_cabinets from public, anon, authenticated;
grant select on table public.lsa_plan_cabinets to authenticated;
create policy lsa_plan_cabinets_read on public.lsa_plan_cabinets for select to authenticated
  using (company_id = (select public.current_planning_company_id()) and private.lsa_can_add_item(vessel_id));

create function private.save_lsa_cabinet_position(
  p_vessel_id bigint, p_cabinet text, p_expected_updated_at timestamptz, p_position jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  company bigint := public.current_planning_company_id();
  point jsonb;
  saved public.lsa_plan_cabinets;
begin
  if auth.uid() is null or not coalesce(public.has_company_role(company, array['admin']), false)
     or not coalesce(private.can_access_lsa_vessel(company, p_vessel_id), false)
     or not exists (select 1 from public.vessels v where v.id=p_vessel_id and v.company_id=company
       and upper(trim(v.name)) = 'LANDEMER') then
    raise exception 'Seul un administrateur autorisé peut déplacer ce coffret.' using errcode = '42501';
  end if;
  if p_cabinet is null or p_cabinet not in ('main','below') then
    raise exception 'Coffret inconnu.' using errcode = '22023';
  end if;
  if p_position is not null then
    if not coalesce(jsonb_typeof(p_position)='object'
      and p_position->>'deck' in ('main','top','below')
      and jsonb_typeof(p_position->'part')='string' and length(trim(p_position->>'part')) between 1 and 200
      and jsonb_typeof(p_position->'x')='number' and jsonb_typeof(p_position->'y')='number'
      and jsonb_typeof(p_position->'height')='number', false) then
      raise exception 'Pont ou position de coffret invalide.' using errcode = '22023';
    end if;
    if (p_position->>'x')::numeric not between 0 and 1 or (p_position->>'y')::numeric not between 0 and 1
       or (p_position->>'height')::numeric not between -5 and 30 then
      raise exception 'Position hors du plan.' using errcode = '22023';
    end if;
    point := jsonb_build_object('deck',p_position->'deck','part',p_position->'part',
      'x',p_position->'x','y',p_position->'y','height',p_position->'height');
  end if;
  -- Null revision is valid only on the first placement. Keep the revision
  -- after a reset to prevent a stale tab from recreating an old override.
  if p_expected_updated_at is null and point is not null then
    insert into public.lsa_plan_cabinets (company_id,vessel_id,cabinet,placement)
      values (company,p_vessel_id,p_cabinet,point)
      on conflict (vessel_id,cabinet) do nothing returning * into saved;
  else
    update public.lsa_plan_cabinets c set placement=point, updated_at=clock_timestamp()
      where c.company_id=company and c.vessel_id=p_vessel_id and c.cabinet=p_cabinet
        and c.updated_at=p_expected_updated_at returning * into saved;
  end if;
  if saved.updated_at is null then
    raise exception 'Coffret modifié. Rechargez le registre.' using errcode = '40001';
  end if;
  return to_jsonb(saved)-'company_id';
end;
$$;
create function public.save_lsa_cabinet_position(
  p_vessel_id bigint, p_cabinet text, p_expected_updated_at timestamptz, p_position jsonb
) returns jsonb language sql security invoker set search_path = '' as $$
  select private.save_lsa_cabinet_position(p_vessel_id, p_cabinet, p_expected_updated_at, p_position);
$$;
revoke all on function private.save_lsa_cabinet_position(bigint,text,timestamptz,jsonb),
  public.save_lsa_cabinet_position(bigint,text,timestamptz,jsonb) from public, anon, authenticated;
grant execute on function private.save_lsa_cabinet_position(bigint,text,timestamptz,jsonb),
  public.save_lsa_cabinet_position(bigint,text,timestamptz,jsonb) to authenticated;

notify pgrst, 'reload schema';
