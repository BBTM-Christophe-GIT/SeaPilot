import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as previewMode from '../preview/previewMode';
import { fetchTowingPlanVersions, loadPlanHistory, managePlanVersion, saveTowingPlanVersion, storePlanVersion,
  type PlanAction, type TowingPlanVersion } from './towingPlanVersions';

const planId = 'c3ad0a1c-6e62-4b9e-97e3-4365748c46af';
const saved = { id: 8, plan_id: planId, vessel_id: 12, version: 2, payload: { markers: [] } };
const shared: TowingPlanVersion = {
  ...saved, company_id: 7, created_by: 'admin-b', title: 'Port',
  created_on: '2026-12-17', saved_at: '2026-12-18T10:27:16.108321+00:00',
};

describe('towing plan versions', () => {
  it('loads all pages of one vessel’s history, with newest versions first', async () => {
    const query = {
      select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
      range: vi.fn().mockResolvedValueOnce({ data: Array(100).fill(saved) }).mockResolvedValueOnce({ data: [saved] }),
    };
    const from = vi.fn(() => query);
    expect(await fetchTowingPlanVersions({ from } as unknown as SupabaseClient, 12)).toHaveLength(101);
    expect(from).toHaveBeenCalledWith('towing_plan_versions');
    expect(query.select).toHaveBeenCalledWith(expect.stringContaining('plan_name,is_default,deleted_at'));
    expect(query.eq).toHaveBeenCalledWith('vessel_id', 12);
    expect(query.order).toHaveBeenCalledWith('saved_at', { ascending: false });
    expect(query.range).toHaveBeenLastCalledWith(100, 199);
  });

  it('sends the exact optimistic token and refreshes the vessel including deleted versions', async () => {
    const updated = { markers: ['wire'] };
    const records = [{ ...shared, title: 'Tribord', payload: updated }, { ...shared, id: 1, version: 1, deleted_at: shared.saved_at }];
    const query = {
      select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
      range: vi.fn().mockResolvedValue({ data: records }),
    };
    const rpc = vi.fn().mockResolvedValueOnce({ data: null }).mockResolvedValueOnce({
      error: { code: 'PT409', message: 'TOWING_PLAN_VERSION_CONFLICT' },
    });
    const client = { rpc, from: () => query } as unknown as SupabaseClient;
    expect(await managePlanVersion(client, 'admin-a', false, 12, shared, 'update', ' Tribord ', updated)).toEqual(records);
    expect(rpc).toHaveBeenCalledWith('manage_towing_plan_version', {
      p_vessel_id: 12, p_id: 8, p_expected_saved_at: shared.saved_at, p_action: 'update', p_title: 'Tribord', p_payload: updated,
    });
    expect(query.eq).toHaveBeenCalledWith('vessel_id', 12);
    await expect(managePlanVersion(client, 'admin-a', false, 12, shared, 'delete')).rejects.toMatchObject({ code: 'PT409' });
    expect(rpc).toHaveBeenLastCalledWith('manage_towing_plan_version', expect.objectContaining({
      p_action: 'delete', p_title: null, p_payload: null,
    }));
    expect(query.range).toHaveBeenCalledOnce();
  });

  it('refuses incomplete edits, deleted versions and calls against another vessel', async () => {
    const client = historyClient(null);
    const edit = (record: TowingPlanVersion, action: PlanAction, title?: string, payload?: unknown) =>
      managePlanVersion(client, 'admin-a', false, 12, record, action, title, payload);
    await expect(edit(shared, 'rename', '  ')).rejects.toMatchObject({ code: '22023' });
    await expect(edit(shared, 'rename_plan', 'a'.repeat(251))).rejects.toMatchObject({ code: '22023' });
    await expect(edit(shared, 'update', 'Tribord', [])).rejects.toMatchObject({ code: '22023' });
    await expect(edit({ ...shared, vessel_id: 13 }, 'delete_plan')).rejects.toMatchObject({ code: '42501' });
    await expect(edit({ ...shared, deleted_at: shared.saved_at }, 'default')).rejects.toMatchObject({ code: 'PT409' });
    expect(client.rpc).not.toHaveBeenCalled();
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

  function localHistory() {
    vi.spyOn(previewMode, 'isSeaPilotPreviewHostname').mockReturnValue(true);
    const client = historyClient('PGRST205');
    return {
      load: () => loadPlanHistory(client, 'admin-a', 12),
      save: (version: number, plan = planId) =>
        storePlanVersion(client, 'admin-a', true, 12, plan, version, 'Port ' + version, { version }),
      edit: (row: TowingPlanVersion, action: PlanAction, title?: string, payload?: unknown) =>
        managePlanVersion(client, 'admin-a', true, 12, row, action, title, payload),
    };
  }

  it('pins only one exact version per vessel and clears the pin when deleting it', async () => {
    const { save, edit, load } = localHistory();
    const first = await save(0);
    const next = await save(1);
    const other = await save(0, 'other');
    await edit(other, 'default');
    const pinned = await edit(first, 'default');
    expect(pinned.filter(v => v.is_default)).toEqual([{ ...first, is_default: true }]);
    expect(pinned).toContainEqual(next);
    const deleted = await edit(first, 'delete');
    expect(deleted).toHaveLength(3);
    expect(deleted.some(v => v.is_default)).toBe(false);
    expect(deleted.find(v => v.id === first.id)).toMatchObject({ deleted_at: expect.any(String), version: 1 });
    await expect(edit(first, 'rename', 'Périmé')).rejects.toMatchObject({ code: 'PT409' });
    expect((await load()).versions).toEqual(deleted);
  });

  it('edits one historical version in place and manages a plan by highest active number, not edit time', async () => {
    const { save, edit } = localHistory();
    const first = await save(0);
    const second = await save(1);
    const [renamed] = await edit(first, 'rename', ' Bâbord ');
    expect(renamed).toMatchObject({ ...first, title: 'Bâbord', saved_at: expect.any(String) });
    expect(renamed.saved_at).not.toBe(first.saved_at);
    await expect(edit(first, 'delete')).rejects.toMatchObject({ code: 'PT409' });
    const [edited, intact] = await edit(renamed, 'update', 'Tribord', { markers: ['wire'] });
    expect(edited).toMatchObject({ id: first.id, version: 1, plan_name: 'Port 0', title: 'Tribord', payload: { markers: ['wire'] } });
    expect(intact).toEqual(second);
    await expect(edit(edited, 'rename_plan', 'Périmé')).rejects.toMatchObject({ code: 'PT409' });
    await expect(edit(edited, 'delete_plan')).rejects.toMatchObject({ code: 'PT409' });
    const group = await edit(second, 'rename_plan', ' Rouen ');
    expect(group.map(v => v.plan_name)).toEqual(['Rouen', 'Rouen']);
    expect(group.map(v => v.title)).toEqual(['Port 1', 'Tribord']);
    const third = await save(2);
    expect(third).toMatchObject({ version: 3, plan_name: 'Rouen', created_on: first.created_on });
  });

  it('keeps discarded numbers reserved and never revives or renames a deleted version', async () => {
    const { save, edit } = localHistory();
    const first = await save(0);
    const second = await save(1);
    const [deleted] = await edit(second, 'delete');
    await expect(save(1)).rejects.toMatchObject({ code: 'PT409' });
    expect(await edit(first, 'rename_plan', 'Rouen')).toContainEqual(deleted);
    const third = await save(2);
    expect(third).toMatchObject({ version: 3, plan_name: 'Rouen' });
    const other = await save(0, 'other');
    await edit(third, 'default');
    const rows = await edit(third, 'delete_plan');
    expect(rows.filter(v => !v.deleted_at)).toEqual([other]);
    expect(rows).toContainEqual(deleted);
    expect(rows.some(v => v.is_default)).toBe(false);
    await expect(save(3)).rejects.toMatchObject({ code: 'PT409' });
  });

  it('keeps the existing plan name when a legacy version receives its own title', async () => {
    const { save, edit, load } = localHistory();
    const legacy = { ...shared, created_by: 'admin-a' };
    window.localStorage.setItem('seapilot:towing-plans:v1:7:admin-a:12', JSON.stringify([legacy]));
    const [renamed] = await edit(legacy, 'rename', 'Vérification');
    expect(renamed).toMatchObject({ title: 'Vérification', plan_name: legacy.title, payload: legacy.payload });
    const next = await save(2);
    expect(next).toMatchObject({ id: 9, plan_name: legacy.title, created_on: legacy.created_on });
    expect((await load()).versions).toEqual([next, renamed]);
  });

  it('rechecks the local administrator and source on each action and never overwrites a malformed history', async () => {
    const { save, edit } = localHistory();
    const row = await save(0);
    await expect(edit({ ...row, company_id: 8 }, 'delete')).rejects.toMatchObject({ code: '42501' });
    await expect(edit({ ...row, created_by: 'admin-b' }, 'default')).rejects.toMatchObject({ code: '42501' });
    await expect(managePlanVersion(historyClient('42P01', 'admin-a', false), 'admin-a', true, 12, row, 'delete')).rejects.toThrow('accéder');
    await expect(managePlanVersion(historyClient(null), 'admin-a', true, 12, row, 'delete')).rejects.toThrow('stockage partagé');
    const key = window.localStorage.key(0)!;
    const corrupted = JSON.stringify([row, row]);
    window.localStorage.setItem(key, corrupted);
    await expect(edit(row, 'delete')).rejects.toThrow('Impossible de lire');
    expect(window.localStorage.getItem(key)).toBe(corrupted);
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
