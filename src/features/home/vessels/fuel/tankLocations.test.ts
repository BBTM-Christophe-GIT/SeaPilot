import { Mesh, MeshBasicMaterial, PlaneGeometry, Raycaster, Vector3 } from 'three';
import { expect, it, vi } from 'vitest';
import { createTankLevelLayer } from '../../../workPermits/models/shipTankLevels';
import { shipTestScene } from '../../../workPermits/models/shipTestScene';
import { vesselTankCatalog } from '../../../workPermits/models/vesselTankCatalog';
import { locateShipFocus } from '../../../workPermits/shipScene';
import { shipLoader, shipPosition } from '../../../workPermits/vesselPlans';
import { buildOnboardObjects } from '../onboardObjects';
import { visibleLayers } from '../vesselActivity';
import { buildTankLevels, tankPart } from './tankLocations';

type Case = [key: string, name: string, capacity: number | null, plate: string, section?: string];
const paired = (port: string, starboard: string, left: number, right = left): Case[] => [
  ['main-1', 'Cuve Bâbord', left, port], ['main-2', 'Cuve Tribord', right, starboard],
];
const freshWater = (name: string, capacity: number, plate: string, id: number): Case =>
  ['capacity-00000000-0000-4000-8000-' + String(id).padStart(12, '0'), name, capacity, plate, 'Eau douce'];
const fleet: [string, Case[]][] = [
  ['GOURY', [
    ['main-1', 'Caisse 1 - 25-P', 13280, '25-P'], ['main-2', 'Caisse 2 - 20-S', 16790, '20-S'],
    ['main-3', 'Tank 30P', 11980, '30-P'], ['main-4', 'Tank 30S', 11980, '30-S'],
    ['main-5', 'Tank 40P', 13040, '40-P'], ['main-6', 'Tank 40S', 13040, '40-S'],
    ['main-7', 'Tank 60P', 11750, '60-P'], ['main-8', 'Tank 60S', 11750, '60-S'],
    ['main-9', 'Cuve 9', 6210, '70-P'], ['main-10', 'Cuve 10', 6210, '70-S'],
    ['day', 'Caisse journalière 80-P', 2380, '80-P'],
    freshWater('Eau douce machine 50-P', 8090, '50-P', 1),
    freshWater('Eau douce machine 50-S', 7920, '50-S', 2),
    freshWater('Eau douce du pic avant 10-C', 10150, '10-C', 3),
  ]],
  ['LANDEMER', [...paired('Fuel Oil Prt', 'Fuel Oil Stb', 12357), freshWater('Eau douce', 2425, 'Fresh Water', 4)]],
  ['LE ROZEL', [...paired('MDO-P', 'MDO-S', 8377, 8192), freshWater('Eau douce avant FW', 4431, 'FW', 5)]],
  ['HIRONDELLE DE LA MANCHE', paired('GO bâbord', 'GO tribord', 800)],
  ['HOLENN EUSA', [['main-1', 'Cuve', null, 'C5–6']]],
  ['L’ÎLE DE FRANCE', [
    ['main-1', 'GO1 - Avant tribord', 3600, 'GO1'], ['main-2', 'GO2 - Avant bâbord', 3580, 'GO2'],
    ['main-3', 'GO3 - Arrière tribord', 1843, 'GO3'], ['main-4', 'GO4 - Arrière bâbord', 1843, 'GO4'],
    freshWater('Caisse à eau douce arrière tribord ED5', 1000, 'ED5', 6),
    freshWater('Caisse à eau douce arrière bâbord ED6', 1000, 'ED6', 7),
  ]],
  ['SUROÎT', [
    ['main-1', 'Cuve principale - Tank 4', 7546, '4'], ['main-2', 'Cuve secondaire - Tank 3', 18865, '3'],
    ['capacity-test', 'Sludges - Tank 2', 27740, '2', 'Sludges - Eau huileuse'],
    freshWater('Tank 6', 14782, '6', 8),
  ]],
];

it.each(fleet)('%s · relie chaque cuve à une plaque distincte et sélectionnable sur sa coupe', async (name, tanks) => {
  const model = await shipLoader(name)!();
  const vessel = { name, id: 1, crew: [], lengthOverall: null };
  const layers = visibleLayers({ roles: ['admin'], personId: null });
  const scene = shipTestScene({ ...model, buildShip: () => buildOnboardObjects(model, vessel, layers).ship });
  const parts = new Set<string>();
  const apply = createTankLevelLayer(scene.meshes);
  const rows = tanks.map(([key, name, capacityLiters,, sectionName]) =>
    ({ key, name, capacityLiters, sectionName, liters: capacityLiters === null ? 40 : capacityLiters / 2 }));
  const before = buildTankLevels(name, rows.filter(row => row.sectionName !== 'Eau douce'));
  const added = buildTankLevels(name, rows.map(row => row.sectionName === 'Eau douce' ? { ...row, liters: null } : row));
  expect(added).toEqual(before);
  expect(added.filter(level => level.fluid === 'water').every(level => level.fraction === null && level.liters === null)).toBe(true);
  const levels = buildTankLevels(name, rows);
  for (const [key, tankName, capacityLiters, code, sectionName] of tanks) {
    const focus = tankPart(name, { key, name: tankName, capacityLiters, sectionName })!;
    const plate = vesselTankCatalog(name)!.entries.find(entry => entry.code === code)!;
    expect(focus).toEqual({ deck: plate.deck, part: plate.part });
    const hit = locateShipFocus(scene.meshes, model.levels, focus)!;
    const deck = model.levels.find(level => level.key === focus.deck)!;
    const { x, z } = shipPosition(hit.point, deck, hit.height);
    expect(scene.fromAbove(x, z, deck.key), code).toMatchObject({ name: focus.part, deck: focus.deck });
    apply(levels, deck.key);
    for (const mesh of scene.meshes) if (mesh.userData.part?.cat === 'Capacités') mesh.updateMatrixWorld();
    const picked = scene.fromAbove(x, z, deck.key);
    expect(picked, code).toMatchObject({ name: focus.part, deck: focus.deck });
    expect(rows.filter(row => tankPart(name, row)?.part === picked.name).map(row => row.key)).toEqual([key]);
    const body = scene.meshes.find(mesh => mesh.userData.part?.name === focus.part && !(mesh.geometry instanceof PlaneGeometry));
    if (sectionName === 'Eau douce') {
      expect(body, code).toBeDefined();
      expect(levels.find(level => level.part === focus.part)).toMatchObject({ fluid: 'water', fraction: .5, code: plate.plate ?? code });
    }
    if (body) {
      const { geometry } = body.children[0] as Mesh;
      expect(Array.from(geometry.getAttribute('position').array).every(Number.isFinite)).toBe(true);
      expect(Array.from(geometry.getAttribute('normal').array).every(Number.isFinite)).toBe(true);
      body.geometry.computeBoundingBox();
      const { min, max } = body.geometry.boundingBox!;
      expect(geometry.boundingBox!.min.y).toBeCloseTo(min.y);
      expect(geometry.boundingBox!.max.y).toBeLessThanOrEqual(max.y + .00001);
      if (!body.geometry.userData.tankSections) expect(geometry.boundingBox!.max.y).toBeCloseTo((min.y + max.y) / 2);
    }
    parts.add(focus.part);
  }
  apply(undefined);
  expect(parts.size).toBe(tanks.length);
});

it('garde les mesures ED5 et ED6 sur le bon bord après réorganisation des cuves de même capacité', () => {
  const name = "L'ILE DE FRANCE";
  const right = { key: 'capacity-right', name: 'Caisse à eau douce arrière tribord ED5', sectionName: 'Eau douce', capacityLiters: 1000, liters: 724 };
  const left = { ...right, key: 'capacity-left', name: 'Caisse à eau douce arrière bâbord ED6', liters: 0 };
  const levels = buildTankLevels(name, [left, right]);
  expect(levels.find(level => level.code === 'ED5')).toMatchObject({ fluid: 'water', liters: 724, fraction: .724 });
  expect(levels.find(level => level.code === 'ED6')).toMatchObject({ fluid: 'water', liters: 0, fraction: 0 });
  expect(levels.find(level => level.code === 'EU')).toMatchObject({ fluid: 'other', liters: null });
  expect(tankPart(name, { ...left, name: 'Eau douce' })).toBeUndefined();
  expect(tankPart(name, { ...left, name: 'Caisse à eau douce arrière bâbord ED5' })).toBeUndefined();
  expect(tankPart(name, { ...right, name: 'Caisse à eau douce arrière tribord ED6' })).toBeUndefined();
});

it('reconnaît la plaque FW du LANDEMER et refuse une capacité non conforme ou inconnue', () => {
  const water = { key: 'capacity-water', name: 'FW', sectionName: 'Eau douce', capacityLiters: 2425 };
  expect(tankPart('LANDEMER', water)).toEqual(tankPart('LANDEMER', { ...water, name: 'Eau douce' }));
  expect(tankPart('LANDEMER', { ...water, capacityLiters: 4431 })).toBeUndefined();
  expect(tankPart('HIRONDELLE DE LA MANCHE', { ...water, name: 'Eau douce' })).toBeUndefined();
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

it('sépare les caisses d’eau, les eaux usées et les boues, sans déduire le niveau des volumes du plan', () => {
  const water = { key: 'capacity-water', name: 'Tank 6', sectionName: 'Eau douce', liters: 7391, capacityLiters: 14782 };
  const levels = buildTankLevels('SUROIT', [
    water,
    { key: 'capacity-sewage', name: 'Tank 10', sectionName: 'Sewage - Eaux usées', liters: 0, capacityLiters: 958 },
    { key: 'capacity-sludge', name: 'Sludges - Tank 2', sectionName: 'Sludges - Eau huileuse', liters: 6935, capacityLiters: 27740 },
  ]);
  expect(levels.find(tank => tank.code === '6')).toMatchObject({ fraction: .5, fluid: 'water' });
  expect(levels.find(tank => tank.code === '10')).toMatchObject({ fraction: 0, fluid: 'other' });
  expect(levels.find(tank => tank.code === '2')).toMatchObject({ fraction: .25, fluid: 'other' });
  expect(levels.find(tank => tank.code === '4')).toMatchObject({ fraction: null, liters: null, fluid: 'diesel' });
  const duplicate = buildTankLevels('SUROIT', [water, { ...water, key: 'capacity-other' }]);
  expect(duplicate.find(tank => tank.code === '6')).toMatchObject({ fraction: null, liters: null });
  const single = buildTankLevels('HOLENN EUSA', [{ key: 'main-1', name: 'Cuve', capacityLiters: null, liters: 40 }]);
  expect(single[0]).toMatchObject({ fraction: null, liters: 40 });
});

it('garde la couleur du fluide du plan pour les repères sans saisie ou sans section explicite', () => {
  const unknown = buildTankLevels('GOURY', []);
  expect(unknown.find(level => level.code === '50-P')).toMatchObject({ fluid: 'water', fraction: null });
  expect(unknown.find(level => level.code === '25-P')).toMatchObject({ fluid: 'diesel', fraction: null });
  expect(unknown.find(level => level.code === '28-P')).toMatchObject({ fluid: 'other', fraction: null });
  const generic = { key: 'capacity-test', sectionName: 'Autres', name: 'Caisse 50P', liters: 809, capacityLiters: 8090 };
  expect(buildTankLevels('GOURY', [generic]).find(level => level.code === '50-P')).toMatchObject({ fluid: 'water', fraction: .1 });
  expect(buildTankLevels('SUROIT', [{ ...generic, name: 'Tank 6', liters: 7391, capacityLiters: 14782 }])
    .find(level => level.code === '6')).toMatchObject({ fluid: 'water', fraction: .5 });
});

it.each([-1, 13281, Infinity, NaN])('ignore une valeur hors des limites de la caisse (%s L)', liters => {
  const levels = buildTankLevels('GOURY', [{ key: 'main-1', name: '25-P', capacityLiters: 13280, liters }]);
  expect(levels.find(level => level.code === '25-P')).toMatchObject({ liters: null, fraction: null });
});

it('retire la cale du GOURY pour sélectionner les quatre volumes remplis et la rétablit hors des soutes', async () => {
  const { meshes } = shipTestScene(await shipLoader('GOURY')!());
  const levels = buildTankLevels('GOURY', fleet[0][1].map(([key, name, capacityLiters]) =>
    ({ key, name, capacityLiters, liters: capacityLiters! / 2 })));
  const apply = createTankLevelLayer(meshes);
  // Away from each plaque, the first visible surface must be the tank itself.
  const bodyAt = (x: number, z: number) => new Raycaster(new Vector3(x, 3.5, z), new Vector3(0, -1, 0))
    .intersectObjects(meshes, false).find(hit => hit.object.visible)!.object;
  const cover = bodyAt(14, -1.1);
  expect(cover.userData.part.cat).toBe('Cale à poisson');
  apply(levels, 'below');
  for (const [x, code] of [[14, '40'], [18, '30']] as const) {
    for (const [z, side] of [[-1.1, '-P'], [1.1, '-S']] as const) {
      const tank = bodyAt(x, z);
      expect(tank.userData.part.name).toBe(levels.find(level => level.code === code + side)!.part);
      expect(tank.children).toHaveLength(1);
    }
  }
  apply(levels, 'main');
  expect(bodyAt(14, -1.1)).toBe(cover);
  apply(levels, 'below');
  apply(undefined);
  expect(bodyAt(14, -1.1)).toBe(cover);
});

it('remplit la carène de GOURY jusqu’au niveau saisi et restitue les matériaux et les plaques après usage', async () => {
  const { meshes } = shipTestScene(await shipLoader('GOURY')!());
  const fuel = { key: 'main-1', name: 'Caisse 1 - 25-P', capacityLiters: 13280, liters: 6640 };
  const water = { key: 'capacity-water', name: 'Eau douce machine 50-P', sectionName: 'Eau douce', liters: 2022.5, capacityLiters: 8090 };
  const levels = buildTankLevels('GOURY', [
    fuel, water, { ...water, key: 'capacity-right', name: 'Eau douce machine 50-S', capacityLiters: 7920, liters: 0 },
    { ...water, key: 'capacity-peak', name: 'Eau douce du pic avant 10-C', capacityLiters: 10150, liters: 10150 },
  ]);
  expect(levels).toHaveLength(18);
  const apply = createTankLevelLayer(meshes);
  const find = (code: string, plate = false) => meshes.find(mesh =>
    mesh.userData.part?.name === levels.find(level => level.code === code)!.part && (mesh.geometry instanceof PlaneGeometry) === plate)!;
  const body = find('25-P');
  const plate = find('25-P', true);
  const original = [body.material, plate.material];
  const scale = plate.scale.clone();
  const fillText = vi.fn();
  const context = { fillRect: vi.fn(), fillText };
  vi.stubGlobal('CanvasRenderingContext2D', class {});
  const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
  try {
    apply(levels, 'below');
    const texts = fillText.mock.calls.map(call => call[0].replace(/\s/g, ''));
    expect(texts).toEqual(expect.arrayContaining(['25-P', '50%', '50-P', '25%', '50-S', '0%', '10-C', '100%', '—']));
    expect(find('50-S').children).toHaveLength(0);
    expect(find('30-P').children).toHaveLength(0);
    expect(find('80-P').children).toHaveLength(0);
    const diesel = body.children[0] as Mesh;
    const fresh = find('50-P').children[0] as Mesh;
    expect((diesel.material as MeshBasicMaterial).color.b).toBeLessThan((fresh.material as MeshBasicMaterial).color.b);
    body.geometry.computeBoundingBox();
    const { min, max } = body.geometry.boundingBox!;
    expect(diesel.geometry.boundingBox!.min.y).toBeCloseTo(min.y);
    expect(diesel.geometry.boundingBox!.max.y).toBeCloseTo((min.y + max.y) / 2);
    const geometry = vi.spyOn(diesel.geometry, 'dispose');
    const texture = vi.spyOn((plate.material as MeshBasicMaterial).map!, 'dispose');
    apply(levels, 'below');
    expect(body.children[0]).toBe(diesel);
    expect(texture).not.toHaveBeenCalled();
    apply(buildTankLevels('GOURY', [{ ...fuel, liters: 0 }, water]), 'below');
    expect(body.children).toHaveLength(0);
    expect(find('50-P').children[0]).toBe(fresh);
    expect(texture).toHaveBeenCalledOnce();
    expect(geometry).toHaveBeenCalledOnce();
    apply(levels, 'main');
    expect(body.material).toBe(original[0]);
    expect(plate.material).toBe(original[1]);
    expect(plate.scale).toEqual(scale);
    apply(undefined);
  } finally { canvas.mockRestore(); vi.unstubAllGlobals(); }
});
