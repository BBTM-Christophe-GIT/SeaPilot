import { describe, expect, it } from 'vitest';
import { planPoint, shipLoader, shipPosition } from './vesselPlans';
import { planPins } from './workPermitPlans';
import goury from './models/gourySafety.json';
import suroit from './models/suroitSafety.json';
import landemer from './models/landemerSafety.json';
import { rozelExtinguishers } from './models/rozelSafety';

describe('Plans des évènements QHSE', () => {
  it.each(['GOURY', 'Suroît', 'LANDEMER', 'LE ROZEL', 'Île-de-France', 'L’Île de France', "L'ILE DE FRANCE"])(
    'reconnaît le navire %s', (name) => expect(shipLoader(name)).toBeDefined(),
  );

  it('projette les repères historiques du Goury sur leur pont sans réécrire les fiches', () => {
    const record = { id: 'old', title: 'Travaux', zone: 'Pont', plan_key: 'pont-superieur', point_x: 32 / 1230, point_y: 181.5 / 399 };
    expect(planPins([record], 'old')).toMatchObject([{
      key: '3d-shelter', approximate: true, point: planPoint(0, 0), selected: true,
    }]);
    expect(record.plan_key).toBe('pont-superieur');
    expect(planPins([{ ...record, plan_key: 'profil' }])).toEqual([]);
  });

  it('ne substitue pas une maquette à un navire sans plan', () => {
    expect(shipLoader('BR71')).toBeUndefined();
    expect(shipLoader('Navire non répertorié')).toBeUndefined();
    expect(shipLoader('Yard - Le Havre')).toBeDefined();
    expect(shipLoader('YARD DU HAVRE')).toBeDefined();
  });

  it('conserve le pont et les coordonnées des inventaires dans le référentiel normalisé', async () => {
    expect([goury.length, suroit.length, landemer.length, rozelExtinguishers.length]).toEqual([11, 6, 7, 7]);
    for (const [vessel, items] of Object.entries({ GOURY: goury, SUROIT: suroit, LANDEMER: landemer, 'LE ROZEL': rozelExtinguishers })) {
      const model = await shipLoader(vessel)!();
      for (const item of items) {
        const point = planPoint(item.x, item.z);
        expect(point.x).toBeGreaterThanOrEqual(0);
        expect(point.x).toBeLessThanOrEqual(1);
        expect(point.y).toBeGreaterThanOrEqual(0);
        expect(point.y).toBeLessThanOrEqual(1);
        const deck = model.levels.find(({ key }) => key === item.deck);
        expect(deck).toBeDefined();
        const restored = shipPosition(point, deck!, item.y);
        expect(restored.x).toBeCloseTo(item.x);
        expect(restored.y).toBeCloseTo(item.y);
        expect(restored.z).toBeCloseTo(item.z);
      }
    }
  });
});
