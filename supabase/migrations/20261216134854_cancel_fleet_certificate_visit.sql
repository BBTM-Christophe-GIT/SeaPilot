-- Cancelling keeps the original intervention schedule, assignments, provider
-- links and document renewal (planned_on) available for historical reference.
create function public.cancel_fleet_certificate_visit(
  p_visit_id bigint,
  p_expected_updated_at timestamptz
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_company_id bigint := public.current_planning_company_id();
  current_visit public.fleet_certificate_visits%rowtype;
begin
  if target_company_id is null or not public.has_any_role(array['admin', 'direction', 'armement']) then
    raise exception using errcode = '42501', message = 'FLEET_CERTIFICATE_VISIT_PERMISSION_DENIED';
  end if;

  -- The row lock serializes cancellations with edits. Authenticate the visit
  -- against its certificate's company before disclosing its status.
  select v.* into current_visit
  from public.fleet_certificate_visits v
  join public.fleet_certificates c on c.id = v.certificate_id and c.company_id = v.company_id
  where v.id = p_visit_id and v.company_id = target_company_id
  for share of c for update of v;
  if not found then
    raise exception using errcode = '42501', message = 'FLEET_CERTIFICATE_VISIT_PERMISSION_DENIED';
  end if;
  if current_visit.status not in ('planned', 'confirmed') then
    raise exception using errcode = '22023', message = 'FLEET_CERTIFICATE_VISIT_NOT_EDITABLE';
  end if;
  if current_visit.updated_at is distinct from p_expected_updated_at then
    raise exception using errcode = 'PT409', message = 'FLEET_CERTIFICATE_VISIT_CONFLICT';
  end if;

  update public.fleet_certificate_visits
  set status = 'cancelled',
      updated_at = greatest(clock_timestamp(), current_visit.updated_at + interval '1 microsecond')
  where id = current_visit.id and company_id = target_company_id;
  return current_visit.id;
end;
$$;

revoke all on function public.cancel_fleet_certificate_visit(bigint, timestamptz) from public, anon;
grant execute on function public.cancel_fleet_certificate_visit(bigint, timestamptz) to authenticated;

notify pgrst, 'reload schema';
