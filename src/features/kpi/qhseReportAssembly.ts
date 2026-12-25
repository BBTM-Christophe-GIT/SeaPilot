import { qhsePageTitle } from './qhsePageTitle';
import type { QhseReportDefinition } from './qhseReportCatalog';
import type { QhseReportOptions, QhseReportSnapshot } from './qhseReportData';
import { buildQhseReportPdf } from './qhseReportPdf';

export interface PreparedQhsePage { id: string; reportId: string; reportTitle: string; processTitle?: string; sourceIndex: number; documentIndex: number; number: number }
export interface PreparedQhseReport { radar?: QhseReportSnapshot['radar']; pages: PreparedQhsePage[]; documents: Uint8Array[]; indexContext?: { report: QhseReportDefinition; snapshot: QhseReportSnapshot; options: QhseReportOptions } }

function contentsRows(pages: PreparedQhsePage[], options: QhseReportOptions) {
  const seen = new Set<string>();
  return pages.flatMap((page, index) => {
    if (page.reportId === 'menu') return [];
    if (!page.processTitle && seen.has(page.reportId) && !options.pageTitles?.[page.id]?.trim()) return [];
    seen.add(page.reportId);
    return [{ title: page.reportTitle, page: index + 1 }];
  });
}

export async function prepareQhseReport(
  reports: readonly QhseReportDefinition[], snapshot: QhseReportSnapshot, options: QhseReportOptions,
  progress?: (done: number, total: number) => void,
): Promise<PreparedQhseReport> {
  const { PDFDocument } = await import('pdf-lib');
  const prepared: PreparedQhseReport = { pages: [], documents: [], radar: snapshot.radar };
  // Lay out the index last. Its size depends on the number of process sheets, including continuations.
  const order = Array.from(reports.entries()).sort(([, a], [, b]) => Number(a.id === 'menu') - Number(b.id === 'menu'));
  for (const [step, [documentIndex, report]] of order.entries()) {
    const processTitles: string[] = [];
    let previous = '';
    let part = 0;
    const print: QhseReportOptions = { ...options, omitPageNumbers: true };
    if (report.id === 'kpi-processes') {
      print.onKpiPage = (index, label) => {
        part = previous === label ? part + 1 : 1;
        previous = label;
        processTitles[index] = part > 1 ? `${label} · suite ${part}` : label;
        options.onKpiPage?.(index, label);
      };
    }
    if (report.id === 'menu') {
      prepared.indexContext = { report, snapshot, options };
      print.contents = contentsRows(prepared.pages, options).map(({ title, page }) => ({
        title, page: page + Number(prepared.pages[page - 1].documentIndex > documentIndex),
      }));
    }
    const blob = await buildQhseReportPdf(report, snapshot, print);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const doc = await PDFDocument.load(bytes);
    prepared.documents[documentIndex] = bytes;
    for (let sourceIndex = 0; sourceIndex < doc.getPageCount(); sourceIndex++) {
      const id = `${report.id}:${sourceIndex}`;
      const processTitle = processTitles[sourceIndex];
      const reportTitle = options.pageTitles?.[id]?.trim() || processTitle || report.title;
      prepared.pages.push({ id, reportId: report.id, reportTitle, processTitle, sourceIndex, documentIndex, number: prepared.pages.length + 1 });
    }
    progress?.(step + 1, reports.length);
    // Let navigation and cancellation run between chapters on the non-worker fallback.
    if (typeof window !== 'undefined' && step < reports.length - 1) {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    }
  }
  prepared.pages.sort((a, b) => a.documentIndex - b.documentIndex);
  prepared.pages.forEach((page, i) => { page.number = i + 1; });
  return prepared;
}

/** Exact physical-page selection, preserving vector charts and numbering only the final export. */
export async function composeQhseReport(prepared: PreparedQhseReport, selectedIds: readonly string[]): Promise<Blob> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const selected = new Set(selectedIds);
  const pages = prepared.pages.filter((p) => selected.has(p.id));
  if (!pages.length) throw new Error('Sélectionnez au moins une page.');
  const output = await PDFDocument.create();
  const font = await output.embedFont(StandardFonts.Helvetica);
  const sources = await Promise.all(prepared.documents.map((bytes) => PDFDocument.load(bytes)));
  const indexPage = pages.find((page) => page.reportId === 'menu');
  if (indexPage && prepared.indexContext) {
    const { report, snapshot, options } = prepared.indexContext;
    const contents = contentsRows(pages, options);
    const blob = await buildQhseReportPdf(report, snapshot, { ...options, omitPageNumbers: true, contents });
    const index = await PDFDocument.load(await blob.arrayBuffer());
    const sheetCount = sources[indexPage.documentIndex].getPageCount();
    if (index.getPageCount() < sheetCount) {
      // Fewer entries after exclusions. Redistribute them across the physical index
      // pages already offered in the picker so that page IDs and numbers stay stable.
      const buildSheet = async (rows: typeof contents, i: number) => {
        const pageTitles = { 'menu:0': qhsePageTitle(report, i, options) };
        const sheet = await buildQhseReportPdf(report, snapshot, { ...options, omitPageNumbers: true, pageTitles, contents: rows });
        return PDFDocument.load(await sheet.arrayBuffer());
      };
      let spread = await PDFDocument.create();
      for (let i = 0; i < sheetCount; i++) {
        const rows = contents.slice(Math.ceil(i * contents.length / sheetCount), Math.ceil((i + 1) * contents.length / sheetCount));
        const source = await buildSheet(rows, i);
        if (source.getPageCount() > 1) {
          // A run of long labels may overflow an equal-size group. Keep the fully
          // paginated index in that case, with any spare selected sheets at the end.
          spread = index;
          while (spread.getPageCount() < sheetCount) {
            const empty = await buildSheet([], spread.getPageCount());
            const [sheet] = await spread.copyPages(empty, [0]);
            spread.addPage(sheet);
          }
          break;
        }
        const [copy] = await spread.copyPages(source, [0]);
        spread.addPage(copy);
      }
      sources[indexPage.documentIndex] = spread;
    } else sources[indexPage.documentIndex] = index;
  }
  for (const [index, page] of pages.entries()) {
    const [copied] = await output.copyPages(sources[page.documentIndex], [page.sourceIndex]);
    output.addPage(copied);
    const width = copied.getWidth();
    const label = String(index + 1);
    copied.drawText(label, { x: width - 14 * 72 / 25.4 - font.widthOfTextAtSize(label, 6), y: 7 * 72 / 25.4, size: 6, font, color: rgb(.31, .37, .44) });
  }
  output.setTitle('Rapport QHSE — sélection de pages'); output.setAuthor('BBTM'); output.setCreator('BBTM');
  const bytes = await output.save();
  return new Blob([new Uint8Array(bytes).buffer], { type: 'application/pdf' });
}
