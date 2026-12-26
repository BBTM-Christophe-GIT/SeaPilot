import { APP_VERSION } from '../src/config/appVersion.js';
import { isSeaOperationTransitRequestContext, seaOperationEtaUtc, seaOperationForecastGrid,
  SEA_OPERATION_MARINE_SEARCH_KM } from '../src/features/seaOperations/seaOperationWeatherModel.js';

const HOUR = 3_600_000;
const LIMIT = 200;
// Reserve the existing ten sky requests per second, plus up to seven marine sites.
// Together these stay below MET Norway's 20/s ceiling per application.
const products = {
  sky: { path: 'locationforecast/2.0/compact', digits: 2, perSecond: 10, timeout: 4_000, ttl: 3 * HOUR },
  ocean: { path: 'oceanforecast/2.0/complete', digits: 4, perSecond: 7, timeout: 1_500, ttl: HOUR / 2 },
};
type Product = keyof typeof products;
// Locationforecast 2.0 retains the extra 's' in lightssleetshowersandthunder and lightssnowshowersandthunder.
const code = /^(?:clearsky|fair|partlycloudy|cloudy|fog|lights(?:sleet|snow)showersandthunder|(?:light|heavy)?(?:rain|sleet|snow)(?:showers)?(?:andthunder)?)(?:_(?:day|night|polartwilight))?$/;
type Sky = { time: string; symbol: string };
type Hour = { time: string; symbol: string | null; hourly: boolean; windKnots: number | null;
  temperature: number | null; direction: number | null };
type Series = { expires: number; modified?: string; hours?: Hour[]; heights?: Map<string, number> };
type Summary = { summary?: { symbol_code?: string } };
type Forecast = { geometry?: { type?: string; coordinates?: unknown[] };
  properties?: { meta?: { units?: Record<string, string> }; timeseries?: { time?: string; data?: {
  instant?: { details?: Record<string, unknown> }; next_1_hours?: Summary; next_6_hours?: Summary;
} }[] } };
type Place = { date: string; latitude: number; longitude: number };
const paris = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' });

export function parseSkyWeek(body: { transit?: unknown; days?: unknown }, now: number) {
  const { transit, days } = body;
  if (!isSeaOperationTransitRequestContext(transit) || transit.date !== paris.format(now)
    || !Array.isArray(days) || !days.length || days.length > 7 || Object.keys(body).length !== 2) throw new Error('Invalid forecast');
  const first = Date.parse(transit.date);
  const dates = new Set<string>();
  const places: Place[] = days.map(({ date, latitude, longitude }) => {
    if (!isSeaOperationTransitRequestContext({ date, vesselId: transit.vesselId }) || dates.has(date)
      || Date.parse(date) < first || Date.parse(date) > first + 6 * 24 * HOUR
      || !Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180) {
      throw new Error('Invalid forecast date or position');
    }
    dates.add(date);
    return { date, latitude, longitude };
  });
  return { transit, projectId: '', days: places };
}

function reading(value: unknown, min: number, max: number) {
  return typeof value === 'number' && value >= min && value <= max ? value : null;
}

function utcHour(time: unknown): time is string {
  return typeof time === 'string' && /^\d{4}-\d\d-\d\dT\d\d:00:00Z$/.test(time) && Number.isFinite(Date.parse(time));
}

// Oceanforecast reports significant wave height, not just swell. Inland sites can
// return an empty series. Reject a distant offshore cell even if it has data.
// https://docs.api.met.no/doc/oceanforecast/datamodel
function oceanHeights(raw: Forecast, latitude: number, longitude: number) {
  const heights = new Map<string, number>();
  const cell = raw?.geometry?.coordinates;
  if (raw?.geometry?.type !== 'Point' || !Array.isArray(cell) || raw.properties?.meta?.units?.sea_surface_wave_height !== 'm') return heights;
  const lat = reading(cell[1], -90, 90);
  const lon = reading(cell[0], -180, 180);
  if (lat === null || lon === null || seaOperationForecastGrid({ latitude, longitude }, lat, lon).distanceKm > SEA_OPERATION_MARINE_SEARCH_KM) return heights;
  for (const row of raw.properties.timeseries ?? []) {
    const height = reading(row?.data?.instant?.details?.sea_surface_wave_height, 0, 100);
    if (height !== null && utcHour(row?.time)) heights.set(row.time, height);
    if (heights.size >= 241) break;
  }
  return heights;
}

// Keep one real instant near Paris noon (or the current hour when noon has passed).
// At long range the provider publishes six-hour steps, including six-hour symbols.
function daily(hours: Hour[], date: string, now: number) {
  const current = Math.floor(now / HOUR) * HOUR;
  const target = Math.max(Date.parse(seaOperationEtaUtc(date + 'T12:00')), current);
  let best: Hour | undefined;
  let distance = 3 * HOUR;
  for (const row of hours) {
    const at = Date.parse(row.time);
    if (at < current || Math.abs(at - target) > distance || paris.format(at) !== date) continue;
    best = row;
    distance = Math.abs(at - target);
  }
  if (!best) return;
  const { time, symbol, windKnots, direction, temperature } = best;
  return { date, time, symbol, windKnots, direction, temperature };
}

// Shared, bounded MET Norway cache. Each product has its own URL, all respect the same Retry-After.
// https://api.met.no/weatherapi/locationforecast/2.0/documentation
export function createSkyReader(fetcher?: typeof fetch) {
  const cache = new Map<string, Series>();
  const pending = new Map<string, Promise<Series>>();
  let blockedUntil = 0;
  const starts: Record<Product, number[]> = { sky: [], ocean: [] };

  async function download(product: Product, url: string, latitude: number, longitude: number, now: number, previous?: Series): Promise<Series> {
    const headers = new Headers({ 'User-Agent': `SeaPilot/${APP_VERSION} (+https://www.bbtm.fr/)`, 'Accept-Encoding': 'gzip, deflate' });
    if (previous?.modified) headers.set('If-Modified-Since', previous.modified);
    const response = await (fetcher ?? fetch)(url, { headers, credentials: 'omit', redirect: 'follow',
      cache: 'no-store', signal: AbortSignal.timeout(products[product].timeout) });
    const expires = Math.max(now + products[product].ttl, Date.parse(response.headers.get('Expires') ?? '') || 0);
    if (response.status === 304 && previous) return { ...previous, expires };
    if (response.status === 429) {
      const after = response.headers.get('Retry-After') ?? '';
      const retryAt = /^\d+$/.test(after) ? now + Number(after) * 1000 : Date.parse(after);
      blockedUntil = Math.max(blockedUntil, now + 60_000, retryAt || 0);
    }
    if (!response.ok) return { expires: now + 60_000 };
    const raw = await response.json() as Forecast;
    const modified = response.headers.get('Last-Modified') ?? undefined;
    if (product === 'ocean') return { expires, modified, heights: oceanHeights(raw, latitude, longitude) };
    const hours: Hour[] = [];
    const units = raw?.properties?.meta?.units;
    for (const row of raw?.properties?.timeseries ?? []) {
      const time = row?.time;
      if (!utcHour(time)) continue;
      const details = row.data?.instant?.details;
      const speed = units?.wind_speed === 'm/s' ? reading(details?.wind_speed, 0, 150) : null;
      const direction = units?.wind_from_direction === 'degrees' ? reading(details?.wind_from_direction, 0, 360) : null;
      const temperature = units?.air_temperature === 'celsius' ? reading(details?.air_temperature, -100, 70) : null;
      const hourly = row.data?.next_1_hours?.summary?.symbol_code;
      const value = hourly ?? row.data?.next_6_hours?.summary?.symbol_code;
      const symbol = typeof value === 'string' && code.test(value) ? value : null;
      if (!symbol && speed === null && temperature === null) continue;
      hours.push({ time, symbol, hourly: !!hourly, temperature, direction, windKnots: speed === null ? null : speed * 3600 / 1852 });
      if (hours.length >= 192) break;
    }
    return { expires, hours, modified };
  }

  async function seriesFor(product: Product, latitude: number, longitude: number, now: number) {
    const { path, digits, perSecond } = products[product];
    const url = `https://api.met.no/weatherapi/${path}?lat=${latitude.toFixed(digits)}&lon=${longitude.toFixed(digits)}`;
    let series = cache.get(url);
    if (!series || series.expires <= now) {
      let reading = pending.get(url);
      if (!reading) {
        const recent = starts[product];
        while (recent.length && recent[0] <= now - 1000) recent.shift();
        if (now < blockedUntil || recent.length >= perSecond || pending.size >= 4) return;
        if (!series && cache.size + pending.size >= LIMIT) {
          for (const [key, entry] of cache) if (entry.expires <= now && !pending.has(key)) cache.delete(key);
          if (cache.size + pending.size >= LIMIT) return;
        }
        recent.push(now);
        reading = download(product, url, latitude, longitude, now, series).catch(() => ({ expires: now + 60_000 }))
          .then(result => { cache.set(url, result); return result; }).finally(() => pending.delete(url));
        pending.set(url, reading);
      }
      series = await reading;
    }
    return series;
  }

  async function currentSky(latitude: number, longitude: number, now: number): Promise<Sky | undefined> {
    const hours = (await seriesFor('sky', latitude, longitude, now))?.hours;
    // next_1_hours covers [time, time + one hour). Do not use tomorrow's or yesterday's sky.
    const current = Math.floor(now / HOUR) * HOUR;
    const row = hours?.find(row => row.hourly && Date.parse(row.time) === current);
    return row?.symbol ? { time: row.time, symbol: row.symbol } : undefined;
  }

  async function week(days: Place[], now: number, signal: AbortSignal) {
    // Two sites at a time keep sky and ocean reads parallel within the four-request limit.
    // Only the week view needs ocean data. Ships at the same site share both series.
    const results = [];
    for (let i = 0; i < days.length && !signal.aborted; i += 2) {
      const slice = await Promise.all(days.slice(i, i + 2).map(async ({ date, latitude, longitude }) => {
        const [sky, ocean] = await Promise.all([
          seriesFor('sky', latitude, longitude, now), seriesFor('ocean', latitude, longitude, now),
        ]);
        const row = sky?.hours && daily(sky.hours, date, now);
        return row && { ...row, hsMeters: ocean?.heights?.get(row.time) ?? null };
      }));
      for (const row of slice) if (row) results.push(row);
    }
    return results;
  }
  return Object.assign(currentSky, { week });
}
