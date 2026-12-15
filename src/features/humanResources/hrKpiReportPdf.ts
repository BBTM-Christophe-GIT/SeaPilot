import type { jsPDF } from 'jspdf';
import type { buildHrAgePyramid } from './hrAgePyramidModel';

interface Metric {
  label: string;
  value: string;
  detail?: string;
}

interface CountPoint {
  label: string;
  count: number;
}

export type HrKpiReportSection = { title: string } & (
  | { kind: 'metrics'; items: readonly Metric[] }
  | { kind: 'trend'; periodLabel: string; points: readonly CountPoint[] }
  | { kind: 'functions'; groups: readonly CountPoint[] }
  | { kind: 'age'; model: ReturnType<typeof buildHrAgePyramid> }
);

export interface HrKpiReportData {
  asOf: string;
  scope: readonly string[];
  sections: readonly HrKpiReportSection[];
}

interface Bounds { x: number; y: number; width: number; height: number }
type MetricSection = Extract<HrKpiReportSection, { kind: 'metrics' }>;
type ChartSection = Exclude<HrKpiReportSection, MetricSection>;

const MARGIN = 12;
const GAP = 4;
const INSET = 5;
const REPORT_TITLE = 'Ressources Humaines';
const COLORS = {
  ink: '#111827',
  muted: '#536276',
  border: '#d8e0ea',
  track: '#edf2f7',
  blue: '#0c5598',
  purple: '#7050a2',
};
const integerFormat = new Intl.NumberFormat('fr-FR');
const percentFormat = new Intl.NumberFormat('fr-FR', { style: 'percent', maximumFractionDigits: 1 });
const dateFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' });

function text(value: string) {
  return value.replace(/[\u00a0\u202f]/g, ' ').replace(/[\u2010-\u2015\u2212]/g, '-');
}

function font(doc: jsPDF, size: number, color = COLORS.ink, style: 'normal' | 'bold' = 'normal') {
  doc.setFont('helvetica', style);
  doc.setFontSize(size);
  doc.setTextColor(color);
}

function fitText(doc: jsPDF, value: string, width: number) {
  let line = text(value);
  if (doc.getTextWidth(line) <= width) return line;
  while (line && doc.getTextWidth(line + '…') > width) line = line.slice(0, -1);
  return line.trimEnd() + '…';
}

function textLines(doc: jsPDF, value: string, width: number, maxLines: number): string[] {
  const lines = (doc.splitTextToSize(text(value), width) as string[]);
  if (lines.length <= maxLines) return lines;
  return [...lines.slice(0, maxLines - 1), fitText(doc, lines.slice(maxLines - 1).join(' '), width)];
}

function drawLines(doc: jsPDF, lines: readonly string[], x: number, y: number, leading: number) {
  lines.forEach((line, index) => doc.text(line, x, y + leading * index));
}

function panel(doc: jsPDF, bounds: Bounds, fill = '#ffffff') {
  doc.setDrawColor(COLORS.border);
  doc.setFillColor(fill);
  doc.setLineWidth(0.2);
  doc.roundedRect(bounds.x, bounds.y, bounds.width, bounds.height, 2, 2, 'FD');
}

function measureMetric(doc: jsPDF, section: MetricSection, width: number) {
  const [primary, ...items] = section.items;
  const usableWidth = width - 2 * INSET;
  font(doc, 10.5, COLORS.ink, 'bold');
  const title = textLines(doc, section.title, usableWidth, 2);
  font(doc, 7.5, COLORS.muted);
  const captionText = primary
    ? [primary.label === section.title ? '' : primary.label, primary.detail].filter(Boolean).join(' · ')
    : '';
  const caption = captionText ? textLines(doc, captionText, usableWidth, 3) : [];
  const rowLabelWidth = usableWidth - 15;
  const rows = items.map(({ label, value, detail }) => ({
    label: textLines(doc, [label, detail].filter(Boolean).join(' · '), rowLabelWidth, 2),
    value: text(value),
  }));
  return {
    title,
    main: primary ? text(primary.value) : 'n.d.',
    caption,
    rows,
    height: 21 + (title.length - 1) * 4.15 + caption.length * 3.25
      + rows.reduce((total, item) => total + 4.15 + (item.label.length - 1) * 3.25, 0),
  };
}

export function drawHrMetrics(
  doc: jsPDF, metrics: readonly MetricSection[], y: number, width: number, hasCharts: boolean,
  { columns = 4, margin = MARGIN } = {},
) {
  for (let index = 0; index < metrics.length; index += columns) {
    const row = metrics.slice(index, index + columns);
    const cardWidth = (width - GAP * (row.length - 1)) / row.length;
    const cards = row.map((section) => measureMetric(doc, section, cardWidth));
    const height = Math.max(hasCharts ? 26 : 37, ...cards.map((card) => card.height));
    cards.forEach((card, item) => {
      const x = margin + item * (cardWidth + GAP);
      const left = x + INSET;
      const right = x + cardWidth - INSET;
      panel(doc, { x, y, width: cardWidth, height });
      doc.setFillColor(COLORS.blue);
      doc.rect(left, y + 3.2, 6, 0.4, 'F');
      font(doc, 10.5, COLORS.ink, 'bold');
      drawLines(doc, card.title, left, y + 8, 4.15);
      const valueY = y + 16 + (card.title.length - 1) * 4.15;
      font(doc, hasCharts ? 18.5 : 21, COLORS.blue, 'bold');
      doc.text(card.main, left, valueY);
      let lineY = valueY + 3.9;
      if (card.caption.length) {
        font(doc, 7.5, COLORS.muted);
        drawLines(doc, card.caption, left, lineY, 3.25);
        lineY += card.caption.length * 3.25;
      }
      for (const line of card.rows) {
        doc.setDrawColor(COLORS.border);
        doc.setLineWidth(0.15);
        doc.line(left, lineY - 2.6, right, lineY - 2.6);
        font(doc, 7.5, COLORS.muted);
        drawLines(doc, line.label, left, lineY + 0.35, 3.25);
        font(doc, 8, COLORS.ink, 'bold');
        doc.text(line.value, right, lineY + 0.35, { align: 'right' });
        lineY += 4.15 + (line.label.length - 1) * 3.25;
      }
    });
    y += height + GAP;
  }
  return y;
}

function drawChartTitle(doc: jsPDF, bounds: Bounds, title: string) {
  panel(doc, bounds);
  font(doc, 11, COLORS.ink, 'bold');
  const heading = textLines(doc, title, bounds.width - 2 * INSET, 2);
  drawLines(doc, heading, bounds.x + INSET, bounds.y + 7.6, 4.2);
  return bounds.y + 7.6 + (heading.length - 1) * 4.2;
}

function drawEmpty(doc: jsPDF, bounds: Bounds, belowTitle: number, message: string) {
  font(doc, 8, COLORS.muted);
  drawLines(doc, textLines(doc, message, bounds.width - 2 * INSET, 2), bounds.x + INSET, belowTitle + 8, 4);
}

function drawTrend(doc: jsPDF, bounds: Bounds, section: Extract<ChartSection, { kind: 'trend' }>, titleY: number) {
  if (!section.points.length) {
    drawEmpty(doc, bounds, titleY, 'Aucune donnée sur la période sélectionnée.');
    return;
  }
  const { points } = section;
  const currentCount = points[points.length - 1].count;
  const change = currentCount - points[0].count;
  const dateText = section.periodLabel + ' · Périmètre RH autorisé';
  const summary = integerFormat.format(currentCount) + ' en fin de période · ' +
    (change >= 0 ? '+' : '') + integerFormat.format(change) + ' sur la période';
  const left = bounds.x + INSET;
  const right = bounds.x + bounds.width - INSET;
  font(doc, 7.3, COLORS.muted);
  doc.text(fitText(doc, dateText, right - left), left, titleY + 5);
  font(doc, 7.6, COLORS.blue, 'bold');
  doc.text(fitText(doc, summary, right - left), left, titleY + 9.1);

  const graphLeft = left + 8;
  const graphTop = titleY + 18;
  const graphBottom = bounds.y + bounds.height - 11;
  const graphHeight = graphBottom - graphTop;
  const slot = (right - graphLeft) / points.length;
  const maximum = Math.max(1, ...points.map((point) => point.count));
  const step = Math.max(1, Math.ceil(maximum / 4));
  const scale = Math.ceil(maximum / step) * step;
  for (let tick = 0; tick <= scale; tick += step) {
    const tickY = graphBottom - tick * graphHeight / scale;
    doc.setLineWidth(0.16);
    doc.setDrawColor(COLORS.border);
    doc.line(graphLeft, tickY, right, tickY);
    font(doc, 6.7, COLORS.muted);
    doc.text(text(integerFormat.format(tick)), graphLeft - 1.7, tickY + 0.7, { align: 'right' });
  }

  const plotted = points.map(({ count }, index) => ({
    x: graphLeft + (index + 0.5) * slot,
    y: graphBottom - count * graphHeight / scale,
  }));
  doc.setDrawColor(COLORS.blue);
  doc.setLineWidth(0.58);
  for (let i = 1; i < plotted.length; i++) {
    doc.line(plotted[i - 1].x, plotted[i - 1].y, plotted[i].x, plotted[i].y);
  }
  const labelFrequency = Math.ceil(4.7 / slot);
  plotted.forEach(({ x, y }, index) => {
    doc.setFillColor(COLORS.blue);
    doc.circle(x, y, 0.8, 'F');
    if (index % labelFrequency !== 0 && index !== points.length - 1) return;
    const point = points[index];
    font(doc, 6.9, COLORS.ink, 'bold');
    doc.text(text(integerFormat.format(point.count)), x, y - 2, { align: 'center' });
    font(doc, 6.5, COLORS.muted);
    // Keep June and July distinct ("Juin" / "Juil") even in a half-width chart.
    doc.text(fitText(doc, point.label.replace(/\.$/, ''), Math.max(5.3, slot - 0.4)), x, graphBottom + 5, { align: 'center' });
  });
}

function drawFunctions(doc: jsPDF, bounds: Bounds, section: Extract<ChartSection, { kind: 'functions' }>, titleY: number, minRowHeight: number) {
  const { groups } = section;
  if (!groups.length) {
    drawEmpty(doc, bounds, titleY, 'Aucune fonction pour les filtres actifs.');
    return;
  }
  const total = groups.reduce((sum, { count }) => sum + count, 0);
  const left = bounds.x + INSET;
  const right = bounds.x + bounds.width - INSET;
  const start = titleY + 12;
  const room = bounds.y + bounds.height - INSET - start;
  const maxRows = Math.max(1, Math.floor(room / minRowHeight));
  let rows = groups;
  if (groups.length > maxRows) {
    const ranked = [...groups].sort((a, b) => b.count - a.count);
    const others = ranked.slice(maxRows - 1);
    rows = [
      ...ranked.slice(0, maxRows - 1),
      { label: 'Autres fonctions (' + others.length + ')', count: others.reduce((sum, { count }) => sum + count, 0) },
    ];
  }
  const maximum = Math.max(1, ...rows.map((group) => group.count));
  const rowHeight = Math.min(9, room / rows.length);
  const labelWidth = (right - left) * 0.54;
  const barWidth = right - left - labelWidth - 11;
  const barX = left + labelWidth + 2;
  font(doc, 7.4, COLORS.muted);
  doc.text(text(integerFormat.format(total) + (total === 1 ? ' personne' : ' personnes')), left, titleY + 5);
  rows.forEach((row, index) => {
    const y = start + rowHeight * (index + 0.5);
    font(doc, 8, COLORS.ink);
    doc.text(fitText(doc, row.label, labelWidth), left, y + 0.9);
    doc.setFillColor(COLORS.track);
    doc.rect(barX, y - 1.2, barWidth, 2.4, 'F');
    if (row.count > 0) {
      doc.setFillColor(COLORS.blue);
      doc.rect(barX, y - 1.2, barWidth * row.count / maximum, 2.4, 'F');
    }
    font(doc, 8, COLORS.ink, 'bold');
    doc.text(text(integerFormat.format(row.count)), right, y + 0.9, { align: 'right' });
  });
}

function drawAge(doc: jsPDF, bounds: Bounds, section: Extract<ChartSection, { kind: 'age' }>, titleY: number) {
  const { bands, totals, population, maxCount, unknownAge, unknownSexWithAge } = section.model;
  if (!population) {
    drawEmpty(doc, bounds, titleY, 'Aucun collaborateur en poste pour les filtres actifs.');
    return;
  }
  const breakdown = [
    { label: 'Hommes', count: totals.men, color: COLORS.blue },
    { label: 'Femmes', count: totals.women, color: COLORS.purple },
    ...(totals.unknownSex ? [{ label: 'Sexe non renseigné', count: totals.unknownSex, color: COLORS.muted }] : []),
  ];
  const left = bounds.x + INSET;
  const usableWidth = bounds.width - 2 * INSET;
  const sideBySide = bounds.width >= 146;
  const plotWidth = sideBySide ? usableWidth * 0.62 : usableWidth;
  const center = left + plotWidth / 2;
  const footY = bounds.y + bounds.height - 4.8;
  const shareY = sideBySide ? titleY + 13 : footY - 12.2;
  const plotY = titleY + 7.2;
  const plotBottom = sideBySide ? footY - 8 : shareY - 5;
  const rowHeight = Math.min(10, (plotBottom - plotY - 3) / bands.length);

  if (maxCount > 0) {
    const axisGap = 13.5;
    font(doc, 7, COLORS.ink, 'bold');
    const countSpace = Math.max(5.3, doc.getTextWidth(text(integerFormat.format(maxCount))) + 1.9);
    const trackWidth = plotWidth / 2 - axisGap - countSpace;
    const leftEnd = center - axisGap;
    const rightStart = center + axisGap;
    font(doc, 7.3, COLORS.muted, 'bold');
    doc.text('Hommes', leftEnd - trackWidth / 2, plotY, { align: 'center' });
    doc.text('Âge', center, plotY, { align: 'center' });
    doc.text('Femmes', rightStart + trackWidth / 2, plotY, { align: 'center' });
    bands.forEach(({ label, men, women }, index) => {
      const y = plotY + 3 + (index + 0.5) * rowHeight;
      const menWidth = trackWidth * men / maxCount;
      const womenWidth = trackWidth * women / maxCount;
      doc.setFillColor(COLORS.track);
      doc.rect(leftEnd - trackWidth, y - 1.1, trackWidth, 2.2, 'F');
      doc.rect(rightStart, y - 1.1, trackWidth, 2.2, 'F');
      if (menWidth > 0) {
        doc.setFillColor(COLORS.blue);
        doc.rect(leftEnd - menWidth, y - 1.1, menWidth, 2.2, 'F');
      }
      if (womenWidth > 0) {
        doc.setFillColor(COLORS.purple);
        doc.rect(rightStart, y - 1.1, womenWidth, 2.2, 'F');
      }
      font(doc, 7, COLORS.ink);
      doc.text(fitText(doc, label, axisGap * 2 - 1.5), center, y + 0.8, { align: 'center' });
      font(doc, 7, COLORS.ink, 'bold');
      doc.text(text(integerFormat.format(men)), left + countSpace - 1.2, y + 0.8, { align: 'right' });
      doc.text(text(integerFormat.format(women)), left + plotWidth - countSpace + 1.2, y + 0.8);
    });
  } else {
    font(doc, 8, COLORS.muted);
    drawLines(doc, textLines(doc, 'Aucun collaborateur avec un âge et un sexe renseignés.', plotWidth - 2, 2), left, plotY + 2, 4);
  }

  const shareX = sideBySide ? left + plotWidth + 6 : left;
  const shareWidth = sideBySide ? usableWidth - plotWidth - 6 : usableWidth;
  doc.setDrawColor(COLORS.border);
  doc.setLineWidth(0.18);
  doc.line(shareX, shareY - 3.5, shareX + shareWidth, shareY - 3.5);
  if (sideBySide) {
    font(doc, 9, COLORS.ink, 'bold');
    doc.text('Répartition de l’effectif', shareX, shareY + 1);
  }
  breakdown.forEach(({ label, count, color }, index) => {
    const x = sideBySide ? shareX : shareX + index * shareWidth / breakdown.length;
    const y = sideBySide ? shareY + 8 + index * 10 : shareY;
    const labelWidth = sideBySide ? shareWidth - 22 : shareWidth / breakdown.length - 3;
    const figures = text(integerFormat.format(count) + ' · ' + percentFormat.format(count / population));
    doc.setFillColor(color);
    doc.circle(x + 0.9, y - 0.7, 0.75, 'F');
    font(doc, sideBySide ? 8.1 : 7.1, COLORS.muted);
    doc.text(fitText(doc, label, labelWidth), x + 2.7, y);
    font(doc, sideBySide ? 9.5 : 8.1, COLORS.ink, 'bold');
    if (sideBySide) doc.text(figures, shareX + shareWidth, y, { align: 'right' });
    else doc.text(figures, x + 2.7, y + 4.2);
  });

  const notes = [
    'Sur ' + integerFormat.format(population) + (population === 1 ? ' personne' : ' personnes'),
    ...(unknownAge > 0 ? ['Âge non disponible : ' + integerFormat.format(unknownAge)] : []),
    ...(unknownSexWithAge > 0 ? ['Âge connu et sexe non renseigné : ' + integerFormat.format(unknownSexWithAge)] : []),
  ];
  font(doc, 6.9, COLORS.muted);
  const lines = textLines(doc, notes.join(' · '), usableWidth, 2);
  drawLines(doc, lines, left, footY - (lines.length - 1) * 3, 3);
}

export function drawHrChart(doc: jsPDF, bounds: Bounds, section: ChartSection, { minRowHeight = 5.4 } = {}) {
  const titleY = drawChartTitle(doc, bounds, section.title);
  if (section.kind === 'trend') drawTrend(doc, bounds, section, titleY);
  else if (section.kind === 'functions') drawFunctions(doc, bounds, section, titleY, minRowHeight);
  else drawAge(doc, bounds, section, titleY);
}

async function loadReportLogo(): Promise<Uint8Array> {
  const response = await fetch('/bbtm-report-logo.png');
  if (!response.ok) throw new Error('Impossible de charger le logo BBTM.');
  return new Uint8Array(await response.arrayBuffer());
}

export async function buildHrKpiReportPdf(report: HrKpiReportData, logoBytes?: Uint8Array): Promise<Blob> {
  if (!report.sections.length) throw new Error('Sélectionnez au moins un indicateur.');
  const [{ jsPDF }, logo] = await Promise.all([import('jspdf'), logoBytes ?? loadReportLogo()]);
  const doc = new jsPDF({ compress: true, format: 'a4', orientation: 'landscape', unit: 'mm', putOnlyUsedFonts: true });
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const contentWidth = width - 2 * MARGIN;
  const date = dateFormat.format(new Date(report.asOf + 'T00:00:00Z'));
  doc.setProperties({ title: REPORT_TITLE, subject: 'Indicateurs RH au ' + date, author: 'BBTM', creator: 'SeaPilot' });

  const dimensions = doc.getImageProperties(logo);
  const logoScale = Math.min(23 / dimensions.width, 18 / dimensions.height);
  doc.setFillColor(COLORS.blue);
  doc.rect(0, 0, width, 2, 'F');
  doc.addImage(logo, 'PNG', MARGIN, 8, dimensions.width * logoScale, dimensions.height * logoScale);
  const titleX = MARGIN + 28;
  font(doc, 8, COLORS.blue, 'bold');
  doc.text('BBTM · RH / BREVETS', titleX, 11.4);
  font(doc, 22, COLORS.ink, 'bold');
  doc.text(REPORT_TITLE, titleX, 21);
  font(doc, 9, COLORS.muted);
  doc.text('Situation au ' + date, width - MARGIN, 21, { align: 'right' });
  doc.setDrawColor(COLORS.border);
  doc.setLineWidth(0.22);
  doc.line(MARGIN, 29, width - MARGIN, 29);

  let y = 33;
  if (report.scope.length) {
    font(doc, 7.8, COLORS.ink, 'bold');
    const caption = 'Filtres de la liste RH';
    const scopeStart = MARGIN + INSET + doc.getTextWidth(caption) + 5;
    font(doc, 7.8, COLORS.muted);
    const lines = textLines(doc, report.scope.join(' · '), width - MARGIN - INSET - scopeStart, 2);
    const scopeHeight = 5.4 + lines.length * 3.6;
    panel(doc, { x: MARGIN, y, width: contentWidth, height: scopeHeight }, '#f5f8fb');
    font(doc, 7.8, COLORS.ink, 'bold');
    doc.text(caption, MARGIN + INSET, y + 5.5);
    font(doc, 7.8, COLORS.muted);
    drawLines(doc, lines, scopeStart, y + 5.5, 3.6);
    y += scopeHeight + GAP;
  }

  const metrics = report.sections.filter((section) => section.kind === 'metrics');
  const charts = report.sections.filter((section) => section.kind !== 'metrics');
  y = drawHrMetrics(doc, metrics, y, contentWidth, charts.length > 0);
  const chartHeight = height - 17 - y;
  const chartWidth = (contentWidth - GAP * (charts.length - 1)) / Math.max(1, charts.length);
  charts.forEach((section, index) => {
    drawHrChart(doc, { x: MARGIN + index * (chartWidth + GAP), y, width: chartWidth, height: chartHeight }, section);
  });

  doc.setDrawColor(COLORS.border);
  doc.line(MARGIN, height - 12, width - MARGIN, height - 12);
  font(doc, 7.5, COLORS.muted);
  doc.text('1 / 1', width - MARGIN, height - 7, { align: 'right' });
  return doc.output('blob');
}
