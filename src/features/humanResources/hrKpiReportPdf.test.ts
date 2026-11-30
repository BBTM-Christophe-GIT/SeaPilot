import { readFile } from 'node:fs/promises';
import { PDFDict, PDFDocument, PDFName } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { buildHrAgePyramid } from './hrAgePyramidModel';
import { buildHrKpiReportPdf, type HrKpiReportSection } from './hrKpiReportPdf';

describe('buildHrKpiReportPdf', () => {
  it('keeps all ten indicators on one branded landscape page even with many functions', async () => {
    const asOf = '2026-11-30';
    const logo = new Uint8Array(await readFile('public/bbtm-report-logo.png'));
    const summaryItems = [{ label: 'Total', value: '56' }, { label: 'Navigants', value: '40' }, { label: 'Sédentaires', value: '16' }];
    const summary: HrKpiReportSection[] = [
      'Effectif RH', 'À revalider', 'Urgent', 'Conformité médicale', 'Turnover CDI', 'Sorties tous contrats', 'Ancienneté moyenne',
    ].map((title) => ({ kind: 'metrics', title, items: summaryItems }));
    const blob = await buildHrKpiReportPdf({
      asOf,
      scope: ['Population en poste', 'Recherche RH active'],
      sections: [
        ...summary,
        { title: 'Évolution des effectifs', kind: 'trend', periodLabel: 'Janvier - Décembre 2025', points: Array.from({ length: 12 }, (_, index) => ({ label: `${index + 1}`, count: 30 + index })) },
        { title: 'Effectifs par fonction', kind: 'functions', groups: Array.from({ length: 62 }, (_, index) => ({ label: `Fonction maritime de démonstration ${index + 1}`, count: index + 1 })) },
        { title: 'Pyramide des âges et répartition hommes-femmes', kind: 'age', model: buildHrAgePyramid([{ birthDate: '1986-07-01', sex: 'F' }, { birthDate: '1992-01-10', sex: 'M' }], asOf) },
      ],
    }, logo);

    expect(blob.type).toBe('application/pdf');
    const pdf = await PDFDocument.load(await blob.arrayBuffer());
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getAuthor()).toBe('BBTM');
    expect(pdf.getTitle()).toBe('Ressources Humaines');
    const page = pdf.getPage(0);
    expect(page.getWidth()).toBeCloseTo(841.89, 1);
    expect(page.getHeight()).toBeCloseTo(595.28, 1);
    expect(page.node.Resources()?.lookupMaybe(PDFName.of('XObject'), PDFDict)?.keys()).toHaveLength(1);
  });
});
