import { Box3, ExtrudeGeometry, type Mesh, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import * as goury from './goury.js';
import { shipTestScene } from './shipTestScene';
import * as suroit from './suroit.js';

function bounds(mesh: Mesh) {
  return new Box3().setFromObject(mesh);
}

// Mesure le décalage entre les centres des arêtes basse et haute en repère navire.
function rake(mesh: Mesh) {
  const pos = mesh.geometry.getAttribute('position');
  const mid = bounds(mesh).getCenter(new Vector3()).y;
  const bottom = new Box3(), top = new Box3();
  for (let i = 0; i < pos.count; i++) {
    const point = new Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    (point.y < mid ? bottom : top).expandByPoint(point);
  }
  return top.getCenter(new Vector3()).x - bottom.getCenter(new Vector3()).x;
}

describe('Silhouettes des navires de travaux', () => {
  it('GOURY prolonge le bordé sous la flottaison et revient sous le pied de l’étrave', () => {
    const { meshes } = shipTestScene(goury);
    const part = (name: string) => meshes.find(mesh => mesh.userData.part?.name === name)!;
    const bulb = part('Bulbe d’étrave');
    expect(bounds(bulb).min.x).toBeCloseTo(22);
    expect(bounds(bulb).max.x).toBeCloseTo(28.53);
    expect(bounds(bulb).max.y).toBeCloseTo(2.95);
    const vertices = (name: string) => {
      const points = part(name).geometry.getAttribute('position');
      return Array.from({ length: points.count }, (_, i) => new Vector3().fromBufferAttribute(points, i));
    };
    const edge = (v: Vector3) => v.x >= 22 && Math.abs(v.y - 2.95) < .001;
    const seam = vertices('Coque').filter(edge);
    const nose = vertices('Bulbe d’étrave');
    expect(seam.length).toBeGreaterThan(30);
    expect(nose.filter(edge)).toEqual(expect.arrayContaining(seam));
    expect(nose.some(v => v.x > 28.5 && Math.abs(v.z) < .001 && Math.abs(v.y - 2.22) < .01)).toBe(true);
    expect(nose.some(v => Math.abs(v.x - 27.45) < .01 && Math.abs(v.z) < .001 && Math.abs(v.y - 2.64) < .01)).toBe(true);
  });

  it('GOURY dégage la propulsion sous la voûte et garde son échappée sur la plage avant', () => {
    const { meshes } = shipTestScene(goury);
    const part = (name: string) => meshes.filter(m => m.userData.part?.name === name);
    const hull = part('Coque')[0].geometry.getAttribute('position');
    let rim = 0, waterline = 0, stern = Infinity;
    for (let i = 0; i < hull.count; i++) {
      const x = hull.getX(i), y = hull.getY(i);
      if (x < 2.8) stern = Math.min(stern, y);
      if (y > 8) rim = Math.max(rim, x);
      if (y < 3.8) waterline = Math.max(waterline, x);
    }
    expect(rim).toBeCloseTo(30.62);
    expect(rim - waterline).toBeGreaterThan(2.8);
    const propeller = part('Hélice').map(bounds);
    expect(propeller).toHaveLength(5);
    expect(Math.max(...propeller.map(b => b.max.y))).toBeLessThan(stern);
    const rudder = bounds(part('Safran')[0]);
    expect(rudder.max.x).toBeLessThan(Math.min(...propeller.map(b => b.min.x)));
    expect(rudder.max.y).toBeLessThan(stern);
    const deck = bounds(part('Gaillard / pont de la plage avant')[0]);
    expect(deck.min.y).toBeCloseTo(bounds(part('Pont supérieur (tôle de pont)')[0]).max.y);
    expect(deck.max.x).toBeCloseTo(29.42);
    const hatch = bounds(part('Échappée de la plage avant')[0]);
    expect(hatch.min.z).toBeGreaterThan(0);
    expect(hatch.getCenter(new Vector3()).x).toBeGreaterThan(bounds(part('Guindeau')[0]).max.x);
    expect(hatch.intersectsBox(bounds(part('Échelle de l’échappée avant')[0]))).toBe(true);
    expect(bounds(part('Ancre d’étrave')[0]).getCenter(new Vector3()).z).toBeCloseTo(0);
  });

  it('GOURY conserve sept baies sur les trois faces avant, le mât incliné et l’appui des radeaux', () => {
    const { meshes } = shipTestScene(goury);
    const part = (name: string) => meshes.filter(m => m.userData.part?.name === name);
    const front = part('Timonerie – vitrage').filter(m => bounds(m).min.x > 20);
    expect(front).toHaveLength(7);
    for (const pane of front) expect(rake(pane)).toBeGreaterThan(.20);
    const widths = front.map(m => bounds(m).getSize(new Vector3()).z);
    expect(widths[3]).toBeGreaterThan(1.5 * widths[2]);
    const mast = part('Mât de signalisation').find(m => m.geometry instanceof ExtrudeGeometry)!;
    expect(rake(mast)).toBeCloseTo(-.95, 1);
    const roof = bounds(part('Timonerie – toit')[0]);
    const barriers = part('Garde-corps du toit de timonerie').map(bounds);
    for (const side of ['bâbord', 'tribord']) {
      const raft = part('Radeau de sauvetage 6 pers. ' + side).map(bounds);
      expect(Math.min(...raft.map(b => b.min.y))).toBeCloseTo(roof.max.y);
      expect(barriers.some(b => raft.some(r => b.intersectsBox(r)))).toBe(false);
    }
  });

  it('SUROIT garde son rouleau transversal entre les joues et sa baie basse côté tribord', () => {
    const { meshes, fromAbove } = shipTestScene(suroit);
    const part = (name: string) => meshes.filter(m => m.userData.part?.name === name);
    const roller = bounds(part('Rouleau d’étrave')[0]);
    expect(roller.min.z).toBeLessThan(-2);
    expect(roller.max.z).toBeGreaterThan(2);
    expect(fromAbove(18.26, 0, 'main')).toMatchObject({ name: 'Rouleau d’étrave', deck: 'main' });
    const knees = part('Barres de poussée d’étrave').filter(m => m.geometry instanceof ExtrudeGeometry).map(bounds);
    for (const side of [-1, 1]) {
      const plates = knees.filter(b => b.getCenter(new Vector3()).z * side > roller.max.z);
      expect(plates).toHaveLength(2);
      for (const plate of plates) expect(plate.max.y).toBeGreaterThan(roller.max.y + .8);
    }
    const panes = part('Timonerie (parois & vitrages)').filter(m => !Array.isArray(m.material) && m.material.transparent);
    const front = panes.filter(m => bounds(m).min.x > 9.45);
    expect(front).toHaveLength(3);
    for (const pane of front) expect(rake(pane)).toBeCloseTo(.3, 1);
    const lower = panes.filter(m => bounds(m).max.y < 6);
    expect(lower).toHaveLength(1);
    expect(bounds(lower[0]).min.z).toBeGreaterThan(-.5);
  });
});
