import type { HomeVessel } from './crew/roster';
import { equipmentLabel, equipmentSection } from './equipment/equipmentModel';
import { equipmentSfi } from './equipment/equipmentSfi';
import { layers, registers, type Activity, type Layer } from './vesselActivity';

function normalize(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

export function searchVessel(query: string, activity: Activity[], crew: HomeVessel['crew'],
  available: Layer[], parts: Iterable<string>) {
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
  const machinery = new Map<string, string>();
  for (const part of parts) {
    const section = equipmentSection(part);
    if (!section || !available.includes(section)) continue;
    const label = equipmentLabel(part);
    const alias = /safran/i.test(label) ? 'gouverne gouvernail' : '';
    if (machinery.has(label)) continue;
    const sfi = section === 'machinery' ? equipmentSfi(label) : undefined;
    if (matches(layers[section], label, alias, sfi?.code, sfi?.family)) machinery.set(label, part);
  }
  return { results, people, books, machinery, total: results.length + people.length + books.length + machinery.size };
}
