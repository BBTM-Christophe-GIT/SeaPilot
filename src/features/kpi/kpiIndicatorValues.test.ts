import { describe, expect, it } from 'vitest';
import { mapHrDocumentRows, mapPersonRows } from '../humanResources/peopleQueries';
import { KPI_INDICATOR_OPTIONS, KPI_PROCESS_LABELS } from './kpiIndicatorCatalog';
import { buildKpiIndicatorValues } from './kpiIndicatorValues';
import { BREVET_REPORT_CHOICES } from './qhseBrevetReport';
import { QHSE_REPORT_CATALOG } from './qhseReportCatalog';
import { buildQhseReportContent, type QhseReportSnapshot } from './qhseReportData';

const asOfDate = '2026-03-15';
function snapshot(): QhseReportSnapshot {
  return {
    scope: { year: 2026, years: [2025, 2026], cutoffDate: asOfDate, vesselId: null, vesselName: '' },
    actions: [], actionTypes: [], hseDashboard: null, reports: [], metrics: [], hseActions: [],
    exercises: [], portCalls: [], supplies: [], waste: [], incidents: [], certificates: [],
    visits: [], people: [], hrDocuments: [], procedures: { procedures: [], publications: [] }, warnings: [],
  };
}

function byId(input: QhseReportSnapshot) {
  return Object.fromEntries(buildKpiIndicatorValues(input).map((item) => [item.id, item]));
}

describe('Catalogue des indicateurs par processus', () => {
  it('propose des identifiants stables et uniques pour les critères, les 10 choix RH et chaque chapitre métier', () => {
    const ids = KPI_INDICATOR_OPTIONS.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => /^[a-zA-Z0-9._:-]{1,128}$/.test(id))).toBe(true);
    expect(new Set(KPI_INDICATOR_OPTIONS.map(({ processKey }) => processKey))).toEqual(new Set(Object.keys(KPI_PROCESS_LABELS)));
    expect(new Set(KPI_INDICATOR_OPTIONS.map(({ reportId }) => reportId))).toEqual(
      new Set(QHSE_REPORT_CATALOG.map(({ id }) => id).filter((id) => !['menu', 'kpi-processes'].includes(id))),
    );
    expect(KPI_INDICATOR_OPTIONS.filter(({ reportId }) => reportId === 'hr-brevets').map(({ id, label }) => ({ id, label })))
      .toEqual(BREVET_REPORT_CHOICES.map(({ id, label }) => ({ id: 'brevet.' + id, label })));
  });

  it('isole l’année principale, les affectations et la date d’arrêté pour les taux, DPR, déchets et escales', () => {
    const data = snapshot();
    data.scope.vesselIds = [1];
    data.scope.projectIds = [8];
    data.reports = ['2025-01-01', '2026-01-01', '2026-04-15', '2026-01-01', '2026-01-01'].map((reportDate, id) => ({
      id, reportDate, projectId: id === 4 ? 9 : 8, vesselId: id === 3 ? 2 : 1, projectLabel: 'A', vesselName: 'Navire',
    }));
    data.exposureRecords = data.reports.map(({ reportDate, vesselId, projectId }) => ({
      date: reportDate, personId: 2, population: 'offshore', hours: 2_000, vesselId, projectId,
    }));
    data.safetyEvents = [{ id: 1, date: '2026-01-01', classification: 'LWDC', lostDays: 2, vesselId: 1, projectId: 8, actionId: null }];
    data.exercises = data.reports.map(({ id }) => ({ dprId: id, type: 'Exercice' }));
    data.metrics = data.reports.map(({ id }) => ({ dprId: id, fuelConsumedLiters: 500, fuelOnBoardLiters: 0 }));
    data.supplies = [{ dprId: 1, waterM3: 0, waterReported: true, fuelM3: 0, oilLiters: 0 }];
    data.environmentParameters = [{ density: 1, emissionFactor: 1, directCombustionFactor: 3, xbeeReductionRate: .2, effectiveFrom: '2026-01-01', effectiveTo: '' }];
    data.waste = ['kg', 'L', 't'].map((unit) => ({ dprId: 1, type: 'Test', quantity: unit === 'L' ? 43 : 80, unit }));
    data.portCalls = [
      { id: 1, dprId: 1, portName: 'A', arrivalAt: '2026-01-01T04:30:00Z', departureAt: '2026-01-01T06:00:00Z', reasons: ['port-call-14h'] },
      { id: 2, dprId: 1, portName: 'B', arrivalAt: '', departureAt: '', reasons: ['weather-standby'] },
    ];
    const readings = byId(data);
    expect(readings['safety.tf'].value).toBe('500');
    expect(readings['safety.tg'].value).toBe('1');
    expect(readings['safety.far'].value).toBe('0');
    expect(readings['safety.exercises'].value).toBe('1');
    expect(readings['safety.tbt'].value).toBeNull();
    expect(readings['environment.fuel'].value).toBe('0,5 m³');
    expect(readings['environment.water'].value).toBe('0 m³');
    expect(readings['environment.solid'].value).toBe('80 kg');
    expect(readings['environment.liquid'].value).toBe('43 L');
    expect(readings['environment.emitted'].value).toBe('1,2 tCO₂e');
    expect(readings['environment.baseline'].value).toBe('1,5 tCO₂e');
    expect(readings['environment.avoided'].value).toBe('0,3 tCO₂e');
    expect(readings['operations.call14'].value).toBe('1,5 h');
    expect(readings['operations.incomplete'].value).toBe('1');
    expect(readings['operations.standby'].value).toBeNull();
  });

  it('ne remplace ni les sources manquantes ni les mois absents par un zéro ou un mois précédent', () => {
    const data = snapshot();
    data.radar = { scope: 'Navire', years: [{ year: 2026, asOf: asOfDate, axes: [
      { key: 'procedures', score: null, label: 'SMS', criteria: [{ id: 'reviews', label: 'SMS', values: [70, 50, null] }] },
      { key: 'purchases', score: 0, label: 'Achats', criteria: [{ id: 'workflow', label: 'Achats', values: [40, 10, 0] }] },
      { key: 'medicalLogbook', score: 100, label: 'Confidentiel', criteria: [{ id: 'private', label: 'Interdit', values: [80, 90, 100] }] },
    ] }] };
    const readings = byId(data);
    expect(readings['radar.procedures.reviews'].value).toBeNull();
    expect(readings['radar.purchases.workflow'].value).toBe('0 %');
    expect(readings['radar.medicalLogbook.private']).toBeUndefined();
    expect(readings['radar.maintenance.parts']).toBeUndefined();
    for (const id of ['safety.tf', 'safety.exercises', 'environment.emitted', 'operations.calls', 'governance.discrimination']) {
      expect(readings[id].value).toBeNull();
    }
  });

  it('réserve la carte RH au périmètre autorisé, même avec des données brutes chargées dans le module', () => {
    const data = snapshot();
    data.people = mapPersonRows([
      { id: 1, first_name: 'Confidentiel', hired_on: '2024-01-01', contract_type: 'CDI', function_label: 'Capitaine', birth_date: '1980-03-16', sex: 'H' },
      { id: 2, first_name: 'Interdit', hired_on: '2024-01-01', contract_type: 'CDI', function_label: 'Direction' },
    ] as Parameters<typeof mapPersonRows>[0]);
    data.hrDocuments = mapHrDocumentRows([
      { id: 1, person_id: 1, category_key: 'deck', status: 'renew_due', expires_on: '2026-03-30' },
      { id: 2, person_id: 2, category_key: 'deck', status: 'missing' },
    ] as Parameters<typeof mapHrDocumentRows>[0]);
    expect(buildKpiIndicatorValues(data).some((item) => item.processKey === 'humanResources')).toBe(false);
    data.brevet = { people: [data.people[0]] };
    expect(byId(data)['brevet.urgent'].value).toBeNull();
    expect(byId(data)['training.month'].value).toBeNull();
    data.brevet.hrDocuments = [data.hrDocuments[0]];
    const readings = byId(data);
    expect(readings['brevet.effectif'].value).toBe('1');
    expect(readings['brevet.ages'].detail).toContain('45–54 ans 1');
    expect(readings['brevet.evolution'].detail).toContain('Jan 1 · Fév 1 · Mars 1');
    expect(readings['brevet.urgent'].value).toBe('0');
    expect(readings['brevet.revalidation'].value).toBe('1');
    expect(readings['hr.headcount'].value).toBe('1');
    expect(readings['hr.averageAge'].value).toBe('45 ans');
    expect(readings['training.month'].value).toBe('1');
    expect(JSON.stringify(readings)).not.toMatch(/Interdit|Confidentiel|Direction/);
    const limited = buildKpiIndicatorValues(data, { brevetIds: ['urgent'] });
    expect(limited.filter(({ reportId }) => reportId === 'hr-brevets').map(({ id }) => id)).toEqual(['brevet.urgent']);
    data.warnings.push('Documents RH : source inaccessible.');
    expect(byId(data)['brevet.urgent'].value).toBeNull();
    expect(byId(data)['training.renewals'].value).toBeNull();
  });

  it('réconcilie la population du rapport Management et de RH / Brevets sans déduire le grade depuis un champ vide', () => {
    const data = snapshot();
    const people = mapPersonRows(['Direction', 'Capitaine', 'Stagiaire'].map((function_label, i) => ({
      id: i + 1, hired_on: '2025-01-01', function_label, grade_label: '',
    })) as Parameters<typeof mapPersonRows>[0]);
    data.brevet = { people, hrDocuments: [] };
    const readings = byId(data);
    expect(readings['hr.headcount'].detail).toBe('Sédentaires 1 · Navigants 1 · Stagiaires 1');
    expect(readings['brevet.effectif'].detail).toContain(readings['hr.headcount'].detail);
  });

  it('isole les résultats agrégés de la campagne sans exporter les réponses ni leurs auteurs', () => {
    const data = snapshot();
    const current = {
      reviewCount: 2, respondentCount: 1, discriminationCount: 0, canConfigure: true, comments: [],
      proposals: [{ key: 'a', year: 2026, text: 'Confidentiel', theme: 'social' as const, selected: true }],
      radar: [{ key: 'crew', label: 'Équipage', value: 3.5, responseCount: 1 }, { key: 'missions', label: 'Missions', value: 0, responseCount: 0 }],
    };
    data.socialGovernance = { ...current, years: [2025, 2026], reviewCount: 99 };
    expect(byId(data)['governance.reviews'].value).toBeNull();
    data.socialGovernance.byYear = { '2026': current };
    const readings = byId(data);
    expect(readings['governance.reviews'].value).toBe('2');
    expect(readings['governance.crew'].value).toBe('3,5 / 4');
    expect(readings['governance.missions'].value).toBeNull();
    expect(readings['governance.proposals'].value).toBe('1');
    expect(JSON.stringify(readings)).not.toContain('Confidentiel');
  });

  it('ne convertit pas une restriction sur les visites médicales en non-conformité dans les cartes ou le plan de formation', () => {
    const data = snapshot();
    data.people = mapPersonRows([{ id: 1, hired_on: '2021-03-01', function_label: 'Matelot' }] as Parameters<typeof mapPersonRows>[0]);
    data.hrDocuments = mapHrDocumentRows([
      { id: 1, person_id: 1, category_key: 'medical_visit', status: 'renew_due', expires_on: '2026-03-30' },
    ] as Parameters<typeof mapHrDocumentRows>[0]);
    data.brevet = { people: data.people, hrDocuments: data.hrDocuments, canReadMedical: false };
    const readings = byId(data);
    expect(readings['brevet.conformite']).toBeUndefined();
    expect(readings['training.medical']).toBeUndefined();
    expect(readings['brevet.revalidation'].value).toBe('0');
    expect(readings['brevet.revalidation'].detail).not.toContain('Visites médicales');
    const training = buildQhseReportContent(QHSE_REPORT_CATALOG.find(({ id }) => id === 'training-plan')!, data, { asOfDate });
    expect(training.metrics.map(({ label }) => label)).not.toContain('Visites médicales à échéance');
    expect(training.charts[0].series.map(({ label }) => label)).toEqual(['Formations / titres']);
  });
});
