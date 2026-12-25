import type { SupabaseClient } from '@supabase/supabase-js';
import { SEA_WEATHER_BATCH_MAX, seaWeatherHour, type SeaOperationWeatherInput, type SeaOperationWaypointWeather } from './seaOperationWeatherModel';
import { fetchSeaOperationWaypointWeather, fetchSeaOperationWeatherBatch } from './seaOperationWeatherQueries';

type WeatherTask = { input: SeaOperationWeatherInput };
interface CollectionOptions<T> {
  signal?: AbortSignal;
  preview?: boolean;
  timeoutMs: number;
  onWeather: (task: T, weather: SeaOperationWaypointWeather) => void;
  onError: (task: T, message: string) => void;
  onProgress?: () => void;
}

function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>(resolve => {
    const timer = setTimeout(finish, ms);
    function finish() { clearTimeout(timer); signal.removeEventListener('abort', finish); resolve(); }
    signal.addEventListener('abort', finish, { once: true });
  });
}

/** Reuse hourly model files, limit concurrent calls and retry only transient failures once. */
export async function collectSeaWeather<T extends WeatherTask>(client: SupabaseClient, tasks: T[], options: CollectionOptions<T>) {
  options.signal?.throwIfAborted();
  if (!tasks.length) return;
  const grouped = new Map<number, T[]>();
  const queue: T[][] = [];
  for (const task of tasks) {
    const hour = seaWeatherHour(task.input.eta);
    let group = grouped.get(hour);
    if (!group || group.length === SEA_WEATHER_BATCH_MAX) {
      group = [];
      grouped.set(hour, group);
      queue.push(group);
    }
    group.push(task);
  }
  const controller = new AbortController();
  const signal = options.signal ? AbortSignal.any([options.signal, controller.signal]) : controller.signal;
  const request = { preview: options.preview, signal };
  const remaining = new Set(tasks);
  const deadline = Date.now() + options.timeoutMs;
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs);
  const stopped = new Promise<void>(resolve => signal.addEventListener('abort', () => resolve(), { once: true }));
  let singles = false;
  const worker = async () => {
    while (!signal.aborted && queue.length) {
      const batch = queue.shift()!;
      if (singles && batch.length > 1) {
        queue.unshift(...batch.map(task => [task]));
        continue;
      }
      for (let attempt = 0; attempt < 2 && !signal.aborted; attempt++) {
        try {
          const forecasts = batch.length === 1 ? [await fetchSeaOperationWaypointWeather(client, batch[0].input, request)]
            : await fetchSeaOperationWeatherBatch(client, batch.map(task => task.input), request);
          if (signal.aborted) return;
          batch.forEach((task, index) => options.onWeather(task, forecasts[index]));
        } catch (error) {
          if (signal.aborted) return;
          if (batch.length > 1 && error instanceof Error && 'code' in error && error.code === 'WEATHER_SINGLE_ONLY') {
            singles = true;
            queue.unshift(...batch.map(task => [task]));
            break;
          }
          const delay = error instanceof Error && 'retryMs' in error ? error.retryMs : error instanceof TypeError ? 1000 : undefined;
          if (attempt === 0 && typeof delay === 'number' && delay > 0 && delay <= 60_000 && Date.now() + delay < deadline) {
            await pause(delay, signal);
            continue;
          }
          const message = error instanceof Error && !(error instanceof TypeError) ? error.message : 'La prévision est indisponible. Réessayez.';
          for (const task of batch) options.onError(task, message);
        }
        for (const task of batch) remaining.delete(task);
        options.onProgress?.();
        break;
      }
    }
  };
  try {
    await Promise.race([Promise.all(Array.from({ length: Math.min(3, queue.length) }, worker)), stopped]);
    options.signal?.throwIfAborted();
    for (const task of remaining) options.onError(task, 'Le délai de consultation météo est dépassé. Réessayez.');
  } finally {
    clearTimeout(timeout);
  }
}
