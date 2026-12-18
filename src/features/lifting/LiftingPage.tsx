import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Link, useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import { Archive, ArrowLeft, ArrowRightLeft, CalendarPlus, CheckCircle2, CircleAlert, Download, FileCheck2, Package, Pencil, Plus, Printer, RefreshCw, RotateCcw, TableProperties, Trash2, TriangleAlert } from 'lucide-react';
import { AppDialog } from '../../components/AppDialog';
import { ModuleRibbon, ModuleRibbonCommand, ModuleRibbonGroup } from '../../components/ModuleRibbon';
import { supabase } from '../../lib/supabaseClient';
import type { RoleKey } from '../permissions/roles';
import type { AppShellOutletContext } from '../shell/AppShell';
import { useVesselExpiryCounts } from '../fleet/useVesselExpiryCounts';
import { LiftingPaperForm } from './LiftingPaperForm';
import { buildLiftingPaperPdf } from './liftingPaperPdf';
import { LiftingIcon } from './LiftingIcons';
import { LiftingItemRatings } from './LiftingBreakingLoadField';
import { LiftingControlForm, LiftingItemForm, LiftingStartForm } from './LiftingForms';
import { INSPECTOR, KIND_LABELS, blankItem, liftingDeadline, canManageLifting, entryComplete, entryUnsatisfactory, formatLiftingDate, type InspectionEntry, type ItemDraft, type LiftingInspection, type LiftingItem, type LiftingKind, type LiftingVessel } from './liftingModel';
import { deleteLiftingInspectionDraft, downloadLiftingReport, fetchLiftingCanStart, fetchLiftingInspectionCategories, fetchLiftingItemAccess, fetchLiftingTransferDestinations, replaceLiftingItem, fetchInspectionEntries, fetchLiftingRegister, fetchLiftingPaperInventory, fetchLiftingVessels, fetchLiftingVesselExpiryCounts, loadLiftingStamp, publishLiftingInspection, saveInspectionEntries, saveLiftingInspectionCategory, saveLiftingItem, setLiftingItemActive, startLiftingInspection, transferLiftingItem } from './liftingQueries';
import { buildLiftingPdf, liftingReportFilename, saveLiftingBlob } from './liftingPdf';
import { accessoryDefinition, applicableCodes, applyLiftingCategory, groupByAccessory, inspectionCategories, liftingCategoryCode, type LiftingInspectionCategoryRow, type LiftingMatrixCategoryDraft } from './liftingControls';
import { LiftingFilters } from './LiftingFilters';
import { LiftingSourceDetails } from './LiftingSourceDetails';
import { LiftingDueBadge, LiftingReplaceForm, useLiftingToday } from './LiftingLifecycle';
import { liftingReportHistory, type LiftingReportStatus } from './liftingReportHistory';
import { LiftingCertificates } from './LiftingCertificates';
import { LiftingPublishedControls } from './LiftingPublishedControls';
import { matchesLiftingItem, accessoryLabel } from './liftingSearch';
import './lifting.css';
import './liftingReportHistory.css';
import { createLiftingPreviewClient } from './liftingPreview';
import { LiftingVesselFilter } from './LiftingVesselFilter';
import './liftingNavigation.css';
import { LIFTING_SECTIONS, type LiftingSection } from './liftingSections';
import { fleetAssetKind } from '../fleet/fleetDisplay';
import { LiftingInspectionMatrixDialog } from './LiftingInspectionMatrixDialog';
import { LiftingTransferDialog } from './LiftingTransferDialog';

const reportBadges = {
  valid: { label: 'Valide', icon: CheckCircle2 },
  soon: { label: 'Valide', icon: TriangleAlert },
  expired: { label: 'Échu', icon: CircleAlert },
  draft: { label: 'Brouillon', icon: Pencil },
  archived: { label: 'Archivé', icon: Archive },
};

function ReportSummary({ report, status, vesselName }: {
  report: LiftingInspection; status: LiftingReportStatus; vesselName?: string;
}) {
  const { label, icon: Icon } = reportBadges[status];
  const current = status !== 'draft' && status !== 'archived';
  return <div className="lifting-report-summary">
    <div className="lifting-report-indicators">
      <span className="lifting-report-badge"><Icon size={15} aria-hidden="true" />{label}</span>
      {current && <strong>Dernier rapport publié</strong>}
    </div>
    {vesselName ? <h2>Contrôle annuel {report.inspection_year} · LEV-{report.id}</h2>
      : <h3 id={`lifting-report-${report.id}`}>{KIND_LABELS[report.kind]} · {report.inspection_year} · LEV-{report.id}</h3>}
    <p>
      <span>{vesselName ? `${vesselName} · ` : status === 'draft' ? 'Émission prévue le ' : 'Émis le '}{formatLiftingDate(report.issued_on)}</span>
      <span>{status === 'soon' ? 'Échéance proche le ' : status === 'draft' ? 'Échéance prévue le ' : 'Échéance le '}{formatLiftingDate(report.expires_on)}</span>
    </p>
  </div>;
}

function messageOf(error: unknown) { return error && typeof error === 'object' && 'message' in error ? String(error.message) : 'Impossible de réaliser cette opération. Réessayez.'; }
export function LiftingPage({ client, roles, section = 'lifting' }: { client?: SupabaseClient; roles?: RoleKey[]; section?: LiftingSection }) {
  const context = useOutletContext<AppShellOutletContext | undefined>();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedVessel = Number(searchParams.get('vessel'));
  const requestedItem = Number(searchParams.get('item'));
  const navigate = useNavigate();
  const [previewClient] = useState(() => createLiftingPreviewClient({ roles: roles || context?.roles || ['admin'], fleet: true }));
  const db = client || (context?.previewMode ? previewClient : context?.client) || supabase;
  const currentRoles = roles || context?.roles || [];
  const manager = canManageLifting(currentRoles);
  const captain = !manager && currentRoles.includes('capitaine');
  const currentSection = LIFTING_SECTIONS.find((item) => item.key === section)!;
  const [vessels, setVessels] = useState<LiftingVessel[]>([]);
  const [vesselId, setVesselId] = useState(context?.liftingVesselId || 0);
  const [items, setItems] = useState<LiftingItem[]>([]);
  const [inspections, setInspections] = useState<LiftingInspection[]>([]);
  const [report, setReport] = useState<LiftingInspection | null>(null);
  const [entries, setEntries] = useState<InspectionEntry[]>([]);
  const [view, setView] = useState<'inventory' | 'reports'>('inventory');
  const [query, setQuery] = useState('');
  const [accessoryType, setAccessoryType] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [year, setYear] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [matrixOpen, setMatrixOpen] = useState(false);
  const [matrixError, setMatrixError] = useState('');
  const [catalog, setCatalog] = useState<{ companyId: number; rows: LiftingInspectionCategoryRow[]; error?: string }>();
  const [catalogRequest, setCatalogRequest] = useState(0);
  const [editor, setEditor] = useState<{ id?: number; draft: ItemDraft } | null>(null);
  const [dirty, setDirty] = useState(false);
  const [formEpoch, setFormEpoch] = useState(0);
  const [startOpen, setStartOpen] = useState(false);
  const [canStart, setCanStart] = useState(false);
  const [replacement, setReplacement] = useState<LiftingItem | null>(null);
  const [transferItem, setTransferItem] = useState<LiftingItem | null>(null);
  const transferPending = useRef<object | null>(null);
  const mounted = useRef(true);
  const companyId = vessels.find((candidate) => candidate.id === vesselId)?.company_id || 0;
  const actorId = context?.userId || String(context?.currentPerson?.id || '');
  const today = useLiftingToday();
  const [captainGrant, setCaptainGrant] = useState<{ db: SupabaseClient; actorId: string; vesselId: number; today: string }>();
  const canManageItems = manager || (captain && captainGrant?.db === db && captainGrant.actorId === actorId
    && captainGrant.vesselId === vesselId && captainGrant.today === today);
  const [transferVessels, setTransferVessels] = useState<LiftingVessel[]>([]);
  const transferContext = useRef({ db, vesselId, section, canManageItems, companyId, actorId });
  transferContext.current = { db, vesselId, section, canManageItems, companyId, actorId };
  const [paperOpen, setPaperOpen] = useState(false);
  const [removeItem, setRemoveItem] = useState<LiftingItem | null>(null);
  const [removeDraft, setRemoveDraft] = useState<LiftingInspection | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);
  const [expiryRevision, setExpiryRevision] = useState(0);
  const loadExpiryCounts = useCallback((currentToday: string) => section === 'crane'
    ? Promise.resolve({}) : fetchLiftingVesselExpiryCounts(db, section, currentToday), [db, section]);
  const { counts: expiryCounts, loading: expiryLoading, error: expiryError, refreshCounts } = useVesselExpiryCounts(loadExpiryCounts, expiryRevision);
  const requestId = useRef(0);
  const pendingInspection = useRef<{ id: number; vesselId: number; kind: LiftingKind } | null>(null);
  const vessel = vessels.find((v) => v.id === vesselId);
  const catalogForCompany = catalog?.companyId === companyId ? catalog : undefined;
  const categories = useMemo(() => inspectionCategories(catalogForCompany?.rows), [catalogForCompany?.rows]);
  const categoryByCode = useMemo(() => new Map(categories.map((category) => [category.accessory_code, category])), [categories]);
  const activeItems = items.filter((i) => i.active);
  const complete = entries.filter(entryComplete).length;
  const missingChecklistItem = matrixOpen && report?.status === 'draft'
    ? entries.find((entry) => !applicableCodes(entry.item_snapshot).length)?.item_snapshot
    : undefined;
  const inventoryItems = items.filter((item) => showInactive || item.active)
    .map((item) => section === 'lifting' ? applyLiftingCategory(item, categoryByCode) : item);
  const linkedItem = inventoryItems.find((item) => item.id === requestedItem && (!requestedVessel || item.vessel_id === requestedVessel));
  const filtered = inventoryItems.filter((item) => (!linkedItem || item.id === linkedItem.id) && matchesLiftingItem(item, query, accessoryType));
  const reportHistory = useMemo(() => liftingReportHistory(inspections, today), [inspections, today]);
  const displayedReports = reportHistory.filter(({ report: r }) => !year || String(r.inspection_year) === year);
  const selectedStatus = reportHistory.find((row) => row.report.id === report?.id)?.status;
  const setNavigationBlocked = context?.setLiftingNavigationBlocked;

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; transferPending.current = null; }; }, []);
  // Reading another register does not grant management of its equipment.
  useEffect(() => {
    let cancelled = false;
    setCaptainGrant(undefined);
    if (!captain || !vesselId || section === 'crane') return;
    fetchLiftingItemAccess(db, vesselId).then((allowed) => {
      if (!cancelled && allowed) setCaptainGrant({ db, actorId, vesselId, today });
    }).catch((e) => { if (!cancelled) setError(messageOf(e)); });
    return () => { cancelled = true; };
  }, [db, vesselId, section, actorId, captain, today]);
  useEffect(() => {
    setTransferItem(null);
    setTransferVessels([]);
    if (transferPending.current) { transferPending.current = null; setBusy(false); }
  }, [db, vesselId, section, canManageItems, companyId, actorId]);

  useEffect(() => {
    setNavigationBlocked?.(busy || dirty);
    return () => setNavigationBlocked?.(false);
  }, [busy, dirty, setNavigationBlocked]);

  useEffect(() => {
    let cancelled = false;
    setCanStart(false);
    fetchLiftingCanStart(db).then((allowed) => { if (!cancelled) setCanStart(allowed); }).catch((e) => { if (!cancelled) setError(messageOf(e)); });
    fetchLiftingVessels(db).then((loaded) => {
      if (cancelled) return;
      setVessels(loaded); setVesselId((current) => loaded.some((v) => v.id === requestedVessel) ? requestedVessel : loaded.some((v) => v.id === current) ? current : (loaded.find((v) => v.acronym === 'SUR')?.id || loaded[0]?.id || 0));
      if (!loaded.length) setLoading(false);
    }).catch((e) => { if (!cancelled) { setError(messageOf(e)); setLoading(false); } });
    return () => { cancelled = true; };
  }, [db, requestedVessel]);

  useEffect(() => {
    if (!companyId || section === 'crane') return;
    let active = true;
    fetchLiftingInspectionCategories(db, companyId).then((rows) => {
      if (active) setCatalog({ companyId, rows });
    }).catch((reason) => {
      if (active) setCatalog({ companyId, rows: [], error: messageOf(reason) });
    });
    return () => { active = false; };
  }, [db, companyId, section, catalogRequest]);

  function refreshCatalog() {
    setCatalog(undefined);
    setMatrixError('');
    setCatalogRequest((value) => value + 1);
  }

  async function reload() {
    if (!vesselId || section === 'crane') return;
    const id = ++requestId.current; setLoading(true);
    try {
      const result = await fetchLiftingRegister(db, vesselId, section);
      if (id === requestId.current) {
        setItems(result.items); setInspections(result.inspections);
        const pending = pendingInspection.current;
        if (pending?.vesselId === vesselId && pending.kind === section) {
          const selected = result.inspections.find((inspection) => inspection.id === pending.id);
          if (!selected) throw new Error('Contrôle créé. Retrouvez-le dans les rapports après rechargement.');
          const rows = await fetchInspectionEntries(db, pending.id);
          if (id === requestId.current) { setReport(selected); setEntries(rows); pendingInspection.current = null; }
        }
      }
    } catch (e) { if (id === requestId.current) setError(messageOf(e)); }
    finally { if (id === requestId.current) setLoading(false); }
  }
  useEffect(() => {
    setReplacement(null); setRemoveItem(null); setEditor(null);
    setMatrixOpen(false); setMatrixError(''); setReport(null); setDirty(false); setEntries([]); setItems([]); setInspections([]); setError(''); setNotice(''); setQuery(''); setAccessoryType(''); setYear('');
    void reload();
    return () => { requestId.current += 1; };
  }, [db, vesselId, section]);

  async function act(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try { await action(); } catch (e) { setError(messageOf(e)); } finally { setBusy(false); }
  }
  async function saveControls(rows: InspectionEntry[]): Promise<boolean> {
    if (busy || !report) return false;
    setBusy(true); setError(''); setNotice('');
    try {
      const revision = await saveInspectionEntries(db, report, rows);
      const saved = new Map(rows.map((row) => [row.id, row]));
      setReport({ ...report, revision });
      setEntries((previous) => previous.map((row) => saved.get(row.id) || row));
      setNotice(`${rows.length} matériel${rows.length > 1 ? 's' : ''} enregistré${rows.length > 1 ? 's' : ''}. Les observations seront reprises dans le PDF.`);
      return true;
    } catch (e) { setError(messageOf(e)); return false; } finally { setBusy(false); }
  }
  async function openReport(selected: LiftingInspection) {
    await act(async () => { const rows = await fetchInspectionEntries(db, selected.id); setEntries(rows); setReport(selected); });
  }
  async function refreshReport(selected: LiftingInspection) {
    const loaded = await fetchLiftingRegister(db, selected.vessel_id, selected.kind);
    const latest = loaded.inspections.find((inspection) => inspection.id === selected.id);
    if (!latest) throw new Error('Contrôle introuvable.');
    const rows = await fetchInspectionEntries(db, latest.id);
    setInspections(loaded.inspections); setReport(latest); setEntries(rows); setDirty(false); setFormEpoch((value) => value + 1);
  }

  async function reloadCurrentReport() {
    if (!report) { await reload(); return; }
    await act(() => refreshReport(report));
  }

  async function saveMatrixCategory(category: LiftingMatrixCategoryDraft): Promise<string | false> {
    if (busy || dirty || !companyId || !manager) return false;
    setBusy(true);
    setMatrixError('');
    try {
      const saved = await saveLiftingInspectionCategory(db, category);
      setCatalog((previous) => ({
        companyId,
        rows: [...(previous?.rows || []).filter((entry) => entry.accessory_code !== saved.accessory_code), saved],
      }));
      if (report?.status === 'draft') {
        try { await refreshReport(report); }
        catch (reason) { setError(messageOf(reason)); }
      }
      return saved.accessory_code;
    } catch (reason) {
      setMatrixError(messageOf(reason));
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function exportReport(selected: LiftingInspection) {
    await act(async () => {
      if (selected.storage_path) saveLiftingBlob(await downloadLiftingReport(db, selected.storage_path), liftingReportFilename(selected));
      else { const rows = await fetchInspectionEntries(db, selected.id); const pdf = await buildLiftingPdf(selected, rows); saveLiftingBlob(pdf.blob, pdf.filename); }
    });
  }
  function openTransfer(item: LiftingItem) {
    if (!vessel || !canManageItems) return;
    setError('');
    if (manager) {
      setTransferVessels(vessels);
      setTransferItem(item);
      return;
    }
    void act(async () => {
      const destinations = await fetchLiftingTransferDestinations(db, vessel);
      const current = transferContext.current;
      if (!mounted.current || !current.canManageItems || current.db !== db || current.actorId !== actorId ||
        current.section !== item.kind || current.vesselId !== item.vessel_id || current.companyId !== item.company_id) return;
      setTransferVessels(destinations);
      setTransferItem(item);
    });
  }

  async function transferEquipment(targetVesselId: number) {
    const item = transferItem;
    const context = transferContext.current;
    const destination = transferVessels.find((candidate) => candidate.id === targetVesselId && candidate.id !== item?.vessel_id && candidate.company_id === item?.company_id && candidate.active !== false && fleetAssetKind(candidate) === 'vessel');
    if (busy || transferPending.current || !canManageItems || !item?.active || !destination || context.db !== db || context.vesselId !== item.vessel_id || context.section !== item.kind || context.companyId !== item.company_id || context.actorId !== actorId || !context.canManageItems) return;
    if (!items.some((candidate) => candidate.id === item.id && candidate.updated_at === item.updated_at && candidate.active)) { setError('Le matériel a changé. Fermez cette fenêtre et rechargez le registre avant de le transférer.'); return; }
    const request = {};
    const isCurrent = () => mounted.current && transferPending.current === request && transferContext.current.db === db && transferContext.current.vesselId === item.vessel_id && transferContext.current.section === item.kind && transferContext.current.companyId === item.company_id && transferContext.current.actorId === actorId && transferContext.current.canManageItems;
    transferPending.current = request; setBusy(true); setError(''); setNotice('');
    try {
      await transferLiftingItem(db, item, destination.id);
      if (!isCurrent()) return;
      setItems((previous) => previous.filter((candidate) => candidate.id !== item.id));
      setTransferItem(null); setExpiryRevision((revision) => revision + 1);
      setNotice(`Matériel ${item.reference} transféré vers ${destination.name}.`);
    } catch (reason) { if (isCurrent()) setError(messageOf(reason)); }
    finally { if (mounted.current && transferPending.current === request) { transferPending.current = null; setBusy(false); } }
  }
  return <section className="lifting-page">
    <header className="lifting-heading"><div><p className="lifting-eyebrow">LEVAGE · SÉCURITÉ DES ÉQUIPEMENTS</p><h1>{currentSection.title}</h1><p>{currentSection.description}</p></div>{section === 'crane' && <Link className="secondary-button" to="/modules/certificates"><FileCheck2 size={17} /> Certificats flotte</Link>}</header>
    {section === 'crane' ? <div className="lifting-crane"><LiftingIcon kind="crane" /><div><h2>Examen à Fond - Grue</h2><p>Cette section est réservée au contrôle de la grue. Les rapports existants restent disponibles dans les certificats du navire.</p><p>Le module couvre le registre des accessoires de levage et les remorques.</p><Link to="/modules/certificates">Consulter les certificats flotte</Link></div></div> : <>
      <ModuleRibbon ariaLabel="Commandes du registre de levage" singleRow>
        {!report && view === 'inventory' && <ModuleRibbonGroup label="Inventaire">
          <ModuleRibbonCommand icon={<Plus size={22} aria-hidden="true" />} label="Ajouter un matériel"
            disabled={busy || loading || !vesselId || !catalogForCompany || Boolean(catalogForCompany.error)}
            onClick={() => { setError(''); setEditor({ draft: blankItem(section) }); }} />
        </ModuleRibbonGroup>}
        {!report && <ModuleRibbonGroup label="Contrôles">
          {canStart && <ModuleRibbonCommand icon={<CalendarPlus size={22} aria-hidden="true" />} label="Nouveau contrôle annuel"
            disabled={busy || loading || !vessels.length} onClick={() => { setError(''); setStartOpen(true); }} />}
          <ModuleRibbonCommand icon={<Printer size={22} aria-hidden="true" />} label="Fiche de contrôle papier"
            disabled={busy || loading || !vessels.length} onClick={() => { setError(''); setPaperOpen(true); }} />
        </ModuleRibbonGroup>}
        {section === 'lifting' && manager && <ModuleRibbonGroup label="Configuration">
          <ModuleRibbonCommand icon={<TableProperties size={22} aria-hidden="true" />} label="Matrice d’inspection"
            aria-haspopup="dialog" aria-expanded={matrixOpen} disabled={busy || dirty || !companyId}
            onClick={() => { refreshCatalog(); setMatrixOpen(true); }} />
        </ModuleRibbonGroup>}
        <ModuleRibbonGroup label="Documents">
          <ModuleRibbonCommand icon={<FileCheck2 size={22} aria-hidden="true" />} label="Certificats flotte"
            disabled={busy || dirty} onClick={() => navigate('/modules/certificates')} />
        </ModuleRibbonGroup>
      </ModuleRibbon>
      {catalogForCompany?.error && <div className="lifting-error" role="alert">
        Catégories de matériel indisponibles.
        <button type="button" onClick={refreshCatalog}>Réessayer</button>
      </div>}
      <LiftingVesselFilter vessels={vessels} value={vesselId} disabled={busy || dirty} expiryCounts={expiryCounts} expiryLoading={expiryLoading} onChange={(id) => { setVesselId(id); context?.setLiftingVesselId?.(id); }} />
      {expiryError && <div className="lifting-error" role="alert">Pastilles d’échéance indisponibles : {expiryError}<button type="button" onClick={() => void refreshCounts()}>Réessayer les pastilles</button></div>}
      {error && !replacement && !transferItem && !removeDraft && !paperOpen && !editor && !startOpen && !publishOpen && !removeItem && <div className="lifting-error" role="alert">{error}<button onClick={() => { setError(''); void reloadCurrentReport(); }}>Recharger</button></div>}
      {notice && <p className="lifting-notice" role="status"><CheckCircle2 size={18} />{notice}</p>}
      {linkedItem ? <p className="lifting-notice" role="status">Équipement sélectionné : {linkedItem.reference} <button type="button" disabled={busy || dirty} onClick={() => { const next = new URLSearchParams(searchParams); next.delete('item'); setSearchParams(next); }}>Afficher tout le registre</button></p> : null}
      {!report || !selectedStatus ? <>
        <div className="lifting-summary"><div><strong>{activeItems.length}</strong><span>matériels en inventaire</span></div><div><strong>{inspections.filter((r) => r.status === 'draft').length}</strong><span>contrôles en cours</span></div><div><strong>{inspections.filter((r) => r.status === 'published').length}</strong><span>rapports finalisés</span></div></div>
        <div className="lifting-content"><div className="lifting-content-heading"><div className="lifting-view-switch" role="group" aria-label="Vue du registre"><button type="button" aria-label="Inventaire" aria-pressed={view === 'inventory'} onClick={() => setView('inventory')}><Package size={22} aria-hidden="true" /><span><strong>Inventaire</strong><small>Matériels et équipements</small></span><b>{loading ? '…' : activeItems.length}</b></button><button type="button" aria-label="Rapports de contrôle" aria-pressed={view === 'reports'} onClick={() => setView('reports')}><FileCheck2 size={22} aria-hidden="true" /><span><strong>Rapports de contrôle</strong><small>Suivi annuel et historique</small></span><b>{loading ? '…' : inspections.length}</b></button></div>{view === 'reports' && <div className="lifting-verifier"><span>Vérificateur</span><strong>{INSPECTOR}</strong></div>}</div>
          {loading ? <p className="lifting-empty" role="status">Chargement du registre…</p> : view === 'inventory' ? <>
            <LiftingFilters items={inventoryItems} query={query} type={accessoryType} onQuery={setQuery} onType={setAccessoryType} count={filtered.length} context="inventaire" />
            <div className="lifting-filter"><label className="lifting-toggle"><input type="checkbox" checked={showInactive} onChange={(e) => { setShowInactive(e.target.checked); setAccessoryType(''); }} /> Inclure les matériels supprimés</label></div>
            {!filtered.length ? <p className="lifting-empty">{query || accessoryType ? 'Aucun matériel ne correspond aux filtres.' : 'Aucun matériel dans cet inventaire.'}</p> : <>{groupByAccessory(filtered, (item) => item).map((group) => <section key={group.label} className="lifting-accessory-group" aria-label={group.label}><header><div><h3>{group.label}</h3><i lang="en">{group.definition?.en}</i></div><strong>{group.rows.length} matériel{group.rows.length > 1 ? 's' : ''}</strong></header><div className="lifting-item-list">{group.rows.map((item) => <article key={item.id} className={`lifting-item ${item.active ? liftingDeadline(item.inspection_due_on, today) : 'is-inactive'}`}><div className="lifting-id">{item.reference}</div><div className="lifting-item-main"><div className="lifting-item-title"><small>{accessoryLabel(item)}{!item.active ? ' · Supprimé de l’inventaire actif' : ''}</small><h3>{item.description}</h3></div><div className="lifting-item-metadata"><p>{item.location || 'Emplacement non renseigné'}{item.serial_number && ` · N° ${item.serial_number}`}</p><p className="lifting-lifecycle">Visite annuelle{item.commissioned_on && ` · Mise en service : ${formatLiftingDate(item.commissioned_on)}`}{item.last_control_on && ` · Dernier contrôle : ${formatLiftingDate(item.last_control_on)}`}</p>{item.active && <LiftingDueBadge date={item.inspection_due_on} today={today} />}</div><div className="lifting-item-details"><LiftingCertificates client={db} item={item} /><LiftingSourceDetails item={item} /></div></div><LiftingItemRatings item={item} />
            {(manager || (canManageItems && item.active)) && <div className="lifting-row-actions">
              {item.active && <>
                <button type="button" className="sp-button sp-button--secondary lifting-transfer-button" aria-label={`Transférer ${item.reference}`}
                  disabled={busy} onClick={() => openTransfer(item)}><ArrowRightLeft size={16} aria-hidden="true" />Transférer</button>
                <button type="button" className="lifting-icon-button" title="Remplacer" aria-label={`Remplacer ${item.reference}`}
                  disabled={busy} onClick={() => { setError(''); setReplacement(item); }}><RefreshCw size={17} /></button>
              </>}
              <button type="button" className="lifting-icon-button" title="Modifier" aria-label={`Modifier ${item.reference}`}
                disabled={busy || !catalogForCompany || Boolean(catalogForCompany.error)}
                onClick={() => { setError(''); setEditor({ id: item.id, draft: { ...item } }); }}><Pencil size={17} /></button>
              {item.active ? <button type="button" className="lifting-icon-button" aria-label={`Supprimer ${item.reference}`}
                disabled={busy} onClick={() => { setError(''); setRemoveItem(item); }}><Trash2 size={17} /></button>
                : <button type="button" className="lifting-icon-button" aria-label={`Restaurer ${item.reference}`} disabled={busy}
                  onClick={() => void act(async () => { await setLiftingItemActive(db, item.id, true); setExpiryRevision((revision) => revision + 1); await reload(); })}><RotateCcw size={17} /></button>}
            </div>}</article>)}</div></section>)}</>}
          </> : <>
            <div className="lifting-filter">
              <label>Année<select value={year} onChange={(e) => setYear(e.target.value)}>
                <option value="">Toutes les années</option>
                {[...new Set(inspections.map((r) => r.inspection_year))].sort((a, b) => b - a).map((y) => <option key={y}>{y}</option>)}
              </select></label>
            </div>
            {!displayedReports.length && <p className="lifting-empty">Aucun rapport pour cette sélection. Démarrez un contrôle annuel pour préparer le premier rapport.</p>}
            {displayedReports.map(({ report: r, status }) => (
              <article className="lifting-report-row" data-report-status={status} aria-labelledby={`lifting-report-${r.id}`} key={r.id}>
                <ReportSummary report={r} status={status} />
                <div className="lifting-report-actions">
                  <button className="secondary-button" disabled={busy} onClick={() => void openReport(r)}>{r.status === 'draft' ? 'Reprendre' : 'Consulter'}</button>
                  <button className="lifting-icon-button" disabled={busy} aria-label={`Télécharger le rapport LEV-${r.id} du ${formatLiftingDate(r.issued_on)}`} onClick={() => void exportReport(r)}><Download size={18} /></button>
                  {manager && r.status === 'draft' && <button className="lifting-icon-button is-danger" disabled={busy} title="Supprimer le brouillon" aria-label={`Supprimer le brouillon LEV-${r.id}`} onClick={() => { setError(''); setRemoveDraft(r); }}><Trash2 size={18} /></button>}
                </div>
              </article>
            ))}
          </>}
        </div>
      </> : <div className="lifting-content">
        <div className="lifting-report-heading" data-report-status={selectedStatus}>
          <button className="secondary-button" disabled={busy || dirty} onClick={() => { setReport(null); setView('reports'); void reload(); }}><ArrowLeft size={16} /> Rapports</button>
          <ReportSummary report={report} status={selectedStatus} vesselName={vessel?.name || report.vessel_snapshot.name} />
        </div>
        <div className="lifting-progress">{report.source_label === 'PDF historique' && <p className="lifting-muted">Rapport historique importé. Les cases vides du document source restent non renseignées. Consultez le PDF original pour le contrôle signé.</p>}<div><strong>{report.source_label === 'PDF historique' ? `${entries.length} matériels dans le rapport source` : `${complete} / ${entries.length} matériels contrôlés`}</strong><span>{entries.filter(entryUnsatisfactory).length} résultats insatisfaisants</span></div><progress value={report.source_label === 'PDF historique' ? entries.length : complete} max={entries.length || 1} aria-label="Progression du contrôle" /></div>
        {report.status === 'draft' ? <LiftingControlForm key={`${report.id}-${formEpoch}`} entries={entries} busy={busy} error={error} onDirtyChange={setDirty} onSave={saveControls} /> : <LiftingPublishedControls key={report.id} entries={entries} />}
        {dirty && <p className="lifting-muted lifting-footnote">Enregistrez vos modifications avant de télécharger ou de classer le rapport.</p>}
        <footer className="lifting-report-footer"><button className="secondary-button" disabled={busy || dirty} onClick={() => void exportReport(report)}><Download size={17} /> {report.status === 'draft' ? 'PDF brouillon' : 'Télécharger le PDF'}</button>{report.status === 'draft' && manager && <button className="primary-button" disabled={busy || dirty || !entries.length || complete !== entries.length} onClick={() => { setError(''); setPublishOpen(true); }}><FileCheck2 size={17} /> Finaliser et classer le rapport</button>}{report.status === 'published' && selectedStatus !== 'archived' && <Link className="primary-button" to="/modules/certificates">Voir dans Certificats flotte</Link>}</footer>
        {report.status === 'draft' && !manager && <p className="lifting-muted lifting-footnote">La Direction ou l’Armement finalisera le rapport après vérification.</p>}
      </div>}
    </>}
    {matrixOpen && section === 'lifting' && manager && <LiftingInspectionMatrixDialog
      categories={categories} loading={!catalogForCompany} busy={busy}
      initialCategoryCode={missingChecklistItem ? liftingCategoryCode(missingChecklistItem) : undefined}
      error={catalogForCompany?.error || matrixError} onClose={() => setMatrixOpen(false)} onSave={saveMatrixCategory} />}
    {editor && (!editor.id || canManageItems) && section !== 'crane' && <LiftingItemForm initial={editor.draft} kind={section} busy={busy} error={error}
      categories={categories} onClose={() => { setEditor(null); setError(''); }} onSave={(draft) => void act(async () => { const targetKind = accessoryDefinition(draft.material_type)?.code === 'TL' ? 'towing' : 'lifting'; await saveLiftingItem(db, vesselId, targetKind, draft, editor.id); setExpiryRevision((revision) => revision + 1); setEditor(null); if (targetKind !== section) { context?.setLiftingVesselId?.(vesselId); navigate(`/modules/lifting/${LIFTING_SECTIONS.find((item) => item.key === targetKind)!.path}`); return; } await reload(); setNotice('Matériel enregistré.'); })} />}
    {paperOpen && section !== 'crane' && <LiftingPaperForm vessels={vessels} initialVesselId={vesselId} initialKind={section} busy={busy} error={error} onClose={() => { setPaperOpen(false); setError(''); }} onDownload={(selectedVesselId, kind, includeNotice) => void act(async () => {
      const current = await fetchLiftingPaperInventory(db, selectedVesselId, kind);
      const pdf = await buildLiftingPaperPdf(current.vessel, kind, current.items, { includeNotice });
      saveLiftingBlob(pdf.blob, pdf.filename); setPaperOpen(false);
      setNotice(`Fiche papier de ${pdf.itemCount} ${pdf.itemCount === 1 ? 'matériel' : 'matériels'} téléchargée pour ${current.vessel.name}.`);
    })} />}
    {startOpen && canStart && section !== 'crane' && <LiftingStartForm vessels={vessels} initialVesselId={vesselId} kind={section} busy={busy} error={error} onClose={() => { setStartOpen(false); setError(''); }} onSave={(selectedVesselId, issued, expires) => void act(async () => {
      const id = await startLiftingInspection(db, selectedVesselId, section, issued, expires); setExpiryRevision((revision) => revision + 1);
      pendingInspection.current = { id, vesselId: selectedVesselId, kind: section };
      setStartOpen(false);
      if (selectedVesselId !== vesselId) setVesselId(selectedVesselId);
      else await reload();
    })} />}
    {replacement && canManageItems && <LiftingReplaceForm client={db} item={replacement} busy={busy} error={error} onClose={() => { setReplacement(null); setError(''); }} onSave={(date, files, ratings) => void act(async () => { await replaceLiftingItem(db, replacement, date, files, ratings); setExpiryRevision((revision) => revision + 1); setReplacement(null); await reload(); setNotice('Matériel remplacé. La visite annuelle repart de la nouvelle mise en service.'); })} />}
    {transferItem && canManageItems && section !== 'crane' && <LiftingTransferDialog key={`${transferItem.id}:${transferItem.vessel_id}:${transferItem.updated_at}`} item={transferItem} vessels={transferVessels} busy={busy} error={error} onClose={() => { if (!busy && !transferPending.current) { setTransferItem(null); setError(''); } }} onTransfer={transferEquipment} />}
    {removeDraft && manager && <AppDialog title="Supprimer le brouillon ?" icon={<Trash2 size={22} />} isBusy={busy} onClose={() => { setRemoveDraft(null); setError(''); void reload(); }} footer={<><button type="button" className="secondary-button" disabled={busy} onClick={() => { setRemoveDraft(null); setError(''); void reload(); }}>Annuler</button><button type="button" className="primary-button lifting-delete-button" disabled={busy} onClick={() => void act(async () => {
      await deleteLiftingInspectionDraft(db, removeDraft);
      const remaining = inspections.filter((inspection) => inspection.id !== removeDraft.id);
      setInspections(remaining); setYear((current) => remaining.some((inspection) => String(inspection.inspection_year) === current) ? current : '');
      const deletedId = removeDraft.id; setRemoveDraft(null); await reload(); setNotice(`Brouillon LEV-${deletedId} supprimé.`);
    })}>{busy ? 'Suppression…' : 'Supprimer le brouillon'}</button></>}>
      <p><strong>{removeDraft.vessel_snapshot.name}</strong> · {KIND_LABELS[removeDraft.kind]} · <strong>LEV-{removeDraft.id}</strong></p>
      <p>Émission : {formatLiftingDate(removeDraft.issued_on)} · Échéance : {formatLiftingDate(removeDraft.expires_on)}</p>
      <p>Ce brouillon et les saisies de contrôle qu’il contient seront définitivement supprimés. L’inventaire des matériels sera conservé.</p>
      {error && <p role="alert" className="lifting-error">{error}</p>}
    </AppDialog>}
    {removeItem && canManageItems && <AppDialog title={`Supprimer le matériel ${removeItem.reference} ?`} onClose={() => { setRemoveItem(null); setError(''); }} isBusy={busy} footer={<><button className="secondary-button" disabled={busy} onClick={() => setRemoveItem(null)}>Annuler</button><button className="primary-button" disabled={busy} onClick={() => void act(async () => { await setLiftingItemActive(db, removeItem.id, false); setExpiryRevision((revision) => revision + 1); setRemoveItem(null); await reload(); setNotice('Matériel retiré de l’inventaire actif.'); })}>Supprimer de l’inventaire</button></>}><p>Le matériel sera retiré des prochains contrôles. Les rapports existants seront conservés et le matériel pourra être restauré.</p>{error && <p role="alert" className="lifting-error">{error}</p>}</AppDialog>}
    {publishOpen && report && <AppDialog title="Finaliser et classer le rapport" onClose={() => { setPublishOpen(false); setError(''); }} isBusy={busy} footer={<>
      <button className="secondary-button" disabled={busy} onClick={() => setPublishOpen(false)}>Annuler</button>
      <button className="primary-button" disabled={busy} onClick={() => void act(async () => {
        const stamp = await loadLiftingStamp(db, report.company_id);
        const pdf = await buildLiftingPdf(report, entries, stamp);
        await publishLiftingInspection(db, report, pdf.blob, pdf.filename);
        setExpiryRevision((revision) => revision + 1);
        const loaded = await fetchLiftingRegister(db, report.vessel_id, report.kind);
        const published = liftingReportHistory(loaded.inspections, today).find((row) => row.report.id === report.id);
        setInspections(loaded.inspections);
        setReport(published?.report || null);
        setPublishOpen(false);
        setNotice(published?.status === 'archived'
          ? 'Rapport finalisé et archivé. Un rapport plus récent figure déjà dans Certificats flotte.'
          : 'Rapport finalisé et ajouté aux Certificats flotte du navire.');
      })}>{busy ? 'Classement en cours…' : 'Finaliser le rapport'}</button>
    </>}>
      <p>Le rapport portera le nom et le tampon d’<strong>{INSPECTOR}</strong>. Vérifiez le PDF brouillon avant de finaliser.</p>
      <p><strong>{report.vessel_snapshot.name}</strong> · Émission : {formatLiftingDate(report.issued_on)} · Échéance : {formatLiftingDate(report.expires_on)}</p>
      <p>Seul le rapport publié dont la date d’émission est la plus récente figure dans « Certificats flotte », catégorie {report.kind === 'towing' ? '08.5 - Remorques' : '08.3 - Accessoires de levage'}. Ce contrôle ne sera plus modifiable.</p>
      {error && <p role="alert" className="lifting-error">{error}</p>}
    </AppDialog>}
  </section>;
}
