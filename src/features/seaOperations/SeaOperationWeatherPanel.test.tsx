import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SeaOperationWeatherPanel } from './SeaOperationWeatherPanel';
import { emptySeaOperationWaypoint } from './seaOperationModel';
import { fetchSeaOperationWaypointWeather, type SeaOperationWaypointWeather } from './seaOperationWeatherQueries';
import { weatherRequestKey } from './seaOperationWeatherStatus';

vi.mock('./seaOperationWeatherQueries', () => ({ fetchSeaOperationWaypointWeather: vi.fn() }));
const client = {} as SupabaseClient;
const point = { ...emptySeaOperationWaypoint('p1'), number: '1', latitude: '49.65 N', longitude: '1.62 W', eta: '2026-10-23T12:00' };
const weather: SeaOperationWaypointWeather = { pointId: 'p1', latitude: 49.65, longitude: -1.62, etaUtc: '2026-10-23T10:00:00.000Z', fetchedAt: '2026-10-22T12:00:00Z', wind: { time: '2026-10-23T10:00:00Z', speedKnots: 12, gustKnots: 18, directionDegrees: 270 }, waves: { time: '2026-10-23T10:00:00Z', heightMeters: 0.6, periodSeconds: 6, directionDegrees: 220, component: 'swell' }, windMessage: '', wavesMessage: '', attribution: 'Open-Meteo', sourceUrl: 'https://open-meteo.com/en/docs/marine-weather-api' };
const load = async () => { await act(() => new Promise((resolve) => setTimeout(resolve, 750))); };
beforeEach(() => vi.clearAllMocks());
describe('waypoint weather', () => {
  it('loads a Transit with its real vessel/date and cancels old context responses', async () => {
    let resolveOld!: (value: SeaOperationWaypointWeather) => void;
    vi.mocked(fetchSeaOperationWaypointWeather).mockReturnValueOnce(new Promise(resolve => { resolveOld = resolve; })).mockResolvedValue(weather);
    const transit = { date: '2026-10-27', vesselId: '1' }, onWeatherLoaded = vi.fn();
    const view = render(<SeaOperationWeatherPanel client={client} projectId="" transit={transit} waypoints={[point]} onWeatherLoaded={onWeatherLoaded} />);
    await load();
    expect(fetchSeaOperationWaypointWeather).toHaveBeenCalledWith(client, expect.objectContaining({ projectId: '', transit }), expect.anything());
    view.rerender(<SeaOperationWeatherPanel client={client} projectId="" transit={{ ...transit, vesselId: '2' }} waypoints={[point]} onWeatherLoaded={onWeatherLoaded} />);
    await act(async () => resolveOld(weather));
    expect(onWeatherLoaded).not.toHaveBeenCalled();
    await load();
    expect(onWeatherLoaded).toHaveBeenCalledWith(weather, expect.objectContaining({ projectId: '', transit: { ...transit, vesselId: '2' } }), client);
  });
  it('publishes contextual loading and network status for the inline weather card', async () => {
    let reject!: (error: Error) => void;
    vi.mocked(fetchSeaOperationWaypointWeather).mockReturnValue(new Promise((_, fail) => { reject = fail; }));
    const onStatusChange = vi.fn();
    render(<SeaOperationWeatherPanel client={client} projectId="1" waypoints={[point]} onStatusChange={onStatusChange} />);
    await load();
    expect(onStatusChange).toHaveBeenLastCalledWith({ [weatherRequestKey('1', point)]: { loading: true } }, client);
    await act(async () => reject(new Error('Connexion météo indisponible.')));
    expect(onStatusChange).toHaveBeenLastCalledWith({ [weatherRequestKey('1', point)]: { loading: false, error: 'Connexion météo indisponible.' } }, client);
  });
  it('retries a stored empty forecast once without looping when the captured data rerenders', async () => {
    const empty = { ...weather, wind: null, waves: null, windMessage: 'Hors horizon.', wavesMessage: 'Hors horizon.' };
    const onWeatherLoaded = vi.fn();
    vi.mocked(fetchSeaOperationWaypointWeather).mockResolvedValue(weather);
    const view = render(<SeaOperationWeatherPanel client={client} projectId="1" waypoints={[{ ...point, weather: empty }]} onWeatherLoaded={onWeatherLoaded} />);
    await load();
    expect(onWeatherLoaded).toHaveBeenCalledWith(weather, expect.anything(), client);
    view.rerender(<SeaOperationWeatherPanel client={client} projectId="1" waypoints={[{ ...point, weather }]} onWeatherLoaded={onWeatherLoaded} />);
    await load();
    expect(fetchSeaOperationWaypointWeather).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Hs 0,6 m/)).toBeVisible();
  });
  it('loads wind and significant swell for the coordinates and complete ETA', async () => {
    const onWeatherLoaded = vi.fn();
    vi.mocked(fetchSeaOperationWaypointWeather).mockResolvedValue(weather);
    render(<SeaOperationWeatherPanel client={client} projectId="1" waypoints={[point]} onWeatherLoaded={onWeatherLoaded} />);
    await load();
    expect(fetchSeaOperationWaypointWeather).toHaveBeenCalledWith(client, { projectId: '1', pointId: 'p1', latitude: 49.65, longitude: -1.62, eta: point.eta }, expect.objectContaining({ preview: false }));
    expect(screen.getByText('Houle significative (Hs)')).toBeVisible();
    expect(screen.getByText('Hs 0,6 m · Période moyenne 6 s')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Open-Meteo · Weather Forecast API' })).toHaveAttribute('href', 'https://open-meteo.com/en/docs');
    expect(screen.getByRole('link', { name: 'Open-Meteo · Marine Weather API' })).toHaveAttribute('href', weather.sourceUrl);
    expect(screen.getByText(/12 nd · de 270/)).toBeVisible();
    expect(screen.queryByText(/Rafales/i)).not.toBeInTheDocument();
    expect(screen.getAllByText(/Heure modèle : 23\/10\/2026 10:00 UTC/)).toHaveLength(2);
    expect(screen.getByText('ETA : 23/10/2026 10:00 UTC · 49° 39.000′ N — 001° 37.200′ W')).toBeVisible();
    expect(onWeatherLoaded).toHaveBeenCalledWith(weather, { projectId: '1', pointId: point.id, latitude: point.latitude, longitude: point.longitude, eta: point.eta }, client);
  });
  it('does not request missing coordinates, date or project', async () => {
    const view = render(<SeaOperationWeatherPanel client={client} projectId="1" waypoints={[{ ...point, eta: '12:00' }, { ...point, id: 'p2', latitude: '' }]} />);
    await load();
    expect(fetchSeaOperationWaypointWeather).not.toHaveBeenCalled();
    expect(screen.getByText(/ETA complète/)).toBeVisible();
    expect(screen.getByText('Renseignez la latitude et la longitude.')).toBeVisible();
    view.rerender(<SeaOperationWeatherPanel client={client} projectId="" waypoints={[point]} />);
    expect(screen.getByText(/Sélectionnez une mission du Planning/)).toBeVisible();
  });
  it('keeps wind when swell is not available and exposes network errors', async () => {
    vi.mocked(fetchSeaOperationWaypointWeather).mockResolvedValueOnce({ ...weather, waves: null, wavesMessage: 'Houle hors horizon.' }).mockRejectedValueOnce(new Error('Connexion météo indisponible.'));
    render(<SeaOperationWeatherPanel client={client} projectId="1" waypoints={[point, { ...point, id: 'p2', eta: '2026-10-23T13:00' }]} />);
    await load();
    expect(screen.getByText('Houle hors horizon.')).toBeVisible();
    expect(screen.getByText(/12 nd · de 270/)).toBeVisible();
    expect(screen.getByText('Connexion météo indisponible.')).toBeVisible();
  });
  it('retries only the failed points while retaining a successful hour', async () => {
    const next = { ...point, id: 'p2', eta: '2026-10-23T13:00' };
    vi.mocked(fetchSeaOperationWaypointWeather).mockResolvedValueOnce(weather).mockRejectedValueOnce(new Error('Connexion météo indisponible.'))
      .mockResolvedValueOnce({ ...weather, pointId: next.id, etaUtc: '2026-10-23T11:00:00Z' });
    render(<SeaOperationWeatherPanel client={client} projectId="1" waypoints={[point, next]} />);
    await load();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer ce point' }));
    await load();
    expect(fetchSeaOperationWaypointWeather).toHaveBeenCalledTimes(3);
    expect(fetchSeaOperationWaypointWeather).toHaveBeenLastCalledWith(client, expect.objectContaining({ pointId: next.id }), expect.anything());
    expect(screen.getAllByText(/12 nd · de 270/)).toHaveLength(2);
    expect(screen.queryByText('Réessayer ce point')).not.toBeInTheDocument();
  });
  it('aborts old coordinates and never displays the old project’s delayed response', async () => {
    const onWeatherLoaded = vi.fn();
    let resolveOld!: (value: SeaOperationWaypointWeather) => void;
    vi.mocked(fetchSeaOperationWaypointWeather).mockReturnValueOnce(new Promise((resolve) => { resolveOld = resolve; })).mockResolvedValueOnce({ ...weather, wind: null, windMessage: 'Nouveau projet.', waves: null });
    const view = render(<SeaOperationWeatherPanel client={client} projectId="1" waypoints={[point]} onWeatherLoaded={onWeatherLoaded} />);
    await load();
    const signal = vi.mocked(fetchSeaOperationWaypointWeather).mock.calls[0][2]?.signal;
    view.rerender(<SeaOperationWeatherPanel client={client} projectId="2" waypoints={[point]} onWeatherLoaded={onWeatherLoaded} />);
    expect(signal?.aborted).toBe(true);
    await load();
    await act(async () => resolveOld(weather));
    expect(screen.getByText('Nouveau projet.')).toBeVisible();
    expect(screen.queryByText(/12 nd · de 270/)).not.toBeInTheDocument();
    expect(onWeatherLoaded).toHaveBeenCalledTimes(1);
    expect(onWeatherLoaded.mock.calls[0][1].projectId).toBe('2');
  });
  it('shows the recorded forecast without refreshing it and preserves it if explicit refresh fails', async () => {
    const onWeatherLoaded = vi.fn();
    vi.mocked(fetchSeaOperationWaypointWeather).mockRejectedValue(new Error('Réseau indisponible.'));
    render(<SeaOperationWeatherPanel client={client} projectId="1" waypoints={[{ ...point, weather }]} onWeatherLoaded={onWeatherLoaded} />);
    expect(screen.getByText(/12 nd · de 270/)).toBeVisible();
    await load();
    expect(fetchSeaOperationWaypointWeather).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Actualiser la météo' }));
    await load();
    expect(screen.getByText('Réseau indisponible.')).toBeVisible();
    expect(screen.getByText(/12 nd · de 270/)).toBeVisible();
    expect(onWeatherLoaded).not.toHaveBeenCalled();
  });
  it('preserves a recorded forecast when a successful refresh returns no values after the ETA', async () => {
    const onWeatherLoaded = vi.fn();
    vi.mocked(fetchSeaOperationWaypointWeather).mockResolvedValue({ ...weather, fetchedAt: '2026-10-23T12:00:00Z', wind: null, waves: null,
      windMessage: 'L’ETA est passée.', wavesMessage: 'L’ETA est passée.' });
    render(<SeaOperationWeatherPanel client={client} projectId="1" waypoints={[{ ...point, weather }]} onWeatherLoaded={onWeatherLoaded} />);
    await load();
    fireEvent.click(screen.getByRole('button', { name: 'Actualiser la météo' }));
    await load();
    expect(screen.getByText(/12 nd · de 270/)).toBeVisible();
    expect(screen.queryByText('L’ETA est passée.')).not.toBeInTheDocument();
    expect(onWeatherLoaded).toHaveBeenCalledWith(weather, expect.objectContaining({ pointId: 'p1' }), client);
  });
  it('shows the signed forecast and its validation date without live requests or refresh controls', async () => {
    const onWeatherLoaded = vi.fn();
    render(<SeaOperationWeatherPanel client={client} projectId="1" waypoints={[{ ...point, weather }, { ...point, id: 'p2' }]}
      readOnly validatedAt="2026-10-22T14:30:00Z" onWeatherLoaded={onWeatherLoaded} />);
    await load();
    expect(screen.getByText(/12 nd · de 270/)).toBeVisible();
    expect(screen.getByText(/Décision du Capitaine validée le 22\/10\/2026 14:30 UTC/)).toBeVisible();
    expect(screen.getByText(/non enregistrées.*lors de la validation/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Actualiser la météo' })).not.toBeInTheDocument();
    expect(fetchSeaOperationWaypointWeather).not.toHaveBeenCalled();
    expect(onWeatherLoaded).not.toHaveBeenCalled();
  });
  it('aborts an editable request when the signed revision opens and displays its saved values', async () => {
    let resolve!: (weather: SeaOperationWaypointWeather) => void;
    vi.mocked(fetchSeaOperationWaypointWeather).mockReturnValue(new Promise((done) => { resolve = done; }));
    const onWeatherLoaded = vi.fn();
    const view = render(<SeaOperationWeatherPanel client={client} projectId="1" waypoints={[point]} onWeatherLoaded={onWeatherLoaded} />);
    await load();
    const signal = vi.mocked(fetchSeaOperationWaypointWeather).mock.calls[0][2]?.signal;
    view.rerender(<SeaOperationWeatherPanel client={client} projectId="1" waypoints={[{ ...point, weather }]} readOnly onWeatherLoaded={onWeatherLoaded} />);
    expect(signal?.aborted).toBe(true);
    await act(async () => resolve({ ...weather, wind: { ...weather.wind!, speedKnots: 50 } }));
    expect(screen.getByText(/12 nd · de 270/)).toBeVisible();
    expect(screen.queryByText(/50 nd/)).not.toBeInTheDocument();
    expect(onWeatherLoaded).not.toHaveBeenCalled();
  });
  it('waits until Passage Plan is opened before making requests', async () => {
    vi.mocked(fetchSeaOperationWaypointWeather).mockResolvedValue(weather);
    const view = render(<SeaOperationWeatherPanel client={client} projectId="1" waypoints={[point]} active={false} />);
    await load();
    expect(fetchSeaOperationWaypointWeather).not.toHaveBeenCalled();
    view.rerender(<SeaOperationWeatherPanel client={client} projectId="1" waypoints={[point]} active />);
    await waitFor(() => expect(fetchSeaOperationWaypointWeather).toHaveBeenCalled(), { timeout: 2000 });
  });
  it('keeps the compact refresh engine active without repeating the waypoint weather cards', async () => {
    const onWeatherLoaded = vi.fn(), onStatusChange = vi.fn();
    vi.mocked(fetchSeaOperationWaypointWeather).mockResolvedValue(weather);
    render(<SeaOperationWeatherPanel client={client} projectId="1" waypoints={[point]} compact onWeatherLoaded={onWeatherLoaded} onStatusChange={onStatusChange} />);
    await load();
    expect(onWeatherLoaded).toHaveBeenCalledWith(weather, expect.anything(), client);
    expect(onStatusChange).toHaveBeenLastCalledWith({ [weatherRequestKey('1', point)]: { loading: false } }, client);
    expect(screen.queryByText('Houle significative (Hs)')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Actualiser la météo' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Actualiser la météo' }));
    await load();
    expect(fetchSeaOperationWaypointWeather).toHaveBeenCalledTimes(2);
  });

});
