import type { SupabaseClient } from '@supabase/supabase-js';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { fetchSeaOperationWaypointWeather } from '../../../seaOperations/seaOperationWeatherQueries';
import type { VesselFix } from '../../../seaOperations/seaOperationVesselPositions';
import type { ManagerHomeViewer } from '../../managerHomeData';
import type { HomeVessel } from '../crew/roster';
import { useCrewActions } from '../crew/useCrewActions';
import { useVesselWeather } from '../weather/useVesselWeather';
import FleetMap from './FleetMap';
import { fetchFleetSchedule } from './fleetProjects';
import { currentPoint, useFleetPositions } from './useFleetPositions';

function schedule(projectDays: number) {
  return new Map([[1, Array.from({ length: 7 }, (_, i) => ({
    date: new Date(Date.UTC(2026, 11, 26 + i)).toISOString().slice(0, 10),
    projects: i < projectDays ? [{ code: 'P144', name: 'Parc éolien', position: { latitude: 50.149727, longitude: 1.128467 } }] : [],
  }))]]);
}

vi.mock('./fleetProjects', async importOriginal => ({
  ...await importOriginal<typeof import('./fleetProjects')>(),
  fetchFleetSchedule: vi.fn(async () => schedule(5)),
}));
vi.mock('./fleetForecast', () => ({
  useFleetForecast: () => ({ status: 'ready', byDate: new Map([[day,
    { date: day, time: '2026-12-26T11:00:00Z', symbol: 'cloudy', windKnots: 12, temperature: 9, hsMeters: 1.4 }]]) }),
}));
vi.mock('../../../seaOperations/seaOperationWeatherQueries', () => ({
  fetchSeaOperationWaypointWeather: vi.fn(async () => ({ wind: { speedKnots: 8 } })),
}));
const day = '2026-12-26';
const ship: HomeVessel = { id: 1, name: 'GOURY', lengthOverall: 31, crew: [
  { personId: 1, name: 'Camille TEST', functionLabel: 'Capitaine', station: 'bridge' },
  { personId: 2, name: 'Lou TEST', functionLabel: 'Matelot', station: 'aft' },
] };
const other = { ...ship, id: 2, name: 'SUROIT', crew: [] };
const original: VesselFix = { vessel_id: 1, latitude: null, longitude: null, changed_at: null, version: 0, can_edit: true };
const observed = { ...original, latitude: 49.42, longitude: 0, changed_at: '2026-12-25T23:35:12Z', version: 1 };

function example(conflict = false, initial = original) {
  let fix = initial;
  const rpc = vi.fn(async (name: string, args: Record<string, number | null>) => {
    if (name === 'sea_operation_vessel_positions_with_gps') return { data: [fix] };
    if (name === 'sea_operation_latest_route') return { data: [
      { vessel_id: 1, latitude: 50.08, longitude: 1.15, point_number: '3', eta: '2025-01-05T05:30' },
    ] };
    if (name === 'sea_operation_save_vessel_position') {
      if (conflict) {
        fix = observed;
        return { error: { code: '40001' } };
      }
      fix = { ...observed, latitude: args.p_latitude, longitude: args.p_longitude, version: fix.version + 1 };
      return { data: [fix] };
    }
    throw new Error('RPC inattendue');
  });
  return { client: { rpc } as unknown as SupabaseClient, rpc };
}

function Fixture({ client, viewer, preview = true }: { client: SupabaseClient; viewer: ManagerHomeViewer; preview?: boolean }) {
  const positions = useFleetPositions(client, [ship, other], viewer, true, day);
  const crewActions = useCrewActions(viewer);
  const weather = useVesselWeather(client, ship, viewer, true, positions.locate(ship));
  return <>
    <output aria-label="Météo">{weather.position?.source} {weather.status}</output>
    <FleetMap positions={positions} client={client} day={day} viewer={viewer} crewActions={crewActions} preview={preview} />
    {crewActions.overlay}
  </>;
}

it('donne priorité au relevé du jour à Paris puis au nouveau port du lendemain', () => {
  const port = { source: 'dpr' as const, label: 'Le Havre', latitude: 49.49, longitude: 0.1, reportDate: day };
  expect(currentPoint(observed, port)).toMatchObject({ latitude: 49.42, longitude: 0, source: 'manual' });
  expect(currentPoint(observed, { ...port, reportDate: '2026-12-27' })?.source).toBe('dpr');
  expect(currentPoint(original, port)).toEqual(port);
});

const button = (name: string) => screen.getByRole('button', { name });
const open = async () => fireEvent.click(await screen.findByRole('button', { name: 'GOURY · P144' }, { timeout: 5000 }));
function setPoint() {
  fireEvent.click(button('Repositionner'));
  fireEvent.change(screen.getByLabelText('Latitude'), { target: { value: '49,42' } });
  fireEvent.change(screen.getByLabelText('Longitude'), { target: { value: '000° 00.000′ E' } });
}

it.each(['capitaine', 'marin'] as const)('limite la carte au navire affecté au %s, annule, enregistre et rétablit P144', async role => {
  const { client, rpc } = example();
  const viewer = { roles: [role], personId: role === 'capitaine' ? 1 : 2 };
  const weather = vi.mocked(fetchSeaOperationWaypointWeather);
  weather.mockClear();
  const { unmount } = render(<Fixture client={client} viewer={viewer} />);
  await open();
  expect(rpc).toHaveBeenCalledWith('sea_operation_vessel_positions_with_gps', { p_vessel_ids: [1] });
  expect(screen.queryByText(/SUROIT/)).toBeNull();
  const watch = within(screen.getByRole('complementary', { name: 'Bordée de GOURY' }));
  expect(watch.getByText('Camille TEST')).toBeVisible();
  expect(watch.getByText('Lou TEST')).toBeVisible();
  setPoint();
  fireEvent.click(button('Annuler'));
  expect(rpc).toHaveBeenCalledWith('sea_operation_latest_route', { p_vessel_id: 1 });
  expect(rpc.mock.calls.some(([name]) => name === 'sea_operation_save_vessel_position')).toBe(false);
  expect(weather).toHaveBeenCalledOnce();
  setPoint();
  fireEvent.click(button('Enregistrer'));
  await waitFor(() => expect(screen.getByLabelText('Météo')).toHaveTextContent('manual ready'));
  expect(weather.mock.calls.at(-1)?.[1]).toMatchObject({ latitude: 49.42, longitude: 0 });
  expect(rpc).toHaveBeenCalledWith('sea_operation_save_vessel_position',
    { p_vessel_id: 1, p_latitude: 49.42, p_longitude: 0, p_expected_version: 0 });
  unmount();
  render(<Fixture client={client} viewer={viewer} />);
  await open();
  fireEvent.click(button('Revenir à P144'));
  fireEvent.click(button('Enregistrer'));
  await waitFor(() => expect(screen.getByLabelText('Météo')).toHaveTextContent('reference ready'));
  expect(weather.mock.calls.at(-1)?.[1]).toMatchObject({ latitude: 50.149727, longitude: 1.128467 });
});

it('relit la dernière position au lieu de remplacer un relevé concurrent', async () => {
  const { client } = example(true);
  render(<Fixture client={client} viewer={{ roles: ['capitaine'], personId: 1 }} />);
  await open();
  setPoint();
  fireEvent.change(screen.getByLabelText('Longitude'), { target: { value: '2' } });
  fireEvent.click(button('Enregistrer'));
  expect(await screen.findByText(/Position modifiée entre-temps/)).toBeVisible();
  await waitFor(() => expect(screen.getByLabelText('Météo')).toHaveTextContent('manual ready'));
  expect(vi.mocked(fetchSeaOperationWaypointWeather).mock.calls.at(-1)?.[1]).toMatchObject({ longitude: 0 });
});

it('ouvre le même menu que la 3D seulement sur les noms accessibles et conserve la bordée', async () => {
  const { client } = example();
  render(<Fixture client={client} viewer={{ roles: ['marin'], personId: 2,
    moduleKeys: ['seaOperations', 'humanResources', 'workingTime'] }} />);
  await open();
  expect(screen.queryByRole('button', { name: 'Camille TEST' })).toBeNull();
  fireEvent.click(button('Lou TEST'));
  expect(screen.getByRole('menuitem', { name: 'Fiche RH' })).toBeVisible();
  const item = screen.getByRole('menuitem', { name: 'Suivi du temps de travail' });
  fireEvent.keyDown(item, { key: 'Escape' });
  expect(screen.queryByRole('menu')).toBeNull();
  expect(button('Lou TEST')).toHaveFocus();
  expect(screen.getByText('Camille TEST')).toBeVisible();
});

it('affiche Navire à quai sur la carte et dans la bordée quand le planning est vide', async () => {
  vi.mocked(fetchFleetSchedule).mockResolvedValueOnce(schedule(0));
  const { client } = example();
  render(<Fixture client={client} viewer={{ roles: ['marin'], personId: 2 }} />);
  const marker = await screen.findByRole('button', { name: 'GOURY · Navire à quai' }, { timeout: 5000 });
  expect(marker).toHaveTextContent('Navire à quai');
  fireEvent.click(marker);
  const panel = within(screen.getByRole('complementary', { name: 'Bordée de GOURY' }));
  expect(panel.getByText('Navire à quai', { selector: 'small' })).toBeVisible();
  expect(panel.getAllByRole('button', { name: /Navire à quai/ })).toHaveLength(7);
});

it('distingue un planning en cours de lecture ou indisponible d’un navire à quai', async () => {
  let fail!: () => void;
  vi.mocked(fetchFleetSchedule).mockReturnValueOnce(new Promise((_, reject) => {
    fail = () => reject(new Error('Planning indisponible'));
  }));
  const { client } = example();
  render(<Fixture client={client} viewer={{ roles: ['capitaine'], personId: 1 }} />);
  fireEvent.click(await screen.findByRole('button', { name: 'GOURY · Projet…' }, { timeout: 5000 }));
  expect(screen.getByText('Lecture du planning…')).toBeVisible();
  fail();
  expect(await screen.findByText('Planning indisponible.')).toBeVisible();
  expect(button('GOURY · Indisponible')).toBeVisible();
  expect(screen.queryByText('Navire à quai')).toBeNull();
});

it('affiche la semaine au clic, puis propose le dernier GO et actualise la météo après confirmation', async () => {
  const { client, rpc } = example();
  const weather = vi.mocked(fetchSeaOperationWaypointWeather);
  weather.mockClear();
  render(<Fixture client={client} viewer={{ roles: ['capitaine'], personId: 1 }} />);
  await open();
  const week = within(await screen.findByRole('region', { name: 'Planning sur 7 jours' }));
  const dates = week.getAllByRole('button');
  expect(dates).toHaveLength(7);
  expect(dates[0]).toHaveAccessibleName(/26 déc.*Parc éolien.*Nuageux.*12 nd.*4 Bft.*Hs 1,4 m/);
  expect(within(dates[0]).getByText('Hs 1,4 m')).toBeVisible();
  expect(within(dates[0]).getByText('4 Bft')).toBeVisible();
  expect(week.getByTitle('Navire à quai')).toBeVisible();
  expect(dates[6]).toHaveAccessibleName(/Navire à quai/);
  fireEvent.click(dates[6]);
  expect(week.getByText('Navire à quai', { selector: 'strong' })).toBeVisible();
  expect(week.getByText('Prévision indisponible')).toBeVisible();
  expect(rpc).toHaveBeenCalledOnce();
  fireEvent.click(button('Repositionner'));
  expect(await screen.findByText(/Point prévu n° 3/)).toBeVisible();
  expect(screen.getByLabelText('Latitude')).toHaveValue('50.080000');
  expect(screen.getByLabelText('Longitude')).toHaveValue('1.150000');
  expect(weather).toHaveBeenCalledOnce();
  fireEvent.click(button('Enregistrer'));
  await waitFor(() => expect(weather.mock.calls.at(-1)?.[1]).toMatchObject({ latitude: 50.08, longitude: 1.15 }));
});

it('conserve les coordonnées déjà modifiées pendant la recherche du dernier GO', async () => {
  const { client } = example();
  render(<Fixture client={client} viewer={{ roles: ['capitaine'], personId: 1 }} />);
  await open();
  setPoint();
  const restore = await screen.findByRole('button', { name: 'Reprendre le point prévu' });
  expect(screen.getByLabelText('Latitude')).toHaveValue('49,42');
  fireEvent.click(restore);
  expect(screen.getByLabelText('Latitude')).toHaveValue('50.080000');
});

const radio = { ...original, ais_mmsi: '228000001', ais_provider: 'shiptrail' as const, ais_latitude: 49.9, ais_longitude: 1.12 };
const onboard = { ...original, gps_paired: true, gps_latitude: 50.09, gps_longitude: 1.02 };

it.each(['capitaine', 'marin'] as const)('montre le GPS sans MMSI au %s de la bordée sans gestion de clé', async role => {
  const { client, rpc } = example(false, { ...onboard, gps_observed_at: new Date(Date.now() - 70_000).toISOString() });
  render(<Fixture client={client} viewer={{ roles: [role], personId: role === 'capitaine' ? 1 : 2 }} preview={false} />);
  await open();
  expect(button('GOURY · P144')).toHaveAccessibleDescription(/Signal GPS du/);
  expect(screen.getByText(/^Signal GPS du bord/)).toBeVisible();
  expect(screen.getByText(/^Météo · P144/)).toBeVisible();
  expect(screen.queryByText(/Clé active/)).toBeNull();
  expect(screen.queryByRole('link', { name: 'Shiptrail' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Voir sur MarineTraffic' })).toBeNull();
  expect(rpc).toHaveBeenCalledOnce();
});

it('propose la liaison du bord uniquement à un administrateur autorisé et conserve la date AIS', async () => {
  const { client } = example(false, { ...radio, ...onboard, ais_mmsi: '228467700',
    gps_observed_at: new Date(Date.now() - 60_000).toISOString(), ais_observed_at: new Date(Date.now() - 86400_000).toISOString() });
  render(<Fixture client={client} viewer={{ roles: ['admin'], personId: 3 }} preview={false} />);
  await open();
  expect(button('GOURY · P144')).toHaveTextContent(/GPS · P144/);
  expect(screen.getByText(/Dernier AIS ·/)).toBeVisible();
  expect(screen.getByText(/GPS du bord · Clé active/)).toBeVisible();
  expect(screen.getByRole('link', { name: 'Shiptrail' })).toHaveAttribute('href', 'https://shiptrail.io/vessel/228467700');
  expect(screen.getByRole('link', { name: 'Voir sur MarineTraffic' })).toHaveAttribute('href', expect.stringContaining('/shipid:402837/'));
});

it('affiche automatiquement un point AIS récent et conserve P144 pour les alertes et la météo', async () => {
  const { client, rpc } = example(false, { ...radio, ais_observed_at: new Date(Date.now() - 3 * 60_000).toISOString() });
  render(<Fixture client={client} viewer={{ roles: ['capitaine'], personId: 1 }} />);
  await open();
  expect(button('GOURY · P144')).toHaveAccessibleDescription(/Signal AIS du/);
  expect(screen.getByText(/^Signal AIS ·/)).toBeVisible();
  expect(screen.getByText(/^Météo · P144/)).toBeVisible();
  expect(within(screen.getByRole('complementary')).getByRole('link', { name: 'Shiptrail' }))
    .toHaveAttribute('href', 'https://shiptrail.io/vessel/228000001');
  expect(screen.getByRole('link', { name: 'Voir sur MarineTraffic' }))
    .toHaveAttribute('href', 'https://www.marinetraffic.com/fr/ais/details/ships/mmsi:228000001');
  expect(rpc).toHaveBeenCalledOnce();
  expect(screen.queryByRole('button', { name: /^(AIS|Derniers signaux AIS)$/ })).toBeNull();
  setPoint();
  fireEvent.click(button('Enregistrer'));
  await waitFor(() => expect(screen.getByLabelText('Météo')).toHaveTextContent('manual ready'));
  expect(button('GOURY · P144')).not.toHaveAccessibleDescription(/Signal AIS du/);
  expect(screen.getByText(/temporairement le relevé manuel/)).toBeVisible();
  fireEvent.click(button('Revenir au dernier signal AIS'));
  expect(button('GOURY · P144')).toHaveAccessibleDescription(/Signal AIS du/);
  expect(screen.getByLabelText('Météo')).toHaveTextContent('manual ready');
});

it('place le navire au dernier signal même ancien dès l’ouverture et garde le relevé météo sans écriture', async () => {
  const { client, rpc } = example(false, { ...radio, ...observed, ais_observed_at: new Date(Date.now() - 25 * 86400_000).toISOString() });
  render(<Fixture client={client} viewer={{ roles: ['marin'], personId: 2 }} />);
  await open();
  expect(button('GOURY · P144')).toHaveAccessibleDescription(/Ancien signal AIS/);
  expect(button('GOURY · P144')).toHaveTextContent(/AIS ancien/);
  expect(screen.getByText(/^Météo · Relevé du/)).toBeVisible();
  expect(screen.getByText(/^Ancien signal AIS/)).toBeVisible();
  fireEvent.click(button('Voir le relevé manuel sur la carte'));
  expect(button('GOURY · P144')).not.toHaveAccessibleDescription(/AIS/);
  fireEvent.click(button('Revenir au dernier signal AIS'));
  expect(button('GOURY · P144')).toHaveAccessibleDescription(/Ancien signal AIS/);
  expect(rpc).toHaveBeenCalledOnce();
});

it('ouvre Shiptrail par MMSI même sans observation AIS, sans lancer de collecte depuis le navigateur', async () => {
  const { client, rpc } = example(false, { ...original, ais_mmsi: radio.ais_mmsi });
  render(<Fixture client={client} viewer={{ roles: ['marin'], personId: 2 }} />);
  await open();
  expect(screen.getByText(/Aucun signal AIS enregistré/)).toBeVisible();
  const link = screen.getByRole('link', { name: 'Shiptrail' });
  expect(link).toHaveAttribute('href', 'https://shiptrail.io/vessel/228000001');
  expect(link).toHaveAttribute('target', '_blank');
  expect(link).toHaveAttribute('rel', 'noreferrer');
  expect(screen.getByRole('link', { name: 'Voir sur MarineTraffic' })).toBeVisible();
  expect(rpc).toHaveBeenCalledOnce();
});

it.each(['capitaine', 'marin'] as const)('attribue le point à MarineTraffic sans doubler le lien du navire pour le %s', async role => {
  const { client, rpc } = example(false, { ...radio, ais_mmsi: '228467700', ais_provider: 'marinetraffic',
    ais_observed_at: new Date(Date.now() - 3 * 60_000).toISOString() });
  render(<Fixture client={client} viewer={{ roles: [role], personId: role === 'capitaine' ? 1 : 2 }} preview={false} />);
  await open();
  const panel = within(screen.getByRole('complementary'));
  expect(panel.getByText(/^Signal AIS ·/)).toBeVisible();
  expect(panel.getByRole('link', { name: /MarineTraffic/ })).toHaveAttribute('href', expect.stringContaining('/shipid:402837/'));
  expect(panel.getByRole('link', { name: 'Shiptrail' })).toHaveAttribute('href', 'https://shiptrail.io/vessel/228467700');
  expect(screen.getAllByRole('link', { name: 'MarineTraffic' })).toHaveLength(2);
  expect(panel.getByText(/^Météo · P144/)).toBeVisible();
  expect(rpc).toHaveBeenCalledOnce();
});

it('distingue la source Kpler AIS du lien de consultation MarineTraffic', async () => {
  const { client } = example(false, { ...radio, ais_provider: 'kpler', ais_observed_at: new Date(Date.now() - 90 * 60_000).toISOString() });
  render(<Fixture client={client} viewer={{ roles: ['capitaine'], personId: 1 }} />);
  await open();
  const panel = within(screen.getByRole('complementary'));
  expect(panel.getByText(/^Ancien signal AIS/)).toBeVisible();
  expect(panel.getByText(/Kpler AIS/)).toBeVisible();
  expect(panel.getByRole('link', { name: 'Voir sur MarineTraffic' })).toHaveAttribute('href', expect.stringContaining('/mmsi:228000001'));
  expect(screen.getByRole('link', { name: 'Kpler AIS' })).toHaveAttribute('href', 'https://developers.kpler.com/spec/ais');
});

it('conserve la source VesselFinder et propose Shiptrail pour le même émetteur', async () => {
  const { client } = example(false, { ...radio, ais_provider: 'vesselfinder', ais_observed_at: new Date().toISOString() });
  render(<Fixture client={client} viewer={{ roles: ['capitaine'], personId: 1 }} />);
  await open();
  const panel = within(screen.getByRole('complementary'));
  expect(panel.getByRole('link', { name: 'VesselFinder' })).toHaveAttribute('href', 'https://www.vesselfinder.com/vessels/details/228000001');
  expect(panel.getByRole('link', { name: 'Shiptrail' })).toHaveAttribute('href', 'https://shiptrail.io/vessel/228000001');
});
