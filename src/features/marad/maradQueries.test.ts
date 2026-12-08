import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchMaradDirectory, fetchMaradHistory } from './maradQueries';

const client = { auth: { getSession: async () => ({ data: { session: { access_token: 'fixture-token' } }, error: null }) } } as unknown as SupabaseClient;
const jobs = { total: 1, overdue: 0, criticalOverdue: 0, aboutToExpire: 0, onSchedule: 1, noInterval: 0 };
const parts = { total: 1, stockKnown: 1, stockCompliant: 0, outOfStock: 1, belowMinimum: 0, criticalShortages: 0 };
const snapshot = { vesselId: 7, checkedAt: '2026-03-31T22:30:00+00:00', jobs, parts };
const month = { month: 4, observedOn: '2026-04-01', expectedVesselCount: 2, snapshots: [snapshot] };

function response(months: unknown[]) {
  const fetcher = vi.fn(async () => Response.json({ status: 'ready', year: 2026, months }));
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}

afterEach(() => vi.unstubAllGlobals());

describe('MARAD opening directory', () => {
  const vessels = [{ id: 7, name: 'Alouette', lengthOverall: null }];

  it('hydrates authorized saved counters and leaves the regular directory request unchanged', async () => {
    const fetcher = vi.fn<(path: string) => Promise<Response>>(async () => Response.json({ status: 'ready', vessels, snapshots: [snapshot] }));
    vi.stubGlobal('fetch', fetcher);
    const signal = new AbortController().signal;
    expect(await fetchMaradDirectory(client, signal, true)).toEqual({ status: 'ready', vessels, snapshots: [
      { ...snapshot, status: 'ready', jobs: { status: 'ready', summary: jobs }, parts: { status: 'ready', summary: parts } },
    ] });
    expect(await fetchMaradDirectory(client, signal)).toEqual({ status: 'ready', vessels });
    expect(fetcher.mock.calls.map(([path]) => path)).toEqual(['/api/marad-indicators?view=opening', '/api/marad-indicators']);
  });

  it('excludes returned snapshots outside the directory scope while leaving live refresh possible', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ status: 'ready', vessels, snapshots: [{ ...snapshot, vesselId: 8 }] })));
    expect(await fetchMaradDirectory(client, new AbortController().signal, true)).toEqual({ status: 'ready', vessels });
  });
});

describe('MARAD historical snapshot decoding', () => {
  it('keeps Paris observation dates, partial fleet coverage and actual zeroes without fabricating months', async () => {
    const fetcher = response([month]);
    const signal = new AbortController().signal;
    expect(await fetchMaradHistory(client, 2026, null, signal)).toEqual({ status: 'ready', year: 2026, months: [{
      ...month, snapshots: [{ ...snapshot, status: 'ready', jobs: { status: 'ready', summary: jobs }, parts: { status: 'ready', summary: parts } }],
    }] });
    expect(fetcher).toHaveBeenCalledExactlyOnceWith('/api/marad-indicators?view=history&year=2026', {
      headers: { Authorization: 'Bearer fixture-token' }, cache: 'no-store', signal,
    });
  });

  it('rejects mixed-day and out-of-scope readings instead of plotting them', async () => {
    response([{ ...month, snapshots: [{ ...snapshot, checkedAt: '2026-03-31T20:30:00Z' }] }]);
    expect(await fetchMaradHistory(client, 2026, null, new AbortController().signal)).toEqual({ status: 'unavailable' });
    response([{ ...month, expectedVesselCount: 1 }]);
    expect(await fetchMaradHistory(client, 2026, 8, new AbortController().signal)).toEqual({ status: 'unavailable' });
  });
});
