import type { SupabaseClient } from '@supabase/supabase-js';
import { blobBase64, connectLocalDrive, localDriveRequest, supportsLocalDriveVersion, type LocalDriveConnection } from '../documents/localDriveLauncher';
import type { ProcedureInput, ProcedureRecord, PublishedProcedureRecord } from './procedureQueries';
import { hasDocumentDriveFile } from '../documents/documentDriveStorage';
import { hasDocumentBlobFile } from '../documents/documentBlobStorage';

export const PROCEDURE_IMPORT_TYPES = '.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.txt,.pdf';
export const PROCEDURE_LIMIT_MB = 30;
export const PROCEDURE_DRIVE_LIMIT = PROCEDURE_LIMIT_MB * 1024 * 1024;
const LEGACY_DRIVE_LIMIT = 25 * 1024 * 1024;

export function procedureFileSizeError(size: number): string {
  return Number.isSafeInteger(size) && size >= 1 && size <= PROCEDURE_DRIVE_LIMIT
    ? '' : `Le fichier doit peser entre 1 octet et ${PROCEDURE_LIMIT_MB} Mo.`;
}

function checkLauncherSize(connection: LocalDriveConnection, size?: number | null) {
  if ((size ?? 0) > LEGACY_DRIVE_LIMIT && !supportsLocalDriveVersion(connection.version, '2.8.0')) {
    throw new Error('Pour les procédures de plus de 25 Mo, installez le lanceur Windows 2.8 ou ultérieur depuis Administration → Documents et Google Drive.');
  }
}

// Éviter le tableau intermédiaire de 30 millions de nombres de Uint8Array.from.
function decodeBytes(base64: string) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export interface ProcedureDriveReceipt { path: string; bytes: number; sha256: string }
export interface ProcedureDriveSource extends ProcedureDriveReceipt { mimeType: string }
export interface ProcedureFileStore {
  connect: () => Promise<LocalDriveConnection>;
  write: (input: ProcedureInput, file: File, connection: LocalDriveConnection) => Promise<ProcedureDriveSource>;
  publish: (record: ProcedureRecord) => Promise<ProcedureDriveReceipt>;
  open: (record: ProcedureRecord) => Promise<void>;
  read: (record: ProcedureRecord | PublishedProcedureRecord) => Promise<Blob>;
}

export function procedureDriveFilename(input: Pick<ProcedureInput, 'theme' | 'documentNumber' | 'versionLabel' | 'title'>, extension = '.docx'): string {
  if (!/^\.(docx?|xlsx?|pptx?|odt|ods|odp|txt|pdf)$/i.test(extension)) throw new Error('Format de fichier non pris en charge.');
  const identity = [input.theme.trim(), input.documentNumber.trim(), input.versionLabel.trim().toUpperCase()].filter(Boolean).join(' ');
  const name = Array.from(`${identity} - ${input.title.trim()}`.normalize('NFC')
    .replace(/[<>:"/\\|?*]/g, '-').replace(/\p{Cc}/gu, '-')).slice(0, 180).join('').replace(/[. ]+$/, '');
  if (![input.theme, input.documentNumber, input.versionLabel, input.title].every(value => value.trim())) throw new Error('Renseignez le thème, le numéro, la version et le titre du document.');
  return `${name}${extension.toLowerCase()}`;
}

async function hashBytes(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), byte => byte.toString(16).padStart(2, '0')).join('');
}

export function createProcedureFileStore(client: SupabaseClient): ProcedureFileStore {
  async function connect(size?: number | null) {
    const connection = await connectLocalDrive();
    if (!supportsLocalDriveVersion(connection.version, '2.3.0')) throw new Error('Installez le lanceur SeaPilot 2.3 ou ultérieur depuis Administration → Documents et Google Drive. Votre dossier configuré sera conservé.');
    checkLauncherSize(connection, size);
    return connection;
  }
  return {
    connect,
    write: async (input, file, connection) => {
      const error = procedureFileSizeError(file.size);
      if (error) throw new Error(error);
      checkLauncherSize(connection, file.size);
      const path = procedureDriveFilename(input, file.name.match(/\.[^.]+$/)?.[0] || '');
      const base64 = await blobBase64(file);
      const sha256 = await hashBytes(decodeBytes(base64));
      const result = await localDriveRequest<ProcedureDriveReceipt>(client, connection, { action: 'write', module: 'procedures', path, base64 });
      if (result.path !== path || result.bytes !== file.size || result.sha256 !== sha256) throw new Error('Le fichier créé ne correspond pas au document demandé.');
      return { ...result, mimeType: file.type || 'application/octet-stream' };
    },
    publish: async record => {
      const result = await localDriveRequest<ProcedureDriveReceipt>(client, await connect(record.sizeBytes), { action: 'publish', module: 'procedures', procedureId: record.id });
      if (result.path !== procedureDriveFilename(record, '.pdf') || procedureFileSizeError(result.bytes) || !/^[a-f0-9]{64}$/.test(result.sha256)) throw new Error('La conversion PDF n’a pas pu être vérifiée.');
      return result;
    },
    open: async record => {
      await localDriveRequest(client, await connect(), { action: 'open', module: 'procedures', procedureId: record.id });
    },
    read: async record => {
      if ('procedureId' in record && await hasDocumentBlobFile(client, 'procedure-publications-drive', String(record.id))) {
        const { data, error } = await client.storage.from('procedure-publications-drive').download(String(record.id));
        if (error || !data) throw error || new Error('Le PDF publié est indisponible.');
        return data;
      }
      if (!record.googleDrivePath && record.storageBucket && record.storagePath) {
        const { data, error } = await client.storage.from(record.storageBucket).download(record.storagePath);
        if (error || !data) throw error || new Error('Le document est indisponible.');
        return data;
      }
      if (await hasDocumentBlobFile(client, record.storageBucket, record.storagePath)) {
        const { data, error } = await client.storage.from(record.storageBucket).download(record.storagePath);
        if (error || !data) throw error || new Error('Le document est indisponible.');
        return data;
      }
      if (await hasDocumentDriveFile(client, record.storageBucket, record.storagePath)) {
        const { data, error } = await client.storage.from(record.storageBucket).download(record.storagePath);
        if (error || !data) throw error || new Error('Le document Google Drive est indisponible.');
        return data;
      }
      const result = await localDriveRequest<ProcedureDriveReceipt & { base64: string }>(client, await connect(record.sizeBytes), {
        action: 'read', module: 'procedures', ...('procedureId' in record ? { publicationId: record.id } : { procedureId: record.id }),
      });
      const bytes = decodeBytes(result.base64);
      if (result.path !== record.googleDrivePath || result.bytes !== bytes.length || await hashBytes(bytes) !== result.sha256) throw new Error('Le fichier téléchargé n’a pas pu être vérifié.');
      return new Blob([bytes], { type: record.mimeType });
    },
  };
}

export function showProcedureBlob(blob: Blob, filename: string, download: boolean) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  if (download) anchor.download = filename;
  else { anchor.target = '_blank'; anchor.rel = 'noopener noreferrer'; }
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
