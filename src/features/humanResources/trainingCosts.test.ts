import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_TRAINING_COSTS, isTrainingCosts, loadTrainingCosts, parseTrainingCost, saveTrainingCosts } from './trainingCosts';

describe('training prices', () => {
  it.each([
    ['0', 0], ['0,01', 1], ['0.1', 10], ['1 555,25', 155525], ['1 555,25', 155525], ['999999.99', 99999999],
  ])('reads %s in cents', (value, cents) => {
    expect(parseTrainingCost(value)).toBe(cents);
  });

  it.each(['', '-10', '1e3', '1000000', 'NaN', '1 2', '1,234', '1.2.3', '1.000,00'])('rejects %s', value => {
    expect(parseTrainingCost(value)).toBeNull();
  });

  it('only uses the initial prices for an explicitly unconfigured schedule', async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ data: { costs: null, revision: 0 } })
      .mockResolvedValueOnce({ data: null }).mockResolvedValueOnce({ data: { costs: { cfbs: 100 }, revision: 2 } });
    const client = { rpc } as unknown as SupabaseClient;
    await expect(loadTrainingCosts(client)).resolves.toEqual({ costs: DEFAULT_TRAINING_COSTS, revision: 0 });
    await expect(loadTrainingCosts(client)).rejects.toThrow('incomplet');
    await expect(loadTrainingCosts(client)).rejects.toThrow('incomplet');
  });

  it('rejects incorrect schedules before saving, including missing or extra keys and fractional cents', async () => {
    const rpc = vi.fn();
    const client = { rpc } as unknown as SupabaseClient;
    expect(isTrainingCosts({ ...DEFAULT_TRAINING_COSTS, extra: 1 })).toBe(false);
    expect(isTrainingCosts({ ...DEFAULT_TRAINING_COSTS, em2: null })).toBe(true);
    for (const cfbs of [null, 100000000, 1.5, -1]) {
      await expect(saveTrainingCosts(client, { ...DEFAULT_TRAINING_COSTS, cfbs }, 1)).rejects.toThrow();
    }
    expect(rpc).not.toHaveBeenCalled();
  });
});
