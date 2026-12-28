import {
  PHARMACY_EMERGENCY_BAG_KEY, formatPharmacyItemExpiry, formatPharmacyStockQuantity, parsePharmacyQuantity,
  pharmacyDesignationKey, pharmacyDotationKey, pharmacyDotationLabel, pharmacyItemExpiryStatus, pharmacyItemStrength,
  pharmacyQuantityLabel, pharmacyRequirementKey, pharmacyStockDetails, type PharmacyDotationRequirement, type PharmacyItem,
} from './pharmacyModel';

export interface PharmacyPurchaseOrderLine {
  orderKey: string;
  itemId?: number;
  catalogCode?: string;
  sourceLabel?: string;
  pendingIssuer?: string;
  uncounted?: boolean;
  designation: string;
  brand: string;
  strength: string;
  requiredStrength: string;
  packaging: string;
  reason: string;
  quantity: number | null;
  unit: string;
  quantityNeedsReview: boolean;
  canExclude?: boolean;
  canSkipReview?: boolean;
  section?: PharmacyItem['medical_section'];
  dotation?: string;
  category?: string;
  administrationRoute?: string;
  presentation?: string;
  requiredQuantity?: string;
  stockQuantity?: string;
  expiry?: string;
  dueSoon?: { date: string; label: string };
  classification?: string;
  remarks?: string;
}

type StockMeasure = ReturnType<typeof pharmacyStockDetails>['stock'];
type OrderItem = PharmacyItem & { internal_requirement?: boolean; unmatched_requirement?: boolean };
type OrderNeed = Pick<PharmacyPurchaseOrderLine, 'designation' | 'brand' | 'strength' | 'requiredStrength' | 'category' | 'administrationRoute' | 'presentation' | 'requiredQuantity' | 'stockQuantity' | 'expiry' | 'dueSoon' | 'classification' | 'remarks'> & {
  catalogCode?: string;
  sourceLabel?: string;
  section: PharmacyItem['medical_section'];
  stockUnit: string;
  unitLabel?: string | null;
  unitsPerBox: number | null;
  lotId?: number;
  uncounted?: boolean;
  volumeContainer?: boolean;
  amount: number | null;
  expired: boolean;
  missing: boolean;
  uncertainStock?: boolean;
  canSkipReview?: boolean;
};
type MeasuredLot = {
  details: ReturnType<typeof pharmacyStockDetails>;
  need: Omit<OrderNeed, 'amount' | 'expired' | 'missing' | 'uncertainStock'>;
  expired: boolean;
  available: number | null;
  orderInTargetUnits: boolean;
};

const packedStockUnits = new Set(['comprime', 'flacon', 'gelule', 'ampoule', 'dose', 'sachet', 'suppositoire', 'tube', 'patch']);
const displayUnits: Record<string, string> = { boite: 'boîte', comprime: 'comprimé', gelule: 'gélule', unite: 'unité', piece: 'pièce', ml: 'mL', cl: 'cL', dl: 'dL', l: 'L' };

function presentationKey(need: MeasuredLot['need']) {
  return JSON.stringify([need.section, need.catalogCode, need.sourceLabel, pharmacyDesignationKey(need.designation), pharmacyDesignationKey(need.brand),
    need.strength.toLowerCase().replace(/\s+/g, ''), need.requiredStrength.toLowerCase().replace(/\s+/g, ''),
    need.stockUnit, need.unitsPerBox, Boolean(need.volumeContainer)]);
}

function earliestDueSoon(a: OrderNeed['dueSoon'], b: OrderNeed['dueSoon']) {
  return b && (!a || b.date < a.date) ? b : a;
}

function requiredOrderStrength(requirement: Pick<PharmacyItem, 'required_quantity' | 'required_strength'>) {
  return pharmacyItemStrength({ quantity: requirement.required_quantity, required_quantity: '', strength: requirement.required_strength?.trim() }) ?? '';
}

function requirementMetadata(requirement: PharmacyDotationRequirement | undefined) {
  if (!requirement?.catalog_code) return {};
  return {
    catalogCode: requirement.catalog_code,
    category: requirement.category || undefined,
    administrationRoute: requirement.administration_route || undefined,
    presentation: requirement.packaging || undefined,
    requiredQuantity: requirement.required_stock_quantity == null ? requirement.required_quantity
      : formatPharmacyStockQuantity(requirement.required_stock_quantity, requirement.required_stock_unit),
    classification: requirement.classification || undefined,
    remarks: requirement.regulatory_notes || undefined,
  };
}

function itemNeed(item: OrderItem, measure: StockMeasure, unitsPerBox: number | null | undefined, requiredStrength: string, unitLabel: string | null | undefined) {
  return {
    designation: item.designation.trim(),
    sourceLabel: item.unmatched_requirement ? 'À rapprocher' : item.outside_dotation ? 'Hors dotation'
      : item.internal_requirement ? 'Complément armement' : undefined,
    brand: item.brand.trim(),
    strength: item.strength?.trim() || readableStrength(measure.strength),
    requiredStrength,
    section: item.medical_section,
    category: item.category || undefined,
    requiredQuantity: item.outside_dotation ? undefined : pharmacyQuantityLabel(item, 'required'),
    lotId: item.id,
    stockQuantity: [pharmacyQuantityLabel(item, 'stock'), item.stock_packaging].filter(Boolean).join(' · '),
    expiry: item.expires_on ? formatPharmacyItemExpiry(item) : undefined,
    stockUnit: measure.unit,
    unitLabel,
    unitsPerBox: unitsPerBox ?? null,
    volumeContainer: !measure.unit && measure.volumePerUnit !== null,
  };
}

function readableStrength(value: string): string {
  return value.replace(/(\d)([a-zµμ%])/, '$1 $2');
}

function ceilQuantity(quantity: number): number {
  return Math.max(1, Math.ceil(quantity - Number.EPSILON * quantity));
}

// Discard binary floating-point noise only. A real fraction finer than the order
// form and database support must be entered deliberately by the issuer.
function representableQuantity(value: number | null): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  const parsed = parsePharmacyQuantity(value.toFixed(3));
  const tolerance = Math.min(1e-8, Number.EPSILON * Math.max(1, value) * 32);
  return parsed && Math.abs(parsed - value) <= tolerance ? parsed : null;
}

function orderLine(dotation: string, need: OrderNeed, coveredLot?: OrderNeed): PharmacyPurchaseOrderLine {
  const { designation, brand, strength, requiredStrength, amount, unitsPerBox, stockUnit, expired, missing, uncertainStock } = need;
  const alreadyBoxes = stockUnit === 'boite';
  const orderBoxes = alreadyBoxes || unitsPerBox !== null || packedStockUnits.has(stockUnit) || (!stockUnit && (need.section === 'medicines' || need.volumeContainer));
  const baseUnit = Object.hasOwn(displayUnits, stockUnit) ? displayUnits[stockUnit] : need.unitLabel?.trim() || stockUnit || 'unité';
  const unit = orderBoxes ? 'boîte' : baseUnit;
  const packaging = unitsPerBox && !alreadyBoxes ? `${formatPharmacyStockQuantity(unitsPerBox, baseUnit)} par boîte` : '';
  const quantity = representableQuantity(amount === null ? null
    : alreadyBoxes ? ceilQuantity(amount)
    : unitsPerBox ? ceilQuantity(amount / unitsPerBox)
    : orderBoxes ? amount <= 1 ? 1 : null
    : amount);
  const reason = uncertainStock ? expired ? 'Périmé · référence à vérifier' : 'Stock à vérifier' : expired && missing ? 'Périmé et manquant' : expired ? 'Périmé' : 'Manquant';
  const { section, category, administrationRoute, presentation, requiredQuantity, stockQuantity, expiry, classification, remarks } = need;
  const dueSoon = earliestDueSoon(need.dueSoon, coveredLot?.dueSoon);
  return { orderKey: pharmacyRequirementKey(dotation, section, pharmacyDesignationKey(designation)),
    itemId: need.lotId, catalogCode: need.catalogCode, sourceLabel: need.sourceLabel, uncounted: need.uncounted,
    designation, brand, strength, requiredStrength, packaging: presentation || packaging, reason, quantity, unit,
    quantityNeedsReview: quantity === null, section, category, administrationRoute, presentation, requiredQuantity,
    stockQuantity, expiry, classification, remarks, ...(dueSoon ? { dueSoon } : {}), ...(uncertainStock ? { canExclude: true } : {}),
    ...(need.canSkipReview ? { canSkipReview: true } : {}) };
}

export function compareInTargetUnits(details: ReturnType<typeof pharmacyStockDetails>): number | null {
  const { stock, target, comparison } = details;
  if (!comparison) return stock.count === 0 ? 0 : null;
  return comparison.volume ? comparison.actual / target.volumePerUnit! : comparison.actual;
}

function expiryReplacementAmount(stock: StockMeasure, target: StockMeasure, orderInTargetUnits: boolean): number | null {
  if (!orderInTargetUnits || !stock.count) return stock.count;
  // The PDF orders the required dose, so a comparable liquid must be converted before box rounding.
  if (stock.volumePerUnit === null || target.volumePerUnit === null) return null;
  return stock.count * stock.volumePerUnit / target.volumePerUnit;
}

function itemBoxSize(item: PharmacyItem, stock: StockMeasure, target: StockMeasure) {
  return item.package_size ?? (stock.unit === target.unit && stock.strength === target.strength ? item.required_package_size : null);
}

function legacyPack(value: string) {
  const match = value.trim().match(/^(\d{1,6})\s*[x×]\s*(\d{1,6})$/i);
  return match ? { boxes: Number(match[1]), size: Number(match[2]) } : null;
}

// A legacy product count is a box count only when the imported notes document its packaging.
function withDocumentedLegacyPackaging(item: PharmacyItem): PharmacyItem {
  if (item.stock_quantity != null || item.stock_unit) return item;
  const note = pharmacyDesignationKey(item.notes);
  const pack = legacyPack(item.quantity);
  const documentedSize = Number(note.match(/^boite de (\d+)\b/)?.[1]);
  if (pack?.size && pack.size === documentedSize) {
    const target = legacyPack(item.required_quantity);
    return { ...item, stock_quantity: pack.boxes * pack.size, stock_unit: 'unité', package_size: item.package_size ?? pack.size,
      ...(target && item.required_stock_quantity == null ? {
        required_stock_quantity: target.boxes * target.size, required_stock_unit: 'unité',
      } : {}) };
  }
  const documentedBoxes = Number(note.match(/^(\d+) boite(?:s)?\b/)?.[1]);
  const bareStock = parsePharmacyQuantity(item.quantity);
  return bareStock !== null && documentedBoxes === bareStock
    ? { ...item, stock_quantity: bareStock, stock_unit: 'boîte' } : item;
}

export function measureOrderStock(item: PharmacyItem, requirement: PharmacyDotationRequirement | undefined) {
  const recorded = withDocumentedLegacyPackaging(requirement ? { ...item, ...requirement } : item);
  const details = pharmacyStockDetails(recorded);
  const { stock, target, comparison } = details;
  if (!requirement?.catalog_code || requirement.applicability !== 'standard' || item.stock_quantity == null || !target.unit) {
    return { stockItem: recorded, details };
  }

  const compatibleStrength = !stock.strength || stock.strength === target.strength;
  const countedInBoxes = stock.unit === 'boite' && target.unit !== 'boite';
  const countableUnit = packedStockUnits.has(target.unit) || ['unite', 'piece', 'paire', 'unidose', 'lyophilisat', 'ovule'].includes(target.unit);
  const unitsPerBox = countedInBoxes && countableUnit ? recorded.package_size : null;
  if (countedInBoxes && (!unitsPerBox || !compatibleStrength)) {
    return { stockItem: recorded, details: { ...details, stock: { ...stock, volumePerUnit: null }, comparison: null } };
  }
  if (!countedInBoxes && (comparison || (stock.unit && stock.unit !== target.unit) || !compatibleStrength)) {
    return { stockItem: recorded, details };
  }

  // A structured count for a catalogue article uses its reference presentation unless an alternative is recorded.
  const stockItem = {
    ...recorded,
    stock_quantity: unitsPerBox ? item.stock_quantity * unitsPerBox : item.stock_quantity,
    stock_unit: unitsPerBox || !stock.unit ? requirement.required_stock_unit : recorded.stock_unit,
    strength: stock.strength ? recorded.strength : requirement.required_strength,
  };
  return { stockItem, details: pharmacyStockDetails(stockItem) };
}

export function buildPharmacyPurchaseOrderLines(
  items: readonly OrderItem[],
  requirements: readonly PharmacyDotationRequirement[],
  medicalDotation: string,
  issuedOn: string,
  medicalEmergencyBag = false,
  mode: 'needs' | 'review' = 'needs',
): PharmacyPurchaseOrderLine[] {
  const dotation = pharmacyDotationKey(medicalDotation);
  const catalogue = new Map<string, PharmacyDotationRequirement>();
  const internal = new Map<string, PharmacyDotationRequirement>();
  for (const entry of requirements) {
    if (entry.dotation_key !== dotation) continue;
    const key = pharmacyRequirementKey(dotation, entry.medical_section, entry.designation_key);
    (entry.catalog_code ? catalogue : internal).set(key, entry);
  }
  const activeByRequirement = new Map<PharmacyDotationRequirement, MeasuredLot[]>();
  const needs = new Map<string, OrderNeed>();
  const optional = new Map<string, OrderNeed>();
  const covered = new Set<string>();
  const add = (need: OrderNeed, group = needs) => {
    if (need.amount !== null && need.amount <= 0) return;
    const presentation = presentationKey(need);
    if (mode === 'review' && group === needs) covered.add(presentation);
    const key = presentation + (need.uncertainStock ? ':uncertain' : '');
    const current = group.get(key);
    if (!current) { group.set(key, need); return; }
    current.amount = current.amount === null || need.amount === null ? null : current.amount + need.amount;
    current.expired ||= need.expired;
    current.missing ||= need.missing;
    current.dueSoon = earliestDueSoon(current.dueSoon, need.dueSoon);
    if (current.lotId !== need.lotId) {
      current.lotId = undefined;
      current.stockQuantity = 'Plusieurs lots';
      current.expiry = undefined;
    }
  };
  const addUncertain = (need: MeasuredLot['need'], expired = false) => {
    add({ ...need, amount: null, expired, missing: false, uncertainStock: true, canSkipReview: true });
  };
  const offer = (need: MeasuredLot['need'], expired = false) => {
    if (mode === 'review') add({ ...need, amount: null, expired, missing: false }, optional);
  };
  for (const item of items) {
    if (!item.active || pharmacyDotationKey(item.medical_dotation) !== dotation) continue;
    const key = pharmacyRequirementKey(dotation, item.medical_section, pharmacyDesignationKey(item.designation));
    const requirement = item.outside_dotation ? undefined : item.internal_requirement ? internal.get(key)
      : catalogue.get(key) ?? internal.get(key);
    if (requirement?.applicability === 'not_applicable' || item.d217_applicability === 'not_applicable') continue;
    const { stockItem, details } = measureOrderStock(item, requirement);
    const requiredStrength = item.outside_dotation ? '' : requiredOrderStrength(stockItem);
    const { stock, target } = details;
    const canUseTargetUnit = !item.outside_dotation && !stock.unit && stock.volumePerUnit === null && (!stock.strength || stock.strength === target.strength);
    const orderStock = canUseTargetUnit ? { ...stock, unit: target.unit } : stock;
    const orderInTargetUnits = Boolean(requiredStrength && stock.strength !== target.strength && (stock.strength || stock.volumePerUnit !== null));
    const stockNeed = orderInTargetUnits
      ? itemNeed({ ...item, strength: requiredStrength }, target, stockItem.required_package_size, requiredStrength, stockItem.required_stock_unit)
      : itemNeed(stockItem, orderStock, itemBoxSize(stockItem, orderStock, target), requiredStrength, canUseTargetUnit ? stockItem.required_stock_unit : stockItem.stock_unit);
    const status = pharmacyItemExpiryStatus(item, issuedOn);
    const dueSoon = mode === 'review' && status === 'due' && item.expires_on
      ? { date: item.expires_on, label: formatPharmacyItemExpiry(item) } : undefined;
    const need = { ...stockNeed, ...requirementMetadata(requirement), dueSoon,
      ...(stock.count === null ? { uncounted: true, stockQuantity: 'Non compté' } : {}) };
    const expired = status === 'expired';
    if (item.outside_dotation || (!requirement && item.d217_applicability && item.d217_applicability !== 'standard')) {
      offer(need, expired);
      continue;
    }
    // Some imported rows say MANQUANT despite a non-zero quantity. A current counted stock takes precedence.
    const conflictingNote = stock.count !== null && stock.count > 0 && item.stock_quantity == null
      && /^manquant(?:e|s|es)?$/.test(pharmacyDesignationKey(item.notes));
    const actual = conflictingNote ? null : compareInTargetUnits(details);
    if (requirement) {
      const group = activeByRequirement.get(requirement) ?? [];
      group.push({ details, need, expired, available: actual, orderInTargetUnits });
      activeByRequirement.set(requirement, group);
      continue;
    }
    if (stock.count !== 0) offer(need, expired);
    if (stock.count === null) continue;
    if (conflictingNote) {
      addUncertain(need, expired);
      continue;
    }
    const required = target.count;
    if (required === null) {
      if (expired && !item.required_quantity.trim()) {
        add({ ...need, amount: expiryReplacementAmount(stock, target, orderInTargetUnits), expired: true, missing: false });
      }
      continue;
    }
    if (required === 0) continue;
    if (actual === null) {
      addUncertain(need, expired);
      continue;
    }
    const missing = actual + Number.EPSILON * required < required;
    if (!expired && !missing) continue;
    const amount = expired ? required : required - actual;
    if (!details.comparison) {
      // Zero stock can prove a shortage even when no matching presentation is recorded.
      add({ ...itemNeed({ ...item, strength: item.required_strength }, target, item.required_package_size, requiredStrength, item.required_stock_unit),
        dueSoon, amount, expired: false, missing: true });
      continue;
    }
    const factor = details.comparison.volume && !orderInTargetUnits ? target.volumePerUnit! / stock.volumePerUnit! : 1;
    add({ ...need, amount: amount * factor, expired: expired && stock.count > 0, missing });
  }

  for (const requirement of [...catalogue.values(), ...internal.values()]) {
    const measured = activeByRequirement.get(requirement) ?? [];
    if (requirement.applicability === 'not_applicable') continue;
    const sharedTarget = pharmacyStockDetails({ quantity: '', ...requirement }).target;
    const target = sharedTarget.count === null
      ? measured.find(({ details }) => details.target.count !== null)?.details.target ?? sharedTarget
      : sharedTarget;
    const requiredStrength = requiredOrderStrength(requirement);
    const targetNeed = { designation: requirement.designation, brand: measured[0]?.need.brand ?? '',
      sourceLabel: measured[0]?.need.sourceLabel,
      dueSoon: measured.reduce<OrderNeed['dueSoon']>((due, lot) => earliestDueSoon(due, lot.need.dueSoon), undefined),
      lotId: measured.length === 1 ? measured[0].need.lotId : undefined,
      expiry: measured.length === 1 ? measured[0].need.expiry : undefined,
      strength: requiredStrength, requiredStrength,
      section: requirement.medical_section, stockUnit: target.unit, unitLabel: requirement.required_stock_unit, unitsPerBox: requirement.required_package_size ?? null,
      volumeContainer: !target.unit && target.volumePerUnit !== null,
      ...requirementMetadata(requirement),
    };
    // Neither an absent record nor a missing count proves a shortage. The catalogue
    // still supplies a presentation for a deliberate, optional order.
    if (!measured.length) {
      if (requirement.catalog_code) offer({ ...targetNeed, uncounted: true, stockQuantity: 'Sans fiche' });
      continue;
    }
    if (measured.some(({ details }) => details.stock.count === null)) {
      if (measured.length === 1) offer(measured[0].need, measured[0].expired);
      else offer({ ...targetNeed, uncounted: true, stockQuantity: 'Comptage incomplet' }, measured.some(lot => lot.expired));
      continue;
    }
    const fresh = measured.filter((lot) => !lot.expired);
    const expired = measured.some((lot) => lot.expired && lot.details.stock.count);
    const presentations = new Set(fresh.filter(({ available }) => available !== null && available !== 0)
      .map(({ details }) => JSON.stringify([details.target.unit, details.target.strength, details.target.count])));
    // Subtract only comparable, in-date lots. Expired stock cannot also be ordered
    // as a separate replacement once it has been excluded from the available count.
    const actual = fresh.reduce((total, { available }) => total + (available ?? 0), 0);
    if (target.count === 0 || (presentations.size <= 1 && target.count !== null && actual + Number.EPSILON * target.count >= target.count)) {
      for (const lot of fresh) offer(lot.need);
      continue;
    }
    if ((requirement.applicability && requirement.applicability !== 'standard') || (requirement.catalog_code && !requirement.applicability) || target.count === null
      || presentations.size > 1 || fresh.some(({ available }) => available === null) || !measured.some(({ available }) => available !== null)) {
      addUncertain({ ...targetNeed, stockQuantity: 'À vérifier' }, expired);
      continue;
    }
    const amount = target.count - actual;
    const missing = measured.reduce((total, lot) => total + (lot.available ?? 0), 0) + Number.EPSILON * target.count < target.count;
    const candidate = fresh.find(({ details }) => details.comparison) ?? measured.find(({ details }) => details.comparison);
    const stockQuantity = formatPharmacyStockQuantity(actual, requirement.required_stock_unit);
    if (candidate) {
      const { need, details, orderInTargetUnits } = candidate;
      const factor = details.comparison?.volume && !orderInTargetUnits ? details.target.volumePerUnit! / details.stock.volumePerUnit! : 1;
      add({ ...need, lotId: targetNeed.lotId, dueSoon: targetNeed.dueSoon, stockQuantity, amount: amount * factor, expired, missing });
    } else {
      add({ ...targetNeed, stockQuantity, amount, expired, missing });
    }
  }

  // The calculated line also represents any optional lots of the same presentation.
  const lines = [...needs.values()].map((need) => orderLine(dotation, need, optional.get(presentationKey(need))));
  for (const [key, need] of optional) {
    if (covered.has(key)) continue;
    const line = orderLine(dotation, need);
    lines.push({ ...line, reason: need.expired ? 'Périmé' : 'Complément', canExclude: true, canSkipReview: true,
      presentation: line.presentation || [line.requiredStrength || line.strength, line.packaging].filter(Boolean).join(' · ') || undefined });
  }
  lines.sort((a, b) => a.designation.localeCompare(b.designation, 'fr', { numeric: true, sensitivity: 'base' }));
  if (medicalEmergencyBag && dotation !== PHARMACY_EMERGENCY_BAG_KEY) {
    lines.push(...buildPharmacyPurchaseOrderLines(items, requirements, PHARMACY_EMERGENCY_BAG_KEY, issuedOn, false, mode)
      .map((line) => ({ ...line, dotation: pharmacyDotationLabel(PHARMACY_EMERGENCY_BAG_KEY) })));
  }
  return lines;
}
