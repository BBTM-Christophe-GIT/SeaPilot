import type { SupabaseClient } from '@supabase/supabase-js';

export async function fetchAssignedVesselReadScope(client: SupabaseClient): Promise<number[]> {
  const { data, error } = await client.rpc('assigned_vessel_read_scope');
  if (error) throw error;
  if (!Array.isArray(data) || data.some((value) => (typeof value !== 'number' && typeof value !== 'string')
    || !Number.isSafeInteger(Number(value)) || Number(value) <= 0)) {
    throw new Error('Impossible de vérifier les navires accessibles. Réessayez.');
  }
  return [...new Set(data.map(Number))];
}
