import type { SupabaseClient } from '@supabase/supabase-js';
import { decodeVesselFile, prepareVesselFile, validVesselFilePath } from './vesselGearFiles';

export interface VesselGearEntry {
  id: string;
  kind: 'winch' | 'capstan' | 'crane';
  brand: string;
  model: string;
  swlTonnes: number | null;
  manualPath?: string;
}

export interface VesselGearForm {
  entries: VesselGearEntry[];
  davit: string;
  davitManualPath?: string;
  profilePath?: string;
  planPath?: string;
  loadChartPath?: string;
  revision: number;
}

export interface VesselGearFiles {
  profile?: File | null;
  plan?: File | null;
  loadChart?: File | null;
  manuals?: Record<string, File | null>;
}

export function emptyVesselGearForm(): VesselGearForm {
  return { entries: [], davit: '', revision: 0 };
}

function checkForm(data: unknown, vesselId: number) {
  const form = data as VesselGearForm | null;
  const ids = new Set<string>();
  if (!form || typeof form.davit !== 'string' || form.davit.length > 1000
    || !Number.isSafeInteger(form.revision) || form.revision < 0 || !Array.isArray(form.entries)
    || [form.profilePath, form.planPath].some(path => path !== undefined && !validVesselFilePath(path, vesselId))
    || [form.loadChartPath, form.davitManualPath].some(path => path !== undefined && !validVesselFilePath(path, vesselId, true))) {
    throw new Error('Données des apparaux du navire invalides.');
  }
  for (const entry of form.entries) {
    if (!entry || !['winch', 'capstan', 'crane'].includes(entry.kind)
      || typeof entry.id !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(entry.id)
      || ids.has(entry.id) || ids.has(entry.kind)
      || (entry.manualPath !== undefined && !validVesselFilePath(entry.manualPath, vesselId, true))
      || [entry.brand, entry.model].some(text => typeof text !== 'string' || text.length > 250)
      || (entry.swlTonnes !== null && (!Number.isFinite(entry.swlTonnes) || entry.swlTonnes <= 0))) {
      throw new Error('Vérifiez les apparaux et les CMU du navire.');
    }
    ids.add(entry.id);
    if (entry.kind !== 'winch') ids.add(entry.kind);
  }
  return form;
}

export async function fetchVesselGearForm(client: SupabaseClient, vesselId: number): Promise<VesselGearForm> {
  const { data, error } = await client.rpc('get_vessel_gear', { p_vessel_id: vesselId });
  if (error) throw new Error('Impossible de charger les apparaux du navire.');
  return checkForm(data, vesselId);
}

export async function saveVesselGearForm(
  client: SupabaseClient, vesselId: number, form: VesselGearForm, files: VesselGearFiles = {},
): Promise<VesselGearForm> {
  checkForm(form, vesselId);
  const uploads: Record<string, string | Record<string, string>> = {};
  for (const key of ['profile', 'plan', 'loadChart'] as const) {
    const file = files[key];
    if (file) uploads[key] = await prepareVesselFile(file, key === 'loadChart');
  }
  const manuals: Record<string, string> = {};
  for (const [id, file] of Object.entries(files.manuals ?? {})) {
    if (!file) continue;
    if (id !== 'davit' && !form.entries.some(entry => entry.id === id)) {
      throw new Error('Cet appareil ne figure plus dans la fiche du navire.');
    }
    manuals[id] = await prepareVesselFile(file, true);
  }
  if (Object.keys(manuals).length) uploads.manuals = manuals;
  const { data, error } = await client.rpc('save_vessel_gear', {
    p_vessel_id: vesselId, p_form: form, p_files: uploads,
  });
  if (error?.code === 'PT409') throw new Error('Cette fiche a été modifiée. Rechargez-la avant d’enregistrer.');
  if (error?.code === '42501') throw new Error('Vous ne pouvez pas modifier les apparaux de ce navire.');
  if (error || data?.revision !== form.revision + 1) throw new Error('Enregistrement des apparaux non confirmé. Rechargez la fiche.');
  return checkForm(data, vesselId);
}

export async function fetchVesselGear(client: SupabaseClient, vesselId: number) {
  const { entries, profilePath, planPath, davit } = await fetchVesselGearForm(client, vesselId);
  let winch = 0;
  const gear = entries.map(({ id, kind, brand, model, swlTonnes }) => ({
    id,
    name: kind === 'winch' ? 'Treuil ' + (++winch) : kind === 'capstan' ? 'Cabestan' : 'Grue',
    details: [brand.trim(), model.trim()].filter(Boolean).join(' · '),
    swl: swlTonnes === null ? '' : swlTonnes.toLocaleString('fr-FR', { maximumSignificantDigits: 17 }) + ' t',
  }));
  if (davit.trim()) gear.push({ id: 'davit', name: 'Bossoir', details: davit.trim(), swl: '' });
  return { gear, profilePath, planPath };
}

async function downloadFile(client: SupabaseClient, vesselId: number, path: string, pdf: boolean) {
  if (!validVesselFilePath(path, vesselId, pdf)) throw new Error('Référence de fichier du navire invalide.');
  const { data, error } = await client.rpc('read_vessel_gear_file', { p_vessel_id: vesselId, p_path: path });
  if (error || !data) throw new Error('Fichier du navire indisponible.');
  return decodeVesselFile(data, path);
}

export function downloadVesselProfile(client: SupabaseClient, vesselId: number, path: string) {
  return downloadFile(client, vesselId, path, false);
}

export async function downloadVesselGearPdf(client: SupabaseClient, vesselId: number, path: string): Promise<Blob> {
  return new Blob([await downloadFile(client, vesselId, path, true)], { type: 'application/pdf' });
}

export const downloadVesselLoadChart = downloadVesselGearPdf;
