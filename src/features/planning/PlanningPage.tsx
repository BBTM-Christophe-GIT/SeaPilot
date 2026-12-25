import { downloadPlanningDocumentSignature, planningPreviewSignature } from './planningDocumentSignature';
import { compareFleetNames } from '../fleet/fleetDisplay';
import { FleetVesselSheet } from '../fleet/FleetVesselSheet';
import { CREW_SORT_OPTIONS, formatCrewName, type CrewSortOrder } from './planningCrewPreferences';
import { useCrewDisplayPreferences } from './useCrewDisplayPreferences';
import { usePlanningFullscreen } from './usePlanningFullscreen';
import { PlanningCrewBalanceDialog } from './PlanningCrewBalanceDialog';
import { buildPlanningCrewBalanceDays, type PlanningCrewBalanceCheckpoint } from './planningCrewBalance';
import { fetchPlanningCrewBalances, savePlanningCrewBalance } from './planningCrewBalanceQueries';
import type { SupabaseClient } from '@supabase/supabase-js';
import { PlanningColumnHighlights } from './PlanningColumnHighlights';
import { PlanningOfficeHolidayContext, usePlanningOfficeHolidays } from './usePlanningOfficeHolidays';
import { PlanningTrainingDialog, type TrainingSelection } from './PlanningTrainingCells';
import { planningTrainingLayout, type TrainingConflict } from './planningTrainingLayout';
import { removePlanningTrainingSeaDays } from './planningTrainingRemoval';
import { PlanningGenericCrewTimelineRow } from './PlanningGenericCrewTimelineRow';
import { resolveGenericCrewRow, saveGenericCrewRow, type GenericCrewRow } from './planningGenericCrew';
import './planningProjectView.css';
import './planningCrewPreferences.css';
import { displayBrandName } from '../../lib/branding';
import {
  Activity,
  Bell,
  CalendarOff,
  CalendarDays,
  CalendarRange,
  CalendarPlus,
  ClipboardCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  Expand,
  ExternalLink,
  FilePenLine,
  FileDown,
  FileSpreadsheet,
  FileText,
  Gauge,
  GripVertical,
  Minus,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  Ship,
  ShipWheel,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UserRoundPlus,
  UsersRound,
  Wrench,
  X,
} from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, FormEvent, ReactNode } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { createPlanningAuditPreview, fetchPlanningAudits, PLANNING_AUDIT_LABELS, planningAuditUrl, withPlanningAuditLanes, type PlanningAudit } from './planningAudits';
import { fetchPlanningCertificateVisits, planningCertificateVisits, type CertificateVisitRow, type PlanningCertificateVisit } from './planningCertificateVisits';
import { PlanningCertificateVisitDialog } from './PlanningCertificateVisitDialog';
import { onFleetCertificateVisitChange } from '../fleetCertificates/fleetCertificateVisitChanges';
import { AppConfirmDialog, AppDialog } from '../../components/AppDialog';
import { AppContextMenu, AppContextMenuItem, type AppContextMenuPosition } from '../../components/AppContextMenu';
import { supabase } from '../../lib/supabaseClient';
import { PLANNING_ASSISTANT_ENABLED, PLANNING_PREDICTIONS_ENABLED } from '../../config/featureFlags';
import type { RoleKey } from '../permissions/roles';
import type { AppShellOutletContext } from '../shell/AppShell';
import { planningEventFunctionForScope, planningEventFunctionOnDate } from './planningFunctions';
import {
  buildPlanningCertificateAlerts,
  comparePlanningPersonnelFunctions,
  buildPlanningControlCenter,
  buildPlanningHrAlerts,
  buildPlanningMonthSegments,
  buildPlanningCrewRows,
  buildPlanningTimeline,
  formatPlanningPerson,
  getAllPlanningCrewEvents,
  getUnassignedPlanningPeople,
  getBillablePlanningProjects,
  evaluatePlanningAssignment,
  hasBlockingPlanningControls,
  isPlanningPersonEmployedDuring,
  isSedentaryPlanningFunction,
  normalizePlanningText,
  planningPersonLookup,
  planningEmploymentPeriodsDuring,
  planningReferenceMonthLabel,
  planningReferenceMonthRange,
  planningStatusDisplayLabel,
  shiftPlanningAnchor,
  timelineRange,
  type PlanningCrewEvent,
  type PlanningControlResult,
  type PlanningTrainingAlert,
  type PlanningFilters,
} from './planningModel';
import { addPlanningDays, daysBetween, formatPlanningDate, formatPlanningDateTime, planningLocalDateTimeToUtc, startOfPlanningWeek, todayPlanningDate, utcToPlanningLocalDateTime } from './planningDates';
import { planningErrorMessage } from './planningErrors';
import { getPlanningConflictDatesByEvent } from './planningOverlap';
import { getPlanningPermissions } from './planningPermissions';
import { createPlanningPreviewOverview, updatePlanningPreviewDayState } from './planningPreviewData';
import {
  addPlanningBoardRow,
  archivePlanningVessel,
  applyPlanningGridCells,
  cancelPlanningProject,
  createPlanningAssignment,
  createPlanningProject,
  createVessel,
  deletePlanningProject,
  deletePlanningBoardRow,
  deletePlanningEvent,
  fetchPlanningAssignmentOverviewRows,
  fetchPlanningHandovers,
  fetchPlanningHistory,
  fetchPlanningDays,
  fetchPlanningGridPeople,
  fetchPlanningProjects,
  fetchPlanningOperationDocuments,
  mapPlanningAssignmentOverviewRows,
  mapPlanningAssignmentRows,
  mergePlanningDaysForPeople,
  mergePlanningGridPeople,
  movePlanningGridCells,
  removePlanningGridCells,
  resolvePlanningGridConflictCells,
  savePlanningHandover,
  savePlanningAssignmentDayState,
  savePlanningAssignmentDayStates,
  publishPlanningRelease,
  updatePlanningEvent,
  updatePlanningProject,
  updatePlanningProjectStatus,
  type PlanningPerson,
  type PlanningConfirmationStatus,
  type PlanningFleetEventType,
  type PlanningHandoverRecord,
  type PlanningHistoryRecord,
  type PlanningHrDocumentRecord,
  type PlanningProjectRecord,
  type PlanningOperationDocumentRecord,
  type PlanningVessel,
  type SavePlanningHandoverInput,
} from './planningQueries';
import { PROJECT_STATUSES, projectStatusToneClass, type ProjectStatus } from '../projects/projectStatus';
import { ProjectPlanningEditor, type ProjectPlanningEditorProject } from '../projects/ProjectEditors';
import { saveProjectPlanningOccurrence } from '../projects/projectMutations';
import type { OperationDocumentUploadResult } from '../projects/projectDocumentStorage';
import type {
  ProjectOperationDocumentRecord,
  ProjectPlanningOccurrenceRecord,
  VesselRecord,
} from '../projects/projectQueries';
import { fetchProjectPlanningOccurrences } from '../projects/projectQueries';
import type { PlanningProjectCatalogRecord } from './planningProjectCatalog';
import {
  isPlanningOutOfProject,
  PLANNING_OUT_OF_PROJECT_CODE,
  PLANNING_OUT_OF_PROJECT_NAME_MAX_LENGTH,
  planningOutOfProjectName,
} from './planningOutOfProject';
import {
  buildPlanningGridPaste,
  isPlanningGridStatus,
  normalizePlanningGridStatus,
  planningGridCellKey,
  planningGridDefaultStatus,
  sortPlanningGridCells,
  type PlanningGridCell,
  type PlanningGridClipboard,
  type PlanningGridStatus,
} from './planningGrid';
import {
  availablePlanningCrewListBoards,
  buildPlanningCrewList,
  generatePlanningCrewList,
  type PlanningCrewListFormat,
} from './planningCrewList';
import { PlanningControlSummary } from './PlanningControlSummary';
import { PlanningProjectPickerDialog } from './PlanningProjectPickerDialog';
import {
  PlanningHandoverDialog,
} from './PlanningP03Panels';
import { PlanningPublicationPanel } from './PlanningPublicationPanel';
import { PlanningP11Panel } from './PlanningP11Panel';
import { PlanningVisitsPanel } from './PlanningVisitsPanel';
import { planningAbsenceTypeLabel, type PlanningAbsenceRecord, type PlanningDetectedConflict } from './planningP12';
import { fetchPlanningAbsences, movePlanningApprovedAbsence } from './planningP12Queries';
import type { PlanningCollectiveBand } from './planningCollectiveStatus';
import { usePlanningCollectiveBands } from './usePlanningCollectiveBands';
import {
  fetchPlanningServiceProviders,
  fetchPlanningVesselVisits,
  planningTechnicalStopScheduledAt,
  planningVesselVisitDateRange,
  savePlanningVesselVisit,
  type PlanningServiceProvider,
  type PlanningVesselVisit,
} from './planningVisitQueries';
import { PlanningCrewTimelineRow, PlanningFleetBoardTimelineRow, PlanningFleetTimelineRow } from './PlanningTimeline';
import {
  buildPlanningCrewLanes,
  buildPlanningFleetLanes,
  defaultPlanningVesselName,
  buildPlanningProjectLanes,
  patchPlanningEvent,
  planningConfirmationLabel,
  planningCrewEventTypeLabel,
  planningFleetEventTypeLabel,
  removePlanningEvent,
  replacePlanningProject,
  type PlanningCrewGrouping,
  type PlanningCrewLane,
  type PlanningFleetLane,
  type PlanningPerspective,
} from './planningViews';
import { usePlanningCoreOverview, usePlanningOverview } from './usePlanningOverview';
import { usePlanningAssistantAccess } from './usePlanningAssistantAccess';

const EMPTY_VESSEL_VISITS: PlanningVesselVisit[] = [];
const EMPTY_PLANNING_AUDITS: PlanningAudit[] = [];

interface PlanningPageProps {
  client?: SupabaseClient;
  roles?: RoleKey[];
  assistantFeatureEnabled?: boolean;
  predictionsFeatureEnabled?: boolean;
}

interface AssignmentFormState {
  vesselId: string;
  captainPersonId: string;
  crewPersonId: string;
  startsOn: string;
  endsOn: string;
  startsAt: string;
  endsAt: string;
  assignmentRole: string;
  statusLabel: string;
  confirmationStatus: PlanningConfirmationStatus;
  watchGroup: string;
  comments: string;
}

interface EventFormState {
  vesselId: string;
  startsOn: string;
  endsOn: string;
  startsAt: string;
  endsAt: string;
  statusLabel: string;
  confirmationStatus: PlanningConfirmationStatus;
  functionLabel: string;
  watchGroup: string;
  comments: string;
}

interface ProjectFormState {
  title: string;
  outOfProject: boolean;
  startsOn: string;
  endsOn: string;
  status: string;
  eventType: PlanningFleetEventType;
  vesselId: string;
  responsibleName: string;
  clientName: string;
  description: string;
}

interface CrewListFormState { vesselId: string; date: string; watchGroup: string; format: PlanningCrewListFormat }
interface PlanningDayStateForm {
  event: PlanningCrewEvent;
  date: string | null;
  selectedDate: string;
  status: PlanningGridStatus;
  note: string;
  functionLabel: string;
  functionChanged: boolean;
}
interface PlanningEligiblePeopleDialogState {
  vesselId: number;
  vesselName: string;
  watchGroup: string;
  replacing?: GenericCrewRow;
}

interface PlanningGridConflictForm {
  cell: PlanningGridCell;
  events: PlanningCrewEvent[];
}

type SideTab = 'conflicts' | 'handovers' | 'history' | 'certificates' | 'unassigned' | 'billing' | 'alerts';
type BillingQueueTab = 'billable' | 'pending';

interface PlanningRibbonButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  count?: number;
  icon: ReactNode;
  label: string;
}

function PlanningRibbonButton({ className = '', count = 0, icon, label, ...buttonProps }: PlanningRibbonButtonProps) {
  return (
    <button
      aria-label={buttonProps['aria-label'] || `${label}${count ? ` (${Math.min(99, count)})` : ''}`}
      className={`planning-ribbon-command${className ? ` ${className}` : ''}`}
      type="button"
      {...buttonProps}
    >
      <span className="planning-ribbon-command-icon">
        {icon}
        {count ? <em>{Math.min(99, count)}</em> : null}
      </span>
      <span className="planning-ribbon-command-label">{label}</span>
    </button>
  );
}

function PlanningRibbonGroup({ children, className = '', label }: { children?: ReactNode; className?: string; label: string }) {
  return (
    <div aria-label={label} className={`planning-ribbon-group${className ? ` ${className}` : ''}`} role="group">
      <div className="planning-ribbon-actions">{children}</div>
      <span className="planning-ribbon-group-label">{label}</span>
    </div>
  );
}

const EMPTY_FILTERS: PlanningFilters = { vesselName: '', personName: '', eventType: '', status: '', responsible: '' };
const PLANNING_VIEW_MODE = 'month' as const;
const PLANNING_ASSIGNMENT_FUNCTIONS = [
  'Capitaine',
  'Chef Mécanicien',
  '2nd Capitaine',
  '2nd Mécanicien',
  "Maître d'Equipage",
  'Matelot polyvalent',
  'Matelot Qualifié',
  'Stagiaire',
] as const;
const PLANNING_ASSIGNMENT_FUNCTION_ALIASES = new Map<string, (typeof PLANNING_ASSIGNMENT_FUNCTIONS)[number]>([
  ...PLANNING_ASSIGNMENT_FUNCTIONS.map((functionLabel) => [normalizePlanningText(functionLabel), functionLabel] as const),
  [normalizePlanningText('Second capitaine'), '2nd Capitaine'],
  [normalizePlanningText('Second mécanicien'), '2nd Mécanicien'],
  [normalizePlanningText('Matelot polyvalent pont/machine'), 'Matelot polyvalent'],
  [normalizePlanningText('Matelot qualifié pont'), 'Matelot Qualifié'],
]);

function planningAssignmentFunction(value: string): string {
  return PLANNING_ASSIGNMENT_FUNCTION_ALIASES.get(normalizePlanningText(value)) || '';
}

const EMPTY_ASSIGNMENT: AssignmentFormState = {
  vesselId: '',
  captainPersonId: '',
  crewPersonId: '',
  startsOn: '',
  endsOn: '',
  startsAt: '',
  endsAt: '',
  assignmentRole: '',
  statusLabel: 'En Mer',
  confirmationStatus: 'confirmed',
  watchGroup: 'Affectation',
  comments: '',
};

const EMPTY_PROJECT_FORM: ProjectFormState = {
  title: '',
  outOfProject: false,
  startsOn: '',
  endsOn: '',
  status: 'Non validé',
  eventType: 'operation',
  vesselId: '',
  responsibleName: '',
  clientName: '',
  description: '',
};

function projectFormFromRecord(project: PlanningProjectRecord): ProjectFormState {
  const outOfProject = isPlanningOutOfProject(project);
  return {
    title: outOfProject ? planningOutOfProjectName(project.title) : project.title,
    outOfProject,
    startsOn: project.startsOn,
    endsOn: project.endsOn,
    status: project.status,
    eventType: project.eventType,
    vesselId: String(project.primaryVesselId || ''),
    responsibleName: project.responsibleName,
    clientName: project.clientName,
    description: project.description,
  };
}

const PLANNING_STATUSES = ['En Mer', 'A Terre', 'Extra', 'Repos', 'Vacance', 'Congés Paternité', 'Arrêt Maladie', 'Accident du Travail', 'Arrêt de travail', 'Formation'];
const FLEET_EVENT_TYPES: PlanningFleetEventType[] = ['operation', 'transit', 'maintenance', 'unavailability'];

const SIDE_TABS: Array<{ key: SideTab; label: string }> = [
  { key: 'conflicts', label: 'Conflits' },
  { key: 'handovers', label: 'Relèves' },
  { key: 'history', label: 'Historique' },
  { key: 'certificates', label: 'Certificats' },
  { key: 'unassigned', label: 'Marins non affectés' },
  { key: 'billing', label: 'Facturation' },
  { key: 'alerts', label: 'Alertes' },
];

const PlanningP12Panel = lazy(() => import('./PlanningP12Panel').then((module) => ({ default: module.PlanningP12Panel })));
const PlanningAbsenceRequestDialog = lazy(() => import('./PlanningAbsenceRequestDialog').then((module) => ({ default: module.PlanningAbsenceRequestDialog })));
const PlanningCollectiveStatusDialog = lazy(() => import('./PlanningCollectiveStatusDialog').then((module) => ({ default: module.PlanningCollectiveStatusDialog })));
const PlanningP13Panel = lazy(() => import('./PlanningP13Panel').then((module) => ({ default: module.PlanningP13Panel })));
const PlanningExportDialog = lazy(() => import('./PlanningExportDialog').then((module) => ({ default: module.PlanningExportDialog })));
const PlanningPersonalPrintDialog = lazy(() => import('./PlanningPersonalPrintDialog').then((module) => ({ default: module.PlanningPersonalPrintDialog })));
const PlanningSilaeExportDialog = lazy(() => import('./PlanningSilaeExportDialog').then((module) => ({ default: module.PlanningSilaeExportDialog })));
const PlanningBoardingCertificateDialog = lazy(() => import('./PlanningBoardingCertificateDialog').then((module) => ({ default: module.PlanningBoardingCertificateDialog })));
const PlanningP21Panel = lazy(() => import('./PlanningP21Panel').then((module) => ({ default: module.PlanningP21Panel })));
const PlanningP22Panel = lazy(() => import('./PlanningP22Panel').then((module) => ({ default: module.PlanningP22Panel })));

function localDateTime(date: string, time: string): string {
  return date ? `${date}T${time}` : '';
}

function vesselOptionLabel(vessel: PlanningVessel): string {
  return vessel.acronym ? `${vessel.name} (${vessel.acronym})` : vessel.name;
}

function personOptionLabel(person: PlanningPerson): string {
  return `${formatPlanningPerson(person)}${person.functionLabel ? ` · ${person.functionLabel}` : ''}`;
}

function uniqueSorted(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))].sort((left, right) => left.localeCompare(right, 'fr'));
}

function blockingControlMessage(results: PlanningControlResult[]): string {
  const blocking = results.find((result) => result.level === 'blocking');
  return blocking ? `${blocking.title} : ${blocking.detail}` : '';
}

function planningControlSaveMessage(results: PlanningControlResult[], fallback: string): string {
  const warnings = results.filter((result) => result.level === 'warning');
  return warnings.length ? `${fallback} ${warnings.length} avertissement(s) à traiter.` : fallback;
}

function timelineStyle(dayWidth: number, dayCount: number) {
  return {
    '--planning-day-width': `${dayWidth}px`,
    '--planning-day-count': dayCount,
  } as React.CSSProperties;
}

function createPreviewAbsences(anchorDate: string): PlanningAbsenceRecord[] {
  const startsOn = addPlanningDays(anchorDate, 5);
  const endsOn = addPlanningDays(anchorDate, 9);
  return [{
    id: 9001,
    personId: 104,
    absenceType: 'leave',
    startsAt: `${startsOn}T06:00:00Z`,
    endsAt: `${addPlanningDays(endsOn, 1)}T00:00:00Z`,
    startsOn,
    endsOn,
    reason: 'Congés validés',
    status: 'approved',
    requestedBy: 'preview',
    reviewedBy: 'preview-admin',
    reviewedAt: `${anchorDate}T08:00:00Z`,
    reviewComment: 'Validé',
    createdAt: `${anchorDate}T07:00:00Z`,
    updatedAt: `${anchorDate}T08:00:00Z`,
  }];
}

function createPreviewVisitData(anchorDate: string): {
  providers: PlanningServiceProvider[];
  visits: PlanningVesselVisit[];
} {
  const providers: PlanningServiceProvider[] = [
    { id: 28, name: 'APAVE', category: 'Prestataire de Service', serviceType: 'Visite Grue / Bossoir', activity: '', address: '235 Route du Mesnil', city: '76290 Montivilliers', phone: '02 32 79 56 46', companyEmail: '', supplies: '', specialties: [{ id: 280, name: 'Visite Grue / Bossoir', active: true }], contactName: 'Clément NOEL', contactRole: 'Inspecteur', contactPhone: '', contactEmail: 'clement.noel@apave.com' },
    { id: 11, name: 'Agence Nationale des Fréquences (ANFR)', category: 'Prestataire de Service', serviceType: 'Visite ANFR', activity: '', address: '', city: '', phone: '', companyEmail: '', supplies: '', specialties: [{ id: 110, name: 'Visite ANFR', active: true }], contactName: 'Eric PHELIPPEAU', contactRole: 'Contrôleur de conformité', contactPhone: '06 07 31 90 76', contactEmail: 'eric.phelippeau@anfr.fr' },
    { id: 33, name: 'AgroQual', category: 'Prestataire de Service', serviceType: 'Analyse Eau', activity: '', address: 'Site Normandial, 8 Av. du Pays de Caen', city: '14460 Colombelles', phone: '02 31 38 24 24', companyEmail: '', supplies: '', specialties: [{ id: 330, name: 'Analyse Eau', active: true }], contactName: 'Delphine DEBRAY', contactRole: '', contactPhone: '06 03 10 07 53', contactEmail: 'delphine.debray@agroqual.fr' },
    { id: 34, name: 'Ports Normands Associés', category: 'Prestataire de Service', serviceType: 'Construction et Réparation Navale', activity: 'Construction et Réparation Navale', address: '', city: 'Cherbourg-en-Cotentin', phone: '', companyEmail: '', supplies: '', specialties: [{ id: 340, name: 'Arrêt Technique', active: true }], contactName: '', contactRole: '', contactPhone: '', contactEmail: '' },
  ];
  const scheduledOn = addPlanningDays(anchorDate, 7);
  const technicalStopStartsOn = addPlanningDays(anchorDate, 2);
  const technicalStopEndsOn = addPlanningDays(anchorDate, 5);
  const visitDefinitions: Array<{ id: number; provider: PlanningServiceProvider; type: PlanningVesselVisit['visitType']; hour: string }> = [
    { id: 9101, provider: providers[0], type: 'crane_visit', hour: '07:00:00Z' },
    { id: 9102, provider: providers[1], type: 'anfr_visit', hour: '11:00:00Z' },
    { id: 9103, provider: providers[2], type: 'water_analysis', hour: '14:00:00Z' },
  ];
  return {
    providers,
    visits: [...visitDefinitions.map((definition, index) => ({
      id: definition.id,
      vesselId: 1,
      visitType: definition.type,
      providerId: definition.provider.id,
      provider: definition.provider,
      comments: index === 0 ? 'Préparer le registre de levage.' : '',
      occurrences: [{ id: 9201 + index, scheduledAt: `${scheduledOn}T${definition.hour}`, scheduledOn }],
      attachments: [],
      createdAt: `${anchorDate}T08:00:00Z`,
      updatedAt: `${anchorDate}T08:00:00Z`,
    })), {
      id: 9104,
      vesselId: 1,
      visitType: 'technical_stop',
      providerId: providers[3].id,
      provider: providers[3],
      comments: 'Arrêt technique planifié.',
      occurrences: planningTechnicalStopScheduledAt(technicalStopStartsOn, technicalStopEndsOn).map((dateTime, index) => ({
        id: 9204 + index,
        scheduledAt: planningLocalDateTimeToUtc(dateTime),
        scheduledOn: dateTime.slice(0, 10),
      })),
      attachments: [],
      createdAt: `${anchorDate}T08:00:00Z`,
      updatedAt: `${anchorDate}T08:00:00Z`,
    }],
  };
}

function replaceTechnicalStopRange(
  visit: PlanningVesselVisit,
  vesselId: number,
  startsOn: string,
  endsOn: string,
): PlanningVesselVisit {
  const scheduledAt = planningTechnicalStopScheduledAt(startsOn, endsOn);
  return {
    ...visit,
    vesselId,
    occurrences: scheduledAt.map((dateTime, index) => ({
      id: visit.occurrences[index]?.id ?? -(visit.id * 10 + index + 1),
      scheduledAt: planningLocalDateTimeToUtc(dateTime),
      scheduledOn: dateTime.slice(0, 10),
    })),
  };
}

export function PlanningPage(props: PlanningPageProps) {
  const context = useOutletContext<AppShellOutletContext | undefined>();
  const client = props.client ?? context?.client ?? supabase;
  const [scope, setScope] = useState({ client, revision: 0 });
  if (client !== scope.client) setScope({ client, revision: scope.revision + 1 });
  // Reset the grid, selection and pending dialogs before changing accounts or
  // switching between live planning and the published snapshot.
  const scopeKey = JSON.stringify([scope.revision, context?.userId, context?.currentPerson?.id,
    context?.previewMode, [...(props.roles ?? context?.roles ?? [])].sort()]);
  return <PlanningWorkspace key={scopeKey} {...props} />;
}

function PlanningWorkspace({ client, roles, assistantFeatureEnabled, predictionsFeatureEnabled }: PlanningPageProps) {
  const outletContext = useOutletContext<AppShellOutletContext | undefined>();
  const effectiveClient = client || outletContext?.client || supabase;
  const effectiveRoles = useMemo(() => roles || outletContext?.roles || [], [outletContext?.roles, roles]);
  const previewMode = outletContext?.previewMode || false;
  const isMarinView = effectiveRoles.includes('marin')
    && !effectiveRoles.some((role) => role === 'admin' || role === 'direction' || role === 'armement' || role === 'capitaine');
  const isCaptainView = effectiveRoles.includes('capitaine')
    && !effectiveRoles.some((role) => role === 'admin' || role === 'direction' || role === 'armement');
  const isPersonalPlanningView = isMarinView || isCaptainView;
  const currentPersonId = outletContext?.currentPerson?.id ?? null;
  const readPermissions = getPlanningPermissions(effectiveRoles, false);
  const usesLivePlanning = effectiveRoles.some((role) => role === 'admin' || role === 'direction' || role === 'armement');
  const workspaceRef = useRef<HTMLElement>(null);
  const calendarScrollRef = useRef<HTMLDivElement>(null);
  const [calendarFocusVersion, setCalendarFocusVersion] = useState(0);
  const initialAnchorDate = useMemo(() => todayPlanningDate(), []);
  const previewOverview = useMemo(
    () => previewMode ? createPlanningPreviewOverview(initialAnchorDate) : undefined,
    [initialAnchorDate, previewMode],
  );
  const previewAbsences = useMemo(() => createPreviewAbsences(initialAnchorDate), [initialAnchorDate]);
  const previewVisitData = useMemo(() => createPreviewVisitData(initialAnchorDate), [initialAnchorDate]);
  const {
    overview,
    updateOverview,
    reload: loadPlanning,
    reloadHistory,
    hasLoaded,
    isInitialLoading,
    isRefreshing,
    loadErrorMessage,
    isHistoryLoading,
  } = usePlanningOverview(effectiveClient, readPermissions.canRead, previewOverview, !usesLivePlanning && !previewMode);
  const planningData = usePlanningCoreOverview(overview);
  const [anchorDate, setAnchorDate] = useState(initialAnchorDate);
  const [requestedPerspective, setPerspective] = useState<PlanningPerspective>('fleet');
  const perspective = requestedPerspective === 'crew' && !readPermissions.canViewCrewPlanning ? 'fleet' : requestedPerspective;
  const [crewGrouping, setCrewGrouping] = useState<PlanningCrewGrouping>('people');
  const { preferences: crewPreferences, error: crewPreferencesError } = useCrewDisplayPreferences(effectiveClient, effectiveRoles.includes('admin'));
  const [crewSortOverride, setCrewSortOverride] = useState<CrewSortOrder | null>(null);
  const crewDisplay = useMemo(() => ({ ...crewPreferences, sortOrder: crewSortOverride ?? crewPreferences.sortOrder }), [crewPreferences, crewSortOverride]);
  const filterScope = `${isPersonalPlanningView}:${currentPersonId}`;
  const [filterSelection, setFilterSelection] = useState<{ scope: string; value: PlanningFilters } | null>(null);
  const defaultFilters = useMemo(() => ({
    ...EMPTY_FILTERS,
    vesselName: isPersonalPlanningView ? defaultPlanningVesselName(planningData, currentPersonId, initialAnchorDate) : '',
  }), [currentPersonId, initialAnchorDate, isPersonalPlanningView, planningData]);
  const filters = filterSelection?.scope === filterScope ? filterSelection.value : defaultFilters;
  const setFilters = useCallback((update: PlanningFilters | ((current: PlanningFilters) => PlanningFilters)) => {
    setFilterSelection((current) => ({
      scope: filterScope,
      value: typeof update === 'function'
        ? update(current?.scope === filterScope ? current.value : defaultFilters)
        : update,
    }));
  }, [defaultFilters, filterScope]);
  const [zoomLevel, setZoomLevel] = useState(100);
  const [showContractDepartures, setShowContractDepartures] = useState(true);
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const [sideTab, setSideTab] = useState<SideTab>('billing');
  const [isOperationalPanelOpen, setIsOperationalPanelOpen] = useState(true);
  const [selectedEvent, setSelectedEvent] = useState<PlanningCrewEvent | null>(null);
  const [selectedProject, setSelectedProject] = useState<PlanningProjectRecord | null>(null);
  const [selectedProjectDocuments, setSelectedProjectDocuments] = useState<PlanningOperationDocumentRecord[]>([]);
  const [selectedProjectDocumentsError, setSelectedProjectDocumentsError] = useState('');
  const [selectedHandover, setSelectedHandover] = useState<PlanningHandoverRecord | null>(null);
  const [eventForm, setEventForm] = useState<EventFormState | null>(null);
  const [assignmentForm, setAssignmentForm] = useState<AssignmentFormState>(EMPTY_ASSIGNMENT);
  const [isAssignmentOpen, setIsAssignmentOpen] = useState(false);
  const [isAssignmentQuick, setIsAssignmentQuick] = useState(false);
  const [projectForm, setProjectForm] = useState<ProjectFormState>(EMPTY_PROJECT_FORM);
  const [isProjectOpen, setIsProjectOpen] = useState(false);
  const [isProjectQuick, setIsProjectQuick] = useState(false);
  const [projectContextMenu, setProjectContextMenu] = useState<{ project: PlanningProjectRecord; position: AppContextMenuPosition } | null>(null);
  const [projectConfirmation, setProjectConfirmation] = useState<{ kind: 'cancel' | 'delete'; project: PlanningProjectRecord } | null>(null);
  const [projectCellContext, setProjectCellContext] = useState<{ date: string; vessel: PlanningVessel } | null>(null);
  const [planningOperationEditor, setPlanningOperationEditor] = useState<{
    initialDate?: string;
    initialVesselIds?: number[];
    occurrence?: ProjectPlanningOccurrenceRecord;
    project: ProjectPlanningEditorProject;
  } | null>(null);
  const [isVesselsOpen, setIsVesselsOpen] = useState(false);
  const [vesselSheet, setVesselSheet] = useState<{ id: number; name: string } | null>(null);
  const [dayStateForm, setDayStateForm] = useState<PlanningDayStateForm | null>(null);
  const [eligiblePeopleDialog, setEligiblePeopleDialog] = useState<PlanningEligiblePeopleDialogState | null>(null);
  const [pendingBoardRows, setPendingBoardRows] = useState<{
    rangeStart: string; rangeEnd: string; ids: Set<number>; existingEvents: Map<number, Set<string>>;
  }>(
    () => ({ rangeStart: '', rangeEnd: '', ids: new Set(), existingEvents: new Map() }),
  );
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isPersonalPrintOpen, setIsPersonalPrintOpen] = useState(false);
  const [isBoardingCertificateOpen, setIsBoardingCertificateOpen] = useState(false);
  const [isSilaeExportOpen, setIsSilaeExportOpen] = useState(false);
  const [balancePerson, setBalancePerson] = useState<{ id: number; name: string } | null>(null);
  const [balanceCheckpoints, setBalanceCheckpoints] = useState<PlanningCrewBalanceCheckpoint[]>([]);
  const [balanceLoad, setBalanceLoad] = useState<{ client: typeof effectiveClient; revision: number; error: string } | null>(null);
  const [balanceRevision, setBalanceRevision] = useState(0);
  const currentBalanceLoad = balanceLoad?.client === effectiveClient && balanceLoad.revision === balanceRevision ? balanceLoad : null;
  const balancesLoaded = Boolean(readPermissions.canViewCrewPlanning && currentBalanceLoad && !currentBalanceLoad.error);
  const balanceLoadError = currentBalanceLoad?.error || '';
  useEffect(() => {
    if (!readPermissions.canViewCrewPlanning || previewMode) return;
    let active = true;
    void fetchPlanningCrewBalances(effectiveClient).then((rows) => {
      if (active) { setBalanceCheckpoints(rows); setBalanceLoad({ client: effectiveClient, revision: balanceRevision, error: '' }); }
    }).catch((error: unknown) => { if (active) setBalanceLoad({ client: effectiveClient, revision: balanceRevision, error: error instanceof Error ? error.message : 'Soldes indisponibles.' }); });
    return () => { active = false; };
  }, [effectiveClient, previewMode, readPermissions.canViewCrewPlanning, balanceRevision]);
  const [isCrewListOpen, setIsCrewListOpen] = useState(false);
  const [newVessel, setNewVessel] = useState({ name: '', acronym: '' });
  const [crewListForm, setCrewListForm] = useState<CrewListFormState>({ vesselId: '', date: initialAnchorDate, watchGroup: '', format: 'xlsx' });
  const [isSaving, setIsSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const { isFullscreen, isFallbackFullscreen, toggleFullscreen } = usePlanningFullscreen(workspaceRef);
  const [pendingMutationId, setPendingMutationId] = useState<string | null>(null);
  const [isHandoverOpen, setIsHandoverOpen] = useState(false);
  const [isP11Open, setIsP11Open] = useState(false);
  const [isP12Open, setIsP12Open] = useState(false);
  const [isAbsenceRequestOpen, setIsAbsenceRequestOpen] = useState(false);
  const collective = usePlanningCollectiveBands(effectiveClient, readPermissions.canRead, previewMode);
  const [bandDialog, setBandDialog] = useState<{ selected?: PlanningCollectiveBand } | null>(null);
  const [p12Launch, setP12Launch] = useState<{
    tab: 'absences' | 'conflicts' | 'replacements';
    absenceId: number | null;
    openAbsenceForm: boolean;
    requestedOnly: boolean;
  }>({ tab: 'conflicts', absenceId: null, openAbsenceForm: false, requestedOnly: false });
  const [isP13Open, setIsP13Open] = useState(false);
  const [isP21Open, setIsP21Open] = useState(false);
  const [isP22Open, setIsP22Open] = useState(false);
  const [touchPersonDrag, setTouchPersonDrag] = useState<{ person: PlanningPerson; x: number; y: number } | null>(null);
  const [touchDropTarget, setTouchDropTarget] = useState<{ vesselId: number; watchGroup: string } | null>(null);
  const [collapsedFleetNodes, setCollapsedFleetNodes] = useState<Set<string>>(() => new Set());
  const [selectedTimelineId, setSelectedTimelineId] = useState<string | null>(null);
  const [selectedGridCells, setSelectedGridCells] = useState<Map<string, PlanningGridCell>>(() => new Map());
  const [isCalendarPanning, setIsCalendarPanning] = useState(false);
  const [gridClipboard, setGridClipboard] = useState<PlanningGridClipboard | null>(null);
  const [gridConflictForm, setGridConflictForm] = useState<PlanningGridConflictForm | null>(null);
  const [selectedTraining, setSelectedTraining] = useState<TrainingSelection | null>(null);
  const [absences, setAbsences] = useState<PlanningAbsenceRecord[]>(() => previewMode ? previewAbsences : []);
  const [serviceProviders, setServiceProviders] = useState<PlanningServiceProvider[]>(() => previewMode ? previewVisitData.providers : []);
  const [vesselVisits, setVesselVisits] = useState<PlanningVesselVisit[]>(() => previewMode ? previewVisitData.visits : []);
  const previewAuditData = useMemo(() => previewOverview ? createPlanningAuditPreview(previewOverview.vessels) : EMPTY_PLANNING_AUDITS, [previewOverview]);
  const [planningAudits, setPlanningAudits] = useState<PlanningAudit[]>(() => previewAuditData);
  const [absenceError, setAbsenceError] = useState('');
  const [visitErrors, setVisitErrors] = useState<string[]>([]);
  const [auditError, setAuditError] = useState('');
  const visiblePlanningAudits = previewMode ? previewAuditData : planningAudits;
  const [auditDialog, setAuditDialog] = useState<PlanningAudit | null>(null);
  const [selectedCertificateVisit, setSelectedCertificateVisit] = useState<{ key: string; visitId: number; day: string } | null>(null);
  const [certificateRevision, setCertificateRevision] = useState(0);
  const [certificateLoad, setCertificateLoad] = useState<{ client: SupabaseClient; scope: string; rows: CertificateVisitRow[] } | null>(null);
  const certificateScope = `${outletContext?.userId ?? ''}:${effectiveRoles.join(',')}:${previewMode}`;
  const certificateClient = readPermissions.canRead && (!previewMode || outletContext?.client) ? effectiveClient : null;
  useEffect(() => {
    if (!certificateClient) return;
    return onFleetCertificateVisitChange(() => setCertificateRevision((value) => value + 1));
  }, [certificateClient]);
  useEffect(() => {
    if (!certificateClient) return;
    let active = true;
    void fetchPlanningCertificateVisits(certificateClient).then((rows) => {
      if (active) setCertificateLoad({ client: certificateClient, scope: certificateScope, rows });
    }).catch((error: unknown) => {
      if (active) setErrorMessage(planningErrorMessage(error, 'Impossible de charger les visites des certificats.'));
    });
    return () => { active = false; };
  }, [certificateClient, certificateScope, certificateRevision]);
  const certificateVisits = useMemo(() => certificateLoad?.client === certificateClient && certificateLoad.scope === certificateScope
    ? planningCertificateVisits(certificateLoad.rows, planningData.vessels, previewMode) : [],
  [certificateLoad, certificateClient, certificateScope, planningData.vessels, previewMode]);
  // A reschedule in another tab can change the marker's day without changing the visit.
  const certificateDialog = selectedCertificateVisit && (
    certificateVisits.find((visit) => visit.key === selectedCertificateVisit.key)
    ?? certificateVisits.find((visit) => visit.visitId === selectedCertificateVisit.visitId)
  );
  const [visitDialog, setVisitDialog] = useState<{ vessel: PlanningVessel; visit: PlanningVesselVisit | null; day?: string } | null>(null);
  const touchDropTargetRef = useRef<{ vesselId: number; watchGroup: string } | null>(null);
  const calendarPanCleanupRef = useRef<(() => void) | null>(null);
  const suppressCalendarClickRef = useRef(false);
  const suppressCalendarClickTimeoutRef = useRef<number | null>(null);
  const requestedPlanningOccurrenceIdRef = useRef<number | null>((() => {
    const occurrenceId = Number(new URLSearchParams(window.location.search).get('planningOccurrenceId'));
    return Number.isInteger(occurrenceId) && occurrenceId > 0 ? occurrenceId : null;
  })());

  useEffect(() => {
    const occurrenceId = requestedPlanningOccurrenceIdRef.current;
    if (occurrenceId === null) return;
    const project = overview.projects.find((item) => item.id === occurrenceId);
    if (!project) return;

    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      requestedPlanningOccurrenceIdRef.current = null;
      setSelectedProjectDocuments([]);
      setSelectedProjectDocumentsError('');
      setSelectedTimelineId(`project-${project.id}`);
      setSelectedProject(project);
      setProjectForm(projectFormFromRecord(project));
      setIsProjectQuick(false);
      setIsProjectOpen(true);
    });
    return () => {
      active = false;
    };
  }, [overview.projects]);

  useEffect(() => {
    if (perspective !== 'projects' || !hasLoaded) return;
    const workspace = workspaceRef.current;
    if (!workspace) return;
    const fitToViewport = () => {
      const top = workspace.getBoundingClientRect().top + window.scrollY;
      workspace.style.setProperty('--planning-project-top', `${isFullscreen ? 0 : top}px`);
    };
    fitToViewport();
    window.addEventListener('resize', fitToViewport);
    return () => window.removeEventListener('resize', fitToViewport);
  }, [hasLoaded, isFullscreen, perspective]);

  useEffect(() => {
    let active = true;
    if (!selectedProject) return () => { active = false; };

    fetchPlanningOperationDocuments(effectiveClient, selectedProject.id)
      .then((documents) => {
        if (active) setSelectedProjectDocuments(documents);
      })
      .catch((error) => {
        if (active) {
          setSelectedProjectDocumentsError(
            planningErrorMessage(error, 'Impossible de charger les documents de cette opération.'),
          );
        }
      });
    return () => {
      active = false;
    };
  }, [effectiveClient, selectedProject]);

  useEffect(() => () => {
    calendarPanCleanupRef.current?.();
    if (suppressCalendarClickTimeoutRef.current !== null) window.clearTimeout(suppressCalendarClickTimeoutRef.current);
  }, []);

  const absenceRequestId = useRef(0);
  const vesselVisitRequestId = useRef(0);
  const planningAuditRequestId = useRef(0);
  const loadAbsences = useCallback(async (): Promise<boolean> => {
    const requestId = ++absenceRequestId.current;
    if (!readPermissions.canRead || previewMode) {
      setAbsences(previewMode ? previewAbsences : []);
      return true;
    }
    try {
      const result = await fetchPlanningAbsences(effectiveClient, isPersonalPlanningView ? currentPersonId : undefined);
      if (requestId !== absenceRequestId.current) return false;
      setAbsences(result);
      setAbsenceError('');
      return true;
    } catch (error) {
      if (requestId !== absenceRequestId.current) return false;
      setAbsences([]);
      setAbsenceError(planningErrorMessage(error, 'Impossible de charger les demandes de congés.'));
      return false;
    }
  }, [currentPersonId, effectiveClient, isPersonalPlanningView, previewAbsences, previewMode, readPermissions.canRead]);

  const loadVesselVisits = useCallback(async (): Promise<boolean> => {
    const requestId = ++vesselVisitRequestId.current;
    if (!readPermissions.canRead || previewMode) {
      setServiceProviders(previewMode ? previewVisitData.providers : []);
      setVesselVisits(previewMode ? previewVisitData.visits : []);
      return true;
    }
    const [providers, visits] = await Promise.allSettled([
      fetchPlanningServiceProviders(effectiveClient),
      fetchPlanningVesselVisits(effectiveClient),
    ]);
    if (requestId !== vesselVisitRequestId.current) return false;
    setServiceProviders(providers.status === 'fulfilled' ? providers.value : []);
    setVesselVisits(visits.status === 'fulfilled' ? visits.value : []);
    const errors = [];
    if (providers.status === 'rejected') errors.push(planningErrorMessage(providers.reason, 'Prestataires indisponibles.'));
    if (visits.status === 'rejected') errors.push(planningErrorMessage(visits.reason, 'Visites indisponibles.'));
    setVisitErrors(errors);
    return !errors.length;
  }, [effectiveClient, previewMode, previewVisitData, readPermissions.canRead]);

  const loadPlanningAudits = useCallback(async (): Promise<boolean> => {
    const requestId = ++planningAuditRequestId.current;
    if (!readPermissions.canRead || previewMode) {
      setPlanningAudits(previewMode ? previewAuditData : []);
      return true;
    }
    try {
      const audits = await fetchPlanningAudits(effectiveClient);
      if (requestId !== planningAuditRequestId.current) return false;
      setPlanningAudits(audits);
      setAuditError('');
      return true;
    } catch (error) {
      if (requestId !== planningAuditRequestId.current) return false;
      setPlanningAudits([]);
      setAuditError(planningErrorMessage(error, 'Impossible de charger les audits planifiés.'));
      return false;
    }
  }, [effectiveClient, previewMode, previewAuditData, readPermissions.canRead]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active && readPermissions.canRead && !previewMode) void loadPlanningAudits(); });
    return () => { active = false; planningAuditRequestId.current += 1; };
  }, [loadPlanningAudits, previewMode, readPermissions.canRead]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active && readPermissions.canRead && !previewMode) void loadVesselVisits(); });
    return () => { active = false; vesselVisitRequestId.current += 1; };
  }, [loadVesselVisits, previewMode, readPermissions.canRead]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active && readPermissions.canRead && !previewMode) void loadAbsences(); });
    return () => { active = false; absenceRequestId.current += 1; };
  }, [loadAbsences, previewMode, readPermissions.canRead]);

  const timelineDays = useMemo(() => buildPlanningTimeline(anchorDate, PLANNING_VIEW_MODE), [anchorDate]);
  const days = timelineDays;
  const monthSegments = useMemo(() => buildPlanningMonthSegments(days), [days]);
  const range = useMemo(() => timelineRange(timelineDays), [timelineDays]);
  // Preserve creation defaults when the consultation window is extended.
  const creationRange = useMemo(() => {
    const start = startOfPlanningWeek(anchorDate);
    return { start, end: addPlanningDays(start, 48) };
  }, [anchorDate]);
  const referenceMonthRange = useMemo(() => planningReferenceMonthRange(anchorDate), [anchorDate]);
  const referenceMonthLabel = useMemo(
    () => planningReferenceMonthLabel(anchorDate).toLocaleLowerCase('fr-FR'),
    [anchorDate],
  );
  const permissions = getPlanningPermissions(effectiveRoles);
  const canManageCommercialProjects = effectiveRoles.includes('admin') || effectiveRoles.includes('direction');
  const activeVessels = useMemo(() => overview.vessels.filter((vessel) => vessel.active), [overview.vessels]);
  const projectEditorVessels = useMemo<VesselRecord[]>(() => activeVessels.map((vessel) => ({
    acronym: vessel.acronym,
    active: vessel.active,
    fleetExitOn: '',
    id: vessel.id,
    name: vessel.name,
    sharePointItemId: '',
  })), [activeVessels]);
  const isPlanningAssistantEnabled = assistantFeatureEnabled ?? PLANNING_ASSISTANT_ENABLED;
  const isPlanningPredictionsEnabled = predictionsFeatureEnabled ?? PLANNING_PREDICTIONS_ENABLED;
  const { access: assistantAccess, isLoading: isAssistantAccessLoading } = usePlanningAssistantAccess(
    effectiveClient,
    isPlanningAssistantEnabled || isPlanningPredictionsEnabled,
    permissions.canBeAssistantPilot,
  );
  const canEditPlanning = permissions.canEditEvents;
  const canSetCollectiveStatus = canEditPlanning && !isPersonalPlanningView;
  const latestRelease = overview.versions[0] || null;
  const auxiliaryErrors = [absenceError, ...visitErrors, auditError].filter(Boolean);
  const partialPlanning = Boolean(overview.unavailableSources?.length || auxiliaryErrors.length);
  const todayDate = todayPlanningDate();
  const hasContractDepartureControl = permissions.canViewContractDepartures && perspective !== 'projects';
  const officeHolidays = usePlanningOfficeHolidays(
    readPermissions.canRead ? effectiveClient : null, outletContext?.userId, effectiveRoles, previewMode, days, planningData.vessels,
  );
  const hasHolidayControl = officeHolidays.allowed && perspective !== 'projects';
  const contractDepartures = useMemo(() => showContractDepartures && permissions.canViewContractDepartures
    ? new Map(planningData.people.filter((person) => person.departedOn >= todayDate)
      .map((person) => [person.id, person.departedOn]))
    : null, [permissions.canViewContractDepartures, planningData.people, showContractDepartures, todayDate]);
  const activeFilterCount = Object.values(filters).filter(Boolean).length;
  const effectiveDayWidth = Math.round(52 * zoomLevel / 100);

  useLayoutEffect(() => {
    const calendar = calendarScrollRef.current;
    if (!calendar || !hasLoaded) return;
    const centerOnAnchor = () => {
      const labelWidth = Number.parseFloat(getComputedStyle(calendar).getPropertyValue('--planning-label-width')) || 0;
      const visibleDayWidth = Math.max(0, calendar.clientWidth - labelWidth);
      const anchorIndex = daysBetween(range.start, anchorDate);
      calendar.scrollLeft = Math.max(0, (anchorIndex + 0.5) * effectiveDayWidth - visibleDayWidth / 2);
    };
    centerOnAnchor();
    let observedWidth = calendar.clientWidth;
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => {
      if (calendar.clientWidth === observedWidth) return;
      observedWidth = calendar.clientWidth;
      centerOnAnchor();
    });
    observer?.observe(calendar);
    return () => observer?.disconnect();
  }, [anchorDate, calendarFocusVersion, crewGrouping, effectiveDayWidth, hasLoaded, perspective, range.start]);

  const allPlanningCrewEvents = useMemo(() => getAllPlanningCrewEvents(planningData), [planningData]);
  const pendingBoardRowIds = canEditPlanning && pendingBoardRows.rangeStart === range.start && pendingBoardRows.rangeEnd === range.end
    ? pendingBoardRows.ids : undefined;
  const baseFleetLanes = useMemo(
    () => buildPlanningFleetLanes(planningData, range, filters, allPlanningCrewEvents, isPersonalPlanningView, pendingBoardRowIds),
    [allPlanningCrewEvents, filters, isPersonalPlanningView, pendingBoardRowIds, planningData, range],
  );
  const projectLanes = useMemo(
    () => perspective === 'projects' ? buildPlanningProjectLanes(planningData, range, filters) : [],
    [filters, perspective, planningData, range],
  );
  const baseFleetRows = useMemo(
    () => buildPlanningCrewRows(planningData, timelineDays, filters, allPlanningCrewEvents, {
      employmentRange: referenceMonthRange,
      includeEmptyVessels: isPersonalPlanningView,
      pendingBoardRowIds,
      functionOrder: planningData.fleetFunctionOrder,
      referenceDate: anchorDate,
    }),
    [allPlanningCrewEvents, anchorDate, filters, isPersonalPlanningView, pendingBoardRowIds, planningData, referenceMonthRange, timelineDays],
  );
  const { lanes: fleetLanes, rows: fleetRows } = useMemo(() => withPlanningAuditLanes(baseFleetLanes, baseFleetRows, visiblePlanningAudits, range, filters, certificateVisits),
    [baseFleetLanes, baseFleetRows, visiblePlanningAudits, range, filters, certificateVisits]);
  const expandedFleetRows = useMemo(() => collapsedFleetNodes.size
    ? fleetRows.filter((row) => row.type === 'vessel' || (!collapsedFleetNodes.has(row.vesselKey)
      && (row.type !== 'person' || !collapsedFleetNodes.has(row.boardKey))))
    : fleetRows, [collapsedFleetNodes, fleetRows]);
  const certificateVisitsByVessel = useMemo(() => {
    const index = new Map<number, PlanningCertificateVisit[]>();
    for (const visit of certificateVisits) {
      const group = index.get(visit.vesselId);
      if (group) group.push(visit);
      else index.set(visit.vesselId, [visit]);
    }
    return index;
  }, [certificateVisits]);
  const auditsBySite = useMemo(() => {
    const index = new Map<string, PlanningAudit[]>();
    visiblePlanningAudits.forEach((audit) => { const group = index.get(audit.siteName) ?? []; group.push(audit); index.set(audit.siteName, group); });
    return index;
  }, [visiblePlanningAudits]);
  // Retire the editing exception after a new visible assignment arrives. Past
  // events present before the add must not immediately consume the exception.
  if (pendingBoardRows.ids.size) {
    const assignedRowIds = new Set(fleetRows
      .filter((row) => row.boardRowId !== null && pendingBoardRowIds?.has(row.boardRowId)
        && row.events.some((event) => !pendingBoardRows.existingEvents.get(row.boardRowId!)?.has(`${event.id}:${event.startsOn}:${event.endsOn}`)))
      .map((row) => row.boardRowId!));
    if ([...pendingBoardRows.ids].some((id) => assignedRowIds.has(id))) {
      setPendingBoardRows((current) => ({ ...current,
        ids: new Set([...current.ids].filter((id) => !assignedRowIds.has(id))),
        existingEvents: new Map([...current.existingEvents].filter(([id]) => !assignedRowIds.has(id))),
      }));
    }
  }
  const fleetLanesByVessel = useMemo(
    () => new Map(fleetLanes.map((lane) => [lane.vessel, lane])),
    [fleetLanes],
  );
  const fleetNodeKeys = useMemo(() => fleetRows.filter((row) => row.type !== 'person').map((row) => row.key), [fleetRows]);
  const isFleetFullyExpanded = fleetNodeKeys.length > 0 && fleetNodeKeys.every((key) => !collapsedFleetNodes.has(key));
  const fleetTreeCounts = useMemo(() => {
    const peopleByNode = new Map<string, Set<string>>();
    fleetRows.forEach((row) => {
      if (row.type !== 'person') return;
      [row.vesselKey, row.boardKey].forEach((key) => {
        const people = peopleByNode.get(key) || new Set<string>();
        people.add(row.genericRow ? row.key : row.label);
        peopleByNode.set(key, people);
      });
    });
    return new Map([...peopleByNode].map(([key, people]) => [key, people.size]));
  }, [fleetRows]);
  const fleetVesselIdsWithBoards = useMemo(
    () => new Set(fleetRows.filter((row) => row.type === 'board' && row.vesselId !== null).map((row) => row.vesselId)),
    [fleetRows],
  );
  const vesselVisitsByVessel = useMemo(() => {
    const indexed = new Map<number, PlanningVesselVisit[]>();
    vesselVisits.forEach((visit) => {
      const vesselVisits = indexed.get(visit.vesselId);
      if (vesselVisits) vesselVisits.push(visit);
      else indexed.set(visit.vesselId, [visit]);
    });
    return indexed;
  }, [vesselVisits]);
  const getCrewBalance = useMemo(() => {
    const people = new Map((readPermissions.canViewCrewPlanning ? planningData.people : []).map((person) => [person.id, person]));
    const cached = new Map<number, ReturnType<typeof buildPlanningCrewBalanceDays>>();
    return (personId: number) => {
      const person = people.get(personId);
      if (!person) return undefined;
      if (!cached.has(personId)) cached.set(personId,
        buildPlanningCrewBalanceDays(person, planningData, absences, balancesLoaded || previewMode ? balanceCheckpoints : [], range));
      return cached.get(personId);
    };
  }, [planningData, absences, balanceCheckpoints, balancesLoaded, previewMode, range, readPermissions.canViewCrewPlanning]);
  const crewLanes = useMemo(
    () => readPermissions.canViewCrewPlanning ? buildPlanningCrewLanes(planningData, range, filters, crewGrouping, allPlanningCrewEvents, crewDisplay) : [],
    [allPlanningCrewEvents, crewDisplay, crewGrouping, filters, planningData, range, readPermissions.canViewCrewPlanning],
  );
  const certificateAlerts = useMemo(() => buildPlanningCertificateAlerts(planningData, todayDate), [planningData, todayDate]);
  const unassignedPeople = useMemo(
    () => getUnassignedPlanningPeople(planningData, range, filters, allPlanningCrewEvents),
    [allPlanningCrewEvents, filters, planningData, range],
  );
  const billableProjects = useMemo(
    () => getBillablePlanningProjects(planningData, Number(anchorDate.slice(0, 4))),
    [anchorDate, planningData],
  );
  const pendingAbsences = useMemo(
    () => absences.filter((absence) => absence.status === 'requested'),
    [absences],
  );
  const activePeople = useMemo(() => planningData.people.filter((person) => person.active), [planningData.people]);
  const assignmentPeople = useMemo(() => {
    const start = assignmentForm.startsOn || referenceMonthRange.start;
    const end = assignmentForm.endsOn || start;
    return planningData.people
      .filter((person) => isPlanningPersonEmployedDuring(person, { start, end }))
      .sort((left, right) => formatPlanningPerson(left).localeCompare(formatPlanningPerson(right), 'fr'));
  }, [assignmentForm.endsOn, assignmentForm.startsOn, planningData.people, referenceMonthRange.start]);
  const eligibleBoardPeople = useMemo(
    () => planningData.people.flatMap((person) => {
      const periods = planningEmploymentPeriodsDuring(person, referenceMonthRange);
      if (!periods.length) return [];
      const departureDetail = periods.filter((period) => period.departedOn)
        .map((period) => [period.contractType?.trim(), `Départ ${formatPlanningDate(period.departedOn)}`].filter(Boolean).join(' · '))
        .join(' / ');
      return [{ ...person, departureDetail }];
    }),
    [planningData.people, referenceMonthRange],
  );
  const crewListVessels = useMemo(
    () => activeVessels.filter((vessel) => availablePlanningCrewListBoards(planningData, vessel.id, crewListForm.date).length > 0),
    [activeVessels, crewListForm.date, planningData],
  );
  const crewListBoards = useMemo(() => availablePlanningCrewListBoards(
    planningData,
    Number(crewListForm.vesselId),
    crewListForm.date,
  ), [crewListForm.date, crewListForm.vesselId, planningData]);
  const conflictDatesByEvent = useMemo(
    () => getPlanningConflictDatesByEvent(planningData, allPlanningCrewEvents),
    [allPlanningCrewEvents, planningData],
  );
  const cutGridCellKeys = useMemo(
    () => new Set(gridClipboard?.mode === 'cut' ? gridClipboard.cells.map((cell) => cell.key) : []),
    [gridClipboard],
  );
  const hrDocumentsByPerson = useMemo(() => {
    const indexed = new Map<number, PlanningHrDocumentRecord[]>();
    planningData.hrDocuments.forEach((document) => {
      if (document.personId === null) return;
      indexed.set(document.personId, [...(indexed.get(document.personId) || []), document]);
    });
    return indexed;
  }, [planningData.hrDocuments]);
  const planningControls = useMemo(() => buildPlanningControlCenter(planningData, allPlanningCrewEvents, range), [allPlanningCrewEvents, planningData, range]);
  const hrAlerts = useMemo(() => buildPlanningHrAlerts(planningData, todayDate, planningControls), [planningData, todayDate, planningControls]);
  const assignmentControls = useMemo(() => {
    const person = planningData.people.find((item) => String(item.id) === assignmentForm.crewPersonId);
    const vessel = planningData.vessels.find((item) => String(item.id) === assignmentForm.vesselId);
    if (!person || !vessel) return [];
    return evaluatePlanningAssignment(planningData, {
      id: 'new-assignment',
      personId: person.id,
      person: formatPlanningPerson(person),
      vessel: vessel.name,
      functionLabel: assignmentForm.assignmentRole,
      status: assignmentForm.statusLabel,
      startsOn: assignmentForm.startsOn,
      endsOn: assignmentForm.endsOn,
      startsAt: assignmentForm.startsAt,
      endsAt: assignmentForm.endsAt,
    }, allPlanningCrewEvents);
  }, [allPlanningCrewEvents, assignmentForm, planningData]);
  const selectedEventControls = useMemo(() => {
    if (!selectedEvent || !eventForm) return [];
    const vessel = planningData.vessels.find((item) => String(item.id) === eventForm.vesselId);
    if (!vessel) return [];
    return evaluatePlanningAssignment(planningData, {
      id: selectedEvent.id,
      personId: selectedEvent.personId,
      person: selectedEvent.person,
      vessel: vessel.name,
      functionLabel: eventForm.functionLabel,
      status: eventForm.statusLabel,
      startsOn: eventForm.startsOn,
      endsOn: eventForm.endsOn,
      startsAt: selectedEvent.kind === 'assignment' ? eventForm.startsAt : undefined,
      endsAt: selectedEvent.kind === 'assignment' ? eventForm.endsAt : undefined,
    }, allPlanningCrewEvents);
  }, [allPlanningCrewEvents, eventForm, planningData, selectedEvent]);
  const watchGroupOptions = useMemo(
    () => uniqueSorted([
      'Affectation',
      'Armement',
      'Bordée 1',
      'Bordée 2',
      ...planningData.assignments.map((assignment) => assignment.watchGroup),
      ...planningData.periods.map((period) => period.watchGroup),
      ...planningData.days.map((day) => day.watchGroup),
    ]),
    [planningData.assignments, planningData.days, planningData.periods],
  );
  const vesselOptions = useMemo(
    () =>
      uniqueSorted([
        ...planningData.vessels.map((vessel) => vessel.name),
        ...certificateVisits.map((visit) => visit.vesselName),
        // A demo vessel may only be present via the visit that was just cancelled.
        ...(previewMode && filters.vesselName ? [filters.vesselName] : []),
        ...planningData.periods.map((period) => period.vesselName),
        ...planningData.assignments.map((assignment) => assignment.vesselName),
      ]).sort(compareFleetNames),
    [planningData, certificateVisits, filters.vesselName, previewMode],
  );
  const personOptions = useMemo(
    () => uniqueSorted(planningData.people.map(formatPlanningPerson).concat(planningData.periods.map((period) => period.crewName))),
    [planningData.people, planningData.periods],
  );
  const crewPersonLabels = useMemo(() => new Map(planningData.people.map((person) =>
    [formatPlanningPerson(person), formatCrewName(person, crewDisplay.nameFormat)])), [planningData.people, crewDisplay.nameFormat]);
  const responsibleOptions = useMemo(
    () => uniqueSorted([
      ...planningData.projects.map((project) => project.responsibleName),
      ...allPlanningCrewEvents.map((event) => event.responsible),
    ]),
    [allPlanningCrewEvents, planningData.projects],
  );
  const statusOptions = useMemo(
    () => perspective !== 'crew'
      ? uniqueSorted([...PROJECT_STATUSES, ...planningData.projects.map((project) => project.status)])
      : uniqueSorted([...PLANNING_STATUSES, 'provisional', 'confirmed', 'cancelled']),
    [planningData.projects, perspective],
  );

  const tabCounts: Record<SideTab, number> = {
    conflicts: planningControls.filter((control) => control.level !== 'information').length,
    handovers: overview.handovers.filter((handover) => handover.status !== 'cancelled').length,
    history: overview.history.length,
    certificates: certificateAlerts.filter((alert) => alert.tone === 'danger').length || certificateAlerts.length,
    unassigned: unassignedPeople.length,
    billing: billableProjects.length,
    alerts: hrAlerts.length,
  };

  async function handlePublishPlanning(): Promise<void> {
    setIsSaving(true);
    setErrorMessage(null);
    try {
      const release = await publishPlanningRelease(effectiveClient);
      await loadPlanning();
      setStatusMessage(`Planning diffusé en version ${release.versionNumber}.`);
    } catch (error) {
      setErrorMessage(planningErrorMessage(error, 'Impossible de diffuser le planning.'));
    } finally {
      setIsSaving(false);
    }
  }

  function openP12(options: Partial<typeof p12Launch> = {}) {
    if (options.openAbsenceForm) {
      setIsAbsenceRequestOpen(true);
      return;
    }
    setP12Launch({
      tab: options.tab || 'conflicts',
      absenceId: options.absenceId ?? null,
      openAbsenceForm: options.openAbsenceForm ?? false,
      requestedOnly: options.requestedOnly ?? false,
    });
    setIsP12Open(true);
  }

  function openOperationalTab(tab: SideTab) {
    setSideTab(tab);
    setIsOperationalPanelOpen(true);
  }

  function changePerspective(next: PlanningPerspective) {
    if (next === 'crew' && !readPermissions.canViewCrewPlanning) return;
    setPerspective(next);
    setSelectedGridCells(new Map());
    setGridClipboard(null);
    setFilters((current) => ({
      ...current,
      personName: next !== 'crew' ? '' : current.personName,
      eventType: '',
      status: '',
      responsible: '',
    }));
    setIsOperationalPanelOpen(false);
  }

  async function assignPersonByDrop(personId: number, lane: PlanningFleetLane, watchGroup: string) {
    if (!canEditPlanning || lane.vesselId === null) {
      setErrorMessage('Votre rôle dispose d’un accès en lecture seule ou ce navire ne peut pas recevoir une affectation.');
      return;
    }
    const person = activePeople.find((item) => item.id === personId);
    if (!person) {
      setErrorMessage("Ce marin n'est plus disponible. Actualisez le planning.");
      return;
    }
    const input: AssignmentFormState = {
      ...EMPTY_ASSIGNMENT,
      vesselId: String(lane.vesselId),
      crewPersonId: String(person.id),
      startsOn: creationRange.start,
      endsOn: creationRange.end,
      startsAt: localDateTime(creationRange.start, '08:00'),
      endsAt: localDateTime(creationRange.end, '20:00'),
      assignmentRole: person.functionLabel || 'Équipage',
      confirmationStatus: 'provisional',
      watchGroup,
    };
    const controls = evaluatePlanningAssignment(overview, {
      id: 'drop-assignment',
      personId: person.id,
      person: formatPlanningPerson(person),
      vessel: lane.vessel,
      functionLabel: input.assignmentRole,
      status: input.statusLabel,
      startsOn: creationRange.start,
      endsOn: creationRange.end,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
    }, allPlanningCrewEvents);
    if (hasBlockingPlanningControls(controls)) {
      setErrorMessage(blockingControlMessage(controls));
      return;
    }

    setPendingMutationId(`person-${person.id}`);
    setErrorMessage(null);
    try {
      const row = await createPlanningAssignment(effectiveClient, input);
      const [assignment] = mapPlanningAssignmentRows([row], overview.people, overview.vessels);
      updateOverview((current) => ({ ...current, assignments: [...current.assignments, assignment] }));
      setStatusMessage(`${formatPlanningPerson(person)} est affecté provisoirement à ${lane.label}, ${watchGroup}, du ${formatPlanningDate(creationRange.start)} au ${formatPlanningDate(creationRange.end)}.`);
    } catch (error) {
      setErrorMessage(planningErrorMessage(error, "Impossible d'affecter ce marin par glisser-déposer."));
    } finally {
      setPendingMutationId(null);
    }
  }

  function openDayState(event: PlanningCrewEvent, date: string | null) {
    const status = (date ? event.dailyStatuses?.[date] : event.status) || 'En Mer';
    const allowedStatus = isPlanningGridStatus(status) ? status : 'En Mer';
    setDayStateForm({ event, date, selectedDate: date || event.startsOn, status: allowedStatus,
      note: date ? event.dailyNotes?.[date] || '' : event.comments || '',
      functionLabel: planningEventFunctionForScope(event, date), functionChanged: false });
  }

  async function saveDayState(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dayStateForm?.event.assignmentId) return;
    const dates: string[] = [];
    if (dayStateForm.date) dates.push(dayStateForm.date);
    else {
      for (let date = dayStateForm.event.startsOn; date <= dayStateForm.event.endsOn; date = addPlanningDays(date, 1)) dates.push(date);
    }
    setIsSaving(true);
    setErrorMessage(null);
    try {
      const input = {
        assignmentId: dayStateForm.event.assignmentId!,
        status: dayStateForm.status,
        note: dayStateForm.note,
        ...(dayStateForm.functionChanged && dayStateForm.functionLabel ? { functionLabel: dayStateForm.functionLabel } : {}),
      };
      if (previewMode) {
        updateOverview((current) => dates.reduce((result, workDate) => updatePlanningPreviewDayState(result, { ...input, workDate }), current));
      } else {
        if (dates.length === 1) await savePlanningAssignmentDayState(effectiveClient, { ...input, workDate: dates[0] });
        else await savePlanningAssignmentDayStates(effectiveClient, { ...input, startsOn: dates[0], endsOn: dates[dates.length - 1] });
        const personIds = dayStateForm.event.personId === null ? undefined : [dayStateForm.event.personId];
        const daysData = await fetchPlanningDays(effectiveClient, personIds ? { personIds } : undefined);
        updateOverview((current) => ({ ...current, days: personIds
          ? mergePlanningDaysForPeople(current.days, daysData, personIds) : daysData }));
      }
      const displayStatus = planningStatusDisplayLabel(dayStateForm.status);
      setStatusMessage(`${displayStatus} ${displayStatus === 'Congés' || displayStatus === 'Congés Paternité' ? 'enregistrés' : 'enregistré'} pour ${dayStateForm.event.person}${dayStateForm.date ? ` le ${formatPlanningDate(dayStateForm.date)}` : ' sur toute la période'}.`);
      setDayStateForm(null);
    } catch (error) {
      setErrorMessage(planningErrorMessage(error, 'Impossible d’enregistrer le statut, la fonction et le commentaire.'));
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteDayState() {
    if (!dayStateForm?.event.assignmentId) return;
    const assignmentId = dayStateForm.event.assignmentId;
    const dates: string[] = [];
    if (dayStateForm.date) dates.push(dayStateForm.date);
    else {
      for (let date = dayStateForm.event.startsOn; date <= dayStateForm.event.endsOn; date = addPlanningDays(date, 1)) dates.push(date);
    }
    const event = dayStateForm.event;
    const cells: PlanningGridCell[] = dates.map((workDate) => ({
      key: planningGridCellKey(`assignment-${assignmentId}`, workDate),
      laneKey: `assignment-${assignmentId}`,
      workDate,
      personId: event.personId!,
      person: event.person,
      vesselId: event.vesselId!,
      vessel: event.vessel,
      watchGroup: event.board,
      functionLabel: planningEventFunctionOnDate(event, workDate),
      assignmentId,
      eventId: event.id,
      status: normalizePlanningGridStatus(event.dailyStatuses?.[workDate] || event.status, event.vessel),
      note: event.dailyNotes?.[workDate] || '',
      isConflict: false,
    }));
    setIsSaving(true);
    setErrorMessage(null);
    try {
      await removePlanningGridCells(
        effectiveClient,
        planningGridMutationCells(cells),
        dayStateForm.date ? 'Suppression depuis le menu contextuel d’une case' : 'Suppression depuis le menu contextuel d’un groupe',
      );
      await refreshPlanningGridData([], cells.map((cell) => cell.personId));
      setDayStateForm(null);
      setSelectedGridCells(new Map());
      setStatusMessage(dayStateForm.date ? 'Case supprimée ; les périodes adjacentes ont été conservées.' : 'Groupe de cases supprimé du planning.');
    } catch (error) {
      setErrorMessage(planningErrorMessage(error, dayStateForm.date ? 'Impossible de supprimer cette case.' : 'Impossible de supprimer ce groupe de cases.'));
    } finally {
      setIsSaving(false);
    }
  }

  async function refreshPlanningGridData(
    cells: PlanningGridCell[] = [],
    personIds: number[] = cells.map((cell) => cell.personId),
  ): Promise<PlanningGridCell[]> {
    const refreshed = await fetchPlanningGridPeople(effectiveClient, personIds, overview);
    updateOverview((current) => mergePlanningGridPeople(current, refreshed));
    // Audit metadata refreshes independently of the edited grid.
    if (permissions.canViewHistory) void reloadHistory();
    return hydratePlanningGridCells(cells, refreshed.assignments);
  }

  function checkGridEmployment(cells: PlanningGridCell[]) {
    const people = new Map(planningData.people.map((person) => [person.id, person]));
    for (const { personId, workDate } of cells) {
      const person = people.get(personId);
      if (person && !isPlanningPersonEmployedDuring(person, { start: workDate, end: workDate })) {
        throw new Error(`Le ${formatPlanningDate(workDate)} est hors des périodes d’emploi de ${formatPlanningPerson(person)}.`);
      }
    }
  }

  async function persistPlanningGridCells(cells: PlanningGridCell[], message: string): Promise<boolean> {
    if (!cells.length || !canEditPlanning) return false;
    setIsSaving(true);
    setPendingMutationId('planning-grid');
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      checkGridEmployment(cells);
      await applyPlanningGridCells(effectiveClient, planningGridMutationCells(cells));
      const hydrated = await refreshPlanningGridData(cells);
      setSelectedGridCells(new Map(hydrated.map((cell) => [cell.key, cell])));
      setStatusMessage(message);
      return true;
    } catch (error) {
      setErrorMessage(planningErrorMessage(error, "Impossible d'enregistrer la sélection dans le planning."));
      return false;
    } finally {
      setIsSaving(false);
      setPendingMutationId(null);
    }
  }

  function openPlanningGridConflict(cell: PlanningGridCell) {
    const events = allPlanningCrewEvents.filter((event) => (
      event.personId === cell.personId
      && event.startsOn <= cell.workDate
      && event.endsOn >= cell.workDate
      && conflictDatesByEvent.get(event.id)?.has(cell.workDate)
    ));
    if (events.length < 2) {
      setErrorMessage("Ce conflit n'est plus présent. Actualisez le planning.");
      return;
    }
    setSelectedGridCells(new Map([[cell.key, cell]]));
    setGridConflictForm({ cell, events });
  }

  function selectPlanningGridCell(cell: PlanningGridCell, event: React.MouseEvent<HTMLButtonElement>): boolean {
    if (!canEditPlanning || isSaving) return false;
    if (event.ctrlKey || event.metaKey) {
      setSelectedGridCells((current) => {
        const next = new Map(current);
        if (next.has(cell.key)) next.delete(cell.key);
        else next.set(cell.key, cell);
        return next;
      });
      return true;
    }
    if (gridClipboard) {
      setSelectedGridCells(new Map([[cell.key, cell]]));
      setStatusMessage("Destination sélectionnée. Utilisez Ctrl+V pour coller.");
      return true;
    }
    return false;
  }

  async function colorPlanningGridCell(cell: PlanningGridCell) {
    if (!canEditPlanning || isSaving || cell.isConflict) return;
    const coloredCell = cell;
    setSelectedGridCells(new Map([[coloredCell.key, coloredCell]]));
    const saved = await persistPlanningGridCells([coloredCell], '1 case enregistrée.');
    if (!saved) setSelectedGridCells(new Map());
  }

  function beginCalendarPan(event: React.PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const target = event.target;
    if (!(target instanceof Element) || !target.closest('.planning-day-cell, .planning-assignment-note-cell, .planning-day-heading, .planning-month-segment, .planning-week-segment')) return;

    const scroller = event.currentTarget;
    const pointerId = event.pointerId;
    const startX = event.clientX;
    const startY = event.clientY;
    const startScrollLeft = scroller.scrollLeft;
    const startScrollTop = scroller.scrollTop;
    let moved = false;

    calendarPanCleanupRef.current?.();
    suppressCalendarClickRef.current = false;
    setIsCalendarPanning(true);

    const cleanup = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', cancel);
      if (calendarPanCleanupRef.current === cleanup) calendarPanCleanupRef.current = null;
    };
    const move = (pointerEvent: PointerEvent) => {
      if (pointerEvent.pointerId !== pointerId) return;
      const deltaX = pointerEvent.clientX - startX;
      const deltaY = pointerEvent.clientY - startY;
      if (!moved && Math.hypot(deltaX, deltaY) < 4) return;
      moved = true;
      pointerEvent.preventDefault();
      scroller.scrollLeft = startScrollLeft - deltaX;
      scroller.scrollTop = startScrollTop - deltaY;
    };
    const finish = (pointerEvent: PointerEvent) => {
      if (pointerEvent.pointerId !== pointerId) return;
      cleanup();
      setIsCalendarPanning(false);
      if (!moved) return;
      suppressCalendarClickRef.current = true;
      if (suppressCalendarClickTimeoutRef.current !== null) window.clearTimeout(suppressCalendarClickTimeoutRef.current);
      suppressCalendarClickTimeoutRef.current = window.setTimeout(() => {
        suppressCalendarClickRef.current = false;
        suppressCalendarClickTimeoutRef.current = null;
      }, 0);
    };
    const cancel = (pointerEvent: PointerEvent) => {
      if (pointerEvent.pointerId !== pointerId) return;
      cleanup();
      setIsCalendarPanning(false);
    };

    calendarPanCleanupRef.current = cleanup;
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', cancel);
  }

  function suppressCalendarClickAfterPan(event: React.MouseEvent<HTMLDivElement>) {
    if (!suppressCalendarClickRef.current) return;
    suppressCalendarClickRef.current = false;
    if (suppressCalendarClickTimeoutRef.current !== null) {
      window.clearTimeout(suppressCalendarClickTimeoutRef.current);
      suppressCalendarClickTimeoutRef.current = null;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  async function deleteSelectedPlanningGridCells(reason = 'Suppression manuelle depuis la grille') {
    const cells = [...selectedGridCells.values()].filter((cell) => cell.assignmentId !== null);
    if (!cells.length) {
      setErrorMessage('Aucune case enregistrée ne peut être supprimée dans cette sélection.');
      return;
    }
    if (!window.confirm(`Supprimer ${cells.length} case${cells.length > 1 ? 's' : ''} ? Les périodes adjacentes seront conservées et cette action sera historisée.`)) return;
    setIsSaving(true);
    setErrorMessage(null);
    try {
      await removePlanningGridCells(effectiveClient, planningGridMutationCells(cells), reason);
      await refreshPlanningGridData([], cells.map((cell) => cell.personId));
      setSelectedGridCells(new Map());
      setGridClipboard((current) => current?.mode === 'cut' ? null : current);
      setStatusMessage(`${cells.length} case${cells.length > 1 ? 's supprimées' : ' supprimée'} ; la modification est historisée.`);
    } catch (error) {
      setErrorMessage(planningErrorMessage(error, 'Impossible de supprimer les cases sélectionnées.'));
    } finally {
      setIsSaving(false);
    }
  }

  async function pastePlanningGridClipboard() {
    if (!gridClipboard || !selectedGridCells.size) {
      setErrorMessage("Copiez ou coupez des cases, puis sélectionnez la case d'arrivée.");
      return;
    }
    const targets = buildPlanningGridPaste(gridClipboard.cells, [...selectedGridCells.values()]);
    if (!targets.length) {
      setErrorMessage("La destination doit appartenir à une seule ligne marin/navire.");
      return;
    }
    setIsSaving(true);
    setErrorMessage(null);
    try {
      checkGridEmployment(targets);
      if (gridClipboard.mode === 'cut') {
        const targetKeys = new Set(targets.map((cell) => cell.key));
        const sources = gridClipboard.cells.filter((cell) => cell.assignmentId !== null && !targetKeys.has(cell.key));
        if (sources.length) {
          await movePlanningGridCells(
            effectiveClient,
            planningGridMutationCells(sources),
            planningGridMutationCells(targets),
            'Déplacement par couper-coller depuis la grille',
          );
        } else {
          await applyPlanningGridCells(effectiveClient, planningGridMutationCells(targets));
        }
      } else {
        await applyPlanningGridCells(effectiveClient, planningGridMutationCells(targets));
      }
      const affected = gridClipboard.mode === 'cut' ? [...targets, ...gridClipboard.cells] : targets;
      const hydrated = await refreshPlanningGridData(targets, affected.map((cell) => cell.personId));
      setSelectedGridCells(new Map(hydrated.map((cell) => [cell.key, cell])));
      setGridClipboard(null);
      setStatusMessage(`${targets.length} case${targets.length > 1 ? 's' : ''} ${gridClipboard.mode === 'cut' ? 'déplacée' : 'copiée'}${targets.length > 1 ? 's' : ''}.`);
    } catch (error) {
      setErrorMessage(planningErrorMessage(error, `Impossible de ${gridClipboard.mode === 'cut' ? 'déplacer' : 'copier'} les cases.`));
    } finally {
      setIsSaving(false);
    }
  }

  function showTrainingAlert({ training, person, vessel }: PlanningTrainingAlert) {
    const { resolvePersonId } = planningPersonLookup(planningData.people);
    const events = allPlanningCrewEvents.filter(event => resolvePersonId(event) === training.personId && event.vessel === vessel);
    const [cell] = planningTrainingLayout(timelineDays, events, [training], [], false).cells;
    if (cell) setSelectedTraining({ training, person, conflicts: cell.conflicts });
  }

  async function removeTrainingConflicts(conflicts: TrainingConflict[]) {
    if (!selectedTraining || !canEditPlanning || isSaving || previewMode) throw new Error('Action indisponible.');
    setIsSaving(true);
    setErrorMessage(null);
    try {
      await removePlanningTrainingSeaDays(effectiveClient, selectedTraining.training, conflicts);
      setSelectedGridCells(new Map());
      setGridClipboard(null);
      setBalanceRevision(value => value + 1);
      // A split may change assignments, imported periods and the IDs on daily notes.
      const refreshed = await loadPlanning();
      setStatusMessage(refreshed ? 'Affectation « En Mer » supprimée sur les jours en conflit. Formation conservée.'
        : 'Suppression enregistrée. Actualisez le planning pour voir les changements.');
    } finally {
      setIsSaving(false);
    }
  }

  async function resolvePlanningGridConflict(priority: PlanningCrewEvent) {
    if (!gridConflictForm) return;
    const removals = new Map<string, PlanningGridCell>();
    gridConflictForm.events.filter((event) => event.id !== priority.id).forEach((event) => {
      if (event.personId === null || event.vesselId === null) return;
      const startsOn = event.startsOn > priority.startsOn ? event.startsOn : priority.startsOn;
      const endsOn = event.endsOn < priority.endsOn ? event.endsOn : priority.endsOn;
      for (let date = startsOn; date <= endsOn; date = addPlanningDays(date, 1)) {
        const laneKey = `${event.vesselId}-${event.board}-${event.personId}`;
        const cell: PlanningGridCell = {
          key: planningGridCellKey(laneKey, date), laneKey, workDate: date,
          personId: event.personId, person: event.person, vesselId: event.vesselId,
          vessel: event.vessel, watchGroup: event.board, functionLabel: event.functionLabel,
          assignmentId: event.assignmentId || null, eventId: event.id,
          status: planningGridDefaultStatus(event.vessel), note: event.dailyNotes?.[date] || '', isConflict: true,
        };
        removals.set(`${event.id}:${date}`, cell);
      }
    });
    const cells = [...removals.values()];
    if (!cells.length) return;
    if (!window.confirm(`Conserver ${priority.vessel} / ${priority.board} comme ligne prioritaire et supprimer uniquement ${cells.length} case${cells.length > 1 ? 's' : ''} en chevauchement sur les autres lignes ?`)) return;
    setIsSaving(true);
    setErrorMessage(null);
    try {
      await resolvePlanningGridConflictCells(
        effectiveClient,
        planningGridConflictMutationCells(cells),
        `Résolution de conflit : priorité à ${priority.vessel} / ${priority.board}`,
      );
      await refreshPlanningGridData([], cells.map((cell) => cell.personId));
      setGridConflictForm(null);
      setSelectedGridCells(new Map());
      setStatusMessage('Chevauchement supprimé. La ligne prioritaire est conservée et la résolution est historisée.');
    } catch (error) {
      setErrorMessage(planningErrorMessage(error, 'Impossible de résoudre ce conflit.'));
    } finally {
      setIsSaving(false);
    }
  }

  function openVesselSheet(lane: PlanningFleetLane) {
    if (lane.vesselId !== null) setVesselSheet({ id: lane.vesselId, name: lane.label });
  }

  function openNewVesselVisit(lane: PlanningFleetLane) {
    const vessel = overview.vessels.find((item) => item.id === lane.vesselId);
    if (!vessel) {
      setErrorMessage('Le navire de cette visite est indisponible. Actualisez le planning.');
      return;
    }
    setVisitDialog({ vessel, visit: null });
  }

  function openVesselVisit(visit: PlanningVesselVisit, day: string) {
    const vessel = overview.vessels.find((item) => item.id === visit.vesselId);
    if (!vessel) {
      setErrorMessage('Le navire de cette visite est indisponible. Actualisez le planning.');
      return;
    }
    setVisitDialog({ vessel, visit, day });
  }

  function openNewBoard(lane: PlanningFleetLane) {
    if (lane.vesselId === null) return;
    const boardNumbers = fleetRows
      .filter((row) => row.type === 'board' && row.vesselId === lane.vesselId)
      .map((row) => Number(row.board.match(/\d+/)?.[0] || 0));
    const watchGroup = `Bordée ${Math.max(0, ...boardNumbers) + 1}`;
    setErrorMessage(null);
    setEligiblePeopleDialog({ vesselId: lane.vesselId, vesselName: lane.label, watchGroup });
  }

  function openBoardAssignment(vesselId: number | null, watchGroup: string) {
    if (vesselId === null) return;
    const vessel = overview.vessels.find((item) => item.id === vesselId);
    if (!vessel) {
      setErrorMessage('Ce navire est indisponible. Actualisez le planning.');
      return;
    }
    setErrorMessage(null);
    setEligiblePeopleDialog({ vesselId, vesselName: vessel.name, watchGroup });
  }

  function updateGenericRow(id: number, saved: GenericCrewRow | null) {
    updateOverview((current) => ({ ...current, genericCrewRows: [
      ...(current.genericCrewRows || []).filter((row) => row.id !== id), ...(saved ? [saved] : []),
    ] }));
  }

  async function addGenericPersonToBoard(functionLabel: string) {
    if (!eligiblePeopleDialog || isSaving) return;
    setIsSaving(true); setErrorMessage(null);
    try {
      const saved = await saveGenericCrewRow(effectiveClient, { ...eligiblePeopleDialog, functionLabel });
      updateGenericRow(saved.id, saved);
      setCollapsedFleetNodes((current) => new Set([...current].filter((key) => !fleetRows.some((row) => row.key === key && row.vesselId === saved.vesselId && (row.type === 'vessel' || row.board === saved.watchGroup)))));
      setEligiblePeopleDialog(null);
      setStatusMessage(`Poste ${functionLabel} ajouté à ${saved.watchGroup}. Double-cliquez sur une journée pour préparer sa période.`);
    } catch (error) { setErrorMessage(planningErrorMessage(error, 'Impossible de créer ce poste fictif.')); }
    finally { setIsSaving(false); }
  }

  async function addEligiblePersonToBoard(person: PlanningPerson) {
    if (!eligiblePeopleDialog) return;
    const replacement = eligiblePeopleDialog.replacing;
    if (replacement) {
      const controls = replacement.periods.flatMap((period) => evaluatePlanningAssignment(overview, {
        id: `generic-${replacement.id}-${period.id}`, personId: person.id, person: formatPlanningPerson(person),
        vessel: eligiblePeopleDialog.vesselName, functionLabel: replacement.functionLabel, status: period.status,
        startsOn: period.startsOn, endsOn: period.endsOn,
      }, allPlanningCrewEvents));
      if (hasBlockingPlanningControls(controls)) { setErrorMessage(blockingControlMessage(controls)); return; }
    }
    setIsSaving(true);
    setPendingMutationId(`departed-person-${person.id}`);
    setErrorMessage(null);
    try {
      const replacing = eligiblePeopleDialog.replacing;
      const boardRowId = replacing ? (await resolveGenericCrewRow(effectiveClient, replacing, person.id, referenceMonthRange.start))! : await addPlanningBoardRow(effectiveClient, {
        vesselId: eligiblePeopleDialog.vesselId,
        watchGroup: eligiblePeopleDialog.watchGroup,
        personId: person.id,
        referenceMonth: referenceMonthRange.start,
      });
      setPendingBoardRows((current) => ({
        rangeStart: range.start,
        rangeEnd: range.end,
        ids: new Set([
          ...(current.rangeStart === range.start && current.rangeEnd === range.end ? current.ids : []),
          boardRowId,
        ]),
        existingEvents: new Map([
          ...(current.rangeStart === range.start && current.rangeEnd === range.end ? current.existingEvents : []),
          [boardRowId, new Set(allPlanningCrewEvents.filter((event) => event.confirmationStatus !== 'cancelled'
            && (event.vesselId === eligiblePeopleDialog.vesselId || (event.vesselId === null && event.vessel === eligiblePeopleDialog.vesselName))
            && (event.board || (normalizePlanningText(event.vessel).includes('ARMEMENT') ? 'Armement' : 'Bordée')) === eligiblePeopleDialog.watchGroup
            && (event.personId === person.id || (event.personId === null && event.person === formatPlanningPerson(person))))
            .map((event) => `${event.id}:${event.startsOn}:${event.endsOn}`))],
        ]),
      }));
      setCollapsedFleetNodes((current) => {
        const expanded = new Set(current);
        fleetRows.forEach((row) => {
          if (row.vesselId === eligiblePeopleDialog.vesselId
            && (row.type === 'vessel' || (row.type === 'board' && row.board === eligiblePeopleDialog.watchGroup))) {
            expanded.delete(row.key);
          }
        });
        return expanded;
      });
      if (previewMode && replacing) {
        const assignments = mapPlanningAssignmentRows(replacing.periods.map((period, index) => ({
          id: Date.now() + index, vessel_id: replacing.vesselId, captain_person_id: null, crew_person_id: person.id,
          starts_on: period.startsOn, ends_on: period.endsOn, starts_at: null, ends_at: null,
          assignment_role: replacing.functionLabel, status_label: period.status, confirmation_status: 'confirmed',
          watch_group: replacing.watchGroup, comments: period.comments, source_label: 'seapilot',
        })), overview.people, overview.vessels);
        updateOverview((current) => ({ ...current, assignments: [...current.assignments, ...assignments],
          genericCrewRows: (current.genericCrewRows || []).filter((row) => row.id !== replacing.id),
          boardRows: [...(current.boardRows || []), { id: boardRowId, vesselId: replacing.vesselId, personId: person.id,
            watchGroup: replacing.watchGroup, functionLabel: replacing.functionLabel, createdAt: new Date().toISOString() }],
        }));
      } else await loadPlanning();
      setEligiblePeopleDialog(null);
      setStatusMessage(replacing ? `${replacing.functionLabel} a été remplacé par ${formatPlanningPerson(person)}. Le planning préparé a été transféré.` : `${formatPlanningPerson(person)} a été ajouté comme ligne vide à ${eligiblePeopleDialog.watchGroup}.`);
    } catch (error) {
      setErrorMessage(planningErrorMessage(error, 'Impossible d’ajouter ce marin à la bordée.'));
    } finally {
      setPendingMutationId(null);
      setIsSaving(false);
    }
  }

  async function removeEmptyBoardRow(rowId: number, personName: string) {
    if (!window.confirm(`Supprimer la ligne vide de ${personName} ?`)) return;
    setIsSaving(true);
    setPendingMutationId(`board-row-${rowId}`);
    setErrorMessage(null);
    try {
      await deletePlanningBoardRow(effectiveClient, rowId);
      await loadPlanning();
      setStatusMessage(`La ligne vide de ${personName} a été supprimée.`);
    } catch (error) {
      setErrorMessage(planningErrorMessage(error, 'Impossible de supprimer cette ligne vide.'));
    } finally {
      setPendingMutationId(null);
      setIsSaving(false);
    }
  }

  function openCrewList() {
    const vesselId = activeVessels.find((vessel) => availablePlanningCrewListBoards(overview, vessel.id, anchorDate).length)?.id;
    const boards = vesselId ? availablePlanningCrewListBoards(overview, vesselId, anchorDate) : [];
    setCrewListForm({ vesselId: vesselId ? String(vesselId) : '', date: anchorDate, watchGroup: boards.length === 1 ? boards[0] : '', format: 'xlsx' });
    setIsCrewListOpen(true);
  }

  function changeCrewListDate(date: string) {
    setCrewListForm((current) => {
      const eligibleVessels = activeVessels.filter((vessel) => availablePlanningCrewListBoards(overview, vessel.id, date).length > 0);
      const currentVesselId = Number(current.vesselId);
      const vesselId = eligibleVessels.some((vessel) => vessel.id === currentVesselId) ? currentVesselId : eligibleVessels[0]?.id;
      const boards = vesselId ? availablePlanningCrewListBoards(overview, vesselId, date) : [];
      return { ...current, date, vesselId: vesselId ? String(vesselId) : '', watchGroup: boards.length === 1 ? boards[0] : '' };
    });
  }

  async function handleGenerateCrewList(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const format = crewListForm.format;
    setIsSaving(true);
    setErrorMessage(null);
    try {
      const document = buildPlanningCrewList(overview, {
        vesselId: Number(crewListForm.vesselId),
        date: crewListForm.date,
        watchGroup: crewListForm.watchGroup,
      });
      const signature = format === 'csv' ? undefined
        : previewMode ? planningPreviewSignature() : await downloadPlanningDocumentSignature(effectiveClient);
      const generated = await generatePlanningCrewList(document, format, signature);
      const url = URL.createObjectURL(generated.blob);
      const anchor = window.document.createElement('a');
      anchor.href = url;
      anchor.download = generated.fileName;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
      setStatusMessage(`Crew list ${format.toUpperCase()} générée pour ${document.vesselName}.` + (document.incompleteProfiles.length ? ` ${document.incompleteProfiles.length} profil(s) incomplet(s) : les champs absents restent vides.` : ''));
      setIsCrewListOpen(false);
    } catch (error) {
      setErrorMessage(planningErrorMessage(error, 'Impossible de générer la crew list.'));
    } finally {
      setIsSaving(false);
    }
  }

  function beginTouchPersonDrag(event: React.PointerEvent<HTMLElement>, person: PlanningPerson) {
    if (event.pointerType === 'mouse' || !canEditPlanning) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setTouchPersonDrag({ person, x: event.clientX, y: event.clientY });
  }

  function moveTouchPersonDrag(event: React.PointerEvent<HTMLElement>) {
    if (!touchPersonDrag) return;
    event.preventDefault();
    setTouchPersonDrag((current) => current ? { ...current, x: event.clientX, y: event.clientY } : null);
    const dropElement = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-planning-person-drop-vessel-id]');
    const vesselId = Number(dropElement?.dataset.planningPersonDropVesselId);
    const watchGroup = dropElement?.dataset.planningPersonDropWatchGroup || '';
    const target = Number.isSafeInteger(vesselId) && vesselId > 0 && watchGroup ? { vesselId, watchGroup } : null;
    touchDropTargetRef.current = target;
    setTouchDropTarget(target);
  }

  function endTouchPersonDrag(event: React.PointerEvent<HTMLElement>) {
    if (!touchPersonDrag) return;
    event.preventDefault();
    const target = touchDropTargetRef.current;
    const personId = touchPersonDrag.person.id;
    setTouchPersonDrag(null);
    setTouchDropTarget(null);
    touchDropTargetRef.current = null;
    if (!target) return;
    const lane = fleetLanes.find((item) => item.vesselId === target.vesselId);
    if (lane) void assignPersonByDrop(personId, lane, target.watchGroup);
  }

  function cancelTouchPersonDrag() {
    setTouchPersonDrag(null);
    setTouchDropTarget(null);
    touchDropTargetRef.current = null;
  }

  function openAssignment(prefill?: Partial<AssignmentFormState>, quick = false) {
    if (!canEditPlanning) {
      setErrorMessage('Votre rôle dispose d’un accès en lecture seule.');
      return;
    }
    const defaultStart = creationRange.start;
    const defaultEnd = addPlanningDays(defaultStart, 6);
    setAssignmentForm({
      ...EMPTY_ASSIGNMENT,
      startsOn: defaultStart,
      endsOn: defaultEnd,
      startsAt: localDateTime(defaultStart, '08:00'),
      endsAt: localDateTime(defaultEnd, '20:00'),
      ...prefill,
      assignmentRole: planningAssignmentFunction(prefill?.assignmentRole || ''),
    });
    setIsAssignmentQuick(quick);
    setIsAssignmentOpen(true);
  }

  function openProjectPicker(lane: PlanningFleetLane, date: string) {
    const vessel = activeVessels.find((item) => item.id === lane.vesselId || item.name === lane.vessel);
    if (!vessel) {
      setErrorMessage('Ce navire ne peut pas recevoir de projet.');
      return;
    }
    setProjectCellContext({ date, vessel });
  }

  function openCatalogOperationEditor(project: PlanningProjectCatalogRecord) {
    const context = projectCellContext;
    if (!context) return;
    setPlanningOperationEditor({
      initialDate: context.date,
      initialVesselIds: [context.vessel.id],
      project: {
        id: project.id,
        projectCode: project.projectCode,
        title: project.title,
      },
    });
    setProjectCellContext(null);
  }

  function createProjectFromPlanning() {
    const parameters = new URLSearchParams({ newProject: '1' });
    if (projectCellContext) {
      parameters.set('operationDate', projectCellContext.date);
      parameters.set('vesselId', String(projectCellContext.vessel.id));
    }
    window.history.pushState({}, '', `/modules/projects?${parameters.toString()}`);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }

  async function handlePlanningOperationSaved(
    occurrenceId: number,
    uploads: OperationDocumentUploadResult,
  ) {
    const projects = await fetchPlanningProjects(effectiveClient);
    updateOverview((current) => ({ ...current, projects }));
    setSelectedTimelineId(`project-${occurrenceId}`);
    setPlanningOperationEditor(null);
    setSelectedProject(null);
    setStatusMessage(
      uploads.failed.length > 0
        ? `Opération enregistrée. ${uploads.failed.length} document(s) n’ont pas pu être classés.`
        : 'Opération enregistrée et synchronisée sur chaque ligne navire.',
    );
  }

  async function handleCreateAssignment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEditPlanning) {
      setErrorMessage('Votre rôle dispose d’un accès en lecture seule.');
      return;
    }
    if (hasBlockingPlanningControls(assignmentControls)) {
      setErrorMessage(blockingControlMessage(assignmentControls));
      return;
    }
    setIsSaving(true);
    setErrorMessage(null);
    try {
      const row = await createPlanningAssignment(effectiveClient, assignmentForm);
      const [assignment] = mapPlanningAssignmentRows([row], overview.people, overview.vessels);
      updateOverview((current) => ({ ...current, assignments: [...current.assignments, assignment] }));
      setStatusMessage(planningControlSaveMessage(assignmentControls, 'Affectation ajoutée au planning.'));
      setIsAssignmentOpen(false);
    } catch (error) {
      setErrorMessage(planningErrorMessage(error, "Impossible d'ajouter cette affectation."));
    } finally {
      setIsSaving(false);
    }
  }

  function duplicateSelectedEvent() {
    if (!selectedEvent) return;
    const vessel = activeVessels.find((item) => item.name === selectedEvent.vessel);
    const person = overview.people.find((item) => item.id === selectedEvent.personId || formatPlanningPerson(item) === selectedEvent.person);
    openAssignment({
      vesselId: vessel ? String(vessel.id) : '',
      crewPersonId: person ? String(person.id) : '',
      startsOn: selectedEvent.startsOn,
      endsOn: selectedEvent.endsOn,
      startsAt: selectedEvent.startsAt ? utcToPlanningLocalDateTime(selectedEvent.startsAt) : localDateTime(selectedEvent.startsOn, '08:00'),
      endsAt: selectedEvent.endsAt ? utcToPlanningLocalDateTime(selectedEvent.endsAt) : localDateTime(selectedEvent.endsOn, '20:00'),
      assignmentRole: selectedEvent.functionLabel || 'Équipage',
      statusLabel: selectedEvent.status,
      confirmationStatus: 'provisional',
      watchGroup: selectedEvent.board || 'Affectation',
      comments: selectedEvent.comments,
    });
    setSelectedEvent(null);
    setEventForm(null);
  }

  function duplicateProject(project: PlanningProjectRecord) {
    const form = projectFormFromRecord(project);
    const suffix = ' (copie)';
    const title = form.outOfProject && form.title.length + suffix.length > PLANNING_OUT_OF_PROJECT_NAME_MAX_LENGTH
      ? form.title
      : `${form.title}${suffix}`;
    setProjectForm({ ...form, title, status: 'Non validé' });
    setSelectedProject(null);
    setProjectContextMenu(null);
    setIsProjectQuick(false);
    setIsProjectOpen(true);
  }

  function duplicateSelectedProject() {
    if (selectedProject) duplicateProject(selectedProject);
  }

  function openEvent(event: PlanningCrewEvent) {
    if (event.kind === 'annualReview') {
      window.history.pushState({}, '', `/annual-review/${Number(event.id.split('-').pop())}`);
      window.dispatchEvent(new PopStateEvent('popstate'));
      return;
    }
    const vessel = activeVessels.find((item) => item.id === event.vesselId || item.name === event.vessel);
    setSelectedEvent(event);
    setSelectedTimelineId(event.id);
    setEventForm({
      vesselId: vessel ? String(vessel.id) : '', startsOn: event.startsOn, endsOn: event.endsOn,
      startsAt: event.startsAt ? utcToPlanningLocalDateTime(event.startsAt) : localDateTime(event.startsOn, '08:00'),
      endsAt: event.endsAt ? utcToPlanningLocalDateTime(event.endsAt) : localDateTime(event.endsOn, '20:00'),
      statusLabel: event.status, confirmationStatus: event.confirmationStatus,
      functionLabel: planningAssignmentFunction(event.functionLabel), watchGroup: event.board, comments: event.comments,
    });
  }

  async function saveEvent(event: PlanningCrewEvent, form: EventFormState, closePanel = true) {
    if (event.kind === 'annualReview') return openEvent(event);
    if (!canEditPlanning) return setErrorMessage('Votre rôle dispose d’un accès en lecture seule.');
    const vessel = activeVessels.find((item) => String(item.id) === form.vesselId);
    if (!vessel) return setErrorMessage('Sélectionnez un navire actif.');
    if (vessel.name !== event.vessel && !window.confirm(`Déplacer ${event.person} de ${event.vessel} vers ${vessel.name} ?`)) return;
    const controls = evaluatePlanningAssignment(overview, {
      id: event.id,
      personId: event.personId,
      person: event.person,
      vessel: vessel.name,
      functionLabel: form.functionLabel,
      status: form.statusLabel,
      startsOn: form.startsOn,
      endsOn: form.endsOn,
      startsAt: event.kind === 'assignment' ? form.startsAt : undefined,
      endsAt: event.kind === 'assignment' ? form.endsAt : undefined,
    }, allPlanningCrewEvents);
    if (hasBlockingPlanningControls(controls)) {
      setErrorMessage(blockingControlMessage(controls));
      return;
    }
    const mutation = {
      vesselId: vessel.id,
      vesselName: vessel.name,
      startsOn: form.startsOn,
      endsOn: form.endsOn,
      startsAt: event.kind === 'assignment' ? form.startsAt : undefined,
      endsAt: event.kind === 'assignment' ? form.endsAt : undefined,
      statusLabel: form.statusLabel,
      confirmationStatus: form.confirmationStatus,
      functionLabel: form.functionLabel,
      watchGroup: form.watchGroup,
      comments: form.comments,
    };
    const previous = overview;
    updateOverview(patchPlanningEvent(previous, event, mutation));
    setPendingMutationId(event.id);
    setIsSaving(true); setErrorMessage(null);
    try {
      await updatePlanningEvent(effectiveClient, {
        id: Number(event.id.split('-').pop()), kind: event.kind, vesselId: vessel.id, vesselName: vessel.name,
        startsOn: form.startsOn, endsOn: form.endsOn, statusLabel: form.statusLabel,
        startsAt: event.kind === 'assignment' ? form.startsAt : undefined,
        endsAt: event.kind === 'assignment' ? form.endsAt : undefined,
        confirmationStatus: form.confirmationStatus,
        functionLabel: form.functionLabel, watchGroup: form.watchGroup, comments: form.comments,
      });
      setStatusMessage(planningControlSaveMessage(controls, 'Planning mis à jour sans rechargement.'));
      if (closePanel) { setSelectedEvent(null); setEventForm(null); }
    } catch (error) {
      updateOverview(previous);
      setErrorMessage(`${planningErrorMessage(error, 'Impossible de modifier cette période.')} La modification visuelle a été annulée.`);
    } finally { setIsSaving(false); setPendingMutationId(null); }
  }

  async function removeEvent(event: PlanningCrewEvent) {
    if (event.kind === 'annualReview') return openEvent(event);
    if (!canEditPlanning) return setErrorMessage('Votre rôle dispose d’un accès en lecture seule.');
    if (event.kind === 'assignment') {
      if (!eventForm) return;
      await saveEvent(event, { ...eventForm, confirmationStatus: 'cancelled' });
      return;
    }
    const previous = overview;
    updateOverview(removePlanningEvent(previous, event));
    setPendingMutationId(event.id);
    setIsSaving(true);
    try {
      await deletePlanningEvent(effectiveClient, { id: Number(event.id.split('-').pop()), kind: event.kind });
      setSelectedEvent(null); setEventForm(null); setStatusMessage('Période supprimée sans rechargement.');
    } catch (error) {
      updateOverview(previous);
      setErrorMessage(`${planningErrorMessage(error, 'Impossible de supprimer cette période.')} La ligne a été restaurée.`);
    } finally { setIsSaving(false); setPendingMutationId(null); }
  }

  async function moveEvent(event: PlanningCrewEvent, startsOn: string) {
    if (event.kind === 'annualReview') return;
    const vessel = activeVessels.find((item) => item.id === event.vesselId || item.name === event.vessel);
    if (!vessel) return setErrorMessage('Ce navire ne peut pas recevoir une affectation.');
    const endsOn = addPlanningDays(startsOn, daysBetween(event.startsOn, event.endsOn));
    const form: EventFormState = {
      vesselId: String(vessel.id), startsOn, endsOn, statusLabel: event.status,
      startsAt: event.startsAt ? localDateTime(startsOn, utcToPlanningLocalDateTime(event.startsAt).slice(11)) : localDateTime(startsOn, '08:00'),
      endsAt: event.endsAt ? localDateTime(endsOn, utcToPlanningLocalDateTime(event.endsAt).slice(11)) : localDateTime(endsOn, '20:00'),
      confirmationStatus: event.confirmationStatus,
      functionLabel: event.functionLabel, watchGroup: event.board, comments: event.comments,
    };
    await saveEvent(event, form);
  }

  async function moveApprovedAbsence(absence: PlanningAbsenceRecord, startsOn: string) {
    if (!permissions.canMoveApprovedAbsences || absence.status !== 'approved' || !['leave', 'rtt'].includes(absence.absenceType)) return;
    const endsOn = addPlanningDays(startsOn, daysBetween(absence.startsOn, absence.endsOn));
    const localEnd = utcToPlanningLocalDateTime(absence.endsAt);
    const shiftedEndDate = addPlanningDays(localEnd.slice(0, 10), daysBetween(absence.startsOn, startsOn));
    setPendingMutationId(`absence-${absence.id}`);
    setErrorMessage(null);
    try {
      await movePlanningApprovedAbsence(effectiveClient, {
        absenceId: absence.id,
        startsAt: localDateTime(startsOn, utcToPlanningLocalDateTime(absence.startsAt).slice(11)),
        endsAt: localDateTime(shiftedEndDate, localEnd.slice(11)),
      });
      await loadAbsences();
      setStatusMessage(`${absence.absenceType === 'rtt' ? 'RTT' : 'Congés'} validés déplacés du ${formatPlanningDate(startsOn)} au ${formatPlanningDate(endsOn)}.`);
    } catch (error) {
      setErrorMessage(planningErrorMessage(error, 'Impossible de déplacer cette absence validée.'));
    } finally {
      setPendingMutationId(null);
    }
  }

  async function resizeEvent(event: PlanningCrewEvent, edge: 'start' | 'end', delta: number) {
    if (event.kind === 'annualReview') return;
    if (!delta) return;
    const startsOn = edge === 'start' ? addPlanningDays(event.startsOn, delta) : event.startsOn;
    const endsOn = edge === 'end' ? addPlanningDays(event.endsOn, delta) : event.endsOn;
    if (endsOn < startsOn) return setErrorMessage('Une période doit durer au moins un jour.');
    const vessel = activeVessels.find((item) => item.id === event.vesselId || item.name === event.vessel);
    if (!vessel) return;
    await saveEvent(event, {
      vesselId: String(vessel.id), startsOn, endsOn,
      startsAt: event.startsAt ? localDateTime(startsOn, utcToPlanningLocalDateTime(event.startsAt).slice(11)) : localDateTime(startsOn, '08:00'),
      endsAt: event.endsAt ? localDateTime(endsOn, utcToPlanningLocalDateTime(event.endsAt).slice(11)) : localDateTime(endsOn, '20:00'),
      statusLabel: event.status, confirmationStatus: event.confirmationStatus,
      functionLabel: event.functionLabel, watchGroup: event.board, comments: event.comments,
    }, false);
  }

  async function openProjectEditor(project: PlanningProjectRecord) {
    setSelectedProjectDocuments([]);
    setSelectedProjectDocumentsError('');
    setSelectedTimelineId(`project-${project.id}`);
    setSelectedProject(project);
    if (project.catalogProjectId) {
      let securedOccurrence: ProjectPlanningOccurrenceRecord | undefined;
      if (canManageCommercialProjects) {
        try {
          securedOccurrence = (await fetchProjectPlanningOccurrences(effectiveClient))
            .find((occurrence) => occurrence.id === project.id);
        } catch (error) {
          setSelectedProject(null);
          setErrorMessage(planningErrorMessage(error, 'Impossible de charger les données financières de cette opération.'));
          return;
        }
      }
      const projectCode = /^P\d+/i.exec(project.title)?.[0] || '';
      const vesselIds = project.vesselIds || [project.primaryVesselId, project.secondaryVesselId]
        .filter((id): id is number => Boolean(id));
      const vesselNames = project.vesselNames || [project.primaryVesselName, project.secondaryVesselName].filter(Boolean);
      setPlanningOperationEditor({
        occurrence: securedOccurrence || {
          charterHire: null,
          createdAt: '',
          description: project.description,
          endsOn: project.endsOn,
          hireCurrency: '',
          hireUnit: '',
          id: project.id,
          primaryVesselId: vesselIds[0] ?? null,
          primaryVesselName: vesselNames[0] || '',
          projectId: project.catalogProjectId,
          sourceLabel: project.sourceLabel,
          startsOn: project.startsOn,
          status: project.status,
          vesselIds,
          vesselNames,
        },
        project: {
          id: project.catalogProjectId,
          projectCode,
          title: project.title.replace(/^P\d+\s*[-·]\s*/i, ''),
        },
      });
      setIsProjectOpen(false);
      return;
    }
    setProjectForm(projectFormFromRecord(project));
    setIsProjectQuick(false);
    setIsProjectOpen(true);
  }

  async function moveProject(projectId: number, sourceVesselId: number | null, lane: PlanningFleetLane, startsOn: string) {
    const project = overview.projects.find((item) => item.id === projectId);
    const vessel = activeVessels.find((item) => item.id === lane.vesselId);
    if (!project || !vessel) return setErrorMessage('Cet événement ou ce navire ne peut pas être modifié.');
    const currentVesselIds = project.vesselIds?.length
      ? [...project.vesselIds]
      : [project.primaryVesselId, project.secondaryVesselId].filter((id): id is number => Boolean(id));
    const currentVesselNames = project.vesselNames?.length
      ? [...project.vesselNames]
      : [project.primaryVesselName, project.secondaryVesselName].filter(Boolean);
    const sourceIndex = sourceVesselId ? currentVesselIds.indexOf(sourceVesselId) : 0;
    const targetAlreadySelected = currentVesselIds.includes(vessel.id);
    if (!targetAlreadySelected && !window.confirm(`Déplacer ${project.title} vers ${vessel.name} ?`)) return;
    const replacedIndex = Math.max(sourceIndex, 0);
    const nextVesselIds = targetAlreadySelected
      ? currentVesselIds
      : currentVesselIds.map((id, index) => index === replacedIndex ? vessel.id : id);
    const nextVesselNames = targetAlreadySelected
      ? currentVesselNames
      : currentVesselNames.map((name, index) => index === replacedIndex ? vessel.name : name);
    const optimistic = {
      ...project,
      startsOn,
      endsOn: addPlanningDays(startsOn, daysBetween(project.startsOn, project.endsOn)),
      vesselIds: nextVesselIds,
      vesselNames: nextVesselNames,
      primaryVesselId: nextVesselIds[0] || null,
      primaryVesselName: nextVesselNames[0] || '',
      secondaryVesselId: nextVesselIds[1] || null,
      secondaryVesselName: nextVesselNames[1] || '',
    };
    const previous = overview;
    updateOverview(replacePlanningProject(previous, optimistic));
    setPendingMutationId(`project-${project.id}`);
    try {
      if (project.catalogProjectId) {
        await saveProjectPlanningOccurrence(effectiveClient, {
          occurrenceId: project.id,
          projectId: project.catalogProjectId,
          startsOn: optimistic.startsOn,
          endsOn: optimistic.endsOn,
          vesselIds: nextVesselIds,
          status: optimistic.status,
          description: optimistic.description,
          charterHire: null,
          hireCurrency: '',
          hireUnit: '',
        });
        const projects = await fetchPlanningProjects(effectiveClient);
        updateOverview((current) => ({ ...current, projects }));
      } else {
        const { title, outOfProject } = projectFormFromRecord(project);
        const saved = await updatePlanningProject(effectiveClient, {
          id: project.id,
          title,
          outOfProject,
          startsOn: optimistic.startsOn,
          endsOn: optimistic.endsOn,
          status: optimistic.status,
          eventType: optimistic.eventType,
          vesselId: vessel.id,
          vesselName: vessel.name,
          responsibleName: optimistic.responsibleName,
          clientName: optimistic.clientName,
          description: optimistic.description,
        });
        updateOverview((current) => replacePlanningProject(current, saved));
      }
      setStatusMessage('Opération déplacée et synchronisée sur ses navires.');
    } catch (error) {
      updateOverview(previous);
      setErrorMessage(`${planningErrorMessage(error, 'Impossible de déplacer cet événement.')} Sa position a été restaurée.`);
    } finally { setPendingMutationId(null); }
  }

  async function resizeProject(project: PlanningProjectRecord, edge: 'start' | 'end', delta: number) {
    if (!delta) return;
    const startsOn = edge === 'start' ? addPlanningDays(project.startsOn, delta) : project.startsOn;
    const endsOn = edge === 'end' ? addPlanningDays(project.endsOn, delta) : project.endsOn;
    if (endsOn < startsOn) return setErrorMessage('Un événement doit durer au moins un jour.');
    const vessel = activeVessels.find((item) => item.id === project.primaryVesselId || item.name === project.primaryVesselName);
    if (!vessel) return setErrorMessage('Ce navire ne peut pas recevoir cet événement.');
    const optimistic = { ...project, startsOn, endsOn };
    const previous = overview;
    updateOverview(replacePlanningProject(previous, optimistic));
    setPendingMutationId(`project-${project.id}`);
    try {
      if (project.catalogProjectId) {
        await saveProjectPlanningOccurrence(effectiveClient, {
          occurrenceId: project.id,
          projectId: project.catalogProjectId,
          startsOn,
          endsOn,
          vesselIds: project.vesselIds?.length
            ? project.vesselIds
            : [project.primaryVesselId, project.secondaryVesselId].filter((id): id is number => Boolean(id)),
          status: optimistic.status,
          description: optimistic.description,
          charterHire: null,
          hireCurrency: '',
          hireUnit: '',
        });
        const projects = await fetchPlanningProjects(effectiveClient);
        updateOverview((current) => ({ ...current, projects }));
      } else {
        const { title, outOfProject } = projectFormFromRecord(project);
        const saved = await updatePlanningProject(effectiveClient, {
          id: project.id,
          title,
          outOfProject,
          startsOn,
          endsOn,
          status: optimistic.status,
          eventType: optimistic.eventType,
          vesselId: vessel.id,
          vesselName: vessel.name,
          responsibleName: optimistic.responsibleName,
          clientName: optimistic.clientName,
          description: optimistic.description,
        });
        updateOverview((current) => replacePlanningProject(current, saved));
      }
      setStatusMessage('Durée de l’opération synchronisée sur ses navires.');
    } catch (error) {
      updateOverview(previous);
      setErrorMessage(`${planningErrorMessage(error, 'Impossible de redimensionner cet événement.')} Sa durée a été restaurée.`);
    } finally { setPendingMutationId(null); }
  }

  async function moveTechnicalStop(visitId: number, lane: PlanningFleetLane, startsOn: string) {
    if (!canEditPlanning) return setErrorMessage('Votre rôle dispose d’un accès en lecture seule.');
    const visit = vesselVisits.find((item) => item.id === visitId && item.visitType === 'technical_stop');
    const vessel = activeVessels.find((item) => item.id === lane.vesselId);
    const range = visit ? planningVesselVisitDateRange(visit) : null;
    if (!visit || !vessel || !range) return setErrorMessage('Cet arrêt technique ou ce navire ne peut pas être modifié.');
    if (visit.vesselId !== vessel.id && !window.confirm(`Déplacer l’arrêt technique vers ${vessel.name} ?`)) return;

    const endsOn = addPlanningDays(startsOn, daysBetween(range.startsOn, range.endsOn));
    const optimistic = replaceTechnicalStopRange(visit, vessel.id, startsOn, endsOn);
    const previous = vesselVisits;
    setVesselVisits((current) => current.map((item) => item.id === visit.id ? optimistic : item));
    setPendingMutationId(`visit-${visit.id}`);
    setErrorMessage(null);
    try {
      await savePlanningVesselVisit(effectiveClient, {
        id: visit.id,
        vesselId: vessel.id,
        visitType: visit.visitType,
        providerId: visit.providerId,
        comments: visit.comments,
        scheduledAt: planningTechnicalStopScheduledAt(startsOn, endsOn),
      });
      const refreshed = await loadVesselVisits();
      setStatusMessage(refreshed
        ? 'Arrêt technique déplacé et synchronisé.'
        : 'Arrêt technique enregistré ; actualisez le planning pour confirmer sa position.');
    } catch (error) {
      setVesselVisits(previous);
      setErrorMessage(`${planningErrorMessage(error, 'Impossible de déplacer cet arrêt technique.')} Sa position a été restaurée.`);
    } finally {
      setPendingMutationId(null);
    }
  }

  async function resizeTechnicalStop(visit: PlanningVesselVisit, edge: 'start' | 'end', delta: number) {
    if (!delta) return;
    if (!canEditPlanning) return setErrorMessage('Votre rôle dispose d’un accès en lecture seule.');
    const range = planningVesselVisitDateRange(visit);
    if (!range) return setErrorMessage('Les dates de cet arrêt technique sont indisponibles.');
    const startsOn = edge === 'start' ? addPlanningDays(range.startsOn, delta) : range.startsOn;
    const endsOn = edge === 'end' ? addPlanningDays(range.endsOn, delta) : range.endsOn;
    if (endsOn < startsOn) return setErrorMessage('Un arrêt technique doit durer au moins un jour.');

    const optimistic = replaceTechnicalStopRange(visit, visit.vesselId, startsOn, endsOn);
    const previous = vesselVisits;
    setVesselVisits((current) => current.map((item) => item.id === visit.id ? optimistic : item));
    setPendingMutationId(`visit-${visit.id}`);
    setErrorMessage(null);
    try {
      await savePlanningVesselVisit(effectiveClient, {
        id: visit.id,
        vesselId: visit.vesselId,
        visitType: visit.visitType,
        providerId: visit.providerId,
        comments: visit.comments,
        scheduledAt: planningTechnicalStopScheduledAt(startsOn, endsOn),
      });
      const refreshed = await loadVesselVisits();
      setStatusMessage(refreshed
        ? 'Durée de l’arrêt technique synchronisée.'
        : 'Durée enregistrée ; actualisez le planning pour la confirmer.');
    } catch (error) {
      setVesselVisits(previous);
      setErrorMessage(`${planningErrorMessage(error, 'Impossible de redimensionner cet arrêt technique.')} Sa durée a été restaurée.`);
    } finally {
      setPendingMutationId(null);
    }
  }

  async function addVessel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setIsSaving(true);
    try { await createVessel(effectiveClient, newVessel); await loadPlanning(); setNewVessel({ name: '', acronym: '' }); setStatusMessage('Navire ajouté.'); }
    catch (error) { setErrorMessage(planningErrorMessage(error, "Impossible d'ajouter ce navire.")); } finally { setIsSaving(false); }
  }

  async function archiveVessel(vessel: PlanningVessel) {
    if (!window.confirm(`Retirer ${vessel.name} du planning ?`)) return;
    try { await archivePlanningVessel(effectiveClient, vessel.id); await loadPlanning(); setStatusMessage('Navire retiré du planning.'); }
    catch (error) { setErrorMessage(planningErrorMessage(error, 'Impossible de retirer ce navire.')); }
  }

  async function saveProject(form: ProjectFormState) {
    if (!canEditPlanning) return setErrorMessage('Votre rôle dispose d’un accès en lecture seule.');
    const vessel = activeVessels.find((item) => String(item.id) === form.vesselId);
    if (!vessel) return setErrorMessage('Sélectionnez un navire actif.');
    if (form.outOfProject && !form.title.trim()) return setErrorMessage('Le nom du projet est obligatoire.');
    if (selectedProject && selectedProject.primaryVesselId !== vessel.id && !window.confirm(`Déplacer ${selectedProject.title} vers ${vessel.name} ?`)) return;
    setIsSaving(true);
    try {
      const input = { ...form, vesselId: vessel.id, vesselName: vessel.name };
      const saved = selectedProject
        ? await updatePlanningProject(effectiveClient, { ...input, id: selectedProject.id })
        : await createPlanningProject(effectiveClient, input);
      updateOverview((current) => replacePlanningProject(current, saved));
      setSelectedProject(null); setIsProjectOpen(false);
      setStatusMessage(selectedProject ? 'Événement flotte mis à jour sans rechargement.' : 'Événement flotte créé.');
    } catch (error) { setErrorMessage(planningErrorMessage(error, 'Impossible d’enregistrer cet événement flotte.')); } finally { setIsSaving(false); }
  }

  function requestCancelProject(project: PlanningProjectRecord) {
    setProjectContextMenu(null);
    setProjectConfirmation({ kind: 'cancel', project });
  }

  function requestDeleteProject(project: PlanningProjectRecord) {
    setProjectContextMenu(null);
    setProjectConfirmation({ kind: 'delete', project });
  }

  async function confirmProjectAction() {
    if (!projectConfirmation || isSaving) return;
    const { kind, project } = projectConfirmation;
    setIsSaving(true);
    setErrorMessage(null);
    try {
      if (kind === 'cancel') {
        const saved = await cancelPlanningProject(effectiveClient, project.id);
        if (project.catalogProjectId) {
          const projects = await fetchPlanningProjects(effectiveClient);
          const synchronized = projects.find((item) => item.id === saved.id) || {
            ...saved,
            catalogProjectBillingExcluded: project.catalogProjectBillingExcluded,
          };
          updateOverview((current) => ({ ...current, projects }));
          setSelectedProject((current) => current?.id === saved.id ? synchronized : current);
        } else {
          updateOverview((current) => replacePlanningProject(current, saved));
          setSelectedProject((current) => current?.id === saved.id ? saved : current);
        }
        setStatusMessage(`L’opération « ${project.title} » a été annulée.`);
      } else {
        await deletePlanningProject(effectiveClient, project.id);
        updateOverview((current) => ({ ...current, projects: current.projects.filter((item) => item.id !== project.id) }));
        if (selectedProject?.id === project.id) {
          setSelectedProject(null);
          setIsProjectOpen(false);
        }
        setStatusMessage(`L’opération « ${project.title} » a été supprimée.`);
      }
      setProjectConfirmation(null);
    } catch (error) {
      setErrorMessage(planningErrorMessage(
        error,
        kind === 'cancel' ? 'Impossible d’annuler cette opération.' : 'Impossible de supprimer cette opération.',
      ));
    } finally {
      setIsSaving(false);
    }
  }

  async function changeProjectStatus(project: PlanningProjectRecord, status: ProjectStatus) {
    if (isSaving || project.status === status) {
      setProjectContextMenu(null);
      return;
    }
    setIsSaving(true);
    setPendingMutationId(`project-${project.id}`);
    setErrorMessage(null);
    try {
      if (project.catalogProjectId) {
        await saveProjectPlanningOccurrence(effectiveClient, {
          occurrenceId: project.id,
          projectId: project.catalogProjectId,
          startsOn: project.startsOn,
          endsOn: project.endsOn,
          vesselIds: project.vesselIds?.length
            ? project.vesselIds
            : [project.primaryVesselId, project.secondaryVesselId].filter((id): id is number => Boolean(id)),
          status,
          description: project.description,
          charterHire: null,
          hireCurrency: '',
          hireUnit: '',
        });
        const projects = await fetchPlanningProjects(effectiveClient);
        const saved = projects.find((item) => item.id === project.id) || { ...project, status };
        updateOverview((current) => ({ ...current, projects }));
        setSelectedProject((current) => current?.id === saved.id ? saved : current);
      } else {
        const saved = await updatePlanningProjectStatus(effectiveClient, project.id, status);
        updateOverview((current) => replacePlanningProject(current, saved));
        setSelectedProject((current) => current?.id === saved.id ? saved : current);
      }
      setStatusMessage(`Statut de « ${project.title} » mis à jour : ${status}.`);
      setProjectContextMenu(null);
    } catch (error) {
      setErrorMessage(planningErrorMessage(error, 'Impossible de modifier le statut de cette opération.'));
    } finally {
      setPendingMutationId(null);
      setIsSaving(false);
    }
  }

  function openAssignmentById(assignmentId: number) {
    const event = allPlanningCrewEvents.find((item) => item.id === `assignment-${assignmentId}`);
    if (event) openEvent(event);
  }

  function openHandover(handover: PlanningHandoverRecord | null = null) {
    if (!permissions.canManageHandovers && handover === null) {
      setErrorMessage('Vous n’êtes pas autorisé à créer une relève sur cette période.');
      return;
    }
    setSelectedHandover(handover);
    setIsHandoverOpen(true);
  }

  async function handleSaveHandover(input: SavePlanningHandoverInput) {
    setIsSaving(true);
    setErrorMessage(null);
    try {
      await savePlanningHandover(effectiveClient, input);
      const handovers = await fetchPlanningHandovers(effectiveClient);
      updateOverview((current) => ({ ...current, handovers }));
      setIsHandoverOpen(false);
      setSelectedHandover(null);
      setStatusMessage('Relève enregistrée et bordées comparées.');
    } catch (error) {
      setErrorMessage(planningErrorMessage(error, 'Impossible d’enregistrer cette relève.'));
    } finally {
      setIsSaving(false);
    }
  }

  async function handleP11OperationalChange(kind: 'assignments' | 'projects' | 'handovers') {
    if (kind === 'assignments') {
      const rows = await fetchPlanningAssignmentOverviewRows(effectiveClient);
      updateOverview((current) => ({ ...current, assignments: mapPlanningAssignmentOverviewRows(rows) }));
      return;
    }
    if (kind === 'projects') {
      const projects = await fetchPlanningProjects(effectiveClient);
      updateOverview((current) => ({ ...current, projects }));
      return;
    }
    const handovers = await fetchPlanningHandovers(effectiveClient);
    updateOverview((current) => ({ ...current, handovers }));
  }

  function focusCollectiveBand(band: PlanningCollectiveBand) {
    setBandDialog(null);
    setErrorMessage(null);
    setStatusMessage(null);
    setAnchorDate(band.startsOn);
    setCalendarFocusVersion(value => value + 1);
    window.requestAnimationFrame(() => {
      const calendar = calendarScrollRef.current;
      if (!calendar) return;
      const labelWidth = Number.parseFloat(getComputedStyle(calendar).getPropertyValue('--planning-label-width')) || 0;
      const dayArea = calendar.clientWidth - labelWidth;
      if (dayArea < 280) calendar.scrollLeft += Math.max(0, (dayArea - effectiveDayWidth) / 2);
      if (calendar.getBoundingClientRect().top > window.innerHeight - 220) {
        calendar.scrollIntoView({ block: 'start', inline: 'nearest' });
      }
    });
  }

  async function handleP12AuditChange() {
    const [history] = await Promise.all([
      permissions.canViewHistory ? fetchPlanningHistory(effectiveClient) : Promise.resolve(overview.history),
      loadAbsences(),
    ]);
    if (permissions.canViewHistory) updateOverview((current) => ({ ...current, history }));
  }

  function prepareManualReplacement(person: PlanningPerson, conflict: PlanningDetectedConflict) {
    const sourceAssignment = conflict.assignmentId
      ? overview.assignments.find((assignment) => assignment.id === conflict.assignmentId)
      : null;
    setIsP12Open(false);
    openAssignment({
      vesselId: conflict.vesselId ? String(conflict.vesselId) : '',
      crewPersonId: String(person.id),
      startsOn: conflict.startsOn,
      endsOn: conflict.endsOn,
      startsAt: sourceAssignment?.startsAt
        ? utcToPlanningLocalDateTime(sourceAssignment.startsAt)
        : localDateTime(conflict.startsOn, '08:00'),
      endsAt: sourceAssignment?.endsAt
        ? utcToPlanningLocalDateTime(sourceAssignment.endsAt)
        : localDateTime(conflict.endsOn, '20:00'),
      assignmentRole: conflict.functionLabel || person.functionLabel || 'Équipage',
      confirmationStatus: 'provisional',
      comments: `Remplacement manuel préparé depuis le conflit « ${conflict.title} »`,
    });
  }

  function openP12Source(conflict: PlanningDetectedConflict) {
    setIsP12Open(false);
    if (conflict.assignmentId) {
      openAssignmentById(conflict.assignmentId);
      return;
    }
    if (conflict.handoverId) {
      const handover = overview.handovers.find((item) => item.id === conflict.handoverId);
      if (handover) openHandover(handover);
      return;
    }
    if (conflict.projectId) {
      const project = overview.projects.find((item) => item.id === conflict.projectId);
      if (project) openProjectEditor(project);
      return;
    }
    setStatusMessage('Ce conflit est lié à une exigence globale de la matrice d’armement.');
  }

  function toggleFleetNode(key: string) {
    setCollapsedFleetNodes((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function toggleFleetTree() {
    setCollapsedFleetNodes((current) => {
      const shouldCollapse = fleetNodeKeys.every((key) => !current.has(key));
      const next = new Set(current);
      fleetNodeKeys.forEach((key) => {
        if (shouldCollapse) next.add(key);
        else next.delete(key);
      });
      return next;
    });
  }

  function openLaneAssignment(targetLane: PlanningCrewLane, date: string) {
    const person = overview.people.find((item) => item.id === targetLane.personId);
    const currentVessel = activeVessels.find((item) => item.id === targetLane.events[0]?.vesselId || item.name === targetLane.events[0]?.vessel);
    openAssignment({
      vesselId: currentVessel ? String(currentVessel.id) : '',
      crewPersonId: person ? String(person.id) : '',
      startsOn: date,
      endsOn: date,
      startsAt: localDateTime(date, '08:00'),
      endsAt: localDateTime(date, '20:00'),
      assignmentRole: person?.functionLabel || 'Équipage',
      statusLabel: person && isSedentaryPlanningFunction(person.functionLabel) ? 'A Terre' : 'En Mer',
      confirmationStatus: 'provisional',
      watchGroup: targetLane.watchGroup || 'Affectation',
    });
  }

  useEffect(() => {
    const handleGridShortcut = (event: KeyboardEvent) => {
      if (selectedTraining) return;
      const target = event.target;
      if (target instanceof Element && target.closest('input, textarea, select, [contenteditable="true"]')) return;
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && (key === 'c' || key === 'x')) {
        if (!selectedGridCells.size) return;
        event.preventDefault();
        const mode = key === 'x' ? 'cut' : 'copy';
        const cells = sortPlanningGridCells([...selectedGridCells.values()]);
        setGridClipboard({ mode, cells });
        setStatusMessage(`${cells.length} case${cells.length > 1 ? 's' : ''} ${mode === 'cut' ? 'coupée' : 'copiée'}${cells.length > 1 ? 's' : ''}. Sélectionnez la destination puis utilisez Ctrl+V.`);
        return;
      }
      if ((event.ctrlKey || event.metaKey) && key === 'v') {
        event.preventDefault();
        void pastePlanningGridClipboard();
        return;
      }
      if ((key === 'delete' || key === 'backspace') && selectedGridCells.size) {
        event.preventDefault();
        void deleteSelectedPlanningGridCells();
        return;
      }
      if (key === 'escape' && gridClipboard) {
        setGridClipboard(null);
        setStatusMessage('Copier-couper annulé.');
      }
    };
    window.addEventListener('keydown', handleGridShortcut);
    return () => window.removeEventListener('keydown', handleGridShortcut);
  });

  if (!permissions.canRead) {
    return <div className="admin-state" role="alert">Vous n’avez pas accès au module Planning.</div>;
  }

  function visitAgenda(vesselId: number, day: string, type: 'manual' | 'certificate', id: number) {
    return {
      day, selected: { type, id },
      projects: fleetLanes.find(lane => lane.vesselId === vesselId)?.projects ?? [],
      certificates: certificateVisitsByVessel.get(vesselId) ?? [],
      visits: vesselVisitsByVessel.get(vesselId) ?? [],
    };
  }

  function renderFleetLane(lane: PlanningFleetLane, rowKey: string, projectsOnly = false) {
    return (
      <PlanningFleetTimelineRow
        referenceDate={anchorDate}
        projectsOnly={projectsOnly}
        crewCount={fleetTreeCounts.get(rowKey) || 0}
        dayWidth={effectiveDayWidth}
        days={days}
        editable={canEditPlanning && lane.vesselId !== null}
        expanded={!collapsedFleetNodes.has(rowKey)}
        hasBoards={lane.vesselId !== null && fleetVesselIdsWithBoards.has(lane.vesselId)}
        key={rowKey}
        lane={lane}
        onAddBoard={openNewBoard}
        onAssignPerson={(personId, targetLane, watchGroup) => void assignPersonByDrop(personId, targetLane, watchGroup)}
        onOpenCell={openProjectPicker}
        onMove={(projectId, sourceVesselId, targetLane, date) => void moveProject(projectId, sourceVesselId, targetLane, date)}
        onCreateVisit={openNewVesselVisit}
        onOpen={openProjectEditor}
        onOpenContextMenu={(project, position) => setProjectContextMenu({ project, position })}
        onOpenVisit={openVesselVisit}
                onOpenVessel={openVesselSheet}
        onMoveVisit={(visitId, targetLane, date) => void moveTechnicalStop(visitId, targetLane, date)}
        onResize={(project, edge, delta) => void resizeProject(project, edge, delta)}
        onResizeVisit={(visit, edge, delta) => void resizeTechnicalStop(visit, edge, delta)}
        onSelect={setSelectedTimelineId}
        onToggle={() => toggleFleetNode(rowKey)}
        pendingId={pendingMutationId}
        selectedId={selectedTimelineId}
        touchDropTarget={touchDropTarget}
        visits={projectsOnly || lane.vesselId === null ? EMPTY_VESSEL_VISITS : vesselVisitsByVessel.get(lane.vesselId) || EMPTY_VESSEL_VISITS}
        certificateVisits={projectsOnly || lane.vesselId === null ? undefined : certificateVisitsByVessel.get(lane.vesselId)}
        onOpenCertificateVisit={({ key, visitId }, day) => setSelectedCertificateVisit({ key, visitId, day })}
        audits={projectsOnly ? EMPTY_PLANNING_AUDITS : auditsBySite.get(lane.vessel) || EMPTY_PLANNING_AUDITS}
        onOpenAudit={setAuditDialog}
      />
    );
  }

  if (isInitialLoading) return <div className="admin-state" role="status">Chargement du planning...</div>;
  if (!hasLoaded && loadErrorMessage) {
    return (
      <div className="admin-state" role="alert">
        <p>{loadErrorMessage}</p>
        <button onClick={() => void loadPlanning()} type="button">Réessayer</button>
      </div>
    );
  }

  const personalPrintRibbonButton = permissions.canRead ? (
    <PlanningRibbonButton aria-haspopup="dialog" icon={<Printer aria-hidden="true" size={22} />} label="Imprimer mon planning" onClick={() => setIsPersonalPrintOpen(true)} />
  ) : null;

  return (
    <section className={`planning-workspace${isFullscreen ? ' is-fullscreen' : ''}${isFallbackFullscreen ? ' is-fullscreen-fallback' : ''}${isPersonalPlanningView ? ' is-personal' : ''}${perspective === 'projects' ? ' is-project-view' : ''}`} ref={workspaceRef}>
      <header className="planning-command-header">
        <div>
          <p className="module-family">Planning</p>
          <h1 aria-label="Planning">Planning BBTM</h1>
        </div>
      </header>

      {statusMessage || errorMessage || loadErrorMessage || partialPlanning || overview.hrTrainingsUnavailable || collective.error || officeHolidays.error || isRefreshing ? (
        <div className="planning-notices" aria-live="polite">
          {isRefreshing ? <p className="admin-state">Actualisation du planning...</p> : null}
          {statusMessage ? <p className="admin-success">{statusMessage}</p> : null}
          {errorMessage ? <p className="form-error" role="alert">{errorMessage}</p> : null}
          {loadErrorMessage ? <p className="form-error" role="alert">{loadErrorMessage}</p> : null}
          {partialPlanning && <div className="form-error" role="alert">
            <p>Planning partiel. {overview.unavailableSources?.length ? `Données indisponibles pour les rubriques suivantes — ${overview.unavailableSources.join(', ')}. ` : ''}Actualisez le planning pour réessayer.</p>
            {auxiliaryErrors.map((message, index) => <p key={index}>{message}</p>)}
          </div>}
          {overview.hrTrainingsUnavailable ? <p className="form-error" role="alert">Les formations RH sont indisponibles. Actualisez le planning pour réessayer.</p> : null}
          {collective.error && <p className="form-error" role="alert">{collective.error}</p>}
          {officeHolidays.error && <p className="form-error" role="alert">{officeHolidays.error}</p>}
        </div>
      ) : null}

      {perspective === 'fleet' ? <div className="planning-command-layout" hidden={isFullscreen}>
        <nav aria-label="Menu du planning" className="planning-module-toolbar">
          <div className="planning-ribbon-scroll">
            {isPersonalPlanningView ? (
              <>
                <PlanningRibbonGroup className="is-centered" label="Gestion des congés">
                  <PlanningRibbonButton icon={<CalendarOff aria-hidden="true" size={22} />} label="Demander des congés" onClick={() => openP12({ tab: 'absences', openAbsenceForm: true })} />
                  {permissions.canGenerateCrewList ? <PlanningRibbonButton icon={<FileSpreadsheet aria-hidden="true" size={22} />} label="Générer une crew list" onClick={openCrewList} /> : null}
                </PlanningRibbonGroup>
                <PlanningRibbonGroup label="Documents">
                  {personalPrintRibbonButton}
                </PlanningRibbonGroup>
              </>
            ) : <>
            <PlanningRibbonGroup label="ARMEMENT">
              {permissions.canViewDashboard || permissions.canViewWorkRest ? <PlanningRibbonButton icon={<Gauge aria-hidden="true" size={22} />} label="Cockpit métier P1.3" onClick={() => setIsP13Open(true)} /> : null}
              <PlanningRibbonButton icon={<CalendarDays aria-hidden="true" size={22} />} label="Rotations et modèles" onClick={() => setIsP11Open(true)} />
              {permissions.canManageHandovers ? <PlanningRibbonButton icon={<ClipboardCheck aria-hidden="true" size={22} />} label="Créer une relève" onClick={() => openHandover()} /> : null}
              {canManageCommercialProjects ? <PlanningRibbonButton icon={<CalendarPlus aria-hidden="true" size={22} />} label="Nouveau projet" onClick={createProjectFromPlanning} /> : null}
            </PlanningRibbonGroup>

            <PlanningRibbonGroup className="is-centered" label="Gestion des congés">
              {permissions.canRequestAbsences ? <PlanningRibbonButton icon={<CalendarOff aria-hidden="true" size={22} />} label="Demander des congés" onClick={() => openP12({ tab: 'absences', openAbsenceForm: true })} /> : null}
              {canSetCollectiveStatus && <PlanningRibbonButton aria-haspopup="dialog" icon={<CalendarRange aria-hidden="true" size={22} />} label="Statut collectif" onClick={() => setBandDialog({})} />}
            </PlanningRibbonGroup>

            <PlanningRibbonGroup label="Aide à la décision">
              <PlanningRibbonButton count={tabCounts.alerts} icon={<Bell aria-hidden="true" size={22} />} label="Alertes" onClick={() => openOperationalTab('alerts')} />
              <PlanningRibbonButton count={tabCounts.certificates} icon={<FilePenLine aria-hidden="true" size={22} />} label="Certificats" onClick={() => openOperationalTab('certificates')} />
              <PlanningRibbonButton count={tabCounts.handovers} icon={<ClipboardCheck aria-hidden="true" size={22} />} label="Relèves" onClick={() => openOperationalTab('handovers')} />
              {isPlanningAssistantEnabled && assistantAccess.hasAccess ? <PlanningRibbonButton icon={<Sparkles aria-hidden="true" size={22} />} label="Assistant Planning" onClick={() => setIsP21Open(true)} /> : null}
              {isPlanningPredictionsEnabled && assistantAccess.hasAccess ? <PlanningRibbonButton icon={<Activity aria-hidden="true" size={22} />} label="Prévisions et scénarios" onClick={() => setIsP22Open(true)} /> : null}
              {(isPlanningAssistantEnabled || isPlanningPredictionsEnabled) && permissions.canBeAssistantPilot && isAssistantAccessLoading ? <PlanningRibbonButton disabled icon={<Sparkles aria-hidden="true" size={22} />} label="Vérification de l’accès…" /> : null}
            </PlanningRibbonGroup>

            <PlanningRibbonGroup label="Documents">
              {personalPrintRibbonButton}
              {permissions.canGenerateCrewList ? <PlanningRibbonButton icon={<FileSpreadsheet aria-hidden="true" size={22} />} label="Générer une crew list" onClick={openCrewList} /> : null}
              {permissions.canExport ? <PlanningRibbonButton icon={<FileDown aria-hidden="true" size={22} />} label="Exports" onClick={() => setIsExportOpen(true)} /> : null}
              {permissions.canExport ? <PlanningRibbonButton icon={<FileDown aria-hidden="true" size={22} />} label="Export SILAE" onClick={() => setIsSilaeExportOpen(true)} /> : null}
              {permissions.canExport ? <PlanningRibbonButton icon={<ShipWheel aria-hidden="true" size={22} />} label="Attestation d'armement" onClick={() => setIsBoardingCertificateOpen(true)} /> : null}
            </PlanningRibbonGroup>
            </>}
          </div>
        </nav>
        {!isPersonalPlanningView && !overview.unavailableSources?.includes('versions diffusées') ? <PlanningPublicationPanel
          canPublish={permissions.canPublishPublication}
          isSaving={isSaving}
          onPublish={handlePublishPlanning}
          release={latestRelease}
        /> : null}
      </div> : null}

      <div className={`planning-layout${perspective === 'crew' && !isOperationalPanelOpen ? ' is-crew-board-only' : ''}`}>
        <section className="planning-board-card" aria-label={perspective === 'projects' ? 'Calendrier des projets' : 'Calendrier des affectations'}>
          <div className={`planning-board-toolbar${perspective === 'crew' ? ' is-crew-toolbar' : ''}${hasContractDepartureControl || hasHolidayControl ? ' has-display-controls' : ''}`}>
            <div className="planning-toolbar-main">
              <div className="planning-perspective-switch" aria-label="Vue du planning" role="tablist">
                <button aria-selected={perspective === 'fleet'} className={perspective === 'fleet' ? 'is-active' : ''} onClick={() => changePerspective('fleet')} role="tab" type="button">Flotte</button>
                <button aria-selected={perspective === 'projects'} className={perspective === 'projects' ? 'is-active' : ''} onClick={() => changePerspective('projects')} role="tab" type="button">Projet</button>
                {readPermissions.canViewCrewPlanning ? <button aria-selected={perspective === 'crew'} className={perspective === 'crew' ? 'is-active' : ''} onClick={() => changePerspective('crew')} role="tab" type="button">Équipages</button> : null}
              </div>
              {hasHolidayControl ? (
                <button
                  type="button" aria-pressed={officeHolidays.enabled}
                  aria-busy={officeHolidays.saving} aria-disabled={officeHolidays.saving}
                  className={`planning-filter-toggle${officeHolidays.enabled ? ' is-active' : ''}`}
                  title="Afficher ou masquer les jours fériés français dans les bureaux"
                  onClick={officeHolidays.toggle}
                >
                  <CalendarDays aria-hidden="true" size={17} /> Jours fériés
                </button>
              ) : null}
              {hasContractDepartureControl ? (
                <label className="planning-contract-departures-switch">
                  <input checked={showContractDepartures} onChange={(event) => setShowContractDepartures(event.target.checked)} role="switch" type="checkbox" />
                  Fins de contrat
                </label>
              ) : null}
              {perspective === 'fleet' ? (
                <button aria-expanded={isFleetFullyExpanded} className="planning-filter-toggle" disabled={!fleetNodeKeys.length} onClick={toggleFleetTree} title="Déplier ou replier tous les navires et toutes les bordées affichés" type="button">
                  {isFleetFullyExpanded ? <ChevronsDownUp aria-hidden="true" size={17} /> : <ChevronsUpDown aria-hidden="true" size={17} />}
                  {isFleetFullyExpanded ? 'Tout replier' : 'Tout déplier'}
                </button>
              ) : null}
              {canManageCommercialProjects && perspective === 'projects' ? <button className="planning-primary-action" onClick={createProjectFromPlanning} type="button"><Plus aria-hidden="true" size={17} />Nouveau projet</button> : null}
              {canEditPlanning && perspective === 'crew' ? (
                <button className="planning-primary-action" onClick={() => openAssignment()} type="button">
                  <Plus aria-hidden="true" size={17} />Créer une affectation
                </button>
              ) : null}
              {permissions.canRead && (perspective !== 'fleet' || isFullscreen) ? (
                <button aria-haspopup="dialog" className="planning-filter-toggle" onClick={() => setIsPersonalPrintOpen(true)} type="button">
                  <Printer aria-hidden="true" size={17} />Imprimer mon planning
                </button>
              ) : null}
              <button aria-expanded={isFiltersOpen} className={`planning-filter-toggle${isFiltersOpen ? ' is-active' : ''}`} onClick={() => setIsFiltersOpen((value) => !value)} type="button">
                <SlidersHorizontal aria-hidden="true" size={17} />Filtres{activeFilterCount ? <span>{activeFilterCount}</span> : null}
              </button>
              <button aria-busy={isRefreshing} className="planning-filter-toggle planning-refresh-button" disabled={isRefreshing} onClick={() => { setBalanceRevision((value) => value + 1); setCertificateRevision((value) => value + 1); void Promise.all([loadPlanning(), loadAbsences(), loadVesselVisits(), loadPlanningAudits(), collective.reload()]); }} type="button">
                <RefreshCw aria-hidden="true" size={17} />{isRefreshing ? 'Actualisation…' : 'Actualiser'}
              </button>
              <div className="planning-toolbar-spacer" />
              {perspective === 'crew' && balanceLoadError ? <span role="alert">{balanceLoadError} <button type="button" onClick={() => setBalanceRevision((value) => value + 1)}>Réessayer</button></span> : null}
              {perspective === 'crew' ? <div className="planning-grouping-switch" aria-label="Regrouper les équipages"><button className={crewGrouping === 'people' ? 'is-active' : ''} onClick={() => setCrewGrouping('people')} type="button">Marins</button><button className={crewGrouping === 'teams' ? 'is-active' : ''} onClick={() => setCrewGrouping('teams')} type="button">Équipes</button></div> : null}
              {perspective === 'crew' ? <label className="planning-select-control"><span>Trier par</span><select aria-label="Tri des équipages" value={crewDisplay.sortOrder} onChange={(event) => setCrewSortOverride(event.target.value as CrewSortOrder)}>{CREW_SORT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select><ChevronDown aria-hidden="true" size={14} /></label> : null}
              {perspective === 'crew' && crewPreferencesError ? <p className="form-error" role="alert">{crewPreferencesError}</p> : null}
            </div>

            <div className="planning-toolbar-navigation">
              <div className="planning-zoom-controls" aria-label="Zoom du planning">
                <button aria-label="Zoom arrière" disabled={zoomLevel <= 60} onClick={() => setZoomLevel((value) => Math.max(60, value - 20))} type="button"><Minus aria-hidden="true" size={15} /></button>
                <output aria-label="Niveau de zoom">{zoomLevel} %</output>
                <button aria-label="Zoom avant" disabled={zoomLevel >= 160} onClick={() => setZoomLevel((value) => Math.min(160, value + 20))} type="button"><Plus aria-hidden="true" size={15} /></button>
              </div>
              <button aria-label={isFullscreen ? 'Quitter le plein écran' : 'Afficher le planning en plein écran'} className="planning-icon-button" onClick={() => void toggleFullscreen()} title={isFullscreen ? 'Quitter le plein écran' : 'Plein écran'} type="button"><Expand aria-hidden="true" size={17} /></button>
              <div className="planning-period-controls">
                <button aria-label="Mois précédent" className="planning-icon-button" onClick={() => setAnchorDate((value) => shiftPlanningAnchor(value, PLANNING_VIEW_MODE, -1))} type="button"><ChevronLeft aria-hidden="true" size={18} /></button>
                <label>
                  <span>Mois de référence</span>
                  <input aria-label="Mois de référence" onChange={(event) => event.target.value && setAnchorDate(`${event.target.value}-01`)} type="month" value={anchorDate.slice(0, 7)} />
                </label>
                <button aria-label="Mois suivant" className="planning-icon-button" onClick={() => setAnchorDate((value) => shiftPlanningAnchor(value, PLANNING_VIEW_MODE, 1))} type="button"><ChevronRight aria-hidden="true" size={18} /></button>
                <button className="planning-today-button" onClick={() => { setAnchorDate(todayDate); setCalendarFocusVersion((value) => value + 1); }} type="button">Aujourd’hui</button>
              </div>
            </div>

            {isFiltersOpen ? <div className="planning-filter-strip" aria-label="Filtres du planning">
              <label className="planning-select-control"><Ship aria-hidden="true" size={16} /><span className="sr-only">Filtre navire</span><select aria-label="Filtre navire" onChange={(event) => setFilters((current) => ({ ...current, vesselName: event.target.value }))} value={filters.vesselName}><option value="">Tous les navires</option>{vesselOptions.map((value) => <option key={value}>{value}</option>)}</select><ChevronDown aria-hidden="true" size={14} /></label>
              {perspective === 'crew' ? <label className="planning-select-control"><Search aria-hidden="true" size={16} /><span className="sr-only">Filtre marin</span><select aria-label="Filtre marin" onChange={(event) => setFilters((current) => ({ ...current, personName: event.target.value }))} value={filters.personName}><option value="">Tous les marins</option>{personOptions.map((value) => <option key={value} value={value}>{crewPersonLabels.get(value) || value}</option>)}</select><ChevronDown aria-hidden="true" size={14} /></label> : null}
              <label className="planning-select-control"><span className="sr-only">Filtre type</span><select aria-label="Filtre type d’événement" onChange={(event) => setFilters((current) => ({ ...current, eventType: event.target.value }))} value={filters.eventType}><option value="">Tous les types</option>{perspective !== 'crew' ? FLEET_EVENT_TYPES.map((type) => <option key={type} value={type}>{planningFleetEventTypeLabel(type)}</option>) : ['assignment', 'rest', 'leave', 'paternity_leave', 'rtt', 'training', 'unavailability'].map((type) => <option key={type} value={type}>{planningCrewEventTypeLabel(type)}</option>)}</select><ChevronDown aria-hidden="true" size={14} /></label>
              <label className="planning-select-control"><span className="sr-only">Filtre statut</span><select aria-label="Filtre statut" onChange={(event) => setFilters((current) => ({ ...current, status: event.target.value }))} value={filters.status}><option value="">Tous les statuts</option>{statusOptions.map((status) => <option key={status} value={status}>{status === 'provisional' || status === 'confirmed' || status === 'cancelled' ? planningConfirmationLabel(status) : planningStatusDisplayLabel(status)}</option>)}</select><ChevronDown aria-hidden="true" size={14} /></label>
              <label className="planning-select-control"><span className="sr-only">Filtre responsable</span><select aria-label="Filtre responsable" onChange={(event) => setFilters((current) => ({ ...current, responsible: event.target.value }))} value={filters.responsible}><option value="">Tous les responsables</option>{responsibleOptions.map((value) => <option key={value}>{value}</option>)}</select><ChevronDown aria-hidden="true" size={14} /></label>
              <button className="planning-filter-reset" disabled={!activeFilterCount} onClick={() => setFilters(EMPTY_FILTERS)} type="button"><X aria-hidden="true" size={14} />Réinitialiser</button>
            </div> : null}
          </div>

          <div
            className={`planning-calendar-scroll${isCalendarPanning ? ' is-panning' : ''}`}
            data-planning-range-end={range.end}
            data-planning-range-start={range.start}
            data-planning-view-mode={PLANNING_VIEW_MODE}
            onClickCapture={suppressCalendarClickAfterPan}
            onPointerDown={beginCalendarPan}
            ref={calendarScrollRef}
            style={timelineStyle(effectiveDayWidth, days.length)}
            tabIndex={0}
            title="Maintenez le clic et déplacez la souris pour parcourir le calendrier"
          >
            <div className="planning-calendar-grid planning-calendar-months">
              <div className="planning-calendar-corner" />
              {monthSegments.map((segment) => (
                <div className="planning-month-segment" key={segment.key} style={{ gridColumn: `${segment.startIndex + 2} / span ${segment.span}` }}>{segment.label}</div>
              ))}
            </div>
            <div className="planning-calendar-grid planning-calendar-weeks">
              <div className="planning-calendar-corner" />
              {days.map((day, index) => {
                const previous = days[index - 1];
                if (previous?.week === day.week) return null;
                const span = days.slice(index).findIndex((candidate) => candidate.week !== day.week);
                return <div className="planning-week-segment" key={`${day.date}-${day.week}`} style={{ gridColumn: `${index + 2} / span ${span === -1 ? days.length - index : span}` }}>S{day.week}</div>;
              })}
            </div>
            <PlanningOfficeHolidayContext.Provider value={hasHolidayControl ? officeHolidays.holidays : null}>
            <PlanningColumnHighlights
              collectiveBands={collective.bands}
              onEditCollectiveBand={canSetCollectiveStatus ? selected => setBandDialog({ selected }) : undefined}
              days={days}
              today={todayDate}
              label={perspective === 'projects' ? 'Navires · Projets' : perspective === 'fleet' ? 'Navires · Bordées · Marins' : crewGrouping === 'teams' ? 'Équipes' : 'Marins'}
            >
              {perspective === 'projects' ? projectLanes.map((lane) => renderFleetLane(lane, lane.key, true)) : null}
              {perspective === 'projects' && !projectLanes.length ? <div className="planning-calendar-empty"><p>Aucun navire ne correspond à ces filtres.</p></div> : null}
              {perspective === 'fleet' && expandedFleetRows.length ? expandedFleetRows.map((row) => {
                if (row.type === 'vessel') {
                  const lane = fleetLanesByVessel.get(row.vessel);
                  if (!lane) return null;
                  return renderFleetLane(lane, row.key);
                }
                if (row.type === 'board') {
                  return (
                    <PlanningFleetBoardTimelineRow
                      board={row.label}
                      crewCount={fleetTreeCounts.get(row.key) || 0}
                      days={days}
                      editable={canEditPlanning}
                      expanded={!collapsedFleetNodes.has(row.key)}
                      key={row.key}
                      onAssignPerson={(personId, vesselId, watchGroup) => {
                        const targetLane = fleetLanes.find((item) => item.vesselId === vesselId);
                        if (targetLane) void assignPersonByDrop(personId, targetLane, watchGroup);
                      }}
                      onAddPerson={() => openBoardAssignment(row.vesselId, row.board)}
                      onToggle={() => toggleFleetNode(row.key)}
                      touchDropTarget={touchDropTarget}
                      vessel={row.vessel}
                      vesselId={row.vesselId}
                    />
                  );
                }
                if (row.genericRow) return <PlanningGenericCrewTimelineRow key={row.key} client={effectiveClient} row={row.genericRow} vessel={row.vessel}
                  days={days} dayWidth={effectiveDayWidth} onChange={(saved) => updateGenericRow(row.genericRow!.id, saved)}
                  onReplace={() => { setErrorMessage(null); setEligiblePeopleDialog({ vesselId: row.genericRow!.vesselId, vesselName: row.vessel, watchGroup: row.board, replacing: row.genericRow }); }} />;
                const lane: PlanningCrewLane = {
                  key: row.key,
                  label: row.label,
                  detail: '',
                  personId: row.personId,
                  vesselId: row.vesselId,
                  vessel: row.vessel,
                  watchGroup: row.board,
                  functionLabel: row.functionLabel,
                  events: row.events,
                  hrTrainings: row.hrTrainings,
                };
                return (
                  <PlanningCrewTimelineRow
                    absences={absences}
                    conflictDatesByEvent={conflictDatesByEvent}
                    contractDeparture={lane.personId === null ? undefined : contractDepartures?.get(lane.personId)}
                    cutGridCellKeys={cutGridCellKeys}
                    dayWidth={effectiveDayWidth}
                    days={days}
                    editable={canEditPlanning && Boolean(row.vessel)}
                    hierarchy
                    hrDocuments={lane.personId === null ? undefined : hrDocumentsByPerson.get(lane.personId)}
                    key={row.key}
                    lane={lane}
                    onCreate={openLaneAssignment}
                    onMove={(event, date) => void moveEvent(event, date)}
                    onOpen={openEvent}
                    onResize={(event, edge, delta) => void resizeEvent(event, edge, delta)}
                    onEditDayState={openDayState}
                    onShowTraining={setSelectedTraining}
                    onConflictCellClick={!isSaving ? openPlanningGridConflict : undefined}
                    onGridCellClick={selectPlanningGridCell}
                    onEmptyGridCellDoubleClick={(cell) => void colorPlanningGridCell(cell)}
                    onDeleteEmptyRow={row.boardRowId && !row.hasAnyRecords ? () => void removeEmptyBoardRow(row.boardRowId!, row.label) : undefined}
                    onOpenAbsence={(absence) => openP12({ tab: 'absences', absenceId: absence.id })}
                    canMoveApprovedAbsences={permissions.canMoveApprovedAbsences}
                    onMoveAbsence={(absence, date) => void moveApprovedAbsence(absence, date)}
                    onRequestAbsence={isPersonalPlanningView && row.personId === currentPersonId ? () => openP12({ tab: 'absences', openAbsenceForm: true }) : undefined}
                    onSelect={setSelectedTimelineId}
                    pendingId={pendingMutationId}
                    isDeletingEmptyRow={pendingMutationId === `board-row-${row.boardRowId}`}
                    selectedId={selectedTimelineId}
                    selectedGridCells={selectedGridCells}
                  />
                );
              }) : null}
              {perspective === 'crew' && crewLanes.length ? crewLanes.map((lane) => (
                <PlanningCrewTimelineRow
                  balances={lane.personId === null ? undefined : getCrewBalance(lane.personId)}
                  balanceLoading={!previewMode && !balancesLoaded}
                  contractDeparture={lane.personId === null ? undefined : contractDepartures?.get(lane.personId)}
                  onEmptyGridCellDoubleClick={(cell) => void colorPlanningGridCell(cell)}
                  onInitializeBalance={canEditPlanning && (balancesLoaded || previewMode) && lane.personId !== null ? () => setBalancePerson({ id: lane.personId!, name: lane.label }) : undefined}
                  onEditDayState={openDayState}
                  onShowTraining={setSelectedTraining}
                  onConflictCellClick={!isSaving ? openPlanningGridConflict : undefined}
                  onGridCellClick={selectPlanningGridCell}
                  selectedGridCells={selectedGridCells}
                  absences={absences}
                  conflictDatesByEvent={conflictDatesByEvent}
                  dayWidth={effectiveDayWidth}
                  days={days}
                  editable={canEditPlanning}
                  key={lane.key}
                  lane={lane}
                  hrDocuments={lane.personId === null ? undefined : hrDocumentsByPerson.get(lane.personId)}
                  onCreate={openLaneAssignment}
                  onMove={(event, date) => void moveEvent(event, date)}
                   onOpenAbsence={(absence) => openP12({ tab: 'absences', absenceId: absence.id })}
                  canMoveApprovedAbsences={permissions.canMoveApprovedAbsences}
                  onMoveAbsence={(absence, date) => void moveApprovedAbsence(absence, date)}
                  onRequestAbsence={isPersonalPlanningView && lane.personId === currentPersonId ? () => openP12({ tab: 'absences', openAbsenceForm: true }) : undefined}
                  onOpen={openEvent}
                  onResize={(event, edge, delta) => void resizeEvent(event, edge, delta)}
                  onSelect={setSelectedTimelineId}
                  pendingId={pendingMutationId}
                  selectedId={selectedTimelineId}
                />
              )) : null}
              {perspective === 'fleet' && !fleetRows.length ? <div className="planning-calendar-empty"><p>Aucune affectation ni aucun audit planifié ne correspond à cette période.</p></div> : null}
              {perspective === 'crew' && !crewLanes.length ? <div className="planning-calendar-empty"><p>Aucune affectation ne correspond à ces filtres.</p></div> : null}
            </PlanningColumnHighlights>
            </PlanningOfficeHolidayContext.Provider>
          </div>
        </section>

        {perspective !== 'projects' && !isPersonalPlanningView && (perspective === 'fleet' || isOperationalPanelOpen) ? <aside className="planning-side-card" aria-label={isOperationalPanelOpen ? 'Suivi opérationnel du planning' : 'Marins non affectés'}>
          {isOperationalPanelOpen ? (
            <>
              <header className="planning-side-heading"><div><Wrench aria-hidden="true" size={19} /><span><small>Suivi opérationnel</small><strong>{SIDE_TABS.find((tab) => tab.key === sideTab)?.label}</strong></span></div><button aria-label="Fermer le suivi opérationnel" onClick={() => setIsOperationalPanelOpen(false)} type="button"><X aria-hidden="true" size={18} /></button></header>
              <PlanningSideContent onTrainingAlert={showTrainingAlert} historyLoading={isHistoryLoading} billableProjects={billableProjects} certificateAlerts={certificateAlerts} editable={canEditPlanning} hrAlerts={hrAlerts} onChangeProjectStatus={changeProjectStatus} onOpenHandover={(handover) => openHandover(handover)} onOpenConflictCenter={() => openP12()} onOpenPendingAbsence={(absence) => openP12({ tab: 'absences', absenceId: absence.id, requestedOnly: true })} overview={overview} pendingAbsences={pendingAbsences} pendingMutationId={pendingMutationId} planningControls={planningControls} sideTab={sideTab} unassignedPeople={unassignedPeople} />
            </>
          ) : (
            <>
              <header className="planning-side-heading is-unassigned"><div><UsersRound aria-hidden="true" size={20} /><span><small>Affectation rapide</small><strong>Marins non affectés <em>{unassignedPeople.length}</em></strong></span></div></header>
              <p className="planning-unassigned-help">Glissez un marin sur une bordée, ou sur un navire sans bordée.</p>
              <PlanningUnassignedPeopleList editable={canEditPlanning} onPointerCancel={cancelTouchPersonDrag} onPointerDown={beginTouchPersonDrag} onPointerMove={moveTouchPersonDrag} onPointerUp={endTouchPersonDrag} pendingId={pendingMutationId} people={unassignedPeople} />
            </>
          )}
        </aside> : null}
      </div>

      {dayStateForm ? <PlanningDayStateDialog form={dayStateForm} isSaving={isSaving} onChange={setDayStateForm} onClose={() => setDayStateForm(null)} onDelete={() => void deleteDayState()} onSave={saveDayState} /> : null}
      {readPermissions.canViewCrewPlanning && balancePerson ? <PlanningCrewBalanceDialog personId={balancePerson.id} personName={balancePerson.name} initialDate={anchorDate}
        checkpoints={balanceCheckpoints} onClose={() => setBalancePerson(null)} onSave={async (checkpoint) => {
          if (!canEditPlanning) throw new Error('Votre profil ne peut pas modifier les soldes équipage.');
          if (!previewMode) await savePlanningCrewBalance(effectiveClient, checkpoint);
          setBalanceCheckpoints((rows) => [...rows.filter((row) => row.personId !== checkpoint.personId || row.asOf !== checkpoint.asOf), checkpoint]);
          setBalanceLoad({ client: effectiveClient, revision: balanceRevision, error: '' });
          setStatusMessage('Solde enregistré en fin de journée. Le calcul commence le lendemain.');
        }} /> : null}
      {gridConflictForm ? <PlanningGridConflictDialog form={gridConflictForm} isSaving={isSaving} onClose={() => setGridConflictForm(null)} onResolve={(event) => void resolvePlanningGridConflict(event)} /> : null}
      {selectedTraining && <PlanningTrainingDialog selected={selectedTraining} isSaving={isSaving}
        client={!previewMode && outletContext?.visibleModules?.some(module => module.key === 'humanResources') ? effectiveClient : null}
        onClose={() => setSelectedTraining(null)}
        onOpen={canEditPlanning ? openEvent : undefined} onEditDay={canEditPlanning ? openDayState : undefined}
        onRemove={canEditPlanning && !previewMode ? removeTrainingConflicts : undefined} />}
      {eligiblePeopleDialog ? <PlanningEligiblePeopleDialog error={errorMessage} isSaving={isSaving} onAdd={(person) => void addEligiblePersonToBoard(person)} onAddGeneric={(label) => void addGenericPersonToBoard(label)} onClose={() => setEligiblePeopleDialog(null)} pendingId={pendingMutationId} people={eligibleBoardPeople} referenceMonthLabel={referenceMonthLabel} state={eligiblePeopleDialog} /> : null}
      {touchPersonDrag ? <div aria-hidden="true" className="planning-touch-drag-ghost" style={{ left: touchPersonDrag.x + 14, top: touchPersonDrag.y + 14 }}><GripVertical size={16} /><span>{formatPlanningPerson(touchPersonDrag.person)}</span></div> : null}

      {isAssignmentOpen ? (
        <div className="planning-dialog-backdrop is-side-panel" role="presentation">
          <form aria-modal="true" className="planning-dialog is-side-panel" onSubmit={handleCreateAssignment} role="dialog">
            <header><div><UserRoundPlus aria-hidden="true" size={20} /><span><small>{isAssignmentQuick ? 'Formulaire rapide' : 'Formulaire complet'}</small><h2>Nouvelle affectation</h2></span></div><button aria-label="Fermer" onClick={() => setIsAssignmentOpen(false)} type="button"><X aria-hidden="true" size={18} /></button></header>
            <div className="planning-dialog-grid">
              <label>Navire<select aria-label="Navire" onChange={(event) => setAssignmentForm((current) => ({ ...current, vesselId: event.target.value }))} required value={assignmentForm.vesselId}><option value="">Choisir</option>{activeVessels.map((vessel) => <option key={vessel.id} value={vessel.id}>{vesselOptionLabel(vessel)}</option>)}</select></label>
              <label>Marin<select aria-label="Marin" onChange={(event) => setAssignmentForm((current) => ({ ...current, crewPersonId: event.target.value }))} required value={assignmentForm.crewPersonId}><option value="">Choisir</option>{assignmentPeople.map((person) => <option key={person.id} value={person.id}>{personOptionLabel(person)}</option>)}</select></label>
              <label>Début<input aria-label="Debut" onChange={(event) => setAssignmentForm((current) => ({ ...current, startsAt: event.target.value, startsOn: event.target.value.slice(0, 10), endsAt: isAssignmentQuick ? localDateTime(event.target.value.slice(0, 10), '20:00') : current.endsAt, endsOn: isAssignmentQuick ? event.target.value.slice(0, 10) : current.endsOn }))} required type="datetime-local" value={assignmentForm.startsAt} /></label>
              <label>Fin<input aria-label="Fin" onChange={(event) => setAssignmentForm((current) => ({ ...current, endsAt: event.target.value, endsOn: event.target.value.slice(0, 10) }))} required type="datetime-local" value={assignmentForm.endsAt} /></label>
              <label>Statut<select aria-label="Statut" onChange={(event) => setAssignmentForm((current) => ({ ...current, statusLabel: event.target.value }))} value={assignmentForm.statusLabel}>{PLANNING_STATUSES.map((status) => <option key={status} value={status}>{planningStatusDisplayLabel(status)}</option>)}</select></label>
              <label>Confirmation<select aria-label="Confirmation" onChange={(event) => setAssignmentForm((current) => ({ ...current, confirmationStatus: event.target.value as PlanningConfirmationStatus }))} value={assignmentForm.confirmationStatus}><option value="provisional">Provisoire</option><option value="confirmed">Confirmée</option></select></label>
              {!isAssignmentQuick ? <><label>Capitaine<select aria-label="Capitaine" onChange={(event) => setAssignmentForm((current) => ({ ...current, captainPersonId: event.target.value }))} value={assignmentForm.captainPersonId}><option value="">Aucun</option>{assignmentPeople.map((person) => <option key={person.id} value={person.id}>{personOptionLabel(person)}</option>)}</select></label><label>Fonction<select aria-label="Fonction" onChange={(event) => setAssignmentForm((current) => ({ ...current, assignmentRole: event.target.value }))} value={assignmentForm.assignmentRole}><option disabled hidden value="">Choisir</option>{PLANNING_ASSIGNMENT_FUNCTIONS.map((functionLabel) => <option key={functionLabel} value={functionLabel}>{functionLabel}</option>)}</select></label><label>Bordée / groupe<select aria-label="Bordée" onChange={(event) => setAssignmentForm((current) => ({ ...current, watchGroup: event.target.value }))} value={assignmentForm.watchGroup}>{uniqueSorted([...watchGroupOptions, assignmentForm.watchGroup]).map((group) => <option key={group}>{group}</option>)}</select></label><label className="is-wide">Annotation<textarea aria-label="Annotation" onChange={(event) => setAssignmentForm((current) => ({ ...current, comments: event.target.value }))} value={assignmentForm.comments} /></label></> : null}
            </div>
            <PlanningControlSummary results={assignmentControls} />
            <footer>{isAssignmentQuick ? <button className="is-secondary" onClick={() => { setIsAssignmentQuick(false); setAssignmentForm((current) => ({ ...current, endsOn: current.endsOn || current.startsOn })); }} type="button">Formulaire complet</button> : <span />}<span><button className="is-secondary" onClick={() => setIsAssignmentOpen(false)} type="button">Annuler</button><button disabled={isSaving} type="submit">Ajouter</button></span></footer>
          </form>
        </div>
      ) : null}

      {selectedEvent && eventForm ? <PlanningEventDialog activeVessels={activeVessels} controls={selectedEventControls} editable={canEditPlanning} event={selectedEvent} form={eventForm} functionOptions={PLANNING_ASSIGNMENT_FUNCTIONS} isSaving={isSaving} onChange={setEventForm} onClose={() => { setSelectedEvent(null); setEventForm(null); }} onDelete={() => void removeEvent(selectedEvent)} onDuplicate={duplicateSelectedEvent} onSave={() => void saveEvent(selectedEvent, eventForm)} watchGroupOptions={watchGroupOptions} /> : null}
      {isHandoverOpen ? <PlanningHandoverDialog editable={permissions.canManageHandovers} handover={selectedHandover} isSaving={isSaving} onClose={() => { setIsHandoverOpen(false); setSelectedHandover(null); }} onSave={(input) => void handleSaveHandover(input)} overview={overview} /> : null}
      {isP11Open ? <PlanningP11Panel canManageRotations={permissions.canManageRotations} canManageTemplates={permissions.canManageTemplates} client={effectiveClient} onClose={() => setIsP11Open(false)} onOperationalChange={handleP11OperationalChange} overview={overview} /> : null}
      {canSetCollectiveStatus && bandDialog && (
        <Suspense fallback={<div className="app-dialog-backdrop"><div className="admin-state" role="status">Chargement du statut collectif…</div></div>}>
          <PlanningCollectiveStatusDialog
            initialDate={anchorDate}
            selected={bandDialog.selected}
            preview={previewMode}
            bands={collective.bands}
            onClose={() => setBandDialog(null)}
            onSave={async (input, current) => focusCollectiveBand(await collective.save(input, current))}
            onRemove={async current => {
              await collective.remove(current);
              setBandDialog(null);
            }}
          />
        </Suspense>
      )}
      {isAbsenceRequestOpen ? <Suspense fallback={<div className="app-dialog-backdrop"><div className="admin-state" role="status">Chargement de la demande de congés…</div></div>}><PlanningAbsenceRequestDialog canManageBalances={canEditPlanning} client={effectiveClient} currentPerson={outletContext?.currentPerson ?? null} onClose={() => setIsAbsenceRequestOpen(false)} onSaved={async () => { await handleP12AuditChange(); setStatusMessage('Demande de congés envoyée.'); }} people={overview.people} personalOnly={isPersonalPlanningView} range={creationRange} /></Suspense> : null}
      {isP12Open ? <Suspense fallback={<div className="app-dialog-backdrop"><div className="admin-state" role="status">Chargement du centre de conflits…</div></div>}><PlanningP12Panel canDeleteAbsences={permissions.canDeleteAbsences} canManageConflictCases={permissions.canManageConflictCases} canPrepareReplacements={permissions.canPrepareReplacements} canRequestAbsences={permissions.canRequestAbsences} canReviewAbsences={permissions.canReviewAbsences} client={effectiveClient} creationDate={creationRange.start} initialAbsenceId={p12Launch.absenceId} initialTab={p12Launch.tab} onAuditChange={handleP12AuditChange} onClose={() => setIsP12Open(false)} onOpenSource={openP12Source} onPrepareReplacement={prepareManualReplacement} overview={overview} personalOnly={isPersonalPlanningView} personalPersonId={currentPersonId} range={range} requestedOnly={p12Launch.requestedOnly} /></Suspense> : null}
      {visitDialog ? <PlanningVisitsPanel
        agenda={visitDialog.visit && visitDialog.day
          ? visitAgenda(visitDialog.vessel.id, visitDialog.day, 'manual', visitDialog.visit.id) : undefined}
        canDelete={permissions.canDeleteAbsences} canEdit={canEditPlanning} canManageProviders={effectiveRoles.includes('admin') || effectiveRoles.includes('direction')} client={effectiveClient} onClose={() => setVisitDialog(null)} onSaved={async () => { await loadVesselVisits(); if (permissions.canViewHistory) { const history = await fetchPlanningHistory(effectiveClient); updateOverview((current) => ({ ...current, history })); } }} providers={serviceProviders} vessel={visitDialog.vessel} visit={visitDialog.visit} /> : null}
      {certificateDialog && <PlanningCertificateVisitDialog
        key={certificateDialog.visitId} client={effectiveClient} visit={certificateDialog} canEdit={canEditPlanning}
        agenda={visitAgenda(certificateDialog.vesselId,
          selectedCertificateVisit.day >= certificateDialog.startsOn && selectedCertificateVisit.day <= certificateDialog.endsOn
            ? selectedCertificateVisit.day : certificateDialog.startsOn, 'certificate', certificateDialog.visitId)}
        documentUrl={outletContext?.visibleModules?.some((module) => module.key === 'certificates')
          ? `/modules/certificates?certificate=${certificateDialog.certificateId}${previewMode ? '&preview=1' : ''}` : undefined}
        onClose={() => setSelectedCertificateVisit(null)}
        onSaved={() => {
          setSelectedCertificateVisit(null);
          setCertificateRevision((value) => value + 1);
          setStatusMessage('Visite de certificat modifiée.');
        }}
        onCancelled={() => {
          setSelectedCertificateVisit(null);
          setCertificateLoad((current) => current?.client === effectiveClient && current.scope === certificateScope
            ? { ...current, rows: current.rows.filter((row) => row.id !== certificateDialog.visitId) } : current);
          setCertificateRevision((value) => value + 1);
          setStatusMessage('Visite de certificat annulée.');
        }}
      />}
      {auditDialog ? <AppDialog title={PLANNING_AUDIT_LABELS[auditDialog.kind]} eyebrow={auditDialog.siteName} size="sm"
        onClose={() => setAuditDialog(null)} icon={<CalendarDays size={20} />} footer={<>
          <button className="is-secondary" type="button" onClick={() => setAuditDialog(null)}>Fermer</button>
          {auditDialog.canOpen ? <Link className="planning-audit-open" to={`${planningAuditUrl(auditDialog)}${previewMode ? '&preview=1' : ''}`}>Ouvrir l’audit</Link> : null}
        </>}>
        <p><strong>{auditDialog.title || PLANNING_AUDIT_LABELS[auditDialog.kind]}</strong></p>
        <p>Date prévue : <strong>{formatPlanningDate(auditDialog.plannedOn)}</strong></p>
        <p>Statut : {{ planned: 'Planifié', in_progress: 'En cours', completed: 'Réalisé' }[auditDialog.status]}</p>
        {auditDialog.performedOn ? <p>Date de réalisation : {formatPlanningDate(auditDialog.performedOn)}</p> : null}
      </AppDialog> : null}
      {isP13Open ? <Suspense fallback={<div className="planning-dialog-backdrop is-side-panel"><div className="admin-state" role="status">Chargement du cockpit métier…</div></div>}><PlanningP13Panel canManageDependencies={permissions.canManageDependencies} canManageWorkRestPolicies={permissions.canManageWorkRestPolicies} canRefreshNotifications={permissions.canRefreshNotifications} canViewDashboard={permissions.canViewDashboard} canViewNotifications={permissions.canViewNotifications} canViewWorkRest={permissions.canViewWorkRest} client={effectiveClient} creationDate={creationRange.start} onAuditChange={handleP12AuditChange} onClose={() => setIsP13Open(false)} overview={overview} range={range} /></Suspense> : null}
      {isP21Open && assistantAccess.hasAccess ? <Suspense fallback={<div className="planning-dialog-backdrop is-side-panel"><div className="admin-state" role="status">Chargement de l’assistant Planning…</div></div>}><PlanningP21Panel access={assistantAccess} client={effectiveClient} onAuditChange={handleP12AuditChange} onClose={() => setIsP21Open(false)} overview={overview} range={range} /></Suspense> : null}
      {isP22Open && assistantAccess.hasAccess ? <Suspense fallback={<div className="planning-dialog-backdrop is-side-panel"><div className="admin-state" role="status">Chargement des prévisions…</div></div>}><PlanningP22Panel access={assistantAccess} client={effectiveClient} onClose={() => setIsP22Open(false)} overview={overview} range={range} /></Suspense> : null}
      {projectContextMenu ? (
        <AppContextMenu
          label={`Actions pour ${projectContextMenu.project.title}`}
          onClose={() => setProjectContextMenu(null)}
          position={projectContextMenu.position}
        >
          <div className="app-context-menu__title">{projectContextMenu.project.title}</div>
          <AppContextMenuItem onSelect={() => { openProjectEditor(projectContextMenu.project); setProjectContextMenu(null); }}>
            <FileText aria-hidden="true" size={16} /> Voir les détails
          </AppContextMenuItem>
          {canEditPlanning ? (
            <>
              <AppContextMenuItem onSelect={() => { openProjectEditor(projectContextMenu.project); setProjectContextMenu(null); }}>
                <Pencil aria-hidden="true" size={16} /> Modifier
              </AppContextMenuItem>
              <AppContextMenuItem onSelect={() => duplicateProject(projectContextMenu.project)}>
                <Copy aria-hidden="true" size={16} /> Dupliquer
              </AppContextMenuItem>
              <div className="app-context-menu__separator" role="separator" />
              <div className="app-context-menu__label">Changer le statut</div>
              {PROJECT_STATUSES.map((status) => (
                <AppContextMenuItem
                  disabled={isSaving}
                  key={status}
                  onSelect={() => void changeProjectStatus(projectContextMenu.project, status)}
                >
                  <span aria-hidden="true" className={`planning-project-status-dot is-${projectStatusToneClass(status)}`} />
                  {status}{projectContextMenu.project.status === status ? ' ✓' : ''}
                </AppContextMenuItem>
              ))}
              <div className="app-context-menu__separator" role="separator" />
              <AppContextMenuItem
                disabled={Boolean(projectContextMenu.project.cancelledAt)}
                onSelect={() => requestCancelProject(projectContextMenu.project)}
              >
                <CalendarOff aria-hidden="true" size={16} />
                {projectContextMenu.project.cancelledAt ? 'Opération annulée' : 'Annuler l’opération'}
              </AppContextMenuItem>
              <AppContextMenuItem danger onSelect={() => requestDeleteProject(projectContextMenu.project)}>
                <Trash2 aria-hidden="true" size={16} /> Supprimer
              </AppContextMenuItem>
            </>
          ) : null}
        </AppContextMenu>
      ) : null}
      {projectConfirmation ? (
        <AppConfirmDialog
          confirmLabel={projectConfirmation.kind === 'delete' ? 'Supprimer définitivement' : 'Confirmer l’annulation'}
          description={projectConfirmation.kind === 'delete'
            ? <>L’opération <strong>{projectConfirmation.project.title}</strong> sera supprimée du Planning. Cette action est irréversible.</>
            : <>L’opération <strong>{projectConfirmation.project.title}</strong> restera visible, marquée comme annulée, et conservera son statut métier.</>}
          isBusy={isSaving}
          onCancel={() => { if (!isSaving) setProjectConfirmation(null); }}
          onConfirm={() => void confirmProjectAction()}
          title={projectConfirmation.kind === 'delete' ? 'Supprimer l’opération ?' : 'Annuler l’opération ?'}
          tone={projectConfirmation.kind === 'delete' ? 'danger' : 'warning'}
        />
      ) : null}
      {planningOperationEditor ? (
        <ProjectPlanningEditor
          canViewCharterHire={canManageCommercialProjects}
          client={effectiveClient}
          initialEndsOn={planningOperationEditor.initialDate}
          initialStartsOn={planningOperationEditor.initialDate}
          initialVesselIds={planningOperationEditor.initialVesselIds}
          occurrence={planningOperationEditor.occurrence}
          onClose={() => {
            setPlanningOperationEditor(null);
            setSelectedProject(null);
          }}
          onSaved={(occurrenceId, uploads) => void handlePlanningOperationSaved(occurrenceId, uploads)}
          operationDocuments={selectedProjectDocuments.map<ProjectOperationDocumentRecord>((document) => ({
            createdAt: document.createdAt,
            documentType: 'operation_attachment',
            fileName: document.fileName,
            fileSizeBytes: document.fileSizeBytes,
            id: document.id,
            mimeType: document.mimeType,
            planningOccurrenceId: document.planningOccurrenceId,
            projectId: planningOperationEditor.project.id,
            sharePointFolderPath: '',
            sharePointWebUrl: document.sharePointWebUrl,
            storageBucket: '',
            storagePath: '',
          }))}
          project={planningOperationEditor.project}
          vessels={projectEditorVessels}
        />
      ) : null}
      {isProjectOpen ? <PlanningProjectDialog activeVessels={activeVessels} documents={selectedProjectDocuments} documentsError={selectedProjectDocumentsError} editable={canEditPlanning} form={projectForm} isQuick={isProjectQuick} isSaving={isSaving} onCancel={() => { if (selectedProject) requestCancelProject(selectedProject); }} onChange={setProjectForm} onClose={() => { setSelectedProject(null); setIsProjectOpen(false); }} onDuplicate={duplicateSelectedProject} onExpand={() => setIsProjectQuick(false)} onSave={() => void saveProject(projectForm)} project={selectedProject} /> : null}
      {projectCellContext ? (
        <PlanningProjectPickerDialog
          canCreateProject={canManageCommercialProjects}
          client={effectiveClient}
          date={projectCellContext.date}
          editable={canEditPlanning}
          onClose={() => setProjectCellContext(null)}
          onCreateProject={createProjectFromPlanning}
          onOperationCreated={(project) => {
            updateOverview((current) => ({ ...current, projects: [...current.projects, project] }));
            setSelectedTimelineId(`project-${project.id}`);
            setProjectCellContext(null);
            setStatusMessage(`${project.title} créé en brouillon et ajouté au planning.`);
          }}
          onSelectProject={openCatalogOperationEditor}
          vessel={projectCellContext.vessel}
        />
      ) : null}
      {isVesselsOpen ? <div className="planning-dialog-backdrop" role="presentation"><section aria-modal="true" className="planning-dialog planning-vessel-dialog" role="dialog"><header><div><Ship aria-hidden="true" size={20} /><h2>Gérer les navires</h2></div><button aria-label="Fermer" onClick={() => setIsVesselsOpen(false)} type="button"><X aria-hidden="true" size={18} /></button></header><form className="planning-inline-form" onSubmit={addVessel}><label>Nom<input required value={newVessel.name} onChange={(event) => setNewVessel((current) => ({ ...current, name: event.target.value }))} /></label><label>Indicatif<input value={newVessel.acronym} onChange={(event) => setNewVessel((current) => ({ ...current, acronym: event.target.value }))} /></label><button disabled={isSaving} type="submit"><Plus aria-hidden="true" size={16} />Ajouter</button></form><div className="planning-vessel-list">{activeVessels.map((vessel) => <div key={vessel.id}><span><strong>{vessel.name}</strong><small>{vessel.acronym || 'Sans indicatif'}</small></span><button aria-label={`Retirer ${vessel.name}`} onClick={() => void archiveVessel(vessel)} type="button"><Trash2 aria-hidden="true" size={16} /></button></div>)}</div></section></div> : null}
      {vesselSheet ? <FleetVesselSheet key={vesselSheet.id} client={effectiveClient} vesselId={vesselSheet.id} vesselName={vesselSheet.name} onClose={() => setVesselSheet(null)} /> : null}
      {isCrewListOpen ? <div className="planning-dialog-backdrop" role="presentation"><form aria-modal="true" className="planning-dialog planning-crew-list-dialog" onSubmit={handleGenerateCrewList} role="dialog"><header><div><FileSpreadsheet aria-hidden="true" size={20} /><span><small>Document réglementaire</small><h2>Générer une crew list</h2></span></div><button aria-label="Fermer" onClick={() => setIsCrewListOpen(false)} type="button"><X aria-hidden="true" size={18} /></button></header><p className="planning-dialog-intro">La liste reprend les affectations et les profils enregistrés.</p><div className="planning-dialog-grid"><label>Date<input aria-label="Date de la crew list" onChange={(event) => changeCrewListDate(event.target.value)} required type="date" value={crewListForm.date} /></label><label>Navire<select aria-label="Navire de la crew list" onChange={(event) => { const vesselId = event.target.value; const boards = availablePlanningCrewListBoards(overview, Number(vesselId), crewListForm.date); setCrewListForm((current) => ({ ...current, vesselId, watchGroup: boards.length === 1 ? boards[0] : '' })); }} required value={crewListForm.vesselId}><option value="">Choisir</option>{crewListVessels.map((vessel) => <option key={vessel.id} value={vessel.id}>{vesselOptionLabel(vessel)}</option>)}</select></label><label>Bordée<select aria-label="Bordée de la crew list" disabled={!crewListBoards.length} onChange={(event) => setCrewListForm((current) => ({ ...current, watchGroup: event.target.value }))} required={crewListBoards.length > 0} value={crewListForm.watchGroup}><option value="">{crewListBoards.length ? 'Choisir' : 'Aucune bordée à cette date'}</option>{crewListBoards.map((board) => <option key={board}>{board}</option>)}</select></label><label>Format<select aria-label="Format de la crew list" onChange={(event) => setCrewListForm((current) => ({ ...current, format: event.target.value as PlanningCrewListFormat }))} value={crewListForm.format}>
        <option value="xlsx">Excel (.xlsx)</option>
        <option value="pdf">PDF (.pdf)</option>
        <option value="csv">CSV (.csv)</option>
      </select></label></div>{!crewListVessels.length ? <p className="planning-crew-list-warning" role="status">Aucune affectation active pour cette date.</p> : null}<footer><button className="is-secondary" onClick={() => setIsCrewListOpen(false)} type="button">Annuler</button><button disabled={isSaving || !crewListBoards.length || !crewListForm.watchGroup} type="submit">Générer {crewListForm.format.toUpperCase()}</button></footer></form></div> : null}
      {isExportOpen ? <Suspense fallback={<div className="planning-dialog-backdrop"><div className="admin-state" role="status">Chargement des exports…</div></div>}><PlanningExportDialog client={effectiveClient} onClose={() => setIsExportOpen(false)} overview={overview} range={range} /></Suspense> : null}
      {isPersonalPrintOpen && permissions.canRead ? (
        <Suspense fallback={<div className="app-dialog-backdrop"><div className="admin-state" role="status">Chargement de l’impression…</div></div>}>
          <PlanningPersonalPrintDialog
            canExportOtherPeople={permissions.canExport}
            client={effectiveClient}
            currentPersonId={currentPersonId}
            onClose={() => setIsPersonalPrintOpen(false)}
            onExported={() => { setIsPersonalPrintOpen(false); setStatusMessage('PDF du planning généré.'); }}
            overview={planningData}
            previewAbsences={previewMode ? absences : undefined}
          />
        </Suspense>
      ) : null}
      {isSilaeExportOpen && permissions.canExport ? <Suspense fallback={<div className="planning-dialog-backdrop"><div className="admin-state" role="status">Chargement de l’export SILAE…</div></div>}><PlanningSilaeExportDialog client={effectiveClient} onClose={() => setIsSilaeExportOpen(false)} previewOverview={previewMode ? overview : undefined} /></Suspense> : null}
      {isBoardingCertificateOpen ? <Suspense fallback={<div className="planning-dialog-backdrop"><div className="admin-state" role="status">Chargement de l’attestation…</div></div>}><PlanningBoardingCertificateDialog client={effectiveClient} previewMode={previewMode} onClose={() => setIsBoardingCertificateOpen(false)} overview={overview} /></Suspense> : null}
    </section>
  );
}

function planningGridMutationCells(cells: PlanningGridCell[]) {
  return cells.map((cell) => ({
    personId: cell.personId,
    vesselId: cell.vesselId,
    assignmentId: cell.assignmentId,
    workDate: cell.workDate,
    status: cell.status,
    note: cell.note,
    watchGroup: cell.watchGroup,
    functionLabel: cell.functionLabel,
  }));
}

function planningGridConflictMutationCells(cells: PlanningGridCell[]) {
  return planningGridMutationCells(cells).map((cell, index) => {
    const sourceEventId = cells[index].eventId || '';
    const [eventKind, rawEventId] = sourceEventId.split('-');
    const eventId = Number(rawEventId);
    if (!['assignment', 'period', 'day'].includes(eventKind) || !Number.isSafeInteger(eventId) || eventId <= 0) {
      throw new Error("La ligne source du conflit n'est pas identifiable.");
    }
    return { ...cell, eventKind: eventKind as 'assignment' | 'period' | 'day', eventId };
  });
}

function hydratePlanningGridCells(cells: PlanningGridCell[], assignments: ReturnType<typeof mapPlanningAssignmentOverviewRows>): PlanningGridCell[] {
  return cells.map((cell) => {
    const assignment = assignments.find((item) => (
      item.crewPersonId === cell.personId
      && item.vesselId === cell.vesselId
      && item.watchGroup === cell.watchGroup
      && item.startsOn <= cell.workDate
      && item.endsOn >= cell.workDate
    ));
    return assignment ? { ...cell, assignmentId: assignment.id, eventId: `assignment-${assignment.id}` } : cell;
  });
}

function PlanningGridConflictDialog({ form, isSaving, onClose, onResolve }: {
  form: PlanningGridConflictForm;
  isSaving: boolean;
  onClose: () => void;
  onResolve: (event: PlanningCrewEvent) => void;
}) {
  return <div className="planning-dialog-backdrop" role="presentation">
    <section aria-label="Résoudre le conflit d’affectation" aria-modal="true" className="planning-dialog planning-grid-conflict-dialog" role="dialog">
      <header><div><ShieldAlert aria-hidden="true" size={21} /><span><small>{formatPlanningDate(form.cell.workDate)}</small><h2>Conflit d’affectation</h2></span></div><button aria-label="Fermer" onClick={onClose} type="button"><X aria-hidden="true" size={18} /></button></header>
      <p className="planning-dialog-intro"><strong>{form.cell.person}</strong> est affecté sur plusieurs lignes. Choisissez celle à conserver : seules les cases qui se chevauchent seront supprimées des autres lignes.</p>
      <div className="planning-grid-conflict-options">
        {form.events.map((event) => <button disabled={isSaving} key={event.id} onClick={() => onResolve(event)} type="button">
          <span><strong>{event.vessel}</strong><small>{event.board} · {event.functionLabel || 'Fonction non renseignée'}</small></span>
          <em>Garder cette ligne</em>
        </button>)}
      </div>
      <p className="planning-grid-conflict-audit"><ClipboardCheck aria-hidden="true" size={16} /> Une confirmation sera demandée et la décision sera historisée.</p>
      <footer><button className="is-secondary" onClick={onClose} type="button">Annuler</button></footer>
    </section>
  </div>;
}

function PlanningDayStateDialog({ form, isSaving, onChange, onClose, onDelete, onSave }: {
  form: PlanningDayStateForm;
  isSaving: boolean;
  onChange: (value: PlanningDayStateForm | null) => void;
  onClose: () => void;
  onDelete: () => void;
  onSave: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const [isDeleteConfirming, setIsDeleteConfirming] = useState(false);
  const functionOptions = uniqueSorted([...PLANNING_ASSIGNMENT_FUNCTIONS, form.functionLabel, form.event.functionLabel]);
  function changeScope(date: string | null) {
    setIsDeleteConfirming(false);
    onChange({ ...form, date,
      functionLabel: form.functionChanged ? form.functionLabel : planningEventFunctionForScope(form.event, date) });
  }
  const options = [
    ['En Mer', 'En mer', 'sea'],
    ['A Terre', 'À terre', 'shore'],
    ['Extra', 'Extra', 'extra'],
    ['Formation', 'Formation', 'training'],
    ['Vacance', 'Congés', 'vacation'],
    ['Congés Paternité', 'Congés Paternité', 'paternity-leave'],
    ['Repos', 'Repos', 'rest'],
    ['Arrêt Maladie', 'Arrêt Maladie', 'sick-leave'],
    ['Accident du Travail', 'Accident du Travail', 'accident'],
  ] as const;
  return <div className="planning-dialog-backdrop" role="presentation">
    <form aria-label="Statut et commentaire" aria-modal="true" className="planning-dialog planning-day-state-dialog" onSubmit={onSave} role="dialog">
      <header><div><Pencil aria-hidden="true" size={20} /><span><small>{form.date ? formatPlanningDate(form.date) : 'Période complète'}</small><h2>{form.event.person}</h2></span></div><button aria-label="Fermer" onClick={onClose} type="button"><X aria-hidden="true" size={18} /></button></header>
      <p className="planning-dialog-intro">Choisissez le statut, la fonction exercée et, si besoin, un commentaire court.</p>
      <fieldset className="planning-day-scope-options"><legend>Appliquer à</legend><button className={form.date ? 'is-active' : ''} onClick={() => changeScope(form.selectedDate)} type="button">Ce jour</button><button className={form.date ? '' : 'is-active'} onClick={() => changeScope(null)} type="button">Tout le groupe de cases</button></fieldset>
      <fieldset className="planning-day-status-options"><legend>Statut</legend>{options.map(([value, label, tone]) => <label className={`is-${tone}`} key={value}><input checked={form.status === value} name="daily-status" onChange={() => onChange({ ...form, status: value })} type="radio" /><span>{label}</span></label>)}</fieldset>
      <label className="planning-day-comment">Fonction temporaire<select aria-describedby="planning-temporary-function-help" onChange={(event) => onChange({ ...form, functionLabel: event.target.value, functionChanged: true })} value={form.functionLabel}><option value="">Conserver les fonctions de chaque jour</option>{functionOptions.map((label) => <option key={label} value={label}>{label}</option>)}</select></label>
      <small id="planning-temporary-function-help">Appliquée aux dates sélectionnées et aux exports. La fonction RH reste inchangée.</small>
      <label className="planning-day-comment">Commentaire<input autoFocus maxLength={32} onChange={(event) => onChange({ ...form, note: event.target.value })} placeholder="Texte court affiché dans la case" value={form.note} /></label>
      <small>{form.note.length}/32</small>
      {isDeleteConfirming ? <div className="planning-inline-delete-confirm" role="alert"><p>{form.date ? 'Supprimer uniquement cette case ?' : 'Supprimer tout le groupe de cases ?'}</p><span><button className="is-secondary" onClick={() => setIsDeleteConfirming(false)} type="button">Conserver</button><button className="is-danger" disabled={isSaving} onClick={onDelete} type="button"><Trash2 aria-hidden="true" size={15} />Confirmer la suppression</button></span></div> : null}
      <footer className="planning-dialog-footer-split"><span><button className="is-danger" disabled={isSaving} onClick={() => setIsDeleteConfirming(true)} type="button"><Trash2 aria-hidden="true" size={15} />{form.date ? 'Supprimer cette case' : 'Supprimer le groupe'}</button></span><span><button className="is-secondary" onClick={onClose} type="button">Annuler</button><button disabled={isSaving} type="submit">Appliquer{form.date ? ' à ce jour' : ' à la période'}</button></span></footer>
    </form>
  </div>;
}

function PlanningEligiblePeopleDialog({ state, people, referenceMonthLabel, isSaving, pendingId, onAdd, onAddGeneric, onClose, error }: {
  state: PlanningEligiblePeopleDialogState;
  people: (PlanningPerson & { departureDetail: string })[];
  referenceMonthLabel: string;
  isSaving: boolean;
  pendingId: string | null;
  onAdd: (person: PlanningPerson) => void;
  onAddGeneric: (functionLabel: string) => void;
  error: string | null;
  onClose: () => void;
}) {
  const genericFunctions = useMemo(() => {
    const usual = [...PLANNING_ASSIGNMENT_FUNCTIONS];
    const additional = [...new Set(people.map((person) => planningAssignmentFunction(person.functionLabel) || person.functionLabel.trim()))]
      .filter((label) => label && !usual.some((known) => normalizePlanningText(known) === normalizePlanningText(label)))
      .sort(comparePlanningPersonnelFunctions);
    return [...usual, ...additional];
  }, [people]);
  const peopleByFunction = useMemo(() => {
    const groups = new Map<string, typeof people>();
    people.forEach((person) => {
      const functionLabel = person.functionLabel.trim();
      if (!functionLabel) return;
      const functionPeople = groups.get(functionLabel);
      if (functionPeople) functionPeople.push(person);
      else groups.set(functionLabel, [person]);
    });
    return [...groups.entries()]
      .sort(([left], [right]) => comparePlanningPersonnelFunctions(left, right))
      .map(([functionLabel, functionPeople]) => ({
        functionLabel,
        people: functionPeople.sort((left, right) => formatPlanningPerson(left).localeCompare(formatPlanningPerson(right), 'fr')),
      }));
  }, [people]);

  return <div className="planning-dialog-backdrop" role="presentation">
    <section aria-label={`Ajouter un marin à ${state.watchGroup}`} aria-modal="true" className="planning-dialog planning-departed-people-dialog" role="dialog">
      <header><div><UserRoundPlus aria-hidden="true" size={20} /><span><small>{state.vesselName} · {state.watchGroup}</small><h2>Ajouter un marin</h2></span></div><button aria-label="Fermer" onClick={onClose} type="button"><X aria-hidden="true" size={18} /></button></header>
      <p className="planning-dialog-intro">{state.replacing ? <>Remplacer <strong>{state.replacing.functionLabel}</strong> par un marin et lui transférer les dates, statuts et annotations préparés. </> : null}Marins dont la période d’emploi recouvre le mois de référence <strong>{referenceMonthLabel}</strong>. Tous peuvent être ajoutés, même s’ils sont déjà présents dans cette bordée.</p>
      {error ? <p role="alert" className="form-error">{error}</p> : null}
      {!state.replacing ? <section className="planning-departed-people-group planning-generic-category" aria-label="Bordée Générique">
        <header><h3>Bordée Générique</h3><span>Postes à pourvoir</span></header>
        <div>{genericFunctions.map((label) => <article key={label}><strong>{label}</strong><button type="button" disabled={isSaving} aria-label={`Ajouter le poste fictif ${label}`} onClick={() => onAddGeneric(label)}>Ajouter</button></article>)}</div>
      </section> : null}
      {peopleByFunction.length ? <div className="planning-departed-people-groups">{peopleByFunction.map((group, groupIndex) => {
        const densityClass = group.people.length > 12 ? ' is-expanded' : group.people.length > 6 ? ' is-wide' : '';
        const headingId = `planning-people-function-${groupIndex}`;
        return <section aria-labelledby={headingId} className={`planning-departed-people-group${densityClass}`} key={group.functionLabel}>
          <header><h3 id={headingId}>{group.functionLabel}</h3><span>{group.people.length}</span></header>
          <div>{group.people.map((person) => {
            const isPending = pendingId === `departed-person-${person.id}`;
            return <article aria-busy={isPending} key={person.id}>
              <span><strong>{formatPlanningPerson(person)}</strong>{person.departureDetail ? <small>{person.departureDetail}</small> : null}</span>
              <button aria-label={`Ajouter ${formatPlanningPerson(person)}`} disabled={isSaving} onClick={() => onAdd(person)} type="button">{isPending ? 'Ajout…' : 'Ajouter'}</button>
            </article>;
          })}</div>
        </section>;
      })}</div> : <div className="planning-side-empty"><CalendarOff aria-hidden="true" size={24} /><p>Aucun marin éligible avec une fonction RH renseignée.</p></div>}
      <footer><button className="is-secondary" onClick={onClose} type="button">Fermer</button></footer>
    </section>
  </div>;
}

function PlanningUnassignedPeopleList({ people, editable, pendingId, onPointerDown, onPointerMove, onPointerUp, onPointerCancel }: {
  people: PlanningPerson[];
  editable: boolean;
  pendingId: string | null;
  onPointerDown: (event: React.PointerEvent<HTMLElement>, person: PlanningPerson) => void;
  onPointerMove: (event: React.PointerEvent<HTMLElement>) => void;
  onPointerUp: (event: React.PointerEvent<HTMLElement>) => void;
  onPointerCancel: () => void;
}) {
  if (!people.length) return <PlanningEmptySide text="Tous les marins sont affectés sur la période." />;
  return (
    <div className="planning-side-list planning-unassigned-list">
      {people.map((person) => {
        const name = formatPlanningPerson(person);
        const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
        const isPending = pendingId === `person-${person.id}`;
        return (
          <article
            aria-busy={isPending}
            aria-label={`${name}, ${person.functionLabel || person.gradeLabel || 'Marin'}. Glisser pour affecter.`}
            className={`planning-unassigned-card${editable ? ' is-draggable' : ''}${isPending ? ' is-pending' : ''}`}
            draggable={editable && !isPending}
            key={person.id}
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = 'copy';
              event.dataTransfer.setData('application/x-seapilot-planning', JSON.stringify({ type: 'person', id: person.id }));
            }}
          >
            <button
              aria-label={`Faire glisser ${name}`}
              className="planning-person-grip"
              disabled={!editable || isPending}
              onPointerCancel={onPointerCancel}
              onPointerDown={(event) => onPointerDown(event, person)}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              type="button"
            ><GripVertical aria-hidden="true" size={17} /></button>
            <span className="planning-person-avatar" aria-hidden="true">{initials || 'M'}</span>
            <span className="planning-person-copy"><strong>{name}</strong><small>{[person.functionLabel || person.gradeLabel, person.contractType].filter(Boolean).join(' · ') || 'Marin actif'}</small></span>
          </article>
        );
      })}
    </div>
  );
}

function PlanningSideContent({ onTrainingAlert, sideTab, historyLoading, certificateAlerts, hrAlerts, overview, planningControls, unassignedPeople, billableProjects, pendingAbsences, editable, pendingMutationId, onChangeProjectStatus, onOpenPendingAbsence, onOpenHandover, onOpenConflictCenter }: {
  onTrainingAlert: (alert: PlanningTrainingAlert) => void;
  sideTab: SideTab;
  historyLoading: boolean;
  certificateAlerts: ReturnType<typeof buildPlanningCertificateAlerts>;
  hrAlerts: ReturnType<typeof buildPlanningHrAlerts>;
  overview: ReturnType<typeof usePlanningOverview>['overview'];
  planningControls: PlanningControlResult[];
  unassignedPeople: PlanningPerson[];
  billableProjects: PlanningProjectRecord[];
  pendingAbsences: PlanningAbsenceRecord[];
  editable: boolean;
  pendingMutationId: string | null;
  onChangeProjectStatus: (project: PlanningProjectRecord, status: ProjectStatus) => Promise<void>;
  onOpenPendingAbsence: (absence: PlanningAbsenceRecord) => void;
  onOpenHandover: (handover: PlanningHandoverRecord) => void;
  onOpenConflictCenter: () => void;
}) {
  const [billingTab, setBillingTab] = useState<BillingQueueTab>('billable');
  const [expandedBillingProjectId, setExpandedBillingProjectId] = useState<number | null>(null);

  if (sideTab === 'conflicts') {
    return <div className="planning-side-list"><button className="planning-side-conflict-center" onClick={onOpenConflictCenter} type="button"><ShieldAlert aria-hidden="true" size={17} /><span><strong>Centre de conflits P1.2</strong><small>Absences, impacts, remplacements et traitement</small></span></button>{planningControls.length ? planningControls.map((control) => <article className="planning-side-item" key={control.id}><div><strong>{control.title}</strong><span className={`planning-side-badge is-${control.level === 'blocking' ? 'danger' : control.level === 'warning' ? 'warning' : 'muted'}`}>{control.level === 'blocking' ? 'Blocage' : control.level === 'warning' ? 'Avertissement' : 'Information'}</span></div><p>{control.detail}</p>{control.date ? <small>{formatPlanningDate(control.date)}</small> : null}</article>) : <PlanningEmptySide text="Aucun contrôle P0 en attente. Ouvrez le centre pour les contrôles P1.2." />}</div>;
  }
  if (sideTab === 'unassigned') {
    return <div className="planning-side-list">{unassignedPeople.length ? unassignedPeople.map((person) => <article className={`planning-side-item${editable ? ' is-draggable' : ''}`} draggable={editable} key={person.id} onDragStart={(event) => event.dataTransfer.setData('application/x-seapilot-planning', JSON.stringify({ type: 'person', id: person.id }))}><div><strong>{formatPlanningPerson(person)}</strong><span className="planning-side-badge is-muted">{person.functionLabel || person.gradeLabel || 'Marin'}</span></div><p>{[person.gradeLabel, person.contractType].filter(Boolean).join(' · ') || 'Contrat actif'}</p>{editable ? <small>Glisser sur un navire pour affecter</small> : null}</article>) : <PlanningEmptySide text="Tous les marins sont affectés." />}</div>;
  }
  if (sideTab === 'billing') {
    return (
      <div className="planning-billing-queue">
        <div aria-label="Files de facturation" className="planning-billing-tabs" role="tablist">
          <button aria-label={`À facturer, ${billableProjects.length} projet${billableProjects.length > 1 ? 's' : ''}`} aria-selected={billingTab === 'billable'} className={billingTab === 'billable' ? 'is-active' : ''} onClick={() => { setBillingTab('billable'); setExpandedBillingProjectId(null); }} role="tab" type="button">À facturer <span>{billableProjects.length}</span></button>
          <button aria-label={`Demandes en attente, ${pendingAbsences.length} demande${pendingAbsences.length > 1 ? 's' : ''}`} aria-selected={billingTab === 'pending'} className={billingTab === 'pending' ? 'is-active' : ''} onClick={() => { setBillingTab('pending'); setExpandedBillingProjectId(null); }} role="tab" type="button">Demandes en attente <span>{pendingAbsences.length}</span></button>
        </div>
        <div className="planning-side-list">
          {billingTab === 'billable' ? (billableProjects.length ? billableProjects.map((project) => {
            const isExpanded = expandedBillingProjectId === project.id;
            const isPending = pendingMutationId === `project-${project.id}`;
            return (
              <article className={`planning-side-item planning-billing-item${isExpanded ? ' is-expanded' : ''}${isPending ? ' is-pending' : ''}`} key={project.id}>
                <button aria-expanded={isExpanded} className="planning-billing-item-summary" onClick={() => setExpandedBillingProjectId(isExpanded ? null : project.id)} type="button">
                  <span className="planning-billing-item-heading"><strong>{project.title}</strong><em className="planning-side-badge is-danger">À facturer</em></span>
                  <span className="planning-billing-item-meta">
                    <span><CalendarDays aria-hidden="true" size={15} /><span><small>Période</small><b>{project.startsOn ? `${formatPlanningDate(project.startsOn)} – ${formatPlanningDate(project.endsOn)}` : 'Dates à planifier'}</b></span></span>
                    <span><Ship aria-hidden="true" size={15} /><span><small>Navire</small><b>{[project.primaryVesselName, project.secondaryVesselName].filter(Boolean).join(' · ') || 'Navire à définir'}</b></span></span>
                  </span>
                  <span className="planning-billing-item-action">{isExpanded ? 'Masquer le statut' : 'Modifier le statut'}<ChevronDown aria-hidden="true" size={14} /></span>
                </button>
                {isExpanded ? (
                  <label className="planning-billing-status-control">
                    <span>Statut</span>
                    <select aria-label={`Statut de ${project.title}`} disabled={!editable || isPending} onChange={(event) => void onChangeProjectStatus(project, event.target.value as ProjectStatus)} value={project.status}>
                      {PROJECT_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
                    </select>
                  </label>
                ) : null}
              </article>
            );
          }) : <PlanningEmptySide text="Aucun projet à facturer." />) : (pendingAbsences.length ? pendingAbsences.map((absence) => {
            const person = overview.people.find((item) => item.id === absence.personId);
            const personName = person ? formatPlanningPerson(person) : `Marin #${absence.personId}`;
            return (
              <button className="planning-side-item planning-side-button planning-pending-absence-item" key={absence.id} onClick={() => onOpenPendingAbsence(absence)} type="button">
                <div><strong>{personName}</strong><span className="planning-side-badge is-danger">À valider</span></div>
                <p>{planningAbsenceTypeLabel(absence.absenceType)} · {formatPlanningDate(absence.startsOn)} – {formatPlanningDate(absence.endsOn)}</p>
                <small>{absence.reason || 'Aucun motif renseigné'}</small>
              </button>
            );
          }) : <PlanningEmptySide text="Aucune demande d’absence en attente." />)}
        </div>
      </div>
    );
  }
  if (sideTab === 'handovers') {
    return <div className="planning-side-list">{overview.handovers.length ? overview.handovers.map((handover) => {
      const vessel = overview.vessels.find((item) => item.id === handover.vesselId);
      return <button className="planning-side-item planning-side-button" key={handover.id} onClick={() => onOpenHandover(handover)} type="button"><div><strong>{vessel?.name || `Navire #${handover.vesselId}`}</strong><span className="planning-side-badge is-muted">{handover.status}</span></div><p>{formatPlanningDateTime(handover.handoverAt)} · {handover.location}</p><small>{handover.positions.length} poste(s) comparé(s)</small></button>;
    }) : <PlanningEmptySide text="Aucune relève enregistrée." />}</div>;
  }
  if (sideTab === 'history') {
    if (historyLoading && !overview.history.length) return <div className="admin-state" role="status">Chargement de l’historique…</div>;
    return <PlanningHistoryList overview={overview} />;
  }
  if (sideTab === 'certificates' && overview.unavailableSources?.includes('certificats de la flotte')) {
    return <PlanningEmptySide text="Certificats de la flotte indisponibles." />;
  }
  const alerts = sideTab === 'alerts' ? hrAlerts : certificateAlerts;
  return <div className="planning-side-list">{alerts.length ? alerts.map((alert) => {
    const { trainingConflict } = alert;
    const content = <>
      <div><strong>{alert.title}</strong><span className={`planning-side-badge is-${alert.tone}`}>{alert.statusLabel}</span></div>
      <p>{alert.subtitle} · {formatPlanningDate(alert.date)}</p>
      {alert.vesselName ? <p>Navire · {alert.vesselName}</p> : null}
    </>;
    return trainingConflict
      ? <button className="planning-side-item is-training-alert" key={alert.id} type="button" aria-haspopup="dialog"
          onClick={() => onTrainingAlert(trainingConflict)}>{content}</button>
      : <article className="planning-side-item" key={alert.id}>{content}</article>;
  }) : <PlanningEmptySide text={sideTab === 'alerts' ? 'Aucune échéance RH proche.' : 'Aucune alarme certificat.'} />}</div>;
}

function PlanningEmptySide({ text }: { text: string }) {
  return <div className="planning-side-empty"><CalendarDays aria-hidden="true" size={24} /><p>{text}</p></div>;
}

function PlanningEventDialog({ event, form, activeVessels, watchGroupOptions, functionOptions, controls, editable, isSaving, onChange, onClose, onSave, onDelete, onDuplicate }: { event: PlanningCrewEvent; form: EventFormState; activeVessels: PlanningVessel[]; watchGroupOptions: string[]; functionOptions: readonly string[]; controls: PlanningControlResult[]; editable: boolean; isSaving: boolean; onChange: (form: EventFormState) => void; onClose: () => void; onSave: () => void; onDelete: () => void; onDuplicate: () => void }) {
  const [isDeleteConfirming, setIsDeleteConfirming] = useState(false);
  if (!editable) {
    return <div className="planning-dialog-backdrop is-side-panel" role="presentation"><section aria-modal="true" className="planning-dialog is-side-panel is-detail" role="dialog"><header><div><CalendarDays aria-hidden="true" size={20} /><h2>{event.person}</h2></div><button aria-label="Fermer" onClick={onClose} type="button"><X aria-hidden="true" size={18} /></button></header><dl><div><dt>Navire</dt><dd>{event.vessel}</dd></div><div><dt>Bordée</dt><dd>{event.board || 'Non renseignée'}</dd></div><div><dt>Période</dt><dd>{event.startsAt && event.endsAt ? `${formatPlanningDateTime(event.startsAt)} au ${formatPlanningDateTime(event.endsAt)}` : `${formatPlanningDate(event.startsOn)} au ${formatPlanningDate(event.endsOn)}`}</dd></div><div><dt>Statut</dt><dd>{planningStatusDisplayLabel(event.status)}</dd></div><div><dt>Confirmation</dt><dd>{planningConfirmationLabel(event.confirmationStatus)}</dd></div><div><dt>Fonction</dt><dd>{event.functionLabel || 'Équipage'}</dd></div><div><dt>Annotation</dt><dd>{event.comments || 'Aucune annotation'}</dd></div><div><dt>Source</dt><dd>{displayBrandName(event.sourceLabel)}</dd></div></dl><footer><button onClick={onClose} type="button">Fermer</button></footer></section></div>;
  }
  return (
    <div className="planning-dialog-backdrop is-side-panel" role="presentation">
      <form aria-modal="true" className="planning-dialog is-side-panel" onSubmit={(submitEvent) => { submitEvent.preventDefault(); onSave(); }} role="dialog">
        <header><div><Pencil aria-hidden="true" size={20} /><span><small>Formulaire complet</small><h2>Modifier · {event.person}</h2></span></div><button aria-label="Fermer" onClick={onClose} type="button"><X aria-hidden="true" size={18} /></button></header>
        <div className="planning-dialog-grid">
          <label className="is-wide">Navire<select required value={form.vesselId} onChange={(changeEvent) => onChange({ ...form, vesselId: changeEvent.target.value })}>{activeVessels.map((vessel) => <option key={vessel.id} value={vessel.id}>{vesselOptionLabel(vessel)}</option>)}</select></label>
          <label>Début<input required type={event.kind === 'assignment' ? 'datetime-local' : 'date'} value={event.kind === 'assignment' ? form.startsAt : form.startsOn} onChange={(changeEvent) => onChange({ ...form, startsAt: event.kind === 'assignment' ? changeEvent.target.value : form.startsAt, startsOn: changeEvent.target.value.slice(0, 10) })} /></label>
          <label>Fin<input disabled={event.kind === 'day'} required type={event.kind === 'assignment' ? 'datetime-local' : 'date'} value={event.kind === 'assignment' ? form.endsAt : form.endsOn} onChange={(changeEvent) => onChange({ ...form, endsAt: event.kind === 'assignment' ? changeEvent.target.value : form.endsAt, endsOn: changeEvent.target.value.slice(0, 10) })} /></label>
          <label>Statut<select value={form.statusLabel} onChange={(changeEvent) => onChange({ ...form, statusLabel: changeEvent.target.value })}>{PLANNING_STATUSES.map((status) => <option key={status} value={status}>{planningStatusDisplayLabel(status)}</option>)}</select></label>
          {event.kind === 'assignment' ? <label>Confirmation<select value={form.confirmationStatus} onChange={(changeEvent) => onChange({ ...form, confirmationStatus: changeEvent.target.value as PlanningConfirmationStatus })}><option value="provisional">Provisoire</option><option value="confirmed">Confirmée</option><option value="cancelled">Annulée</option></select></label> : null}
          <label>Fonction<select aria-label="Fonction" value={form.functionLabel} onChange={(changeEvent) => onChange({ ...form, functionLabel: changeEvent.target.value })}><option disabled hidden value="">Choisir</option>{functionOptions.map((functionLabel) => <option key={functionLabel} value={functionLabel}>{functionLabel}</option>)}</select></label>
          <label className="is-wide">Bordée / groupe<select value={form.watchGroup} onChange={(changeEvent) => onChange({ ...form, watchGroup: changeEvent.target.value })}>{uniqueSorted([...watchGroupOptions, form.watchGroup]).map((group) => <option key={group}>{group}</option>)}</select></label>
          <label className="is-wide">Annotation<textarea rows={4} value={form.comments} onChange={(changeEvent) => onChange({ ...form, comments: changeEvent.target.value })} /></label>
        </div>
        <p className="planning-dialog-source">Source · {displayBrandName(event.sourceLabel)}</p>
        <PlanningControlSummary results={controls} />
        {isDeleteConfirming ? <div className="planning-inline-delete-confirm" role="alert"><p>{event.kind === 'assignment' ? 'Annuler cette affectation ? Elle restera visible et historisée.' : 'Supprimer définitivement cette donnée importée du planning ?'}</p><span><button className="is-secondary" onClick={() => setIsDeleteConfirming(false)} type="button">Conserver</button><button className="is-danger" disabled={isSaving} onClick={onDelete} type="button"><Trash2 aria-hidden="true" size={15} />Confirmer</button></span></div> : null}
        <footer className="planning-dialog-footer-split"><span><button className="is-danger" disabled={isSaving} onClick={() => setIsDeleteConfirming(true)} type="button"><Trash2 aria-hidden="true" size={16} />{event.kind === 'assignment' ? 'Annuler l’affectation' : 'Supprimer'}</button><button className="is-secondary" disabled={isSaving} onClick={onDuplicate} type="button"><Copy aria-hidden="true" size={15} />Dupliquer</button></span><span><button className="is-secondary" onClick={onClose} type="button">Fermer</button><button disabled={isSaving} type="submit">Enregistrer</button></span></footer>
      </form>
    </div>
  );
}

const PLANNING_HISTORY_ACTION_LABELS: Record<string, string> = {
  create: 'Création',
  update: 'Modification',
  move: 'Déplacement',
  assign: 'Affectation',
  unassign: 'Désaffectation',
  submit: 'Soumission',
  validate: 'Validation',
  publish: 'Publication',
  reopen: 'Réouverture',
  archive: 'Archivage',
  cancel: 'Annulation',
  derogate: 'Exception historique',
  status_change: 'Changement de statut',
  delete: 'Suppression',
};

function planningHistoryScope(history: PlanningHistoryRecord, overview: ReturnType<typeof usePlanningOverview>['overview']): string {
  const vessel = history.vesselId === null ? null : overview.vessels.find((item) => item.id === history.vesselId);
  const dates = history.startsOn
    ? history.endsOn && history.endsOn !== history.startsOn
      ? `${formatPlanningDate(history.startsOn)} — ${formatPlanningDate(history.endsOn)}`
      : formatPlanningDate(history.startsOn)
    : '';
  return [vessel?.name, dates].filter(Boolean).join(' · ');
}

function PlanningHistoryList({ overview }: { overview: ReturnType<typeof usePlanningOverview>['overview'] }) {
  if (!overview.versions.length && !overview.history.length) {
    return <PlanningEmptySide text="Aucune version ou modification historisée." />;
  }
  return (
    <div className="planning-side-list planning-history-list">
      {overview.versions.slice(0, 10).map((version) => (
        <article className="planning-side-item planning-history-version" key={`version-${version.id}`}>
          <div>
            <strong>{`Version diffusée ${version.versionNumber}`}</strong>
            <span className="planning-side-badge is-success">Immuable</span>
          </div>
          <p>{`${version.createdByName || 'Utilisateur autorisé'} · ${formatPlanningDateTime(version.createdAt)}`}</p>
          {version.comment ? <small>{version.comment}</small> : null}
        </article>
      ))}
      {overview.history.slice(0, 80).map((history) => (
        <article className="planning-side-item" key={`history-${history.id}`}>
          <div>
            <strong>{history.summary || PLANNING_HISTORY_ACTION_LABELS[history.action] || history.action}</strong>
            <span className="planning-side-badge is-muted">{PLANNING_HISTORY_ACTION_LABELS[history.action] || history.action}</span>
          </div>
          <p>{`${history.changedByName || 'Système'} · ${formatPlanningDateTime(history.changedAt)}`}</p>
          {planningHistoryScope(history, overview) ? <small>{planningHistoryScope(history, overview)}</small> : null}
        </article>
      ))}
    </div>
  );
}

function PlanningOperationDocuments({ documents, error }: { documents: PlanningOperationDocumentRecord[]; error: string }) {
  if (error) return <p className="planning-operation-documents-error" role="status">{error}</p>;
  if (documents.length === 0) return null;
  return (
    <section className="planning-operation-documents" aria-label="Documents de l’opération">
      <strong>Documents de l’opération</strong>
      <ul>
        {documents.map((document) => (
          <li key={document.id}>
            <a href={document.sharePointWebUrl} rel="noreferrer" target="_blank">
              <FileText aria-hidden="true" size={15} />
              {document.fileName}
              <ExternalLink aria-hidden="true" size={13} />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PlanningProjectDialog({ project, form, activeVessels, documents, documentsError, editable, isQuick, isSaving, onChange, onClose, onSave, onExpand, onDuplicate, onCancel }: { project: PlanningProjectRecord | null; form: ProjectFormState; activeVessels: PlanningVessel[]; documents: PlanningOperationDocumentRecord[]; documentsError: string; editable: boolean; isQuick: boolean; isSaving: boolean; onChange: (form: ProjectFormState) => void; onClose: () => void; onSave: () => void; onExpand: () => void; onDuplicate: () => void; onCancel: () => void }) {
  if (project && !editable) return (
    <AppDialog
      footer={<div className="app-dialog__actions"><button onClick={onClose} type="button">Fermer</button></div>}
      icon={<Ship aria-hidden="true" size={20} />}
      onClose={onClose}
      size="md"
      title={project.title}
      variant="drawer"
    >
      <div className="planning-dialog is-shared-dialog is-detail">
        <dl><div><dt>Type</dt><dd>{form.outOfProject ? 'Hors Projet' : planningFleetEventTypeLabel(project.eventType)}</dd></div><div><dt>Statut</dt><dd>{project.status}</dd></div><div><dt>Période</dt><dd>{formatPlanningDate(project.startsOn)} au {formatPlanningDate(project.endsOn)}</dd></div><div><dt>Navire</dt><dd>{project.primaryVesselName || 'Non renseigné'}</dd></div><div><dt>Responsable</dt><dd>{project.responsibleName || 'Non renseigné'}</dd></div><div><dt>Client</dt><dd>{project.clientName || 'Non renseigné'}</dd></div><div><dt>Description</dt><dd>{project.description || 'Aucune description'}</dd></div></dl>
        <PlanningOperationDocuments documents={documents} error={documentsError} />
      </div>
    </AppDialog>
  );
  return (
    <AppDialog
      eyebrow={form.outOfProject ? 'Hors Projet' : isQuick ? 'Formulaire rapide' : 'Formulaire complet'}
      footer={(
        <div className="planning-dialog-footer-split">
          {project ? <span><button className="is-danger" disabled={isSaving || Boolean(project.cancelledAt)} onClick={onCancel} type="button">{project.cancelledAt ? 'Événement annulé' : 'Annuler l’événement'}</button><button className="is-secondary" disabled={isSaving} onClick={onDuplicate} type="button"><Copy aria-hidden="true" size={15} />Dupliquer</button></span> : isQuick ? <button className="is-secondary" onClick={onExpand} type="button">Formulaire complet</button> : <span />}
          <span><button className="is-secondary" onClick={onClose} type="button">Fermer</button><button disabled={isSaving || (form.outOfProject && !form.title.trim())} type="submit">Enregistrer</button></span>
        </div>
      )}
      icon={<Ship aria-hidden="true" size={20} />}
      isBusy={isSaving}
      onClose={onClose}
      onSubmit={(event) => { event.preventDefault(); onSave(); }}
      size="md"
      title={project ? 'Modifier l’événement' : 'Nouvel événement flotte'}
      variant="drawer"
    >
      <div className="planning-dialog is-shared-dialog">
        <div className="planning-dialog-grid">
          <label className="is-wide">{form.outOfProject ? 'Nom du projet' : 'Titre'}<input maxLength={form.outOfProject ? PLANNING_OUT_OF_PROJECT_NAME_MAX_LENGTH : undefined} required value={form.title} onChange={(event) => onChange({ ...form, title: event.target.value })} /></label>
          <label>Navire<select required value={form.vesselId} onChange={(event) => onChange({ ...form, vesselId: event.target.value })}><option value="">Choisir</option>{activeVessels.map((vessel) => <option key={vessel.id} value={vessel.id}>{vesselOptionLabel(vessel)}</option>)}</select></label>
          {form.outOfProject ? <label>Code projet<input readOnly value={PLANNING_OUT_OF_PROJECT_CODE} /></label> : <label>Type<select value={form.eventType} onChange={(event) => onChange({ ...form, eventType: event.target.value as PlanningFleetEventType })}>{FLEET_EVENT_TYPES.map((type) => <option key={type} value={type}>{planningFleetEventTypeLabel(type)}</option>)}</select></label>}
          <label>Début<input required type="date" value={form.startsOn} onChange={(event) => onChange({ ...form, startsOn: event.target.value, endsOn: isQuick ? event.target.value : form.endsOn })} /></label>
          <label>Statut<select value={form.status} onChange={(event) => onChange({ ...form, status: event.target.value })}>{PROJECT_STATUSES.map((status) => <option key={status}>{status}</option>)}</select></label>
          {!isQuick ? <><label>Fin<input required type="date" value={form.endsOn} onChange={(event) => onChange({ ...form, endsOn: event.target.value })} /></label><label className="is-wide">Client<input value={form.clientName} onChange={(event) => onChange({ ...form, clientName: event.target.value })} /></label><label className="is-wide">Description<textarea rows={4} value={form.description} onChange={(event) => onChange({ ...form, description: event.target.value })} /></label></> : null}
        </div>
        {project ? <PlanningOperationDocuments documents={documents} error={documentsError} /> : null}
      </div>
    </AppDialog>
  );
}
