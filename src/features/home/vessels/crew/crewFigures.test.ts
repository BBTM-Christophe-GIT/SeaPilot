import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CREW_FUNCTION_ORDER } from '../../../planning/planningCrewPreferences';
import { crewFigures } from './crewFigures';
import type { HomeCrewMember } from './roster';

describe('Tenues à bord', () => {
  it('distinguishes the six planning duties and reuses a single mesh geometry per duty', () => {
    const stations: HomeCrewMember['station'][] = ['bridge', 'engine', 'aft', 'aft', 'engine', 'aft'];
    const make = crewFigures();
    const figures = CREW_FUNCTION_ORDER.map((functionLabel, index) => {
      const member = { name: 'Marin', personId: index + 1, station: stations[index], functionLabel };
      return make(member, new Vector3(), 2, 1, index).figure;
    });
    const colours = figures.map(figure => {
      const attribute = figure.geometry.getAttribute('color');
      const palette = new Set<number>();
      for (let i = 0; i < attribute.count; i++) {
        palette.add(attribute.getX(i) + attribute.getY(i) * 256 + attribute.getZ(i) * 65536);
      }
      return [...palette].sort().join('/');
    });
    expect(new Set(colours).size).toBe(6);
    const relief = make({ name: 'Relève', personId: 7, station: 'aft', functionLabel: 'Second capitaine' },
      new Vector3(3, 0, 0), 2, 1, 0).figure;
    expect(relief.geometry).toBe(figures[2].geometry);
    expect(relief.material).toBe(figures[0].material);
    expect(relief.position).not.toEqual(figures[2].position);
  });
});
