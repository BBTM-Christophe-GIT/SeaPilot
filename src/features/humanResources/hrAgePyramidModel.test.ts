import { describe, expect, it } from 'vitest';
import { buildHrAgePyramid } from './hrAgePyramidModel';

describe('buildHrAgePyramid', () => {
  it('uses completed years and includes each age boundary once', () => {
    const result = buildHrAgePyramid([
      { birthDate: '2001-11-30', sex: 'Féminin' },
      { birthDate: '2001-12-01', sex: 'H' },
      { birthDate: '1971-11-30', sex: 'Homme' },
      { birthDate: '1971-12-01', sex: 'F' },
    ], '2026-11-30');

    expect(result.bands.map(({ men, women }) => [men, women])).toEqual([
      [1, 0], [0, 1], [0, 0], [0, 1], [1, 0],
    ]);
    expect(result.totals).toEqual({ men: 2, women: 2, unknownSex: 0 });
    expect(result.maxCount).toBe(1);
  });

  it('keeps missing ages and unknown sex visible without placing them in the pyramid', () => {
    const result = buildHrAgePyramid([
      { birthDate: '2000-02-30', sex: 'Femme' },
      { birthDate: '2027-01-01', sex: 'M' },
      { birthDate: '2000-02-29', sex: 'mixte' },
      { birthDate: '', sex: '' },
    ], '2026-11-30');

    expect(result).toMatchObject({
      maxCount: 0,
      population: 4,
      totals: { men: 1, women: 1, unknownSex: 2 },
      unknownAge: 3,
      unknownSexWithAge: 1,
    });
  });
});
