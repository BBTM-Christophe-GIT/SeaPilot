import { fleetCatalogName } from '../fleet/fleetDisplay';
import type { LsaCatalog } from './lsaModel';
import { cabinets, type PlanEntry } from './lsaCabinets';
import type { ShipFocus, ShipHit } from '../workPermits/vesselPlans';
import landemer from '../workPermits/models/landemerSafety.json';
import { rozelExtinguishers } from '../workPermits/models/rozelSafety';

type Scope = 'equipment' | 'room' | 'group';
export interface LsaLocation {
  original?: ShipFocus;
  scope: Scope;
  targets: ShipFocus[];
  note: string;
  extinguisherSlots?: number[];
}

const part = (deck: string, name: string): ShipFocus => ({ deck, part: name });
const area = (deck: string, zone: string, x: number, z: number): ShipFocus => ({ deck, zone, x, z });
const single = (target: ShipFocus, note = ''): LsaLocation => ({
  scope: 'zone' in target ? 'room' : 'equipment', targets: [target], note,
});
const group = (targets: ShipFocus[], note = ''): LsaLocation => ({ scope: 'group', targets, note });
const fold = (value: string | null | undefined) => (value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/₂/g, '2').replace(/[^a-z0-9]+/g, ' ').trim();

export const focusName = (focus: ShipFocus) => 'part' in focus ? focus.part : focus.zone;
export function sameLsaFocus(a: ShipFocus, b: ShipFocus) {
  if (a.deck !== b.deck || focusName(a) !== focusName(b)) return false;
  if ('height' in a || 'height' in b) return 'height' in a && 'height' in b
    && a.x === b.x && a.y === b.y && a.height === b.height;
  return true;
}

// A floor or a wall can carry several unrelated markers. Resolve the closest
// manual point on the selected surface, then fall back to a named plan object.
export function findLsaTarget(locations: Map<number, LsaLocation>, hit: ShipHit, current?: { id: number; index: number }) {
  let automatic: typeof current, nearest: typeof current;
  let best = .35;
  for (const [id, location] of locations) {
    location.targets.forEach((target, index) => {
      if (hit.key !== '3d-' + target.deck || hit.name !== focusName(target)) return;
      const selected = id === current?.id && index === current.index;
      if ('height' in target) {
        const distance = Math.hypot((target.x - hit.point.x) * 45, (target.y - hit.point.y) * 20, target.height - hit.height);
        if (distance < best || (selected && distance === best)) {
          nearest = { id, index }; best = distance;
        }
      } else if (selected || ('part' in target && !automatic)) automatic = { id, index };
    });
  }
  return nearest ?? automatic;
}

// Only explicit room indications are used. An assignee, an inventory number or
// a sequence of serial numbers never determines a side or an individual slot.
function gouryStorage(kind: string, note: string) {
  const [, description, place] = note.match(/^(.+) (passerelle|cabine capitaine|cabine tribord|cabine babord|carre)$/) ?? [];
  if (!description) return;
  switch (kind) {
    case 'brassiere solas':
      if (!/^(?:gilet (?:(?:avec|sans) )?lampe|brassiere)$/.test(description)) return;
      break;
    case 'combinaison d immersion':
      if (!/^combinaison(?: d essais| (?:de )?survie)?$/.test(description)) return;
      break;
    case 'lampe flash':
      if (!/^(?:lampe flash (?:gilet|combinaison survie)|brassiere|combinaison (?:de )?survie)$/.test(description)) return;
      break;
    default: return;
  }
  switch (place) {
    case 'passerelle':
      if (kind === 'lampe flash') return single(area('wh', 'Timonerie', 19.8, -1.35));
      return single(part('wh', kind === 'brassiere solas' ? 'Gilet de sauvetage (timonerie)' : 'Combinaison d’immersion (timonerie)'));
    // Centroids of the rooms on 568-10-06 B, in the main-deck frame of goury.js.
    case 'cabine capitaine': return single(area('main', 'Cabine du capitaine', 22.42, -0.56));
    case 'cabine tribord': return single(area('main', 'Cabine tribord', 22.42, 2.58));
    case 'cabine babord': return single(area('main', 'Zone des cabines bâbord', 19.36, -2.96), 'Cabine précise à confirmer.');
    case 'carre': return single(area('main', 'Carré', 17.87, 2.45));
  }
}

function landemerExtinguisher(model: string, note: string) {
  const size = model.replace(/ /g, '');
  const kind = new Map([
    ['2kgco2', 'c2'], ['co22kg', 'c2'], ['5kgco2', 'c5'], ['co25kg', 'c5'],
    ['poudre6kg', 'p6'], ['poudre9kg', 'p9'], ['mousse6litre', 'f6'], ['mousse6l', 'f6'],
  ]).get(size);
  const room = new Map([
    ['extincteur passerelle', 'timonerie'], ['extincteur machine', 'salle des machines'],
    ['extincteur cuisine', 'cuisine'], ['extincteur cabine avant', 'cabines'],
  ]).get(note);
  if (!room || !kind) return;
  const match = landemer.filter(entry => entry.kind === kind && entry.name.endsWith('(' + room + ')'));
  if (match.length === 1) return single(part(match[0].deck, match[0].name));
  const caution = 'Le plan ne confirme pas de fixation de ce type dans ce local. Vérifier à bord.';
  if (kind === 'p6' && room === 'cuisine') return single(area('below', 'Zone cuisine', 11.46, 0.72), caution);
  if (kind === 'p6' && room === 'salle des machines') return single(area('below', 'Zone machine', 6.9, 0), caution);
}

const rozelRafts = [part('top', 'Radeau six personnes arrière'), part('top', 'Radeau six personnes tribord')];
const landemerRafts = [part('top', 'Radeau de sauvetage bâbord'), part('top', 'Radeau de sauvetage tribord')];
const gouryRafts = ['bâbord', 'tribord'].map(side => part('wh', 'Radeau de sauvetage 6 pers. ' + side));
const pyrotechnicsNote = 'Le manuel mentionne les radeaux et le plan indique un coffre en passerelle. Répartition à confirmer.';
export const lsaPlans = new Map([
  ['GOURY', '568-10-06 B'], ['LANDEMER', '6105-570-00-001 B'],
  ['LE ROZEL', '6103-1600 F'], ['SUROIT', '518503-570-001 B'],
  ['ILE DE FRANCE', '105 A'],
  ['KROKDUR', 'KDR · 01/07/2023'], ['HIRONDELLE DE LA MANCHE', 'Brochure BBTM · 2026'],
  ['HOLENN EUSA', 'Brochure BBTM · 2023'],
  ['BBTM TENDER 1', 'Fiche et photographie de flotte BBTM'],
]);

function matchLocation(vessel: string, kind: string, note: string, model: string): LsaLocation | undefined {
  // A plan alone cannot resolve an unrecognised inventory note. Accept only
  // documented descriptions or non-spatial battery and contents information.
  if (note && kind !== 'extincteurs') {
    if (vessel === 'GOURY' && ['brassiere solas', 'combinaison d immersion', 'lampe flash'].includes(kind)) {
      return gouryStorage(kind, note);
    }
    const battery = kind === 'epirb' && /^(?:(?:cat1 class 2 )?batt(?:erie)?(?: exp)? \d{1,2} \d{2,4}|date de validite de la pile)$/.test(note);
    const kit = kind === 'equipement pompier' && note === 'equipement de pompier complet casque gant veste pantalon bottes cagoule ligne de vie';
    if (!battery && !kit) return;
  }
  switch (vessel) {
    case 'GOURY':
      switch (kind) {
        case 'epirb': return single(part('wh', 'Balise de détresse EPIRB (toit, tribord)'));
        case 'sart': return single(part('wh', 'Transpondeur radar (SART)'));
        case 'batterie vhf gmdss': return group([part('wh', 'Radio VHF portative (engin de sauvetage)')], 'Batteries au poste des radios.');
        case 'fusee a parachute': return group([part('wh', 'Fusées parachutes ×12')]);
        case 'fusee du lance amarre': return group([part('wh', 'Lance-amarre (4 fusées, 4 lignes)')]);
        case 'feu a main':
        case 'fumigene flottant': return group([part('wh', 'Fusées à main ×6 et fumigènes ×2'), ...gouryRafts], pyrotechnicsNote);
        case 'feu a retournement': return group(['bâbord', 'tribord'].map(side => part('shelter', 'Bouée de sauvetage avec lampe (pont supérieur ' + side + ')')));
      }
      break;
    case 'LANDEMER':
      switch (kind) {
        case 'extincteurs': return landemerExtinguisher(model, note);
        case 'epirb': return single(part('top', 'EPIRB (support arrière du toit)'));
        case 'sart': return single(part('main', 'Balise de détresse SART'));
        case 'feu a retournement': return single(part('main', 'Bouée avec lampe à éclat (tribord)'));
        case 'batterie vhf gmdss': return group([part('main', 'Radios VHF portatives ×2')]);
        case 'fumigene flottant': return group([part('main', 'Fumigènes flottants ×2'), ...landemerRafts], pyrotechnicsNote);
        case 'fusee a parachute': return group([part('main', 'Fusées de détresse ×3 (boîte étanche)')], 'Seul le rangement de la passerelle est documenté.');
        case 'feu a main': return group(landemerRafts, 'Rangements des radeaux selon le manuel, p. 23.');
        case 'combinaison d immersion': return group([part('main', 'Casier combinaisons étanches ×6')], 'Capacité du plan à recouper avec le registre.');
        case 'brassiere solas avec flashlight': return group([part('main', 'Casier gilets de sauvetage ×10'),
          part('below', 'Gilet de sauvetage (cabine bâbord)'), part('below', 'Gilet de sauvetage (cabine tribord)'),
          part('below', 'Gilets de sauvetage ×2 (cabine avant)')]);
      }
      break;
    case 'SUROIT':
      switch (kind) {
        case 'epirb': return single(part('bridge', 'Balise de détresse EPIRB'));
        case 'hru epirb ocean signal hr1e': return group([part('bridge', 'Balise de détresse EPIRB')], 'Support de la balise associée.');
        case 'sart': return single(part('bridge', 'Transpondeur radar de détresse (SART)'));
        case 'fusee a parachute': return group([part('bridge', 'Fusées parachutes ×6 (timonerie)')]);
        case 'generateur de fumee albatros': return group(['bâbord', 'tribord'].map(side => part('main', 'Radeau de sauvetage 6 personnes (' + side + ')')), 'Radeaux indiqués dans le manuel. Pont à confirmer.');
        case 'life jacket mousse solas lampe': return group([part('main', 'Gilets de sauvetage ×4'), part('bridge', 'Gilets de sauvetage ×2 (timonerie)')], 'Le plan situe six brassières. Répartition à confirmer.');
      }
      break;
    case 'LE ROZEL':
      switch (kind) {
        case 'extincteurs':
          if (note === 'ensemble de l extinction portatif') return {
            ...group(rozelExtinguishers.map(e => part(e.deck, e.name)), 'Fiche collective pour les appareils portatifs.'),
            extinguisherSlots: rozelExtinguishers.map((_, index) => index),
          };
          break;
        case 'extinction fixe': return single(area('below', 'Compartiment CO₂ fixe', 10.04, 1.98));
        case 'epirb': return single(area('main', 'Accès arrière de la superstructure', 9.5, 0.45), 'Renvoi commun du plan. Support extérieur à confirmer.');
        case 'sart': return single(part('bridge', 'Transpondeur SART (timonerie)'));
        case 'fusee a parachute': return group([part('bridge', 'Boîte de fusées de détresse (timonerie)')]);
        case 'batterie vhf gmdss': return group([part('bridge', 'Radios VHF portatives (timonerie)')]);
        case 'equipement pompier': return single(area('below', 'Casiers bâbord', 14.43, -1.62));
        case 'radeau de survie': return group(rozelRafts);
        case 'fumigene flottant': return group(rozelRafts, 'Rangements des radeaux selon le manuel.');
        case 'largueur hydrostatique': return group(rozelRafts, 'Affectation à un radeau à contrôler.');
        case 'brassiere solas': return group([area('below', 'Casiers bâbord', 14.43, -1.62)], 'Le plan situe six brassières.');
        case 'combinaison d immersion': return group([area('below', 'Casiers bâbord', 14.43, -1.62), area('below', 'Casiers tribord', 14.43, 1.62)]);
      }
  }
}

export function matchesLsaVessel(vessel: { id: number; name: string }, item: PlanEntry) {
  return item.vessel_id === vessel.id && fleetCatalogName(item.vessel_name || '') === fleetCatalogName(vessel.name);
}

export function lsaLocations(vessel: { id: number; name: string }, items: PlanEntry[], catalog: LsaCatalog) {
  const result = new Map<number, LsaLocation>();
  const name = fleetCatalogName(vessel.name);
  if (!lsaPlans.has(name)) return result;
  const designations = new Map(catalog.designations.map(d => [d.id, d.name]));
  const unique = new Map<string, number[]>();
  for (const item of items) {
    if (!matchesLsaVessel(vessel, item)) continue;
    const label = item.designation_id === null ? (item.document_title || item.title).replace(/\s+-\s+\d+$/, '') : designations.get(item.designation_id);
    const location = item.cabinet && name === 'LANDEMER'
      ? single(part(item.cabinet, cabinets[item.cabinet].part), 'Coffret du plan G2, hors inventaire des certificats LSA.')
      : matchLocation(name, fold(label), fold(item.notes), fold(item.model));
    if (!location) continue;
    result.set(item.id, location);
    if (location.scope === 'equipment' || location.extinguisherSlots) {
      const key = focusName(location.targets[0]);
      unique.set(key, [...(unique.get(key) ?? []), item.id]);
    }
  }
  for (const ids of unique.values()) {
    if (ids.length > 1) for (const id of ids) result.delete(id);
  }
  // Apply explicit decisions after identifying ambiguous auto-matches. Moving
  // one duplicate must never assign the remaining duplicate to its old spot.
  for (const item of items) {
    if (!item.plan_positions || !matchesLsaVessel(vessel, item)) continue;
    const positions = item.plan_positions;
    const location = result.get(item.id);
    if (positions.item) {
      result.set(item.id, { ...single(positions.item), original: location?.scope === 'equipment' ? location.targets[0] : undefined });
    } else if (location?.extinguisherSlots) {
      location.targets = location.targets.map((target, index) => positions['ext-' + index] ?? target);
    } else if (name === 'LE ROZEL') {
      // Editing notes can suspend the automatic match. Keep explicit positions
      // removable by their original slot, without inferring other apparatus.
      const slots = rozelExtinguishers.flatMap((_, i) => positions['ext-' + i] ? [i] : []);
      if (slots.length) result.set(item.id, {
        ...group(slots.map(i => positions['ext-' + i]), 'La fiche collective a changé. Vérifiez les positions enregistrées.'),
        extinguisherSlots: slots,
      });
    }
  }
  return result;
}
