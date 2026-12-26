import type { SupabaseClient } from '@supabase/supabase-js';

export interface VesselTankStatus {
  vesselId: number;
  key: string;
  name: string;
  sectionName?: string | null;
  capacityLiters: number | null;
  liters: number | null;
  alert: 'none' | 'warning' | 'danger';
  comment: string;
  version: string;
  updatedAt: string | null;
  coversMain?: boolean;
  individualLevel?: boolean;
  levelUpdatedAt?: string | null;
}

type Mutation = Pick<VesselTankStatus, 'liters' | 'alert' | 'comment'>;
const quantity = (n: unknown) => n === null || typeof n === 'number' && Number.isFinite(n) && n >= 0;
const date = (n: unknown) => n === null || typeof n === 'string' && Number.isFinite(Date.parse(n));
const invalid = 'Les données des cuves sont invalides.';

function readTank(value: unknown): VesselTankStatus {
  const row = value as VesselTankStatus;
  if (!row || !Number.isSafeInteger(row.vesselId) || row.vesselId <= 0 ||
    typeof row.key !== 'string' || !/^(?:main-[1-9]\d*|day|capacity-[a-f0-9-]{36})$/i.test(row.key)
    || typeof row.name !== 'string' || !row.name.trim() || row.sectionName != null && typeof row.sectionName !== 'string'
    || !quantity(row.capacityLiters) || !quantity(row.liters) || typeof row.comment !== 'string'
    || !['none', 'warning', 'danger'].includes(row.alert) || typeof row.version !== 'string' || !row.version
    || !date(row.updatedAt) || !date(row.levelUpdatedAt) || typeof row.coversMain !== 'boolean'
    || typeof row.individualLevel !== 'boolean') throw new Error(invalid);
  return row;
}

export async function fetchVesselTanks(client: SupabaseClient) {
  const { data, error } = await client.rpc('home_vessel_tanks');
  if (error || !Array.isArray(data)) throw new Error('Lecture des cuves impossible.');
  const rows = data.map(readTank);
  if (new Set(rows.map(tank => tank.vesselId + '/' + tank.key)).size !== rows.length) throw new Error(invalid);
  return rows;
}

export async function saveVesselTank(client: SupabaseClient, tank: VesselTankStatus, update: Mutation) {
  if (!quantity(update.liters) || update.liters !== null && tank.capacityLiters !== null && update.liters > tank.capacityLiters
    || tank.liters !== null && update.liters === null || !['none', 'warning', 'danger'].includes(update.alert)
    || update.comment.length > 1000) throw new Error('Vérifiez le niveau, la capacité et le commentaire de la cuve.');
  const { data, error } = await client.rpc('home_save_vessel_tank', {
    p_vessel_id: tank.vesselId, p_key: tank.key, p_expected_version: tank.version,
    p_liters: update.liters, p_alert: update.alert, p_comment: update.comment.trim(),
  });
  if (error?.code === '40001') throw new Error('Cette cuve a été modifiée. Revenez à la liste et rechargez son dernier niveau.');
  if (error?.code === '42501') throw new Error('Vous n’avez plus accès à ce navire.');
  if (error) throw new Error('Enregistrement impossible. Vérifiez la cuve et réessayez.');
  const saved = readTank(data);
  if (saved.vesselId !== tank.vesselId || saved.key !== tank.key) throw new Error(invalid);
  return saved;
}
