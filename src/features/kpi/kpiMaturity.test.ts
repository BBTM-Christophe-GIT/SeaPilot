import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import {
  defaultKpiMaturity, fetchKpiMaturity, isKpiMaturity, maturitySummary, newlyCompletedTask, saveKpiMaturity,
  type KpiMaturityTask,
} from './kpiMaturity';

const row: KpiMaturityTask = {
  id: 'item:1', processId: 'custom:1', section: 'Scénario fictif', category: 'Démo', task: 'Tâche exemple',
  pilot: 'Pilote libre', goals: ['level1', 'level3'], done: ['level2', 'level3'],
};

function fake(data: unknown, code?: string) {
  const rpc = vi.fn().mockResolvedValue({ data, error: code ? { code } : null });
  return { rpc, client: { rpc } as unknown as SupabaseClient };
}

describe('Maturité par processus', () => {
  it('ne termine une tâche que sur une nouvelle coche qui valide toutes les cibles', () => {
    const completed = { ...row, done: ['level1', 'level3'] };
    expect(newlyCompletedTask(completed, row)).toBe(true);
    expect(newlyCompletedTask(completed)).toBe(true);
    expect(newlyCompletedTask(row)).toBe(false);
    expect(newlyCompletedTask({ ...row, goals: [] })).toBe(false);
    expect(newlyCompletedTask({ ...row, goals: ['level3'] }, row)).toBe(false);
    expect(newlyCompletedTask({ ...completed, done: [...completed.done, 'level2'] }, completed)).toBe(false);
  });

  it('initialise trois niveaux indépendants à 100 % et conserve les catégories sans tâche', () => {
    const config = defaultKpiMaturity();
    expect(config.levels).toEqual([1, 2, 3].map((n) => ({ id: 'level' + n, label: 'Niveau ' + n, threshold: 100 })));
    expect(config.tasks).toEqual([]);
    expect(config.pilots).toEqual([]);
    config.tasks.push({ ...row, task: '', done: [], goals: [] });
    expect(isKpiMaturity(config)).toBe(true);
    expect(maturitySummary(config, row.processId)).toEqual({ label: 'Non évalué', done: 0, total: 0, level: 0, levelCount: 3, current: null });
    expect(defaultKpiMaturity().tasks).toEqual([]);
    config.tasks[0].done = ['level1'];
    expect(isKpiMaturity(config)).toBe(false);
    config.tasks[0] = { ...row, task: ' ', goals: [], done: [], category: ' ' };
    expect(isKpiMaturity(config)).toBe(false);
  });

  it('compte seulement les réalisations ciblées et suspend la progression au premier échec', () => {
    const config = { ...defaultKpiMaturity(), tasks: [
      row,
      { ...row, id: 'item:2', goals: ['level1'], done: ['level1'] },
      { ...row, id: 'item:3', processId: 'quality', goals: ['level2'], done: ['level2'] },
    ] };
    expect(isKpiMaturity(config)).toBe(true);
    const current = { label: 'Niveau 1', level: 1, done: 1, total: 2, percent: 50 };
    expect(maturitySummary(config, 'custom:1')).toEqual({ label: 'Niveau non atteint', done: 2, total: 3, level: 0, levelCount: 3, current });
    expect(maturitySummary(config, 'quality')).toEqual({ label: 'Niveau 2', done: 1, total: 1, level: 2, levelCount: 3,
      current: { label: 'Niveau 2', level: 2, done: 1, total: 1, percent: 100 } });
    expect(maturitySummary(config, 'other')).toEqual({ label: 'Non évalué', done: 0, total: 0, level: 0, levelCount: 3, current: null });
    expect(maturitySummary(config, '')).toEqual({ label: 'Niveau non atteint', done: 3, total: 4, level: 0, levelCount: 3, current });
    config.levels[0].threshold = 50.01;
    expect(maturitySummary(config, 'custom:1').label).toBe('Niveau non atteint');
    config.levels[0].threshold = 50;
    config.levels[2].label = 'Confirmé';
    expect(maturitySummary(config, 'custom:1')).toMatchObject({ label: 'Confirmé', level: 3, levelCount: 3,
      current: { label: 'Confirmé', level: 3, done: 1, total: 1, percent: 100 } });
    config.levels.reverse();
    config.levels[2].threshold = 100;
    expect(maturitySummary(config, 'custom:1')).toMatchObject({ label: 'Confirmé', level: 1, levelCount: 3,
      current: { ...current, level: 3 } });
  });

  it('garde le taux réel du dernier niveau ciblé même si son seuil permet de le valider avant 100 %', () => {
    const config = defaultKpiMaturity();
    config.levels[1].threshold = 50;
    config.tasks.push({ ...row, goals: ['level1', 'level2'], done: ['level1', 'level2'] },
      { ...row, id: 'item:2', goals: ['level2'], done: [] });
    expect(maturitySummary(config, row.processId)).toMatchObject({
      label: 'Niveau 2', level: 2, done: 2, total: 3,
      current: { label: 'Niveau 2', level: 2, done: 1, total: 2, percent: 50 },
    });
  });

  it('accepte une liste de niveaux modifiable et rejette les références ou cellules invalides', () => {
    const config = defaultKpiMaturity();
    config.levels = [{ id: 'n1', label: 'Départ', threshold: 1 }];
    expect(isKpiMaturity(config)).toBe(true);
    config.levels.push({ id: 'n2', label: 'Étape', threshold: 75.5 });
    expect(isKpiMaturity(config)).toBe(true);
    for (const invalid of [
      null, [], {}, { ...config, unknown: true }, { ...config, levels: [] }, { ...config, pilots: ['A', ' A '] },
      { ...config, pilots: [false] }, { ...config, pilots: ['  '] }, { ...config, levels: [...config.levels, config.levels[0]] },
      ...[null, '75', 0.99, 100.1, NaN, Infinity].map((threshold) => ({ ...config, levels: [{ ...config.levels[0], threshold }] })),
      { ...config, levels: [{ ...config.levels[0], label: ' ' }] },
    ]) expect(isKpiMaturity(invalid)).toBe(false);
    expect(isKpiMaturity({ ...defaultKpiMaturity(), tasks: [row, row] })).toBe(false);
    for (const patch of [
      { id: 'bad id' }, { processId: '' }, { pilot: null }, { section: 3 }, { category: false }, { task: '' },
      { goals: null }, { goals: ['unknown'] }, { done: ['level2', 'level2'] }, { done: [false] }, { extra: 'x' },
    ]) {
      expect(isKpiMaturity({ ...defaultKpiMaturity(), tasks: [{ ...row, ...patch }] })).toBe(false);
    }
  });
});

describe('Stockage de la matrice par année', () => {
  it('lit la permission serveur et transmet uniquement année, configuration et révision', async () => {
    const config = { ...defaultKpiMaturity(), tasks: [row] };
    const reader = fake({ config, revision: 3, can_edit: false });
    expect(await fetchKpiMaturity(reader.client, 2026)).toEqual({ config, revision: 3, canEdit: false });
    expect(reader.rpc).toHaveBeenCalledExactlyOnceWith('kpi_maturity_snapshot', { p_year: 2026 });
    const editor = fake(4);
    expect(await saveKpiMaturity(editor.client, 2026, config, 3)).toBe(4);
    expect(editor.rpc).toHaveBeenCalledExactlyOnceWith('kpi_save_maturity', { p_year: 2026, p_config: config, p_expected_revision: 3 });
  });

  it('refuse les années, matrices et révisions incohérentes et ne simule aucun accès', async () => {
    const config = defaultKpiMaturity();
    const empty = fake(null);
    await expect(fetchKpiMaturity(empty.client, 2026.1)).rejects.toThrow('année');
    await expect(saveKpiMaturity(empty.client, 0, config, 1)).rejects.toThrow('année');
    await expect(saveKpiMaturity(empty.client, 2026, { ...config, levels: [] }, 0)).rejects.toThrow('niveaux');
    await expect(saveKpiMaturity(empty.client, 2026, config, -1)).rejects.toThrow('Actualisez');
    expect(empty.rpc).not.toHaveBeenCalled();
    await expect(fetchKpiMaturity(fake({ config, revision: 0, can_edit: true }).client, 2026)).rejects.toThrow('incomplète');
    await expect(fetchKpiMaturity(fake({ config: null, revision: 2, can_edit: true }).client, 2026)).rejects.toThrow('incomplète');
    await expect(fetchKpiMaturity(fake(null, 'PGRST202').client, 2026)).rejects.toThrow('base de données');
    await expect(saveKpiMaturity(fake(null, '42501').client, 2026, config, 0)).rejects.toThrow('profil');
    await expect(saveKpiMaturity(fake(3).client, 2026, config, 0)).rejects.toThrow('inattendue');
  });

  it('sépare les années en préversion et empêche un écrasement par une révision obsolète', async () => {
    const { previewSupabaseClient: client } = await import('../preview/previewSupabaseClient');
    const sample = await fetchKpiMaturity(client, 2026);
    expect(sample.config?.tasks.length).toBeGreaterThan(0);
    expect(await fetchKpiMaturity(client, 2028)).toEqual({ config: null, revision: 0, canEdit: true });
    const draft = defaultKpiMaturity();
    expect(await saveKpiMaturity(client, 2028, draft, 0)).toBe(1);
    draft.tasks.push(row);
    expect((await fetchKpiMaturity(client, 2028)).config?.tasks).toEqual([]);
    await expect(saveKpiMaturity(client, 2028, draft, 0)).rejects.toThrow('modifiée entre-temps');
    expect(await saveKpiMaturity(client, 2028, draft, 1)).toBe(2);
    expect(await fetchKpiMaturity(client, 2028)).toEqual({ config: draft, revision: 2, canEdit: true });
    expect(await fetchKpiMaturity(client, 2026)).toEqual(sample);
  });
});
