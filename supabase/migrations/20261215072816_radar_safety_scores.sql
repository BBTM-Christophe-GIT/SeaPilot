-- Same access boundary as vessel_radar_scores. Only two rounded scores are
-- published. The HSE ledger, rates, event counts and hours remain private.
create function private.radar_safety_scores(target_vessel_ids bigint[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  company bigint;
  today date := (now() at time zone 'Europe/Paris')::date;
  first_day date := make_date(extract(year from today)::int, 1, 1);
  office boolean;
  modules text[];
  allowed bigint[];
  requested bigint[];
  output jsonb;
begin
  select c.id into company
  from public.profiles p
  join auth.users u on u.id = p.id and u.deleted_at is null and not coalesce(u.is_anonymous, false)
    and (u.banned_until is null or u.banned_until <= current_timestamp)
  join public.companies c on c.id = p.active_company_id and c.active
  join public.company_memberships m on m.user_id = p.id and m.company_id = c.id and m.active
  where p.id = auth.uid();
  if company is null then return '{}'::jsonb; end if;

  select array_agg(distinct perm.module_key) into modules
  from public.user_roles r
  join public.role_module_permissions perm on perm.role_key = r.role_key and perm.is_visible
  where r.company_id = company and r.user_id = auth.uid()
    and r.role_key in ('admin','direction','armement','capitaine','marin');
  if modules is null or not (modules @> array['home','emergencyExercises']) then return '{}'::jsonb; end if;

  office := public.has_company_role(company, array['admin','direction','armement']);
  if not office then allowed := private.assigned_vessel_read_scope(company); end if;
  select array_agg(v.id) into requested
  from public.vessels v
  where v.id = any(target_vessel_ids) and v.company_id = company and v.active
    and (office or (v.asset_kind = 'vessel' and v.id = any(allowed)));
  if not office and requested is null then return '{}'::jsonb; end if;

  -- Aggregate separately to avoid multiplying incidents by the number of shifts.
  -- Unassigned hours and accidents count toward the company scope only.
  with exposure as (
    select case when grouping(vessel_id) = 1 then 'scope' else vessel_id::text end as key,
      sum(exposure_seconds) / 3600.0 as hours
    from public.hse_exposure_hours
    where company_id = company and exposure_date between first_day and today
      and (office or vessel_id = any(requested))
    group by grouping sets ((), (vessel_id))
  ), incidents as (
    select vessel_id, lost_days
    from public.hse_safety_events
    where company_id = company and occurred_on between first_day and today
      and classification in ('FAT','LWDC') and (office or vessel_id = any(requested))
    union all
    -- Older actions may predate the HSE synchronization trigger. Count each
    -- one at most once, with the same Paris calendar day as the KPI report.
    select a.vessel_id, a.lost_days
    from public.action_items a
    join public.action_type_catalog t on t.company_id = a.company_id and t.type_key = a.action_type_key
    where a.company_id = company and t.hse_classification in ('FAT','LWDC')
      and coalesce((a.occurred_at at time zone 'Europe/Paris')::date, a.opened_on) between first_day and today
      and (office or a.vessel_id = any(requested))
      and not exists (select 1 from public.hse_safety_events e where e.company_id = company and e.action_item_id = a.id)
  ), accidents as (
    select case when grouping(vessel_id) = 1 then 'scope' else vessel_id::text end as key,
      count(*) as lti, sum(lost_days) as days
    from incidents
    group by grouping sets ((), (vessel_id))
  )
  -- CNAM 2024, NAF 5010Z + 5020Z, all CTN. The unit factors cancel
  -- when dividing each measured rate by its reference. See safetyPerformance.ts.
  select coalesce(jsonb_object_agg(exposure.key, jsonb_build_object(
    'tfScore', round(greatest(0, 100 - 20 * coalesce(accidents.lti, 0)::numeric * 13482800 / (57 * exposure.hours))),
    'tgScore', round(greatest(0, 100 - 20 * coalesce(accidents.days, 0) * 13482800 / (3774 * exposure.hours)))
  )), '{}'::jsonb) into output
  from exposure left join accidents using (key)
  where exposure.hours > 0 and (exposure.key = 'scope' or exposure.key = any(requested::text[]));
  return output;
end;
$$;
revoke all on function private.radar_safety_scores(bigint[]) from public, anon, authenticated;
grant execute on function private.radar_safety_scores(bigint[]) to authenticated;

create function public.radar_safety_scores(target_vessel_ids bigint[])
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.radar_safety_scores(target_vessel_ids);
$$;
revoke all on function public.radar_safety_scores(bigint[]) from public, anon, authenticated;
grant execute on function public.radar_safety_scores(bigint[]) to authenticated;
notify pgrst, 'reload schema';
