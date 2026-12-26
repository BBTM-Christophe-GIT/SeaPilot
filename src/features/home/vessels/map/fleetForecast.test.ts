import type { SupabaseClient } from '@supabase/supabase-js';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useFleetForecast } from './fleetForecast';

const point = { date: '2026-12-26', latitude: 50.149727, longitude: 1.128467 };
const days = [{ ...point, confidential: 'Ne pas transmettre' }, { ...point, date: '2026-12-27' }];
const row = { date: point.date, time: point.date + 'T11:00:00Z', temperature: 8,
  symbol: 'rain', direction: 0, windKnots: 17, hsMeters: 1.5 };
const reply = (results = [row]) => Response.json({ results });
function fixture() {
  const session = { data: { session: { user: { id: 'alice' }, access_token: 'fixture' } } };
  const getSession = vi.fn(async () => session);
  const client = { auth: { getSession } } as unknown as SupabaseClient;
  return { client, getSession };
}
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-25T23:30:00Z'));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('attend une position et partage une lecture de la semaine entre deux ouvertures du même navire', async () => {
  const { client } = fixture();
  const fetcher = vi.fn<typeof fetch>(async () => reply([row, { ...row, date: days[1].date }]));
  vi.stubGlobal('fetch', fetcher);
  const view = (open: boolean) => useFleetForecast(client, 1, open ? days : [], false);
  const first = renderHook(view, { initialProps: false });
  expect(first.result.current.status).toBe('empty');
  expect(fetcher).not.toHaveBeenCalled();
  first.rerender(true);
  await waitFor(() => expect(first.result.current.status).toBe('ready'));
  expect(first.result.current.byDate).toEqual(new Map([[point.date, row]]));
  first.unmount();
  const again = renderHook(view, { initialProps: true });
  await waitFor(() => expect(again.result.current.status).toBe('ready'));
  expect(fetcher).toHaveBeenCalledOnce();
  const [url, options] = fetcher.mock.calls[0];
  expect(url).toBe('/api/sea-operation-weather?week=1');
  expect(new Headers(options?.headers).get('authorization')).toBe('Bearer fixture');
  expect(JSON.parse(String(options?.body))).toEqual({ transit: { vesselId: '1', date: point.date }, days: [point, days[1]] });
});

it('écarte une arrivée tardive après déplacement, même sans changement de navire', async () => {
  const { client } = fixture();
  let resolve!: (response: Response) => void;
  const fetcher = vi.fn<typeof fetch>().mockImplementationOnce(() => new Promise<Response>(done => { resolve = done; }))
    .mockResolvedValueOnce(reply([{ ...row, windKnots: 34 }]));
  vi.stubGlobal('fetch', fetcher);
  const { result, rerender } = renderHook((latitude: number) => useFleetForecast(client, 1, [{ ...point, latitude }], false),
    { initialProps: 49 });
  await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
  rerender(50);
  await waitFor(() => expect(result.current.status).toBe('ready'));
  await act(async () => resolve(reply()));
  expect(result.current.byDate.get(point.date)?.windKnots).toBe(34);
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it('invalide les résultats sur changement de compte, même avec la même position', async () => {
  const { client, getSession } = fixture();
  const fetcher = vi.fn<typeof fetch>(async () => {
    getSession.mockResolvedValue({ data: { session: { user: { id: 'bob' }, access_token: 'fixture2' } } });
    return reply();
  });
  vi.stubGlobal('fetch', fetcher);
  const first = renderHook(() => useFleetForecast(client, 1, days, false));
  await waitFor(() => expect(first.result.current.status).toBe('unavailable'));
  const next = renderHook(() => useFleetForecast(client, 1, days, false));
  await waitFor(() => expect(next.result.current.status).toBe('ready'));
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it('ne transforme pas une erreur du service en prévision et permet de réessayer', async () => {
  const { client } = fixture();
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null, { status: 403 })).mockResolvedValueOnce(reply());
  vi.stubGlobal('fetch', fetcher);
  const first = renderHook(() => useFleetForecast(client, 1, days, false));
  await waitFor(() => expect(first.result.current.status).toBe('unavailable'));
  first.unmount();
  const next = renderHook(() => useFleetForecast(client, 1, days, false));
  await waitFor(() => expect(next.result.current.status).toBe('ready'));
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it('préserve les données atmosphériques quand la hauteur manque ou est invalide', async () => {
  const { client } = fixture();
  vi.stubGlobal('fetch', vi.fn(async () => reply([{ ...row, hsMeters: -1 }])));
  const { result } = renderHook(() => useFleetForecast(client, 1, [point], false));
  await waitFor(() => expect(result.current.status).toBe('ready'));
  expect(result.current.byDate.get(point.date)).toEqual({ ...row, hsMeters: null });
});
