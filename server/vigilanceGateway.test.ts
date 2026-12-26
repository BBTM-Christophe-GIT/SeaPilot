import { expect, it, vi } from 'vitest';
import { vigilanceResponse } from '../api/vigilance.js';

it('partage la carte publique nationale sans paramètre ni donnée du navire', async () => {
  const map = { issuedAt: '2026-12-26T09:00:00Z', periods: [] };
  const read = vi.fn(async () => map);
  const response = await vigilanceResponse(new Request('https://example.test/api/vigilance'), read);
  expect(response.status).toBe(200);
  expect(read).toHaveBeenCalledExactlyOnceWith();
  expect(await response.json()).toEqual(map);
  expect(response.headers.get('cache-control')).toContain('must-revalidate');
});

it('ne renvoie pas une carte vide en cas d’échec et refuse les écritures', async () => {
  const url = 'https://example.test/api/vigilance';
  const read = vi.fn().mockRejectedValue(new Error('source indisponible'));
  expect((await vigilanceResponse(new Request(url, { method: 'POST' }), read)).status).toBe(405);
  expect(read).not.toHaveBeenCalled();
  const response = await vigilanceResponse(new Request(url), read);
  expect(response.status).toBe(503);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(await response.json()).toEqual({ error: 'VIGILANCE_UNAVAILABLE' });
});
