import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { AlertTriangle, BellRing, CheckCircle2, Download, FileCheck2, FileText, FileUp, Folders, Package, PackageCheck, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { AppDialog } from '../../components/AppDialog';
import { ModuleRibbon, ModuleRibbonCommand, ModuleRibbonGroup } from '../../components/ModuleRibbon';
import { supabase } from '../../lib/supabaseClient';
import type { RoleKey } from '../permissions/roles';
import type { AppShellOutletContext } from '../shell/AppShell';
import { PHARMACY_EMERGENCY_BAG_KEY, PHARMACY_MEDICAL_SECTIONS, canManagePharmacy, formatPharmacyDate, blankPharmacyItem, parsePharmacyQuantity, pharmacyDesignationKey, pharmacyDotationKey, pharmacyDotationLabel, pharmacyItemStrength, pharmacyMedicalSection, pharmacyMedicalSectionLabel, pharmacyExpiryStatus, pharmacyStockDetails, pharmacyToday, pharmacyVesselExpiryCounts, selectPharmacyVessels, type PharmacyCategory, type PharmacyControl, type PharmacyDotationRequirement, type PharmacyItem, type PharmacyItemDraft, type PharmacyMedicalSection, type PharmacyVessel } from './pharmacyModel';
import { deletePharmacyCategory, downloadPharmacyControl, fetchPharmacyDotationRequirements, fetchPharmacyRegister, fetchPharmacyVesselExpiryCounts, fetchPharmacyVessels, savePharmacyCategory, savePharmacyItem, uploadPharmacyControl } from './pharmacyQueries';
import { PHARMACY_NOTIFICATIONS_CHANGED, usePharmacyAlertPolling } from './usePharmacyAlertPolling';
import { PharmacyCategoriesDialog } from './PharmacyCategoriesDialog';
import { PharmacyControlForm, PharmacyItemForm } from './PharmacyForms';
import { PharmacyPurchaseOrderReview } from './PharmacyPurchaseOrderReview';
import { buildPharmacyPurchaseOrderLines, type PharmacyPurchaseOrderLine } from './pharmacyPurchaseOrderLines';
import { downloadPharmacyPurchaseOrderSignature, fetchPharmacyPurchaseOrderContext } from './pharmacyPurchaseOrderQueries';
import { PharmacyVesselStrip } from './PharmacyVesselStrip';
import { PharmacyIcon } from './PharmacyIcon';
import { PharmacyAssignmentDialog, PharmacyOrdersDialog } from './PharmacyTrackingDialogs';
import { PharmacyInventoryRow } from './PharmacyInventoryRow';
import { buildInventoryRows, groupInventory, matchesInventory, projectInventory, sourceLabels, type InventoryFilter, type InventorySource } from './pharmacyInventory';
import { emptyTracking, fetchPharmacyTracking, pendingKey, receivePharmacyOrder, recordPharmacyOrder, setPharmacyAssignment, type PharmacyTracking } from './pharmacyTracking';
import './pharmacy.css';
import './pharmacyGroups.css';
import './pharmacyTracking.css';

type ItemFilter = InventoryFilter;
type ItemEditor = { item?: PharmacyItem; requirement?: PharmacyDotationRequirement };
type RequirementsRead = { client: SupabaseClient; vesselId: number; version: number; rows?: PharmacyDotationRequirement[]; tracking?: PharmacyTracking; failed?: boolean };
type PurchaseOrderReview = { batchId: string; vesselId: number; vesselName: string; issuedOn: string; medicalDotation: string; lines: PharmacyPurchaseOrderLine[] };
const FILTER_LABELS: Record<ItemFilter, string> = { all: 'Tous les articles', attention: 'À traiter', expiry: 'Péremptions à traiter', expired: 'Périmés', due: 'Échéance ≤ 30 j', low: 'Stock insuffisant', outside_dotation: 'Hors dotation', unknown: 'À vérifier', uncounted: 'Stock à renseigner', zero: 'Stock épuisé', ok: 'Stock complet', ordered: 'En Commande' };
function requestedFilter(value: string | null): ItemFilter { return value && value in FILTER_LABELS ? value as ItemFilter : 'all'; }
function messageOf(error: unknown) { return error && typeof error === 'object' && 'message' in error ? String(error.message) : 'Impossible de réaliser cette opération. Réessayez.'; }
const categoryKey = (name: string) => name.trim().toLocaleLowerCase('fr');
function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob); const anchor = document.createElement('a');
  anchor.href = url; anchor.download = filename; anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function PharmacyPage({ client, roles }: { client?: SupabaseClient; roles?: RoleKey[] }) {
  const context = useOutletContext<AppShellOutletContext | undefined>();
  const [searchParams, setSearchParams] = useSearchParams();
  const searchFilter = searchParams.get('filter');
  const requestedItem = Number(searchParams.get('item'));
  const requestedItemId = Number.isSafeInteger(requestedItem) && requestedItem > 0 ? requestedItem : 0;
  const [previewClient, setPreviewClient] = useState<SupabaseClient | null>(null);
  const preview = !client && !!context?.previewMode;
  const db = client || (preview ? previewClient : context?.client) || supabase;
  const [vessels, setVessels] = useState<PharmacyVessel[]>([]);
  const [vesselId, setVesselId] = useState(() => Number(searchParams.get('vessel')) || 0);
  const [items, setItems] = useState<PharmacyItem[]>([]);
  const [controls, setControls] = useState<PharmacyControl[]>([]);
  const [categoryRecords, setCategoryRecords] = useState<PharmacyCategory[]>([]);
  const [categoryScope, setCategoryScope] = useState<{ client: SupabaseClient; vessel: PharmacyVessel; medicalDotation: string; medicalSection: 'all' | PharmacyMedicalSection } | null>(null);
  const categoryInFlight = useRef(false);
  const categoryContextId = useRef(0);
  const sharedAlerts = !client && !preview ? context?.pharmacyAlerts : undefined;
  const standaloneScope = !sharedAlerts && (!preview || previewClient) ? context?.userId ?? 'standalone' : undefined;
  const standaloneCounts = usePharmacyAlertPolling(db, standaloneScope, fetchPharmacyVesselExpiryCounts);
  const sharedRows = sharedAlerts?.data;
  const sharedCounts = useMemo(() => sharedRows ? pharmacyVesselExpiryCounts(sharedRows) : null, [sharedRows]);
  const vesselExpiryCounts = sharedAlerts ? sharedCounts : standaloneCounts.data;
  const { loading: countsLoading, error: countsError, refresh: refreshVesselCounts } = sharedAlerts ?? standaloneCounts;
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [formError, setFormError] = useState('');
  const [purchaseOrderReview, setPurchaseOrderReview] = useState<PurchaseOrderReview | null>(null);
  const [purchaseOrderError, setPurchaseOrderError] = useState('');
  const purchaseOrderInFlight = useRef(false);
  const purchaseOrderScope = useRef(0);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [medicalDotation, setMedicalDotation] = useState('');
  const [medicalSection, setMedicalSection] = useState<'all' | PharmacyMedicalSection>('all');
  const [filter, setFilter] = useState<ItemFilter>(() => requestedFilter(searchFilter));
  const [source, setSource] = useState<InventorySource | 'all'>('all');
  const [assignmentItem, setAssignmentItem] = useState<PharmacyItem | null>(null);
  const [ordersOpen, setOrdersOpen] = useState(false);
  const [trackingError, setTrackingError] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [editor, setEditor] = useState<ItemEditor | null>(null);
  const [requirementsRead, setRequirementsRead] = useState<RequirementsRead | null>(null);
  const [requirementsVersion, setRequirementsVersion] = useState(0);
  const [controlOpen, setControlOpen] = useState(false);
  const [selected, setSelected] = useState<PharmacyItem | null>(null);
  const [removal, setRemoval] = useState<{ item: PharmacyItem; vesselName: string; client: SupabaseClient } | null>(null);
  const [removalError, setRemovalError] = useState('');
  const removalInFlight = useRef(false);
  const stockCountInFlight = useRef(false);
  const [stockNotice, setStockNotice] = useState('');
  const requestId = useRef(0);
  const lastItemLink = useRef<{ client: SupabaseClient; vesselId: number; itemId: number } | null>(null);
  const vessel = vessels.find((entry) => entry.id === vesselId);
  const manager = !!vessel?.can_manage && canManagePharmacy(roles || context?.roles || []);
  const canIssuePurchaseOrder = manager && !preview;
  const currentDotation = vessel?.medical_dotation?.trim() || '';
  const requirementVesselId = vessel?.id;
  const requirements = requirementsRead?.client === db && requirementsRead.vesselId === requirementVesselId && requirementsRead.version === requirementsVersion ? requirementsRead : null;
  const dotationOptions = new Map<string, string>([[pharmacyDotationKey(currentDotation), currentDotation]]);
  if (vessel?.medical_emergency_bag) dotationOptions.set(PHARMACY_EMERGENCY_BAG_KEY, PHARMACY_EMERGENCY_BAG_KEY);
  for (const record of [...categoryRecords, ...items]) {
    const key = pharmacyDotationKey(record.medical_dotation);
    if (key !== PHARMACY_EMERGENCY_BAG_KEY && !dotationOptions.has(key)) dotationOptions.set(key, record.medical_dotation?.trim() || '');
  }
  const selectedDotationKey = pharmacyDotationKey(medicalDotation);
  const tracking = requirements?.tracking ?? emptyTracking;
  const selectedRequirements = useMemo(() => (requirements?.rows ?? []).filter(entry => entry.dotation_key === selectedDotationKey), [requirements, selectedDotationKey]);
  const dotationItems = useMemo(() => items.filter(item => pharmacyDotationKey(item.medical_dotation) === selectedDotationKey), [items, selectedDotationKey]);
  const today = pharmacyToday();
  const inventory = useMemo(() => buildInventoryRows(dotationItems, selectedRequirements, tracking, today), [dotationItems, selectedRequirements, tracking, today]);
  const withCatalog = inventory.catalogs.has(selectedDotationKey);
  const regulatoryForItem = (item: PharmacyItem) => inventory.links.get(item.id);
  const dotationCategories = categoryRecords.filter((entry) => pharmacyDotationKey(entry.medical_dotation) === pharmacyDotationKey(medicalDotation));
  const sectionOptions = (Object.keys(PHARMACY_MEDICAL_SECTIONS) as PharmacyMedicalSection[]).filter((section) => section !== 'unclassified' || [...dotationItems, ...dotationCategories].some((entry) => pharmacyMedicalSection(entry.medical_section) === 'unclassified'));
  const sectionItems = dotationItems.filter((item) => medicalSection === 'all' || pharmacyMedicalSection(item.medical_section) === medicalSection);
  const sectionCategories = dotationCategories.filter((entry) => medicalSection === 'all' || pharmacyMedicalSection(entry.medical_section) === medicalSection);
  const isCurrentDotation = selectedDotationKey === pharmacyDotationKey(currentDotation)
    || (selectedDotationKey === PHARMACY_EMERGENCY_BAG_KEY && vessel?.medical_emergency_bag === true);
  const active = sectionItems.filter((item) => item.active);
  const categories = [...new Set([...sectionCategories.map((entry) => entry.name), ...sectionItems.map((item) => item.category), ...selectedRequirements.filter((entry) => medicalSection === 'all' || entry.medical_section === medicalSection).map((entry) => entry.category ?? '')].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
  const currentControl = controls.find((control) => control.is_current);
  const controlStatus = pharmacyExpiryStatus(currentControl?.expires_on || null);
  const visibleRows = inventory.rows.filter(r => (medicalSection === 'all' || r.section === medicalSection)
    && (source === 'all' || r.source === source) && (showInactive || r.source !== 'inactive'));
  const count = (state: InventoryFilter) => visibleRows.filter(r => r.source !== 'inactive' && matchesInventory(r, state, today)).length;
  const counts = { expired: count('expired'), due: count('due'), low: count('low'), unknown: count('unknown') };
  const normalizedQuery = pharmacyDesignationKey(query);
  const filtered = visibleRows.filter(r => (!category || category === r.category || r.lots.some(l => l.category === category))
    && matchesInventory(r, filter, today)
    && (!normalizedQuery || pharmacyDesignationKey([r.name, r.category, r.ref?.catalog_code, ...r.lots.flatMap(l =>
      [l.designation, l.brand, l.lot_number, l.notes, l.category])].join(' ')).includes(normalizedQuery)));
  const visibleCatalogue = !normalizedQuery && filter === 'all' && source === 'all' ? sectionCategories.filter((entry) => !category || entry.name === category) : [];
  const groups = groupInventory(filtered, visibleCatalogue, withCatalog);

  useEffect(() => {
    if (!preview) return;
    let cancelled = false;
    void import('./pharmacyPreview').then(({ createPharmacyPreviewClient }) => { if (!cancelled) setPreviewClient(createPharmacyPreviewClient()); }).catch((reason) => { if (!cancelled) { setError(messageOf(reason)); setLoading(false); } });
    return () => { cancelled = true; };
  }, [preview]);
  useEffect(() => {
    if (!requirementVesselId || (preview && !previewClient)) return;
    let cancelled = false;
    const scope = { client: db, vesselId: requirementVesselId, version: requirementsVersion };
    void Promise.all([fetchPharmacyDotationRequirements(db, requirementVesselId),
      preview ? emptyTracking : fetchPharmacyTracking(db, requirementVesselId)]).then(([rows, tracking]) => {
      if (!cancelled) setRequirementsRead({ ...scope, rows, tracking });
    }).catch(() => {
      if (!cancelled) setRequirementsRead({ ...scope, failed: true });
    });
    return () => { cancelled = true; };
  }, [db, preview, previewClient, requirementVesselId, requirementsVersion]);
  useEffect(() => {
    if (preview && !previewClient) return;
    let cancelled = false;
    setLoading(true);
    void fetchPharmacyVessels(db).then((loaded) => {
      if (cancelled) return;
      const selectable = selectPharmacyVessels(loaded);
      setVessels(selectable); setVesselId((current) => selectable.some((entry) => entry.id === current) ? current : selectable[0]?.id || 0);
      if (!selectable.length) setLoading(false);
    }).catch((reason) => { if (!cancelled) { setError(messageOf(reason)); setLoading(false); } });
    return () => { cancelled = true; };
  }, [db, preview, previewClient]);
  useEffect(() => {
    const requested = Number(searchParams.get('vessel'));
    if (requested && vessels.some((entry) => entry.id === requested)) setVesselId(requested);
  }, [searchParams, vessels]);
  useEffect(() => {
    categoryContextId.current += 1;
    setCategoryScope(null);
    return () => { categoryContextId.current += 1; };
  }, [db, vesselId, manager, searchFilter, medicalDotation, medicalSection, requestedItemId]);
  useEffect(() => {
    setPurchaseOrderReview(null);
    return () => { purchaseOrderScope.current += 1; };
  }, [db, vesselId, context?.userId, canIssuePurchaseOrder]);
  useEffect(() => {
    setSource('all'); setOrdersOpen(false); setAssignmentItem(null); setTrackingError('');
    setRemoval(null); setRemovalError('');
    setCategoryScope(null); setStockNotice('');
    if (!vessel) { setItems([]); setControls([]); setCategoryRecords([]); setSelected(null); return; }
    if (preview && !previewClient) return;
    const id = ++requestId.current;
    setLoading(true); setItems([]); setControls([]); setCategoryRecords([]); setSelected(null); setError(''); setNotice(''); setQuery(''); setCategory(''); setMedicalDotation(vessel.medical_dotation?.trim() || ''); setMedicalSection('all'); setFilter(requestedFilter(searchFilter)); setShowInactive(false); setEditor(null); setControlOpen(false);
    void fetchPharmacyRegister(db, vesselId).then((loaded) => {
      if (id !== requestId.current) return;
      setItems(loaded.items); setControls(loaded.controls); setCategoryRecords(loaded.categories);
      const previous = lastItemLink.current;
      const openLinkedItem = requestedItemId && (!previous || previous.client !== db || previous.vesselId !== vesselId || previous.itemId !== requestedItemId);
      lastItemLink.current = { client: db, vesselId, itemId: requestedItemId };
      const linked = openLinkedItem ? loaded.items.find((item) => item.id === requestedItemId && item.vessel_id === vesselId
        && (vessel.medical_emergency_bag || pharmacyDotationKey(item.medical_dotation) !== PHARMACY_EMERGENCY_BAG_KEY)) : undefined;
      if (linked) { setMedicalDotation(linked.medical_dotation?.trim() || ''); setMedicalSection(pharmacyMedicalSection(linked.medical_section)); setSelected(linked); setShowInactive(!linked.active); }
    }).catch((reason) => { if (id === requestId.current) setError(messageOf(reason)); }).finally(() => { if (id === requestId.current) setLoading(false); });
    return () => { requestId.current += 1; };
  }, [db, vessel, vesselId, preview, previewClient, searchFilter, requestedItemId]);

  async function reload(refreshCounts = true) {
    if (!vesselId) return;
    if (refreshCounts) refreshVesselCounts();
    setRequirementsVersion((version) => version + 1);
    const id = ++requestId.current; setLoading(true); setError('');
    let handedToVesselLoad = false;
    try {
      if (refreshCounts) {
        const refreshedVessels = selectPharmacyVessels(await fetchPharmacyVessels(db));
        if (id !== requestId.current) return;
        const refreshed = refreshedVessels.find((entry) => entry.id === vesselId);
        if (!refreshed || refreshed.can_manage !== vessel?.can_manage || pharmacyDotationKey(refreshed.medical_dotation) !== pharmacyDotationKey(vessel?.medical_dotation)
          || refreshed.medical_emergency_bag !== vessel?.medical_emergency_bag) {
          handedToVesselLoad = refreshedVessels.length > 0;
          setVessels(refreshedVessels);
          setVesselId(refreshed?.id || refreshedVessels[0]?.id || 0);
          return;
        }
      }
      const loaded = await fetchPharmacyRegister(db, vesselId);
      if (id === requestId.current) { setItems(loaded.items); setControls(loaded.controls); setCategoryRecords(loaded.categories); setSelected(null); }
    }
    catch (reason) { if (id === requestId.current) setError(messageOf(reason)); }
    finally { if (id === requestId.current && !handedToVesselLoad) setLoading(false); }
  }
  async function saveItem(draft: PharmacyItemDraft) {
    if (busy || !vessel) return;
    setBusy(true); setFormError('');
    try {
      const firstCount = Boolean(editor?.requirement && typeof draft.stock_quantity === 'number');
      await savePharmacyItem(db, vessel.id, firstCount ? { ...draft, initialize_stock_quantity: true } : draft, editor?.item);
      setEditor(null);
      await reload(false);
      setNotice('Article enregistré.');
      window.dispatchEvent(new Event(PHARMACY_NOTIFICATIONS_CHANGED));
    } catch (reason) { setFormError(messageOf(reason)); }
    finally { setBusy(false); }
  }
  async function saveOnboardQuantity(quantity: number, item?: PharmacyItem, requirement?: PharmacyDotationRequirement) {
    if (!vessel || !manager || loading || busy || stockCountInFlight.current) return;
    const target = item && items.find((entry) => entry.id === item.id && entry.vessel_id === vessel.id);
    if (item && (!target?.active || target.revision !== item.revision)) {
      setError('Cet article a été modifié. Actualisez l’inventaire avant de ressaisir la quantité.');
      return;
    }
    let draft: PharmacyItemDraft;
    if (target) {
      draft = {
        ...target,
        stock_unit: target.stock_unit || pharmacyStockDetails(target).stock.unit || null,
        strength: pharmacyItemStrength(target),
      };
    } else {
      if (!requirement || !isCurrentDotation || requirement.dotation_key !== selectedDotationKey) return;
      draft = {
        ...blankPharmacyItem(),
        designation: requirement.designation,
        category: requirement.category ?? '',
        medical_dotation: medicalDotation,
        medical_section: requirement.medical_section,
        required_quantity: requirement.required_quantity,
        required_stock_quantity: requirement.required_stock_quantity,
        required_stock_unit: requirement.required_stock_unit,
        required_strength: requirement.required_strength,
        required_package_size: requirement.required_package_size,
        stock_unit: requirement.required_stock_unit,
        strength: requirement.required_strength,
        initialize_stock_quantity: true,
      };
    }
    draft.quantity = String(quantity);
    draft.stock_quantity = quantity;
    draft.update_dotation_requirement = false;

    const viewId = requestId.current;
    stockCountInFlight.current = true; setBusy(true); setError(''); setNotice(''); setStockNotice('');
    try {
      await savePharmacyItem(db, vessel.id, draft, target);
      window.dispatchEvent(new Event(PHARMACY_NOTIFICATIONS_CHANGED));
      if (viewId !== requestId.current) return;
      try {
        const loaded = await fetchPharmacyRegister(db, vessel.id);
        if (viewId !== requestId.current) return;
        setItems(loaded.items);
        setCategoryRecords(loaded.categories);
        setSelected((previous) => previous ? loaded.items.find((entry) => entry.id === previous.id) ?? null : null);
        setStockNotice('Quantité à bord enregistrée.');
      } catch {
        if (viewId === requestId.current) setNotice('Quantité à bord enregistrée. Utilisez Actualiser l’inventaire pour recharger les articles.');
      }
    } catch (reason) {
      if (viewId === requestId.current) setError(messageOf(reason));
    } finally { stockCountInFlight.current = false; setBusy(false); }
  }

  async function changeCategory(operation: 'save' | 'delete', value: string, target?: PharmacyCategory, requestedSection?: PharmacyMedicalSection) {
    const scope = categoryScope;
    if (!scope || scope.client !== db || scope.vessel.id !== vesselId || pharmacyDotationKey(scope.medicalDotation) !== pharmacyDotationKey(medicalDotation) || scope.medicalSection !== medicalSection || !manager) throw new Error('Le navire, la dotation, la branche ou les droits ont changé. Rouvrez la gestion des catégories.');
    if (loading) throw new Error('L’inventaire est en cours d’actualisation. Réessayez après son chargement.');
    if (busy || categoryInFlight.current) throw new Error('Une modification est déjà en cours.');
    if (target) {
      const current = categoryRecords.find((entry) => entry.id === target.id && entry.vessel_id === vesselId);
      if (target.vessel_id !== vesselId || target.company_id !== scope.vessel.company_id || pharmacyDotationKey(target.medical_dotation) !== pharmacyDotationKey(scope.medicalDotation) || !current || current.revision !== target.revision || current.name !== target.name || pharmacyDotationKey(current.medical_dotation) !== pharmacyDotationKey(scope.medicalDotation) || pharmacyMedicalSection(current.medical_section) !== pharmacyMedicalSection(target.medical_section)) {
        throw new Error('Cette catégorie a été modifiée. Actualisez l’inventaire avant de réessayer.');
      }
    } else if (operation === 'delete') throw new Error('Catégorie introuvable.');
    const section = target ? pharmacyMedicalSection(target.medical_section) : requestedSection;
    if (!section) throw new Error('Choisissez une branche du catalogue.');
    const name = value.trim();
    if (operation === 'save') {
      if (!name || name.length > 200) throw new Error('Saisissez un nom de catégorie de 1 à 200 caractères.');
      if (dotationCategories.some((entry) => entry.id !== target?.id && pharmacyMedicalSection(entry.medical_section) === section && categoryKey(entry.name) === categoryKey(name))) throw new Error('Une catégorie porte déjà ce nom dans cette branche de la dotation.');
    }
    const contextId = categoryContextId.current;
    categoryInFlight.current = true; setBusy(true); setError(''); setNotice('');
    try {
      let savedId: number;
      if (operation === 'save') savedId = await savePharmacyCategory(db, scope.vessel.id, name, target, scope.medicalDotation, section);
      else {
        if (!target) throw new Error('Catégorie introuvable.');
        await deletePharmacyCategory(db, scope.vessel.id, target); savedId = target.id;
      }
      const success = operation === 'delete'
        ? `Catégorie « ${target!.name} » supprimée. Les articles et leur historique sont conservés.`
        : `Catégorie « ${name} » ${target ? 'renommée' : 'ajoutée'} au catalogue commun de la société (${pharmacyMedicalSectionLabel(section)}).`;
      if (contextId === categoryContextId.current) {
        const now = new Date().toISOString();
        setCategoryRecords((previous) => operation === 'delete' ? previous.filter((entry) => entry.id !== savedId)
          : [...previous.filter((entry) => entry.id !== savedId), { id: savedId, company_id: scope.vessel.company_id, vessel_id: scope.vessel.id,
            name, medical_dotation: scope.medicalDotation, medical_section: section, revision: target ? target.revision + 1 : 1, created_at: target?.created_at || now, updated_at: now }]);
        if (target) {
          const replacement = operation === 'delete' ? '' : name;
          const updateCategory = (item: PharmacyItem) => item.vessel_id === scope.vessel.id && pharmacyDotationKey(item.medical_dotation) === pharmacyDotationKey(scope.medicalDotation) && pharmacyMedicalSection(item.medical_section) === section && categoryKey(item.category) === categoryKey(target.name) && item.category !== replacement
            ? { ...item, category: replacement, category_id: operation === 'delete' ? null : savedId, revision: item.revision + 1, updated_at: now } : item;
          setItems((previous) => previous.map(updateCategory));
          setSelected((previous) => previous ? updateCategory(previous) : null);
          setCategory((previous) => categoryKey(previous) === categoryKey(target.name) ? (operation === 'delete' ? '' : name) : previous);
        }
        setNotice(success);
      }
      window.dispatchEvent(new Event(PHARMACY_NOTIFICATIONS_CHANGED));
      if (contextId === categoryContextId.current) {
        const refreshId = ++requestId.current;
        try {
          const loaded = await fetchPharmacyRegister(db, scope.vessel.id);
          if (contextId === categoryContextId.current && refreshId === requestId.current) {
            setItems(loaded.items); setControls(loaded.controls); setCategoryRecords(loaded.categories);
            setSelected((previous) => previous ? loaded.items.find((item) => item.id === previous.id && item.vessel_id === scope.vessel.id) || null : null);
          }
        } catch {
          if (contextId === categoryContextId.current && refreshId === requestId.current) setNotice(`${success} L’actualisation est indisponible ; utilisez Actualiser l’inventaire pour réessayer.`);
        }
      }
    } finally { categoryInFlight.current = false; setBusy(false); }
  }
  async function removeItem() {
    if (!removal || busy || removalInFlight.current || !manager || removal.client !== db || removal.item.vessel_id !== vesselId) return;
    const target = removal.item;
    const current = items.find((item) => item.id === target.id && item.vessel_id === target.vessel_id);
    if (!current?.active || current.revision !== target.revision) {
      setRemovalError('Cet article a été modifié. Actualisez l’inventaire avant de confirmer sa suppression.');
      return;
    }
    const viewId = requestId.current;
    const success = `Article « ${target.designation || target.brand || 'Sans désignation'} » supprimé de l’inventaire de ${removal.vesselName}. L’historique est conservé.`;
    const draft: PharmacyItemDraft = {
      section: target.section, category: target.category, brand: target.brand, designation: target.designation,
      lot_number: target.lot_number, quantity: target.quantity, required_quantity: target.required_quantity,
      expires_on: target.expires_on, expiry_text: target.expiry_text, expiry_precision: target.expiry_precision,
      notes: target.notes, active: false, medical_dotation: target.medical_dotation, medical_section: target.medical_section,
    };
    removalInFlight.current = true;
    setBusy(true); setRemovalError(''); setError(''); setNotice('');
    try {
      await savePharmacyItem(db, target.vessel_id, draft, target);
      // The RPC confirmed the removal. A later refresh cannot undo that result.
      if (viewId === requestId.current) {
        setItems((previous) => previous.map((item) => item.id === target.id && item.vessel_id === target.vessel_id
          ? { ...item, active: false, revision: target.revision + 1 } : item));
        setSelected((previous) => previous?.id === target.id ? null : previous);
        setRemoval(null); setNotice(success);
      }
      window.dispatchEvent(new Event(PHARMACY_NOTIFICATIONS_CHANGED));
      if (viewId === requestId.current) {
        const refreshId = ++requestId.current;
        try {
          const loaded = await fetchPharmacyRegister(db, target.vessel_id);
          if (refreshId === requestId.current) { setItems(loaded.items); setControls(loaded.controls); setCategoryRecords(loaded.categories); }
        } catch {
          if (refreshId === requestId.current) setNotice(`${success} L’actualisation est indisponible ; utilisez Actualiser l’inventaire pour réessayer.`);
        }
      }
    } catch (reason) {
      if (viewId === requestId.current) setRemovalError(messageOf(reason));
    } finally { removalInFlight.current = false; setBusy(false); }
  }
  async function saveControl(file: File, expiresOn: string, issuedOn: string) {
    if (busy || !vessel) return;
    setBusy(true); setFormError('');
    try { await uploadPharmacyControl(db, vessel, file, expiresOn, issuedOn, currentControl?.id || null); setControlOpen(false); await reload(false); setNotice('Contrôle pharmacie enregistré. Son échéance est surveillée à J−30.'); window.dispatchEvent(new Event(PHARMACY_NOTIFICATIONS_CHANGED)); }
    catch (reason) { setFormError(messageOf(reason)); }
    finally { setBusy(false); }
  }
  async function download(control: PharmacyControl) {
    if (busy) return;
    setBusy(true); setError('');
    try { saveBlob(await downloadPharmacyControl(db, control.storage_path), control.file_name); }
    catch (reason) { setError(messageOf(reason)); }
    finally { setBusy(false); }
  }
  async function updateTracking(action: () => Promise<void>, success: string) {
    if (busy || !manager || !vessel || preview) return;
    const taskScope = purchaseOrderScope.current;
    const id = requestId.current;
    setBusy(true); setTrackingError('');
    try {
      await action();
      if (id !== requestId.current) return;
      setAssignmentItem(null); setOrdersOpen(false);
      await reload(false);
      window.dispatchEvent(new Event(PHARMACY_NOTIFICATIONS_CHANGED));
      if (purchaseOrderScope.current === taskScope) setNotice(success);
    } catch (reason) {
      if (id === requestId.current) setTrackingError(messageOf(reason));
    } finally { setBusy(false); }
  }
  async function exportInventory() {
    if (!vessel || busy || loading) return;
    const id = requestId.current;
    setBusy(true); setError('');
    try {
      const { buildPharmacyWorkbook } = await import('./pharmacyWorkbook');
      const { blob, filename } = await buildPharmacyWorkbook(vessel, items, medicalDotation, today, inventory.rows);
      if (id === requestId.current) saveBlob(blob, filename);
    } catch (reason) {
      if (id === requestId.current) setError(messageOf(reason));
    } finally { setBusy(false); }
  }
  async function issuePurchaseOrder(quantities?: ReadonlyMap<number, string>) {
    if (!vessel || !canIssuePurchaseOrder || busy || loading || purchaseOrderInFlight.current) return;
    if (quantities && purchaseOrderReview?.vesselId !== vessel.id) return;
    const scope = purchaseOrderScope.current;
    purchaseOrderInFlight.current = true;
    setBusy(true); setError(''); setNotice(''); setPurchaseOrderError('');
    try {
      const [order, latest] = await Promise.all([fetchPharmacyPurchaseOrderContext(db, vessel.id), fetchPharmacyTracking(db, vessel.id)]);
      if (scope !== purchaseOrderScope.current) return;
      const { projected, targets } = projectInventory(order.items, order.requirements, latest);
      const lines = buildPharmacyPurchaseOrderLines(projected, targets, order.medical_dotation, order.issued_on, order.medical_emergency_bag, 'review')
        .map(line => {
          const pending = latest.orders.find(o => (o.catalog_code ?? undefined) === line.catalogCode
            && (!line.catalogCode && o.item_id && line.itemId ? o.item_id === line.itemId : pendingKey(o) === line.orderKey));
          return pending ? { ...line, quantity: null, pendingIssuer: pending.signer_name, canSkipReview: true, canExclude: true } : line;
        });
      if (quantities && (purchaseOrderReview?.issuedOn !== order.issued_on || purchaseOrderReview.medicalDotation !== order.medical_dotation || JSON.stringify(purchaseOrderReview.lines) !== JSON.stringify(lines))) {
        setPurchaseOrderReview(null);
        setError('La date ou l’inventaire a changé. Ouvrez à nouveau le bon de commande.');
        return;
      }
      if (!quantities && lines.length) {
        setPurchaseOrderReview({ batchId: crypto.randomUUID(), vesselId: vessel.id, vesselName: order.vessel_name, issuedOn: order.issued_on, medicalDotation: order.medical_dotation, lines });
        return;
      }
      const orderLines = lines.flatMap((line, index) => {
        const override = quantities?.get(index);
        if (override === undefined && line.quantity !== null) return [{ ...line, quantity: line.quantity }];
        const quantity = parsePharmacyQuantity(override || (line.quantity !== null || line.canSkipReview ? '0' : ''));
        if (quantity === 0) return [];
        if (!quantity || (line.unit === 'boîte' && !Number.isSafeInteger(quantity))) {
          throw new Error(`Renseignez une quantité valide pour ${line.designation}.`);
        }
        return [{ ...line, quantity, quantityNeedsReview: false, reason: line.canExclude && !line.canSkipReview ? 'Manquant' : line.reason }];
      });
      if (!orderLines.length) {
        setPurchaseOrderReview(null);
        const counted = order.items.some((item) => item.active && !item.outside_dotation && pharmacyStockDetails(item).stock.count !== null);
        setNotice(!counted && order.requirements.some((requirement) => requirement.catalog_code)
          ? 'Renseignez les quantités à bord pour calculer les besoins du bon de commande.'
          : 'Aucun article périmé ou manquant à commander pour la dotation actuelle.');
        return;
      }
      const [signature, { buildPharmacyPurchaseOrderPdf }] = await Promise.all([
        downloadPharmacyPurchaseOrderSignature(db, order),
        import('./pharmacyPurchaseOrderPdf'),
      ]);
      if (scope !== purchaseOrderScope.current) return;
      const { blob, filename } = await buildPharmacyPurchaseOrderPdf({
        issuedOn: order.issued_on,
        vesselName: order.vessel_name,
        registrationNumber: order.registration_number,
        imoNumber: order.imo_number,
        medicalDotation: pharmacyDotationLabel(order.medical_dotation),
        medicalEmergencyBag: order.medical_emergency_bag,
        armament: order.armament,
        flagState: order.flag_state,
        registrationPort: order.registration_port,
        signerName: order.signer_name,
        signerFunction: order.signer_function,
        signature,
        lines: orderLines,
      });
      if (scope !== purchaseOrderScope.current) return;
      if (!purchaseOrderReview) return;
      await recordPharmacyOrder(db, vessel.id, purchaseOrderReview.batchId, order.issued_on, orderLines);
      if (scope !== purchaseOrderScope.current) return;
      setRequirementsVersion(v => v + 1);
      saveBlob(blob, filename);
      setPurchaseOrderReview(null);
      setNotice('Bon de commande PDF téléchargé.');
    } catch (reason) {
      if (scope === purchaseOrderScope.current) (quantities ? setPurchaseOrderError : setError)(messageOf(reason));
    } finally {
      purchaseOrderInFlight.current = false;
      setBusy(false);
    }
  }
  const controlText = !currentControl ? 'À renseigner' : controlStatus === 'expired' ? 'Contrôle échu' : controlStatus === 'due' ? 'À renouveler sous 30 jours' : 'Contrôle à jour';
  return <section className="pharmacy-page">
    <header className="pharmacy-heading"><div><p>REGISTRES · SÉCURITÉ À BORD</p><h1><PharmacyIcon aria-hidden="true" size={27} /> Inventaire Pharmacie</h1></div></header>
    <ModuleRibbon ariaLabel="Commandes de l’inventaire pharmacie" singleRow>
      <ModuleRibbonGroup label="Documents">
        <ModuleRibbonCommand icon={<Download size={22} aria-hidden="true" />} label="Exporter Excel"
          title="Exporter les articles actifs du navire pour la dotation sélectionnée"
          disabled={!vessel || busy || loading || !requirements?.tracking || !inventory.rows.some(row => row.source !== 'inactive')} onClick={() => void exportInventory()} />
        {canIssuePurchaseOrder ? <ModuleRibbonCommand icon={<FileText size={22} aria-hidden="true" />} label="Bon de commande PDF"
          title="Commander des médicaments ou du matériel du navire, même à stock complet"
          disabled={busy || loading || !requirements?.tracking} onClick={() => void issuePurchaseOrder()} /> : null}
        {tracking.orders.length > 0 && <ModuleRibbonCommand icon={<PackageCheck size={22} aria-hidden="true" />} label={'En Commande (' + tracking.orders.length + ')'}
          title="Consulter les lignes en commande et leur émetteur" disabled={busy || loading} onClick={() => { setTrackingError(''); setOrdersOpen(true); }} />}
      </ModuleRibbonGroup>
    </ModuleRibbon>
    {preview ? <div className="pharmacy-demo">Démonstration · données fictives. Les inventaires importés sont disponibles dans l’espace connecté.</div> : null}
    <div className="pharmacy-vessel-bar"><PharmacyVesselStrip vessels={vessels} value={vesselId} disabled={busy} counts={vesselExpiryCounts} loading={countsLoading} onChange={(id) => { setVesselId(id); setSearchParams({ vessel: String(id) }, { replace: true }); }} /><div className="pharmacy-vessel-actions"><span className="pharmacy-vessel-meta">{loading ? 'Chargement de l’inventaire…' : `${active.length} articles actifs`}{!manager && vessel ? ' · Consultation' : ''}</span><div><button className="pharmacy-icon-button" aria-label="Actualiser l’inventaire" disabled={busy || loading || !vessel} onClick={() => void reload()} type="button"><RotateCcw size={17} /></button>{manager ? <><button className="sp-button sp-button--secondary" disabled={loading || busy} onClick={() => { if (!vessel) return; setNotice(''); setCategoryScope({ client: db, vessel: { ...vessel }, medicalDotation, medicalSection }); }} type="button"><Folders aria-hidden="true" size={16} /> Gérer les catégories</button><button className="primary-button" disabled={loading || busy || !isCurrentDotation} title={!isCurrentDotation ? `Les nouveaux articles sont ajoutés à la dotation actuelle du navire : ${pharmacyDotationLabel(currentDotation)}.` : undefined} onClick={() => { if (!isCurrentDotation) return; setFormError(''); setEditor({}); }} type="button"><Plus size={16} /> Ajouter un article</button></> : null}</div></div></div>
    {countsError ? <div className="pharmacy-message is-warning" role="alert">Compteurs d’alertes indisponibles : {countsError} Utilisez Actualiser l’inventaire pour réessayer.</div> : null}
    {requirements?.failed ? <div className="pharmacy-message is-warning" role="status">Catalogue et suivi des commandes indisponibles. Utilisez Actualiser l’inventaire pour réessayer.</div> : null}
    {error ? <div role="alert" className="pharmacy-message is-error">{error}</div> : null}{notice ? <div role="status" className="pharmacy-message is-success"><CheckCircle2 size={15} />{notice}</div> : null}
    <div className="pharmacy-metrics" aria-label="Synthèse de l’inventaire">
      <button className={`pharmacy-metric is-danger ${filter === 'expired' ? 'is-selected' : ''}`} disabled={loading} onClick={() => setFilter(filter === 'expired' ? 'all' : 'expired')} type="button"><span><AlertTriangle size={16} /> Périmés</span><strong>{loading ? '—' : counts.expired}</strong></button>
      <button className={`pharmacy-metric is-warning ${filter === 'due' ? 'is-selected' : ''}`} disabled={loading} onClick={() => setFilter(filter === 'due' ? 'all' : 'due')} type="button"><span><BellRing size={16} /> Échéance ≤ 30 j</span><strong>{loading ? '—' : counts.due}</strong></button>
      <button className={`pharmacy-metric is-warning ${filter === 'low' ? 'is-selected' : ''}`} disabled={loading} onClick={() => setFilter(filter === 'low' ? 'all' : 'low')} type="button"><span><Package size={16} /> Stock insuffisant</span><strong>{loading ? '—' : counts.low}</strong></button>
      <button className={`pharmacy-metric ${filter === 'unknown' ? 'is-selected' : ''}`} disabled={loading} onClick={() => setFilter(filter === 'unknown' ? 'all' : 'unknown')} type="button"><span><Search size={16} /> À vérifier</span><strong>{loading ? '—' : counts.unknown}</strong></button>
    </div>
    <div className="pharmacy-workspace">
      <div className="pharmacy-inventory-panel">
        <div className="pharmacy-filters">
          <label className="pharmacy-filter-field pharmacy-dotation-filter">Type de dotation médicale<select aria-label="Type de dotation médicale" disabled={loading} value={pharmacyDotationKey(medicalDotation)} onChange={(event) => { setMedicalDotation(dotationOptions.get(event.target.value) || ''); setSource('all'); setMedicalSection('all'); setCategory(''); setSelected(null); setEditor(null); setRemoval(null); setCategoryScope(null); setNotice(''); }}>
            {[...dotationOptions].map(([key, value]) => <option key={key} value={key}>{pharmacyDotationLabel(value)}{key === PHARMACY_EMERGENCY_BAG_KEY ? '' : key === pharmacyDotationKey(currentDotation) ? ' · actuelle' : ' · historique'}</option>)}
          </select></label>
          <label className="pharmacy-filter-field">Branche<select aria-label="Branche" disabled={loading} value={medicalSection} onChange={(event) => { setMedicalSection(event.target.value as 'all' | PharmacyMedicalSection); setCategory(''); setSelected(null); setEditor(null); setRemoval(null); setCategoryScope(null); setNotice(''); }}><option value="all">Toutes les branches</option>{sectionOptions.map((section) => <option key={section} value={section}>{pharmacyMedicalSectionLabel(section)}</option>)}</select></label>
          <label className="pharmacy-filter-field">Catégorie<select aria-label="Catégorie" value={category} onChange={(event) => setCategory(event.target.value)}><option value="">Toutes les catégories</option>{categories.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
          <label className="pharmacy-filter-field">État des articles<select aria-label="État des articles" value={filter} onChange={(event) => setFilter(event.target.value as ItemFilter)}>{Object.entries(FILTER_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="pharmacy-filter-field pharmacy-source-filter">Origine<select aria-label="Origine" value={source} onChange={event => {
            setSource(event.target.value as InventorySource | 'all'); setCategory('');
          }}><option value="all">Toutes les origines</option>
            {Object.entries(sourceLabels).filter(([key]) => key === source || (key !== 'inactive' && inventory.rows.some(r => r.source === key)))
              .map(([key, title]) => <option key={key} value={key}>{title}</option>)}
          </select></label>
          <label className="pharmacy-search"><Search size={16} aria-hidden="true" /><input aria-label="Rechercher un article" placeholder="Article, marque, lot…" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        </div>
        <div className="pharmacy-inventory-options"><span aria-live="polite">{stockNotice || `${filtered.length} / ${visibleRows.length} articles`}</span><label className="pharmacy-checkbox"><input type="checkbox" checked={showInactive} onChange={(event) => setShowInactive(event.target.checked)} /> Inclure les articles retirés</label></div>
        <div role="region" aria-label="Tableau de l’inventaire pharmacie" aria-busy={loading}>
          <table role="table" className={`pharmacy-table${manager ? ' has-row-actions' : ''}`}><thead role="rowgroup"><tr role="row"><th scope="col">Article / lot</th><th scope="col">À bord</th><th scope="col">Dotation</th><th scope="col">Péremption</th><th scope="col">État</th><th scope="col"><span className="pharmacy-sr-only">Actions</span></th></tr></thead>
            {loading ? <tbody role="rowgroup"><tr role="row"><td role="cell" colSpan={6} className="pharmacy-empty"><span role="status">Chargement des articles…</span></td></tr></tbody> : !vessel ? <tbody role="rowgroup"><tr role="row"><td role="cell" colSpan={6} className="pharmacy-empty">Aucun navire accessible pour votre profil.</td></tr></tbody> : <>
              <tbody role="rowgroup" className="pharmacy-dotation-group" data-pharmacy-dotation={pharmacyDotationKey(medicalDotation)}><tr role="row" className="pharmacy-dotation-row"><th colSpan={6}><div className="pharmacy-dotation-title"><span>Type de dotation médicale</span><strong>{pharmacyDotationLabel(medicalDotation)}</strong></div></th></tr></tbody>
              {sectionOptions.filter((section) => medicalSection === 'all' || section === medicalSection).map((section) => {
                const branchGroups = groups.filter((group) => group.section === section);
                return <Fragment key={section}><tbody role="rowgroup"><tr role="row" className="pharmacy-branch-row" data-pharmacy-section={section}><th colSpan={6}>{pharmacyMedicalSectionLabel(section)}</th></tr></tbody>
                  {branchGroups.length ? branchGroups.map(group => <tbody role="rowgroup" key={group.key}>
                    <tr role="row" className="pharmacy-category-row"><th scope="rowgroup" colSpan={6}><div>
                      <span><strong>{group.category}</strong>{(withCatalog || group.source !== 'internal') && group.category !== sourceLabels[group.source] && <small>{sourceLabels[group.source]}</small>}</span>
                      <em>{group.rows.length} article{group.rows.length > 1 ? 's' : ''}</em>
                    </div></th></tr>
                    {!group.rows.length ? <tr role="row"><td role="cell" className="pharmacy-empty pharmacy-empty-category" colSpan={6}>{dotationItems.some(item => pharmacyMedicalSection(item.medical_section) === group.section && categoryKey(item.category) === categoryKey(group.category)) ? 'Aucun article affiché sur ce navire avec les filtres actuels.' : 'Aucun article enregistré sur ce navire.'}</td></tr>
                      : group.rows.map(row => <PharmacyInventoryRow key={row.key} row={row}
                        manager={manager} current={isCurrentDotation} busy={busy} selected={selected?.id}
                        canLink={manager && isCurrentDotation && !preview && withCatalog}
                        onSelect={setSelected} onAssign={item => { setTrackingError(''); setAssignmentItem(item); }}
                        onEdit={(item, requirement) => { setFormError(''); setEditor(item ? { item } : { requirement }); }}
                        onCount={(quantity, item, requirement) => void saveOnboardQuantity(quantity, item, requirement)}
                        onRemove={item => {
                          if (busy || loading || !item.active || item.vessel_id !== vesselId) return;
                          setRemovalError(''); setRemoval({ item: { ...item }, vesselName: vessel.name, client: db });
                        }} />)}
                  </tbody>) : <tbody role="rowgroup"><tr role="row"><td role="cell" className="pharmacy-empty" colSpan={6}>Aucun article ne correspond aux filtres dans cette branche.</td></tr></tbody>}
                </Fragment>;
              })}
            </>}
          </table>
        </div>
      </div>
      <aside className="pharmacy-side-panel" aria-label="Contrôle et détails du navire">
        <section className="pharmacy-control-card"><header><span className="pharmacy-control-icon"><FileCheck2 size={21} /></span><div><h2>Contrôle Pharmacie</h2><p>Document du navire</p></div></header><span className={`pharmacy-badge is-${currentControl ? controlStatus : 'unknown'}`}>{controlText}</span><dl><div><dt>Échéance</dt><dd>{currentControl ? formatPharmacyDate(currentControl.expires_on) : 'Non renseignée'}</dd></div><div><dt>Dernier contrôle</dt><dd>{currentControl?.issued_on ? formatPharmacyDate(currentControl.issued_on) : 'Non renseigné'}</dd></div></dl>{currentControl ? <button className="secondary-button pharmacy-full-width" disabled={busy} onClick={() => void download(currentControl)} type="button"><Download size={15} /> Télécharger le document</button> : <p className="pharmacy-no-document">Aucun document déposé pour ce navire.</p>}{manager ? <button className="primary-button pharmacy-full-width" disabled={busy || loading} onClick={() => { setFormError(''); setControlOpen(true); }} type="button"><FileUp size={15} /> {currentControl ? 'Nouveau contrôle' : 'Déposer le document'}</button> : null}<p className="pharmacy-control-rule"><BellRing size={14} /> Alerte 30 jours avant l’échéance. Les échéances dépassées restent signalées.</p></section>
        {selected ? <section className="pharmacy-detail-card">
          <header><h3>Détail de l’article</h3><button className="pharmacy-text-button" onClick={() => setSelected(null)} type="button">Fermer</button></header>
          <div className="pharmacy-item-name"><strong>{selected.designation || selected.brand}</strong>{selected.outside_dotation ? <em>(hors dotation obligatoire)</em> : null}</div>
          <dl>
            <div><dt>Type de dotation médicale</dt><dd>{pharmacyDotationLabel(selected.medical_dotation)}</dd></div>
            <div><dt>Branche</dt><dd>{pharmacyMedicalSectionLabel(selected.medical_section)}</dd></div>
            <div><dt>Catégorie</dt><dd>{selected.category || '—'}</dd></div>
          </dl>
          <p className="pharmacy-item-notes">{selected.notes || 'Aucune observation.'}</p>
          {selected.source_file ? <p className="pharmacy-source">{selected.source_file}<br />{selected.source_sheet} · ligne {selected.source_row}</p> : null}
        </section> : <section className="pharmacy-reading-note"><h3>Lecture de l’inventaire</h3><p>Un stock inférieur à la dotation est à renouveler. Les quantités non comparables sont indiquées « à vérifier ».</p><p>Pour les articles hors dotation, les alertes portent uniquement sur les dates de péremption renseignées. Pour un mois seul, le repère de date du fichier sert au calcul des alertes. Vérifiez la date complète à bord.</p></section>}
        {controls.length > 1 ? <details className="pharmacy-history"><summary>Historique des contrôles ({controls.length - 1})</summary>{controls.filter((control) => !control.is_current).map((control) => <button key={control.id} onClick={() => void download(control)} disabled={busy} type="button"><Download size={14} /><span>{control.file_name}<small>Échéance {formatPharmacyDate(control.expires_on)}</small></span></button>)}</details> : null}
      </aside>
    </div>
    {assignmentItem && vessel && assignmentItem.vessel_id === vessel.id && manager && !preview && <PharmacyAssignmentDialog
      item={assignmentItem} vessel={vessel.name} references={selectedRequirements}
      assignment={tracking.assignments.find(a => a.item_id === assignmentItem.id)} busy={busy} error={trackingError}
      onClose={() => setAssignmentItem(null)} onApply={(code, internal, revision) => void updateTracking(
        () => setPharmacyAssignment(db, vessel.id, assignmentItem.id, code, internal, revision), 'Affectation enregistrée. La fiche d’origine est conservée.')} />}
    {ordersOpen && vessel && <PharmacyOrdersDialog orders={tracking.orders} vessel={vessel.name} manager={manager && !preview} busy={busy} error={trackingError}
      onClose={() => setOrdersOpen(false)} onReceive={id => void updateTracking(() => receivePharmacyOrder(db, vessel.id, id),
        'Réception confirmée. Pensez à mettre à jour le stock et les lots reçus.')} />}
    {editor ? <PharmacyItemForm item={editor.item} medicalDotation={medicalDotation} medicalSection={editor.requirement?.medical_section ?? (medicalSection === 'all' ? undefined : medicalSection)} initialDesignation={editor.requirement?.designation} initialCategory={editor.requirement?.category} categoryRecords={dotationCategories} categories={categories} requirements={requirements?.rows} requirementsPending={Boolean(requirementVesselId && !requirements)} requirementsError={requirements?.failed} busy={busy} error={formError} onClose={() => setEditor(null)} onSave={(draft) => void saveItem(draft)} /> : null}
    {categoryScope && categoryScope.client === db && categoryScope.vessel.id === vesselId && pharmacyDotationKey(categoryScope.medicalDotation) === pharmacyDotationKey(medicalDotation) && categoryScope.medicalSection === medicalSection && manager ? <PharmacyCategoriesDialog
      vesselName={categoryScope.vessel.name} medicalDotation={categoryScope.medicalDotation} initialMedicalSection={categoryScope.medicalSection} categories={dotationCategories} items={dotationItems} busy={busy || loading} notice={notice}
      onClose={() => { if (!categoryInFlight.current) setCategoryScope(null); }}
      onSave={(name, target, section) => changeCategory('save', name, target, section)} onDelete={(target) => changeCategory('delete', '', target)} /> : null}
    {removal && removal.client === db && removal.item.vessel_id === vesselId && manager ? <AppDialog
      title={`Supprimer ${removal.item.designation || removal.item.brand || 'Article sans désignation'}`}
      eyebrow={`Inventaire Pharmacie · ${removal.vesselName}`} icon={<Trash2 aria-hidden="true" size={20} />} size="sm" isBusy={busy}
      description={regulatoryForItem(removal.item) ? 'Le stock enregistré sera retiré. La référence réglementaire restera à renseigner.' : 'L’article sera retiré de l’inventaire actif. Son historique sera conservé.'}
      onClose={() => { if (!removalInFlight.current) setRemoval(null); }}
      footer={<div className="app-dialog__actions"><button className="is-secondary" disabled={busy} onClick={() => setRemoval(null)} type="button">Annuler</button><button className="is-danger" disabled={busy} onClick={() => void removeItem()} type="button">{busy ? 'Suppression…' : 'Supprimer'}</button></div>}>
      <p>Confirmer la suppression de <strong>{removal.item.designation || removal.item.brand || 'Article sans désignation'}</strong> sur <strong>{removal.vesselName}</strong> ?</p>
      {removalError ? <p className="pharmacy-message is-error" role="alert">{removalError}</p> : null}
    </AppDialog> : null}
    {controlOpen && vessel ? <PharmacyControlForm vesselName={vessel.name} busy={busy} error={formError} onClose={() => setControlOpen(false)} onSave={(file, expiresOn, issuedOn) => void saveControl(file, expiresOn, issuedOn)} /> : null}
    {purchaseOrderReview?.vesselId === vesselId && canIssuePurchaseOrder ? <PharmacyPurchaseOrderReview
      vesselName={purchaseOrderReview.vesselName} lines={purchaseOrderReview.lines} busy={busy} error={purchaseOrderError}
      onClose={() => setPurchaseOrderReview(null)} onSubmit={(quantities) => void issuePurchaseOrder(quantities)} /> : null}
  </section>;
}
