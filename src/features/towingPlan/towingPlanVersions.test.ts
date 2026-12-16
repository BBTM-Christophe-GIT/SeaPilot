import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as previewMode from '../preview/previewMode';
import { fetchTowingPlanVersions, loadPlanHistory, saveTowingPlanVersion, storePlanVersion } from './towingPlanVersions';

const planId = 'c3ad0a1c-6e62-4b9e-97e3-4365748c46af';
const saved = { id: 8, plan_id: planId, vessel_id: 12, version: 2, payload: { markers: [] } };

describe('towing plan versions', () => {
  it('loads all pages of one vessel’s history, with newest versions first', async () => {
    const query = {
      select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
      range: vi.fn().mockResolvedValueOnce({ data: Array(100).fill(saved) }).mockResolvedValueOnce({ data: [saved] }),
    };
    const from = vi.fn(() => query);
    expect(await fetchTowingPlanVersions({ from } as unknown as SupabaseClient, 12)).toHaveLength(101);
    expect(from).toHaveBeenCalledWith('towing_plan_versions');
    expect(query.eq).toHaveBeenCalledWith('vessel_id', 12);
    expect(query.order).toHaveBeenCalledWith('saved_at', { ascending: false });
    expect(query.range).toHaveBeenLastCalledWith(100, 199);
  });

  it('sends the version being edited and checks the receipt', async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ data: saved }).mockResolvedValueOnce({ data: { ...saved, vessel_id: 3 } });
    const client = { rpc } as unknown as SupabaseClient;
    expect(await saveTowingPlanVersion(client, 12, planId, 1, ' Plan ', saved.payload)).toEqual(saved);
    expect(rpc).toHaveBeenCalledWith('save_towing_plan_version', {
      p_vessel_id: 12, p_plan_id: planId, p_expected_version: 1, p_title: 'Plan', p_payload: saved.payload,
    });
    await expect(saveTowingPlanVersion(client, 12, planId, 1, 'Plan', saved.payload)).rejects.toThrow('non confirmé');
  });

  it('keeps the database code for conflicts and unavailable preview schemas', async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({ error: { code: 'PT409', message: 'TOWING_PLAN_VERSION_CONFLICT' } })
      .mockResolvedValueOnce({ error: { code: 'PGRST202', message: 'Missing function' } });
    const save = () => saveTowingPlanVersion({ rpc } as unknown as SupabaseClient, 12, planId, 1, 'Plan', saved.payload);
    await expect(save()).rejects.toMatchObject({ code: 'PT409', message: expect.stringContaining('Rechargez') });
    await expect(save()).rejects.toMatchObject({ code: 'PGRST202' });
  });
});

function historyClient(code: string | null, userId = 'admin-a', admin = true) {
  const query = {
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
    range: vi.fn().mockResolvedValue(code ? { error: { code, message: 'Database error' } } : { data: [saved] }),
  };
  const rpc = vi.fn(async (name: string) => {
    if (name === 'has_role') return { data: admin };
    if (name === 'lifting_available_vessels') return { data: [
      { id: 12, name: 'LE ROZEL', company_id: 7 }, { id: 13, name: 'SUROIT', company_id: 7 },
    ] };
    return { data: saved };
  });
  const auth = { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId } } }) };
  return { from: () => query, rpc, auth } as unknown as SupabaseClient;
}

describe('preview version history', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('uses the database when available, even in a preview', async () => {
    vi.spyOn(previewMode, 'isSeaPilotPreviewHostname').mockReturnValue(true);
    const client = historyClient(null);
    expect(await loadPlanHistory(client, 'admin-a', 12)).toEqual({ local: false, versions: [saved] });
    expect(await storePlanVersion(client, 'admin-a', false, 12, planId, 1, 'Plan', {})).toEqual(saved);
    await expect(storePlanVersion(client, 'admin-a', true, 12, planId, 1, 'Plan', {})).rejects.toThrow('stockage partagé');
    expect(window.localStorage.length).toBe(0);
  });

  it('isolates preview histories by administrator and vessel and rejects stale versions', async () => {
    vi.spyOn(previewMode, 'isSeaPilotPreviewHostname').mockReturnValue(true);
    const client = historyClient('PGRST205');
    expect(await loadPlanHistory(client, 'admin-a', 12)).toEqual({ local: true, versions: [] });
    const save = (version: number) => storePlanVersion(client, 'admin-a', true, 12, planId, version, ' Plan ', { version });
    const first = await save(0);
    const second = await save(1);
    expect(first).toMatchObject({ version: 1, company_id: 7, vessel_id: 12, created_by: 'admin-a', title: 'Plan' });
    expect(second).toMatchObject({ version: 2, created_on: first.created_on });
    await expect(save(1)).rejects.toMatchObject({ code: 'PT409' });
    expect(await loadPlanHistory(historyClient('42P01'), 'admin-a', 12)).toEqual({ local: true, versions: [second, first] });
    expect((await loadPlanHistory(client, 'admin-a', 13)).versions).toEqual([]);
    expect((await loadPlanHistory(historyClient('PGRST205', 'admin-b'), 'admin-b', 12)).versions).toEqual([]);
  });

  it('never falls back on production, permission failures, network errors or a missing user', async () => {
    const host = vi.spyOn(previewMode, 'isSeaPilotPreviewHostname').mockReturnValue(false);
    await expect(loadPlanHistory(historyClient('PGRST205'), 'admin-a', 12)).rejects.toMatchObject({ code: 'PGRST205' });
    host.mockReturnValue(true);
    for (const code of ['42501', 'PGRST202', 'NETWORK']) {
      const client = historyClient(code);
      await expect(loadPlanHistory(client, 'admin-a', 12)).rejects.toMatchObject({ code });
      await expect(storePlanVersion(client, 'admin-a', true, 12, planId, 0, 'Plan', {})).rejects.toMatchObject({ code });
    }
    await expect(loadPlanHistory(historyClient('42P01'), '', 12)).rejects.toThrow('Connexion');
    await expect(loadPlanHistory(historyClient('42P01'), 'different', 12)).rejects.toThrow('accéder');
    await expect(loadPlanHistory(historyClient('42P01', 'admin-a', false), 'admin-a', 12)).rejects.toThrow('accéder');
    await expect(loadPlanHistory(historyClient('42P01'), 'admin-a', 99)).rejects.toThrow('accéder');
    expect(window.localStorage.length).toBe(0);
  });
});
