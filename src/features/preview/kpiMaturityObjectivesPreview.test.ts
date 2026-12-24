import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchKpiMaturity, saveMaturityObjective } from '../kpi/kpiMaturity';
import { fetchQhsePolicyOwnerOptions, fetchQhsePolicySnapshot, setQhsePolicyObjectiveArchived } from '../qhsePolicy/qhsePolicyQueries';

let client: SupabaseClient;

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-24T11:00:00Z'));
  client = (await import('./previewSupabaseClient')).previewSupabaseClient;
});
afterEach(() => { vi.useRealTimers(); });

describe('Liaison des tâches de maturité à la politique en préversion', () => {
  it('conserve le texte long de la tâche et reprend le pilote et le suivi de l’objectif créé', async () => {
    const policy = await fetchQhsePolicySnapshot(client);
    const { config, revision } = await fetchKpiMaturity(client, 2026);
    const [linked, task] = config!.tasks;
    expect(policy.objectives.find(({ id }) => id === linked.objectiveId)).toMatchObject({
      title: linked.task, ownerLabel: linked.pilot, indicatorId: 'radar.procedures.reviews',
    });
    const owner = (await fetchQhsePolicyOwnerOptions(client)).people[0];
    task.task = 'Consigner la revue documentaire. '.repeat(10).trim();
    const draft = {
      processId: policy.processes[0].id, title: 'Revue documentaire', description: task.task,
      ownerKind: 'person' as const, ownerPersonId: owner.id, initialProgress: 37.5, indicatorId: 'radar.procedures.reviews',
    };
    const result = await saveMaturityObjective(client, 2026, config!, revision, { taskId: task.id, draft });
    const created = result.config.tasks[1];
    expect(result.revision).toBe(revision + 1);
    expect(created).toEqual({ ...task, objectiveId: expect.any(String), pilot: owner.label });
    expect(task.objectiveId).toBeUndefined();
    expect(result.config.tasks[0]).toEqual(linked);
    const after = await fetchQhsePolicySnapshot(client);
    expect(after.objectives).toHaveLength(policy.objectives.length + 1);
    expect(after.objectives.at(-1)).toMatchObject({ id: created.objectiveId, title: draft.title, indicatorId: draft.indicatorId,
      description: task.task, ownerLabel: owner.label, progress: draft.initialProgress });
    expect(after.updates.filter((row) => row.objectiveId === created.objectiveId)).toEqual([
      expect.objectContaining({ kind: 'initial', progress: draft.initialProgress, ownerLabel: owner.label }),
    ]);
    await expect(saveMaturityObjective(client, 2026, config!, revision, { taskId: task.id, draft })).rejects.toThrow('modifiée entre-temps');
    expect(await fetchQhsePolicySnapshot(client)).toEqual(after);
    created.pilot = 'Modification du résultat';
    expect((await fetchKpiMaturity(client, 2026)).config?.tasks[1].pilot).toBe(owner.label);
  });

  it('annule toutes les créations et leurs suivis si une ligne est invalide, absente, en double ou déjà liée', async () => {
    const policy = await fetchQhsePolicySnapshot(client);
    const before = await fetchKpiMaturity(client, 2026);
    const [linked, task, another] = before.config!.tasks;
    const draft = { taskId: task.id, processId: policy.processes[0].id, title: task.task, description: '',
      ownerKind: 'office', ownerLabel: 'Direction', ownerPersonId: null, ownerVesselId: null, dueOn: null,
      initialProgress: 20, indicatorId: null };
    const config = structuredClone(before.config!);
    delete config.tasks[0].objectiveId;
    for (const invalid of [{ taskId: 'absente' }, { taskId: linked.id }, { taskId: task.id },
      { taskId: another.id, initialProgress: 105 }, { taskId: another.id, id: linked.objectiveId }]) {
      const { error } = await client.rpc('kpi_save_maturity_objectives', {
        p_year: 2026, p_config: config, p_expected_revision: before.revision, p_objectives: [draft, { ...draft, ...invalid }],
      });
      expect(error?.code).toBe('22023');
      expect(await fetchKpiMaturity(client, 2026)).toEqual(before);
      expect(await fetchQhsePolicySnapshot(client)).toEqual(policy);
    }
  });

  it('conserve les liens archivés en place, sans pouvoir les déplacer ni rattacher un objectif inconnu', async () => {
    const { config, revision } = await fetchKpiMaturity(client, 2026);
    const linked = config!.tasks[0];
    const { objectives } = await fetchQhsePolicySnapshot(client);
    const row = objectives.find((item) => item.id === linked.objectiveId)!;
    await setQhsePolicyObjectiveArchived(client, row.id, true, row.revision);
    const params = { p_year: 2026, p_config: config, p_expected_revision: revision, p_objectives: [] };
    const saved = await client.rpc('kpi_save_maturity_objectives', params);
    expect(saved.data).toEqual({ config, revision: revision + 1 });
    params.p_expected_revision++;
    linked.processId = 'operations';
    expect((await client.rpc('kpi_save_maturity_objectives', params)).error?.code).toBe('22023');
    linked.objectiveId = crypto.randomUUID();
    expect((await client.rpc('kpi_save_maturity_objectives', params)).error?.code).toBe('22023');
    expect((await fetchKpiMaturity(client, 2026)).revision).toBe(revision + 1);
  });
});
