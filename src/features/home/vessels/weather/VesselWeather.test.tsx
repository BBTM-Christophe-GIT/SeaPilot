import { createClient } from '@supabase/supabase-js';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createPortal } from 'react-dom';
import { expect, it, vi } from 'vitest';
import { fetchSeaOperationWaypointWeather } from '../../../seaOperations/seaOperationWeatherQueries';
import { MarineWeather, VesselWeather, VesselWeatherProvider } from './VesselWeather';
import type { VesselWeather as Reading } from './useVesselWeather';

vi.mock('../../../seaOperations/seaOperationWeatherQueries', () => ({ fetchSeaOperationWaypointWeather: vi.fn() }));

const time = '2026-12-26T14:00:00Z';
const position = { latitude: 49.646288, longitude: -1.616874, source: 'dpr' as const, reportDate: '2026-12-23', label: 'Port de Cherbourg' };
const forecast: NonNullable<Reading['forecast']> = {
  ...position, pointId: 'vessel-1', etaUtc: time, fetchedAt: time,
  wind: { time, speedKnots: 18, directionDegrees: 225, gustKnots: null }, windMessage: '',
  seaState: { component: 'total', time, heightMeters: 1.48, periodSeconds: 11, directionDegrees: 227 },
  waves: { component: 'swell', time, heightMeters: 1.13, periodSeconds: 9, directionDegrees: 221 }, wavesMessage: '',
  attribution: 'Open-Meteo', sourceUrl: 'https://open-meteo.com/en/docs/marine-weather-api',
};

it('partage le ciel et les mesures de la vignette avec le navire ouvert et révoque les deux vues ensemble', async () => {
  const client = createClient('https://example.test', 'fixture', { auth: { persistSession: false } });
  const fetch = vi.mocked(fetchSeaOperationWaypointWeather).mockResolvedValueOnce({ ...forecast, sky: { symbol: 'rain', time } })
    .mockResolvedValueOnce({ ...forecast, sky: { symbol: 'clearsky_day', time }, wind: null, seaState: undefined });
  const vessel = { name: 'GOURY', id: 1, crew: [], lengthOverall: 30.62 };
  const view = (opened: boolean, enabled = true) => <VesselWeatherProvider client={client} vessel={vessel} preview
    location={{ status: 'ready', point: { latitude: 50.149727, longitude: 1.128467, label: 'Dieppe – Le Tréport', source: 'reference' } }}
    viewer={{ roles: ['direction'], personId: null, moduleKeys: enabled ? ['seaOperations'] : [] }}>
    <button aria-label="Ouvrir GOURY" aria-describedby="meteo"><VesselWeather tileId="meteo" /></button>
    {opened && createPortal(<VesselWeather />, document.body)}
  </VesselWeatherProvider>;
  const { rerender } = render(view(false));
  const button = screen.getByRole('button', { name: 'Ouvrir GOURY' });
  await waitFor(() => expect(button).toHaveAccessibleDescription(/Pluvieux.*Dieppe.*1,48 m.*18 nd.*5 Bft.*SO 225°/));
  expect(button.querySelector('summary, button, details, a')).toBeNull();
  expect(button.querySelector('.hv-marine')).toHaveAttribute('data-sky', 'rain');
  rerender(view(true));
  expect(document.querySelectorAll('.hv-marine[data-sky=rain]')).toHaveLength(2);
  expect(document.querySelector('summary')).toHaveTextContent('1,48 m');
  expect(fetch).toHaveBeenCalledOnce();
  fireEvent.click(document.querySelector('summary')!);
  fireEvent.click(screen.getByRole('button', { name: 'Actualiser' }));
  await waitFor(() => expect(document.querySelectorAll('.hv-marine[data-sky=clear]')).toHaveLength(2));
  expect(button).toHaveTextContent('Hs houle 1,13 m');
  expect(button).not.toHaveTextContent('225°');
  rerender(view(true, false));
  expect(document.querySelector('.hv-tile-weather, .hv-marine, .hv-weather')).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(2);
});

it('distinguishes total Hs from swell and shows wind origin, force and the last reported port', () => {
  const refresh = vi.fn();
  const { container } = render(<MarineWeather status="ready" position={position} forecast={forecast} refresh={refresh} />);
  const bar = container.querySelector('summary')!;
  expect(bar).toHaveTextContent('1,48 m');
  expect(bar).not.toHaveTextContent('1,13 m');
  expect(bar).toHaveTextContent('18 nd · 5 Bft');
  expect(bar).toHaveTextContent('SO 225°');
  expect(bar).toHaveTextContent('Venteux · 15:00 · Port de Cherbourg · DPR du 23/12/2026');
  expect(container.querySelector('.hv-marine')).toHaveAttribute('data-windy', 'true');
  expect(container.querySelector('.hv-marine')).not.toHaveAttribute('data-sky');
  fireEvent.click(bar);
  expect(screen.getByText(/Dernier port d’arrivée renseigné/)).toBeVisible();
  expect(screen.getByText(/Hs houle · 1,13 m/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Actualiser' }));
  expect(refresh).toHaveBeenCalledOnce();
  fireEvent.keyDown(bar, { key: 'Escape' });
  expect(container.querySelector('details')).not.toHaveAttribute('open');
});

it.each([
  ['clearsky_day', 'clear', 'Ensoleillé'], ['clearsky_night', 'clear', 'Nuit claire'],
  ['partlycloudy_day', 'partly', 'Éclaircies'], ['cloudy', 'cloudy', 'Nuageux'], ['heavyrain', 'rain', 'Pluvieux'],
  ['lightrainshowersandthunder_day', 'thunder', 'Orageux'], ['fog', 'fog', 'Brouillard'], ['snow', 'snow', 'Neige'],
])('uses %s on GOURY and keeps wind direction out of the picture', (symbol, kind, label) => {
  const project = { latitude: 50.149727, longitude: 1.128467, label: 'Dieppe – Le Tréport', source: 'project' as const };
  const data = { ...forecast, sky: { symbol, time } };
  const { container, rerender } = render(<MarineWeather status="ready" position={project} forecast={data} refresh={vi.fn()} />);
  const bar = container.querySelector('summary')!;
  expect(bar).toHaveTextContent(label);
  expect(bar).toHaveTextContent('Dieppe – Le Tréport');
  expect(bar).not.toHaveTextContent('Point GO');
  expect(bar).toHaveTextContent('SO 225°');
  const backdrop = container.querySelector('.hv-marine')!;
  expect(backdrop).toHaveAttribute('data-sky', kind);
  const html = backdrop.outerHTML;
  rerender(<MarineWeather status="ready" position={project} forecast={{ ...data, wind: { ...data.wind!, directionDegrees: 90 } }} refresh={vi.fn()} />);
  expect(container.querySelector('.hv-marine')!.outerHTML).toEqual(html);
  expect(bar).toHaveTextContent('E 90°');
  fireEvent.click(bar);
  expect(screen.getByText('Centre de la zone de travaux du projet')).toBeVisible();
  expect(screen.getByText('MET Norway')).toBeVisible();
});

it('preserves zero, labels swell-only coverage and clears stale weather when no position is available', () => {
  const { container, rerender } = render(<MarineWeather status="ready" refresh={vi.fn()} forecast={{ ...forecast,
    seaState: undefined, wind: { time, speedKnots: 0, directionDegrees: null, gustKnots: null } }} />);
  expect(container.querySelector('summary')).toHaveTextContent('Hs houle 1,13 m');
  expect(container.querySelector('summary')).toHaveTextContent('0 nd · 0 Bft');
  rerender(<MarineWeather status="no-position" refresh={vi.fn()} />);
  expect(container.querySelector('.hv-marine')).toBeNull();
  expect(container.querySelector('summary')).toHaveTextContent('Aucun port d’arrivée DPR localisable');
  rerender(<MarineWeather status="hidden" refresh={vi.fn()} />);
  expect(container).toBeEmptyDOMElement();
});
