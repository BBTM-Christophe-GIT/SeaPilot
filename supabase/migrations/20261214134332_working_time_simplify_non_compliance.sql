-- Keep the optional historical fields for existing records and clients.
alter table public.working_time_day_comments alter column comment drop not null;

create or replace function public.save_working_time_day_comment(
  p_register_id bigint,
  p_local_work_date date,
  p_cause_category text,
  p_operational_context text,
  p_immediate_action text,
  p_compensatory_rest_plan text,
  p_comment text
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_register public.working_time_registers%rowtype;
  saved_id bigint;
  operational_context_value text := trim(p_operational_context);
  immediate_action_value text := nullif(trim(p_immediate_action), '');
  compensatory_rest_value text := nullif(trim(p_compensatory_rest_plan), '');
  comment_value text := nullif(trim(p_comment), '');
begin
  if p_cause_category is null or p_cause_category not in (
    'unexpected_operation', 'safety_emergency', 'weather', 'handover',
    'breakdown_maintenance', 'understaffing', 'other'
  ) or length(coalesce(operational_context_value, '')) not between 2 and 4000 then
    raise exception using errcode = '22023', message = 'WORKING_TIME_NON_COMPLIANCE_DETAILS_REQUIRED.';
  end if;

  select * into target_register from public.working_time_registers where id = p_register_id for update;
  if target_register.id is null or not public.working_time_can_comment_register(p_register_id, p_local_work_date) then
    raise exception using errcode = '42501', message = 'WORKING_TIME_PERMISSION_DENIED: commentaire capitaine.';
  end if;
  if not public.working_time_day_has_non_compliance(p_register_id, p_local_work_date) then
    raise exception using errcode = '22023', message = 'WORKING_TIME_COMMENT_DAY_IS_COMPLIANT.';
  end if;

  select day_comment.id into saved_id
  from public.working_time_day_comments day_comment
  where day_comment.register_id = p_register_id
    and day_comment.local_work_date = p_local_work_date
    and day_comment.cause_category = p_cause_category
    and day_comment.operational_context = operational_context_value
    and (immediate_action_value is null or day_comment.immediate_action = immediate_action_value)
    and (compensatory_rest_value is null or day_comment.compensatory_rest_plan = compensatory_rest_value)
    and (comment_value is null or day_comment.comment = comment_value);
  if found then
    return saved_id;
  end if;

  insert into public.working_time_day_comments (
    company_id, register_id, person_id, local_work_date,
    cause_category, operational_context, immediate_action,
    compensatory_rest_plan, comment, authored_by, authored_by_person_id
  ) values (
    target_register.company_id, target_register.id, target_register.person_id,
    p_local_work_date, p_cause_category, operational_context_value,
    immediate_action_value, compensatory_rest_value, comment_value,
    (select auth.uid()), public.current_person_id()
  )
  on conflict (register_id, local_work_date) do update
  set cause_category = excluded.cause_category,
      operational_context = excluded.operational_context,
      immediate_action = coalesce(excluded.immediate_action, working_time_day_comments.immediate_action),
      compensatory_rest_plan = coalesce(excluded.compensatory_rest_plan, working_time_day_comments.compensatory_rest_plan),
      comment = coalesce(excluded.comment, working_time_day_comments.comment),
      authored_by = excluded.authored_by,
      authored_by_person_id = excluded.authored_by_person_id,
      updated_at = now()
  returning id into saved_id;
  return saved_id;
end;
$$;

-- Update just the completeness condition in the daily and legacy register validations.
do $migration$
declare
  target regprocedure;
  definition text;
  previous constant text := $old$        and length(trim(coalesce(day_comment.immediate_action, ''))) >= 2
        and length(trim(coalesce(day_comment.compensatory_rest_plan, ''))) >= 2
        and length(trim(day_comment.comment)) >= 2
$old$;
  candidate text;
begin
  foreach target in array array[
    'public.validate_working_time_day(bigint)'::regprocedure,
    'public.validate_working_time_register(bigint)'::regprocedure,
    'public.transition_working_time_register(bigint,text,text)'::regprocedure
  ] loop
    definition := replace(pg_get_functiondef(target), chr(13), '');
    -- The transition RPC predates the daily flow and indents this condition further.
    candidate := case when target = 'public.transition_working_time_register(bigint,text,text)'::regprocedure
      then replace(previous, '        and ', '          and ')
      else previous end;
    if (length(definition) - length(replace(definition, candidate, ''))) <> length(candidate) then
      raise exception 'Unexpected work time validation definition: %', target;
    end if;
    execute replace(definition, candidate, '');
  end loop;
end;
$migration$;
