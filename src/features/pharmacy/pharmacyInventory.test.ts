import { describe, expect, it } from 'vitest';
import { blankPharmacyItem, type PharmacyDotationRequirement, type PharmacyItem } from './pharmacyModel';
import { buildInventoryRows, inventoryStatus, matchesInventory, projectInventory } from './pharmacyInventory';
import { emptyTracking } from './pharmacyTracking';
import { buildPharmacyPurchaseOrderLines } from './pharmacyPurchaseOrderLines';

const today = '2026-12-28';
const ref: PharmacyDotationRequirement = {
  dotation_key: 'dotation b', medical_section: 'equipment', designation_key: 'seringue 10 ml', designation: 'Seringue 10 ml',
  required_stock_quantity: 5, required_stock_unit: 'unité', required_quantity: '5', dotation_requirement_revision: null,
  applicability: 'standard', catalog_code: 'E047', category: 'Instruments',
};
const base: PharmacyItem = {
  ...blankPharmacyItem(), id: 1, company_id: 1, vessel_id: 2, medical_dotation: 'B', medical_section: 'equipment',
  designation: ref.designation, stock_quantity: 3, stock_unit: 'unité', quantity: '3', revision: 1, source_file: 'import.xlsx',
  source_sheet: 'B', source_row: 2, updated_at: '', expires_on: '2027-01-03',
};
const oldName = { ...base, id: 2, designation: 'SERINGUE 10ML' };
const tracking = { ...emptyTracking, assignments: [{ item_id: 2, catalog_code: 'E047', medical_section: ref.medical_section, dotation_key: 'dotation b', revision: 1 }] };

describe('Rapprochement pharmacie', () => {
  it('keeps the original and the catalogue separate until explicit confirmation and groups compatible lots once', () => {
    const items = [base, oldName];
    const raw = buildInventoryRows(items, [ref], emptyTracking, today);
    expect(raw.rows.map(r => r.source)).toEqual(['catalog', 'unmatched']);
    const { rows } = buildInventoryRows(items, [ref], tracking, today);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'ok', lots: items });
    expect(matchesInventory(rows[0], 'due', today)).toBe(true);
    expect(oldName.designation).toBe('SERINGUE 10ML');
    expect(projectInventory(items, [ref], tracking).projected[1].designation).toBe(ref.designation);
    const different = { ...oldName, medical_dotation: 'B restreinte' };
    expect(projectInventory([different], [ref], tracking).links.size).toBe(0);
  });

  it('distinguishes no record, an empty count, a zero count, incompatible and expired lots', () => {
    const empty = { ...base, quantity: '', stock_quantity: null };
    const zero = { ...base, quantity: '0', stock_quantity: 0 };
    const view = (...lots: PharmacyItem[]) => buildInventoryRows(lots, [ref], tracking, today).rows[0];
    expect(inventoryStatus(view())).toBe('Stock à renseigner');
    expect(matchesInventory(view(empty), 'uncounted', today)).toBe(true);
    expect(matchesInventory(view(zero), 'zero', today)).toBe(true);
    expect(view(zero).status).toBe('low');
    expect(view(empty, oldName).status).toBe('unknown');
    expect(view({ ...base, stock_unit: 'litre' }, oldName).status).toBe('unknown');
    expect(view({ ...base, expires_on: '2026-12-27' }, oldName).status).toBe('low');
    expect(view({ ...base, expires_on: today }, oldName).status).toBe('ok');
  });

  it('isolates non-applicable and shared requirements without ordering a single uncounted reference', () => {
    const historical = { ...ref, catalog_code: undefined, designation: 'Cible interne', designation_key: 'cible interne' };
    const targets = [{ ...ref, applicability: 'not_applicable' as const }, historical];
    const { rows } = buildInventoryRows([], targets, emptyTracking, today);
    expect(rows.map(r => r.source)).toEqual(['na', 'historical']);
    expect(rows[0].uncounted).toBe(false);
    const p = projectInventory([], targets, emptyTracking);
    expect(buildPharmacyPurchaseOrderLines(p.projected, p.targets, 'B', today, false, 'review')).toEqual([]);
  });
});
