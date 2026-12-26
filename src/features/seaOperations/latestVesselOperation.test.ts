import type { SupabaseClient } from '@supabase/supabase-js';
import { expect, it, vi } from 'vitest';
import { fetchLatestVesselOperation } from './latestVesselOperation';

const point = { vessel_id: 8, latitude: 49.5, longitude: 0, point_number: '2', eta: '2024-12-16T03:14' };

function fixture(data: unknown, error: unknown = null) {
  const rpc = vi.fn(async () => ({ data, error }));
  return { client: { rpc } as unknown as SupabaseClient, rpc };
}

it('propose seulement le point prévu du navire demandé et conserve la date de Paris', async () => {
  const { client, rpc } = fixture([point]);
  expect(await fetchLatestVesselOperation(client, 8)).toEqual({
    source: 'operation', planned: true, label: 'Point prévu n° 2', latitude: 49.5,
    longitude: 0, date: '2024-12-16', eta: point.eta,
  });
  expect(rpc).toHaveBeenCalledExactlyOnceWith('sea_operation_latest_route', { p_vessel_id: 8 });
});

it('distingue une absence de GO d’une panne de lecture', async () => {
  expect(await fetchLatestVesselOperation(fixture([]).client, 8)).toBeNull();
  await expect(fetchLatestVesselOperation(fixture(null, { code: '42501' }).client, 8)).rejects.toThrow('indisponible');
});

it.each([{ vessel_id: 1 }, { latitude: 91 }, { longitude: null }, { latitude: NaN }, { eta: '14:00' },
  { eta: '2999-12-16T03:14' }])('refuse une suggestion incohérente %j', async patch => {
  await expect(fetchLatestVesselOperation(fixture([{ ...point, ...patch }]).client, 8)).rejects.toThrow('indisponible');
});
