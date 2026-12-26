import { expect, it } from 'vitest';
import { shipTestScene } from '../../../workPermits/models/shipTestScene';
import { vesselTankCatalog } from '../../../workPermits/models/vesselTankCatalog';
import { locateShipFocus } from '../../../workPermits/shipScene';
import { shipLoader, shipPosition } from '../../../workPermits/vesselPlans';
import { buildOnboardObjects } from '../onboardObjects';
import { visibleLayers } from '../vesselActivity';
import { tankPart } from './tankLocations';

type Case = [key: string, name: string, capacity: number | null, plate: string, section?: string];
const paired = (port: string, starboard: string, left: number, right = left): Case[] => [
  ['main-1', 'Cuve Bâbord', left, port], ['main-2', 'Cuve Tribord', right, starboard],
];
const fleet: [string, Case[]][] = [
  ['GOURY', [
    ['main-1', 'Caisse 1 - 25-P', 13280, '25-P'], ['main-2', 'Caisse 2 - 20-S', 16790, '20-S'],
    ['main-3', 'Tank 30P', 11980, '30-P'], ['main-4', 'Tank 30S', 11980, '30-S'],
    ['main-5', 'Tank 40P', 13040, '40-P'], ['main-6', 'Tank 40S', 13040, '40-S'],
    ['main-7', 'Tank 60P', 11750, '60-P'], ['main-8', 'Tank 60S', 11750, '60-S'],
    ['main-9', 'Cuve 9', 6210, '70-P'], ['main-10', 'Cuve 10', 6210, '70-S'],
    ['day', 'Caisse journalière 80-P', 2380, '80-P'],
  ]],
  ['LANDEMER', paired('Fuel Oil Prt', 'Fuel Oil Stb', 12357)],
  ['LE ROZEL', paired('MDO-P', 'MDO-S', 8377, 8192)],
  ['HIRONDELLE DE LA MANCHE', paired('GO bâbord', 'GO tribord', 800)],
  ['HOLENN EUSA', [['main-1', 'Cuve', null, 'C5–6']]],
  ['L’ÎLE DE FRANCE', [
    ['main-1', 'GO1 - Avant tribord', 3600, 'GO1'], ['main-2', 'GO2 - Avant bâbord', 3580, 'GO2'],
    ['main-3', 'GO3 - Arrière tribord', 1843, 'GO3'], ['main-4', 'GO4 - Arrière bâbord', 1843, 'GO4'],
  ]],
  ['SUROÎT', [
    ['main-1', 'Cuve principale - Tank 4', 7546, '4'], ['main-2', 'Cuve secondaire - Tank 3', 18865, '3'],
    ['capacity-test', 'Sludges - Tank 2', 27740, '2', 'Sludges - Eau huileuse'],
  ]],
];

it.each(fleet)('%s · relie chaque cuve à une plaque distincte et sélectionnable sur sa coupe', async (name, tanks) => {
  const model = await shipLoader(name)!();
  const vessel = { name, id: 1, crew: [], lengthOverall: null };
  const layers = visibleLayers({ roles: ['admin'], personId: null });
  const scene = shipTestScene({ ...model, buildShip: () => buildOnboardObjects(model, vessel, layers).ship });
  const parts = new Set<string>();
  for (const [key, tankName, capacityLiters, code, sectionName] of tanks) {
    const focus = tankPart(name, { key, name: tankName, capacityLiters, sectionName })!;
    const plate = vesselTankCatalog(name)!.entries.find(entry => entry.code === code)!;
    expect(focus).toEqual({ deck: plate.deck, part: plate.part });
    const hit = locateShipFocus(scene.meshes, model.levels, focus)!;
    const deck = model.levels.find(level => level.key === focus.deck)!;
    const { x, z } = shipPosition(hit.point, deck, hit.height);
    expect(scene.fromAbove(x, z, deck.key)).toMatchObject({ name: focus.part, deck: focus.deck });
    parts.add(focus.part);
  }
  expect(parts.size).toBe(tanks.length);
});

it('ne devine pas le bord ou la position si le registre et le plan ne permettent pas une liaison fiable', () => {
  const tank = { key: 'main-1', name: 'Cuve', capacityLiters: null };
  expect(tankPart('BBTM TENDER 1', tank)).toBeUndefined();
  expect(tankPart('KROKDUR', tank)).toBeUndefined();
  expect(tankPart('LANDEMER', { ...tank, capacityLiters: 12357 })).toBeUndefined();
  expect(tankPart('LE ROZEL', { ...tank, name: 'Cuve Bâbord', capacityLiters: 8192 })).toBeUndefined();
  expect(tankPart('GOURY', { key: 'main-5', name: 'Tank 40S', capacityLiters: 13040 })).toBeUndefined();
  expect(tankPart('GOURY', { key: 'capacity-test', name: 'Tank 40S', capacityLiters: 13040 })).toBeUndefined();
  expect(tankPart('SUROIT', { key: 'capacity-test', name: 'Sludges - Tank 2', capacityLiters: 27740 })).toBeUndefined();
});
