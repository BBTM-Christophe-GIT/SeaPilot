// @vitest-environment node
import { expect, it } from 'vitest';
import { loadMeteoFranceForecasts } from './seaOperationMeteoFrance.js';
import { isSeaOperationWaypointWeather, seaOperationEtaUtc } from '../src/features/seaOperations/seaOperationWeatherModel.js';

// Explicit opt-in. Calls the public catalogue and decodes real SP1 files, without an account or application data.
it.runIf(process.env.SEA_OPERATION_WEATHER_LIVE === '1')('reads a real hourly MFWAM file and its last published forecast', async () => {
  const now = Date.now();
  const catalogue = await fetch('https://www.data.gouv.fr/api/1/datasets/65bd1a505a5b412989a84ca7/', {
    redirect: 'error', signal: AbortSignal.timeout(12_000),
  });
  expect(catalogue.status).toBe(200);
  const data = await catalogue.json() as { resources: { url: string }[] };
  const times = data.resources.flatMap(resource => {
    const match = /__0025__SP1__(\d{3})H__(.+)\.grib2$/.exec(resource.url);
    if (!match) return [];
    const timestamp = Date.parse(match[2]) + Number(match[1]) * 3_600_000;
    if (timestamp <= now) return [];
    const local = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit',
      day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(timestamp).replace(' ', 'T');
    // The form rejects ambiguous local times around the autumn clock change.
    try { return Date.parse(seaOperationEtaUtc(local)) === timestamp ? [{ timestamp, local }] : []; } catch { return []; }
  }).sort((a, b) => a.timestamp - b.timestamp);
  expect(times.length).toBeGreaterThan(1);
  for (const { timestamp, local } of [times[0], times[times.length - 1]]) {
    const points = Array.from({ length: 200 }, (_, index) => ({ projectId: '1', pointId: `test-${index}`,
      latitude: 49.4, longitude: -5 + index * 0.001, eta: local }));
    const forecasts = await loadMeteoFranceForecasts(points, { now });
    expect(forecasts).toHaveLength(points.length);
    forecasts.forEach((forecast, index) => {
      expect(isSeaOperationWaypointWeather(forecast)).toBe(true);
      expect(forecast.pointId).toBe(points[index].pointId);
      expect(forecast.wind?.speedKnots).toEqual(expect.any(Number));
      expect(forecast.waves?.heightMeters).toEqual(expect.any(Number));
      expect(forecast.seaState?.heightMeters).toEqual(expect.any(Number));
      expect(forecast.model?.validTime).toBe(new Date(timestamp).toISOString());
    });
  }
}, 90_000);
