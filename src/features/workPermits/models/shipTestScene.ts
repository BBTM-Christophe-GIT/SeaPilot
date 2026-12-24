import { Mesh, Raycaster, Vector3 } from 'three';
import { vi } from 'vitest';
import type { ShipModel } from '../vesselPlans';

// Seules les textures sont simulées. Les volumes, coupes et rayons sont ceux de la maquette.
export function shipTestScene({ buildShip, levels }: ShipModel) {
  const meshes: Mesh[] = [];
  const noop = () => {};
  const context = {
    fillRect: noop, strokeRect: noop, fillText: noop, createLinearGradient: noop,
    beginPath: noop, moveTo: noop, lineTo: noop, stroke: noop, arc: noop, fill: noop,
  };
  const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
  try {
    const ship = buildShip();
    ship.updateMatrixWorld(true);
    ship.traverse(node => { if (node instanceof Mesh) meshes.push(node); });
  } finally { canvas.mockRestore(); }

  function fromAbove(x: number, z: number, deck: string) {
    const cut = levels.find(level => level.key === deck)!.cut;
    return new Raycaster(new Vector3(x, cut, z), new Vector3(0, -1, 0)).intersectObjects(meshes, false)[0]?.object.userData.part;
  }
  return { meshes, fromAbove };
}
