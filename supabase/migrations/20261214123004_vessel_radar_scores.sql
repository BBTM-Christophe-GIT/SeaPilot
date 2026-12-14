-- Session-independent KPIs for the home radar. Access to individual records
-- (including crew exercises and HR) remains governed by their own RPCs and RLS.
create function private.vessel_radar_scores(target_vessel_ids bigint[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  company bigint;
  today date := (now() at time zone 'Europe/Paris')::date;
  office boolean;
  modules text[];
  allowed bigint[];
  vessel_ids bigint[];
  hr jsonb := '{}';
  exercises jsonb := '{}';
  operations jsonb := '{}';
  output jsonb;
begin
  select c.id into company
  from public.profiles p
  join auth.users u on u.id = p.id and u.deleted_at is null and not coalesce(u.is_anonymous, false)
    and (u.banned_until is null or u.banned_until <= current_timestamp)
  join public.companies c on c.id = p.active_company_id and c.active
  join public.company_memberships m on m.user_id = p.id and m.company_id = c.id and m.active
  where p.id = auth.uid();
  if company is null or coalesce(cardinality(target_vessel_ids), 0) = 0 then return '{}'::jsonb; end if;

  select array_agg(distinct perm.module_key)
    into modules
  from public.user_roles r
  join public.role_module_permissions perm on perm.role_key = r.role_key and perm.is_visible
  where r.company_id = company and r.user_id = auth.uid()
    and r.role_key in ('admin','direction','armement','capitaine','marin');
  if modules is null or not ('home' = any(modules)) then return '{}'::jsonb; end if;

  office := public.has_company_role(company, array['admin','direction','armement']);
  if not office then allowed := private.assigned_vessel_read_scope(company); end if;
  select array_agg(v.id order by v.id) into vessel_ids
  from public.vessels v
  where v.id = any(target_vessel_ids) and v.company_id = company and v.active and v.asset_kind = 'vessel'
    and (office or v.id = any(allowed));
  if vessel_ids is null then return '{}'::jsonb; end if;

  if 'humanResources' = any(modules) then
    hr := private.radar_hr_scores(company, vessel_ids, today);
  end if;
  if 'emergencyExercises' = any(modules) then
    exercises := private.radar_exercise_scores(company, vessel_ids, today);
  end if;
  if modules && array['internalAudits','certificates','purchaseRequests','procedures'] then
    operations := private.radar_operational_scores(company, vessel_ids, today);
  end if;

  -- Only aggregate projections of authorized modules leave the private schema.
  select jsonb_object_agg(k,
    coalesce(hr->k, '{}'::jsonb) || coalesce(exercises->k, '{}'::jsonb)
    || case when 'internalAudits' = any(modules) then jsonb_build_object('internalAudits',operations->k->'internalAudits') else '{}'::jsonb end
    || case when 'certificates' = any(modules) then jsonb_build_object('fleet',operations->k->'fleet') else '{}'::jsonb end
    || case when 'purchaseRequests' = any(modules) then jsonb_build_object('purchases',operations->k->'purchases') else '{}'::jsonb end
    || case when 'procedures' = any(modules) then jsonb_build_object('procedures',operations->k->'procedures') else '{}'::jsonb end)
  into output from (select unnest(vessel_ids)::text as k) ids;
  return output;
end;
$$;
revoke all on function private.vessel_radar_scores(bigint[]) from public, anon, authenticated;
grant execute on function private.vessel_radar_scores(bigint[]) to authenticated;

create function public.vessel_radar_scores(target_vessel_ids bigint[])
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.vessel_radar_scores(target_vessel_ids);
$$;
revoke all on function public.vessel_radar_scores(bigint[]) from public, anon, authenticated;
grant execute on function public.vessel_radar_scores(bigint[]) to authenticated;
notify pgrst, 'reload schema';
