import { createClient } from '@supabase/supabase-js';
import { missingSeaForecast, isSeaOperationTransitRequestContext, loadSeaOperationForecast, sameSeaOperationTransitContext, SEA_WEATHER_BATCH_MAX, seaWeatherHour,
  SEA_METEO_FRANCE_SOURCE_URL, seaOperationEtaUtc,
  validateSeaOperationWeatherInput, type SeaOperationTransitRequestContext, type SeaOperationWaypointWeather } from '../src/features/seaOperations/seaOperationWeatherModel.js';
import { loadMeteoFranceForecast, loadMeteoFranceForecasts } from '../server/seaOperationMeteoFrance.js';
import { createSkyReader, parseSkyWeek } from '../server/seaOperationSky.js';

type Json = Record<string, unknown>;
interface Backend { user: () => Promise<string | null>; authorize: (projectId: string, transit?: SeaOperationTransitRequestContext) => Promise<void> }
interface Dependencies { getEnv: (name: string) => string | undefined; backend: (jwt: string) => Backend; fetcher?: typeof fetch; now?: () => number;
  meteoFrance?: typeof loadMeteoFranceForecast; meteoFranceBatch?: typeof loadMeteoFranceForecasts }
const HEADERS = { 'Cache-Control': 'private, no-store', 'Pragma': 'no-cache', 'X-Content-Type-Options': 'nosniff' };
class WeatherError extends Error {
  status: number;
  constructor(status: number, code: string) { super(code); this.status = status; }
}

function parseRequest(text: string) {
  const body = JSON.parse(text);
  const batch = Array.isArray(body?.points);
  if (!batch && text.length > 4096) throw new WeatherError(413, 'WEATHER_INVALID_REQUEST');
  if (batch && (!body.points.length || body.points.length > SEA_WEATHER_BATCH_MAX || Object.keys(body).length !== 1))
    throw new WeatherError(400, 'WEATHER_INVALID_REQUEST');
  const raw: unknown[] = batch ? body.points : [body];
  const points = raw.map(validateSeaOperationWeatherInput);
  const first = points[0];
  const hour = seaWeatherHour(first.eta);
  if (new Set(points.map(point => point.pointId)).size !== points.length || points.some(point =>
    point.projectId !== first.projectId || !sameSeaOperationTransitContext(point.transit, first.transit) || seaWeatherHour(point.eta) !== hour))
    throw new WeatherError(400, 'WEATHER_INVALID_REQUEST');
  return { batch, points, transit: first.transit, projectId: first.projectId };
}

/** Per-instance limits bound cost; no caller may supply provider hosts or API credentials. */
export function createSeaOperationWeatherGateway(deps: Dependencies) {
  const now = deps.now ?? Date.now;
  const readSky = createSkyReader(deps.fetcher);
  const cache = new Map<string, { expires: number; result: SeaOperationWaypointWeather }>();
  const users = new Map<string, { expires: number; count: number }>();
  let running = 0;
  return async (request: Request): Promise<Response> => {
    const response = (value: unknown, status = 200) => Response.json(value, { status, headers: HEADERS });
    if (request.method !== 'POST') return new Response(null, { status: 405, headers: { ...HEADERS, Allow: 'POST' } });
    try {
      const origin = request.headers.get('origin');
      if (origin && origin !== new URL(request.url).origin || request.headers.get('sec-fetch-site') === 'cross-site') throw new WeatherError(403, 'WEATHER_ACCESS_DENIED');
      // Only a server-controlled Vercel preview may expose public forecast data to the demo.
      const demo = deps.getEnv('VERCEL_ENV') === 'preview' && new URL(request.url).searchParams.get('preview') === '1';
      const jwt = /^Bearer ([^\s]{1,16384})$/.exec(request.headers.get('authorization') || '')?.[1];
      if (!jwt && !demo) throw new WeatherError(401, 'WEATHER_AUTHENTICATION_REQUIRED');
      if (!/^(application\/json)(;|$)/i.test(request.headers.get('content-type') || '')) throw new WeatherError(400, 'WEATHER_INVALID_REQUEST');
      if (Number(request.headers.get('content-length')) > 65536) throw new WeatherError(413, 'WEATHER_INVALID_REQUEST');
      const text = await request.text();
      if (text.length > 65536) throw new WeatherError(413, 'WEATHER_INVALID_REQUEST');
      let parsed;
      try {
        parsed = new URL(request.url).searchParams.get('week') === '1' ? parseSkyWeek(JSON.parse(text), now()) : parseRequest(text);
      } catch (error) {
        if (error instanceof WeatherError) throw error;
        throw new WeatherError(400, 'WEATHER_INVALID_REQUEST');
      }
      let userId = 'public-preview';
      if (!demo) {
        const backend = deps.backend(jwt!);
        const actorId = await backend.user();
        if (!actorId) throw new WeatherError(401, 'WEATHER_AUTHENTICATION_REQUIRED');
        userId = actorId;
        if (parsed.transit) await backend.authorize('', parsed.transit);
        else await backend.authorize(parsed.projectId);
      }
      const provider = deps.getEnv('SEA_OPERATION_WEATHER_PROVIDER') || 'meteo-france';
      const key = deps.getEnv('OPEN_METEO_API_KEY')?.trim();
      if (!['meteo-france', 'open-meteo'].includes(provider) || provider === 'open-meteo' && !key) throw new WeatherError(503, 'WEATHER_NOT_CONFIGURED');
      // Commercial requests stay individually metered. The client resumes using the single-point endpoint.
      if ('batch' in parsed && parsed.batch && provider === 'open-meteo') throw new WeatherError(422, 'WEATHER_SINGLE_ONLY');
      for (const [id, entry] of users) if (entry.expires <= now()) users.delete(id);
      const rate = users.get(userId) ?? { expires: now() + 60_000, count: 0 };
      if (rate.count++ >= 30) return Response.json({ error: 'WEATHER_RATE_LIMIT' }, { status: 429,
        headers: { ...HEADERS, 'Retry-After': String(Math.max(1, Math.ceil((rate.expires - now()) / 1000))) } });
      users.set(userId, rate);
      if (users.size > 512) users.delete(users.keys().next().value!);
      if ('days' in parsed) return response({ results: await readSky.week(parsed.days, now(), request.signal) });
      const { points, batch } = parsed;
      const point = points[0];
      for (const [id, entry] of cache) if (entry.expires <= now()) cache.delete(id);
      const results: SeaOperationWaypointWeather[] = [];
      const missing = points.flatMap((item, index) => {
        const cacheKey = `${provider}:${item.latitude},${item.longitude},${item.eta}`;
        const cached = cache.get(cacheKey);
        if (!cached) return [{ item, index, cacheKey }];
        results[index] = { ...cached.result, pointId: item.pointId };
        return [];
      });
      if (missing.length && running >= 4) throw new WeatherError(503, 'WEATHER_BUSY');
      // Only a current, single vessel request may opt into the sky illustration.
      // Authorization, quotas and marine cache keys remain identical to the register.
      const instant = now();
      const sky = !batch && point.transit && new URL(request.url).searchParams.get('sky') === '1'
        && Math.abs(Date.parse(seaOperationEtaUtc(point.eta)) - instant) < 3_600_000 && !request.signal.aborted
        ? readSky(point.latitude, point.longitude, instant) : undefined;
      if (missing.length) {
        running += 1;
        const options = { fetcher: deps.fetcher, now: now(), signal: request.signal };
        try {
          const fresh = provider === 'open-meteo'
            ? [await loadSeaOperationForecast(point, { ...options, key })]
            : batch ? await (deps.meteoFranceBatch ?? loadMeteoFranceForecasts)(missing.map(entry => entry.item), options)
              : [await (deps.meteoFrance ?? loadMeteoFranceForecast)(point, options)];
          missing.forEach(({ index, cacheKey }, i) => {
            const result = fresh[i];
            results[index] = result;
            if (!missingSeaForecast(result).length) {
              cache.set(cacheKey, { expires: Math.min(now() + 15 * 60_000, Date.parse(result.etaUtc)), result });
              if (cache.size > SEA_WEATHER_BATCH_MAX) cache.delete(cache.keys().next().value!);
            }
          });
        } catch (error) {
          const conditions = await sky;
          if (!conditions || request.signal.aborted) throw error;
          // A sky-only response must never be stored as a successful marine forecast.
          const message = 'Prévision marine indisponible.';
          return response({ pointId: point.pointId, latitude: point.latitude, longitude: point.longitude,
            etaUtc: seaOperationEtaUtc(point.eta), fetchedAt: new Date(instant).toISOString(), sky: conditions,
            wind: null, waves: null, windMessage: message, wavesMessage: message,
            attribution: provider === 'meteo-france' ? 'Météo-France' : 'Open-Meteo',
            sourceUrl: provider === 'meteo-france' ? SEA_METEO_FRANCE_SOURCE_URL : 'https://open-meteo.com/en/docs/marine-weather-api' });
        } finally { running -= 1; }
      }
      return response(batch ? { results } : sky ? { ...results[0], sky: await sky } : results[0]);
    } catch (error) {
      return response({ error: error instanceof WeatherError ? error.message : 'WEATHER_SERVICE_UNAVAILABLE' }, error instanceof WeatherError ? error.status : 502);
    }
  };
}

const handler = createSeaOperationWeatherGateway({ getEnv: (name) => process.env[name], backend: (jwt) => {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) throw new WeatherError(503, 'WEATHER_AUTH_NOT_CONFIGURED');
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${jwt}` } } });
  return {
    user: async () => {
      const result = await fetch(`${url.replace(/\/+$/, '')}/auth/v1/user`, { headers: { apikey: key, Authorization: `Bearer ${jwt}` },
        redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(10_000) });
      if (!result.ok) return null;
      const user = await result.json() as Json;
      return typeof user.id === 'string' && /^[a-f0-9-]{36}$/i.test(user.id) ? user.id : null;
    },
    authorize: async (projectId, transit) => {
      if (transit !== undefined) {
        if (projectId !== '' || !isSeaOperationTransitRequestContext(transit)) throw new WeatherError(403, 'WEATHER_ACCESS_DENIED');
        const result = await client.rpc('sea_operation_vessel_context', { p_date: transit.date, p_vessel_id: transit.vesselId }).abortSignal(AbortSignal.timeout(10_000));
        if (result.error) throw new WeatherError(result.error.code === '42501' ? 403 : 502, result.error.code === '42501' ? 'WEATHER_ACCESS_DENIED' : 'WEATHER_SERVICE_UNAVAILABLE');
        const context = result.data as Json | null;
        if (!context || Array.isArray(context) || context.date !== transit.date || context.vesselId !== transit.vesselId) throw new WeatherError(403, 'WEATHER_ACCESS_DENIED');
        return;
      }
      const result = await client.rpc('sea_operation_project_documents', { p_project_id: projectId }).abortSignal(AbortSignal.timeout(10_000));
      if (result.error) throw new WeatherError(result.error.code === '42501' ? 403 : 502, result.error.code === '42501' ? 'WEATHER_ACCESS_DENIED' : 'WEATHER_SERVICE_UNAVAILABLE');
      if (!Array.isArray(result.data)) throw new WeatherError(403, 'WEATHER_ACCESS_DENIED');
    },
  };
} });
export const config = { maxDuration: 60 };
export default { fetch: handler };
