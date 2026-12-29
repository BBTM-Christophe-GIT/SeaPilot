// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { fleetAisGateway } from '../api/fleet-ais';
import type { AisPosition } from './fleetAis';

const point: AisPosition = { mmsi: '228000001', latitude: 50, longitude: 1,
  observed_at: '2026-12-24T11:00:00.000Z', provider: 'shiptrail' };

function setup(settings: Record<string, string> = {}) {
  const values: Record<string, string> = { CRON_SECRET: 'test-secret', VERCEL_ENV: 'production', ...settings };
  const targets = vi.fn(async () => [point.mmsi, point.mmsi, '', 'not-mmsi', ' 228000002 ', '922000000']);
  const save = vi.fn(async () => 1);
  const collect = vi.fn(async () => ({ positions: [point], failed: 0, rateLimited: false }));
  const gateway = fleetAisGateway({ env: name => values[name], store: () => ({ targets, save }), collect });
  const read = (token = 'test-secret', method = 'GET', suffix = '') =>
    gateway(new Request('https://example.test/api/fleet-ais' + suffix, { method, headers: { authorization: 'Bearer ' + token } }));
  return { read, collect, targets, save };
}

it('interdit un déclenchement utilisateur ou une sélection de flotte par URL', async () => {
  const { read, targets } = setup();
  expect((await read('test-secret', 'POST')).status).toBe(405);
  expect((await read('xxxx-secret')).status).toBe(401);
  expect((await read('session')).status).toBe(401);
  expect((await read('test-secret', 'GET', '?company=external')).status).toBe(401);
  expect(targets).not.toHaveBeenCalled();
  expect((await setup({ CRON_SECRET: '' }).read()).status).toBe(503);
});

it.each([{ VERCEL_ENV: 'preview' }, { FLEET_AIS_DISABLED: '1' }])('ignore la collecte hors production ou désactivée', async settings => {
  const { read, targets } = setup(settings);
  expect(await (await read()).json()).toEqual({ status: 'disabled' });
  expect(targets).not.toHaveBeenCalled();
});

it('collecte une fois par lot et ne renvoie aucune coordonnée', async () => {
  const { read, save, collect } = setup();
  const response = await read();
  expect(response.headers.get('Cache-Control')).toContain('no-store');
  expect(await response.json()).toEqual({ status: 'ready', targets: 2, received: 1, updated: 1, failed: 0, rateLimited: false });
  expect(collect).toHaveBeenCalledExactlyOnceWith([point.mmsi, '228000002'], { vesselFinderKey: undefined, signal: expect.any(AbortSignal) });
  expect(save).toHaveBeenCalledExactlyOnceWith([point], expect.any(AbortSignal));
});

it('ne contacte aucun fournisseur sans MMSI navire valide', async () => {
  const { read, targets, collect, save } = setup();
  targets.mockResolvedValueOnce(['', 'EXAMPLE', '100000001', '22800000', '822000000', '922000000']);
  expect(await (await read()).json()).toEqual({ status: 'empty' });
  expect(collect).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
});

it('ne vide pas le cache quand le fournisseur est absent ou limité', async () => {
  const { read, collect, save } = setup();
  collect.mockResolvedValueOnce({ positions: [], failed: 2, rateLimited: true });
  expect((await read()).status).toBe(502);
  collect.mockResolvedValueOnce({ positions: [], failed: 0, rateLimited: false });
  expect((await read()).status).toBe(200);
  expect(save).not.toHaveBeenCalled();
  collect.mockResolvedValueOnce({ positions: [point], failed: 1, rateLimited: false });
  expect(await (await read()).json()).toMatchObject({ status: 'partial', updated: 1 });
  expect(save).toHaveBeenCalledOnce();
});

it('ne divulgue pas la clé, même dans une erreur', async () => {
  const { read, collect } = setup({ VESSELFINDER_VESSELSLIST_KEY: 'secret-provider' });
  collect.mockRejectedValueOnce(new Error('secret-provider'));
  const response = await read();
  expect(collect).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ vesselFinderKey: 'secret-provider' }));
  expect(response.status).toBe(503);
  expect(await response.text()).not.toContain('secret-provider');
});
