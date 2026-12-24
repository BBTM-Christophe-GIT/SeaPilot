import { jsPDF } from 'jspdf';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { mapHrDocumentRows, mapPersonRows } from '../humanResources/peopleQueries';
import { drawBrevetPdf } from './qhseBrevetPdf';
import { BREVET_REPORT_CHOICES, buildBrevetReport } from './qhseBrevetReport';
import { QHSE_REPORT_CATALOG } from './qhseReportCatalog';
import type { QhseReportSnapshot } from './qhseReportData';

const asOfDate = '2026-06-30';
const report = QHSE_REPORT_CATALOG.find(({ id }) => id === 'hr-brevets')!;
const assets = { logo: () => undefined, clean: (text: string) => text };

function snapshot(): QhseReportSnapshot {
  type PersonRow = Parameters<typeof mapPersonRows>[0][number];
  const rows: Partial<PersonRow>[] = [
    { id: 1, function_label: 'Capitaine', hired_on: '2021-11-25', contract_type: 'CDI', birth_date: '1983-05-04', sex: 'H' },
    { id: 2, function_label: 'Direction', hired_on: '2025-03-07', contract_type: 'CDI', birth_date: '1987-04-04', sex: 'F' },
    { id: 3, function_label: 'Matelot', hired_on: '2024-01-03', contract_type: 'CDD', departed_on: '2026-03-12', departure_reason: 'Fin de contrat' },
    { id: 4, function_label: 'Stagiaire', hired_on: '2026-05-03', contract_type: 'Stage', birth_date: '2006-07-18', sex: 'F' },
  ];
  const people = mapPersonRows(rows as PersonRow[]);
  const hrDocuments = mapHrDocumentRows([
    { id: 1, person_id: 1, category_key: 'medical_visit', status: 'renew_due' },
    { id: 2, person_id: 1, category_key: 'deck', status: 'expired' },
    { id: 3, person_id: 2, category_key: 'administrative', status: 'missing' },
    { id: 4, person_id: 3, category_key: 'deck', status: 'expired' },
    { id: 5, person_id: null, category_key: 'administrative', status: 'renew_due' },
  ] as Parameters<typeof mapHrDocumentRows>[0]);
  return {
    scope: { year: 2026, vesselId: null, vesselName: '' }, people, hrDocuments,
    actions: [], actionTypes: [], hseDashboard: null, reports: [], metrics: [], hseActions: [],
    exercises: [], portCalls: [], supplies: [], waste: [], incidents: [], certificates: [],
    visits: [], procedures: { procedures: [], publications: [] }, warnings: [],
  };
}

describe('RH / Brevets in the QHSE composer', () => {
  it('uses the RH roster for the current cards and all eligible employment periods for the chart and exits', () => {
    const { sections } = buildBrevetReport(snapshot(), { asOfDate });
    expect(sections.map(({ title }) => title)).toEqual(BREVET_REPORT_CHOICES.map(({ label }) => label));
    expect(sections[0]).toMatchObject({ items: [{ value: '3' }, { value: '1' }, { value: '1' }, { value: '1' }] });
    // The unattached import stays outside the renewal totals.
    expect(sections[1]).toMatchObject({ items: [{ value: '2' }, { value: '1' }, { value: '1' }] });
    expect(sections[2]).toMatchObject({ items: [{ value: '2' }, { value: '1' }, { value: '1' }] });
    expect(sections[3]).toMatchObject({ items: [{ value: '100 %' }] });
    expect(sections[4]).toMatchObject({ items: [{ value: '0 %' }, { value: '0 %' }] });
    expect(sections.find((section) => section.kind === 'trend')?.points.map((point) => point.count)).toEqual([3, 3, 2, 2, 3, 3]);
    expect(sections.find((section) => section.kind === 'age')?.model.totals).toMatchObject({ men: 1, women: 2 });
    expect(sections.find((section) => section.kind === 'exits')).toMatchObject({
      rate: { departures: 1 }, breakdown: { byContract: [{ label: 'CDD', count: 1 }], byReason: [{ label: 'Fin de contrat', count: 1 }] },
    });
  });

  it('respects non-consecutive years, the indicator selection and the scope of assignments', () => {
    const data = snapshot();
    data.scope.years = [2026, 2024];
    data.scope.projectIds = [20];
    data.exposureRecords = [
      { date: '2026-03-01', personId: 1, projectId: 20, vesselId: 2, hours: 10, population: 'offshore' },
      { date: '2026-03-01', personId: 2, projectId: 40, vesselId: 2, hours: 8, population: 'offshore' },
    ];
    const { sections } = buildBrevetReport(data, { asOfDate, brevetIds: ['evolution', 'urgent'] });
    expect(sections).toMatchObject([
      { title: 'Urgent', items: [{ value: '1' }, { value: '1' }, { value: '0' }] },
      { kind: 'trend', points: [{ label: '2024', count: 1 }, { label: '2026', count: 1 }] },
    ]);
    data.exposureRecords = [];
    expect(buildBrevetReport(data, { asOfDate })).toMatchObject({ sections: [], message: expect.stringContaining('affectation') });
  });

  it('keeps a rehired employee in the current roster while counting a prior CDI exit in the selected year', () => {
    const data = snapshot();
    data.people = [{ ...data.people[0], contractType: 'CDD', employmentPeriods: [
      { hiredOn: '2021-01-01', departedOn: '2024-06-01', contractType: 'CDI', departureReason: 'Démission' },
      { hiredOn: '2026-01-01', departedOn: '', contractType: 'CDD', departureReason: '' },
    ] }];
    data.scope.year = 2024;
    const { sections } = buildBrevetReport(data, { asOfDate, brevetIds: ['effectif', 'turnover', 'evolution', 'sorties'] });
    expect(sections[0]).toMatchObject({ kind: 'metrics', items: [{ value: '1' }, { value: '0' }, { value: '1' }, { value: '0' }] });
    expect(sections[1]).toMatchObject({ items: [{ value: '0 %' }, { label: '2024', detail: expect.stringContaining('1 départ CDI') }] });
    expect(sections.find((section) => section.kind === 'trend')?.points.map((point) => point.count))
      .toEqual([1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0]);
    expect(sections[3]).toMatchObject({ period: '2024', breakdown: { byContract: [{ label: 'CDI', count: 1 }] } });
  });

  it('distinguishes an inaccessible document register from a confirmed count of zero', () => {
    const data = snapshot();
    data.hrDocuments = [];
    const options = { asOfDate, brevetIds: ['urgent'] };
    expect(buildBrevetReport(data, options).sections).toMatchObject([{ items: [{ value: '0' }, { value: '0' }, { value: '0' }] }]);
    data.warnings.push('Documents RH : source inaccessible ou indisponible pour ce profil.');
    expect(buildBrevetReport(data, options)).toMatchObject({ sections: [], message: expect.stringContaining('indisponibles') });
    expect(() => buildBrevetReport(data, { brevetIds: [] })).toThrow(/au moins un indicateur/);
  });

  it('restricts the PDF to authorized staff and hides all medical breakdowns when access is denied', () => {
    const data = snapshot();
    data.brevet = { people: [data.people[0]], hrDocuments: data.hrDocuments, canReadMedical: false };
    const options = { asOfDate, brevetIds: ['effectif', 'revalidation', 'conformite'] };
    const { sections } = buildBrevetReport(data, options);
    expect(sections.map(({ title }) => title)).toEqual(['Effectif RH', 'À revalider']);
    expect(sections[0]).toMatchObject({ items: [{ value: '1' }, { value: '0' }, { value: '1' }, { value: '0' }] });
    expect(sections[1]).toMatchObject({ items: [{ value: '1' }, { value: '1' }] });
    const doc = new jsPDF();
    const text = vi.spyOn(doc, 'text');
    drawBrevetPdf(doc, report, data, options, assets);
    expect(text.mock.calls.map(([value]) => value).join(' ')).not.toMatch(/visites médicales|conformité médicale/i);
  });

  it('fits ten sections and a full comment on one portrait page with its custom title', async () => {
    const doc = new jsPDF();
    const text = vi.spyOn(doc, 'text');
    const blob = drawBrevetPdf(doc, report, snapshot(), {
      asOfDate: '2026-12-31', pageTitles: { 'hr-brevets:0': 'Bilan équipe' }, brevetComment: 'W'.repeat(597) + 'FIN', omitPageNumbers: true,
    }, assets);
    const pdf = await PDFDocument.load(await blob.arrayBuffer());
    const [page] = pdf.getPages();
    expect(page.getHeight()).toBeGreaterThan(page.getWidth());
    expect(pdf.getPageCount()).toBe(1);
    const drawn = text.mock.calls.map(([value]) => value).join(' ');
    expect(drawn).toContain('Bilan équipe');
    expect(drawn).toContain('Juin');
    expect(drawn).toContain('Juil');
    expect(drawn).toContain('Commentaire général');
    expect(drawn).toContain('FIN');
    expect(text.mock.calls.every(([, x, y]) => x >= 14 && x <= 196 && y >= 10 && y <= 283)).toBe(true);
  });

  it('omits empty comments and unselected diagrams', () => {
    const doc = new jsPDF();
    const text = vi.spyOn(doc, 'text');
    drawBrevetPdf(doc, report, snapshot(), { asOfDate, brevetComment: ' ', brevetIds: ['effectif'] }, assets);
    const drawn = text.mock.calls.map(([value]) => value).join(' ');
    expect(drawn).toContain('Effectif RH');
    expect(drawn).not.toContain('Commentaire');
    expect(drawn).not.toContain('Sorties tous contrats');
  });
});
