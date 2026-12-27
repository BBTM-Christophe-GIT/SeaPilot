import type { VesselGearEntry } from '../../../fleet/vesselGear';

export type EquipmentSection = 'winch' | 'machinery';
export type MachineType = 'engine' | 'genset' | 'pump' | 'circuit';
export const documentCategories = ['Plan', 'Procédure', 'Manuel', 'Photo', 'Spécifications'] as const;
export type DocumentCategory = typeof documentCategories[number];
export interface EquipmentFile {
  id: string;
  equipment: string;
  category: DocumentCategory;
  name: string;
}

export interface TowLine {
  id: number;
  reference: string;
  description: string;
  inspection_due_on: string | null;
  service_version: number;
  assignment_version: number;
  winch: string | null;
}

export interface EquipmentData {
  engine: string | null;
  gensets: string | null;
  gear: VesselGearEntry[];
  documents: EquipmentFile[];
  lines: TowLine[];
  canAssign: boolean;
  sfi?: { equipment: string; code: string }[];
  registerVesselId?: number; // The standalone demo register uses its own vessel IDs.
}

// Several meshes of one engine have different prefixes (block, cylinders,
// turbocharger…). Keep the side and unit number when grouping their documents.
export function equipmentLabel(name: string) {
  return name.trim().replace(/^.+ [–—] (moteur principal|groupe auxiliaire)/i,
    (_, unit: string) => unit.charAt(0).toUpperCase() + unit.slice(1));
}

function machineType(name: string): MachineType | 'other' | null {
  if (/^(hélice|safran|mèche de safran|arbre d’hélice|tuyère|échappée|échelle de l’échappée)/i.test(name)) return 'other';
  if (/^(moteur|capot moteur)/i.test(name)) return 'engine';
  if (/^(groupe (auxiliaire|électrogène)|alternateur)/i.test(name)) return 'genset';
  if (/^(pompe|prise de force)/i.test(name)) return 'pump';
  if (/^(circuit|centrale hydraulique|ligne d’échappement|vanne)/i.test(name)) return 'circuit';
  if (/^(grue|bossoir|cabestan|batterie|compresseur|guindeau|radar|tableau électrique|propulseur|servomoteur|réducteur|ligne d’arbre)/i.test(name)) return 'other';
  return null;
}

export function equipmentSection(name: string): EquipmentSection | null {
  if (/^Treuil\b/i.test(name.trim())) return 'winch';
  return machineType(equipmentLabel(name)) ? 'machinery' : null;
}

const genericNames: Record<MachineType, string> = {
  engine: 'Moteur principal', genset: 'Groupe électrogène', pump: 'Pompe', circuit: 'Circuit',
};

export interface EquipmentOption { id: string; label: string; detail?: string }

export function equipmentOptions(data: EquipmentData, section: EquipmentSection, modelNames: readonly string[], pickedName?: string) {
  const options = new Map<string, EquipmentOption>();
  const addMachine = (name: string) => {
    const type = machineType(name);
    const detail = type === 'engine' ? data.engine : type === 'genset' ? data.gensets : '';
    options.set(name, { id: name, label: name, detail: detail || '' });
  };
  for (const name of [pickedName || '', ...modelNames]) {
    if (equipmentSection(name) === section) addMachine(equipmentLabel(name));
  }
  if (section === 'machinery') {
    for (const [type, name] of Object.entries(genericNames)) {
      if (![...options.keys()].some(key => machineType(key) === type)) addMachine(name);
    }
  }
  let winch = 0;
  // The catalogue has stable UUIDs but no physical coordinates. Never assume
  // that the first entry corresponds to the first winch on a 3D plan.
  for (const gear of data.gear) {
    if ((gear.kind === 'winch') !== (section === 'winch')) continue;
    const label = gear.kind === 'winch' ? 'Treuil ' + (++winch) : gear.kind === 'crane' ? 'Grue' : 'Cabestan';
    const detail = [gear.brand, gear.model].filter(Boolean).join(' ');
    options.set(gear.id, { id: gear.id, label: label + ' · Fiche flotte', detail });
  }
  const manual = section === 'machinery' ? data.sfi?.map(row => row.equipment) ?? [] : [];
  for (const key of [...data.documents.map(doc => doc.equipment), ...data.lines.map(line => line.winch), ...manual]) {
    if (key && !options.has(key)) options.set(key, { id: key, label: key });
  }
  return [...options.values()];
}

export function initialEquipment(options: EquipmentOption[], pickedName?: string, initialType?: MachineType) {
  return options.find(item => pickedName && item.id === equipmentLabel(pickedName))?.id
    || options.find(item => initialType && machineType(item.label) === initialType)?.id
    || options[0]?.id || '';
}
