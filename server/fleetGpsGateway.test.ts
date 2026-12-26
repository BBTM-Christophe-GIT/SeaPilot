// @vitest-environment node
import { createHash } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { fleetGpsGateway } from '../api/fleet-gps';

const token = 'ab'.repeat(32);
const sample = () => ({ latitude: 49.92, longitude: 1.05, observed_at: new Date(Date.now() - 3000).toISOString() });

function setup(production = true) {
  const store = vi.fn(async () => true);
  const gateway = fleetGpsGateway(production, store);
  const post = (body: unknown, headers = {}, query = '') => gateway(new Request('https://example.test/api/fleet-gps' + query, {
    method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json; charset=utf-8', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }));
  return { store, post, gateway };
}

it('associe le point au seul navire de la clé sans transmettre la clé à la base', async () => {
  const { store, post } = setup();
  const point = sample();
  const response = await post(point);
  expect(response.status).toBe(204);
  expect(await response.text()).toBe('');
  expect(response.headers.get('cache-control')).toContain('no-store');
  expect(store).toHaveBeenCalledExactlyOnceWith({ p_latitude: point.latitude, p_longitude: point.longitude,
    p_observed_at: point.observed_at, p_digest: createHash('sha256').update(token).digest('hex') });
});

it('refuse la lecture, les clés manquantes, les navigateurs et les aperçus', async () => {
  const { store, post, gateway } = setup();
  expect((await gateway(new Request('https://example.test/api/fleet-gps'))).status).toBe(405);
  expect((await post(sample(), { authorization: '' })).status).toBe(401);
  expect((await post(sample(), { authorization: 'Bearer ' + token + '0' })).status).toBe(401);
  expect((await post(sample(), { origin: 'https://example.test' })).status).toBe(400);
  expect((await post(sample(), {}, '?vessel=1')).status).toBe(400);
  expect((await post(sample(), { 'content-type': 'text/plain' })).status).toBe(415);
  expect((await post('x'.repeat(513))).status).toBe(413);
  expect((await setup(false).post(sample())).status).toBe(403);
  expect(store).not.toHaveBeenCalled();
});

it('rejette les dates incohérentes, coordonnées invalides et changements de destinataire', async () => {
  const { store, post } = setup();
  for (const patch of [{ vessel_id: 1 }, { mmsi: '228000001' }, { latitude: 0, longitude: 0 }, { latitude: 91 },
    { longitude: -181 }, { latitude: '49' }, { observed_at: null }, { observed_at: '2026-03-10' },
    { observed_at: new Date(Date.now() + 60_000).toISOString() },
    { observed_at: new Date(Date.now() - 121_000).toISOString() }]) {
    expect((await post({ ...sample(), ...patch })).status).toBe(400);
  }
  expect((await post('corrupt')).status).toBe(400);
  expect(store).not.toHaveBeenCalled();
});

it('refuse une clé révoquée et masque les erreurs du stockage', async () => {
  const { store, post } = setup();
  store.mockResolvedValueOnce(false).mockRejectedValueOnce(new Error(token));
  expect((await post(sample())).status).toBe(401);
  const response = await post(sample());
  expect(response.status).toBe(503);
  expect(await response.text()).toBe('');
});
