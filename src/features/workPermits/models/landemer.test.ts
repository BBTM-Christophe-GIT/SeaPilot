import { Box3, LatheGeometry, type Mesh, Raycaster, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import * as landemer from './landemer.js';
import { shipTestScene } from './shipTestScene';

describe('LANDEMER, implantation Damen 6105', () => {
  let meshes: Mesh[];
  let fromAbove: ReturnType<typeof shipTestScene>['fromAbove'];
  beforeAll(() => { ({ meshes, fromAbove } = shipTestScene(landemer)); });
  const part = (name: string) => meshes.filter(m => m.userData.part?.name === name);

  it.each([['bâbord', -1.25], ['tribord', 1.25]] as const)(
    'aligne la tuyère et le safran %s sur une même ligne longitudinale',
    (side, offset) => {
      const nozzle = part('Tuyère fixe ' + side).find(m => m.geometry instanceof LatheGeometry)!;
      const centre = nozzle.getWorldPosition(new Vector3());
      expect(centre.z).toBeCloseTo(offset);
      const profile = (nozzle.geometry as LatheGeometry).parameters.points;
      expect(Math.min(...profile.map(p => p.x)) * 2).toBeCloseTo(1.32);
      const blades = part('Hélice quadripale ' + side).find(m => m.geometry.type === 'BufferGeometry')!;
      expect(blades.getWorldPosition(new Vector3()).distanceTo(centre)).toBeCloseTo(0);
      const pos = blades.geometry.getAttribute('position');
      const radii = Array.from({ length: pos.count }, (_, i) => Math.hypot(pos.getY(i), pos.getZ(i)));
      expect(Math.max(...radii) * 2).toBeCloseTo(1.30);
      const rudder = part('Safran ' + side).find(m => m.geometry.type === 'ExtrudeGeometry')!;
      const box = new Box3().setFromObject(rudder);
      expect(box.getCenter(new Vector3()).z).toBeCloseTo(offset);
      expect(box.max.x).toBeLessThan(new Box3().setFromObject(nozzle).min.x);
    }
  );

  it('conserve les pneus évidés, les vitrages du bandeau et la poulie axiale à la poupe', () => {
    for (const side of ['bâbord', 'tribord']) {
      const tyres = meshes.filter(m => m.userData.part?.name.startsWith('Défense (pneu) ' + side));
      expect(tyres).toHaveLength(21);
      expect(tyres.every(m => m.geometry instanceof LatheGeometry
        && m.geometry.parameters.points.every(p => p.x > 0))).toBe(true);
    }
    const lights = meshes.filter(m => m.userData.part?.name.startsWith('Vitrage supérieur')
      && m.geometry.type === 'BufferGeometry');
    expect(lights).toHaveLength(7);
    for (const mesh of lights) {
      const tilt = Math.abs(mesh.geometry.getAttribute('normal').getY(0));
      expect(tilt).toBeGreaterThan(.1);
      expect(tilt).toBeLessThan(.99);
    }
    const pulley = part('Poulie du portique').find(m => m.geometry.type === 'CylinderGeometry')!;
    const centre = pulley.getWorldPosition(new Vector3());
    expect(centre.x).toBeLessThan(0);
    expect(centre.z).toBeCloseTo(0);
    expect(part('Cabestan tribord')[0].position.z).toBeGreaterThan(0);
  });

  it('garde la pompe sélectionnable au point G2 et intégralement derrière le bordé tribord', () => {
    const name = 'Pompe incendie (salle des machines)';
    const x = (673 - 247) / 67.8, z = (1618 - 1443) / 67.8;
    expect(fromAbove(x, z, 'below')).toMatchObject({ name, deck: 'below' });
    const pump = part(name);
    const marker = pump.find(m => m.geometry.type === 'PlaneGeometry')!;
    expect(marker.getWorldPosition(new Vector3()).distanceTo(new Vector3(x, -.41, z))).toBeCloseTo(0, 6);
    const hull = part('Coque'), outboard = new Vector3(0, 0, 1);
    const ray = new Raycaster();
    for (const mesh of pump) {
      const positions = mesh.geometry.getAttribute('position');
      for (let i = 0; i < positions.count; i++) {
        const point = new Vector3().fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld);
        ray.set(point, outboard);
        expect(ray.intersectObjects(hull, false)[0]?.distance ?? 0).toBeGreaterThan(.005);
      }
    }
  });

  it('sépare le bordé peint et la carène à la flottaison sans dents de scie', () => {
    const plates = part('Coque');
    expect(plates.length).toBeGreaterThan(1);
    for (const mesh of plates) {
      const pos = mesh.geometry.getAttribute('position'), index = mesh.geometry.index!;
      const heights = Array.from({ length: index.count }, (_, i) => pos.getY(index.getX(i)));
      expect(Math.min(...heights) >= 0 || Math.max(...heights) <= 0).toBe(true);
    }
  });
});
