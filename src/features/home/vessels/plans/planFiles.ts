import type { SupabaseClient } from '@supabase/supabase-js';
import { downloadBlob } from '../../../../lib/elementPng';
import { blobBase64, connectLocalDrive, localDriveRequest, supportsLocalDriveVersion } from '../../../documents/localDriveLauncher';
import { defaultPlanName, FLEET_CAPACITY_PLAN_ACCEPT, FLEET_CAPACITY_PLAN_MAX_BYTES } from '../../../fleet/fleetCapacityPlanQueries';

export const TECHNICAL_DOCUMENT_MAX_MB = 80;
export const TECHNICAL_DOCUMENT_MAX_BYTES = TECHNICAL_DOCUMENT_MAX_MB * 1024 * 1024;
const legacyDriveMaxBytes = 25 * 1024 * 1024;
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

interface DriveReceipt { drive_file_id: string; path: string; bytes: number; sha256: string }

export async function stageVesselPlan(client: SupabaseClient, vesselId: number, file: File, category: string) {
  const name = file.name.trim();
  const suffix = fileExtension(name);
  if (!Number.isSafeInteger(vesselId) || vesselId < 1) throw fileError(name, 'Navire invalide.');
  if (!file.size) throw fileError(name, 'Le fichier est vide.');
  if (file.size > TECHNICAL_DOCUMENT_MAX_BYTES) {
    throw fileError(name, 'Le fichier dépasse la limite de ' + TECHNICAL_DOCUMENT_MAX_MB + ' Mo.');
  }
  if (!category || [...category].length > 120 || /[<>:"/\\|?*]|\p{Cc}|\.$/u.test(category)) {
    throw fileError(name, 'Choisissez une catégorie valide de 120 caractères maximum, sans caractère réservé à Windows.');
  }
  const session = await connectLocalDrive();
  const binary = supportsLocalDriveVersion(session.version, '2.10.0');
  if (!binary && (file.size > legacyDriveMaxBytes || !supportsLocalDriveVersion(session.version, '2.9.0'))) {
    throw fileError(name, 'Installez le lanceur Windows 2.10 depuis Administration → Documents et Google Drive.');
  }
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  const receipt = await localDriveRequest<DriveReceipt>(client, session, {
    action: 'write', module: 'technicalDocuments', vesselId, category, fileName: name,
    ...(binary ? { file } : { base64: await blobBase64(file) }),
  });
  const parts = receipt.path?.split('/');
  if (!parts || parts.length !== 3 || parts[1] !== category || !parts[2].endsWith(suffix)
    || receipt.bytes !== file.size || receipt.sha256 !== hash || !/^[a-zA-Z0-9_-]{10,256}$/.test(receipt.drive_file_id)
    || /^local/i.test(receipt.drive_file_id)) {
    throw fileError(name, 'La copie Google Drive n’a pas pu être vérifiée. Contrôlez la synchronisation.');
  }
  return { ...receipt, name };
}

export async function uploadVesselPlan(client: SupabaseClient, vesselId: number, file: File, category: string, title?: string) {
  const group = category.trim() || 'Sans catégorie';
  const receipt = await stageVesselPlan(client, vesselId, file, group);
  const { data, error } = await client.rpc('change_technical_document', {
    p_vessel_id: vesselId, p_plan_key: null, p_expected: null, p_target: vesselId,
    p_file: receipt, p_title: title?.trim() || defaultPlanName(receipt.name), p_category: group,
  });
  if (error || typeof data !== 'string' || !/^pl_[a-f0-9]{32,64}$/.test(data)) {
    throw fileError(receipt.name, 'Copie sur Drive effectuée. Enregistrement non confirmé, actualisez la liste avant de réessayer.');
  }
  return data;
}

// Legacy files remain readable until their migration to Drive has been verified.
export async function downloadVesselPlan(client: SupabaseClient, vesselId: number, path: string, name: string): Promise<void> {
  downloadBlob(await readVesselPlan(client, vesselId, path, name), name);
}

export async function readVesselPlan(client: SupabaseClient, vesselId: number, path: string, name: string) {
  if (!validPlanPath(path, vesselId) || !path.endsWith(fileExtension(name))) {
    throw fileError(name, 'Référence du plan invalide.');
  }
  try {
    const { data, error } = await client.storage.from(bucket).download(path);
    if (error || !data?.size || data.size > FLEET_CAPACITY_PLAN_MAX_BYTES) throw new Error();
    return data;
  } catch {
    throw fileError(name, 'Impossible de télécharger le plan. Vérifiez vos droits et réessayez.');
  }
}
