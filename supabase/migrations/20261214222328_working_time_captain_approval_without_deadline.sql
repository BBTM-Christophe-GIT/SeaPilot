-- Keep approval of submitted days independent of the manual entry cutoff.
-- The caller still checks the assigned captain, status, signatures and evidence.
create or replace function public.working_time_captain_approval_date_allowed(p_local_work_date date)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(p_local_work_date <= (statement_timestamp() at time zone 'Europe/Paris')::date, false);
$$;

comment on function public.working_time_captain_approval_date_allowed(date) is
  'Submitted days can be approved and justified by their assigned captain without a lookback limit, through today in Europe/Paris. Manual entry deadlines are unchanged.';
