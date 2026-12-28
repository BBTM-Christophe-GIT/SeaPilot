-- One stock notification per applicable Division 217 reference and location.
-- Leave dated notifications, stored quantities, legacy targets and lots untouched.
set local lock_timeout = '5s';

-- Return usable units (or mL for a volume reference). NULL means that this
-- lot still needs checking. An explicit zero and an unknown count are distinct.
create function pharmacy_private.available_stock(
  lot public.pharmacy_inventory, required_unit text, required_strength text, today date, regulatory boolean
)
returns numeric language plpgsql immutable security invoker set search_path = '' as $$
declare
  legacy record;
  amount numeric;
  unit_key text;
  strength_key text;
  target_unit text := pharmacy_private.quantity_key(required_unit);
  target_strength text := replace(regexp_replace(lower(required_strength), '[[:space:]]+', '', 'g'), ',', '.');
  target_ml numeric := pharmacy_private.volume_in_ml(required_unit, required_strength);
  actual_ml numeric;
begin
  select * into legacy from pharmacy_private.legacy_quantity(lot.quantity);
  amount := coalesce(lot.stock_quantity, legacy.amount);
  if amount is null then return null; end if;
  if amount = 0 or lot.expires_on < today then return 0; end if;

  unit_key := pharmacy_private.quantity_key(coalesce(lot.stock_unit, case when legacy.kind = 'label' then legacy.unit_key end));
  if unit_key in ('paquets', 'seringues') then unit_key := left(unit_key, -1); end if;
  strength_key := replace(regexp_replace(lower(coalesce(lot.strength,
    case when legacy.kind = 'strength' then legacy.unit_key end)), '[[:space:]]+', '', 'g'), ',', '.');

  -- A structured count can use the catalogue presentation if no conflicting
  -- unit or strength was recorded. Do not infer a presentation for bare imports.
  if regulatory and lot.stock_quantity is not null then
    if unit_key = 'boite' and target_unit <> 'boite' then
      if lot.package_size is null or target_unit not in (
        'comprime','flacon','gelule','ampoule','dose','sachet','suppositoire','tube','patch',
        'unite','piece','paire','unidose','lyophilisat','ovule'
      ) or (strength_key is not null and strength_key is distinct from target_strength) then return null; end if;
      amount := amount * lot.package_size;
      unit_key := target_unit;
    end if;
    unit_key := coalesce(unit_key, target_unit);
    if unit_key = target_unit then strength_key := coalesce(strength_key, target_strength); end if;
  end if;

  actual_ml := pharmacy_private.volume_in_ml(unit_key, strength_key);
  if target_ml is not null and actual_ml is not null then return amount * actual_ml; end if;
  if unit_key is not distinct from target_unit and strength_key is not distinct from target_strength then
    return amount;
  end if;
  return null;
end;
$$;
revoke all on function pharmacy_private.available_stock(public.pharmacy_inventory, text, text, date, boolean)
  from public, anon, authenticated, service_role;

-- Only this helper needs access to private catalogue and assignment data.
-- Restrict it to exactly the vessel set used by the inventory read policy.
create function pharmacy_private.low_stock_references()
returns table(item_id bigint, title text)
language sql stable security definer set search_path = '' as $$
  with assignments as materialized (
    select * from pharmacy_private.stock_assignments
  ), lots as materialized (
    select i as lot, v.max_people, k.dotation_key, a.item_id is not null as assigned,
      coalesce(manual, matched) as reference, company_target
    from pharmacy_private.readable_vessels() scope
    join public.vessels v on v.company_id = scope.company_id and v.id = scope.vessel_id
    join public.pharmacy_inventory i on i.company_id = scope.company_id and i.vessel_id = scope.vessel_id
    cross join lateral (select pharmacy_private.dotation_key(i.medical_dotation) as dotation_key) k
    left join assignments a on a.company_id = i.company_id and a.vessel_id = i.vessel_id
      and a.item_id = i.id and a.dotation_key = k.dotation_key and a.medical_section = i.medical_section
    -- Keep both catalogue lookups indexable. An internal assignment disables automatic matching.
    left join pharmacy_private.d217_catalog manual on manual.dotation_key = a.dotation_key
      and manual.catalog_code = a.catalog_code and manual.medical_section = a.medical_section
    left join pharmacy_private.d217_catalog matched on a.item_id is null
      and matched.dotation_key = k.dotation_key and matched.medical_section = i.medical_section
      and pharmacy_private.designation_key(matched.designation) = pharmacy_private.designation_key(i.designation)
    -- Only a deliberate internal assignment can use a shared company target
    -- within a regulated dotation. Never pool counts without a known unit.
    left join pharmacy_private.dotation_requirements company_target
      on a.item_id is not null and a.catalog_code is null and company_target.company_id = a.company_id
      and company_target.dotation_key = a.dotation_key and company_target.medical_section = a.medical_section
      and company_target.designation_key = pharmacy_private.designation_key(i.designation)
      and company_target.required_stock_quantity is not null and company_target.required_stock_unit is not null
    where i.active and not i.outside_dotation
      and case when k.dotation_key = 'sac medical d''urgence' then v.medical_emergency_bag
        else k.dotation_key = pharmacy_private.dotation_key(v.medical_dotation) end
  ), targets as (
    select lot, dotation_key, (reference).catalog_code, (reference).designation,
      r.amount, (reference).stock_unit, (reference).strength, true as regulatory
    from lots
    cross join lateral pharmacy_private.d217_vessel_requirement(reference, max_people) r
    where (reference).catalog_code is not null and r.applicability = 'standard' and r.amount > 0
    union all
    select lot, dotation_key, 'company-' || (company_target).id, (company_target).designation,
      (company_target).required_stock_quantity, (company_target).required_stock_unit, (company_target).required_strength, false
    from lots where (company_target).id is not null and (company_target).required_stock_quantity > 0
  ), measured as materialized (
    select (lot).id, (lot).vessel_id, dotation_key, catalog_code, designation,
      amount * coalesce(pharmacy_private.volume_in_ml(stock_unit, strength), 1) as target,
      pharmacy_private.available_stock(lot, stock_unit, strength,
        (current_timestamp at time zone 'Europe/Paris')::date, regulatory) as available
    from targets
  )
  select min(id), designation
  from measured
  group by vessel_id, dotation_key, catalog_code, designation, target
  having count(available) = count(*) and sum(available) < target
  union all
  -- Within a regulated dotation, an old target on an unmatched imported lot
  -- is not a confirmed company requirement. Custom dotations retain their rules.
  select (lot).id, (lot).designation
  from lots
  where (reference).catalog_code is null and (company_target).id is null
    and (assigned or not exists (select 1 from pharmacy_private.d217_catalog c where c.dotation_key = lots.dotation_key))
    and pharmacy_private.stock_is_low(lot);
$$;
revoke all on function pharmacy_private.low_stock_references() from public, anon, authenticated, service_role;
grant execute on function pharmacy_private.low_stock_references() to authenticated;

create or replace function public.pharmacy_inventory_notifications()
returns table(id text, kind text, vessel_id bigint, vessel_name text, title text, expires_on date, days_until_expiry integer, item_id bigint)
language sql stable security invoker set search_path = '' as $$
  select * from public.pharmacy_notifications()
  union all
  select 'stock-' || i.id, 'stock', i.vessel_id, v.name, low.title, null::date, null::integer, i.id
  from pharmacy_private.low_stock_references() low
  join public.pharmacy_inventory i on i.id = low.item_id
  join public.vessels v on v.id = i.vessel_id and v.company_id = i.company_id
  order by expires_on, vessel_name, title;
$$;

revoke all on function pharmacy_private.d217_stock_is_low(public.pharmacy_inventory, integer, text)
  from public, anon, authenticated, service_role;
notify pgrst, 'reload schema';
