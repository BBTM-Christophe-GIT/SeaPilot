import type { SupabaseClient } from '@supabase/supabase-js';
import { loadEvents, saveEvent, type EventKind, type QhseEvent, type QhseEventValues } from '../../../workPermits/workPermitQueries';

export type Incident = QhseEvent;
export const incidentLabels: Record<EventKind, string> = {
  accident: 'Accident', near_miss: 'Presque accident', hazard: 'Situation dangereuse',
};
export const treatmentLabels = {
  untreated: 'Non traité', ongoing: 'En cours', closed: 'Soldé',
};
export const updateLabels = {
  comment: 'Commentaire', action: 'Action corrective', media: 'Photo ou vidéo', proof: 'Preuve de traitement', closed: 'Soldé',
};
export type UpdateKind = keyof typeof updateLabels;
export interface IncidentHistory {
  treatment_status: Incident['treatment_status'];
  can_close: boolean;
  entries: {
    id: string;
    kind: UpdateKind;
    author_name: string;
    created_at: string;
    body: string | null;
    file_name: string | null;
    storage_path: string | null;
  }[];
}

export function loadOpenIncidents(client: SupabaseClient, vesselIds: readonly number[]) {
  return loadEvents(client, vesselIds);
}

export async function saveIncidentWithMedia(
  client: SupabaseClient, vesselId: number, fields: QhseEventValues, media: File[],
) {
  const row = await saveEvent(client, vesselId, fields);
  // The declaration already exists. Only failed files need to be retried.
  const failed: string[] = [];
  for (const file of media) {
    try {
      await appendIncidentUpdate(client, row.id, 'media', undefined, file);
    } catch {
      failed.push(file.name);
    }
  }
  return { row, failed };
}

export async function loadIncidentHistory(client: SupabaseClient, eventId: string): Promise<IncidentHistory> {
  const { data, error } = await client.rpc('qhse_event_followup', { p_event_id: eventId });
  if (error || !data) throw new Error(error?.message ?? 'Cette déclaration est inaccessible.');
  return data;
}

const bucket = 'qhse-event-files';
export const mediaTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'video/mp4', 'video/quicktime', 'video/webm'];
export const proofTypes = [...mediaTypes, 'application/pdf', 'text/plain', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'];

export function validateIncidentFile(kind: 'proof' | 'media', file?: File): asserts file is File {
  const media = file && mediaTypes.includes(file.type) && /\.(jpe?g|png|webp|heic|heif|mp4|mov|webm)$/i.test(file.name);
  const document = file && kind === 'proof' && proofTypes.includes(file.type) && /\.(pdf|docx|xlsx|txt)$/i.test(file.name);
  if (!file || !(media || document)) {
    throw new Error('Choisissez un fichier dans l’un des formats proposés.');
  }
  if (!file.size || file.size > 50 * 1024 * 1024) throw new Error('Choisissez un fichier non vide de 50 Mo maximum.');
  if (file.name.length > 255) throw new Error('Le nom du fichier est trop long.');
}

export async function appendIncidentUpdate(
  client: SupabaseClient, eventId: string, kind: UpdateKind, body?: string, file?: File,
): Promise<IncidentHistory> {
  let path: string | null = null;
  if (kind === 'media' || kind === 'proof') {
    validateIncidentFile(kind, file);
    path = eventId + '/' + crypto.randomUUID();
    const { error } = await client.storage.from(bucket).upload(path, file, { contentType: file.type });
    if (error) throw new Error(error.message);
  }
  try {
    const { data, error } = await client.rpc('append_qhse_event_update', {
      p_event_id: eventId, p_kind: kind, p_body: body?.trim() || null,
      p_file_name: file?.name ?? null, p_storage_path: path,
    });
    if (error || !data) throw new Error(error?.message ?? 'Impossible d’enregistrer le suivi.');
    return data;
  } catch (cause) {
    // The bucket only allows removal of unlinked files owned by the caller.
    if (path) await client.storage.from(bucket).remove([path]).catch(() => undefined);
    throw cause;
  }
}

export async function downloadIncidentFile(client: SupabaseClient, path: string) {
  const { data, error } = await client.storage.from(bucket).download(path);
  if (error || !data) throw new Error(error?.message ?? 'Fichier indisponible.');
  return data;
}
