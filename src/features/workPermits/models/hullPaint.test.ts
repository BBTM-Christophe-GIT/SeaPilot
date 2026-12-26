import { Color, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from 'three';
import { expect, it } from 'vitest';
import * as goury from './goury.js';
import * as hirondelle from './hirondelle';
import * as holenn from './holenn';
import * as ileDeFrance from './ileDeFrance';
import * as krokdur from './krokdur';
import * as landemer from './landemer.js';
import * as rozel from './rozel';
import { shipTestScene } from './shipTestScene';
import * as suroit from './suroit.js';
import * as tender from './tender';

const red = new Color(0x7c2026).convertSRGBToLinear();
const grey = new Color(0x474f56).convertSRGBToLinear();

it.each([
  { name: 'KROKDUR', model: krokdur, waterline: 1.8 },
  { name: 'ÎLE DE FRANCE', model: ileDeFrance, waterline: 1.04 },
  { name: 'HIRONDELLE', model: hirondelle, waterline: 0.88 },
  { name: 'HOLENN', model: holenn, waterline: 0.43 },
  { name: 'TENDER', model: tender, waterline: 0.60 },
])('$name utilise le rouge et le gris du GOURY de chaque côté de la flottaison', ({ model, waterline }) => {
  const ship = model.buildShip();
  const bands = new Set<string>();
  for (const mesh of ship.children) {
    if (!(mesh instanceof Mesh) || !mesh.name.startsWith('Coque')) continue;
    const material = mesh.material as MeshStandardMaterial;
    const submerged = material.color.equals(red);
    expect(submerged || material.color.equals(grey)).toBe(true);
    const vertices = mesh.geometry.getAttribute('position');
    const heights = Array.from({ length: vertices.count }, (_, i) => vertices.getY(i) + mesh.position.y);
    expect(submerged ? Math.max(...heights) : Math.min(...heights)).toBeCloseTo(waterline, 5);
    const side = Math.sign(Array.from({ length: vertices.count }, (_, i) => vertices.getZ(i)).reduce((a, b) => a + b));
    bands.add((submerged ? 'red' : 'grey') + side);
  }
  expect(bands).toEqual(new Set(['red-1', 'red1', 'grey-1', 'grey1']));
});

// These hulls use material groups or separate interior and exterior meshes.
// Check the visible plating on each side, avoiding the decorative stripes.
it.each([
  { name: 'GOURY', model: goury, x: 15.1, below: 2, above: 4.5 },
  { name: 'LANDEMER', model: landemer, x: 9.1, below: -.5, above: .5 },
  { name: 'LE ROZEL', model: rozel, x: 9.1, below: 1.33, above: 2.33 },
  { name: 'SUROIT', model: suroit, x: 9.1, below: .9, above: 2 },
])('$name présente la même carène rouge et le même bordé gris à bâbord et tribord', ({ model, x, below, above }) => {
  const shell = shipTestScene(model).meshes.filter(mesh => mesh.userData.part?.name === 'Coque');
  for (const side of [-1, 1]) {
    for (const [y, color] of [[below, red], [above, grey]] as const) {
      const ray = new Raycaster(new Vector3(x, y, side * 10), new Vector3(0, 0, -side));
      const hit = ray.intersectObjects(shell, false)[0];
      expect(hit?.point.z * side).toBeGreaterThan(0);
      const materials = (hit.object as Mesh).material;
      const surface = Array.isArray(materials) ? materials[hit.face!.materialIndex] : materials;
      expect((surface as MeshStandardMaterial).color).toEqual(color);
    }
  }
});
