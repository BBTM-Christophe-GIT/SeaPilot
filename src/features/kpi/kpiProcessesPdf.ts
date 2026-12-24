import type { jsPDF } from 'jspdf';
import { drawQhsePageTitle } from './qhsePageTitle';
import type { QhseReportDefinition } from './qhseReportCatalog';
import type { QhseReportOptions, QhseReportSnapshot } from './qhseReportData';

const ink = '#182a42';
const muted = '#50647b';
const blue = '#135d9c';
const rule = '#dce6ef';
const bottom = 278;
const percent = (value: number | null) => value === null ? '—' : `${value.toLocaleString('fr-FR')} %`;
type Row = [string, string, string];
export const KPI_SCORE_METHOD = 'Le score est la moyenne des avancements des objectifs actifs. À défaut, il reprend la moyenne des scores disponibles du radar technique.';

/** Only use the aggregate data already authorised and displayed in the KPI cards. */
export function drawKpiProcessesPdf(
  doc: jsPDF, report: QhseReportDefinition, data: QhseReportSnapshot['kpiProcesses'], options: QhseReportOptions,
  assets: { logo(): void; clean(value: string): string },
): Blob {
  const processes = data?.processes.filter(({ id }) => !options.kpiProcessIds || options.kpiProcessIds.includes(id));
  if (!data || !processes?.length) throw new Error('Aucun processus disponible pour cette sélection.');
  const includedIndicators = new Set(processes.flatMap((process) => process.indicators.map(({ id }) => id)));
  const { year, scope, asOf } = data;
  const date = asOf.split('-').reverse().join('/');
  let y = 0;
  const font = (size: number, bold = false, color = muted) =>
    doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size).setTextColor(color);
  const wrap = (text: string, width: number, size = 8, bold = false): string[] =>
    font(size, bold).splitTextToSize(assets.clean(text.replace(/\s+/g, ' ')), width);
  const scopeLines = wrap(scope, 181);
  const lines = scopeLines.length <= 6 ? scopeLines : ['Périmètre détaillé en tête du chapitre'];
  const start = 35 + lines.length * 3.5;
  function page() {
    if (y) doc.addPage();
    assets.logo();
    drawQhsePageTitle(doc, report, options, assets.clean);
    font(9, true, blue).text(`Exercice ${year}`, 42, 22);
    font(8).text(`Situation au ${date}`, 196, 22, { align: 'right' });
    font(8).text(lines, 14, 31);
    y = start;
    doc.setLineWidth(.25).setDrawColor(rule).line(14, 282, 196, 282);
    font(6.8).text(KPI_SCORE_METHOD, 14, 286);
    font(6.8).text('Un tiret indique une valeur indisponible ou non applicable.', 14, 290);
    if (!options.omitPageNumbers) font(6).text(String(doc.getCurrentPageInfo().pageNumber), 196, 290, { align: 'right' });
  }
  page();
  for (const note of [...(scopeLines.length > 6 ? [scope] : []), ...data.warnings]) {
    for (const line of wrap(note, 181, 7.5)) {
      if (y + 5 > bottom) page();
      font(7.5, false, note === scope ? muted : '#935307').text(line, 14, y);
      y += 3.8;
    }
    y += 2;
  }

  for (const process of processes) {
    const title = wrap(process.label, 116, 10.5, true);
    const source = wrap(process.scoreLabel, 116, 7.5);
    const height = 6 + title.length * 4.5 + source.length * 3.5;
    // Keep an objective and its first measures together when starting a new process.
    if (process.objectives.length && process.indicators.length && y + height + 40 > bottom) page();
    function heading() {
      doc.setFillColor('#eef5fc').roundedRect(14, y, 182, height, 2, 2, 'F');
      font(10.5, true, blue).text(title, 17, y + 6);
      font(7.5).text(source, 17, y + 6 + title.length * 4.5);
      const mid = y + height / 2;
      if (process.score !== null) {
        doc.setFillColor('#d3e2f0').rect(137, mid - 1, 33, 2, 'F');
        doc.setFillColor(blue).rect(137, mid - 1, 33 * process.score / 100, 2, 'F');
      }
      font(10, true, blue).text(percent(process.score), 193, mid + 1.25, { align: 'right' });
      y += height;
    }

    // Keep rows together, splitting only when a breakdown exceeds an entire page.
    let started = false;
    const lineHeight = 3.35;
    function section(columns: Row, rows: Row[], category?: string) {
      const x = [17, 94, 123];
      const width = [72, 25, 70];
      const subtitle = category ? wrap(category, width[0], 8.5, true) : [];
      const columnHeight = subtitle.length ? 5 + subtitle.length * 3.6 : 8;
      const maxLines = Math.max(1, Math.floor((bottom - start - height - columnHeight - 3.7) / lineHeight));
      let columnsDrawn = false;
      function drawCells(cells: string[][]) {
        const rowHeight = 3.7 + Math.max(...cells.map((cell) => cell.length)) * lineHeight;
        if (y + (started ? 0 : height) + (columnsDrawn ? 0 : columnHeight) + rowHeight > bottom) {
          page();
          started = false;
          columnsDrawn = false;
        }
        if (!columnsDrawn) {
          if (!started) heading();
          columns.forEach((column, i) => {
            if (i === 0 && subtitle.length) font(8.5, true, blue).text(subtitle, x[i], y + 5.6);
            else font(7.5, true).text(column, x[i], y + 5.3);
          });
          y += columnHeight;
          doc.setLineWidth(.2).setDrawColor(rule).line(14, y, 196, y);
          started = true;
          columnsDrawn = true;
        }
        cells.forEach((lines, i) => font(8, i === 1, i === 2 ? muted : ink).text(lines, x[i], y + 4.8));
        y += rowHeight;
        doc.setLineWidth(.15).setDrawColor(rule).line(14, y, 196, y);
      }
      for (const row of rows) {
        const cells = row.map((text, i) => wrap(text, width[i], 8, i === 1));
        const count = Math.max(...cells.map((cell) => cell.length));
        for (let from = 0; from < count; from += maxLines) {
          drawCells(cells.map((cell, index) => from && index === 0 && cell.length <= from
            ? wrap(row[0] + ' (suite)', width[0]) : cell.slice(from, from + maxLines)));
        }
      }
    }
    if (process.objectives.length) {
      section(['Objectifs de la politique', 'Avancement', 'Indicateur associé'], process.objectives.map((objective) => [
        objective.title, percent(objective.progress),
        objective.indicatorId && !includedIndicators.has(objective.indicatorId) ? 'Hors sélection'
          : objective.indicatorLabel ? `${objective.indicatorLabel} · ${objective.indicatorValue ?? '—'}` : 'Non lié',
      ]));
    }
    const categories = new Map<string, Row[]>();
    for (const { category, label, value, detail } of process.indicators) {
      const key = category?.trim() || '';
      const rows = categories.get(key) ?? [];
      rows.push([label, value ?? '—', detail]);
      categories.set(key, rows);
    }
    for (const [category, rows] of categories) {
      section(['Indicateurs', 'Valeur', 'Précisions'], rows, category);
    }
    if (!started) {
      if (y + height + 8 > bottom) page();
      heading();
      font(8).text('Aucun objectif ni indicateur disponible.', 17, y + 5.3);
      y += 8;
    }
    y += 6;
  }
  return doc.output('blob');
}
