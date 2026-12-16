import type { SupabaseClient } from '@supabase/supabase-js';

export type TowingAssets = { drawing?: Uint8Array; apave?: Uint8Array };

const maxBytes = 2 * 1024 * 1024;
const png = [137, 80, 78, 71, 13, 10, 26, 10];
const pdf = [37, 80, 68, 70, 45];

function decodeAsset(value: unknown, signature: number[], name: string) {
  if (value === null) return undefined;
  const invalid = new Error('Document partagé illisible · ' + name);
  if (typeof value !== 'string' || value.length > Math.ceil(maxBytes / 3) * 4) throw invalid;
  let bytes: string;
  try { bytes = atob(value); }
  catch { throw invalid; }
  if (bytes.length > maxBytes || !signature.every((byte, i) => bytes.charCodeAt(i) === byte)) throw invalid;
  const result = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) result[i] = bytes.charCodeAt(i);
  return result;
}

// The database derives the company and vessel from the authenticated request.
// Do not cache these files across sessions or fall back to a browser import.
export async function loadTowingAssets(client: SupabaseClient, vesselId: number): Promise<TowingAssets> {
  const { data, error } = await client.rpc('get_towing_plan_assets', { p_vessel_id: vesselId });
  if (error?.code === '42501') throw new Error('Accès aux documents de ce remorqueur refusé.');
  if (error || !data) throw new Error('Impossible de charger les documents partagés du plan. Réessayez.');
  return {
    drawing: decodeAsset(data.drawing_base64, png, 'dessin du remorqueur'),
    apave: decodeAsset(data.apave_base64, pdf, 'APAVE'),
  };
}
