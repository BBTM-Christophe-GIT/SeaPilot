import { APP_VERSION } from '../src/config/appVersion.js';

const HOUR = 3_600_000;
const LIMIT = 200;
const endpoint = 'https://api.met.no/weatherapi/locationforecast/2.0/compact';
// Locationforecast 2.0 retains the extra 's' in lightssleetshowersandthunder and lightssnowshowersandthunder.
const code = /^(?:clearsky|fair|partlycloudy|cloudy|fog|lights(?:sleet|snow)showersandthunder|(?:light|heavy)?(?:rain|sleet|snow)(?:showers)?(?:andthunder)?)(?:_(?:day|night|polartwilight))?$/;
type Sky = { time: string; symbol: string };
type Series = { expires: number; modified?: string; hours: Sky[] };
type Forecast = { properties?: { timeseries?: { time?: string; data?: { next_1_hours?: { summary?: { symbol_code?: string } } } }[] } };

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
    const hours: Sky[] = [];
    for (const row of raw?.properties?.timeseries ?? []) {
      const time = row?.time;
      const symbol = row?.data?.next_1_hours?.summary?.symbol_code;
      if (typeof time !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:00:00Z$/.test(time) ||
        typeof symbol !== 'string' || !code.test(symbol)) continue;
      hours.push({ time, symbol });
      if (hours.length >= 48) break;
    }
    return { expires, hours, modified: response.headers.get('Last-Modified') ?? undefined };
  }

  return async (latitude: number, longitude: number, now: number): Promise<Sky | undefined> => {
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
    // next_1_hours covers [time, time + one hour). Do not use tomorrow's or yesterday's sky.
    const current = Math.floor(now / HOUR) * HOUR;
    return series.hours.find(row => Date.parse(row.time) === current);
  };
}
