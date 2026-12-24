import { Box3, TorusGeometry } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import * as goury from './goury.js';
import { shipTestScene } from './shipTestScene';
import extinguishers from './gourySafety.json';

describe('GOURY · plan incendie et sauvetage 568-10-06 B', () => {
  let scene: ReturnType<typeof shipTestScene>;
  beforeAll(() => { scene = shipTestScene(goury); });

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
