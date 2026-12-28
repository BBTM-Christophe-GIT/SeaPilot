import type { HomeVessel } from './crew/roster';
import { equipmentLabel, equipmentOptions, equipmentSection, type EquipmentData, type EquipmentSection } from './equipment/equipmentModel';
import { equipmentSfi, manualSfiCodes } from './equipment/equipmentSfi';
import { layers, registers, type Activity, type Layer } from './vesselActivity';

function normalize(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

export function searchVessel(query: string, activity: Activity[], crew: HomeVessel['crew'],
  available: Layer[], parts: Iterable<string>, inventory?: EquipmentData, sfiLabels?: Record<string, string>) {
  const keywords = normalize(query).split(' ');
  const matches = (...values: (string | undefined)[]) => {
    const text = normalize(values.join(' '));
    return keywords.every(word => text.includes(word));
  };
  const names = new Map(crew.map(member => [member.personId, member.name]));
  const results = activity.filter(item => available.includes(item.layer) && matches(layers[item.layer], item.title, item.detail, item.tank && 'tank cuve caisse',
    item.personId ? names.get(item.personId) : '', item.location?.zone, item.incident?.description));
  const people = available.includes('crew') ? crew.filter(member => matches(layers.crew, member.name, member.functionLabel)) : [];
  const books = registers.filter(layer => available.includes(layer) && matches(layers[layer]));
  const machinery = new Map<string, { name: string; label: string; section: EquipmentSection; code?: string }>();
  const codes = manualSfiCodes(inventory);
  const seen = new Set<string>();
  function addEquipment(id: string, label: string, name: string, section: EquipmentSection) {
    if (seen.has(id)) return;
    seen.add(id);
    const alias = /safran/i.test(label) ? 'gouverne gouvernail' : '';
    const sfi = section === 'machinery' ? equipmentSfi(label, codes.get(id)) : undefined;
    if (matches(layers[section], label, alias, sfi && 'SFI', sfi?.code, sfi?.family, sfi && sfiLabels?.[sfi.code])) {
      machinery.set(id, { name, label, section, code: sfi?.code });
    }
  }
  for (const part of parts) {
    const section = equipmentSection(part);
    if (!section || !available.includes(section)) continue;
    const label = equipmentLabel(part);
    addEquipment(label, label, part, section);
  }
  if (inventory && codes.size && available.includes('machinery')) {
    for (const { id, label } of equipmentOptions(inventory, 'machinery', [])) {
      if (codes.has(id)) addEquipment(id, label, id, 'machinery');
    }
  }
  return { results, people, books, machinery, total: results.length + people.length + books.length + machinery.size };
}
