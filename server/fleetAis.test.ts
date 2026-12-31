// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { APP_VERSION } from '../src/config/appVersion';
import { collectFleetAis } from './fleetAis';

const now = Date.parse('2026-12-26T12:00:00Z');
const signal = new AbortController().signal;
const options = { signal, now };
const ids = Array.from({ length: 7 }, (_, i) => String(228000000 + i));
const fix = { lat: 49.4, lon: -1.42, at: '2026-12-26T11:55:31.412Z' };
const ais = { MMSI: Number(ids[0]), LATITUDE: fix.lat, LONGITUDE: fix.lon, TIMESTAMP: '2026-12-26 11:55:31 UTC' };
const expected = { mmsi: ids[0], latitude: fix.lat, longitude: fix.lon, observed_at: fix.at, provider: 'shiptrail' };
const requested = (init?: RequestInit): number => JSON.parse(String(init?.body)).params.arguments.mmsi;
const rpc = (result: unknown) => Response.json({ jsonrpc: '2.0', id: 1, result });
const ship = (mmsi: number, position: unknown = fix) => rpc({ structuredContent: { mmsi, position } });

const marineTrafficKey = 'a'.repeat(40);
const mt = { MMSI: ids[0], LAT: '49.400000', LON: '-1.420000', TIMESTAMP: fix.at };
const feature = (mmsi: number | string, fields = {}) => ({ type: 'Feature', properties: {
  mmsi, latitude: fix.lat, longitude: fix.lon, posDt: fix.at, insertDt: '2026-12-26T11:58:00Z', ...fields,
} });

describe('Fleet AIS collector', () => {
  it('uses the public Shiptrail tool once per valid MMSI and returns only the position', async () => {
    const fetcher = vi.fn<typeof fetch>(async (_url, init) => ship(requested(init), { ...fix, other: 'ignored' }));
    const result = await collectFleetAis([
      ids[0], ids[0], '', '123', '228000000X', '000000000', '122000000', '822000000', '922000000', '228 000 000', 'EXAMPLE',
    ], { ...options, fetcher });
    expect(result).toEqual({ positions: [expected], failed: 0, rateLimited: false });
    expect(fetcher).toHaveBeenCalledOnce();
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe('https://shiptrail.io/mcp');
    expect(init).toMatchObject({ method: 'POST', redirect: 'error', credentials: 'omit', cache: 'no-store',
      headers: { 'User-Agent': 'SeaPilot/' + APP_VERSION, Accept: 'application/json, text/event-stream',
        'Content-Type': 'application/json' } });
    expect(JSON.parse(String(init?.body))).toEqual({ jsonrpc: '2.0', id: 1, method: 'tools/call',
      params: { name: 'get_ship', arguments: { mmsi: Number(ids[0]) } } });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('only associates positions with the requested MMSI, even for ships sharing a name', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(rpc({ structuredContent: { name: 'EXAMPLE', mmsi: Number(ids[1]), position: fix } }))
      .mockResolvedValueOnce(rpc({ structuredContent: { name: 'EXAMPLE', mmsi: Number(ids[1]), position: null } }));
    const result = await collectFleetAis(ids.slice(0, 2), { ...options, fetcher });
    expect(result).toEqual({ positions: [], failed: 1, rateLimited: false });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('requires structured content with the exact MMSI and ignores free text and unknown ships', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(rpc({ isError: true, content: [{ text: 'Not found' }] }))
      .mockResolvedValueOnce(ship(Number(ids[1]), null))
      .mockResolvedValueOnce(ship(Number(ids[3])))
      .mockResolvedValueOnce(rpc({ content: [{ text: JSON.stringify(fix) }] }))
      .mockResolvedValueOnce(Response.json({ jsonrpc: '2.0', id: 1, error: { code: -32600 } }))
      .mockResolvedValueOnce(rpc({ structuredContent: { position: fix } }))
      .mockResolvedValueOnce(ship(Number(ids[6])));
    const result = await collectFleetAis(ids, { ...options, fetcher });
    expect(result).toEqual({ positions: [{ ...expected, mmsi: ids[6] }], failed: 4, rateLimited: false });
    expect(fetcher).toHaveBeenCalledTimes(7);
  });

  it.each([
    { lat: '1' }, { lat: 91 }, { lon: -181 }, { lat: 0, lon: 0 }, { lon: null },
    { at: '1970-01-01T00:00:00.000Z' }, { at: '2026-12-26T12:00:00.001Z' },
    { at: '2026-12-26 12:00:00' }, { at: '2026-12-26T12:00:00+00:00' }, { at: null },
  ])('does not publish an invalid observation %o', async values => {
    const fetcher = async () => ship(Number(ids[0]), { ...fix, ...values });
    const result = await collectFleetAis([ids[0]], { ...options, fetcher });
    expect(result.positions).toEqual([]);
  });

  it('keeps the last known report even after several weeks, including longitude zero', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(ship(Number(ids[0]), { ...fix, lon: 0, at: '2026-12-01T12:00:00Z' }))
      .mockResolvedValueOnce(ship(Number(ids[1]), { ...fix, at: '2026-12-26T12:00:00Z' }));
    const { positions } = await collectFleetAis(ids.slice(0, 2), { ...options, fetcher });
    expect(positions.map(point => point.observed_at)).toEqual(['2026-12-01T12:00:00.000Z', '2026-12-26T12:00:00.000Z']);
  });

  it('stops after the current pair on a 429, without retrying or losing valid positions', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(ship(Number(ids[1])));
    const result = await collectFleetAis(ids, { ...options, fetcher });
    expect(result).toEqual({ positions: [{ ...expected, mmsi: ids[1] }], failed: 6, rateLimited: true });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('respects cancellation and avoids requests for empty or already aborted work', async () => {
    const controller = new AbortController();
    const fetcher = vi.fn<typeof fetch>(async () => { controller.abort(); throw new Error('aborted'); });
    const request = { signal: controller.signal, fetcher };
    expect((await collectFleetAis(ids, request)).failed).toBe(7);
    expect(fetcher).toHaveBeenCalledTimes(2);
    fetcher.mockClear();
    await collectFleetAis(ids, request);
    await collectFleetAis([], { ...options, fetcher, vesselFinderKey: 'example' });
    await collectFleetAis(['', '228000001 or 1=1'], { ...options, fetcher, kplerKey: 'example' });
    await collectFleetAis(ids, { ...request, marineTrafficKey });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('reads one MarineTraffic v9 fleet and keeps only the newest valid observation per requested MMSI', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ DATA: [
      null, { ...mt, MMSI: ids[2] }, { ...mt, MMSI: [ids[1]] }, { ...mt, SHIPNAME: 'ignored' },
      { ...mt, LAT: '50', TIMESTAMP: '2026-12-26T11:40:00Z' }, { ...mt, MMSI: Number(ids[1]), LON: '0' },
    ], METADATA: { CURSOR: '' } }));
    const result = await collectFleetAis(ids.slice(0, 2), { ...options, fetcher, marineTrafficKey, vesselFinderKey: 'other' });
    expect(fetcher).toHaveBeenCalledOnce();
    expect(fetcher.mock.calls[0][0]).toBe('https://services.marinetraffic.com/api/exportvessels/' + marineTrafficKey +
      '?v=9&protocol=jsono&timespan=1440');
    expect(fetcher.mock.calls[0][1]).toMatchObject({ method: 'GET', redirect: 'error', credentials: 'omit', cache: 'no-store' });
    expect(result).toEqual({ positions: [
      { ...expected, provider: 'marinetraffic' },
      { ...expected, provider: 'marinetraffic', mmsi: ids[1], longitude: 0 },
    ], failed: 0, rateLimited: false });
  });

  it('accepts a signal emitted in flight but rejects one still in the future at receipt', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now - 1000);
    try {
      const fetcher = async () => {
        clock.mockReturnValue(now);
        return Response.json({ DATA: [
          { ...mt, TIMESTAMP: new Date(now).toISOString() },
          { ...mt, MMSI: ids[1], TIMESTAMP: new Date(now + 1).toISOString() },
        ] });
      };
      const result = await collectFleetAis(ids, { signal, fetcher, marineTrafficKey });
      expect(result.positions).toEqual([{ ...expected, provider: 'marinetraffic', observed_at: new Date(now).toISOString() }]);
    } finally {
      clock.mockRestore();
    }
  });

  it('rejects invalid MarineTraffic values and flags a truncated fleet without requesting another page', async () => {
    const invalid = [{ LAT: '' }, { LON: '  ' }, { LAT: '0x11' }, { LON: '0.5x' }, { LAT: '90.1' },
      { LAT: '0', LON: '0' }, { TIMESTAMP: '2026-02-31T12:00:00Z' }, { TIMESTAMP: '2026-12-27T00:00:00Z' }];
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({
      DATA: [mt, ...invalid.map(fields => ({ ...mt, MMSI: ids[1], ...fields }))], METADATA: { CURSOR: 'next' },
    }));
    const result = await collectFleetAis(ids.slice(0, 2), { ...options, fetcher, marineTrafficKey });
    expect(result).toEqual({ positions: [{ ...expected, provider: 'marinetraffic' }], failed: 1, rateLimited: false });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it('queries Kpler AIS Latest only for validated MMSIs and dates the position by posDt', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ type: 'FeatureCollection', features: [
      feature(Number(ids[0])), feature(ids[1], { posDt: '2026-12-26T11:56:00Z' }), feature(ids[1]),
      feature(ids[2]), feature(ids[3], { posDt: null }), feature(ids[3], { longitude: 181 }), null, {},
    ] }));
    const result = await collectFleetAis([ids[0], ids[1], ids[0], '228000000) OR 1=1', ids[3]],
      { ...options, fetcher, kplerKey: 'test-key', marineTrafficKey });
    expect(fetcher).toHaveBeenCalledOnce();
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe('https://api.kpler.com/v2/maritime/ais-latest');
    expect(init).toMatchObject({ method: 'POST', redirect: 'error', credentials: 'omit', cache: 'no-store',
      headers: { Authorization: 'Basic test-key', 'Content-Type': 'application/json', Accept: 'application/json' } });
    expect(JSON.parse(String(init?.body))).toEqual({ filter: 'mmsi IN (228000000,228000001,228000003)',
      format: 'json', fields: 'mmsi,latitude,longitude,posDt' });
    expect(result).toEqual({ positions: [
      { ...expected, provider: 'kpler' },
      { ...expected, provider: 'kpler', mmsi: ids[1], observed_at: '2026-12-26T11:56:00.000Z' },
    ], failed: 0, rateLimited: false });
  });

  it('uses the GeoJSON longitude and latitude as a pair when Kpler omits the coordinate properties', async () => {
    const point = { type: 'Feature', properties: { mmsi: ids[0], posDt: fix.at },
      geometry: { type: 'Point', coordinates: [fix.lon, fix.lat] } };
    const fetcher = async () => Response.json({ type: 'FeatureCollection', features: [
      point, { ...point, properties: { mmsi: ids[1], posDt: fix.at, latitude: 0 } },
    ] });
    const result = await collectFleetAis(ids, { ...options, fetcher, kplerKey: 'example' });
    expect(result.positions).toEqual([{ ...expected, provider: 'kpler' }]);
  });

  it.each([{ marineTrafficKey }, { kplerKey: 'test-key' }])('does not retry, switch subscriptions or leak credentials on failure', async subscription => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(Response.json({ ERROR: 'wrong format' }))
      .mockRejectedValueOnce(new Error('private upstream URL'));
    const read = () => collectFleetAis(ids, { ...options, fetcher, ...subscription, vesselFinderKey: 'other' });
    for (const rateLimited of [true, false, false, false]) {
      expect(await read()).toEqual({ positions: [], failed: ids.length, rateLimited });
    }
    expect(fetcher).toHaveBeenCalledTimes(4);
    expect(new Set(fetcher.mock.calls.map(([url]) => new URL(String(url)).hostname)).size).toBe(1);
  });

  it('distinguishes an empty MarineTraffic fleet from a quota error or a malformed key', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ DATA: [] }))
      .mockResolvedValueOnce(Response.json({ ERROR_CODE: 5 }))
      .mockResolvedValueOnce(Response.json({ ERROR_CODE: '1r' }));
    const read = (key = marineTrafficKey) => collectFleetAis(ids, { ...options, fetcher, marineTrafficKey: key });
    expect(await read('../invalid')).toEqual({ positions: [], failed: ids.length, rateLimited: false });
    expect(await read()).toEqual({ positions: [], failed: 0, rateLimited: false });
    for (let i = 0; i < 2; i++) expect(await read()).toEqual({ positions: [], failed: ids.length, rateLimited: true });
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it('requests the configured VesselFinder fleet in one call and keeps the newest matching report', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json([
      { AIS: { ...ais, MMSI: Number(ids[2]) } }, { AIS: { ...ais, LATITUDE: 91 } },
      { AIS: ais }, { AIS: { ...ais, LATITUDE: 52, TIMESTAMP: '2026-12-26 11:38:00 UTC' } },
      { AIS: { ...ais, MMSI: ids[1], TIMESTAMP: '2026-12-01 11:55:31 UTC' } }, null, {},
    ]));
    const result = await collectFleetAis(ids.slice(0, 2), { ...options, fetcher, vesselFinderKey: 'example&key' });
    expect(fetcher).toHaveBeenCalledOnce();
    expect(fetcher.mock.calls[0][0]).toBe('https://api.vesselfinder.com/vesselslist?userkey=example%26key');
    expect(fetcher.mock.calls[0][1]).toMatchObject({ method: 'GET', redirect: 'error', credentials: 'omit' });
    expect(result).toEqual({ positions: [
      { ...expected, provider: 'vesselfinder', observed_at: '2026-12-26T11:55:31.000Z' },
      { ...expected, mmsi: ids[1], provider: 'vesselfinder', observed_at: '2026-12-01T11:55:31.000Z' }],
      failed: 0, rateLimited: false });
  });

  it('handles provider errors without sharing the key or contacting another provider', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockRejectedValueOnce(new Error('example'))
      .mockResolvedValueOnce(Response.json({ error: 'Too frequent requests!' }))
      .mockResolvedValueOnce(new Response('invalid'));
    const read = () => collectFleetAis(ids, { ...options, fetcher, vesselFinderKey: 'example' });
    expect(await read()).toEqual({ positions: [], failed: 7, rateLimited: false });
    expect(await read()).toEqual({ positions: [], failed: 7, rateLimited: true });
    expect(await read()).toEqual({ positions: [], failed: 7, rateLimited: false });
    expect(fetcher).toHaveBeenCalledTimes(3);
  });
});
