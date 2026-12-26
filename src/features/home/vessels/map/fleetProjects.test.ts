import { createClient } from '@supabase/supabase-js';
import { expect, it } from 'vitest';
import { fetchFleetProjects } from './fleetProjects';

const day = '2026-12-26';
const project = {
  label: 'P144 - Parc éolien de Dieppe – Le Tréport', starts_on: day, ends_on: '2026-12-31',
  vessels: [{ id: 1 }, { id: 2 }, { id: 3 }],
};

function fixture(rows: unknown[], status = 200) {
  const requests: URL[] = [];
  const client = createClient('https://example.test', 'local-fixture', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async url => {
      requests.push(new URL(String(url)));
      return Response.json(status === 200 ? rows : { message: 'Accès refusé' }, { status });
    } },
  });
  return { client, requests };
}

it('requests only today’s itinerary fields once for the whole roster, preferring the latest start on a changeover day', async () => {
  const { client, requests } = fixture([
    project,
    { ...project, label: 'P140 — Rotation précédente', starts_on: '2026-12-01', ends_on: day, vessels: [{ id: 1 }, { id: 4 }] },
    { ...project, label: ' Assistance portuaire ', vessels: [{ id: 5 }] },
  ]);
  expect(await fetchFleetProjects(client, [1, 3, 4, 5], day)).toEqual(new Map([
    [1, 'P144'], [3, 'P144'], [4, 'P140'], [5, 'Assistance portuaire'],
  ]));
  expect(requests.map(url => url.pathname)).toEqual(['/rest/v1/rpc/port_call_projects']);
  expect(Object.fromEntries(requests[0].searchParams)).toEqual({
    select: 'label,starts_on,ends_on,vessels', starts_on: 'lte.' + day, ends_on: 'gte.' + day,
    order: 'starts_on.desc,id.desc',
  });
});

it('keeps only the visible watch and current projects in a published itinerary', async () => {
  const { client } = fixture([
    { ...project, label: 'P100', starts_on: '2026-12-27' },
    { ...project, label: 'P101', starts_on: '2026-12-01', ends_on: '2026-12-25' },
    { ...project, label: '   ' },
    project,
  ]);
  expect(await fetchFleetProjects(client, [2], day)).toEqual(new Map([[2, 'P144']]));
});

it('separates an empty roster, an unassigned vessel and a denied read', async () => {
  const { client, requests } = fixture([]);
  expect(await fetchFleetProjects(client, [], day)).toEqual(new Map());
  expect(requests).toHaveLength(0);
  expect(await fetchFleetProjects(client, [1], day)).toEqual(new Map());
  await expect(fetchFleetProjects(fixture([], 403).client, [1], day)).rejects.toThrow('Projets du planning indisponibles.');
});
