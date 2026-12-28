import type { SupabaseClient } from '@supabase/supabase-js';
import { pharmacyDesignationKey, pharmacyRequirementKey, type PharmacyMedicalSection } from './pharmacyModel';
import type { PharmacyPurchaseOrderLine } from './pharmacyPurchaseOrderLines';

export interface PharmacyAssignment {
  item_id: number;
  dotation_key: string;
  medical_section: PharmacyMedicalSection;
  catalog_code: string | null;
  revision: number;
}
export interface PharmacyOrder {
  id: number;
  batch_id: string;
  dotation_key: string;
  medical_section: PharmacyMedicalSection;
  designation: string;
  catalog_code: string | null;
  item_id: number | null;
  quantity: number;
  unit: string;
  brand?: string | null;
  strength?: string | null;
  issued_on: string;
  issued_at: string;
  signer_name: string;
}
export interface PharmacyTracking {
  assignments: PharmacyAssignment[];
  orders: PharmacyOrder[];
}

export const emptyTracking: PharmacyTracking = { assignments: [], orders: [] };

export async function fetchPharmacyTracking(db: SupabaseClient, vesselId: number): Promise<PharmacyTracking> {
  const { data, error } = await db.rpc('pharmacy_tracking', { p_vessel_id: vesselId });
  if (error) throw error;
  if (!Array.isArray(data?.assignments) || !Array.isArray(data?.orders)) throw new Error('Suivi des commandes indisponible.');
  return data;
}

export async function setPharmacyAssignment(db: SupabaseClient, vesselId: number, itemId: number, code: string | null, internal: boolean, revision: number) {
  const { error } = await db.rpc('set_pharmacy_assignment', {
    p_vessel_id: vesselId, p_item_id: itemId, p_catalog_code: code, p_internal: internal, p_revision: revision,
  });
  if (error) throw error;
}

export async function receivePharmacyOrder(db: SupabaseClient, vesselId: number, id: number) {
  const { error } = await db.rpc('receive_pharmacy_order', { p_vessel_id: vesselId, p_order_id: id });
  if (error) throw error;
}

export function pendingKey(order: PharmacyOrder) {
  return pharmacyRequirementKey(order.dotation_key, order.medical_section, pharmacyDesignationKey(order.designation));
}

export async function recordPharmacyOrder(db: SupabaseClient, vesselId: number, batchId: string, issuedOn: string,
  lines: (PharmacyPurchaseOrderLine & { quantity: number })[]) {
  const { error } = await db.rpc('record_pharmacy_order', {
    p_vessel_id: vesselId, p_batch_id: batchId, p_issued_on: issuedOn,
    p_lines: lines.map((line) => {
      const [dotation, section] = JSON.parse(line.orderKey);
      return {
        dotation_key: dotation, medical_section: section, designation: line.designation, brand: line.brand, strength: line.strength,
        catalog_code: line.catalogCode ?? null, item_id: line.itemId ?? null, quantity: line.quantity, unit: line.unit,
      };
    }),
  });
  if (error) throw error;
}
