import type { SupabaseClient } from '@supabase/supabase-js';
import { fleetCatalogName } from '../../../fleet/fleetDisplay';
import type { VesselGearForm } from '../../../fleet/vesselGear';
import { createLiftingPreviewClient, demoFleetVessels } from '../../../lifting/liftingPreview';
import type { EquipmentData, EquipmentFile, TowLine } from './equipmentModel';

// Only imported by the public demo. Reuse its vessel and inventory IDs.
const files = new Map<string, EquipmentFile[]>();
const binaries = new Map<string, string>();
const placed = new Map<string, string>();
const codes = new Map<number, Map<string, string>>();
const register = createLiftingPreviewClient({ fleet: true });

export async function previewEquipmentRpc(client: SupabaseClient, name: string, args: Record<string, unknown>, gear?: VesselGearForm) {
  const vesselId = Number(args.p_vessel_id);
  const manual = codes.get(vesselId) ?? new Map<string, string>();
  if (name === 'home_set_equipment_sfi') {
    const equipment = String(args.p_equipment);
    if ((manual.get(equipment) ?? null) !== args.p_expected_code) return { data: null, error: { code: '40001' } };
    if (args.p_code === null) manual.delete(equipment);
    else manual.set(equipment, String(args.p_code));
    codes.set(vesselId, manual);
    return { data: true, error: null };
  }
  const section = name === 'home_place_line' ? 'winch' : args.p_section;
  const key = vesselId + '/' + section;
  const documents = files.get(key) || [];
  if (name === 'home_add_equipment_file') {
    const file = { id: crypto.randomUUID(), name: args.p_name, category: args.p_category, equipment: args.p_equipment } as EquipmentFile;
    files.set(key, [file, ...documents]);
    binaries.set(file.id, String(args.p_content));
    return { data: file.id, error: null };
  }
  if (name === 'home_read_equipment_file') {
    const file = documents.find(doc => doc.id === args.p_id);
    return { data: file ? binaries.get(file.id) : null, error: null };
  }
  const { data: vessel } = await client.from('vessels').select('id,name,main_engine,gensets').eq('id', vesselId).maybeSingle();
  const vesselName = vessel?.name || (await client.rpc('home_vessel_roster')).data?.find((row: { id: number }) => row.id === vesselId)?.name;
  const registerVesselId = demoFleetVessels.find(row => fleetCatalogName(row.name) === fleetCatalogName(vesselName || ''))?.id;
  const lines: TowLine[] = [];
  if (section === 'winch' && registerVesselId) {
    const { data } = await register.from('lifting_inventory').select('*').eq('vessel_id', registerVesselId).eq('kind','towing').eq('active',true);
    for (const line of data || []) lines.push({ ...line, winch: placed.get(key + '/' + line.id) || null });
  }
  if (name === 'home_place_line') {
    if (args.p_expected != null) placed.delete(key + '/' + args.p_expected);
    if (lines.some(line => line.id === args.p_item_id)) placed.set(key + '/' + args.p_item_id, String(args.p_winch));
    return { data: true, error: null };
  }
  const data: EquipmentData = { gear: gear?.entries || [], documents, lines, canAssign: true, registerVesselId,
    sfi: section === 'machinery' ? Array.from(manual, ([equipment, code]) => ({ equipment, code })) : undefined,
    engine: vessel?.main_engine || null, gensets: vessel?.gensets || null };
  return { data, error: null };
}
