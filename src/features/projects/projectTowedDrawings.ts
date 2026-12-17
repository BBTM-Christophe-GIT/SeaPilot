import type { SupabaseClient } from '@supabase/supabase-js';
import { decodeVesselFile, prepareVesselFile, validVesselFilePath } from '../fleet/vesselGearFiles';
import { isTowedShape, schematicPng, type TowedShape } from './towedSchematic';
export { validateVesselDrawing as validateTowedDrawing } from '../fleet/vesselGearFiles';

export interface TowedDrawing {
  id: number;
  name: string;
  // Both keys are immutable. An empty path means no file has been uploaded for this view.
  path: string;
  profilePath?: string;
  lengthOverallM?: number;
  automatic?: TowedShape;
}

export function isTowedDrawing(value: unknown): value is TowedDrawing {
  const d = value as TowedDrawing | null;
  return !!d && Number.isSafeInteger(d.id) && d.id > 0 && typeof d.name === 'string'
    && (d.automatic === undefined || (isTowedShape(d.automatic) && d.lengthOverallM === d.automatic.length
      && (!d.path || !d.profilePath)))
    && (validVesselFilePath(d.path, d.id) || (d.path === '' && (d.profilePath !== undefined || d.automatic !== undefined)))
    && (d.profilePath === undefined || validVesselFilePath(d.profilePath, d.id))
    && (d.lengthOverallM === undefined || (Number.isFinite(d.lengthOverallM) && d.lengthOverallM > 0));
}

// The catalog uses the active company. A towing plan additionally requires an
// exact company match with the selected vessel, checked by the server.
export async function fetchTowedDrawings(client: SupabaseClient, companyId?: number): Promise<TowedDrawing[]> {
  const { data, error } = await client.rpc('projects_towed_drawing_sources', { p_company_id: companyId ?? null });
  if (error || !Array.isArray(data) || !data.every(isTowedDrawing)) {
    throw new Error('Impossible de charger les dessins des remorqués.');
  }
  return data;
}

export async function downloadTowedDrawing(client: SupabaseClient, drawing: TowedDrawing, view: 'plan' | 'profile' = 'plan') {
  if (!isTowedDrawing(drawing)) throw new Error('La référence du dessin du remorqué est invalide.');
  const path = view === 'profile' ? drawing.profilePath : drawing.path;
  if (!path && drawing.automatic) return schematicPng(drawing.automatic, view);
  if (!path) throw new Error('Cette vue du remorqué est indisponible.');
  const { data, error } = await client.rpc('projects_read_towed_drawing', { p_path: path });
  if (error || !data) throw new Error('Le dessin du remorqué est indisponible.');
  return decodeVesselFile(data, path);
}

export function prepareTowedDrawing(file: File) {
  return prepareVesselFile(file);
}

export async function saveTowedDrawings(
  client: SupabaseClient, id: number, name: string, images: { plan?: string; profile?: string },
): Promise<TowedDrawing> {
  if (!images.plan && !images.profile) throw new Error('Sélectionnez un dessin du remorqué.');
  const { data, error } = await client.rpc('projects_save_towed_drawings', {
    p_asset_id: id, p_plan: images.plan ?? null, p_profile: images.profile ?? null,
  });
  const drawing = { id, name, path: data?.path, profilePath: data?.profilePath };
  if (error || !isTowedDrawing(drawing) || (images.plan && !drawing.path) || (images.profile && !drawing.profilePath)) {
    throw new Error('Impossible d’enregistrer les dessins du remorqué.');
  }
  return drawing;
}

export async function saveTowedDrawing(
  client: SupabaseClient, id: number, name: string, image: string, view: 'plan' | 'profile' = 'plan',
): Promise<TowedDrawing> {
  if (view === 'profile') return saveTowedDrawings(client, id, name, { profile: image });
  const { data, error } = await client.rpc('projects_save_towed_drawing', { p_asset_id: id, p_image: image });
  const drawing = { id, name, path: data };
  if (error || !isTowedDrawing(drawing)) throw new Error('Impossible d’enregistrer le dessin du remorqué.');
  return drawing;
}
