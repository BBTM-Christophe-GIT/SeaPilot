import { Mesh, Raycaster, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { shipLoader } from '../vesselPlans';
import { shipTestScene } from './shipTestScene';

it('retrouve les mêmes faces et distances sur les deux bordés et les coupes de GOURY', async () => {
  const { meshes } = shipTestScene(await shipLoader('GOURY')!());
  const indexed = meshes.filter(mesh => mesh.raycast !== Mesh.prototype.raycast);
  expect(indexed.length).toBe(2);
  let count = 0;
  for (const mesh of indexed) {
    for (const x of [0, .1, 5.4, 10.1, 18.5, 24.9, 29.5, 31]) {
      for (const side of [-1, 1]) {
        for (const [y, z, dy, dz] of [[2.6, 9, 0, -1], [18, 1.2, -1, 0], [8, 7, -1, -1]]) {
          const ray = new Raycaster(new Vector3(x, y, z * side), new Vector3(0, dy, dz * side).normalize());
          const expected: ReturnType<typeof ray.intersectObject> = [];
          const actual: typeof expected = [];
          Mesh.prototype.raycast.call(mesh, ray, expected);
          mesh.raycast(ray, actual);
          count += expected.length;
          expect(actual.map(hit => [hit.faceIndex, hit.distance])).toEqual(expected.map(hit => [hit.faceIndex, hit.distance]));
          expect(mesh.geometry.drawRange).toEqual({ start: 0, count: Infinity });
        }
      }
    }
  }
  expect(count).toBeGreaterThan(20);
});
