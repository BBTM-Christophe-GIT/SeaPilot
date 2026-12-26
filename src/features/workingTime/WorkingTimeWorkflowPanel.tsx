import type { SupabaseClient } from '@supabase/supabase-js';
import {
  AlertTriangle,
  BadgeCheck,
  BarChart3,
  Bell,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileChartColumn,
  FileClock,
  FileSignature,
  LayoutList,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  TableProperties,
  Trash2,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppConfirmDialog } from '../../components/AppDialog';
import { compareHrFunctionLabels, normalizeHrFunctionLabel } from '../humanResources/peopleQueries';
import type { RoleKey } from '../permissions/roles';
import { todayPlanningDate } from '../planning/planningDates';
import type { CurrentPersonSummary } from '../profiles/profileQueries';
import type { WorkingTimeInterval } from './workingTimeModel';
import {
  fetchWorkingTimeWorkspace,
  fetchWorkingTimeAssignmentAnalysis,
  fetchWorkingTimeDayContext,
  discardWorkingTimeDraft,
  getOrCreateWorkingTimeRegister,
  saveWorkingTimeInterval,
  saveWorkingTimePhases,
  submitWorkingTimeDay,
  validateWorkingTimeDay,
  validateWorkingTimeDayWithComment,
  voidWorkingTimeInterval,
  workingTimeErrorMessage,
  type WorkingTimeActiveSignature,
  type WorkingTimeDayContext,
  type WorkingTimeDayApproval,
  type WorkingTimeEntryRecommendation,
  type WorkingTimeNonComplianceCause,
  type WorkingTimePhaseInput,
  type WorkingTimeRange,
  type WorkingTimeSignatureSnapshot,
  type WorkingTimeWorkspace,
} from './workingTimeQueries';
import { buildWorkingTimePdf, prepareWorkingTimePdf } from './workingTimePdf';
import {
  workingTimeNonCompliantDates,
  workingTimeRollingImpactDetails,
  workingTimeStatusCalculation,
  workingTimeViolationDetails,
  workingTimeViolationText,
  workingTimeViolationWindowText,
} from './workingTimeCompliance';
import { WorkingTimeEntryBoard, type WorkingTimeRollingWindowMarker } from './WorkingTimeEntryBoard';
import { buildWorkingTimeEntryAnalysis, entryBounds, entryDuration } from './workingTimeEntryAnalysis';
import { WorkingTimeEntryCompliance } from './WorkingTimeEntryCompliance';
import { WorkingTimeDayPlanner } from './WorkingTimeDayPlanner';
import { exampleDayPolicy, planningDayKind, rollingWorkEvidence } from './workingTimeDayPlan';
import './workingTimeEntryAnalysis.css';
import { workingTimeCoverageDayStatuses, workingTimeRangeTouchesDate } from './workingTimeCoverage';
import {
  workingTimeEntryCutoffDate,
  workingTimeEntryDateIsOpen,
  workingTimeEntryIsInGracePeriod,
} from './workingTimeEntryWindow';
import { WorkingTimeMonthlyView } from './WorkingTimeMonthlyView';
import { useWorkingTimeWorkspace } from './useWorkingTimeWorkspace';

interface WorkingTimeWorkflowPanelProps {
  client: SupabaseClient;
  roles: RoleKey[];
  currentPerson: CurrentPersonSummary | null;
  range: WorkingTimeRange;
  focusedPersonId?: number;
  navigationTarget?: { personId: number; date: string } | null;
  previewMode?: boolean;
  refreshToken?: number;
  referenceDate?: string;
  onMonthChange?: (direction: -1 | 0 | 1) => void;
  onNavigateDate?: (date: string) => void;
  onRefresh?: () => Promise<void> | void;
  onOpenImport?: () => void;
  onOpenHse?: () => void;
  onOpenReport?: () => void;
  onOpenWorkRest?: (policyId?: number) => void;
}

type PersonnelFilter = 'active' | 'departed';

function isVisibleForPersonnelFilter(person: { departedOn?: string | null; active?: boolean }, filter: PersonnelFilter, today: string) {
  const departed = person.departedOn?.slice(0, 10) || null;
  const isDeparted = Boolean(departed && departed < today);
  return filter === 'departed' ? isDeparted : !isDeparted && person.active !== false;
}

interface NonComplianceDraft {
  causeCategory: WorkingTimeNonComplianceCause | '';
  operationalContext: string;
}

interface EntryDraft {
  startsAt: string;
  endsAt: string;
  comment: string;
  editingIntervalId: number | null;
  pending: WorkingTimePhaseInput[];
}

interface AssignmentAnalysisScope {
  key: string;
  client: SupabaseClient;
  workspace: WorkingTimeWorkspace;
}

function sameAssignmentAnalysis(left: AssignmentAnalysisScope | undefined, right: AssignmentAnalysisScope | null): boolean {
  return Boolean(left && right && left.key === right.key && left.client === right.client && left.workspace === right.workspace);
}

function emptyEntryDraft(day: string): EntryDraft {
  return { startsAt: `${day}T00:00`, endsAt: `${day}T00:00`, comment: '', editingIntervalId: null, pending: [] };
}

interface SignatureEvidence {
  versionNumber: number;
  storageBucket: string;
  storagePath: string;
  sha256: string;
  signedAt?: string;
  signerRoles?: string[];
}

const EMPTY_NON_COMPLIANCE: NonComplianceDraft = {
  causeCategory: '',
  operationalContext: '',
};

const NON_COMPLIANCE_CAUSES: Array<{ value: WorkingTimeNonComplianceCause; label: string }> = [
  { value: 'unexpected_operation', label: 'Opération imprévue' },
  { value: 'safety_emergency', label: 'Urgence de sécurité' },
  { value: 'weather', label: 'Conditions météorologiques' },
  { value: 'handover', label: 'Relève / passation' },
  { value: 'breakdown_maintenance', label: 'Panne / maintenance' },
  { value: 'understaffing', label: 'Sous-effectif' },
  { value: 'other', label: 'Autre' },
];

function signatureKey(signature: Pick<SignatureEvidence, 'storageBucket' | 'storagePath'>): string {
  return `${signature.storageBucket}/${signature.storagePath}`;
}

function activeSignatureEvidence(signature: WorkingTimeActiveSignature | undefined): SignatureEvidence | undefined {
  return signature ? {
    versionNumber: signature.versionNumber,
    storageBucket: signature.storageBucket,
    storagePath: signature.storagePath,
    sha256: signature.sha256,
  } : undefined;
}

function frozenSignatureEvidence(signature: WorkingTimeSignatureSnapshot | null | undefined): SignatureEvidence | undefined {
  return signature ? {
    versionNumber: signature.versionNumber,
    storageBucket: signature.storageBucket,
    storagePath: signature.storagePath,
    sha256: signature.sha256,
    signedAt: signature.signedAt,
    signerRoles: signature.signerRoles,
  } : undefined;
}

function nonComplianceComplete(value: NonComplianceDraft | undefined): boolean {
  return Boolean(value?.causeCategory && value.operationalContext.trim().length >= 2);
}

const pad = (value: number) => String(value).padStart(2, '0');

function dateTimeLocal(isoValue: string): string {
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function localInputToIso(value: string): string {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) throw new Error('Les heures de début et de fin sont obligatoires.');
  return date.toISOString();
}

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(value));
}

function formatMonthLabel(monthStart: string): string {
  const date = new Date(`${monthStart}T12:00:00`);
  if (Number.isNaN(date.getTime())) return monthStart;
  const label = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(date);
  return label.charAt(0).toLocaleUpperCase('fr-FR') + label.slice(1);
}

function formatPerson(firstName: string, lastName: string): string {
  return `${firstName} ${lastName}`.trim();
}

function compactDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return '—';
  const safe = Math.max(0, Math.round(seconds));
  return `${Math.floor(safe / 3600)} h ${String(Math.floor((safe % 3600) / 60)).padStart(2, '0')}`;
}

function formatSelectedDay(value: string): string {
  const date = new Date(`${value}T12:00:00`);
  const label = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }).format(date);
  return label.charAt(0).toLocaleUpperCase('fr-FR') + label.slice(1);
}

function formatAlarmDay(value: string): string {
  return new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: '2-digit', month: 'long' })
    .format(new Date(`${value}T12:00:00`))
    .replace('.', '');
}

function formatTimeInZone(value: Date, timezoneName: string): { label: string; minute: number } {
  const parts = new Intl.DateTimeFormat('fr-FR', {
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: timezoneName,
  }).formatToParts(value);
  const hour = Number(parts.find((part) => part.type === 'hour')?.value || 0);
  const minute = Number(parts.find((part) => part.type === 'minute')?.value || 0);
  return { label: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`, minute: (hour * 60) + minute };
}

function rollingWindowMarker(details: ReturnType<typeof workingTimeRollingImpactDetails>): WorkingTimeRollingWindowMarker | null {
  const detail = details.find(({ code }) => code !== 'work_7d' && code !== 'rest_7d');
  if (!detail) return null;
  const windowEnd = new Date(detail.calculation.windowEnd);
  const windowStart = new Date(windowEnd.getTime() - (24 * 60 * 60 * 1000));
  const start = formatTimeInZone(windowStart, detail.calculation.timezoneName);
  const end = formatTimeInZone(windowEnd, detail.calculation.timezoneName);
  if (end.minute <= 0) return null;
  return {
    description: `${workingTimeViolationText(detail)} ${workingTimeViolationWindowText(detail)} Alarme rattachée au ${formatAlarmDay(detail.alarmDay)}.`,
    endLabel: end.label,
    endMinute: end.minute,
    startLabel: start.label,
  };
}

export function workingTimeInitialDay(range: WorkingTimeRange, today: string): string {
  return today >= range.start && today <= range.end ? today : range.start;
}

function SignatureCard({ signature, imageUrl, label }: {
  signature: SignatureEvidence | undefined;
  imageUrl: string | undefined;
  label: string;
}) {
  return (
    <div className={`working-time-signature-card ${signature ? 'is-ready' : 'is-missing'}`}>
      <span>{label}</span>
      {imageUrl ? <img alt={`Signature numérisée — ${label}`} src={imageUrl} /> : null}
      {signature ? (
        <>
          <strong><FileSignature aria-hidden="true" size={16} /> Signature de profil v{signature.versionNumber}</strong>
          {signature.signedAt ? <small>Figée le {formatDateTime(signature.signedAt)} · {signature.signerRoles?.join(', ')}</small> : <small>Version active, non encore apposée</small>}
          <code title={signature.sha256}>SHA-256 {signature.sha256.slice(0, 14)}…</code>
        </>
      ) : (
        <strong><AlertTriangle aria-hidden="true" size={16} /> Signature de profil absente</strong>
      )}
    </div>
  );
}

export function WorkingTimeWorkflowPanel({
  client,
  roles,
  currentPerson,
  range,
  focusedPersonId,
  navigationTarget,
  previewMode = false,
  refreshToken = 0,
  referenceDate,
  onMonthChange,
  onNavigateDate,
  onOpenImport,
  onOpenHse,
  onOpenReport,
  onOpenWorkRest,
}: WorkingTimeWorkflowPanelProps) {
  const canBrowseWithoutProfile = roles.some((role) => role === 'admin' || role === 'direction' || role === 'armement');
  const demoRegisters = previewMode && 'workingTimeDemo' in client && client.workingTimeDemo === true;
  const enabled = Boolean((currentPerson || canBrowseWithoutProfile) && range.start && range.end && range.start <= range.end);
  const workspaceScope = `${currentPerson?.id || 0}:${[...roles].sort().join(',')}:${previewMode}`;
  const { workspace, isLoading, errorMessage, reload } = useWorkingTimeWorkspace(client, enabled, range, refreshToken, workspaceScope, focusedPersonId);
  const selectedRangeLoaded = Boolean(workspace && !isLoading && !errorMessage);
  const [catalogPersonId, setSelectedPersonId] = useState<number | null>(currentPerson?.id || null);
  const focused = focusedPersonId !== undefined;
  // A vessel opens a single person's register. Never fall back to the signed-in
  // account or the first accessible record while that register is loading.
  const selectedPersonId = !focused ? catalogPersonId
    : workspace?.readablePeople.some(person => person.personId === focusedPersonId) ? focusedPersonId : null;
  const [registerSearch, setRegisterSearch] = useState('');
  const localToday = useMemo(() => referenceDate || todayPlanningDate(), [referenceDate]);
  const [selectedDay, setSelectedDay] = useState(() => workingTimeInitialDay(range, focused && navigationTarget ? navigationTarget.date : localToday));
  const [entryDrafts, setEntryDrafts] = useState<Record<string, EntryDraft>>({});
  const entryKey = `${selectedPersonId}:${selectedDay}`;
  const [timelineGestureKey, setTimelineGestureKey] = useState<string | null>(null);
  const timelineGestureActive = timelineGestureKey === entryKey;
  const handleTimelineGestureChange = useCallback((active: boolean) => {
    setTimelineGestureKey((current) => active ? entryKey : current === entryKey ? null : current);
  }, [entryKey]);
  const draft = entryDrafts[entryKey] ?? emptyEntryDraft(selectedDay);
  const { startsAt, endsAt, comment: intervalComment, editingIntervalId, pending: pendingPhases } = draft;
  function updateEntryDraft(change: Partial<EntryDraft>) {
    setEntryDrafts((current) => ({ ...current, [entryKey]: { ...(current[entryKey] ?? emptyEntryDraft(selectedDay)), ...change } }));
  }
  const setStartsAt = (value: string) => updateEntryDraft({ startsAt: value });
  const setEndsAt = (value: string) => updateEntryDraft({ endsAt: value });
  const setIntervalComment = (value: string) => updateEntryDraft({ comment: value });
  const setEditingIntervalId = (value: number | null) => updateEntryDraft({ editingIntervalId: value });
  const setPendingPhases = (value: WorkingTimePhaseInput[]) => updateEntryDraft({ pending: value });
  const [voidCandidateId, setVoidCandidateId] = useState<number | null>(null);
  const [dayResponses, setDayResponses] = useState<Record<string, NonComplianceDraft>>({});
  const [signatureUrls, setSignatureUrls] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [personnelFilter, setPersonnelFilter] = useState<PersonnelFilter>('active');
  const [filterOpen, setFilterOpen] = useState(false);
  const [dayContext, setDayContext] = useState<WorkingTimeDayContext | null>(null);
  const [resolvedDayContextKey, setResolvedDayContextKey] = useState('');
  const [isAutoCreatingRegister, setIsAutoCreatingRegister] = useState(false);
  const [autoRegisterAttempt, setAutoRegisterAttempt] = useState('');
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [registerView, setRegisterView] = useState<'daily' | 'monthly'>('daily');
  const [rightPanelTab, setRightPanelTab] = useState<'compliance' | 'approvals'>('compliance');
  const [approvalNavigationTarget, setApprovalNavigationTarget] = useState<{ personId: number; date: string } | null>(null);
  const consumedNavigationTarget = useRef('');

  const currentPersonId = workspace?.currentPersonId || currentPerson?.id || 0;
  const canActAsCaptain = currentPerson?.functionLabel === 'Capitaine' || workspace?.canActAsCaptain === true;
  const isSailorOnlyView = roles.includes('marin')
    && !canActAsCaptain
    && !roles.some((role) => role === 'admin' || role === 'direction' || role === 'armement');
  const visibleRegisters = useMemo(
    () => workspace?.registers.filter((register) => !isSailorOnlyView || register.personId === currentPersonId) || [],
    [currentPersonId, isSailorOnlyView, workspace?.registers],
  );
  const visibleReadablePeople = useMemo(() => {
    const readable = workspace?.readablePeople || [];
    const fallback = visibleRegisters.map((register) => ({
      personId: register.personId,
      firstName: register.personName.split(' ')[0] || register.personName,
      lastName: register.personName.split(' ').slice(1).join(' '),
      functionLabel: register.functionLabel,
      gradeLabel: '',
      departedOn: null,
      active: true,
      isSelf: register.personId === currentPersonId,
    }));
    const people = readable.length ? readable : fallback;
    return people.filter((person) => !isSailorOnlyView || person.personId === currentPersonId);
  }, [currentPersonId, isSailorOnlyView, visibleRegisters, workspace?.readablePeople]);
  const visibleEditablePeople = useMemo(
    () => workspace?.editablePeople.filter((person) => !isSailorOnlyView || person.personId === currentPersonId) || [],
    [currentPersonId, isSailorOnlyView, workspace?.editablePeople],
  );
  const monthlyRegisters = useMemo(() => visibleRegisters.filter((register) => register.periodKind === 'monthly'
    && register.periodStart === range.start
    && register.periodEnd === range.end), [range.end, range.start, visibleRegisters]);
  const monthlyRegisterByPerson = useMemo(
    () => new Map(monthlyRegisters.map((register) => [register.personId, register])),
    [monthlyRegisters],
  );
  const registerIdsWithSavedContent = useMemo(() => new Set([
    ...(workspace?.intervals.map((interval) => interval.registerId) || []),
    ...(workspace?.dayComments.map((comment) => comment.registerId) || []),
    ...(workspace?.dayApprovals.map((approval) => approval.registerId) || []),
    ...(workspace?.validations.map((validation) => validation.registerId) || []),
  ]), [workspace?.dayApprovals, workspace?.dayComments, workspace?.intervals, workspace?.validations]);
  const normalizedSearch = registerSearch.trim().toLocaleLowerCase('fr-FR');
  const catalogPeople = useMemo(() => visibleReadablePeople.filter((person) => (
    isVisibleForPersonnelFilter(person, personnelFilter, localToday)
    && (!normalizedSearch
      || `${person.firstName} ${person.lastName} ${person.functionLabel} ${person.gradeLabel}`.toLocaleLowerCase('fr-FR').includes(normalizedSearch))
  )), [localToday, normalizedSearch, personnelFilter, visibleReadablePeople]);
  const groupedPeople = useMemo(() => Array.from(catalogPeople.reduce<Map<string, typeof catalogPeople>>((groups, person) => {
    const label = normalizeHrFunctionLabel(person.functionLabel) || person.gradeLabel || 'Fonction non renseignée';
    groups.set(label, [...(groups.get(label) || []), person]);
    return groups;
  }, new Map()))
    .map(([label, people]) => ({
      label,
      people: people.sort((left, right) => formatPerson(left.firstName, left.lastName).localeCompare(formatPerson(right.firstName, right.lastName), 'fr')),
    }))
    .sort((left, right) => compareHrFunctionLabels(left.label, right.label)), [catalogPeople]);
  const selectedRegister = selectedPersonId ? monthlyRegisterByPerson.get(selectedPersonId) || null : null;
  const selectedDayContextKey = selectedRegister && selectedDay
    ? `${selectedRegister.id}:${selectedRegister.personId}:${selectedDay}`
    : '';
  const activeDayContext = resolvedDayContextKey === selectedDayContextKey ? dayContext : null;
  const isDayContextLoading = Boolean(selectedDayContextKey && resolvedDayContextKey !== selectedDayContextKey);
  const selectedCatalogPerson = visibleReadablePeople.find((person) => person.personId === selectedPersonId) || null;
  const displayedMonthLabel = formatMonthLabel(range.start);
  const selectedIntervals = useMemo(
    () => workspace?.intervals.filter((interval) => interval.personId === selectedPersonId) || [],
    [selectedPersonId, workspace?.intervals],
  );
  const voidCandidate = selectedIntervals.find((interval) => interval.id === voidCandidateId);
  const selectedDayIntervals = useMemo(
    () => selectedIntervals.filter((interval) => interval.localWorkDate === selectedDay),
    [selectedDay, selectedIntervals],
  );
  const hasSelectedRegisterPeriods = selectedDayIntervals.some((interval) => interval.registerId === selectedRegister?.id);
  const selectedCalculations = useMemo(() => workspace?.calculations.filter((calculation) => calculation.personId === selectedPersonId) || [], [selectedPersonId, workspace?.calculations]);
  const selectedCalculation = useMemo(
    () => workingTimeStatusCalculation(selectedCalculations, selectedIntervals, selectedDay),
    [selectedCalculations, selectedDay, selectedIntervals],
  );
  const selectedViolationDetails = useMemo(
    () => workingTimeViolationDetails(selectedCalculations, selectedIntervals, selectedDay, workspace?.policies || []),
    [selectedCalculations, selectedDay, selectedIntervals, workspace?.policies],
  );
  const selectedRollingImpactDetails = useMemo(
    () => workingTimeRollingImpactDetails(selectedCalculations, selectedIntervals, selectedDay, workspace?.policies || []),
    [selectedCalculations, selectedDay, selectedIntervals, workspace?.policies],
  );
  const selectedRollingWindow = useMemo(
    () => rollingWindowMarker(selectedRollingImpactDetails),
    [selectedRollingImpactDetails],
  );
  const entryPolicy = useMemo(() => {
    const policies = workspace?.policies ?? [];
    const dated = policies.filter((policy) => policy.effectiveFrom !== undefined);
    if (dated.length && isDayContextLoading) return null;
    if (dated.length) return dated.filter((policy) => policy.active !== false
      && policy.effectiveFrom! <= selectedDay && (!policy.effectiveTo || policy.effectiveTo >= selectedDay)
      && (policy.scope === 'company' || policy.vesselId === activeDayContext?.vesselId))
      .sort((left, right) => Number(right.scope === 'vessel') - Number(left.scope === 'vessel')
        || right.effectiveFrom!.localeCompare(left.effectiveFrom!) || right.id - left.id)[0] ?? null;
    return policies.find((policy) => policy.id === (selectedCalculation?.workRestPolicyId || selectedRegister?.workRestPolicyId)) ?? null;
  }, [activeDayContext?.vesselId, isDayContextLoading, selectedCalculation?.workRestPolicyId, selectedDay, selectedRegister?.workRestPolicyId, workspace?.policies]);
  const projectedPhases = useMemo(() => {
    const active = { startsAt, endsAt };
    const valid = Number.isFinite(Date.parse(startsAt)) && Date.parse(endsAt) > Date.parse(startsAt);
    return editingIntervalId ? (valid ? [active] : []) : pendingPhases.length ? pendingPhases : valid ? [active] : [];
  }, [editingIntervalId, endsAt, pendingPhases, startsAt]);
  const monthDrafts = Object.entries(entryDrafts)
    .filter(([key]) => key.startsWith(`${selectedPersonId}:`) && key.slice(key.indexOf(':') + 1) >= range.start && key.slice(key.indexOf(':') + 1) <= range.end)
    .sort(([left], [right]) => left.localeCompare(right));
  const monthPendingPhases = monthDrafts
    .flatMap(([, savedDraft]) => savedDraft.editingIntervalId
      ? Date.parse(savedDraft.endsAt) > Date.parse(savedDraft.startsAt) ? [{ startsAt: savedDraft.startsAt, endsAt: savedDraft.endsAt }] : []
      : savedDraft.pending.length ? savedDraft.pending
        : Date.parse(savedDraft.endsAt) > Date.parse(savedDraft.startsAt) ? [{ startsAt: savedDraft.startsAt, endsAt: savedDraft.endsAt }] : []);
  const monthEditingIntervalIds = monthDrafts
    .flatMap(([, savedDraft]) => savedDraft.editingIntervalId ? [savedDraft.editingIntervalId] : []);
  const [assignmentAnalysisAttempt, setAssignmentAnalysisAttempt] = useState(0);
  const pendingAnalysisKey = JSON.stringify([monthPendingPhases, monthEditingIntervalIds]);
  const assignmentRequest = useMemo(() => {
    if (!workspace || !selectedRangeLoaded || !selectedPersonId) return null;
    const [phases, excludeIntervalIds] = JSON.parse(pendingAnalysisKey) as [WorkingTimePhaseInput[], number[]];
    return { personId: selectedPersonId, periodStart: range.start, periodEnd: range.end,
      timezoneName: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris',
      phases: phases.map((phase) => ({ startsAt: new Date(phase.startsAt).toISOString(), endsAt: new Date(phase.endsAt).toISOString() })),
      excludeIntervalIds, workspace, client,
      key: JSON.stringify([workspaceScope, selectedPersonId, range.start, range.end, pendingAnalysisKey, refreshToken, assignmentAnalysisAttempt]),
    };
  }, [assignmentAnalysisAttempt, client, pendingAnalysisKey, range.end, range.start, refreshToken, selectedPersonId, selectedRangeLoaded, workspace, workspaceScope]);
  const assignmentFlight = useMemo<{ client: SupabaseClient; scope: string; current: {
    request: NonNullable<typeof assignmentRequest>; promise: Promise<WorkingTimeEntryRecommendation>;
  } | null }>(() => ({ client, scope: workspaceScope, current: null }), [client, workspaceScope]);
  const [assignmentAnalysis, setAssignmentAnalysis] = useState<{
    request: NonNullable<typeof assignmentRequest>; result: WorkingTimeEntryRecommendation | null; error: string | null;
  } | null>(null);
  const currentAssignmentAnalysis = sameAssignmentAnalysis(assignmentAnalysis?.request, assignmentRequest) ? assignmentAnalysis : null;
  useEffect(() => {
    if (!assignmentRequest || currentAssignmentAnalysis || timelineGestureActive) return;
    let active = true;
    const { personId, periodStart, periodEnd, timezoneName, phases, excludeIntervalIds } = assignmentRequest;
    const analyze = async () => {
      // Let the active database call finish. Only the latest settled draft
      // survives effect cleanup and gets to issue another request.
      while (active && assignmentFlight.current && !sameAssignmentAnalysis(assignmentFlight.current.request, assignmentRequest)) {
        await assignmentFlight.current.promise.catch(() => undefined);
      }
      if (!active) return;
      const flight = assignmentFlight.current ?? {
        request: assignmentRequest,
        promise: fetchWorkingTimeAssignmentAnalysis(client, {
          personId, periodStart, periodEnd, timezoneName, phases, excludeIntervalIds, vesselId: null, watchGroup: null,
        }),
      };
      assignmentFlight.current = flight;
      try {
        const result = await flight.promise;
        if (active) setAssignmentAnalysis({ request: assignmentRequest, result, error: null });
      } catch (reason) {
        if (active) setAssignmentAnalysis({ request: assignmentRequest, result: null, error: workingTimeErrorMessage(reason) });
      } finally {
        if (assignmentFlight.current === flight) assignmentFlight.current = null;
      }
    };
    const timer = phases.length ? window.setTimeout(() => void analyze(), 600) : null;
    if (timer === null) void analyze();
    return () => { active = false; if (timer !== null) window.clearTimeout(timer); };
  }, [assignmentFlight, assignmentRequest, client, currentAssignmentAnalysis, timelineGestureActive]);
  const assignmentCoverages = currentAssignmentAnalysis?.result?.assignmentCoverage;
  const coverageTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris';
  const coverageByDay = useMemo(() => assignmentCoverages === undefined ? undefined
    : workingTimeCoverageDayStatuses(assignmentCoverages, range.start, range.end, coverageTimezone),
  [assignmentCoverages, coverageTimezone, range.end, range.start]);
  const selectedAssignmentCoverages = assignmentCoverages?.filter((scope) => workingTimeRangeTouchesDate({ startsAt: scope.scopeStartsAt, endsAt: scope.scopeEndsAt }, selectedDay, coverageTimezone));
  const assignmentAnalysisError = currentAssignmentAnalysis?.error;
  const assignmentAnalysisLoading = !currentAssignmentAnalysis;
  const entryAnalysis = useMemo(() => {
    if (!entryPolicy || !selectedRangeLoaded || !selectedDay) return null;
    const observed = [...selectedIntervals, ...projectedPhases];
    const observedStarts = observed.map((phase) => Date.parse(phase.startsAt)).filter(Number.isFinite);
    const observedEnds = observed.map((phase) => Date.parse(phase.endsAt)).filter(Number.isFinite);
    if (!observedStarts.length || !observedEnds.length) return null;
    const coverageStart = new Date(Math.min(...observedStarts));
    const coverageEnd = new Date(Math.max(...observedEnds));
    const previousDrafts = Object.entries(entryDrafts).filter(([key]) => key.startsWith(`${selectedPersonId}:`) && key.slice(key.indexOf(':') + 1) < selectedDay);
    const replacedIds = new Set([editingIntervalId, ...previousDrafts.map(([, savedDraft]) => savedDraft.editingIntervalId)]);
    const previousPhases = previousDrafts.flatMap(([, savedDraft]) => savedDraft.editingIntervalId
      ? Date.parse(savedDraft.endsAt) > Date.parse(savedDraft.startsAt) ? [{ startsAt: savedDraft.startsAt, endsAt: savedDraft.endsAt }] : []
      : savedDraft.pending.length ? savedDraft.pending
        : Date.parse(savedDraft.endsAt) > Date.parse(savedDraft.startsAt) ? [{ startsAt: savedDraft.startsAt, endsAt: savedDraft.endsAt }] : [])
      .map((phase) => ({ ...phase, isPending: true }));
    const analysis = buildWorkingTimeEntryAnalysis({ selectedDate: selectedDay,
      history: [...selectedIntervals.filter((interval) => !replacedIds.has(interval.id)), ...previousPhases], phases: projectedPhases,
      policy: entryPolicy, coverage: { startsAt: coverageStart.toISOString(), endsAt: coverageEnd.toISOString() },
    });
    const scope = assignmentCoverages?.find((candidate) => workingTimeRangeTouchesDate({ startsAt: candidate.scopeStartsAt, endsAt: candidate.scopeEndsAt }, selectedDay, coverageTimezone));
    const startOfDay = new Date(`${selectedDay}T00:00`).getTime();
    const nextDay = new Date(startOfDay); nextDay.setDate(nextDay.getDate() + 1);
    const minute = (instant: number) => instant <= startOfDay ? 0 : instant >= nextDay.getTime() ? 1440
      : new Date(instant).getHours() * 60 + new Date(instant).getMinutes();
    const gaps = scope?.status === 'uncovered' ? scope.uncoveredRanges
      .filter((gap) => workingTimeRangeTouchesDate(gap, selectedDay, coverageTimezone))
      .map((gap) => ({ startMinute: minute(Date.parse(gap.startsAt)), endMinute: minute(Date.parse(gap.endsAt)) })) : [];
    // Only an actual gap in the server's global coverage chain colors the rail.
    return { ...analysis, graph: { ...analysis.graph, excessRanges: gaps, workLimitMarkerMinute: null,
      windowLabel: scope ? `Affectation : ${entryBounds({ startsAt: scope.scopeStartsAt, endsAt: scope.scopeEndsAt })}` : 'Affectation à analyser',
      workTotalLabel: `Travail du jour : ${entryDuration(analysis.projection.dailyWorkHours)}`,
      excessLabel: gaps.length ? 'Couverture interrompue' : null, ruleAlerts: [],
      summaryLabel: 'La compatibilité dépend de la couverture complète de l’affectation.',
      contextNotes: [], analysisStatusLabel: 'Recherche des combinaisons compatibles',
    } };
  }, [assignmentCoverages, coverageTimezone, editingIntervalId, entryDrafts, entryPolicy, projectedPhases, range.end, range.start, selectedDay, selectedPersonId, selectedIntervals, selectedRangeLoaded]);
  const isOwnRegister = selectedRegister?.personId === currentPersonId;
  const hasCaptainRole = canActAsCaptain;
  const hasManagementValidationRole = roles.includes('admin') || roles.includes('armement');
  const hasDirectionRole = roles.includes('direction');
  const canManageApproval = (approval: WorkingTimeDayApproval) => currentPersonId > 0
    && currentPersonId !== approval.personId
    && (hasManagementValidationRole || (hasDirectionRole && approval.approverPersonId === null));
  const selectedDayApproval = useMemo(() => workspace?.dayApprovals.find((approval) => (
    approval.registerId === selectedRegister?.id && approval.localWorkDate === selectedDay
  )) || null, [selectedDay, selectedRegister?.id, workspace?.dayApprovals]);
  const isDraftDay = !selectedDayApproval || selectedDayApproval.status === 'draft';
  const entryWindowOpen = workingTimeEntryDateIsOpen(selectedDay, localToday);
  const entryWindowCutoff = workingTimeEntryCutoffDate(selectedDay);
  const entryWindowGracePeriod = workingTimeEntryIsInGracePeriod(selectedDay, localToday);
  const isAssignedCaptainForSelectedDay = Boolean(
    hasCaptainRole
      && !isOwnRegister
      && activeDayContext?.approverPersonId === currentPersonId,
  );
  const pendingApprovals = useMemo(() => workspace?.dayApprovals
    .filter((approval) => approval.status === 'submitted'
      && (focusedPersonId === undefined || approval.personId === focusedPersonId)
      && ((hasCaptainRole && approval.approverPersonId === currentPersonId)
        || (currentPersonId > 0 && currentPersonId !== approval.personId
          && (hasManagementValidationRole || (hasDirectionRole && approval.approverPersonId === null)))))
    .sort((left, right) => left.localWorkDate.localeCompare(right.localWorkDate)) || [],
  [currentPersonId, focusedPersonId, hasCaptainRole, hasDirectionRole, hasManagementValidationRole, workspace?.dayApprovals]);
  const legacyCanEdit = Boolean(selectedRegister
    && selectedDayApproval?.status !== 'validated'
    && (
      (selectedDayApproval?.status === 'submitted'
        && ((hasCaptainRole && selectedDayApproval.approverPersonId === currentPersonId) || canManageApproval(selectedDayApproval)))
      || (isDraftDay
        && entryWindowOpen
        && (isOwnRegister || hasManagementValidationRole || isAssignedCaptainForSelectedDay)
        && visibleEditablePeople.some((person) => person.personId === selectedRegister.personId))
    ));
  const canEditDay = Boolean(!isLoading && !errorMessage && activeDayContext && selectedRegister
    && (typeof activeDayContext.canEdit === 'boolean' ? activeDayContext.canEdit : legacyCanEdit));
  const canModifyRecordedData = activeDayContext?.canModifyRecordedData === true;
  const hasRecordedDay = activeDayContext?.dayHasRecordedData ?? (selectedDayIntervals.length > 0 || !isDraftDay);
  const canEdit = canEditDay && (canModifyRecordedData || !hasRecordedDay);
  const canEditRecorded = canEdit && canModifyRecordedData;
  const canSubmit = !demoRegisters && canEditDay && isDraftDay && (isOwnRegister || isAssignedCaptainForSelectedDay);
  const isDayLocked = Boolean(selectedRangeLoaded && activeDayContext && !canEditDay);
  const dayKind = planningDayKind(activeDayContext?.statusLabel);
  const rollingEvidence = useMemo(() => selectedRangeLoaded
    ? rollingWorkEvidence(selectedDay, selectedIntervals) : [], [selectedDay, selectedIntervals, selectedRangeLoaded]);
  const plannerBlock = () => {
    if (!selectedRangeLoaded || !selectedRegister || isDayContextLoading || isSaving) return 'Attendez le chargement complet du registre.';
    if (selectedDay !== localToday) return 'Sélectionnez le jour actuel dans le registre pour organiser la journée.';
    if (!isDraftDay || !canEditDay) return 'Cette journée est déjà soumise ou en lecture seule.';
    if (!activeDayContext?.assignmentId || !dayKind) return 'Une affectation confirmée En mer ou À terre est nécessaire.';
    if (monthPendingPhases.length || monthEditingIntervalIds.length) return 'Terminez la saisie en cours. Seules les plages déjà enregistrées sont prises en compte.';
    if (assignmentAnalysisLoading || assignmentAnalysisError || !selectedAssignmentCoverages?.length
      || selectedAssignmentCoverages.some(item => item.status === 'unknown')) return 'La couverture de cette journée reste à vérifier.';
    if (coverageByDay?.[selectedDay] === 'uncovered') return 'Examinez le défaut de couverture du jour avec le capitaine avant de prolonger le service.';
    if (rollingEvidence.some(item => item.limit !== 72)) return 'Un dépassement des limites ordinaires est à examiner dans le volet Conformité.';
    return undefined;
  };

  const nonCompliantDates = useMemo(() => {
    if (!selectedRegister) return [];
    if (coverageByDay) return Object.entries(coverageByDay).filter(([, status]) => status === 'uncovered').map(([day]) => day);
    if (assignmentAnalysisLoading || assignmentAnalysisError) return [];
    return workingTimeNonCompliantDates(selectedCalculations, selectedIntervals)
      .filter((day) => day >= selectedRegister.periodStart && day <= selectedRegister.periodEnd);
  }, [assignmentAnalysisError, assignmentAnalysisLoading, coverageByDay, selectedCalculations, selectedIntervals, selectedRegister]);

  const currentSignature = workspace?.signatures.find((signature) => signature.personId === currentPersonId);
  const subjectSignature = workspace?.signatures.find((signature) => signature.personId === selectedRegister?.personId);
  const selectedValidations = useMemo(
    () => workspace?.validations.filter((validation) => validation.registerId === selectedRegister?.id) || [],
    [selectedRegister?.id, workspace?.validations],
  );
  const sailorSignatureSnapshot = selectedDayApproval?.subjectSignatureSnapshot
    || selectedValidations.find((validation) => validation.eventType === 'sailor_signed')?.signatureSnapshot;
  const validatorSignatureSnapshot = selectedDayApproval?.approverSignatureSnapshot
    || selectedValidations.find((validation) => validation.eventType === 'captain_validated')?.signatureSnapshot;
  const subjectSignatureEvidence = frozenSignatureEvidence(sailorSignatureSnapshot) || activeSignatureEvidence(subjectSignature);
  const validatorSignatureEvidence = frozenSignatureEvidence(validatorSignatureSnapshot)
    || activeSignatureEvidence(currentSignature);
  const savedDayComments = useMemo(() => new Map((workspace?.dayComments || [])
    .filter((comment) => comment.registerId === selectedRegister?.id)
    .map((comment) => [comment.localWorkDate, comment])), [selectedRegister?.id, workspace?.dayComments]);
  const missingCaptainComment = nonCompliantDates.includes(selectedDay) && !nonComplianceComplete(dayResponses[selectedDay]);
  const canValidate = Boolean(
    !isLoading && !errorMessage && activeDayContext && selectedDayApproval?.status === 'submitted'
      && (canManageApproval(selectedDayApproval)
        || (hasCaptainRole && selectedDayApproval.approverPersonId === currentPersonId))
      && currentSignature
      && !missingCaptainComment,
  );
  const actionContext = useMemo(() => ({ client, workspaceScope, start: range.start, end: range.end, selectedPersonId, selectedDay }),
    [client, range.end, range.start, selectedDay, selectedPersonId, workspaceScope]);
  const actionContextRef = useRef<typeof actionContext | null>(actionContext);
  actionContextRef.current = actionContext;
  const actionInFlight = useRef(false);

  useEffect(() => {
    actionContextRef.current = actionContext;
    actionInFlight.current = false;
    setIsSaving(false);
    setActionMessage(null);
    setActionError(null);
    setVoidCandidateId(null); setIsExporting(false);
    return () => { if (actionContextRef.current === actionContext) actionContextRef.current = null; };
  }, [actionContext]);

  useEffect(() => { setEntryDrafts({}); }, [client, workspaceScope]);

  useEffect(() => {
    if (!workspace || focused) return;
    setSelectedPersonId((current) => {
      if (current
        && visibleReadablePeople.some((person) => person.personId === current)
        && (monthlyRegisterByPerson.has(current) || monthlyRegisters.length === 0
          || (navigationTarget?.personId === current
            && consumedNavigationTarget.current === `${navigationTarget.personId}:${navigationTarget.date}`))) return current;
      return (monthlyRegisterByPerson.has(workspace.currentPersonId) ? workspace.currentPersonId : null)
        || monthlyRegisters[0]?.personId
        || visibleReadablePeople.find((person) => person.personId === workspace.currentPersonId)?.personId
        || visibleReadablePeople[0]?.personId
        || null;
    });
  }, [currentPerson?.id, focused, monthlyRegisterByPerson, monthlyRegisters, navigationTarget, visibleEditablePeople, visibleReadablePeople, workspace]);

  useEffect(() => {
    if (focused || !workspace || !catalogPeople.length) return;
    setSelectedPersonId((current) => current && catalogPeople.some((person) => person.personId === current)
      ? current
      : catalogPeople[0].personId);
  }, [catalogPeople, focused, workspace]);

  useEffect(() => {
    const selectedPerson = catalogPeople.find((person) => person.personId === selectedPersonId);
    const selectedGroup = selectedPerson ? normalizeHrFunctionLabel(selectedPerson.functionLabel) || selectedPerson.gradeLabel || 'Fonction non renseignée' : groupedPeople[0]?.label;
    if (!selectedGroup) return;
    setExpandedGroups((current) => current.has(selectedGroup) ? current : new Set([...current, selectedGroup]));
  }, [catalogPeople, groupedPeople, selectedPersonId]);

  useEffect(() => {
    const initialDay = workingTimeInitialDay(range, focused && navigationTarget ? navigationTarget.date : localToday);
    setSelectedDay(initialDay);
  }, [focused, localToday, navigationTarget?.date, range.end, range.start]);

  useEffect(() => {
    if (!navigationTarget || !workspace || isLoading
      || navigationTarget.date < range.start || navigationTarget.date > range.end) return;
    const targetKey = `${navigationTarget.personId}:${navigationTarget.date}`;
    if (consumedNavigationTarget.current === targetKey) return;
    consumedNavigationTarget.current = targetKey;
    const person = visibleReadablePeople.find((candidate) => candidate.personId === navigationTarget.personId);
    if (!person) return;
    setPersonnelFilter(isVisibleForPersonnelFilter(person, 'departed', localToday) ? 'departed' : 'active');
    setRegisterSearch('');
    setSelectedPersonId(person.personId);
    setSelectedDay(navigationTarget.date);
    setRegisterView('daily');
    setRightPanelTab('compliance');
  }, [isLoading, localToday, navigationTarget, range.end, range.start, visibleReadablePeople, workspace]);

  useEffect(() => {
    if (!approvalNavigationTarget
      || approvalNavigationTarget.date < range.start
      || approvalNavigationTarget.date > range.end) return;
    setSelectedPersonId(approvalNavigationTarget.personId);
    setSelectedDay(approvalNavigationTarget.date);
    setRegisterView('daily');
    setRightPanelTab('approvals');
    setApprovalNavigationTarget(null);
  }, [approvalNavigationTarget, range.end, range.start]);

  useEffect(() => {
    setDayResponses(Object.fromEntries(Array.from(savedDayComments, ([date, comment]) => [date, {
      causeCategory: comment.causeCategory || '',
      operationalContext: comment.operationalContext,
    }])));
  }, [savedDayComments]);

  useEffect(() => {
    if (!selectedRegister || !selectedDay) {
      setDayContext(null);
      setResolvedDayContextKey('');
      return;
    }
    let active = true;
    const requestKey = `${selectedRegister.id}:${selectedRegister.personId}:${selectedDay}`;
    void fetchWorkingTimeDayContext(client, {
      personId: selectedRegister.personId,
      localWorkDate: selectedDay,
      registerId: selectedRegister.id,
    }).then((context) => {
      if (!active) return;
      setDayContext(context);
      setResolvedDayContextKey(requestKey);
    }).catch((reason) => {
      if (!active) return;
      setDayContext(null);
      setResolvedDayContextKey(requestKey);
      setActionError(workingTimeErrorMessage(reason));
    });
    return () => { active = false; };
  }, [client, selectedDay, selectedRegister]);

  useEffect(() => {
    if (!workspace || !currentPerson || isAutoCreatingRegister || isLoading) return;
    if (focusedPersonId !== undefined && currentPerson.id !== focusedPersonId) return;
    if (!roles.some((role) => role === 'marin' || role === 'capitaine')) return;
    if (monthlyRegisterByPerson.has(currentPerson.id)) return;
    const attemptKey = `${currentPerson.id}:${range.start}`;
    if (autoRegisterAttempt === attemptKey) return;
    setAutoRegisterAttempt(attemptKey);
    setIsAutoCreatingRegister(true);
    void getOrCreateWorkingTimeRegister(client, {
      personId: currentPerson.id,
      periodKind: 'monthly',
      periodStart: range.start,
    }).then(() => reload()).catch((reason) => {
      setActionError(workingTimeErrorMessage(reason));
    }).finally(() => setIsAutoCreatingRegister(false));
  }, [autoRegisterAttempt, client, currentPerson, focusedPersonId, isAutoCreatingRegister, isLoading, monthlyRegisterByPerson, range.start, reload, roles, workspace]);

  useEffect(() => {
    if (previewMode || !workspace) {
      setSignatureUrls({});
      return;
    }
    const relevant = [
      activeSignatureEvidence(currentSignature),
      activeSignatureEvidence(subjectSignature),
      frozenSignatureEvidence(sailorSignatureSnapshot),
      frozenSignatureEvidence(validatorSignatureSnapshot),
    ].filter((signature): signature is SignatureEvidence => Boolean(signature));
    const unique = Array.from(new Map(relevant.map((signature) => [signatureKey(signature), signature])).values());
    let cancelled = false;
    void Promise.all(unique.map(async (signature) => {
      const { data } = await client.storage.from(signature.storageBucket).createSignedUrl(signature.storagePath, 600);
      return [signatureKey(signature), data?.signedUrl || ''] as const;
    })).then((entries) => {
      if (!cancelled) setSignatureUrls(Object.fromEntries(entries.filter(([, url]) => url)));
    });
    return () => { cancelled = true; };
  }, [client, currentSignature, previewMode, sailorSignatureSnapshot, subjectSignature, validatorSignatureSnapshot, workspace]);

  async function handlePdfDownload() {
    if (!workspace || !selectedRegister) return;
    const targetContext = actionContext;
    setIsExporting(true);
    setActionError(null);
    try {
      const monthStart = `${selectedRegister.periodStart.slice(0, 7)}-01`;
      const monthDate = new Date(`${monthStart}T12:00:00`);
      monthDate.setMonth(monthDate.getMonth() + 1, 0);
      const monthEnd = `${monthDate.getFullYear()}-${String(monthDate.getMonth() + 1).padStart(2, '0')}-${String(monthDate.getDate()).padStart(2, '0')}`;
      const monthlyWorkspace = selectedRegister.periodStart === monthStart && selectedRegister.periodEnd === monthEnd
        ? workspace
        : await fetchWorkingTimeWorkspace(client, { start: monthStart, end: monthEnd });
      const prepared = await prepareWorkingTimePdf(client, monthlyWorkspace, {
        ...selectedRegister,
        periodKind: 'monthly',
        periodStart: monthStart,
        periodEnd: monthEnd,
      });
      const { document, filename } = await buildWorkingTimePdf(prepared);
      if (actionContextRef.current !== targetContext) return;
      document.save(filename);
      setActionMessage('Le registre PDF mensuel a été généré à la demande, sans copie permanente.');
    } catch (error) {
      if (actionContextRef.current === targetContext) setActionError(workingTimeErrorMessage(error));
    } finally {
      if (actionContextRef.current === targetContext) setIsExporting(false);
    }
  }

  async function runAction(action: () => Promise<unknown>, successMessage: string) {
    if (actionInFlight.current) return;
    const targetContext = actionContext;
    actionInFlight.current = true;
    setIsSaving(true);
    setActionError(null);
    setActionMessage(null);
    try {
      await action();
      if (actionContextRef.current !== targetContext) return;
      const refreshed = await reload();
      if (actionContextRef.current !== targetContext) return;
      setActionMessage(refreshed ? successMessage : `${successMessage} L’actualisation est indisponible : rechargez le suivi avant une nouvelle action.`);
    } catch (error) {
      if (actionContextRef.current !== targetContext) return;
      setActionError(workingTimeErrorMessage(error));
      // A lost response may follow a committed mutation. Reconcile through reads,
      // never retry a write automatically or retain an editable stale workspace.
      await reload();
    } finally {
      if (actionContextRef.current === targetContext) { actionInFlight.current = false; setIsSaving(false); }
    }
  }

  function resetIntervalForm() {
    setEditingIntervalId(null);
    setPendingPhases([]);
    setStartsAt(`${selectedDay}T00:00`);
    setEndsAt(`${selectedDay}T00:00`);
    setIntervalComment('');
  }

  async function persistPendingSelection(phases: WorkingTimePhaseInput[]) {
    if (!selectedRegister) return;
    if (!phases.length) return;
    const common = {
      registerId: selectedRegister.id,
      timezoneName: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris',
      vesselId: activeDayContext?.vesselId || null,
      watchGroup: activeDayContext?.watchGroup || null,
      comment: intervalComment.trim() || null,
    };
    if (editingIntervalId) {
      await saveWorkingTimeInterval(client, {
        ...common,
        startsAt: localInputToIso(phases[0].startsAt),
        endsAt: localInputToIso(phases[0].endsAt),
        intervalId: editingIntervalId,
      });
    } else {
      await saveWorkingTimePhases(client, {
        ...common,
        phases: phases.map((phase) => ({
          startsAt: localInputToIso(phase.startsAt),
          endsAt: localInputToIso(phase.endsAt),
        })),
      });
    }
    if (actionContextRef.current === actionContext) resetIntervalForm();
  }

  function editInterval(interval: WorkingTimeInterval) {
    if (!canEditRecorded) return;
    const targetKey = `${selectedPersonId}:${interval.localWorkDate}`;
    setEntryDrafts((current) => ({ ...current, [targetKey]: {
      pending: [], editingIntervalId: interval.id, startsAt: dateTimeLocal(interval.startsAt),
      endsAt: dateTimeLocal(interval.endsAt), comment: interval.comment || '',
    } }));
    setSelectedDay(interval.localWorkDate);
  }

  function removeInterval(interval: WorkingTimeInterval) {
    if (!canEditRecorded) return;
    void runAction(async () => {
      try {
        await voidWorkingTimeInterval(client, interval.id);
        if (actionContextRef.current === actionContext && editingIntervalId === interval.id) resetIntervalForm();
      } finally {
        if (actionContextRef.current === actionContext) setVoidCandidateId(null);
      }
    }, 'Le créneau a été retiré sans effacer son historique.');
  }

  function handleEntryAction(phases: WorkingTimePhaseInput[], intent: 'save-correction' | 'save-draft' | 'submit-day' | 'validate-day') {
    if (!selectedRegister) return;
    if (phases.length && (!canEdit || (editingIntervalId && !canEditRecorded))) return;
    if (intent === 'submit-day' && !canSubmit) return;
    if (intent === 'validate-day' && (!canValidate || phases.length)) return;
    if (!phases.length && (intent === 'save-draft' || intent === 'save-correction')) return;
    const submittedPhases = phases.map((phase) => ({ ...phase }));
    const successMessage = intent === 'save-correction'
      ? 'La correction a été enregistrée.'
      : intent === 'save-draft'
        ? 'Le brouillon a été enregistré sans validation.'
      : intent === 'submit-day'
        ? !activeDayContext?.approverPersonId
          ? 'La journée a été signée et transmise pour approbation à un Administrateur, à la Direction ou à l’Armement.'
          : activeDayContext?.approverPersonId === currentPersonId
          ? 'La journée est signée : elle est validée si elle est conforme, sinon sa justification reste à compléter.'
          : 'La journée a été signée et transmise au capitaine de la bordée.'
        : 'La journée a été validée et clôturée. Les autres jours du mois restent ouverts.';
    void runAction(async () => {
      if (submittedPhases.length) await persistPendingSelection(submittedPhases);
      if (actionContextRef.current !== actionContext) return;
      if (intent === 'submit-day') {
        await submitWorkingTimeDay(client, {
          registerId: selectedRegister.id,
          localWorkDate: selectedDay,
        });
      } else if (intent === 'validate-day') {
        if (!selectedDayApproval) throw new Error('Cette journée n’est pas soumise à approbation.');
        await validateWorkingTimeDay(client, selectedDayApproval.id);
      }
    }, successMessage);
  }

  function openPendingApproval(approval: WorkingTimeDayApproval) {
    setApprovalNavigationTarget({ personId: approval.personId, date: approval.localWorkDate });
    if (approval.localWorkDate < range.start || approval.localWorkDate > range.end) {
      onNavigateDate?.(approval.localWorkDate);
    }
  }

  if (!currentPerson && !canBrowseWithoutProfile) {
    const canManageImports = roles.some((role) => role === 'admin' || role === 'armement');
    return <section className="working-time-workflow"><p className="working-time-message is-warning">Votre compte n’est pas encore associé à une fiche RH. Cette association est nécessaire uniquement pour saisir, signer ou valider vos propres heures.{canManageImports ? ' L’import administrateur reste disponible ci-dessous.' : ''}</p></section>;
  }

  return (
    <section aria-labelledby="working-time-registers-title" className="working-time-workflow">
      {!focused && <nav aria-label="Actions du suivi du temps de travail" className="working-time-command-bar">
        <div className="working-time-command-group">
          <span>Aide à la décision</span>
          <div>
            <WorkingTimeDayPlanner
              key={entryKey}
              date={localToday}
              demo={previewMode}
              demoRegister={demoRegisters && Boolean(selectedRegister && localToday >= range.start && localToday <= range.end)}
              blockedReason={previewMode ? undefined : plannerBlock()}
              intervals={selectedIntervals}
              kind={previewMode ? null : dayKind}
              personName={selectedRegister?.personName ?? 'Registre'}
              policy={previewMode ? exampleDayPolicy : entryPolicy}
            />
            {onOpenHse ? <button onClick={onOpenHse} type="button"><BarChart3 aria-hidden="true" size={21} /><small>Exposition HSE / IMCA</small></button> : null}
            {onOpenWorkRest ? <button onClick={() => onOpenWorkRest()} type="button"><ShieldCheck aria-hidden="true" size={21} /><small>Contrôles travail et repos</small></button> : null}
          </div>
        </div>

        <div className="working-time-command-group">
          <span>Documents</span>
          <div>
            {onOpenImport ? <button onClick={onOpenImport} type="button"><Upload aria-hidden="true" size={21} /><small>Import</small></button> : null}
            <button disabled={!selectedRegister || isExporting} onClick={() => void handlePdfDownload()} type="button"><Download aria-hidden="true" size={21} /><small>{isExporting ? 'Génération…' : 'Export PDF'}</small></button>
            {onOpenReport ? <button onClick={onOpenReport} type="button"><FileChartColumn aria-hidden="true" size={21} /><small>Rapport de conformité</small></button> : null}
          </div>
        </div>
      </nav>}
      {errorMessage ? <p className="working-time-message is-error" role="alert">{errorMessage}</p> : null}
      {errorMessage || actionError ? <button disabled={isLoading || isSaving} onClick={() => void reload()} type="button">Recharger le suivi</button> : null}
      {actionError ? <p className="working-time-message is-error" role="alert">{actionError}</p> : null}
      {actionMessage ? <p className="working-time-message is-success" role="status">{actionMessage}</p> : null}
      {!currentPerson && canBrowseWithoutProfile ? <p className="working-time-message is-warning">Vous pouvez consulter et rechercher tous les registres. Une fiche RH liée à votre compte reste requise pour saisir, signer ou valider des heures.</p> : null}
      {isLoading && !workspace ? <div className="admin-state" role="status">Chargement des registres…</div> : null}

      {workspace ? (
        <>
          {!visibleEditablePeople.length ? <p className="working-time-message is-warning">Aucune fiche RH n’est accessible en saisie pour votre rôle et cette période.</p> : null}

          <div className={focused ? 'working-time-onboard' : 'working-time-workspace-grid'}>
            {!focused && <nav aria-label="Registres accessibles" className="working-time-register-list">
              <div className="working-time-roster-title"><h3>Équipage</h3><button aria-expanded={filterOpen} onClick={() => setFilterOpen((open) => !open)} type="button"><SlidersHorizontal aria-hidden="true" size={16} />Filtrer</button></div>
              <label className="working-time-register-search">
                <span><Search aria-hidden="true" size={16} /><input aria-label="Rechercher un marin" onChange={(event) => setRegisterSearch(event.target.value)} placeholder="Rechercher un marin…" type="search" value={registerSearch} /></span>
              </label>
              {filterOpen ? <fieldset className="working-time-roster-filters">
                <legend>Personnel affiché</legend>
                <label><input checked={personnelFilter === 'active'} name="working-time-personnel-filter" onChange={() => setPersonnelFilter('active')} type="radio" />Personnel en poste</label>
                <label><input checked={personnelFilter === 'departed'} name="working-time-personnel-filter" onChange={() => setPersonnelFilter('departed')} type="radio" />Personnel ancien</label>
              </fieldset> : null}
              {groupedPeople.length ? groupedPeople.map((group) => {
                const expanded = expandedGroups.has(group.label);
                return <section className="working-time-crew-group" key={group.label}>
                  <button aria-expanded={expanded} className="working-time-crew-group-toggle" onClick={() => setExpandedGroups((current) => {
                    const next = new Set(current);
                    if (next.has(group.label)) next.delete(group.label); else next.add(group.label);
                    return next;
                  })} type="button"><ChevronDown aria-hidden="true" size={15} /><span>{group.label}</span><strong>{group.people.length}</strong></button>
                  {expanded ? <div className="working-time-crew-rows">{group.people.map((person) => {
                    const register = monthlyRegisterByPerson.get(person.personId);
                    const personName = formatPerson(person.firstName, person.lastName);
                    const canDiscardEmptyRegister = Boolean(!demoRegisters && register?.status === 'draft'
                      && !registerIdsWithSavedContent.has(register.id));
                    return <div className={`working-time-register-card ${person.personId === selectedPersonId ? 'is-active' : ''}`} key={person.personId}>
                      <button className="working-time-register-select" onClick={() => {
                        setSelectedPersonId(person.personId);
                      }} type="button"><span>{personName}</span><small>{person.functionLabel || person.gradeLabel || 'Personnel maritime'}</small><i className={person.active !== false ? 'is-available' : ''} title={person.active !== false ? 'Disponible' : 'Indisponible'} /></button>
                      {canDiscardEmptyRegister && register ? <button aria-label={`Retirer le brouillon vide de ${personName} du ${register.periodStart} au ${register.periodEnd}`} className="working-time-register-discard" disabled={isSaving} onClick={() => {
                        if (!window.confirm(`Masquer le brouillon vide de ${personName} ? Aucune heure enregistrée ne sera supprimée.`)) return;
                        void runAction(() => discardWorkingTimeDraft(client, register.id), 'Le brouillon vide a été retiré.');
                      }} title="Retirer ce brouillon vide" type="button"><Trash2 aria-hidden="true" size={15} /></button> : null}
                    </div>;
                  })}</div> : null}
                </section>;
              }) : <p>Aucun marin ne correspond à la recherche.</p>}
            </nav>}

            {selectedRegister ? (
              <article className={`working-time-register-detail ${registerView === 'monthly' ? 'is-monthly' : ''}`}>
                <header>
                  <div>
                    <h3>{selectedRegister.personName} <span>· {selectedRegister.functionLabel || 'Personnel maritime'}</span></h3>
                    {demoRegisters ? <small>Démo · Brouillons conservés dans cet onglet jusqu’au rechargement. Signatures désactivées.</small> : null}
                  </div>
                  <div className="working-time-register-header-tools">
                    <div className="working-time-month-navigation" aria-label="Navigation mensuelle">
                      <button aria-label="Mois précédent" onClick={() => onMonthChange?.(-1)} type="button"><ChevronLeft aria-hidden="true" size={17} /></button>
                      <button onClick={() => onMonthChange?.(0)} type="button"><CalendarDays aria-hidden="true" size={16} /><strong className="working-time-month-title">{displayedMonthLabel}</strong></button>
                      <button aria-label="Mois suivant" onClick={() => onMonthChange?.(1)} type="button"><ChevronRight aria-hidden="true" size={17} /></button>
                    </div>
                    <div className="working-time-view-toggle" aria-label="Affichage du registre">
                      <button aria-pressed={registerView === 'daily'} className={registerView === 'daily' ? 'is-active' : ''} onClick={() => setRegisterView('daily')} type="button"><LayoutList aria-hidden="true" size={16} />Jour</button>
                      <button aria-pressed={registerView === 'monthly'} className={registerView === 'monthly' ? 'is-active' : ''} onClick={() => setRegisterView('monthly')} type="button"><TableProperties aria-hidden="true" size={16} />Mois</button>
                    </div>
                  </div>
                </header>

                <div className="working-time-signatures">
                  <div className="working-time-side-tabs" role="tablist" aria-label="Conformité et approbations">
                    <button aria-selected={rightPanelTab === 'compliance'} className={rightPanelTab === 'compliance' ? 'is-active' : ''} onClick={() => setRightPanelTab('compliance')} role="tab" type="button">Conformité</button>
                    <button aria-selected={rightPanelTab === 'approvals'} className={rightPanelTab === 'approvals' ? 'is-active' : ''} onClick={() => setRightPanelTab('approvals')} role="tab" type="button">Approbation{pendingApprovals.length ? <em>{pendingApprovals.length}</em> : null}</button>
                  </div>
                  {rightPanelTab === 'compliance' ? <>
                    <WorkingTimeEntryCompliance policy={entryPolicy}
                      evidence={rollingEvidence}
                      selectedDay={selectedDay} timezone={coverageTimezone}
                      coverages={selectedAssignmentCoverages} error={assignmentAnalysisError}
                      availableSlots={currentAssignmentAnalysis?.result?.availableSlots}
                      loading={assignmentAnalysisLoading}
                      canManagePolicy={roles.includes('admin')}
                      onOpenPolicy={onOpenWorkRest ? () => onOpenWorkRest(entryPolicy?.id) : undefined} />
                    {!coverageByDay && !assignmentAnalysisError && !assignmentAnalysisLoading ? <>
                    <article className="working-time-conformity-item"><FileClock aria-hidden="true" size={20} /><span>Travail sur 7 jours</span><strong>{compactDuration(selectedCalculation?.work7dSeconds)}</strong><small>{selectedCalculation?.workRestPolicyId ? 'Calcul serveur P1.3' : 'Politique requise'}</small></article>
                    <article className="working-time-conformity-item"><CalendarDays aria-hidden="true" size={20} /><span>Repos consécutif actuel</span><strong>{compactDuration(selectedCalculation?.longestRest24hSeconds)}</strong><small>Fenêtre glissante de 24 h</small></article>
                    <article className="working-time-conformity-item"><Bell aria-hidden="true" size={20} /><span>Alertes</span><strong>{nonCompliantDates.includes(selectedDay) ? selectedViolationDetails.length : 0}</strong><small>{nonCompliantDates.includes(selectedDay) && selectedViolationDetails[0] ? workingTimeViolationText(selectedViolationDetails[0]) : 'Aucune alerte détectée'}</small></article>
                    </> : null}
                    <SignatureCard imageUrl={subjectSignatureEvidence ? signatureUrls[signatureKey(subjectSignatureEvidence)] : undefined} label="Titulaire du registre" signature={subjectSignatureEvidence} />
                    {validatorSignatureEvidence ? (
                    <SignatureCard
                      imageUrl={signatureUrls[signatureKey(validatorSignatureEvidence)]}
                      label={validatorSignatureSnapshot ? 'Validation figée' : 'Validateur connecté'}
                      signature={validatorSignatureEvidence}
                    />
                    ) : null}
                  </> : <div className="working-time-approval-list" role="tabpanel">
                    {pendingApprovals.length ? pendingApprovals.map((approval) => {
                      const person = workspace.readablePeople.find((candidate) => candidate.personId === approval.personId);
                      const vessel = workspace.vessels.find((candidate) => candidate.id === approval.vesselId);
                      return <button key={approval.id} onClick={() => openPendingApproval(approval)} type="button">
                        <span><strong>{person ? formatPerson(person.firstName, person.lastName) : `Marin ${approval.personId}`}</strong><small>{approval.localWorkDate}</small></span>
                        <small>{vessel?.name || 'Sans navire'}{approval.watchGroup ? ` · ${approval.watchGroup}` : ''}</small>
                      </button>;
                    }) : <p>Aucune journée en attente d’approbation.</p>}
                  </div>}
                </div>

                <section className="working-time-intervals" aria-label="Créneaux de travail">
                  {registerView === 'daily' ? <>
                    <div className="working-time-subheading"><div><h4>{formatSelectedDay(selectedDay)}</h4><span>Journée de travail</span></div><span>{selectedDayIntervals.length} période{selectedDayIntervals.length > 1 ? 's' : ''} enregistrée{selectedDayIntervals.length > 1 ? 's' : ''}</span></div>
                    {isDraftDay && entryWindowGracePeriod ? <p className="working-time-message is-success">Le registre {displayedMonthLabel} reste ouvert à la saisie jusqu’au {formatSelectedDay(entryWindowCutoff).toLocaleLowerCase('fr-FR')} inclus.</p> : null}
                    {isDraftDay && !entryWindowOpen && isDayLocked ? <p className="working-time-message is-warning">Le registre {displayedMonthLabel} est clôturé pour la saisie. Il était modifiable jusqu’au {formatSelectedDay(entryWindowCutoff).toLocaleLowerCase('fr-FR')} inclus.</p> : null}
                    <WorkingTimeEntryBoard
                    allowPhaseResize
                    preserveDayDrafts
                    externalAnalysis={{ result: currentAssignmentAnalysis?.result ?? null, loading: assignmentAnalysisLoading,
                      error: assignmentAnalysisError ?? null, retry: () => setAssignmentAnalysisAttempt((attempt) => attempt + 1) }}
                    previewGraph={entryAnalysis?.graph}
                    approverName={activeDayContext?.captainCandidates.find((candidate) => candidate.personId === activeDayContext.approverPersonId)?.name || null}
                    canEdit={canEdit}
                    canEditRecorded={canEditRecorded}
                    readOnlyReason={canEditDay && hasRecordedDay && !canModifyRecordedData ? 'Les heures déjà saisies sont en lecture seule pour votre compte.' : undefined}
                    client={client}
                    comment={intervalComment}
                    editingIntervalId={editingIntervalId}
                    endsAt={endsAt}
                    intervals={selectedIntervals}
                    isSaving={isSaving}
                    minimumRestHours={entryPolicy?.minConsecutiveRestHours}
                    hasRecordedPeriods={hasSelectedRegisterPeriods}
                    onCancelEdit={resetIntervalForm}
                    onCommentChange={setIntervalComment}
                    onEndsAtChange={setEndsAt}
                    onEditInterval={editInterval}
                    onPendingPhasesChange={setPendingPhases}
                    onRequestVoid={(interval) => setVoidCandidateId(interval.id)}
                    onSelectedDayChange={setSelectedDay}
                    onStartsAtChange={setStartsAt}
                    onTimelineGestureChange={handleTimelineGestureChange}
                    onSubmit={handleEntryAction}
                    periodEnd={selectedRegister.periodEnd}
                    periodStart={selectedRegister.periodStart}
                    personId={selectedRegister.personId}
                    pendingPhases={pendingPhases}
                    planningVesselId={activeDayContext?.vesselId || null}
                    planningWatchGroup={activeDayContext?.watchGroup || null}
                    planningContextLoading={isDayContextLoading}
                    nonCompliantDates={nonCompliantDates}
                    rollingWindow={coverageByDay || assignmentAnalysisLoading || assignmentAnalysisError ? null : selectedRollingWindow}
                    startsAt={startsAt}
                    selectedDay={selectedDay}
                    showSaveDraft={canEdit && (isDraftDay || canModifyRecordedData)}
                    showSubmitToCaptain={canSubmit}
                    showValidate={!demoRegisters && selectedDayApproval?.status === 'submitted'
                      && !nonCompliantDates.includes(selectedDay)
                      && ((hasCaptainRole && selectedDayApproval.approverPersonId === currentPersonId) || canManageApproval(selectedDayApproval))}
                    submitDisabled={!currentSignature
                      || (isAssignedCaptainForSelectedDay && !subjectSignature)}
                    validateDisabled={!canValidate}
                    />
                    {!selectedIntervals.some((interval) => interval.localWorkDate >= range.start && interval.localWorkDate <= range.end) ? <p className="working-time-empty">Aucune heure saisie.</p> : null}

                    {voidCandidate && canEditRecorded ? (
                    <AppConfirmDialog
                      confirmLabel="Retirer"
                      description={`Le créneau du ${entryBounds(voidCandidate)} sera retiré du registre. Son historique restera consultable.`}
                      isBusy={isSaving}
                      onCancel={() => setVoidCandidateId(null)}
                      onConfirm={() => removeInterval(voidCandidate)}
                      title="Retirer le créneau"
                      tone="danger"
                    />
                    ) : null}
                  </> : <WorkingTimeMonthlyView
                    pendingPhases={monthPendingPhases}
                    editingIntervalIds={monthEditingIntervalIds}
                    coverageByDay={coverageByDay ?? (assignmentAnalysisLoading || assignmentAnalysisError ? workingTimeCoverageDayStatuses([], range.start, range.end, coverageTimezone) : undefined)}
                    calculations={selectedCalculations}
                    intervals={selectedIntervals}
                    nonCompliantDates={nonCompliantDates}
                    onSelectDay={(day) => { setSelectedDay(day); setRegisterView('daily'); }}
                    periodEnd={selectedRegister.periodEnd}
                    periodStart={selectedRegister.periodStart}
                    policies={workspace.policies}
                    vessels={workspace.vessels}
                  />}

                </section>

                {nonCompliantDates.length ? (
                  <section className="working-time-non-compliance" aria-label="Journées non conformes">
                    <div className="working-time-subheading"><h4><AlertTriangle aria-hidden="true" size={17} />Journées non conformes</h4><span>{nonCompliantDates.length}</span></div>
                    <p>Renseignez la catégorie de cause et le contexte opérationnel pour documenter l’écart avant validation.</p>
                    {nonCompliantDates.map((date) => {
                      const response = dayResponses[date] || EMPTY_NON_COMPLIANCE;
                      const violationDetails = coverageByDay ? [] : workingTimeViolationDetails(selectedCalculations, selectedIntervals, date, workspace.policies);
                      const dateApproval = workspace.dayApprovals.find((approval) => approval.registerId === selectedRegister.id && approval.localWorkDate === date);
                      const canRespond = Boolean(dateApproval?.status === 'submitted'
                        && (canManageApproval(dateApproval)
                          || (hasCaptainRole && dateApproval.approverPersonId === currentPersonId)));
                      const savedResponse = savedDayComments.get(date);
                      const canEditResponse = canRespond
                        && (!savedResponse || (date === selectedDay && canModifyRecordedData));
                      const changedResponse = !savedResponse || response.causeCategory !== savedResponse.causeCategory
                        || response.operationalContext.trim() !== savedResponse.operationalContext;
                      const disabled = !canEditResponse || isSaving;
                      const update = (field: keyof NonComplianceDraft, value: string) => setDayResponses((current) => ({
                        ...current,
                        [date]: { ...(current[date] || EMPTY_NON_COMPLIANCE), [field]: value },
                      }));
                      return (
                        <div className="working-time-non-compliance-card" key={date}>
                          <header><strong>{date}</strong><span>NON CONFORME</span></header>
                          <div className="working-time-non-compliance-reasons">
                            {coverageByDay ? assignmentCoverages?.flatMap((scope) => scope.uncoveredRanges)
                              .filter((gap) => workingTimeRangeTouchesDate(gap, date, coverageTimezone)).map((gap) => <p key={`${gap.startsAt}:${gap.endsAt}`}>
                                <strong>Couverture interrompue</strong><span>{formatDateTime(gap.startsAt)} → {formatDateTime(gap.endsAt)}</span>
                              </p>) : violationDetails.map((violation) => <p key={violation.code}>
                              <strong>{workingTimeViolationText(violation)}</strong>
                              <span>{workingTimeViolationWindowText(violation)}</span>
                              {violation.policyName ? <small>Politique appliquée : {violation.policyName}</small> : null}
                            </p>)}
                          </div>
                          <div className="working-time-non-compliance-fields">
                            <label>Catégorie de cause
                              <select disabled={disabled} onChange={(event) => update('causeCategory', event.target.value)} required value={response.causeCategory}>
                                <option value="">Sélectionner…</option>
                                {NON_COMPLIANCE_CAUSES.map((cause) => <option key={cause.value} value={cause.value}>{cause.label}</option>)}
                              </select>
                            </label>
                            <label>
                              <span>Contexte opérationnel<em> - Obligatoire</em></span>
                              <textarea disabled={disabled} maxLength={4000} onChange={(event) => update('operationalContext', event.target.value)} required value={response.operationalContext} />
                            </label>
                          </div>
                          {canRespond && dateApproval ? <button disabled={isSaving || !currentSignature || !nonComplianceComplete(response)} onClick={() => void runAction(
                            () => changedResponse
                              ? validateWorkingTimeDayWithComment(client, dateApproval.id, {
                                  causeCategory: response.causeCategory as WorkingTimeNonComplianceCause,
                                  operationalContext: response.operationalContext,
                                })
                              : validateWorkingTimeDay(client, dateApproval.id),
                            `La saisie des heures et la justification du ${date} sont validées.`,
                          )} type="button">Valider la saisie des heures et la justification</button> : null}
                        </div>
                      );
                    })}
                  </section>
                ) : null}

                {missingCaptainComment && selectedDayApproval?.status === 'submitted' ? <p className="working-time-message is-error">Justification de non-conformité incomplète pour le {selectedDay}.</p> : null}
                {!currentSignature && isOwnRegister && isDraftDay ? <p className="working-time-message is-error">Ajoutez d’abord votre signature numérisée dans votre profil utilisateur pour valider cette journée.</p> : null}
                {!subjectSignature && isAssignedCaptainForSelectedDay && isDraftDay ? <p className="working-time-message is-error">Le titulaire doit disposer d’une signature de profil active avant que le capitaine puisse valider sa journée.</p> : null}
                {!currentSignature && isAssignedCaptainForSelectedDay && isDraftDay ? <p className="working-time-message is-error">Ajoutez d’abord votre signature numérisée dans votre profil utilisateur pour valider cette journée.</p> : null}
                {!currentSignature && selectedDayApproval?.status === 'submitted' && (hasCaptainRole || canManageApproval(selectedDayApproval)) ? <p className="working-time-message is-error">Ajoutez d’abord votre signature numérisée dans votre profil utilisateur.</p> : null}
                {selectedDayApproval?.status === 'validated' && isDayLocked ? <p className="working-time-validated-note"><BadgeCheck aria-hidden="true" size={18} />Journée validée et clôturée — les autres jours du mois restent ouverts.</p> : null}
              </article>
            ) : (
              <div className="working-time-register-detail working-time-empty">
                <div>
                  <h3>{selectedCatalogPerson ? formatPerson(selectedCatalogPerson.firstName, selectedCatalogPerson.lastName) : focused ? 'Registre indisponible' : 'Aucun marin sélectionné'}</h3>
                  <p>{!selectedCatalogPerson ? (focused ? 'Ce registre est inaccessible pour cette période.' : 'Sélectionnez un marin dans le catalogue.')
                    : isLoading || (isAutoCreatingRegister && selectedPersonId === currentPerson?.id)
                      ? `Préparation du registre de ${displayedMonthLabel}…`
                      : `Aucun registre disponible pour ${displayedMonthLabel}.`}</p>
                  {selectedCatalogPerson && !isLoading && !isAutoCreatingRegister ? (
                    <button className="sp-button sp-button--secondary" type="button" onClick={() => void reload()}>Actualiser le registre</button>
                  ) : null}
                </div>
              </div>
            )}
          </div>
        </>
      ) : null}
    </section>
  );
}
