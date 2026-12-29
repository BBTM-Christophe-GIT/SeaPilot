import type { SupabaseClient } from '@supabase/supabase-js';
import { downloadBlob } from '../../../../lib/elementPng';
import { inferredDocumentMimeType } from '../../../documents/documentBlobStorage';
import { defaultPlanName, FLEET_CAPACITY_PLAN_ACCEPT, FLEET_CAPACITY_PLAN_MAX_BYTES } from '../../../fleet/fleetCapacityPlanQueries';

const bucket = 'vessel-plan-files';
const extensions = new Set(FLEET_CAPACITY_PLAN_ACCEPT.split(','));

function extension(name: string) {
  const dot = name.lastIndexOf('.');
  const suffix = name.slice(dot).toLowerCase();
  return dot > 0 && extensions.has(suffix) ? suffix : undefined;
}

export function validPlanPath(path: string, vesselId: number): boolean {
  return Number.isSafeInteger(vesselId) && vesselId > 0 && typeof path === 'string' && path.startsWith(vesselId + '/')
    && /^\d+\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.[a-z]+$/.test(path)
    && !!extension(path);
}

function fileError(name: string, reason: string) {
  return new Error('« ' + (name || 'Fichier sans nom') + ' » — ' + reason);
}

function fileExtension(name: string) {
  if ([...name].length > 512 || /[/\\]|\p{Cc}/u.test(name)) {
    throw fileError(name, 'Choisissez un nom de fichier valide de 512 caractères maximum.');
  }
  const suffix = extension(name);
  if (!suffix) throw fileError(name, 'Choisissez un fichier PDF, JPEG, PNG ou WebP.');
  return suffix;
}

export async function uploadVesselPlan(client: SupabaseClient, vesselId: number, file: File, category: string): Promise<string> {
  const name = file.name.trim();
  const suffix = fileExtension(name);
  if (!file.size) throw fileError(name, 'Le fichier est vide.');
  if (file.size > FLEET_CAPACITY_PLAN_MAX_BYTES) throw fileError(name, 'Le fichier dépasse la limite de 25 Mo.');
  const group = category.trim() || 'Sans catégorie';
  if ([...group].length > 120 || /\p{Cc}/u.test(group)) {
    throw fileError(name, 'Choisissez une catégorie valide de 120 caractères maximum.');
  }
  const path = vesselId + '/' + crypto.randomUUID() + suffix;
  if (!validPlanPath(path, vesselId)) throw fileError(name, 'Navire invalide.');
  const storage = client.storage.from(bucket);
  const contentType = inferredDocumentMimeType(name);
  try {
    const { error } = await storage.upload(path, file.slice(0, file.size, contentType), { contentType, upsert: false });
    if (error) throw error;
  } catch {
    throw fileError(name, 'Impossible d’envoyer le plan. Vérifiez vos droits et réessayez.');
  }

  // The RPC is idempotent for a given storage object. Retry a lost response once, never the upload.
  const args = { p_vessel_id: vesselId, p_storage_path: path, p_file_name: name, p_title: defaultPlanName(name), p_category: group };
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { data, error, status } = await client.rpc('add_vessel_plan', args);
      if (!error) {
        if (typeof data === 'string' && /^pl_[0-9a-f]{32,64}$/.test(data)) return data;
        break;
      }
      if ((status >= 400 && status < 500) || /^[0-9A-Z]{5}$/.test(error.code)) {
        // A previous attempt could have committed. Only clean up a definite first rejection.
        if (!attempt) await storage.remove([path]).catch(() => undefined);
        break;
      }
    } catch {
      // The server may have received the request even when its response was lost.
    }
  }
  throw fileError(name, 'Enregistrement non confirmé. Actualisez la liste avant de réessayer.');
}

export async function downloadVesselPlan(client: SupabaseClient, vesselId: number, path: string, name: string): Promise<void> {
  if (!validPlanPath(path, vesselId) || !path.endsWith(fileExtension(name))) {
    throw fileError(name, 'Référence du plan invalide.');
  }
  try {
    const { data, error } = await client.storage.from(bucket).download(path);
    if (error || !data?.size || data.size > FLEET_CAPACITY_PLAN_MAX_BYTES) throw new Error();
    downloadBlob(data, name);
  } catch {
    throw fileError(name, 'Impossible de télécharger le plan. Vérifiez vos droits et réessayez.');
  }
}
