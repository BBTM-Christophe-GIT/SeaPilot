import { describe, expect, it } from 'vitest';
import { calculateMaradMaintenance, combineMaradMaintenance, type MaradSnapshot } from './maradData';

const vessel: MaradSnapshot = {
  status: 'ready', vesselId: 1, checkedAt: '2026-12-07T10:00:00Z',
  jobs: { status: 'ready', summary: { total: 3, overdue: 1, criticalOverdue: 1, aboutToExpire: 1, onSchedule: 0, noInterval: 1 } },
  parts: { status: 'ready', summary: { total: 3, stockKnown: 2, stockCompliant: 1, outOfStock: 1, belowMinimum: 1, criticalShortages: 1 } },
};

describe('MARAD weighted Maintenance score', () => {
  it('pools task and stock counts across the fleet before applying the 75/25 weights', () => {
    const another: MaradSnapshot = {
      ...vessel, vesselId: 2,
      jobs: { status: 'ready', summary: { total: 8, overdue: 0, criticalOverdue: 0, aboutToExpire: 0, onSchedule: 8, noInterval: 0 } },
      parts: { status: 'ready', summary: { total: 8, stockKnown: 8, stockCompliant: 1, outOfStock: 4, belowMinimum: 3, criticalShortages: 1 } },
    };
    expect(combineMaradMaintenance([vessel, another], 2)).toEqual({ score: 72.5, jobsScore: 90, partsScore: 20, readings: 2, expectedVesselCount: 2 });
  });

  it('keeps N/D separate from a genuine zero or a partial fleet score', () => {
    expect(combineMaradMaintenance([{ ...vessel, parts: { status: 'unavailable' } }], 1))
      .toEqual({ score: null, jobsScore: 50, partsScore: null, readings: 0, expectedVesselCount: 1 });
    expect(combineMaradMaintenance([vessel, vessel], 2)).toMatchObject({ readings: 1, score: null });
    expect(calculateMaradMaintenance(
      { total: 1, overdue: 1, criticalOverdue: 0, aboutToExpire: 0, onSchedule: 0, noInterval: 0 },
      { total: 1, stockKnown: 1, stockCompliant: 0, outOfStock: 1, belowMinimum: 1, criticalShortages: 0 },
    )).toEqual({ score: 0, jobsScore: 0, partsScore: 0 });
    expect(calculateMaradMaintenance(
      { total: 1, overdue: 0, criticalOverdue: 0, aboutToExpire: 0, onSchedule: 0, noInterval: 1 },
      { total: 0, stockKnown: 0, stockCompliant: 0, outOfStock: 0, belowMinimum: 0, criticalShortages: 0 },
    )).toEqual({ score: null, jobsScore: null, partsScore: null });
  });
});
