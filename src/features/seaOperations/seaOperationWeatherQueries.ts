import type { SupabaseClient } from '@supabase/supabase-js';
import { isSeaPilotPreviewDeployment } from '../preview/previewMode';
import { isSeaOperationWaypointWeather, loadSeaOperationForecast, seaOperationEtaUtc, validateSeaOperationWeatherInput, type SeaOperationWeatherInput, type SeaOperationWaypointWeather } from './seaOperationWeatherModel';
export type { SeaOperationWeatherInput, SeaOperationWaypointWeather, SeaOperationTransitRequestContext } from './seaOperationWeatherModel';

const messages: Record<string, string> = {
  WEATHER_NOT_CONFIGURED: 'Le service météo n’est pas encore activé. Contactez l’Armement.',
  WEATHER_ACCESS_DENIED: 'Vous n’avez pas accès à la météo de ce projet.',
  WEATHER_AUTHENTICATION_REQUIRED: 'Reconnectez-vous pour consulter la météo.',
  WEATHER_RATE_LIMIT: 'Trop de demandes météo. Réessayez dans une minute.',
  WEATHER_BUSY: 'Le service météo est occupé. Réessayez dans un instant.',
  WEATHER_SERVICE_UNAVAILABLE: 'Le service météo est temporairement indisponible. Réessayez.',
};

export class WeatherRequestError extends Error {
  code: string;
  retryMs?: number;
  constructor(code: string, retryMs?: number) {
    super(messages[code] || 'La météo du point est indisponible. Réessayez.');
    this.code = code;
    this.retryMs = retryMs;
  }
}

interface WeatherOptions { signal?: AbortSignal; preview?: boolean; sky?: boolean }

export async function fetchSeaOperationWaypointWeather(client: SupabaseClient, input: SeaOperationWeatherInput,
  options: WeatherOptions = {}): Promise<SeaOperationWaypointWeather> {
  return (await fetchSeaOperationWeatherBatch(client, [input], options))[0];
}

export async function fetchSeaOperationWeatherBatch(client: SupabaseClient, inputs: SeaOperationWeatherInput[],
  options: WeatherOptions = {}): Promise<SeaOperationWaypointWeather[]> {
  const points = inputs.map(validateSeaOperationWeatherInput);
  const batch = points.length > 1;
  options.signal?.throwIfAborted();
  if (options.preview) {
    if (!isSeaPilotPreviewDeployment()) throw new Error('L’API publique de démonstration est réservée à la préversion.');
    // Vite does not serve server functions; keep its explicitly local evaluation separate.
    if (['localhost', '127.0.0.1', '::1'].includes(window.location.hostname)) {
      if (batch) throw new WeatherRequestError('WEATHER_SINGLE_ONLY');
      return [await loadSeaOperationForecast(points[0], { signal: options.signal })];
    }
  }
  let actorId: string | undefined;
  let jwt: string | undefined;
  if (!options.preview) {
    const session = await client.auth.getSession();
    actorId = session.data.session?.user.id;
    jwt = session.data.session?.access_token;
    if (session.error || !jwt || !actorId) throw new Error(messages.WEATHER_AUTHENTICATION_REQUIRED);
  }
  const search = new URLSearchParams();
  if (options.preview) search.set('preview', '1');
  if (options.sky && !batch && points[0].transit) search.set('sky', '1');
  const response = await fetch('/api/sea-operation-weather' + (search.size ? '?' + search : ''), { method: 'POST', credentials: 'same-origin', cache: 'no-store',
    headers: { ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}), 'Content-Type': 'application/json' },
    body: JSON.stringify(batch ? { points } : points[0]), signal: options.signal });
  let data: Record<string, unknown>;
  try { data = await response.json() as Record<string, unknown>; }
  catch { throw new WeatherRequestError('WEATHER_SERVICE_UNAVAILABLE', response.status >= 500 ? 1000 : undefined); }
  if (!response.ok) {
    const code = String(data?.error);
    const after = Number(response.headers.get('Retry-After'));
    const retryMs = code === 'WEATHER_RATE_LIMIT' ? (after > 0 && after <= 60 ? after : 60) * 1000
      : code === 'WEATHER_BUSY' || code === 'WEATHER_SERVICE_UNAVAILABLE' ? 1000 : undefined;
    throw new WeatherRequestError(code, retryMs);
  }
  if (!options.preview) {
    const current = await client.auth.getSession();
    if (current.error || current.data.session?.user.id !== actorId) throw new Error(messages.WEATHER_AUTHENTICATION_REQUIRED);
  }
  const rows = batch ? data?.results : [data];
  if (!Array.isArray(rows) || rows.length !== points.length) {
    throw new Error('La réponse météo ne correspond pas au point demandé.');
  }
  return points.map((point, index) => {
    const row = rows[index];
    if (!isSeaOperationWaypointWeather(row) || row.pointId !== point.pointId || row.latitude !== point.latitude || row.longitude !== point.longitude
      || row.etaUtc !== seaOperationEtaUtc(point.eta)) throw new Error('La réponse météo ne correspond pas au point demandé.');
    return row;
  });
}
