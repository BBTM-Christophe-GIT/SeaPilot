import { families } from '../equipmentSfi';
import general from './1.json';
import hull from './2.json';
import cargo from './3.json';
import ship from './4.json';
import accommodation from './5.json';
import machinery from './6.json';
import systems from './7.json';
import common from './8.json';

// Code SFI.pdf, Oceantiger 2019, pp. 6–129. Loaded on demand in the vessel panel.
export const labels: Record<string, string> = {
  ...families, ...general, ...hull, ...cargo, ...ship, ...accommodation, ...machinery, ...systems, ...common,
};

function normalize(value: string) {
  return value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replaceAll('œ', 'oe')
    .replace(/[^a-z0-9]+/g, ' ').replace(/\bgasoil\b/g, 'gazole')
    .replace(/\b(?:sfi|de|la|le|du|des|les|d|l|a|et)\b/g, ' ')
    .replace(/\b([a-z]{4,})s\b/g, '$1').replace(/\s+/g, ' ').trim();
}

// Include the names used on board even when the translated heading is different.
const aliases: Record<string, string> = {
  '304.020': 'Échappée',
  '404.001': 'Hélice et propulseur d’étrave',
  '631.003': 'Ligne d’arbre',
  '631.038': 'Tuyère Kort',
  '651.001': 'Groupe auxiliaire',
  '803.001': 'Pompe d’assèchement',
};

function indexEntry(code: string) {
  const name = normalize(labels[code]);
  const alias = normalize(aliases[code] ?? '');
  const context = [code.slice(0, 2), code.slice(0, 3)].filter(parent => parent.length < code.length)
    .map(parent => normalize(labels[parent] ?? '')).join(' ');
  return { code, digits: code.replace('.', ''), name, alias, context };
}

let index: ReturnType<typeof indexEntry>[] | undefined;

export function findSfiCodes(query: string, current?: string) {
  // Reading one label should not normalize the entire catalogue.
  const entries = index ??= Object.keys(labels).sort().map(indexEntry);
  const search = normalize(query.replace(/(\d)[.,](?=\d)/g, '$1'));
  if (!search) {
    // Keep the selected item and its siblings in sight when a correction starts.
    const codes = entries.map(row => row.code);
    if (!current || !Object.hasOwn(labels, current)) return codes;
    const group = current.slice(0, 3);
    return [current, ...codes.filter(item => item !== current && item.startsWith(group)),
      ...codes.filter(item => !item.startsWith(group))];
  }
  const words = search.split(' ');
  const exact: string[] = [];
  const direct: string[] = [];
  const related: string[] = [];
  for (const { code, digits, name, alias, context } of entries) {
    let parentMatch = false;
    const matches = words.every(word => {
      if (/^\d+$/.test(word)) return digits.startsWith(word);
      if (name.includes(word) || alias.includes(word)) return true;
      parentMatch = true;
      return context.includes(word);
    });
    if (matches) (parentMatch ? related : name === search || alias === search ? exact : direct).push(code);
  }
  return exact.length || direct.length ? exact.concat(direct) : related;
}
