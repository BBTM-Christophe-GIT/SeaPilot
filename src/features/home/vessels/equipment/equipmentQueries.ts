import type { SupabaseClient } from '@supabase/supabase-js';
import { downloadBlob } from '../../../../lib/elementPng';
import { decodeVesselFile, prepareVesselFile } from '../../../fleet/vesselGearFiles';
import { equipmentOptions, type DocumentCategory, type EquipmentData, type EquipmentFile, type EquipmentSection, type TowLine } from './equipmentModel';
import { validSfiCode } from './equipmentSfi';

export async function fetchEquipment(client: SupabaseClient, vesselId: number, section: EquipmentSection): Promise<EquipmentData> {
  const { data, error } = await client.rpc('home_vessel_equipment', { p_vessel_id: vesselId, p_section: section });
  if (error || !Array.isArray(data?.gear) || !Array.isArray(data?.documents) || !Array.isArray(data?.lines)) {
    throw new Error('Impossible de charger les équipements de ce navire.');
  }
  return data;
}

export async function saveEquipmentSfi(client: SupabaseClient, vesselId: number, equipment: string,
  code: string | null, expected: string | null) {
  if (code !== null && !validSfiCode(code)) throw new Error('Format du code SFI incorrect.');
  const { data, error } = await client.rpc('home_set_equipment_sfi', {
    p_vessel_id: vesselId, p_equipment: equipment, p_code: code, p_expected_code: expected,
  });
  if (error?.code === '40001') throw new Error('Le code SFI a changé. Rechargez la liste avant de réessayer.');
  if (error || data !== true) throw new Error('Enregistrement du code SFI non confirmé. Vérifiez vos droits et réessayez.');
}

export async function fetchWinchPositions(client: SupabaseClient, vesselId: number): Promise<Map<number, string>> {
  const data = await fetchEquipment(client, vesselId, 'winch');
  const names = new Map(equipmentOptions(data, 'winch', []).map(option => [option.id, option.label]));
  const positions = new Map<number, string>();
  for (const line of data.lines) {
    if (line.winch) positions.set(line.id, names.get(line.winch) || line.winch);
  }
  return positions;
}

export async function placeLine(client: SupabaseClient, vesselId: number, winch: string, previous: number | null, item?: TowLine) {
  const { data, error } = await client.rpc('home_place_line', {
    p_vessel_id: vesselId, p_winch: winch, p_expected: previous, p_item_id: item?.id ?? null,
    p_service_version: item?.service_version ?? null, p_assignment_version: item?.assignment_version ?? null,
  });
  if (error?.code === 'PT409') throw new Error('Le placement a changé. Rechargez la liste avant de réessayer.');
  if (error || data !== true) throw new Error('Impossible de modifier la remorque. Vérifiez le registre et vos droits.');
}

export async function storeEquipmentFile(client: SupabaseClient, vesselId: number, section: EquipmentSection,
  equipment: string, category: DocumentCategory, file: File): Promise<EquipmentFile> {
  const pdf = file.type === 'application/pdf';
  const extension = file.type === 'image/png' ? /\.png$/i : pdf ? /\.pdf$/i : /\.jpe?g$/i;
  if (category === 'Photo' && pdf) throw new Error('Choisissez une image PNG ou JPEG.');
  if (!extension.test(file.name)) throw new Error('Vérifiez le format et l’extension du fichier.');
  const content = await prepareVesselFile(file, pdf);
  const { data, error } = await client.rpc('home_add_equipment_file', {
    p_vessel_id: vesselId, p_section: section, p_equipment: equipment, p_category: category,
    p_name: file.name, p_content: content,
  });
  if (error || typeof data !== 'string' || !data) throw new Error('Enregistrement du fichier non confirmé.');
  return { id: data, equipment, category, name: file.name };
}

export async function downloadEquipmentFile(client: SupabaseClient, vesselId: number, section: EquipmentSection, file: EquipmentFile) {
  const { data, error } = await client.rpc('home_read_equipment_file', {
    p_vessel_id: vesselId, p_section: section, p_id: file.id,
  });
  if (error || !data) throw new Error('Fichier indisponible.');
  const name = file.name.toLowerCase();
  const type = name.endsWith('.pdf') ? 'application/pdf' : name.endsWith('.png') ? 'image/png' : 'image/jpeg';
  downloadBlob(new Blob([decodeVesselFile(data, name)], { type }), file.name);
}
