import { Fragment, cloneElement, isValidElement, useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useOutletContext } from 'react-router-dom';
import { AlertTriangle, Anchor, ArrowLeft, CheckCircle2, ChevronRight, ClipboardCheck, Compass, Eye, FileDown, FileText, Fuel, Map, Pencil, Plus, Printer, Save, Search, Trash2 } from 'lucide-react';
import { AppDialog } from '../../components/AppDialog';
import { ModuleRibbon, ModuleRibbonCommand, ModuleRibbonGroup } from '../../components/ModuleRibbon';
import type { AppShellOutletContext } from '../shell/AppShell';
import { DIVING_MEDICAL_KIT, SEA_OPERATION_CHECKS, SEA_OPERATION_SECTIONS, SEA_OPERATION_SUPPLY_ITEMS, emptySeaOperation, newSeaOperation, createTransitSeaOperation, seaOperationContextDate, getSeaOperationAssessment, isSeaOperationPayload, validateSeaOperation, seaOperationToday, type SeaOperationPayload, type SeaOperationAnswer as Answer } from './seaOperationModel';
import { fetchSeaOperationData, fetchSeaOperationDetail, fetchSeaOperationCaptainSignature, fetchSeaOperationVesselContext, fetchSeaOperationVesselCaptainSignature, fetchSeaOperationWeatherObservations, loadSeaOperationSignature, saveSeaOperation, signSeaOperation, reviseSeaOperation, deleteSeaOperation, type SeaOperationData, type SeaOperationRecord, type SeaOperationPlanningChoice, type SeaOperationVesselContext, type SeaOperationProjectPorts } from './seaOperationQueries';
import { fetchSeaOperationPlanningWindow, seaOperationPlanningChoiceKey, seaOperationPlanningChoiceLabel, type SeaOperationPlanningWindow } from './seaOperationPlanningWindow';
import './seaOperations.css';
import { SeaOperationPrint } from './SeaOperationPrint';
import { SeaOperationPreview } from './SeaOperationDocumentPreview';
import { exportSeaOperationPdf } from './seaOperationPdf';
import { SeaOperationProjectDocuments } from './SeaOperationProjectDocuments';
import { SeaOperationRadioPanel } from './SeaOperationRadioPanel';
import { SeaOperationWeatherPanel } from './SeaOperationWeatherPanel';
import { SeaOperationHydroSources } from './SeaOperationHydroSources';
import { SeaOperationPortWaterLevels } from './SeaOperationPortWaterLevels';
import { cleanPortWaterLevels, retainPortWaterLevel, type PortWaterLevelRole, type PortWaterLevelSnapshot } from './seaOperationPortWaterLevel';
import { SeaOperationChartsPanel } from './SeaOperationChartsPanel';
import { captureSeaOperationRadios, captureSeaOperationUkcThresholds, defaultSeaOperationUkcModes, effectiveSeaOperationUkc, invalidateSeaOperationUkc, retainSeaOperationUkc, retainSeaOperationWeather, seaOperationUkcReference, seaOperationWeatherReference,
  updateSeaOperationWaypoint, waypointUkcSnapshot, waypointWeatherSnapshot } from './seaOperationWaypointSnapshots';
import type { SeaOperationUkcCaptureContext, SeaOperationWeatherCaptureContext } from './seaOperationWaypointSnapshots';
import { SEA_WEATHER_BATCH_MAX, seaOperationEtaUtc, type SeaOperationWaypointWeather } from './seaOperationWeatherModel';
import { seaOperationRouteSchedule } from './seaOperationRouteSchedule';
import { SeaOperationSignatureReview, type SignatureReview } from './SeaOperationSignatureReview';
import type { SupabaseClient } from '@supabase/supabase-js';
import { passagePlanCellData } from './seaOperationPassagePlan';
import { cloneVesselWeatherMatrix, type VesselWeatherMatrix } from '../fleet/vesselWeatherMatrix';
import { SeaOperationWeatherCard } from './SeaOperationWeatherCard';
import { SeaOperationRecordedWeather } from './SeaOperationRecordedWeather';
import { SeaOperationRouteMap } from './SeaOperationRouteMap';
import { SeaOperationWaypointMapEditor } from './SeaOperationWaypointMapEditor';
import { SeaOperationRegisterPane } from './SeaOperationRegisterPane';
import { SeaOperationRegisterTree } from './SeaOperationRegisterTree';
import { orderedFleetFuelLevels, SeaOperationFleetFuel, useSeaOperationFleetFuel } from './SeaOperationFleetFuel';
import type { FleetFuelTank, SeaOperationFleetFuelLevel } from './seaOperationFleetFuelQuery';
import { SeaOperationFuelTanksDialog } from './SeaOperationFuelTanksDialog';
import { SeaOperationTankStabilityDialog } from './SeaOperationTankStabilityDialog';
import { fetchSeaOperationRegisterConsumption, type SeaOperationRegisterConsumption } from './seaOperationRegisterConsumptionQuery';
import { fetchSeaOperationProjectDocuments } from './seaOperationDocumentQueries';
import type { SeaOperationPdfSection } from './seaOperationPdfSections';
import { SeaOperationConsumptionDialog } from './SeaOperationConsumptionPanel';
import type { SeaOperationConsumption } from './seaOperationConsumption';
import { fetchSeaOperationConsumptionExport, fetchSeaOperationConsumptionHistory } from './seaOperationConsumptionExportQuery';
import { hasSeaOperationConsumption, useSeaOperationConsumptionContext } from './useSeaOperationConsumption';
import { renderSeaOperationVoyageFuelDetails } from './SeaOperationVoyageFuelMetrics';
import { SeaOperationEtaPicker } from './SeaOperationEtaPicker';
import { captureSeaOperationValidationWeather } from './seaOperationValidationWeather';
import type { SeaPosition } from './seaOperationNavigation';
import { initialSeaOperationWeatherStatus, weatherRequestKey, type WeatherRequestStatus } from './seaOperationWeatherStatus';
import { isVesselDraftMeters } from './seaOperationUkc';
import { SeaOperationCoordinateInput } from './SeaOperationCoordinateInput';
import type { SeaOperationCopernicusEstimate } from './seaOperationCopernicusModel';
import { SeaOperationUkcField } from './SeaOperationUkcField';
import { SeaOperationUkcPanel } from './SeaOperationUkcPanel';
import { captureSeaOperationValidationUkc, ukcRequestKey, type SeaOperationUkcRequestStatus } from './seaOperationValidationUkc';
import { initialSeaOperationDepartureEta, seaOperationNavigationSpeedOverride, seaOperationRouteNeedsNavigationSpeed, updateSeaOperationDepartureEta, updateSeaOperationRouteEtas } from './seaOperationRouteEta';
import { seaOperationRouteArrivalEta } from './seaOperationVoyageSummary';
import { captureSeaOperationWaypointDescriptions, seaOperationWaypointDescription } from './seaOperationWaypointDescription';
import { copyProjectLocationToSeaOperation, seaOperationPointPresentation } from './seaOperationProjectLocation';
import { ProjectLocationOverlayFields } from '../projects/ProjectLocationOverlayFields';
import type { ProjectLocationOverlay } from '../projects/projectLocation';
import { compareFleetAssets } from '../fleet/fleetDisplay';
import { formatClientContactLines } from '../../lib/clientContact';
import { ProjectPortCombobox } from '../projects/ProjectPortCombobox';
import { SeaOperationWaypointImportPanel } from './SeaOperationWaypointImportPanel';
import { appendSeaOperationImportedWaypoints, appendSeaOperationImportedLocation, type SeaOperationImportedWaypoint, type SeaOperationWaypointImportTarget } from './seaOperationWaypointImport';

const STEPS = ['Armement', 'Contrôles avant appareillage', 'Passage Plan', 'Décision du Capitaine'];
const STEP_DETAILS = ['Mission, client et voyage', 'Préparation et sécurité du navire', 'Cartes et points de route', 'GO / NO GO et signature'];
const STEP_ICONS = [FileText, ClipboardCheck, Compass, Anchor];
const formatDate = (value: string | null) => value ? new Date(value).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : 'Non renseignée';
const planningDateLabel = (value: string) => value.split('-').reverse().join('/');
const errorMessage = (error: unknown) => error instanceof Error ? error.message : typeof error === 'object' && error && 'message' in error ? String(error.message) : 'Une erreur est survenue. Réessayez.';
const recoveryKey = (data: SeaOperationData) => `seapilot:sea-operation-draft:v1:${data.companyId}:${data.actorId}`;
interface DraftRecovery { draft: SeaOperationPayload; recordId: string | null; version: number | null; step: number; projectPorts?: SeaOperationProjectPorts | null; projectIsTowage?: boolean }
interface RecordAction { kind: 'revise' | 'delete'; record: SeaOperationRecord; client: SupabaseClient; account: string }
interface ConsumptionAction { record: SeaOperationRecord; client: SupabaseClient; accessKey: string }
interface ProjectPortsContext { client: SupabaseClient; account: string; ports: SeaOperationProjectPorts; projectIsTowage?: boolean }
function planningProjectPortsContext(choice: SeaOperationPlanningChoice | undefined, client: SupabaseClient, data: SeaOperationData | null): ProjectPortsContext | null {
  if (!choice?.projectId || !data) return null;
  return { client, account: recoveryKey(data), projectIsTowage: choice.projectIsTowage,
    ports: { projectId: choice.projectId, departurePort: choice.vessel.departurePort, arrivalPort: choice.vessel.arrivalPort } };
}
function readRecovery(data: SeaOperationData): DraftRecovery | null {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(recoveryKey(data)) || 'null');
    if (!value || typeof value !== 'object') return null;
    const saved = value as Partial<DraftRecovery>;
    if (!isSeaOperationPayload(saved.draft) || !Number.isInteger(saved.step) || saved.step! < 0 || saved.step! >= STEPS.length
      || !(saved.recordId === null && saved.version === null || typeof saved.recordId === 'string' && Number.isInteger(saved.version) && saved.version! > 0)) return null;
    const ports = saved.projectPorts;
    if (ports != null) {
      if (typeof ports !== 'object' || Array.isArray(ports) || typeof ports.projectId !== 'string'
        || ports.projectId !== saved.draft.planning?.projectId || saved.draft.transit
        || typeof ports.departurePort !== 'string' || typeof ports.arrivalPort !== 'string') return null;
      // Older editors retained an empty catalogue baseline for standalone Planning missions.
      if (ports.projectId === '' && saved.draft.planning.operationId) {
        return { ...saved, projectPorts: null, projectIsTowage: undefined } as DraftRecovery;
      }
      if (!/^[1-9]\d{0,18}$/.test(ports.projectId) || BigInt(ports.projectId) > 9223372036854775807n) return null;
    }
    if (saved.projectIsTowage !== undefined && (typeof saved.projectIsTowage !== 'boolean' || !ports)) return null;
    return saved as DraftRecovery;
  } catch { return null; }
}
function clearRecovery(data: SeaOperationData | null) {
  try { if (data) sessionStorage.removeItem(recoveryKey(data)); } catch { /* Storage can be unavailable. */ }
}

function Field({ label, children, wide = false }: { label: string; children: ReactNode; wide?: boolean }) {
  const id = useId();
  const nativeControl = isValidElement(children) && typeof children.type === 'string';
  return <div className={wide ? 'so-field so-wide' : 'so-field'}>{nativeControl ? <label htmlFor={id}>{label}</label> : <span className="so-field-label">{label}</span>}{isValidElement<{ id?: string }>(children) ? cloneElement(children, { id }) : children}</div>;
}

function PortField({ label, value, onChange, disabled }: {
  label: string; value: string; onChange: (value: string) => void; disabled: boolean;
}) {
  const id = useId();
  return <div className="so-field"><label htmlFor={id}>{label}</label><ProjectPortCombobox id={id} fitWithinScrollContainer disabled={disabled} value={value} onChange={onChange} /></div>;
}

interface ChoiceOption { value: string; label: string; disabled?: boolean }

/** Checkbox choices remain exclusive and can be cleared back to unanswered. */
function ChoiceControl({ label, value, onChange, options, id }: {
  label: string; value: string; onChange: (value: string) => void; options: readonly ChoiceOption[]; id?: string;
}) {
  return <div id={id} className="so-answer-options" role="group" aria-label={label}>{options.map((option) => <label className="so-answer-option" key={option.value}>
    <input type="checkbox" checked={value === option.value} disabled={option.disabled} onChange={(event) => onChange(event.target.checked ? option.value : '')} /><span>{option.label}</span>
  </label>)}</div>;
}

function AnswerControl({ label, value, onChange, id }: { label: string; value: Answer; onChange: (value: Answer) => void; id?: string }) {
  return <div className="so-answer-switches"><button id={id} type="button" role="switch" aria-label={label} aria-checked={value === 'yes'} className="so-answer-switch" onClick={() => onChange(value === 'yes' ? 'no' : 'yes')}><span className="so-answer-switch-track" aria-hidden="true" /><span className="so-answer-switch-label">{value === 'yes' ? 'Oui' : value === 'no' ? 'Non' : 'À vérifier'}</span></button></div>;
}

/** A change of mission must never inherit the previous mission's safety approvals. */
function draftForPlanningChoice(choice: SeaOperationPlanningChoice, date: string, maxSpeedKnots: number | null | undefined,
  navigation: { levels?: readonly SeaOperationFleetFuelLevel[]; pending: boolean; unavailable: boolean }): SeaOperationPayload {
  const draft = newSeaOperation();
  const captain = choice.captains.length === 1 ? choice.captains[0] : null;
  const preparation = { ...draft, planning: { date, operationId: choice.operationId, projectId: choice.projectId, captainPersonId: captain?.personId || '' },
    project: choice.project, client: choice.client, ...(choice.clientId ? { clientId: choice.clientId } : {}), clientContact: choice.clientContact, description: choice.description,
    vessel: { ...draft.vessel, ...choice.vessel, id: String(choice.vessel.id), captainName: captain?.name || '',
      ...(choice.vessel.weatherMatrix === undefined ? {} : { weatherMatrix: structuredClone(choice.vessel.weatherMatrix) }) },
    signature: { ...draft.signature, captainName: captain?.name || '', place: choice.vessel.departurePort } };
  return copyProjectLocationToSeaOperation(preparation, choice.locationPlan, maxSpeedKnots, {
    navigationSpeedKnots: navigationSpeedFor(preparation, navigation.levels, choice.projectIsTowage),
    preserveAutomaticEtas: navigation.pending || navigation.unavailable,
  });
}

function sameClientContext(left: SeaOperationPayload, right: SeaOperationPayload): boolean {
  if (left.transit || right.transit) return Boolean(left.transit && right.transit);
  if (left.planning?.projectId || right.planning?.projectId) return Boolean(left.planning?.projectId && left.planning.projectId === right.planning?.projectId);
  if (left.planning?.operationId || right.planning?.operationId) return Boolean(left.planning?.operationId
    && left.planning.operationId.split(':')[0] === right.planning?.operationId.split(':')[0]);
  return left.project === right.project;
}

function retainedPlanningLabel(draft: SeaOperationPayload): string {
  const fallback = `${draft.project} · ${draft.vessel.name}`;
  if (!draft.planning) return fallback;
  try { return seaOperationPlanningChoiceLabel({ date: draft.planning.date, project: draft.project, vessel: draft.vessel }); }
  catch { return fallback; } // Legacy snapshots may contain a free-text planning date.
}

/** Undefined means an older/unloaded source; null explicitly records a vessel without a configured matrix. */
function captureVesselMatrix(payload: SeaOperationPayload, source?: { id: string | number; weatherMatrix?: VesselWeatherMatrix | null }): SeaOperationPayload {
  const fingerprint = (matrix: VesselWeatherMatrix | null | undefined) => JSON.stringify(matrix ? cloneVesselWeatherMatrix(matrix) : matrix);
  if (!source || String(source.id) !== payload.vessel.id || source.weatherMatrix === undefined
    || fingerprint(payload.vessel.weatherMatrix) === fingerprint(source.weatherMatrix)) return payload;
  return { ...payload, vessel: { ...payload.vessel, weatherMatrix: structuredClone(source.weatherMatrix) } };
}

/** A known null clears a previous vessel's reference; an unloaded source preserves its snapshot. */
function captureVesselDraft(payload: SeaOperationPayload, source?: { id: string | number; draftMeters?: number | null }): SeaOperationPayload {
  if (!source || String(source.id) !== payload.vessel.id || source.draftMeters === undefined) return invalidateSeaOperationUkc(payload);
  const draftMeters = isVesselDraftMeters(source.draftMeters) ? source.draftMeters : null;
  return invalidateSeaOperationUkc(payload.vessel.draftMeters === draftMeters ? payload : { ...payload, vessel: { ...payload.vessel, draftMeters } });
}

function navigationSpeedFor(payload: SeaOperationPayload, fuelLevels: readonly SeaOperationFleetFuelLevel[] | undefined,
  projectIsTowage?: boolean) {
  const vessel = fuelLevels?.find(source => String(source.vesselId) === payload.vessel.id);
  return seaOperationNavigationSpeedOverride(payload, vessel?.navigationProfiles, projectIsTowage);
}

function captureRouteEtas(payload: SeaOperationPayload, vessels: SeaOperationData['vessels'] | undefined,
  fuelLevels: readonly SeaOperationFleetFuelLevel[] | undefined, projectIsTowage?: boolean): SeaOperationPayload {
  if (vessels === undefined) return payload;
  const vessel = vessels.find(source => String(source.id) === payload.vessel.id);
  return updateSeaOperationRouteEtas(payload, vessel?.maxSpeedKnots, navigationSpeedFor(payload, fuelLevels, projectIsTowage));
}

function plannedDepartureEta(etd: string): string {
  if (!etd) return '';
  try { seaOperationEtaUtc(etd); } catch { return ''; }
  return etd;
}

export function SeaOperationsPage() {
  const { client, previewMode = false, roles = [] } = useOutletContext<AppShellOutletContext>();
  const canManageProjectDocuments = roles.includes('admin') || roles.includes('direction');
  const [data, setData] = useState<SeaOperationData | null>(null);
  const [record, setRecord] = useState<SeaOperationRecord | null>(null);
  const [projectPortsContext, setProjectPortsContext] = useState<ProjectPortsContext | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [draft, setDraft] = useState<SeaOperationPayload>(newSeaOperation);
  const { points: mapIsolatedPoints, projectIcons } = useMemo(() => seaOperationPointPresentation(draft, record), [draft, record]);
  const latestDraft = useRef(draft);
  const [editing, setEditing] = useState(false);
  const [planningDate, setPlanningDate] = useState(seaOperationToday);
  const [planning, setPlanning] = useState<SeaOperationPlanningWindow | null>(null);
  const planningStartDate = seaOperationToday();
  const [planningLoading, setPlanningLoading] = useState(false);
  const [planningError, setPlanningError] = useState('');
  const [captainSignature, setCaptainSignature] = useState<Awaited<ReturnType<typeof fetchSeaOperationCaptainSignature>> | null>(null);
  const [signatureLoading, setSignatureLoading] = useState(false);
  const [signatureError, setSignatureError] = useState('');
  const [vesselContext, setVesselContext] = useState<{ client: SupabaseClient; context: SeaOperationVesselContext } | null>(null);
  const [vesselContextLoading, setVesselContextLoading] = useState(false);
  const [vesselContextError, setVesselContextError] = useState('');
  const [dirty, setDirty] = useState(false);
  const [step, setStep] = useState(0);
  const [documentsContext, setDocumentsContext] = useState<{ client: SupabaseClient; account: string } | null>(null);
  const documentsOpen = documentsContext?.client === client && documentsContext.account === (data ? recoveryKey(data) : '');
  const retainedProjectContext = !draft.transit && draft.planning?.projectId && projectPortsContext?.client === client
    && projectPortsContext.account === (data ? recoveryKey(data) : '')
    && projectPortsContext.ports.projectId === draft.planning?.projectId ? projectPortsContext : undefined;
  const projectPorts = retainedProjectContext?.ports;
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [saving, setBusy] = useState(false);
  const [review, setReview] = useState<(SignatureReview & { client: SupabaseClient; accessKey: string; sequence: number }) | null>(null);
  const busy = saving || review !== null;
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingConsumption, setExportingConsumption] = useState(false);
  const exporting = exportingPdf || exportingConsumption;
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [issues, setIssues] = useState<string[]>([]);
  const [weatherRequests, setWeatherRequests] = useState<{ client: SupabaseClient; statuses: Record<string, WeatherRequestStatus> }>({ client, statuses: {} });
  const [ukcRequests, setUkcRequests] = useState<{ client: SupabaseClient; statuses: Record<string, SeaOperationUkcRequestStatus> }>({ client, statuses: {} });
  const pendingUkc = useRef(new globalThis.Map<string, { capture: SeaOperationCopernicusEstimate; context: SeaOperationUkcCaptureContext; sourceClient: SupabaseClient }>());
  const [recordAction, setRecordAction] = useState<RecordAction | null>(null);
  const [recordActionError, setRecordActionError] = useState('');
  const [consumptionAction, setConsumptionAction] = useState<ConsumptionAction | null>(null);
  const [fuelAction, setFuelAction] = useState<{ client: SupabaseClient; accessKey: string } | null>(null);
  const [tankStabilityAction, setTankStabilityAction] = useState<{
    client: SupabaseClient; accessKey: string; vesselId: number; tank: FleetFuelTank; trigger: HTMLButtonElement;
  } | null>(null);
  const [consumptionRefresh, setConsumptionRefresh] = useState(0);
  const [registerConsumption, setRegisterConsumption] = useState<{
    client: SupabaseClient; accessKey: string; ids: string; result?: SeaOperationRegisterConsumption; error?: string;
  }>();
  const [consumptionSave, setConsumptionSave] = useState<{ client: SupabaseClient; accessKey: string; data: SeaOperationConsumption } | null>(null);
  const consumptionExportRequest = useRef<object | null>(null);
  const [mapRecord, setMapRecord] = useState<SeaOperationRecord | null>(null);
  const [mapSelectionId, setMapSelectionId] = useState<string | null>(null);
  const [mapLoading, setMapLoading] = useState(false);
  const [mapError, setMapError] = useState('');
  const [mapDirty, setMapDirty] = useState(false);
  const mapLoadSequence = useRef(0);
  const latestMapRecord = useRef(mapRecord);
  latestMapRecord.current = mapRecord;
  const [compactLayout, setCompactLayout] = useState(() => typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 1100px)').matches);
  const [mobilePane, setMobilePane] = useState<'form' | 'preview'>('form');
  const formPane = useRef<HTMLDivElement>(null);
  const editorOpener = useRef<HTMLElement | null>(null);
  const editRevision = useRef(0);
  const allowAutomaticMission = useRef(false);
  const loadSequence = useRef(0);
  const loadedAccount = useRef('');
  const currentClient = useRef(client);
  const mutationRunning = useRef(false);
  const recordActionSequence = useRef(0);
  const currentAccess = currentClient.current === client;
  const account = data ? recoveryKey(data) : '';
  const accessKey = `${account}:${roles.join(',')}`;
  useEffect(() => { setReview(null); }, [client, accessKey]);
  const actionContext = useRef({ client, account, accessKey });
  actionContext.current = { client, account, accessKey };
  const consumptionDialog = consumptionAction?.client === client && consumptionAction.accessKey === accessKey
    ? consumptionAction : null;
  const fuelDialog = fuelAction?.client === client && fuelAction.accessKey === accessKey ? fuelAction : null;
  const stabilityDialog = tankStabilityAction?.client === client && tankStabilityAction.accessKey === accessKey
    ? tankStabilityAction : null;
  const savedConsumption = consumptionSave?.client === client && consumptionSave.accessKey === accessKey ? consumptionSave.data : undefined;
  const formConsumption = useSeaOperationConsumptionContext(client, editing && currentAccess ? record?.id : undefined, consumptionRefresh,
    `${accessKey}:${record?.version ?? ''}`, savedConsumption).response?.data;
  const formMaxSpeedKnots = data?.vessels.find(vessel => String(vessel.id) === draft.vessel.id)?.maxSpeedKnots;
  const selectedWindowMission = planning?.choices.find(choice => choice.operationId === draft.planning?.operationId && choice.date === draft.planning?.date);
  const selectedMission = selectedWindowMission ?? (planning?.selectedContext?.date === draft.planning?.date
    ? planning?.selectedContext?.choices.find(choice => choice.operationId === draft.planning?.operationId) : undefined);
  const linkedToPlanning = Boolean(draft.planning?.operationId);
  const linkedToCaptainContext = Boolean(draft.transit || linkedToPlanning);
  const contextDate = seaOperationContextDate(draft);
  const weatherReference = seaOperationWeatherReference(draft);
  const usesVesselContext = Boolean(draft.transit || linkedToPlanning && (!selectedMission || selectedMission.vessel.id !== draft.vessel.id));
  const matchingVesselContext = vesselContext?.client === client && vesselContext.context.date === contextDate
    && vesselContext.context.vesselId === draft.vessel.id ? vesselContext.context : null;
  const captains = usesVesselContext ? matchingVesselContext?.captains : selectedMission?.vessel.id === draft.vessel.id ? selectedMission.captains : undefined;
  const captainPersonId = draft.transit?.captainPersonId ?? draft.planning?.captainPersonId;
  const selectedCaptain = captains?.find(captain => captain.personId === captainPersonId);
  const sortedVessels = useMemo(() => [...(data?.vessels ?? [])].sort(compareFleetAssets), [data?.vessels]);
  const registerConsumptionIds = data?.records.filter(hasSeaOperationConsumption).map(item => item.id).sort().join(',') ?? '';
  const fleetFuel = useSeaOperationFleetFuel(client, account && currentAccess ? accessKey : null, consumptionRefresh, registerConsumptionIds);
  const waitingForNavigationSpeeds = Boolean(account && currentAccess && !fleetFuel.rows && !fleetFuel.error);
  const navigationUnavailable = fleetFuel.error === true;
  const latestNavigation = useRef({ levels: fleetFuel.rows, pending: waitingForNavigationSpeeds, unavailable: navigationUnavailable });
  latestNavigation.current = { levels: fleetFuel.rows, pending: waitingForNavigationSpeeds, unavailable: navigationUnavailable };
  const formNavigationPending = record?.status !== 'signed' && Boolean(draft.vessel.id) && waitingForNavigationSpeeds;
  const formSaveWaitingForNavigation = formNavigationPending && seaOperationRouteNeedsNavigationSpeed(draft);
  const formProjectIsTowage = selectedMission?.projectIsTowage
    ?? retainedProjectContext?.projectIsTowage
    ?? (record && sameClientContext(record.draft, draft) ? record.projectIsTowage : undefined);
  const formNavigationSpeedKnots = record?.status === 'signed' ? undefined : formNavigationPending || navigationUnavailable ? null
    : navigationSpeedFor(draft, fleetFuel.rows, formProjectIsTowage);
  const mapNavigationPending = mapRecord?.status === 'draft' && Boolean(mapRecord.draft.vessel.id) && waitingForNavigationSpeeds;
  const mapNavigationSpeedKnots = mapRecord?.status !== 'draft' ? undefined : mapNavigationPending || navigationUnavailable ? null
    : navigationSpeedFor(mapRecord.draft, fleetFuel.rows, mapRecord.projectIsTowage);
  const fuelVessels = useMemo(() => orderedFleetFuelLevels(fleetFuel.rows ?? []), [fleetFuel.rows]);
  const preferredFuelVessel = fuelVessels.find(vessel => vessel.assignedToday);
  const stabilityVessel = stabilityDialog && fuelVessels.find(vessel => vessel.vesselId === stabilityDialog.vesselId);
  function openTankStability(vesselId: number, tank: FleetFuelTank, trigger: HTMLButtonElement) {
    setTankStabilityAction({ client, accessKey, vesselId, tank, trigger });
  }
  function closeTankStability() {
    setTankStabilityAction(null);
    window.requestAnimationFrame(() => { if (stabilityDialog?.trigger.isConnected) stabilityDialog.trigger.focus(); });
  }
  useEffect(() => {
    if (!account || !currentAccess) return;
    let active = true;
    const context = { client, accessKey, ids: registerConsumptionIds };
    void fetchSeaOperationRegisterConsumption(client, registerConsumptionIds ? registerConsumptionIds.split(',') : []).then(result => {
      if (active) setRegisterConsumption({ ...context, result });
    }).catch((reason: unknown) => {
      if (active) setRegisterConsumption(current => ({
        ...context, result: current?.client === client && current.accessKey === accessKey && current.ids === registerConsumptionIds
          ? current.result : undefined, error: errorMessage(reason),
      }));
    });
    return () => { active = false; };
  }, [account, accessKey, client, consumptionRefresh, currentAccess, registerConsumptionIds]);
  const registerConsumptionState = registerConsumption?.client === client && registerConsumption.accessKey === accessKey
    && registerConsumption.ids === registerConsumptionIds ? registerConsumption : undefined;
  const recordedOperationIds = registerConsumptionState?.result?.recordedOperationIds;
  const completedOperationIds = recordedOperationIds && savedConsumption?.record
    ? new Set([...recordedOperationIds, savedConsumption.operationId]) : recordedOperationIds;
  const recordedClientLocked = Boolean(record?.draft.client.trim() && sameClientContext(record.draft, draft));
  const clientLocked = recordedClientLocked || Boolean(selectedMission?.client.trim());
  const selectedClientValue = clientLocked && draft.client ? '__retained' : draft.clientId || (draft.client ? '__existing' : '');
  useEffect(() => { latestDraft.current = draft; }, [draft]);
  const applyData = useCallback((result: SeaOperationData) => {
    setData(result);
    const account = recoveryKey(result);
    if (loadedAccount.current === account) return;
    ++recordActionSequence.current;
    mutationRunning.current = false;
    ++mapLoadSequence.current;
    consumptionExportRequest.current = null;
    setMapRecord(null); setMapSelectionId(null); setMapDirty(false); setMapLoading(false); setMapError('');
    setRecordAction(null); setRecordActionError(''); setConsumptionAction(null); setConsumptionSave(null); setBusy(false); setExportingConsumption(false);
    setFuelAction(null);
    loadedAccount.current = account;
    pendingUkc.current.clear(); setUkcRequests({ client: currentClient.current, statuses: {} });
    setRecord(null); setProjectPortsContext(null); setDraft(emptySeaOperation()); setEditing(false); setDirty(false); setDocumentsContext(null); setStep(0);
    const recovery = readRecovery(result);
    if (!recovery) return;
    const existing = recovery.recordId ? result.records.find((item) => item.id === recovery.recordId) : null;
    if (recovery.recordId && (!existing || existing.status === 'signed' || !existing.canEdit)) {
      clearRecovery(result);
      setNotice('La préparation locale ne peut pas être reprise : la fiche est signée, inaccessible ou vos droits ont changé.');
      return;
    }
    setRecord(existing ? { ...existing, version: recovery.version! } : null);
    const retainedPorts = recovery.projectPorts ?? existing?.projectPorts;
    if (retainedPorts && !recovery.draft.transit && retainedPorts.projectId === recovery.draft.planning?.projectId) {
      setProjectPortsContext({ client: currentClient.current, account, ports: retainedPorts, projectIsTowage: existing?.projectIsTowage ?? recovery.projectIsTowage });
    }
    const vessel = result.vessels.find((source) => String(source.id) === recovery.draft.vessel.id);
    setDraft(defaultSeaOperationUkcModes(captureSeaOperationWaypointDescriptions(captureVesselDraft(captureVesselMatrix(recovery.draft, vessel), vessel)))); setPlanningDate(seaOperationContextDate(recovery.draft) || recovery.draft.vessel.etd.slice(0, 10) || seaOperationToday()); setDocumentsContext(null); setStep(recovery.step); setEditing(true); setDirty(true);
    setNotice('Votre préparation non enregistrée a été récupérée dans cet onglet. Vérifiez-la avant de l’enregistrer.');
  }, []);

  useEffect(() => {
    if (currentClient.current === client) return;
    currentClient.current = client;
    ++mapLoadSequence.current;
    consumptionExportRequest.current = null;
    setMapRecord(null); setMapSelectionId(null); setMapDirty(false); setMapLoading(false); setMapError('');
    ++loadSequence.current; ++recordActionSequence.current;
    mutationRunning.current = false;
    loadedAccount.current = '';
    setRecordAction(null); setRecordActionError(''); setConsumptionAction(null); setConsumptionSave(null); setBusy(false); setExportingPdf(false); setExportingConsumption(false); setHistoryLoading(false);
    setFuelAction(null);
    setWeatherRequests({ client, statuses: {} });
    pendingUkc.current.clear(); setUkcRequests({ client, statuses: {} });
    setData(null); setRecord(null); setProjectPortsContext(null); setEditing(false); setDirty(false); setDocumentsContext(null); setNotice(''); setError('');
  }, [client]);

  useEffect(() => {
    let active = true;
    fetchSeaOperationData(client).then((result) => { if (active) applyData(result); }).catch((reason: unknown) => { if (active) setError(errorMessage(reason)); });
    return () => { active = false; };
  }, [client, applyData]);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(max-width: 1100px)');
    const change = () => setCompactLayout(media.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  useEffect(() => {
    if (!editing) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previousOverflow; };
  }, [editing]);
  useEffect(() => { if (formPane.current) formPane.current.scrollTop = 0; }, [step, documentsOpen]);
  useEffect(() => {
    if (!data || !dirty || loadedAccount.current !== recoveryKey(data)) return;
    try { sessionStorage.setItem(recoveryKey(data), JSON.stringify({ draft, recordId: record?.id ?? null, version: record?.version ?? null, step,
      projectPorts: projectPorts ?? null, projectIsTowage: projectPorts ? formProjectIsTowage : undefined })); }
    catch { /* Editing and server saves remain available when local storage is unavailable. */ }
  }, [data, dirty, draft, record, step, projectPorts, formProjectIsTowage]);
  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => { if (dirty || mapDirty) { event.preventDefault(); event.returnValue = ''; } };
    const beforeNavigation = (event: MouseEvent) => {
      if (!(dirty || mapDirty) || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
      if (!link || link.target === '_blank' || link.hasAttribute('download')) return;
      const target = new URL(link.href, window.location.href);
      if (target.origin === window.location.origin && target.pathname === window.location.pathname && target.search === window.location.search) return;
      if (!window.confirm('Quitter cette fiche sans enregistrer les modifications ?')) { event.preventDefault(); event.stopPropagation(); }
      else { clearRecovery(data); setDirty(false); }
    };
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('click', beforeNavigation, true);
    return () => { window.removeEventListener('beforeunload', beforeUnload); document.removeEventListener('click', beforeNavigation, true); };
  }, [dirty, mapDirty, data]);
  useEffect(() => () => { ++mapLoadSequence.current; consumptionExportRequest.current = null; }, []);

  useEffect(() => {
    if (!editing || record?.status === 'signed') return;
    let active = true;
    const revision = editRevision.current;
    setPlanning(null); setPlanningLoading(true); setPlanningError('');
    fetchSeaOperationPlanningWindow(client, planningStartDate, planningDate).then((result) => {
      if (!active) return;
      setPlanning(result);
      const current = latestDraft.current;
      const datedMission = result.choices.find((choice) => choice.operationId === current.planning?.operationId && choice.date === current.planning?.date);
      const selectedContext = result.selectedContext?.date === current.planning?.date ? result.selectedContext : null;
      const mission = datedMission ?? selectedContext?.choices.find(choice => choice.operationId === current.planning?.operationId);
      const missionDate = datedMission?.date ?? selectedContext?.date;
      if (mission && record?.canEdit !== false && current.planning?.date === missionDate && !weatherEditor.current.busy && !weatherEditor.current.signed) {
        const vessel = data?.vessels.find((source) => String(source.id) === current.vessel.id);
        const source = mission.vessel.id !== current.vessel.id || mission.vessel.weatherMatrix === undefined ? vessel : mission.vessel;
        const captureMission = (value: SeaOperationPayload) => {
          const linked = value.planning && !value.planning.projectId && mission.projectId
            ? { ...value, planning: { ...value.planning, projectId: mission.projectId } } : value;
          const prepared = captureVesselDraft(captureVesselMatrix(linked, source), vessel);
          const { levels, pending, unavailable } = latestNavigation.current;
          return pending || unavailable ? prepared : captureRouteEtas(prepared, data?.vessels, levels, mission.projectIsTowage);
        };
        if (captureMission(current) !== current) {
          setDraft((value) => value.planning?.operationId === mission.operationId && value.planning.date === missionDate ? captureMission(value) : value);
          setDirty(true);
        }
      }
      const captain = mission?.captains.find((person) => person.personId === current.planning?.captainPersonId)
        || (!current.planning?.captainPersonId && mission?.captains.length === 1 ? mission.captains[0] : undefined);
      // Repair missing draft identity only; signed decisions and existing names remain historical.
      if (captain && mission?.vessel.id === current.vessel.id && record?.canEdit !== false && current.planning?.date === missionDate && (!current.signature.captainName.trim() || !current.vessel.captainName.trim())) {
        setDraft((draft) => draft.planning && mission && draft.vessel.id === mission.vessel.id && draft.planning.operationId === mission.operationId && draft.planning.date === missionDate && draft.planning.captainPersonId === current.planning?.captainPersonId ? {
          ...draft, planning: { ...draft.planning, captainPersonId: draft.planning.captainPersonId || captain.personId },
          vessel: { ...draft.vessel, captainName: draft.vessel.captainName.trim() ? draft.vessel.captainName : captain.name },
          signature: { ...draft.signature, captainName: draft.signature.captainName.trim() ? draft.signature.captainName : captain.name, acknowledged: draft.signature.captainName.trim() ? draft.signature.acknowledged : false },
        } : draft);
        setDirty(true);
      }
      // A unique planned mission can be selected directly. Multiple missions always require a choice.
      if (allowAutomaticMission.current && editRevision.current === revision && !latestDraft.current.project && !latestDraft.current.planning?.operationId && result.choices.length === 1) {
        allowAutomaticMission.current = false;
        const selected = draftForPlanningChoice(result.choices[0], result.choices[0].date,
          data?.vessels.find(source => String(source.id) === result.choices[0].vessel.id)?.maxSpeedKnots, latestNavigation.current);
        const vessel = data?.vessels.find((source) => String(source.id) === selected.vessel.id);
        setPlanningDate(result.choices[0].date);
        setProjectPortsContext(planningProjectPortsContext(result.choices[0], client, data));
        setDraft(captureVesselDraft(result.choices[0].vessel.weatherMatrix === undefined ? captureVesselMatrix(selected, vessel) : selected, vessel));
        setDirty(true);
      }
    }).catch((reason: unknown) => { if (active) setPlanningError(errorMessage(reason)); })
      .finally(() => { if (active) setPlanningLoading(false); });
    return () => { active = false; };
  }, [client, editing, planningDate, planningStartDate, record?.id, record?.status, record?.canEdit, data?.vessels]);
  useEffect(() => {
    setVesselContext(null); setVesselContextLoading(false); setVesselContextError('');
    if (!editing || record?.status === 'signed' || !usesVesselContext || !contextDate || !draft.vessel.id) return;
    if (linkedToPlanning && !planning && !planningError) return;
    let active = true;
    setVesselContextLoading(true);
    fetchSeaOperationVesselContext(client, contextDate, draft.vessel.id)
      .then(context => { if (active) setVesselContext({ client, context }); })
      .catch((reason: unknown) => { if (active) setVesselContextError(errorMessage(reason)); })
      .finally(() => { if (active) setVesselContextLoading(false); });
    return () => { active = false; };
  }, [client, editing, record?.status, usesVesselContext, contextDate, draft.vessel.id, linkedToPlanning, planning, planningError]);
  useEffect(() => {
    setCaptainSignature(null); setSignatureError(''); setSignatureLoading(false);
    if (!editing || record?.status === 'signed' || !contextDate || !captainPersonId
      || !usesVesselContext && !selectedMission || usesVesselContext && !selectedCaptain) return;
    let active = true;
    setSignatureLoading(true);
    const request = usesVesselContext
      ? fetchSeaOperationVesselCaptainSignature(client, contextDate, draft.vessel.id, captainPersonId)
      : fetchSeaOperationCaptainSignature(client, contextDate, draft.planning!.operationId, captainPersonId);
    request
      .then((result) => { if (active) setCaptainSignature(result); })
      .catch((reason: unknown) => { if (active) setSignatureError(errorMessage(reason)); })
      .finally(() => { if (active) setSignatureLoading(false); });
    return () => { active = false; };
  }, [client, editing, record?.status, contextDate, draft.planning?.operationId, captainPersonId, draft.vessel.id, usesVesselContext, selectedMission, selectedCaptain]);

  const captureFormRouteEtas = (payload: SeaOperationPayload) => {
    const { levels, pending, unavailable } = latestNavigation.current;
    return pending || unavailable ? payload
      : captureRouteEtas(payload, data?.vessels, levels, sameClientContext(draft, payload) ? formProjectIsTowage : undefined);
  };
  const update = (patch: Partial<SeaOperationPayload> | ((current: SeaOperationPayload) => Partial<SeaOperationPayload>)) => {
    allowAutomaticMission.current = false; editRevision.current += 1;
    setDraft(current => invalidateSeaOperationUkc(captureFormRouteEtas({ ...current, ...(typeof patch === 'function' ? patch(current) : patch) })));
    setDirty(true); setNotice(''); setIssues([]);
  };
  const vesselUpdate = (patch: Partial<SeaOperationPayload['vessel']>) => {
    const changed = patch.id !== undefined && patch.id !== draft.vessel.id;
    const source = data?.vessels.find(vessel => String(vessel.id) === (patch.id ?? draft.vessel.id));
    if (changed) { setCaptainSignature(null); setVesselContext(null); setSignatureError(''); setVesselContextError(''); }
    update(current => {
      const next = { ...current, vessel: { ...current.vessel, ...patch,
        ...(changed ? { captainName: '', draftMeters: source?.draftMeters ?? null, weatherMatrix: structuredClone(source?.weatherMatrix ?? null) } : {}) } };
      if (changed && source?.draftMeters === undefined) delete next.vessel.draftMeters;
      const vessel = cleanPortWaterLevels(captureVesselDraft(next, source).vessel);
      const departureEta = patch.etd === undefined ? '' : plannedDepartureEta(patch.etd);
      return { vessel, ...(departureEta ? { waypoints: updateSeaOperationDepartureEta(current.waypoints, departureEta) } : {}), ...(changed ? { signature: { ...current.signature, captainName: '', acknowledged: false },
        ...(current.transit ? { transit: { ...current.transit, captainPersonId: '' } } : current.planning ? { planning: { ...current.planning, captainPersonId: '' } } : {}) } : {}) };
    });
  };
  const waypointUpdate = (index: number, patch: Partial<SeaOperationPayload['waypoints'][number]>) => update(current => ({ waypoints: current.waypoints.map((point, i) => i === index ? updateSeaOperationWaypoint(point, patch.eta !== undefined ? { ...patch, etaMode: patch.etaMode ?? 'manual' } : patch) : point) }));
  const editable = !record || record.canEdit;
  const signed = record?.status === 'signed';
  const formLocked = !editable || busy || signed;
  const weatherEditor = useRef({ client, draft, editing, editable, signed, busy, exporting });
  const pendingWeather = useRef(new globalThis.Map<string, { weather: SeaOperationWaypointWeather; context: SeaOperationWeatherCaptureContext; sourceClient: SupabaseClient }>());
  const pendingPortLevels = useRef<Partial<Record<PortWaterLevelRole, { level: PortWaterLevelSnapshot; sequence: number }>>>({});
  weatherEditor.current = { client, draft, editing, editable, signed, busy, exporting };
  useEffect(() => {
    const current = weatherEditor.current;
    if (!usesVesselContext || !matchingVesselContext || !current.editing || !current.editable || current.signed || current.busy || current.exporting) return;
    const captain = matchingVesselContext.captains.find(person => person.personId === captainPersonId)
      ?? (matchingVesselContext.captains.length === 1 ? matchingVesselContext.captains[0] : undefined);
    // An unavailable assignment must not rewrite an existing saved identity merely by opening it.
    // Explicit vessel/date changes already clear the previous identity before this request.
    if (!captain) return;
    const personId = captain?.personId || '', name = captain?.name || '';
    if (captainPersonId === personId && draft.vessel.captainName === name && draft.signature.captainName === name) return;
    editRevision.current += 1;
    setDraft(value => seaOperationContextDate(value) === matchingVesselContext.date && value.vessel.id === matchingVesselContext.vesselId
      && (value.transit?.captainPersonId ?? value.planning?.captainPersonId) === captainPersonId ? {
      ...value, ...(value.transit ? { transit: { ...value.transit, captainPersonId: personId } }
        : value.planning ? { planning: { ...value.planning, captainPersonId: personId } } : {}),
      vessel: { ...value.vessel, captainName: name }, signature: { ...value.signature, captainName: name, acknowledged: false },
    } : value);
    setDirty(true);
  }, [usesVesselContext, matchingVesselContext, captainPersonId, draft.vessel.captainName, draft.signature.captainName, busy, exporting, editing, editable, signed]);
  useEffect(() => {
    const current = weatherEditor.current;
    if (!data || loadedAccount.current !== recoveryKey(data) || current.client !== client
      || !current.editing || !current.editable || current.signed || current.busy || current.exporting || formNavigationPending || navigationUnavailable) return;
    if (updateSeaOperationRouteEtas(current.draft, formMaxSpeedKnots, formNavigationSpeedKnots) === current.draft) return;
    const sequence = loadSequence.current;
    setDraft(value => sequence === loadSequence.current && weatherEditor.current.client === client
      ? updateSeaOperationRouteEtas(value, formMaxSpeedKnots, formNavigationSpeedKnots) : value);
    editRevision.current += 1;
    setDirty(true); setIssues([]);
  }, [client, data, editing, editable, signed, busy, exporting, draft.vessel.id, formMaxSpeedKnots, formNavigationSpeedKnots, formNavigationPending, navigationUnavailable]);
  // A gesture belongs to the open account/record/mission, even after a context switch.
  const mapEditSequence = loadSequence.current;
  const mapOperationId = draft.planning?.operationId;
  const mapOperationDate = seaOperationContextDate(draft);
  const mapVesselId = draft.vessel.id;
  const mapDeparturePort = draft.vessel.departurePort;
  const mapArrivalPort = draft.vessel.arrivalPort;
  const mapAccount = actionContext.current.account;
  const canEditMap = () => {
    const current = weatherEditor.current;
    return mapEditSequence === loadSequence.current && current.client === client
      && actionContext.current.account === mapAccount
      && current.draft.planning?.operationId === mapOperationId && seaOperationContextDate(current.draft) === mapOperationDate
      && current.draft.vessel.id === mapVesselId && current.editing
      && current.draft.vessel.departurePort === mapDeparturePort && current.draft.vessel.arrivalPort === mapArrivalPort
      && current.editable && !current.signed && !current.busy && !current.exporting;
  };
  const updateLocationOverlay = (change: (overlay: ProjectLocationOverlay) => ProjectLocationOverlay) => {
    if (!canEditMap() || !latestDraft.current.locationOverlay) return;
    update(current => current.locationOverlay ? { locationOverlay: change(current.locationOverlay) } : {});
  };
  const validMapPosition = (position: SeaPosition) => Number.isFinite(position.latitude) && Number.isFinite(position.longitude)
    && Math.abs(position.latitude) <= 90 && Math.abs(position.longitude) <= 180;
  const moveIsolatedPoint = (id: string, position: SeaPosition) => {
    if (!validMapPosition(position)) return;
    updateLocationOverlay(overlay => ({ ...overlay, points: overlay.points.map(point => point.id === id
      ? updateSeaOperationWaypoint(point, { latitude: String(Number(position.latitude.toFixed(6))), longitude: String(Number(position.longitude.toFixed(6))) }) : point) }));
  };
  const deleteIsolatedPoint = (id: string) => updateLocationOverlay(overlay => ({ ...overlay, points: overlay.points.filter(point => point.id !== id) }));
  const moveZoneVertex = (zoneId: string, index: number, position: SeaPosition) => {
    if (!Number.isInteger(index) || index < 0 || !validMapPosition(position)) return;
    updateLocationOverlay(overlay => ({ ...overlay, zones: overlay.zones.map(zone => zone.id === zoneId
      ? { ...zone, vertices: zone.vertices.map((vertex, vertexIndex) => vertexIndex === index ? { latitude: String(Number(position.latitude.toFixed(6))), longitude: String(Number(position.longitude.toFixed(6))) } : vertex) } : zone) }));
  };
  const deleteZoneVertex = (zoneId: string, index: number) => {
    if (!Number.isInteger(index) || index < 0) return;
    updateLocationOverlay(overlay => ({ ...overlay, zones: overlay.zones.map(zone => zone.id === zoneId ? { ...zone, vertices: zone.vertices.filter((_, vertexIndex) => vertexIndex !== index) } : zone) }));
  };
  const addWaypoint = (position?: SeaPosition, port?: { name: string; portKey?: string }) => {
    if (!canEditMap()) return;
    if (position && (!Number.isFinite(position.latitude) || !Number.isFinite(position.longitude) || Math.abs(position.latitude) > 90 || Math.abs(position.longitude) > 180)) return;
    const id = crypto.randomUUID();
    allowAutomaticMission.current = false; editRevision.current += 1;
    setDraft((value) => {
      if (!canEditMap()) return value;
      const used = new Set(value.waypoints.map((point) => point.number.trim()));
      let number = value.waypoints.length + 1;
      while (used.has(String(number))) number += 1;
      const eta = value.waypoints.length ? '' : plannedDepartureEta(value.vessel.etd) || initialSeaOperationDepartureEta();
      const point = { id, number: String(number), descriptionVhf: port?.name.trim() || `Waypoint ${number}`, latitude: position ? String(Number(position.latitude.toFixed(6))) : '', longitude: position ? String(Number(position.longitude.toFixed(6))) : '', ukc: '', ukcMode: 'automatic' as const, eta, ...(eta ? { etaMode: 'manual' as const } : {}), denseTraffic: false };
      return captureFormRouteEtas({ ...value, waypoints: [...value.waypoints, point] });
    });
    setDirty(true); setNotice(''); setIssues([]);
  };
  const moveWaypoint = (id: string, position: SeaPosition) => {
    if (!canEditMap() || !weatherEditor.current.draft.waypoints.some(point => point.id === id)
      || !Number.isFinite(position.latitude) || !Number.isFinite(position.longitude)
      || Math.abs(position.latitude) > 90 || Math.abs(position.longitude) > 180) return;
    const patch = { latitude: String(Number(position.latitude.toFixed(6))), longitude: String(Number(position.longitude.toFixed(6))) };
    update(current => canEditMap() ? { waypoints: current.waypoints.map(point => point.id === id ? updateSeaOperationWaypoint(point, patch) : point) } : {});
  };
  const importWaypoints = (points: SeaOperationImportedWaypoint[], target: SeaOperationWaypointImportTarget, zoneName?: string) => {
    if (!canEditMap() || !points.length) return false;
    const current = weatherEditor.current.draft;
    let imported: SeaOperationPayload;
    if (target !== 'route') {
      imported = { ...current, mapViewport: undefined,
        locationOverlay: appendSeaOperationImportedLocation(current.locationOverlay, points, target, zoneName) };
    } else {
      const waypoints = appendSeaOperationImportedWaypoints(current.waypoints, points);
      const departureEta = plannedDepartureEta(current.vessel.etd);
      if (!current.waypoints.length && departureEta) {
        waypoints[0] = { ...waypoints[0], eta: departureEta, etaMode: 'manual' };
      }
      imported = captureFormRouteEtas({ ...current, waypoints, mapViewport: undefined });
    }
    allowAutomaticMission.current = false; editRevision.current += 1;
    setDraft(imported);
    setDirty(true); setIssues([]); setNotice(target === 'zone' ? 'Zone ajoutée depuis le fichier GPX.'
      : `${points.length} point${points.length > 1 ? 's' : ''} ${target === 'route' ? 'de passage' : 'isolé' + (points.length > 1 ? 's' : '')} ajouté${points.length > 1 ? 's' : ''} depuis le fichier GPX.${target === 'route' && !imported.waypoints[0]?.eta ? ' Renseignez l’ETD prévu ou l’ETA du premier point pour le calcul automatique.' : ''}`);
    return true;
  };
  const removeWaypoint = (id: string) => {
    if (!canEditMap() || !weatherEditor.current.draft.waypoints.some(point => point.id === id)) return;
    update(current => canEditMap() ? { waypoints: current.waypoints.filter(point => point.id !== id) } : {});
  };
  const retainWeather = useCallback((weather: SeaOperationWaypointWeather, context: SeaOperationWeatherCaptureContext, sourceClient: SupabaseClient) => {
    const current = weatherEditor.current;
    if (sourceClient !== current.client || !current.editing || !current.editable || current.signed
      || retainSeaOperationWeather(current.draft, weather, context) === current.draft) return;
    if (current.busy) {
      const key = JSON.stringify([context.projectId, context.transit?.date, context.transit?.vesselId, context.pointId]);
      if (!pendingWeather.current.has(key) && pendingWeather.current.size >= SEA_WEATHER_BATCH_MAX) pendingWeather.current.delete(pendingWeather.current.keys().next().value!);
      pendingWeather.current.set(key, { weather, context, sourceClient });
      return;
    }
    setDraft((value) => retainSeaOperationWeather(value, weather, context));
    setDirty(true); setNotice('');
  }, []);
  const receiveWeatherStatuses = useCallback((statuses: Record<string, WeatherRequestStatus>, sourceClient: SupabaseClient) => {
    const current = weatherEditor.current;
    if (sourceClient !== current.client || !current.editing || current.signed) return;
    const reference = seaOperationWeatherReference(current.draft);
    const keys = new Set(current.draft.waypoints.map(point => weatherRequestKey(reference, point)));
    const entries = Object.entries(statuses).filter(([key]) => keys.has(key));
    if (Object.keys(statuses).length && !entries.length) return;
    setWeatherRequests((previous) => {
      const next = Object.fromEntries(entries);
      const previousEntries = Object.entries(previous.statuses);
      if (previous.client === sourceClient && previousEntries.length === entries.length
        && entries.every(([key, status]) => previous.statuses[key]?.loading === status.loading && previous.statuses[key]?.error === status.error)) return previous;
      return { client: sourceClient, statuses: next };
    });
  }, []);
  const retainPortLevel = useCallback((role: PortWaterLevelRole, level: PortWaterLevelSnapshot, sourceClient: SupabaseClient) => {
    const current = weatherEditor.current;
    if (sourceClient !== current.client || !current.editing || !current.editable || current.signed
      || retainPortWaterLevel(current.draft, role, level) === current.draft) return;
    const sequence = loadSequence.current;
    if (current.busy) {
      pendingPortLevels.current[role] = { level, sequence };
      return;
    }
    setDraft(value => sequence === loadSequence.current ? retainPortWaterLevel(value, role, level) : value);
    setDirty(true);
  }, []);
  const retainUkc = useCallback((capture: SeaOperationCopernicusEstimate, context: SeaOperationUkcCaptureContext, sourceClient: SupabaseClient) => {
    const current = weatherEditor.current;
    if (sourceClient !== current.client || !current.editing || !current.editable || current.signed
      || retainSeaOperationUkc(current.draft, capture, context) === current.draft) return;
    if (current.busy) {
      const key = JSON.stringify([context.projectId, context.transit?.date, context.vesselId, context.pointId]);
      if (!pendingUkc.current.has(key) && pendingUkc.current.size >= 64) pendingUkc.current.delete(pendingUkc.current.keys().next().value!);
      pendingUkc.current.set(key, { capture, context, sourceClient }); return;
    }
    setDraft(value => retainSeaOperationUkc(value, capture, context)); setDirty(true); setNotice('');
  }, []);
  const receiveUkcStatuses = useCallback((statuses: Record<string, SeaOperationUkcRequestStatus>, sourceClient: SupabaseClient) => {
    const current = weatherEditor.current;
    if (sourceClient !== current.client || !current.editing || current.signed) return;
    const reference = seaOperationUkcReference(current.draft);
    const keys = new Set(current.draft.waypoints.filter(point => point.ukcMode === 'automatic').map(point => ukcRequestKey(reference, point)));
    const entries = Object.entries(statuses).filter(([key]) => keys.has(key));
    if (Object.keys(statuses).length && !entries.length) return;
    setUkcRequests(previous => {
      if (previous.client === sourceClient && Object.keys(previous.statuses).length === entries.length
        && entries.every(([key, status]) => previous.statuses[key]?.loading === status.loading && previous.statuses[key]?.error === status.error)) return previous;
      return { client: sourceClient, statuses: Object.fromEntries(entries) };
    });
  }, []);
  useEffect(() => {
    if (busy) return;
    const pending = [...pendingWeather.current.values()];
    pendingWeather.current.clear();
    if (editing && editable && !signed) for (const entry of pending) retainWeather(entry.weather, entry.context, entry.sourceClient);
  }, [busy, client, editing, editable, signed, retainWeather]);
  useEffect(() => {
    if (busy) return;
    const pending = pendingPortLevels.current;
    pendingPortLevels.current = {};
    for (const role of ['departure', 'arrival'] as const) {
      const entry = pending[role];
      if (entry?.sequence === loadSequence.current) retainPortLevel(role, entry.level, client);
    }
  }, [busy, client, editing, editable, signed, retainPortLevel]);
  useEffect(() => {
    if (busy) return;
    const pending = [...pendingUkc.current.values()]; pendingUkc.current.clear();
    if (editing && editable && !signed) for (const entry of pending) retainUkc(entry.capture, entry.context, entry.sourceClient);
  }, [busy, client, editing, editable, signed, retainUkc]);
  const assessment = getSeaOperationAssessment(draft);
  const departureEta = plannedDepartureEta(draft.vessel.etd);
  const ukcToVerify = step === 3 && !signed && draft.waypoints.some(point => point.ukcMode === 'automatic' && !effectiveSeaOperationUkc(draft, point));
  const referenceDraft = draft.vessel.draftMeters;
  const canSign = linkedToCaptainContext ? selectedCaptain?.canSign === true : record?.canSign || (!record && data?.vessels.some((vessel) => String(vessel.id) === draft.vessel.id && vessel.canSign));
  function selectMission(choiceKey: string) {
    if (choiceKey === '__existing') return;
    allowAutomaticMission.current = false;
    editRevision.current += 1;
    const choice = planning?.choices.find(item => seaOperationPlanningChoiceKey(item) === choiceKey);
    let next = choice ? draftForPlanningChoice(choice, choice.date, data?.vessels.find(source => String(source.id) === choice.vessel.id)?.maxSpeedKnots, latestNavigation.current)
      : choiceKey === '__transit' ? createTransitSeaOperation(planningDate || seaOperationToday()) : newSeaOperation();
    if (record?.draft.client.trim() && sameClientContext(record.draft, next)) next = { ...next, client: record.draft.client,
      clientId: record.draft.clientId, clientContact: record.draft.clientContact };
    const vessel = data?.vessels.find((source) => String(source.id) === next.vessel.id);
    setProjectPortsContext(planningProjectPortsContext(choice, client, data));
    if (choice) setPlanningDate(choice.date);
    setCaptainSignature(null); setVesselContext(null); setSignatureError(''); setVesselContextError('');
    setDraft(captureVesselDraft(choice?.vessel.weatherMatrix === undefined ? captureVesselMatrix(next, vessel) : next, vessel));
    setDirty(true); setIssues([]); setNotice(''); setError('');
  }
  function changePlanningDate(value: string) {
    allowAutomaticMission.current = false;
    editRevision.current += 1;
    setPlanningDate(value); setPlanning(null); setCaptainSignature(null); setVesselContext(null);
    setProjectPortsContext(null);
    setDraft(current => current.transit ? invalidateSeaOperationUkc({ ...current, transit: { date: value, captainPersonId: '' },
      vessel: { ...current.vessel, captainName: '' }, signature: { ...current.signature, captainName: '', acknowledged: false } }) : newSeaOperation());
    setDirty(true); setIssues([]); setNotice('');
  }
  function selectCaptain(personId: string) {
    const captain = captains?.find(item => item.personId === personId);
    setCaptainSignature(null);
    update({ ...(draft.transit ? { transit: { ...draft.transit, captainPersonId: captain?.personId || '' } }
      : draft.planning ? { planning: { ...draft.planning, captainPersonId: captain?.personId || '' } } : {}),
    vessel: { ...draft.vessel, captainName: captain?.name || '' }, signature: { ...draft.signature, captainName: captain?.name || '', acknowledged: false } });
  }
  function selectClient(id: string) {
    if (clientLocked) return;
    const selected = data?.clients?.find(item => item.id === id);
    update({ clientId: selected?.id || '', client: selected?.name || '', clientContact: selected?.contact || '' });
  }
  const confirmLeave = () => !(dirty || mapDirty) || window.confirm('Quitter cette fiche sans enregistrer les modifications ?');
  function clearMapSelection() {
    ++mapLoadSequence.current;
    setMapRecord(null); setMapSelectionId(null); setMapDirty(false); setMapLoading(false); setMapError('');
  }
  function selectMapOperation(item: SeaOperationRecord) {
    if (busy || exporting || mutationRunning.current || item.id === mapSelectionId && mapLoading || !confirmLeave()) return false;
    void loadMapOperation(item);
    return true;
  }
  function openConsumption(item: SeaOperationRecord) {
    if (busy || exporting || mutationRunning.current || !hasSeaOperationConsumption(item)) return;
    if (item.id !== mapSelectionId && !selectMapOperation(item)) return;
    setConsumptionAction({ record: item, client, accessKey });
  }
  async function loadMapOperation(item: SeaOperationRecord) {
    const request = ++mapLoadSequence.current;
    const account = actionContext.current.account;
    setMapSelectionId(item.id); setMapRecord(null); setMapDirty(false); setMapLoading(true); setMapError('');
    const isCurrent = () => request === mapLoadSequence.current && actionContext.current.client === client && actionContext.current.account === account;
    try {
      const loaded = await fetchSeaOperationDetail(client, item.id);
      if (!isCurrent()) return;
      if (loaded.id !== item.id || loaded.companyId !== data?.companyId) throw new Error('Cette opération ne correspond pas à la sélection.');
      setMapRecord(loaded);
      setData(current => current ? { ...current, records: current.records.map(value => value.id === loaded.id ? loaded : value) } : current);
    } catch (reason) { if (isCurrent()) setMapError(errorMessage(reason)); }
    finally { if (isCurrent()) setMapLoading(false); }
  }
  async function saveMapOperation(payload: SeaOperationPayload, source: SeaOperationRecord) {
    if (busy || exporting || mutationRunning.current || mapNavigationPending && seaOperationRouteNeedsNavigationSpeed(payload) || !source.canEdit || source.status !== 'draft'
      || !latestMapRecord.current?.canEdit || latestMapRecord.current.status !== 'draft'
      || source.id !== latestMapRecord.current.id || source.version !== latestMapRecord.current.version
      || source.companyId !== latestMapRecord.current.companyId) {
      throw new Error('Rechargez cette opération avant de modifier ses points.');
    }
    mutationRunning.current = true; setBusy(true);
    const request = mapLoadSequence.current;
    const account = actionContext.current.account;
    const isCurrent = () => request === mapLoadSequence.current && actionContext.current.client === client && actionContext.current.account === account;
    try {
      const { levels, pending, unavailable } = latestNavigation.current;
      const timed = pending || unavailable ? payload : captureRouteEtas(payload, data?.vessels, levels, source.projectIsTowage);
      const prepared = captureSeaOperationRadios(captureSeaOperationWaypointDescriptions(defaultSeaOperationUkcModes(timed)));
      const weather = await captureSeaOperationValidationWeather(client, prepared, { preview: previewMode, missingOnly: true });
      if (!isCurrent()) throw new Error('La sélection a changé. Les modifications n’ont pas été enregistrées.');
      const captured = captureSeaOperationUkcThresholds(await captureSeaOperationValidationUkc(client, weather, { preview: previewMode, missingOnly: true }));
      if (!isCurrent()) throw new Error('La sélection a changé. Les modifications n’ont pas été enregistrées.');
      const saved = source.projectPorts
        ? await saveSeaOperation(client, captured, { id: source.id, version: source.version }, source.projectPorts)
        : await saveSeaOperation(client, captured, { id: source.id, version: source.version });
      if (!isCurrent()) return;
      setMapRecord(saved); setMapDirty(false);
      setData(current => current ? { ...current, records: current.records.map(value => value.id === saved.id ? saved : value) } : current);
      setNotice('Les points de l’opération ont été enregistrés.');
    } finally { if (isCurrent()) { mutationRunning.current = false; setBusy(false); } }
  }
  function closeEditor() {
    if (busy || exporting || !confirmLeave()) return;
    pendingUkc.current.clear(); clearRecovery(data); setProjectPortsContext(null); setEditing(false); setDirty(false); setDocumentsContext(null); setNotice(''); setIssues([]); setError('');
    window.requestAnimationFrame(() => { if (editorOpener.current?.isConnected) editorOpener.current.focus(); });
  }
  function showDocuments() {
    setStep(0); setDocumentsContext({ client, account: data ? recoveryKey(data) : '' }); setMobilePane('form');
    window.requestAnimationFrame(() => formPane.current?.querySelector<HTMLElement>('#sea-operation-documents-panel h3')?.focus());
  }
  function changeStep(index: number) {
    setDocumentsContext(null); setStep(index); setMobilePane('form');
    window.requestAnimationFrame(() => formPane.current?.querySelector<HTMLElement>(`#sea-operation-step-${index} h2`)?.focus());
  }
  function revealFormFeedback() {
    setMobilePane('form');
    window.requestAnimationFrame(() => formPane.current?.querySelector<HTMLElement>('[role="alert"]')?.focus());
  }
  const remember = (saved: SeaOperationRecord) => {
    clearRecovery(data);
    setRecord(saved); setDraft(saved.status === 'draft' && saved.canEdit ? defaultSeaOperationUkcModes(saved.draft) : saved.draft); setDirty(false);
    setMapRecord(current => current?.id === saved.id ? saved : current);
    setProjectPortsContext(saved.projectPorts && data ? { client, account: recoveryKey(data), ports: saved.projectPorts, projectIsTowage: saved.projectIsTowage } : null);
    const ports = saved.projectPorts;
    if (ports && data && currentClient.current === client && loadedAccount.current === recoveryKey(data)) {
      const refreshPorts = <T extends SeaOperationPlanningChoice,>(choice: T): T => choice.projectId === ports.projectId
        ? { ...choice, vessel: { ...choice.vessel, departurePort: ports.departurePort, arrivalPort: ports.arrivalPort } } : choice;
      setPlanning(current => current ? { ...current, choices: current.choices.map(refreshPorts),
        ...(current.selectedContext ? { selectedContext: { ...current.selectedContext, choices: current.selectedContext.choices.map(refreshPorts) } } : {}) } : current);
    }
    setData((current) => current ? { ...current, records: [ ...(saved.supersededById ? [] : [saved]), ...current.records.filter((item) => item.id !== saved.id)] } : current);
  };
  async function open(item: Pick<SeaOperationRecord, 'id'>) {
    if (!confirmLeave()) return;
    if (mapDirty || mapSelectionId !== item.id) clearMapSelection();
    allowAutomaticMission.current = false;
    editorOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const request = ++loadSequence.current;
    setBusy(true); setError(''); setNotice(''); setIssues([]);
    try { const loaded = await fetchSeaOperationDetail(client, item.id); if (request === loadSequence.current && actionContext.current.client === client) {
      setWeatherRequests({ client, statuses: {} });
      pendingUkc.current.clear(); setUkcRequests({ client, statuses: {} });
      remember(loaded);
      if (loaded.status !== 'signed' && loaded.canEdit) {
        const vessel = data?.vessels.find((source) => String(source.id) === loaded.draft.vessel.id);
        const updatedVessel = captureVesselDraft(captureVesselMatrix(loaded.draft, vessel), vessel);
        const { levels, pending, unavailable } = latestNavigation.current;
        const prepared = captureSeaOperationWaypointDescriptions(pending || unavailable ? updatedVessel
          : captureRouteEtas(updatedVessel, data?.vessels, levels, loaded.projectIsTowage));
        if (prepared !== loaded.draft) { setDraft(defaultSeaOperationUkcModes(prepared)); setDirty(true); setNotice('Les données du navire ont été actualisées pour cette préparation. Enregistrez pour les conserver.'); }
      }
      setPlanning(null); setPlanningDate(seaOperationContextDate(loaded.draft) || loaded.draft.vessel.etd.slice(0, 10) || seaOperationToday()); setEditing(true); setDocumentsContext(null); setStep(0); setMobilePane('form');
    } }
    catch (reason) { if (request === loadSequence.current && actionContext.current.client === client) setError(errorMessage(reason)); }
    finally { if (request === loadSequence.current && actionContext.current.client === client) setBusy(false); }
  }
  function create() {
    if (!confirmLeave()) return;
    clearMapSelection();
    allowAutomaticMission.current = true;
    editorOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    clearRecovery(data);
    ++loadSequence.current;
    setWeatherRequests({ client, statuses: {} });
    pendingUkc.current.clear(); setUkcRequests({ client, statuses: {} });
    setRecord(null); setProjectPortsContext(null); setDraft(newSeaOperation()); setPlanningDate(seaOperationToday()); setPlanning(null); setDirty(false); setEditing(true); setDocumentsContext(null); setStep(0); setMobilePane('form'); setError(''); setNotice(''); setIssues([]);
  }
  function requestRecordAction(kind: RecordAction['kind'], item: SeaOperationRecord) {
    if (!data || busy || exporting || mutationRunning.current || recordAction
      || (kind === 'revise' ? item.status !== 'signed' || !item.canRevise : !item.canDelete)) return;
    if (!confirmLeave()) return;
    if (kind === 'delete' || mapDirty || mapSelectionId !== item.id) clearMapSelection();
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    editorOpener.current = opener?.closest('.so-record-entry')?.querySelector<HTMLButtonElement>('.so-record') || opener;
    setRecordActionError(''); setRecordAction({ kind, record: item, client, account: recoveryKey(data) });
  }
  async function confirmRecordAction() {
    const action = recordAction;
    if (!action || mutationRunning.current || busy || exporting || action.client !== client
      || action.account !== actionContext.current.account
      || (action.kind === 'revise' ? !action.record.canRevise : !action.record.canDelete)) return;
    mutationRunning.current = true;
    const request = ++recordActionSequence.current;
    ++loadSequence.current;
    pendingWeather.current.clear();
    pendingUkc.current.clear();
    setBusy(true); setRecordActionError('');
    const isCurrent = () => request === recordActionSequence.current && actionContext.current.client === action.client
      && actionContext.current.account === action.account;
    try {
      if (action.kind === 'revise') {
        const revised = await reviseSeaOperation(action.client, { id: action.record.id, version: action.record.version });
        if (!isCurrent()) return;
        remember(revised);
        if (mapSelectionId === action.record.id) { setMapSelectionId(revised.id); setMapRecord(revised); }
        setData((current) => current ? { ...current, records: current.records.filter((item) => item.id !== action.record.id) } : current);
        setPlanningDate(seaOperationContextDate(revised.draft) || revised.draft.vessel.etd.slice(0, 10) || seaOperationToday());
        allowAutomaticMission.current = false;
        setPlanning(null); setEditing(true); setDocumentsContext(null); setStep(0); setMobilePane('form'); setIssues([]); setError('');
        setNotice('Nouvelle préparation créée. La version signée précédente reste conservée. Le Capitaine devra signer cette nouvelle fiche.');
      } else {
        await deleteSeaOperation(action.client, { id: action.record.id, version: action.record.version });
        if (!isCurrent()) return;
        setData((current) => current ? { ...current, records: current.records.filter((item) => item.id !== action.record.id) } : current);
        if (record?.id === action.record.id) {
          clearRecovery(data); setRecord(null); setProjectPortsContext(null); setEditing(false); setDirty(false); setIssues([]);
        }
        setError(''); setNotice('Opération supprimée du registre.');
      }
      setRecordAction(null);
    } catch (reason) {
      if (isCurrent()) setRecordActionError(errorMessage(reason));
    } finally {
      if (isCurrent()) { mutationRunning.current = false; setBusy(false); }
    }
  }
  async function save(sign = false) {
    if (busy || formSaveWaitingForNavigation) return;
    const matrixSource = selectedMission?.vessel.id !== draft.vessel.id || selectedMission?.vessel.weatherMatrix === undefined
      ? data?.vessels.find(vessel => String(vessel.id) === draft.vessel.id) : selectedMission.vessel;
    const vessel = data?.vessels.find((source) => String(source.id) === draft.vessel.id);
    let prepared = captureSeaOperationRadios(captureSeaOperationWaypointDescriptions(captureFormRouteEtas(captureVesselDraft(captureVesselMatrix(draft, matrixSource), vessel))));
    const validation = validateSeaOperation(prepared, sign ? prepared.decision || 'GO' : 'DRAFT');
    if (validation.length) { setError(''); setIssues(validation); setDocumentsContext(null); setStep(sign ? 3 : step); revealFormFeedback(); return; }
    // Date a legacy HH:mm only when the voyage admits one calendar day, then
    // capture the forecasts for that explicit date and show it for confirmation.
    if (sign && prepared.decision === 'GO' && prepared.waypoints.some(point => point.eta.length === 5)) {
      const { points } = seaOperationRouteSchedule(prepared);
      prepared = { ...prepared, waypoints: prepared.waypoints.map((point, index) => point.eta === points[index].eta
        ? point : updateSeaOperationWaypoint(point, { eta: points[index].eta })) };
    }
    setBusy(true); setError(''); setIssues([]); setNotice('');
    const sequence = loadSequence.current;
    try {
      const weatherErrors = new globalThis.Map<string, string>();
      const ukcWarnings = new globalThis.Map<string, string>();
      const weatherCaptured = await captureSeaOperationValidationWeather(client, prepared, { preview: previewMode, missingOnly: !sign,
        ...(sign ? { onError: (point, message) => { weatherErrors.set(point.id, message); } } : {}) });
      if (sequence !== loadSequence.current || weatherEditor.current.client !== client || !weatherEditor.current.editing) return;
      const ukcErrors: string[] = [];
      let captured = await captureSeaOperationValidationUkc(client, weatherCaptured, { preview: previewMode, missingOnly: !sign,
        onError: (point, message) => {
          ukcWarnings.set(point.id, message);
          ukcErrors.push(`Point ${point.number || point.id} : ${message}`);
          if (sequence !== loadSequence.current || weatherEditor.current.client !== client || !weatherEditor.current.editing) return;
          const key = ukcRequestKey(seaOperationUkcReference(weatherCaptured), point);
          setUkcRequests(previous => ({ client, statuses: { ...(previous.client === client ? previous.statuses : {}), [key]: { loading: false, error: message } } }));
        } });
      if (sequence !== loadSequence.current || weatherEditor.current.client !== client || !weatherEditor.current.editing) return;
      // A silent request may finish while save-time requests are busy. Preserve its compatible result.
      const queued = [...pendingUkc.current.values()]; pendingUkc.current.clear();
      for (const entry of queued) if (entry.sourceClient === client) captured = retainSeaOperationUkc(captured, entry.capture, entry.context);
      const portLevels = pendingPortLevels.current;
      pendingPortLevels.current = {};
      for (const role of ['departure', 'arrival'] as const) {
        const entry = portLevels[role];
        if (entry?.sequence === sequence) captured = retainPortWaterLevel(captured, role, entry.level);
      }
      captured = { ...captured, vessel: cleanPortWaterLevels(captured.vessel) };
      captured = captureSeaOperationUkcThresholds(captured);
      const beforeSave = sign ? validateSeaOperation(captured, captured.decision || 'GO') : [];
      if (beforeSave.length) {
        setDraft(captured); setDirty(true); setIssues([...beforeSave, ...ukcErrors]); setDocumentsContext(null); setStep(3); revealFormFeedback(); return;
      }
      const saved = projectPorts
        ? await saveSeaOperation(client, captured, record || undefined, projectPorts)
        : await saveSeaOperation(client, captured, record || undefined);
      if (sequence !== loadSequence.current || weatherEditor.current.client !== client || !weatherEditor.current.editing) return;
      const recordedWeatherKeys = new Set(saved.draft.waypoints.filter((point) => waypointWeatherSnapshot(point))
        .map(point => weatherRequestKey(seaOperationWeatherReference(saved.draft), point)));
      setWeatherRequests((previous) => {
        if (previous.client !== client) return previous;
        const entries = Object.entries(previous.statuses).filter(([key]) => !recordedWeatherKeys.has(key));
        return entries.length === Object.keys(previous.statuses).length ? previous : { client, statuses: Object.fromEntries(entries) };
      });
      const savedUkcReference = seaOperationUkcReference(saved.draft);
      const recordedUkcKeys = new Set(saved.draft.waypoints.filter(point => waypointUkcSnapshot(point, savedUkcReference)?.status === 'available')
        .map(point => ukcRequestKey(savedUkcReference, point)));
      setUkcRequests(previous => previous.client === client ? { client, statuses: Object.fromEntries(Object.entries(previous.statuses).filter(([key]) => !recordedUkcKeys.has(key))) } : previous);
      remember(saved);
      // The server owns the vessel draught. Reuse its canonical value on the next calculation/save.
      if (saved.status === 'draft' && saved.draft.vessel.draftMeters !== undefined) setData(current => current ? { ...current,
        vessels: current.vessels.map(vessel => String(vessel.id) === saved.draft.vessel.id ? { ...vessel, draftMeters: saved.draft.vessel.draftMeters } : vessel) } : current);
      if (sign) {
        const afterSave = validateSeaOperation(saved.draft, saved.draft.decision || 'GO');
        if (afterSave.length) {
          setIssues(afterSave); setDocumentsContext(null); setStep(3); setNotice('Le brouillon est enregistré. Complétez les données signalées avant de signer.');
          revealFormFeedback(); return;
        }
        if (actionContext.current.accessKey !== accessKey) return;
        if (saved.draft.decision !== draft.decision || !saved.draft.decision) {
          setError('La décision enregistrée a changé. Vérifiez le brouillon avant de le signer.'); revealFormFeedback(); return;
        }
        setReview({ client, accessKey, sequence, saved, previous: draft, weatherErrors, ukcErrors: ukcWarnings });
      } else setNotice('Brouillon enregistré.');
    } catch (reason) { if (sequence === loadSequence.current && weatherEditor.current.client === client) { setError(errorMessage(reason)); revealFormFeedback(); } }
    finally { if (sequence === loadSequence.current && weatherEditor.current.client === client) setBusy(false); }
  }
  const reviewCurrent = review && review.client === client && review.accessKey === accessKey
    && review.sequence === loadSequence.current && editing && currentAccess;
  const canConfirmReview = Boolean(reviewCurrent && !saving && canSign && editable && !dirty
    && record === review.saved && record?.status === 'draft' && record.canSign);
  async function confirmSignature() {
    if (!review || !canConfirmReview || mutationRunning.current) return;
    const { saved, sequence } = review;
    const isCurrent = () => sequence === loadSequence.current && actionContext.current.client === client
      && actionContext.current.accessKey === accessKey && weatherEditor.current.editing;
    mutationRunning.current = true;
    setReview(null); setBusy(true);
    try {
      const finalized = await signSeaOperation(client, saved, saved.draft.signature.captainName, saved.draft.signature.acknowledged);
      if (!isCurrent()) return;
      remember(finalized); setNotice('Décision du Capitaine signée et enregistrée. La fiche est figée.');
    } catch (reason) {
      if (isCurrent()) { setError(errorMessage(reason)); revealFormFeedback(); }
    } finally {
      if (sequence === loadSequence.current && actionContext.current.client === client) { mutationRunning.current = false; setBusy(false); }
    }
  }
  async function refreshWeatherHistory() {
    if (!record || record.status !== 'signed' || historyLoading) return;
    const operationId = record.id;
    const sequence = loadSequence.current;
    setHistoryLoading(true);
    try {
      const points = await fetchSeaOperationWeatherObservations(client, operationId);
      if (sequence === loadSequence.current && weatherEditor.current.client === client) setRecord((value) =>
        value?.id === operationId ? { ...value, weatherObservations: points, weatherHistoryError: undefined } : value);
    } catch {
      if (sequence === loadSequence.current && weatherEditor.current.client === client) setRecord((value) =>
        value?.id === operationId ? { ...value, weatherHistoryError: 'Les mesures météo enregistrées sont temporairement indisponibles. Réessayez leur lecture.' } : value);
    } finally { setHistoryLoading(false); }
  }
  async function exportPdf() {
    if (!record || dirty || exporting) return;
    setExportingPdf(true); setError('');
    try {
      const signatureImage = await loadSeaOperationSignature(client, record);
      await exportSeaOperationPdf(record, { signatureImage });
    } catch (reason) { setError(errorMessage(reason)); revealFormFeedback(); }
    finally { setExportingPdf(false); }
  }
  async function exportSelectedPdf(item: SeaOperationRecord, sections: readonly SeaOperationPdfSection[]) {
    if (busy || exporting || !sections.length || item.id !== latestMapRecord.current?.id
      || item.version !== latestMapRecord.current.version) return;
    const selection = mapLoadSequence.current;
    const isCurrent = () => selection === mapLoadSequence.current && actionContext.current.client === client
      && actionContext.current.accessKey === accessKey;
    setExportingPdf(true); setError('');
    try {
      const projectId = item.draft.planning?.projectId;
      const [signatureImage, documents] = await Promise.all([
        sections.includes('decision') ? loadSeaOperationSignature(client, item) : null,
        sections.includes('documents') && projectId ? fetchSeaOperationProjectDocuments(client, projectId) : [],
      ]);
      if (isCurrent()) await exportSeaOperationPdf(item, { sections, documents, signatureImage }, isCurrent);
    } catch (reason) { if (isCurrent()) setError(errorMessage(reason)); }
    finally { setExportingPdf(false); }
  }
  const records = (data?.records || []).filter((item) => {
    const matches = `${item.draft.project} ${item.draft.client} ${item.draft.vessel.name}`.toLocaleLowerCase('fr').includes(search.toLocaleLowerCase('fr'));
    return matches && (status === 'all' || (status === 'draft' ? item.status === 'draft' : item.status === 'signed' && item.draft.decision === status));
  });
  const exportableRecords = records.filter(hasSeaOperationConsumption);

  async function exportConsumption() {
    if (busy || exporting || consumptionExportRequest.current || !data) return;
    const request = { client, accessKey };
    consumptionExportRequest.current = request;
    const isCurrent = () => consumptionExportRequest.current === request && actionContext.current.client === request.client
      && actionContext.current.accessKey === request.accessKey;
    setExportingConsumption(true); setError(''); setNotice('');
    try {
      const [readings, history] = await Promise.all([
        fetchSeaOperationConsumptionExport(client, exportableRecords.map(item => item.id)),
        fetchSeaOperationConsumptionHistory(client),
      ]);
      if (!isCurrent()) return;
      const byId = new globalThis.Map(readings.map(reading => [reading.operationId, reading.record]));
      const rows = exportableRecords.flatMap(operation => {
        const consumption = byId.get(operation.id);
        return consumption ? [{ operation, consumption }] : [];
      });
      if (!data.vessels.length && !rows.length && !history.rozel.length && !history.suroit.length && !history.rozelGauge.length) {
        setNotice('Aucun relevé de consommation enregistré pour les opérations affichées.');
        return;
      }
      const { buildSeaOperationConsumptionWorkbook } = await import('./seaOperationConsumptionWorkbook');
      const blob = await buildSeaOperationConsumptionWorkbook(rows, history, data.vessels);
      if (!isCurrent()) return;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `SeaPilot - Consommations - ${seaOperationToday()}.xlsx`;
      try { link.click(); }
      finally { setTimeout(() => URL.revokeObjectURL(link.href), 1000); }
    } catch (reason) {
      if (isCurrent()) setError(errorMessage(reason));
    } finally {
      if (consumptionExportRequest.current === request) {
        consumptionExportRequest.current = null;
        setExportingConsumption(false);
      }
    }
  }

  const hasRecordDialog = Boolean(recordAction || consumptionDialog || fuelDialog);
  return <div className="so-page"><div className="so-screen" inert={hasRecordDialog || undefined} aria-hidden={hasRecordDialog || undefined}>
    <header className="so-heading sp-module-header"><div className="so-title"><span className="so-icon"><Map size={26} /></span><div><span className="so-eyebrow">OPÉRATIONS · OPE-FOR-10-C</span><h1>Opération en Mer</h1><p>Préparer la mission, vérifier les conditions et consigner la décision du Capitaine.</p></div></div></header>
    <ModuleRibbon ariaLabel="Commandes Opération en Mer" singleRow>
      <ModuleRibbonGroup label="Opérations">
        <ModuleRibbonCommand disabled={busy || exporting || !data || !currentAccess} icon={<Plus size={22} />} label="Nouvelle opération" onClick={create} />
      </ModuleRibbonGroup>
      <ModuleRibbonGroup label="Fuel">
        <ModuleRibbonCommand disabled={editing || busy || exporting || !data || !currentAccess || !fleetFuel.rows}
          icon={<Fuel size={22} aria-hidden="true" />} label="Soutes" onClick={() => setFuelAction({ client, accessKey })} />
        <ModuleRibbonCommand disabled={busy || exporting || !data || !currentAccess}
          icon={<img src="/icons/microsoft-excel.svg" width={22} height={22} alt="" />}
          label={exportingConsumption ? 'Export en cours…' : 'Export Excel'} aria-busy={exportingConsumption}
          title="Exporter les relevés et l’historique disponibles au format Microsoft Excel" onClick={() => void exportConsumption()} />
      </ModuleRibbonGroup>
    </ModuleRibbon>
    {!editing && error && <div className="so-alert so-danger" tabIndex={-1} role="alert"><AlertTriangle size={19} /><span>{error}</span>{!data && <button onClick={() => { setError(''); void fetchSeaOperationData(client).then(applyData).catch((reason: unknown) => setError(errorMessage(reason))); }}>Réessayer</button>}</div>}
    {!editing && notice && <div className="so-alert so-success" role="status"><CheckCircle2 size={18} />{notice}</div>}
    {(!data || !currentAccess) && !error && <p role="status">Chargement des opérations en mer…</p>}
    {data && currentAccess && <>
      <SeaOperationFleetFuel key={accessKey} {...fleetFuel} client={client} onOpenTankStability={openTankStability}
        historyRefresh={consumptionRefresh} averages={registerConsumptionState?.result?.vesselAverages}
        averagesError={registerConsumptionState?.error} onRetryAverages={() => setConsumptionRefresh(value => value + 1)} />
      <div className="so-register-workspace"><section className="so-register sp-panel"><header><div><h2>Registre des opérations</h2><p>Sélectionnez une opération pour consulter sa carte, sa fiche ou ses documents.</p></div><div className="so-filters sp-filters"><label className="so-search"><Search size={17} /><input aria-label="Rechercher une opération" placeholder="Projet, client ou navire…" value={search} onChange={(event) => setSearch(event.target.value)} /></label><select aria-label="Filtrer par état" value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">Tous les états</option><option value="draft">Brouillons</option><option value="GO">GO signés</option><option value="NO_GO">NO GO signés</option></select></div></header>
      {records.length ? <SeaOperationRegisterTree records={records} vessels={sortedVessels} selectedId={mapSelectionId}
        disabled={busy || exporting} consumption={completedOperationIds}
        filterKey={search.trim() || status !== 'all' ? JSON.stringify([search.trim(), status]) : undefined}
        onSelect={selectMapOperation} onConsumption={openConsumption} onDelete={item => requestRecordAction('delete', item)} /> : <div className="so-empty"><Compass size={42} /><h3>{search || status !== 'all' ? 'Aucune opération correspondante' : 'Préparez votre première opération en mer'}</h3><p>Renseignez la mission puis les contrôles du formulaire GO / NO GO.</p>{!search && status === 'all' && <button onClick={create}><Plus size={16} />Créer une opération</button>}</div>}</section>
      <div id="sea-operation-register-map" className="so-register-map-pane" aria-busy={mapLoading}>
        {mapLoading ? <p className="so-map-loading" role="status">Chargement de la carte de l’opération…</p> : null}
        {mapError ? <div className="so-alert so-danger" role="alert"><span>{mapError}</span><button type="button" className="so-secondary" onClick={() => { const item = data.records.find(value => value.id === mapSelectionId); if (item) void selectMapOperation(item); }}>Réessayer</button></div> : null}
        <SeaOperationRegisterPane key={`${accessKey}:${mapSelectionId || ''}`} client={client} accessKey={accessKey} operationId={mapSelectionId || ''} canManageDocuments={canManageProjectDocuments} record={mapRecord} disabled={busy || exporting || mapLoading}
          maxSpeedKnots={data.vessels.find(value => String(value.id) === mapRecord?.draft.vessel.id)?.maxSpeedKnots}
          navigationSpeedKnots={mapNavigationSpeedKnots} navigationSpeedPending={mapNavigationPending} navigationSpeedUnavailable={navigationUnavailable}
          consumptionRefresh={consumptionRefresh}
          savedConsumption={savedConsumption}
          onSave={saveMapOperation} onDirtyChange={setMapDirty}
          onOpen={item => void open(item)}
          onModify={item => item.status === 'draft' ? void open(item) : requestRecordAction('revise', item)}
          onDownload={(item, sections) => void exportSelectedPdf(item, sections)} />
      </div></div>
      <p className="so-source">Référence : formulaire « GO / NO GO – Opération en Mer », OPE-FOR-10-C.</p>
    </>}

    {editing && currentAccess && <div className="so-editor-modal"><AppDialog
      size="fullscreen"
      title={record ? 'Fiche Opération en Mer' : 'Nouvelle opération en mer'}
      eyebrow={signed ? 'CONSULTATION' : record ? 'PRÉPARATION' : 'CRÉATION'}
      description={`${draft.project || 'Opération sans titre'} · OPE-FOR-10-C`}
      isBusy={busy || exporting}
      onClose={closeEditor}
      footer={<div className="so-dialog-footer">
        <div className="so-footer-state">{(documentsOpen || step > 0) && <button className="sp-button sp-button--secondary so-secondary" disabled={busy} onClick={() => changeStep(documentsOpen ? 0 : step - 1)}><ArrowLeft size={16} />Précédent</button>}<span>{exporting ? 'Export du PDF…' : busy ? 'Enregistrement…' : formSaveWaitingForNavigation && editable ? 'Chargement des vitesses de navigation…' : dirty ? 'Modifications non enregistrées' : signed ? 'Décision signée et figée' : record ? `Version ${record.version} enregistrée` : 'Brouillon à compléter'}</span></div>
        <div className="so-footer-actions"><button className="sp-button sp-button--secondary so-secondary so-footer-cancel" disabled={busy} onClick={closeEditor}>{signed || !editable ? 'Fermer' : 'Annuler'}</button>
          {record?.canRevise && signed && <button type="button" className="sp-button sp-button--secondary so-secondary" disabled={busy || exporting} onClick={() => requestRecordAction('revise', record)}><Pencil size={16} />Modifier cette fiche</button>}
          {record?.canDelete && !dirty && <button type="button" className="sp-button sp-button--secondary so-secondary so-delete-record" disabled={busy || exporting} onClick={() => requestRecordAction('delete', record)}><Trash2 size={16} />Supprimer cette fiche</button>}
          {record && !dirty && <button className="sp-button sp-button--secondary so-secondary" disabled={busy || exporting} onClick={() => void exportPdf()}><FileDown size={16} />Exporter le PDF</button>}
          {record && !dirty && <button className="sp-button sp-button--secondary so-secondary so-footer-print" disabled={busy || exporting} onClick={() => window.print()}><Printer size={16} />Imprimer la fiche</button>}
          {editable && !signed && <button className="sp-button sp-button--secondary so-secondary" disabled={busy || formSaveWaitingForNavigation} onClick={() => void save()}><Save size={16} />Enregistrer le brouillon</button>}
          {step < STEPS.length - 1 ? <button className="sp-button sp-button--primary" disabled={busy} onClick={() => changeStep(step + 1)}>Suivant<ChevronRight size={16} /></button> : !signed && <button className="sp-button sp-button--primary" disabled={busy || formSaveWaitingForNavigation || !editable || !canSign || !draft.decision} onClick={() => void save(true)}><CheckCircle2 size={17} />Signer la décision {draft.decision === 'NO_GO' ? 'NO GO' : draft.decision}</button>}
        </div>
      </div>}
    >
      <div className="so-editor-workspace">
        <aside className="so-wizard-sidebar" aria-label="Parcours de l’opération"><span className="so-wizard-eyebrow">PARCOURS OPÉRATION</span><strong>{draft.vessel.name || 'Opération en Mer'}</strong><small>Préparation GO / NO GO</small>
          <nav className="so-wizard-steps" aria-label="Étapes de la préparation">{STEPS.map((label, index) => { const Icon = STEP_ICONS[index]; return <Fragment key={label}><button type="button" aria-controls={`sea-operation-step-${index}`} aria-current={!documentsOpen && step === index ? 'step' : undefined} className={!documentsOpen && step === index ? 'is-active' : ''} onClick={() => changeStep(index)}><b>{index + 1}</b><Icon aria-hidden="true" size={20} /><span><strong>{label}</strong><small>{STEP_DETAILS[index]}</small></span></button>{index === 0 && <button type="button" aria-label="Documents" aria-controls="sea-operation-documents-panel" aria-current={documentsOpen ? 'page' : undefined} className={`so-wizard-documents ${documentsOpen ? 'is-active' : ''}`} onClick={showDocuments}><span aria-hidden="true" /><FileText aria-hidden="true" size={20} /><span><strong>Documents</strong><small>Pièces du projet</small></span></button>}</Fragment>; })}</nav>
          <p className="so-wizard-note"><Anchor aria-hidden="true" size={17} /><span>La décision est signée par le Capitaine affecté au navire.</span></p>
        </aside>
        <div className="so-mobile-switch" hidden={!compactLayout} role="group" aria-label="Affichage de la fiche"><button aria-pressed={mobilePane === 'form'} onClick={() => setMobilePane('form')}><FileText size={16} />Saisie</button><button aria-pressed={mobilePane === 'preview'} onClick={() => setMobilePane('preview')}><Eye size={16} />Aperçu et complétude</button></div>
        <div className="so-editor-form-pane" hidden={compactLayout && mobilePane === 'preview'} ref={formPane}>
          <div className="so-editor-summary"><strong>{draft.project || 'Opération sans titre'}</strong><span>{draft.client || 'Client à renseigner'}</span><div><span className={`so-badge ${signed ? draft.decision === 'GO' ? 'is-go' : 'is-nogo' : ''}`}>{signed ? draft.decision === 'GO' ? 'GO signé' : 'NO GO signé' : 'Brouillon'}</span>{record && <small>Version {record.version} · {formatDate(record.updatedAt)}</small>}</div></div>
          {record?.previousRevisionId && <button type="button" className="sp-button sp-button--secondary so-secondary so-revision-link" disabled={busy || exporting} onClick={() => void open({ id: record.previousRevisionId! })}>Version précédente signée</button>}
          {record?.supersededById && <div className="so-revision-history"><p>Cette version signée est conservée dans l’historique.</p><button type="button" className="sp-button sp-button--secondary so-secondary" disabled={busy || exporting} onClick={() => void open({ id: record.supersededById! })}>Version suivante</button></div>}
          {error && <div className="so-alert so-danger" tabIndex={-1} role="alert"><AlertTriangle size={18} /><span>{error}</span></div>}
          {notice && <div className="so-alert so-success" role="status"><CheckCircle2 size={18} />{notice}</div>}
          {issues.length > 0 && <div className="so-alert so-danger" tabIndex={-1} role="alert"><div><strong>La fiche doit être complétée</strong><ul>{issues.map((issue) => <li key={issue}>{issue}</li>)}</ul></div></div>}
      <div className="so-form" hidden={documentsOpen}>
        <fieldset className="so-form-fields" disabled={formLocked}>
        <section id="sea-operation-step-0" hidden={step !== 0} className={`so-panel so-armament-panel ${step === 0 ? 'is-active' : ''}`} aria-label="Préparation de l’Armement">
          <div className="so-section-title"><b aria-hidden="true">1</b><div><h2 tabIndex={-1}>Préparation de l’Armement</h2><p>Informations opérationnelles et organisation de la mission.</p></div></div>
          <div className="so-grid so-armament-grid">
            <Field label="Date de l’opération"><input type="date" autoFocus={!record} value={planningDate} onChange={(event) => changePlanningDate(event.target.value)} /></Field>
            <Field label="Projet"><select value={draft.transit ? '__transit' : draft.planning?.operationId ? seaOperationPlanningChoiceKey(draft.planning) : draft.project ? '__existing' : ''} disabled={planningLoading} onChange={(event) => selectMission(event.target.value)}><option value="">{planningLoading ? 'Chargement du planning…' : 'Choisir un projet du planning'}</option><option value="__transit">Transit</option>{draft.project && !draft.planning?.operationId && !draft.transit && <option value="__existing">{draft.project}</option>}{draft.planning?.operationId && !selectedWindowMission && <option value={seaOperationPlanningChoiceKey(draft.planning)}>{retainedPlanningLabel(draft)}</option>}{planning?.choices.map((choice) => <option key={seaOperationPlanningChoiceKey(choice)} value={seaOperationPlanningChoiceKey(choice)}>{seaOperationPlanningChoiceLabel(choice)}</option>)}</select></Field>
            {planning && <p className="so-help so-wide">Projets planifiés du {planningDateLabel(planning.startDate)} au {planningDateLabel(planning.endDate)} inclus.</p>}
            {planningError && <p className="so-planning-status so-wide" role="alert">{planningError}</p>}
            {!planningLoading && !planningError && planning?.choices.length === 0 && <p className="so-planning-status so-wide" role="status">Aucun projet planifié entre aujourd’hui et J+3 inclus.</p>}
            <Field label="Client" wide><select value={selectedClientValue} disabled={clientLocked} onChange={event => selectClient(event.target.value)}><option value="">Choisir un client</option>{clientLocked && draft.client && <option value="__retained">{draft.client}</option>}{!clientLocked && draft.client && !draft.clientId && <option value="__existing">{draft.client}</option>}{!clientLocked && draft.clientId && !data?.clients?.some(item => item.id === draft.clientId) && <option value={draft.clientId}>{draft.client}</option>}{data?.clients?.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
            {clientLocked && recordedClientLocked && <p className="so-help so-wide">Client conservé avec la fiche.</p>}
            <Field label="Coordonnées du client" wide><textarea rows={Math.min(10, Math.max(3, formatClientContactLines(draft.clientContact).split('\n').length))} value={formatClientContactLines(draft.clientContact)} onChange={(event) => update({ clientContact: event.target.value })} /></Field>
            <Field label="Description de l’opération" wide><textarea rows={2} value={draft.description} onChange={(event) => update({ description: event.target.value })} /></Field>
          </div>
          {linkedToPlanning && <p className="so-help">Données du projet et du planning sélectionnés. Les informations du voyage restent modifiables. Un changement de mission réinitialise les contrôles et la décision.</p>}
          {draft.transit && <p className="so-help">Transit : renseignez librement le client, le navire et le voyage.</p>}
          <div className="so-armament-personnel-heading"><h3>Personnel spécial à embarquer</h3><button className="so-secondary sp-button sp-button--secondary" onClick={() => update({ specialPersonnel: [...draft.specialPersonnel, { name: '', phone: '' }] })}><Plus size={15} />Ajouter une personne</button></div>{draft.specialPersonnel.map((person, index) => <div className="so-contact" key={index}><Field label={`Prénom NOM ${index + 1}`}><input value={person.name} onChange={(event) => update({ specialPersonnel: draft.specialPersonnel.map((row, i) => i === index ? { ...row, name: event.target.value } : row) })} /></Field><Field label={`Téléphone ${index + 1}`}><input type="tel" value={person.phone} onChange={(event) => update({ specialPersonnel: draft.specialPersonnel.map((row, i) => i === index ? { ...row, phone: event.target.value } : row) })} /></Field><button type="button" className="so-secondary sp-button sp-button--secondary" aria-label={`Retirer la personne ${index + 1}`} onClick={() => update({ specialPersonnel: draft.specialPersonnel.filter((_, i) => i !== index) })}><Trash2 size={16} /></button></div>)}
          <h3>Demande d’attribution de poste à quai (DAPAQ)</h3>
          <details className="so-armament-help">
            <summary>Consignes DAPAQ</summary>
            <p className="so-help">Caen, Le Havre, Dieppe et Rouen : préparation dans NOMADE par l’Armement ou le Capitaine. Autres ports : transmission par mail à la Capitainerie.</p>
          </details>
          <div className="so-grid so-armament-grid">
            <Field label="Préparée par">
              <ChoiceControl label="Préparée par" value={draft.dapaq.preparedBy} onChange={preparedBy => update(current => ({
                dapaq: {
                  ...current.dapaq,
                  preparedBy: preparedBy as SeaOperationPayload['dapaq']['preparedBy'],
                  method: preparedBy === 'client' ? 'not_applicable' : current.dapaq.method,
                },
              }))} options={[
                { value: 'armament', label: 'Armement' },
                { value: 'captain', label: 'Capitaine' },
                ...(draft.dapaq.method !== 'nomade' ? [{ value: 'agent', label: 'Agent consignataire' }] : []),
                { value: 'client', label: 'Client' },
              ]} />
            </Field>
            <Field label="Mode de déclaration">
              <ChoiceControl label="Mode de déclaration" value={draft.dapaq.method} onChange={method => update(current => ({
                dapaq: {
                  ...current.dapaq,
                  method: method as SeaOperationPayload['dapaq']['method'],
                  preparedBy: method === 'nomade' && current.dapaq.preparedBy === 'agent' ? '' : current.dapaq.preparedBy,
                },
              }))} options={[
                { value: 'nomade', label: 'NOMADE' },
                { value: 'email', label: 'Mail à la Capitainerie' },
                { value: 's_wing', label: 'S-WING' },
                { value: 'not_applicable', label: 'Non applicable' },
              ].map(option => ({ ...option, disabled: draft.dapaq.preparedBy === 'client' }))} />
            </Field>
            {draft.dapaq.preparedBy === 'agent' && <>
              <Field label="Nom de l’agent consignataire"><input value={draft.dapaq.agentName} onChange={(event) => update({ dapaq: { ...draft.dapaq, agentName: event.target.value } })} /></Field>
              <Field label="Coordonnées de l’agent"><input value={draft.dapaq.agentContact} onChange={(event) => update({ dapaq: { ...draft.dapaq, agentContact: event.target.value } })} /></Field>
            </>}
          </div>
          <h3>Navire et voyage</h3><div className="so-grid so-armament-grid">
            <Field label="Navire"><select value={draft.vessel.id ?? ''} onChange={event => { const vessel = data?.vessels.find(item => String(item.id) === event.target.value); vesselUpdate({ id: vessel ? String(vessel.id) : '', name: vessel?.name || '', registrationImo: vessel?.registrationImo || '' }); }}><option value="">Choisir un navire</option>{sortedVessels.map(vessel => <option key={vessel.id} value={vessel.id}>{vessel.name}</option>)}</select></Field>
            <Field label="Immatriculation / IMO"><input readOnly={Boolean(draft.vessel.id && data?.vessels.some(item => String(item.id) === draft.vessel.id))} value={draft.vessel.registrationImo} onChange={event => vesselUpdate({ registrationImo: event.target.value })} /></Field>
            <Field label="Prénom NOM du Capitaine" wide>{linkedToCaptainContext && (captains?.length || 0) > 1 ? <select value={captainPersonId || ''} onChange={event => selectCaptain(event.target.value)}><option value="">Choisir le Capitaine affecté</option>{captains?.map(captain => <option value={captain.personId} key={captain.personId}>{captain.name} · {captain.functionLabel}</option>)}</select> : <input readOnly={linkedToCaptainContext} value={draft.vessel.captainName} onChange={event => vesselUpdate({ captainName: event.target.value })} />}</Field>
            {linkedToCaptainContext && contextDate && <p className="so-help so-wide">Capitaine affecté au navire le {planningDateLabel(contextDate)} · fonctions temporaires prises en compte.</p>}
            {usesVesselContext && vesselContextLoading && <p className="so-help so-wide" role="status">Recherche du Capitaine affecté à ce navire…</p>}
            {usesVesselContext && vesselContextError && <p className="so-help so-wide" role="alert">{vesselContextError}</p>}
            {linkedToCaptainContext && draft.vessel.id && captains?.length === 0 && <p className="so-help so-wide" role="status">Aucun Capitaine confirmé n’est affecté à ce navire à cette date.</p>}
            <PortField label="Port de départ" value={draft.vessel.departurePort} disabled={!editable || busy || signed} onChange={departurePort => vesselUpdate({ departurePort })} />
            <Field label="Quai de départ"><input value={draft.vessel.departureQuay} onChange={event => vesselUpdate({ departureQuay: event.target.value })} /></Field>
            <PortField label="Port d’arrivée" value={draft.vessel.arrivalPort} disabled={!editable || busy || signed} onChange={arrivalPort => vesselUpdate({ arrivalPort })} />
            <Field label="Quai d’arrivée"><input value={draft.vessel.arrivalQuay} onChange={event => vesselUpdate({ arrivalQuay: event.target.value })} /></Field>
            <Field label="ETD · date et heure de départ"><input type="datetime-local" value={draft.vessel.etd} onChange={event => vesselUpdate({ etd: event.target.value })} /></Field>
            <Field label="ETA · date et heure d’arrivée"><input type="datetime-local" value={draft.vessel.eta} onChange={event => vesselUpdate({ eta: event.target.value })} /></Field>
            <SeaOperationPortWaterLevels client={client} payload={draft} active={editing && editable && !signed && !previewMode} disabled={formLocked} signed={signed}
              onCapture={retainPortLevel} />
          </div><p className="so-help">Saisissez les horaires en heure de Paris. Si le trajet passe minuit, indiquez la date du lendemain pour l’arrivée et les points concernés.</p>
        </section>
        <section id="sea-operation-step-1" hidden={step !== 1} className={`so-panel ${step === 1 ? 'is-active' : ''}`} aria-label="Contrôles du Capitaine">
          <div className="so-section-title"><b aria-hidden="true">2</b><div><h2 tabIndex={-1}>Contrôles avant appareillage</h2><p>Réponses préremplies : à vérifier avant signature. Toute réponse bloquante impose un NO GO.</p></div></div>
          {SEA_OPERATION_SECTIONS.map((section) => <section className="so-check-section" key={section.id}><h3>{section.title}</h3>{section.applicability && <Field label="Cette rubrique est-elle applicable ?"><AnswerControl label={`${section.title} applicable`} value={draft.applicability[section.applicability]} onChange={(value) => update({ applicability: { ...draft.applicability, [section.applicability!]: value } })} /></Field>}{(!section.applicability || draft.applicability[section.applicability] === 'yes') && <>
            {SEA_OPERATION_CHECKS.filter((check) => check.section === section.id).map((check) => <div className={`so-check ${check.blocking && draft.checks[check.id] === 'no' ? 'is-blocking' : ''}`} key={check.id}>
              <div className="so-check-question"><span id={`check-question-${check.id}`}>{check.label}</span>{check.blocking && <small className="so-block-label" title="Une réponse Non impose un NO GO">Non = NO GO</small>}</div>
              <AnswerControl id={`check-${check.id}`} label={check.label} value={draft.checks[check.id]} onChange={(value) => update({ checks: { ...draft.checks, [check.id]: value } })} />
              {(check.help || check.yesLabel) && <div className="so-check-detail so-wide">{check.help && <p className="so-help">{check.help}</p>}{check.yesLabel && <p className="so-help">{check.yesLabel}</p>}</div>}
              {draft.checks[check.id] === 'no' && (check.justifyNo || check.blocking) && <Field label={`Justification — ${check.label}`} wide><textarea rows={2} value={draft.justifications[check.id] || ''} onChange={(event) => update({ justifications: { ...draft.justifications, [check.id]: event.target.value } })} /></Field>}
            </div>)}
            {section.id === '2.4' && <details className="so-kit"><summary>Kit médical plongée prévu par le formulaire</summary><p>En complément de la dotation médicale réglementaire :</p><ul>{DIVING_MEDICAL_KIT.map((item) => <li key={item.article}>{item.quantity} × {item.article}. {item.detail}</li>)}</ul></details>}
            {section.id === '2.5' && draft.applicability.towing === 'yes' && <div className="so-grid"><Field label="Des marins doivent-ils aller sur le navire remorqué ?"><AnswerControl label="Embarquement sur le remorqué" value={draft.towedVesselBoarding.required} onChange={(value) => update({ towedVesselBoarding: { ...draft.towedVesselBoarding, required: value } })} /></Field>{draft.towedVesselBoarding.required === 'yes' && <><Field label="Mesures de sécurité sur le remorqué"><ChoiceControl label="Mesures de sécurité sur le remorqué" value={draft.towedVesselBoarding.measures} onChange={(measures) => update({ towedVesselBoarding: { ...draft.towedVesselBoarding, measures: measures as SeaOperationPayload['towedVesselBoarding']['measures'] } })} options={[{ value: 'sms', label: 'Pas de mesures autres que le SMS' }, { value: 'specific', label: 'Mesures spécifiques prises' }]} /></Field>{draft.towedVesselBoarding.measures === 'specific' && <Field label="Ronde de sécurité, zones dangereuses et mesures prises" wide><textarea value={draft.towedVesselBoarding.details} onChange={(event) => update({ towedVesselBoarding: { ...draft.towedVesselBoarding, details: event.target.value } })} /></Field>}</>}</div>}
            {section.id === '2.7' && <><h4>Services à l’arrivée</h4><div className="so-checkboxes">{([['towing', 'Remorquage'], ['pilotage', 'Pilotage'], ['mooring', 'Lamanage'], ['none', 'Le règlement n’exige pas ces services']] as const).map(([key, label]) => <label key={key}><input type="checkbox" checked={draft.portServices.includes(key)} onChange={(event) => update({ portServices: event.target.checked ? key === 'none' ? ['none'] : [...draft.portServices.filter((item) => item !== 'none'), key] : draft.portServices.filter((item) => item !== key) })} />{label}</label>)}</div><label className="so-checkbox"><input type="checkbox" checked={draft.mandatoryServicesNotified} onChange={(event) => update({ mandatoryServicesNotified: event.target.checked })} />Les services obligatoires sont identifiés et prévenus au besoin.</label></>}
            {section.id === '2.8' && <><div className="so-grid"><Field label="Escale déléguée à un shipchandler ?"><AnswerControl label="Shipchandler" value={draft.supplies.delegated} onChange={(value) => update({ supplies: { ...draft.supplies, delegated: value } })} /></Field>{draft.supplies.delegated === 'yes' && <><Field label="Nom du shipchandler"><input value={draft.supplies.shipchandlerName} onChange={(event) => update({ supplies: { ...draft.supplies, shipchandlerName: event.target.value } })} /></Field><Field label="Coordonnées du shipchandler"><input value={draft.supplies.shipchandlerContact} onChange={(event) => update({ supplies: { ...draft.supplies, shipchandlerContact: event.target.value } })} /></Field></>}{draft.supplies.delegated === 'no' && <p className="so-help">Le Capitaine gère l’escale avec l’appui de l’Armement.</p>}</div><div className="so-checkboxes">{SEA_OPERATION_SUPPLY_ITEMS.map((item) => <label key={item.id}><input type="checkbox" checked={draft.supplies.items.includes(item.id)} onChange={(event) => update({ supplies: { ...draft.supplies, items: event.target.checked ? [...draft.supplies.items, item.id] : draft.supplies.items.filter((value) => value !== item.id) } })} />{item.label}</label>)}</div><Field label="Fournisseurs et besoins identifiés"><textarea rows={3} value={draft.supplies.suppliers} onChange={(event) => update({ supplies: { ...draft.supplies, suppliers: event.target.value } })} /></Field><label className="so-checkbox"><input type="checkbox" checked={draft.supplies.customerAccountsPrepared} onChange={(event) => update({ supplies: { ...draft.supplies, customerAccountsPrepared: event.target.checked } })} />Comptes clients préparés au besoin avec la Direction financière.</label></>}
          </>}</section>)}
        </section>
        </fieldset>
        <section id="sea-operation-step-2" hidden={step !== 2} className={`so-panel ${step === 2 ? 'is-active' : ''}`} aria-label="Passage Plan">
          <div className="so-section-title"><b aria-hidden="true">3</b><div><h2 tabIndex={-1}>Passage Plan</h2><p>Cartes, points de route et conditions de navigation.</p></div></div>
          <Field label="Tirant d’eau de référence (m)"><input type="number" readOnly disabled={formLocked} value={referenceDraft ?? ''} /></Field>{referenceDraft == null && <p className="so-help">{signed ? 'Tirant d’eau de référence non enregistré dans cette version : indicateur UKC indisponible.' : 'Renseignez le tirant d’eau du navire dans le module Navires.'}</p>}
          <SeaOperationHydroSources />
          {editable && !signed
            ? <SeaOperationWaypointImportPanel
                key={`${data?.actorId}:${record?.id || 'new'}:${contextDate || ''}:${draft.planning?.operationId || 'transit'}:${draft.vessel.id}`}
                disabled={busy || exporting}
                existingCount={draft.waypoints.length}
                onImport={importWaypoints}
              >
                {waypointImport => step === 2 && <SeaOperationWaypointMapEditor
                  key={record?.version ?? 'new'}
                  waypoints={draft.waypoints}
                  isolatedPoints={mapIsolatedPoints}
                  zones={draft.locationOverlay?.zones}
                  onMoveIsolatedPoint={moveIsolatedPoint}
                  onDeleteIsolatedPoint={deleteIsolatedPoint}
                  onMoveZoneVertex={moveZoneVertex}
                  onDeleteZoneVertex={deleteZoneVertex}
                  maxSpeedKnots={formMaxSpeedKnots} navigationSpeedKnots={formNavigationSpeedKnots}
                  voyageSummaryPosition="compact" renderVoyageDetails={distanceNm => renderSeaOperationVoyageFuelDetails(formConsumption, draft, distanceNm)}
                  etd={draft.waypoints[0]?.eta || draft.vessel.etd}
                  eta={seaOperationRouteArrivalEta(draft)}
                  departurePort={draft.vessel.departurePort}
                  arrivalPort={draft.vessel.arrivalPort}
                  fitOperationRoute
                  onAddWaypoint={addWaypoint}
                  onMoveWaypoint={moveWaypoint}
                  onDeleteWaypoint={removeWaypoint}
                  disabled={busy || exporting}
                  waypointImport={waypointImport}
                />}
              </SeaOperationWaypointImportPanel>
            : step === 2 && <SeaOperationRouteMap allowNavigationCategories inspectPoints showRouteLegs fitOperationRoute voyageSummaryPosition="compact"
                renderVoyageDetails={distanceNm => renderSeaOperationVoyageFuelDetails(formConsumption, draft, distanceNm)} maxSpeedKnots={formMaxSpeedKnots}
                navigationSpeedKnots={formNavigationSpeedKnots}
                etd={draft.waypoints[0]?.eta || draft.vessel.etd} eta={seaOperationRouteArrivalEta(draft)} basemapControlsDisabled={busy || exporting}
                waypoints={draft.waypoints} isolatedPoints={mapIsolatedPoints} zones={draft.locationOverlay?.zones} departurePort={draft.vessel.departurePort} arrivalPort={draft.vessel.arrivalPort} />}
          <fieldset className="so-form-fields" disabled={formLocked}>
          <Field label="Numéro de la ou des cartes marines"><input value={draft.charts} onChange={(event) => update({ charts: event.target.value })} /></Field>
          {draft.locationOverlay && <ProjectLocationOverlayFields value={draft.locationOverlay} disabled={busy || exporting || signed || !editable}
            vessel={{ id: draft.vessel.id, draftMeters: draft.vessel.draftMeters }} etd={draft.vessel.etd} projectId={draft.planning?.projectId} projectIcons={projectIcons}
            onChange={value => { if (canEditMap()) update({ locationOverlay: value }); }} />}
          <h3>Points de passage</h3>
          {!signed && editable && navigationUnavailable && <p className="so-help">Impossible de charger les vitesses de navigation. Les ETA déjà renseignées sont conservées.{' '}
            <button type="button" className="sp-button sp-button--secondary so-secondary" onClick={fleetFuel.reload}>Réessayer les vitesses</button></p>}
          {!signed && editable && !formNavigationPending && !navigationUnavailable && formNavigationSpeedKnots === null && <p className="so-help">Aucune vitesse moyenne en remorque disponible. Renseignez les ETA manuellement.</p>}
          <p className="so-help">Indicateur UKC selon le tirant d’eau de référence (TE) : rouge si UKC ≤ TE ; orange si TE &lt; UKC ≤ TE + 2 m ; vert si UKC &gt; TE + 2 m.</p>
          <div className="so-passage-grid" role="table" aria-label="Points de passage">
            {draft.waypoints.map((point, index) => {
              const legacyEta = point.eta && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(point.eta);
              const operationDate = contextDate || planningDate;
              const proposedEta = legacyEta && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(point.eta) && /^\d{4}-\d{2}-\d{2}$/.test(operationDate) ? `${operationDate}T${point.eta}` : '';
              const navigation = passagePlanCellData(point, { allowLiveRadio: !signed, weatherMatrix: draft.vessel.weatherMatrix });
              return <div className={`so-passage-row${signed || !editable ? ' is-readonly' : ''}`} role="row" key={point.id}>
                {([['number', 'Waypoint', 'number'], ['descriptionVhf', 'Description', 'description']] as const).map(([key, label, variant]) => <label role="cell" className={`so-passage-field is-${variant}`} key={key}><span>{label}</span><input aria-label={`${label} · point ${index + 1}`} type="text" value={point[key]} onChange={(event) => waypointUpdate(index, { [key]: event.target.value })} onBlur={key === 'descriptionVhf' ? () => { if (!point.descriptionVhf.trim()) waypointUpdate(index, { descriptionVhf: seaOperationWaypointDescription(point, index) }); } : undefined} /></label>)}
                <div className="so-passage-position" role="presentation">{([['latitude', 'Latitude'], ['longitude', 'Longitude']] as const).map(([axis, label]) => <label role="cell" className={`so-passage-field is-${axis}`} key={axis}><span>{label}</span><SeaOperationCoordinateInput axis={axis} value={point[axis]} label={`${label} · point ${index + 1}`} onChange={(value) => waypointUpdate(index, { [axis]: value })} /></label>)}</div>
                <SeaOperationUkcField payload={draft} point={point} index={index} disabled={!editable || signed || busy || exporting} readOnly={signed || !editable} showDraftThreshold
                  onChange={patch => waypointUpdate(index, patch)} status={signed || ukcRequests.client !== client ? undefined : ukcRequests.statuses[ukcRequestKey(seaOperationUkcReference(draft), point)]} />
                <div role="cell" className="so-passage-field is-vhf"><span>Contacts VHF</span><p>{navigation.vhf.split('\n\n').map((contact) => contact.replace(/\n/g, ' · ')).join('\n')}</p></div>
                {!signed && editable && <div role="cell" className="so-passage-field is-weather"><span>Météo à l’ETA</span><SeaOperationWeatherCard point={point} matrix={draft.vessel.weatherMatrix} compact variant="editor" requestStatus={(weatherRequests.client === client ? weatherRequests.statuses[weatherRequestKey(weatherReference, point)] : undefined) || initialSeaOperationWeatherStatus(weatherReference, point)} /></div>}
                <div role="cell" className="so-passage-field is-eta"><span>ETA · date et heure</span>{signed || !editable
                  ? <p className="so-passage-eta-summary" aria-label={`ETA · date et heure · point ${index + 1}`}>{navigation.eta}{point.eta.includes('T') && <small>Heure de Paris</small>}</p>
                  : <>
                    <SeaOperationEtaPicker inline label={`ETA · date et heure · point ${index + 1}`} value={point.eta} disabled={busy || exporting} onChange={(eta) => { if (eta !== point.eta) waypointUpdate(index, { eta }); }} />
                    {index === 0 && departureEta && departureEta !== point.eta && <button type="button" className="sp-button sp-button--secondary" disabled={busy || exporting} onClick={() => vesselUpdate({ etd: departureEta })}>Utiliser l’ETD prévu</button>}
                    {point.etaMode === 'automatic' && <small className="so-help">Horaire calculé automatiquement · modifiable</small>}
                    {index > 0 && point.etaMode !== 'automatic' && (point.eta || point.etaMode === 'manual') && <button type="button" className="sp-button sp-button--secondary so-secondary" disabled={busy || exporting} aria-label={`Reprendre le calcul de l’ETA du point ${index + 1}`} onClick={() => waypointUpdate(index, { etaMode: 'automatic' })}>Reprendre le calcul</button>}
                    {legacyEta && <small className="so-help">Ancienne ETA : {point.eta}. Renseignez une date et une heure pour la remplacer.</small>}
                    {proposedEta && <button type="button" className="sp-button sp-button--secondary" aria-label={`Appliquer la date de l’opération à l’ETA du point ${index + 1}`} onClick={() => waypointUpdate(index, { eta: proposedEta })}>Utiliser le {operationDate.split('-').reverse().join('/')} à {point.eta}</button>}
                  </>}</div>
                <label role="cell" className="so-passage-field is-traffic"><input aria-label={`Zone maritime à trafic dense · point ${index + 1}`} type="checkbox" checked={point.denseTraffic} onChange={(event) => waypointUpdate(index, { denseTraffic: event.target.checked })} /><span>Zone maritime à trafic dense</span></label>
                <div role="cell" className="so-passage-field is-actions"><button type="button" className="so-secondary sp-button sp-button--secondary" aria-label={`Supprimer le point ${index + 1}`} onClick={() => removeWaypoint(point.id)}><Trash2 size={15} /></button></div>
              </div>;
            })}
            {draft.waypoints.length === 0 && <div className="so-waypoint-empty" role="row"><div role="cell">Ajoutez le premier point de passage.</div></div>}
          </div>
          <button type="button" className="so-secondary sp-button sp-button--secondary" disabled={exporting} onClick={() => addWaypoint()}><Plus size={16} />Ajouter un point de passage</button>
          <div hidden={signed || !editable}><SeaOperationWeatherPanel client={client} {...weatherReference} waypoints={draft.waypoints} preview={previewMode} active={editing && editable && !signed} readOnly={signed || !editable} validatedAt={record?.signedAt} observations={record?.weatherObservations} compact onWeatherLoaded={retainWeather} onStatusChange={receiveWeatherStatuses} /></div>
          <SeaOperationUkcPanel client={client} payload={draft} active={editing && editable && !signed} readOnly={signed || !editable} preview={previewMode}
            onUkcLoaded={retainUkc} onStatusChange={receiveUkcStatuses} />
          </fieldset>
        </section>
        <section id="sea-operation-step-3" hidden={step !== 3} className={`so-panel so-decision-panel ${step === 3 ? 'is-active' : ''}`} aria-label="Décision du Capitaine"><div className="so-section-title"><b aria-hidden="true">4</b><div><h2 tabIndex={-1}>Décision du Capitaine</h2><p>Le Capitaine consigne sa décision après examen des conditions de la mission.</p></div></div>
          <fieldset className="so-form-fields" disabled={formLocked}>
          {ukcToVerify && <p className="so-help">Avant un GO, vérifiez l’UKC à partir des données nautiques officielles pour les points sans estimation automatique.</p>}
          <div className={`so-assessment ${assessment.blockingChecks.length ? 'is-nogo' : 'is-pending'}`}><AlertTriangle size={22} /><div><strong>{assessment.blockingChecks.length ? `NO GO imposé · ${assessment.blockingChecks.length} contrôle(s) bloquant(s)` : 'Vérification de la préparation'}</strong><p>Toute réponse Non à un contrôle bloquant impose un NO GO. Le Capitaine doit trouver une solution et justifier toute situation empêchant l’appareillage.</p>{assessment.blockingChecks.length > 0 && <ul>{assessment.blockingChecks.map((check) => <li key={check.id}>{check.label}</li>)}</ul>}</div></div>
          <Field label="Décision"><ChoiceControl label="Décision" value={draft.decision} onChange={(decision) => update({ decision: decision as SeaOperationPayload['decision'] })} options={[{ value: 'GO', label: 'GO · la mission peut être réalisée', disabled: assessment.blockingChecks.length > 0 }, { value: 'NO_GO', label: 'NO GO · la mission ne peut être réalisée' }]} /></Field><Field label="Risques identifiés / informations à transmettre à l’Armement"><textarea rows={2} value={draft.risks} onChange={(event) => update({ risks: event.target.value })} /></Field><div className="so-grid so-decision-identity-grid"><Field label="Prénom NOM du Capitaine signataire"><input readOnly={linkedToCaptainContext} value={draft.signature.captainName} onChange={(event) => update({ signature: { ...draft.signature, captainName: event.target.value } })} /></Field><Field label="Date de la décision"><input type="date" value={draft.signature.date} onChange={(event) => update({ signature: { ...draft.signature, date: event.target.value } })} /></Field><Field label="Lieu de la décision"><input value={draft.signature.place} onChange={(event) => update({ signature: { ...draft.signature, place: event.target.value } })} /></Field></div>{linkedToCaptainContext && <div className="so-signature-preview"><strong>Signature du Capitaine</strong>{(signed ? record?.signatureUrl : captainSignature?.url) ? <img src={signed ? record?.signatureUrl : captainSignature?.url} alt={`Signature de ${draft.signature.captainName}`} /> : <p className="so-help">{signed ? 'Aucune image de signature attachée à cette fiche.' : signatureError || (signatureLoading ? 'Chargement de la signature…' : selectedCaptain?.hasSignature ? 'La signature RH est indisponible. Rechargez la fiche avant de signer.' : 'Aucune signature RH active enregistrée pour ce Capitaine.')}</p>}<small>{signed ? 'Signature conservée avec la décision.' : 'La signature est apposée lors de la confirmation de la décision par le Capitaine.'}</small></div>}<label className="so-checkbox so-attestation"><input type="checkbox" checked={draft.signature.acknowledged} onChange={(event) => update({ signature: { ...draft.signature, acknowledged: event.target.checked } })} />En qualité de Capitaine, je confirme les informations renseignées et signe cette décision.</label>
          </fieldset>
        </section>
      </div>
          <div id="sea-operation-documents-panel" className="so-documents-view" hidden={!documentsOpen}>{documentsOpen && <SeaOperationProjectDocuments client={client} projectId={draft.planning?.projectId || ''} accessKey={`${data ? recoveryKey(data) : ''}:${roles.join(',')}`} canManage={canManageProjectDocuments} disabled={busy || exporting} showWithoutProject />}</div>
          {record && step === 2 && <SeaOperationRecordedWeather record={record} hasUnsavedChanges={dirty} loading={historyLoading} onRefresh={() => void refreshWeatherHistory()} />}
          {step === 2 && <SeaOperationRadioPanel waypoints={draft.waypoints} />}
          {step === 2 && <SeaOperationChartsPanel client={client} {...weatherReference} waypoints={draft.waypoints} charts={draft.charts} onChartsChange={charts => { if (canEditMap()) update({ charts }); }} canEdit={editable && !busy && !signed} preview={previewMode} active />}
          {step === 3 && <div className="so-signature-footer">{signed ? <p><CheckCircle2 size={18} />Décision signée par {record.signedByName} le {formatDate(record.signedAt)}. Cette fiche est figée.</p> : <p>{canSign ? 'La signature enregistre votre identité et fige définitivement cette fiche.' : 'La signature est réservée au compte réel du Capitaine affecté au navire. Enregistrez la préparation pour lui transmettre la fiche.'}</p>}</div>}
        </div>
        <div className="so-editor-document-pane" hidden={compactLayout && mobilePane === 'form'}><SeaOperationPreview draft={draft} record={record} signatureImageUrl={captainSignature?.url} hasUnsavedChanges={dirty} onChangeStep={changeStep} /></div>
      </div>
    </AppDialog></div>}
  </div>{recordAction && <div className="so-record-confirm"><AppDialog size="sm" title={recordAction.kind === 'revise' ? 'Modifier une fiche signée' : 'Supprimer cette fiche du registre ?'} eyebrow="Confirmation" description={recordAction.record.draft.project || 'Opération sans titre'} isBusy={busy} onClose={() => { if (!busy) { setRecordAction(null); setRecordActionError(''); } }} footer={<div className="app-dialog__actions"><button type="button" className="sp-button sp-button--secondary so-secondary" disabled={busy} onClick={() => { setRecordAction(null); setRecordActionError(''); }}>Annuler</button><button type="button" className={`sp-button sp-button--primary${recordAction.kind === 'delete' ? ' so-delete-record' : ''}`} disabled={busy || exporting} onClick={() => void confirmRecordAction()}>{busy ? 'Traitement…' : recordAction.kind === 'revise' ? 'Créer la nouvelle préparation' : 'Supprimer'}</button></div>}>
    <p>{recordAction.kind === 'revise' ? 'Une nouvelle préparation sera créée à partir de cette fiche. La version signée restera conservée dans l’historique. Le Capitaine devra valider et signer la nouvelle préparation.' : 'Cette fiche ne sera plus affichée dans le registre des opérations. Confirmez-vous sa suppression ?'}</p>
    {recordActionError && <p className="so-alert so-danger" role="alert">{recordActionError}</p>}
  </AppDialog></div>}
    {reviewCurrent && <SeaOperationSignatureReview review={review} canConfirm={canConfirmReview}
      onCancel={() => { setReview(null); setNotice('Brouillon enregistré. Aucune signature apposée.'); }} onConfirm={() => void confirmSignature()} />}
    {consumptionDialog && <SeaOperationConsumptionDialog key={`${consumptionDialog.accessKey}:${consumptionDialog.record.id}`} client={client} record={consumptionDialog.record}
      onClose={() => setConsumptionAction(null)} onSaved={saved => {
        if (actionContext.current.client !== consumptionDialog.client || actionContext.current.accessKey !== consumptionDialog.accessKey) return;
        setConsumptionSave({ client: consumptionDialog.client, accessKey: consumptionDialog.accessKey, data: saved });
        setConsumptionRefresh(value => value + 1);
        setNotice('La consommation de l’opération a été enregistrée.');
      }} />}
    {fuelDialog && <div hidden={Boolean(stabilityVessel)}><SeaOperationFuelTanksDialog client={client} vessels={fuelVessels}
      preferredVesselId={preferredFuelVessel?.vesselId}
      onOpenTankStability={openTankStability}
      onClose={() => setFuelAction(null)} onSaved={() => {
      if (actionContext.current.client !== fuelDialog.client || actionContext.current.accessKey !== fuelDialog.accessKey) return;
      setFuelAction(null);
      fleetFuel.reload();
      setNotice('Le relevé des soutes a été enregistré.');
    }} /></div>}
    {stabilityDialog && stabilityVessel && <SeaOperationTankStabilityDialog client={client}
      vesselId={stabilityVessel.vesselId} vesselName={stabilityVessel.vesselName} tank={stabilityDialog.tank} onClose={closeTankStability} />}
    {record && currentAccess && <SeaOperationPrint record={record} />}</div>;
}
