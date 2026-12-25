import type { SupabaseClient } from '@supabase/supabase-js';
import type { SeaOperationPayload, SeaOperationWaypoint } from './seaOperationModel';
import { seaWaypointPosition } from './seaOperationNavigation';
import { hasSeaOperationForecast, isSeaOperationTransitRequestContext, missingSeaForecast, seaOperationEtaUtc } from './seaOperationWeatherModel';
import { collectSeaWeather } from './seaOperationWeatherBatches';
import { preservedWaypointWeather, retainSeaOperationWeather, seaOperationWeatherReference, waypointWeatherSnapshot } from './seaOperationWaypointSnapshots';

/** Collect available forecasts before a draft save or the revision the Captain will sign. */
export async function captureSeaOperationValidationWeather(client: SupabaseClient, payload: SeaOperationPayload,
  options: { preview?: boolean; signal?: AbortSignal; now?: number; missingOnly?: boolean;
    onError?: (point: SeaOperationWaypoint, message: string) => void } = {}): Promise<SeaOperationPayload> {
  options.signal?.throwIfAborted();
  const reference = seaOperationWeatherReference(payload);
  if (!reference.projectId && !isSeaOperationTransitRequestContext(reference.transit)) return payload;
  const now = options.now ?? Date.now();
  const pending = payload.waypoints.flatMap((point) => {
    const stored = waypointWeatherSnapshot(point);
    if (options.missingOnly && !missingSeaForecast(stored).length) return [];
    const position = seaWaypointPosition(point);
    if (!position) return [];
    try { if (Date.parse(seaOperationEtaUtc(point.eta)) <= now) return []; } catch { return []; }
    return [{ point, stored, input: { ...reference, pointId: point.id, ...position, eta: point.eta },
      context: { ...reference, pointId: point.id, latitude: point.latitude, longitude: point.longitude, eta: point.eta } }];
  });
  let captured = payload;
  const report = (entry: typeof pending[number], message: string) => options.onError?.(entry.point,
    hasSeaOperationForecast(entry.stored) ? `${message} La prévision précédente est conservée.` : message);
  await collectSeaWeather(client, pending, {
    preview: options.preview, signal: options.signal, timeoutMs: 45_000, onError: report,
    onWeather(entry, weather) {
      const retained = preservedWaypointWeather(entry.point, weather);
      if (!retained) return report(entry, 'Réponse météo incompatible avec le point ou son ETA.');
      if (retained !== weather) return report(entry, 'Aucune nouvelle prévision exploitable.');
      captured = retainSeaOperationWeather(captured, weather, entry.context);
      const missing = missingSeaForecast(weather);
      if (!hasSeaOperationForecast(weather)) options.onError?.(entry.point, weather.wavesMessage || weather.windMessage || 'Aucune prévision disponible.');
      else if (missing.length) options.onError?.(entry.point, `Prévision incomplète. Données manquantes : ${missing.join(', ')}.`);
    },
  });
  options.signal?.throwIfAborted();
  return captured;
}
