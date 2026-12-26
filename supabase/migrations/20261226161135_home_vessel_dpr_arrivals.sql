-- Resolve the entire visible fleet in one call. Both report and child RLS
-- apply as the connected user. Return only the port and its report date.
create function public.home_vessel_dpr_arrivals(p_vessel_ids bigint[])
returns table(vessel_id bigint, report_date date, port_name text)
language sql stable security invoker set search_path = '' as $$
  select distinct on (r.vessel_id) r.vessel_id, r.report_date, btrim(p.port_name)
  from public.dpr_reports r
  join public.dpr_port_calls p on p.dpr_id = r.id and p.company_id = r.company_id
  where r.vessel_id = any(p_vessel_ids)
    and r.status = 'validated' and r.deleted_at is null
    and r.report_date <= (statement_timestamp() at time zone 'Europe/Paris')::date
    and nullif(btrim(p.port_name), '') is not null
    -- A named stop without hours is valid. A departure alone isn't an arrival.
    and (p.arrival_at is not null or p.departure_at is null)
    and (p.arrival_at is null or p.arrival_at <= case when r.source_label = 'sharepoint'
      then statement_timestamp()
      else (statement_timestamp() at time zone 'Europe/Paris') at time zone 'UTC' end)
  order by r.vessel_id, r.report_date desc, (r.source_label <> 'sharepoint') desc,
    coalesce(r.validated_at, r.source_modified_at, r.submitted_at, r.created_at) desc,
    r.version_no desc, r.id desc, p.arrival_at desc nulls last, p.display_order desc, p.id desc;
$$;

revoke all on function public.home_vessel_dpr_arrivals(bigint[]) from public, anon, authenticated;
grant execute on function public.home_vessel_dpr_arrivals(bigint[]) to authenticated;
