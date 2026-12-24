import type { jsPDF } from 'jspdf';
import { qhsePolicyDate, qhsePolicyPercent } from '../qhsePolicy/qhsePolicyPresentation';
import type { PilotReport, PilotReportTask } from './kpiPilotReport';
import { drawReportLogo, loadLogo, sanitizeQhsePdfText } from './qhseReportPdf';

type PilotGroup = PilotReport['groups'][number];
const ink = '#182a42';
const blue = '#135d9c';
const muted = '#50647b';
const green = '#177254';
const rule = '#dce6ef';
const clean = (text: string) => sanitizeQhsePdfText(text).replace(/\s+/g, ' ').trim();

export function pilotReportFileName(report: PilotReport) {
  const name = report.groups.length === 1 ? report.groups[0].label : 'tous-les-pilotes';
  const suffix = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').slice(0, 80).replace(/^-|-$/g, '');
  return 'maturite-' + report.year + '-' + (suffix || 'pilote') + (report.draft ? '-brouillon' : '') + '.pdf';
}

function font(doc: jsPDF, size: number, bold = false, color = ink) {
  return doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size).setTextColor(color);
}

function heading(doc: jsPDF, report: PilotReport, group: PilotGroup, logo: string) {
  const start = logo ? 36 : 13;
  const name = font(doc, 15, true).splitTextToSize(clean(group.label), 150 - start) as string[];
  const filters = [report.process, report.search && 'Recherche « ' + report.search + ' »'].filter(Boolean).map(clean).join('   /   ');
  const scope = font(doc, 8.5).splitTextToSize(filters, 196 - start) as string[];
  // Keep the content area available even for a pasted, multi-paragraph search.
  if (scope.length > 3) scope.splice(2, scope.length - 2, 'Suite du filtre de recherche abrégée.');
  const scopeTop = 26 + (name.length - 1) * 6.2;
  const strip = scopeTop + (scope.length - 1) * 3.6 + 4;
  const counts = [
    { label: 'Tâches', count: group.tasks.length, color: ink },
    { label: 'Terminées', count: group.tasks.filter(({ progress }) => progress === 100).length, color: green },
    { label: 'En cours', count: group.tasks.filter(({ progress }) => progress !== null && progress > 0 && progress < 100).length, color: blue },
    { label: 'À démarrer', count: group.tasks.filter(({ progress }) => progress === 0).length, color: ink },
    { label: 'Sans mesure', count: group.tasks.filter(({ progress }) => progress === null).length, color: muted },
  ];
  function draw() {
    doc.setFillColor(blue).rect(0, 0, 210, 1.5, 'F');
    drawReportLogo(doc, logo, 13, 6, 18, 17);
    font(doc, 8.5, true, blue).text('MATURITÉ DES PROCESSUS', start, 10.5);
    font(doc, 15, true).text(name, start, 18, { lineHeightFactor: 1.17 });
    font(doc, 10, true, blue).text('Campagne ' + report.year, 197, 10.5, { align: 'right' });
    font(doc, 8.5, false, muted).text('Suivi au ' + qhsePolicyDate(report.asOf), 197, 16, { align: 'right' });
    if (report.draft) font(doc, 8, true, '#9a5108').text('BROUILLON', 197, 21, { align: 'right' });
    font(doc, 8.5, false, muted).text(scope, start, scopeTop);
    doc.setFillColor('#eef4fa').roundedRect(13, strip, 184, 16, 1.5, 1.5, 'F');
    counts.forEach(({ label, count, color }, index) => {
      const x = 13 + index * 36.8;
      if (index) doc.setDrawColor('#cadbea').setLineWidth(.25).line(x, strip + 3, x, strip + 13);
      font(doc, 12, true, color).text(String(count), x + 18.4, strip + 6.9, { align: 'center' });
      font(doc, 8, false, muted).text(label, x + 18.4, strip + 12, { align: 'center' });
    });
  }
  return { draw, top: strip + 20 };
}

function progressText(task: PilotReportTask) {
  if (task.progress === null) {
    if (task.source === 'archived') return 'Archivé';
    return task.source === 'levels' ? 'Sans niveau' : 'Indisponible';
  }
  return qhsePolicyPercent(task.progress) + '\n' + (task.source === 'policy' ? 'Objectif' : 'Niveaux');
}

function taskCells(task: PilotReportTask) {
  return [
    [clean(task.process), task.category && clean(task.category)].filter(Boolean).join('\n'),
    [clean(task.title), task.dueOn && 'Échéance le ' + qhsePolicyDate(task.dueOn),
      task.sharedWith.length && 'Avec ' + task.sharedWith.map(clean).join(', '),
      ...(task.indicators ?? []).map((label) => 'KPI · ' + clean(label))].filter(Boolean).join('\n'),
    task.levels.map(({ label, done }) => clean(label) + (done ? ' · Réalisé' : ' · À faire')).join('\n') || 'Sans niveau',
    progressText(task),
  ];
}

export async function buildPilotReportPdf(report: PilotReport): Promise<Blob> {
  const groups = report.groups.filter((group) => group.tasks.length);
  if (!groups.length) throw new Error('Aucune tâche à exporter.');
  const [{ jsPDF }, { autoTable }, logo] = await Promise.all([import('jspdf'), import('jspdf-autotable'), loadLogo()]);
  const doc = new jsPDF({ format: 'a4', unit: 'mm', compress: true, putOnlyUsedFonts: true });
  doc.setProperties({ title: 'Tâches par pilote - Maturité ' + report.year, author: 'BBTM', creator: 'BBTM' });

  groups.forEach((group, index) => {
    if (index) doc.addPage();
    const header = heading(doc, report, group, logo);
    autoTable(doc, {
      startY: header.top, margin: { left: 13, right: 13, top: header.top, bottom: 23 },
      head: [['Processus', 'Tâche', 'Niveaux visés', 'Avancement']],
      body: group.tasks.map(taskCells),
      theme: 'plain', rowPageBreak: 'avoid', showHead: 'everyPage',
      styles: { font: 'helvetica', fontSize: 8.7, textColor: ink, cellPadding: 2.2, valign: 'middle',
        lineColor: rule, lineWidth: { bottom: .15 }, overflow: 'linebreak' },
      headStyles: { fillColor: ink, textColor: '#ffffff', fontStyle: 'bold', fontSize: 8.5 },
      alternateRowStyles: { fillColor: '#f5f8fb' },
      columnStyles: {
        0: { cellWidth: 37, fontSize: 8, textColor: muted },
        1: { cellWidth: 76 },
        2: { cellWidth: 39, fontSize: 8 },
        3: { cellWidth: 32, fontSize: 8.4, halign: 'center', fontStyle: 'bold', minCellHeight: 15 },
      },
      didParseCell: ({ cell, section, column, row }) => {
        if (column.index !== 3) return;
        cell.styles.halign = 'center';
        if (section !== 'body') return;
        const value = group.tasks[row.index].progress;
        cell.styles.textColor = value === 100 ? green : value ? blue : muted;
        if (value !== null) cell.styles.cellPadding = { top: 2, bottom: 5, left: 1, right: 1 };
      },
      didDrawCell: ({ cell, section, column, row }) => {
        if (section !== 'body' || column.index !== 3) return;
        const value = group.tasks[row.index]?.progress;
        if (value == null) return;
        const x = cell.x + 5;
        const y = cell.y + cell.height / 2 + 3.4;
        doc.setFillColor('#d3e1ee').rect(x, y, 22, 1.15, 'F');
        if (value) doc.setFillColor(value === 100 ? green : blue).rect(x, y, 22 * value / 100, 1.15, 'F');
      },
      willDrawPage: header.draw,
    });
  });
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.setDrawColor(rule).setLineWidth(.25).line(13, 278, 197, 278);
    font(doc, 8, false, muted).text('Objectif = progression du suivi QHSE. Niveaux = part des niveaux visés réalisés pour cette tâche.', 13, 283);
    font(doc, 8, false, muted).text('Les tâches partagées figurent sur la fiche de chaque pilote concerné.', 13, 288);
    font(doc, 8, true).text('Page ' + page + ' / ' + pages, 197, 288, { align: 'right' });
  }
  return doc.output('blob');
}
