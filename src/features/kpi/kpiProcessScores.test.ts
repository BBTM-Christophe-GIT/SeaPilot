import { describe, expect, it } from 'vitest';
import { defaultKpiOrganization } from './kpiOrganization';
import { formatKpiTarget, kpiAttainment, kpiProcessScores } from './kpiProcessScores';

describe('Atteinte des cibles et score du processus', () => {
  it('borne les résultats, y compris les cibles nulles, les valeurs négatives et les plafonds de zéro', () => {
    const min = { direction: 'min' as const, target: 20, weight: 1 };
    const max = { ...min, direction: 'max' as const };
    const values = [null, undefined, NaN, -1, 0, 5, 20, 40];
    expect(values.map((v) => kpiAttainment(v, min))).toEqual([null, null, null, 0, 0, 25, 100, 100]);
    expect(values.map((v) => kpiAttainment(v, max))).toEqual([null, null, null, 100, 100, 100, 100, 50]);
    expect(kpiAttainment(0, { ...max, target: 0 })).toBe(100);
    expect(kpiAttainment(1, { ...max, target: 0 })).toBe(0);
    expect(kpiAttainment(0, { ...min, target: 0 })).toBe(100);
    expect(kpiAttainment(5, { ...max, weight: 0 })).toBeNull();
    expect(kpiAttainment(5, { ...min, target: null })).toBeNull();
    expect(formatKpiTarget('hr.knownAge', max)).toBe('≤ 20');
  });
  it('pondère seulement les cibles mesurées et transfère leur contribution avec leur catégorie', () => {
    const config = defaultKpiOrganization();
    const ids = ['environment.fuel', 'environment.water', 'environment.emitted', 'environment.solid'];
    const values = ids.map((id, i) => ({ id, numericValue: [5, 0, null, 100][i] }));
    expect(kpiProcessScores(config, values)[3].score).toBeNull();
    ids.forEach((id, index) => {
      config.targets[id] = { target: 10, direction: 'min', weight: [2.5, 1, 15, 0][index] };
    });
    expect(kpiProcessScores(config, values)[3]).toMatchObject({ score: 35.7, scoreLabel: '2/3 cibles mesurées' });
    config.categories.find((row) => row.id === 'consumption')!.processId = 'operations';
    const result = kpiProcessScores(config, values);
    expect(result[3].score).toBeNull();
    expect(result[6].score).toBe(35.7);
  });
});
