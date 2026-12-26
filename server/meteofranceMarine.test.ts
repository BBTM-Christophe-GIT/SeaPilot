// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createBmsHandler } from '../api/bms.js';
import type { readMarinePage } from './meteofranceMarine.js';

const endpoint = 'https://example.test/api/bms';
const coast = 'BMSCOTE-01-02';
const offshore = 'BMSLARGE-02-04';
const request = (zone: string) => new Request(endpoint + '?zone=' + zone);
const now = Date.UTC(2026, 11, 26, 12);
const iso = (offset: number) => new Date(now + offset).toISOString();
const bulletin = {
  number: '233', issuedAt: iso(-3_600_000), startsAt: null, expiresAt: iso(3_600_000), text: 'Avis de vent fort.',
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(now);
});
afterEach(() => { vi.useRealTimers(); });

it('refuse les méthodes autres que GET et les paramètres ambigus ou hors catalogue avant toute lecture', async () => {
  const read = vi.fn<typeof readMarinePage>();
  const handle = createBmsHandler(read);
  for (const method of ['POST', 'HEAD', 'DELETE']) {
    const response = await handle(new Request(request(coast), { method }));
    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('GET');
  }
  for (const query of [
    '', 'zone=', 'zone=BMSCOTE-01', 'zone=BMSLARGE-99-99', 'zone=https://example.test',
    'zone=' + coast + '&zone=' + coast, 'zone=' + coast + '&zone=' + offshore,
    'zone=' + coast + '&latitude=49', 'zone=' + coast + '&path=/autre',
  ]) {
    expect((await handle(new Request(endpoint + '?' + query))).status).toBe(400);
  }
  expect(read).not.toHaveBeenCalled();
});

it('transmet au lecteur uniquement la zone officielle et traduit une absence de bulletin (204 source) en résultat daté', async () => {
  const read = vi.fn<typeof readMarinePage>().mockResolvedValue(null);
  const handle = createBmsHandler(read);
  const response = await handle(new Request(request(coast), {
    headers: { authorization: 'Bearer fixture', cookie: 'session=fixture', 'x-vessel-id': 'example' },
  }));
  expect(read).toHaveBeenCalledExactlyOnceWith({
    id: coast, name: 'Baie de Somme / Cap de la Hague',
    path: '/meteo-marine/baie-de-somme-cap-de-la-hague/BMSCOTE-01-02',
  });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ zone: coast, checkedAt: iso(0), bulletin: null });
  expect(response.headers.get('cache-control')).toBe('public, max-age=0, must-revalidate');
  expect(response.headers.get('vercel-cdn-cache-control')).toBe('public, s-maxage=120, must-revalidate');
  expect(response.headers.get('x-content-type-options')).toBe('nosniff');
});

it('mutualise les demandes simultanées d’une même zone et sépare les résultats côte et large', async () => {
  const read = vi.fn<typeof readMarinePage>(async zone => zone.id === coast ? bulletin : null);
  const handle = createBmsHandler(read);
  const results = await Promise.all([coast, offshore, coast, offshore].map(async id => {
    const response = await handle(request(id));
    return response.json();
  }));
  expect(read).toHaveBeenCalledTimes(2);
  expect(results[0]).toEqual({ zone: coast, checkedAt: iso(0), bulletin });
  expect(results[1]).toEqual({ zone: offshore, checkedAt: iso(0), bulletin: null });
  expect(results.slice(2)).toEqual(results.slice(0, 2));
});

it('revérifie une zone sans BMS après deux minutes sans prolonger le cache à chaque consultation', async () => {
  const read = vi.fn<typeof readMarinePage>().mockResolvedValueOnce(null).mockResolvedValueOnce(bulletin);
  const handle = createBmsHandler(read);
  await handle(request(coast));
  vi.setSystemTime(now + 119_000);
  const cached = await handle(request(coast));
  expect(await cached.json()).toEqual({ zone: coast, checkedAt: iso(0), bulletin: null });
  expect(cached.headers.get('vercel-cdn-cache-control')).toContain('s-maxage=1,');
  vi.setSystemTime(now + 120_000);
  expect(await (await handle(request(coast))).json()).toEqual({ zone: coast, checkedAt: iso(120_000), bulletin });
  expect(read).toHaveBeenCalledTimes(2);
});

it('limite les caches à la fin de validité locale et relit le bulletin dès son échéance', async () => {
  const expires = 18_500;
  const read = vi.fn<typeof readMarinePage>().mockResolvedValueOnce({ ...bulletin, expiresAt: iso(expires) })
    .mockResolvedValueOnce(null);
  const handle = createBmsHandler(read);
  const response = await handle(request(offshore));
  expect(response.headers.get('vercel-cdn-cache-control')).toContain('s-maxage=18,');
  vi.setSystemTime(now + expires - 1);
  expect((await handle(request(offshore))).headers.get('vercel-cdn-cache-control')).toContain('s-maxage=0,');
  vi.setSystemTime(now + expires);
  expect(await (await handle(request(offshore))).json()).toEqual({ zone: offshore, checkedAt: iso(expires), bulletin: null });
  expect(read).toHaveBeenCalledTimes(2);
});

it('signale une panne sans exposer son détail, laisse les autres zones disponibles et réessaie après 15 s', async () => {
  const read = vi.fn<typeof readMarinePage>().mockRejectedValueOnce(new Error('diagnostic interne')).mockResolvedValue(bulletin);
  const handle = createBmsHandler(read);
  const failure = await handle(request(coast));
  expect(failure.status).toBe(503);
  expect(await failure.json()).toEqual({ error: 'BMS_UNAVAILABLE' });
  expect(failure.headers.get('cache-control')).toBe('no-store');
  expect(failure.headers.has('vercel-cdn-cache-control')).toBe(false);
  expect((await handle(request(offshore))).status).toBe(200);
  vi.setSystemTime(now + 14_999);
  expect((await handle(request(coast))).status).toBe(503);
  expect(read).toHaveBeenCalledTimes(2);
  vi.setSystemTime(now + 15_000);
  expect(await (await handle(request(coast))).json()).toEqual({ zone: coast, checkedAt: iso(15_000), bulletin });
  expect(read).toHaveBeenCalledTimes(3);
});
