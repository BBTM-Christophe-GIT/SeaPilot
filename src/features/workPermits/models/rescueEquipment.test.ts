import { Box3, TorusGeometry, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import * as landemer from './landemer.js';
import landemerExtinguishers from './landemerSafety.json';
import * as rozel from './rozel';
import { rozelExtinguishers } from './rozelSafety';
import * as suroit from './suroit.js';
import suroitExtinguishers from './suroitSafety.json';
import { shipTestScene } from './shipTestScene';

describe('Matériel de sauvetage et de lutte contre l’incendie', () => {
  it('conserve uniquement les six emplacements documentés du SUROIT', () => {
    expect(suroitExtinguishers.map(({ deck }) => deck).sort()).toEqual(['below', 'below', 'below', 'below', 'bridge', 'main']);
    const engine = suroitExtinguishers.filter(item => item.name.includes('(machine,')).sort((a, b) => a.x - b.x);
    expect(engine).toMatchObject([
      { deck: 'below', kind: 'p6', x: 3.95, z: 2.6 },
      { deck: 'below', kind: 'p6', x: 8.85, z: -1.6 },
    ]);
    expect(suroitExtinguishers.filter(item => item.name.includes('atelier'))).toMatchObject([{ kind: 'p6' }]);
  });

  it('regroupe les deux appareils de la timonerie du ROZEL au renvoi commun tribord', () => {
    const pair = rozelExtinguishers.filter(item => item.deck === 'bridge');
    expect(pair).toHaveLength(2);
    expect(pair.every(item => item.z > 1.4 && item.x > 11 && item.x < 12)).toBe(true);
    expect(rozelExtinguishers.find(item => item.deck === 'main')?.z).toBeCloseTo(-0.1);
  });

  it.each([
    { vessel: 'SUROIT', model: suroit, items: suroitExtinguishers, rings: ['bridge bâbord', 'main bâbord', 'main tribord'] },
    { vessel: 'LANDEMER', model: landemer, items: landemerExtinguishers, rings: ['main bâbord', 'main tribord'] },
    { vessel: 'LE ROZEL', model: rozel, items: rozelExtinguishers, rings: ['main bâbord', 'main bâbord', 'main tribord'] },
  ])('$vessel permet de sélectionner chaque appareil et chaque bouée dans sa coupe', ({ model, items, rings }) => {
    const { meshes, fromAbove } = shipTestScene(model);
    for (const { name, deck, x, z } of items) {
      expect.soft(fromAbove(x, z, deck), name).toMatchObject({ name, deck });
    }
    const buoys = meshes.filter(mesh => mesh.geometry instanceof TorusGeometry && mesh.geometry.parameters.tube > 0.06
      && mesh.geometry.parameters.arc === 2 * Math.PI && mesh.userData.part?.name.startsWith('Bouée'));
    expect(buoys.map(mesh => {
      const { name, deck } = mesh.userData.part;
      const { x, z } = mesh.getWorldPosition(new Vector3());
      const cut = model.levels.find(level => level.key === deck)!.cut;
      expect.soft(new Box3().setFromObject(mesh).max.y, name).toBeLessThan(cut);
      expect.soft(fromAbove(x, z, deck), name).toMatchObject({ name, deck });
      return deck + (z < 0 ? ' bâbord' : ' tribord');
    }).sort()).toEqual(rings);
  });
});
