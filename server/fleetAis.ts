import { APP_VERSION } from '../src/config/appVersion.js';
import { vesselMmsi, type AisProvider } from '../src/features/fleet/vesselMmsi.js';

export interface AisPosition {
  mmsi: string;
  latitude: number;
  longitude: number;
  observed_at: string;
  provider: AisProvider;
}

interface Options {
  kplerKey?: string;
  marineTrafficKey?: string;
  vesselFinderKey?: string;
  fetcher?: typeof fetch;
  signal: AbortSignal;
  now?: number;
}

const earliestReport = Date.UTC(2000, 0, 1);
const concurrent = 2;

export function fleetAisMmsis(values: readonly string[]) {
  return new Set(values.map(vesselMmsi).filter(mmsi => mmsi !== undefined));
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// MarineTraffic v9 serializes coordinates as decimal strings, including zero.
function decimal(value: unknown) {
  return typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value) ? Number(value) : value;
}

function position(provider: AisPosition['provider'], mmsi: string, latitude: unknown, longitude: unknown,
  timestamp: unknown, now = Date.now()): AisPosition | undefined {
  if (typeof latitude !== 'number' || typeof longitude !== 'number' ||
    !Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180 ||
    (latitude === 0 && longitude === 0) || typeof timestamp !== 'string') return;

  // VesselFinder documents "YYYY-MM-DD hh:mm:ss UTC". Never parse local time on the host.
  const utc = provider === 'vesselfinder'
    ? timestamp.replace(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d) UTC$/, '$1T$2Z') : timestamp;
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/.test(utc)) return;
  const time = Date.parse(utc);
  if (!Number.isFinite(time) || time > now || time < earliestReport) return;
  const observed_at = new Date(time).toISOString();
  if (observed_at.slice(0, 19) !== utc.slice(0, 19)) return;
  return { mmsi, latitude, longitude, observed_at, provider };
}

/** A server-only read. A vessel outside coverage can have no report at all.
 * Failed counts requested vessels whose provider could not be queried, including deferred ones. */
export async function collectFleetAis(mmsis: string[], options: Options) {
  // Validate time after receipt. A vessel may report while the request is in flight.
  const { fetcher = fetch, signal, now } = options;
  const requested = fleetAisMmsis(mmsis);
  const ids = [...requested];
  const latest = new Map<string, AisPosition>();
  const userAgent = 'SeaPilot/' + APP_VERSION;
  let failed = 0;
  let rateLimited = false;

  function keep(point: AisPosition | undefined) {
    if (!point || !requested.has(point.mmsi)) return;
    const previous = latest.get(point.mmsi);
    if (!previous || previous.observed_at < point.observed_at) latest.set(point.mmsi, point);
  }

  async function get(url: string, init: RequestInit): Promise<unknown> {
    const response = await fetcher(url, { ...init, credentials: 'omit', cache: 'no-store', redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(5_000)]) });
    if (response.status === 429) rateLimited = true;
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('AIS request failed');
    }
    return response.json();
  }

  async function shiptrail(mmsi: string) {
    const payload = await get('https://shiptrail.io/mcp', {
      method: 'POST',
      headers: { 'User-Agent': userAgent, Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call',
        params: { name: 'get_ship', arguments: { mmsi: Number(mmsi) } } }),
    });
    if (!record(payload) || payload.jsonrpc !== '2.0' || payload.id !== 1 || !record(payload.result) || payload.error) {
      throw new Error('Invalid AIS response');
    }
    const result = payload.result;
    // Shiptrail reports unknown MMSIs as isError. Do not consume free-form text or any other content.
    if (result.isError === true) return;
    const ship = result.structuredContent;
    if (!record(ship) || ship.mmsi !== Number(mmsi)) throw new Error('Invalid AIS identity');
    if (record(ship.position)) {
      const { lat, lon, at } = ship.position;
      keep(position('shiptrail', mmsi, lat, lon, at, now));
    }
  }

  async function kpler(key: string) {
    // Only validated ship MMSIs enter this ECQL filter. Never query the unfiltered feed.
    const data = await get('https://api.kpler.com/v2/maritime/ais-latest', {
      method: 'POST',
      headers: { 'User-Agent': userAgent, Authorization: 'Basic ' + key, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ filter: 'mmsi IN (' + ids.join(',') + ')', format: 'json', fields: 'mmsi,latitude,longitude,posDt' }),
    });
    if (!record(data) || data.type !== 'FeatureCollection' || !Array.isArray(data.features)) throw new Error('Invalid AIS feed');
    for (const feature of data.features) {
      if (!record(feature) || feature.type !== 'Feature' || !record(feature.properties)) continue;
      const { mmsi, latitude, longitude, posDt } = feature.properties;
      if (typeof mmsi !== 'number' && typeof mmsi !== 'string') continue;
      // posDt is the radio report time, not the database insertion time or response time.
      const geometry = feature.geometry;
      if (latitude == null && longitude == null && record(geometry) && geometry.type === 'Point' && Array.isArray(geometry.coordinates)) {
        const [lon, lat] = geometry.coordinates;
        keep(position('kpler', String(mmsi), lat, lon, posDt, now));
      } else {
        keep(position('kpler', String(mmsi), latitude, longitude, posDt, now));
      }
    }
  }

  async function marineTraffic(key: string) {
    // This subscription selects the fleet at MarineTraffic. Never log the URL containing the key.
    if (!/^[\da-f]{40}$/i.test(key)) throw new Error('Invalid MarineTraffic key');
    const data = await get('https://services.marinetraffic.com/api/exportvessels/' + key + '?v=9&protocol=jsono&timespan=1440',
      { method: 'GET', headers: { 'User-Agent': userAgent, Accept: 'application/json' } });
    if (record(data) && data.ERROR_CODE != null) {
      rateLimited = ['5', '1r'].includes(String(data.ERROR_CODE));
      throw new Error('MarineTraffic request failed');
    }
    if (!record(data) || !Array.isArray(data.DATA)) throw new Error('Invalid AIS feed');
    for (const row of data.DATA) {
      if (!record(row) || (typeof row.MMSI !== 'number' && typeof row.MMSI !== 'string')) continue;
      keep(position('marinetraffic', String(row.MMSI), decimal(row.LAT), decimal(row.LON), row.TIMESTAMP, now));
    }
    // The subscribed BBTM fleet fits in one page. Flag incomplete results rather than spending extra calls.
    if (record(data.METADATA) && data.METADATA.CURSOR) failed = requested.size - latest.size;
  }

  async function vesselFinder(key: string) {
    const params = new URLSearchParams({ userkey: key });
    const data = await get('https://api.vesselfinder.com/vesselslist?' + params,
      { method: 'GET', headers: { 'User-Agent': userAgent, Accept: 'application/json' } });
    if (!Array.isArray(data)) {
      if (record(data) && data.error === 'Too frequent requests!') rateLimited = true;
      throw new Error('Invalid AIS list');
    }
    for (const row of data) {
      if (!record(row) || !record(row.AIS)) continue;
      const { MMSI, LATITUDE, LONGITUDE, TIMESTAMP } = row.AIS;
      if (typeof MMSI === 'number' || typeof MMSI === 'string') {
        keep(position('vesselfinder', String(MMSI), LATITUDE, LONGITUDE, TIMESTAMP, now));
      }
    }
  }

  const kplerKey = options.kplerKey?.trim();
  const marineTrafficKey = options.marineTrafficKey?.trim();
  const vesselFinderKey = options.vesselFinderKey?.trim();
  if (signal.aborted) failed = ids.length;
  else if (ids.length && (kplerKey || marineTrafficKey || vesselFinderKey)) {
    // A configured feed is exclusive. Never send its key or the fleet to another service on error.
    try {
      if (kplerKey) await kpler(kplerKey);
      else if (marineTrafficKey) await marineTraffic(marineTrafficKey);
      else if (vesselFinderKey) await vesselFinder(vesselFinderKey);
    } catch {
      failed = ids.length;
    }
  } else {
    // Shiptrail allows four concurrent requests and a burst of 120 units (two per get_ship).
    for (let i = 0; i < ids.length; i += concurrent) {
      if (rateLimited || signal.aborted) {
        failed += ids.length - i;
        break;
      }
      const batch = ids.slice(i, i + concurrent);
      const results = await Promise.allSettled(batch.map(shiptrail));
      failed += results.filter(result => result.status === 'rejected').length;
    }
  }
  return { positions: [...latest.values()], failed, rateLimited };
}
