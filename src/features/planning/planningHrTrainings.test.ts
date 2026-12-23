import { describe, expect, it, vi } from 'vitest';
import { fetchPlanningHrTrainings, planningTrainingsByPerson } from './planningHrTrainings';

const row = { id: 8, person_id: 9, title: 'Stage radar', starts_on: '2026-07-28', ends_on: '2026-08-03' };
const training = { id: 8, personId: 9, title: 'Stage radar', startsOn: '2026-07-28', endsOn: '2026-08-03', status: 'Formation' } as const;
const filters = { vesselName: '', personName: '' };
const range = { start: '2026-08-03', end: '2026-08-09' };

describe('HR training appointments', () => {
  it('uses the scoped RPC with stable pagination and exposes only the calendar fields', async () => {
    const read = vi.fn().mockResolvedValueOnce({ data: Array.from({ length: 500 }, (_, i) => ({ ...row, id: i + 1 })) })
      .mockResolvedValueOnce({ data: [{ ...row, id: 501, notes: 'private', attachment_path: 'private' }] });
    const order = vi.fn(() => ({ range: read }));
    const rpc = vi.fn(() => ({ order }));
    const result = await fetchPlanningHrTrainings({ rpc } as never);
    expect(rpc).toHaveBeenCalledWith('planning_hr_trainings');
    expect(order).toHaveBeenCalledWith('id');
    expect(read.mock.calls).toEqual([[0, 499], [500, 999]]);
    expect(result).toHaveLength(501);
    expect(result[500]).toEqual({ ...training, id: 501 });
  });

  it('does not silently render a partial result on network failure', async () => {
    const error = new Error('Offline');
    const client = { rpc: () => ({ order: () => ({ range: async () => ({ error }) }) }) };
    await expect(fetchPlanningHrTrainings(client as never)).rejects.toBe(error);
  });

  it('includes the last day, excludes dates outside the window and separates people', () => {
    const items = [training, { ...training, personId: 2, id: 7 }, { ...training, id: 4, endsOn: '2026-08-02' }];
    expect(planningTrainingsByPerson(items, range, { ...filters, eventType: 'training' }).get(9)).toEqual([training]);
    expect(planningTrainingsByPerson(items, range, { ...filters, status: 'Formation' }).size).toBe(2);
    expect(planningTrainingsByPerson(items, range, { ...filters, eventType: 'rest' }).size).toBe(0);
    expect(planningTrainingsByPerson(items, range, { ...filters, status: 'Repos' }).size).toBe(0);
  });
});
