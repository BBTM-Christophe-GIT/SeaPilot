-- Both RPCs share the same authorization and intervention checks. The action
-- comes from the wrapper, never from a nullable client-supplied visit ID.
create function private.write_fleet_certificate_visit(
  p_create boolean, p_visit_id bigint, p_expected_updated_at timestamptz,
  p_certificate_id bigint, p_scheduled_start timestamptz, p_scheduled_end timestamptz,
  p_location text, p_purpose text, p_notes text, p_assignments jsonb
)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  target_company_id bigint := public.current_planning_company_id();
  target_visit_id bigint := p_visit_id;
  current_visit public.fleet_certificate_visits%rowtype;
  assignment jsonb;
  target_provider_id bigint;
  target_specialty_id bigint;
  target_contact_id bigint;
  intervention_start timestamptz;
  intervention_end timestamptz;
  assignment_id bigint;
  retained_ids bigint[] := '{}';
begin
  if target_company_id is null or not public.has_any_role(array['admin', 'direction', 'armement']) then
    raise exception using errcode = '42501', message = 'FLEET_CERTIFICATE_VISIT_PERMISSION_DENIED';
  end if;

  perform 1 from public.fleet_certificates
  where id = p_certificate_id and company_id = target_company_id for share;
  if not found then
    raise exception using errcode = '42501', message = 'FLEET_CERTIFICATE_VISIT_PERMISSION_DENIED';
  end if;

  if not p_create then
    select * into current_visit from public.fleet_certificate_visits
    where id = p_visit_id and company_id = target_company_id and certificate_id = p_certificate_id
    for update;
    if not found then
      raise exception using errcode = '42501', message = 'FLEET_CERTIFICATE_VISIT_PERMISSION_DENIED';
    end if;
    if current_visit.status not in ('planned', 'confirmed') then
      raise exception using errcode = '22023', message = 'FLEET_CERTIFICATE_VISIT_NOT_EDITABLE';
    end if;
    if current_visit.updated_at is distinct from p_expected_updated_at then
      -- A stale form needs fresh user input. Do not trigger an automatic
      -- transaction retry by reporting a database serialization failure.
      raise exception using errcode = 'PT409', message = 'FLEET_CERTIFICATE_VISIT_CONFLICT';
    end if;
  end if;

  if p_scheduled_start is null or p_scheduled_end is null
    or not isfinite(p_scheduled_start) or not isfinite(p_scheduled_end)
    or p_scheduled_end < p_scheduled_start
    or length(coalesce(p_location, '')) > 250
    or length(coalesce(p_purpose, '')) > 250
    or length(coalesce(p_notes, '')) > 2000
    or jsonb_typeof(p_assignments) is distinct from 'array'
    or jsonb_array_length(p_assignments) not between 1 and 10 then
    raise exception using errcode = '22023', message = 'FLEET_CERTIFICATE_VISIT_INVALID';
  end if;

  if p_create then
    insert into public.fleet_certificate_visits (
      company_id, certificate_id, scheduled_start, scheduled_end, location, purpose, notes
    ) values (
      target_company_id, p_certificate_id, p_scheduled_start, p_scheduled_end,
      btrim(coalesce(p_location, '')), btrim(coalesce(p_purpose, '')), btrim(coalesce(p_notes, ''))
    ) returning id into target_visit_id;
  else
    update public.fleet_certificate_visits
    set scheduled_start = p_scheduled_start, scheduled_end = p_scheduled_end,
        location = btrim(coalesce(p_location, '')), purpose = btrim(coalesce(p_purpose, '')),
        notes = btrim(coalesce(p_notes, '')),
        updated_at = greatest(clock_timestamp(), current_visit.updated_at + interval '1 microsecond')
    where id = target_visit_id and company_id = target_company_id;
  end if;

  for assignment in select value from jsonb_array_elements(p_assignments)
  loop
    target_provider_id := nullif(assignment ->> 'providerId', '')::bigint;
    target_specialty_id := nullif(assignment ->> 'specialtyId', '')::bigint;
    target_contact_id := nullif(assignment ->> 'contactId', '')::bigint;
    intervention_start := nullif(assignment ->> 'scheduledStart', '')::timestamptz;
    intervention_end := nullif(assignment ->> 'scheduledEnd', '')::timestamptz;

    if intervention_start is null or intervention_end is null
      or intervention_end < intervention_start
      or intervention_start < p_scheduled_start or intervention_end > p_scheduled_end then
      raise exception using errcode = '22023', message = 'FLEET_CERTIFICATE_VISIT_SCHEDULE_INVALID';
    end if;

    if not exists (
      select 1 from public.service_providers provider
      join public.service_provider_specialties specialty on specialty.provider_id = provider.id
        and specialty.company_id = provider.company_id and specialty.active
      where provider.id = target_provider_id and provider.company_id = target_company_id
        and provider.active and provider.merged_into_provider_id is null
        and specialty.id = target_specialty_id
      for share of provider, specialty
    ) or (target_contact_id is not null and not exists (
      select 1 from public.service_provider_contacts contact
      where contact.id = target_contact_id and contact.provider_id = target_provider_id
        and contact.company_id = target_company_id and contact.active
      for share
    )) then
      raise exception using errcode = '22023', message = 'FLEET_CERTIFICATE_VISIT_PROVIDER_INVALID';
    end if;

    -- Retain the identity and creation time of every unchanged provider/specialty pair.
    insert into public.fleet_certificate_visit_providers as existing (
      company_id, visit_id, provider_id, specialty_id, contact_id, scheduled_start, scheduled_end
    ) values (
      target_company_id, target_visit_id, target_provider_id, target_specialty_id, target_contact_id,
      intervention_start, intervention_end
    ) on conflict (visit_id, provider_id, specialty_id) do update
      set contact_id = excluded.contact_id, scheduled_start = excluded.scheduled_start,
          scheduled_end = excluded.scheduled_end
      where existing.company_id = excluded.company_id
    returning id into assignment_id;
    if not found then
      raise exception using errcode = '42501', message = 'FLEET_CERTIFICATE_VISIT_PERMISSION_DENIED';
    end if;
    if assignment_id = any(retained_ids) then
      raise exception using errcode = '22023', message = 'FLEET_CERTIFICATE_VISIT_DUPLICATE_PROVIDER';
    end if;
    retained_ids := array_append(retained_ids, assignment_id);

    -- Certificate-level links can be shared by other visits and survive an edit.
    insert into public.fleet_certificate_provider_links (
      company_id, certificate_id, provider_id, specialty_id
    ) values (
      target_company_id, p_certificate_id, target_provider_id, target_specialty_id
    ) on conflict (certificate_id, provider_id, specialty_id) do nothing;
  end loop;

  if not p_create then
    delete from public.fleet_certificate_visit_providers
    where visit_id = target_visit_id and company_id = target_company_id and id <> all(retained_ids);
  end if;
  return target_visit_id;
exception
  when invalid_text_representation or numeric_value_out_of_range then
    raise exception using errcode = '22023', message = 'FLEET_CERTIFICATE_VISIT_PROVIDER_INVALID';
  when invalid_datetime_format or datetime_field_overflow or invalid_time_zone_displacement_value then
    raise exception using errcode = '22023', message = 'FLEET_CERTIFICATE_VISIT_SCHEDULE_INVALID';
end;
$$;

revoke all on function private.write_fleet_certificate_visit(
  boolean, bigint, timestamptz, bigint, timestamptz, timestamptz, text, text, text, jsonb
) from public, anon, authenticated;

-- CREATE OR REPLACE keeps the original signature, owner and execute grants.
create or replace function public.save_fleet_certificate_visit(
  p_certificate_id bigint, p_scheduled_start timestamptz, p_scheduled_end timestamptz,
  p_location text, p_purpose text, p_notes text, p_assignments jsonb
)
returns bigint
language sql
security definer
set search_path = ''
as $$
  select private.write_fleet_certificate_visit(
    true, null, null, p_certificate_id, p_scheduled_start, p_scheduled_end,
    p_location, p_purpose, p_notes, p_assignments
  );
$$;

create function public.update_fleet_certificate_visit(
  p_visit_id bigint, p_expected_updated_at timestamptz,
  p_certificate_id bigint, p_scheduled_start timestamptz, p_scheduled_end timestamptz,
  p_location text, p_purpose text, p_notes text, p_assignments jsonb
)
returns bigint
language sql
security definer
set search_path = ''
as $$
  select private.write_fleet_certificate_visit(
    false, p_visit_id, p_expected_updated_at, p_certificate_id, p_scheduled_start, p_scheduled_end,
    p_location, p_purpose, p_notes, p_assignments
  );
$$;

revoke all on function public.update_fleet_certificate_visit(
  bigint, timestamptz, bigint, timestamptz, timestamptz, text, text, text, jsonb
) from public, anon;
grant execute on function public.update_fleet_certificate_visit(
  bigint, timestamptz, bigint, timestamptz, timestamptz, text, text, text, jsonb
) to authenticated;

notify pgrst, 'reload schema';
