import { describe, expect, it } from 'vitest';
import { qhsePolicyIndicatorLabel, type QhsePolicyObjective, type QhsePolicySnapshot } from '../qhsePolicy/qhsePolicyModel';
import { defaultKpiMaturity, type KpiMaturityTask } from './kpiMaturity';
import { defaultKpiOrganization } from './kpiOrganization';
import { buildPilotReport } from './kpiPilotReport';

const row = (id: string, patch: Partial<KpiMaturityTask> = {}): KpiMaturityTask => ({
  id, processId: 'safety', section: 'Prévention', category: 'Départs', task: 'Tâche ' + id, pilot: '',
  goals: ['level3', 'level1'], done: ['level1', 'level2'], ...patch,
});
const objective = (id: string, patch: Partial<QhsePolicyObjective> = {}): QhsePolicyObjective => ({
  id, processId: 'axis', title: 'Vérifier le matériel', progress: 87, archived: false,
  ownerKind: 'person', ownerPersonId: 77, ownerVesselId: null, ownerLabel: 'Élodie MARTIN',
  additionalOwners: [{ kind: 'vessel', id: 8, label: 'Équipages GOURY' }],
  dueOn: '2026-12-15', description: 'Note interne', revision: 1, createdAt: '', updatedAt: '', ...patch,
});
function fixture() {
  const config = defaultKpiMaturity();
  config.pilots = ['Suggestion inutilisée'];
  config.tasks = [
    row('a', { pilot: 'Ancien nom', objectiveId: 'linked' }),
    row('b', { pilot: 'Atelier · Equipages GOURY · atelier', processId: 'quality' }),
    row('c', { goals: [], done: [] }),
    row('d', { task: '  ', pilot: 'Catégorie vide', goals: [], done: [] }),
  ];
  const policy: QhsePolicySnapshot = {
    settings: null, canEdit: false, updates: [], attachments: [],
    processes: [{ id: 'axis', name: 'Sûreté', position: 0, description: '', archived: false, revision: 1, updatedAt: '' }],
    objectives: [objective('linked'), objective('unused', { ownerLabel: 'Autre personne', ownerPersonId: 19 })],
  };
  return {
    config, policy, organization: defaultKpiOrganization(), year: 2026, cutoff: '2026-12-24',
    processId: '', search: '', pilotKey: '', draft: false,
  };
}

describe('Répartition des tâches par pilote', () => {
  it('ne retient que les pilotes affectés, sans doublons, et garde les catégories vides dans la grille uniquement', () => {
    const input = fixture();
    const { options, report, filtered, progressByTask } = buildPilotReport(input);
    expect(options).toEqual([
      { key: 'office:atelier', label: 'Atelier' }, { key: 'person:77', label: 'Élodie MARTIN' },
      { key: 'vessel:8', label: 'Équipages GOURY' }, { key: 'unassigned', label: 'Sans pilote' },
    ]);
    expect(filtered).toEqual(input.config.tasks);
    expect(filtered[0]).toBe(input.config.tasks[0]);
    expect(report).toMatchObject({ process: 'Tous les processus', year: 2026, asOf: input.cutoff, draft: false });
    expect(report.groups.map(({ tasks }) => tasks.map(({ id }) => id))).toEqual([['b'], ['a'], ['a', 'b'], ['c']]);
    expect(report.groups[1].tasks[0]).toEqual({
      id: 'a', title: 'Vérifier le matériel', process: 'Sécurité', category: 'Prévention · Départs',
      source: 'policy', progress: 87, dueOn: '2026-12-15', sharedWith: ['Équipages GOURY'], indicators: [],
      levels: [{ label: 'Niveau 1', done: true }, { label: 'Niveau 3', done: false }],
    });
    expect(report.groups[0].tasks[0]).toMatchObject({ source: 'levels', progress: 50, sharedWith: ['Équipages GOURY'] });
    expect(report.groups[3].tasks[0]).toMatchObject({ source: 'levels', progress: null, levels: [], sharedWith: [] });
    expect([...progressByTask.values()]).toEqual([87, 50, null, null]);
    expect(JSON.stringify(report)).not.toMatch(/Ancien nom|Catégorie vide|Suggestion inutilisée|Note interne|Autre personne/);
  });

  it('combine le co-pilote sélectionné, le processus et la recherche sans accent sans perdre les choix de campagne', () => {
    const input = fixture();
    const all = buildPilotReport(input);
    for (const search of ['surete', 'verifier', 'Elodie', 'depart', 'prevention', 'securite']) {
      const { options, filtered, report } = buildPilotReport({ ...input, search, processId: 'safety', pilotKey: 'vessel:8', draft: true });
      expect(options).toEqual(all.options);
      expect(filtered).toEqual([input.config.tasks[0]]);
      expect(report).toMatchObject({ process: 'Sécurité', search, draft: true,
        groups: [{ key: 'vessel:8', tasks: [{ id: 'a', sharedWith: ['Élodie MARTIN'] }] }] });
    }
    const unassigned = buildPilotReport({ ...input, pilotKey: 'unassigned' });
    expect(unassigned.filtered).toEqual([input.config.tasks[2]]);
    expect(unassigned.report.groups).toMatchObject([{ label: 'Sans pilote', tasks: [{ id: 'c' }] }]);
    const stale = buildPilotReport({ ...input, pilotKey: 'person:42' });
    expect(stale.filtered).toEqual([]);
    expect(stale.report.groups).toEqual([]);
    expect(buildPilotReport({ ...input, search: 'Ancien nom' }).filtered).toEqual([]);
  });

  it('retrouve tous les indicateurs sur la même tâche pour chacun de ses pilotes', () => {
    const input = fixture();
    const ids = ['safety.open', 'brevet.urgent'];
    input.policy.objectives[0].indicatorIds = ids;
    const { report, filtered } = buildPilotReport({ ...input, search: qhsePolicyIndicatorLabel(ids[1]) });
    expect(filtered).toEqual([input.config.tasks[0]]);
    expect(report.groups).toHaveLength(2);
    for (const group of report.groups) {
      expect(group.tasks).toHaveLength(1);
      expect(group.tasks[0].indicators).toEqual(ids.map(qhsePolicyIndicatorLabel));
    }
  });

  it('restitue une tâche longue en cas de troncature et respecte le titre modifié dans la politique', () => {
    const input = fixture();
    const full = 'Évaluer les documents applicables et contrôler les consignes. '.repeat(5).trim();
    input.config.tasks[0].task = full;
    input.policy.objectives[0].title = full.slice(0, 249).trimEnd() + '…';
    const selected = { ...input, pilotKey: 'person:77' };
    expect(buildPilotReport(selected).report.groups[0].tasks[0].title).toBe(full);
    input.policy.objectives[0].title = 'Objectif révisé…';
    expect(buildPilotReport(selected).report.groups[0].tasks[0].title).toBe('Objectif révisé…');
  });

  it('distingue les homonymes sans attribuer le texte libre à l’une des deux personnes', () => {
    const input = fixture();
    input.policy.objectives[1] = objective('other', { ownerPersonId: 99, additionalOwners: [] });
    input.config.tasks[1].objectiveId = 'other';
    input.config.tasks[2].pilot = 'Elodie Martin';
    const { options } = buildPilotReport(input);
    expect(options.map(({ key }) => key).sort()).toEqual(['office:elodie martin', 'person:77', 'person:99', 'vessel:8']);
    expect(new Set(options.map(({ label }) => label)).size).toBe(options.length);
    expect(buildPilotReport({ ...input, pilotKey: 'person:99' }).filtered).toEqual([input.config.tasks[1]]);
    expect(buildPilotReport({ ...input, pilotKey: 'office:elodie martin' }).filtered).toEqual([input.config.tasks[2]]);
  });

  it('classe les tâches selon le premier niveau visé puis conserve l’ordre manuel et les cases réalisées hors objectif restent exclues', () => {
    const input = fixture();
    input.config.levels.reverse();
    input.config.tasks = [
      row('sans', { goals: [] }), row('dernier', { goals: ['level1'] }), row('z'), row('b'), row('second', { goals: ['level2'] }),
    ];
    const { report } = buildPilotReport(input);
    const { tasks } = report.groups[0];
    expect(tasks.map(({ id }) => id)).toEqual(['z', 'b', 'second', 'dernier', 'sans']);
    expect(tasks[0].levels.map(({ label }) => label)).toEqual(['Niveau 3', 'Niveau 1']);
    expect(tasks[0].progress).toBe(50);
    expect(tasks.at(-1)).toMatchObject({ source: 'levels', levels: [], progress: null });
    expect(input.config.tasks[0].id).toBe('sans');
  });

  it('utilise le dernier suivi disponible à la clôture, même nul, et ne divulgue pas les commentaires', () => {
    const input = fixture();
    const past = { ...input, year: 2025, pilotKey: 'person:77' };
    expect(buildPilotReport(past).report.groups[0].tasks[0]).toMatchObject({ progress: null, source: 'unavailable' });
    input.policy.updates = ['2025-12-31', '2026-01-03', '2025-12-31'].map((occurredOn, i) => ({
      id: String(i), objectiveId: 'linked', kind: 'progress', progress: [47, 98, 0][i], occurredOn,
      note: 'Confidentiel', actorName: 'Responsable', ownerLabel: '', createdAt: occurredOn + 'T1' + i + ':00:00Z',
    }));
    const { report, progressByTask } = buildPilotReport(past);
    expect(report.asOf).toBe('2025-12-31');
    expect(report.groups[0].tasks[0]).toMatchObject({ progress: 0, source: 'policy' });
    expect(progressByTask.get('a')).toBe(0);
    expect(JSON.stringify(report)).not.toMatch(/Confidentiel|Responsable/);
  });

  it('ne substitue pas les niveaux à un objectif archivé, absent ou inaccessible', () => {
    const input = fixture();
    input.config.tasks = [row('a', { objectiveId: 'linked', pilot: 'A · B', done: ['level1', 'level3'] })];
    const restricted = buildPilotReport({ ...input, policy: null });
    expect(restricted.options.map(({ label }) => label)).toEqual(['A', 'B']);
    expect(restricted.report.groups[0].tasks[0]).toMatchObject({
      title: 'Tâche a', progress: null, source: 'unavailable', dueOn: null, sharedWith: ['B'],
    });
    expect(restricted.progressByTask.get('a')).toBeNull();
    input.policy.objectives[0].archived = true;
    expect(buildPilotReport(input).report.groups[0].tasks[0]).toMatchObject({ progress: null, source: 'archived' });
    input.policy.objectives[0].archived = false;
    input.policy.processes[0].archived = true;
    expect(buildPilotReport(input).report.groups[0].tasks[0]).toMatchObject({ progress: null, source: 'archived' });
    expect(buildPilotReport({ ...input, search: 'false' }).filtered).toEqual([]);
    input.policy.objectives = [];
    expect(buildPilotReport(input).report).toEqual(restricted.report);
  });
});
