import { describe, expect, it } from 'vitest';
import { mapHrDocumentRows, mapPersonRows } from '../humanResources/peopleQueries';
import { KPI_INDICATOR_OPTIONS } from './kpiIndicatorCatalog';
import { buildKpiIndicatorHistory } from './kpiIndicatorHistory';
import { buildKpiIndicatorValues } from './kpiIndicatorValues';
import type { QhseReportSnapshot } from './qhseReportData';

const asOfDate = '2026-03-15';
const blanks = Array<number | null>(12).fill(null);
function snapshot(): QhseReportSnapshot {
  return {
    scope: { year: 2026, years: [2025, 2026], cutoffDate: asOfDate, vesselId: null, vesselName: '' },
    actions: [], actionTypes: [], hseDashboard: null, reports: [], metrics: [], hseActions: [],
    exercises: [], portCalls: [], supplies: [], waste: [], incidents: [], certificates: [],
    visits: [], people: [], hrDocuments: [], procedures: { procedures: [], publications: [] }, warnings: [],
  };
}
const exposure = (date: string, hours = 100, personId = 1, vesselId = 1, projectId = 1) =>
  ({ date, hours, personId, vesselId, projectId, population: 'offshore' });
const event = (date: string, classification: string) =>
  ({ id: 1, date, classification, lostDays: 2, vesselId: 1, projectId: 1, actionId: null });

describe('Séries mensuelles des indicateurs de processus', () => {
  it('couvre le catalogue complet et laisse vides les mois futurs ou sans observation', () => {
    const data = snapshot();
    const history = buildKpiIndicatorHistory(data);
    expect(Object.keys(history)).toHaveLength(93);
    expect(Object.keys(history)).toEqual(KPI_INDICATOR_OPTIONS.map(({ id }) => id));
    for (const series of Object.values(history)) {
      expect(series).toHaveLength(12);
      expect(series.slice(3)).toEqual(blanks.slice(3));
    }
    expect(history['safety.open'].slice(0, 3)).toEqual([null, null, 0]);
    expect(history['safety.overdue'].slice(0, 3)).toEqual([null, null, 0]);
    expect(history['safety.tf']).toEqual(blanks);
    expect(history['environment.fuel']).toEqual(blanks);
    expect(history['operations.calls']).toEqual(blanks);
    expect(history['brevet.effectif']).toEqual(blanks);
    data.scope.year = 2027;
    for (const series of Object.values(buildKpiIndicatorHistory(data))) expect(series).toEqual(blanks);
  });

  it('ventile les DPR du navire et projet selon les dates et garde les unités natives', () => {
    const data = snapshot();
    data.scope.vesselId = 1;
    data.scope.projectId = 1;
    data.reports = ['2025-01-02', '2026-01-02', '2026-02-02', '2026-02-04', '2026-03-01', '2026-03-16'].map((reportDate, id) => ({
      id, reportDate, projectId: id === 2 ? 2 : 1, vesselId: id === 3 ? 2 : 1, projectLabel: 'A', vesselName: 'Navire',
    }));
    data.metrics = data.reports.map(({ id }) => ({ dprId: id, fuelConsumedLiters: id === 4 ? 0 : 25, fuelOnBoardLiters: 0 }));
    data.exercises = data.reports.map(({ id }) => ({ dprId: id, type: 'Exercice' }));
    data.supplies = [{ dprId: 4, waterM3: 0, waterReported: false, fuelM3: 0, oilLiters: 0 }];
    data.waste = [{ dprId: 1, unit: 'kg', type: 'A', quantity: 50 }, { dprId: 4, unit: 'L', type: 'B', quantity: 20 }];
    data.environmentParameters = [{ density: 1, emissionFactor: 1, directCombustionFactor: 3, xbeeReductionRate: .2, effectiveFrom: '2026-01-01', effectiveTo: '' }];
    data.portCalls = [
      { id: 1, dprId: 1, portName: 'A', arrivalAt: '2026-01-01T04:30:00Z', departureAt: '2026-01-01T06:00:00Z', reasons: ['port-call-14h'] },
      { id: 2, dprId: 4, portName: 'B', arrivalAt: '', departureAt: '', reasons: ['weather-standby'] },
    ];
    const result = buildKpiIndicatorHistory(data);
    expect(result['safety.exercises'].slice(0, 3)).toEqual([1, null, 1]);
    expect(result['safety.tbt']).toEqual(blanks);
    expect(result['environment.water']).toEqual(blanks);
    expect(result['environment.fuel'].slice(0, 3)).toEqual([.025, null, 0]);
    expect(result['environment.emitted'][0]).toBeCloseTo(.06);
    expect(result['environment.solid'].slice(0, 3)).toEqual([50, null, null]);
    expect(result['environment.liquid'].slice(0, 3)).toEqual([null, null, 20]);
    expect(result['operations.calls'].slice(0, 3)).toEqual([1, null, 1]);
    expect(result['operations.incomplete'].slice(0, 3)).toEqual([0, null, 1]);
    expect(result['operations.duration'].slice(0, 3)).toEqual([1.5, null, null]);
    expect(result['operations.call14'].slice(0, 3)).toEqual([1.5, null, null]);
    expect(result['operations.standby']).toEqual(blanks);
  });

  it('calcule les taux HSE cumulés avec les heures documentées et les événements du mois sans combler les trous', () => {
    const data = snapshot();
    data.scope.vesselIds = [1];
    data.scope.projectIds = [1];
    data.exposureRecords = [exposure('2026-01-01', 2_000), exposure('2026-02-01', 10_000, 1, 2),
      exposure('2026-02-02', 10_000, 1, 1, 2), exposure('2026-03-03', 3_000), exposure('2026-03-20'), exposure('2025-01-01')];
    data.safetyEvents = [event('2026-01-01', 'LWDC'), event('2026-03-03', 'MTC'), event('2026-03-21', 'FAT')];
    const result = buildKpiIndicatorHistory(data);
    expect(result['safety.hours'].slice(0, 3)).toEqual([2_000, null, 3_000]);
    expect(result['safety.personDays'].slice(0, 3)).toEqual([1, null, 1]);
    expect(result['safety.lti'].slice(0, 3)).toEqual([1, null, 0]);
    expect(result['safety.lostDays'].slice(0, 3)).toEqual([2, null, 0]);
    expect(result['safety.mtc'].slice(0, 3)).toEqual([0, null, 1]);
    expect(result['safety.tf'].slice(0, 3)).toEqual([500, null, 200]);
    expect(result['safety.tg'].slice(0, 3)).toEqual([1, null, .4]);
    expect(result['safety.trir'].slice(0, 3)).toEqual([500, null, 400]);
    data.warnings.push('Événements HSE indisponibles');
    expect(buildKpiIndicatorHistory(data)['safety.lostDays']).toEqual(blanks);
  });

  it('conserve les références annuelles officielles à la clôture et ne transporte aucun stock actuel vers le passé', () => {
    const data = snapshot();
    data.scope.year = 2025;
    data.annualReferences = [{ year: 2025, vesselId: null, workedHours: 20_000, personDays: 2_000, sourceLabel: 'Bilan' }];
    data.safetyEvents = [event('2025-02-01', 'LWDC')];
    data.exposureRecords = [exposure('2025-02-01')];
    const result = buildKpiIndicatorHistory(data);
    expect(result['safety.hours']).toEqual([...blanks.slice(1), 20_000]);
    expect(result['safety.tf']).toEqual([...blanks.slice(1), 50]);
    expect(result['safety.lti'][1]).toBe(1);
    expect(result['safety.open']).toEqual(blanks);
    expect(buildKpiIndicatorValues(data).find(({ id }) => id === 'safety.open')?.numericValue).toBeNull();
  });

  it('lit le radar mensuel de la bonne année, sans publier un critère médical interdit', () => {
    const data = snapshot();
    data.brevet = { people: [], canReadMedical: false };
    data.radar = { scope: 'Navire', years: [2025, 2026].map((year) => ({
      year, asOf: year === 2025 ? '2025-12-31' : asOfDate, axes: [
        { key: 'procedures', label: 'SMS', score: 0, criteria: [{ id: 'reviews', label: 'SMS', values: [year === 2026 ? 61 : 74, null, 0, 99] }] },
        { key: 'humanResources', label: 'RH', score: 90, criteria: [{ id: 'medical', label: 'Santé', values: [90, 90, 90] }] },
      ],
    })) };
    const result = buildKpiIndicatorHistory(data);
    expect(result['radar.procedures.reviews'].slice(0, 4)).toEqual([61, null, 0, null]);
    expect(result['radar.humanResources.medical']).toEqual(blanks);
    expect(buildKpiIndicatorHistory(data, { asOfDate: '2026-03-01' })['radar.procedures.reviews'].slice(0, 4)).toEqual([61, null, null, null]);
  });

  it('reconstitue les contrats de la population autorisée et limite le statut documentaire au mois observé', () => {
    const data = snapshot();
    data.scope.vesselIds = [1];
    data.people = mapPersonRows([1, 2, 3].map((id) => ({
      id, hired_on: id === 2 ? '2026-02-14' : '2024-01-01', departed_on: id === 1 ? '2026-03-01' : '',
      contract_type: 'CDI', function_label: 'Matelot', birth_date: '1980-02-16', sex: 'H',
    })) as Parameters<typeof mapPersonRows>[0]);
    data.hrDocuments = mapHrDocumentRows([
      { id: 1, person_id: 2, category_key: 'deck', status: 'renew_due', expires_on: '2026-03-30' },
      { id: 2, person_id: 2, category_key: 'medical_visit', status: 'renew_due', expires_on: '2026-03-30' },
    ] as Parameters<typeof mapHrDocumentRows>[0]);
    data.exposureRecords = [exposure('2026-01-01'), exposure('2026-02-20', 100, 2), exposure('2026-02-20', 100, 3, 2)];
    expect(buildKpiIndicatorHistory(data)['hr.headcount']).toEqual(blanks);
    data.brevet = { people: data.people, hrDocuments: data.hrDocuments, canReadMedical: false };
    const result = buildKpiIndicatorHistory(data);
    expect(result['hr.headcount'].slice(0, 3)).toEqual([1, 2, 1]);
    expect(result['brevet.evolution'].slice(0, 3)).toEqual([1, 2, 1]);
    expect(result['hr.hires'].slice(0, 3)).toEqual([0, 1, 0]);
    expect(result['hr.departures'].slice(0, 3)).toEqual([0, 0, 1]);
    expect(result['hr.averageAge'].slice(0, 3)).toEqual([45, 46, 46]);
    expect(result['brevet.turnover'][2]).toBeGreaterThan(0);
    expect(result['brevet.revalidation'].slice(0, 3)).toEqual([null, null, 1]);
    expect(result['training.renewals'].slice(0, 4)).toEqual([0, 0, 1, null]);
    expect(result['brevet.conformite']).toEqual(blanks);
    expect(result['training.medical']).toEqual(blanks);
    expect(buildKpiIndicatorHistory(data, { brevetIds: ['urgent'] })['brevet.evolution']).toEqual(blanks);
  });

  it('conserve les résultats de la campagne entreprise sur un seul point même avec un navire sélectionné', () => {
    const data = snapshot();
    data.scope.vesselId = 1;
    data.socialGovernance = { years: [2026], reviewCount: 3, respondentCount: 3, discriminationCount: 0,
      canConfigure: false, comments: [], proposals: [], radar: [{ key: 'crew', label: 'Équipage', value: 3.25, responseCount: 3 }] };
    const result = buildKpiIndicatorHistory(data);
    expect(result['governance.crew'].slice(0, 4)).toEqual([null, null, 3.25, null]);
    expect(result['governance.discrimination'].slice(0, 4)).toEqual([null, null, 0, null]);
  });
});
