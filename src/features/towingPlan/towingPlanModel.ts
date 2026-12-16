import type { TowingPlanItem } from './towingPlanQueries';

export const symbols = {
  bridle: 'Patte d’oie', shackle: 'Manille', line: 'Cordage', wire: 'Câble', winch: 'Treuil',
} as const;
export type SymbolKind = keyof typeof symbols;
export interface Equipment {
  id: number;
  reference: string;
  kind: TowingPlanItem['kind'];
  service: number;
  assignment: number;
  description: string;
  swl: string;
}

export interface Marker {
  symbol: SymbolKind;
  name: string;
  items: Equipment[];
  details: string;
  capacity: string;
  breaking: string;
}

export interface TowingDraft {
  title: string;
  date: string;
  vessel: string;
  orientation: 0 | 180;
  version: number;
  markers: Marker[];
}

export function marker(symbol: SymbolKind, name: string = symbols[symbol]): Marker {
  return { symbol, name, items: [], details: '', capacity: '', breaking: '' };
}

export function todayInParis() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' }).format(new Date());
}

export function newTowingPlan(vessel: string): TowingDraft {
  return {
    title: 'Plan de remorquage type', date: todayInParis(), vessel, orientation: vessel === 'SUROIT' ? 180 : 0, version: 1,
    markers: [marker('bridle'), marker('shackle', 'Manille lyre'), marker('line', 'Fusible'),
      marker('shackle', 'Manille lyre'), marker('wire', 'Remorque principale'),
      vessel === 'LANDEMER' ? { ...marker('winch', 'Point de remorquage'), details: 'Position à confirmer' } : marker('winch', 'Treuil de remorquage')],
  };
}

export function equipmentSnapshot(item: TowingPlanItem): Equipment {
  return {
    id: item.id, reference: item.reference, kind: item.kind, service: item.service_version ?? 1,
    assignment: item.assignment_version ?? 1, description: item.description || item.material_type,
    swl: item.swl_tonnes == null ? '' : item.swl_tonnes.toLocaleString('fr-FR') + ' t',
  };
}

export function matchEquipment(items: TowingPlanItem[], snapshot: Equipment) {
  return items.find(item => item.id === snapshot.id && item.active && item.kind === snapshot.kind
    && (item.service_version ?? 1) === snapshot.service && (item.assignment_version ?? 1) === snapshot.assignment);
}

export function selectEquipment(row: Marker, items: Equipment[]): Marker {
  return { ...row, items, details: '', capacity: '', breaking: '' };
}

export function markerCapacity(row: Marker) {
  if (row.capacity) return row.capacity;
  const values = row.items.map(item => item.swl || '-');
  if (values.every(value => value === '-')) return '';
  return values.length === 2 && values[0] === values[1] ? values[0] + ' / pièce' : values.join(' / ');
}

export function markerDetails(row: Marker) {
  return row.details || [...new Set(row.items.map(item => item.description))].join(' / ');
}

export function readTowingPlan(payload: unknown, vessel: string) {
  const draft = payload as TowingDraft;
  if (!draft || draft.vessel !== vessel || typeof draft.title !== 'string'
    || (draft.orientation !== undefined && draft.orientation !== 0 && draft.orientation !== 180)
    || !Array.isArray(draft.markers) || draft.markers.length < 2 || draft.markers.length > 10
    || draft.markers.some(row => !row || !Object.hasOwn(symbols, row.symbol) || !Array.isArray(row.items)
      || row.items.length > 2 || [row.name, row.details, row.capacity, row.breaking].some(field => typeof field !== 'string')
      || row.items.some((item: Equipment) => !item || !Number.isSafeInteger(item.id)
        || [item.swl, item.description, item.reference].some(field => typeof field !== 'string')))) {
    throw new Error('Cette version ne correspond pas au navire ou au format du plan.');
  }
  // Snapshots created before the orientation selector used the source image as supplied.
  return { ...draft, orientation: vessel === 'SUROIT' ? draft.orientation ?? 0 : 0 } as TowingDraft;
}
