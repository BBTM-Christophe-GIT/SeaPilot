import { createClient } from '@supabase/supabase-js';
import { expect, it } from 'vitest';
import { fetchFleetSchedule } from './fleetProjects';

const day = '2026-12-26';
const project = {
  vessel_id: 1, day, project_code: 'P144', project_name: 'P144 - Parc éolien de Dieppe – Le Tréport',
  latitude: 50.149727, longitude: 1.128467,
};

function fixture(rows: unknown[], status = 200) {
  const requests: { endpoint: string; args: unknown }[] = [];
  const client = createClient('https://example.test', 'local-fixture', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async (url, init) => {
      requests.push({ endpoint: new URL(String(url)).pathname, args: JSON.parse(String(init?.body)) });
      return Response.json(status === 200 ? rows : { message: 'Accès refusé' }, { status });
    } },
  });
  return { client, requests };
}

it('uses one fleet request for labels and seven days, keeping the latest start first on a changeover day', async () => {
  const { client, requests } = fixture([
    project, project,
    { ...project, project_code: 'P140', project_name: 'P140 — Rotation précédente', latitude: null, longitude: null },
    { ...project, day: '2027-01-01', vessel_id: 3, project_code: '', project_name: ' Assistance portuaire ', longitude: 0 },
  ]);
  const result = await fetchFleetSchedule(client, [1, 3, 1], day);
  expect(requests).toEqual([{ endpoint: '/rest/v1/rpc/home_vessel_schedule', args: { p_vessel_ids: [1, 3] } }]);
  expect(result.get(1)?.map(d => d.date)).toEqual([
    '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01',
  ]);
  expect(result.get(1)?.[0].projects).toEqual([
    { code: 'P144', name: 'Parc éolien de Dieppe – Le Tréport', position: { latitude: 50.149727, longitude: 1.128467 } },
    { code: 'P140', name: 'Rotation précédente' },
  ]);
  expect(result.get(3)?.[0].projects).toEqual([]);
  expect(result.get(3)?.[6].projects).toEqual([
    { code: '', name: 'Assistance portuaire', position: { latitude: project.latitude, longitude: 0 } },
  ]);
});

it('keeps only the visible watch and the requested week, and rejects incomplete geographic pairs', async () => {
  const { client } = fixture([
    { ...project, day: '2026-12-25' }, { ...project, day: '2027-01-02' }, { ...project, vessel_id: 3 },
    { ...project, project_code: '', project_name: '   ' },
    { ...project, project_code: '', project_name: 'p144 — Chantier', latitude: null },
    { ...project, project_code: 'P142', project_name: 'P142', longitude: 181 },
  ]);
  const result = await fetchFleetSchedule(client, [1], day);
  expect(result.size).toBe(1);
  expect(result.get(1)?.flatMap(d => d.projects)).toEqual([
    { code: 'P144', name: 'Chantier' }, { code: 'P142', name: 'P142' },
  ]);
});

it('separates an empty roster, an unassigned week and a denied read', async () => {
  const { client, requests } = fixture([]);
  expect(await fetchFleetSchedule(client, [], day)).toEqual(new Map());
  expect(requests).toHaveLength(0);
  const schedule = await fetchFleetSchedule(client, [1], day);
  expect(schedule.get(1)).toHaveLength(7);
  expect(schedule.get(1)?.every(d => d.projects.length === 0)).toBe(true);
  await expect(fetchFleetSchedule(fixture([], 403).client, [1], day)).rejects.toThrow('Projets du planning indisponibles.');
});
