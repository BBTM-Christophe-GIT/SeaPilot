-- Preserve the grid's normal trimming, splitting, lock checks and audit trail.
-- If the original clock times cannot form a positive single-day interval
-- (in particular midnight to midnight), keep the day until its last instant.
do $patch$
declare
  definition text := replace(pg_get_functiondef('public.remove_planning_grid_cells(jsonb,text)'::regprocedure), chr(13), '');
  previous_end constant text := $old$(range_end + ((target_assignment.ends_at at time zone 'Europe/Paris')::time)) at time zone 'Europe/Paris'$old$;
  guarded_end constant text := $new$(range_end + case
                when range_start = range_end and (target_assignment.ends_at at time zone 'Europe/Paris')::time
                  <= (target_assignment.starts_at at time zone 'Europe/Paris')::time
                  then time '23:59:59.999999'
                else (target_assignment.ends_at at time zone 'Europe/Paris')::time
              end) at time zone 'Europe/Paris'$new$;
begin
  if position(guarded_end in definition) = 0 then
    if array_length(string_to_array(definition, previous_end), 1) <> 3 then
      raise exception 'Unexpected planning grid splitter definition';
    end if;
    execute replace(definition, previous_end, guarded_end);
  end if;
end;
$patch$;

-- Recheck the live HR dates and each day at sea before applying the exact
-- selection that the operator confirmed. No HR content enters the audit log.
create or replace function public.remove_planning_training_sea_days(
  p_person_id bigint, p_action_ids bigint[], p_cells jsonb
) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  company bigint := public.current_planning_company_id();
  item record;
  source_person bigint;
  source_vessel bigint;
  source_name text;
  day_status text;
  daily_override text;
  approved jsonb := '[]'::jsonb;
  result jsonb;
begin
  if company is null or p_person_id is null or coalesce(cardinality(p_action_ids),0) = 0
    or jsonb_typeof(p_cells) is distinct from 'array' or jsonb_array_length(p_cells) not between 1 and 744 then
    raise exception 'PLANNING_TRAINING_INVALID' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(company::text || ':planning-grid', 0));
  -- Lock the source appointments in a stable order. Apply both HR RLS and the
  -- planning calendar's narrower company, profile, kind and visibility rules.
  perform 1 from public.hr_action_plans a
    where a.company_id = company and a.person_id = p_person_id and a.id = any(p_action_ids)
    order by a.id for share;
  if exists (
    select 1 from jsonb_array_elements(p_cells) c
    where not exists (
      select 1 from public.planning_hr_trainings() t
      where t.person_id = p_person_id and t.id = any(p_action_ids)
        and (c ->> 'workDate')::date between t.starts_on and t.ends_on
    )
  ) then
    raise exception 'PLANNING_TRAINING_CHANGED';
  end if;

  for item in
    select * from jsonb_to_recordset(p_cells) as c("eventKind" text, "eventId" bigint, "vesselId" bigint, "workDate" date)
    order by "eventKind", "eventId", "workDate"
  loop
    source_name := null;
    if item."eventKind" = 'assignment' then
      select a.crew_person_id, a.vessel_id, a.status_label into source_person, source_vessel, day_status
      from public.planning_assignments a
      where a.company_id = company and a.id = item."eventId" and a.confirmation_status <> 'cancelled'
        and item."workDate" between a.starts_on and a.ends_on
      for update;
      if not found then raise exception 'PLANNING_TRAINING_CHANGED'; end if;

      select d.sailor_status into daily_override from public.planning_days d
      where d.company_id = company and d.slot365 = 'assignment:' || item."eventId"::text
        and d.work_date = item."workDate" and d.source_label = 'seapilot-assignment-note'
      order by d.updated_at desc, d.id desc limit 1 for update;
      if found then day_status := daily_override; end if;
      -- A later replacement of just part of the duty takes priority on those dates.
      if exists (
        select 1 from public.planning_assignments a
        join public.planning_assignments newer on newer.company_id = a.company_id
          and newer.crew_person_id = a.crew_person_id and newer.vessel_id = a.vessel_id
          and newer.confirmation_status <> 'cancelled' and item."workDate" between newer.starts_on and newer.ends_on
          and (newer.updated_at, newer.id) > (a.updated_at, a.id)
        where a.id = item."eventId" and a.company_id = company
      ) then raise exception 'PLANNING_TRAINING_CHANGED'; end if;
    elsif item."eventKind" = 'period' then
      select p.person_id, p.vessel_id, p.crew_name, p.sailor_status
        into source_person, source_vessel, source_name, day_status
      from public.planning_periods p
      where p.company_id = company and p.id = item."eventId" and item."workDate" between p.starts_on and p.ends_on
      for update;
      if not found then raise exception 'PLANNING_TRAINING_CHANGED'; end if;
    elsif item."eventKind" = 'day' then
      select d.person_id, d.vessel_id, d.crew_name, coalesce(nullif(d.sailor_status,''),d.day_status)
        into source_person, source_vessel, source_name, day_status
      from public.planning_days d
      where d.company_id = company and d.id = item."eventId" and d.work_date = item."workDate"
        and d.source_label not in ('seapilot-assignment-note','seapilot-vessel-location')
      for update;
      if not found then raise exception 'PLANNING_TRAINING_CHANGED'; end if;
    else
      raise exception 'PLANNING_TRAINING_INVALID' using errcode = '22023';
    end if;

    -- Historical imports may have no person ID. Match only a unique full name.
    if source_person is null and nullif(btrim(source_name), '') is not null then
      select min(p.id) into source_person from public.people p
      where p.company_id = company
        and upper(regexp_replace(normalize(concat_ws(' ',p.first_name,p.last_name), NFD),'[^A-Za-z0-9]+','','g'))
          = upper(regexp_replace(normalize(source_name, NFD),'[^A-Za-z0-9]+','','g'))
      having count(*) = 1;
    end if;
    day_status := upper(regexp_replace(normalize(coalesce(day_status,''), NFD),'[^A-Za-z0-9]+','','g'));
    if source_person is distinct from p_person_id
      or (source_vessel is not null and source_vessel is distinct from item."vesselId")
      or (item."eventKind" <> 'assignment' and exists (
        select 1 from public.planning_assignments a
        where a.company_id = company and a.crew_person_id = source_person
          and a.vessel_id = coalesce(source_vessel, item."vesselId")
          and a.confirmation_status <> 'cancelled' and item."workDate" between a.starts_on and a.ends_on
      ))
      or (day_status not in ('ENMER','TRAVAILLE','') and day_status not like '%EMBAR%') then
      raise exception 'PLANNING_TRAINING_CHANGED';
    end if;
    approved := approved || jsonb_build_array(jsonb_build_object(
      'assignmentId', case when item."eventKind" = 'assignment' then item."eventId" end,
      'eventKind', item."eventKind", 'eventId', item."eventId", 'workDate', item."workDate"
    ));
  end loop;

  result := public.resolve_planning_grid_conflict_cells(approved, 'Formation RH – retrait des jours en mer en conflit');
  if (result->>'deletedCells')::integer is distinct from jsonb_array_length(approved) then
    raise exception 'PLANNING_TRAINING_CHANGED';
  end if;
  return result;
end;
$$;
revoke all on function public.remove_planning_training_sea_days(bigint,bigint[],jsonb) from public, anon;
grant execute on function public.remove_planning_training_sea_days(bigint,bigint[],jsonb) to authenticated;
notify pgrst, 'reload schema';
