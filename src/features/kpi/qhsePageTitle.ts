import type { jsPDF } from 'jspdf';
import type { QhseReportDefinition } from './qhseReportCatalog';
import type { QhseReportOptions } from './qhseReportData';

export function qhsePageTitle(report: QhseReportDefinition, index: number, options: QhseReportOptions) {
  return options.pageTitles?.[report.id + ':' + index]?.trim() || report.title;
}

/** Keep the header height constant so renaming never moves content to another physical page. */
export function drawQhsePageTitle(doc: jsPDF, report: QhseReportDefinition, options: QhseReportOptions, clean: (value: string) => string) {
  const title = clean(qhsePageTitle(report, doc.getCurrentPageInfo().pageNumber - 1, options));
  doc.setFont('helvetica', 'bold').setFontSize(14).setTextColor(18, 96, 130);
  doc.setFontSize(Math.min(14, 14 * 153 / Math.max(doc.getTextWidth(title), 1)));
  doc.text(title, 42, 14);
}
