import { describe, expect, it } from 'vitest';
import { mapActionItemRows } from '../actionPlan/actionPlanQueries';
import { buildKpiOverview, buildKpiSafetyChart } from './kpiOverviewData';
import { buildQhseReportContent, type QhseReportSnapshot } from './qhseReportData';
import { QHSE_REPORT_CATALOG, type QhseReportId } from './qhseReportCatalog';
import { applyQhseChartOptions } from './qhseReportTrends';

const asOfDate = '2026-09-05';
function fixture(): QhseReportSnapshot {
  return {
    scope: { year: 2026, vesselId: null, vesselName: '' }, warnings: [], hseDashboard: null,
    actions: [], actionTypes: [], procedures: { procedures: [], publications: [] }, people: [], hrDocuments: [],
    certificates: [], visits: [], hseActions: [], exercises: [], incidents: [], supplies: [], portCalls: [], waste: [],
    reports: ['2026-06-30', '2026-07-01'].map((reportDate, id) => ({ id, reportDate, projectId: 5, projectLabel: 'A', vesselId: 1, vesselName: 'B' })),
    metrics: [1000, 2000].map((fuelConsumedLiters, dprId) => ({ dprId, fuelConsumedLiters, fuelOnBoardLiters: 0 })),
    environmentParameters: [
      { directCombustionFactor: 3, xbeeReductionRate: 0.2, effectiveFrom: '2026-07-01', effectiveTo: '', density: 1, emissionFactor: 1 },
      { directCombustionFactor: 2, xbeeReductionRate: 0, effectiveFrom: '2026-01-01', effectiveTo: '2026-06-30', density: 1, emissionFactor: 1 },
    ],
  };
}
const report = (data: QhseReportSnapshot, id: QhseReportId) =>
  buildQhseReportContent(QHSE_REPORT_CATALOG.find((item) => item.id === id)!, data, { asOfDate });

describe('Réconciliation des calculs KPI', () => {
  it('applique au litre le facteur et la réduction en vigueur à la date du DPR', () => {
    const data = fixture();
    const content = report(data, 'consumption');
    const chart = content.charts[2];
    expect(content.environmentalImpact?.baselineTonnes).toBeCloseTo(8);
    expect(content.environmentalImpact?.emittedTonnes).toBeCloseTo(6.8);
    expect(content.environmentalImpact?.avoidedTonnes).toBeCloseTo(1.2);
    expect(chart.series[1].values[chart.labels.indexOf('06-30')]).toBe(2);
    expect(chart.series[1].values[chart.labels.indexOf('07-01')]).toBeCloseTo(6.8);
    expect(report(data, 'environment').metrics[2].value).toBe('6,8 tCO₂e');
    data.environmentParameters!.pop();
    const partial = report(data, 'consumption');
    expect(partial.environmentalImpact).toBeUndefined();
    expect(partial.metrics[1].value).toBe('3 m³');
    expect(partial.charts[2].series.every((s) => s.values.every((v) => v === null))).toBe(true);
  });

  it('ne projette pas deux demi-mois de navires différents comme un mois complet', () => {
    const data = fixture();
    data.reports = Array.from({ length: 92 }, (_, id) => {
      const reportDate = new Date(Date.UTC(2026, 5, 1 + id)).toISOString().slice(0, 10);
      return { ...data.reports[0], id, reportDate, vesselId: id % 2 + 1 };
    });
    data.metrics = data.reports.map(({ id }) => ({ ...data.metrics[0], dprId: id }));
    const flags = { water: true, fuel: true, emissions: true, xbee: true };
    const content = buildQhseReportContent(QHSE_REPORT_CATALOG.find((item) => item.id === 'consumption')!, data, { asOfDate, forecast: flags, trend: flags });
    expect(content.metrics[1].value).toBe('92 m³');
    expect(content.charts.every((c) => c.series.every((s) => !s.trend && !s.forecast))).toBe(true);
  });

  it('ne publie pas de taux agrégé avec une année sans dénominateur positif', () => {
    const data = fixture();
    data.scope.years = [2025, 2026];
    data.exposureRecords = ['2025-01-01', '2026-01-01', '2026-02-01'].map((date, index) => ({
      date, hours: index === 1 ? 1000 : 0, population: 'offshore', personId: 1, vesselId: 1,
    }));
    data.safetyEvents = [{ id: 1, date: '2025-01-01', classification: 'LWDC', lostDays: 2, vesselId: 1, projectId: null, actionId: null }];
    expect(buildKpiOverview(data, { asOfDate }).tf).toBeNull();
    expect(buildKpiSafetyChart(data, 'tg', { asOfDate }).series[1].values.slice(0, 2)).toEqual([0, null]);
  });

  it('reconnaît les libellés historiques du plan d’action et la date de clôture', () => {
    const data = fixture();
    data.actions = mapActionItemRows(['Écart Soldé', 'Écart Non Soldé', 'closed'].map((status, id) => ({
      id, status, opened_on: '2026-01-01', due_on: '2026-02-01', closed_on: id === 2 ? '2026-10-12' : null,
    })) as never);
    expect(buildKpiOverview(data, { asOfDate }).overdue).toBe(2);
    expect(report(data, 'social-safety-vessel').metrics[3].value).toBe('2');
  });

  it('limite les objectifs au contrat et affecte les heures au mois local de l’accostage', () => {
    const data = fixture();
    data.contractTargets = [{ projectId: 5, vesselId: 1, year: 2026, validUntil: '2026-06-30', maintenanceDaysLimit: 5, portCall24hLimit: 8 }];
    data.portCalls = ['2026-06-28', '2026-06-30'].map((date, id) => ({
      id, dprId: id, portName: 'A', arrivalAt: date + 'T23:00:00Z', departureAt: date + 'T23:30:00Z', reasons: ['port-call-24h'],
    }));
    const content = report(data, 'port-call-tracking-v2');
    expect(content.metrics[1].value).toBe('1 h');
    expect(content.charts[0].series[0].values.slice(5, 7)).toEqual([0.5, 0.5]);
    expect(content.tables[0].rows[0][3]).toBe('1');
  });

  it('calcule les effectifs par contrat historique et l’ancienneté en années révolues', () => {
    const data = fixture();
    data.people = [{ id: 1, hiredOn: '2027-01-01', gradeLabel: '', sex: 'F', functionLabel: 'A', birthDate: '2000-09-06',
      employmentPeriods: [{ hiredOn: '2025-12-01', departedOn: '2026-09-06', contractType: 'CDD' }, { hiredOn: '2027-01-01', departedOn: '', contractType: 'CDI' }] }] as never;
    expect(report(data, 'hr-age-pyramid').metrics[2].value).toBe('25 ans');
    const content = report(data, 'hr-management');
    expect(content.metrics[0].value).toBe('1');
    expect(content.tables[0].rows[0].slice(-2)).toEqual(['CDD', '0 an(s)']);
  });

  it('ne déduit aucune absence de signalement d’une source inaccessible', () => {
    const content = report(fixture(), 'social-governance');
    expect(content.metrics[3].value).toBe('—');
    expect(content.notes.some((n) => n.text.includes('Aucun signalement'))).toBe(false);
  });

  it('exclut les mois sans mesure de la tendance et la prévision sans mois futur', () => {
    const chart = applyQhseChartOptions({
      id: 'events', title: 'Événements', kind: 'bar', forecastAllowed: true,
      periods: ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12'], labels: ['A', 'S', 'O', 'N', 'D'],
      eligibleIndices: [0, 1, 2, 3], series: [{ label: 'Nombre', values: [null, 1, 2, 3, 4], color: [0, 0, 0] }],
    }, { asOfDate: '2026-12-01', charts: { events: { forecast: true, trend: true } } });
    expect(chart.series).toHaveLength(2);
    expect(chart.series[1].values).toEqual([null, 1, 2, 3, null]);
  });
});
