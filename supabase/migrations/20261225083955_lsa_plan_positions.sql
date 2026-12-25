-- These overrides share the item's existing read policy and version lock.
-- Ordinary inventory RPCs list the columns they can write and cannot move pins.
alter table public.lsa_items add column plan_positions jsonb not null default '{}'::jsonb
  check (jsonb_typeof(plan_positions) = 'object');

create function private.save_lsa_plan_position(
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

create function public.save_lsa_plan_position(
  p_vessel_id bigint, p_id bigint, p_expected_updated_at timestamptz, p_slot text, p_position jsonb
) returns jsonb language sql security invoker set search_path = '' as $$
  select private.save_lsa_plan_position(p_vessel_id, p_id, p_expected_updated_at, p_slot, p_position);
$$;

revoke all on function private.save_lsa_plan_position(bigint,bigint,timestamptz,text,jsonb),
  public.save_lsa_plan_position(bigint,bigint,timestamptz,text,jsonb) from public, anon, authenticated;
grant execute on function private.save_lsa_plan_position(bigint,bigint,timestamptz,text,jsonb),
  public.save_lsa_plan_position(bigint,bigint,timestamptz,text,jsonb) to authenticated;
notify pgrst, 'reload schema';
