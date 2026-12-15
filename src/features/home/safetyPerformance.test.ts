import { describe, expect, it } from 'vitest';
import type { ProcessPerformance } from './processPerformance';
import { canReadSafetyRates, MARITIME_REFERENCE, safetyRateScore, withDashboardSafety, withSafetyPerformance } from './safetyPerformance';

const exercise: ProcessPerformance = {
  key: 'emergencyExercises', label: 'Exercices d’urgence', shortLabel: 'Exercices', to: '/modules/emergencyExercises',
  score: 60, summary: '3/5 obligations closes couvertes', tasks: [], unavailableSources: [],
  criteria: [
    { id: 'fire-protection', label: 'Incendie', weight: 60, score: 100, detail: '3/3' },
    { id: 'abandon-ship', label: 'Abandon', weight: 40, score: 0, detail: '0/2' },
  ],
};

describe('maritime safety score', () => {
  it('pools exposure across the two transport branches before calculating each reference', () => {
    const hours = 6_047_399 + 7_435_401;
    expect(MARITIME_REFERENCE.tf).toBe((45 + 12) * 1_000_000 / hours);
    expect(MARITIME_REFERENCE.tg).toBe((3_218 + 556) * 1_000 / hours);
  });

  it.each(['tf', 'tg'] as const)('scores zero, the benchmark and worse %s rates on a bounded scale', (kind) => {
    expect([0, .5, 1, 2, 5, 9].map((multiple) => safetyRateScore(MARITIME_REFERENCE[kind] * multiple, kind)))
      .toEqual([100, 90, 80, 60, 0, 0]);
    for (const invalid of [-1, null, NaN, Infinity]) expect(safetyRateScore(invalid, kind)).toBeNull();
  });

  it('uses the same 50/25/25 formula and criterion weights for the live dashboard and historical reports', () => {
    const [report] = withSafetyPerformance([exercise], MARITIME_REFERENCE);
    const live = withDashboardSafety({ processes: [exercise], scopeLabel: 'Compagnie', entities: [] },
      { scope: { tfScore: 80, tgScore: 80 } });
    expect(live.processes).toEqual([report]);
    expect(report).toMatchObject({ label: 'Sécurité', shortLabel: 'Sécurité', score: 70 });
    expect(report.criteria.map(({ id, weight, score }) => [id, weight, score])).toEqual([
      ['emergencyExercises', 50, 60], ['tf', 25, 80], ['tg', 25, 80],
    ]);
    expect(exercise.criteria).toHaveLength(2);
    expect(exercise.criteria[0].weight).toBe(60);
  });

  it('merges only authorized registers once, applies the same weights across vessels and retains each task link', () => {
    const lsa = { ...exercise, key: 'lsa' as const, to: '/modules/lsa', score: 100, label: 'Registre LSA' };
    const pharmacy = { ...exercise, key: 'pharmacy' as const, score: 0, label: 'Pharmacie' };
    const chemicals = { ...exercise, key: 'chemicals' as const, score: 30, label: 'Produits chimiques' };
    const source = [chemicals, { ...exercise, scopeNote: 'Toutes les bordées' }, lsa, pharmacy];
    const result = withSafetyPerformance(source, MARITIME_REFERENCE);
    expect(result).toHaveLength(1);
    expect(result[0].score).toBe(54);
    expect(result[0].scopeNote).toBe('Exercices · Toutes les bordées');
    expect(result[0].criteria.map(({ weight }) => weight)).toEqual([20, 20, 20, 20, 10, 10]);
    expect(result[0].safetyRegisters?.map(({ key }) => key)).toEqual(['emergencyExercises', 'lsa', 'pharmacy', 'chemicals']);
    expect(withDashboardSafety({ processes: source, scopeLabel: '', entities: [] },
      { scope: { tfScore: 80, tgScore: 80 } }).processes).toEqual(result);
    const limited = withSafetyPerformance([lsa, pharmacy], MARITIME_REFERENCE)[0];
    expect(limited.criteria.map(({ id }) => id)).toEqual(['lsa', 'pharmacy']);
    expect(limited.to).toBe('/modules/lsa');
    expect(limited.score).toBe(50);
    expect(withSafetyPerformance([...source.slice(0, 3), { ...pharmacy, unavailableSources: ['Pharmacie'] }], null)[0].score).toBeNull();
  });

  it('excludes missing components, preserves factual zeros and never treats failed sources as compliance', () => {
    const none = { ...exercise, score: null, criteria: [] };
    expect(withSafetyPerformance([none], null)[0].score).toBeNull();
    expect(withSafetyPerformance([none], MARITIME_REFERENCE)[0].score).toBe(80);
    expect(withSafetyPerformance([exercise], null)[0].score).toBe(60);
    expect(withSafetyPerformance([exercise], { tf: 0, tg: 0 })[0].score).toBe(80);
    expect(withSafetyPerformance([exercise], { tf: 0, tg: null })[0].score).toBe(73);
    expect(withSafetyPerformance([{ ...none, unavailableSources: ['Exercices'] }], { tf: 0, tg: 0 })[0].score).toBeNull();
    expect(withDashboardSafety({ processes: [exercise], scopeLabel: 'Compagnie', entities: [] },
      { scope: { tfScore: 500, tgScore: 100 } }).processes[0].score).toBe(60);
  });

  it('separates the right to read individual rates from the normalized ship indicators', () => {
    expect(canReadSafetyRates(['marin'], ['kpi', 'actionPlan'])).toBe(false);
    expect(canReadSafetyRates(['capitaine'], ['kpi'])).toBe(true);
    expect(canReadSafetyRates(['direction'], ['home'])).toBe(false);
    expect(canReadSafetyRates(['admin'], ['actionPlan'])).toBe(true);
  });
});
