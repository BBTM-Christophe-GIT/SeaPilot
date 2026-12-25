import type { SupabaseClient } from '@supabase/supabase-js';
import { fleetCatalogName } from '../fleet/fleetDisplay';
import type { ShipPlacement } from '../workPermits/vesselPlans';
import type { LsaItem } from './lsaModel';

// These two fittings belong to the G2 plan, independent of any LSA
// certificate. Negative keys are local to the picker and never sent as IDs.
export const cabinets = {
  main: { id: -1, part: 'Manche à incendie avec lance (pont)', title: 'Coffret incendie · Pont principal' },
  below: { id: -2, part: 'Manche à incendie avec lance (salle des machines)', title: 'Coffret incendie · Salle des machines' },
} as const;
type Cabinet = keyof typeof cabinets;
export type PlanEntry = Pick<LsaItem, 'vessel_id' | 'vessel_name' | 'id' | 'title' | 'document_title'
  | 'designation_id' | 'plan_positions' | 'updated_at' | 'notes' | 'model'> & { cabinet?: Cabinet };

export type CabinetRow = {
  vessel_id: number; cabinet: Cabinet; placement: ShipPlacement | null; updated_at: string;
};

export async function fetchCabinets(client: SupabaseClient, vessel: {id: number; name: string}): Promise<PlanEntry[]> {
  if (fleetCatalogName(vessel.name) !== 'LANDEMER') return [];
  const { data, error } = await client.from('lsa_plan_cabinets')
    .select('vessel_id,cabinet,placement,updated_at').eq('vessel_id', vessel.id);
  if (error) throw error;
  return (Object.keys(cabinets) as Cabinet[]).map(cabinet => {
    const row = (data as CabinetRow[] | null)?.find(r => r.vessel_id === vessel.id && r.cabinet === cabinet);
    const { id, title } = cabinets[cabinet];
    return { cabinet, id, title, document_title: title, vessel_name: vessel.name, vessel_id: vessel.id,
      updated_at: row?.updated_at ?? '', designation_id: null, model: null, notes: null,
      plan_positions: row?.placement ? { item: row.placement } : undefined };
  });
}

export async function saveCabinet(client: SupabaseClient, item: PlanEntry, position: ShipPlacement | null) {
  const { data, error } = await client.rpc('save_lsa_cabinet_position', {
    p_vessel_id: item.vessel_id, p_cabinet: item.cabinet,
    p_expected_updated_at: item.updated_at || null, p_position: position,
  });
  if (error) throw error;
  const row = data as CabinetRow | null;
  if (!row?.updated_at || row.cabinet !== item.cabinet || row.vessel_id !== item.vessel_id
    || !!row.placement !== !!position) throw new Error('Position non confirmée. Rechargez le plan.');
  return { ...item, updated_at: row.updated_at, plan_positions: row.placement ? { item: row.placement } : undefined };
}
