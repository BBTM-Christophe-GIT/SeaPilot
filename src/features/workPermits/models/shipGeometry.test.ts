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
    expect(ileDeFrance.buildShip().children.some(mesh => mesh.name.startsWith('Extincteur'))).toBe(false);
  });
});
