import { afterEach, describe, expect, it, vi } from 'vitest';
import { decodePDFRawStream, PDFDocument, PDFRawStream } from 'pdf-lib';
import { historicalSources } from '../home/processPerformanceHistory';
import { radarDates, radarRates, radarYear } from './qhseRadarReport';
import { composeQhseReport, prepareQhseReport } from './qhseReportAssembly';
import { QHSE_REPORT_CATALOG } from './qhseReportCatalog';
import type { QhseReportSnapshot } from './qhseReportData';

function snapshot(): QhseReportSnapshot {
  return { scope: { year: 2024, vesselId: null, vesselName: '' }, actions: [], actionTypes: [], hseDashboard: null, reports: [], metrics: [], hseActions: [], exercises: [], portCalls: [], supplies: [], waste: [], incidents: [], certificates: [], visits: [], people: [], hrDocuments: [], safetyEvents: [], exposureRecords: [], procedures: { procedures: [], publications: [] }, warnings: [] };
}

const safety = (score: number | null) => ({
  key: 'emergencyExercises' as const, label: 'Sécurité', score,
  criteria: [{ id: 'lsa', label: 'Registre LSA', score }],
});

describe('Chapitres du radar', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('arrête chaque mois au dernier jour connu, y compris les années bissextiles', () => {
    expect(radarDates(2024, '2024-03-05')).toEqual(['2024-01-31', '2024-02-29', '2024-03-05']);
    expect(radarDates(2025, '2024-03-05')).toEqual([]);
    expect(radarDates(2023, '2024-03-05')).toHaveLength(12);
  });

  it('distingue un score nul, un mois inconnu et un axe non exportable', () => {
    const year = radarYear(2024, '2024-04-15', [
      [safety(0), { ...safety(100), key: 'medicalLogbook' }], [], [safety(null)], [safety(51)],
    ]);
    expect(year.axes).toHaveLength(1);
    expect(year.axes[0].score).toBe(51);
    expect(year.axes[0].criteria[0].values).toEqual([0, null, null, 51, ...Array(8).fill(null)]);
    expect(radarYear(2024, '2024-02-01', [[safety(50)], []]).axes[0].score).toBeNull();
  });

  it('calcule les taux cumulés sur les heures disponibles et réserve une référence annuelle à décembre', () => {
    const data = snapshot();
    data.safetyEvents = [{ id: 1, actionId: 10, date: '2024-02-15', classification: 'LWDC', lostDays: 6, vesselId: 1, projectId: null }];
    data.exposureRecords = ['2024-01-01', '2024-02-01'].map((date) => ({
      date, hours: 1000, population: 'offshore', personId: 1, vesselId: 1,
    }));
    const end = '2024-12-31';
    const rates = radarRates(data, end);
    expect(rates('2024-01-31')).toEqual({ tf: 0, tg: 0 });
    expect(rates('2024-02-29')).toEqual({ tf: 500, tg: 3 });
    expect(rates('2024-03-31')).toEqual({ tf: null, tg: null });
    data.annualReferences = [{ year: 2024, vesselId: null, workedHours: 10000, personDays: 500, sourceLabel: 'Historique' }];
    const annual = radarRates(data, end);
    expect(annual('2024-02-29')).toEqual({ tf: null, tg: null });
    expect(annual(end)).toEqual({ tf: 100, tg: 0.6 });
  });

  it('ne crédite pas une réception ou une résolution qui a lieu le mois suivant à Paris', () => {
    const purchase = { id: 1, title: 'Ravitaillement', request_number: null, requested_on: '2024-01-03',
      ordered_on: '2024-01-10', received_on: '2024-01-31T23:10:00Z', status: 'Reçu', approval_status: null,
      expected_delivery_on: null, urgent: false, vessel_name: null, owner_name: null };
    const finding = { id: '1', audit_id: 'a', description: 'Suivi', due_on: '2024-02-14',
      created_at: '2024-01-10', resolved_at: '2024-02-01', status: 'closed' };
    const then = historicalSources({
      people: [], documents: [], actions: [], reviews: [], fleetDocuments: [], procedures: [], auditSites: [], audits: [],
      purchases: [purchase, { ...purchase, id: 2, requested_on: '2024-02-01' }], findings: [finding],
    }, '2024-01-31');
    expect(then.purchases).toHaveLength(1);
    expect(then.purchases?.[0]).toMatchObject({ ordered_on: '2024-01-10', received_on: null, status: '' });
    expect(then.findings?.[0].status).toBe('open');
  });

  it('trace les processus dans l’ordre des cartes pour leur année et garde les critères mensuels distincts', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
    const data = snapshot();
    data.scope.years = [2023, 2024];
    data.radar = { scope: 'Flotte', years: data.scope.years.map((year) => radarYear(year, year + '-12-31', [[safety(80)]])) };
    data.kpiProcesses = {
      year: 2024, asOf: '2024-12-31', scope: 'Flotte', warnings: [],
      processes: ['Qualité', 'Santé', 'Exploitation'].map((label, index) => ({
        id: String(index), label, score: [65.5, 0, null][index], scoreLabel: 'Avancement des objectifs', objectives: [], indicators: [],
      })),
    };
    const prepared = await prepareQhseReport([QHSE_REPORT_CATALOG.find(({ id }) => id === 'home-radar')!], data, {
      radarComments: { '2024:emergencyExercises': 'Suivi du registre' },
    });
    const doc = await PDFDocument.load(prepared.documents[0]);
    const [historical, current] = doc.getPages().map((page) => {
      const stream = page.node.Contents();
      if (!(stream instanceof PDFRawStream)) throw new Error('Données du PDF manquantes.');
      return new TextDecoder('windows-1252').decode(decodePDFRawStream(stream).decode());
    });
    expect(historical).toContain('Performance des axes techniques');
    expect(historical).toContain('80 %');
    expect(historical).not.toContain('Qualité');
    expect(current).toContain('Performance des processus KPI');
    for (const [index, label] of ['Qualité', 'Santé', 'Exploitation'].entries()) {
      // One marker on the radar and one in the corresponding legend entry.
      expect(current.split(`(P${index + 1})`)).toHaveLength(3);
      expect(current).toContain(label);
    }
    expect(current.indexOf('Qualité')).toBeLessThan(current.indexOf('Santé'));
    expect(current.indexOf('Santé')).toBeLessThan(current.indexOf('Exploitation'));
    expect(current).toContain('65,5 %');
    expect(current).toContain('(0 %)');
    expect(current).not.toContain('80 %');
    expect(current).toContain('moyenne des avancements des objectifs actifs');
    expect(current).toContain('radar technique');
    expect(current).toContain('Évolution mensuelle des critères techniques');
    expect(current).toContain('Registre LSA');
    expect(current).toContain('Suivi du registre');
  });

  it('conserve une page par année avec titres et commentaires, même après sélection partielle', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
    const data = snapshot();
    const years = [2023, 2024];
    data.scope.years = years;
    data.radar = { scope: 'Flotte', years: years.map((year) => radarYear(year, year + '-12-31', [[safety(80)]])) };
    const prepared = await prepareQhseReport([QHSE_REPORT_CATALOG.find((item) => item.id === 'home-radar')!], data, {
      pageTitles: { 'home-radar:1': 'Bilan de la flotte' }, radarChart: 'line',
      radarComments: { '2024:radar': 'Bilan '.repeat(40), '2024:emergencyExercises': 'Suivi '.repeat(20) },
    });
    expect(prepared.pages).toHaveLength(2);
    expect(prepared.pages[1].reportTitle).toBe('Bilan de la flotte');
    const blob = await composeQhseReport(prepared, ['home-radar:1']);
    expect((await PDFDocument.load(await blob.arrayBuffer())).getPageCount()).toBe(1);
  });
});
