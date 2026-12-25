import { PlaneGeometry } from 'three';
import { expect, it } from 'vitest';
import { locateShipFocus } from '../shipScene';
import { shipLoader, shipPosition } from '../vesselPlans';
import { ileDeFranceTanks } from './ileDeFranceTanks';
import { landemerTanks } from './landemerTanks';
import { holennTanks } from './launchTanks';
import { shipTestScene } from './shipTestScene';
import { suroitTanks } from './suroitTanks';
import { vesselTankCatalog } from './vesselTankCatalog';
import { tankVolume } from './vesselTanks';

const fleet = [
  ['SUROIT', [10185, null, 18865, 7546, 7001, 14782, 6234, 958, 807, 958, 600]],
  ['LANDEMER', [12357, 12357, 2425, 739, 1976, null, null]],
  ['LE ROZEL', [8377, 8192, 4431, 250, 250]],
  ['L’ÎLE DE FRANCE', [3600, 3580, 1843, 1843, null, null, 1000, 1000, 1000]],
  ['KROKDUR', [900, 900]],
  ['HIRONDELLE DE LA MANCHE', [800, 800, null]],
  ['HOLENN EUSA', [120]],
  ['BBTM TENDER 1', []],
] as const;

it.each(fleet)('%s · ouvre chaque plaque sur le bon pont et du bon bord, sans inventer de volume', async (name, capacities) => {
  const model = await shipLoader(name)!();
  const scene = shipTestScene(model);
  const { entries } = vesselTankCatalog(name)!;
  const located = entries.filter(tank => tank.part);
  expect(located.map(tank => tank.litres)).toEqual(capacities);
  expect(new Set(entries.map(tank => tank.code)).size).toBe(entries.length);
  const plates = scene.meshes.filter(mesh => mesh.userData.tankOverlay);
  expect(plates).toHaveLength(located.length);
  for (const tank of located) {
    const { part, deck, code, use } = tank;
    const plate = plates.find(mesh => mesh.userData.part.name === part)!;
    expect(plate.geometry).toBeInstanceOf(PlaneGeometry);
    expect(plate.visible).toBe(false);
    expect(plate.name).toContain(tankVolume(tank.litres, tank.approximateVolume));
    const level = model.levels.find(l => l.key === deck)!;
    const { x, y, z } = plate.position;
    expect(y).toBeLessThan(level.cut);
    if ((code + use).includes('bâbord')) expect(z).toBeLessThan(0);
    if ((code + use).includes('tribord')) expect(z).toBeGreaterThan(0);
    expect(scene.fromAbove(x, z, deck), part).toMatchObject({ name: part, deck });
    const target = locateShipFocus(scene.meshes, model.levels, { deck, part: part! })!;
    const anchor = shipPosition(target.point, level, target.height);
    expect(anchor.x).toBeCloseTo(x);
    expect(anchor.y).toBeCloseTo(y);
    expect(anchor.z).toBeCloseTo(z);
  }
});

it('sépare les maxima, les capacités incertaines, les compartiments vides et les caisses hors service', () => {
  const fuel = ileDeFranceTanks.filter(t => t.fluid === 'fuel');
  expect(fuel.reduce((sum, tank) => sum + (tank.litres ?? 0), 0)).toBe(10866);
  expect(fuel.filter(t => t.litres == null).map(t => t.code)).toEqual(['CJ1', 'CJ2']);
  expect(ileDeFranceTanks.filter(t => !t.at).every(t => !t.box)).toBe(true);
  expect(suroitTanks.find(t => t.code === '2')).toMatchObject({ litres: null, fluid: 'other' });
  expect(suroitTanks.find(t => t.code === '2')?.box).toBeUndefined();
  expect(landemerTanks.find(t => t.fluid === 'ballast')?.use).toContain('hors service');
  expect(holennTanks[0]).toMatchObject({ approximateVolume: true, litres: 120 });
});
