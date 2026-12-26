import { compareFleetAssets } from '../fleet/fleetDisplay';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  WorkingTimeCalculationWindow,
  WorkingTimeInterval,
  WorkingTimePeriodKind,
  WorkingTimeRegisterStatus,
} from './workingTimeModel';

interface EntryContextRow {
  current_person_id?: number | string;
  can_act_as_captain?: boolean;
  readable_people?: unknown[];
  editable_people?: unknown[];
}

interface EditablePersonRow {
  person_id?: number | string;
  first_name?: string;
  last_name?: string;
  function_label?: string;
  grade_label?: string;
  departed_on?: string | null;
  active?: boolean;
  is_self?: boolean;
}

interface RegisterRow {
  id: number | string;
  company_id: number | string;
  person_id: number | string;
  period_kind: string;
  period_start: string;
  period_end: string;
  status: string;
  work_rest_policy_id: number | string | null;
  requested_captain_person_id: number | string | null;
  requested_signature_date: string | null;
  people?: Record<string, unknown> | Array<Record<string, unknown>> | null;
}

interface IntervalRow {
  id: number | string;
  register_id: number | string;
  company_id: number | string;
  person_id: number | string;
  local_work_date: string;
  starts_at: string;
  ends_at: string;
  timezone_name: string;
  utc_offset_minutes: number | string;
  vessel_id: number | string | null;
  watch_group: string | null;
  comment: string | null;
  author_user_id: string | null;
  author_person_id: number | string | null;
  source_type: string;
  source_reference: string | null;
  source_record_key: string | null;
}

interface CalculationRow {
  id: number | string;
  company_id: number | string;
  person_id: number | string;
  window_end: string;
  local_window_end_date: string;
  timezone_name: string;
  vessel_id: number | string | null;
  work_rest_policy_id: number | string | null;
  work_24h_seconds: number | string;
  rest_24h_seconds: number | string;
  longest_rest_24h_seconds: number | string;
  rest_period_count_24h: number | string;
  work_7d_seconds: number | string;
  rest_7d_seconds: number | string;
  night_work_24h_seconds: number | string | null;
  is_compliant: boolean | null;
  violation_codes: string[] | null;
  calculation_version: number | string;
  calculated_at: string;
}

interface PolicyRow {
  id: number | string;
  name: string;
  scope?: 'company' | 'vessel';
  vessel_id?: number | string | null;
  effective_from?: string;
  effective_to?: string | null;
  active?: boolean;
  max_work_24h: number | string;
  min_rest_24h: number | string;
  max_work_7d: number | string;
  min_rest_7d: number | string;
  min_consecutive_rest_hours: number | string;
  max_rest_periods_24h: number | string;
  max_night_work_24h: number | string;
  night_starts_at?: string | null;
  night_ends_at?: string | null;
  max_amplitude_hours?: number | string | null;
  max_interval_between_rests_hours?: number | string | null;
}

interface CommentRow {
  id: number | string;
  register_id: number | string;
  person_id: number | string;
  local_work_date: string;
  cause_category: string | null;
  operational_context: string | null;
  immediate_action: string | null;
  compensatory_rest_plan: string | null;
  comment: string | null;
  authored_by: string | null;
  authored_by_person_id: number | string | null;
  updated_at: string;
}

interface SignatureRow {
  id: number | string;
  person_id: number | string;
  version_number: number | string;
  storage_bucket: string;
  storage_path: string;
  mime_type: string;
  file_size_bytes: number | string;
  sha256: string;
  valid_from: string;
}

interface ValidationRow {
  id: number | string;
  register_id: number | string;
  event_type: string;
  previous_status: string;
  new_status: string;
  actor_identity_snapshot: Record<string, unknown> | null;
  signature_snapshot: Record<string, unknown> | null;
  interval_snapshot: unknown[] | null;
  non_compliance_snapshot: unknown[] | null;
  comment: string | null;
  occurred_at: string;
}

interface DayApprovalRow {
  id: number | string;
  company_id: number | string;
  register_id: number | string;
  person_id: number | string;
  local_work_date: string;
  status: string;
  planning_assignment_id: number | string | null;
  vessel_id: number | string | null;
  watch_group: string | null;
  approver_person_id: number | string | null;
  submitted_at: string | null;
  validated_at: string | null;
  validated_by_person_id: number | string | null;
  subject_signature_snapshot: Record<string, unknown> | null;
  approver_signature_snapshot: Record<string, unknown> | null;
}

interface VesselRow {
  id: number | string;
  name: string;
  acronym: string | null;
  registration_number?: string | null;
  imo_number?: string | null;
  flag_state?: string | null;
  length_overall?: string | null;
}

export interface WorkingTimeEditablePerson {
  personId: number;
  firstName: string;
  lastName: string;
  functionLabel: string;
  gradeLabel?: string;
  departedOn?: string | null;
  active?: boolean;
  isSelf: boolean;
}

export interface WorkingTimeWorkspaceRegister {
  id: number;
  companyId: number;
  personId: number;
  personName: string;
  functionLabel: string;
  periodKind: WorkingTimePeriodKind;
  periodStart: string;
  periodEnd: string;
  status: WorkingTimeRegisterStatus;
  workRestPolicyId: number | null;
  requestedCaptainPersonId?: number | null;
  requestedSignatureDate?: string | null;
}

export interface WorkingTimeCaptainCandidate {
  personId: number;
  firstName: string;
  lastName: string;
  name: string;
}

export interface WorkingTimeDayContext {
  canEdit?: boolean;
  canModifyRecordedData?: boolean;
  dayHasRecordedData?: boolean;
  assignmentId: number | null;
  vesselId: number | null;
  watchGroup: string | null;
  statusLabel: string | null;
  approverPersonId: number | null;
  captainCandidates: WorkingTimeCaptainCandidate[];
}

export type WorkingTimeDayApprovalStatus = 'draft' | 'submitted' | 'validated';

export interface WorkingTimeDayApproval {
  id: number;
  companyId: number;
  registerId: number;
  personId: number;
  localWorkDate: string;
  status: WorkingTimeDayApprovalStatus;
  planningAssignmentId: number | null;
  vesselId: number | null;
  watchGroup: string | null;
  approverPersonId: number | null;
  submittedAt: string | null;
  validatedAt: string | null;
  validatedByPersonId: number | null;
  subjectSignatureSnapshot: WorkingTimeSignatureSnapshot | null;
  approverSignatureSnapshot: WorkingTimeSignatureSnapshot | null;
}

export interface WorkingTimeDayComment {
  id: number;
  registerId: number;
  personId: number;
  localWorkDate: string;
  causeCategory: WorkingTimeNonComplianceCause | null;
  operationalContext: string;
  immediateAction: string;
  compensatoryRestPlan: string;
  comment: string;
  authoredBy: string | null;
  authoredByPersonId: number | null;
  updatedAt: string;
}

export interface WorkingTimeActiveSignature {
  id: number;
  personId: number;
  versionNumber: number;
  storageBucket: string;
  storagePath: string;
  mimeType: string;
  fileSizeBytes: number;
  sha256: string;
  validFrom: string;
}

export type WorkingTimeNonComplianceCause =
  | 'unexpected_operation'
  | 'safety_emergency'
  | 'weather'
  | 'handover'
  | 'breakdown_maintenance'
  | 'understaffing'
  | 'other';

export interface WorkingTimeSignatureSnapshot {
  signatureId: number;
  signerPersonId: number;
  signerName: string;
  signerRoles: string[];
  signedAt: string;
  versionNumber: number;
  storageBucket: string;
  storagePath: string;
  mimeType: string;
  fileSizeBytes: number;
  sha256: string;
}

export interface WorkingTimeValidationEvent {
  id: number;
  registerId: number;
  eventType: string;
  previousStatus: string;
  newStatus: string;
  actorName: string;
  actorRoles: string[];
  signatureSnapshot: WorkingTimeSignatureSnapshot | null;
  intervalSnapshot: unknown[];
  nonComplianceSnapshot: unknown[];
  comment: string;
  occurredAt: string;
}

export interface WorkingTimeVesselOption {
  id: number;
  name: string;
  acronym: string;
  registrationNumber?: string;
  imoNumber?: string;
  flagState?: string;
}

export interface WorkingTimePolicyThresholds {
  id: number;
  name: string;
  scope?: 'company' | 'vessel';
  vesselId?: number | null;
  effectiveFrom?: string;
  effectiveTo?: string | null;
  active?: boolean;
  maxWork24h: number;
  minRest24h: number;
  maxWork7d: number;
  minRest7d: number;
  minConsecutiveRestHours: number;
  maxRestPeriods24h: number;
  maxNightWork24h: number;
  nightStartsAt?: string | null;
  nightEndsAt?: string | null;
  maxAmplitudeHours?: number | null;
  maxIntervalBetweenRestsHours?: number | null;
}

export interface WorkingTimeWorkspace {
  currentPersonId: number;
  canActAsCaptain?: boolean;
  readablePeople: WorkingTimeEditablePerson[];
  editablePeople: WorkingTimeEditablePerson[];
  registers: WorkingTimeWorkspaceRegister[];
  intervals: WorkingTimeInterval[];
  calculations: WorkingTimeCalculationWindow[];
  dayComments: WorkingTimeDayComment[];
  signatures: WorkingTimeActiveSignature[];
  validations: WorkingTimeValidationEvent[];
  dayApprovals: WorkingTimeDayApproval[];
  vessels: WorkingTimeVesselOption[];
  policies: WorkingTimePolicyThresholds[];
}

export interface WorkingTimeRange {
  start: string;
  end: string;
}

export interface SaveWorkingTimeIntervalInput {
  registerId: number;
  startsAt: string;
  endsAt: string;
  timezoneName: string;
  vesselId: number | null;
  watchGroup: string | null;
  comment: string | null;
  intervalId?: number | null;
}

export interface SaveWorkingTimeDayCommentInput {
  registerId: number;
  localWorkDate: string;
  causeCategory: WorkingTimeNonComplianceCause;
  operationalContext: string;
}

export type WorkingTimeRecommendationStatus = 'conforme' | 'alerte' | 'non_conforme' | 'sans_politique';

export interface WorkingTimeAnalysisWindow {
  code: string;
  windowStartsAt: string;
  windowEndsAt: string;
  value: number;
  threshold: number;
  unit: 'seconds' | 'periods';
  thresholdKind: 'minimum' | 'maximum';
  alreadyPresent: boolean;
  source: 'before' | 'during' | 'after';
}

export interface WorkingTimeAnalysisPeriod {
  periodStartsAt: string;
  periodEndsAt: string;
  status: 'compatible' | 'projected' | 'incompatible' | 'without_policy';
  windowStartsAt: string | null;
  windowEndsAt: string | null;
  work24hSeconds: number;
  rest24hSeconds: number;
  longestRest24hSeconds: number;
  restPeriodCount24h?: number;
  work7dSeconds: number;
  rest7dSeconds: number;
  maximumAmplitudeSeconds?: number;
  maximumRestIntervalSeconds?: number;
  nightWork24hSeconds?: number;
  violationCodes: string[];
}

export interface WorkingTimeAssignmentCoverage {
  assignmentId: number | null;
  scopeStartsAt: string;
  scopeEndsAt: string;
  status: 'covered' | 'projected' | 'uncovered' | 'unknown';
  windows: { startsAt: string; endsAt: string }[];
  uncoveredRanges: { startsAt: string; endsAt: string }[];
}

export interface WorkingTimeEntryRecommendation {
  status: WorkingTimeRecommendationStatus;
  policyId: number | null;
  policyName: string | null;
  alreadyNonCompliant: boolean;
  available24hSeconds: number;
  available7dSeconds: number;
  work24hSeconds: number;
  work7dSeconds: number;
  rest24hSeconds: number;
  longestRest24hSeconds: number;
  restImpactSeconds: number;
  consecutiveRestImpactSeconds: number;
  maxAdditionalSeconds: number;
  latestEndAt: string | null;
  nextResumeAt: string | null;
  violationCodes: string[];
  analysisWindows?: WorkingTimeAnalysisWindow[];
  analysisStartsAt?: string;
  analysisEndsAt?: string;
  analysisVersion?: number;
  analysisPeriods?: WorkingTimeAnalysisPeriod[];
  assignmentCoverage?: WorkingTimeAssignmentCoverage[];
  availableSlots?: { startsAt: string; endsAt: string }[];
}

function recommendationAnalysis(value: Record<string, unknown>): Pick<WorkingTimeEntryRecommendation,
  'analysisWindows' | 'analysisStartsAt' | 'analysisEndsAt' | 'analysisVersion' | 'analysisPeriods' | 'assignmentCoverage' | 'availableSlots'> {
  if (!Array.isArray(value.analysis_windows) && !Array.isArray(value.assignment_coverage)) return {};
  const ranges = (input: unknown) => Array.isArray(input) ? input.flatMap((item: unknown) => {
    if (!item || typeof item !== 'object') return [];
    const row = item as Record<string, unknown>;
    return typeof row.starts_at === 'string' && typeof row.ends_at === 'string'
      && Number.isFinite(Date.parse(row.starts_at)) && Number.isFinite(Date.parse(row.ends_at))
      ? [{ startsAt: row.starts_at, endsAt: row.ends_at }] : [];
  }) : [];
  return {
    analysisWindows: (Array.isArray(value.analysis_windows) ? value.analysis_windows : []).flatMap((item: unknown) => {
      if (!item || typeof item !== 'object') return [];
      const row = item as Record<string, unknown>;
      if (typeof row.code !== 'string' || typeof row.window_starts_at !== 'string'
        || typeof row.window_ends_at !== 'string' || !Number.isFinite(Date.parse(row.window_starts_at))
        || !Number.isFinite(Date.parse(row.window_ends_at)) || row.value == null || row.threshold == null
        || !Number.isFinite(Number(row.value)) || !Number.isFinite(Number(row.threshold))
        || (row.unit !== 'seconds' && row.unit !== 'periods')
        || (row.threshold_kind !== 'minimum' && row.threshold_kind !== 'maximum')
        || !['before', 'during', 'after'].includes(String(row.source))) return [];
      return [{ code: row.code, windowStartsAt: row.window_starts_at, windowEndsAt: row.window_ends_at,
        value: Number(row.value), threshold: Number(row.threshold), unit: row.unit,
        thresholdKind: row.threshold_kind, alreadyPresent: row.already_present === true,
        source: row.source as WorkingTimeAnalysisWindow['source'] }];
    }),
    assignmentCoverage: (Array.isArray(value.assignment_coverage) ? value.assignment_coverage : []).flatMap((item: unknown) => {
      if (!item || typeof item !== 'object') return [];
      const row = item as Record<string, unknown>;
      if (typeof row.scope_starts_at !== 'string' || typeof row.scope_ends_at !== 'string'
        || !['covered', 'projected', 'uncovered', 'unknown'].includes(String(row.status))) return [];
      return [{ assignmentId: numberOrNull(row.assignment_id as number | string | null),
        scopeStartsAt: row.scope_starts_at, scopeEndsAt: row.scope_ends_at,
        status: row.status as WorkingTimeAssignmentCoverage['status'], windows: ranges(row.windows),
        uncoveredRanges: ranges(row.uncovered_ranges) }];
    }),
    analysisPeriods: [],
    availableSlots: ranges(value.available_slots),
    ...(typeof value.analysis_starts_at === 'string' ? { analysisStartsAt: value.analysis_starts_at } : {}),
    ...(typeof value.analysis_ends_at === 'string' ? { analysisEndsAt: value.analysis_ends_at } : {}),
    ...(Number.isFinite(Number(value.analysis_version)) ? { analysisVersion: Number(value.analysis_version) } : {}),
  };
}

export async function fetchWorkingTimeAssignmentAnalysis(client: SupabaseClient, input: {
  personId: number; periodStart: string; periodEnd: string; timezoneName: string;
  vesselId?: number | null; watchGroup?: string | null;
  phases?: WorkingTimePhaseInput[]; excludeIntervalIds?: number[];
}): Promise<WorkingTimeEntryRecommendation> {
  const { data, error } = await client.rpc('working_time_assignment_analysis', {
    p_person_id: input.personId, p_period_start: input.periodStart, p_period_end: input.periodEnd,
    p_timezone_name: input.timezoneName, p_vessel_id: input.vesselId ?? null, p_watch_group: input.watchGroup ?? null,
    p_phases: (input.phases || []).map((phase) => ({ starts_at: phase.startsAt, ends_at: phase.endsAt })),
    p_exclude_interval_ids: input.excludeIntervalIds || [],
  });
  assertResult(error, 'Impossible d’analyser la couverture de l’affectation.');
  const value = (data || {}) as Record<string, unknown>;
  return { status: String(value.status || 'sans_politique') as WorkingTimeRecommendationStatus,
    policyId: numberOrNull(value.policy_id as number | string | null), policyName: null,
    alreadyNonCompliant: value.already_non_compliant === true, available24hSeconds: 0, available7dSeconds: 0,
    work24hSeconds: 0, work7dSeconds: 0, rest24hSeconds: 0, longestRest24hSeconds: 0,
    restImpactSeconds: 0, consecutiveRestImpactSeconds: 0, maxAdditionalSeconds: 0, latestEndAt: null,
    nextResumeAt: null, violationCodes: textArray(value.violation_codes), ...recommendationAnalysis(value) };
}

export interface WorkingTimeRecommendationInput {
  personId: number;
  proposedStart: string;
  proposedEnd: string;
  timezoneName: string;
  vesselId: number | null;
  watchGroup: string | null;
  excludeIntervalId?: number | null;
}

export interface WorkingTimePhaseInput {
  startsAt: string;
  endsAt: string;
}

export interface WorkingTimePhasesRecommendationInput {
  personId: number;
  phases: WorkingTimePhaseInput[];
  timezoneName: string;
  vesselId: number | null;
  watchGroup: string | null;
  excludeIntervalId?: number | null;
}

export interface SaveWorkingTimePhasesInput {
  registerId: number;
  phases: WorkingTimePhaseInput[];
  timezoneName: string;
  vesselId: number | null;
  watchGroup: string | null;
  comment: string | null;
}

const REGISTER_SELECT = 'id,company_id,person_id,period_kind,period_start,period_end,status,work_rest_policy_id,requested_captain_person_id,requested_signature_date,people!working_time_registers_person_id_fkey(first_name,last_name,function_label)';
const INTERVAL_SELECT = 'id,register_id,company_id,person_id,local_work_date,starts_at,ends_at,timezone_name,utc_offset_minutes,vessel_id,watch_group,comment,author_user_id,author_person_id,source_type,source_reference,source_record_key';
const CALCULATION_SELECT = 'id,company_id,person_id,window_end,local_window_end_date,timezone_name,vessel_id,work_rest_policy_id,work_24h_seconds,rest_24h_seconds,longest_rest_24h_seconds,rest_period_count_24h,work_7d_seconds,rest_7d_seconds,night_work_24h_seconds,is_compliant,violation_codes,calculation_version,calculated_at';
const POLICY_SELECT = 'id,name,scope,vessel_id,effective_from,effective_to,active,max_work_24h,min_rest_24h,max_work_7d,min_rest_7d,min_consecutive_rest_hours,max_rest_periods_24h,max_night_work_24h,night_starts_at,night_ends_at,max_amplitude_hours,max_interval_between_rests_hours';
const VALIDATION_SELECT = 'id,register_id,event_type,previous_status,new_status,actor_identity_snapshot,signature_snapshot,interval_snapshot,non_compliance_snapshot,comment,occurred_at';
const DAY_APPROVAL_SELECT = 'id,company_id,register_id,person_id,local_work_date,status,planning_assignment_id,vessel_id,watch_group,approver_person_id,submitted_at,validated_at,validated_by_person_id,subject_signature_snapshot,approver_signature_snapshot';

function numberOrNull(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function personRelation(row: RegisterRow): Record<string, unknown> {
  if (Array.isArray(row.people)) return row.people[0] || {};
  return row.people || {};
}

function assertResult(error: { message?: string } | null, fallback: string): void {
  if (error) throw new Error(error.message || fallback);
}

// PostgREST caps a response even when the client does not set a limit.
// Keep a stable id tie-breaker and fail the whole load if any page fails.
async function allWorkspacePages<T>(query: {
  range: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message?: string } | null }>;
}) {
  const data: T[] = [];
  const pageSize = 500;
  for (let from = 0; ; from += pageSize) {
    const result = await query.range(from, from + pageSize - 1);
    if (result.error) return { data: null, error: result.error };
    const page = result.data || [];
    data.push(...page);
    if (page.length < pageSize) return { data, error: null };
  }
}

function shiftDate(day: string, days: number): string {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function mapRegister(row: RegisterRow): WorkingTimeWorkspaceRegister {
  const person = personRelation(row);
  const firstName = String(person.first_name || '');
  const lastName = String(person.last_name || '');
  return {
    id: Number(row.id),
    companyId: Number(row.company_id),
    personId: Number(row.person_id),
    personName: `${firstName} ${lastName}`.trim() || `Personne ${row.person_id}`,
    functionLabel: String(person.function_label || ''),
    periodKind: row.period_kind as WorkingTimePeriodKind,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    status: row.status as WorkingTimeRegisterStatus,
    workRestPolicyId: numberOrNull(row.work_rest_policy_id),
    requestedCaptainPersonId: numberOrNull(row.requested_captain_person_id),
    requestedSignatureDate: row.requested_signature_date,
  };
}

function mapInterval(row: IntervalRow): WorkingTimeInterval {
  return {
    id: Number(row.id),
    registerId: Number(row.register_id),
    companyId: Number(row.company_id),
    personId: Number(row.person_id),
    localWorkDate: row.local_work_date,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    timezoneName: row.timezone_name,
    utcOffsetMinutes: Number(row.utc_offset_minutes),
    vesselId: numberOrNull(row.vessel_id),
    watchGroup: row.watch_group,
    comment: row.comment,
    authorUserId: row.author_user_id,
    authorPersonId: numberOrNull(row.author_person_id),
    sourceType: row.source_type as WorkingTimeInterval['sourceType'],
    sourceReference: row.source_reference,
    sourceRecordKey: row.source_record_key,
  };
}

function mapCalculation(row: CalculationRow): WorkingTimeCalculationWindow {
  return {
    id: Number(row.id),
    companyId: Number(row.company_id),
    personId: Number(row.person_id),
    windowEnd: row.window_end,
    localWindowEndDate: row.local_window_end_date,
    timezoneName: row.timezone_name,
    vesselId: numberOrNull(row.vessel_id),
    workRestPolicyId: numberOrNull(row.work_rest_policy_id),
    work24hSeconds: Number(row.work_24h_seconds),
    rest24hSeconds: Number(row.rest_24h_seconds),
    longestRest24hSeconds: Number(row.longest_rest_24h_seconds),
    restPeriodCount24h: Number(row.rest_period_count_24h),
    work7dSeconds: Number(row.work_7d_seconds),
    rest7dSeconds: Number(row.rest_7d_seconds),
    nightWork24hSeconds: numberOrNull(row.night_work_24h_seconds),
    isCompliant: row.is_compliant,
    violationCodes: row.violation_codes || [],
    calculationVersion: Number(row.calculation_version),
    calculatedAt: row.calculated_at,
  };
}

function mapPolicy(row: PolicyRow): WorkingTimePolicyThresholds {
  return {
    id: Number(row.id),
    name: row.name,
    ...(row.scope ? { scope: row.scope } : {}),
    ...(row.vessel_id !== undefined ? { vesselId: numberOrNull(row.vessel_id) } : {}),
    ...(row.effective_from ? { effectiveFrom: row.effective_from } : {}),
    ...(row.effective_to !== undefined ? { effectiveTo: row.effective_to } : {}),
    ...(row.active !== undefined ? { active: row.active } : {}),
    maxWork24h: Number(row.max_work_24h),
    minRest24h: Number(row.min_rest_24h),
    maxWork7d: Number(row.max_work_7d),
    minRest7d: Number(row.min_rest_7d),
    minConsecutiveRestHours: Number(row.min_consecutive_rest_hours),
    maxRestPeriods24h: Number(row.max_rest_periods_24h),
    maxNightWork24h: Number(row.max_night_work_24h),
    nightStartsAt: row.night_starts_at ?? null,
    nightEndsAt: row.night_ends_at ?? null,
    maxAmplitudeHours: numberOrNull(row.max_amplitude_hours),
    maxIntervalBetweenRestsHours: numberOrNull(row.max_interval_between_rests_hours),
  };
}

function textArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String) : [];
}

function mapSignatureSnapshot(value: Record<string, unknown> | null): WorkingTimeSignatureSnapshot | null {
  if (!value || !value.storage_path || !value.sha256) return null;
  return {
    signatureId: Number(value.signature_id || 0),
    signerPersonId: Number(value.signer_person_id || 0),
    signerName: String(value.signer_name || ''),
    signerRoles: textArray(value.signer_roles),
    signedAt: String(value.signed_at || ''),
    versionNumber: Number(value.version_number || 0),
    storageBucket: String(value.storage_bucket || ''),
    storagePath: String(value.storage_path || ''),
    mimeType: String(value.mime_type || ''),
    fileSizeBytes: Number(value.file_size_bytes || 0),
    sha256: String(value.sha256 || ''),
  };
}

function mapValidation(row: ValidationRow): WorkingTimeValidationEvent {
  const actor = row.actor_identity_snapshot || {};
  return {
    id: Number(row.id),
    registerId: Number(row.register_id),
    eventType: row.event_type,
    previousStatus: row.previous_status,
    newStatus: row.new_status,
    actorName: `${String(actor.first_name || '')} ${String(actor.last_name || '')}`.trim(),
    actorRoles: textArray(actor.roles),
    signatureSnapshot: mapSignatureSnapshot(row.signature_snapshot),
    intervalSnapshot: Array.isArray(row.interval_snapshot) ? row.interval_snapshot : [],
    nonComplianceSnapshot: Array.isArray(row.non_compliance_snapshot) ? row.non_compliance_snapshot : [],
    comment: row.comment || '',
    occurredAt: row.occurred_at,
  };
}

export async function fetchWorkingTimeWorkspace(
  client: SupabaseClient,
  range: WorkingTimeRange,
  focusedPersonId?: number,
): Promise<WorkingTimeWorkspace> {
  const ensureResult = await client.rpc('ensure_working_time_registers_for_period', {
    p_starts_on: range.start,
    p_ends_on: range.end,
  });
  assertResult(ensureResult.error, 'Impossible de préparer les registres mensuels.');

  const contextResult = await client.rpc('working_time_entry_context', {
    p_starts_on: range.start,
    p_ends_on: range.end,
  });
  assertResult(contextResult.error, 'Impossible de déterminer le périmètre de saisie.');

  const context = (contextResult.data || {}) as EntryContextRow;
  const authorizedIds = ((context.readable_people || context.editable_people || []) as EditablePersonRow[])
    .map((person) => Number(person.person_id))
    .filter((personId) => Number.isFinite(personId) && personId > 0);
  if (focusedPersonId !== undefined && !authorizedIds.includes(focusedPersonId)) {
    throw new Error('Ce registre est inaccessible pour cette période.');
  }
  const readablePersonIds = focusedPersonId === undefined ? authorizedIds : [focusedPersonId];
  const currentPersonId = Number(context.current_person_id || 0);
  const emptyPersonScope = -1;
  // Rolling violations may end after the month, or belong to work before it.
  const complianceStart = shiftDate(range.start, -7);
  const complianceEnd = shiftDate(range.end, 7);

  let registerQuery = client.from('working_time_registers').select(REGISTER_SELECT)
    .is('discarded_at', null)
    .lte('period_start', range.end).gte('period_end', range.start).order('period_start', { ascending: false }).order('id');
  let intervalQuery = client.from('working_time_intervals').select(INTERVAL_SELECT)
    .gte('local_work_date', complianceStart).lte('local_work_date', complianceEnd).is('voided_at', null).order('starts_at').order('id');
  let calculationQuery = client.from('working_time_calculation_windows').select(CALCULATION_SELECT)
    .gte('local_window_end_date', range.start).lte('local_window_end_date', complianceEnd).order('window_end').order('id');
  let commentQuery = client.from('working_time_day_comments').select('id,register_id,person_id,local_work_date,cause_category,operational_context,immediate_action,compensatory_rest_plan,comment,authored_by,authored_by_person_id,updated_at')
    .gte('local_work_date', range.start).lte('local_work_date', range.end).order('local_work_date').order('id');
  let signatureQuery = client.from('working_time_profile_signatures').select('id,person_id,version_number,storage_bucket,storage_path,mime_type,file_size_bytes,sha256,valid_from')
    .is('valid_to', null).order('version_number', { ascending: false }).order('id');
  let dayApprovalQuery = client.from('working_time_day_approvals').select(DAY_APPROVAL_SELECT)
    .order('local_work_date', { ascending: false }).order('id');

  if (readablePersonIds.length) {
    registerQuery = registerQuery.in('person_id', readablePersonIds);
    intervalQuery = intervalQuery.in('person_id', readablePersonIds);
    calculationQuery = calculationQuery.in('person_id', readablePersonIds);
    commentQuery = commentQuery.in('person_id', readablePersonIds);
    const signers = focusedPersonId !== undefined && authorizedIds.includes(currentPersonId) && currentPersonId !== focusedPersonId
      ? [focusedPersonId, currentPersonId] : readablePersonIds;
    signatureQuery = signatureQuery.in('person_id', signers);
    dayApprovalQuery = focusedPersonId !== undefined ? dayApprovalQuery.eq('person_id', focusedPersonId) : dayApprovalQuery.or([
      `person_id.in.(${readablePersonIds.join(',')})`,
      ...(currentPersonId > 0 ? [`approver_person_id.eq.${currentPersonId}`] : []),
    ].join(','));
  } else {
    registerQuery = registerQuery.eq('person_id', emptyPersonScope);
    intervalQuery = intervalQuery.eq('person_id', emptyPersonScope);
    calculationQuery = calculationQuery.eq('person_id', emptyPersonScope);
    commentQuery = commentQuery.eq('person_id', emptyPersonScope);
    signatureQuery = signatureQuery.eq('person_id', emptyPersonScope);
    dayApprovalQuery = currentPersonId > 0
      ? dayApprovalQuery.eq('approver_person_id', currentPersonId)
      : dayApprovalQuery.eq('person_id', emptyPersonScope);
  }

  const [registerResult, intervalResult, calculationResult, commentResult, signatureResult, dayApprovalResult, vesselResult, policyResult] = await Promise.all([
    allWorkspacePages(registerQuery),
    allWorkspacePages(intervalQuery),
    allWorkspacePages(calculationQuery),
    allWorkspacePages(commentQuery),
    allWorkspacePages(signatureQuery),
    allWorkspacePages(dayApprovalQuery),
    client.from('vessels').select('id,name,acronym,registration_number,imo_number,flag_state,length_overall').eq('active', true).order('name'),
    client.from('planning_work_rest_policies').select(POLICY_SELECT).order('effective_from', { ascending: false }),
  ]);

  assertResult(registerResult.error, 'Impossible de charger les registres.');
  const registerIds = ((registerResult.data || []) as RegisterRow[])
    .filter((register) => register.period_start <= range.end && register.period_end >= range.start)
    .map((register) => Number(register.id));
  const validationResult = registerIds.length
    ? await allWorkspacePages(client.from('working_time_validations').select(VALIDATION_SELECT)
      .in('register_id', registerIds).order('occurred_at', { ascending: false }).order('id'))
    : { data: [], error: null };
  assertResult(intervalResult.error, 'Impossible de charger les heures.');
  assertResult(calculationResult.error, 'Impossible de charger les calculs serveur.');
  assertResult(commentResult.error, 'Impossible de charger les commentaires.');
  assertResult(signatureResult.error, 'Impossible de charger les signatures.');
  assertResult(validationResult.error, 'Impossible de charger les instantanés de validation.');
  assertResult(dayApprovalResult.error, 'Impossible de charger les approbations journalières.');
  assertResult(vesselResult.error, 'Impossible de charger les navires.');
  assertResult(policyResult.error, 'Impossible de charger les seuils de conformité.');

  const mapPeople = (rows: unknown[]) => (rows as EditablePersonRow[]).map((person) => ({
    personId: Number(person.person_id),
    firstName: String(person.first_name || ''),
    lastName: String(person.last_name || ''),
    functionLabel: String(person.function_label || ''),
    gradeLabel: String(person.grade_label || ''),
    departedOn: person.departed_on ? String(person.departed_on).slice(0, 10) : null,
    active: person.active !== false,
    isSelf: Boolean(person.is_self),
  }));
  const inScope = (person: { personId: number }) => focusedPersonId === undefined || person.personId === focusedPersonId;
  const editablePeople = mapPeople(context.editable_people || []).filter(inScope);
  const readablePeople = mapPeople(context.readable_people || context.editable_people || []).filter(inScope);

  return {
    currentPersonId: Number(context.current_person_id || 0),
    canActAsCaptain: context.can_act_as_captain === true,
    readablePeople,
    editablePeople,
    registers: ((registerResult.data || []) as RegisterRow[]).map(mapRegister)
      .filter((register) => register.periodStart <= range.end && register.periodEnd >= range.start),
    intervals: ((intervalResult.data || []) as IntervalRow[]).map(mapInterval)
      .filter((interval) => interval.localWorkDate >= complianceStart && interval.localWorkDate <= complianceEnd),
    calculations: ((calculationResult.data || []) as CalculationRow[]).map(mapCalculation)
      .filter((calculation) => calculation.localWindowEndDate >= range.start && calculation.localWindowEndDate <= complianceEnd),
    dayComments: ((commentResult.data || []) as CommentRow[]).map((comment) => ({
      id: Number(comment.id),
      registerId: Number(comment.register_id),
      personId: Number(comment.person_id),
      localWorkDate: comment.local_work_date,
      causeCategory: (comment.cause_category || null) as WorkingTimeNonComplianceCause | null,
      operationalContext: comment.operational_context || '',
      immediateAction: comment.immediate_action || '',
      compensatoryRestPlan: comment.compensatory_rest_plan || '',
      comment: comment.comment || '',
      authoredBy: comment.authored_by,
      authoredByPersonId: numberOrNull(comment.authored_by_person_id),
      updatedAt: comment.updated_at,
    })).filter((comment) => comment.localWorkDate >= range.start && comment.localWorkDate <= range.end),
    signatures: ((signatureResult.data || []) as SignatureRow[]).map((signature) => ({
      id: Number(signature.id),
      personId: Number(signature.person_id),
      versionNumber: Number(signature.version_number),
      storageBucket: signature.storage_bucket,
      storagePath: signature.storage_path,
      mimeType: signature.mime_type,
      fileSizeBytes: Number(signature.file_size_bytes),
      sha256: signature.sha256,
      validFrom: signature.valid_from,
    })),
    validations: ((validationResult.data || []) as ValidationRow[]).map(mapValidation),
    dayApprovals: ((dayApprovalResult.data || []) as DayApprovalRow[]).map((approval) => ({
      id: Number(approval.id),
      companyId: Number(approval.company_id),
      registerId: Number(approval.register_id),
      personId: Number(approval.person_id),
      localWorkDate: approval.local_work_date,
      status: approval.status as WorkingTimeDayApprovalStatus,
      planningAssignmentId: numberOrNull(approval.planning_assignment_id),
      vesselId: numberOrNull(approval.vessel_id),
      watchGroup: approval.watch_group,
      approverPersonId: numberOrNull(approval.approver_person_id),
      submittedAt: approval.submitted_at,
      validatedAt: approval.validated_at,
      validatedByPersonId: numberOrNull(approval.validated_by_person_id),
      subjectSignatureSnapshot: mapSignatureSnapshot(approval.subject_signature_snapshot),
      approverSignatureSnapshot: mapSignatureSnapshot(approval.approver_signature_snapshot),
    })),
    vessels: ((vesselResult.data || []) as VesselRow[]).map((vessel) => ({
      id: Number(vessel.id),
      name: vessel.name,
      acronym: vessel.acronym || '',
      registrationNumber: vessel.registration_number || '',
      imoNumber: vessel.imo_number || '',
      flagState: vessel.flag_state || '',
      lengthOverall: vessel.length_overall,
    })).sort(compareFleetAssets),
    policies: ((policyResult.data || []) as PolicyRow[]).map(mapPolicy),
  };
}

export async function getOrCreateWorkingTimeRegister(
  client: SupabaseClient,
  input: { personId: number; periodKind: WorkingTimePeriodKind; periodStart: string },
): Promise<number> {
  const { data, error } = await client.rpc('get_or_create_working_time_register', {
    p_person_id: input.personId,
    p_period_kind: input.periodKind,
    p_period_start: input.periodStart,
  });
  assertResult(error, 'Impossible de créer le registre.');
  return Number(data);
}

export async function fetchWorkingTimeDayContext(
  client: SupabaseClient,
  input: { personId: number; localWorkDate: string; registerId?: number },
): Promise<WorkingTimeDayContext> {
  const { data, error } = await client.rpc('working_time_day_context', {
    p_person_id: input.personId,
    p_local_work_date: input.localWorkDate,
  });
  assertResult(error, 'Impossible de charger l’affectation Planning de cette journée.');
  const value = (data || {}) as Record<string, unknown>;
  const candidates = Array.isArray(value.captain_candidates) ? value.captain_candidates : [];
  let canEdit: boolean | undefined;
  if (typeof value.actor_can_edit_day === 'boolean' && input.registerId !== undefined) {
    if (Number(value.register_id) !== input.registerId) throw new Error('Le contexte de saisie ne correspond plus au registre sélectionné. Rechargez le suivi.');
    canEdit = value.actor_can_edit_day;
  }
  return {
    ...(canEdit === undefined ? {} : { canEdit }),
    ...(typeof value.actor_can_modify_recorded_data === 'boolean' ? { canModifyRecordedData: value.actor_can_modify_recorded_data } : {}),
    ...(typeof value.day_has_recorded_data === 'boolean' ? { dayHasRecordedData: value.day_has_recorded_data } : {}),
    assignmentId: numberOrNull(value.assignment_id as number | string | null),
    vesselId: numberOrNull(value.vessel_id as number | string | null),
    watchGroup: value.watch_group ? String(value.watch_group) : null,
    statusLabel: value.status_label ? String(value.status_label) : null,
    approverPersonId: numberOrNull(value.approver_person_id as number | string | null),
    captainCandidates: candidates.map((candidate) => {
      const row = candidate as Record<string, unknown>;
      return {
        personId: Number(row.person_id),
        firstName: String(row.first_name || ''),
        lastName: String(row.last_name || ''),
        name: String(row.name || '').trim(),
      };
    }),
  };
}

export async function saveWorkingTimeInterval(
  client: SupabaseClient,
  input: SaveWorkingTimeIntervalInput,
): Promise<number> {
  const { data, error } = await client.rpc('save_working_time_interval', {
    p_register_id: input.registerId,
    p_starts_at: input.startsAt,
    p_ends_at: input.endsAt,
    p_timezone_name: input.timezoneName,
    p_vessel_id: input.vesselId,
    p_watch_group: input.watchGroup,
    p_comment: input.comment,
    p_interval_id: input.intervalId ?? null,
  });
  assertResult(error, 'Impossible d’enregistrer les heures.');
  return Number(data);
}

export async function fetchWorkingTimeEntryRecommendation(
  client: SupabaseClient,
  input: WorkingTimeRecommendationInput,
): Promise<WorkingTimeEntryRecommendation> {
  const { data, error } = await client.rpc('working_time_interval_recommendation', {
    p_person_id: input.personId,
    p_proposed_start: input.proposedStart,
    p_proposed_end: input.proposedEnd,
    p_timezone_name: input.timezoneName,
    p_vessel_id: input.vesselId,
    p_watch_group: input.watchGroup,
    p_exclude_interval_id: input.excludeIntervalId ?? null,
  });
  assertResult(error, 'Impossible de calculer la recommandation de saisie.');
  const value = (data || {}) as Record<string, unknown>;
  return {
    status: String(value.status || 'sans_politique') as WorkingTimeRecommendationStatus,
    policyId: numberOrNull(value.policy_id as number | string | null),
    policyName: value.policy_name ? String(value.policy_name) : null,
    alreadyNonCompliant: Boolean(value.already_non_compliant),
    available24hSeconds: Number(value.available_24h_seconds || 0),
    available7dSeconds: Number(value.available_7d_seconds || 0),
    work24hSeconds: Number(value.work_24h_seconds || 0),
    work7dSeconds: Number(value.work_7d_seconds || 0),
    rest24hSeconds: Number(value.rest_24h_seconds || 0),
    longestRest24hSeconds: Number(value.longest_rest_24h_seconds || 0),
    restImpactSeconds: Number(value.rest_impact_seconds || 0),
    consecutiveRestImpactSeconds: Number(value.consecutive_rest_impact_seconds || 0),
    maxAdditionalSeconds: Number(value.max_additional_seconds || 0),
    latestEndAt: value.latest_end_at ? String(value.latest_end_at) : null,
    nextResumeAt: value.next_resume_at ? String(value.next_resume_at) : null,
    violationCodes: textArray(value.violation_codes),
      ...recommendationAnalysis(value),
  };
}

export async function fetchWorkingTimePhasesRecommendation(
  client: SupabaseClient,
  input: WorkingTimePhasesRecommendationInput,
): Promise<WorkingTimeEntryRecommendation> {
  const { data, error } = await client.rpc('working_time_phases_recommendation', {
    p_person_id: input.personId,
    p_phases: input.phases.map((phase) => ({ starts_at: phase.startsAt, ends_at: phase.endsAt })),
    p_timezone_name: input.timezoneName,
    p_vessel_id: input.vesselId,
    p_watch_group: input.watchGroup,
    p_exclude_interval_id: input.excludeIntervalId ?? null,
  });
  assertResult(error, 'Impossible de calculer la recommandation des phases de travail.');
  const value = (data || {}) as Record<string, unknown>;
  return {
    status: String(value.status || 'sans_politique') as WorkingTimeRecommendationStatus,
    policyId: numberOrNull(value.policy_id as number | string | null),
    policyName: value.policy_name ? String(value.policy_name) : null,
    alreadyNonCompliant: Boolean(value.already_non_compliant),
    available24hSeconds: Number(value.available_24h_seconds || 0),
    available7dSeconds: Number(value.available_7d_seconds || 0),
    work24hSeconds: Number(value.work_24h_seconds || 0),
    work7dSeconds: Number(value.work_7d_seconds || 0),
    rest24hSeconds: Number(value.rest_24h_seconds || 0),
    longestRest24hSeconds: Number(value.longest_rest_24h_seconds || 0),
    restImpactSeconds: Number(value.rest_impact_seconds || 0),
    consecutiveRestImpactSeconds: Number(value.consecutive_rest_impact_seconds || 0),
    maxAdditionalSeconds: Number(value.max_additional_seconds || 0),
    latestEndAt: value.latest_end_at ? String(value.latest_end_at) : null,
    nextResumeAt: value.next_resume_at ? String(value.next_resume_at) : null,
    violationCodes: textArray(value.violation_codes),
      ...recommendationAnalysis(value),
  };
}

export async function saveWorkingTimePhases(
  client: SupabaseClient,
  input: SaveWorkingTimePhasesInput,
): Promise<number[]> {
  const { data, error } = await client.rpc('save_working_time_phases', {
    p_register_id: input.registerId,
    p_phases: input.phases.map((phase) => ({ starts_at: phase.startsAt, ends_at: phase.endsAt })),
    p_timezone_name: input.timezoneName,
    p_vessel_id: input.vesselId,
    p_watch_group: input.watchGroup,
    p_comment: input.comment,
  });
  assertResult(error, 'Impossible d’enregistrer les phases de travail.');
  return Array.isArray(data) ? data.map(Number) : [];
}

export async function voidWorkingTimeInterval(
  client: SupabaseClient,
  intervalId: number,
  reason: string | null = null,
): Promise<number> {
  const { data, error } = await client.rpc('void_working_time_interval', {
    p_interval_id: intervalId,
    p_reason: reason,
  });
  assertResult(error, 'Impossible de retirer le créneau.');
  return Number(data);
}

export async function discardWorkingTimeDraft(
  client: SupabaseClient,
  registerId: number,
): Promise<number> {
  const { data, error } = await client.rpc('discard_working_time_draft', {
    p_register_id: registerId,
  });
  assertResult(error, 'Impossible de supprimer le brouillon.');
  return Number(data);
}

export async function saveWorkingTimeDayComment(
  client: SupabaseClient,
  input: SaveWorkingTimeDayCommentInput,
): Promise<number> {
  const { data, error } = await client.rpc('save_working_time_day_comment', {
    p_register_id: input.registerId,
    p_local_work_date: input.localWorkDate,
    p_cause_category: input.causeCategory,
    p_operational_context: input.operationalContext,
    p_immediate_action: null,
    p_compensatory_rest_plan: null,
    p_comment: null,
  });
  assertResult(error, 'Impossible d’enregistrer le commentaire capitaine.');
  return Number(data);
}

export async function transitionWorkingTimeRegister(
  client: SupabaseClient,
  input: { registerId: number; action: string; comment?: string | null },
): Promise<number> {
  const { data, error } = await client.rpc('transition_working_time_register', {
    p_register_id: input.registerId,
    p_action: input.action,
    p_comment: input.comment || null,
  });
  assertResult(error, 'Impossible de mettre à jour le registre.');
  return Number(data);
}

export async function requestWorkingTimeCaptainSignature(
  client: SupabaseClient,
  input: { registerId: number; captainPersonId: number; localWorkDate: string },
): Promise<number> {
  const { data, error } = await client.rpc('request_working_time_captain_signature', {
    p_register_id: input.registerId,
    p_captain_person_id: input.captainPersonId,
    p_local_work_date: input.localWorkDate,
  });
  assertResult(error, 'Impossible de demander la signature du capitaine.');
  return Number(data);
}

export async function submitWorkingTimeDay(
  client: SupabaseClient,
  input: { registerId: number; localWorkDate: string },
): Promise<number> {
  const { data, error } = await client.rpc('submit_working_time_day', {
    p_register_id: input.registerId,
    p_local_work_date: input.localWorkDate,
  });
  assertResult(error, 'Impossible de soumettre la journée pour approbation.');
  return Number(data);
}

export async function validateWorkingTimeDay(
  client: SupabaseClient,
  dayApprovalId: number,
): Promise<number> {
  const { data, error } = await client.rpc('validate_working_time_day', {
    p_day_approval_id: dayApprovalId,
  });
  assertResult(error, 'Impossible de valider la journée.');
  return Number(data);
}

export async function validateWorkingTimeDayWithComment(
  client: SupabaseClient,
  dayApprovalId: number,
  input: Omit<SaveWorkingTimeDayCommentInput, 'registerId' | 'localWorkDate'>,
): Promise<number> {
  const { data, error } = await client.rpc('validate_working_time_day_with_comment', {
    p_day_approval_id: dayApprovalId,
    p_cause_category: input.causeCategory,
    p_operational_context: input.operationalContext,
    p_immediate_action: null,
    p_compensatory_rest_plan: null,
    p_comment: null,
  });
  assertResult(error, 'Impossible de valider les heures et leur justification.');
  return Number(data);
}

export async function validateWorkingTimeRegister(
  client: SupabaseClient,
  registerId: number,
): Promise<number> {
  const { data, error } = await client.rpc('validate_working_time_register', {
    p_register_id: registerId,
  });
  assertResult(error, 'Impossible de valider le registre.');
  return Number(data);
}

export async function approveOwnWorkingTimeRegister(
  client: SupabaseClient,
  input: { registerId: number; localWorkDate: string },
): Promise<number> {
  const { data, error } = await client.rpc('approve_own_working_time_register', {
    p_register_id: input.registerId,
    p_local_work_date: input.localWorkDate,
  });
  assertResult(error, 'Impossible de valider votre registre.');
  return Number(data);
}

const WORKING_TIME_ERROR_MESSAGES: Array<[string, string]> = [
  ['canceling statement due to statement timeout', 'Le serveur a mis trop de temps à actualiser le suivi. Vérifiez l’état de la journée avant de relancer l’action.'],
  ['WORKING_TIME_IMPORT_PERMISSION_DENIED', 'Seuls l’administrateur et l’armement peuvent importer un registre XLSM.'],
  ['WORKING_TIME_IMPORT_XLSM_REQUIRED', 'Le fichier source doit être un classeur annuel XLSM.'],
  ['WORKING_TIME_IMPORT_MIME_INVALID', 'Le type du fichier XLSM n’est pas valide.'],
  ['WORKING_TIME_IMPORT_FILE_SIZE_INVALID', 'Le classeur XLSM doit peser 20 Mo maximum.'],
  ['WORKING_TIME_IMPORT_SOURCE_NOT_UPLOADED', 'Le fichier source n’a pas été retrouvé dans l’espace privé.'],
  ['WORKING_TIME_IMPORT_BATCH_LOCKED', 'Cet import a déjà été validé ou annulé.'],
  ['WORKING_TIME_IMPORT_DUPLICATE_SOURCE_DATES', 'Le classeur contient plusieurs lignes pour une même date.'],
  ['WORKING_TIME_IMPORT_NO_READY_ROWS', 'Aucune journée contrôlée ne peut être importée.'],
  ['WORKING_TIME_CAPTAIN_NOT_IN_WATCH', 'Sélectionnez un capitaine affecté à votre bordée pour cette journée.'],
  ['WORKING_TIME_CAPTAIN_APPROVER_REQUIRED', 'Aucun autre capitaine actif de la bordée n’a été trouvé dans le Planning pour approuver cette journée.'],
  ['WORKING_TIME_PLANNING_ASSIGNMENT_REQUIRED', 'Aucune affectation Planning active ne couvre cette personne et cette journée.'],
  ['WORKING_TIME_EMPTY_DAY', 'Saisissez au moins une période de travail avant de soumettre la journée.'],
  ['WORKING_TIME_ENTRY_WINDOW_CLOSED', 'La saisie de ce mois est clôturée depuis le 6 du mois suivant.'],
  ['WORKING_TIME_DAY_LOCKED', 'Cette journée a déjà été validée et est en lecture seule.'],
  ['WORKING_TIME_RECORDED_DATA_EDIT_DISABLED', 'Les heures déjà saisies sont en lecture seule pour votre compte.'],
  ['WORKING_TIME_SUBMITTED_DAY_MOVE_FORBIDDEN', 'Une journée soumise ne peut pas être déplacée vers une autre date.'],
  ['WORKING_TIME_ALERT_COMMENT_REQUIRED', 'Les heures saisies dépassent une limite de durée. Ajoutez un commentaire pour justifier ce dépassement.'],
  ['WORKING_TIME_NON_COMPLIANCE_DETAILS_REQUIRED', 'Chaque journée non conforme exige une catégorie de cause et un contexte opérationnel.'],
  ['WORKING_TIME_SUBJECT_SIGNATURE_REQUIRED', 'Le titulaire doit disposer d’une signature de profil active avant que le capitaine puisse valider sa journée.'],
  ['WORKING_TIME_ACTIVE_SIGNATURE_REQUIRED', 'Une signature de profil active est obligatoire.'],
  ['WORKING_TIME_REGISTER_LOCKED', 'Ce registre validé est verrouillé. Réouvrez-le avec un motif pour le corriger.'],
  ['WORKING_TIME_REGISTER_NOT_EDITABLE', 'Ce registre doit être rouvert avant toute correction.'],
  ['WORKING_TIME_DRAFT_DISCARD_FORBIDDEN', 'Seul un registre entièrement vide peut être retiré. Les heures enregistrées sont protégées.'],
  ['WORKING_TIME_REOPEN_COMMENT_REQUIRED', 'Le motif de réouverture est obligatoire.'],
  ['WORKING_TIME_PERMISSION_DENIED', 'Cette action n’est pas autorisée pour votre profil ou votre bordée publiée.'],
  ['WORKING_TIME_POLICY_NOT_FOUND', 'Aucune politique de travail et repos datée ne couvre ce créneau.'],
  ['WORKING_TIME_INVALID_INTERVAL', 'La fin doit être postérieure au début, dans une limite de 24 heures.'],
  ['WORKING_TIME_PHASES_INVALID', 'Les phases doivent être valides, disjointes et rattachées à la même journée.'],
  ['WORKING_TIME_PHASES_OVERLAP', 'Deux phases de travail se chevauchent.'],
  ['WORKING_TIME_PHASES_EXISTING_OVERLAP', 'Une phase recouvre un créneau déjà enregistré.'],
  ['HSE_EXPOSURE_METHODOLOGY_REQUIRED', 'Sélectionnez une méthodologie HSE datée.'],
  ['HSE_EXPOSURE_FORBIDDEN', 'Votre rôle ne permet pas de recalculer les heures d’exposition.'],
  ['HSE_KPI_FORBIDDEN', 'Votre rôle ne permet pas de consulter ces indicateurs HSE.'],
];

export function workingTimeErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error || '');
  return WORKING_TIME_ERROR_MESSAGES.find(([code]) => message.includes(code))?.[1]
    || message
    || 'Une erreur est survenue dans le suivi du temps de travail.';
}
