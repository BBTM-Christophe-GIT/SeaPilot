import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchKpiMaturity, saveKpiMaturity, saveMaturityObjective } from '../kpi/kpiMaturity';
import { withQhsePolicyUploads } from '../qhsePolicy/qhsePolicyAttachments';
import { addQhsePolicyObjectiveUpdate, fetchQhsePolicyOwnerOptions, fetchQhsePolicySnapshot, saveQhsePolicyObjective,
  setQhsePolicyObjectiveArchived, setQhsePolicyProcessArchived } from '../qhsePolicy/qhsePolicyQueries';

let client: SupabaseClient;

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-24T11:00:00Z'));
  client = (await import('./previewSupabaseClient')).previewSupabaseClient;
});
afterEach(() => { vi.useRealTimers(); });

async function editFixture() {
  const policy = await fetchQhsePolicySnapshot(client);
  const before = await fetchKpiMaturity(client, 2026);
  const config = structuredClone(before.config!);
  const task = config.tasks[0];
  const objective = policy.objectives.find(({ id }) => id === task.objectiveId)!;
  const params = { p_year: 2026, p_config: config, p_expected_revision: before.revision };
  const draft = { id: objective.id, taskId: task.id, expectedRevision: objective.revision, processId: objective.processId,
    title: 'Revoir le guide de gestion documentaire', description: 'Mise à jour des instructions.',
    ownerKind: 'office', ownerLabel: 'Capitaines GOURY', ownerPersonId: null, ownerVesselId: null,
    dueOn: '2027-01-15', initialProgress: null };
  const save = (...drafts: unknown[]) => client.rpc('kpi_save_maturity_objectives', { ...params, p_objectives: drafts });
  return { policy, before, objective, config, params, draft, save };
}

describe('Liaison des tâches de maturité à la politique en préversion', () => {
  it('enregistre un seul suivi à la dernière case visée et respecte une réouverture manuelle', async () => {
    const { policy, before, objective, config } = await editFixture();
    config.tasks[0].done.push('level3');
    const partial = await saveKpiMaturity(client, 2026, config, before.revision);
    config.tasks[0].done.push('level2');
    await expect(saveKpiMaturity(client, 2026, config, before.revision)).rejects.toMatchObject({ cause: { code: '40001' } });
    expect(await fetchQhsePolicySnapshot(client)).toEqual(policy);
    const completed = await saveKpiMaturity(client, 2026, config, partial);
    expect(await fetchKpiMaturity(client, 2026)).toMatchObject({ config, revision: partial + 1 });
    const after = await fetchQhsePolicySnapshot(client);
    expect(after.objectives[0]).toMatchObject({ id: objective.id, progress: 100, revision: objective.revision + 1 });
    expect(after.updates.slice(policy.updates.length)).toMatchObject([{
      objectiveId: objective.id, kind: 'progress', progress: 100, occurredOn: '2026-12-24',
      note: 'Tous les niveaux visés de la tâche sont réalisés.',
    }]);
    const revision = await saveKpiMaturity(client, 2026, config, completed);
    expect(await fetchQhsePolicySnapshot(client)).toEqual(after);
    await addQhsePolicyObjectiveUpdate(client, { objectiveId: objective.id, progress: 70, note: 'Reprise du contrôle',
      occurredOn: '2026-12-24', expectedRevision: objective.revision + 1 });
    const reopened = await fetchQhsePolicySnapshot(client);
    config.tasks[0].section = 'Nouvelle section';
    await saveKpiMaturity(client, 2026, config, revision);
    expect(await fetchQhsePolicySnapshot(client)).toEqual(reopened);
  });

  it('réutilise le suivi avec sa pièce jointe et l’état initial sans doublons, même après un premier lot invalide', async () => {
    const { policy, before, config, objective, draft, save } = await editFixture();
    config.tasks[0].done.push('level2');
    config.tasks.push({ ...config.tasks[2], id: 'nouvelle', done: ['level1'] });
    const create = { taskId: 'nouvelle', processId: draft.processId, title: 'Revue du guide',
      ownerKind: 'office', ownerLabel: 'Direction', initialProgress: 15 };
    const file = new File(['Preuve'], 'preuve.pdf', { type: 'application/pdf' });
    await withQhsePolicyUploads(client, objective.id, [file], async (uploadIds) => {
      const followup = { progress: 82, occurredOn: '2026-12-21', note: 'Visa du capitaine', uploadIds };
      const edit = { ...draft, followup };
      expect((await save({ ...draft, followup: { ...followup, progress: 101 } })).error?.code).toBe('22023');
      expect((await save(edit, { ...create, initialProgress: -1 })).error?.code).toBe('22023');
      expect(await fetchQhsePolicySnapshot(client)).toEqual(policy);
      expect(await fetchKpiMaturity(client, 2026)).toEqual(before);
      const saved = await save(edit, create);
      expect(saved.error).toBeNull();
      const after = await fetchQhsePolicySnapshot(client);
      const newId = saved.data.config.tasks.at(-1).objectiveId;
      expect(after.objectives.at(-1)).toMatchObject({ id: newId, progress: 100, revision: 1 });
      expect(after.objectives[0]).toMatchObject({ progress: 100, revision: objective.revision + 2 });
      const updates = after.updates.slice(policy.updates.length);
      expect(updates).toMatchObject([
        { objectiveId: objective.id, kind: 'progress', progress: 100, note: followup.note, occurredOn: followup.occurredOn },
        { objectiveId: newId, kind: 'initial', progress: 100 },
      ]);
      expect(after.attachments).toMatchObject([{ id: uploadIds[0], updateId: updates[0].id }]);
    });
  });

  it('ne clôture jamais un exercice passé, un objectif archivé ou un axe archivé', async () => {
    const { policy, before, objective, config } = await editFixture();
    vi.setSystemTime(new Date('2026-12-31T23:15:00Z'));
    config.tasks[0].done.push('level2');
    await saveKpiMaturity(client, 2026, config, before.revision);
    expect(await fetchQhsePolicySnapshot(client)).toEqual(policy);
    const other = policy.objectives[1];
    config.tasks[2].objectiveId = other.id;
    config.tasks[0].done.pop();
    const initial = await saveKpiMaturity(client, 2027, config, 0);
    const axis = policy.processes.find(({ id }) => id === other.processId)!;
    await setQhsePolicyProcessArchived(client, axis.id, true, axis.revision);
    await setQhsePolicyObjectiveArchived(client, objective.id, true, objective.revision);
    const archived = await fetchQhsePolicySnapshot(client);
    config.tasks[0].done.push('level2');
    config.tasks[2].done.push('level1');
    await saveKpiMaturity(client, 2027, config, initial);
    expect(await fetchQhsePolicySnapshot(client)).toEqual(archived);
  });

  it.each(['qhse_policy_add_objective_update', 'qhse_policy_add_objective_update_with_attachments'])(
    'valide les niveaux manquants de la campagne courante une seule fois depuis %s', async (rpc) => {
      const { before, config, objective } = await editFixture();
      await saveKpiMaturity(client, 2025, config, 0);
      const history = await fetchKpiMaturity(client, 2025);
      const update = (progress: number, revision: number) => client.rpc(rpc, {
        p_objective_id: objective.id, p_progress: progress, p_occurred_on: '2026-12-24', p_note: 'Suivi annuel',
        p_expected_revision: revision, ...(rpc.endsWith('_with_attachments') && { p_upload_ids: [] }),
      });
      expect((await update(99.99, objective.revision)).error).toBeNull();
      expect(await fetchKpiMaturity(client, 2026)).toEqual(before);
      expect((await update(100, objective.revision)).error?.code).toBe('40001');
      expect(await fetchKpiMaturity(client, 2026)).toEqual(before);
      expect((await update(100, objective.revision + 1)).error).toBeNull();
      const completed = await fetchKpiMaturity(client, 2026);
      expect(completed.revision).toBe(before.revision + 1);
      expect(completed.config!.tasks[0]).toEqual({ ...config.tasks[0], done: ['level1', 'level2'] });
      expect(completed.config!.tasks.slice(1)).toEqual(config.tasks.slice(1));
      expect((await update(100, objective.revision + 2)).error).toBeNull();
      expect((await update(60, objective.revision + 3)).error).toBeNull();
      expect(await fetchKpiMaturity(client, 2026)).toEqual(completed);
      expect(await fetchKpiMaturity(client, 2025)).toEqual(history);
    });

  it('ne publie les cases réalisées et la révision qu’une fois après validation du lot entier', async () => {
    const { policy, before, config, draft, save } = await editFixture();
    config.tasks[0].done.push('level3');
    const change = { ...draft, followup: { progress: 100, occurredOn: '2026-12-24', note: 'Fini', uploadIds: [] } };
    const creation = { taskId: config.tasks[2].id, title: 'Vérifier le matériel', processId: draft.processId,
      ownerKind: 'office', ownerLabel: 'Atelier', initialProgress: 100 };
    expect((await save(change, { ...creation, taskId: 'absente' })).error?.code).toBe('22023');
    expect(await fetchKpiMaturity(client, 2026)).toEqual(before);
    expect(await fetchQhsePolicySnapshot(client)).toEqual(policy);
    const saved = await save(change, creation);
    expect(saved.error).toBeNull();
    expect(saved.data.revision).toBe(before.revision + 1);
    expect(saved.data.config.tasks[0].done).toEqual(['level1', 'level3', 'level2']);
    expect(saved.data.config.tasks[2].done).toEqual(['level1']);
    expect(await fetchKpiMaturity(client, 2026)).toMatchObject(saved.data);
  });

  it('applique la règle lors d’une liaison manuelle dans l’année de Paris, jamais à la campagne passée', async () => {
    const { policy, before, config } = await editFixture();
    const objective = policy.objectives.find((item) => item.progress === 100)!;
    config.tasks[2].objectiveId = objective.id;
    vi.setSystemTime(new Date('2026-12-31T23:15:00Z'));
    await saveKpiMaturity(client, 2026, config, before.revision);
    expect((await fetchKpiMaturity(client, 2026)).config).toEqual(config);
    const revision = await saveKpiMaturity(client, 2027, config, 0);
    expect((await fetchKpiMaturity(client, 2027)).config!.tasks[2].done).toEqual(['level1']);
    await setQhsePolicyObjectiveArchived(client, objective.id, true, objective.revision);
    config.tasks[2].goals.push('level2');
    config.tasks[2].done.push('level1');
    await saveKpiMaturity(client, 2027, config, revision);
    expect((await fetchKpiMaturity(client, 2027)).config).toEqual(config);
  });

  it('partage la liste ordonnée des indicateurs entre la fiche KPI et la politique, y compris les écrans historiques', async () => {
    const { before, config, objective } = await editFixture();
    const task = config.tasks[1];
    const draft = { processId: objective.processId, title: task.task, ownerKind: 'office' as const, ownerLabel: 'Direction' };
    const ids = ['safety.tg', 'brevet.urgent', 'safety.tf'];
    const saved = await saveMaturityObjective(client, 2026, config, before.revision, {
      taskId: task.id, draft: { ...draft, indicatorIds: [...ids], initialProgress: 20 },
    });
    const id = saved.config.tasks[1].objectiveId!;
    const read = async () => (await fetchQhsePolicySnapshot(client)).objectives.find((row) => row.id === id);
    expect(await read()).toMatchObject({ indicatorIds: ids, indicatorId: ids[0], revision: 1 });
    await saveQhsePolicyObjective(client, { ...draft, id, expectedRevision: 1 });
    expect(await read()).toMatchObject({ indicatorIds: ids, indicatorId: ids[0], revision: 2 });
    const reverse = [...ids].reverse();
    await saveQhsePolicyObjective(client, { ...draft, id, expectedRevision: 2, indicatorIds: reverse });
    reverse.pop();
    expect(await read()).toMatchObject({ indicatorIds: [...ids].reverse(), indicatorId: ids[2], revision: 3 });
    const revised = await saveMaturityObjective(client, 2026, saved.config, saved.revision, {
      taskId: task.id, draft: { ...draft, id, expectedRevision: 3 },
    });
    expect(await read()).toMatchObject({ indicatorIds: [...ids].reverse(), indicatorId: ids[2], revision: 4 });
    await saveMaturityObjective(client, 2026, revised.config, revised.revision, {
      taskId: task.id, draft: { ...draft, id, expectedRevision: 4, indicatorIds: [] },
    });
    expect(await read()).toMatchObject({ indicatorIds: [], indicatorId: null, progress: 20, revision: 5 });
    await saveQhsePolicyObjective(client, { ...draft, id, expectedRevision: 5, indicatorId: 'safety.tf' });
    expect(await read()).toMatchObject({ indicatorIds: ['safety.tf'], indicatorId: 'safety.tf' });
    await saveQhsePolicyObjective(client, { ...draft, id, expectedRevision: 6, indicatorId: null });
    expect(await read()).toMatchObject({ indicatorIds: [], indicatorId: null });
    expect((await fetchQhsePolicySnapshot(client)).updates.filter((update) => update.objectiveId === id)).toHaveLength(1);
  });

  it('refuse les listes incohérentes, la mauvaise révision et les axes inaccessibles sans écriture partielle', async () => {
    const { before, policy, config, draft, save } = await editFixture();
    const valid = { ...draft, indicatorIds: ['safety.tf', 'safety.tg'] };
    const another = { taskId: config.tasks[1].id, title: 'Revue', processId: draft.processId,
      ownerKind: 'office', ownerLabel: 'Atelier', initialProgress: 20 };
    const single = { p_id: draft.id, p_process_id: draft.processId, p_expected_revision: draft.expectedRevision,
      p_title: draft.title, p_owner_kind: 'office', p_owner_label: 'Direction', p_initial_progress: null };
    const plural = 'qhse_policy_save_objective_indicators';
    for (const indicatorIds of [null, 'safety.tf', ['safety.tf', null], ['safety.tf', 'safety.tf'], ['hors.catalogue']]) {
      expect((await save(valid, { ...another, indicatorIds })).error?.code).toBe('22023');
      expect((await client.rpc(plural, { ...single, p_indicator_ids: indicatorIds })).error?.code).toBe('22023');
    }
    expect((await save({ ...valid, indicatorId: null })).error?.code).toBe('22023');
    expect((await client.rpc(plural, { ...single, p_indicator_ids: valid.indicatorIds, p_expected_revision: 1 })).error?.code).toBe('40001');
    expect((await client.rpc(plural, { ...single, p_indicator_ids: valid.indicatorIds, p_process_id: crypto.randomUUID() })).error?.code).toBe('42501');
    expect((await client.rpc('qhse_policy_save_objective_indicator', { ...single, p_indicator_id: 'hors.catalogue' })).error?.code).toBe('23514');
    expect(await fetchQhsePolicySnapshot(client)).toEqual(policy);
    expect(await fetchKpiMaturity(client, 2026)).toEqual(before);
  });

  it('soumet la fiche complète via l’API sans perdre le lien ni masquer une erreur de concurrence', async () => {
    const { before, config, objective, draft } = await editFixture();
    const file = new File(['Preuve'], 'rapport.pdf', { type: 'application/pdf' });
    const change = {
      taskId: draft.taskId, draft: { ...draft, ownerKind: 'office' as const },
      additionalOwners: [{ kind: 'office' as const, id: null, label: 'Atelier' }],
      followup: { progress: 45.5, note: 'Rapport déposé', occurredOn: '2026-12-24', files: [file] },
    };
    const saved = await saveMaturityObjective(client, 2026, config, before.revision, change);
    expect(saved.config.tasks[0]).toMatchObject({ task: draft.title, pilot: draft.ownerLabel + ' · Atelier' });
    const after = await fetchQhsePolicySnapshot(client);
    expect(after.objectives[0]).toMatchObject({ indicatorId: objective.indicatorId, progress: 45.5, revision: objective.revision + 2 });
    expect(after.attachments).toMatchObject([{ fileName: file.name, updateId: after.updates.at(-1)?.id }]);
    await expect(saveMaturityObjective(client, 2026, saved.config, saved.revision, change))
      .rejects.toMatchObject({ cause: { code: '40001' } });
    expect(await fetchQhsePolicySnapshot(client)).toEqual(after);
  });

  it('résout le nom de chaque pilote, conserve leur ordre dans le suivi et permet d’effacer les pilotes supplémentaires', async () => {
    const { objective, params, draft, save } = await editFixture();
    const { people: [person], vessels: [vessel] } = await fetchQhsePolicyOwnerOptions(client);
    const additionalOwners = [
      { kind: 'person', id: person.id, label: 'Nom à vérifier' },
      { kind: 'vessel', id: vessel.id, label: 'Navire à vérifier' },
      { kind: 'office', id: null, label: 'Atelier' },
    ];
    const followup = { progress: 82, occurredOn: '2026-12-20', note: 'Bilan de la revue', uploadIds: [] };
    const label = [draft.ownerLabel, person.label, 'Équipages ' + vessel.label, 'Atelier'].join(' · ');
    const first = await save({ ...draft, additionalOwners, followup });
    expect(first.error).toBeNull();
    expect(first.data.config.tasks[0].pilot).toBe(label);
    const after = await fetchQhsePolicySnapshot(client);
    expect(after.objectives[0]).toMatchObject({ ownerLabel: draft.ownerLabel, additionalOwners: [
      { kind: 'person', id: person.id, label: person.label },
      { kind: 'vessel', id: vessel.id, label: 'Équipages ' + vessel.label },
      { kind: 'office', id: null, label: 'Atelier' },
    ] });
    expect(after.updates.at(-1)).toMatchObject({ ownerLabel: label, note: followup.note });
    params.p_expected_revision = first.data.revision;
    const second = await save({ ...draft, expectedRevision: objective.revision + 2 });
    expect(second.data.config.tasks[0].pilot).toBe(label);
    params.p_expected_revision = second.data.revision;
    const last = await save({ ...draft, expectedRevision: objective.revision + 3, additionalOwners: [] });
    expect(last.data.config.tasks[0].pilot).toBe(draft.ownerLabel);
    expect((await fetchQhsePolicySnapshot(client)).updates.at(-1)?.ownerLabel).toBe(label);
  });

  it('ne duplique pas le pilote supplémentaire devenu pilote principal dans la politique', async () => {
    const { objective, draft, save } = await editFixture();
    const { people: [person] } = await fetchQhsePolicyOwnerOptions(client);
    const initial = await save({ ...draft, additionalOwners: [
      { kind: 'person', id: person.id, label: person.label }, { kind: 'office', id: null, label: 'Atelier' },
    ] });
    expect(initial.error).toBeNull();
    await saveQhsePolicyObjective(client, { id: objective.id, processId: draft.processId, title: draft.title,
      expectedRevision: objective.revision + 1, ownerKind: 'person', ownerPersonId: person.id });
    expect((await fetchQhsePolicySnapshot(client)).objectives[0]).toMatchObject({
      ownerLabel: person.label, additionalOwners: [{ kind: 'office', id: null, label: 'Atelier' }],
    });
  });

  it('rejette les pilotes supplémentaires inconnus ou en double sans enregistrer le changement de pilote principal', async () => {
    const { policy, before, draft, save } = await editFixture();
    const { people: [person] } = await fetchQhsePolicyOwnerOptions(client);
    const owner = { kind: 'person', id: person.id, label: person.label };
    for (const additionalOwners of [null, [owner, { ...owner, label: 'Autre nom' }],
      [{ ...owner, id: -1 }], [{ ...owner, id: 9399 }], [{ kind: 'vessel', id: 2, label: 'Bureau' }],
      [{ kind: 'office', id: null, label: '  capitaines goury ' }], [{ kind: 'office', id: null, label: ' ' }],
      [{ kind: 'office', id: 4, label: 'Direction' }], [owner, { kind: 'office', id: null, label: person.label }],
    ]) expect((await save({ ...draft, additionalOwners })).error?.code).toBe('22023');
    expect(await fetchQhsePolicySnapshot(client)).toEqual(policy);
    expect(await fetchKpiMaturity(client, 2026)).toEqual(before);
  });

  it('édite la tâche et son objectif, complète le suivi et conserve l’indicateur omis et l’historique existant', async () => {
    const { policy, before, objective, config, draft, save } = await editFixture();
    config.tasks[0].done = ['level1', 'level2'];
    const { data, error } = await save(draft);
    expect(error).toBeNull();
    expect(data.revision).toBe(before.revision + 1);
    expect(data.config.tasks[0]).toEqual({ ...config.tasks[0], task: draft.title, pilot: draft.ownerLabel });
    const after = await fetchQhsePolicySnapshot(client);
    expect(after.objectives).toHaveLength(policy.objectives.length);
    expect(after.objectives.find(({ id }) => id === objective.id)).toEqual({ ...objective, title: draft.title,
      description: draft.description, ownerKind: draft.ownerKind, ownerLabel: draft.ownerLabel, dueOn: draft.dueOn,
      progress: 100, revision: objective.revision + 2, updatedAt: expect.any(String) });
    expect(after.updates).toEqual([...policy.updates, expect.objectContaining({
      objectiveId: objective.id, progress: 100, ownerLabel: draft.ownerLabel,
    })]);
    expect((await save(draft)).error?.code).toBe('40001');
    expect((await fetchKpiMaturity(client, 2026)).config).toEqual(data.config);
  });

  it('accepte une nouvelle association et conserve le texte long enregistré même après une modification du titre', async () => {
    const { policy, config, params, draft, save } = await editFixture();
    const task = config.tasks[1];
    const longTitle = 'Conserver les détails de cette procédure. '.repeat(8).trim();
    const other = policy.objectives[1];
    task.objectiveId = other.id;
    task.task = longTitle;
    const edit = { ...draft, taskId: task.id, id: other.id, expectedRevision: other.revision,
      processId: other.processId, ownerKind: null, ownerLabel: '', indicatorId: null };
    const first = await save(edit);
    expect(first.error).toBeNull();
    expect(first.data.config.tasks[1]).toMatchObject({ task: longTitle, pilot: other.ownerLabel, objectiveId: other.id });
    expect((await fetchQhsePolicySnapshot(client)).objectives[1].indicatorId).toBeNull();
    params.p_expected_revision = first.data.revision;
    task.task = 'Résumé';
    const second = await save({ ...edit, title: 'Nouvelle synthèse', indicatorId: 'brevet.urgent', expectedRevision: other.revision + 1,
      followup: { progress: 0, occurredOn: '2026-12-24', note: 'Nouvelle campagne', uploadIds: [] } });
    expect(second.error).toBeNull();
    expect(second.data.config.tasks[1].task).toBe(longTitle);
    expect((await fetchQhsePolicySnapshot(client)).objectives[1]).toMatchObject({
      title: 'Nouvelle synthèse', indicatorId: 'brevet.urgent', progress: 0, revision: other.revision + 3,
    });
  });

  it('annule les modifications, créations et pièces jointes du lot puis accepte une nouvelle tentative avec le même fichier', async () => {
    const { policy, before, config, objective, draft, save } = await editFixture();
    const create = { taskId: config.tasks[1].id, processId: draft.processId, title: 'Contrôler le guide',
      description: '', ownerKind: 'office', ownerLabel: 'Direction', initialProgress: 10 };
    const file = new File(['Preuve'], 'preuve.pdf', { type: 'application/pdf' });
    await withQhsePolicyUploads(client, objective.id, [file], async (uploadIds) => {
      const followup = { progress: 82.5, occurredOn: '2026-12-20', note: 'Vérification à bord', uploadIds };
      const edit = { ...draft, followup };
      expect((await save(edit, create, { ...draft, expectedRevision: objective.revision + 2 })).error?.code).toBe('22023');
      expect(await fetchQhsePolicySnapshot(client)).toEqual(policy);
      expect(await fetchKpiMaturity(client, 2026)).toEqual(before);
      const saved = await save(edit, create);
      expect(saved.error).toBeNull();
      expect(saved.data.revision).toBe(before.revision + 1);
      const after = await fetchQhsePolicySnapshot(client);
      expect(after.objectives).toHaveLength(policy.objectives.length + 1);
      expect(after.objectives[0]).toMatchObject({ id: objective.id, progress: followup.progress, revision: objective.revision + 2 });
      const update = after.updates.find(({ note }) => note === followup.note);
      expect(update).toMatchObject({ objectiveId: objective.id, ownerLabel: draft.ownerLabel, progress: followup.progress });
      expect(after.attachments).toMatchObject([{ id: uploadIds[0], updateId: update?.id, objectiveId: objective.id, fileName: file.name }]);
    });
  });

  it('refuse les révisions obsolètes, les identifiants incohérents et les suivis invalides avant toute publication', async () => {
    const { policy, before, objective, config, draft, save } = await editFixture();
    const followup = { progress: 99, occurredOn: '2026-12-24', note: 'Bilan', uploadIds: [] };
    expect((await save({ ...draft, expectedRevision: objective.revision - 1 })).error?.code).toBe('40001');
    for (const patch of [
      { id: policy.objectives[1].id }, { taskId: config.tasks[1].id }, { initialProgress: 0 },
      { followup: null }, { followup: { ...followup, note: ' ' } }, { followup: { ...followup, occurredOn: '2026-12-25' } },
      { followup: { ...followup, uploadIds: [crypto.randomUUID()] } }, { followup: { ...followup, progress: 101 } },
    ]) expect((await save({ ...draft, ...patch })).error?.code).toBe('22023');
    expect((await save({ taskId: config.tasks[1].id, processId: draft.processId, title: draft.title,
      ownerKind: 'office', ownerLabel: 'Direction', initialProgress: 0, followup })).error?.code).toBe('22023');
    expect(await fetchQhsePolicySnapshot(client)).toEqual(policy);
    expect(await fetchKpiMaturity(client, 2026)).toEqual(before);
  });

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
