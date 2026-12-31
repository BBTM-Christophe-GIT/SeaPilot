import type { Group } from 'three';
import type { LsaObject } from '../../../lsa/lsaEquipment';
import { lsaModels } from '../../../lsa/lsaModels';
import type { Deck, ShipHit } from '../../../workPermits/vesselPlans';
import { equipmentLabel, equipmentSection } from '../equipment/equipmentModel';
import { tankPart } from '../fuel/tankLocations';
import type { VesselTankStatus } from '../fuel/vesselTanks';

export const planSections = {
  machinery: 'Machines et équipements', winch: 'Treuils', tank: 'Cuves', lsa: 'Sécurité et sauvetage',
  part: 'Autres éléments de la maquette', schematic: 'Schémas indicatifs',
};
export interface PlanElement {
  section: keyof typeof planSections;
  element_key: string;
  element_name: string;
}

export function elementId(element: PlanElement) {
  return element.section + ':' + element.element_key;
}

export function tankElement(tank: Pick<VesselTankStatus, 'key' | 'name'>): PlanElement {
  return { section: 'tank', element_key: tank.key, element_name: tank.name };
}

type ModelParts = Map<string, Set<string>>;
type PlanTank = Pick<VesselTankStatus, 'key' | 'name' | 'capacityLiters' | 'sectionName'>;

// Index the ship before any crew figures, register shortcuts or other overlays.
export function indexShipParts(ship: Group) {
  const modelNames = new Map<string, string>();
  const modelParts: ModelParts = new Map();
  ship.traverse(node => {
    const part = node.userData.part;
    if (!part?.name || !part.deck) return;
    if (!modelParts.has(part.name)) modelParts.set(part.name, new Set());
    modelParts.get(part.name)!.add(part.deck);
    if (equipmentSection(part.name) && !modelNames.has(part.name)) modelNames.set(part.name, part.deck);
  });
  return { modelNames, modelParts };
}

// A cutaway can report the intersected deck instead of the mesh's own deck.
// Only disambiguate a repeated name when the deck is known.
export function partElement(hit: Pick<ShipHit, 'key' | 'name'>, parts: ModelParts, decks: Deck[]): PlanElement | undefined {
  const candidates = parts.get(hit.name);
  if (!candidates || !hit.name.trim() || hit.name.startsWith('home/')) return;
  const deck = candidates.size === 1 ? [...candidates][0] : [...candidates].find(key => hit.key === '3d-' + key);
  if (!deck) return;
  return { section: 'part', element_key: '3d-' + deck + '/' + hit.name.trim(),
    element_name: hit.name.trim() + ' · ' + (decks.find(d => d.key === deck)?.label ?? deck) };
}

// Use the very same identifiers as a direct selection. A tank with a confirmed
// inventory plate is a single object, never a second generic assignment target.
export function planElements(vessel: string, parts: ModelParts, decks: Deck[], tanks: readonly PlanTank[],
  safety: readonly LsaObject[]) {
  const elements = new Map<string, PlanElement>();
  const add = (value: PlanElement) => elements.set(elementId(value), value);
  const plates = new Set<string>();
  for (const tank of tanks) {
    add(tankElement(tank));
    const plate = tankPart(vessel, tank);
    if (plate) plates.add(plate.part);
  }
  for (const { id, kind } of safety) {
    if (id > 0) add({ section: 'lsa', element_key: String(id), element_name: lsaModels[kind] + ' · LSA n°' + id });
  }
  for (const [name, levels] of parts) {
    if (plates.has(name)) continue;
    const section = equipmentSection(name);
    if (section) {
      const label = equipmentLabel(name);
      add({ section, element_key: label, element_name: label });
    } else for (const deck of levels) {
      const element = partElement({ name, key: '3d-' + deck }, parts, decks);
      if (element) add(element);
    }
  }
  const names = new Intl.Collator('fr', { numeric: true });
  return [...elements.values()].sort((a, b) => names.compare(a.element_name, b.element_name));
}
