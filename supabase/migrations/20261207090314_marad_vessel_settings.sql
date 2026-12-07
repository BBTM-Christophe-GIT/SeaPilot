create table private.marad_vessel_settings (
  company_id bigint primary key references public.companies(id) on delete cascade,
  vessel_ids bigint[] not null,
  check (coalesce(array_ndims(vessel_ids), 1) = 1)
);

alter table private.marad_vessel_settings enable row level security;
revoke all on table private.marad_vessel_settings from public, anon, authenticated;

-- Resolve the initial BBTM selection against the active fleet. Ambiguous names
-- are omitted and can be selected explicitly by an administrator.
insert into private.marad_vessel_settings(company_id, vessel_ids)
select seed.company_id, array_agg(seed.id order by seed.id)
from (
  select vessel.company_id, min(vessel.id) as id
  from public.vessels vessel
  join public.companies company on company.id = vessel.company_id
  where company.id = 1 and company.code = 'bbtm' and company.active
    and vessel.active and vessel.asset_kind = 'vessel'
    and vessel.name in ('GOURY', 'LANDEMER', 'LE ROZEL', 'SUROIT')
  group by vessel.company_id, vessel.name
  having count(*) = 1
) seed
group by seed.company_id;

create function private.marad_company_role(target_company_id bigint)
returns text
language sql stable security invoker set search_path = ''
as $$
  select permission.role_key
  from public.role_module_permissions permission
  where permission.module_key = 'marad' and permission.is_visible
    and permission.role_key in ('admin', 'direction', 'armement', 'capitaine', 'marin')
    and public.has_company_role(target_company_id, array[permission.role_key])
    and exists (
      select 1
      from auth.users account
      join public.profiles profile on profile.id = account.id
      join public.companies company on company.id = profile.active_company_id
      where account.id = (select auth.uid()) and account.deleted_at is null
        and (account.banned_until is null or account.banned_until <= current_timestamp)
        and not coalesce(account.is_anonymous, false)
        and company.id = target_company_id and company.active
    )
  order by case permission.role_key
    when 'admin' then 1
    when 'direction' then 2
    when 'armement' then 3
    else 4
  end
  limit 1;
$$;

create function private.get_marad_vessel_settings(target_company_id bigint)
returns bigint[]
language plpgsql stable security definer set search_path = ''
as $$
declare
  actor_role text := private.marad_company_role(target_company_id);
  assigned_ids bigint[];
begin
  if actor_role is null then
    raise exception using errcode = '42501', message = 'Accès aux réglages MARAD refusé.';
  end if;

  if actor_role in ('capitaine', 'marin') then
    assigned_ids := private.assigned_vessel_read_scope(target_company_id);
  end if;

  return (
    select coalesce(array_agg(vessel.id order by vessel.id), '{}'::bigint[])
    from private.marad_vessel_settings settings
    join public.vessels vessel on vessel.company_id = settings.company_id
      and vessel.id = any(settings.vessel_ids)
    where settings.company_id = target_company_id and vessel.active and vessel.asset_kind = 'vessel'
      and (actor_role in ('admin', 'direction', 'armement') or vessel.id = any(assigned_ids))
  );
end;
$$;

create function private.set_marad_vessel_settings(target_company_id bigint, p_vessel_ids bigint[])
returns bigint[]
language plpgsql security definer set search_path = ''
as $$
declare
  validated_ids bigint[];
begin
  if private.marad_company_role(target_company_id) is distinct from 'admin' then
    raise exception using errcode = '42501', message = 'Seul un administrateur peut modifier les navires MARAD.';
  end if;

  if p_vessel_ids is null or coalesce(array_ndims(p_vessel_ids), 1) <> 1 then
    raise exception using errcode = '22023', message = 'La sélection MARAD doit être une liste de navires.';
  end if;

  select coalesce(array_agg(vessel.id order by vessel.id), '{}'::bigint[])
  into validated_ids
  from public.vessels vessel
  where vessel.company_id = target_company_id and vessel.active and vessel.asset_kind = 'vessel'
    and vessel.id > 0 and vessel.id = any(p_vessel_ids);

  if cardinality(validated_ids) <> cardinality(p_vessel_ids) then
    raise exception using errcode = '22023', message = 'La sélection MARAD contient un navire non valide ou en double.';
  end if;

  insert into private.marad_vessel_settings(company_id, vessel_ids)
  values (target_company_id, validated_ids)
  on conflict (company_id) do update set vessel_ids = excluded.vessel_ids;

  return validated_ids;
end;
$$;

create function public.get_marad_vessel_settings(target_company_id bigint)
returns bigint[]
language sql stable security invoker set search_path = ''
as $$ select private.get_marad_vessel_settings(target_company_id); $$;

create function public.set_marad_vessel_settings(target_company_id bigint, p_vessel_ids bigint[])
returns bigint[]
language sql security invoker set search_path = ''
as $$ select private.set_marad_vessel_settings(target_company_id, p_vessel_ids); $$;

revoke all on function private.marad_company_role(bigint),
  private.get_marad_vessel_settings(bigint), private.set_marad_vessel_settings(bigint, bigint[]),
  public.get_marad_vessel_settings(bigint), public.set_marad_vessel_settings(bigint, bigint[])
from public, anon, authenticated;

grant execute on function private.get_marad_vessel_settings(bigint), private.set_marad_vessel_settings(bigint, bigint[]),
  public.get_marad_vessel_settings(bigint), public.set_marad_vessel_settings(bigint, bigint[])
to authenticated;

notify pgrst, 'reload schema';
