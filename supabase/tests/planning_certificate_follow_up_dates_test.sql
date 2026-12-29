-- Exercise the installed checks on disposable tables without writing operational records.
begin;
create temporary table date_certificates(issued_on date, expires_on date, planned_on date, alarm_on date);
create temporary table date_assignments(starts_on date, ends_on date, starts_at timestamptz, ends_at timestamptz);
create temporary table date_cases(data jsonb, letter jsonb, letter_drafts jsonb default '{}');
create trigger check_disciplinary_dates before insert or update on date_cases
  for each row execute function private.check_disciplinary_dates();

do $$
declare
  item record;
  payload jsonb;
begin
  for item in
    select conrelid, pg_get_expr(conbin,conrelid) expression from pg_constraint
    where conname in ('fleet_certificates_civil_dates','planning_assignments_civil_dates','planning_assignments_civil_times')
  loop
    execute format('alter table %I add check (%s)',
      case when item.conrelid='public.fleet_certificates'::regclass then 'date_certificates' else 'date_assignments' end,
      item.expression);
  end loop;

  insert into date_certificates(issued_on,expires_on) values('2028-02-29','2029-02-28'),(null,null);
  begin
    update date_certificates set expires_on='20232-11-18';
    raise exception 'Five-digit expiry accepted';
  exception when check_violation then null; end;
  begin
    insert into date_certificates(issued_on,expires_on) values('2026-03-01','2026-02-28');
    raise exception 'Inverted certificate interval accepted';
  exception when check_violation then null; end;
  begin
    insert into date_assignments(starts_on) values('20232-11-18');
    raise exception 'Invalid assignment date accepted';
  exception when check_violation then null; end;
  begin
    insert into date_assignments(ends_at) values('infinity');
    raise exception 'Infinite assignment timestamp accepted';
  exception when check_violation then null; end;

  insert into date_cases(data) values('{"factsOn":"2028-02-29","knownOn":"","interviewAt":"2028-03-01T10:00"}');
  foreach payload in array array['{"factsOn":"2026-02-29"}'::jsonb,'{"interviewAt":"2028-02-29T24:60"}',
    '{"factsOn":"2026-12-21","knownOn":"2026-12-20"}','{"extraHolidays":"2026-01-01, 20232-11-18"}'] loop
    begin
      update date_cases set data=payload;
      raise exception 'Invalid preparation accepted';
    exception when check_violation then null; end;
  end loop;
  begin
    update date_cases set letter_drafts='{"notification":{"date":"2026-04-31"}}';
    raise exception 'Impossible hidden draft date accepted';
  exception when check_violation then null; end;
end $$;
select 'PASS: calendar dates, ordering, four-digit years, leap years, open drafts' as result;
rollback;
