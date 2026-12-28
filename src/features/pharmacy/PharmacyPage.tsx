import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { AlertTriangle, BellRing, Check, CheckCircle2, ChevronDown, Download, FileCheck2, FileText, FileUp, Folders, Package, Pencil, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { AppDialog } from '../../components/AppDialog';
import { ModuleRibbon, ModuleRibbonCommand, ModuleRibbonGroup } from '../../components/ModuleRibbon';
import { supabase } from '../../lib/supabaseClient';
import type { RoleKey } from '../permissions/roles';
import type { AppShellOutletContext } from '../shell/AppShell';
import { PHARMACY_EMERGENCY_BAG_KEY, PHARMACY_MEDICAL_SECTIONS, canManagePharmacy, formatPharmacyDate, formatPharmacyItemExpiry, formatPharmacyStockQuantity, blankPharmacyItem, groupPharmacyItems, parsePharmacyQuantity, pharmacyDesignationKey, pharmacyDotationKey, pharmacyDotationLabel, pharmacyItemExpiryStatus, pharmacyItemStrength, pharmacyMedicalSection, pharmacyMedicalSectionLabel, pharmacyRequirementKey, pharmacyExpiryStatus, pharmacyQuantityLabel, pharmacyStockDetails, pharmacyStockStatus, pharmacyVesselExpiryCounts, selectPharmacyVessels, type PharmacyCategory, type PharmacyControl, type PharmacyDotationRequirement, type PharmacyItem, type PharmacyItemDraft, type PharmacyMedicalSection, type PharmacyVessel } from './pharmacyModel';
import { deletePharmacyCategory, downloadPharmacyControl, fetchPharmacyDotationRequirements, fetchPharmacyRegister, fetchPharmacyVesselExpiryCounts, fetchPharmacyVessels, savePharmacyCategory, savePharmacyItem, uploadPharmacyControl } from './pharmacyQueries';
import { PHARMACY_NOTIFICATIONS_CHANGED, usePharmacyAlertPolling } from './usePharmacyAlertPolling';
import { PharmacyCategoriesDialog } from './PharmacyCategoriesDialog';
import { PharmacyControlForm, PharmacyItemForm } from './PharmacyForms';
import { PharmacyPurchaseOrderReview } from './PharmacyPurchaseOrderReview';
import { buildPharmacyPurchaseOrderLines, type PharmacyPurchaseOrderLine } from './pharmacyPurchaseOrderLines';
import { downloadPharmacyPurchaseOrderSignature, fetchPharmacyPurchaseOrderContext } from './pharmacyPurchaseOrderQueries';
import { PharmacyVesselStrip } from './PharmacyVesselStrip';
import { PharmacyIcon } from './PharmacyIcon';
import './pharmacy.css';
import './pharmacyGroups.css';

type ItemFilter = 'all' | 'attention' | 'expiry' | 'expired' | 'due' | 'low' | 'outside_dotation' | 'unknown';
type ItemEditor = { item?: PharmacyItem; requirement?: PharmacyDotationRequirement };
type RequirementsRead = { client: SupabaseClient; vesselId: number; version: number; rows?: PharmacyDotationRequirement[]; failed?: boolean };
type PurchaseOrderReview = { vesselId: number; vesselName: string; issuedOn: string; medicalDotation: string; lines: PharmacyPurchaseOrderLine[] };
const FILTER_LABELS: Record<ItemFilter, string> = { all: 'Tous les articles', attention: 'À traiter', expiry: 'Péremptions à traiter', expired: 'Périmés', due: 'Échéance ≤ 30 j', low: 'Stock insuffisant', outside_dotation: 'Hors dotation', unknown: 'À vérifier' };
function requestedFilter(value: string | null): ItemFilter { return value && value in FILTER_LABELS ? value as ItemFilter : 'all'; }
function messageOf(error: unknown) { return error && typeof error === 'object' && 'message' in error ? String(error.message) : 'Impossible de réaliser cette opération. Réessayez.'; }
const categoryKey = (name: string) => name.trim().toLocaleLowerCase('fr');
const expiryLabels = { expired: 'Périmé', due: 'Échéance ≤ 30 j', unknown: 'Date à vérifier', valid: 'Date valide' };
function matchesItemFilter(item: PharmacyItem, filter: ItemFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'low') return pharmacyStockStatus(item) === 'low';
  if (filter === 'outside_dotation') return Boolean(item.outside_dotation);
  const expiry = pharmacyItemExpiryStatus(item);
  const expiryAlert = expiry === 'expired' || expiry === 'due';
  if (filter === 'attention') return expiryAlert || pharmacyStockStatus(item) === 'low';
  if (filter === 'expiry') return expiryAlert;
  if (filter === 'unknown') return expiry === 'unknown' || pharmacyStockStatus(item) === 'unknown';
  return expiry === filter;
}
function ItemStatus({ item }: { item: PharmacyItem }) {
  const expiry = pharmacyItemExpiryStatus(item);
  const stock = pharmacyStockStatus(item);
  return <div className="pharmacy-row-status">
    {item.outside_dotation ? <span className="pharmacy-badge is-unknown">Hors dotation</span> : null}
    {expiry !== 'none' ? <span className={`pharmacy-badge is-${expiry}`}>{expiry === 'expired' || expiry === 'due' ? <AlertTriangle size={12} /> : expiry === 'valid' ? <Check size={12} /> : null}{expiryLabels[expiry]}</span> : null}
    {stock === 'low' ? <span className="pharmacy-stock-low">Stock insuffisant</span> : stock === 'unknown' ? <span className="pharmacy-stock-unknown">Stock à vérifier</span> : expiry === 'none' && !item.outside_dotation ? '—' : null}
  </div>;
}
function QuantityDetails({ values }: { values: Array<string | null | undefined> }) {
  const details = values.filter(Boolean);
  return details.length ? <small className="pharmacy-quantity-details">
    {details.map((detail, index) => <Fragment key={index}>{index > 0 ? ' · ' : ''}<span>{detail}</span></Fragment>)}
  </small> : null;
}
function InlineStockQuantity({ designation, initialValue = '', unit, busy, onSave }: {
  designation: string; initialValue?: string; unit?: string | null; busy: boolean; onSave: (quantity: number) => void;
}) {
  const [value, setValue] = useState(initialValue);
  const [invalid, setInvalid] = useState(false);
  const changed = value.trim() !== initialValue.trim();
  return <form className="pharmacy-stock-entry" onSubmit={(event) => {
    event.preventDefault();
    if (!changed || busy) return;
    const quantity = parsePharmacyQuantity(value);
    if (quantity === null) { setInvalid(true); return; }
    onSave(quantity);
  }}>
    <input aria-label={`Quantité à bord de ${designation}`} aria-invalid={invalid || undefined}
      inputMode="decimal" maxLength={24} placeholder="—" value={value} disabled={busy}
      onChange={(event) => { setValue(event.target.value); setInvalid(false); }}
      onKeyDown={(event) => { if (event.key === 'Escape') { setValue(initialValue); setInvalid(false); } }} />
    {unit ? <small className="pharmacy-stock-unit">{unit}</small> : null}
    <button className="sp-button sp-button--secondary" aria-label={`Enregistrer la quantité de ${designation}`}
      title="Enregistrer la quantité" disabled={busy || !changed} type="submit"><Check aria-hidden="true" size={16} /></button>
    {invalid ? <small className="pharmacy-stock-error" role="alert">Saisissez un nombre positif ou zéro.</small> : null}
  </form>;
}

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
  const selectedRequirements = (requirements?.rows ?? []).filter((entry) => entry.dotation_key === selectedDotationKey);
  const regulatoryRequirements = new Map(selectedRequirements.filter((entry) => entry.catalog_code).map((entry) =>
    [pharmacyRequirementKey(entry.dotation_key, entry.medical_section, entry.designation_key), entry]));
  const regulatoryForItem = (item: PharmacyItem) => item.outside_dotation ? undefined
    : regulatoryRequirements.get(pharmacyRequirementKey(item.medical_dotation, item.medical_section, pharmacyDesignationKey(item.designation)));
  const dotationItems = items.filter((item) => pharmacyDotationKey(item.medical_dotation) === selectedDotationKey)
    .map((item) => {
      const reference = regulatoryForItem(item);
      if (!reference) return item;
      return { ...item,
        d217_applicability: reference.applicability,
        required_quantity: reference.required_quantity,
        required_stock_quantity: reference.required_stock_quantity,
        required_stock_unit: reference.required_stock_unit,
        required_strength: reference.required_strength,
        required_package_size: reference.required_package_size,
      };
    });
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
  const counts = {
    expired: active.filter((item) => matchesItemFilter(item, 'expired')).length,
    due: active.filter((item) => matchesItemFilter(item, 'due')).length,
    low: active.filter((item) => matchesItemFilter(item, 'low')).length,
    unknown: active.filter((item) => matchesItemFilter(item, 'unknown')).length,
  };
  const normalizedQuery = query.toLocaleLowerCase('fr');
  const filtered = sectionItems.filter((item) => (showInactive || item.active) && (!category || item.category === category)
    && `${item.designation} ${item.brand} ${item.lot_number} ${item.notes} ${item.category}`.toLocaleLowerCase('fr').includes(normalizedQuery)
    && matchesItemFilter(item, filter));
  const visibleCatalogue = !normalizedQuery && filter === 'all' ? sectionCategories.filter((entry) => !category || entry.name === category) : [];
  const groups = groupPharmacyItems(filtered, visibleCatalogue);
  const existingRequirements = new Set(dotationItems.filter((item) => item.active && !item.outside_dotation)
    .map((item) => pharmacyRequirementKey(item.medical_dotation, item.medical_section, pharmacyDesignationKey(item.designation))));
  const missingStocks = filter === 'all' ? selectedRequirements.filter((entry) =>
    (medicalSection === 'all' || medicalSection === entry.medical_section)
    && (!category || entry.category === category)
    && (entry.catalog_code || entry.required_stock_quantity != null || entry.required_quantity.trim())
    && !existingRequirements.has(pharmacyRequirementKey(entry.dotation_key, entry.medical_section, entry.designation_key))
    && pharmacyDesignationKey([entry.designation, entry.category].filter(Boolean).join(' ')).includes(pharmacyDesignationKey(normalizedQuery))) : [];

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
    void fetchPharmacyDotationRequirements(db, requirementVesselId).then((rows) => {
      if (!cancelled) setRequirementsRead({ ...scope, rows });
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
  async function exportInventory() {
    if (!vessel || busy || loading) return;
    const id = requestId.current;
    setBusy(true); setError('');
    try {
      const { buildPharmacyWorkbook } = await import('./pharmacyWorkbook');
      const { blob, filename } = await buildPharmacyWorkbook(vessel, items, medicalDotation);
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
      const order = await fetchPharmacyPurchaseOrderContext(db, vessel.id);
      if (scope !== purchaseOrderScope.current) return;
      const lines = buildPharmacyPurchaseOrderLines(order.items, order.requirements, order.medical_dotation, order.issued_on, order.medical_emergency_bag, 'review');
      if (quantities && (purchaseOrderReview?.issuedOn !== order.issued_on || purchaseOrderReview.medicalDotation !== order.medical_dotation || JSON.stringify(purchaseOrderReview.lines) !== JSON.stringify(lines))) {
        setPurchaseOrderReview(null);
        setError('La date ou l’inventaire a changé. Ouvrez à nouveau le bon de commande.');
        return;
      }
      if (!quantities && lines.length) {
        setPurchaseOrderReview({ vesselId: vessel.id, vesselName: order.vessel_name, issuedOn: order.issued_on, medicalDotation: order.medical_dotation, lines });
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
          disabled={!vessel || busy || loading || !dotationItems.some(item => item.active)} onClick={() => void exportInventory()} />
        {canIssuePurchaseOrder ? <ModuleRibbonCommand icon={<FileText size={22} aria-hidden="true" />} label="Bon de commande PDF"
          title="Commander des médicaments ou du matériel du navire, même à stock complet"
          disabled={busy || loading} onClick={() => void issuePurchaseOrder()} /> : null}
      </ModuleRibbonGroup>
    </ModuleRibbon>
    {preview ? <div className="pharmacy-demo">Démonstration · données fictives. Les inventaires importés sont disponibles dans l’espace connecté.</div> : null}
    <div className="pharmacy-vessel-bar"><PharmacyVesselStrip vessels={vessels} value={vesselId} disabled={busy} counts={vesselExpiryCounts} loading={countsLoading} onChange={(id) => { setVesselId(id); setSearchParams({ vessel: String(id) }, { replace: true }); }} /><div className="pharmacy-vessel-actions"><span className="pharmacy-vessel-meta">{loading ? 'Chargement de l’inventaire…' : `${active.length} articles actifs`}{!manager && vessel ? ' · Consultation' : ''}</span><div><button className="pharmacy-icon-button" aria-label="Actualiser l’inventaire" disabled={busy || loading || !vessel} onClick={() => void reload()} type="button"><RotateCcw size={17} /></button>{manager ? <><button className="sp-button sp-button--secondary" disabled={loading || busy} onClick={() => { if (!vessel) return; setNotice(''); setCategoryScope({ client: db, vessel: { ...vessel }, medicalDotation, medicalSection }); }} type="button"><Folders aria-hidden="true" size={16} /> Gérer les catégories</button><button className="primary-button" disabled={loading || busy || !isCurrentDotation} title={!isCurrentDotation ? `Les nouveaux articles sont ajoutés à la dotation actuelle du navire : ${pharmacyDotationLabel(currentDotation)}.` : undefined} onClick={() => { if (!isCurrentDotation) return; setFormError(''); setEditor({}); }} type="button"><Plus size={16} /> Ajouter un article</button></> : null}</div></div></div>
    {countsError ? <div className="pharmacy-message is-warning" role="alert">Compteurs d’alertes indisponibles : {countsError} Utilisez Actualiser l’inventaire pour réessayer.</div> : null}
    {requirements?.failed ? <div className="pharmacy-message is-warning" role="status">Dotation commune indisponible. Utilisez Actualiser l’inventaire pour réessayer.</div> : null}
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
          <label className="pharmacy-filter-field pharmacy-dotation-filter">Type de dotation médicale<select aria-label="Type de dotation médicale" disabled={loading} value={pharmacyDotationKey(medicalDotation)} onChange={(event) => { setMedicalDotation(dotationOptions.get(event.target.value) || ''); setMedicalSection('all'); setCategory(''); setSelected(null); setEditor(null); setRemoval(null); setCategoryScope(null); setNotice(''); }}>
            {[...dotationOptions].map(([key, value]) => <option key={key} value={key}>{pharmacyDotationLabel(value)}{key === PHARMACY_EMERGENCY_BAG_KEY ? '' : key === pharmacyDotationKey(currentDotation) ? ' · actuelle' : ' · historique'}</option>)}
          </select></label>
          <label className="pharmacy-filter-field">Branche<select aria-label="Branche" disabled={loading} value={medicalSection} onChange={(event) => { setMedicalSection(event.target.value as 'all' | PharmacyMedicalSection); setCategory(''); setSelected(null); setEditor(null); setRemoval(null); setCategoryScope(null); setNotice(''); }}><option value="all">Toutes les branches</option>{sectionOptions.map((section) => <option key={section} value={section}>{pharmacyMedicalSectionLabel(section)}</option>)}</select></label>
          <label className="pharmacy-filter-field">Catégorie<select aria-label="Catégorie" value={category} onChange={(event) => setCategory(event.target.value)}><option value="">Toutes les catégories</option>{categories.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
          <label className="pharmacy-filter-field">État des articles<select aria-label="État des articles" value={filter} onChange={(event) => setFilter(event.target.value as ItemFilter)}>{Object.entries(FILTER_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="pharmacy-search"><Search size={16} aria-hidden="true" /><input aria-label="Rechercher un article" placeholder="Article, marque, lot…" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        </div>
        <div className="pharmacy-inventory-options"><span aria-live="polite">{stockNotice || `${filtered.length} / ${showInactive ? sectionItems.length : active.length} articles`}</span><label className="pharmacy-checkbox"><input type="checkbox" checked={showInactive} onChange={(event) => setShowInactive(event.target.checked)} /> Inclure les articles retirés</label></div>
        <div role="region" aria-label="Tableau de l’inventaire pharmacie" aria-busy={loading}>
          <table role="table" className={`pharmacy-table${manager ? ' has-row-actions' : ''}`}><thead role="rowgroup"><tr role="row"><th scope="col">Article / lot</th><th scope="col">À bord</th><th scope="col">Dotation</th><th scope="col">Péremption</th><th scope="col">État</th><th scope="col"><span className="pharmacy-sr-only">Actions</span></th></tr></thead>
            {loading ? <tbody role="rowgroup"><tr role="row"><td role="cell" colSpan={6} className="pharmacy-empty"><span role="status">Chargement des articles…</span></td></tr></tbody> : !vessel ? <tbody role="rowgroup"><tr role="row"><td role="cell" colSpan={6} className="pharmacy-empty">Aucun navire accessible pour votre profil.</td></tr></tbody> : <>
              <tbody role="rowgroup" className="pharmacy-dotation-group" data-pharmacy-dotation={pharmacyDotationKey(medicalDotation)}><tr role="row" className="pharmacy-dotation-row"><th colSpan={6}><div className="pharmacy-dotation-title"><span>Type de dotation médicale</span><strong>{pharmacyDotationLabel(medicalDotation)}</strong></div></th></tr></tbody>
              {sectionOptions.filter((section) => medicalSection === 'all' || section === medicalSection).map((section) => {
                const branchGroups = groups.filter((group) => group.medical_section === section);
                const branchMissingStocks = missingStocks.filter((entry) => entry.medical_section === section);
                return <Fragment key={section}><tbody role="rowgroup"><tr role="row" className="pharmacy-branch-row" data-pharmacy-section={section}><th colSpan={6}>{pharmacyMedicalSectionLabel(section)}</th></tr></tbody>
                {branchGroups.length ? branchGroups.map((group) => <tbody role="rowgroup" key={group.key}>
              <tr role="row" className="pharmacy-category-row"><th scope="rowgroup" colSpan={6}><div><span><strong>{group.category}</strong></span><em>{group.items.length} article{group.items.length > 1 ? 's' : ''}</em></div></th></tr>
              {!group.items.length ? <tr role="row"><td role="cell" className="pharmacy-empty pharmacy-empty-category" colSpan={6}>{dotationItems.some((item) => pharmacyMedicalSection(item.medical_section) === group.medical_section && categoryKey(item.category) === categoryKey(group.category)) ? 'Aucun article affiché sur ce navire avec les filtres actuels.' : 'Aucun article enregistré sur ce navire.'}</td></tr> : group.items.map((item) => {
                const reference = regulatoryForItem(item);
                const dosage = item.stock_quantity != null ? pharmacyItemStrength(item) : item.strength;
                const details = [item.brand, item.lot_number ? `Lot ${item.lot_number}` : ''].filter(Boolean).join(' · ');
                return <tr role="row" data-pharmacy-item={item.id} key={item.id} className={`pharmacy-item-row ${!item.active ? 'is-inactive' : ''} ${selected?.id === item.id ? 'is-selected' : ''}`}>
                  <td role="cell">
                    <div className="pharmacy-item-name">
                      <button className="pharmacy-item-title" onClick={() => setSelected(item)} type="button">{item.designation || item.brand || 'Article sans désignation'}</button>
                      <small>{details || item.category || 'Sans catégorie'}</small>
                      {item.outside_dotation ? <em>(hors dotation obligatoire)</em> : null}
                    </div>
                  </td>
                  <td role="cell" data-label="À bord" className={pharmacyStockStatus(item) === 'low' ? 'pharmacy-low-value' : ''}>
                    {manager && item.active ? <InlineStockQuantity key={item.revision} designation={item.designation || item.brand}
                      initialValue={item.stock_quantity?.toString().replace('.', ',') ?? item.quantity}
                      unit={item.stock_unit} busy={busy} onSave={(quantity) => void saveOnboardQuantity(quantity, item)} />
                      : pharmacyQuantityLabel(item, 'stock')}
                    <QuantityDetails values={[dosage ? dosage + ' par unité' : null, item.package_size ? item.package_size + ' par boîte' : null, item.stock_packaging]} />
                  </td>
                  <td role="cell" data-label="Dotation">{item.outside_dotation ? '—' : <>
                    {pharmacyQuantityLabel(item, 'required')}
                    <QuantityDetails values={[
                      reference?.packaging || (item.required_strength ? item.required_strength + ' par unité' : null),
                      item.required_package_size ? item.required_package_size + ' par boîte' : null,
                      reference?.regulatory_notes,
                    ]} />
                  </>}</td>
                  <td role="cell" data-label="Péremption">{formatPharmacyItemExpiry(item)}{!item.no_expiry && item.expiry_precision === 'month' && item.expires_on ? <small className="pharmacy-expiry-detail">Mois indiqué</small> : null}</td>
                  <td role="cell" data-label="État"><ItemStatus item={item} /></td>
                  <td role="cell">{manager ? <div className="pharmacy-row-actions">
                    <button className="sp-button sp-button--secondary" aria-label={`Modifier ${item.designation || item.brand}`} disabled={busy} onClick={() => { setFormError(''); setEditor({ item }); }} type="button"><Pencil aria-hidden="true" size={16} /></button>
                    <button className="sp-button sp-button--secondary" aria-label={`Supprimer ${item.designation || item.brand || 'Article sans désignation'}`} title={item.active ? 'Supprimer de l’inventaire' : 'Article déjà retiré'} disabled={busy || !item.active} onClick={() => {
                      if (busy || loading || !vessel || !item.active || item.vessel_id !== vesselId) return;
                      setRemovalError('');
                      setRemoval({ item: { ...item }, vesselName: vessel.name, client: db });
                    }} type="button"><Trash2 aria-hidden="true" size={16} /></button>
                  </div> : <button className="pharmacy-icon-button" aria-label={`Détails ${item.designation || item.brand}`} onClick={() => setSelected(item)} type="button"><ChevronDown size={16} /></button>}</td>
                </tr>;
              })}
            </tbody>) : branchMissingStocks.length ? null : <tbody role="rowgroup"><tr role="row"><td role="cell" className="pharmacy-empty" colSpan={6}>Aucun article ne correspond aux filtres dans cette branche.</td></tr></tbody>}
              {branchMissingStocks.length ? <tbody role="rowgroup">
                <tr role="row" className="pharmacy-branch-row"><th scope="rowgroup" colSpan={6}>Dotation commune · stock à renseigner</th></tr>
                {branchMissingStocks.map((entry) => <tr role="row" className="pharmacy-item-row" key={JSON.stringify([entry.medical_section, entry.designation_key])}>
                  <td role="cell"><div className="pharmacy-item-name"><strong>{entry.designation}</strong><small>{[pharmacyMedicalSectionLabel(entry.medical_section), entry.category].filter(Boolean).join(' · ')}</small></div></td>
                  <td role="cell" data-label="À bord">{manager && isCurrentDotation ? <>
                    <InlineStockQuantity designation={entry.designation} unit={entry.required_stock_unit} busy={busy}
                      onSave={(quantity) => void saveOnboardQuantity(quantity, undefined, entry)} />
                    <QuantityDetails values={[entry.required_strength ? entry.required_strength + ' par unité' : null]} />
                  </> : '—'}</td>
                  <td role="cell" data-label="Dotation">
                    {entry.required_stock_quantity == null ? entry.required_quantity : formatPharmacyStockQuantity(entry.required_stock_quantity, entry.required_stock_unit)}
                    <QuantityDetails values={[
                      entry.packaging || (entry.required_strength ? entry.required_strength + ' par unité' : null),
                      entry.required_package_size ? entry.required_package_size + ' par boîte' : null,
                      entry.regulatory_notes,
                    ]} />
                  </td>
                  <td role="cell" data-label="Péremption">—</td>
                  <td role="cell" data-label="État"><span className="pharmacy-badge is-unknown">Stock à renseigner</span></td>
                  <td role="cell">{manager && isCurrentDotation ? <div className="pharmacy-row-actions">
                    <button className="sp-button sp-button--secondary" aria-label={`Modifier ${entry.designation}`} title="Modifier le stock" disabled={busy} onClick={() => { setFormError(''); setEditor({ requirement: entry }); }} type="button"><Pencil aria-hidden="true" size={16} /></button>
                    <button className="sp-button sp-button--secondary" aria-label={`Supprimer ${entry.designation}`} title="Aucun stock enregistré pour cette référence" disabled type="button"><Trash2 aria-hidden="true" size={16} /></button>
                  </div> : null}</td>
                </tr>)}
              </tbody> : null}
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
