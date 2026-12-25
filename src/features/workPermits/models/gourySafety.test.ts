import { Box3, CylinderGeometry, PlaneGeometry, Raycaster, TorusGeometry, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import * as goury from './goury.js';
import { shipTestScene } from './shipTestScene';
import extinguishers from './gourySafety.json';

describe('GOURY · plan incendie et sauvetage 568-10-06 B', () => {
  let scene: ReturnType<typeof shipTestScene>;
  beforeAll(() => { scene = shipTestScene(goury); });

  it('conserve les dix caisses de gasoil, la journalière et les trois identifiants d’eau de la fiche et du plan', () => {
    const plates = scene.meshes.filter(m => m.userData.part?.cat === 'Capacités' && m.geometry instanceof PlaneGeometry);
    const names = plates.map(m => m.userData.part.name);
    const expected = [
      ['25-P', '13 280'], ['20-S', '16 790'], ['30-P', '11 980'], ['30-S', '11 980'],
      ['40-P', '13 040'], ['40-S', '13 040'], ['60-P', '11 750'], ['60-S', '11 750'],
      ['70-P', '6 210'], ['70-S', '6 210'],
    ];
    expect(names.sort()).toEqual([
      ...expected.map(([id, litres], i) => `Gasoil · Caisse ${i + 1} - ${id} · ${litres} L`),
      'Gasoil · Caisse journalière 80-P · 2 380 L',
      'Eau douce · 50-P (machine)', 'Eau douce · 50-S (machine)', 'Eau douce · 10-C (pic avant)',
    ].sort());
    for (const plate of plates) {
      const { deck, name } = plate.userData.part;
      const { x, z } = plate.getWorldPosition(new Vector3());
      if (name.includes('-P')) expect(z).toBeLessThan(0);
      if (name.includes('-S')) expect(z).toBeGreaterThan(0);
      expect(scene.fromAbove(x, z, deck), name).toMatchObject({ name, deck });
    }
  });

  it('garde les sommets des caisses et leurs repères à l’intérieur des bordés réels des deux côtés', () => {
    const shell = scene.meshes.find(m => m.userData.part?.name === 'Coque')!;
    const capacities = scene.meshes.filter(m => m.userData.part?.cat === 'Capacités');
    const point = new Vector3(), ray = new Raycaster();
    const outside = new Set<string>();
    for (const tank of capacities) {
      const p = tank.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        point.fromBufferAttribute(p, i).applyMatrix4(tank.matrixWorld);
        const side = Math.sign(point.z) || 1;
        ray.ray.origin.set(point.x, point.y, 8 * side);
        ray.ray.direction.set(0, 0, -side);
        const hit = ray.intersectObject(shell, false)[0];
        if (!hit || side * (hit.point.z - point.z) <= 0) outside.add(tank.userData.part.name);
      }
    }
    expect(outside).toEqual(new Set());
    expect(capacities.filter(m => /25-S/.test(m.userData.part.name))).toHaveLength(0);
  });

  it('dégage la coursive sous la casquette et garde les élingues sous le bossoir tribord', () => {
    const meshes = (name: string) => scene.meshes.filter(m => m.userData.part?.name === name);
    for (const z of [-3.6, -2.6, 0, 2.6, 3.6]) {
      expect(scene.fromAbove(21.28, z, 'wh')).toMatchObject({ name: 'Coursive avant de la timonerie', deck: 'wh' });
    }
    const boat = meshes('Embarcation de sauvetage (rescue boat)');
    const eye = boat.find(m => m.geometry instanceof TorusGeometry)!;
    const sling = eye.getWorldPosition(new Vector3());
    const hoist = meshes('Bossoir de mise à l’eau de l’embarcation');
    expect(sling.z).toBeGreaterThan(0);
    expect(hoist.some(m => new Box3().setFromObject(m).intersectsBox(new Box3().setFromObject(eye)))).toBe(true);
    const keel = Math.min(...boat.map(m => new Box3().setFromObject(m).min.y));
    expect(keel).toBeCloseTo(goury.levels.find(l => l.key === 'wh')!.y, 1);
    expect(keel).toBeGreaterThan(Math.max(...meshes('Berceau de l’embarcation').map(m => new Box3().setFromObject(m).max.y)));
    const pulley = meshes('Poulie & croc du portique')[0];
    expect(pulley.position.x).toBeCloseTo(2.39);
    expect(meshes('Portique arrière (A-frame)').some(m => Math.abs(m.position.x - 3.11) < .01)).toBe(true);
  });

  it('répartit les onze extincteurs selon les symboles et le bord du plan', () => {
    const inventory = (deck: string, side: number) => extinguishers
      .filter(item => item.deck === deck && Math.sign(item.z) === side).map(item => item.kind).sort();
    expect(extinguishers).toHaveLength(11);
    expect(inventory('wh', 1)).toEqual(['co5', 'p2']);
    expect(inventory('main', -1)).toEqual(['p6', 'p6']);
    expect(inventory('main', 1)).toEqual(['f6', 'p6']);
    expect(inventory('below', -1)).toEqual(['co5', 'f6']);
    expect(inventory('below', 1)).toEqual(['f6', 'f6', 'p6']);
    for (const { name, deck, x, z } of extinguishers) {
      expect(scene.fromAbove(x, z, deck), name).toMatchObject({ name, deck });
    }
  });

  it('permet de sélectionner les deux bouées du pont supérieur et les quatre du gaillard', () => {
    const rings = scene.meshes.filter(mesh => mesh.geometry instanceof TorusGeometry
      && mesh.geometry.parameters.tube === 0.085 && mesh.userData.part?.name.startsWith('Bouée'));
    expect(rings).toHaveLength(6);
    const attachments = scene.meshes.filter(m => m.geometry instanceof CylinderGeometry
      && rings.some(ring => ring.userData.part === m.userData.part));
    expect(attachments.length).toBeGreaterThanOrEqual(2 * rings.length);
    for (const item of attachments) {
      const floor = goury.levels.find(l => l.key === item.userData.part.deck)!.y;
      expect(new Box3().setFromObject(item).min.y).toBeGreaterThan(floor + .5);
    }
    for (const side of [-1, 1]) {
      const row = rings.filter(mesh => Math.sign(mesh.position.z) === side).sort((a, b) => a.position.x - b.position.x);
      expect(row.map(mesh => mesh.userData.part.deck)).toEqual(['shelter', 'wh', 'wh']);
      expect(row[0].userData.part.name).toContain('lampe');
      expect(row[0].position.x).toBeCloseTo(8.3, 1);
      expect(row[1].userData.part.name).toContain('ligne');
      expect(row[2].userData.part.name).toContain('fumigène');
      expect((row[1].position.x + row[2].position.x) / 2).toBeCloseTo(18.5, 1);
      expect(new Box3().setFromObject(row[1]).intersectsBox(new Box3().setFromObject(row[2]))).toBe(false);
      for (const ring of row) {
        const { name, deck } = ring.userData.part;
        expect(scene.fromAbove(ring.position.x, ring.position.z, deck), name).toMatchObject({ name, deck });
      }
    }
  });

  it('conserve les deux échelles et les postes incendie de chaque pont', () => {
    // Garder le premier volume de chaque pièce, avant les pictogrammes décalés.
    const parts = (label: string) => [...new Map(scene.meshes.filter(mesh => mesh.userData.part?.name.startsWith(label)).reverse()
      .map(mesh => [mesh.userData.part.key, mesh])).values()];
    const ladders = parts('Échelle d’embarquement');
    expect(ladders).toHaveLength(2);
    for (const mesh of ladders) {
      expect(mesh.userData.part.deck).toBe('shelter');
      expect(mesh.position.x).toBeCloseTo(11.66, 0);
    }
    const decks = (label: string) => parts(label).map(mesh => mesh.userData.part.deck).sort();
    expect(decks('Bouche d’incendie')).toEqual(['below', 'main', 'shelter', 'shelter', 'wh']);
    expect(decks('Manche à incendie')).toEqual(['below', 'main', 'shelter', 'wh']);
    for (const mesh of [...parts('Bouche d’incendie'), ...parts('Manche à incendie')]) {
      const { name, deck } = mesh.userData.part;
      expect(mesh.position.z).toBeLessThan(0);
      expect(scene.fromAbove(mesh.position.x, mesh.position.z, deck), name).toMatchObject({ name, deck });
    }
    expect(parts('Casier d’équipement de pompier')[0].position.z).toBeGreaterThan(0);
  });
});
