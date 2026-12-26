import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchSeaOperationWaypointWeather, type SeaOperationWaypointWeather } from '../../../seaOperations/seaOperationWeatherQueries';
import type { ManagerHomeViewer } from '../../managerHomeData';
import type { HomeVessel } from '../crew/roster';
import { useVesselWeather as useForecast } from './useVesselWeather';
import { useFleetPositions } from '../map/useFleetPositions';

function useVesselWeather(client: SupabaseClient, ship: HomeVessel, viewer: ManagerHomeViewer,
  preview: boolean, fleet = [ship]) {
  const positions = useFleetPositions(client, fleet, viewer, preview, '2026-12-26');
  return useForecast(client, ship, viewer, preview, positions.locate(ship));
}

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
const arrival = { vessel_id: 8, report_date: '2026-12-24', port_name: 'Port du Havre' };
const port = { source: 'dpr', label: arrival.port_name, latitude: 49.486858, longitude: 0.115342, reportDate: arrival.report_date };

function fixture(records = [arrival]) {
  const requests: number[][] = [];
  const client = createClient('https://example.test', 'local-fixture', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async (url, init) => {
      const request = new URL(String(url));
      if (request.pathname === '/rest/v1/rpc/sea_operation_vessel_positions_with_gps') return Response.json([]);
      if (request.pathname !== '/rest/v1/rpc/home_vessel_dpr_arrivals') throw new Error('Lecture inattendue');
      requests.push(JSON.parse(String(init?.body)).p_vessel_ids);
      return Response.json(records);
    } },
  });
  return { client, requests };
}

describe('Météo au centre de P144 ou au dernier port DPR', () => {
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

  it.each([captain, sailor])('uses the last reported port and current forecast for $roles', async viewer => {
    const { client, requests } = fixture();
    const { result } = renderHook(() => useVesselWeather(client, vessel, viewer, false));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(requests).toEqual([[8]]);
    expect(result.current.position).toEqual(port);
    expect(fetchForecast).toHaveBeenCalledWith(client, {
      latitude: port.latitude, longitude: port.longitude, pointId: 'vessel-8', projectId: '',
      transit: { date: '2026-12-26', vesselId: '8' }, eta: '2026-12-26T11:05',
    }, expect.objectContaining({ preview: false }));
    expect(result.current.forecast).toEqual(forecast);
  });

  it('shares one scoped port lookup, excludes GOURY and exposes positions before receiving forecasts', async () => {
    const { client, requests } = fixture([arrival, { ...arrival, vessel_id: 3, port_name: 'Port de Cherbourg' }]);
    const fleet = [vessel, { ...vessel, name: 'SUROIT', id: 3 }, { ...vessel, name: 'GOURY', id: 1 },
      { ...vessel, name: 'KROKDUR', id: 4, crew: [] }];
    const complete: Array<(value: SeaOperationWaypointWeather) => void> = [];
    fetchForecast.mockImplementation(() => new Promise(resolve => complete.push(resolve)));
    const a = renderHook(() => useVesselWeather(client, fleet[0], captain, false, fleet));
    const b = renderHook(() => useVesselWeather(client, fleet[1], captain, false, fleet));
    await waitFor(() => expect(fetchForecast).toHaveBeenCalledTimes(2));
    expect(requests).toEqual([[8, 3]]);
    expect(a.result.current).toMatchObject({ status: 'loading', position: port });
    expect(b.result.current.position).toMatchObject({ label: 'Port de Cherbourg', latitude: 49.646288 });
    await act(async () => { complete.forEach(resolve => resolve(forecast)); });
    expect(b.result.current.status).toBe('ready');
  });

  it('ignores unauthorized DPR reads, other vessels and unlocatable ports', async () => {
    const { client, requests } = fixture([{ ...arrival, vessel_id: 2 }, { ...arrival, port_name: 'Site indéterminé' }]);
    const disabled: ManagerHomeViewer = { ...sailor, moduleKeys: ['seaOperations'] };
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

  it('does not infer an arrival for a vessel without a port', async () => {
    const { client } = fixture([]);
    const { result } = renderHook(() => useVesselWeather(client, vessel, { roles: ['armement'], personId: null }, false));
    await waitFor(() => expect(result.current.status).toBe('no-position'));
    expect(result.current.position).toBeUndefined();
    expect(fetchForecast).not.toHaveBeenCalled();
  });

  it('keeps the DPR position when the provider fails, retries and clears it on a change of access', async () => {
    const { client } = fixture();
    fetchForecast.mockRejectedValueOnce(new Error('Unreachable'));
    const { result, rerender } = renderHook((viewer: ManagerHomeViewer) => useVesselWeather(client, vessel, viewer, false),
      { initialProps: captain });
    await waitFor(() => expect(result.current.status).toBe('unavailable'));
    expect(result.current.position?.label).toBe(arrival.port_name);
    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.status).toBe('ready'));
    const signal = fetchForecast.mock.calls[1][2]?.signal;
    rerender({ ...captain, moduleKeys: [] });
    expect(signal?.aborted).toBe(true);
    expect(result.current.position).toBeUndefined();
    expect(result.current.forecast).toBeUndefined();
  });

});
