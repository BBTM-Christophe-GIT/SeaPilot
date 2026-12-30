import { compareFleetAssets, type FleetAssetKind } from '../fleet/fleetDisplay';
import { fetchPlanningHrTrainings, type PlanningHrTraining } from './planningHrTrainings';
import { fetchGenericCrewRows, type GenericCrewRow } from './planningGenericCrew';
import { fetchPlanningFleetOrder } from './planningFleetOrder';
import type { SupabaseClient } from '@supabase/supabase-js';
import { normalizeProjectStatus, type ProjectStatus } from '../projects/projectStatus';
import { projectDescriptionToPlainText } from '../projects/projectDescription';
import { isPlanningDate, planningDateFromTimestamp, planningLocalDateTimeToUtc, utcToPlanningLocalDateTime } from './planningDates';
import { isPlanningAccessError, reportPlanningTechnicalError, throwPlanningDataError } from './planningErrors';
import { isPlanningGridStatus, type PlanningGridStatus } from './planningGrid';
import {
  assertPlanningDateRange,
  assertPlanningDateTimeRange,
  assertSinglePlanningDay,
  optionalPlanningEntityId,
  planningEntityId,
  requiredPlanningText,
} from './planningValidation';
import { PLANNING_OUT_OF_PROJECT_SOURCE, planningOutOfProjectTitle } from './planningOutOfProject';

const VESSEL_SELECT = 'id, name, acronym, registration_number, active, length_overall, asset_kind';
const PLANNING_READ_PAGE_SIZE = 1_000;
const PLANNING_PERSON_SELECT =
  'id, first_name, last_name, function_label, grade_label, role_label, sailor_number, contract_type, hired_on, departed_on, employment_periods, birth_date, birth_place, identity_document_number, identity_document_type, deck_certificate_label, engine_certificate_label, active';
const PLANNING_ASSIGNMENT_SELECT =
  'id, vessel_id, captain_person_id, crew_person_id, starts_on, ends_on, starts_at, ends_at, assignment_role, status_label, confirmation_status, watch_group, comments, source_label';
const PLANNING_DAY_SELECT =
  'id, person_id, vessel_id, crew_name, captain_name, vessel_name, manual_vessel_name, work_date, disembark_on, year_number, month_number, month_label, day_number, function_label, sailor_status, day_status, rhythm_label, watch_group, slot365, departure_on, worked_hours, rest_24h, cumulative_7d, consecutive_rest_hours, rest_period_count, night_work_hours, comments, source_label';
export const PLANNING_VESSEL_LOCATION_SOURCE = 'seapilot-vessel-location';
export const PLANNING_ASSIGNMENT_NOTE_SOURCE = 'seapilot-assignment-note';
const PLANNING_PERIOD_SELECT =
  'id, person_id, vessel_id, crew_name, vessel_name, manual_vessel_name, watch_group, function_label, sailor_status, starts_on, ends_on, year_number, comments, slot365_source_id, slot365_source_key, source_label';
const PLANNING_PROJECT_SELECT =
  'id, catalog_project_id, title, starts_on, ends_on, description, client_name, primary_vessel_id, primary_vessel_name, secondary_vessel_id, secondary_vessel_name, event_type, responsible_name, status, cancelled_at, cancellation_reason, source_label, vessel_ids, vessel_names, catalog_project_billing_excluded';
const PLANNING_PROJECT_MUTATION_SELECT =
  'id, catalog_project_id, title, starts_on, ends_on, description, client_name, primary_vessel_id, primary_vessel_name, secondary_vessel_id, secondary_vessel_name, event_type, responsible_name, status, cancelled_at, cancellation_reason, source_label';
const PLANNING_OPERATION_DOCUMENT_SELECT =
  'id, planning_occurrence_id, file_name, mime_type, file_size_bytes, sharepoint_web_url, created_at';
const PLANNING_CERTIFICATE_SELECT = 'id, vessel_id, vessel_name, title, status, expires_on, file_url';
const PLANNING_HR_DOCUMENT_SELECT =
  'id, person_id, person_name, category_key, title, status, issued_on, expires_on, requires_captain_validation, medical_restriction, medical_unfit, file_url';
const PLANNING_RULE_SELECT =
  'id, code, name, description, scope, control_level, active, effective_from, configuration, source_reference, version';
const PLANNING_PUBLICATION_SELECT =
  'id, vessel_id, scope_key, starts_on, ends_on, status, current_version, comment, submitted_at, submitted_by, submitted_by_name, validated_at, validated_by, validated_by_name, published_at, published_by, published_by_name, locked_at, locked_by, locked_by_name, updated_at, updated_by, updated_by_name';
const PLANNING_HISTORY_SELECT =
  'id, entity_kind, entity_id, action, changed_by, changed_by_name, changed_at, vessel_id, starts_on, ends_on, summary';
const PLANNING_HANDOVER_SELECT =
  'id, vessel_id, handover_at, location, handover_duration_minutes, responsible_person_id, comments, status, created_by, updated_by, created_at, updated_at';
const PLANNING_HANDOVER_POSITION_SELECT =
  'id, handover_id, position_order, function_label, outgoing_person_id, incoming_person_id, outgoing_assignment_id, incoming_assignment_id, comments';
const PLANNING_DEROGATION_SELECT =
  'id, rule_id, assignment_id, person_id, vessel_id, reason, starts_at, ends_at, evidence_url, status, author_id, author_name, created_at, updated_at';
const PLANNING_DEROGATION_HISTORY_SELECT = 'id, entity_id, action, payload, changed_by, changed_at';
const PLANNING_BOARD_ROW_SELECT = 'id, vessel_id, person_id, watch_group, function_label, created_at';

interface VesselRow {
  id: number;
  name: string;
  asset_kind?: FleetAssetKind | null;
  acronym: string | null;
  registration_number?: string | null;
  active: boolean;
  length_overall?: string | null;
}

interface PlanningPersonRow {
  id: number;
  first_name: string;
  last_name: string;
  function_label: string | null;
  grade_label?: string | null;
  role_label?: string | null;
  sailor_number?: string | null;
  contract_type?: string | null;
  hired_on?: string | null;
  departed_on?: string | null;
  employment_periods?: PlanningEmploymentPeriod[] | null;
  birth_date?: string | null;
  birth_place?: string | null;
  identity_document_number?: string | null;
  identity_document_type?: string | null;
  deck_certificate_label?: string | null;
  engine_certificate_label?: string | null;
  active: boolean;
}

interface PlanningBoardRowRow {
  id: number;
  vessel_id: number;
  person_id: number;
  watch_group: string;
  function_label: string | null;
  created_at: string;
}

export interface PlanningAssignmentRow {
  updated_at?: string;
  id: number;
  vessel_id: number;
  captain_person_id: number | null;
  crew_person_id: number;
  starts_on: string;
  ends_on: string;
  starts_at?: string | null;
  ends_at?: string | null;
  assignment_role: string;
  status_label?: string | null;
  confirmation_status?: string | null;
  watch_group?: string | null;
  comments?: string | null;
  source_label: string;
}

export interface PlanningAssignmentOverviewRow extends PlanningAssignmentRow {
  vessel_name: string | null;
  captain_name: string | null;
  crew_name: string | null;
}

interface PlanningDayRow {
  id: number;
  person_id?: number | null;
  vessel_id?: number | null;
  crew_name: string | null;
  captain_name: string | null;
  vessel_name: string | null;
  manual_vessel_name: string | null;
  work_date: string;
  disembark_on: string | null;
  year_number: number | null;
  month_number: number | null;
  month_label: string | null;
  day_number: number | null;
  function_label: string | null;
  sailor_status: string | null;
  day_status: string | null;
  rhythm_label: string | null;
  watch_group: string | null;
  slot365: string | null;
  departure_on: string | null;
  worked_hours: number | string | null;
  rest_24h: number | string | null;
  cumulative_7d: number | string | null;
  consecutive_rest_hours?: number | string | null;
  rest_period_count?: number | string | null;
  night_work_hours?: number | string | null;
  comments: string | null;
  source_label: string;
}

interface PlanningPeriodRow {
  id: number;
  person_id?: number | null;
  vessel_id?: number | null;
  crew_name: string | null;
  vessel_name: string | null;
  manual_vessel_name: string | null;
  watch_group: string | null;
  function_label: string | null;
  sailor_status: string | null;
  starts_on: string;
  ends_on: string;
  year_number: number | null;
  comments: string | null;
  slot365_source_id: string | null;
  slot365_source_key: string | null;
  source_label: string;
}

interface PlanningProjectRow {
  id: number;
  catalog_project_id?: number | null;
  title: string;
  starts_on: string | null;
  ends_on: string | null;
  description: string | null;
  client_name: string | null;
  primary_vessel_id: number | null;
  primary_vessel_name: string | null;
  secondary_vessel_id: number | null;
  secondary_vessel_name: string | null;
  vessel_ids?: number[] | null;
  vessel_names?: string[] | null;
  event_type?: string | null;
  responsible_name?: string | null;
  status: string | null;
  catalog_project_billing_excluded?: boolean;
  cancelled_at?: string | null;
  cancellation_reason?: string | null;
  source_label: string;
}

interface PlanningCertificateRow {
  id: number;
  vessel_id: number | null;
  vessel_name: string | null;
  title: string;
  status: string | null;
  expires_on: string | null;
  file_url: string | null;
}

interface PlanningHrDocumentRow {
  id: number;
  person_id: number | null;
  person_name: string | null;
  category_key: string | null;
  title: string;
  status: string | null;
  issued_on: string | null;
  expires_on: string | null;
  requires_captain_validation: boolean | null;
  medical_restriction: string | null;
  medical_unfit: boolean | null;
  file_url: string | null;
}

interface PlanningRuleRow {
  id: number;
  code: string;
  name: string;
  description: string | null;
  scope: string;
  control_level: string;
  active: boolean;
  effective_from: string;
  configuration: Record<string, unknown> | null;
  source_reference: string | null;
  version: number;
}

interface PlanningPublicationRow {
  id: number;
  vessel_id: number | null;
  scope_key: string;
  starts_on: string;
  ends_on: string;
  status: string;
  current_version: number;
  comment: string | null;
  submitted_at: string | null;
  submitted_by: string | null;
  submitted_by_name: string | null;
  validated_at: string | null;
  validated_by: string | null;
  validated_by_name: string | null;
  published_at: string | null;
  published_by: string | null;
  published_by_name: string | null;
  locked_at: string | null;
  locked_by: string | null;
  locked_by_name: string | null;
  updated_at: string;
  updated_by: string | null;
  updated_by_name: string | null;
}

interface PlanningVersionRow {
  id: number;
  publication_id: number;
  version_number: number;
  comment: string | null;
  created_at: string;
  created_by: string | null;
  created_by_name: string | null;
}

interface PlanningHistoryRow {
  id: number;
  entity_kind: string;
  entity_id: number;
  action: string;
  payload: Record<string, unknown> | null;
  changed_by: string | null;
  changed_by_name: string | null;
  changed_at: string;
  vessel_id: number | null;
  starts_on: string | null;
  ends_on: string | null;
  summary: string | null;
}

interface PlanningHandoverRow {
  id: number;
  vessel_id: number;
  handover_at: string;
  location: string;
  handover_duration_minutes: number;
  responsible_person_id: number;
  comments: string | null;
  status: string;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

interface PlanningHandoverPositionRow {
  id: number;
  handover_id: number;
  position_order: number;
  function_label: string;
  outgoing_person_id: number | null;
  incoming_person_id: number | null;
  outgoing_assignment_id: number | null;
  incoming_assignment_id: number | null;
  comments: string | null;
}

interface PlanningDerogationRow {
  id: number;
  rule_id: number;
  assignment_id: number | null;
  person_id: number;
  vessel_id: number;
  reason: string;
  starts_at: string;
  ends_at: string;
  evidence_url: string | null;
  status: string;
  author_id: string;
  author_name: string;
  created_at: string;
  updated_at: string;
}

interface PlanningDerogationHistoryRow {
  id: number;
  entity_id: number;
  action: string;
  payload: Record<string, unknown> | null;
  changed_by: string | null;
  changed_at: string;
}

interface PlanningReleaseHandoverRow extends PlanningHandoverRow {
  positions?: PlanningHandoverPositionRow[];
}

interface PlanningReleaseSnapshotRow {
  assignments?: PlanningAssignmentOverviewRow[];
  days?: PlanningDayRow[];
  periods?: PlanningPeriodRow[];
  projects?: PlanningProjectRow[];
  handovers?: PlanningReleaseHandoverRow[];
  derogations?: PlanningDerogationRow[];
}

interface LatestPlanningReleaseRow {
  release: PlanningVersionRow;
  snapshot: PlanningReleaseSnapshotRow;
}

export interface PlanningVessel {
  id: number;
  name: string;
  assetKind?: FleetAssetKind;
  acronym: string;
  registrationNumber?: string;
  active: boolean;
  lengthOverall?: string | null;
}

export interface PlanningEmploymentPeriod {
  hiredOn: string;
  departedOn: string;
  contractType: string;
}

export interface PlanningPerson extends PlanningEmploymentPeriod {
  id: number;
  firstName: string;
  lastName: string;
  functionLabel: string;
  gradeLabel: string;
  roleLabel: string;
  sailorNumber?: string;
  employmentPeriods?: PlanningEmploymentPeriod[];
  birthDate?: string;
  birthPlace?: string;
  identityDocumentNumber?: string;
  identityDocumentType?: string;
  deckCertificateLabel?: string;
  engineCertificateLabel?: string;
  active: boolean;
}

export interface PlanningBoardRowRecord {
  id: number;
  vesselId: number;
  personId: number;
  watchGroup: string;
  functionLabel: string;
  createdAt: string;
}

export interface PlanningAssignmentRecord {
  updatedAt?: string;
  id: number;
  vesselId: number;
  vesselName: string;
  captainPersonId: number | null;
  captainName: string;
  crewPersonId: number;
  crewName: string;
  startsOn: string;
  endsOn: string;
  startsAt?: string;
  endsAt?: string;
  assignmentRole: string;
  statusLabel: string;
  confirmationStatus: PlanningConfirmationStatus;
  watchGroup: string;
  comments: string;
  sourceLabel: string;
}

export interface PlanningDayRecord {
  id: number;
  personId: number | null;
  vesselId: number | null;
  crewName: string;
  captainName: string;
  vesselName: string;
  workDate: string;
  disembarkOn: string;
  yearNumber: number | null;
  monthNumber: number | null;
  monthLabel: string;
  dayNumber: number | null;
  functionLabel: string;
  sailorStatus: string;
  dayStatus: string;
  rhythmLabel: string;
  watchGroup: string;
  slot365: string;
  departureOn: string;
  workedHours: number | null;
  rest24h: number | null;
  cumulative7d: number | null;
  consecutiveRestHours?: number | null;
  restPeriodCount?: number | null;
  nightWorkHours?: number | null;
  comments: string;
  sourceLabel: string;
}

export interface PlanningPeriodRecord {
  id: number;
  personId: number | null;
  vesselId: number | null;
  crewName: string;
  vesselName: string;
  watchGroup: string;
  functionLabel: string;
  sailorStatus: string;
  startsOn: string;
  endsOn: string;
  yearNumber: number | null;
  comments: string;
  slot365SourceId: string;
  slot365SourceKey: string;
  sourceLabel: string;
}

export interface PlanningProjectRecord {
  id: number;
  catalogProjectId?: number | null;
  catalogProjectBillingExcluded?: boolean;
  title: string;
  startsOn: string;
  endsOn: string;
  description: string;
  clientName: string;
  primaryVesselId: number | null;
  primaryVesselName: string;
  secondaryVesselId: number | null;
  secondaryVesselName: string;
  vesselIds?: number[];
  vesselNames?: string[];
  eventType: PlanningFleetEventType;
  responsibleName: string;
  status: string;
  cancelledAt?: string;
  cancellationReason?: string;
  sourceLabel: string;
}

export interface PlanningOperationDocumentRecord {
  id: number;
  planningOccurrenceId: number;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  sharePointWebUrl: string;
  createdAt: string;
}

export interface PlanningCertificateRecord {
  id: number;
  vesselId: number | null;
  vesselName: string;
  title: string;
  status: string;
  expiresOn: string;
  fileUrl: string;
}

export interface PlanningHrDocumentRecord {
  id: number;
  personId: number | null;
  personName: string;
  categoryKey: string;
  title: string;
  status: string;
  issuedOn?: string;
  expiresOn: string;
  requiresCaptainValidation: boolean;
  medicalRestriction: string;
  medicalUnfit: boolean;
  fileUrl: string;
}

export interface PlanningAnnualReviewRecord {
  id: number;
  employeePersonId: number;
  employeeName: string;
  employeeFunction: string;
  managerName: string;
  startsAt: string;
  endsAt: string;
  meetingMode: 'in_person' | 'video';
  meetingLocation: string;
  videoUrl: string;
  status: string;
}

export interface PlanningRuleRecord {
  id: number;
  code: string;
  name: string;
  description: string;
  scope: string;
  controlLevel: 'information' | 'warning' | 'blocking';
  active: boolean;
  effectiveFrom: string;
  configuration: Record<string, unknown>;
  sourceReference: string;
  version: number;
}

export type PlanningPublicationStatus =
  | 'preparation'
  | 'pending_validation'
  | 'validated'
  | 'published'
  | 'modified_after_publication'
  | 'archived';

export type PlanningPublicationAction = 'submit' | 'validate' | 'publish' | 'reopen' | 'archive';

export interface PlanningPublicationRecord {
  id: number;
  vesselId: number | null;
  scopeKey: string;
  startsOn: string;
  endsOn: string;
  status: PlanningPublicationStatus;
  currentVersion: number;
  comment: string;
  submittedAt: string;
  submittedBy: string;
  submittedByName: string;
  validatedAt: string;
  validatedBy: string;
  validatedByName: string;
  publishedAt: string;
  publishedBy: string;
  publishedByName: string;
  lockedAt: string;
  lockedBy: string;
  lockedByName: string;
  updatedAt: string;
  updatedBy: string;
  updatedByName: string;
}

export interface PlanningVersionRecord {
  id: number;
  publicationId: number;
  versionNumber: number;
  comment: string;
  createdAt: string;
  createdBy: string;
  createdByName: string;
}

export interface PlanningHistoryRecord {
  id: number;
  entityKind: string;
  entityId: number;
  action: string;
  payload: Record<string, unknown>;
  changedBy: string;
  changedByName: string;
  changedAt: string;
  vesselId: number | null;
  startsOn: string;
  endsOn: string;
  summary: string;
}

export type PlanningHandoverStatus = 'draft' | 'planned' | 'confirmed' | 'completed' | 'cancelled';

export interface PlanningHandoverPositionRecord {
  id: number;
  handoverId: number;
  positionOrder: number;
  functionLabel: string;
  outgoingPersonId: number | null;
  incomingPersonId: number | null;
  outgoingAssignmentId: number | null;
  incomingAssignmentId: number | null;
  comments: string;
}

export interface PlanningHandoverRecord {
  id: number;
  vesselId: number;
  handoverAt: string;
  location: string;
  durationMinutes: number;
  responsiblePersonId: number;
  comments: string;
  status: PlanningHandoverStatus;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
  positions: PlanningHandoverPositionRecord[];
}

export type PlanningDerogationStatus = 'active' | 'revoked' | 'expired';

export interface PlanningDerogationRecord {
  id: number;
  ruleId: number;
  assignmentId: number | null;
  personId: number;
  vesselId: number;
  reason: string;
  startsAt: string;
  endsAt: string;
  evidenceUrl: string;
  status: PlanningDerogationStatus;
  authorId: string;
  authorName: string;
  createdAt: string;
  updatedAt: string;
}

export interface PlanningDerogationHistoryRecord {
  id: number;
  derogationId: number;
  action: string;
  payload: Record<string, unknown>;
  changedBy: string;
  changedAt: string;
}

export interface PlanningOverview {
  unavailableSources?: string[];
  fleetFunctionOrder?: string[];
  vessels: PlanningVessel[];
  people: PlanningPerson[];
  boardRows?: PlanningBoardRowRecord[];
  genericCrewRows?: GenericCrewRow[];
  assignments: PlanningAssignmentRecord[];
  days: PlanningDayRecord[];
  periods: PlanningPeriodRecord[];
  projects: PlanningProjectRecord[];
  certificates: PlanningCertificateRecord[];
  hrDocuments: PlanningHrDocumentRecord[];
  annualReviews?: PlanningAnnualReviewRecord[];
  hrTrainings?: PlanningHrTraining[];
  hrTrainingsUnavailable?: boolean;
  rules: PlanningRuleRecord[];
  publications: PlanningPublicationRecord[];
  versions: PlanningVersionRecord[];
  history: PlanningHistoryRecord[];
  handovers: PlanningHandoverRecord[];
  derogations: PlanningDerogationRecord[];
  derogationHistory: PlanningDerogationHistoryRecord[];
}

export type PlanningConfirmationStatus = 'provisional' | 'confirmed' | 'cancelled';
export type PlanningFleetEventType = 'operation' | 'transit' | 'maintenance' | 'unavailability';

export interface CreateVesselInput {
  name: string;
  acronym: string;
}

export interface UpdatePlanningVesselInput extends CreateVesselInput {
  id: number;
}

export interface CreatePlanningAssignmentInput {
  vesselId: string;
  captainPersonId: string;
  crewPersonId: string;
  startsOn: string;
  endsOn: string;
  startsAt?: string;
  endsAt?: string;
  assignmentRole: string;
  statusLabel?: string;
  confirmationStatus?: PlanningConfirmationStatus;
  watchGroup?: string;
  comments?: string;
}

export interface UpdatePlanningEventInput {
  id: number;
  kind: 'assignment' | 'day' | 'period';
  vesselId: number;
  vesselName: string;
  startsOn: string;
  endsOn: string;
  startsAt?: string;
  endsAt?: string;
  statusLabel: string;
  confirmationStatus?: PlanningConfirmationStatus;
  functionLabel: string;
  watchGroup: string;
  comments: string;
}

export interface UpdatePlanningProjectInput {
  id: number;
  title: string;
  outOfProject?: boolean;
  startsOn: string;
  endsOn: string;
  status: string;
  vesselId: number;
  vesselName: string;
  eventType: PlanningFleetEventType;
  responsibleName: string;
  clientName: string;
  description: string;
}

export type CreatePlanningProjectInput = Omit<UpdatePlanningProjectInput, 'id'>;

export interface TransitionPlanningPublicationInput {
  action: PlanningPublicationAction;
  publicationId?: number | null;
  startsOn?: string;
  endsOn?: string;
  vesselId?: number | null;
  comment?: string;
}

export interface SavePlanningHandoverPositionInput {
  functionLabel: string;
  outgoingPersonId: string;
  incomingPersonId: string;
  outgoingAssignmentId?: string;
  incomingAssignmentId?: string;
  comments?: string;
}

export interface SavePlanningVesselDayLocationInput {
  vesselId: number;
  workDate: string;
  location: string;
}

export interface SavePlanningAssignmentDayNoteInput {
  assignmentId: number;
  workDate: string;
  note: string;
}

export interface SavePlanningAssignmentDayStateInput extends SavePlanningAssignmentDayNoteInput {
  status: PlanningGridStatus;
  functionLabel?: string;
}

export interface PlanningGridMutationCell {
  personId: number;
  vesselId: number;
  assignmentId?: number | null;
  eventId?: number | null;
  eventKind?: 'assignment' | 'period' | 'day' | null;
  workDate: string;
  status: PlanningGridStatus;
  note: string;
  watchGroup: string;
  functionLabel: string;
}

export interface ApplyPlanningGridCellsResult {
  savedCells: number;
  createdAssignments: number;
}

export interface RemovePlanningGridCellsResult {
  deletedCells: number;
  affectedAssignments: number;
  createdSplits: number;
}

export interface MovePlanningGridCellsResult {
  applied: ApplyPlanningGridCellsResult;
  removed: RemovePlanningGridCellsResult;
}

export interface CreatePlanningBoardInput {
  vesselId: number;
  watchGroup: string;
  startsOn: string;
  endsOn: string;
  positions: Array<{ personId: number; functionLabel: string }>;
}

export interface AddPlanningBoardRowInput {
  vesselId: number;
  watchGroup: string;
  personId: number;
  referenceMonth: string;
}

export interface SavePlanningHandoverInput {
  id?: number | null;
  vesselId: string;
  handoverAt: string;
  location: string;
  durationMinutes: number;
  responsiblePersonId: string;
  comments?: string;
  status: PlanningHandoverStatus;
  positions: SavePlanningHandoverPositionInput[];
}

export function formatPlanningPersonName(person: PlanningPerson): string {
  return [person.firstName, person.lastName].filter(Boolean).join(' ');
}

function textOrEmpty(value: string | null | undefined): string {
  return value || '';
}

function numberOrNull(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function planningConfirmationStatus(value: string | null | undefined): PlanningConfirmationStatus {
  return value === 'provisional' || value === 'cancelled' ? value : 'confirmed';
}

function planningFleetEventType(value: string | null | undefined): PlanningFleetEventType {
  if (value === 'transit' || value === 'maintenance' || value === 'unavailability') return value;
  return 'operation';
}

function mapImportedVesselName(vesselName: string | null, manualVesselName: string | null): string {
  return vesselName || manualVesselName || 'Navire non renseigne';
}

export function mapVesselRows(rows: VesselRow[]): PlanningVessel[] {
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    assetKind: row.asset_kind ?? undefined,
    acronym: row.acronym || '',
    registrationNumber: row.registration_number || '',
    active: row.active,
    lengthOverall: row.length_overall,
  })).sort(compareFleetAssets);
}

export function mapPlanningPeopleRows(rows: PlanningPersonRow[]): PlanningPerson[] {
  return rows.map((row) => ({
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    functionLabel: row.function_label || '',
    gradeLabel: row.grade_label || '',
    roleLabel: row.role_label || '',
    sailorNumber: row.sailor_number || '',
    contractType: row.contract_type || '',
    hiredOn: row.hired_on || '',
    departedOn: row.departed_on || '',
    ...(row.employment_periods?.length ? {
      employmentPeriods: row.employment_periods.map(({ hiredOn, departedOn, contractType }) => ({ hiredOn, departedOn, contractType })),
    } : {}),
    birthDate: row.birth_date || '',
    birthPlace: row.birth_place || '',
    identityDocumentNumber: row.identity_document_number || '',
    identityDocumentType: row.identity_document_type || '',
    deckCertificateLabel: row.deck_certificate_label || '',
    engineCertificateLabel: row.engine_certificate_label || '',
    active: row.active,
  }));
}

export function mapPlanningBoardRowRows(rows: PlanningBoardRowRow[]): PlanningBoardRowRecord[] {
  return rows.map((row) => ({
    id: row.id,
    vesselId: row.vessel_id,
    personId: row.person_id,
    watchGroup: row.watch_group,
    functionLabel: row.function_label || '',
    createdAt: row.created_at,
  }));
}

export function mapPlanningAssignmentRows(
  rows: PlanningAssignmentRow[],
  people: PlanningPerson[],
  vessels: PlanningVessel[],
): PlanningAssignmentRecord[] {
  const personById = new Map(people.map((person) => [person.id, person]));
  const vesselById = new Map(vessels.map((vessel) => [vessel.id, vessel]));

  return rows.map((row) => {
    const vessel = vesselById.get(row.vessel_id);
    const captain = row.captain_person_id ? personById.get(row.captain_person_id) : undefined;
    const crew = personById.get(row.crew_person_id);

    return {
      id: row.id,
      vesselId: row.vessel_id,
      vesselName: vessel?.name || `Navire #${row.vessel_id}`,
      captainPersonId: row.captain_person_id,
      captainName: captain
        ? formatPlanningPersonName(captain)
        : row.captain_person_id
          ? `Capitaine #${row.captain_person_id}`
          : '-',
      crewPersonId: row.crew_person_id,
      crewName: crew ? formatPlanningPersonName(crew) : `Marin #${row.crew_person_id}`,
      startsOn: row.starts_on,
      endsOn: row.ends_on,
      startsAt: row.starts_at || planningLocalDateTimeToUtc(`${row.starts_on}T00:00`),
      endsAt: row.ends_at || planningLocalDateTimeToUtc(`${row.ends_on}T23:59`),
      assignmentRole: row.assignment_role,
      statusLabel: row.status_label || 'En Mer',
      confirmationStatus: planningConfirmationStatus(row.confirmation_status),
      watchGroup: row.watch_group || 'Affectation',
      comments: row.comments || '',
      sourceLabel: row.source_label,
    };
  });
}

export function mapPlanningAssignmentOverviewRows(rows: PlanningAssignmentOverviewRow[]): PlanningAssignmentRecord[] {
  return rows.map((row) => ({
    updatedAt: row.updated_at,
    id: row.id,
    vesselId: row.vessel_id,
    vesselName: row.vessel_name || `Navire #${row.vessel_id}`,
    captainPersonId: row.captain_person_id,
    captainName: row.captain_name || (row.captain_person_id ? `Capitaine #${row.captain_person_id}` : '-'),
    crewPersonId: row.crew_person_id,
    crewName: row.crew_name || `Marin #${row.crew_person_id}`,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    startsAt: row.starts_at || planningLocalDateTimeToUtc(`${row.starts_on}T00:00`),
    endsAt: row.ends_at || planningLocalDateTimeToUtc(`${row.ends_on}T23:59`),
    assignmentRole: row.assignment_role,
    statusLabel: row.status_label || 'En Mer',
    confirmationStatus: planningConfirmationStatus(row.confirmation_status),
    watchGroup: row.watch_group || 'Affectation',
    comments: row.comments || '',
    sourceLabel: row.source_label,
  }));
}

export function mapPlanningDayRows(rows: PlanningDayRow[]): PlanningDayRecord[] {
  return rows.map((row) => ({
    id: row.id,
    personId: row.person_id ?? null,
    vesselId: row.vessel_id ?? null,
    crewName: row.crew_name || 'Marin non renseigne',
    captainName: textOrEmpty(row.captain_name),
    vesselName: mapImportedVesselName(row.vessel_name, row.manual_vessel_name),
    workDate: row.work_date,
    disembarkOn: textOrEmpty(row.disembark_on),
    yearNumber: row.year_number,
    monthNumber: row.month_number,
    monthLabel: textOrEmpty(row.month_label),
    dayNumber: row.day_number,
    functionLabel: textOrEmpty(row.function_label),
    sailorStatus: textOrEmpty(row.sailor_status),
    dayStatus: textOrEmpty(row.day_status),
    rhythmLabel: textOrEmpty(row.rhythm_label),
    watchGroup: textOrEmpty(row.watch_group),
    slot365: textOrEmpty(row.slot365),
    departureOn: textOrEmpty(row.departure_on),
    workedHours: numberOrNull(row.worked_hours),
    rest24h: numberOrNull(row.rest_24h),
    cumulative7d: numberOrNull(row.cumulative_7d),
    consecutiveRestHours: numberOrNull(row.consecutive_rest_hours),
    restPeriodCount: numberOrNull(row.rest_period_count),
    nightWorkHours: numberOrNull(row.night_work_hours),
    comments: textOrEmpty(row.comments),
    sourceLabel: row.source_label,
  }));
}

export function mapPlanningPeriodRows(rows: PlanningPeriodRow[]): PlanningPeriodRecord[] {
  return rows.map((row) => ({
    id: row.id,
    personId: row.person_id ?? null,
    vesselId: row.vessel_id ?? null,
    crewName: row.crew_name || 'Marin non renseigne',
    vesselName: mapImportedVesselName(row.vessel_name, row.manual_vessel_name),
    watchGroup: textOrEmpty(row.watch_group),
    functionLabel: textOrEmpty(row.function_label),
    sailorStatus: textOrEmpty(row.sailor_status),
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    yearNumber: row.year_number,
    comments: textOrEmpty(row.comments),
    slot365SourceId: textOrEmpty(row.slot365_source_id),
    slot365SourceKey: textOrEmpty(row.slot365_source_key),
    sourceLabel: row.source_label,
  }));
}

export function mapPlanningProjectRows(rows: PlanningProjectRow[]): PlanningProjectRecord[] {
  return rows.map((row) => {
    const legacyVesselIds = [row.primary_vessel_id, row.secondary_vessel_id]
      .filter((id): id is number => Number.isInteger(id) && Number(id) > 0);
    const legacyVesselNames = [row.primary_vessel_name, row.secondary_vessel_name]
      .map(textOrEmpty)
      .filter(Boolean);
    const vesselIds = (row.vessel_ids || legacyVesselIds)
      .map(Number)
      .filter((id) => Number.isInteger(id) && id > 0);
    const vesselNames = (row.vessel_names || legacyVesselNames).map(textOrEmpty).filter(Boolean);
    return {
      id: row.id,
      catalogProjectId: row.catalog_project_id ?? null,
      catalogProjectBillingExcluded: row.catalog_project_billing_excluded,
      title: row.title,
      startsOn: textOrEmpty(row.starts_on),
      endsOn: textOrEmpty(row.ends_on || row.starts_on),
      description: projectDescriptionToPlainText(row.description),
      clientName: textOrEmpty(row.client_name),
      primaryVesselId: row.primary_vessel_id,
      primaryVesselName: textOrEmpty(row.primary_vessel_name),
      secondaryVesselId: row.secondary_vessel_id,
      secondaryVesselName: textOrEmpty(row.secondary_vessel_name),
      vesselIds,
      vesselNames,
      eventType: planningFleetEventType(row.event_type),
      responsibleName: textOrEmpty(row.responsible_name),
      status: normalizeProjectStatus(row.status),
      cancelledAt: textOrEmpty(row.cancelled_at),
      cancellationReason: textOrEmpty(row.cancellation_reason),
      sourceLabel: row.source_label,
    };
  });
}

export function mapPlanningCertificateRows(rows: PlanningCertificateRow[]): PlanningCertificateRecord[] {
  return rows.map((row) => ({
    id: row.id,
    vesselId: row.vessel_id,
    vesselName: textOrEmpty(row.vessel_name) || 'Navire non renseigné',
    title: row.title,
    status: textOrEmpty(row.status),
    expiresOn: textOrEmpty(row.expires_on),
    fileUrl: textOrEmpty(row.file_url),
  }));
}

export function mapPlanningHrDocumentRows(rows: PlanningHrDocumentRow[]): PlanningHrDocumentRecord[] {
  return rows.map((row) => ({
    id: row.id,
    personId: row.person_id,
    personName: textOrEmpty(row.person_name),
    categoryKey: textOrEmpty(row.category_key) || 'administrative',
    title: row.title,
    status: textOrEmpty(row.status),
    issuedOn: textOrEmpty(row.issued_on),
    expiresOn: textOrEmpty(row.expires_on),
    requiresCaptainValidation: Boolean(row.requires_captain_validation),
    medicalRestriction: textOrEmpty(row.medical_restriction),
    medicalUnfit: Boolean(row.medical_unfit),
    fileUrl: textOrEmpty(row.file_url),
  }));
}

export function mapPlanningRuleRows(rows: PlanningRuleRow[]): PlanningRuleRecord[] {
  return rows.flatMap((row) => {
    if (!['information', 'warning', 'blocking'].includes(row.control_level)) return [];
    return [{
      id: row.id,
      code: row.code,
      name: row.name,
      description: textOrEmpty(row.description),
      scope: row.scope,
      controlLevel: row.control_level as PlanningRuleRecord['controlLevel'],
      active: row.active,
      effectiveFrom: row.effective_from,
      configuration: row.configuration || {},
      sourceReference: textOrEmpty(row.source_reference),
      version: row.version,
    }];
  });
}

export function mapPlanningPublicationRows(rows: PlanningPublicationRow[]): PlanningPublicationRecord[] {
  const validStatuses: PlanningPublicationStatus[] = [
    'preparation',
    'pending_validation',
    'validated',
    'published',
    'modified_after_publication',
    'archived',
  ];

  return rows.flatMap((row) => {
    if (!validStatuses.includes(row.status as PlanningPublicationStatus)) return [];
    return [{
      id: row.id,
      vesselId: row.vessel_id,
      scopeKey: row.scope_key,
      startsOn: row.starts_on,
      endsOn: row.ends_on,
      status: row.status as PlanningPublicationStatus,
      currentVersion: row.current_version,
      comment: textOrEmpty(row.comment),
      submittedAt: textOrEmpty(row.submitted_at),
      submittedBy: textOrEmpty(row.submitted_by),
      submittedByName: textOrEmpty(row.submitted_by_name),
      validatedAt: textOrEmpty(row.validated_at),
      validatedBy: textOrEmpty(row.validated_by),
      validatedByName: textOrEmpty(row.validated_by_name),
      publishedAt: textOrEmpty(row.published_at),
      publishedBy: textOrEmpty(row.published_by),
      publishedByName: textOrEmpty(row.published_by_name),
      lockedAt: textOrEmpty(row.locked_at),
      lockedBy: textOrEmpty(row.locked_by),
      lockedByName: textOrEmpty(row.locked_by_name),
      updatedAt: row.updated_at,
      updatedBy: textOrEmpty(row.updated_by),
      updatedByName: textOrEmpty(row.updated_by_name),
    }];
  });
}

export function mapPlanningVersionRows(rows: PlanningVersionRow[]): PlanningVersionRecord[] {
  return rows.map((row) => ({
    id: row.id,
    publicationId: row.publication_id,
    versionNumber: row.version_number,
    comment: textOrEmpty(row.comment),
    createdAt: row.created_at,
    createdBy: textOrEmpty(row.created_by),
    createdByName: textOrEmpty(row.created_by_name),
  }));
}

export function mapPlanningHistoryRows(rows: PlanningHistoryRow[]): PlanningHistoryRecord[] {
  return rows.map((row) => ({
    id: row.id,
    entityKind: row.entity_kind,
    entityId: row.entity_id,
    action: row.action,
    payload: row.payload || {},
    changedBy: textOrEmpty(row.changed_by),
    changedByName: textOrEmpty(row.changed_by_name),
    changedAt: row.changed_at,
    vesselId: row.vessel_id,
    startsOn: textOrEmpty(row.starts_on),
    endsOn: textOrEmpty(row.ends_on),
    summary: textOrEmpty(row.summary),
  }));
}

export function mapPlanningHandoverRows(
  rows: PlanningHandoverRow[],
  positionRows: PlanningHandoverPositionRow[],
): PlanningHandoverRecord[] {
  const validStatuses: PlanningHandoverStatus[] = ['draft', 'planned', 'confirmed', 'completed', 'cancelled'];
  const positionsByHandover = new Map<number, PlanningHandoverPositionRecord[]>();
  positionRows.forEach((row) => {
    const positions = positionsByHandover.get(row.handover_id) || [];
    positions.push({
      id: row.id,
      handoverId: row.handover_id,
      positionOrder: row.position_order,
      functionLabel: row.function_label,
      outgoingPersonId: row.outgoing_person_id,
      incomingPersonId: row.incoming_person_id,
      outgoingAssignmentId: row.outgoing_assignment_id,
      incomingAssignmentId: row.incoming_assignment_id,
      comments: textOrEmpty(row.comments),
    });
    positionsByHandover.set(row.handover_id, positions);
  });
  return rows.flatMap((row) => {
    if (!validStatuses.includes(row.status as PlanningHandoverStatus)) return [];
    return [{
      id: row.id,
      vesselId: row.vessel_id,
      handoverAt: row.handover_at,
      location: row.location,
      durationMinutes: row.handover_duration_minutes,
      responsiblePersonId: row.responsible_person_id,
      comments: textOrEmpty(row.comments),
      status: row.status as PlanningHandoverStatus,
      createdBy: textOrEmpty(row.created_by),
      updatedBy: textOrEmpty(row.updated_by),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      positions: (positionsByHandover.get(row.id) || []).sort((left, right) => left.positionOrder - right.positionOrder || left.id - right.id),
    }];
  });
}

export function mapPlanningDerogationRows(rows: PlanningDerogationRow[]): PlanningDerogationRecord[] {
  const validStatuses: PlanningDerogationStatus[] = ['active', 'revoked', 'expired'];
  return rows.flatMap((row) => {
    if (!validStatuses.includes(row.status as PlanningDerogationStatus)) return [];
    return [{
      id: row.id,
      ruleId: row.rule_id,
      assignmentId: row.assignment_id,
      personId: row.person_id,
      vesselId: row.vessel_id,
      reason: row.reason,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      evidenceUrl: textOrEmpty(row.evidence_url),
      status: row.status as PlanningDerogationStatus,
      authorId: row.author_id,
      authorName: row.author_name,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }];
  });
}

export function mapPlanningDerogationHistoryRows(rows: PlanningDerogationHistoryRow[]): PlanningDerogationHistoryRecord[] {
  return rows.map((row) => ({
    id: row.id,
    derogationId: row.entity_id,
    action: row.action,
    payload: row.payload || {},
    changedBy: textOrEmpty(row.changed_by),
    changedAt: row.changed_at,
  }));
}

export async function fetchVessels(client: SupabaseClient, vesselId?: number): Promise<PlanningVessel[]> {
  let query = client.from('vessels').select(VESSEL_SELECT);
  if (vesselId !== undefined) query = query.eq('id', vesselId);
  const { data, error } = await query.order('name', { ascending: true });

  if (error) throwPlanningDataError('load-vessels', 'Impossible de charger les navires.', error);

  return mapVesselRows((data || []) as VesselRow[]);
}

export async function fetchPlanningPeople(client: SupabaseClient, personIds?: readonly number[]): Promise<PlanningPerson[]> {
  if (personIds && !personIds.length) return [];
  let query = client.from('people').select(PLANNING_PERSON_SELECT);
  if (personIds) query = query.in('id', personIds);
  const { data, error } = await query
    .order('last_name', { ascending: true })
    .order('first_name', { ascending: true });

  if (error) throwPlanningDataError('load-people', 'Impossible de charger les marins.', error);

  return mapPlanningPeopleRows((data || []) as PlanningPersonRow[]);
}

export async function fetchPlanningBoardRows(client: SupabaseClient): Promise<PlanningBoardRowRecord[]> {
  const { data, error } = await client
    .from('planning_board_rows')
    .select(PLANNING_BOARD_ROW_SELECT)
    .order('created_at', { ascending: true });

  if (error) throwPlanningDataError('load-board-rows', 'Impossible de charger les lignes vides des bordées.', error);

  return mapPlanningBoardRowRows((data || []) as PlanningBoardRowRow[]);
}

export async function fetchPlanningAssignmentOverviewRows(
  client: SupabaseClient,
): Promise<PlanningAssignmentOverviewRow[]> {
  const { data, error } = await client.rpc('planning_assignment_overview_with_revisions');

  if (error) throwPlanningDataError('load-assignments', 'Impossible de charger les affectations.', error);

  return (data || []) as PlanningAssignmentOverviewRow[];
}

export async function fetchPlanningDays(
  client: SupabaseClient,
  options?: { personIds?: readonly number[]; vesselId?: number; workDate?: string; sourceLabel?: string },
): Promise<PlanningDayRecord[]> {
  const personIds = options?.personIds ? [...new Set(options.personIds.map((id) => planningEntityId(id, 'Le marin')))] : undefined;
  if (personIds && !personIds.length) return [];
  const rows: PlanningDayRow[] = [];
  for (let start = 0; ; start += PLANNING_READ_PAGE_SIZE) {
    let query = client.from('planning_days').select(PLANNING_DAY_SELECT);
    if (personIds) query = query.in('person_id', personIds);
    if (options?.vesselId !== undefined) query = query.eq('vessel_id', options.vesselId);
    if (options?.workDate) query = query.eq('work_date', options.workDate);
    if (options?.sourceLabel) query = query.eq('source_label', options.sourceLabel);
    const { data, error } = await query
      .order('work_date', { ascending: true }).order('crew_name', { ascending: true })
      .order('id', { ascending: true }).range(start, start + PLANNING_READ_PAGE_SIZE - 1);
    if (error) throwPlanningDataError('load-days', 'Impossible de charger les journées du planning.', error);
    const page = (data || []) as PlanningDayRow[];
    rows.push(...page);
    if (page.length < PLANNING_READ_PAGE_SIZE) return mapPlanningDayRows(rows);
  }
}

export interface PlanningGridPeopleRefresh {
  personIds: number[];
  assignments: PlanningAssignmentRecord[];
  days: PlanningDayRecord[];
}

// A grid mutation can create or split assignments and move their daily notes.
// Re-read every date for the affected people under the existing table RLS,
// rather than every person's assignments and the whole audit feed.
export async function fetchPlanningGridPeople(
  client: SupabaseClient,
  personIds: readonly number[],
  context: Pick<PlanningOverview, 'people' | 'vessels'>,
): Promise<PlanningGridPeopleRefresh> {
  const ids = [...new Set(personIds.map((id) => planningEntityId(id, 'Le marin')))];
  if (!ids.length) return { personIds: ids, assignments: [], days: [] };

  const loadAssignments = async () => {
    const rows: PlanningAssignmentRow[] = [];
    for (let start = 0; ; start += PLANNING_READ_PAGE_SIZE) {
      const { data, error } = await client.from('planning_assignments')
        .select(`${PLANNING_ASSIGNMENT_SELECT}, updated_at`).in('crew_person_id', ids)
        .order('id', { ascending: true }).range(start, start + PLANNING_READ_PAGE_SIZE - 1);
      if (error) throwPlanningDataError('load-assignments', 'Impossible de charger les affectations.', error);
      const page = (data || []) as PlanningAssignmentRow[];
      rows.push(...page);
      if (page.length < PLANNING_READ_PAGE_SIZE) break;
    }
    const people = new Map(context.people.map((person) => [person.id, person]));
    const vessels = new Map(context.vessels.map((vessel) => [vessel.id, vessel]));
    const personName = (id: number | null) => {
      const person = id === null ? undefined : people.get(id);
      return person ? formatPlanningPersonName(person).trim() : null;
    };
    return mapPlanningAssignmentOverviewRows(rows.map((row) => ({
      ...row,
      vessel_name: vessels.get(row.vessel_id)?.name || null,
      captain_name: personName(row.captain_person_id),
      crew_name: personName(row.crew_person_id),
    })));
  };
  const [assignments, days] = await Promise.all([loadAssignments(), fetchPlanningDays(client, { personIds: ids })]);
  return { personIds: ids, assignments, days };
}

function mergePlanningPeopleRecords<T extends { id: number }>(
  current: T[], incoming: T[], inScope: (record: T) => boolean,
): T[] {
  const remaining = new Map(incoming.filter(inScope).map((record) => [record.id, record]));
  const merged = current.flatMap((record) => {
    if (!inScope(record)) return [record];
    const replacement = remaining.get(record.id);
    remaining.delete(record.id);
    if (!replacement) return [];
    const keys = Object.keys(record) as Array<keyof T>;
    return [keys.length === Object.keys(replacement).length
      && keys.every((key) => Object.is(record[key], replacement[key])) ? record : replacement];
  });
  merged.push(...remaining.values());
  return merged.length === current.length && merged.every((record, index) => record === current[index]) ? current : merged;
}

export function mergePlanningDaysForPeople(
  current: PlanningDayRecord[], incoming: PlanningDayRecord[], personIds: readonly number[],
): PlanningDayRecord[] {
  const ids = new Set(personIds);
  return mergePlanningPeopleRecords(current, incoming, (row) => row.personId !== null && ids.has(row.personId));
}

export function mergePlanningGridPeople(overview: PlanningOverview, refresh: PlanningGridPeopleRefresh): PlanningOverview {
  const ids = new Set(refresh.personIds);
  if (!ids.size) return overview;
  const assignments = mergePlanningPeopleRecords(overview.assignments, refresh.assignments, (row) => ids.has(row.crewPersonId));
  const days = mergePlanningDaysForPeople(overview.days, refresh.days, refresh.personIds);
  return assignments === overview.assignments && days === overview.days ? overview : { ...overview, assignments, days };
}

export async function fetchPlanningPeriods(
  client: SupabaseClient, options?: { vesselId: number; date: string },
): Promise<PlanningPeriodRecord[]> {
  const rows: PlanningPeriodRow[] = [];

  for (let pageStart = 0; ; pageStart += PLANNING_READ_PAGE_SIZE) {
    let query = client.from('planning_periods').select(PLANNING_PERIOD_SELECT);
    if (options) query = query.eq('vessel_id', options.vesselId).lte('starts_on', options.date).gte('ends_on', options.date);
    const { data, error } = await query
      .order('starts_on', { ascending: true })
      .order('crew_name', { ascending: true })
      .order('id', { ascending: true })
      .range(pageStart, pageStart + PLANNING_READ_PAGE_SIZE - 1);

    if (error) throwPlanningDataError('load-periods', 'Impossible de charger les périodes du planning.', error);

    const page = (data || []) as PlanningPeriodRow[];
    rows.push(...page);

    if (page.length < PLANNING_READ_PAGE_SIZE) {
      return mapPlanningPeriodRows(rows);
    }
  }
}

// The server rechecks RLS and fingerprints the complete visible result on every
// read. A cached result is never displayed before that validation, including
// after a user, company or permission change on the same Supabase client.
const planningPeriodCache = new WeakMap<SupabaseClient, { revision: string; periods: PlanningPeriodRecord[] }>();

export async function fetchCachedPlanningPeriods(client: SupabaseClient): Promise<PlanningPeriodRecord[]> {
  const previous = planningPeriodCache.get(client);
  const { data, error } = await client.rpc('read_planning_periods', { p_known_revision: previous?.revision || null });
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') return fetchPlanningPeriods(client);
    throwPlanningDataError('load-periods', 'Impossible de charger les périodes du planning.', error);
  }
  const result = data as { revision: string; periods: PlanningPeriodRow[] | null } | null;
  if (!result || typeof result.revision !== 'string') throw new Error('Réponse des périodes du planning invalide.');
  if (result.periods === null && previous?.revision === result.revision) return previous.periods;
  if (!Array.isArray(result.periods)) throw new Error('Les périodes du planning doivent être rechargées.');
  const periods = mapPlanningPeriodRows(result.periods);
  planningPeriodCache.set(client, { revision: result.revision, periods });
  return periods;
}

export async function fetchPlanningProjects(client: SupabaseClient): Promise<PlanningProjectRecord[]> {
  const { data, error } = await client
    .from('planning_operations_view')
    .select(PLANNING_PROJECT_SELECT)
    .order('starts_on', { ascending: true, nullsFirst: false })
    .order('title', { ascending: true });
  if (error) throwPlanningDataError('load-projects', 'Impossible de charger les projets du planning.', error);
  return mapPlanningProjectRows((data || []) as unknown as PlanningProjectRow[]);
}

export async function fetchPlanningOperationDocuments(
  client: SupabaseClient,
  planningOccurrenceId: number,
): Promise<PlanningOperationDocumentRecord[]> {
  const { data, error } = await client
    .from('project_generated_documents')
    .select(PLANNING_OPERATION_DOCUMENT_SELECT)
    .eq('planning_occurrence_id', planningOccurrenceId)
    .eq('document_type', 'operation_attachment')
    .order('created_at', { ascending: false });
  if (error) throwPlanningDataError(
    'load-project-operation-documents',
    'Impossible de charger les documents de cette opération.',
    error,
  );
  return ((data || []) as Array<Record<string, unknown>>).map((row) => ({
    id: Number(row.id),
    planningOccurrenceId: Number(row.planning_occurrence_id),
    fileName: String(row.file_name || ''),
    mimeType: String(row.mime_type || ''),
    fileSizeBytes: Number(row.file_size_bytes) || 0,
    sharePointWebUrl: String(row.sharepoint_web_url || ''),
    createdAt: String(row.created_at || ''),
  }));
}

export async function fetchPlanningCertificates(client: SupabaseClient): Promise<PlanningCertificateRecord[]> {
  const { data, error } = await client
    .from('fleet_certificates')
    .select(PLANNING_CERTIFICATE_SELECT)
    .eq('is_active_fleet', true)
    .order('expires_on', { ascending: true, nullsFirst: false });
  if (error) throwPlanningDataError('load-certificates', 'Impossible de charger les certificats de la flotte.', error);
  return mapPlanningCertificateRows((data || []) as unknown as PlanningCertificateRow[]);
}

export async function fetchPlanningHrDocuments(client: SupabaseClient): Promise<PlanningHrDocumentRecord[]> {
  const rows: PlanningHrDocumentRow[] = [];
  for (let start = 0; ; start += PLANNING_READ_PAGE_SIZE) {
    const { data, error } = await client
      .from('hr_documents')
      .select(PLANNING_HR_DOCUMENT_SELECT)
      .order('expires_on', { ascending: true, nullsFirst: false })
      .order('id', { ascending: true })
      .range(start, start + PLANNING_READ_PAGE_SIZE - 1);
    if (error) throwPlanningDataError('load-hr-documents', 'Impossible de charger les documents des marins.', error);
    const page = (data || []) as PlanningHrDocumentRow[];
    rows.push(...page);
    if (page.length < PLANNING_READ_PAGE_SIZE) return mapPlanningHrDocumentRows(rows);
  }
}

export async function fetchPlanningAnnualReviews(client: SupabaseClient): Promise<PlanningAnnualReviewRecord[]> {
  const { data, error } = await client
    .from('annual_reviews')
    .select('id,employee_person_id,employee_name_snapshot,employee_function_snapshot,manager_name_snapshot,starts_at,ends_at,meeting_mode,meeting_location,video_url,status')
    .in('status', ['scheduled', 'collaborator_submitted', 'awaiting_signature', 'archived'])
    .order('starts_at', { ascending: true });
  if (error) throwPlanningDataError('load-annual-reviews', 'Impossible de charger les entretiens annuels.', error);
  return ((data || []) as Array<Record<string, unknown>>).map((row) => ({
    id: Number(row.id),
    employeePersonId: Number(row.employee_person_id),
    employeeName: String(row.employee_name_snapshot || ''),
    employeeFunction: String(row.employee_function_snapshot || ''),
    managerName: String(row.manager_name_snapshot || ''),
    startsAt: String(row.starts_at || ''),
    endsAt: String(row.ends_at || ''),
    meetingMode: row.meeting_mode === 'video' ? 'video' : 'in_person',
    meetingLocation: String(row.meeting_location || ''),
    videoUrl: String(row.video_url || ''),
    status: String(row.status || ''),
  }));
}

export async function fetchPlanningRules(client: SupabaseClient): Promise<PlanningRuleRecord[]> {
  const { data, error } = await client
    .from('planning_rules')
    .select(PLANNING_RULE_SELECT)
    .order('code', { ascending: true });
  if (error) throwPlanningDataError('load-rules', 'Impossible de charger les règles du planning.', error);
  return mapPlanningRuleRows((data || []) as unknown as PlanningRuleRow[]);
}

export async function fetchPlanningPublications(client: SupabaseClient): Promise<PlanningPublicationRecord[]> {
  const { data, error } = await client
    .from('planning_publications')
    .select(PLANNING_PUBLICATION_SELECT)
    .order('updated_at', { ascending: false });
  if (error) throwPlanningDataError('load-publications', 'Impossible de charger les états de publication.', error);
  return mapPlanningPublicationRows((data || []) as unknown as PlanningPublicationRow[]);
}

export async function fetchPlanningVersions(client: SupabaseClient): Promise<PlanningVersionRecord[]> {
  const { data, error } = await client.rpc('planning_release_history');
  if (error) throwPlanningDataError('load-versions', 'Impossible de charger les versions diffusées.', error);
  return mapPlanningVersionRows((data || []) as unknown as PlanningVersionRow[]);
}

export async function fetchPlanningHistory(client: SupabaseClient): Promise<PlanningHistoryRecord[]> {
  const { data, error } = await client
    .from('planning_change_log')
    .select(PLANNING_HISTORY_SELECT)
    .order('changed_at', { ascending: false })
    .limit(250);
  if (error) throwPlanningDataError('load-history', 'Impossible de charger l’historique du Planning.', error);
  return mapPlanningHistoryRows((data || []) as unknown as PlanningHistoryRow[]);
}

export async function fetchPlanningHandovers(client: SupabaseClient): Promise<PlanningHandoverRecord[]> {
  const [handoverResult, positionResult] = await Promise.all([
    client.from('planning_handovers').select(PLANNING_HANDOVER_SELECT).order('handover_at', { ascending: false }),
    client.from('planning_handover_positions').select(PLANNING_HANDOVER_POSITION_SELECT).order('position_order', { ascending: true }),
  ]);
  if (handoverResult.error) throwPlanningDataError('load-handovers', 'Impossible de charger les relèves.', handoverResult.error);
  if (positionResult.error) throwPlanningDataError('load-handover-positions', 'Impossible de charger les bordées des relèves.', positionResult.error);
  return mapPlanningHandoverRows(
    (handoverResult.data || []) as unknown as PlanningHandoverRow[],
    (positionResult.data || []) as unknown as PlanningHandoverPositionRow[],
  );
}

export async function fetchPlanningDerogations(client: SupabaseClient): Promise<{
  derogations: PlanningDerogationRecord[];
  history: PlanningDerogationHistoryRecord[];
}> {
  const [derogationResult, historyResult] = await Promise.all([
    client.from('planning_derogations').select(PLANNING_DEROGATION_SELECT).order('created_at', { ascending: false }),
    client
      .from('planning_change_log')
      .select(PLANNING_DEROGATION_HISTORY_SELECT)
      .eq('entity_kind', 'derogation')
      .order('changed_at', { ascending: false }),
  ]);
  if (derogationResult.error) throwPlanningDataError('load-derogations', 'Impossible de charger les dérogations.', derogationResult.error);
  if (historyResult.error) throwPlanningDataError('load-derogation-history', 'Impossible de charger l’historique des dérogations.', historyResult.error);
  return {
    derogations: mapPlanningDerogationRows((derogationResult.data || []) as unknown as PlanningDerogationRow[]),
    history: mapPlanningDerogationHistoryRows((historyResult.data || []) as unknown as PlanningDerogationHistoryRow[]),
  };
}

async function fetchLatestPlanningReleaseSnapshot(client: SupabaseClient): Promise<PlanningReleaseSnapshotRow | null> {
  const { data, error } = await client.rpc('latest_planning_release');
  if (error) throwPlanningDataError('load-latest-release', 'Impossible de charger la dernière version diffusée.', error);
  if (!data) return null;
  return (data as unknown as LatestPlanningReleaseRow).snapshot || null;
}

export async function fetchPlanningCrewListRecords(
  client: SupabaseClient, vesselId: number, date: string, publishedOnly: boolean,
): Promise<Pick<PlanningOverview, 'assignments' | 'days' | 'periods'>> {
  const activeAssignment = (assignment: PlanningAssignmentOverviewRow) =>
    assignment.vessel_id === vesselId && assignment.starts_on <= date && assignment.ends_on >= date
    && assignment.confirmation_status !== 'cancelled';
  if (publishedOnly) {
    const snapshot = await fetchLatestPlanningReleaseSnapshot(client);
    return {
      assignments: mapPlanningAssignmentOverviewRows((snapshot?.assignments || []).filter(activeAssignment)),
      days: mapPlanningDayRows((snapshot?.days || []).filter((day) => day.vessel_id === vesselId
        && day.work_date === date && day.source_label === PLANNING_ASSIGNMENT_NOTE_SOURCE)),
      periods: mapPlanningPeriodRows((snapshot?.periods || []).filter((period) =>
        period.vessel_id === vesselId && period.starts_on <= date && period.ends_on >= date)),
    };
  }
  const [assignmentRows, periods, days] = await Promise.all([
    fetchPlanningAssignmentOverviewRows(client),
    fetchPlanningPeriods(client, { vesselId, date }),
    fetchPlanningDays(client, { vesselId, workDate: date, sourceLabel: PLANNING_ASSIGNMENT_NOTE_SOURCE }),
  ]);
  return { assignments: mapPlanningAssignmentOverviewRows(assignmentRows.filter(activeAssignment)), periods, days };
}

function mapPlanningReleaseSnapshot(snapshot: PlanningReleaseSnapshotRow | null): Pick<
  PlanningOverview,
  'assignments' | 'days' | 'periods' | 'projects' | 'handovers' | 'derogations'
> {
  const handoverRows = snapshot?.handovers || [];
  return {
    assignments: mapPlanningAssignmentOverviewRows(snapshot?.assignments || []),
    days: mapPlanningDayRows(snapshot?.days || []),
    periods: mapPlanningPeriodRows(snapshot?.periods || []),
    projects: mapPlanningProjectRows(snapshot?.projects || []),
    handovers: mapPlanningHandoverRows(
      handoverRows,
      handoverRows.flatMap((handover) => handover.positions || []),
    ),
    derogations: mapPlanningDerogationRows(snapshot?.derogations || []),
  };
}

export interface FetchPlanningOverviewOptions {
  publishedOnly?: boolean;
  includeHistory?: boolean;
  cachedPeriods?: boolean;
}

async function loadHrTrainings(client: SupabaseClient) {
  try {
    const hrTrainings = await fetchPlanningHrTrainings(client);
    return hrTrainings.length ? { hrTrainings } : {};
  } catch (error) {
    if (isPlanningAccessError(error)) throw error;
    reportPlanningTechnicalError('load-hr-trainings', error, 'warning');
    return { hrTrainingsUnavailable: true };
  }
}

export async function fetchPlanningOverview(
  client: SupabaseClient,
  options: FetchPlanningOverviewOptions = {},
): Promise<PlanningOverview> {
  const unavailableSources: string[] = [];
  async function optional<T>(label: string, request: Promise<T[]>): Promise<T[]> {
    try {
      return await request;
    } catch (error) {
      if (isPlanningAccessError(error)) throw error;
      unavailableSources.push(label);
      reportPlanningTechnicalError('load-optional-' + label, error, 'warning');
      return [];
    }
  }

  // Never substitute an empty list for the grid, a permission failure or
  // a mandatory assignment control (rules and crew documents).
  const common = Promise.all([
    fetchVessels(client),
    fetchPlanningPeople(client),
    fetchPlanningRules(client),
    fetchPlanningHrDocuments(client),
    optional('certificats de la flotte', fetchPlanningCertificates(client)),
    optional('entretiens annuels', fetchPlanningAnnualReviews(client)),
    optional('versions diffusées', fetchPlanningVersions(client)),
    optional('ordre des fonctions', fetchPlanningFleetOrder(client)),
    loadHrTrainings(client),
  ]);
  const [base, grid] = await Promise.all([
    common,
    options.publishedOnly
      ? fetchLatestPlanningReleaseSnapshot(client).then((snapshot) => ({
          boardRows: [], ...mapPlanningReleaseSnapshot(snapshot), history: [],
        }))
      : Promise.all([
          fetchPlanningBoardRows(client),
          fetchPlanningAssignmentOverviewRows(client),
          fetchPlanningDays(client),
          options.cachedPeriods ? fetchCachedPlanningPeriods(client) : fetchPlanningPeriods(client),
          fetchPlanningProjects(client),
          options.includeHistory === false ? Promise.resolve([]) : optional('historique', fetchPlanningHistory(client)),
          fetchPlanningHandovers(client),
          fetchGenericCrewRows(client),
        ]).then(([boardRows, assignmentRows, days, periods, projects, history, handovers, genericCrewRows]) => ({
          boardRows, assignments: mapPlanningAssignmentOverviewRows(assignmentRows),
          days, periods, projects, history, handovers, genericCrewRows, derogations: [],
        })),
  ]);
  const [vessels, people, rules, hrDocuments, certificates, annualReviews, versions, fleetFunctionOrder, trainings] = base;
  return {
    ...grid,
    ...trainings,
    ...(unavailableSources.length ? { unavailableSources: unavailableSources.sort() } : {}),
    vessels,
    people,
    fleetFunctionOrder,
    certificates,
    hrDocuments,
    ...(annualReviews.length ? { annualReviews } : {}),
    rules,
    publications: [],
    versions,
    derogationHistory: [],
  };
}

export async function publishPlanningRelease(client: SupabaseClient): Promise<PlanningVersionRecord> {
  const { data, error } = await client.rpc('publish_planning_release');
  if (error) throwPlanningDataError('publish-release', 'Impossible de diffuser le planning.', error);
  const row = (Array.isArray(data) ? data[0] : data) as PlanningVersionRow | null;
  const release = row ? mapPlanningVersionRows([row])[0] : undefined;
  if (!release) throw new Error('La diffusion du planning n’a pas renvoyé de version valide.');
  return release;
}

export async function transitionPlanningPublication(
  client: SupabaseClient,
  input: TransitionPlanningPublicationInput,
): Promise<PlanningPublicationRecord> {
  if (input.action === 'submit') {
    assertPlanningDateRange(input.startsOn || '', input.endsOn || '');
    optionalPlanningEntityId(input.vesselId, 'Le navire');
  } else {
    planningEntityId(input.publicationId, 'La publication');
  }

  const { data, error } = await client.rpc('transition_planning_publication', {
    p_action: input.action,
    p_publication_id: input.publicationId ?? null,
    p_starts_on: input.startsOn || null,
    p_ends_on: input.endsOn || null,
    p_vessel_id: input.vesselId ?? null,
    p_comment: input.comment?.trim() || null,
  });

  if (error) throwPlanningDataError('transition-publication', 'Impossible de mettre à jour la publication du planning.', error);
  const row = (Array.isArray(data) ? data[0] : data) as PlanningPublicationRow | null;
  const publication = row ? mapPlanningPublicationRows([row])[0] : undefined;
  if (!publication) throw new Error('La publication du planning n’a pas renvoyé de résultat valide.');
  return publication;
}

export async function createVessel(client: SupabaseClient, input: CreateVesselInput): Promise<PlanningVessel> {
  const vesselName = requiredPlanningText(input.name, 'Le nom du navire');

  const payload = {
    name: vesselName,
    acronym: input.acronym.trim() || null,
  };
  const { data, error } = await client.from('vessels').insert(payload).select(VESSEL_SELECT).single();

  if (error) throwPlanningDataError('create-vessel', "Impossible d'ajouter ce navire.", error);

  const vessel = mapVesselRows([data as VesselRow])[0];
  await writeVesselChangeLog(client, vessel.id, 'create', { name: vessel.name, acronym: vessel.acronym });
  return vessel;
}

export async function createPlanningAssignment(
  client: SupabaseClient,
  input: CreatePlanningAssignmentInput,
): Promise<PlanningAssignmentRow> {
  const vesselId = planningEntityId(input.vesselId, 'Le navire');
  const captainPersonId = optionalPlanningEntityId(input.captainPersonId, 'Le capitaine');
  const crewPersonId = planningEntityId(input.crewPersonId, 'Le marin');
  const hasTimes = Boolean(input.startsAt || input.endsAt);
  if (hasTimes) assertPlanningDateTimeRange(input.startsAt || '', input.endsAt || '');
  else assertPlanningDateRange(input.startsOn, input.endsOn);
  const startsAt = hasTimes ? planningLocalDateTimeToUtc(input.startsAt || '') : undefined;
  const endsAt = hasTimes ? planningLocalDateTimeToUtc(input.endsAt || '') : undefined;
  const startsOn = startsAt ? planningDateFromTimestamp(startsAt) : input.startsOn;
  const endsOn = endsAt ? planningDateFromTimestamp(endsAt) : input.endsOn;

  const payload = {
    vessel_id: vesselId,
    captain_person_id: captainPersonId,
    crew_person_id: crewPersonId,
    starts_on: startsOn,
    ends_on: endsOn,
    ...(startsAt && endsAt ? { starts_at: startsAt, ends_at: endsAt } : {}),
    assignment_role: input.assignmentRole.trim() || 'crew',
    status_label: requiredPlanningText(input.statusLabel || 'En Mer', 'Le statut'),
    confirmation_status: input.confirmationStatus || 'confirmed',
    watch_group: input.watchGroup?.trim() || 'Affectation',
    comments: input.comments?.trim() || null,
    source_label: 'seapilot',
  };
  const { data, error } = await client
    .from('planning_assignments')
    .insert(payload)
    .select(PLANNING_ASSIGNMENT_SELECT)
    .single();

  if (error) throwPlanningDataError('create-assignment', "Impossible d'ajouter cette affectation.", error);

  return data as PlanningAssignmentRow;
}

export async function updatePlanningVessel(client: SupabaseClient, input: UpdatePlanningVesselInput): Promise<PlanningVessel> {
  const vesselId = planningEntityId(input.id, 'Le navire');
  const vesselName = requiredPlanningText(input.name, 'Le nom du navire');
  const payload = {
    name: vesselName,
    acronym: input.acronym.trim() || null,
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await client.from('vessels').update(payload).eq('id', vesselId).select(VESSEL_SELECT).single();
  if (error) throwPlanningDataError('update-vessel', 'Impossible de modifier ce navire.', error);
  const vessel = mapVesselRows([data as VesselRow])[0];
  await writeVesselChangeLog(client, vessel.id, 'update', { name: vessel.name, acronym: vessel.acronym });
  return vessel;
}

export async function savePlanningVesselDayLocation(
  client: SupabaseClient,
  input: SavePlanningVesselDayLocationInput,
): Promise<number | null> {
  const vesselId = planningEntityId(input.vesselId, 'Le navire');
  assertSinglePlanningDay(input.workDate, input.workDate);
  const location = input.location.trim();
  if (location.length > 80) throw new Error('Le lieu quotidien ne peut pas dépasser 80 caractères.');

  const { data, error } = await client.rpc('save_planning_vessel_day_location', {
    p_vessel_id: vesselId,
    p_work_date: input.workDate,
    p_location: location,
  });
  if (error) throwPlanningDataError('save-vessel-day-location', 'Impossible d’enregistrer le lieu quotidien.', error);
  return typeof data === 'number' ? data : null;
}

export async function savePlanningAssignmentDayNote(
  client: SupabaseClient,
  input: SavePlanningAssignmentDayNoteInput,
): Promise<number | null> {
  const assignmentId = planningEntityId(input.assignmentId, "L'affectation");
  assertSinglePlanningDay(input.workDate, input.workDate);
  const note = input.note.trim();
  if (note.length > 32) throw new Error('Le texte quotidien ne peut pas dépasser 32 caractères.');

  const { data, error } = await client.rpc('save_planning_assignment_day_note', {
    p_assignment_id: assignmentId,
    p_work_date: input.workDate,
    p_note: note,
  });
  if (error) throwPlanningDataError('save-assignment-day-note', 'Impossible d’enregistrer le texte quotidien.', error);
  return typeof data === 'number' ? data : null;
}

export async function savePlanningAssignmentDayState(
  client: SupabaseClient,
  input: SavePlanningAssignmentDayStateInput,
): Promise<number | null> {
  const assignmentId = planningEntityId(input.assignmentId, "L'affectation");
  assertSinglePlanningDay(input.workDate, input.workDate);
  const note = input.note.trim();
  if (!isPlanningGridStatus(input.status)) throw new Error('Le statut quotidien est invalide.');
  if (note.length > 32) throw new Error('Le commentaire quotidien ne peut pas dépasser 32 caractères.');
  const functionLabel = input.functionLabel === undefined ? undefined : requiredPlanningText(input.functionLabel, 'La fonction temporaire');
  const { data, error } = await client.rpc(functionLabel === undefined ? 'save_planning_assignment_day_state' : 'save_planning_assignment_day_details', {
    p_assignment_id: assignmentId,
    p_work_date: input.workDate,
    p_status: input.status,
    p_note: note,
    ...(functionLabel === undefined ? {} : { p_function_label: functionLabel }),
  });
  if (error) throwPlanningDataError('save-assignment-day-state', 'Impossible d’enregistrer le statut quotidien.', error);
  return typeof data === 'number' ? data : null;
}

export async function savePlanningAssignmentDayStates(
  client: SupabaseClient,
  input: Omit<SavePlanningAssignmentDayStateInput, 'workDate'> & { startsOn: string; endsOn: string },
): Promise<void> {
  const assignmentId = planningEntityId(input.assignmentId, "L'affectation");
  assertPlanningDateRange(input.startsOn, input.endsOn);
  const note = input.note.trim();
  if (!isPlanningGridStatus(input.status)) throw new Error('Le statut quotidien est invalide.');
  if (note.length > 32) throw new Error('Le commentaire quotidien ne peut pas dépasser 32 caractères.');
  const functionLabel = input.functionLabel === undefined ? undefined : requiredPlanningText(input.functionLabel, 'La fonction temporaire');
  const { error } = await client.rpc(functionLabel === undefined ? 'save_planning_assignment_day_states' : 'save_planning_assignment_day_details_range', {
    p_assignment_id: assignmentId,
    p_starts_on: input.startsOn,
    p_ends_on: input.endsOn,
    p_status: input.status,
    p_note: note,
    ...(functionLabel === undefined ? {} : { p_function_label: functionLabel }),
  });
  if (error) throwPlanningDataError('save-assignment-day-states', 'Impossible d’enregistrer les statuts quotidiens.', error);
}

function planningGridMutationPayload(cells: PlanningGridMutationCell[]) {
  if (!cells.length || cells.length > 744) throw new Error('Sélectionnez entre 1 et 744 cases du planning.');
  return cells.map((cell) => {
    const personId = planningEntityId(cell.personId, 'Le marin');
    const vesselId = planningEntityId(cell.vesselId, 'Le navire');
    const assignmentId = cell.assignmentId ? planningEntityId(cell.assignmentId, "L'affectation") : null;
    assertSinglePlanningDay(cell.workDate, cell.workDate);
    if (!isPlanningGridStatus(cell.status)) throw new Error('Le statut quotidien est invalide.');
    if (cell.note.trim().length > 32) throw new Error('Le commentaire quotidien ne peut pas dépasser 32 caractères.');
    const payload = {
      personId,
      vesselId,
      assignmentId,
      workDate: cell.workDate,
      status: cell.status,
      note: cell.note.trim(),
      watchGroup: cell.watchGroup.trim() || 'Affectation',
      functionLabel: cell.functionLabel.trim() || 'Équipage',
    };
    if (!cell.eventKind && !cell.eventId) return payload;
    const eventId = planningEntityId(cell.eventId, "L'événement source");
    if (!['assignment', 'period', 'day'].includes(cell.eventKind || '')) throw new Error("Le type d'événement source est invalide.");
    return { ...payload, eventId, eventKind: cell.eventKind };
  });
}

export async function applyPlanningGridCells(
  client: SupabaseClient,
  cells: PlanningGridMutationCell[],
): Promise<ApplyPlanningGridCellsResult> {
  const { data, error } = await client.rpc('apply_planning_grid_cells', {
    p_cells: planningGridMutationPayload(cells),
  });
  if (error) throwPlanningDataError('apply-planning-grid-cells', 'Impossible d’enregistrer les cases sélectionnées.', error);
  return (data || { savedCells: 0, createdAssignments: 0 }) as ApplyPlanningGridCellsResult;
}

export async function removePlanningGridCells(
  client: SupabaseClient,
  cells: PlanningGridMutationCell[],
  reason: string,
): Promise<RemovePlanningGridCellsResult> {
  const normalizedReason = requiredPlanningText(reason, 'Le motif');
  if (normalizedReason.length > 240) throw new Error('Le motif ne peut pas dépasser 240 caractères.');
  const { data, error } = await client.rpc('remove_planning_grid_cells', {
    p_cells: planningGridMutationPayload(cells),
    p_reason: normalizedReason,
  });
  if (error) throwPlanningDataError('remove-planning-grid-cells', 'Impossible d’effacer les cases sélectionnées.', error);
  return (data || { deletedCells: 0, affectedAssignments: 0, createdSplits: 0 }) as RemovePlanningGridCellsResult;
}

export async function resolvePlanningGridConflictCells(
  client: SupabaseClient,
  cells: PlanningGridMutationCell[],
  reason: string,
): Promise<RemovePlanningGridCellsResult> {
  const normalizedReason = requiredPlanningText(reason, 'Le motif');
  if (normalizedReason.length > 240) throw new Error('Le motif ne peut pas dépasser 240 caractères.');
  const { data, error } = await client.rpc('resolve_planning_grid_conflict_cells', {
    p_cells: planningGridMutationPayload(cells),
    p_reason: normalizedReason,
  });
  if (error) throwPlanningDataError('resolve-planning-grid-conflict', 'Impossible de résoudre le conflit sélectionné.', error);
  return (data || { deletedCells: 0, affectedAssignments: 0, createdSplits: 0 }) as RemovePlanningGridCellsResult;
}

export async function movePlanningGridCells(
  client: SupabaseClient,
  sourceCells: PlanningGridMutationCell[],
  targetCells: PlanningGridMutationCell[],
  reason: string,
): Promise<MovePlanningGridCellsResult> {
  const normalizedReason = requiredPlanningText(reason, 'Le motif');
  const { data, error } = await client.rpc('move_planning_grid_cells', {
    p_source_cells: planningGridMutationPayload(sourceCells),
    p_target_cells: planningGridMutationPayload(targetCells),
    p_reason: normalizedReason,
  });
  if (error) throwPlanningDataError('move-planning-grid-cells', 'Impossible de déplacer les cases sélectionnées.', error);
  return (data || {
    applied: { savedCells: 0, createdAssignments: 0 },
    removed: { deletedCells: 0, affectedAssignments: 0, createdSplits: 0 },
  }) as MovePlanningGridCellsResult;
}

export async function createPlanningBoardAssignments(
  client: SupabaseClient,
  input: CreatePlanningBoardInput,
): Promise<number[]> {
  const vesselId = planningEntityId(input.vesselId, 'Le navire');
  assertPlanningDateRange(input.startsOn, input.endsOn);
  const positions = input.positions.map((position) => ({
    personId: planningEntityId(position.personId, 'Le marin'),
    functionLabel: requiredPlanningText(position.functionLabel, 'La fonction'),
  }));
  if (!positions.length) throw new Error('Sélectionnez au moins un marin pour créer la bordée.');
  const { data, error } = await client.rpc('create_planning_board_assignments', {
    p_vessel_id: vesselId,
    p_watch_group: requiredPlanningText(input.watchGroup, 'La bordée'),
    p_starts_on: input.startsOn,
    p_ends_on: input.endsOn,
    p_positions: positions,
  });
  if (error) throwPlanningDataError('create-planning-board', 'Impossible de créer cette bordée.', error);
  return Array.isArray(data) ? data.map(Number).filter((id) => Number.isSafeInteger(id) && id > 0) : [];
}

export async function addPlanningBoardRow(
  client: SupabaseClient,
  input: AddPlanningBoardRowInput,
): Promise<number> {
  const vesselId = planningEntityId(input.vesselId, 'Le navire');
  const personId = planningEntityId(input.personId, 'Le marin');
  const watchGroup = requiredPlanningText(input.watchGroup, 'La bordée');
  const referenceMonth = input.referenceMonth;
  if (!isPlanningDate(referenceMonth)) throw new Error('Le mois de référence doit être une date valide.');
  const { data, error } = await client.rpc('add_planning_board_row_for_month', {
    p_vessel_id: vesselId,
    p_watch_group: watchGroup,
    p_person_id: personId,
    p_reference_month: referenceMonth,
  });
  if (error) throwPlanningDataError('add-board-row', 'Impossible d’ajouter cette ligne de marin.', error);
  const id = Number(data);
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error('La ligne ajoutée n’a pas renvoyé un identifiant valide.');
  return id;
}

export async function deletePlanningBoardRow(client: SupabaseClient, rowId: number): Promise<void> {
  const id = planningEntityId(rowId, 'La ligne');
  const { error } = await client.rpc('delete_planning_board_row', { p_row_id: id });
  if (error) throwPlanningDataError('delete-board-row', 'Impossible de supprimer cette ligne vide.', error);
}

async function writeVesselChangeLog(
  client: SupabaseClient,
  vesselId: number,
  action: 'create' | 'update' | 'archive',
  payload: Record<string, unknown>,
) {
  try {
    const { error } = await client.from('planning_change_log').insert({
      entity_kind: 'vessel',
      entity_id: vesselId,
      vessel_id: vesselId,
      action,
      payload,
    });
    if (error) reportPlanningTechnicalError('audit-vessel', error, 'warning');
  } catch (error) {
    // Vessel writes predate the transactional event triggers; keep the successful business write visible.
    reportPlanningTechnicalError('audit-vessel', error, 'warning');
  }
}

export async function updatePlanningEvent(client: SupabaseClient, input: UpdatePlanningEventInput): Promise<void> {
  const eventId = planningEntityId(input.id, "L'événement");
  const vesselId = planningEntityId(input.vesselId, 'Le navire');
  const vesselName = input.kind === 'assignment' ? input.vesselName.trim() : requiredPlanningText(input.vesselName, 'Le nom du navire');
  const statusLabel = requiredPlanningText(input.statusLabel, 'Le statut');
  const hasTimes = input.kind === 'assignment' && Boolean(input.startsAt || input.endsAt);
  if (hasTimes) assertPlanningDateTimeRange(input.startsAt || '', input.endsAt || '');
  else if (input.kind === 'day') assertSinglePlanningDay(input.startsOn, input.endsOn);
  else assertPlanningDateRange(input.startsOn, input.endsOn);
  const startsAt = hasTimes ? planningLocalDateTimeToUtc(input.startsAt || '') : undefined;
  const endsAt = hasTimes ? planningLocalDateTimeToUtc(input.endsAt || '') : undefined;
  const startsOn = startsAt ? planningDateFromTimestamp(startsAt) : input.startsOn;
  const endsOn = endsAt ? planningDateFromTimestamp(endsAt) : input.endsOn;

  let error: unknown;
  if (input.kind === 'assignment') {
    ({ error } = await client
      .from('planning_assignments')
      .update({
        vessel_id: vesselId,
        starts_on: startsOn,
        ends_on: endsOn,
        starts_at: startsAt,
        ends_at: endsAt,
        assignment_role: input.functionLabel.trim() || 'Équipage',
        status_label: statusLabel,
        confirmation_status: input.confirmationStatus || 'confirmed',
        watch_group: input.watchGroup.trim() || 'Affectation',
        comments: input.comments.trim() || null,
        source_label: 'seapilot-admin',
        updated_at: new Date().toISOString(),
      })
      .eq('id', eventId));
  } else if (input.kind === 'period') {
    ({ error } = await client
      .from('planning_periods')
      .update({
        vessel_id: vesselId,
        vessel_name: vesselName,
        manual_vessel_name: null,
        starts_on: input.startsOn,
        ends_on: input.endsOn,
        year_number: Number(input.startsOn.slice(0, 4)),
        sailor_status: statusLabel,
        function_label: input.functionLabel.trim() || null,
        watch_group: input.watchGroup.trim() || null,
        comments: input.comments.trim() || null,
        source_label: 'seapilot-admin',
        updated_at: new Date().toISOString(),
      })
      .eq('id', eventId));
  } else {
    ({ error } = await client
      .from('planning_days')
      .update({
        vessel_id: vesselId,
        vessel_name: vesselName,
        manual_vessel_name: null,
        work_date: input.startsOn,
        departure_on: input.startsOn,
        disembark_on: input.endsOn,
        sailor_status: statusLabel,
        function_label: input.functionLabel.trim() || null,
        watch_group: input.watchGroup.trim() || null,
        comments: input.comments.trim() || null,
        source_label: 'seapilot-admin',
        updated_at: new Date().toISOString(),
      })
      .eq('id', eventId));
  }

  if (error) throwPlanningDataError('update-event', 'Impossible de modifier cet événement du planning.', error);
}

export async function deletePlanningEvent(
  client: SupabaseClient,
  event: { id: number; kind: 'assignment' | 'day' | 'period' },
): Promise<void> {
  const eventId = planningEntityId(event.id, "L'événement");
  const table = event.kind === 'assignment' ? 'planning_assignments' : event.kind === 'period' ? 'planning_periods' : 'planning_days';
  const { error } = await client.from(table).delete().eq('id', eventId);
  if (error) throwPlanningDataError('delete-event', 'Impossible de supprimer cet événement du planning.', error);
}

function planningProjectPayload(input: CreatePlanningProjectInput) {
  const vesselId = planningEntityId(input.vesselId, 'Le navire');
  const title = requiredPlanningText(input.title, input.outOfProject ? 'Le nom du projet' : 'Le titre de l’événement');
  const vesselName = requiredPlanningText(input.vesselName, 'Le nom du navire');
  assertPlanningDateRange(input.startsOn, input.endsOn);
  return {
    title: input.outOfProject ? planningOutOfProjectTitle(title) : title,
    starts_on: input.startsOn,
    ends_on: input.endsOn,
    status: normalizeProjectStatus(input.status),
    event_type: input.outOfProject ? 'operation' : input.eventType,
    responsible_name: input.responsibleName.trim() || null,
    primary_vessel_id: vesselId,
    primary_vessel_name: vesselName,
    client_name: input.clientName.trim() || null,
    description: input.description.trim() || null,
    source_label: input.outOfProject ? PLANNING_OUT_OF_PROJECT_SOURCE : 'seapilot-admin',
    updated_at: new Date().toISOString(),
  };
}

export async function createPlanningProject(
  client: SupabaseClient,
  input: CreatePlanningProjectInput,
): Promise<PlanningProjectRecord> {
  const payload = planningProjectPayload(input);
  const { data, error } = await client
    .from('planning_projects')
    .insert({ ...payload, created_at: new Date().toISOString() })
    .select(PLANNING_PROJECT_MUTATION_SELECT)
    .single();
  if (error) throwPlanningDataError('create-project', 'Impossible de créer cet événement flotte.', error);
  const project = mapPlanningProjectRows([data as unknown as PlanningProjectRow])[0];
  if (!project) throw new Error('L’événement flotte créé n’a pas pu être relu.');
  return project;
}

export async function updatePlanningProject(client: SupabaseClient, input: UpdatePlanningProjectInput): Promise<PlanningProjectRecord> {
  const projectId = planningEntityId(input.id, 'Le projet');
  const payload = planningProjectPayload(input);
  const { data, error } = await client
    .from('planning_projects')
    .update(payload)
    .eq('id', projectId)
    .select(PLANNING_PROJECT_MUTATION_SELECT)
    .single();
  if (error) throwPlanningDataError('update-project', 'Impossible de modifier ce projet.', error);
  const project = mapPlanningProjectRows([data as unknown as PlanningProjectRow])[0];
  if (!project) throw new Error('L’événement flotte modifié n’a pas pu être relu.');
  return project;
}

export async function updatePlanningProjectStatus(
  client: SupabaseClient,
  projectId: number,
  status: ProjectStatus,
): Promise<PlanningProjectRecord> {
  const id = planningEntityId(projectId, 'Le projet');
  const { data, error } = await client
    .from('planning_projects')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select(PLANNING_PROJECT_MUTATION_SELECT)
    .single();
  if (error) throwPlanningDataError('update-project-status', 'Impossible de modifier le statut du projet.', error);
  const project = mapPlanningProjectRows([data as unknown as PlanningProjectRow])[0];
  if (!project) throw new Error('Le projet modifié n’a pas pu être relu.');
  return project;
}

export async function cancelPlanningProject(
  client: SupabaseClient,
  projectId: number,
  reason = '',
): Promise<PlanningProjectRecord> {
  const id = planningEntityId(projectId, 'Le projet');
  const { data: userData } = await client.auth.getUser();
  const { data, error } = await client
    .from('planning_projects')
    .update({
      cancelled_at: new Date().toISOString(),
      cancelled_by: userData.user?.id || null,
      cancellation_reason: reason.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select(PLANNING_PROJECT_MUTATION_SELECT)
    .single();
  if (error) throwPlanningDataError('cancel-project', 'Impossible d’annuler cet événement.', error);
  const project = mapPlanningProjectRows([data as unknown as PlanningProjectRow])[0];
  if (!project) throw new Error('L’événement annulé n’a pas pu être relu.');
  return project;
}

export async function deletePlanningProject(client: SupabaseClient, projectId: number): Promise<void> {
  const id = planningEntityId(projectId, 'Le projet');
  const { error } = await client.from('planning_projects').delete().eq('id', id);
  if (error) throwPlanningDataError('delete-project', 'Impossible de supprimer cet événement.', error);
}

export async function savePlanningHandover(client: SupabaseClient, input: SavePlanningHandoverInput): Promise<number> {
  const vesselId = planningEntityId(input.vesselId, 'Le navire');
  const responsiblePersonId = planningEntityId(input.responsiblePersonId, 'Le responsable');
  const location = requiredPlanningText(input.location, 'Le lieu de relève');
  if (!Number.isInteger(input.durationMinutes) || input.durationMinutes < 0 || input.durationMinutes > 1440) {
    throw new Error('La durée de passation doit être comprise entre 0 et 1 440 minutes.');
  }
  const handoverEnd = new Date(planningLocalDateTimeToUtc(input.handoverAt));
  handoverEnd.setMinutes(handoverEnd.getMinutes() + Math.max(1, input.durationMinutes));
  assertPlanningDateTimeRange(input.handoverAt, utcToPlanningLocalDateTime(handoverEnd.toISOString()));
  if (!input.positions.length) throw new Error('Au moins un poste de relève est obligatoire.');

  const positions = input.positions.map((position, index) => {
    const outgoingPersonId = optionalPlanningEntityId(position.outgoingPersonId, `Le marin sortant du poste ${index + 1}`);
    const incomingPersonId = optionalPlanningEntityId(position.incomingPersonId, `Le marin entrant du poste ${index + 1}`);
    if (outgoingPersonId === null && incomingPersonId === null) {
      throw new Error(`Le poste ${index + 1} doit contenir un marin entrant ou sortant.`);
    }
    return {
      function_label: requiredPlanningText(position.functionLabel, `La fonction du poste ${index + 1}`),
      outgoing_person_id: outgoingPersonId,
      incoming_person_id: incomingPersonId,
      outgoing_assignment_id: optionalPlanningEntityId(position.outgoingAssignmentId, `L’affectation sortante du poste ${index + 1}`),
      incoming_assignment_id: optionalPlanningEntityId(position.incomingAssignmentId, `L’affectation entrante du poste ${index + 1}`),
      comments: position.comments?.trim() || null,
    };
  });

  const { data, error } = await client.rpc('save_planning_handover', {
    p_handover_id: input.id ?? null,
    p_vessel_id: vesselId,
    p_handover_at: planningLocalDateTimeToUtc(input.handoverAt),
    p_location: location,
    p_duration_minutes: input.durationMinutes,
    p_responsible_person_id: responsiblePersonId,
    p_comments: input.comments?.trim() || null,
    p_status: input.status,
    p_positions: positions,
  });
  if (error) throwPlanningDataError('save-handover', 'Impossible d’enregistrer cette relève.', error);
  const id = Number(data);
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error('La relève enregistrée n’a pas renvoyé un identifiant valide.');
  return id;
}

export async function archivePlanningVessel(client: SupabaseClient, vesselId: number): Promise<void> {
  const validVesselId = planningEntityId(vesselId, 'Le navire');
  const { error } = await client.from('vessels').update({ active: false, updated_at: new Date().toISOString() }).eq('id', validVesselId);
  if (error) throwPlanningDataError('archive-vessel', 'Impossible de retirer ce navire du planning.', error);
  await writeVesselChangeLog(client, validVesselId, 'archive', {});
}
