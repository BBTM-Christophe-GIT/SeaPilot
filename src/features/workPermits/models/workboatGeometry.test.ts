import { Box3, Mesh, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import * as rozel from './rozel';
import * as ileDeFrance from './ileDeFrance';
import * as krokdur from './krokdur';
import * as hirondelle from './hirondelle';
import * as holenn from './holenn';

describe('Géométries de la flotte de servitude', () => {
  it.each([
    { name: 'KROKDUR', model: krokdur, length: 15, width: 5.2, fore: 'Grue hydraulique avant', aft: 'Cabestan arrière' },
    { name: 'HIRONDELLE DE LA MANCHE', model: hirondelle, length: 11.98, width: 4.1, fore: 'Face de poussage', aft: 'Plateforme arrière' },
    { name: 'HOLENN EUSA', model: holenn, length: 6.9, width: 2.33, fore: 'Front de poussage', aft: 'Hydrojet arrière' },
  ])('$name garde ses dimensions, sa proue vers +X et un seul pont sans repère de sécurité', ({ model, length, width, fore, aft }) => {
    const ship = model.buildShip();
    const bounds = new Box3().setFromObject(ship);
    const extent = bounds.getSize(new Vector3());
    expect(extent.x).toBeCloseTo(length, 1);
    expect(extent.z).toBeCloseTo(width, 1);
    expect(bounds.min.x).toBeCloseTo(0, 1);
    expect(bounds.getCenter(new Vector3()).z).toBeCloseTo(0, 1);
    expect(model.levels.map(({ key }) => key)).toEqual(['main']);
    expect(bounds.max.y).toBeLessThan(model.levels[0].cut);
    const center = (name: string) => new Box3().setFromObject(ship.getObjectByName(name)!).getCenter(new Vector3());
    expect(center(fore).x).toBeGreaterThan(length / 2);
    expect(center(aft).x).toBeLessThan(length / 2);
    for (const mesh of ship.children) {
      expect(mesh).toBeInstanceOf(Mesh);
      expect(mesh.userData.part.name).toBeTruthy();
      expect(['hull', 'main']).toContain(mesh.userData.part.deck);
      expect(mesh.userData.part.cat).not.toMatch(/sauvetage|sécurité|incendie/i);
    }
  });

  it('conserve les niveaux du ROZEL et la visière au-dessus des vitrages', () => {
    const ship = rozel.buildShip();
    const visor = ship.getObjectByName('Visière inclinée de timonerie')!;
    const bounds = new Box3().setFromObject(visor);
    expect(visor.userData.part.deck).toBe('top');
    expect(bounds.max.x).toBeGreaterThan(15.1);
    expect(bounds.min.y).toBeGreaterThan(rozel.levels[1].cut);
    expect(bounds.max.y).toBeCloseTo(rozel.levels[0].y);
  });

  it('sépare les vitrages hauts de la timonerie et place les deux rotors Voith sous la coque', () => {
    const ship = ileDeFrance.buildShip();
    const lights = ship.getObjectByName('Vitrages inclinés du toit')!;
    expect(lights.userData.part.deck).toBe('top');
    for (const side of ['bâbord', 'tribord']) {
      const rotor = ship.getObjectByName('Propulseur Voith ' + side)! as Mesh;
      expect(rotor.geometry.type).toBe('CylinderGeometry');
      expect(rotor.position.x).toBeCloseTo(15.18);
      expect(Math.sign(rotor.position.z)).toBe(side === 'bâbord' ? -1 : 1);
    }
  });
});
