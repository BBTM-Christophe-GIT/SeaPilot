import { describe, expect, it } from 'vitest';
import { shipLoader } from '../workPermits/vesselPlans';
import { locateShipFocus } from '../workPermits/shipScene';
import { shipTestScene } from '../workPermits/models/shipTestScene';
import { lsaLocations } from './lsaLocations';
import type { LsaItem } from './lsaModel';

const catalog = { types: [], designations: [] };
type Entry = string | [label: string, note: string, model?: string];
function fixture(name: string, entries: Entry[]) {
  return entries.map((entry, id) => {
    const [title, notes, model] = typeof entry === 'string' ? [entry] : entry;
    return { id, title, notes, model, vessel_id: 1, vessel_name: name, designation_id: null } as LsaItem;
  });
}
function map(name: string, entries: Entry[]) {
  return lsaLocations({ name, id: 1 }, fixture(name, entries), catalog);
}

const examples: Record<string, Entry[]> = {
  GOURY: ['EPIRB', 'SART', 'Batterie VHF GMDSS', 'Fusée à parachute', 'Fusée du lance amarre', 'Fumigène flottant', 'Feu à retournement',
    ['Brassière SOLAS', 'Gilet + lampe (passerelle)'], ['Combinaison d’immersion', 'Combinaison d’essais passerelle'],
    ['Brassière SOLAS', 'Gilet sans lampe (carré)'], ['Lampe flash', 'Brassière cabine capitaine']],
  SUROIT: ['EPIRB', 'SART', 'Fusée à parachute', 'Life Jacket Mousse SOLAS + Lampe - 09', 'Générateur de Fumée Albatros - 05'],
  LANDEMER: ['EPIRB', 'SART', 'Brassiere SOLAS avec flashlight', 'Combinaison d’immersion', 'Feu à main',
    'Fumigène flottant', 'Feu à retournement', 'Fusée à parachute', 'Batterie VHF GMDSS',
    ['Extincteurs', 'Extincteur passerelle', '2kg CO2'], ['Extincteurs', 'Extincteur passerelle', 'Poudre 6 kg'],
    ['Extincteurs', 'Extincteur machine', 'CO₂ 5 kg'], ['Extincteurs', 'Extincteur machine', 'Poudre 9 kg'],
    ['Extincteurs', 'Extincteur cabine avant', 'Mousse 6Litre'], ['Extincteurs', 'Extincteur cuisine', 'CO2 2kg']],
  'LE ROZEL': ['EPIRB', 'SART', 'Fusée à parachute', 'Batterie VHF GMDSS', 'Radeau de survie', 'Extinction fixe',
    'Équipement pompier', 'Combinaison d’immersion', ['Extincteurs', "Ensemble de l'extinction portatif"]],
};

describe('Correspondances LSA documentées', () => {
  it.each(Object.keys(examples))('retrouve tous les repères de %s sur les volumes réels', async name => {
    const model = await shipLoader(name)!();
    const scene = shipTestScene(model);
    const locations = map(name, examples[name]);
    expect(locations.size).toBe(examples[name].length);
    for (const { targets } of locations.values()) for (const target of targets) {
      const hit = locateShipFocus(scene.meshes, model.levels, target);
      expect.soft(hit, JSON.stringify(target)).toMatchObject({ key: '3d-' + target.deck });
      if (hit) {
        expect(hit.point.x).toBeGreaterThan(0);
        expect(hit.point.x).toBeLessThan(1);
        expect(hit.point.y).toBeGreaterThan(0);
        expect(hit.point.y).toBeLessThan(1);
      }
    }
    if (name === 'LE ROZEL') {
      expect([...locations.values()].at(-1)?.targets).toHaveLength(7);
      for (const [x, z, part] of [[10.79, 0.94, 'SART'], [12.73, -1.12, 'fusées'], [14.1, -0.85, 'VHF']] as const) {
        expect(scene.fromAbove(x, z, 'bridge').name).toContain(part);
      }
    }
  });
  it('ne déduit ni une position de série, ni une affectation en cas de doublon ou de note contradictoire', () => {
    const locations = map('GOURY', ['EPIRB - 01', 'EPIRB - 02', 'VFI - 150N',
      ['Brassière SOLAS', 'Anciennement en passerelle, déplacée'], ['Lampe flash', 'Cabine inconnue']]);
    expect(locations.size).toBe(0);
    const rafts = map('LE ROZEL', ['Radeau de survie - 09', 'Radeau de survie - 02']);
    expect(rafts.get(0)?.scope).toBe('group');
    expect(rafts.get(0)?.targets).toHaveLength(2);
    expect(rafts.get(0)).toEqual(rafts.get(1));
  });
  it('écarte les indications contradictoires, y compris pour un appareil unique au plan', () => {
    expect(map('GOURY', [
      ['Combinaison d’immersion', 'Gilet + lampe (passerelle)'],
      ['Brassière SOLAS', 'Combinaison cabine tribord'],
      ['Lampe flash', 'Gilet sans lampe (carré)'],
      ['EPIRB', 'Déplacée à terre'], ['SART', 'En atelier'], ['Feu à main', 'Débarqué'],
    ]).size).toBe(0);
    expect(map('LANDEMER', [['EPIRB', 'Batterie Exp : 06/2030']]).get(0)?.scope).toBe('equipment');
    expect(map('LE ROZEL', [['EPIRB', 'Batterie Exp : 06/2030, en atelier']]).size).toBe(0);
  });
  it('ne déplace pas les extincteurs du plan pour satisfaire deux fiches divergentes', () => {
    const markers = map('LANDEMER', [['Extincteurs', 'Extincteur machine', 'Poudre 6kg'], ['Extincteurs', 'Extincteur cuisine', 'Poudre 6kg']]);
    expect([...markers.values()].map(item => item.scope)).toEqual(['room', 'room']);
    expect([...markers.values()].every(item => item.note.includes('Vérifier à bord'))).toBe(true);
  });
  it('refuse un navire différent, un catalogue incomplet ou une maquette non documentée', () => {
    const items = fixture('GOURY', ['EPIRB']);
    expect(lsaLocations({ name: 'GOURY', id: 3 }, items, catalog).size).toBe(0);
    expect(lsaLocations({ name: 'SUROIT', id: 1 }, items, catalog).size).toBe(0);
    expect(lsaLocations({ name: 'GOURY', id: 1 }, [{ ...items[0], designation_id: 3 }], catalog).size).toBe(0);
    expect(map('ÎLE DE FRANCE', ['EPIRB']).size).toBe(0);
  });
});
