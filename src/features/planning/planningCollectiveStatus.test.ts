import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { deleteCollectiveBand, fetchCollectiveBands, saveCollectiveBand } from './planningCollectiveStatus';

const band = { id: 8, revision: 3, label: 'Fermeture annuelle', startsOn: '2026-12-21', endsOn: '2026-12-25' };
const row = { id: 8, revision: 3, label: band.label, starts_on: band.startsOn, ends_on: band.endsOn };

describe('collective planning annotations', () => {
  it('only reads the calendar bands, mapping civil dates and revisions', async () => {
    const range = vi.fn().mockResolvedValue({ data: [row], error: null });
    const query = { select: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), range };
    const from = vi.fn().mockReturnValue(query);
    expect(await fetchCollectiveBands({ from } as unknown as SupabaseClient)).toEqual([band]);
    expect(from).toHaveBeenCalledExactlyOnceWith('planning_collective_bands');
    expect(query.select).toHaveBeenCalledWith('id,starts_on,ends_on,label,revision');
    expect(range).toHaveBeenCalledWith(0, 999);
  });

  it('uses the dedicated API for the entire lifecycle, never requesting absences or individual updates', async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ data: row, error: null })
      .mockResolvedValueOnce({ data: { ...row, label: 'Travaux', revision: 4 }, error: null })
      .mockResolvedValueOnce({ data: 8, error: null });
    const client = { rpc } as unknown as SupabaseClient;
    const created = await saveCollectiveBand(client, { ...band, label: ' Fermeture annuelle ' });
    expect(created).toEqual(band);
    const edited = await saveCollectiveBand(client, { ...created, label: 'Travaux' }, created);
    await deleteCollectiveBand(client, edited);
    const dates = { p_starts_on: band.startsOn, p_ends_on: band.endsOn };
    expect(rpc.mock.calls).toEqual([
      ['save_planning_collective_band', { ...dates, p_id: null, p_revision: null, p_label: band.label }],
      ['save_planning_collective_band', { ...dates, p_id: 8, p_revision: 3, p_label: 'Travaux' }],
      ['delete_planning_collective_band', { p_id: 8, p_revision: 4 }],
    ]);
  });

  it.each([['23P01', 'autre bande'], ['55000', 'changé']])('reports a server conflict %s without retrying an outdated edit', async (code, message) => {
    const rpc = vi.fn().mockResolvedValue({ error: { code, message: 'Conflict' } });
    await expect(saveCollectiveBand({ rpc } as unknown as SupabaseClient, band, band)).rejects.toThrow(message);
    expect(rpc).toHaveBeenCalledOnce();
  });
});
