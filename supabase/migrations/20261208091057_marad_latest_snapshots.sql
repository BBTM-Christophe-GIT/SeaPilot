create function marad_private.latest_snapshots(target_company_id bigint)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  allowed_ids bigint[] := private.get_marad_vessel_settings(target_company_id);
begin
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'vesselId', allowed.vessel_id, 'checkedAt', snapshot.checked_at,
      'jobs', snapshot.jobs, 'parts', snapshot.parts
    ) order by allowed.vessel_id), '[]'::jsonb)
    from unnest(allowed_ids) as allowed(vessel_id)
    cross join lateral (
      select checked_at, jobs, parts
      from marad_private.daily_snapshots
      where company_id = target_company_id and vessel_id = allowed.vessel_id
      order by observed_on desc
      limit 1
    ) snapshot
  );
end;
$$;

create function public.get_marad_latest_snapshots(target_company_id bigint)
returns jsonb
language sql stable security invoker set search_path = ''
as $$ select marad_private.latest_snapshots(target_company_id); $$;

revoke all on function marad_private.latest_snapshots(bigint), public.get_marad_latest_snapshots(bigint)
from public, anon, authenticated, service_role;

grant execute on function marad_private.latest_snapshots(bigint), public.get_marad_latest_snapshots(bigint)
to authenticated;

notify pgrst, 'reload schema';
