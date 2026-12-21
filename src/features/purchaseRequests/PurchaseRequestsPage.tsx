import { compareFleetNames } from '../fleet/fleetDisplay';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  AlertTriangle,
  Ban,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleUserRound,
  CircleX,
  ClipboardCheck,
  FileCheck2,
  FileText,
  Filter,
  Image as ImageIcon,
  Inbox,
  PackageCheck,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Ship,
  ShoppingCart,
  Truck,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { AppDialog } from '../../components/AppDialog';
import { ModuleRibbon, ModuleRibbonCommand, ModuleRibbonGroup } from '../../components/ModuleRibbon';
import { supabase } from '../../lib/supabaseClient';
import type { RoleKey } from '../permissions/roles';
import type { AppShellOutletContext } from '../shell/AppShell';
import { PurchaseRequestFollowup } from './PurchaseRequestFollowup';
import {
  addPurchaseRequestComment,
  buildPurchaseRequestMetrics,
  createPurchaseRequest,
  createPurchaseRequestAttachmentUrl,
  fetchAssignedPurchaseVesselIds,
  fetchPurchaseRequests,
  fetchPurchaseVessels,
  isActiveUrgentPurchaseRequest,
  isPurchaseRequestApproved,
  isPurchaseRequestDecisionPending,
  isPurchaseRequestRejected,
  transitionPurchaseRequest,
  type CreatePurchaseRequestInput,
  type PurchaseRequestAction,
  type PurchaseRequestAttachment,
  type PurchaseRequestRecord,
  type PurchaseRequestStage,
  type PurchaseVesselOption,
} from './purchaseRequestQueries';

interface PurchaseRequestsPageProps {
  client?: SupabaseClient;
  roles?: RoleKey[];
}

interface PurchaseFilters {
  category: string;
  urgentOnly: boolean;
  vesselName: string;
}

interface ActionDialogState {
  action: PurchaseRequestAction;
  requestId: number;
  comment: string;
  effectiveDate: string;
  title: string;
}

export function isAssignedVesselScopedPurchaseView(roles: RoleKey[]): boolean {
  return roles.some((role) => role === 'capitaine' || role === 'marin')
    && !roles.some((role) => role === 'admin' || role === 'direction' || role === 'armement');
}

const EMPTY_REQUESTS: PurchaseRequestRecord[] = [];
const EMPTY_VESSELS: PurchaseVesselOption[] = [];

const PAGE_SIZE = 10;
type PurchaseRequestView = PurchaseRequestStage | 'refused';
const VIEW_LABELS: Record<PurchaseRequestView, string> = {
  to_process: 'À traiter',
  ordered: 'En commande',
  receiving: 'À réception',
  completed: 'Traitées',
  refused: 'Refusées',
  cancelled: 'Annulées',
};

function requestView(request: PurchaseRequestRecord): PurchaseRequestView {
  if (request.stage === 'cancelled') return 'cancelled';
  return isPurchaseRequestRejected(request) ? 'refused' : request.stage;
}

function requestMatchesView(request: PurchaseRequestRecord, view: PurchaseRequestView): boolean {
  return requestView(request) === view;
}

const EMPTY_FORM: CreatePurchaseRequestInput = {
  amountHt: '',
  categoryLabel: 'Approvisionnement',
  currency: 'EUR',
  deliveryDetails: '',
  deliveryLocation: 'A bord',
  description: '',
  expectedDeliveryOn: '',
  quantity: '1',
  rebillingLabel: '',
  reference: '',
  requestedOn: new Date().toISOString().slice(0, 10),
  requesterName: '',
  requestNumber: '',
  supplierName: '',
  title: '',
  unitLabel: 'Unité',
  unitPriceHt: '',
  urgent: false,
  urgencyReason: '',
  vesselId: null,
  websiteUrl: '',
};

const WIZARD_STEPS = ['Demandeur', 'Besoin', 'Prix', 'Livraison', 'Notes', 'Pièces jointes'];
const PURCHASE_REQUEST_CREATOR_ROLES: RoleKey[] = ['admin', 'direction', 'armement', 'capitaine', 'marin'];
const PURCHASE_REQUEST_PROCESSOR_ROLES: RoleKey[] = [...PURCHASE_REQUEST_CREATOR_ROLES];
const PURCHASE_REQUEST_DECIDER_ROLES: RoleKey[] = ['admin', 'direction', 'armement'];

function normalize(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function canProcess(roles: RoleKey[]): boolean {
  return roles.some((role) => PURCHASE_REQUEST_PROCESSOR_ROLES.includes(role));
}

function canDecide(roles: RoleKey[]): boolean {
  return roles.some((role) => PURCHASE_REQUEST_DECIDER_ROLES.includes(role));
}

function canCreate(roles: RoleKey[]): boolean {
  return roles.some((role) => PURCHASE_REQUEST_CREATOR_ROLES.includes(role));
}

function formatDate(value: string, includeTime = false): string {
  if (!value) return '—';
  const date = new Date(value.length === 10 ? `${value}T12:00:00` : value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('fr-FR', includeTime
    ? { dateStyle: 'short', timeStyle: 'short' }
    : { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
}

function htmlToText(value: string): string {
  if (!value) return '';
  if (typeof document === 'undefined') return value.replace(/<[^>]*>/g, ' ');
  const node = document.createElement('div');
  node.innerHTML = value;
  return (node.textContent || '').replace(/\s+/g, ' ').trim();
}

function categoryKind(category: string): 'supply' | 'service' {
  const value = normalize(category);
  return value.includes('prestation') || value.includes('service') || value.includes('visite') ? 'service' : 'supply';
}

function requestStateLabel(request: PurchaseRequestRecord): string {
  if (request.stage === 'cancelled') {
    const cancellation = request.events.find((event) => event.eventType === 'cancelled');
    return cancellation ? formatDate(cancellation.createdAt) : '';
  }
  if (isPurchaseRequestRejected(request)) return request.approvalReason || 'Demande refusée';
  if (request.urgent && request.stage === 'to_process') return 'Urgente';
  if (request.stage === 'completed') return request.receivedOn ? 'Reçue' : 'Terminée';
  if (request.stage === 'receiving') return 'En attente';
  if (request.stage === 'ordered') return 'En cours';
  return request.approvalStatus ? request.approvalStatus.replace('Demande ', '') : 'En attente';
}

function WorkflowStep({
  active,
  complete,
  icon,
  label,
  meta,
  rejected,
}: {
  active: boolean;
  complete: boolean;
  icon: ReactNode;
  label: string;
  meta: string;
  rejected?: boolean;
}) {
  return (
    <div className={`purchase-workflow-step${active ? ' is-active' : ''}${complete ? ' is-complete' : ''}${rejected ? ' is-rejected' : ''}`}>
      <span className="purchase-workflow-icon">{icon}</span>
      <strong>{label}</strong>
      <small>{meta}</small>
    </div>
  );
}

export function PurchaseRequestsPage({ client, roles }: PurchaseRequestsPageProps) {
  const outletContext = useOutletContext<AppShellOutletContext | undefined>();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedIdParameter = searchParams.get('requestId');
  const requestedId = requestedIdParameter && /^[1-9]\d*$/.test(requestedIdParameter)
    && Number.isSafeInteger(Number(requestedIdParameter)) ? Number(requestedIdParameter) : null;
  const effectiveClient = client || outletContext?.client || supabase;
  const effectiveRoles = roles || outletContext?.roles || [];
  const currentPerson = outletContext?.currentPerson || null;
  const processingAllowed = canProcess(effectiveRoles);
  const decisionAllowed = canDecide(effectiveRoles);
  const approvalAllowed = decisionAllowed || effectiveRoles.includes('marin');
  const creationAllowed = canCreate(effectiveRoles);
  const assignedView = isAssignedVesselScopedPurchaseView(effectiveRoles);
  const accessScope = `${outletContext?.userId || ''}:${effectiveRoles.join('|')}:${currentPerson?.id || ''}`;
  const [purchaseData, setPurchaseData] = useState<{ accessScope: string; client: SupabaseClient; requests: PurchaseRequestRecord[]; vessels: PurchaseVesselOption[] }>({ accessScope, client: effectiveClient, requests: [], vessels: [] });
  const currentData = purchaseData.accessScope === accessScope && purchaseData.client === effectiveClient;
  const requests = currentData ? purchaseData.requests : EMPTY_REQUESTS;
  const vessels = currentData ? purchaseData.vessels : EMPTY_VESSELS;
  const [activeStage, setActiveStage] = useState<PurchaseRequestView>('to_process');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<PurchaseFilters>({ category: '', urgentOnly: false, vesselName: '' });
  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [wizardStep, setWizardStep] = useState(0);
  const [requestForm, setRequestForm] = useState<CreatePurchaseRequestInput>(EMPTY_FORM);
  const [files, setFiles] = useState<File[]>([]);
  const [actionDialog, setActionDialog] = useState<ActionDialogState | null>(null);
  const initialStageResolved = useRef(false);
  const lastListSignature = useRef('');
  const lastLoadSequence = useRef(0);
  const detailPanelRef = useRef<HTMLElement | null>(null);
  const lastScrolledRequestParameter = useRef<string | null>(null);
  const mounted = useRef(false);
  const currentAccess = useRef({ accessScope, client: effectiveClient });
  currentAccess.current = { accessScope, client: effectiveClient };

  useEffect(() => {
    mounted.current = true;
    setPurchaseData({ accessScope, client: effectiveClient, requests: [], vessels: [] });
    setSelectedId(null);
    setSearch('');
    setFilters({ category: '', urgentOnly: false, vesselName: '' });
    setActiveStage('to_process');
    setStatusMessage(null);
    setShowCreateDialog(false);
    setActionDialog(null);
    setRequestForm(EMPTY_FORM);
    setFiles([]);
    setWizardStep(0);
    setIsSaving(false);
    initialStageResolved.current = false;
    lastListSignature.current = '';
    lastScrolledRequestParameter.current = null;
    return () => { mounted.current = false; lastLoadSequence.current += 1; };
  }, [accessScope, effectiveClient]);

  const loadData = useCallback(async (initial = false) => {
    const loadSequence = ++lastLoadSequence.current;
    if (initial) setIsLoading(true);
    setErrorMessage(null);
    try {
      const vesselIds = assignedView ? await fetchAssignedPurchaseVesselIds(effectiveClient) : undefined;
      if (!mounted.current || currentAccess.current.accessScope !== accessScope || currentAccess.current.client !== effectiveClient || loadSequence !== lastLoadSequence.current) return;
      const [loadedRequests, loadedVessels] = await Promise.all([
        fetchPurchaseRequests(effectiveClient, vesselIds),
        fetchPurchaseVessels(effectiveClient),
      ]);
      if (!mounted.current || currentAccess.current.accessScope !== accessScope || currentAccess.current.client !== effectiveClient || loadSequence !== lastLoadSequence.current) return;
      setPurchaseData({ accessScope, client: effectiveClient, requests: loadedRequests, vessels: loadedVessels });
      setSelectedId((current) => current && loadedRequests.some((request) => request.id === current) ? current : loadedRequests[0]?.id || null);
    } catch {
      if (mounted.current && currentAccess.current.accessScope === accessScope && currentAccess.current.client === effectiveClient && loadSequence === lastLoadSequence.current) {
        setPurchaseData({ accessScope, client: effectiveClient, requests: [], vessels: [] });
        setSelectedId(null);
        setErrorMessage(assignedView ? 'Impossible de vérifier les navires accessibles. Actualisez pour réessayer.' : "Impossible de charger les demandes d'achat.");
      }
    } finally {
      if (initial && mounted.current && currentAccess.current.accessScope === accessScope && currentAccess.current.client === effectiveClient && loadSequence === lastLoadSequence.current) setIsLoading(false);
    }
  }, [accessScope, assignedView, effectiveClient]);

  useEffect(() => { void loadData(true); }, [loadData]);

  useEffect(() => {
    if (requestedIdParameter === null) return;
    setSearch('');
    setFilters({ category: '', urgentOnly: false, vesselName: '' });
  }, [requestedIdParameter]);

  const categories = useMemo(() => Array.from(new Set(requests.map((request) => request.categoryLabel).filter(Boolean))).sort(), [requests]);
  const vesselNames = useMemo(() => Array.from(new Set(requests.map((request) => request.vesselName).filter(Boolean))).sort(compareFleetNames), [requests]);
  const baseRequests = useMemo(() => requests.filter((request) => {
    if (filters.vesselName && request.vesselName !== filters.vesselName) return false;
    if (filters.category && request.categoryLabel !== filters.category) return false;
    if (filters.urgentOnly && !isActiveUrgentPurchaseRequest(request)) return false;
    if (!search.trim()) return true;
    const searchable = [request.requestNumber, request.title, request.reference, request.vesselName, request.supplierName, request.requesterName].join(' ');
    return normalize(searchable).includes(normalize(search.trim()));
  }), [filters, requests, search]);
  const stageCounts = useMemo(() => ({
    to_process: baseRequests.filter((request) => requestMatchesView(request, 'to_process')).length,
    ordered: baseRequests.filter((request) => requestMatchesView(request, 'ordered')).length,
    receiving: baseRequests.filter((request) => requestMatchesView(request, 'receiving')).length,
    completed: baseRequests.filter((request) => requestMatchesView(request, 'completed')).length,
    refused: baseRequests.filter((request) => requestMatchesView(request, 'refused')).length,
    cancelled: baseRequests.filter((request) => requestMatchesView(request, 'cancelled')).length,
  }), [baseRequests]);
  const visibleRequests = useMemo(() => baseRequests.filter((request) => requestMatchesView(request, activeStage)), [activeStage, baseRequests]);
  const pageCount = Math.max(1, Math.ceil(visibleRequests.length / PAGE_SIZE));
  const paginatedRequests = visibleRequests.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const selectedRequest = requestedIdParameter !== null
    ? visibleRequests.find((request) => request.id === requestedId) || null
    : visibleRequests.find((request) => request.id === selectedId) || paginatedRequests[0] || null;
  const metrics = useMemo(() => buildPurchaseRequestMetrics(baseRequests), [baseRequests]);
  const selectedRequestApproved = selectedRequest ? isPurchaseRequestApproved(selectedRequest) : false;
  const selectedRequestRejected = selectedRequest ? isPurchaseRequestRejected(selectedRequest) : false;
  const selectedRequestDecisionPending = selectedRequest ? isPurchaseRequestDecisionPending(selectedRequest) : false;
  const selectedCancellation = selectedRequest?.events.find((event) => event.eventType === 'cancelled');
  const linkedRequestOnPage = paginatedRequests.some((request) => request.id === requestedId);

  useEffect(() => {
    if (actionDialog && actionDialog.requestId !== selectedRequest?.id) setActionDialog(null);
  }, [actionDialog, selectedRequest?.id]);

  useEffect(() => {
    if (requestedIdParameter === null) {
      lastScrolledRequestParameter.current = null;
      return;
    }
    if (isLoading || !linkedRequestOnPage || selectedRequest?.id !== requestedId
      || lastScrolledRequestParameter.current === requestedIdParameter || !detailPanelRef.current) return;
    lastScrolledRequestParameter.current = requestedIdParameter;
    detailPanelRef.current.scrollIntoView?.({ block: 'start' });
  }, [isLoading, linkedRequestOnPage, requestedId, requestedIdParameter, selectedRequest]);

  useEffect(() => {
    if (isLoading || requestedIdParameter === null) return;
    initialStageResolved.current = true;
    const linkedRequest = baseRequests.find((request) => request.id === requestedId);
    if (!linkedRequest) {
      setPage(1);
      setSelectedId(null);
      return;
    }
    const linkedStage = requestView(linkedRequest);
    const linkedRequests = baseRequests.filter((request) => requestMatchesView(request, linkedStage));
    setActiveStage(linkedStage);
    setPage(Math.floor(linkedRequests.findIndex((request) => request.id === linkedRequest.id) / PAGE_SIZE) + 1);
    setSelectedId(linkedRequest.id);
  }, [baseRequests, isLoading, requestedId, requestedIdParameter]);

  useEffect(() => {
    if (isLoading || requestedIdParameter !== null) return;
    const listSignature = `${activeStage}:${baseRequests.filter((request) => requestMatchesView(request, activeStage)).map((request) => request.id).join(',')}`;
    if (lastListSignature.current !== listSignature) setPage(1);
    lastListSignature.current = listSignature;
    const first = baseRequests.find((request) => requestMatchesView(request, activeStage));
    if (!initialStageResolved.current && baseRequests.length) {
      initialStageResolved.current = true;
      const initialStage = (Object.keys(VIEW_LABELS) as PurchaseRequestView[])
        .find((stage) => baseRequests.some((request) => requestMatchesView(request, stage)));
      if (initialStage && initialStage !== activeStage) {
        setActiveStage(initialStage);
        return;
      }
    }
    setSelectedId((current) => baseRequests.some((request) => request.id === current && requestMatchesView(request, activeStage))
      ? current : first?.id || null);
  }, [activeStage, baseRequests, isLoading, requestedIdParameter]);

  function clearRequestedSelection() {
    if (requestedIdParameter === null) return;
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('requestId');
    setSearchParams(nextParams, { replace: true });
  }

  function selectStage(stage: PurchaseRequestView) {
    clearRequestedSelection();
    setActiveStage(stage);
  }

  function selectRequest(id: number) {
    if (requestedIdParameter !== null) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.set('requestId', String(id));
      setSearchParams(nextParams, { replace: true });
    }
    setSelectedId(id);
  }

  function updateFilters(next: (current: PurchaseFilters) => PurchaseFilters) {
    clearRequestedSelection();
    setFilters(next);
  }

  function updateForm<K extends keyof CreatePurchaseRequestInput>(key: K, value: CreatePurchaseRequestInput[K]) {
    setRequestForm((current) => ({ ...current, [key]: value }));
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (wizardStep < WIZARD_STEPS.length - 1) {
      setWizardStep((current) => current + 1);
      return;
    }
    setIsSaving(true);
    setErrorMessage(null);
    try {
      const created = await createPurchaseRequest(effectiveClient, requestForm, files);
      if (!mounted.current || currentAccess.current.accessScope !== accessScope || currentAccess.current.client !== effectiveClient) return;
      setShowCreateDialog(false);
      setRequestForm(EMPTY_FORM);
      setFiles([]);
      setWizardStep(0);
      clearRequestedSelection();
      setSearch('');
      setFilters({ category: '', urgentOnly: false, vesselName: '' });
      setActiveStage('to_process');
      setStatusMessage(`Demande #${created.requestNumber} créée et équipes de traitement notifiées.`);
      await loadData();
      if (mounted.current && currentAccess.current.accessScope === accessScope && currentAccess.current.client === effectiveClient) setSelectedId(created.id);
    } catch (error) {
      if (mounted.current && currentAccess.current.accessScope === accessScope && currentAccess.current.client === effectiveClient) {
        const message = error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
          ? error.message : "Impossible de créer la demande.";
        setErrorMessage(message);
      }
    } finally {
      if (mounted.current && currentAccess.current.accessScope === accessScope && currentAccess.current.client === effectiveClient) setIsSaving(false);
    }
  }

  async function runAction(action: PurchaseRequestAction, options: { comment?: string; effectiveDate?: string } = {}) {
    if (!selectedRequest || isSaving || selectedRequest.stage === 'cancelled'
      || (actionDialog && actionDialog.requestId !== selectedRequest.id)) return;
    setIsSaving(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      await transitionPurchaseRequest(effectiveClient, selectedRequest.id, action, options);
      if (!mounted.current || currentAccess.current.accessScope !== accessScope || currentAccess.current.client !== effectiveClient) return;
      setActionDialog(null);
      if (action === 'cancel') {
        setStatusMessage(`Demande #${selectedRequest.requestNumber} annulée.`);
        // Keep the confirmed request in view, including on mobile and across pages.
        if (requestedId === null) {
          const nextParams = new URLSearchParams(searchParams);
          nextParams.set('requestId', String(selectedRequest.id));
          setSearchParams(nextParams, { replace: true });
        }
      } else {
        setStatusMessage('Le suivi de la demande a été actualisé.');
      }
      await loadData();
    } catch (error) {
      if (mounted.current && currentAccess.current.accessScope === accessScope && currentAccess.current.client === effectiveClient) {
        setErrorMessage(error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
          ? error.message : 'Action impossible.');
      }
    } finally {
      if (mounted.current && currentAccess.current.accessScope === accessScope && currentAccess.current.client === effectiveClient) setIsSaving(false);
    }
  }

  async function handleAddComment(requestId: number, comment: string) {
    setIsSaving(true);
    try {
      const addedEvent = await addPurchaseRequestComment(effectiveClient, requestId, comment);
      if (!mounted.current || currentAccess.current.accessScope !== accessScope || currentAccess.current.client !== effectiveClient) return;
      ++lastLoadSequence.current;
      setPurchaseData((current) => current.accessScope !== accessScope || current.client !== effectiveClient ? current : { ...current,
        requests: current.requests.map((request) => request.id === requestId
          ? { ...request, events: [addedEvent, ...request.events.filter((event) => event.id !== addedEvent.id)] } : request),
      });
    } finally {
      if (mounted.current && currentAccess.current.accessScope === accessScope && currentAccess.current.client === effectiveClient) setIsSaving(false);
    }
  }

  async function openAttachment(attachment: PurchaseRequestAttachment) {
    setErrorMessage(null);
    // Open during the click, before the server confirms a fresh authorized URL.
    const tab = window.open('about:blank', '_blank');
    if (!tab) {
      setErrorMessage('Autorisez les fenêtres contextuelles de SeaPilot pour ouvrir cette pièce jointe.');
      return;
    }
    tab.opener = null;
    try {
      const url = await createPurchaseRequestAttachmentUrl(effectiveClient, attachment);
      if (!mounted.current || currentAccess.current.accessScope !== accessScope || currentAccess.current.client !== effectiveClient) {
        tab.close();
        return;
      }
      if (!['http:', 'https:'].includes(new URL(url, window.location.href).protocol)) throw new Error('Le lien du document est invalide.');
      tab.location.replace(url);
    } catch (error) {
      tab.close();
      if (mounted.current && currentAccess.current.accessScope === accessScope && currentAccess.current.client === effectiveClient) {
        setErrorMessage(error instanceof Error ? error.message : 'Impossible d’ouvrir cette pièce jointe.');
      }
    }
  }

  if (isLoading || !currentData) return <div className="admin-state">Chargement des demandes d'achat…</div>;

  return (
    <section className="purchase-page purchase-workspace">
      <header className="purchase-topbar">
        <div>
          <h1>Demandes d’achat</h1>
          <p>{metrics.openRequestCount} demandes ouvertes · {metrics.urgentCount} urgentes</p>
        </div>
        <div className="purchase-topbar-actions">
          <label className="purchase-search"><Search size={17} /><input aria-label="Rechercher les demandes" onChange={(event) => { clearRequestedSelection(); setSearch(event.target.value); }} placeholder="Rechercher par demande, article, navire…" value={search} /></label>
        </div>
      </header>

      <ModuleRibbon ariaLabel="Menu des demandes d’achat" className="purchase-module-toolbar" singleRow>
        <ModuleRibbonGroup label="Demandes">
          {creationAllowed ? <ModuleRibbonCommand icon={<Plus aria-hidden="true" size={22} />} label="Nouvelle demande" onClick={() => setShowCreateDialog(true)} /> : null}
          <ModuleRibbonCommand className={showFilters ? 'is-active' : ''} icon={<Filter aria-hidden="true" size={22} />} label="Filtres" onClick={() => setShowFilters((current) => !current)} />
          <ModuleRibbonCommand className={filters.urgentOnly ? 'is-active' : ''} count={metrics.urgentCount} icon={<AlertTriangle aria-hidden="true" size={22} />} label="Urgences" onClick={() => updateFilters((current) => ({ ...current, urgentOnly: !current.urgentOnly }))} />
          <ModuleRibbonCommand disabled={isSaving} icon={<RefreshCw aria-hidden="true" size={22} />} label="Actualiser" onClick={() => void loadData()} />
        </ModuleRibbonGroup>

        <ModuleRibbonGroup label="Vues">
          <ModuleRibbonCommand className={activeStage === 'to_process' ? 'is-active' : ''} count={stageCounts.to_process} icon={<Inbox aria-hidden="true" size={22} />} label="À traiter" onClick={() => selectStage('to_process')} />
          <ModuleRibbonCommand className={activeStage === 'ordered' ? 'is-active' : ''} count={stageCounts.ordered} icon={<ShoppingCart aria-hidden="true" size={22} />} label="En commande" onClick={() => selectStage('ordered')} />
          <ModuleRibbonCommand className={activeStage === 'receiving' ? 'is-active' : ''} count={stageCounts.receiving} icon={<PackageCheck aria-hidden="true" size={22} />} label="À réception" onClick={() => selectStage('receiving')} />
          <ModuleRibbonCommand className={activeStage === 'completed' ? 'is-active' : ''} count={stageCounts.completed} icon={<CheckCircle2 aria-hidden="true" size={22} />} label="Traitées" onClick={() => selectStage('completed')} />
          <ModuleRibbonCommand className={activeStage === 'refused' ? 'is-active' : ''} count={stageCounts.refused} icon={<Ban aria-hidden="true" size={22} />} label="Refusées" onClick={() => selectStage('refused')} />
          <ModuleRibbonCommand aria-pressed={activeStage === 'cancelled'} className={activeStage === 'cancelled' ? 'is-active' : ''} count={stageCounts.cancelled} icon={<CircleX aria-hidden="true" size={22} />} label="Annulées" onClick={() => selectStage('cancelled')} />
        </ModuleRibbonGroup>
      </ModuleRibbon>

      {showFilters ? (
        <div className="purchase-modern-filters">
          <label>Navire<select aria-label="Filtrer par navire" onChange={(event) => updateFilters((current) => ({ ...current, vesselName: event.target.value }))} value={filters.vesselName}><option value="">Tous les navires</option>{vesselNames.map((name) => <option key={name}>{name}</option>)}</select></label>
          <label>Catégorie<select aria-label="Filtrer par catégorie" onChange={(event) => updateFilters((current) => ({ ...current, category: event.target.value }))} value={filters.category}><option value="">Toutes les catégories</option>{categories.map((category) => <option key={category}>{category}</option>)}</select></label>
          <label className="purchase-urgent-toggle"><input checked={filters.urgentOnly} onChange={(event) => updateFilters((current) => ({ ...current, urgentOnly: event.target.checked }))} type="checkbox" />Urgences uniquement</label>
          <button onClick={() => updateFilters(() => ({ category: '', urgentOnly: false, vesselName: '' }))} type="button">Réinitialiser</button>
        </div>
      ) : null}

      <div className="admin-notices" aria-live="polite">
        {statusMessage ? <p className="admin-success">{statusMessage}</p> : null}
        {errorMessage && !showCreateDialog && !actionDialog ? <p className="form-error">{errorMessage}</p> : null}
      </div>

      <div className="purchase-master-detail">
        <section className="purchase-list-panel" aria-label="Liste des demandes d'achat">
          <div className="purchase-tabs" role="tablist">
            {(Object.keys(VIEW_LABELS) as PurchaseRequestView[]).map((stage) => (
              <button aria-selected={activeStage === stage} className={activeStage === stage ? 'is-active' : ''} key={stage} onClick={() => selectStage(stage)} role="tab" type="button">
                {VIEW_LABELS[stage]} <span>{stageCounts[stage]}</span>
              </button>
            ))}
          </div>
          <div className="purchase-list-head"><span>Demande</span><span>Navire</span><span>Catégorie</span><span>Livraison prévue</span><span>État</span></div>
          <div className="purchase-list-body">
            {paginatedRequests.length ? paginatedRequests.map((request) => (
              <button className={`purchase-list-row${selectedRequest?.id === request.id ? ' is-selected' : ''}`} key={request.id} onClick={() => selectRequest(request.id)} type="button">
                <span className="purchase-request-name">{request.urgent && request.stage !== 'cancelled' ? <i aria-label="Urgent" /> : null}<strong>#{request.requestNumber}</strong><small>{request.title}</small></span>
                <span>{request.vesselName || '—'}</span>
                <span><em className={`purchase-category is-${categoryKind(request.categoryLabel)}`}>{categoryKind(request.categoryLabel) === 'service' ? 'Prestation' : 'Fourniture'}</em></span>
                <span>{formatDate(request.expectedDeliveryOn)}</span>
                <span className={`purchase-list-state is-${activeStage}`}>
                  <strong>{activeStage === 'cancelled' ? 'Annulée' : activeStage === 'refused' ? 'Refusée' : request.urgent && activeStage === 'to_process' ? 'Urgente' : VIEW_LABELS[activeStage]}</strong>
                  <small>{requestStateLabel(request)}</small>
                </span>
              </button>
            )) : <div className="purchase-empty">{activeStage === 'refused' ? 'Aucune demande refusée pour ces filtres.' : 'Aucune demande dans cette étape.'}</div>}
          </div>
          <footer className="purchase-pagination">
            <span>{visibleRequests.length ? `${(page - 1) * PAGE_SIZE + 1}–${Math.min(page * PAGE_SIZE, visibleRequests.length)} sur ${visibleRequests.length}` : '0 demande'}</span>
            <div><button aria-label="Page précédente" disabled={page === 1} onClick={() => setPage((current) => current - 1)} type="button"><ChevronLeft size={16} /></button>{Array.from({ length: Math.min(pageCount, 4) }, (_, index) => index + 1).map((number) => <button className={page === number ? 'is-active' : ''} key={number} onClick={() => setPage(number)} type="button">{number}</button>)}<button aria-label="Page suivante" disabled={page === pageCount} onClick={() => setPage((current) => current + 1)} type="button"><ChevronRight size={16} /></button></div>
          </footer>
        </section>

        <section className="purchase-detail-panel" aria-label={selectedRequest ? `Demande ${selectedRequest.requestNumber}` : 'Détail de la demande'} ref={detailPanelRef}>
          {selectedRequest ? <>
            <header className="purchase-detail-header">
              <div className="purchase-detail-heading">
                <h2>#{selectedRequest.requestNumber} · {selectedRequest.title}</h2>
                <div className="purchase-detail-meta-line">
                  <div className="purchase-detail-meta"><span><Ship size={15} />{selectedRequest.vesselName || 'Sans navire'}</span><em className={`purchase-category is-${categoryKind(selectedRequest.categoryLabel)}`}>{categoryKind(selectedRequest.categoryLabel) === 'service' ? 'Prestation' : 'Fourniture'}</em><span><CircleUserRound size={15} />{selectedRequest.requesterName || 'Demandeur'}</span><span><CalendarDays size={15} />{formatDate(selectedRequest.requestedOn)}</span></div>
                  <div className="purchase-context-actions">
                    {approvalAllowed && selectedRequest.stage === 'to_process' && selectedRequestDecisionPending ? <button className="purchase-context-primary" disabled={isSaving} onClick={() => void runAction('approve')} type="button"><ShieldCheck size={15} />Approuver</button> : null}
                    {decisionAllowed && selectedRequest.stage === 'to_process' && selectedRequestDecisionPending ? <button className="purchase-context-danger" disabled={isSaving} onClick={() => setActionDialog({ action: 'refuse', requestId: selectedRequest.id, comment: '', effectiveDate: '', title: 'Refuser la demande' })} type="button"><AlertTriangle size={15} />Refuser</button> : null}
                    {processingAllowed && selectedRequest.stage === 'to_process' && selectedRequestApproved ? <button className="purchase-context-primary" disabled={isSaving} onClick={() => void runAction('take_charge')} type="button"><ClipboardCheck size={15} />Prendre en charge</button> : null}
                    {processingAllowed && selectedRequestApproved && selectedRequest.stage === 'ordered' ? <button className="purchase-context-primary" disabled={isSaving} onClick={() => setActionDialog({ action: 'plan_delivery', requestId: selectedRequest.id, comment: '', effectiveDate: selectedRequest.expectedDeliveryOn, title: 'Planifier la livraison à bord' })} type="button"><Truck size={15} />Planifier la livraison</button> : null}
                    {processingAllowed && selectedRequestApproved && selectedRequest.stage === 'receiving' ? <button className="purchase-context-primary" disabled={isSaving} onClick={() => void runAction('mark_received')} type="button"><PackageCheck size={15} />Reçu à bord</button> : null}
                    {decisionAllowed && selectedRequest.stage !== 'cancelled' ? (
                      <button className="purchase-context-danger" disabled={isSaving} onClick={() => {
                        setErrorMessage(null);
                        setActionDialog({ action: 'cancel', requestId: selectedRequest.id, comment: '', effectiveDate: '', title: `Annuler la demande #${selectedRequest.requestNumber} ?` });
                      }} type="button"><CircleX size={15} />Annuler la demande</button>
                    ) : null}
                  </div>
                </div>
              </div>
            </header>

            {selectedRequest.stage === 'cancelled' ? (
              <section className="purchase-detail-section">
                <h3>Demande annulée</h3>
                <dl>
                  {selectedCancellation ? <div><dt>Annulée par</dt><dd>{selectedCancellation.actorName} · {formatDate(selectedCancellation.createdAt, true)}</dd></div> : null}
                  {selectedRequest.approvalStatus ? <div><dt>Décision initiale</dt><dd>{selectedRequest.approvalStatus}</dd></div> : null}
                  {selectedRequest.orderedOn ? <div><dt>Commande</dt><dd>{formatDate(selectedRequest.orderedOn)}</dd></div> : null}
                  {selectedRequest.receivedOn ? <div><dt>Réception</dt><dd>{formatDate(selectedRequest.receivedOn)}</dd></div> : null}
                </dl>
              </section>
            ) : <div className="purchase-workflow" aria-label="Avancement de la demande">
              <WorkflowStep active={false} complete icon={<FileCheck2 size={22} />} label="Demande créée" meta={`${formatDate(selectedRequest.createdAt, true)} · ${selectedRequest.requesterName || 'Demandeur'}`} />
              <span className={`purchase-workflow-line${selectedRequestApproved ? ' is-complete' : ''}`} />
              <WorkflowStep active={selectedRequest.stage === 'to_process' && !selectedRequestApproved} complete={selectedRequestApproved} icon={<ShieldCheck size={22} />} label={selectedRequestRejected ? 'Refusée' : 'Approbation'} meta={selectedRequestRejected && selectedRequest.approvalReason ? selectedRequest.approvalReason : selectedRequest.approvalStatus || 'En attente de décision'} rejected={selectedRequestRejected} />
              <span className={`purchase-workflow-line${['receiving', 'completed'].includes(selectedRequest.stage) ? ' is-complete' : ''}`} />
              <WorkflowStep active={selectedRequest.stage === 'ordered' || (selectedRequest.stage === 'to_process' && selectedRequestApproved)} complete={['receiving', 'completed'].includes(selectedRequest.stage)} icon={<ShoppingCart size={22} />} label="Commande" meta={selectedRequest.orderedOn ? formatDate(selectedRequest.orderedOn) : selectedRequestApproved ? 'À prendre en charge' : 'À venir'} />
              <span className={`purchase-workflow-line${selectedRequest.stage === 'completed' ? ' is-complete' : ''}`} />
              <WorkflowStep active={selectedRequest.stage === 'receiving'} complete={selectedRequest.stage === 'completed'} icon={<PackageCheck size={22} />} label="Réception" meta={selectedRequest.receivedOn ? formatDate(selectedRequest.receivedOn) : selectedRequest.expectedDeliveryOn ? `Prévue ${formatDate(selectedRequest.expectedDeliveryOn)}` : 'À venir'} />
            </div>}

            <div className="purchase-detail-section"><h3>Besoin</h3><p>{htmlToText(selectedRequest.description) || selectedRequest.urgencyReason || 'Aucune description complémentaire.'}</p>{selectedRequest.reference ? <dl><div><dt>Référence</dt><dd>{selectedRequest.reference}</dd></div><div><dt>Quantité</dt><dd>{selectedRequest.quantity || '—'} {selectedRequest.unitLabel}</dd></div><div><dt>Fournisseur</dt><dd>{selectedRequest.supplierName || 'À définir'}</dd></div><div><dt>Montant HT</dt><dd>{selectedRequest.amountHt.toLocaleString('fr-FR', { style: 'currency', currency: selectedRequest.currency || 'EUR' })}</dd></div></dl> : null}</div>
            <div className="purchase-detail-section"><h3>Livraison à bord</h3><dl><div><dt>Navire</dt><dd>{selectedRequest.vesselName || '—'}</dd></div><div><dt>Lieu de livraison</dt><dd>{selectedRequest.deliveryLocation || '—'}</dd></div><div><dt>Date souhaitée</dt><dd>{formatDate(selectedRequest.expectedDeliveryOn)}</dd></div><div><dt>Responsable</dt><dd>{selectedRequest.ownerName || 'Non attribué'}</dd></div><div><dt>Précision</dt><dd>{selectedRequest.deliveryDetails || '—'}</dd></div><div><dt>Traitement</dt><dd>{selectedRequest.processingComment || '—'}</dd></div></dl></div>
            <details className="purchase-attachments" open><summary><span>Pièces jointes</span><strong><Paperclip size={16} />{selectedRequest.attachments.length} fichier{selectedRequest.attachments.length > 1 ? 's' : ''}</strong><ChevronDown size={16} /></summary><div>{selectedRequest.attachments.length ? selectedRequest.attachments.map((attachment) => {
              const label = <>{attachment.isImage ? <ImageIcon size={18} /> : <FileText size={18} />}<span><strong>{attachment.title}</strong><small>{attachment.sourceKind === 'sharepoint' ? 'SharePoint' : 'BBTM'}</small></span></>;
              return <button key={attachment.id} onClick={() => void openAttachment(attachment)} type="button">{label}</button>;
            }) : <p>Aucune pièce jointe.</p>}</div></details>
            <PurchaseRequestFollowup canComment={processingAllowed} isBusy={isSaving} key={selectedRequest.id} onAddComment={(comment) => handleAddComment(selectedRequest.id, comment)} request={selectedRequest} />
          </> : <div className="purchase-empty-detail"><ShoppingCart size={34} /><p>{requestedIdParameter !== null ? 'Cette demande est introuvable ou inaccessible.' : 'Sélectionnez une demande pour afficher son suivi.'}</p></div>}
        </section>
      </div>

      {showCreateDialog ? <AppDialog description="Le formulaire crée la demande puis ajoute les fichiers et photos." eyebrow="Nouvelle demande" footer={<div className="purchase-wizard-footer"><button className="is-secondary" disabled={isSaving} onClick={() => wizardStep ? setWizardStep((current) => current - 1) : setShowCreateDialog(false)} type="button">{wizardStep ? 'Précédent' : 'Annuler'}</button><button className="is-primary" disabled={isSaving || (wizardStep > 0 && !requestForm.title.trim())} type="submit">{wizardStep === WIZARD_STEPS.length - 1 ? <><Plus size={17} />Créer la demande</> : <>Suivant<ChevronRight size={17} /></>}</button></div>} isBusy={isSaving} onClose={() => setShowCreateDialog(false)} onSubmit={handleCreate} size="xl" title="Créer une demande d’achat">
        {errorMessage ? <p className="form-error" role="alert">{errorMessage}</p> : null}
        <div className="purchase-wizard"><aside><small>Création</small><strong>Demande achat</strong><nav>{WIZARD_STEPS.map((step, index) => <button className={wizardStep === index ? 'is-active' : ''} key={step} onClick={() => setWizardStep(index)} type="button"><span>{index + 1}</span>{step}</button>)}</nav></aside><section>
          {wizardStep === 0 ? <div className="purchase-wizard-card"><h3><CircleUserRound size={20} />Demandeur</h3><div className="purchase-form-grid"><label>Émetteur<input onChange={(event) => updateForm('requesterName', event.target.value)} placeholder={currentPerson ? `${currentPerson.firstName} ${currentPerson.lastName}` : 'Prénom NOM'} value={requestForm.requesterName} /></label><label>Navire<select onChange={(event) => updateForm('vesselId', event.target.value ? Number(event.target.value) : null)} value={requestForm.vesselId || ''}><option value="">Sélectionner</option>{vessels.map((vessel) => <option key={vessel.id} value={vessel.id}>{vessel.name}</option>)}</select></label></div></div> : null}
          {wizardStep === 1 ? <div className="purchase-wizard-card"><h3><FileText size={20} />Description du besoin</h3><div className="purchase-form-grid"><label>Désignation *<input required onChange={(event) => updateForm('title', event.target.value)} placeholder="Ex. Filtre centrale hydraulique" value={requestForm.title} /></label><label>Référence<input onChange={(event) => updateForm('reference', event.target.value)} value={requestForm.reference} /></label><label>Catégorie<select onChange={(event) => updateForm('categoryLabel', event.target.value)} value={requestForm.categoryLabel}><option>Approvisionnement</option><option>Approvisionnement - EPI</option><option>Prestataire de Service</option><option>Autre</option></select></label><label>Quantité<input inputMode="decimal" onChange={(event) => updateForm('quantity', event.target.value)} value={requestForm.quantity} /></label><label>Unité / conditionnement<select onChange={(event) => updateForm('unitLabel', event.target.value)} value={requestForm.unitLabel}><option>Unité</option><option>Mètre</option><option>Lot</option><option>Boîte</option><option>Litre</option></select></label><label>Fournisseur<input onChange={(event) => updateForm('supplierName', event.target.value)} placeholder="Ex. SERVAUX" value={requestForm.supplierName} /></label></div></div> : null}
          {wizardStep === 2 ? <div className="purchase-wizard-card"><h3>€ Prix</h3><div className="purchase-form-grid"><label>Prix unitaire HT<input inputMode="decimal" onChange={(event) => updateForm('unitPriceHt', event.target.value)} value={requestForm.unitPriceHt} /></label><label>Prix total HT<input inputMode="decimal" onChange={(event) => updateForm('amountHt', event.target.value)} value={requestForm.amountHt} /></label><label>Refacturation<select onChange={(event) => updateForm('rebillingLabel', event.target.value)} value={requestForm.rebillingLabel}><option value="">Sélectionner</option>{vessels.map((vessel) => <option key={vessel.id} value={vessel.name}>{vessel.name}</option>)}<option>Client</option><option>Non refacturable</option></select></label></div></div> : null}
          {wizardStep === 3 ? <div className="purchase-wizard-card"><h3><Truck size={20} />Livraison</h3><div className="purchase-form-grid"><label>Lieu de livraison<select onChange={(event) => updateForm('deliveryLocation', event.target.value)} value={requestForm.deliveryLocation}><option>A bord</option><option>Armement - Cherbourg</option><option>Yard - Le Havre</option></select></label><label>Précision lieu<input onChange={(event) => updateForm('deliveryDetails', event.target.value)} value={requestForm.deliveryDetails} /></label><label>Date souhaitée<input onChange={(event) => updateForm('expectedDeliveryOn', event.target.value)} type="date" value={requestForm.expectedDeliveryOn} /></label></div></div> : null}
          {wizardStep === 4 ? <div className="purchase-wizard-card"><h3><ClipboardCheck size={20} />Notes</h3><label className="purchase-checkbox"><input checked={requestForm.urgent} onChange={(event) => updateForm('urgent', event.target.checked)} type="checkbox" />Commande urgente</label><label>Justifier l’urgence<textarea disabled={!requestForm.urgent} onChange={(event) => updateForm('urgencyReason', event.target.value)} value={requestForm.urgencyReason} /></label><label>Commentaire<textarea onChange={(event) => updateForm('description', event.target.value)} value={requestForm.description} /></label></div> : null}
          {wizardStep === 5 ? <div className="purchase-wizard-card"><h3><Paperclip size={20} />Liens et pièces jointes</h3><div className="purchase-form-grid"><label>Site internet<input onChange={(event) => updateForm('websiteUrl', event.target.value)} placeholder="https://…" type="url" value={requestForm.websiteUrl} /></label><label>Pièces jointes<input accept="image/*,.pdf,.doc,.docx,.xls,.xlsx" multiple onChange={(event) => setFiles(Array.from(event.target.files || []))} type="file" /></label></div>{files.length ? <ul className="purchase-file-list">{files.map((file) => <li key={`${file.name}-${file.size}`}><Paperclip size={15} />{file.name}<span>{Math.ceil(file.size / 1024)} Ko</span></li>)}</ul> : null}</div> : null}
        </section></div>
      </AppDialog> : null}

      {actionDialog && selectedRequest && actionDialog.requestId === selectedRequest.id ? <AppDialog
        description={actionDialog.action === 'cancel' ? (
          <><strong>{selectedRequest.title}</strong><p>L’annulation est définitive dans SeaPilot. L’historique et les pièces jointes restent consultables. Aucune commande n’est annulée auprès du fournisseur.</p></>
        ) : undefined}
        footer={<div className="app-dialog__actions">
          <button className="is-secondary" disabled={isSaving} onClick={() => setActionDialog(null)} type="button">{actionDialog.action === 'cancel' ? 'Retour' : 'Annuler'}</button>
          <button
            className={actionDialog.action === 'cancel' ? 'is-danger' : 'is-primary'}
            disabled={isSaving || (['refuse', 'request_information'].includes(actionDialog.action) && !actionDialog.comment.trim()) || (actionDialog.action === 'plan_delivery' && !actionDialog.effectiveDate)}
            onClick={() => void runAction(actionDialog.action, { comment: actionDialog.comment, effectiveDate: actionDialog.effectiveDate })}
            type="button"
          >{actionDialog.action === 'cancel' ? 'Confirmer l’annulation' : 'Confirmer'}</button>
        </div>}
        icon={actionDialog.action === 'plan_delivery' ? <ClipboardCheck size={20} /> : <AlertTriangle size={20} />}
        isBusy={isSaving} onClose={() => setActionDialog(null)} size="sm" title={actionDialog.title}
      >
        {errorMessage ? <p className="form-error" role="alert">{errorMessage}</p> : null}
        {actionDialog.action === 'plan_delivery' ? <label>Date de livraison<input onChange={(event) => setActionDialog((current) => current ? { ...current, effectiveDate: event.target.value } : current)} required type="date" value={actionDialog.effectiveDate} /></label> : (
          <label>
            {actionDialog.action === 'cancel' ? 'Motif de l’annulation (facultatif)' : actionDialog.action === 'refuse' ? 'Justification du refus' : 'Complément demandé'}
            <textarea
              disabled={isSaving}
              maxLength={actionDialog.action === 'cancel' ? 4000 : undefined}
              onChange={(event) => setActionDialog((current) => current ? { ...current, comment: event.target.value } : current)}
              required={actionDialog.action !== 'cancel'}
              value={actionDialog.comment}
            />
          </label>
        )}
      </AppDialog> : null}
    </section>
  );
}
