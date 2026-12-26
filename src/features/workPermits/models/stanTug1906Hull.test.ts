import { BackSide, Box3, Vector3, type Mesh } from 'three';
import { expect, it } from 'vitest';
import * as landemer from './landemer.js';
import * as rozel from './rozel';
import { shipTestScene } from './shipTestScene';

function shell(meshes: Mesh[], waterline: number) {
  const outside = meshes.filter(m => m.userData.part?.name === 'Coque'
    && !Array.isArray(m.material) && m.material.side !== BackSide);
  expect(outside).toHaveLength(2);
  const bounds = new Box3();
  for (const mesh of outside) {
    expect(mesh.getWorldPosition(new Vector3()).toArray()).toEqual([0, waterline, 0]);
    expect(mesh.scale.toArray()).toEqual([1, 1, 1]);
    bounds.expandByObject(mesh);
  }
  const size = bounds.getSize(new Vector3());
  expect(size.x).toBeCloseTo(19, 2);
  expect(size.z).toBeCloseTo(6.04, 2);
  return outside.sort((a, b) => a.geometry.boundingBox!.min.y - b.geometry.boundingBox!.min.y);
}

it('LANDEMER et LE ROZEL ont les mêmes couples, panneaux et extrémités, avec leurs propres apparaux', () => {
  const first = shipTestScene(landemer).meshes;
  const second = shipTestScene(rozel).meshes;
  const a = shell(first, 0), b = shell(second, 1.83);
  for (const i of [0, 1]) {
    expect(a[i].geometry.getAttribute('position').array).toEqual(b[i].geometry.getAttribute('position').array);
    expect(a[i].geometry.index!.array).toEqual(b[i].geometry.index!.array);
  }
  const parts = (meshes: Mesh[]) => new Set(meshes.map(m => m.userData.part?.name));
  const gantry = 'Portique de nivelage (configuration de travail)';
  const crane = 'Grue hydraulique repliée';
  expect(parts(first)).toContain(gantry);
  expect(parts(first)).not.toContain(crane);
  expect(parts(second)).toContain(crane);
  expect(parts(second)).not.toContain(gantry);
});
