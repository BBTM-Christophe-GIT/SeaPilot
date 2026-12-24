// @vitest-environment node
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { daysBetween, shiftPlanningMonths } from './planningDates';
import { buildPlanningPersonalPrintMonths, type PlanningPersonalPrintMonth } from './planningPersonalPrintModel';
import { generatePlanningPersonalPrintPdf } from './planningPersonalPrintPdf';
import { createPlanningPreviewOverview } from './planningPreviewData';

describe('generatePlanningPersonalPrintPdf', () => {
  it('shows the training in place of the vessel on the covered days in the sailor’s PDF', async () => {
    const overview = createPlanningPreviewOverview('2027-01-10');
    const range = { start: '2027-01-01', end: '2027-01-31' };
    const months = buildPlanningPersonalPrintMonths({ overview, personId: 102, absences: [], range });
    expect(months[0].groups).toContainEqual({
      label: 'CFBS', tone: 'training', startDay: 10, endDay: 14, track: 0,
    });
    expect(months[0].groups.some(group => group.tone === 'sea' && group.startDay <= 14 && group.endDay >= 10)).toBe(false);
    const blob = await generatePlanningPersonalPrintPdf({
      personName: 'Pierre HARACHE', startsOn: range.start, endsOn: range.end, months,
    });
    const task = getDocument({ data: new Uint8Array(await blob.arrayBuffer()), useSystemFonts: true });
    try {
      const page = await (await task.promise).getPage(1);
      const content = await page.getTextContent();
      const text = content.items.map((item) => 'str' in item ? item.str : '').join(' ');
      expect(text).toContain('GOURY');
      expect(text).toContain('Formation');
      expect(text.match(/CFBS/g)).toHaveLength(1);
    } finally {
      await task.destroy();
    }
  });

  it('keeps 12 months and full labels on one landscape A4 page', async () => {
    const startsOn = '2026-12-01';
    const endsOn = '2027-11-30';
    const longNote = 'Consigne de relève à confirmer avec le responsable de quart avant le départ';
    const months: PlanningPersonalPrintMonth[] = Array.from({ length: 12 }, (_, index) => {
      const monthStart = shiftPlanningMonths(startsOn, index);
      return { monthStart, daysInMonth: daysBetween(monthStart, shiftPlanningMonths(monthStart, 1)), groups: [] };
    });
    months[0].groups.push(
      { startDay: 1, endDay: 13, label: 'Île du Ponant', tone: 'sea', track: 0 },
      { startDay: 9, endDay: 9, label: longNote, tone: 'sea', track: 1 },
      { startDay: 14, endDay: 20, label: 'Repos', tone: 'rest', track: 0 },
      { startDay: 21, endDay: 24, label: 'Horizon Atlantique', tone: 'sea', track: 0, provisional: true },
    );
    const blob = await generatePlanningPersonalPrintPdf({ personName: 'Camille Moreau', startsOn, endsOn, months });
    expect(blob.type).toBe('application/pdf');

    const task = getDocument({ data: new Uint8Array(await blob.arrayBuffer()), useSystemFonts: true });
    try {
      const pdf = await task.promise;
      expect(pdf.numPages).toBe(1);
      const page = await pdf.getPage(1);
      expect(page.view[2]).toBeCloseTo(841.89, 1);
      expect(page.view[3]).toBeCloseTo(595.28, 1);
      const content = await page.getTextContent();
      const text = content.items.map((item) => 'str' in item ? item.str : '').join(' ');
      expect(text).toContain('Du 1er décembre 2026 au 30 novembre 2027');
      expect(text).toContain('Camille Moreau');
      expect(text).toContain('Décembre 2026');
      expect(text).toContain('Novembre 2027');
      expect(text.match(/Île du Ponant/g)).toHaveLength(1);
      expect(text).toContain(`[1] ${longNote}`);
      expect(text).toContain('Provisoire');
      expect(text.match(/Horizon Atlantique/g)).toHaveLength(1);
      const { fnArray, argsArray } = await page.getOperatorList();
      expect(fnArray.some((op, index) => op === OPS.setDash && argsArray[index][0].length > 0)).toBe(true);
    } finally {
      await task.destroy();
    }
  });
});
