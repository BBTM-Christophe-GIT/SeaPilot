import type { SupabaseClient } from '@supabase/supabase-js';
import { decodeVesselFile, prepareVesselFile, validVesselFilePath } from '../fleet/vesselGearFiles';
export { validateVesselDrawing as validateTowedDrawing } from '../fleet/vesselGearFiles';

export interface TowedDrawing {
  id: number;
  name: string;
  // Immutable key rather than a signed URL. Saved plans retain this exact revision.
  path: string;
}

function isDrawing(value: unknown): value is TowedDrawing {
  const d = value as TowedDrawing | null;
  return !!d && Number.isSafeInteger(d.id) && d.id > 0 && typeof d.name === 'string'
    && validVesselFilePath(d.path, d.id);
}

// The catalog uses the active company. A towing plan additionally requires an
// exact company match with the selected vessel, checked by the server.
export async function fetchTowedDrawings(client: SupabaseClient, companyId?: number): Promise<TowedDrawing[]> {
  const { data, error } = await client.rpc('projects_towed_drawings', { p_company_id: companyId ?? null });
  if (error || !Array.isArray(data) || !data.every(isDrawing)) {
    throw new Error('Impossible de charger les dessins des remorqués.');
  }
  return data;
}

export async function downloadTowedDrawing(client: SupabaseClient, drawing: TowedDrawing) {
  if (!isDrawing(drawing)) throw new Error('La référence du dessin du remorqué est invalide.');
  const { data, error } = await client.rpc('projects_read_towed_drawing', { p_path: drawing.path });
  if (error || !data) throw new Error('Le dessin du remorqué est indisponible.');
  return decodeVesselFile(data, drawing.path);
}

export function prepareTowedDrawing(file: File) {
  return prepareVesselFile(file);
}

export async function saveTowedDrawing(client: SupabaseClient, id: number, name: string, image: string): Promise<TowedDrawing> {
  const { data, error } = await client.rpc('projects_save_towed_drawing', { p_asset_id: id, p_image: image });
  const drawing = { id, name, path: data };
  if (error || !isDrawing(drawing)) throw new Error('Impossible d’enregistrer le dessin du remorqué.');
  return drawing;
}
