begin;

select no_plan();

select ok(
  public.working_time_captain_approval_date_allowed(
    (statement_timestamp() at time zone 'Europe/Paris')::date - 730
  ),
  'captain approval has no lookback limit even after the manual entry cutoff'
);
select ok(
  public.working_time_captain_approval_date_allowed(
    (statement_timestamp() at time zone 'Europe/Paris')::date
  ),
  'captains may validate work dated today in Paris'
);
select ok(
  not public.working_time_captain_approval_date_allowed(
    (statement_timestamp() at time zone 'Europe/Paris')::date + 1
  ),
  'captains cannot validate future work dates'
);
select ok(
  not public.working_time_captain_approval_date_allowed(null),
  'a missing work date does not authorise captain validation'
);

select has_table(
  'public', 'working_time_day_approvals',
  'daily work-time workflow state is stored independently from the monthly register'
);
select has_table(
  'public', 'working_time_day_approval_events',
  'daily approval decisions retain an immutable audit stream'
);
select has_function(
  'public', 'submit_working_time_day', array['bigint', 'date'],
  'a sailor can submit one worked day'
);
select has_function(
  'public', 'validate_working_time_day', array['bigint'],
  'a planning captain can validate one submitted day'
);
select has_function(
  'public', 'validate_working_time_day_with_comment',
  array['bigint', 'text', 'text', 'text', 'text', 'text'],
  'a captain can atomically save the justification and validate a non-compliant day'
);
select has_column(
  'public', 'working_time_day_approvals', 'subject_signature_snapshot',
  'the subject signature is frozen independently'
);
select has_column(
  'public', 'working_time_day_approvals', 'approver_signature_snapshot',
  'the approver signature is frozen independently'
);
select has_function(
  'public', 'planning_status_is_working', array['text'],
  'planning duty statuses are normalised server-side'
);
select ok(
  has_function_privilege('authenticated', 'public.submit_working_time_day(bigint,date)', 'execute'),
  'authenticated sailors may invoke the daily submission RPC'
);
select ok(
  has_function_privilege('authenticated', 'public.validate_working_time_day(bigint)', 'execute'),
  'authenticated approvers may invoke the daily validation RPC'
);
select ok(
  not has_function_privilege('authenticated', 'public.approve_own_working_time_register(bigint,date)', 'execute'),
  'the former captain self-validation shortcut is no longer callable'
);
select ok(
  not has_function_privilege('authenticated', 'public.transition_working_time_register(bigint,text,text)', 'execute'),
  'clients cannot close or reopen an entire monthly register'
);
select ok(
  not has_table_privilege('authenticated', 'public.working_time_day_approvals', 'INSERT'),
  'clients cannot bypass daily workflow RPC checks'
);
select matches(
  pg_get_functiondef('public.working_time_day_violations(bigint,date)'::regprocedure),
  '(?is)working_time_calculation_windows.*working_time_intervals.*voided_at is null.*contributing_day.local_work_date = p_local_work_date',
  'a rolling-window breach is attached to the last contributing worked day'
);
select matches(
  pg_get_functiondef('public.validate_working_time_day(bigint)'::regprocedure),
  '(?is)is_hr_captain := .*working_time_captain_matches_day',
  'daily captain eligibility comes from the effective Captain duty and Planning board'
);
select matches(
  pg_get_functiondef('public.submit_working_time_day(bigint,date)'::regprocedure),
  '(?is)self_captain := public.working_time_captain_matches_day.*next_status := ''validated''',
  'an HR or temporary Capitaine can validate their own compliant signed day'
);
select matches(
  pg_get_functiondef('public.dpr_entry_context(date,bigint)'::regprocedure),
  '(?is)planning_status_is_working.*selected_crew.*matching_project',
  'DPR crew and project defaults are both derived from the selected Planning scope'
);

select * from finish();
rollback;
