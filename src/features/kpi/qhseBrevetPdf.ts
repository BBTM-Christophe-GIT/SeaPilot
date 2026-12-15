import type { jsPDF } from 'jspdf';
import { formatHrMetric } from '../humanResources/hrKpiReportData';
import { drawHrChart, drawHrMetrics } from '../humanResources/hrKpiReportPdf';
import { buildBrevetReport, type BrevetExits } from './qhseBrevetReport';
import { consumptionYears } from './qhseConsumption';
import { drawQhsePageTitle } from './qhsePageTitle';
import type { QhseReportDefinition } from './qhseReportCatalog';
import type { QhseReportOptions, QhseReportSnapshot } from './qhseReportData';

const LEFT = 14;
const WIDTH = 182;
const GAP = 4;
const INK = '#111827';
const MUTED = '#536276';
const BLUE = '#0c5598';
const LINE = '#d8e0ea';

function font(doc: jsPDF, size: number, color = MUTED, bold = false) {
  doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size).setTextColor(color);
}

interface Bounds { x: number; y: number; width: number; height: number }

function drawExits(doc: jsPDF, { x, y, width, height }: Bounds, section: BrevetExits) {
  const { breakdown, rate } = section;
  const left = x + 5;
  doc.setDrawColor(LINE).setLineWidth(0.2).roundedRect(x, y, width, height, 2, 2);
  font(doc, 11, INK, true);
  doc.text(section.title, left, y + 7.6);
  font(doc, 7.5, BLUE, true);
  doc.text(`${section.period}  ·  ${formatHrMetric(rate.rate)} %`, left, y + 12.1);
  font(doc, 7.5);
  doc.text(`${rate.departures} sortie${rate.departures > 1 ? 's' : ''}  ·  Effectif moyen ${formatHrMetric(rate.averageHeadcount, 2)}`, left, y + 15.9);

  const firstWidth = (width - 15) * 0.39;
  const maxRows = Math.max(1, Math.floor((height - 29) / 3));
  function column(title: string, start: number, columnWidth: number, items: typeof breakdown.byContract) {
    font(doc, 7.6, INK, true);
    doc.text(title, start, y + 20.6);
    doc.setDrawColor(LINE).line(start, y + 22, start + columnWidth, y + 22);
    font(doc, 7.2);
    if (!items.length) doc.text('Aucune sortie', start, y + 25.5);
    const rows = items.length <= maxRows ? items : [
      ...items.slice(0, maxRows - 1),
      { label: `Autres (${items.length - maxRows + 1})`, count: items.slice(maxRows - 1).reduce((sum, item) => sum + item.count, 0) },
    ];
    rows.forEach(({ label, count }, index) => {
      const rowY = y + 25.5 + index * Math.min(5, (height - 29) / rows.length);
      const value = String(count);
      const room = columnWidth - doc.getTextWidth(value) - 2;
      let caption = label;
      if (doc.getTextWidth(caption) > room) {
        while (caption && doc.getTextWidth(caption + '…') > room) caption = caption.slice(0, -1);
        caption += '…';
      }
      doc.text(caption, start, rowY);
      doc.text(value, start + columnWidth, rowY, { align: 'right' });
    });
  }
  column('Par contrat', left, firstWidth, breakdown.byContract);
  column('Par cause', left + firstWidth + 5, width - 15 - firstWidth, breakdown.byReason);
  if (breakdown.missingContractPeople > 0) {
    font(doc, 6.9);
    doc.text(`Contrat non renseigné pour ${breakdown.missingContractPeople} sur ${breakdown.populationSize}.`, left, y + height - 3.5);
  }
}

export function drawBrevetPdf(
  doc: jsPDF, report: QhseReportDefinition, input: QhseReportSnapshot, options: QhseReportOptions,
  assets: { logo(): void; clean(value: string): string },
): Blob {
  const { sections, asOf, message } = buildBrevetReport(input, options);
  const { scope } = input;
  assets.logo();
  drawQhsePageTitle(doc, report, options, assets.clean);
  font(doc, 8);
  doc.text(report.family, 42, 23);
  font(doc, 9, BLUE, true);
  const years = consumptionYears(input);
  doc.text(years.length > 10 ? `${years.length} années sélectionnées` : years.join(', '), 196, 23, { align: 'right' });
  font(doc, 7.5);
  const vessels = scope.vesselNames?.join(', ') || scope.vesselName || 'Tous les navires';
  const projects = scope.projectNames?.join(', ') || scope.projectName || 'Tous les projets';
  const scopeText = assets.clean(`${vessels}  ·  ${projects}`);
  const summary = doc.getTextWidth(scopeText) <= WIDTH ? scopeText
    : `Navires sélectionnés (${scope.vesselIds?.length || 'tous'})  ·  Projets sélectionnés (${scope.projectIds?.length || 'tous'})`;
  doc.text(summary, LEFT, 31);
  doc.text(`Situation RH et documents au ${asOf.split('-').reverse().join('/')}`, LEFT, 35.5);
  let top = 40;
  if (message) {
    font(doc, 8, '#935307', true);
    doc.text(message, LEFT, top + 2);
    top += 7;
  }
  const metrics = sections.filter((section) => section.kind === 'metrics');
  const charts = sections.filter((section) => section.kind !== 'metrics');
  top = drawHrMetrics(doc, metrics, top, WIDTH, Boolean(charts.length), { columns: 3, margin: LEFT });

  // Reserve the comment before sizing charts. Reflow manual breaks instead of clipping the text.
  const comment = assets.clean(options.brevetComment?.trim().replace(/\s+/g, ' ') || '');
  let bottom = 283;
  if (comment) {
    let size = 8;
    font(doc, size);
    let lines = doc.splitTextToSize(comment, WIDTH) as string[];
    while (lines.length > 9 && size > 6.5) {
      size -= 0.25;
      font(doc, size);
      lines = doc.splitTextToSize(comment, WIDTH) as string[];
    }
    bottom -= 10 + lines.length * 3.4;
    font(doc, 9, BLUE, true);
    doc.text('Commentaire général', LEFT, bottom + 7);
    font(doc, size, INK);
    lines.forEach((line, index) => doc.text(line, LEFT, bottom + 12 + index * 3.4));
  }

  const rows = Math.ceil(charts.length / 2);
  const height = Math.min(125, (bottom - top - GAP * (rows - 1)) / Math.max(1, rows));
  for (let row = 0; row < rows; row++) {
    const pair = charts.slice(2 * row, 2 * row + 2);
    const width = pair.length === 2 ? (WIDTH - GAP) / 2 : WIDTH;
    pair.forEach((chart, index) => {
      const bounds = { x: LEFT + index * (width + GAP), y: top + row * (height + GAP), width, height };
      if (chart.kind === 'exits') drawExits(doc, bounds, chart);
      else drawHrChart(doc, bounds, chart, { minRowHeight: 3.8 });
    });
  }
  if (!options.omitPageNumbers) {
    font(doc, 6);
    doc.text('1', 196, 290, { align: 'right' });
  }
  return doc.output('blob');
}
