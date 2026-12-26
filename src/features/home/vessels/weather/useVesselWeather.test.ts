import { createClient } from '@supabase/supabase-js';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchSeaOperationWaypointWeather, type SeaOperationWaypointWeather } from '../../../seaOperations/seaOperationWeatherQueries';
import type { ManagerHomeViewer } from '../../managerHomeData';
import type { HomeVessel } from '../crew/roster';
import { useVesselWeather } from './useVesselWeather';

vi.mock('../../../seaOperations/seaOperationWeatherQueries', () => ({ fetchSeaOperationWaypointWeather: vi.fn() }));
const fetchForecast = vi.mocked(fetchSeaOperationWaypointWeather);
const captain: ManagerHomeViewer = { roles: ['capitaine'], personId: 1 };
const sailor: ManagerHomeViewer = { roles: ['marin'], personId: 2 };
const vessel: HomeVessel = { id: 8, name: 'LANDEMER', lengthOverall: 19, crew: [
  { personId: 1, station: 'bridge', name: 'Capitaine', functionLabel: 'Capitaine' },
  { personId: 2, station: 'aft', name: 'Matelot', functionLabel: 'Matelot' },
] };
const now = '2026-12-26T10:03:00.000Z';
const forecast: SeaOperationWaypointWeather = {
  latitude: 49.75, longitude: -1.5, pointId: 'vessel-8', etaUtc: '2026-12-26T10:05:00.000Z', fetchedAt: now,
  wind: { time: now, speedKnots: 0, directionDegrees: 0, gustKnots: null }, windMessage: '',
  seaState: { component: 'total', time: now, heightMeters: 1.25, periodSeconds: 10, directionDegrees: 100 },
  waves: { component: 'swell', time: now, heightMeters: .75, periodSeconds: 9, directionDegrees: 110 }, wavesMessage: '',
  attribution: 'Open-Meteo', sourceUrl: 'https://open-meteo.com/en/docs/marine-weather-api',
};
const draft = {
  decision: 'GO', vessel: { id: '8', etd: '2026-12-25T22:00', eta: '2026-12-26T15:00' },
  waypoints: [
    { number: '1', latitude: '49', longitude: '0', eta: '22:10' },
    { number: '2', latitude: '49° 45′ N', longitude: '001° 30′ W', eta: '10:55', weather: { fetchedAt: '2026-12-25' } },
    { number: '3', latitude: '50', longitude: '0', eta: '13:00' },
  ],
};

function fixture(records = [{ status: 'signed', draft, superseded_by_id: null as string | null }]) {
  const requests: URL[] = [];
  const client = createClient('https://example.test', 'local-fixture', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async (url, init) => {
      const request = new URL(String(url));
      requests.push(request);
      if (request.pathname === '/rest/v1/rpc/sea_operation_detail') return Response.json(records[JSON.parse(String(init?.body)).p_id]);
      if (request.pathname === '/rest/v1/rpc/sea_operations_overview') return Response.json({ vessels: [vessel], records });
      if (request.pathname === '/rest/v1/sea_operations') return Response.json(records.map(({ draft }, index) => ({
        id: String(index), departure: draft.vessel.etd, arrival: draft.vessel.eta,
      })));
      throw new Error('Lecture inattendue');
    } },
  });
  return { client, requests };
}

describe('Météo à la dernière position prévue du navire', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(now));
    fetchForecast.mockReset().mockResolvedValue(forecast);
  });
  afterEach(() => { vi.useRealTimers(); });

  it('limite les appels de la flotte et ignore les vignettes fermées dans la file', async () => {
    const { client } = fixture([]);
    const inflight: Array<(value: SeaOperationWaypointWeather) => void> = [];
    fetchForecast.mockImplementation(() => new Promise(resolve => inflight.push(resolve)));
    const views = Array.from({ length: 5 }, (_, i) => renderHook(() =>
      useVesselWeather(client, { ...vessel, id: i + 1, name: 'GOURY' }, sailor, true)));
    await waitFor(() => expect(fetchForecast).toHaveBeenCalledTimes(3));
    views[3].unmount();
    await act(async () => { inflight.shift()!(forecast); });
    await waitFor(() => expect(fetchForecast).toHaveBeenCalledTimes(4));
    expect(fetchForecast.mock.calls[3][1].pointId).toBe('vessel-5');
    await act(async () => { inflight.forEach(resolve => resolve(forecast)); });
    await waitFor(() => expect(views[4].result.current.status).toBe('ready'));
  });

  it('uses the wind farm centre for GOURY even without a GO, with the same vessel authorization', async () => {
    const { client, requests } = fixture([]);
    fetchForecast.mockResolvedValueOnce({ ...forecast, seaState: undefined, waves: null, wind: null, sky: { symbol: 'cloudy', time: now } });
    const { result } = renderHook(() => useVesselWeather(client, { ...vessel, name: 'GOURY' }, sailor, true));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.position).toMatchObject({ source: 'reference', latitude: expect.closeTo(50.149727, 5), longitude: expect.closeTo(1.128467, 5) });
    expect(fetchForecast).toHaveBeenCalledWith(client, expect.objectContaining({
      transit: { date: '2026-12-26', vesselId: '8' }, latitude: expect.closeTo(50.149727, 5), longitude: expect.closeTo(1.128467, 5),
    }), expect.objectContaining({ sky: true }));
    expect(requests).toHaveLength(0);
  });

  it.each([captain, sailor])('uses the last elapsed waypoint and current forecast for $roles', async viewer => {
    const { client, requests } = fixture();
    const { result } = renderHook(() => useVesselWeather(client, vessel, viewer, false));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(Object.fromEntries(requests[0].searchParams)).toMatchObject({
      vessel_id: 'eq.8', status: 'eq.signed', 'draft->>decision': 'eq.GO',
    });
    expect(result.current.position).toEqual({ latitude: 49.75, longitude: -1.5, at: '2026-12-26T09:55:00.000Z', label: 'WP 2' });
    expect(fetchForecast).toHaveBeenCalledWith(client, {
      latitude: 49.75, longitude: -1.5, pointId: 'vessel-8', projectId: '',
      transit: { date: '2026-12-26', vesselId: '8' }, eta: '2026-12-26T11:05',
    }, expect.objectContaining({ preview: false }));
    expect(result.current.forecast).toEqual(forecast);
    expect(requests).toHaveLength(2);
  });

  it('refuses unauthorized, missing, superseded, NO GO and unconfirmed routes', async () => {
    const { client, requests } = fixture([
      { status: 'signed', draft, superseded_by_id: 'new' },
      { status: 'draft', draft, superseded_by_id: null },
      { status: 'signed', draft: { ...draft, decision: 'NO_GO' }, superseded_by_id: null },
      { status: 'signed', draft: { ...draft, vessel: { ...draft.vessel, id: '9' } }, superseded_by_id: null },
      { status: 'signed', draft: { ...draft, waypoints: draft.waypoints.slice(-1) }, superseded_by_id: null },
    ]);
    const disabled: ManagerHomeViewer = { ...sailor, moduleKeys: [] };
    const { result, rerender } = renderHook((viewer: ManagerHomeViewer) => useVesselWeather(client, vessel, viewer, false),
      { initialProps: disabled });
    expect(result.current.status).toBe('hidden');
    rerender({ ...captain, personId: 3 });
    expect(result.current.status).toBe('hidden');
    expect(requests).toEqual([]);
    rerender(sailor);
    await waitFor(() => expect(result.current.status).toBe('no-position'));
    expect(fetchForecast).not.toHaveBeenCalled();
  });

  it('chooses by elapsed waypoint time across overlapping voyages and skips unnecessary details', async () => {
    const crossing = { ...draft, vessel: { ...draft.vessel, eta: '2026-12-26T14:00' },
      waypoints: [{ ...draft.waypoints[1], number: '3', eta: '2026-12-26T11:01' }] };
    const { client, requests } = fixture([draft, crossing, { ...draft, vessel: { ...draft.vessel, eta: '2026-12-26T08:00' } }]
      .map(payload => ({ status: 'signed', draft: payload, superseded_by_id: null })));
    const { result } = renderHook(() => useVesselWeather(client, vessel, { roles: ['armement'], personId: null }, false));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.position).toMatchObject({ label: 'WP 3', at: '2026-12-26T10:01:00.000Z' });
    expect(requests).toHaveLength(3);
    expect(fetchForecast).toHaveBeenCalledOnce();
  });

  it('keeps the operation position when the provider fails, retries and clears it on a change of access', async () => {
    const { client } = fixture();
    fetchForecast.mockRejectedValueOnce(new Error('Unreachable'));
    const { result, rerender } = renderHook((viewer: ManagerHomeViewer) => useVesselWeather(client, vessel, viewer, false),
      { initialProps: captain });
    await waitFor(() => expect(result.current.status).toBe('unavailable'));
    expect(result.current.position?.label).toBe('WP 2');
    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.status).toBe('ready'));
    const signal = fetchForecast.mock.calls[1][2]?.signal;
    rerender({ ...captain, moduleKeys: [] });
    expect(signal?.aborted).toBe(true);
    expect(result.current.position).toBeUndefined();
    expect(result.current.forecast).toBeUndefined();
  });

  it('matches the fictional vessel catalogue by name only in preview', async () => {
    const { client, requests } = fixture();
    const { result } = renderHook(() => useVesselWeather(client, { ...vessel, id: 1 }, sailor, true));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(requests.map(request => request.pathname)).toEqual(['/rest/v1/rpc/sea_operations_overview']);
    expect(fetchForecast.mock.calls[0][2]?.preview).toBe(true);
  });
});
