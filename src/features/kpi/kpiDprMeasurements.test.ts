import { createClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { fetchAdditionalMeasurements } from './kpiMeasurements';
import { previewSupabaseClient } from '../preview/previewSupabaseClient';

const ids = ['environment.fuel', 'operations.calls'];
function source(...responses: Response[]) {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => responses.shift()!);
  const client = createClient('https://example.invalid', 'test', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch },
  });
  return { client, fetch };
}

describe('Mesures des DPR sur l’accueil', () => {
  it('limite aussi la préversion au navire et aux rapports transmis à la date choisie', async () => {
    const values = await fetchAdditionalMeasurements(previewSupabaseClient, ids, ['admin'], true, '2026-07-31', 9202);
    expect(values).toEqual([{ id: 'environment.fuel', numericValue: 0.39 }, { id: 'operations.calls', numericValue: 0 }]);
  });

  it('limite les requêtes à la campagne, à la date et au navire demandés et parcourt toutes les pages', async () => {
    const empty = { calls: [], metrics: [] };
    const { client, fetch } = source(Response.json(Array(500).fill(empty)), Response.json(Array(500).fill(empty)), Response.json([
      { metrics: [{ fuel_consumed_liters: 1200 }], calls: [{ reasons: [] }, { port_name: 'Port A', reasons: [] }] },
      { metrics: { fuel_consumed_liters: 320 }, calls: [{ reasons: [{ reason_type_key: 'crew-change' }] }] },
    ]));
    const values = await fetchAdditionalMeasurements(client, ids, ['admin'], true, '2026-12-29', 32);
    expect(fetch).toHaveBeenCalledTimes(3);
    const url = new URL(String(fetch.mock.calls[2][0]));
    expect(url.pathname).toBe('/rest/v1/dpr_reports');
    expect(url.searchParams.get('vessel_id')).toBe('eq.32');
    expect(url.searchParams.get('status')).toBe('in.(submitted,validated)');
    expect(url.searchParams.get('deleted_at')).toBe('is.null');
    expect(url.searchParams.getAll('report_date')).toEqual(['gte.2026-01-01', 'lte.2026-12-29']);
    expect(url.searchParams.get('offset')).toBe('1000');
    expect(values).toEqual([{ id: 'environment.fuel', numericValue: 1.52 }, { id: 'operations.calls', numericValue: 2 }]);
  });

  it('distingue les zéros déclarés des quantités absentes et des années sans rapport', async () => {
    const { client } = source(Response.json([]), Response.json([{ metrics: null, calls: [] }]),
      Response.json([{ metrics: { fuel_consumed_liters: 0 }, calls: [] }]));
    const read = async () => (await fetchAdditionalMeasurements(client, ids, ['direction'], false, '2026-12-29', null)).map(item => item.numericValue);
    expect(await read()).toEqual([null, null]);
    expect(await read()).toEqual([null, 0]);
    expect(await read()).toEqual([0, 0]);
  });

  it('ne renvoie pas de total partiel si une page échoue', async () => {
    const { client } = source(Response.json(Array(500).fill({ calls: [], metrics: [] })),
      Response.json({ code: '42501', message: 'DPR indisponibles' }, { status: 403 }));
    await expect(fetchAdditionalMeasurements(client, ids, ['admin'], false, '2026-12-29', null)).rejects.toMatchObject({ code: '42501' });
  });
});
