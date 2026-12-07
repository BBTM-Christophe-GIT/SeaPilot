import type { SupabaseClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { act, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SeaOperationPortWaterLevels } from './SeaOperationPortWaterLevels';
import { calculateSeaOperationCopernicusEstimate } from './seaOperationCopernicusModel';
import { emptySeaOperation, emptySeaOperationWaypoint, isSeaOperationPayload } from './seaOperationModel';
import { cleanPortWaterLevels, retainPortWaterLevel, retainedPortWaterLevel, PORT_WATER_LEVEL_SOURCES, type PortWaterLevelSnapshot } from './seaOperationPortWaterLevel';
import { seaOperationEtaUtc } from './seaOperationWeatherModel';

const level = {
  portKey: 'sandre:123', portName: 'Cherbourg', etaUtc: '2099-01-20T11:00:00.000Z', fetchedAt: '2026-11-20T08:00:00Z',
  latitude: 49.64, longitude: -1.61, sampleLatitude: 49.645, sampleLongitude: -1.61, heightMeters: 0,
  source: 'shom-tolosa', datum: 'model-mean-sea-level', sourceUrl: PORT_WATER_LEVEL_SOURCES['shom-tolosa'].url,
} satisfies PortWaterLevelSnapshot;

function voyage() {
  const payload = emptySeaOperation();
  payload.planning = { date: '2099-01-20', operationId: '4', projectId: '7', captainPersonId: '9' };
  payload.vessel = { ...payload.vessel, id: '2', departurePort: 'Cherbourg', etd: '2099-01-20T12:00',
    arrivalPort: 'Dieppe', eta: '2099-01-20T15:00' };
  return payload;
}

const client = { auth: { getSession: async () => ({ data: { session: { access_token: 'captain-fixture', user: { id: 'captain' } } }, error: null }) } } as unknown as SupabaseClient;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('port water-level snapshots', () => {
  it('queries departure and arrival independently and keeps a signed zero height with its provenance', async () => {
    vi.useFakeTimers();
    const payload = voyage();
    const onCapture = vi.fn();
    const fetchLevel = vi.fn(async (_url: string, request: RequestInit) => {
      const body = JSON.parse(String(request.body));
      return Response.json({ ...level, portKey: body.portKey, etaUtc: seaOperationEtaUtc(body.eta),
        latitude: body.latitude, longitude: body.longitude, sampleLatitude: body.latitude, sampleLongitude: body.longitude });
    });
    vi.stubGlobal('fetch', fetchLevel);
    const view = render(<SeaOperationPortWaterLevels client={client} payload={payload} active disabled={false} onCapture={onCapture} />);
    await act(() => vi.advanceTimersByTimeAsync(600));
    expect(fetchLevel).toHaveBeenCalledTimes(2);
    expect(fetchLevel.mock.calls.map(([url, options]) => [url, JSON.parse(String(options.body)).eta])).toEqual([
      ['/api/sea-operation-ukc', '2099-01-20T12:00'], ['/api/sea-operation-ukc', '2099-01-20T15:00'],
    ]);
    expect(onCapture).toHaveBeenCalledWith('departure', expect.objectContaining({ portName: 'Cherbourg', heightMeters: 0 }), client);
    expect(onCapture).toHaveBeenCalledWith('arrival', expect.objectContaining({ portName: 'Dieppe', heightMeters: 0 }), client);

    const saved = retainPortWaterLevel(payload, 'departure', level);
    expect(isSeaOperationPayload(saved)).toBe(true);
    view.rerender(<SeaOperationPortWaterLevels client={client} payload={saved} active={false} disabled onCapture={onCapture} />);
    const ports = within(screen.getByRole('region', { name: 'Hauteurs d’eau et UKC aux ports' }));
    expect(ports.getByText(/0 m · niveau moyen du modèle/)).toBeInTheDocument();
    expect(ports.queryByRole('button', { name: 'Actualiser les hauteurs d’eau' })).not.toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(600));
    expect(fetchLevel).toHaveBeenCalledTimes(2);
  });

  it('fetches both ports for a planning occurrence without a catalogue project, using its day and vessel', async () => {
    vi.useFakeTimers();
    const payload = voyage();
    payload.planning = { ...payload.planning!, operationId: '4:2', projectId: '' };
    payload.vessel.departurePort = 'Port de Cherbourg';
    payload.vessel.arrivalPort = 'Port du Havre';
    const onCapture = vi.fn();
    const fetchLevel = vi.fn(async (_url: string, request: RequestInit) => {
      const { portKey, eta, latitude, longitude } = JSON.parse(String(request.body));
      return Response.json({ ...level, portKey, etaUtc: seaOperationEtaUtc(eta), latitude, longitude,
        sampleLatitude: latitude, sampleLongitude: longitude });
    });
    vi.stubGlobal('fetch', fetchLevel);

    render(<SeaOperationPortWaterLevels client={client} payload={payload} active disabled={false} onCapture={onCapture} />);
    await act(() => vi.advanceTimersByTimeAsync(600));

    expect(fetchLevel).toHaveBeenCalledTimes(2);
    for (const [url, options] of fetchLevel.mock.calls) {
      expect(url).toBe('/api/sea-operation-ukc');
      expect(options.headers).toMatchObject({ Authorization: 'Bearer captain-fixture' });
      expect(JSON.parse(String(options.body))).toMatchObject({ purpose: 'port-water-level', projectId: '', vesselId: '2',
        transit: { date: '2099-01-20', vesselId: '2' } });
    }
    expect(onCapture).toHaveBeenCalledWith('departure', expect.objectContaining({ portName: 'Port de Cherbourg' }), client);
    expect(onCapture).toHaveBeenCalledWith('arrival', expect.objectContaining({ portName: 'Port du Havre' }), client);
    expect(payload.transit).toBeUndefined();
    expect(payload.planning.operationId).toBe('4:2');
  });

  it('shows the computed depth separately from unavailable port UKC and links official nautical sources', () => {
    const payload = voyage();
    payload.vessel.arrivalPort = 'Le Havre';
    payload.vessel.draftMeters = 2.8;
    render(<SeaOperationPortWaterLevels client={client} payload={payload} active={false} disabled={false} onCapture={vi.fn()} />);

    expect(screen.getAllByText('UKC portuaire non vérifiée')).toHaveLength(2);
    expect(screen.getAllByText('Profondeur requise > 4,8 m')).toHaveLength(2);
    expect(screen.getByText('Carte SHOM 7086')).toHaveAttribute('href', expect.stringContaining('CARTO_CARTES_PAPIER_7086.xml'));
    expect(screen.getByText('Carte SHOM 6683')).toHaveAttribute('href', expect.stringContaining('CARTO_CARTES_PAPIER_6683.xml'));
  });

  it('shows a compatible forecast at the approach waypoint, never as the berth clearance', () => {
    const { input, provider, fetchedAt } = JSON.parse(readFileSync('src/features/seaOperations/testFixtures/copernicus-ukc.json', 'utf8'));
    const payload = voyage();
    payload.vessel = { ...payload.vessel, id: input.vesselId, draftMeters: input.draftMeters, etd: input.eta };
    payload.planning!.projectId = input.projectId;
    payload.waypoints = [{ ...emptySeaOperationWaypoint(input.pointId), number: '1', latitude: String(input.latitude), longitude: String(input.longitude),
      eta: input.eta, ukcMode: 'automatic', ukcForecast: calculateSeaOperationCopernicusEstimate(input, provider, fetchedAt) }];
    const props = { client, active: false, disabled: false, onCapture: vi.fn() };
    const view = render(<SeaOperationPortWaterLevels {...props} payload={payload} />);
    expect(screen.getByText('UKC statique indicative au point de passage 1 · ≈ 19,62 m')).toBeInTheDocument();
    expect(screen.getByText('Copernicus Marine · NWS')).toHaveAttribute('href', provider.source.sourceUrl);
    expect(screen.getAllByText('UKC portuaire non vérifiée')).toHaveLength(2);

    view.rerender(<SeaOperationPortWaterLevels {...props} payload={{ ...payload, vessel: { ...payload.vessel, etd: '2026-10-27T12:08' } }} />);
    expect(screen.queryByText(/UKC statique indicative au point de passage/)).not.toBeInTheDocument();
  });

  it('drops stale levels when the port or its time changes while retaining the other port', () => {
    let payload = retainPortWaterLevel(voyage(), 'departure', level);
    const arrival = { ...level, portName: 'Dieppe', etaUtc: '2099-01-20T14:00:00.000Z' };
    payload = retainPortWaterLevel(payload, 'arrival', arrival);
    expect(retainPortWaterLevel(payload, 'departure', { ...level, fetchedAt: '2026-11-19T08:00:00Z' })).toBe(payload);
    const changed = cleanPortWaterLevels({ ...payload.vessel, etd: '2099-01-20T12:01' });
    expect(changed.portWaterLevels).toEqual({ arrival });
    expect(retainedPortWaterLevel({ ...payload.vessel, departurePort: 'Fécamp' }, 'departure')).toBeUndefined();
  });
});
