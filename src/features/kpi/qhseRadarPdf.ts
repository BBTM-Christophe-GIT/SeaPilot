import type { jsPDF } from 'jspdf';
import type { QhseReportDefinition } from './qhseReportCatalog';
import type { QhseReportOptions, QhseReportSnapshot } from './qhseReportData';
import type { RadarAxisReport, RadarYear } from './qhseRadarReport';
import { drawQhsePageTitle } from './qhsePageTitle';
import { KPI_SCORE_METHOD } from './kpiProcessesPdf';

const ink = '#182a42';
const muted = '#50647b';
const blue = '#135d9c';
const teal = '#007772';
const border = '#dce6ef';
const months = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const pct = (n: number | null) => n === null ? '—' : n.toLocaleString('fr-FR') + ' %';
interface Assets { logo(): void; clean(value: string): string }

type Reading = Pick<RadarAxisReport, 'label' | 'score'>;

function radar(doc: jsPDF, axes: Reading[], marker: (index: number) => string) {
  const count = axes.length;
  const point = (index: number, radius: number): [number, number] => {
    const angle = 2 * Math.PI * index / count - Math.PI / 2;
    return [46 + Math.cos(angle) * radius, 58 + Math.sin(angle) * radius];
  };
  if (count < 3) {
    axes.forEach((axis, i) => {
      doc.setFontSize(8).setTextColor(ink).text(marker(i), 17, 51 + 12 * i);
      doc.setDrawColor(border).setLineWidth(2).line(23, 50 + 12 * i, 69, 50 + 12 * i);
      if (axis.score !== null) doc.setDrawColor(blue).line(23, 50 + 12 * i, 23 + .46 * axis.score, 50 + 12 * i);
    });
    return;
  }
  doc.setLineWidth(.2).setDrawColor('#cddbe7');
  for (let i = 0; i < count; i++) {
    doc.line(46, 58, ...point(i, 20));
    for (let level = 1; level <= 5; level++) doc.line(...point(i, 4 * level), ...point(i + 1, 4 * level));
  }
  doc.setFont('helvetica', 'bold').setFontSize(Math.min(7, 170 / count)).setTextColor(ink).setDrawColor(blue).setFillColor(blue).setLineWidth(.52);
  axes.forEach(({ score }, index) => {
    const [x, y] = point(index, 23.5);
    doc.text(marker(index), x, y + .85, { align: 'center' });
    if (score === null) return;
    const here = point(index, score / 5);
    const next = axes[(index + 1) % count].score;
    if (next !== null) doc.line(...here, ...point(index + 1, next / 5));
    doc.circle(...here, .8, 'F');
  });
}

function series(doc: jsPDF, values: (number | null)[], x: number, y: number, height: number, line: boolean) {
  const bottom = y + height;
  const at = (month: number) => x + (month + .5) * 4;
  doc.setDrawColor(border).setLineWidth(.15).line(x, bottom, x + 48, bottom);
  values.forEach((value, i) => {
    if (value === null) {
      doc.setDrawColor('#b5c3d2').setLineWidth(.22).line(at(i) - .55, y + height / 2, at(i) + .55, y + height / 2);
      return;
    }
    const top = bottom - height * value / 100;
    doc.setFillColor(blue).setDrawColor(blue).setLineWidth(.4);
    if (line) {
      const prev = values[i - 1];
      if (prev != null) doc.line(at(i - 1), bottom - height * prev / 100, at(i), top);
      doc.circle(at(i), top, .47, 'F');
    } else if (value === 0) doc.line(at(i) - 1.15, bottom, at(i) + 1.15, bottom);
    else doc.rect(at(i) - 1.15, top, 2.3, bottom - top, 'F');
  });
}

function drawYear(doc: jsPDF, year: RadarYear, scope: string, options: QhseReportOptions, assets: Assets, processes?: Reading[]) {
  const text = (value: string, x: number, y: number, size: number, color = muted, bold = false, align: 'right' | 'left' | 'center' = 'left', width = 182) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size).setTextColor(color);
    const label = assets.clean(value);
    doc.setFontSize(Math.min(size, size * width / Math.max(doc.getTextWidth(label), 1))).text(label, x, y, { align });
  };
  const comment = (key: string, width: number) => {
    const note = options.radarComments?.[year.year + ':' + key]?.trim().replace(/\s+/g, ' ');
    doc.setFont('helvetica', 'normal').setFontSize(7);
    return note ? doc.splitTextToSize(assets.clean(note), width) as string[] : [];
  };
  text(scope + '  ·  Tous projets', 42, 21, 8, muted, false, 'left', 114);
  text(year.asOf.split('-').reverse().join('/'), 196, 21, 9, blue, true, 'right');
  // Process order follows the KPI cards. The dated technical series have their own stable chapters.
  const axes = processes ?? year.axes;
  const marker = (index: number) => processes ? 'P' + (index + 1) : String(index + 2);
  text(processes ? '1. Performance des processus KPI' : '1. Performance des axes techniques', 14, 30, 11, ink, true);
  text(axes.length < 3 ? 'Scores sur 100' : 'Scores sur 100  ·  un anneau = 20 points', 196, 30, 7, muted, false, 'right');
  doc.setFillColor('#f4f8fc').roundedRect(14, 33, 182, 51, 2, 2, 'F');
  if (!axes.length) {
    text('Aucun indicateur accessible pour cette période.', 20, 54, 9);
  } else {
    radar(doc, axes, marker);
    const perColumn = Math.ceil(axes.length / 2);
    const spacing = Math.min(10, 46 / perColumn);
    axes.forEach((axis, i) => {
      const x = 77 + Math.floor(i / perColumn) * 59;
      const y = 59.5 + (i % perColumn - (perColumn - 1) / 2) * spacing;
      const size = Math.min(7.5, spacing * 2);
      text(marker(i), x, y, size, blue, true);
      doc.setFont('helvetica', 'normal').setFontSize(size);
      const lines = doc.splitTextToSize(assets.clean(axis.label), 33) as string[];
      const lineHeight = Math.min(size * .42, spacing * .9 / lines.length);
      lines.forEach((line, j) => text(line, x + 7, y + (j - (lines.length - 1) / 2) * lineHeight, lineHeight / .42, ink, false, 'left', 33));
      text(pct(axis.score), x + 55, y, size, axis.score === null ? muted : teal, true, 'right', 14);
    });
  }
  const intro = comment('radar', 179);
  intro.forEach((value, i) => text(value, 15, 88 + i * 3, 7, ink));
  const afterComment = 89 + intro.length * 3;
  if (processes) text(KPI_SCORE_METHOD, 14, afterComment, 6.8);
  const top = afterComment + (processes ? 11 : 6);
  text('Évolution mensuelle des critères techniques', 14, top - 2, 9.5, ink, true);
  const available = 275 - top;
  const chapters = year.axes.map((axis, index) => ({
    ...axis, number: index + 2, note: comment(axis.key, 87),
    rows: Math.max(axis.criteria.length, 1),
  }));
  if (!chapters.length) text('Aucun historique technique disponible pour cette période.', 14, top + 5, 8);
  type Chapter = typeof chapters[number];
  const rowSize = (column: Chapter[]) => {
    const fixed = column.reduce((n, item) => n + 9 + item.note.length * 3, 0);
    return (available - fixed) / Math.max(1, column.reduce((n, item) => n + item.rows, 0));
  };
  // Balance adjacent chapters without changing reading order or splitting a chapter.
  let split = 0;
  let height = -Infinity;
  for (let i = 1; i <= chapters.length; i++) {
    const candidate = Math.min(rowSize(chapters.slice(0, i)), rowSize(chapters.slice(i)));
    if (candidate > height) { split = i; height = candidate; }
  }
  for (const [col, entries] of [chapters.slice(0, split), chapters.slice(split)].entries()) {
    const x = 14 + col * 93;
    const row = Math.min(12, rowSize(entries));
    let y = top;
    for (const entry of entries) {
      doc.setDrawColor(border).setLineWidth(.23).line(x, y, x + 89, y);
      text(entry.number + '. ' + entry.label, x, y + 4, 8, blue, true, 'left', 40);
      months.forEach((m, i) => text(m, x + 43 + 4 * i, y + 4, 5.8, muted, false, 'center'));
      y += 6;
      if (!entry.criteria.length) text('Aucune composante documentée', x, y + row / 2 + .75, 6.5);
      entry.criteria.forEach(({ label, values }, i) => {
        text(label, x, y + i * row + row / 2 + .75, 6.6, ink, false, 'left', 39.5);
        series(doc, values, x + 41, y + i * row + .65, row - 1.55, options.radarChart === 'line');
      });
      y += entry.rows * row;
      entry.note.forEach((value, i) => text(value, x, y + 2.4 + i * 3, 7, muted));
      y += entry.note.length * 3 + 3;
    }
  }
  text('Lecture mensuelle de janvier à décembre  ·  0 à 100 %  ·  un tiret indique une valeur indisponible ou non applicable.', 14, 279, 7, ink, true);
  text('Fins de mois reconstituées à partir des données datées encore disponibles. Mois courant arrêté au jour indiqué. Maintenance selon les relevés MARAD.', 14, 283, 6.5);
  text('Axe technique Sécurité · Exercices, LSA, pharmacie et produits chimiques à 20 % chacun. TF et TG à 10 % chacun. Poids ajustés aux données disponibles.', 14, 287, 6.5);
}

export function drawRadarPdf(doc: jsPDF, report: QhseReportDefinition, snapshot: QhseReportSnapshot, options: QhseReportOptions, assets: Assets): Blob {
  const radar = snapshot.radar;
  if (!radar?.years.length) throw new Error('Données du radar indisponibles.');
  radar.years.forEach((year, index) => {
    if (index) doc.addPage();
    assets.logo();
    drawQhsePageTitle(doc, report, options, assets.clean);
    const processes = snapshot.kpiProcesses?.year === year.year ? snapshot.kpiProcesses.processes : undefined;
    drawYear(doc, year, radar.scope, options, assets, processes);
    if (!options.omitPageNumbers) doc.setFontSize(6).text(String(index + 1), 196, 290, { align: 'right' });
  });
  return doc.output('blob');
}
