// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createSeaOperationWeatherGateway } from '../api/sea-operation-weather';
import { isSeaOperationWaypointWeather, SEA_METEO_FRANCE_SOURCE_URL } from '../src/features/seaOperations/seaOperationWeatherModel';
import { createSkyReader } from './seaOperationSky';

const now = Date.parse('2026-12-26T10:38:00Z');
const point = { projectId: '', pointId: 'vessel-7', transit: { date: '2026-12-26', vesselId: '7' },
  latitude: 49.41532, longitude: -5.00974, eta: '2026-12-26T11:40' };
const marine = { pointId: point.pointId, latitude: point.latitude, longitude: point.longitude,
  etaUtc: '2026-12-26T10:40:00.000Z', fetchedAt: new Date(now).toISOString(),
  wind: { time: '2026-12-26T11:00:00Z', speedKnots: 12, gustKnots: null, directionDegrees: 150 },
  waves: { time: '2026-12-26T11:00:00Z', component: 'swell', heightMeters: 1.1, directionDegrees: 180, periodSeconds: 8 },
  windMessage: '', wavesMessage: '', attribution: 'Météo-France', sourceUrl: SEA_METEO_FRANCE_SOURCE_URL };
const symbol = (hour: number, code: string) => ({ time: `2026-12-26T${hour}:00:00Z`,
  data: { next_1_hours: { summary: { symbol_code: code } } } });
const symbols = [symbol(10, 'partlycloudy_day'), symbol(11, 'rain'), symbol(13, 'cloudy'), symbol(14, 'fair_day')];
const modified = 'Sat, 26 Dec 2026 09:00:00 GMT';
function met(rows = symbols, expires = 'Sat, 26 Dec 2026 12:00:00 GMT') {
  return Response.json({ properties: { timeseries: rows } }, { headers: { Expires: expires, 'Last-Modified': modified } });
}
const request = (body: unknown = point, query = '?sky=1', auth = 'Bearer test-actor') =>
  new Request('https://app.example/api/sea-operation-weather' + query, {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: auth }, body: JSON.stringify(body),
  });
function fixture(preview = false) {
  const authorize = vi.fn().mockResolvedValue(undefined);
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => met());
  const meteoFrance = vi.fn().mockResolvedValue(marine);
  const meteoFranceBatch = vi.fn().mockResolvedValue([marine]);
  const handler = createSeaOperationWeatherGateway({ getEnv: name => preview && name === 'VERCEL_ENV' ? 'preview' : undefined,
    backend: () => ({ user: async () => 'test-actor', authorize }), now: () => now, meteoFrance, meteoFranceBatch, fetcher });
  return { authorize, handler, fetcher, meteoFrance };
}

describe('Conditions du ciel sur la maquette', () => {
  it('n’envoie que des coordonnées arrondies après autorisation et isole les caches du registre', async () => {
    const { handler, authorize, fetcher, meteoFrance } = fixture();
    const result = await (await handler(request())).json();
    expect(result).toEqual({ ...marine, sky: { symbol: 'partlycloudy_day', time: symbols[0].time } });
    expect(isSeaOperationWaypointWeather(result)).toBe(true);
    expect(authorize).toHaveBeenCalledWith('', point.transit);
    expect(authorize.mock.invocationCallOrder[0]).toBeLessThan(fetcher.mock.invocationCallOrder[0]);
    const [url, options] = fetcher.mock.calls[0];
    expect(String(url)).toBe('https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=49.42&lon=-5.01');
    expect(options?.credentials).toBe('omit');
    expect(new Headers(options?.headers).get('User-Agent')).toContain('https://www.bbtm.fr/');
    expect(new Headers(options?.headers).has('Authorization')).toBe(false);
    expect(await (await handler(request(point, ''))).json()).toEqual(marine);
    expect(meteoFrance).toHaveBeenCalledOnce();
    authorize.mockRejectedValueOnce(new Error('Revoked'));
    expect((await handler(request())).ok).toBe(false);
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it('ne sollicite pas le ciel pour les points ordinaires, les lots, les projets ou une ETA éloignée', async () => {
    const { handler, fetcher } = fixture();
    expect((await handler(request(point, '?sky=1&preview=1', ''))).status).toBe(401);
    await handler(request(point, ''));
    await handler(request({ points: [point] }));
    await handler(request({ ...point, transit: undefined, projectId: '2' }));
    await handler(request({ ...point, eta: '2026-12-27T13:00' }));
    expect(fetcher).not.toHaveBeenCalled();
    const preview = fixture(true);
    expect((await preview.handler(request(point, '?preview=1&sky=1', ''))).status).toBe(200);
    expect(preview.fetcher).toHaveBeenCalledOnce();
  });

  it('réutilise la même série horaire et attend au moins trois heures et Expires avant revalidation', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(met(symbols, 'Sat, 26 Dec 2026 14:00:00 GMT'))
      .mockResolvedValueOnce(new Response(null, { status: 304 }));
    const read = createSkyReader(fetcher);
    const load = (offset: number) => read(49.42, -5.01, now + 3_600_000 * offset);
    expect(await Promise.all([load(0), load(0)])).toHaveLength(2);
    expect((await load(1))?.symbol).toBe('rain');
    expect((await load(3))?.symbol).toBe('cloudy');
    expect(fetcher).toHaveBeenCalledOnce();
    expect((await load(4))?.symbol).toBe('fair_day');
    expect(new Headers(fetcher.mock.calls[1][1]?.headers).get('If-Modified-Since')).toBe(modified);
    expect(await load(6)).toBeUndefined();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('continue à afficher la mer en cas d’erreur du ciel ou de symbole inconnu', async () => {
    for (const result of [new Error('timeout'), met([symbol(10, 'invalid'), symbol(11, 'cloudy')])]) {
      const { handler, fetcher } = fixture();
      if (result instanceof Error) fetcher.mockRejectedValueOnce(result);
      else fetcher.mockResolvedValueOnce(result);
      expect(await (await handler(request())).json()).toEqual(marine);
    }
  });

  it('respecte le délai de reprise de MET Norway même pour une autre maille', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'Retry-After': '120' } }))
      .mockResolvedValueOnce(met([symbol(10, 'lightssnowshowersandthunder_day')]));
    const read = createSkyReader(fetcher);
    expect(await read(49, 0, now)).toBeUndefined();
    expect(await read(49, 1, now + 90_000)).toBeUndefined();
    expect((await read(49, 1, now + 125_000))?.symbol).toBe('lightssnowshowersandthunder_day');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('peut afficher le ciel seul si le service marin échoue sans masquer les erreurs du registre', async () => {
    const { handler, meteoFrance } = fixture();
    meteoFrance.mockRejectedValue(new Error('offline'));
    const data = await (await handler(request())).json();
    expect(isSeaOperationWaypointWeather(data)).toBe(true);
    expect(data).toMatchObject({ wind: null, waves: null, sky: { symbol: 'partlycloudy_day' } });
    expect((await handler(request(point, ''))).status).toBe(502);
  });
});
