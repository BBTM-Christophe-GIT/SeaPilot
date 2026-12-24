import { describe, expect, it } from 'vitest';
import type { QhsePolicyObjective, QhsePolicyProcess, QhsePolicySnapshot } from '../qhsePolicy/qhsePolicyModel';
import { KPI_INDICATOR_OPTIONS } from './kpiIndicatorCatalog';
import { defaultKpiOrganization } from './kpiOrganization';
import { kpiProcessScores } from './kpiProcessScores';
import { buildKpiProcessReport } from './kpiProcessReport';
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

describe('Synthèse annuelle des processus', () => {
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
  it('isole les résultats à fin décembre et ignore les suivis ultérieurs', () => {
    const data = policy();
    data.updates = ['2025-11-02', '2026-01-02', '2025-12-31'].map((occurredOn, i) => ({
      occurredOn, id: String(i), objectiveId: 'RH32', createdAt: occurredOn, actorName: 'Secret',
      ownerLabel: '', kind: 'progress', note: 'Privé', progress: [10, 87, 30][i],
    }));
    const report = buildKpiProcessReport({ ...scope, year: 2025, years: [2025] }, cutoff, data, radar, []);
    expect(report.asOf).toBe('2025-12-31');
    expect(report.processes[0].score).toBeNull();
    expect(report.processes[0].objectives[0].progress).toBe(30);
    expect(report.processes[0].objectives[0].indicatorValue).toBeNull();
    expect(report.processes[2].objectives).toEqual([]);
    expect(JSON.stringify(report)).not.toMatch(/Secret|Privé/);
  });
  it('garde le radar autorisé et les mesures disponibles si la politique ne peut pas être lue', () => {
    const report = buildKpiProcessReport({ ...scope, projectId: 5 }, cutoff, null, radar, indicators, ['Source indisponible']);
    expect(report.processes.map((item) => item.score)).toEqual([0, null, null, null, null, 80, null]);
    expect(report.warnings.join(' ')).toContain('tous projets confondus');
    expect(report.warnings).toContain('Source indisponible');
  });
});
