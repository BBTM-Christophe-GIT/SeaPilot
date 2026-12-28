import {
  formatPharmacyStockQuantity, pharmacyDesignationKey, pharmacyDotationKey, pharmacyItemExpiryStatus, pharmacyMedicalSection,
  pharmacyRequirementKey, pharmacyStockStatus, pharmacyToday, type PharmacyCategory, type PharmacyDotationRequirement,
  type PharmacyItem, type PharmacyMedicalSection,
} from './pharmacyModel';
import { compareInTargetUnits, measureOrderStock } from './pharmacyPurchaseOrderLines';
import { pendingKey, type PharmacyOrder, type PharmacyTracking } from './pharmacyTracking';

export const sourceLabels = {
  catalog: 'Division 217', internal: 'Compléments armement', unmatched: 'À rapprocher',
  outside: 'Hors dotation', historical: 'Objectifs historiques', na: 'Non applicables', inactive: 'Articles retirés',
};
export type InventorySource = keyof typeof sourceLabels;
export type InventoryFilter = 'all' | 'attention' | 'expiry' | 'expired' | 'due' | 'low' | 'outside_dotation' | 'unknown' | 'uncounted' | 'zero' | 'ok' | 'ordered';
type Reference = PharmacyDotationRequirement;
export function referenceKey(ref: Reference) {
  return pharmacyRequirementKey(ref.dotation_key, ref.medical_section, ref.designation_key);
}
export function lotKey(item: PharmacyItem) {
  return pharmacyRequirementKey(item.medical_dotation, item.medical_section, pharmacyDesignationKey(item.designation));
}

export function projectInventory(items: PharmacyItem[], references: Reference[], tracking: PharmacyTracking) {
  const regulatory = new Map(references.filter(r => r.catalog_code).map(r => [referenceKey(r), r]));
  const byCode = new Map([...regulatory.values()].map(r => [[r.dotation_key, r.medical_section, r.catalog_code].join('|'), r]));
  const catalogs = new Set([...regulatory.values()].map(r => r.dotation_key));
  const assignments = new Map(tracking.assignments.map(a => [a.item_id, a]));
  const links = new Map<number, Reference>();
  const internal = new Set<number>();
  const confirmedKeys = new Set<string>();
  const originalKeys = new Set<string>();
  const projected = items.map(item => {
    if (!item.active || item.outside_dotation) return item;
    const k = lotKey(item);
    originalKeys.add(k);
    const dotation = pharmacyDotationKey(item.medical_dotation);
    const a = assignments.get(item.id);
    const assignment = a?.dotation_key === dotation && a.medical_section === pharmacyMedicalSection(item.medical_section) ? a : undefined;
    const r = assignment ? byCode.get([dotation, assignment.medical_section, assignment.catalog_code].join('|')) : regulatory.get(k);
    if (r) {
      links.set(item.id, r);
      return { ...item, designation: r.designation, d217_applicability: r.applicability, required_quantity: r.required_quantity,
        required_stock_quantity: r.required_stock_quantity, required_stock_unit: r.required_stock_unit,
        required_strength: r.required_strength, required_package_size: r.required_package_size };
    }
    if (assignment?.catalog_code === null || !catalogs.has(dotation)) {
      internal.add(item.id);
      confirmedKeys.add(k);
      return assignment ? { ...item, internal_requirement: true } : item;
    }
    // Preserve the imported target on the original record, but never use it to create a shortage.
    return { ...item, outside_dotation: true, unmatched_requirement: true };
  });
  const targets = references.filter(r => r.catalog_code || !catalogs.has(r.dotation_key) || confirmedKeys.has(referenceKey(r)));
  return { projected, targets, links, internal, originalKeys, catalogs };
}

export interface InventoryRow {
  key: string;
  section: PharmacyMedicalSection;
  source: InventorySource;
  category: string;
  name: string;
  lots: PharmacyItem[];
  ref?: Reference;
  orders: PharmacyOrder[];
  status: ReturnType<typeof pharmacyStockStatus>;
  uncounted: boolean;
  zero: boolean;
  available: string;
}
export function inventoryStatus(row: InventoryRow) {
  if (row.source === 'inactive') return 'Retiré';
  if (row.source === 'na') return 'Non applicable';
  if (row.uncounted) return 'Stock à renseigner';
  if (row.source === 'unmatched') return 'À rapprocher';
  if (row.zero) return 'Stock épuisé';
  if (row.ref?.applicability === 'conditional') return 'Sous condition';
  if (row.ref?.applicability === 'recommended') return 'Recommandé';
  if (row.ref?.applicability === 'variable') return 'Quantité variable';
  return { low: 'Stock insuffisant', ok: 'Stock complet', unknown: 'Stock à vérifier', none: '' }[row.status];
}

export function buildInventoryRows(items: PharmacyItem[], references: Reference[], tracking: PharmacyTracking, today = pharmacyToday()) {
  const { links, internal, originalKeys, catalogs } = projectInventory(items, references, tracking);
  const rows = new Map<string, InventoryRow>();
  const make = (key: string, section: PharmacyMedicalSection, source: InventorySource, category: string, name: string, ref?: Reference) => {
    const row: InventoryRow = { key, section, source, category: category || 'Sans catégorie', name, lots: [],
      ref, orders: [], status: 'none', uncounted: false, zero: false, available: '' };
    rows.set(key, row);
    return row;
  };
  const shared = new Map<string, Reference>();
  for (const r of references) {
    const key = referenceKey(r);
    if (!r.catalog_code) {
      shared.set(key, r);
      if (originalKeys.has(key) || (r.required_stock_quantity == null && !r.required_quantity.trim())) continue;
    }
    make(key, r.medical_section, !r.catalog_code ? 'historical' : r.applicability === 'not_applicable' ? 'na' : 'catalog',
      r.category || (r.catalog_code ? 'Division 217' : 'Objectifs historiques'), r.designation, r);
  }
  for (const item of items) {
    const ref = links.get(item.id);
    const key = lotKey(item);
    const source = !item.active ? 'inactive' : item.outside_dotation ? 'outside' : internal.has(item.id) ? 'internal' : 'unmatched';
    const group = ref ? referenceKey(ref) : source === 'internal' && shared.has(key) ? source + key : String(item.id);
    const row = rows.get(group) ?? make(group, pharmacyMedicalSection(item.medical_section), source,
      item.category, item.designation || item.brand, source === 'internal' ? shared.get(key) : undefined);
    row.lots.push(item);
  }
  for (const row of rows.values()) {
    const { lots, ref, source } = row;
    const first = lots[0];
    const key = ref ? referenceKey(ref) : lotKey(first);
    row.orders = tracking.orders.filter(o => {
      if (o.catalog_code) return ref?.catalog_code === o.catalog_code && o.dotation_key === ref.dotation_key && o.medical_section === ref.medical_section;
      if (o.item_id != null) return lots.some(l => l.id === o.item_id);
      return pendingKey(o) === key;
    });
    if (source === 'na' || source === 'inactive') continue;
    row.uncounted = !first || lots.some(l => l.stock_quantity == null && !l.quantity.trim());
    if (row.uncounted) { row.status = 'unknown'; continue; }
    if (source === 'unmatched' || source === 'outside') continue;
    if (!ref) {
      row.status = pharmacyStockStatus(first);
      row.zero = first.stock_quantity === 0;
      continue;
    }
    const measured = lots.map(lot => measureOrderStock(lot, ref).details);
    const values = measured.map((details, i) => pharmacyItemExpiryStatus(lots[i], today) === 'expired' ? 0 : compareInTargetUnits(details));
    const required = measured[0].target.count;
    if (values.some(v => v === null) || (ref.catalog_code && ref.applicability !== 'standard') || required === null) {
      row.status = 'unknown';
      continue;
    }
    const total = values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
    row.available = formatPharmacyStockQuantity(total, ref.required_stock_unit);
    row.status = total + Number.EPSILON * required < required ? 'low' : 'ok';
    row.zero = row.status === 'low' && measured.every(d => d.stock.count === 0);
  }
  return { rows: [...rows.values()], links, catalogs };
}

export function matchesInventory(row: InventoryRow, filter: InventoryFilter, today: string) {
  if (filter === 'all') return true;
  if (filter === 'ordered') return row.orders.length > 0;
  if (filter === 'outside_dotation') return row.source === 'outside';
  if (filter === 'uncounted') return row.uncounted;
  if (filter === 'zero') return row.zero;
  if (filter === 'low' || filter === 'ok') return row.status === filter;
  const dates = row.lots.map(l => pharmacyItemExpiryStatus(l, today));
  if (filter === 'unknown') return row.source === 'unmatched' || row.status === 'unknown' || dates.includes('unknown');
  const alert = dates.includes('expired') || dates.includes('due');
  if (filter === 'attention') return alert || row.status === 'low';
  if (filter === 'expiry') return alert;
  return dates.includes(filter);
}

export function groupInventory(rows: InventoryRow[], categories: PharmacyCategory[], withCatalog: boolean) {
  type Group = { key: string; section: PharmacyMedicalSection; category: string; source: InventorySource; rows: InventoryRow[] };
  const groups = new Map<string, Group>();
  function getGroup(section: PharmacyMedicalSection, category: string, source: InventorySource) {
    const key = JSON.stringify([section, source, category]);
    const g = groups.get(key) ?? { key, section, category, source, rows: [] };
    groups.set(key, g);
    return g;
  }
  for (const row of rows) getGroup(row.section, row.category, row.source).rows.push(row);
  if (!withCatalog) {
    for (const entry of categories) {
      const section = pharmacyMedicalSection(entry.medical_section);
      if (!rows.some(r => r.section === section && r.category === entry.name)) getGroup(section, entry.name, 'internal');
    }
  }
  const sources = Object.keys(sourceLabels);
  return [...groups.values()].sort((a, b) => sources.indexOf(a.source) - sources.indexOf(b.source)
    || a.category.localeCompare(b.category, 'fr', { numeric: true }));
}
