import type { SupabaseClient } from '@supabase/supabase-js';
import JSZip from 'jszip';
import { expect, it, vi } from 'vitest';
import { buildInventoryRows, projectInventory } from './pharmacyInventory';
import { blankPharmacyItem, type PharmacyDotationRequirement, type PharmacyItem } from './pharmacyModel';
import { buildPharmacyPurchaseOrderLines } from './pharmacyPurchaseOrderLines';
import { emptyTracking, recordPharmacyOrder } from './pharmacyTracking';
import { buildPharmacyWorkbook } from './pharmacyWorkbook';

it('records only the selected lines with their canonical code and original lot, and exports pending statuses', async () => {
  const ref: PharmacyDotationRequirement = {
    dotation_key: 'dotation b', medical_section: 'equipment', designation_key: 'seringue 10 ml', designation: 'Seringue 10 ml',
    required_stock_quantity: 5, required_stock_unit: 'unité', required_quantity: '5', dotation_requirement_revision: null,
    applicability: 'standard', catalog_code: 'E047', category: 'Instruments',
  };
  const item: PharmacyItem = {
    ...blankPharmacyItem(), id: 8, company_id: 1, vessel_id: 2, medical_dotation: 'B', medical_section: 'equipment',
    designation: 'SERINGUE 10ML', stock_quantity: 3, stock_unit: 'unité', quantity: '3', revision: 1, source_file: 'import.xlsx',
    source_sheet: 'B', source_row: 2, updated_at: '', expires_on: '2027-01-03',
  };
  const refs = [ref, { ...ref, catalog_code: 'E046', designation_key: 'seringue 5 ml', designation: 'Seringue 5 ml' }];
  const assignments = [{ item_id: item.id, dotation_key: ref.dotation_key, medical_section: ref.medical_section, catalog_code: 'E047', revision: 1 }];
  const { projected, targets } = projectInventory([item], refs, { ...emptyTracking, assignments });
  const date = '2026-12-28';
  const lines = buildPharmacyPurchaseOrderLines(projected, targets, 'B', date, false, 'review');
  const selected = lines.flatMap(line => line.quantity === null ? [] : [{ ...line, quantity: line.quantity }]);
  const rpc = vi.fn().mockResolvedValue({ error: null });
  await recordPharmacyOrder({ rpc } as unknown as SupabaseClient, 2, 'batch', date, selected);
  const line = { dotation_key: ref.dotation_key, medical_section: ref.medical_section, designation: ref.designation, brand: '',
    strength: '', catalog_code: 'E047', item_id: 8, quantity: 2, unit: 'unité' };
  expect(rpc).toHaveBeenCalledWith('record_pharmacy_order', {
    p_vessel_id: 2, p_batch_id: 'batch', p_issued_on: date, p_lines: [line],
  });
  const orders = [{ ...line, id: 17, batch_id: 'batch', issued_on: date, issued_at: date, signer_name: 'Camille Exemple' }];
  const { rows } = buildInventoryRows([item], refs, { assignments, orders }, date);
  const { blob } = await buildPharmacyWorkbook({ id: 2, name: 'GOURY' }, [item], 'B', date, rows);
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const sheet = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
  for (const value of ['E047', 'SERINGUE 10ML', 'Seringue 10 ml', 'Seringue 5 ml', 'Stock à renseigner', 'En Commande', 'Camille Exemple']) {
    expect(sheet).toContain(value);
  }
  expect(sheet.match(/En Commande/g)).toHaveLength(1);
});
