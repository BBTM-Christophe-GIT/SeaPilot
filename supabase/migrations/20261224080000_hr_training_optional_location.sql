-- Training and certificate appointments can be confirmed before a venue is known.
-- Keep the existing empty string default and the 500-character limit.
alter table public.hr_action_plans
  drop constraint hr_action_plans_booking_check,
  add constraint hr_action_plans_booking_check check (
    status <> 'planned' or (
      scheduled_on is not null
      and (kind in ('training', 'certificate') or length(btrim(location)) > 0)
    )
  );

-- The public radar wrapper resolves the authorized company and units before
-- calling this helper. Like the office radar, the score covers every watch.
create or replace function private.radar_hr_scores(p_company bigint, p_vessels bigint[], p_today date)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with requested as (
    select distinct vessel_id
    from unnest(p_vessels) as vessel(vessel_id)
    where vessel_id is not null
  ), calendar as (
    select extract(year from p_today)::integer as year,
      make_date(extract(year from p_today)::integer, 1, 1) as first_day,
      make_date(extract(year from p_today)::integer, 12, 31) as last_day
  ), unit_people as (
    select distinct assignment.vessel_id, member.person_id
    from requested
    join public.planning_assignments assignment using (vessel_id)
    cross join lateral (values (assignment.crew_person_id), (assignment.captain_person_id)) as member(person_id)
    where assignment.company_id = p_company and member.person_id > 0
      and assignment.confirmation_status <> 'cancelled'
      and p_today between assignment.starts_on and assignment.ends_on
  ), employed_people as (
    select person.id,
      lower(regexp_replace(normalize(
        coalesce(person.grade_label, '') || ' ' || coalesce(person.role_label, '') || ' ' || coalesce(person.function_label, ''), NFD
      ), U&'[\0300-\036f]', '', 'g')) !~ '(sedentaire|direction|yard manager|stagiaire)' as needs_medical_visit
    from (select distinct person_id from unit_people) member
    join public.people person on person.id = member.person_id and person.company_id = p_company
    where case when person.employment_periods = '[]'::jsonb then
      person.hired_on <= p_today and (person.departed_on is null or person.departed_on > p_today)
    else exists (
      select 1
      from jsonb_array_elements(person.employment_periods) as period(value)
      where (period.value->>'hiredOn')::date <= p_today
        and (nullif(period.value->>'departedOn', '') is null or nullif(period.value->>'departedOn', '')::date > p_today)
    ) end
  ), documents as (
    select document.id, document.person_id, document.expires_on,
      coalesce(nullif(document.category_key, ''), 'administrative') as category,
      document.medical_unfit is true as unfit,
      case
        when document.status = 'missing' then 'missing'
        when document.expires_on < p_today then 'expired'
        when document.expires_on <= p_today + 90 then 'renew_due'
        when document.status in ('valid', 'renew_due', 'expired', 'pending_validation') then document.status
        else 'valid'
      end as status
    from employed_people
    join public.hr_documents document on document.person_id = employed_people.id and document.company_id = p_company
  ), actions as (
    select action.person_id, action.document_id, action.kind, action.due_on, action.scheduled_on, action.completed_on,
      action.status = 'planned'
        and (action.kind in ('training', 'certificate') or action.location ~ '[^[:space:]]')
        and coalesce(action.scheduled_end_on, action.scheduled_on) >= p_today as booked,
      action.status = 'completed' and action.completed_on <= p_today as completed
    from employed_people
    join public.hr_action_plans action on action.person_id = employed_people.id and action.company_id = p_company
    where action.status <> 'cancelled'
      and (action.document_id is null or exists (select 1 from documents where documents.id = action.document_id))
  ), document_appointments as (
    select document_id, min(scheduled_on) as scheduled_on
    from actions
    where document_id is not null and booked
    group by document_id
  ), document_scores as (
    select document.person_id,
      bool_or(document.category = 'medical_visit' and not document.unfit
        and document.status in ('valid', 'renew_due')) as medically_compliant,
      count(*) filter (where document.category not in ('medical_visit', 'administrative', 'annual_review')) as certificates,
      count(*) filter (where document.category not in ('medical_visit', 'administrative', 'annual_review')
        and document.status not in ('expired', 'renew_due', 'missing')) as valid_certificates,
      count(*) filter (where document.due) as due_documents,
      count(*) filter (where document.due and appointment.scheduled_on is not null
        and (document.expires_on is null or appointment.scheduled_on <= document.expires_on)) as booked_documents
    from (
      select documents.*, category not in ('administrative', 'annual_review')
        and (status in ('expired', 'renew_due', 'missing') or unfit) as due
      from documents
    ) document
    left join document_appointments appointment on appointment.document_id = document.id
    group by document.person_id
  ), action_scores as (
    select action.person_id,
      count(*) filter (where action.relevant) as due_actions,
      count(*) filter (where action.relevant and action.booked
        and (action.due_on is null or action.scheduled_on <= action.due_on)) as booked_actions,
      bool_or(action.kind = 'annual_review' and action.completed and action.completed_on >= calendar.first_day) as annual_done,
      min(action.scheduled_on) filter (where action.kind = 'annual_review'
        and action.booked and action.scheduled_on between calendar.first_day and calendar.last_day) as next_review
    from (
      select actions.*, document_id is null and kind <> 'annual_review' and not completed
        and (due_on is null or due_on <= p_today + 90) as relevant
      from actions
    ) action
    cross join calendar
    group by action.person_id
  ), annual_documents as (
    select distinct on (document.person_id) document.person_id, document.expires_on
    from documents document
    cross join calendar
    where document.category = 'annual_review' and document.expires_on between calendar.first_day and calendar.last_day
    order by document.person_id, document.id
  ), people_scores as (
    select person.id, person.needs_medical_visit,
      coalesce(doc.medically_compliant, false) as medically_compliant,
      coalesce(doc.certificates, 0) as certificates,
      coalesce(doc.valid_certificates, 0) as valid_certificates,
      coalesce(doc.due_documents, 0) + coalesce(action.due_actions, 0) as due_actions,
      coalesce(doc.booked_documents, 0) + coalesce(action.booked_actions, 0) as booked_actions,
      case
        when action.annual_done or (review.starts_on <= p_today
          and (review.validated_on <= p_today or review.status = 'archived')) then 1
        when action.next_review <= review.due_on or (
          review.status in ('scheduled', 'collaborator_submitted', 'awaiting_signature')
          and review.starts_on between greatest(p_today, calendar.first_day) and calendar.last_day
          and review.starts_on <= review.due_on
          and (review.meeting_location ~ '[^[:space:]]' or review.video_url ~ '[^[:space:]]' or review.meeting_mode = 'video')
        ) then 0.5
        else 0
      end as annual_progress
    from employed_people person
    cross join calendar
    left join document_scores doc on doc.person_id = person.id
    left join action_scores action on action.person_id = person.id
    left join annual_documents annual_doc on annual_doc.person_id = person.id
    left join public.annual_reviews annual on annual.company_id = p_company
      and annual.employee_person_id = person.id and annual.review_year = calendar.year
    -- PostgREST supplies these timestamps in UTC. The browser uses their date prefix.
    cross join lateral (
      select (annual.starts_at at time zone 'UTC')::date as starts_on,
        (annual.manager_validated_at at time zone 'UTC')::date as validated_on,
        coalesce(annual.due_on, annual_doc.expires_on, calendar.last_day) as due_on,
        annual.status, annual.meeting_location, annual.video_url, annual.meeting_mode
    ) review
  ), unit_totals as (
    select requested.vessel_id,
      count(person.id) as people,
      count(*) filter (where person.needs_medical_visit) as medical_total,
      count(*) filter (where person.needs_medical_visit and person.medically_compliant) as medical_compliant,
      sum(person.certificates) as certificates,
      sum(person.valid_certificates) as valid_certificates,
      sum(person.due_actions) as due_actions,
      sum(person.booked_actions) as booked_actions,
      sum(person.annual_progress) as annual_progress
    from requested
    left join unit_people using (vessel_id)
    left join people_scores person on person.id = unit_people.person_id
    group by requested.vessel_id
  )
  select coalesce(jsonb_object_agg(unit.vessel_id::text,
    jsonb_build_object('humanResources', jsonb_build_object('score', weighted.score, 'people', unit.people))), '{}'::jsonb)
  from unit_totals unit
  cross join lateral (
    -- Round each ratio first and redistribute the weight of missing criteria.
    select round(sum(criterion.score * criterion.weight)
      / nullif(sum(criterion.weight) filter (where criterion.score is not null), 0)) as score
    from (values
      (30, round(100.0 * unit.medical_compliant / nullif(unit.medical_total, 0))),
      (25, round(100.0 * unit.valid_certificates / nullif(unit.certificates, 0))),
      (20, round(100.0 * unit.booked_actions / nullif(unit.due_actions, 0))),
      (25, round(100.0 * unit.annual_progress / nullif(unit.people, 0)))
    ) criterion(weight, score)
  ) weighted;
$$;

revoke all on function private.radar_hr_scores(bigint, bigint[], date) from public, anon, authenticated;

notify pgrst, 'reload schema';
