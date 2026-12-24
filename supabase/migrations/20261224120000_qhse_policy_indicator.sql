-- Only the catalogue key belongs to the policy. Measurements stay in their source modules.
-- The same allowlist validates category assignments and display order.
create function qhse_policy_private.kpi_indicator_ids() returns text[]
language sql immutable security invoker set search_path='' as $$
  select array[
    'safety.tf', 'safety.tg', 'safety.trir', 'safety.far', 'safety.hours', 'safety.personDays', 'safety.lostDays',
    'safety.tri', 'safety.lti', 'safety.fat', 'safety.lwdc', 'safety.rwc', 'safety.mtc', 'safety.fac',
    'safety.nearMiss', 'safety.observations', 'safety.commuting', 'safety.exercises', 'safety.tbt', 'safety.open',
    'safety.overdue',
    'radar.emergencyExercises.tf', 'radar.emergencyExercises.tg', 'radar.emergencyExercises.emergencyExercises',
    'radar.emergencyExercises.lsa', 'radar.emergencyExercises.lsa:validity', 'radar.emergencyExercises.lsa:dates',
    'radar.emergencyExercises.pharmacy', 'radar.emergencyExercises.pharmacy:expiry',
    'radar.emergencyExercises.pharmacy:stock', 'radar.emergencyExercises.pharmacy:data',
    'radar.emergencyExercises.pharmacy:controls', 'radar.emergencyExercises.chemicals',
    'radar.emergencyExercises.chemicals:fds', 'radar.emergencyExercises.chemicals:storage',
    'brevet.effectif', 'brevet.revalidation', 'brevet.urgent', 'brevet.conformite', 'brevet.turnover',
    'brevet.anciennete', 'brevet.evolution', 'brevet.fonctions', 'brevet.ages', 'brevet.sorties',
    'training.month', 'training.renewals', 'training.people', 'training.medical', 'training.undated',
    'hr.headcount', 'hr.hires', 'hr.departures', 'hr.roles', 'hr.knownAge', 'hr.averageAge', 'hr.missingGender',
    'radar.humanResources.medical', 'radar.humanResources.certificates', 'radar.humanResources.planning',
    'radar.humanResources.reviews', 'radar.purchases.workflow', 'radar.internalAudits.cycles',
    'radar.internalAudits.findings', 'radar.fleet.documents', 'radar.procedures.reviews',
    'radar.lifting.lifting-controls', 'radar.lifting.towing-controls', 'radar.maintenance.jobs',
    'radar.maintenance.parts',
    'environment.water', 'environment.fuel', 'environment.solid', 'environment.liquid', 'environment.emitted',
    'environment.baseline', 'environment.avoided',
    'operations.calls', 'operations.duration', 'operations.average', 'operations.incomplete', 'operations.call14',
    'operations.call24', 'operations.standby',
    'governance.reviews', 'governance.respondents', 'governance.proposals', 'governance.discrimination',
    'governance.presence', 'governance.missions', 'governance.crew', 'governance.position',
    'governance.recognition'
  ]::text[];
$$;
revoke all on function qhse_policy_private.kpi_indicator_ids() from public, anon, authenticated;

-- Keep existing rows (including archived objectives) unlinked until an editor chooses a KPI.
alter table public.qhse_policy_objectives
  add column indicator_id text,
  add constraint qhse_policy_indicator_id check (indicator_id = any(qhse_policy_private.kpi_indicator_ids()));

-- Reuse the existing writer in one transaction. It checks active membership, company,
-- module, role, owner, archives and revision, locks the company and records history.
-- Keeping the old signatures also lets old clients edit without erasing a newer link.
create function qhse_policy_private.save_objective_indicator(
  p_id uuid, p_process_id uuid, p_title text, p_description text, p_owner_label text, p_due_on date,
  p_initial_progress numeric, p_expected_revision integer, p_owner_kind text,
  p_owner_person_id bigint, p_owner_vessel_id bigint, p_indicator_id text
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  company bigint := public.current_planning_company_id();
  target_id uuid;
begin
  target_id := qhse_policy_private.save_objective(
    p_id, p_process_id, p_title, p_description, p_owner_label, p_due_on, p_initial_progress,
    p_expected_revision, p_owner_kind, p_owner_person_id, p_owner_vessel_id
  );
  update public.qhse_policy_objectives set indicator_id = p_indicator_id
    where id = target_id and company_id = company;
  if not found then raise exception 'QHSE_POLICY_PERMISSION_DENIED' using errcode = '42501'; end if;
  return target_id;
end $$;

create function public.qhse_policy_save_objective_indicator(
  p_id uuid, p_process_id uuid, p_title text, p_description text, p_owner_label text, p_due_on date,
  p_initial_progress numeric, p_expected_revision integer, p_owner_kind text,
  p_owner_person_id bigint, p_owner_vessel_id bigint, p_indicator_id text
) returns uuid language sql security invoker set search_path='' as $$
  select qhse_policy_private.save_objective_indicator(
    p_id, p_process_id, p_title, p_description, p_owner_label, p_due_on, p_initial_progress,
    p_expected_revision, p_owner_kind, p_owner_person_id, p_owner_vessel_id, p_indicator_id
  );
$$;

revoke all on function
  qhse_policy_private.save_objective_indicator(uuid,uuid,text,text,text,date,numeric,integer,text,bigint,bigint,text),
  public.qhse_policy_save_objective_indicator(uuid,uuid,text,text,text,date,numeric,integer,text,bigint,bigint,text)
  from public, anon;
grant execute on function
  qhse_policy_private.save_objective_indicator(uuid,uuid,text,text,text,date,numeric,integer,text,bigint,bigint,text),
  public.qhse_policy_save_objective_indicator(uuid,uuid,text,text,text,date,numeric,integer,text,bigint,bigint,text)
  to authenticated;

-- Preserve the invoker snapshot's exact access checks and explicit projection.
do $snapshot$
declare
  previous text := pg_get_functiondef('public.qhse_policy_snapshot()'::regprocedure);
  updated text;
begin
  updated := replace(previous, $old$'process_id',o.process_id$old$,
    $new$'process_id',o.process_id,'indicator_id',o.indicator_id$new$);
  if updated = previous then raise exception 'Expected QHSE objective projection missing'; end if;
  execute updated;
end $snapshot$;

notify pgrst, 'reload schema';
