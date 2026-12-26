import { createClient } from '@supabase/supabase-js';
import { expect, it } from 'vitest';
import { gouryWeatherPosition } from './gouryWeatherPosition';

const reference = { latitude: 50.149727, longitude: 1.128467, label: 'Dieppe – Le Tréport', source: 'reference' };
// Synthetic rectangle, with extra vertices on one edge and a repeated closing point.
const vertices = [[6, 6], [7, 6], [8, 6], [12, 6], [12, 12], [6, 12], [6, 6]].map(([north, east]) =>
  ({ latitude: `50° ${north}′ N`, longitude: `001° ${east}′ E` }));
const work = { name: 'Zone de Travaux', vertices };
const buffer = { name: 'Zone Tampon', vertices: vertices.slice(2, 5) };

function fixture(rows: unknown[], status = 200) {
  const requests: URL[] = [];
  const client = createClient('https://example.test', 'local-fixture', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async url => {
      requests.push(new URL(String(url)));
      return Response.json(status === 200 ? rows : { message: 'Accès refusé' }, { status });
    } },
  });
  return { client, requests, signal: new AbortController().signal };
}

it.each([vertices, [...vertices].reverse()].map(points => ({ points })))('uses the work polygon area, excluding the buffer in either winding', async ({ points }) => {
  const { client, requests, signal } = fixture([{ zones: [buffer, { ...work, vertices: points }] }]);
  expect(await gouryWeatherPosition(client, false, signal)).toEqual({
    latitude: 50.15, longitude: 1.15, label: reference.label, source: 'project',
  });
  expect(requests.map(url => url.pathname)).toEqual(['/rest/v1/projects']);
  expect(Object.fromEntries(requests[0].searchParams)).toEqual({
    select: 'zones:location_plan->zones', project_code: 'eq.P144', primary_vessel_name: 'eq.GOURY', archived_at: 'is.null',
  });
});

it('keeps the fixed centre when access or reliable geometry is unavailable', async () => {
  for (const zones of [[buffer], [work, work], [{ ...work, vertices: vertices.slice(0, 3) }],
    [{ ...work, vertices: [...vertices, { latitude: '', longitude: '' }] }],
    [{ ...work, vertices: vertices.map(point => ({ ...point, latitude: point.latitude.replace('50°', '49°') })) }]]) {
    const { client, signal } = fixture([{ zones }]);
    expect(await gouryWeatherPosition(client, false, signal)).toEqual(reference);
  }
  for (const status of [200, 403]) {
    const { client, requests, signal } = fixture([], status);
    expect(await gouryWeatherPosition(client, false, signal)).toEqual(reference);
    expect(requests).toHaveLength(1);
  }
});

it('keeps preview isolated and stops immediately on cancellation', async () => {
  const { client, requests, signal } = fixture([{ zones: [work] }]);
  expect(await gouryWeatherPosition(client, true, signal)).toEqual(reference);
  await expect(gouryWeatherPosition(client, false, AbortSignal.abort())).rejects.toMatchObject({ name: 'AbortError' });
  expect(requests).toEqual([]);
});
