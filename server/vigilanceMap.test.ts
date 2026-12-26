// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createVigilanceReader } from './vigilanceMap';

const origin = 'https://meteofrance.s3.sbg.io.cloud.ovh.net/';
const today = 'data/vigilance/metropole/2026/12/26/';
const yesterday = 'data/vigilance/metropole/2026/12/25/';
const at = (hours: number) => new Date(Date.UTC(2026, 11, 26, hours)).toISOString().replace('.000Z', 'Z');
const listing = (prefix = today, times = ['090152', '050004']) => new Response(
  '<ListBucketResult><Prefix>' + prefix + '</Prefix><IsTruncated>false</IsTruncated>'
  + times.map(time => '<Contents><Key>' + prefix + time + '/CDP_CARTE_EXTERNE.json</Key></Contents>').join('')
  + '</ListBucketResult>',
);
const slot = (from: number, to: number, color: number) => ({ begin_time: at(from), end_time: at(to), color_id: color });
const zone = (code: string, id: string, ...slots: ReturnType<typeof slot>[]) => ({
  domain_id: code, phenomenon_items: [{ phenomenon_id: id, timelaps_items: slots, phenomenon_max_color_id: 3 }],
});
const block = (from: number, to: number, ...domains: ReturnType<typeof zone>[]) => ({
  begin_validity_time: at(from), end_validity_time: at(to), timelaps: { domain_ids: domains },
});
const issuedAt = '2026-12-26T09:01:55Z';
const fixture = [block(9, 23, zone('76', '1', slot(9, 17, 1), slot(17, 22, 2), slot(22, 23, 1)))];
const map = (periods = fixture, update_time = issuedAt) => Response.json({
  product: { domain_id: 'FRA', warning_type: 'vigilance', type_cdp: 'cdp_carte_externe', update_time, periods },
});

describe('Carte de vigilance Météo-France', () => {
  it('lit une seule carte nationale récente pour la flotte, sans identifiant ni coordonnées', async () => {
    let now = Date.parse(at(13));
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(listing()).mockResolvedValueOnce(map())
      .mockResolvedValueOnce(listing()).mockResolvedValueOnce(map([block(9, 23, zone('76', '1', slot(9, 23, 1)))]));
    const read = createVigilanceReader(fetcher, () => now);
    const pending = read();
    expect(read()).toBe(pending);
    expect(await pending).toEqual({ issuedAt, periods: [
      { zone: '76', phenomenon: 'Vent', color: 'yellow', start: at(17), end: at(22) },
    ] });
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      origin + '?list-type=2&prefix=' + today, origin + today + '090152/CDP_CARTE_EXTERNE.json',
    ]);
    for (const [, options] of fetcher.mock.calls) {
      expect(options).toMatchObject({ redirect: 'error', credentials: 'omit', cache: 'no-store' });
      expect(options?.signal).toBeInstanceOf(AbortSignal);
    }
    now += 299_999;
    expect(read()).toBe(pending);
    now++;
    expect(await read()).toEqual({ issuedAt, periods: [] });
    expect(fetcher).toHaveBeenCalledTimes(4);
  });

  it('distingue les départements et littoraux, conserve les aggravations et fusionne les plages continues', async () => {
    const periods = [
      block(9, 23, zone('FRA', '9', slot(9, 23, 4)), zone('99', '1', slot(9, 23, 2)), zone('7613', '9', slot(9, 23, 3)),
        zone('76', '3', slot(9, 13, 3), slot(13, 16, 2), slot(16, 23, 4)),
        zone('7610', '9', slot(20, 23, 3)), zone('7610', '9', slot(20, 23, 3))),
      block(23, 47, zone('7610', '9', slot(23, 26, 3)), zone('2B', '9', slot(24, 27, 2)), zone('01', '4')),
    ];
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(listing()).mockResolvedValueOnce(map(periods));
    expect((await createVigilanceReader(fetcher, () => Date.parse(at(13)))()).periods).toEqual([
      { zone: '76', phenomenon: 'Orages', color: 'yellow', start: at(13), end: at(16) },
      { zone: '76', phenomenon: 'Orages', color: 'red', start: at(16), end: at(23) },
      { zone: '7610', phenomenon: 'Vagues-submersion', color: 'orange', start: at(20), end: at(26) },
      { zone: '01', phenomenon: 'Crues', color: 'orange', start: at(23), end: at(47) },
      { zone: '2B', phenomenon: 'Vagues-submersion', color: 'yellow', start: at(24), end: at(27) },
    ]);
  });

  it('récupère le dernier bulletin de la veille avant la première diffusion UTC', async () => {
    const periods = [block(-9, -1, zone('50', '1', slot(-9, -1, 4))), block(-1, 23, zone('50', '5', slot(-1, 17, 2)))];
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(listing(today, []))
      .mockResolvedValueOnce(listing(yesterday, ['150000'])).mockResolvedValueOnce(map(periods, at(-9)));
    const result = await createVigilanceReader(fetcher, () => Date.parse(at(2)))();
    expect(fetcher.mock.calls[2][0]).toBe(origin + yesterday + '150000/CDP_CARTE_EXTERNE.json');
    expect(result.periods).toEqual([{ zone: '50', phenomenon: 'Neige-verglas', color: 'yellow', start: at(-1), end: at(17) }]);
  });

  it.each([
    ['future', () => map(fixture, at(14))],
    ['trop ancienne', () => map(fixture, at(-3))],
    ['expirée', () => map([block(9, 13, zone('50', '3', slot(9, 13, 3)))])],
    ['sans département', () => map([block(9, 23, zone('FRA', '1', slot(9, 23, 1)))])],
    ['avec une couleur inconnue', () => map([block(9, 23, zone('50', '3', slot(9, 23, 5)))])],
    ['sans chronologie de vent', () => map([block(9, 23, zone('76', '1'))])],
    ['avec des dates inversées', () => map([block(9, 23, zone('76', '1', slot(19, 17, 2)))])],
    ['illisible', () => new Response('{')],
    ['trop volumineuse', () => new Response(' '.repeat(1_000_001))],
    ['indisponible', () => new Response(null, { status: 503 })],
  ] as const)('refuse une carte %s et permet un nouvel essai', async (_, invalid) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(listing()).mockResolvedValueOnce(invalid())
      .mockResolvedValueOnce(listing()).mockResolvedValueOnce(map());
    const read = createVigilanceReader(fetcher, () => Date.parse(at(13)));
    await expect(read()).rejects.toThrow();
    await expect(read()).resolves.toMatchObject({ issuedAt });
  });

  it('refuse un index tronqué, surdimensionné ou adressant un autre répertoire', async () => {
    for (const xml of [
      new Response((await listing().text()).replace('false', 'true')),
      new Response('', { headers: { 'Content-Length': '512001' } }),
      listing(yesterday),
    ]) {
      const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(xml);
      await expect(createVigilanceReader(fetcher, () => Date.parse(at(13)))()).rejects.toThrow();
      expect(fetcher).toHaveBeenCalledOnce();
    }
  });
});
