import { describe, expect, it } from 'vitest';
import type { QhsePolicyObjective, QhsePolicyProcess, QhsePolicySnapshot } from '../qhsePolicy/qhsePolicyModel';
import { KPI_INDICATOR_OPTIONS } from './kpiIndicatorCatalog';
import { defaultKpiMaturity, type KpiMaturityTask } from './kpiMaturity';
import { defaultKpiOrganization } from './kpiOrganization';
import { kpiProcessScores } from './kpiProcessScores';
import { buildKpiProcessReport, filterProcessTasks, kpiObjectiveIndicatorLines, kpiObjectiveLevelGroups } from './kpiProcessReport';
import type { RadarReport } from './qhseRadarReport';

const cutoff = '2026-03-10';
const scope = { year: 2026, years: [2025, 2026], vesselId: null, vesselName: '' };
const axis = (name: string, position: number, archived = false): QhsePolicyProcess =>
  ({ id: name, name, position, archived, description: '', revision: 1, updatedAt: '' });
function objective(processId: string, progress: number, indicatorId: string | null, archived = false): QhsePolicyObjective {
  return {
    id: processId + progress, title: 'Objectif ' + progress, processId, progress, indicatorId, archived, revision: 1,
    description: '', createdAt: '', updatedAt: '', ownerKind: null, ownerLabel: 'Confidentiel', ownerPersonId: null,
    ownerVesselId: null, dueOn: null,
  };
}
function policy(): QhsePolicySnapshot {
  return {
    settings: null, canEdit: false, updates: [], attachments: [],
    processes: [axis('Cap 2030', 2), axis('RH', 0), axis('Sécurité', 1), axis('Ancien', 3, true)],
    objectives: [
      objective('Cap 2030', 0, 'brevet.urgent'), objective('Cap 2030', 51, null), objective('Cap 2030', 100, null, true),
      objective('RH', 32, 'brevet.urgent'), objective('Ancien', 100, null),
    ],
  };
}
const radar: RadarReport = { scope: 'Flotte', years: [{ year: 2026, asOf: cutoff, axes: [
  { key: 'humanResources', label: 'Ressources humaines', score: 0, criteria: [{ id: 'certificates', label: 'Brevets', values: [0, 0, 0] }] },
  { key: 'fleet', label: 'Certificats', score: 80, criteria: [{ id: 'documents', label: 'Documents', values: [80, 80, 80] }] },
  { key: 'medicalLogbook', label: 'Secret', score: 99, criteria: [] },
] }] };
const indicators = KPI_INDICATOR_OPTIONS.map((item) => ({ ...item, value: '3', detail: 'Détail',
  numericValue: item.id === 'radar.humanResources.certificates' ? 0 : item.id === 'radar.fleet.documents' ? 80 : null }));
const task: KpiMaturityTask = {
  id: 'formation', processId: 'safety', category: 'Équipages', section: 'Prévention', task: 'Former les équipages',
  pilot: 'Pilote privé', goals: ['level1', 'level3'], done: ['level1', 'level2'],
};

describe('Synthèse annuelle des processus', () => {
  it('masque uniquement les tâches à 100 % sans affecter les scores, la maturité ou les objectifs indépendants', () => {
    const data = policy();
    data.objectives = [
      objective('Sécurité', 100, null), objective('Sécurité', 99.99, null), objective('RH', 100, null),
    ];
    const config = defaultKpiMaturity();
    config.tasks = [
      { ...task, objectiveId: data.objectives[0].id, done: [] },
      { ...task, id: 'presque', objectiveId: data.objectives[1].id, done: task.goals },
      { ...task, id: 'validee', done: task.goals },
      { ...task, id: 'sans-cible', goals: [], done: [] },
    ];
    const report = buildKpiProcessReport(scope, cutoff, data, radar, indicators, [], undefined, config);
    const before = structuredClone(report);
    expect(filterProcessTasks(report, false)).toBe(report);
    const filtered = filterProcessTasks(report, true);
    const safety = filtered.processes.find(({ id }) => id === 'safety')!;
    const original = before.processes.find(({ id }) => id === 'safety')!;
    expect(safety).toEqual({ ...original, hiddenTaskCount: 2, objectives: [original.objectives[1], original.objectives[3]] });
    expect(safety.objectives.map(({ taskId }) => taskId)).toEqual(['presque', 'sans-cible']);
    expect(filtered.processes.filter(({ id }) => id !== 'safety')).toEqual(before.processes.filter(({ id }) => id !== 'safety'));
    expect(filtered.processes.flatMap(({ objectives }) => objectives)).toContainEqual(expect.objectContaining({ id: 'RH100' }));
    const pilots = filterProcessTasks(report, true, new Set(['presque', 'validee']));
    expect(pilots.processes.flatMap(({ objectives }) => objectives)).toEqual([original.objectives[1]]);
    expect(pilots.processes.find(({ id }) => id === 'safety')).toMatchObject({
      pilotFiltered: true, hiddenTaskCount: 3, score: original.score, maturity: original.maturity,
    });
    expect(report).toEqual(before);
  });

  it('conserve les axes actifs dans l’ordre de l’accueil et répartit chaque indicateur une seule fois', () => {
    const report = buildKpiProcessReport(scope, cutoff, policy(), radar, indicators);
    const { processes } = report;
    expect(processes.map(({ label }) => label)).toEqual(['Ressources humaines', 'Qualité', 'Sécurité', 'Environnement', 'Santé', 'Maintenance', 'Opérations']);
    expect(processes.flatMap((item) => item.indicators.map(({ id }) => id)).sort()).toEqual(indicators.map(({ id }) => id).sort());
    expect(processes[0]).toMatchObject({ score: 0 });
    expect(processes[1].score).toBeNull();
    expect(processes[2].score).toBeNull();
    expect(processes[0].objectives[0]).toMatchObject({ progress: 0, indicatorLabel: 'Urgent', indicatorValue: '3' });
    expect(processes[5].score).toBe(80);
    expect(processes.map(({ label }) => label)).not.toContain('Ancien');
    expect(JSON.stringify(report)).not.toMatch(/Secret|Confidentiel|Objectif 100/);
  });
  it('applique au radar et aux cartes les mêmes transferts, y compris les scores à zéro et les critères répartis', () => {
    const data = policy();
    const config = defaultKpiOrganization();
    config.processes.unshift({ id: 'custom', label: 'Prévention' });
    config.objectiveProcesses['RH32'] = 'custom';
    config.objectiveProcesses['Cap 20300'] = 'custom';
    config.categories.find((row) => row.id === 'fleet')!.processId = 'operations';
    const report = buildKpiProcessReport(scope, cutoff, data, radar, indicators, [], config);
    const scores = kpiProcessScores(config, indicators);
    expect(report.processes.map(({ id, score }) => ({ id, score }))).toEqual(scores.map(({ id, score }) => ({ id, score })));
    expect(scores.map(({ score }) => score)).toEqual([null, 0, null, null, null, null, null, 80]);
    const split = kpiProcessScores(config, [
      { id: 'radar.humanResources.medical', numericValue: 0 }, { id: 'radar.humanResources.certificates', numericValue: 86 },
      { id: 'radar.humanResources.planning', numericValue: 78 },
    ]);
    expect(split.find(({ id }) => id === 'health')?.score).toBe(0);
    expect(split.find(({ id }) => id === 'humanResources')?.score).toBe(82);
  });
  it('présente les tâches de la campagne comme objectifs, sans compter les cases non ciblées ni les catégories vides', () => {
    const config = defaultKpiMaturity();
    config.tasks = [task,
      { ...task, id: 'sans-cible', task: 'Préparer un exercice', goals: [] },
      { ...task, id: 'categorie', task: '  ', goals: [], done: [] },
    ];
    const report = buildKpiProcessReport(scope, cutoff, policy(), radar, indicators, [], undefined, config);
    const safety = report.processes.find(({ id }) => id === 'safety')!;
    expect(safety.objectives).toEqual([
      { id: 'maturity:formation', taskId: task.id, title: task.task, progress: 50, indicatorId: null, indicatorLabel: null, indicatorValue: null,
        level: { id: 'level1', index: 0, label: 'Niveau 1' } },
      { id: 'maturity:sans-cible', taskId: 'sans-cible', title: 'Préparer un exercice', progress: 0, indicatorId: null, indicatorLabel: null, indicatorValue: null,
        level: { id: '', index: -1, label: 'Sans niveau' } },
    ]);
    expect(safety.maturity).toMatchObject({ level: 1, total: 2, done: 1 });
    expect(JSON.stringify(report)).not.toContain(task.pilot);
  });
  it('respecte le premier niveau configuré, puis la position dans la matrice, même si les objectifs arrivent dans un autre ordre', () => {
    const config = defaultKpiMaturity();
    config.levels = [config.levels[2], config.levels[0], config.levels[1]];
    config.levels[0].label = 'Préparation';
    const organization = defaultKpiOrganization();
    organization.objectiveProcesses['Cap 203051'] = 'safety';
    config.tasks = [
      { ...task, id: 'hors-niveau', goals: [] },
      { ...task, id: 'audit', goals: ['level1'], objectiveId: 'Cap 20300' },
      { ...task, id: 'exercice', goals: ['level3'] },
      { ...task, id: 'formation', goals: ['level1', 'level3'], objectiveId: 'RH32' },
      { ...task, id: 'autre-processus', processId: 'maintenance' },
    ];
    const report = buildKpiProcessReport(scope, cutoff, policy(), radar, indicators, [], organization, config);
    const safety = report.processes.find(({ id }) => id === 'safety')!;
    expect(safety.objectives.map(({ id }) => id)).toEqual([
      'maturity:exercice', 'RH32', 'Cap 20300', 'maturity:hors-niveau', 'Cap 203051',
    ]);
    expect(kpiObjectiveLevelGroups(safety.objectives).map(({ label, objectives }) => [label, objectives.length]))
      .toEqual([['Préparation', 2], ['Niveau 1', 1], ['Sans niveau', 1], ['Autres objectifs', 1]]);
    expect(report.processes.find(({ id }) => id === 'maintenance')!.objectives[0].level?.label).toBe('Préparation');
  });
  it('rattache une seule fois l’objectif lié au processus de la tâche en conservant le suivi et les objectifs indépendants', () => {
    const data = policy();
    const uuid = 'ac721645-fef2-4ed8-bdcb-32eff22cdb62';
    data.objectives[3].id = uuid;
    const organization = defaultKpiOrganization();
    organization.objectiveProcesses[uuid] = 'maintenance';
    const original = buildKpiProcessReport(scope, cutoff, data, radar, indicators, [], organization);
    const config = defaultKpiMaturity();
    config.tasks = [
      { ...task, objectiveId: uuid.toUpperCase() },
      { ...task, id: 'archive', objectiveId: data.objectives[2].id },
      { ...task, id: 'axe-archive', objectiveId: data.objectives[4].id },
    ];
    const report = buildKpiProcessReport(scope, cutoff, data, radar, indicators, [], organization, config);
    const safety = report.processes.find(({ id }) => id === 'safety')!;
    expect(safety.objectives).toEqual([{
      id: uuid, taskId: task.id, title: 'Objectif 32', progress: 32, indicatorId: 'brevet.urgent', indicatorLabel: 'Urgent', indicatorValue: '3',
      level: { id: 'level1', index: 0, label: 'Niveau 1' },
    }]);
    expect(report.processes.filter((process) => process !== safety).flatMap((process) => process.objectives))
      .toEqual(original.processes.flatMap((process) => process.objectives).filter(({ id }) => id !== uuid));
    expect(JSON.stringify(report)).not.toMatch(/Confidentiel|Pilote privé|Objectif 100/);
  });
  it('conserve les indicateurs liés dans l’ordre sans doubler une tâche, sa maturité ou les scores', () => {
    const data = policy();
    const config = { ...defaultKpiMaturity(), tasks: [{ ...task, objectiveId: 'RH32' }] };
    const readings = indicators.filter(({ id }) => id !== 'brevet.revalidation');
    const build = () => buildKpiProcessReport(scope, cutoff, data, radar, readings, [], undefined, config).processes;
    const original = build();
    data.objectives[3].indicatorIds = ['brevet.urgent', 'radar.fleet.documents', 'brevet.urgent', 'brevet.revalidation', 'retired'];
    const processes = build();
    const safety = processes.find(({ id }) => id === 'safety')!;
    expect(safety.objectives).toHaveLength(1);
    expect(safety.objectives[0]).toMatchObject({ taskId: task.id, progress: 32, indicatorId: 'brevet.urgent' });
    expect(kpiObjectiveIndicatorLines(safety.objectives[0]).map(({ text }) => text)).toEqual([
      'Urgent · 3', 'Validité et anticipation · 3', 'À revalider · —', 'Indicateur hors catalogue · —',
    ]);
    expect(processes.map(({ score, maturity, indicators }) => ({ score, maturity, indicators })))
      .toEqual(original.map(({ score, maturity, indicators }) => ({ score, maturity, indicators })));
    data.objectives[3].indicatorIds = [];
    expect(kpiObjectiveIndicatorLines(build().find(({ id }) => id === 'safety')!.objectives[0])).toEqual([]);
  });
  it('isole les résultats à fin décembre et ignore les suivis ultérieurs', () => {
    const data = policy();
    data.updates = ['2025-11-02', '2026-01-02', '2025-12-31'].map((occurredOn, i) => ({
      occurredOn, id: String(i), objectiveId: 'RH32', createdAt: occurredOn, actorName: 'Secret',
      ownerLabel: '', kind: 'progress', note: 'Privé', progress: [10, 87, 30][i],
    }));
    const config = defaultKpiMaturity();
    config.tasks = [{ ...task, objectiveId: 'RH32' }, { ...task, id: 'sans-historique', objectiveId: 'Cap 203051' }];
    const report = buildKpiProcessReport({ ...scope, year: 2025, years: [2025] }, cutoff, data, radar, [], [], undefined, config);
    expect(report.asOf).toBe('2025-12-31');
    expect(report.processes[0].score).toBeNull();
    expect(report.processes[0].objectives).toEqual([]);
    expect(report.processes[2].objectives).toMatchObject([{ id: 'RH32', taskId: task.id, progress: 30, indicatorValue: null }]);
    expect(JSON.stringify(report)).not.toMatch(/Secret|Privé/);
  });
  it('garde le radar autorisé et les mesures disponibles si la politique ne peut pas être lue', () => {
    const config = { ...defaultKpiMaturity(), tasks: [task] };
    const report = buildKpiProcessReport({ ...scope, projectId: 5 }, cutoff, null, radar, indicators, ['Source indisponible'], undefined, config);
    expect(report.processes.flatMap((process) => process.objectives)).toEqual([]);
    expect(report.processes[2].maturity).toMatchObject({ level: 1, total: 2, done: 1 });
    expect(JSON.stringify(report)).not.toContain(task.task);
    expect(report.processes.map((item) => item.score)).toEqual([0, null, null, null, null, 80, null]);
    expect(report.warnings.join(' ')).toContain('tous projets confondus');
    expect(report.warnings).toContain('Source indisponible');
  });
});
