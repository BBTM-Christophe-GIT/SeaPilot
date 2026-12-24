import { decodePDFRawStream, PDFDocument, PDFRawStream } from 'pdf-lib';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QHSE_REPORT_CATALOG, qhseReportFileName } from './qhseReportCatalog';
import {
  buildQhseReportContent, calculateDirectFuelCo2eTonnes, calculateFuelGhgTonnes, type QhseReportSnapshot,
} from './qhseReportData';
import { buildQhseReportPdf, fitImageWithinBox, sanitizeQhsePdfText } from './qhseReportPdf';
import { maritimeYearSnapshot } from './qhseMaritimeReports';
import { composeQhseReport, prepareQhseReport } from './qhseReportAssembly';
import { KPI_INDICATOR_OPTIONS } from './kpiIndicatorCatalog';
import { buildKpiProcessReport, filterCompletedTasks } from './kpiProcessReport';

function emptySnapshot(): QhseReportSnapshot {
  return {
    scope: { year: 2026, vesselId: 3, vesselName: 'GOURY' },
    actions: [], actionTypes: [], hseDashboard: null, reports: [], metrics: [], hseActions: [],
    exercises: [], portCalls: [], supplies: [], waste: [], incidents: [], certificates: [], visits: [],
    people: [], procedures: { procedures: [], publications: [] }, warnings: [],
  };
}

describe('QHSE report catalog and calculations', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
  });

  it('maps every source page to a separate, stable PDF filename', () => {
    expect(QHSE_REPORT_CATALOG.map((report) => report.sourcePage)).toEqual([1, 0, 4, 5, 6, 7, 8, 12, 20, 21, 25, 0, 0, 0]);
    expect(QHSE_REPORT_CATALOG.map((report) => report.pageNumber)).toEqual([1, 14, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    expect(QHSE_REPORT_CATALOG).toHaveLength(14);
    expect(new Set(QHSE_REPORT_CATALOG.map((report) => report.pageNumber)).size).toBe(14);
    const names = QHSE_REPORT_CATALOG.map((report) => qhseReportFileName(report, 2026, 'GOURY'));
    expect(new Set(names).size).toBe(14);
    expect(names[0]).toBe('01-sommaire-des-rapports-qhse-2026-goury.pdf');
    expect(names[1]).toBe('14-processus-et-objectifs-de-la-politique-2026-goury.pdf');
    expect(names[10]).toBe('10-rse-consommations-par-projet-2026-goury.pdf');
  });

  it('fits the complete catalog, direction objectives and comments on seven A4 process pages', async () => {
    const snapshot = emptySnapshot();
    const report = QHSE_REPORT_CATALOG.find(({ id }) => id === 'kpi-processes')!;
    const values = KPI_INDICATOR_OPTIONS.map((item, index) => ({
      ...item, value: '81 %', detail: 'Source n° ' + (index + 1), numericValue: 81,
      history: Array.from({ length: 12 }, (_, i) => 70 + i),
    }));
    const data = buildKpiProcessReport(snapshot.scope, '2026-12-24', null, undefined, values);
    snapshot.kpiProcesses = data;
    expect(data.processes.flatMap((p) => p.indicators)).toHaveLength(KPI_INDICATOR_OPTIONS.length);
    expect(data.processes.find((p) => p.id === 'safety')?.indicators).toHaveLength(28);
    for (const process of data.processes) {
      const { id, label, value } = process.indicators[0];
      process.objectives.push({ id: process.id, title: 'Suivre les actions de formation', progress: 35,
        indicatorId: id, indicatorLabel: label, indicatorValue: value });
    }
    const onKpiPage = vi.fn();
    const blob = await buildQhseReportPdf(report, snapshot, { onKpiPage, kpiObjectiveComments:
      Object.fromEntries(data.processes.map(({ id }) => [id, 'Examiner les écarts chaque trimestre.'])) });
    const doc = await PDFDocument.load(await blob.arrayBuffer());
    expect(doc.getPageCount()).toBe(7);
    expect(onKpiPage.mock.calls).toEqual(data.processes.map(({ label }, i) => [i, label]));
    for (const [index, page] of doc.getPages().entries()) {
      const stream = page.node.Contents();
      if (!(stream instanceof PDFRawStream)) throw new Error('Données du PDF manquantes.');
      const text = new TextDecoder('windows-1252').decode(decodePDFRawStream(stream).decode());
      const process = data.processes[index];
      expect(page.getWidth()).toBeCloseTo(595.28, 1);
      expect(page.getHeight()).toBeCloseTo(841.89, 1);
      for (const label of [process.label, 'GOURY', 'Exercice 2026', 'Avancement', '35 %', 'Indicateur associé',
        'Commentaire · Examiner les écarts', '(Jan)', '(Déc)', '(70)', '(81)', '(Poids)', '(Cible)']) {
        expect(text).toContain(label);
      }
      for (const item of process.indicators) expect(text).toContain('(' + item.detail + ')');
      expect(text).toContain(process.score === null ? 'Non noté' : 'min. 100 %');
    }
  });

  it('keeps global scores but hides excluded values and respects gaps, zeroes and the cut-off date', async () => {
    const snapshot = emptySnapshot();
    const report = QHSE_REPORT_CATALOG.find(({ id }) => id === 'kpi-processes')!;
    snapshot.kpiProcesses = {
      year: 2026, asOf: '2026-04-30', scope: 'GOURY', warnings: [],
      processes: [{ id: 'ops', label: 'Escales', score: 76.8, scoreLabel: '2/2 cibles mesurées',
        maturity: { label: 'Niveau 1', done: 8, total: 14, level: 1, levelCount: 3,
          current: { label: 'Niveau 2', done: 2, total: 8, level: 2, percent: 25 } },
        objectives: [{ id: 'o', title: 'Réduire les délais', progress: 44, indicatorId: 'duration',
          indicatorLabel: 'Durée', indicatorValue: '59 h' }],
        indicators: [
          { id: 'duration', label: 'Durée', value: '59 h', numericValue: 59, history: [59],
            detail: 'Accostage', reportId: 'port-call-tracking-v2' },
          { id: 'count', label: 'Retards', value: '37', numericValue: 37, history: [0, null, 37, null, 493],
            detail: 'Retards déclarés', target: 9, direction: 'max', weight: 2.5, reportId: 'port-call-tracking-v2' },
          { id: 'dpr', label: 'DPR', value: '11', numericValue: 11, history: [null, 11],
            detail: '', reportId: 'port-call-tracking-v2' },
        ] }],
    };
    const blob = await buildQhseReportPdf(report, snapshot, { kpiIndicatorIds: ['count', 'dpr'] });
    const text = new TextDecoder('windows-1252').decode(await blob.arrayBuffer());
    for (const label of ['76,8 %', 'Maturité · Niveau 1 · 8/14', 'Hors sélection', 'max. 9', '(2,5)', '(37)']) expect(text).toContain(label);
    for (const label of ['Durée', '59 h', '(59)', '(493)', 'Accostage', 'Commentaire']) expect(text).not.toContain(label);
    expect(text.match(/\(0\)/g)).toHaveLength(1);
    expect(text.match(/\(11\)/g)).toHaveLength(2); // Current reading and a single monthly observation.
    const objectivesOnly = await buildQhseReportPdf(report, snapshot, { kpiIndicatorIds: [] });
    const summary = new TextDecoder('windows-1252').decode(await objectivesOnly.arrayBuffer());
    for (const label of ['Réduire les délais', '76,8 %', 'Aucun indicateur à afficher']) expect(summary).toContain(label);
    for (const label of ['Durée', '59 h', 'Retards', 'DPR']) expect(summary).not.toContain(label);
  });

  it('indique les tâches à 100 % masquées dans le PDF et exclut leurs commentaires', async () => {
    const snapshot = emptySnapshot();
    const report = QHSE_REPORT_CATALOG.find(({ id }) => id === 'kpi-processes')!;
    const done = { title: 'Tâche achevée', progress: 100, indicatorLabel: null, indicatorValue: null };
    const process = { score: 76.8, scoreLabel: '1 cible', indicators: [] };
    snapshot.kpiProcesses = filterCompletedTasks({
      year: 2026, asOf: '2026-04-15', scope: 'GOURY', warnings: [],
      processes: [
        { ...process, id: 'rh', label: 'Ressources humaines', objectives: [
          { ...done, id: 'a', taskId: 'aa' }, { ...done, id: 'b', taskId: 'bb' },
        ] },
        { ...process, id: 'safety', label: 'Sécurité', objectives: [
          { ...done, id: 'c', taskId: 'cc' }, { ...done, id: 'd', title: 'Objectif indépendant' },
        ] },
      ],
    }, true);
    const blob = await buildQhseReportPdf(report, snapshot, { kpiObjectiveComments: { a: 'Note masquée', d: 'Note visible' } });
    const text = new TextDecoder('windows-1252').decode(await blob.arrayBuffer());
    for (const label of ['2 tâches à 100 % masquées', '1 tâche à 100 % masquée', 'Objectif indépendant', 'Note visible', '76,8 %']) {
      expect(text).toContain(label);
    }
    for (const label of ['Tâche achevée', 'Note masquée', 'Aucun objectif de direction renseigné.']) expect(text).not.toContain(label);
  });

  it('keeps maturity headings with their first task and repeats the level on continuation pages', async () => {
    const snapshot = emptySnapshot();
    const report = QHSE_REPORT_CATALOG.find(({ id }) => id === 'kpi-processes')!;
    const base = { progress: 50, indicatorLabel: null, indicatorValue: null };
    const first = { id: 'a', label: 'Fondations', index: 0 };
    const second = { id: 'b', label: 'Pilotage', index: 1 };
    snapshot.kpiProcesses = {
      year: 2026, asOf: '2026-04-30', scope: 'GOURY', warnings: [],
      processes: [{ id: 'rh', label: 'Ressources humaines', score: 75, scoreLabel: '1 cible', indicators: [],
        objectives: [
          ...Array.from({ length: 28 }, (_, i) => ({ ...base, id: 'a' + i, title: 'Préparer ' + i, level: first })),
          ...Array.from({ length: 32 }, (_, i) => ({ ...base, id: 'b' + i, title: 'Former ' + i, level: second })),
          { ...base, id: 'c', title: 'Planifier', level: { id: '', label: 'Sans niveau', index: -1 } },
          { ...base, id: 'd', title: 'Évaluer' },
        ] }],
    };
    const blob = await buildQhseReportPdf(report, snapshot, { kpiObjectiveComments: { b0: 'Équipage formé' } });
    const doc = await PDFDocument.load(await blob.arrayBuffer());
    const pages = doc.getPages().map((page) => {
      const stream = page.node.Contents();
      if (!(stream instanceof PDFRawStream)) throw new Error('Données du PDF manquantes.');
      return new TextDecoder('windows-1252').decode(decodePDFRawStream(stream).decode());
    });
    expect(pages).toHaveLength(3);
    expect(pages[0]).toContain('(Fondations)');
    expect(pages[0]).toContain('(Préparer 27)');
    expect(pages[0]).not.toContain('(Pilotage)');
    expect(pages[1]).toMatch(/\(Pilotage\).*\(Former 0\).*Commentaire · Équipage formé/s);
    expect(pages[2]).toMatch(/\(Pilotage\).*\(Former 31\).*\(Sans niveau\).*\(Planifier\).*\(Autres objectifs\).*\(Évaluer\)/s);
    expect(pages.join('\n').match(/\((?:Préparer|Former) \d+\)/g)).toHaveLength(60);
  });

  it('prints all selected links across pages with a single objective, progress and comment', async () => {
    const snapshot = emptySnapshot();
    const report = QHSE_REPORT_CATALOG.find(({ id }) => id === 'kpi-processes')!;
    const links = Array.from({ length: 83 }, (_, i) => ({ id: 'rh' + i, label: 'Mesure ' + i, value: String(82 - i) }));
    const [primary, ...additionalIndicators] = links;
    snapshot.kpiProcesses = {
      year: 2026, asOf: '2026-04-30', scope: 'GOURY', warnings: [],
      processes: [{ id: 'rh', label: 'Ressources humaines', score: 78, scoreLabel: '2 cibles',
        objectives: [{ id: 'o', title: 'Suivre les formations', progress: 32, indicatorId: primary.id,
          level: { id: 'pilot', label: 'Pilotage', index: 1 },
          indicatorLabel: primary.label, indicatorValue: primary.value, additionalIndicators }],
        indicators: links.map((item) => ({ ...item, detail: '', reportId: 'hr-brevets' as const })) }],
    };
    const selected = links.filter(({ id }) => id !== primary.id && id !== 'rh41');
    const blob = await buildQhseReportPdf(report, snapshot, {
      kpiIndicatorIds: selected.map(({ id }) => id), kpiObjectiveComments: { o: 'Un seul commentaire' },
    });
    const doc = await PDFDocument.load(await blob.arrayBuffer());
    const pages = doc.getPages().map((page) => {
      const stream = page.node.Contents();
      if (!(stream instanceof PDFRawStream)) throw new Error('Données du PDF manquantes.');
      return new TextDecoder('windows-1252').decode(decodePDFRawStream(stream).decode());
    });
    const text = pages.join('\n');
    expect(pages[0]).toContain('(Pilotage)');
    expect(pages[1]).toMatch(/\(Pilotage\).*Objectif 1 · suite/s);
    expect(text.match(/Mesure \d+ · \d+/g)).toEqual(selected.map(({ label, value }) => label + ' · ' + value));
    for (const label of ['Suivre les formations', '32 %', 'Un seul commentaire']) expect(text.split(label)).toHaveLength(2);
    expect(text).not.toMatch(/Mesure (0|41)\b/);
    expect(text.match(/78 %/g)).toHaveLength(doc.getPageCount());
  });

  it('paginates the selected processes with the authorised objectives, values, scores and page titles', async () => {
    const snapshot = emptySnapshot();
    snapshot.scope.years = [2025, 2026];
    snapshot.kpiProcesses = {
      year: 2026, asOf: '2026-09-10', scope: 'GOURY', warnings: ['Radar incomplet'],
      processes: [
        { id: 'ops', label: 'Escales exclues', score: null, scoreLabel: 'Indisponible', objectives: [],
          indicators: [{ id: 'time', label: 'Durée', value: '59 h', detail: 'Opérations', reportId: 'port-call-tracking-v2' }] },
        { id: 'rh', label: 'Ressources humaines', score: 82.5, scoreLabel: 'Radar RH',
          objectives: [
            { id: 'o', title: 'Anticiper les formations', progress: 0, indicatorId: 'm17', indicatorLabel: 'Brevets urgents', indicatorValue: '17' },
            { id: 'o2', title: 'Raccourcir les délais', progress: 75, indicatorId: 'time', indicatorLabel: 'Durée', indicatorValue: '59 h' },
          ],
          indicators: Array.from({ length: 60 }, (_, i) => ({
            id: 'm' + i, label: `Indicateur RH numéro ${i}`, value: i === 0 ? null : String(i), reportId: 'hr-brevets',
            category: i < 30 ? 'Titres et brevets' : 'Qualifications',
            detail: i === 30 ? 'Fonction sur le navire '.repeat(200) + 'Timonier' : 'Titres maritimes',
          })) },
      ],
    };
    const report = QHSE_REPORT_CATALOG.find(({ id }) => id === 'kpi-processes')!;
    const prepared = await prepareQhseReport([report], snapshot, {
      kpiProcessIds: ['rh'], pageTitles: { 'kpi-processes:1': 'Tableau des brevets' },
      kpiObjectiveComments: { o: 'Vérifier la date des formations. '.repeat(450) + 'Fin du commentaire.' },
    });
    expect(prepared.pages.length).toBeGreaterThan(1);
    expect(prepared.pages[0]).toMatchObject({ processTitle: 'Ressources humaines', reportTitle: 'Ressources humaines' });
    expect(prepared.pages[1]).toMatchObject({ processTitle: 'Ressources humaines · suite 2', reportTitle: 'Tableau des brevets' });
    const blob = await composeQhseReport(prepared, prepared.pages.map(({ id }) => id));
    const doc = await PDFDocument.load(await blob.arrayBuffer());
    const text = doc.context.enumerateIndirectObjects().flatMap(([, stream]) => stream instanceof PDFRawStream
      ? [new TextDecoder('windows-1252').decode(decodePDFRawStream(stream).decode())] : []).join('\n');
    expect(text).not.toContain('Escales exclues');
    expect(text).not.toContain('59 h');
    expect(text).toContain('Hors sélection');
    expect(text).toContain('suite du commentaire');
    expect(text).toContain('Fin du commentaire.');
    expect(text.match(/GOURY/g)).toHaveLength(doc.getPageCount());
    expect(text).not.toContain('Exercice 2025');
    for (const value of ['Exercice 2026', '10/09/2026', 'Radar incomplet', '82,5 %', '0 %', 'Anticiper les formations',
      'Brevets urgents · 17', 'Timonier', 'Indicateur RH numéro 59', 'Tableau des brevets']) expect(text).toContain(value);
    expect(text.match(/Ressources humaines/g)).toHaveLength(doc.getPageCount());
    expect(text).toContain('Titres et brevets');
    expect(text.indexOf('Titres et brevets')).toBeLessThan(text.indexOf('Qualifications'));
    expect(text.match(/Qualifications/g)!.length).toBeGreaterThan(1);
    const complete = await buildQhseReportPdf(report, snapshot);
    expect(new TextDecoder('windows-1252').decode(await complete.arrayBuffer())).toContain('Durée · 59 h');
    await expect(buildQhseReportPdf(report, snapshot, { kpiProcessIds: ['non autorisé'] })).rejects.toThrow('Aucun processus');
  });

  it('indexes retained process sheets, custom titles and continuations with their final page numbers', async () => {
    const snapshot = emptySnapshot();
    snapshot.kpiProcesses = {
      year: 2026, asOf: '2026-09-10', scope: 'GOURY', warnings: [],
      processes: ['Qualité', 'Mobilités', 'Sécurité'].map((label, index) => ({
        id: String(index), label, score: null, scoreLabel: 'Aucune cible active',
        objectives: [{ id: String(index), title: 'Revoir le bilan', progress: 5, indicatorLabel: null, indicatorValue: null }],
        indicators: [],
      })),
    };
    const menu = QHSE_REPORT_CATALOG.find(({ id }) => id === 'menu')!;
    const report = QHSE_REPORT_CATALOG.find(({ id }) => id === 'kpi-processes')!;
    const onKpiPage = vi.fn();
    const prepared = await prepareQhseReport([menu, report], snapshot, {
      onKpiPage, kpiObjectiveComments: { '0': 'Examiner les textes et procédures. '.repeat(450) },
      pageTitles: { 'kpi-processes:0': 'Bilan annuel' },
    });
    expect(prepared.pages[0].reportId).toBe('menu');
    expect(onKpiPage).toHaveBeenNthCalledWith(2, 1, 'Qualité');
    const selected = prepared.pages.filter((p) => p.processTitle !== 'Mobilités');
    const blob = await composeQhseReport(prepared, selected.map((p) => p.id));
    const doc = await PDFDocument.load(await blob.arrayBuffer());
    expect(doc.getPageCount()).toBe(selected.length);
    const streams = doc.context.enumerateIndirectObjects().flatMap(([, stream]) => stream instanceof PDFRawStream
      ? [new TextDecoder('windows-1252').decode(decodePDFRawStream(stream).decode())] : []);
    const index = streams.find((s) => s.includes('Rapports sélectionnés'))!;
    expect(index).not.toContain('Mobilités');
    expect(index).toContain('Qualité · suite 2');
    expect(index).toContain('Bilan annuel');
    for (const [i, page] of selected.entries()) {
      if (page.reportId !== 'menu') expect(index).toContain('(' + page.reportTitle + ')');
      if (i) expect(index).toContain('(' + (i + 1) + ')');
    }
  });

  it('retains every process entry in a multi-page index and preserves the selected page count after filtering', async () => {
    const snapshot = emptySnapshot();
    snapshot.kpiProcesses = {
      year: 2026, asOf: '2026-09-10', scope: 'GOURY', warnings: [],
      processes: Array.from({ length: 46 }, (_, i) => ({
        id: String(i), label: 'Processus ' + i, score: null, scoreLabel: 'Aucune cible active', objectives: [], indicators: [],
      })),
    };
    const prepared = await prepareQhseReport(QHSE_REPORT_CATALOG.slice(0, 2), snapshot, {});
    expect(prepared.pages.filter((p) => p.reportId === 'menu').length).toBeGreaterThan(1);
    for (const pages of [prepared.pages, prepared.pages.filter((p) => p.reportId === 'menu' || p.sourceIndex < 7)]) {
      const blob = await composeQhseReport(prepared, pages.map((p) => p.id));
      const doc = await PDFDocument.load(await blob.arrayBuffer());
      expect(doc.getPageCount()).toBe(pages.length);
      const index = doc.context.enumerateIndirectObjects().flatMap(([, stream]) => stream instanceof PDFRawStream
        ? [new TextDecoder('windows-1252').decode(decodePDFRawStream(stream).decode())] : [])
        .filter((s) => s.includes('(Rapport)')).join('\n');
      for (const page of pages.filter((p) => p.reportId !== 'menu')) expect(index).toContain('(' + page.reportTitle + ')');
    }
  });

  it('keeps the report logo proportions and removes the product name from PDF copy', () => {
    expect(fitImageWithinBox(500, 500, 25, 13)).toEqual({ width: 13, height: 13 });
    expect(fitImageWithinBox(1000, 500, 20, 20)).toEqual({ width: 20, height: 10 });
    expect(sanitizeQhsePdfText('Données SeaPilot · SeaPilot · CO₂')).toBe('Données BBTM · BBTM · CO2');
  });

  it('builds page 25 fuel consumption and emissions from the DPR consumption field', () => {
    const snapshot = emptySnapshot();
    snapshot.scope = {
      year: 2025, years: [2024, 2025], vesselId: null, vesselIds: [], vesselName: '', vesselNames: [],
      projectId: 1, projectIds: [1], projectName: 'P144', projectNames: ['P144'],
    };
    snapshot.reports = [
      { id: 1, reportDate: '2024-01-10', projectId: 1, projectLabel: 'P144', vesselId: 3, vesselName: 'GOURY' },
      { id: 2, reportDate: '2024-02-10', projectId: 1, projectLabel: 'P144', vesselId: 3, vesselName: 'GOURY' },
      { id: 3, reportDate: '2025-01-10', projectId: 1, projectLabel: 'P144', vesselId: 3, vesselName: 'GOURY' },
    ];
    snapshot.supplies = [
      { dprId: 1, fuelM3: 10, oilLiters: 0, waterM3: 4 },
      { dprId: 2, fuelM3: 5, oilLiters: 0, waterM3: 6 },
      { dprId: 3, fuelM3: 7, oilLiters: 0, waterM3: 8 },
    ];
    snapshot.metrics = [
      { dprId: 1, fuelConsumedLiters: 100_000, fuelOnBoardLiters: 0 },
      { dprId: 2, fuelConsumedLiters: 50_000, fuelOnBoardLiters: 0 },
      { dprId: 3, fuelConsumedLiters: 200_000, fuelOnBoardLiters: 0 },
    ];
    snapshot.environmentParameters = [{ density: 0.85, emissionFactor: 3.206, directCombustionFactor: 2.85, xbeeReductionRate: 0.15, effectiveFrom: '2000-01-01', effectiveTo: '' }];
    const report = QHSE_REPORT_CATALOG.find((item) => item.id === 'consumption')!;
    const content = buildQhseReportContent(report, snapshot);

    expect(content.charts).toHaveLength(3);
    const waterChart = content.charts[0];
    expect(waterChart.series[0].step).toBe(true);
    expect(waterChart.series[0].valueLabelIndices?.map((index) => waterChart.series[0].values[index])).toEqual([4, 6]);
    expect(content.charts[1].title).toBe('Consommation de fuel cumulée par mois');
    expect(content.charts[1].monthTicks?.map((tick) => tick.label)).toEqual([
      'janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
    ]);
    expect(content.charts[1].series.map((series) => series.label)).toEqual(['2024', '2025']);
    const fuelChart = content.charts[1];
    expect(fuelChart.series[0].valueLabelIndices?.map((index) => fuelChart.series[0].values[index])).toEqual([100, 50]);
    expect(fuelChart.series[1].valueLabelIndices?.map((index) => fuelChart.series[1].values[index])).toEqual([200]);
    expect(fuelChart.series[0].values[fuelChart.labels.indexOf('01-10')]).toBe(100);
    expect(fuelChart.series[1].values[fuelChart.labels.indexOf('01-10')]).toBe(200);
    expect(content.charts[1].series[0].values).not.toContain(10);
    const emissions = content.charts[2];
    expect(emissions.series[0].values[emissions.labels.indexOf('01-10')]).toBeCloseTo(285, 3);
    expect(emissions.series[0].values[emissions.labels.indexOf('02-10')]).toBeCloseTo(427.5, 3);
    expect(content.charts[2].series[1].color).toEqual([11, 153, 73]);
    expect(emissions.series[1].values[emissions.labels.indexOf('02-10')]).toBeCloseTo(363.375, 3);
    expect(emissions.series[3].values[emissions.labels.indexOf('01-10')]).toBeCloseTo(484.5, 3);
    expect(content.tables[0].rows).toEqual([
      ['2024', '10 m³', '150 m³', '427,5 tCO₂e', '363,38 tCO₂e', '64,13 tCO₂e'],
      ['2025', '8 m³', '200 m³', '570 tCO₂e', '484,5 tCO₂e', '85,5 tCO₂e'],
    ]);
    expect(content.environmentalImpact?.emittedTonnes).toBeCloseTo(847.875);
    expect(content.environmentalImpact?.avoidedTonnes).toBeCloseTo(149.625);
    expect(content.environmentalImpact?.baselineTonnes).toBeCloseTo(997.5);
    expect(content.notes).toEqual([]);
  });

  it('keeps real leap-day and zero-consumption DPRs distinct from missing daily data', () => {
    const snapshot = emptySnapshot();
    snapshot.scope = { ...snapshot.scope, year: 2024 };
    snapshot.reports = [
      { id: 1, reportDate: '2024-02-29', projectId: 1, projectLabel: 'P144', vesselId: 3, vesselName: 'GOURY' },
      { id: 2, reportDate: '2024-02-29', projectId: 2, projectLabel: 'P145', vesselId: 3, vesselName: 'GOURY' },
      { id: 3, reportDate: '2024-03-01', projectId: 1, projectLabel: 'P144', vesselId: 3, vesselName: 'GOURY' },
    ];
    snapshot.metrics = [
      { dprId: 1, fuelConsumedLiters: 500, fuelOnBoardLiters: 0 },
      { dprId: 2, fuelConsumedLiters: 250, fuelOnBoardLiters: 0 },
      { dprId: 3, fuelConsumedLiters: 0, fuelOnBoardLiters: 0 },
    ];
    const report = QHSE_REPORT_CATALOG.find((item) => item.id === 'consumption')!;
    const content = buildQhseReportContent(report, snapshot);
    const chart = content.charts[1];
    expect(chart.series[0].values[chart.labels.indexOf('02-29')]).toBe(0.75);
    expect(chart.series[0].values[chart.labels.indexOf('03-01')]).toBe(0);
    expect(chart.series[0].values[chart.labels.indexOf('03-02')]).toBeNull();
    expect(chart.monthTicks).toHaveLength(12);
    expect(content.environmentalImpact).toBeUndefined();
    expect(content.notes[0].title).toBe('Paramètres environnementaux absents');
  });

  it('reuses the reference GHG conversion without importing PBIX values', () => {
    expect(calculateFuelGhgTonnes(100)).toBeCloseTo(272.51, 5);
    expect(calculateDirectFuelCo2eTonnes(10, 2.85)).toBe(28.5);
  });

  it('accumulates daily fuel within each month, resets at its boundary and labels the monthly total', () => {
    const snapshot = emptySnapshot();
    snapshot.scope = { ...snapshot.scope, year: 2024 };
    const days = ['2024-01-01', '2024-01-02', '2024-01-31', '2024-02-01', '2024-02-29', '2024-03-01'];
    snapshot.reports = days.map((date, index) => ({ id: index + 1, reportDate: date, projectId: 1, projectLabel: 'P144', vesselId: 3, vesselName: 'GOURY' }));
    snapshot.metrics = [1000, 2000, 500, 4000, 250, 0].map((liters, index) => ({ dprId: index + 1, fuelConsumedLiters: liters, fuelOnBoardLiters: 0 }));
    const report = QHSE_REPORT_CATALOG.find((item) => item.id === 'consumption')!;
    const chart = buildQhseReportContent(report, snapshot).charts[1];
    const valueAt = (date: string) => chart.series[0].values[chart.labels.indexOf(date)];
    expect(valueAt('01-01:reset')).toBe(0);
    expect(valueAt('01-01')).toBe(1);
    expect(valueAt('01-02')).toBe(3);
    expect(valueAt('01-03')).toBe(3); // No additional DPR: the recorded cumulative sum holds.
    expect(valueAt('01-31')).toBe(3.5);
    expect(valueAt('02-01:reset')).toBe(0);
    expect(valueAt('02-01')).toBe(4);
    expect(valueAt('02-29')).toBe(4.25);
    expect(valueAt('03-01')).toBe(0);
    expect(valueAt('03-02')).toBeNull(); // Future dates beyond the latest DPR stay empty.
    expect(valueAt('04-01:reset')).toBeNull(); // A whole month without DPRs is not presented as zero.
    expect(chart.pointPositions?.[chart.labels.indexOf('01-31')]).toBe(chart.pointPositions?.[chart.labels.indexOf('02-01:reset')]);
    const endIndices = chart.series[0].valueLabelIndices!;
    expect(endIndices.map((index) => chart.labels[index])).toEqual(['01-31', '02-29', '03-01']);
    expect(endIndices.map((index) => chart.series[0].values[index])).toEqual([3.5, 4.25, 0]);
  });

  it('builds the social-governance report from structured, selected annual-review data', () => {
    const report = QHSE_REPORT_CATALOG.find((item) => item.id === 'social-governance')!;
    const snapshot = emptySnapshot();
    snapshot.socialGovernance = {
      canConfigure: true, years: [2026], reviewCount: 3, respondentCount: 2, discriminationCount: 1,
      radar: [
        { key: 'presence', label: 'Satisfaction présence entreprise', value: 3.5, responseCount: 2 },
        { key: 'missions', label: 'Mission', value: 3, responseCount: 2 },
      ],
      proposals: [{ key: '12:governance', year: 2026, theme: 'governance', text: 'Clarifier les processus.', selected: true }],
      comments: [{ year: 2026, html: '<p>Suivi trimestriel par la Direction.</p>' }],
    };
    const content = buildQhseReportContent(report, snapshot);
    expect(content.charts[0].kind).toBe('radar');
    expect(content.metrics.find((item) => item.label === 'Entretiens réalisés')?.value).toBe('3');
    expect(content.tables[0].rows[0]).toEqual(['2026', 'Clarifier les processus.']);
    expect(content.notes.map((note) => note.title)).toContain('Commentaire Général de la Direction');
  });

  it('uses the matching Social and Governance values on each page of a multi-year export', () => {
    const snapshot = emptySnapshot();
    const yearData = {
      canConfigure: true, respondentCount: 1, discriminationCount: 0,
      radar: [{ key: 'mission', label: 'Mission', value: 3, responseCount: 1 }],
      proposals: [{ key: '1:social', year: 2025, theme: 'social' as const, text: 'Communication 2025', selected: true }],
      comments: [{ year: 2025, html: '<p>Commentaire 2025</p>' }], reviewCount: 1,
    };
    snapshot.scope = { ...snapshot.scope, year: 2026, years: [2025, 2026] };
    snapshot.socialGovernance = {
      ...yearData, years: [2025, 2026], reviewCount: 3, respondentCount: 2,
      byYear: {
        '2025': yearData,
        '2026': { ...yearData, reviewCount: 2, proposals: [{ ...yearData.proposals[0], key: '2:social', year: 2026, text: 'Communication 2026' }], comments: [] },
      },
    };
    const page = maritimeYearSnapshot(snapshot, 2026, { asOfDate: '2026-09-06' });
    expect(page.socialGovernance?.reviewCount).toBe(2);
    expect(page.socialGovernance?.proposals.map((item) => item.text)).toEqual(['Communication 2026']);
    expect(page.socialGovernance?.comments).toEqual([]);
  });

  it('uses the official Supabase annual history and marks missing accident data', () => {
    const snapshot = emptySnapshot();
    snapshot.scope = { year: 2025, years: [2023, 2024, 2025], vesselId: null, vesselIds: [], vesselName: '', vesselNames: [] };
    snapshot.annualReferences = [
      { year: 2023, vesselId: null, workedHours: 11454, personDays: 1091, sourceLabel: 'Historique officiel' },
      { year: 2024, vesselId: null, workedHours: 25883, personDays: 2394, sourceLabel: 'Historique officiel' },
      { year: 2025, vesselId: null, workedHours: 36230, personDays: 3448, sourceLabel: 'Historique officiel' },
    ];
    const report = QHSE_REPORT_CATALOG.find((item) => item.id === 'social-safety-1')!;
    const content = buildQhseReportContent(report, snapshot);
    expect(content.tables[1].rows.map((row) => row.slice(0, 2))).toEqual([
      ['2023', '11 454'], ['2024', '25 883'], ['2025', '36 230'],
    ]);
    expect(content.tables[0].rows[0].slice(1)).toEqual(Array.from({ length: 8 }, () => '—'));
    expect(content.notes.some((note) => note.title === 'Données à compléter')).toBe(true);
  });

  it('generates a harmonized portrait PDF for the catalog page', async () => {
    const report = QHSE_REPORT_CATALOG[0];
    const blob = await buildQhseReportPdf(report, emptySnapshot());
    const document = await PDFDocument.load(await blob.arrayBuffer());
    const [page] = document.getPages();
    expect(page.getHeight()).toBeGreaterThan(page.getWidth());
    expect(document.getTitle()).toBe(report.title);
    expect(document.getSubject()).not.toContain('SeaPilot');
    expect(document.getAuthor()).toBe('BBTM');
    expect(document.getCreator()).toBe('BBTM');
    expect(document.getPageCount()).toBeGreaterThanOrEqual(1);
  });

  it('keeps each priority Power BI reproduction on one A4 portrait page', async () => {
    const ids = ['social-safety-1', 'social-safety-vessel', 'environment', 'port-call-tracking-v2', 'social-governance', 'consumption'];
    for (const id of ids) {
      const report = QHSE_REPORT_CATALOG.find((item) => item.id === id)!;
      const blob = await buildQhseReportPdf(report, emptySnapshot());
      const document = await PDFDocument.load(await blob.arrayBuffer());
      const [page] = document.getPages();
      expect(page.getHeight()).toBeGreaterThan(page.getWidth());
      expect(document.getPageCount(), id).toBe(1);
    }
  });
});
