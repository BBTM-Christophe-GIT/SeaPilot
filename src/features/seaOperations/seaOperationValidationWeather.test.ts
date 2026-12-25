// @vitest-environment node
import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptySeaOperation, emptySeaOperationWaypoint, type SeaOperationPayload } from './seaOperationModel';
import { captureSeaOperationValidationWeather } from './seaOperationValidationWeather';
import { seaOperationEtaUtc, type SeaOperationWeatherInput, type SeaOperationWaypointWeather } from './seaOperationWeatherModel';
import { fetchSeaOperationWaypointWeather, fetchSeaOperationWeatherBatch } from './seaOperationWeatherQueries';

vi.mock('./seaOperationWeatherQueries', () => ({ fetchSeaOperationWaypointWeather: vi.fn(), fetchSeaOperationWeatherBatch: vi.fn() }));
const client = {} as SupabaseClient;
const now = Date.parse('2026-10-23T08:00:00Z');
const payload = (): SeaOperationPayload => ({ ...emptySeaOperation(), planning: { date: '2026-10-23', operationId: '10:20', projectId: '1', captainPersonId: '3' },
  risks: 'Manœuvre à confirmer', waypoints: [{ ...emptySeaOperationWaypoint('p1'), latitude: '49.65', longitude: '-1.62', eta: '2026-10-23T12:00', ukc: '2.3' }] });
const forecast = (input: SeaOperationWeatherInput): SeaOperationWaypointWeather => ({ pointId: input.pointId, latitude: input.latitude, longitude: input.longitude,
  etaUtc: seaOperationEtaUtc(input.eta), fetchedAt: '2026-10-23T08:00:00Z',
  wind: { time: '2026-10-23T10:00:00Z', speedKnots: 12, gustKnots: null, directionDegrees: 270 },
  waves: { time: '2026-10-23T10:00:00Z', heightMeters: 0.6, periodSeconds: 6, directionDegrees: 220, component: 'swell' },
  windMessage: '', wavesMessage: '', attribution: 'Météo-France', sourceUrl: 'https://www.data.gouv.fr/datasets/paquets-de-modele-de-vagues-mfwam-resolution-0-025deg' });
const input = { projectId: '1', pointId: 'p1', latitude: 49.65, longitude: -1.62, eta: '2026-10-23T12:00' };
beforeEach(() => vi.resetAllMocks());

describe('forecast capture before captain validation', () => {
  it.each(['transit', 'standalone planning'] as const)('fetches and retains weather for %s using the authorized vessel and date', async kind => {
    const draft = payload();
    if (kind === 'transit') {
      delete draft.planning;
      draft.transit = { date: '2026-10-23', captainPersonId: '3' };
    } else {
      draft.planning!.projectId = '';
    }
    draft.vessel.id = '21';
    vi.mocked(fetchSeaOperationWaypointWeather).mockImplementation(async (_client, input) => forecast(input));
    const captured = await captureSeaOperationValidationWeather(client, draft, { now });
    expect(fetchSeaOperationWaypointWeather).toHaveBeenCalledWith(client, { ...input, projectId: '', transit: { date: '2026-10-23', vesselId: '21' } }, { preview: undefined, signal: expect.any(AbortSignal) });
    expect(captured.waypoints[0].weather?.wind?.speedKnots).toBe(12); expect(draft.waypoints[0].weather).toBeUndefined();
    expect(captured.planning).toEqual(draft.planning);
    expect(captured.transit).toEqual(draft.transit);
  });
  it('fills a previously unavailable forecast on draft save while keeping recorded values without another request', async () => {
    const draft = payload();
    draft.waypoints[0].weather = { ...forecast(input), wind: null, waves: null, windMessage: 'Hors horizon.', wavesMessage: 'Hors horizon.' };
    vi.mocked(fetchSeaOperationWaypointWeather).mockResolvedValue(forecast(input));
    const captured = await captureSeaOperationValidationWeather(client, draft, { now, missingOnly: true });
    expect(captured.waypoints[0].weather?.waves).toEqual(forecast(input).waves);
    expect(fetchSeaOperationWaypointWeather).toHaveBeenCalledTimes(1);
    expect(await captureSeaOperationValidationWeather(client, captured, { now, missingOnly: true })).toBe(captured);
    expect(fetchSeaOperationWaypointWeather).toHaveBeenCalledTimes(1);
  });

  it('waits for the forecast and captures only the matching waypoint without changing preparation fields', async () => {
    let resolve!: (weather: SeaOperationWaypointWeather) => void;
    vi.mocked(fetchSeaOperationWaypointWeather).mockReturnValue(new Promise((done) => { resolve = done; }));
    const draft = payload();
    const original = structuredClone(draft);
    let complete = false;
    const pending = captureSeaOperationValidationWeather(client, draft, { now, preview: true }).then((captured) => { complete = true; return captured; });
    await Promise.resolve();
    expect(complete).toBe(false);
    expect(fetchSeaOperationWaypointWeather).toHaveBeenCalledWith(client, input, { preview: true, signal: expect.any(AbortSignal) });
    resolve(forecast(input));
    const captured = await pending;
    expect(captured.waypoints[0].weather).toEqual(forecast(input));
    expect(captured.risks).toBe(original.risks);
    expect(captured.waypoints[0].ukc).toBe('2.3');
    expect(draft).toEqual(original);
  });

  it('preserves a recorded forecast after ETA without requesting or inventing a historical forecast', async () => {
    const draft = payload();
    draft.waypoints[0].weather = forecast(input);
    expect(await captureSeaOperationValidationWeather(client, draft, { now: Date.parse('2026-10-23T10:01:00Z') })).toBe(draft);
    const missing = payload();
    expect(await captureSeaOperationValidationWeather(client, missing, { now: Date.parse('2026-10-23T10:01:00Z') })).toBe(missing);
    expect(missing.waypoints[0]).not.toHaveProperty('weather');
    expect(fetchSeaOperationWaypointWeather).not.toHaveBeenCalled();
  });

  it('leaves invalid or unlinked points to form validation without sending requests', async () => {
    const draft = payload();
    draft.waypoints.push({ ...draft.waypoints[0], id: 'p2', eta: '12:00' });
    draft.waypoints[0].latitude = '';
    expect(await captureSeaOperationValidationWeather(client, draft, { now })).toBe(draft);
    const unlinked = { ...payload(), planning: undefined };
    expect(await captureSeaOperationValidationWeather(client, unlinked, { now })).toBe(unlinked);
    expect(fetchSeaOperationWaypointWeather).not.toHaveBeenCalled();
  });

  it.each(['failure', 'empty'] as const)('keeps existing data through a %s without deciding GO or NO GO', async (mode) => {
    const draft = payload();
    draft.waypoints[0].weather = forecast(input);
    if (mode === 'failure') vi.mocked(fetchSeaOperationWaypointWeather).mockRejectedValue(new Error('Indisponible'));
    else vi.mocked(fetchSeaOperationWaypointWeather).mockResolvedValue({ ...forecast(input), wind: null, waves: null });
    const onError = vi.fn();
    const captured = await captureSeaOperationValidationWeather(client, draft, { now, onError });
    expect(onError).toHaveBeenCalledWith(draft.waypoints[0], expect.stringContaining('prévision précédente est conservée'));
    expect(captured).toBe(draft);
    expect(captured.decision).toBe(draft.decision);
    expect(captured.waypoints[0].weather).toEqual(forecast(input));
  });

  it('does not save a response for different coordinates or ETA', async () => {
    vi.mocked(fetchSeaOperationWaypointWeather).mockResolvedValue({ ...forecast(input), latitude: 48 });
    const draft = payload();
    expect(await captureSeaOperationValidationWeather(client, draft, { now })).toBe(draft);
    expect(draft.waypoints[0]).not.toHaveProperty('weather');
  });

  it('groups points by the nearest UTC hour and reports incomplete forecasts to the signature review', async () => {
    const draft = payload();
    draft.waypoints = ['11:35', '12:00', '12:30', '12:35'].map((hour, index) => ({
      ...draft.waypoints[0], id: `p${index + 1}`, eta: `2026-10-23T${hour}` }));
    vi.mocked(fetchSeaOperationWeatherBatch).mockImplementation(async (_client, inputs) => inputs.map(forecast));
    vi.mocked(fetchSeaOperationWaypointWeather).mockImplementation(async (_client, input) => ({ ...forecast(input), waves: null }));
    const onError = vi.fn();
    const captured = await captureSeaOperationValidationWeather(client, draft, { now, onError });
    expect(fetchSeaOperationWeatherBatch).toHaveBeenCalledOnce();
    expect(fetchSeaOperationWaypointWeather).toHaveBeenCalledOnce();
    expect(captured.waypoints.map(point => point.weather?.pointId)).toEqual(['p1', 'p2', 'p3', 'p4']);
    expect(onError).toHaveBeenCalledExactlyOnceWith(draft.waypoints[3], expect.stringContaining('Prévision incomplète'));
  });

  it('reports an unresolved request at the deadline without updating the draft late', async () => {
    vi.useFakeTimers();
    try {
      const draft = payload(), onError = vi.fn();
      vi.mocked(fetchSeaOperationWaypointWeather).mockReturnValue(new Promise(() => {}));
      const saving = captureSeaOperationValidationWeather(client, draft, { now, onError });
      await vi.advanceTimersByTimeAsync(45_000);
      expect(await saving).toBe(draft);
      expect(onError).toHaveBeenCalledWith(draft.waypoints[0], expect.stringContaining('délai'));
    } finally { vi.useRealTimers(); }
  });

  it('limits concurrent retrievals to three while collecting every valid point', async () => {
    const resolvers: Array<() => void> = [];
    let running = 0;
    let maximum = 0;
    vi.mocked(fetchSeaOperationWaypointWeather).mockImplementation((_client, input) => new Promise((resolve) => {
      running += 1; maximum = Math.max(maximum, running);
      resolvers.push(() => { running -= 1; resolve(forecast(input)); });
    }));
    const draft = payload();
    draft.waypoints = Array.from({ length: 5 }, (_, index) => ({ ...draft.waypoints[0], id: `p${index + 1}`, eta: `2026-10-23T${12 + index}:00` }));
    const pending = captureSeaOperationValidationWeather(client, draft, { now });
    expect(fetchSeaOperationWaypointWeather).toHaveBeenCalledTimes(3);
    while (resolvers.length) { resolvers.shift()!(); await Promise.resolve(); await Promise.resolve(); }
    const captured = await pending;
    expect(maximum).toBe(3);
    expect(fetchSeaOperationWaypointWeather).toHaveBeenCalledTimes(5);
    expect(captured.waypoints.every((point) => point.weather?.pointId === point.id)).toBe(true);
  });

  it('propagates cancellation instead of allowing a later signature to continue', async () => {
    const controller = new AbortController();
    vi.mocked(fetchSeaOperationWaypointWeather).mockImplementation(async () => { controller.abort(); throw new DOMException('Aborted', 'AbortError'); });
    await expect(captureSeaOperationValidationWeather(client, payload(), { now, signal: controller.signal })).rejects.toThrow();
  });
});
