import type { jsPDF } from 'jspdf';
import { hiddenTasksLabel, kpiObjectiveIndicatorLines, kpiObjectiveLevelGroups, kpiProcessIndicatorIds, type KpiProcess } from './kpiProcessReport';
import { kpiUnit } from './kpiProcessScores';
import { qhsePageTitle } from './qhsePageTitle';
import type { QhseReportDefinition } from './qhseReportCatalog';
import type { QhseReportOptions, QhseReportSnapshot } from './qhseReportData';

const ink = '#182a42';
const muted = '#50647b';
const blue = '#135d9c';
const rule = '#dce6ef';
const targetColor = '#b15b0a';
const bottom = 279;
const months = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc'];
const chartLeft = 130;
const monthX = (index: number) => chartLeft + (index + .5) * 5.4;
const finite = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value);
const number = (value: number) => value.toLocaleString('fr-FR', { maximumSignificantDigits: 9 }).replace(/[\u202f\u00a0]/g, ' ');

type Indicator = KpiProcess['indicators'][number];
export const KPI_SCORE_METHOD = 'Le score global est la moyenne pondérée des taux d’atteinte, chacun plafonné à 100 %. Les cibles sans mesure ou de poids nul sont exclues.';

function font(doc: jsPDF, size: number, bold = false, color = muted) {
  return doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size).setTextColor(color);
}

function centered(doc: jsPDF, text: string, x: number, y: number, width: number, size: number, color = ink, bold = false) {
  font(doc, size, bold, color);
  const measured = doc.getTextWidth(text);
  if (measured > width) doc.setFontSize(size * width / measured);
  doc.text(text, x, y, { align: 'center' });
}

/** Nulls break lines. Only an observed annual reading may stand alone at the cut-off month. */
function drawHistory(doc: jsPDF, item: Indicator, y: number, height: number, lastMonth: number) {
  const values = months.map((_, month) => {
    const value = item.history?.[month];
    return month <= lastMonth && finite(value) ? value : null;
  });
  const readings = values.filter(finite);
  if (!item.history && finite(item.numericValue)) {
    values[lastMonth] = item.numericValue;
    readings.push(item.numericValue);
  }
  const target = finite(item.target) ? item.target : null;
  const min = Math.min(0, target ?? 0, ...readings);
  const scale = item.value?.includes('%') ? 100 : kpiUnit(item.id) === '/ 4' ? 4 : 0;
  const max = Math.max(scale, target ?? 0, ...readings);
  const top = y + .8;
  const base = y + height - 2.8;
  const at = (value: number) => base - (base - top) * ((value - min) / (max - min || 1));
  const baseline = at(0);
  doc.setDrawColor('#ccd9e5').setLineWidth(.15).line(chartLeft, top, chartLeft, base).line(chartLeft, baseline, 195, baseline);
  for (let quarter = 1; quarter < 4; quarter++) {
    const x = chartLeft + quarter * 16.2;
    doc.setDrawColor('#e8edf2').line(x, top, x, base);
  }
  if (!readings.length) {
    centered(doc, 'Aucune mesure', 162.5, y + height - .65, 60, 5.6, muted);
  }
  const bars = !scale && readings.length > 1 && readings.every(Number.isInteger);
  doc.setDrawColor(blue).setLineWidth(.32);
  values.forEach((value, i) => {
    if (value === null) return;
    const x = monthX(i);
    const point = at(value);
    doc.setFillColor(blue);
    if (bars && value !== 0) doc.rect(x - 1.15, Math.min(point, baseline), 2.3, Math.abs(point - baseline), 'F');
    else {
      const previous = values[i - 1];
      if (!bars && finite(previous)) doc.line(monthX(i - 1), at(previous), x, point);
      doc.circle(x, point, .46, 'F');
    }
    const label = value.toLocaleString('fr-FR', { notation: 'compact', maximumSignificantDigits: 3 }).replace(/\s/g, '');
    centered(doc, label, x, y + height - .65, 5.1, height < 9 ? 5.3 : 6, muted);
  });
  if (target !== null) {
    doc.setDrawColor(targetColor).setLineWidth(.25).setLineDashPattern([1, .7], 0);
    doc.line(chartLeft, at(target), 195, at(target)).setLineDashPattern([], 0);
  }
}

/** Only use the aggregate data already authorised and displayed in the KPI cards. */
export function drawKpiProcessesPdf(
  doc: jsPDF, report: QhseReportDefinition, data: QhseReportSnapshot['kpiProcesses'], options: QhseReportOptions,
  assets: { logo(): void; clean(value: string): string },
): Blob {
  const processes = data?.processes.filter(({ id }) => !options.kpiProcessIds || options.kpiProcessIds.includes(id));
  if (!data || !processes?.length) throw new Error('Aucun processus disponible pour cette sélection.');
  const included = kpiProcessIndicatorIds(processes, options.kpiIndicatorIds && new Set(options.kpiIndicatorIds));
  const { year, scope, asOf } = data;
  const lastMonth = Number(asOf.slice(5, 7)) - 1;
  const date = asOf.split('-').reverse().join('/');
  const wrap = (text: string, width: number, size: number, bold = false): string[] =>
    font(doc, size, bold).splitTextToSize(assets.clean(text.replace(/\s+/g, ' ').trim()), width);
  const scopeLines = wrap(scope, 181, 7.5);
  const summary = scopeLines.length <= 4 ? scopeLines : [scopeLines[0] + '…'];
  let pageIndex = 0;
  let y = 0;

  for (const process of processes) {
    const title = wrap(process.label, 113, 15, true);
    const indicators = process.indicators.filter((item) => included.has(item.id));
    const headerEnd = 34 + (title.length - 1) * 6.2 + (summary.length - 1) * 3.2;
    function page() {
      if (pageIndex) doc.addPage();
      options.onKpiPage?.(pageIndex, process.label);
      assets.logo();
      const pageTitle = assets.clean(qhsePageTitle(report, pageIndex, options));
      const titleWidth = font(doc, 8, true).getTextWidth(pageTitle);
      const { maturity } = process;
      const availableWidth = maturity ? 58 : 113;
      font(doc, Math.min(8, 8 * availableWidth / Math.max(1, titleWidth)), true, blue).text(pageTitle, 42, 9.5);
      if (maturity) {
        centered(doc, assets.clean(`Maturité · ${maturity.label} · ${maturity.done}/${maturity.total}`), 129, 9.5, 51, 8, '#007772', true);
      }
      font(doc, 15, true, ink).text(title, 42, 17.5);
      const dateY = 23 + (title.length - 1) * 6.2;
      font(doc, 8.5, true, blue).text(`Exercice ${year}   ·   Situation au ${date}`, 42, dateY);
      if (process.hiddenTaskCount) centered(doc, hiddenTasksLabel(process.hiddenTaskCount, process.pilotFiltered), 131, dateY, 46, 7.5, muted);
      font(doc, 7.5).text(summary, 14, 30 + (title.length - 1) * 6.2);
      doc.setFillColor('#edf5fc').roundedRect(158, 6, 38, 19, 2, 2, 'F');
      centered(doc, 'SCORE GLOBAL', 177, 9.7, 33, 6.6, muted, true);
      const { score } = process;
      centered(doc, finite(score) ? number(score) + ' %' : 'Non noté', 177, 16, 34, finite(score) ? 15 : 10, blue, true);
      centered(doc, assets.clean(process.scoreLabel), 177, 23, 34, 6.5);
      if (finite(score)) {
        doc.setFillColor('#d2e3f3').rect(162, 18.1, 30, 1, 'F');
        doc.setFillColor(blue).rect(162, 18.1, 30 * score / 100, 1, 'F');
      }
      doc.setLineWidth(.25).setDrawColor(rule).line(14, 281, 196, 281);
      font(doc, 6.6).text(KPI_SCORE_METHOD, 14, 285);
      doc.setDrawColor(targetColor).setLineDashPattern([1, .7], 0).line(14, 289, 20, 289).setLineDashPattern([], 0);
      font(doc, 6.6).text('Cible minimale ou maximale   ·   Échelle propre à chaque ligne   ·   Mois vide sans mesure   ·   Le choix des lignes à imprimer ne modifie pas le score.', 22, 290);
      pageIndex++;
      if (!options.omitPageNumbers) font(doc, 6).text(String(pageIndex), 196, 290, { align: 'right' });
      y = headerEnd;
    }
    page();
    if (pageIndex === 1) {
      for (const note of [...(scopeLines.length > 4 ? [scope] : []), ...data.warnings]) {
        for (const line of wrap(note, 181, 7)) {
          if (y + 4 > bottom) page();
          font(doc, 7, false, note === scope ? muted : '#935307').text(line, 14, y);
          y += 3.2;
        }
        y += 1;
      }
    }

    const multiple = process.objectives.some(({ additionalIndicators }) => additionalIndicators?.length);
    function objectiveHeading() {
      font(doc, 8, true, blue).text('Objectifs de la direction', 16, y + 4);
      centered(doc, 'Avancement', 102, y + 4, 20, 7, muted, true);
      font(doc, 7, true).text(multiple ? 'Indicateurs associés · valeurs' : 'Indicateur associé · valeur', 115, y + 4);
      y += 5.8;
    }
    if (!process.objectives.length && !process.hiddenTaskCount) {
      if (y + 10 > bottom) page();
      font(doc, 7.5).text('Aucun objectif de direction renseigné.', 14, y + 4);
      y += 8;
    }
    let objectiveNumber = 0;
    for (const { label, objectives } of kpiObjectiveLevelGroups(process.objectives)) {
      const levelLines = label ? wrap(label, 177, 7.8, true) : [];
      const levelHeight = levelLines.length ? 6 + (levelLines.length - 1) * 3.2 : 0;
      function levelHeading() {
        if (!levelHeight) return;
        doc.setFillColor('#e4eff8').rect(14, y, 182, levelHeight, 'F');
        font(doc, 7.8, true, blue).text(levelLines, 16, y + 4);
        y += levelHeight;
      }
      const maxLines = Math.max(1, Math.floor((bottom - headerEnd - levelHeight - 14) / 3.3));
      for (const [index, objective] of objectives.entries()) {
        objectiveNumber++;
        const links = kpiObjectiveIndicatorLines(objective, included);
        const text = wrap(objective.title, 74, 7.8, true);
        const linked = links.length ? links.flatMap((link) => wrap(link.text, 78, 7.5, true)) : ['Non lié'];
        const comment = options.kpiObjectiveComments?.[objective.id]?.trim();
        const notes = comment ? wrap('Commentaire · ' + comment, 176, 7.3) : [];
        const count = Math.max(text.length, linked.length);
        for (let start = 0; start < count; start += maxLines) {
          const height = 3.3 * Math.min(count - start, maxLines) + 3.7;
          const total = height + notes.length * 3.1;
          const firstPart = total + 5.8 + levelHeight <= bottom - headerEnd ? total : height + 3.5;
          // Reserve the first task before drawing a level, then repeat both headings on continuation pages.
          const headings = (objectiveNumber === 1 ? 5.8 : 0) + (index ? 0 : levelHeight);
          const continued = start > 0 || y + firstPart + headings > bottom;
          if (continued && y > headerEnd) page();
          if (continued || objectiveNumber === 1) objectiveHeading();
          if (continued || !index) levelHeading();
          doc.setFillColor('#f2f7fc').roundedRect(14, y, 182, height, 1, 1, 'F');
          if (start < text.length) font(doc, 7.8, true, ink).text(text.slice(start, start + maxLines), 16, y + 4.5);
          else font(doc, 7.5, true, ink).text(`Objectif ${objectiveNumber} · suite`, 16, y + 4.5);
          if (!start) centered(doc, number(objective.progress) + ' %', 102, y + 4.5, 20, 7.5, ink, true);
          if (start < linked.length) font(doc, 7.5, true, blue).text(linked.slice(start, start + maxLines), 115, y + 4.5);
          y += height;
        }
        for (const line of notes) {
          if (y + 3.5 > bottom) {
            page();
            levelHeading();
            font(doc, 7.5, true, blue).text(`Objectif ${objectiveNumber} · suite du commentaire`, 16, y + 3);
            y += 5;
          }
          font(doc, 7.3).text(line, 16, y + 2.5);
          y += 3.1;
        }
        y += 1;
      }
    }
    y += 2;

    if (!indicators.length) {
      if (y + 6 > bottom) page();
      font(doc, 8).text('Aucun indicateur à afficher.', 14, y + 4);
      continue;
    }

    // Measure the selected rows first. Expand small groups for legibility and
    // keep the same minimum type size for dense pages and continuation sheets.
    const groups: { category: string; items: Indicator[] }[] = [];
    for (const item of indicators) {
      const category = item.category || 'Indicateurs';
      const previous = groups.at(-1);
      if (previous?.category === category) previous.items.push(item);
      else groups.push({ category, items: [item] });
    }
    const sections = groups.map(({ category, items }) => {
      const heading = wrap(category, 60, 7.3, true);
      const rows = items.flatMap((item) => {
        const label = wrap(item.label, 60, 7.2, true);
        const detail = item.detail ? wrap(item.detail, 60, 6) : [];
        const pieces = [];
        for (let i = 0; i < Math.max(detail.length, 1); i += 38) {
          const lines = detail.slice(i, i + 38);
          const height = Math.max(6.6, label.length * 2.9 + lines.length * 2.5 + 1.15);
          pieces.push({ item, label, lines, height, continuation: i > 0 });
        }
        return pieces;
      });
      return { heading, rows, headerHeight: 5.7 + (heading.length - 1) * 3.1 };
    });
    const minimum = sections.reduce((total, { rows, headerHeight }) =>
      total + headerHeight + rows.reduce((sum, row) => sum + row.height, 0), 0);
    const rowCount = sections.reduce((total, { rows }) => total + rows.length, 0);
    const padding = Math.max(0, Math.min(15, (bottom - y - minimum - .1) / rowCount));
    for (const { heading, rows, headerHeight } of sections) {
      for (const [index, row] of rows.entries()) {
        const { item, label, lines } = row;
        const height = row.height + padding;
        const continued = y + (index ? 0 : headerHeight) + height > bottom;
        if (continued) page();
        if (continued || !index) {
          doc.setFillColor('#e4eff8').rect(14, y, 182, headerHeight, 'F');
          font(doc, 7.3, true, blue).text(heading, 16, y + 3.8);
          const center = y + headerHeight / 2 + .9;
          centered(doc, 'Valeur', 87, center, 18, 7, ink, true);
          centered(doc, 'Cible', 107, center, 18, 7, ink, true);
          centered(doc, 'Poids', 123, center, 10, 7, ink, true);
          months.forEach((month, i) => centered(doc, month, monthX(i), center, 5.2, 6.1, muted, true));
          y += headerHeight;
        }
        const textY = y + 2.7 + (height - label.length * 2.9 - lines.length * 2.5 - 1.15) / 2;
        font(doc, 7.2, true, ink).text(label, 16, textY);
        if (lines.length) font(doc, 6).text(lines, 16, textY + label.length * 2.9);
        if (!row.continuation) {
          const mid = y + height / 2;
          const direction = item.direction === 'max' ? 'max.' : 'min.';
          const target = finite(item.target) ? [direction, number(item.target), kpiUnit(item.id)].filter(Boolean).join(' ') : '—';
          centered(doc, assets.clean(item.value ?? '—'), 87, mid + .9, 19, 7.4, ink, true);
          centered(doc, assets.clean(target), 107, mid + .9, 19, 6.7, targetColor);
          centered(doc, number(item.weight ?? 1), 123, mid + .9, 9, 7, muted);
          const chartHeight = Math.min(24, height);
          drawHistory(doc, item, mid - chartHeight / 2, chartHeight, lastMonth);
        }
        y += height;
        doc.setDrawColor(rule).setLineWidth(.12).line(14, y, 196, y);
      }
    }
  }
  return doc.output('blob');
}
