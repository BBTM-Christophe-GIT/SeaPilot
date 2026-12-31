import type { SupabaseClient } from '@supabase/supabase-js';
import type { AisProvider } from '../fleet/vesselMmsi';
import type { SeaPosition } from './seaOperationNavigation';

export interface VesselFix {
  vessel_id: number;
  latitude: number | null;
  longitude: number | null;
  changed_at: string | null;
  version: number;
  can_edit: boolean;
  ais_latitude?: number | null;
  ais_longitude?: number | null;
  ais_observed_at?: string | null;
  ais_provider?: AisProvider | null;
  ais_mmsi?: string | null;
  gps_latitude?: number | null;
  gps_longitude?: number | null;
  gps_observed_at?: string | null;
  gps_paired?: boolean | null;
}

export async function fetchVesselFixes(client: SupabaseClient, ids: number[]): Promise<VesselFix[]> {
  const { data, error } = await client.rpc('sea_operation_vessel_positions_with_gps', { p_vessel_ids: ids });
  if (error || !Array.isArray(data)) throw new Error('Relevés de position indisponibles.');
  return data;
}

export class PositionConflict extends Error {
  constructor() { super('Position modifiée entre-temps. Vérifiez le dernier relevé avant de recommencer.'); }
}

export async function saveVesselFix(client: SupabaseClient, fix: VesselFix, point: SeaPosition | null): Promise<VesselFix> {
  const { data, error } = await client.rpc('sea_operation_save_vessel_position', {
    p_vessel_id: fix.vessel_id, p_latitude: point?.latitude ?? null, p_longitude: point?.longitude ?? null,
    p_expected_version: fix.version,
  });
  if (error?.code === '40001') throw new PositionConflict();
  if (error || data?.[0]?.vessel_id !== fix.vessel_id || !(data[0].version > fix.version)) {
    throw new Error('Position non enregistrée. Vérifiez votre accès et réessayez.');
  }
  return data[0];
}
