// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createMaradCollectionGateway } from '../api/marad-collection';

const configuration: Record<string, string> = {
  CRON_SECRET: 'test-cron-secret', MARAD_API_KEY: 'test-marad-key', MARAD_SEAPILOT_COMPANY_ID: '42',
};
const start = Date.parse('2026-12-07T04:15:00Z');
const job = { status: 'Overdue', critical: true, name: 'raw task' };
const part = { rob: 5, minimum: 3, name: 'raw part' };

function vessel(id: number, patch: { name?: string; enabled?: boolean; recordedToday?: boolean } = {}) {
  return { id, name: `Navire ${id}`, enabled: true, recordedToday: false, ...patch };
}

function setup(fleet = [vessel(17)], env = configuration) {
  let time = start;
  const vessels = vi.fn(async () => fleet);
  const record = vi.fn(async () => true);
  const fetcher = vi.fn<typeof fetch>(async url => Response.json([String(url).includes('JobOperations') ? job : part]));
  const wait = vi.fn(async (ms: number) => { time += ms; });
  const backend = vi.fn(() => ({ vessels, record }));
  const handler = createMaradCollectionGateway({ getEnv: name => env[name], backend, fetcher, now: () => new Date(time), wait });
  return { vessels, record, fetcher, wait, backend, handler };
}

function request({ token = configuration.CRON_SECRET, path = '', method = 'GET' } = {}) {
  return new Request(`https://seapilot.example/api/marad-collection${path}`, { method,
    headers: token ? { Authorization: `Bearer ${token}` } : {} });
}

describe('MARAD daily collection gateway', () => {
  it('rejects unauthorized methods, credentials and request-selected targets', async () => {
    const { handler, backend, fetcher } = setup();
    expect((await handler(request({ method: 'PUT' }))).status).toBe(405);
    expect((await handler(request({ token: '' }))).status).toBe(401);
    expect((await handler(request({ token: 'test-cron-secrex' }))).status).toBe(401);
    expect((await handler(request({ path: '?companyId=50' }))).status).toBe(401);
    expect(backend).not.toHaveBeenCalled();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('persists only summary counters for enabled, unrecorded vessels and checks collisions across the reference fleet', async () => {
    const { handler, record, vessels, fetcher } = setup([
      vessel(17), vessel(18, { recordedToday: true }), vessel(19, { enabled: false }),
      vessel(20, { name: 'Même navire' }), vessel(21, { name: 'Meme navire', enabled: false }),
    ], { ...configuration, MARAD_VESSEL_NAMES: '{"17":"Nom MARAD"}' });
    const response = await handler(request());
    expect(await response.json()).toMatchObject({ status: 'partial', selected: 3, recorded: 1, alreadyRecorded: 1, failed: 1, deferred: 0 });
    expect(vessels).toHaveBeenCalledExactlyOnceWith(42, expect.any(AbortSignal));
    expect(fetcher.mock.calls.map(([url]) => new URL(String(url)).searchParams.get('vesselName'))).toEqual(['Nom MARAD', 'Nom MARAD']);
    expect(record).toHaveBeenCalledExactlyOnceWith(42, {
      vesselId: 17, checkedAt: new Date(start).toISOString(),
      jobs: { total: 1, overdue: 1, criticalOverdue: 1, aboutToExpire: 0, onSchedule: 0, noInterval: 0 },
      parts: { total: 1, stockKnown: 1, stockCompliant: 1, outOfStock: 0, belowMinimum: 0, criticalShortages: 0 },
    }, expect.any(AbortSignal));
  });

  it('skips missing pairs and stops without trying any other endpoint after a rate limit', async () => {
    const { handler, fetcher, record } = setup([vessel(17), vessel(18), vessel(19)]);
    fetcher.mockResolvedValueOnce(Response.json([job])).mockResolvedValueOnce(Response.json([], { status: 500 }))
      .mockResolvedValueOnce(Response.json([], { status: 429, headers: { 'Retry-After': '60' } }));
    const response = await handler(request());
    expect(await response.json()).toMatchObject({ status: 'partial', recorded: 0, failed: 1, deferred: 2, rateLimited: true });
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(record).not.toHaveBeenCalled();
  });

  it('paces a larger fleet rather than dropping the ships after the initial quota window', async () => {
    const { handler, fetcher, record, wait } = setup(Array.from({ length: 14 }, (_, index) => vessel(index + 1)));
    expect(await (await handler(request())).json()).toMatchObject({ status: 'ready', selected: 14, recorded: 14, deferred: 0 });
    expect(fetcher).toHaveBeenCalledTimes(28);
    expect(record).toHaveBeenCalledTimes(14);
    expect(wait.mock.calls.map(([ms]) => ms)).toEqual([60_000, 60_000]);
  });
});
