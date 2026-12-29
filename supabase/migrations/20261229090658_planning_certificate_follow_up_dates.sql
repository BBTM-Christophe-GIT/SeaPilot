-- PostgreSQL accepts years beyond the four digits supported by SeaPilot.
-- NOT VALID checks all new writes while keeping existing anomalies readable.
set local lock_timeout = '2s';

alter table public.fleet_certificates add constraint fleet_certificates_civil_dates check (
  issued_on between date '0001-01-01' and date '9999-12-31'
  and expires_on between date '0001-01-01' and date '9999-12-31'
  and planned_on between date '0001-01-01' and date '9999-12-31'
  and alarm_on between date '0001-01-01' and date '9999-12-31'
  and issued_on <= expires_on
) not valid;
alter table public.fleet_certificate_versions add constraint fleet_certificate_versions_civil_dates check (
  issued_on between date '0001-01-01' and date '9999-12-31'
  and expires_on between date '0001-01-01' and date '9999-12-31'
  and issued_on <= expires_on
) not valid;
alter table public.hr_documents add constraint hr_documents_civil_dates check (
  issued_on between date '0001-01-01' and date '9999-12-31'
  and expires_on between date '0001-01-01' and date '9999-12-31'
  and issued_on <= expires_on
) not valid;

-- Preserve existing, more specific order, duration and nullability constraints.
do $$
declare
  target record;
  checks text;
begin
  for target in select * from (values
    ('planning_assignments', array['starts_on','ends_on']),
    ('planning_periods', array['starts_on','ends_on']),
    ('planning_projects', array['starts_on','ends_on']),
    ('planning_days', array['work_date','departure_on','disembark_on']),
    ('planning_rotation_series', array['starts_on']),
    ('planning_rotation_occurrences', array['starts_on','ends_on','rest_starts_on','rest_ends_on']),
    ('planning_work_rest_policies', array['effective_from','effective_to']),
    ('planning_manning_matrices', array['effective_from','effective_to']),
    ('planning_staffing_derogations', array['starts_on','ends_on']),
    ('planning_crew_balance_checkpoints', array['as_of']),
    ('fleet_certificate_renewal_events', array['planned_on']),
    ('fleet_certificate_findings', array['detected_on','treatment_due_on']),
    ('disciplinary_documents', array['document_date']),
    ('disciplinary_cases', array['case_date'])
  ) as entries(tbl, cols)
  loop
    select string_agg(format('%I between date ''0001-01-01'' and date ''9999-12-31''', col), ' and ')
      into checks from unnest(target.cols) col;
    if target.tbl in ('planning_manning_matrices','planning_work_rest_policies') then
      checks := checks || ' and effective_from <= effective_to';
    end if;
    execute format('alter table public.%I add constraint %I check (%s) not valid', target.tbl, target.tbl || '_civil_dates', checks);
  end loop;
end $$;

do $$
declare
  tbl text;
  start_col text;
  end_col text;
begin
  foreach tbl in array array['planning_assignments','planning_absences','planning_derogations',
    'fleet_certificate_visits','fleet_certificate_visit_providers']
  loop
    start_col := case when tbl like 'planning_%' then 'starts_at' else 'scheduled_start' end;
    end_col := case when tbl like 'planning_%' then 'ends_at' else 'scheduled_end' end;
    execute format('alter table public.%I add constraint %I check (
      %I >= timestamptz ''0001-01-01 00:00:00+00'' and %I < timestamptz ''10000-01-01 00:00:00+00''
      and %I >= timestamptz ''0001-01-01 00:00:00+00'' and %I < timestamptz ''10000-01-01 00:00:00+00''
      and %I <= %I) not valid',
      tbl, tbl || '_civil_times', start_col, start_col, end_col, end_col, start_col, end_col);
  end loop;
end $$;

-- UI dates embedded in drafts are strings. Parse in ISO form only, before storing
-- a draft. Preserve incomplete forms, where absence of a date is intentional.
create or replace function private.check_disciplinary_dates()
returns trigger language plpgsql set search_path = '' as $$
declare
  value text;
  appointment text := new.data->>'interviewAt';
begin
  for value in
    select unnest(array[new.data->>'factsOn', new.data->>'knownOn', new.data->>'summonsSentOn',
      new.data->>'summonsReceivedOn', new.data->>'notificationOn', new.letter->>'date'])
    union all select d.value->>'date' from jsonb_each(new.letter_drafts) d
    union all select regexp_split_to_table(new.data->>'extraHolidays', '[[:space:],;]+')
  loop
    if nullif(value, '') is null then continue; end if;
    if value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      raise exception 'Date invalide. Format attendu AAAA-MM-JJ.' using errcode = '23514';
    end if;
    perform value::date;
  end loop;
  if nullif(appointment, '') is not null then
    if appointment !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T([01][0-9]|2[0-3]):[0-5][0-9]$' then
      raise exception 'Vérifiez la date et l’heure de l’entretien.' using errcode = '23514';
    end if;
    perform left(appointment,10)::date;
  end if;
  if nullif(new.data->>'factsOn','') > nullif(new.data->>'knownOn','')
     or nullif(new.data->>'summonsSentOn','') > nullif(new.data->>'summonsReceivedOn','') then
    raise exception 'Les dates du dossier sont inversées.' using errcode = '23514';
  end if;
  return new;
exception when datetime_field_overflow or invalid_datetime_format then
  raise exception 'Date invalide. Vérifiez le jour, le mois et l’année.' using errcode = '23514';
end;
$$;
revoke all on function private.check_disciplinary_dates() from public, anon, authenticated;
create trigger check_disciplinary_dates before insert or update of data, letter, letter_drafts
  on public.disciplinary_cases for each row execute function private.check_disciplinary_dates();
