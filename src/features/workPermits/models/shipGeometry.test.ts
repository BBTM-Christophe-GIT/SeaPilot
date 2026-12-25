import { Box3, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import * as rozel from './rozel';
import * as ileDeFrance from './ileDeFrance';
import { rozelExtinguishers } from './rozelSafety';

describe('Plans extrudés des remorqueurs', () => {
  it.each([
    { name: 'LE ROZEL', model: rozel, length: 19.2, beam: 6 },
    { name: 'ÎLE DE FRANCE', model: ileDeFrance, length: 22, beam: 7.48 },
  ])('$name conserve les cotes du plan et des pièces sélectionnables par niveau', ({ model, length, beam }) => {
    const ship = model.buildShip();
    const extent = new Box3().setFromObject(ship);
    expect(extent.getSize(new Vector3()).x).toBeCloseTo(length, 1);
    const hull = new Box3();
    const decks = new Set<string>();
    for (const mesh of ship.children) {
      const { deck, name } = mesh.userData.part;
      if (name === 'Coque') hull.expandByObject(mesh);
      decks.add(deck);
      expect(name).toBeTruthy();
    }
    expect(hull.getSize(new Vector3()).z).toBeCloseTo(beam, 0);
    expect(decks).toEqual(new Set(['hull', ...model.levels.map(({ key }) => key)]));
    for (const level of model.levels) expect(level.cut).toBeGreaterThan(level.y);
  });

  it('place les sept extincteurs du plan de sécurité 6103-1600 F aux coordonnées du catalogue', () => {
    const ship = rozel.buildShip();
    const types = rozelExtinguishers.map(item => item.type).sort();
    expect(types).toEqual(['CO₂ 5 kg', 'mousse 9 l', 'mousse 9 l', 'mousse 9 l', 'poudre 6 kg', 'poudre 6 kg', 'poudre 6 kg']);
    for (const { name, deck, x, y, z } of rozelExtinguishers) {
      const body = ship.getObjectByName(name)!;
      expect(body.userData.part.deck).toBe(deck);
      expect(new Box3().setFromObject(body).containsPoint(new Vector3(x, y + 0.1, z))).toBe(true);
    }
  });

  it('replie la grue de l’Île de France et relève le canon à tribord du guindeau', () => {
    const ship = ileDeFrance.buildShip();
    const bounds = (name: string) => {
      const box = new Box3();
      for (const mesh of ship.children.filter(m => m.name === name)) {
        expect(mesh.userData.part.deck).toBe('main');
        box.expandByObject(mesh);
      }
      expect(box.isEmpty()).toBe(false);
      return box;
    };
    const crane = bounds('Grue et flèche articulée');
    expect(crane.min.x).toBeGreaterThan(5.8);
    expect(crane.min.x).toBeLessThan(6.5);
    expect(crane.max.x).toBeLessThan(10.43);
    expect(crane.max.y).toBeLessThan(4.1);
    const monitor = bounds('Lance avant');
    expect(monitor.min.z).toBeGreaterThan(bounds('Guindeau et plage avant').max.z);
    expect(monitor.max.y).toBeGreaterThan(4.4);
    const foot = ship.getObjectByName('Lance avant')!;
    expect(foot.position.x).toBeCloseTo(18.1, 1);
    expect(foot.position.z).toBeCloseTo(1.04, 1);
    expect(monitor.max.x).toBeGreaterThan(foot.position.x + 1);
  });

  it('retrouve les deux extincteurs du carré et les sept sous le pont du plan H&T de l’Île de France', () => {
    const ship = ileDeFrance.buildShip();
    const bodies = ship.children.filter(m => m.name.startsWith('Extincteur'));
    expect(new Set(bodies.map(m => m.name)).size).toBe(9);
    const expected = [
      ['main', 12.5, 2], ['main', 14.2, 2],
      ['below', 5.1, 3.3], ['below', 6.3, 0.8], ['below', 11.6, -2.3],
      ['below', 12.6, -0.2], ['below', 13.6, 3.4], ['below', 16.7, 2.6], ['below', 17.2, -0.9],
    ] as const;
    expect(bodies).toHaveLength(expected.length);
    for (const [deck, x, z] of expected) {
      const matches = bodies.filter(m => m.userData.part.deck === deck
        && Math.hypot(m.position.x - x, m.position.z - z) < 0.15);
      expect(matches).toHaveLength(1);
      const body = matches[0];
      expect(body.userData.part.name).toBe(body.name);
      expect(body.userData.part.cat).toBe('Sécurité incendie');
      const bounds = new Box3().setFromObject(body);
      expect(bounds.max.y).toBeLessThan(ileDeFrance.levels.find(l => l.key === deck)!.cut);
      for (const obstacle of ship.children.filter(m => /^(Soute à gazole|Caisse à eau|Office et sanitaires)/.test(m.name))) {
        expect(bounds.intersectsBox(new Box3().setFromObject(obstacle)), body.name).toBe(false);
      }
    }
  });
});
