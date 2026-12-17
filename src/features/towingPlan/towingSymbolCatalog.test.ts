import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { planFiles } from './towingDrawingSources';
import { newTowingPlan } from './towingPlanModel';
import { fetchSymbolCatalog, saveSymbolCatalog } from './towingSymbolCatalog';

const vessel = { id: 8, company_id: 7 };
const latest = { revision: 3, designs: { wire: { label: 'Acier galvanisé' } } };
const archived = { revision: 1, designs: { wire: { label: 'Acier' } } };

function catalogClient() {
  const query = {
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
    limit: vi.fn(), insert: vi.fn().mockResolvedValue({ error: null }),
  };
  const from = vi.fn(() => query);
  return { client: { from } as unknown as SupabaseClient, from, query };
}

describe('catalogue des symboles des registres', () => {
  it('charge la dernière révision de la société pour un nouveau plan', async () => {
    const { client, from, query } = catalogClient();
    query.limit.mockResolvedValue({ data: [latest] });
    expect(await fetchSymbolCatalog(client, vessel.company_id)).toEqual(latest);
    expect(from).toHaveBeenCalledWith('towing_symbol_catalogs');
    expect(query.eq).toHaveBeenCalledWith('company_id', vessel.company_id);
    expect(query.order).toHaveBeenCalledWith('revision', { ascending: false });
    expect(query.limit).toHaveBeenCalledWith(1);
  });

  it('distingue un catalogue encore vide d’une erreur de lecture', async () => {
    const { client, query } = catalogClient();
    query.limit.mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({ error: { code: '42501' } });
    expect(await fetchSymbolCatalog(client, vessel.company_id)).toEqual({ revision: 0, designs: {} });
    await expect(fetchSymbolCatalog(client, vessel.company_id)).rejects.toThrow('Impossible de charger');
  });

  it('recharge la révision du plan même si le catalogue ouvert est plus récent', async () => {
    const { client, query } = catalogClient();
    query.limit.mockResolvedValue({ data: [archived] });
    const plan = { ...newTowingPlan('LE ROZEL'), symbolRevision: archived.revision };
    expect((await planFiles(client, vessel, plan, {}, latest)).catalog).toEqual(archived);
    expect(query.eq).toHaveBeenCalledWith('company_id', vessel.company_id);
    expect(query.eq).toHaveBeenCalledWith('revision', archived.revision);
    expect(query.order).not.toHaveBeenCalled();
  });

  it('conserve les dessins intégrés des anciens plans et réutilise seulement une révision identique', async () => {
    const { client, from } = catalogClient();
    const plan = newTowingPlan('LE ROZEL');
    expect((await planFiles(client, vessel, plan, {}, latest)).catalog).toBeUndefined();
    const current = { ...plan, symbolRevision: latest.revision };
    expect((await planFiles(client, vessel, current, {}, latest)).catalog).toEqual(latest);
    expect(from).not.toHaveBeenCalled();
  });

  it('refuse une révision absente ou différente au lieu de changer les symboles du plan', async () => {
    const { client, query } = catalogClient();
    query.limit.mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({ data: [latest] });
    const load = () => fetchSymbolCatalog(client, vessel.company_id, archived.revision);
    await expect(load()).rejects.toThrow('Impossible de charger');
    await expect(load()).rejects.toThrow('Impossible de charger');
  });

  it('enregistre uniquement les personnalisations dans une nouvelle révision', async () => {
    const { client, from, query } = catalogClient();
    const image = 'data:image/jpeg;base64,/9j/2Q==';
    const draft = { wire: { label: '  Câble  ' }, dyneema_eye: { label: ' ', image }, hook: { image: '' } };
    const saved = { revision: 4, designs: { wire: { label: 'Câble' }, dyneema_eye: { image } } };
    expect(await saveSymbolCatalog(client, vessel.company_id, latest.revision, draft)).toEqual(saved);
    expect(from).toHaveBeenCalledWith('towing_symbol_catalogs');
    expect(query.insert).toHaveBeenCalledWith({ company_id: vessel.company_id, ...saved });
  });

  it('signale un conflit de révision sans écraser les modifications d’un autre poste', async () => {
    const { client, query } = catalogClient();
    query.insert.mockResolvedValue({ error: { code: '23505' } });
    await expect(saveSymbolCatalog(client, vessel.company_id, latest.revision, {})).rejects.toThrow('autre poste');
    expect(query.insert).toHaveBeenCalledTimes(1);
  });
});
