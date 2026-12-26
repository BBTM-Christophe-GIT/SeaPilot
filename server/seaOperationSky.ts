import { APP_VERSION } from '../src/config/appVersion.js';
import { isSeaOperationTransitRequestContext, seaOperationEtaUtc } from '../src/features/seaOperations/seaOperationWeatherModel.js';

const HOUR = 3_600_000;
const LIMIT = 200;
const endpoint = 'https://api.met.no/weatherapi/locationforecast/2.0/compact';
// Locationforecast 2.0 retains the extra 's' in lightssleetshowersandthunder and lightssnowshowersandthunder.
const code = /^(?:clearsky|fair|partlycloudy|cloudy|fog|lights(?:sleet|snow)showersandthunder|(?:light|heavy)?(?:rain|sleet|snow)(?:showers)?(?:andthunder)?)(?:_(?:day|night|polartwilight))?$/;
type Sky = { time: string; symbol: string };
type Hour = { time: string; symbol: string | null; hourly: boolean; windKnots: number | null;
  temperature: number | null; direction: number | null };
type Series = { expires: number; modified?: string; hours: Hour[] };
type Summary = { summary?: { symbol_code?: string } };
type Forecast = { properties?: { meta?: { units?: Record<string, string> }; timeseries?: { time?: string; data?: {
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

// MET Norway Locationforecast compact. Keep the hourly symbols, never identifiers or precise positions.
// https://api.met.no/weatherapi/locationforecast/2.0/documentation
export function createSkyReader(fetcher?: typeof fetch) {
  const cache = new Map<string, Series>();
  const pending = new Map<string, Promise<Series>>();
  let blockedUntil = 0;
  const starts: number[] = [];

  async function download(url: string, now: number, previous?: Series): Promise<Series> {
    const headers = new Headers({ 'User-Agent': `SeaPilot/${APP_VERSION} (+https://www.bbtm.fr/)`, 'Accept-Encoding': 'gzip, deflate' });
    if (previous?.modified) headers.set('If-Modified-Since', previous.modified);
    const response = await (fetcher ?? fetch)(url, { headers, credentials: 'omit', redirect: 'follow', cache: 'no-store', signal: AbortSignal.timeout(4_000) });
    const expires = Math.max(now + 3 * HOUR, Date.parse(response.headers.get('Expires') ?? '') || 0);
    if (response.status === 304 && previous) return { ...previous, expires };
    if (response.status === 429) {
      const after = response.headers.get('Retry-After') ?? '';
      const retryAt = /^\d+$/.test(after) ? now + Number(after) * 1000 : Date.parse(after);
      blockedUntil = Math.max(blockedUntil, now + 60_000, retryAt || 0);
    }
    if (!response.ok) return { expires, hours: [] };
    const raw = await response.json() as Forecast;
    const hours: Hour[] = [];
    const units = raw?.properties?.meta?.units;
    for (const row of raw?.properties?.timeseries ?? []) {
      const time = row?.time;
      if (typeof time !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:00:00Z$/.test(time) ||
        !Number.isFinite(Date.parse(time))) continue;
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
    return { expires, hours, modified: response.headers.get('Last-Modified') ?? undefined };
  }

  async function seriesFor(latitude: number, longitude: number, now: number) {
    const url = `${endpoint}?lat=${latitude.toFixed(2)}&lon=${longitude.toFixed(2)}`;
    let series = cache.get(url);
    if (!series || series.expires <= now) {
      let reading = pending.get(url);
      if (!reading) {
        while (starts.length && starts[0] <= now - 1000) starts.shift();
        if (now < blockedUntil || starts.length >= 10 || pending.size >= 4) return;
        if (!series && cache.size + pending.size >= LIMIT) {
          for (const [key, entry] of cache) if (entry.expires <= now && !pending.has(key)) cache.delete(key);
          if (cache.size + pending.size >= LIMIT) return;
        }
        starts.push(now);
        reading = download(url, now, series).catch(() => ({ expires: now + 60_000, hours: [] }))
          .then(result => { cache.set(url, result); return result; }).finally(() => pending.delete(url));
        pending.set(url, reading);
      }
      series = await reading;
    }
    return series.hours;
  }

  async function currentSky(latitude: number, longitude: number, now: number): Promise<Sky | undefined> {
    const hours = await seriesFor(latitude, longitude, now);
    // next_1_hours covers [time, time + one hour). Do not use tomorrow's or yesterday's sky.
    const current = Math.floor(now / HOUR) * HOUR;
    const row = hours?.find(row => row.hourly && Date.parse(row.time) === current);
    return row?.symbol ? { time: row.time, symbol: row.symbol } : undefined;
  }

  async function week(days: Place[], now: number, signal: AbortSignal) {
    // The series has already been requested by the vessel tile in the common case.
    // Bound parallel reads of different mission sites, sharing the same cache and quota.
    const results = [];
    for (let i = 0; i < days.length && !signal.aborted; i += 3) {
      const slice = await Promise.all(days.slice(i, i + 3).map(async ({ date, latitude, longitude }) => {
        const hours = await seriesFor(latitude, longitude, now);
        return hours && daily(hours, date, now);
      }));
      for (const row of slice) if (row) results.push(row);
    }
    return results;
  }
  return Object.assign(currentSky, { week });
}
