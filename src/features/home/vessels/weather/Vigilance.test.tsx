import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { canViewVesselWeather } from './useVesselWeather';
import { LocalWarning, LocalWarningDetails, NationalVigilance, useLocalVigilance, VigilanceProvider } from './Vigilance';
import { validVigilanceMap, vigilancePeriods, type VigilanceMap, type VigilancePeriod } from './vigilanceModel';

const now = '2026-12-26T14:00:00Z';
const dieppe = { latitude: 50.149727, longitude: 1.128467 };
const inland = { latitude: 47.217, longitude: -1.55 };
const wind: VigilancePeriod = {
  color: 'yellow', phenomenon: 'Vent', zone: '76', start: '2026-12-26T13:00:00Z', end: '2026-12-26T15:00:00Z',
};
const waves: VigilancePeriod = { ...wind, zone: '7610', color: 'orange', phenomenon: 'Vagues-submersion' };
const storm: VigilancePeriod = { ...wind, color: 'red', phenomenon: 'Orages', start: '2026-12-26T14:30:00Z' };
const map: VigilanceMap = { issuedAt: '2026-12-26T09:00:00Z', periods: [wind, storm, waves, { ...waves, zone: '4410' }] };

function Tile({ name, position }: { name: string; position?: typeof dieppe }) {
  const local = useLocalVigilance(position);
  return <section aria-label={name}>
    <LocalWarning local={local} name={name} />
    <LocalWarningDetails local={local} />
  </section>;
}

function fixture(enabled = true) {
  return <VigilanceProvider enabled={enabled}>
    <NationalVigilance />
    <Tile name="GOURY" position={dieppe} />
    <Tile name="Nantes" position={inland} />
    <Tile name="Sans GO" />
    <Tile name="Au large" position={{ latitude: 48, longitude: -9 }} />
  </VigilanceProvider>;
}

function service(data: unknown = map) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(now));
  const read = vi.fn(async () => Response.json(data));
  vi.stubGlobal('fetch', read);
  return read;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('lit une seule carte nationale et limite les vigilances du navire au point prévu et à son littoral', async () => {
  const read = service();
  const view = render(fixture(false));
  expect(read).not.toHaveBeenCalled();
  expect(screen.queryByRole('button')).toBeNull();
  view.rerender(fixture());
  const button = await screen.findByRole('button', { name: /Vigilance Météo-France · GOURY.*Littoral.*Orange.*Vagues-submersion/ });
  expect(button).toHaveTextContent('Vagues-submersion +2');
  expect(read).toHaveBeenCalledExactlyOnceWith('/api/vigilance', expect.objectContaining({ credentials: 'omit' }));
  expect(within(screen.getByRole('region', { name: 'Nantes' })).queryByRole('button')).toBeNull();
  expect(screen.getByRole('region', { name: 'Sans GO' })).toBeEmptyDOMElement();
  expect(screen.getByRole('region', { name: 'Au large' })).toHaveTextContent('hors des zones');
  fireEvent.click(button);
  const local = screen.getByRole('dialog');
  expect(local.querySelectorAll('.hv-vigilance-line')).toHaveLength(3);
  expect(local).toHaveTextContent('À venir · 26/12/2026 15:30');
  expect(local).not.toHaveTextContent('Loire-Atlantique');
  fireEvent.keyDown(local, { key: 'Escape' });
  fireEvent.click(screen.getByRole('button', { name: 'Vigilance Météo-France' }));
  expect(screen.getByRole('dialog')).toHaveTextContent('Loire-Atlantique');
  view.rerender(fixture(false));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByText(/Vagues-submersion/)).toBeNull();
});

it('met à jour le badge au début puis à la fin de la vigilance sans nouvel appel', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(new Date(now));
  const read = vi.fn(async () => Response.json({ ...map, periods: [
    { ...wind, start: '2026-12-26T14:01:00Z', end: '2026-12-26T14:02:00Z' },
  ] }));
  vi.stubGlobal('fetch', read);
  render(fixture());
  await act(async () => { await vi.dynamicImportSettled(); });
  const button = () => screen.queryByRole('button', { name: /Météo-France · GOURY/ });
  expect(button()).toHaveTextContent('Vent · dès 15:01');
  await act(() => vi.advanceTimersByTimeAsync(60_000));
  expect(button()).toHaveTextContent(/^Vent$/);
  await act(() => vi.advanceTimersByTimeAsync(60_000));
  expect(button()).toBeNull();
  expect(read).toHaveBeenCalledOnce();
});

it('écarte les cartes périmées, futures et invalides sans présenter une absence de danger', async () => {
  const expired = { ...map, issuedAt: '2026-12-25T20:00:00Z' };
  expect(validVigilanceMap({ ...map, issuedAt: '2026-12-26T14:02:00Z' }, Date.parse(now))).toBe(false);
  expect(validVigilanceMap({ ...map, periods: [{ ...wind, start: wind.end }] }, Date.parse(now))).toBe(false);
  expect(vigilancePeriods(map, Date.parse(wind.end))).toEqual([]);
  service(expired);
  render(fixture());
  expect(await screen.findByRole('button', { name: /Vigilance Météo-France indisponible/ })).toBeVisible();
  expect(screen.queryByText(/Aucune vigilance/)).toBeNull();
  expect(screen.queryByRole('button', { name: /Météo-France · GOURY/ })).toBeNull();
});

it.each(['marin', 'capitaine'] as const)('respecte le périmètre météo de %s', role => {
  const vessel = { name: 'GOURY', id: 1, crew: [
    { personId: 5, name: 'Test', functionLabel: role, station: 'aft' as const },
  ], lengthOverall: 30 };
  const viewer = { roles: [role], personId: 5, moduleKeys: ['seaOperations' as const] };
  expect(canViewVesselWeather(vessel, viewer)).toBe(true);
  expect(canViewVesselWeather(vessel, { ...viewer, personId: 6 })).toBe(false);
  expect(canViewVesselWeather(vessel, { ...viewer, moduleKeys: [] })).toBe(false);
});
