import type { jsPDF } from 'jspdf';
import { parsePlanningDate } from './planningDates';
import type {
  PlanningPersonalPrintGroup,
  PlanningPersonalPrintMonth,
  PlanningPersonalPrintTone,
} from './planningPersonalPrintModel';

export interface PlanningPersonalPrintPdfInput {
  personName: string;
  startsOn: string;
  endsOn: string;
  months: PlanningPersonalPrintMonth[];
}

interface PrintColors {
  label: string;
  fill: string;
  accent: string;
  text: string;
}

// Keep the accents in sync with the planning grid. Light bands use less ink.
const TONES: Record<PlanningPersonalPrintTone, PrintColors> = {
  sea: { label: 'En mer', fill: '#D7F2E6', accent: '#15AB73', text: '#116045' },
  shore: { label: 'À terre', fill: '#FFF0C3', accent: '#F4C847', text: '#614706' },
  extra: { label: 'Extra', fill: '#D7EFF0', accent: '#087F8C', text: '#15545B' },
  rest: { label: 'Repos', fill: '#F8E2E2', accent: '#D94242', text: '#8B2930' },
  vacation: { label: 'Congés', fill: '#DEE4EE', accent: '#172033', text: '#25334D' },
  'paternity-leave': { label: 'Congés paternité', fill: '#DEE4EE', accent: '#172033', text: '#25334D' },
  training: { label: 'Formation', fill: '#DCE9FE', accent: '#276BE8', text: '#184C9F' },
  sick: { label: 'Arrêt de travail', fill: '#F8E2E2', accent: '#D94242', text: '#8B2930' },
  'sick-leave': { label: 'Arrêt maladie', fill: '#ECE2FC', accent: '#7C3AED', text: '#582894' },
  accident: { label: 'Accident du travail', fill: '#FBE8DA', accent: '#EA580C', text: '#873A16' },
  'absence-approved': { label: 'Absence approuvée', fill: '#DFF5E9', accent: '#13704D', text: '#0D563A' },
  'absence-requested': { label: 'Absence demandée', fill: '#FFF0C8', accent: '#A55F00', text: '#714100' },
  neutral: { label: 'Autre', fill: '#E4EBF3', accent: '#4B647E', text: '#354A62' },
};

const INK = '#162338';
const MUTED = '#536276';
const ACCENT = '#254E75';
const LINE = '#CCD6E1';
const HEADER_FILL = '#F0F4F8';
const WEEKEND_FILL = '#E8EDF2';
const OUTSIDE_MONTH_FILL = '#F0F2F4';
const MARGIN = 14;
const MONTH_WIDTH = 37;
const HEADER_HEIGHT = 8.5;
const MAX_TRACK_HEIGHT = 12.5;
const NOTE_FONT_SIZE = 7.5;
const NOTE_LINE_HEIGHT = 3.5;
const MAX_NOTE_LINES = 8;
const DAY_NUMBERS = Array.from({ length: 31 }, (_, index) => index + 1);
const PDF_POINT_MM = 25.4 / 72;
const MONTH_FORMATTER = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', month: 'long', year: 'numeric' });
const DATE_FORMATTER = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });

interface Bounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface LegendItem {
  label: string;
  accent: string;
  provisional?: boolean;
}

interface GroupText {
  lines: string[];
  size: number;
}

interface GroupLayout {
  group: PlanningPersonalPrintGroup;
  bounds: Bounds;
  text: GroupText | null;
}

interface RowLayout {
  month: PlanningPersonalPrintMonth;
  y: number;
  height: number;
  groups: GroupLayout[];
}

interface ReferenceLayout {
  label: string;
  number: number;
  lines: string[];
  row: number;
  x: number;
}

async function loadReportLogo(): Promise<Uint8Array | null> {
  try {
    const response = await fetch('/bbtm-report-logo.png');
    return response.ok ? new Uint8Array(await response.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function reportDate(value: string): string {
  return DATE_FORMATTER.format(parsePlanningDate(value)).replace(/^1 /, '1er ');
}

function drawBandAccent(pdf: jsPDF, color: string, { x, y, w, h }: Bounds, provisional: boolean): void {
  const top = y + Math.min(0.7, h * 0.19);
  pdf.setDrawColor(color).setLineWidth(Math.min(0.5, h * 0.13));
  if (provisional) pdf.setLineDashPattern([1, 0.65], 0);
  pdf.line(x + 0.8, top, x + w - 0.8, top);
  if (provisional) pdf.setLineDashPattern([], 0);
}

function drawHeader(pdf: jsPDF, input: PlanningPersonalPrintPdfInput, logo: Uint8Array | null, right: number): number {
  if (logo) pdf.addImage(logo, 'PNG', MARGIN, 8.5, 8.2, 8.2);
  pdf.setFont('helvetica', 'bold').setFontSize(13).setTextColor(INK);
  pdf.text('BBTM', MARGIN + (logo ? 11 : 0), 14.3);
  pdf.setFontSize(28);
  pdf.text('Planning individuel', MARGIN, 30);
  pdf.setFontSize(12).setTextColor(INK);
  pdf.text(`Du ${reportDate(input.startsOn)} au ${reportDate(input.endsOn)}`, right, 30, { align: 'right' });
  pdf.setFontSize(13).setTextColor(ACCENT);
  const personLines: string[] = pdf.splitTextToSize(input.personName, (right - MARGIN) / 2);
  const personWidth = pdf.getTextWidth(personLines[0] || '');
  pdf.text(personLines, MARGIN, 39);

  const groups = input.months.flatMap((month) => month.groups);
  const usedTones = new Set(groups.map((group) => group.tone));
  const legend: LegendItem[] = Object.entries(TONES)
    .filter(([tone]) => usedTones.has(tone as PlanningPersonalPrintTone))
    .map(([, { label, accent }]) => ({ label, accent }));
  if (groups.some((group) => group.provisional)) {
    legend.push({ label: 'Provisoire', accent: MUTED, provisional: true });
  }
  legend.push({ label: 'Week-ends', accent: WEEKEND_FILL });

  pdf.setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(MUTED);
  const items = legend.map((item) => ({ ...item, width: pdf.getTextWidth(item.label) + 10 }));
  const legendWidth = items.reduce((width, item) => width + item.width, -4);
  const placeBesidePerson = personLines.length === 1 && legendWidth + personWidth + 10 <= right - MARGIN;
  let x = placeBesidePerson ? right - legendWidth : MARGIN;
  let y = placeBesidePerson ? 39 : 38 + personLines.length * 5 + 2.5;
  for (const item of items) {
    if (x + item.width - 4 > right + 0.01) {
      x = MARGIN;
      y += 5.5;
    }
    const swatchTop = y - 2.6;
    pdf.setFillColor(item.provisional ? HEADER_FILL : item.accent).roundedRect(x, swatchTop, 4.2, 3.2, 0.65, 0.65, 'F');
    if (item.provisional) drawBandAccent(pdf, item.accent, { x, y: swatchTop, w: 4.2, h: 3.2 }, true);
    pdf.text(item.label, x + 5.8, y);
    x += item.width;
  }
  return y + 6.5;
}

function fitGroupText(pdf: jsPDF, label: string, { w, h }: Bounds): GroupText | null {
  const width = w - 1.4;
  // Prefer one readable line. Wrap within the band before resorting to a note.
  for (const wrap of [false, true]) {
    for (let size = 8.5; size >= 6.5; size -= 0.5) {
      pdf.setFontSize(size);
      const lines: string[] = wrap ? pdf.splitTextToSize(label, width) : [label];
      const textHeight = size * PDF_POINT_MM * (1 + (lines.length - 1) * 1.12);
      if (textHeight + 1 <= h && lines.every((line) => pdf.getTextWidth(line) <= width + 0.02)) {
        return { lines, size };
      }
    }
  }
  return null;
}

function layoutRows(
  pdf: jsPDF,
  months: PlanningPersonalPrintMonth[],
  bodyTop: number,
  bodyBottom: number,
  daysX: number,
  dayWidth: number,
): RowLayout[] {
  const trackCounts = months.map((month) => month.groups.reduce((count, group) => Math.max(count, group.track + 1), 1));
  const totalTracks = trackCounts.reduce((total, count) => total + count, 0);
  const trackHeight = Math.min(MAX_TRACK_HEIGHT, (bodyBottom - bodyTop) / totalTracks);
  let y = bodyTop;
  pdf.setFont('helvetica', 'bold');
  return months.map((month, index) => {
    const height = trackHeight * trackCounts[index];
    const groups = month.groups.map((group) => {
      const bounds = {
        x: daysX + (group.startDay - 1) * dayWidth + 0.45,
        y: y + group.track * trackHeight + Math.min(1.6, trackHeight * 0.12),
        w: (group.endDay - group.startDay + 1) * dayWidth - 0.9,
        h: trackHeight - Math.min(3.2, trackHeight * 0.24),
      };
      return { group, bounds, text: fitGroupText(pdf, group.label, bounds) };
    });
    const row = { month, y, height, groups };
    y += height;
    return row;
  });
}

function layoutReferences(pdf: jsPDF, rows: RowLayout[], width: number): ReferenceLayout[] {
  const labels = new Set(rows.flatMap((row) => row.groups.filter((group) => !group.text).map(({ group }) => group.label)));
  pdf.setFont('helvetica', 'normal').setFontSize(NOTE_FONT_SIZE);
  let x = 0;
  let row = 0;
  return Array.from(labels, (label, index) => {
    const number = index + 1;
    const text = `[${number}] ${label}`;
    const lines: string[] = pdf.splitTextToSize(text, width);
    const entryWidth = pdf.getTextWidth(lines[0]);
    if (x > 0 && (lines.length > 1 || x + entryWidth > width)) {
      x = 0;
      row += 1;
    }
    const entry = { label, number, lines, row, x };
    if (lines.length > 1) {
      x = 0;
      row += lines.length;
    } else {
      x += entryWidth + 6;
    }
    return entry;
  });
}

function drawBand(pdf: jsPDF, { group, bounds, text }: GroupLayout, reference?: ReferenceLayout): void {
  const colors = TONES[group.tone];
  const { x, y, w, h } = bounds;
  const radius = Math.min(0.9, h / 5);
  pdf.setFillColor(colors.fill).roundedRect(x, y, w, h, radius, radius, 'F');
  drawBandAccent(pdf, colors.accent, bounds, Boolean(group.provisional));
  pdf.setFont('helvetica', 'bold').setTextColor(colors.text);
  if (text) {
    const lineSpace = text.size * PDF_POINT_MM * 1.12;
    const firstLineY = y + h / 2 - (text.lines.length - 1) * lineSpace / 2 + 0.3;
    pdf.setFontSize(text.size);
    text.lines.forEach((value, index) => {
      pdf.text(value, x + w / 2, firstLineY + index * lineSpace, { align: 'center', baseline: 'middle' });
    });
  } else if (reference) {
    pdf.setFontSize(Math.min(7.5, (h - 0.5) / PDF_POINT_MM));
    pdf.text(`[${reference.number}]`, x + w / 2, y + h / 2 + 0.25, { align: 'center', baseline: 'middle' });
    if (reference.row + reference.lines.length > MAX_NOTE_LINES) {
      pdf.createAnnotation({ type: 'text', title: `Renvoi ${reference.number}`, contents: group.label, bounds });
    }
  }
}

function drawTable(
  pdf: jsPDF,
  rows: RowLayout[],
  references: ReferenceLayout[],
  tableTop: number,
  right: number,
  dayWidth: number,
): number {
  const daysX = MARGIN + MONTH_WIDTH;
  const bodyTop = tableTop + HEADER_HEIGHT;
  const lastRow = rows.at(-1);
  const tableBottom = lastRow ? lastRow.y + lastRow.height : bodyTop;

  pdf.setFillColor(HEADER_FILL).rect(MARGIN, tableTop, right - MARGIN, HEADER_HEIGHT, 'F');
  pdf.setFont('helvetica', 'bold').setFontSize(9).setTextColor(MUTED);
  pdf.text('Mois', MARGIN + 3.5, tableTop + 5.6);
  pdf.setTextColor(INK);
  DAY_NUMBERS.forEach((day) => {
    pdf.text(String(day), daysX + (day - 0.5) * dayWidth, tableTop + 5.6, { align: 'center' });
  });

  for (const { month, y, height } of rows) {
    const monthStart = parsePlanningDate(month.monthStart);
    pdf.setFillColor('#F7F9FB').rect(MARGIN, y, MONTH_WIDTH, height, 'F');
    pdf.setFontSize(10).setTextColor(INK);
    pdf.text(capitalize(MONTH_FORMATTER.format(monthStart)), MARGIN + 3.5, y + height / 2, { baseline: 'middle' });

    for (const day of DAY_NUMBERS) {
      const weekday = (monthStart.getUTCDay() + day - 1) % 7;
      if (day > month.daysInMonth || weekday === 0 || weekday === 6) {
        pdf.setFillColor(day > month.daysInMonth ? OUTSIDE_MONTH_FILL : WEEKEND_FILL);
        pdf.rect(daysX + (day - 1) * dayWidth, y, dayWidth, height, 'F');
      }
    }
  }

  pdf.setDrawColor(LINE).setLineWidth(0.19);
  pdf.rect(MARGIN, tableTop, right - MARGIN, tableBottom - tableTop);
  for (const row of rows) pdf.line(MARGIN, row.y, right, row.y);
  for (const day of DAY_NUMBERS) {
    const x = daysX + (day - 1) * dayWidth;
    pdf.line(x, tableTop, x, tableBottom);
  }

  const referenceByLabel = new Map(references.map((entry) => [entry.label, entry]));
  for (const row of rows) {
    for (const group of row.groups) drawBand(pdf, group, referenceByLabel.get(group.group.label));
  }
  return tableBottom;
}

function drawReferences(pdf: jsPDF, references: ReferenceLayout[], y: number): void {
  if (!references.length) return;
  const visible = references.filter((entry) => entry.row + entry.lines.length <= MAX_NOTE_LINES);
  pdf.setFont('helvetica', 'bold').setFontSize(8).setTextColor(INK);
  pdf.text('Renvois', MARGIN, y);
  pdf.setFont('helvetica', 'normal').setFontSize(NOTE_FONT_SIZE).setTextColor(MUTED);
  if (visible.length < references.length) {
    pdf.text('Les renvois complémentaires figurent dans les annotations du PDF.', MARGIN + 14, y);
  }
  for (const entry of visible) {
    entry.lines.forEach((line, index) => {
      pdf.text(line, MARGIN + entry.x, y + (entry.row + index + 1) * NOTE_LINE_HEIGHT);
    });
  }
}

export async function generatePlanningPersonalPrintPdf(input: PlanningPersonalPrintPdfInput): Promise<Blob> {
  const [{ jsPDF }, logo] = await Promise.all([import('jspdf'), loadReportLogo()]);
  const pdf = new jsPDF({ orientation: 'landscape', format: 'a4', unit: 'mm', compress: true, putOnlyUsedFonts: true });
  const right = pdf.internal.pageSize.getWidth() - MARGIN;
  const footer = pdf.internal.pageSize.getHeight() - 13;
  const dayWidth = (right - MARGIN - MONTH_WIDTH) / DAY_NUMBERS.length;
  const tableTop = drawHeader(pdf, input, logo, right);
  pdf.setProperties({ title: `Planning individuel - ${input.personName}`, author: 'BBTM', creator: 'BBTM' });

  let referenceLines = 0;
  let rows: RowLayout[];
  let references: ReferenceLayout[];
  // Reserving space for references can make more bands require a renvoi.
  // Refit until the required space stabilizes, up to the printable limit.
  for (;;) {
    const referenceHeight = referenceLines ? 6 + referenceLines * NOTE_LINE_HEIGHT : 0;
    rows = layoutRows(pdf, input.months, tableTop + HEADER_HEIGHT, footer - 4 - referenceHeight, MARGIN + MONTH_WIDTH, dayWidth);
    references = layoutReferences(pdf, rows, right - MARGIN);
    const usedLines = references.reduce((max, entry) => Math.max(max, entry.row + entry.lines.length), 0);
    const neededLines = Math.min(MAX_NOTE_LINES, usedLines);
    if (neededLines <= referenceLines) break;
    referenceLines = neededLines;
  }

  const tableBottom = drawTable(pdf, rows, references, tableTop, right, dayWidth);
  drawReferences(pdf, references, tableBottom + 5);
  pdf.setDrawColor(LINE).setLineWidth(0.2).line(MARGIN, footer, right, footer);
  pdf.setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(MUTED);
  pdf.text('1 / 1', right, footer + 5.5, { align: 'right' });
  return pdf.output('blob');
}
