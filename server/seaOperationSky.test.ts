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

describe('Semaine du planning de la flotte', () => {
  const days = Array.from({ length: 7 }, (_, i) => ({ date: new Date(now + i * 86400_000).toISOString().slice(0, 10),
    latitude: point.latitude, longitude: point.longitude }));
  const body = { transit: point.transit, days };
  const isOcean = (url: unknown) => String(url).includes('/oceanforecast/');
  const oceanWeek = (unit = 'm', cell = [point.longitude, point.latitude], values: unknown[] = days.map((_, i) => i / 2)) =>
    Response.json({ geometry: { type: 'Point', coordinates: cell }, properties: {
      meta: { units: { sea_surface_wave_height: unit } }, timeseries: days.map(({ date }, i) => ({
        time: date + (i === 0 ? 'T11:00:00Z' : 'T12:00:00Z'),
        data: { instant: { details: { sea_surface_wave_height: values[i], swell_wave_height: 1.7 } } },
      })),
    } }, { headers: { 'Last-Modified': modified, Expires: 'Sat, 26 Dec 2026 12:00:00 GMT' } });
  const metWeek = () => Response.json({ properties: {
    meta: { units: { wind_speed: 'm/s', wind_from_direction: 'degrees', air_temperature: 'celsius' } },
    timeseries: [symbol(10, 'cloudy'), ...days.map(({ date }, i) => ({
      time: date + (i === 0 ? 'T11:00:00Z' : 'T12:00:00Z'),
      data: { instant: { details: { wind_speed: i, wind_from_direction: 0, air_temperature: -2 + i } },
        [i === 0 ? 'next_1_hours' : 'next_6_hours']: { summary: { symbol_code: 'fair_day' } } },
    }))],
  } });

  it('réutilise le ciel de la vignette et charge les sept Hs en une seule lecture à l’ouverture du planning', async () => {
    const { handler, fetcher, meteoFrance, authorize } = fixture();
    fetcher.mockImplementation(async url => isOcean(url) ? oceanWeek() : metWeek());
    await handler(request());
    expect(fetcher).toHaveBeenCalledOnce();
    expect(isOcean(fetcher.mock.calls[0][0])).toBe(false);
    const response = await handler(request(body, '?week=1'));
    expect(response.ok).toBe(true);
    const { results } = await response.json();
    expect(results).toHaveLength(7);
    expect(results[0]).toEqual({ date: '2026-12-26', time: '2026-12-26T11:00:00Z', symbol: 'fair_day',
      temperature: -2, direction: 0, windKnots: 0, hsMeters: 0 });
    expect(results[6]).toMatchObject({ date: '2027-01-01', symbol: 'fair_day', windKnots: expect.closeTo(11.66, 2), hsMeters: 3 });
    expect(fetcher).toHaveBeenCalledTimes(2);
    const [url, options] = fetcher.mock.calls[1];
    expect(url).toBe('https://api.met.no/weatherapi/oceanforecast/2.0/complete?lat=49.4153&lon=-5.0097');
    expect(new Headers(options?.headers).get('User-Agent')).toContain('https://www.bbtm.fr/');
    expect(options?.credentials).toBe('omit');
    expect(authorize).toHaveBeenCalledTimes(2);
    expect(authorize).toHaveBeenLastCalledWith('', point.transit);
    expect(meteoFrance).toHaveBeenCalledOnce();
    authorize.mockRejectedValueOnce(new Error('Revoked'));
    expect((await handler(request(body, '?week=1'))).ok).toBe(false);
  });

  it('garde les jours couverts quand une autre position de mission est indisponible', async () => {
    const { handler, fetcher, meteoFrance } = fixture(true);
    fetcher.mockImplementation(async url => String(url).includes('lat=48.24') ? new Response(null, { status: 503 }) : metWeek());
    const points = days.map((p, i) => i <= 3 ? p : { ...p, latitude: 48.244 });
    const response = await handler(request({ ...body, days: points }, '?week=1&preview=1', ''));
    expect((await response.json()).results).toHaveLength(4);
    expect(fetcher).toHaveBeenCalledTimes(4);
    expect(meteoFrance).not.toHaveBeenCalled();
  });

  it('n’utilise que la hauteur significative en mètres à la même échéance UTC que le vent', async () => {
    const ocean = oceanWeek('m', undefined, [1.1, '1.2', -2, 101, null, 0, 1.6]);
    const payload = await ocean.json();
    payload.properties.timeseries[0].time = days[0].date + 'T12:00:00Z';
    const read = createSkyReader(async url => isOcean(url) ? Response.json(payload) : metWeek());
    const rows = await read.week(days, now, new AbortController().signal);
    expect(rows.map(row => row.hsMeters)).toEqual([null, null, null, null, null, 0, 1.6]);
  });

  it('conserve le ciel et le vent si la maille marine manque, est distante ou si MET ne répond pas', async () => {
    for (const ocean of [oceanWeek('cm'), oceanWeek('m', [0, 48]), oceanWeek('m', []), Response.json({}),
      new Response(null, { status: 503 }), new Error('timeout')]) {
      const read = createSkyReader(async url => {
        if (!isOcean(url)) return metWeek();
        if (ocean instanceof Error) throw ocean;
        return ocean;
      });
      const rows = await read.week(days, now, new AbortController().signal);
      expect(rows).toHaveLength(7);
      expect(rows.every(row => row.hsMeters === null && row.windKnots !== null && row.symbol === 'fair_day')).toBe(true);
    }
  });

  it('partage les lectures simultanées, puis revalide la mer indépendamment du ciel après Expires', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(metWeek()).mockResolvedValueOnce(oceanWeek())
      .mockResolvedValueOnce(new Response(null, { status: 304 }));
    const read = createSkyReader(fetcher);
    const load = (offset: number) => read.week(days, now + offset, new AbortController().signal);
    await Promise.all([load(0), load(0)]);
    await load(3_600_000);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect((await load(2 * 3_600_000)).at(-1)?.hsMeters).toBe(3);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(isOcean(fetcher.mock.calls[2][0])).toBe(true);
    expect(new Headers(fetcher.mock.calls[2][1]?.headers).get('If-Modified-Since')).toBe(modified);
  });

  it('sert les sept zones distinctes en bornant le nombre de lectures en parallèle', async () => {
    let active = 0;
    let peak = 0;
    const fetcher = vi.fn<typeof fetch>(async url => {
      active++;
      peak = Math.max(peak, active);
      await Promise.resolve();
      active--;
      const value = Number(new URL(String(url)).searchParams.get('lat'));
      return isOcean(url) ? oceanWeek('m', [point.longitude, value]) : metWeek();
    });
    const read = createSkyReader(fetcher);
    const sites = days.map((p, i) => ({ ...p, latitude: p.latitude + i / 4 }));
    const rows = await read.week(sites, now, new AbortController().signal);
    expect(rows.map(row => row.hsMeters)).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3]);
    expect(peak).toBe(4);
    expect(fetcher).toHaveBeenCalledTimes(14);
  });

  it('limite les coordonnées et dates à la semaine de Paris dans le contexte autorisé du jour', async () => {
    const { handler, fetcher, authorize } = fixture();
    expect((await handler(request(body, '?week=1&preview=1', ''))).status).toBe(401);
    for (const payload of [point, { ...body, transit: { ...body.transit, date: '2026-12-25' } },
      { ...body, days: [] }, { ...body, days: [...days, days[0]] }, { ...body, days: [days[0], days[0]] },
      ...[{ date: '2027-01-02' }, { date: '2026-12-25' }, { latitude: null }, { longitude: 181 }].map(patch =>
        ({ ...body, days: [{ ...days[0], ...patch }] }))]) {
      expect((await handler(request(payload, '?week=1'))).status).toBe(400);
    }
    expect(authorize).not.toHaveBeenCalled();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('reste sur la date locale après le passage à l’heure d’été et ignore les mauvaises unités', async () => {
    const late = Date.parse('2026-03-29T21:21:00Z');
    const samples = ['2026-03-29T10:00:00Z', '2026-03-29T21:00:00Z', '2026-03-29T22:00:00Z', '2026-03-30T12:00:00Z'];
    const read = createSkyReader(async () => Response.json({ properties: { meta: { units: { wind_speed: 'km/h' } },
      timeseries: samples.map(time => ({ time, data: { next_6_hours: { summary: { symbol_code: 'rain' } },
        instant: { details: { wind_speed: 4 } } } })) } }));
    const result = await read.week(['2026-03-29', '2026-03-30'].map(date => ({ date, latitude: 49, longitude: 0 })),
      late, new AbortController().signal);
    expect(result.map(r => r.time)).toEqual([samples[1], samples[3]]);
    expect(result[0].windKnots).toBeNull();
    expect(await read(49, 0, late)).toBeUndefined();
  });
});
