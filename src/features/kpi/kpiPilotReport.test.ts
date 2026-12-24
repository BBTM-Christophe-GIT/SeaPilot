import { describe, expect, it } from 'vitest';
import { qhsePolicyIndicatorLabel, type QhsePolicyObjective, type QhsePolicySnapshot } from '../qhsePolicy/qhsePolicyModel';
import { defaultKpiMaturity, type KpiMaturityTask } from './kpiMaturity';
import { defaultKpiOrganization } from './kpiOrganization';
import { buildPilotReport, campaignPilots } from './kpiPilotReport';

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
  it('emploie les mêmes affectations dans la barre des filtres, la matrice et les deux rapports', () => {
    const input = fixture();
    const { options, keysByTask } = campaignPilots(input.config, input.policy);
    expect(keysByTask).toEqual(new Map([
      ['a', ['person:77', 'vessel:8']], ['b', ['office:atelier', 'vessel:8']], ['c', ['unassigned']], ['d', []],
    ]));
    const pilotKeys = ['vessel:8', 'person:77', 'vessel:8'];
    const result = buildPilotReport({ ...input, pilotKeys });
    expect(result.options).toEqual(options);
    expect(result.filtered.map(({ id }) => id)).toEqual(['a', 'b']);
    expect(result.report).toMatchObject({
      pilot: 'Élodie MARTIN · Équipages GOURY', pilotCount: 2,
      groups: [
        { key: 'person:77', tasks: [{ id: 'a', sharedWith: ['Équipages GOURY'] }] },
        { key: 'vessel:8', tasks: [{ id: 'a', sharedWith: ['Élodie MARTIN'] }, { id: 'b', sharedWith: ['Atelier'] }] },
      ],
    });
    expect(result.processReport.groups).toMatchObject([
      { key: 'quality', tasks: [{ id: 'b', pilots: ['Atelier', 'Équipages GOURY'] }] },
      { key: 'safety', tasks: [{ id: 'a', pilots: ['Élodie MARTIN', 'Équipages GOURY'] }] },
    ]);
    expect(buildPilotReport({ ...input, pilotKeys: [] })).toEqual(buildPilotReport(input));
    expect(buildPilotReport({ ...input, pilotKeys, pilotKey: 'person:77' })).toEqual(buildPilotReport({ ...input, pilotKey: 'person:77' }));
  });

  it('croise plusieurs pilotes et les tâches sans pilote avec les autres filtres sans perdre les choix', () => {
    const input = fixture();
    input.policy.objectives[0].progress = 100;
    const pilotKeys = ['person:77', 'office:atelier', 'unassigned', 'person:absent'];
    const selected = buildPilotReport({ ...input, pilotKeys, search: 'prevention', processId: 'safety', hideCompleted: true });
    expect(selected.filtered.map(({ id }) => id)).toEqual(['c']);
    expect(selected.processReport.groups).toMatchObject([{ key: 'safety', tasks: [{ id: 'c', pilots: [] }] }]);
    expect(selected.report.groups).toMatchObject([{ key: 'unassigned', tasks: [{ id: 'c' }] }]);
    expect(selected.options).toEqual(campaignPilots(input.config, input.policy).options);
    expect(buildPilotReport({ ...input, pilotKeys: ['person:absent'] }).filtered).toEqual([]);
  });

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
      levelId: 'level1', levels: [{ label: 'Niveau 1', done: true }, { label: 'Niveau 3', done: false }],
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
      const { options, filtered, report, processReport } = buildPilotReport({ ...input, search, processId: 'safety', pilotKey: 'vessel:8', draft: true });
      expect(options).toEqual(all.options);
      expect(filtered).toEqual([input.config.tasks[0]]);
      expect(report).toMatchObject({ process: 'Sécurité', search, draft: true,
        groups: [{ key: 'vessel:8', tasks: [{ id: 'a', sharedWith: ['Élodie MARTIN'] }] }] });
      expect(processReport).toMatchObject({ process: 'Sécurité', pilot: 'Équipages GOURY', search, draft: true,
        groups: [{ key: 'safety', tasks: [{ id: 'a', levelId: 'level1', pilots: ['Élodie MARTIN', 'Équipages GOURY'] }] }] });
    }
    const unassigned = buildPilotReport({ ...input, pilotKey: 'unassigned' });
    expect(unassigned.filtered).toEqual([input.config.tasks[2]]);
    expect(unassigned.report.groups).toMatchObject([{ label: 'Sans pilote', tasks: [{ id: 'c' }] }]);
    expect(unassigned.processReport).toMatchObject({ pilot: 'Sans pilote',
      groups: [{ label: 'Sécurité', tasks: [{ id: 'c', levelId: '', pilots: [] }] }] });
    const stale = buildPilotReport({ ...input, pilotKey: 'person:42' });
    expect(stale.filtered).toEqual([]);
    expect(stale.report.groups).toEqual([]);
    expect(stale.processReport.groups).toEqual([]);
    expect(buildPilotReport({ ...input, search: 'Ancien nom' }).filtered).toEqual([]);
  });

  it('masque uniquement les 100 % dans la grille et les deux exports sans modifier les pilotes ni les mesures', () => {
    const input = fixture();
    input.policy.objectives[0].progress = 100;
    input.config.tasks[1].done = ['level1', 'level3'];
    input.policy.objectives[1].progress = 99.99;
    input.config.tasks.push(row('e', { objectiveId: 'unused', done: ['level1', 'level3'] }), row('f', { done: [] }));
    const all = buildPilotReport(input);
    const result = buildPilotReport({ ...input, hideCompleted: true });
    expect(result.options).toEqual(all.options);
    expect(result.progressByTask).toEqual(all.progressByTask);
    expect(result.filtered.map(({ id }) => id)).toEqual(['c', 'd', 'e', 'f']);
    expect(result.report.hideCompleted).toBe(true);
    expect(result.processReport.hideCompleted).toBe(true);
    expect(result.report.groups.map(({ tasks }) => tasks.map(({ id }) => id))).toEqual([['e'], ['e'], ['f', 'c']]);
    expect(result.processReport.groups).toMatchObject([{ key: 'safety', tasks: [
      { id: 'e', progress: 99.99 }, { id: 'f', progress: 0 }, { id: 'c', progress: null },
    ] }]);
    expect(buildPilotReport({ ...input, hideCompleted: false })).toEqual(all);
    expect(all.report).not.toHaveProperty('hideCompleted');
    expect(all.processReport).not.toHaveProperty('hideCompleted');
  });

  it('combine le filtre de réalisation avec la campagne, le processus, le co-pilote et la recherche', () => {
    const input = { ...fixture(), year: 2025, hideCompleted: true, processId: 'safety', pilotKey: 'vessel:8', search: 'materiel' };
    input.policy.objectives[0].progress = 100;
    expect(buildPilotReport(input).report.groups[0].tasks[0].progress).toBeNull();
    input.policy.updates.push({
      id: 'update', objectiveId: 'linked', kind: 'progress', progress: 75, occurredOn: '2025-12-31',
      note: '', actorName: '', ownerLabel: '', createdAt: '2025-12-31T12:00:00Z',
    });
    expect(buildPilotReport(input).processReport.groups[0].tasks[0].progress).toBe(75);
    input.policy.updates[0].progress = 100;
    input.policy.objectives[0].progress = 30;
    const hidden = buildPilotReport(input);
    expect(hidden.filtered).toEqual([]);
    expect(hidden.report.groups).toEqual([]);
    expect(hidden.processReport.groups).toEqual([]);
  });

  it('retrouve tous les indicateurs sur la même tâche pour chacun de ses pilotes', () => {
    const input = fixture();
    const ids = ['safety.open', 'brevet.urgent'];
    input.policy.objectives[0].indicatorIds = ids;
    const { report, processReport, filtered } = buildPilotReport({ ...input, search: qhsePolicyIndicatorLabel(ids[1]) });
    expect(filtered).toEqual([input.config.tasks[0]]);
    expect(report.groups).toHaveLength(2);
    expect(processReport.groups).toMatchObject([{ key: 'safety', tasks: [{ id: 'a', indicators: ids.map(qhsePolicyIndicatorLabel) }] }]);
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
    const both = buildPilotReport({ ...input, pilotKeys: ['person:99', 'person:77'] });
    expect(both.filtered.map(({ id }) => id)).toEqual(['a', 'b']);
    expect(both.report.pilot).toBe('Élodie MARTIN (1) · Élodie MARTIN (2)');
  });

  it('classe les tâches selon le premier niveau visé puis conserve l’ordre manuel et les cases réalisées hors objectif restent exclues', () => {
    const input = fixture();
    input.config.levels.reverse();
    input.config.tasks = [
      row('sans', { goals: [] }), row('dernier', { goals: ['level1'] }), row('z'), row('b'), row('second', { goals: ['level2'] }),
    ];
    const { report, processReport } = buildPilotReport(input);
    const { tasks } = report.groups[0];
    expect(tasks.map(({ id }) => id)).toEqual(['z', 'b', 'second', 'dernier', 'sans']);
    expect(processReport.groups[0].tasks.map(({ id }) => id)).toEqual(['z', 'b', 'second', 'dernier', 'sans']);
    for (const group of [report.groups[0], processReport.groups[0]]) {
      expect(group.tasks.map(({ levelId }) => levelId)).toEqual(['level3', 'level3', 'level2', 'level1', '']);
    }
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
    const { report, processReport, progressByTask } = buildPilotReport(past);
    expect(report.asOf).toBe('2025-12-31');
    expect(report.groups[0].tasks[0]).toMatchObject({ progress: 0, source: 'policy' });
    expect(processReport).toMatchObject({ asOf: '2025-12-31', groups: [{ tasks: [{ progress: 0, source: 'policy' }] }] });
    expect(progressByTask.get('a')).toBe(0);
    expect(JSON.stringify(report)).not.toMatch(/Confidentiel|Responsable/);
    expect(JSON.stringify(processReport)).not.toMatch(/Confidentiel|Responsable/);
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
    expect(restricted.processReport.groups[0].tasks[0]).toMatchObject({
      title: 'Tâche a', progress: null, source: 'unavailable', dueOn: null, pilots: ['A', 'B'], indicators: [],
    });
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

describe('Répartition des tâches par processus', () => {
  it('suit l’ordre des processus, regroupe les pilotes de chaque tâche et omet les catégories vides', () => {
    const input = fixture();
    input.config.tasks.unshift(row('orpheline', { processId: 'removed', pilot: 'Direction' }));
    const { report, processReport } = buildPilotReport(input);
    expect(report.groupBy).toBe('pilot');
    expect(processReport).toMatchObject({
      groupBy: 'process', pilot: 'Tous les pilotes', process: 'Tous les processus', year: 2026, asOf: input.cutoff,
      groups: [
        { key: 'quality', label: 'Qualité', tasks: [{ id: 'b', levelId: 'level1', pilots: ['Atelier', 'Équipages GOURY'] }] },
        { key: 'safety', label: 'Sécurité', tasks: [
          { id: 'a', pilots: ['Élodie MARTIN', 'Équipages GOURY'], progress: 87, dueOn: '2026-12-15' },
          { id: 'c', pilots: [], progress: null },
        ] },
        { key: 'removed', label: 'Processus à réaffecter', tasks: [{ id: 'orpheline', pilots: ['Direction'] }] },
      ],
    });
    expect(JSON.stringify(processReport)).not.toMatch(/Ancien nom|Catégorie vide|Suggestion inutilisée|Note interne|Autre personne/);
    input.organization.processes.reverse();
    expect(buildPilotReport(input).processReport.groups.map(({ key }) => key)).toEqual(['safety', 'quality', 'removed']);
  });

  it('conserve les niveaux et les pilotes en filtrant par processus ou co-pilote, même à intitulés de niveaux identiques', () => {
    const input = fixture();
    input.config.levels[0].label = input.config.levels[1].label = 'Essais';
    input.config.tasks.unshift(row('second', { pilot: 'Equipages GOURY', goals: ['level2'] }));
    const byProcess = buildPilotReport({ ...input, processId: 'safety' });
    expect(byProcess.processReport.groups).toMatchObject([{ key: 'safety', tasks: [
      { id: 'a', levelId: 'level1' }, { id: 'second', levelId: 'level2' }, { id: 'c', levelId: '' },
    ] }]);
    const byPilot = buildPilotReport({ ...input, pilotKey: 'vessel:8' });
    expect(byPilot.processReport.groups).toMatchObject([
      { key: 'quality', tasks: [{ id: 'b', levelId: 'level1' }] },
      { key: 'safety', tasks: [{ id: 'a', levelId: 'level1' }, { id: 'second', levelId: 'level2' }] },
    ]);
    expect(byPilot.report.groups).toMatchObject([{ key: 'vessel:8', tasks: [{ id: 'a' }, { id: 'b' }, { id: 'second' }] }]);
  });
});
