import type { SupabaseClient } from '@supabase/supabase-js';
import type { VesselTankStatus } from './vesselTanks';

export interface TankChange {
  id: string;
  changedAt: string;
  author: string | null;
  liters: number | null;
  capacityLiters: number | null;
  alert: VesselTankStatus['alert'] | null;
  comment: string | null;
  levelChanged: boolean;
  source: 'individual' | 'register';
  measuredAt: string | null;
}

export const HISTORY_PAGE_SIZE = 20;
const timestamp = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value));
const volume = (value: unknown) => value === null || typeof value === 'number' && Number.isFinite(value) && value >= 0;

function validChange(item: unknown): item is TankChange {
  const row = item as TankChange;
  return !!row && typeof row.id === 'string' && !!row.id && timestamp(row.changedAt)
    && (row.measuredAt === null || timestamp(row.measuredAt)) && (row.author === null || typeof row.author === 'string')
    && volume(row.liters) && volume(row.capacityLiters) && row.levelChanged === (row.liters !== null)
    && (row.alert === null || ['none', 'warning', 'danger'].includes(row.alert))
    && (row.comment === null || typeof row.comment === 'string') && (row.source === 'register' || row.source === 'individual');
}

export async function fetchTankHistory(client: SupabaseClient, vesselId: number, tankKey: string, offset: number) {
  const { data, error } = await client.rpc('home_vessel_tank_history', {
    p_vessel_id: vesselId, p_key: tankKey, p_limit: HISTORY_PAGE_SIZE, p_offset: offset,
  });
  if (error?.code === '42501') throw new Error('Vous n’avez plus accès à cette cuve.');
  if (error || !Array.isArray(data) || data.length > HISTORY_PAGE_SIZE || !data.every(validChange)) {
    throw new Error('L’historique de cette cuve est indisponible.');
  }
  return data as TankChange[];
}
