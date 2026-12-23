import type { SupabaseClient } from '@supabase/supabase-js';

type AttachmentBucket = 'regulatory-attachments' | 'hr-action-attachments';
const EXTENSIONS = ['pdf', 'png', 'jpg', 'jpeg', 'webp', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods', 'txt', 'csv'];
export const ATTACHMENT_ACCEPT = EXTENSIONS.map((extension) => '.' + extension).join(',');
export const ATTACHMENT_HINT = 'PDF, image (PNG, JPEG, WebP), Word, Excel, PowerPoint, ODT, ODS, TXT ou CSV · 20 Mo maximum';

export function validateAttachmentName(name: string) {
  const clean = name.trim();
  if (clean.length > 255 || /[/\\]/.test(clean) || Array.from(clean).some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)) {
    throw new Error('Choisissez un nom de fichier valide de 255 caractères maximum.');
  }
  if (!EXTENSIONS.some((ext) => clean.length > ext.length + 1 && clean.toLowerCase().endsWith('.' + ext))) {
    throw new Error('Format de pièce jointe non pris en charge.');
  }
  return clean;
}

export function validateAttachment(file: File) {
  if (!file.size) throw new Error('Le fichier est vide.');
  if (file.size > 20 * 1024 * 1024) throw new Error('La pièce jointe dépasse 20 Mo.');
  return validateAttachmentName(file.name);
}

type FileColumns = { attachment_path?: string | null; attachment_name?: string | null };

async function upload(client: SupabaseClient, bucket: AttachmentBucket, folder: string | number, file: File) {
  const name = validateAttachment(file);
  const { data: company, error } = await client.rpc('current_planning_company_id');
  if (error || !Number.isSafeInteger(company)) throw new Error('Impossible de déterminer la société de destination.');
  const path = [company, folder, crypto.randomUUID()].join('/');
  const type = 'application/octet-stream';
  const uploaded = await client.storage.from(bucket).upload(path, file.slice(0, file.size, type), { contentType: type, upsert: false });
  if (uploaded.error) throw new Error('Impossible d’envoyer la pièce jointe. Réessayez.');
  return { attachment_path: path, attachment_name: name };
}

// Storage policies only allow the uploader to remove an unreferenced object.
async function discard(client: SupabaseClient, bucket: AttachmentBucket, path: string) {
  try {
    await client.storage.from(bucket).remove([path]);
  } catch {
    // Cleanup must not mask a failed save or cause a successful save to be repeated.
  }
}

/** Omit the file to keep it. Pass null to detach it. */
export async function saveWithAttachment<T>(
  client: SupabaseClient, bucket: AttachmentBucket, folder: string | number,
  file: File | null | undefined, previousPath: string | null | undefined,
  save: (columns: FileColumns) => Promise<T>,
): Promise<T> {
  if (file === undefined) return save({});
  const uploaded = file ? await upload(client, bucket, folder, file) : null;
  try {
    const saved = await save(uploaded ?? { attachment_path: null, attachment_name: null });
    if (previousPath) await discard(client, bucket, previousPath);
    return saved;
  } catch (error) {
    if (uploaded) await discard(client, bucket, uploaded.attachment_path);
    throw error;
  }
}

export async function fetchPrivateAttachment(client: SupabaseClient, bucket: AttachmentBucket, path: string) {
  const { data, error } = await client.storage.from(bucket).download(path);
  if (error || !data) throw new Error('Pièce jointe indisponible.');
  return data;
}
