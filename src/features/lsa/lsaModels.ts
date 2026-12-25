import type { LsaItem } from './lsaModel';

// Dimensions graphiques indicatives. Une référence de matériel ne fournit pas son emplacement.
export const lsaModels = {
  co2Small: 'Extincteur CO₂ · 2 kg', co2: 'Extincteur CO₂ · 5 kg',
  powder: 'Extincteur à poudre · 6 kg', largePowder: 'Extincteur à poudre · 9 kg',
  foam: 'Extincteur à mousse · 6 l', largeFoam: 'Extincteur à mousse · 9 l',
  fixed: 'Extinction fixe · 2 bouteilles', breathing: 'Appareil respiratoire isolant',
  fireSuit: 'Équipement de pompier', escape: 'Appareil respiratoire d’évacuation · EEBD',
  epirb: 'Balise de détresse · EPIRB', sart: 'Transpondeur · SART', battery: 'Batterie de VHF',
  epirbRelease: 'Largueur de balise · HRU HR1E', release: 'Largueur hydrostatique de radeau',
  raft: 'Radeau en conteneur', buoy: 'Bouée couronne', light: 'Feu à retournement',
  jacket: 'Brassière SOLAS', litJacket: 'Brassière SOLAS avec lampe', vest: 'VFI gonflable · 150 N',
  vest250: 'VFI gonflable · 250 N', vest275: 'VFI gonflable · 275 N', vest300: 'VFI gonflable · 300 N',
  suit: 'Combinaison d’immersion', flash: 'Lampe flash', strobe: 'Lampe à éclat',
  blanket: 'Couverture de survie', thermal: 'Sac de protection thermique',
  rocket: 'Fusée à parachute', flare: 'Feu à main', smoke: 'Fumigène flottant',
  thrower: 'Lance-amarre', lineRocket: 'Fusée de lance-amarre', book: 'Bloc Marine',
  portable: 'Extincteur portatif · type à préciser',
  fireCabinet: 'Coffret incendie · manche, lance et clé tricoise',
  unknown: 'Matériel à identifier',
} as const;
export type LsaModel = keyof typeof lsaModels;
export const modelKeys = (Object.keys(lsaModels) as LsaModel[]).filter(key => key !== 'unknown');

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/₂/g, '2').replace(/[^a-z0-9]+/g, ' ').trim();

export function extinguisherModel(type: string): LsaModel {
  const size = fold(type).replace(/ /g, '');
  if (/^(co22kg|2kgco2)$/.test(size)) return 'co2Small';
  if (/^(co25kg|5kgco2)$/.test(size)) return 'co2';
  if (size === 'poudre6kg') return 'powder';
  if (size === 'poudre9kg') return 'largePowder';
  if (/^mousse6l(itres?)?$/.test(size)) return 'foam';
  if (/^mousse9l(itres?)?$/.test(size)) return 'largeFoam';
  return 'portable';
}

export function lsaModelFor(item: Pick<LsaItem, 'title' | 'document_title' | 'model' | 'notes'>, designation?: string): LsaModel {
  const label = fold(designation || item.document_title || item.title).replace(/ \d+$/, '');
  if (/^extincteurs?\b/.test(label)) return extinguisherModel(item.model || '');
  if (/^extinction fixe/.test(label)) return 'fixed';
  if (/^(coffret (a |d )?incendie|manche (a |d )?incendie avec lance)\b/.test(label)) return 'fireCabinet';
  if (/^hru epirb/.test(label)) return 'epirbRelease';
  if (/^(largueur hydrostatique|hru)/.test(label)) return 'release';
  if (/^epirb\b/.test(label)) return 'epirb';
  if (/^sart\b/.test(label)) return 'sart';
  if (/^batterie vhf/.test(label)) return 'battery';
  if (/^vfi\b/.test(label)) {
    const n = label.match(/\b(150|250|275|300) ?n\b/)?.[1];
    return n === '150' ? 'vest' : n === '250' ? 'vest250' : n === '275' ? 'vest275' : n === '300' ? 'vest300' : 'unknown';
  }
  if (/^(brassiere|life jacket|gilet de sauvetage)/.test(label)) {
    const note = fold(item.notes || '');
    return /lampe|flash/.test(label) || /^(gilet|brassiere) (avec )?lampe\b/.test(note) ? 'litJacket' : 'jacket';
  }
  if (/^combinaison (d )?immersion/.test(label)) return 'suit';
  if (/^lampe flash/.test(label)) return 'flash';
  if (/^lampe a eclat/.test(label)) return 'strobe';
  if (/^feu a retournement/.test(label)) return 'light';
  if (/^bouee\b/.test(label)) return 'buoy';
  if (/^radeau\b/.test(label)) return 'raft';
  if (/^fusee (du |de )?lance amarre/.test(label)) return 'lineRocket';
  if (/^lance amarre/.test(label)) return 'thrower';
  if (/^fusee a parachute/.test(label)) return 'rocket';
  if (/^feu a main/.test(label)) return 'flare';
  if (/^(fumigene|generateur de fumee)/.test(label)) return 'smoke';
  if (/^equipement (de )?pompier/.test(label)) return 'fireSuit';
  if (/^sac de protection thermique/.test(label)) return 'thermal';
  if (/^couverture de survie/.test(label)) return 'blanket';
  if (/^ari\b/.test(label)) return 'breathing';
  if (/^eebd\b/.test(label)) return 'escape';
  if (/^bloc marine/.test(label)) return 'book';
  return 'unknown';
}
