-- Planning includes the departure day. Keep each gap between contracts intact.
create function private.planning_employment_dates(periods jsonb, hired date, departed date)
returns datemultirange
language sql stable security invoker set search_path = ''
as $$
  select coalesce(
    range_agg(daterange((period->>'hiredOn')::date, nullif(period->>'departedOn', '')::date, '[]')),
    datemultirange(daterange(hired, departed, '[]'))
  )
  from jsonb_array_elements(periods) period;
$$;

revoke all on function private.planning_employment_dates(jsonb,date,date) from public, anon;
grant execute on function private.planning_employment_dates(jsonb,date,date) to authenticated;

-- Only replace the date predicates. Preserve company scope, RLS, locks and the
-- other controls accumulated by each RPC since its original definition.
do $migration$
declare
  patch record;
  definition text;
begin
  for patch in select * from (values
    ('public.add_planning_board_row_for_month(bigint,text,bigint,date)'::regprocedure,
      $old$(target_person.hired_on is not null and target_person.hired_on > reference_month_end)
    or (target_person.departed_on is not null and target_person.departed_on < reference_month_start)$old$,
      $new$not (private.planning_employment_dates(target_person.employment_periods, target_person.hired_on, target_person.departed_on)
    && daterange(reference_month_start, reference_month_end, '[]'))$new$),
    ('public.apply_planning_grid_cells(jsonb)'::regprocedure,
      $old$(person.hired_on is null or person.hired_on <= target_date)
      and (person.departed_on is null or person.departed_on >= target_date)$old$,
      $new$private.planning_employment_dates(person.employment_periods, person.hired_on, person.departed_on) @> target_date$new$),
    ('public.create_planning_board_assignments(bigint,text,date,date,jsonb)'::regprocedure,
      $old$(hired_on is null or hired_on <= p_ends_on)
        and (departed_on is null or departed_on >= p_starts_on)$old$,
      $new$private.planning_employment_dates(employment_periods, hired_on, departed_on)
            && daterange(p_starts_on, p_ends_on, '[]')$new$),
    ('public.enforce_planning_assignment_blockers()'::regprocedure,
      $old$(person_row.hired_on is not null and person_row.hired_on > new.ends_on)
    or (person_row.departed_on is not null and person_row.departed_on < new.starts_on)$old$,
      $new$not (private.planning_employment_dates(person_row.employment_periods, person_row.hired_on, person_row.departed_on)
      && daterange(new.starts_on, new.ends_on, '[]'))$new$),
    ('public.planning_resolve_generic_crew_row(bigint,integer,bigint,date)'::regprocedure,
      $old$(person.hired_on is not null and (period->>'startsOn')::date < person.hired_on)
        or (person.departed_on is not null and (period->>'endsOn')::date > person.departed_on)$old$,
      $new$not (private.planning_employment_dates(person.employment_periods, person.hired_on, person.departed_on)
        @> daterange((period->>'startsOn')::date, (period->>'endsOn')::date, '[]'))$new$)
  ) as patches(signature, old_guard, new_guard)
  loop
    definition := replace(pg_get_functiondef(patch.signature), chr(13), '');
    if strpos(definition, replace(patch.old_guard, chr(13), '')) = 0 then
      raise exception 'Missing employment guard in %', patch.signature;
    end if;
    execute replace(definition, replace(patch.old_guard, chr(13), ''), patch.new_guard);
  end loop;
end
$migration$;

notify pgrst, 'reload schema';
