import type { jsPDF as PdfDocument } from 'jspdf';
import type { CellInput, UserOptions } from 'jspdf-autotable';
import { LIFTING_REGISTER_TITLE } from './liftingSections';
import { CONDITION_LABELS, INSPECTOR, displayLoad, estimatedBreakingLoad, formatWorkingLoad, entryControlKeys, entryUnsatisfactory, formatLiftingDate, type InspectionEntry, type LiftingInspection, type LiftingItem, type LiftingKind } from './liftingModel';
import { ACCESSORIES, TOWING_TYPES, CONTROL_CODES, groupByAccessory, itemDefinition, type AccessoryDefinition, type ControlText, type LiftingControlPoint } from './liftingControls';

const NAVY: [number, number, number] = [19, 51, 66];
const RED: [number, number, number] = [185, 48, 42];
const GREEN: [number, number, number] = [35, 110, 77];
const clean = (s: string | null | undefined) => (s || '').replace(/[’‘]/g, "'").replace(/[–—]/g, '-').replace(/\u00a0/g, ' ');
const decisionEn = { pending: 'Not inspected', good: 'Remain in service', repair: 'Remain in service after repair', withdrawn: 'Scrap', not_present: 'Not presented' };

export const ratingNotice = 'CMU en tonnes entières · Arr. = valeur saisie arrondie · Est. = valeur calculée · Vérifier le certificat.';

// Keep the two original ratings independent. The printed figures never
// participate in a subsequent conversion and Helvetica cannot encode ≈.
export function pdfRatings(item: LiftingItem) {
  const { swl_tonnes: swl, mbl_tonnes: mbl, mbl_factor: factor } = item;
  const working = formatWorkingLoad(item);
  const breaking = mbl ?? estimatedBreakingLoad(swl, factor);
  return {
    capacity: working.replace(/^≈ /, swl == null ? 'est. ' : 'arr. ').replace(/ t$/, ''),
    breaking: breaking == null ? '' : (mbl == null ? 'MBL est. ' : 'MBL ') + displayLoad(breaking, 3).replace('.', ',') + ' tf',
    needsNotice: /^[≈<]/.test(working) || (breaking != null && mbl == null),
  };
}

export function liftingReportFilename(report: LiftingInspection, draft = false): string {
  return `${report.vessel_snapshot.acronym || report.vessel_snapshot.name} - ${report.kind === 'towing' ? 'Registre des remorques' : LIFTING_REGISTER_TITLE} - ${report.issued_on} - LEV-${report.id}${draft ? ' - BROUILLON' : ''}.pdf`;
}
function resultIcon(pdf: PdfDocument, x: number, y: number, defect: boolean, size = 1.7) {
  pdf.setDrawColor(...(defect ? RED : GREEN)); pdf.setLineWidth(0.35); pdf.circle(x, y, size);
  if (defect) { pdf.line(x - size * .45, y - size * .45, x + size * .45, y + size * .45); pdf.line(x + size * .45, y - size * .45, x - size * .45, y + size * .45); }
  else { pdf.line(x - size * .55, y, x - size * .12, y + size * .4); pdf.line(x - size * .12, y + size * .4, x + size * .6, y - size * .4); }
}
// Measure and draw French then italic English in the same table cell, without clipping either language.
function bilingualLayout(pdf: PdfDocument, content: ControlText, width: number, fontSize: number) {
  pdf.setFontSize(fontSize); pdf.setFont('helvetica', 'normal');
  const fr = pdf.splitTextToSize(clean(content.fr), width) as string[];
  pdf.setFont('helvetica', 'italic'); const en = pdf.splitTextToSize(clean(content.en), width) as string[];
  const line = fontSize * .3528 * 1.13;
  return { fr, en, line, height: (fr.length + en.length) * line + 3 };
}
function drawBilingual(pdf: PdfDocument, content: ControlText, x: number, y: number, width: number, fontSize: number) {
  const layout = bilingualLayout(pdf, content, width, fontSize);
  pdf.setTextColor(...NAVY); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(fontSize);
  pdf.text(layout.fr, x, y, { lineHeightFactor: 1.13 });
  pdf.setTextColor(82, 103, 115); pdf.setFont('helvetica', 'italic');
  pdf.text(layout.en, x, y + layout.fr.length * layout.line + 1, { lineHeightFactor: 1.13 });
}
function appendRecordedLiftingNotice(pdf: PdfDocument, autoTable: (doc: PdfDocument, options: UserOptions) => void, items: LiftingItem[]) {
  const notices = new Map<string, { title: string; references: string[]; points: LiftingControlPoint[] }>();
  for (const group of groupByAccessory(items.filter((item) => item.control_points?.length), (item) => item)) {
    for (const item of group.rows) {
      const points = item.control_points;
      if (!points?.length) continue;
      const category = itemDefinition(item);
      const label = category?.fr ?? item.material_type;
      const english = category?.en && category.en !== label ? ` / ${category.en}` : '';
      const codePrefix = category && ACCESSORIES.some((type) => type.code === category.code) ? `${category.code} - ` : '';
      const title = `${codePrefix}${label}${english}`;
      const key = JSON.stringify([category?.code, title, points.map(({ code, fr, en }) => [code, fr, en || ''])]);
      const current = notices.get(key);
      if (current) current.references.push(item.reference);
      else notices.set(key, { title, references: [item.reference], points });
    }
  }
  if (!notices.size) return false;

  pdf.addPage('a4', 'landscape');
  pdf.setTextColor(...NAVY); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(14);
  pdf.text('POINTS DE CONTRÔLE RENSEIGNÉS', 14, 39);
  pdf.setFont('helvetica', 'italic'); pdf.setFontSize(9);
  pdf.text('Recorded checks by equipment', 14, 45);
  let startY = 50;
  for (const { title, references, points } of notices.values()) {
    autoTable(pdf, {
      startY, margin: { top: 35, bottom: 18, left: 14, right: 14 }, theme: 'grid',
      styles: { fontSize: 9, cellPadding: 2, textColor: NAVY, overflow: 'linebreak' },
      headStyles: { fillColor: NAVY, textColor: [255, 255, 255] },
      head: [
        [{
          content: clean(`${title}\n${references.length === 1 ? 'Matériel' : 'Matériels'} n° ${references.join(', ')}`),
          colSpan: 3,
          styles: { fillColor: [225, 236, 241], textColor: NAVY },
        }],
        ['Code', 'Point de contrôle', 'English'],
      ],
      body: points.map((point) => [point.code, clean(point.fr), { content: clean(point.en), styles: { fontStyle: 'italic' } }]),
      columnStyles: { 0: { cellWidth: 16 }, 1: { cellWidth: 126.5 }, 2: { cellWidth: 126.5 } },
      rowPageBreak: 'avoid',
    });
    startY = (pdf as PdfDocument & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
  }
  return true;
}
function appendLiftingNotice(pdf: PdfDocument, hasRecordedNotice: boolean) {
  const types = ACCESSORIES.filter((type) => type.code !== 'TL' && Object.keys(type.checks).length);
  const width = 126; const textWidth = width - 16;
  let fontSize = 9;
  const layout = () => {
    const columns: { height: number; blocks: { type: AccessoryDefinition; height: number; rows: { code: string; text: ControlText; height: number }[] }[] }[] = Array.from({ length: 3 }, () => ({ height: 0, blocks: [] }));
    const blocks = types.map((type) => {
      const points = Object.entries(type.checks);
      const rows = points.map(([code, text]) => ({ code, text, height: bilingualLayout(pdf, text, textWidth, fontSize).height + 1 }));
      return { type, rows, height: 13 + rows.reduce((sum, row) => sum + row.height, 0) };
    }).sort((a, b) => b.height - a.height);
    for (const block of blocks) {
      const column = columns.reduce((shortest, candidate) => candidate.height < shortest.height ? candidate : shortest);
      column.blocks.push(block); column.height += block.height + 4;
    }
    return columns;
  };
  let columns = layout();
  while (Math.max(...columns.map((column) => column.height)) > 212 && fontSize > 7.5) { fontSize -= .25; columns = layout(); }
  if (Math.max(...columns.map((column) => column.height)) > 212) throw new Error('La notice dépasse la dernière page. Adaptez sa mise en page.');
  pdf.addPage('a3', 'landscape');
  pdf.setTextColor(...NAVY); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(15); pdf.text('NOTICE EXPLICATIVE DES CONTRÔLES', 14, 40);
  pdf.setFont('helvetica', 'italic'); pdf.setFontSize(9);
  pdf.text(hasRecordedNotice ? 'Points standard par catégorie / Standard checks by category' : 'Inspection guide - control codes by accessory type', 14, 46);
  if (hasRecordedNotice) {
    pdf.text('Suivre les points propres aux matériels listés dans la section précédente / Follow the equipment-specific checks in the previous section', 406, 46, { align: 'right' });
  }
  columns.forEach((column, index) => {
    const x = 14 + index * 133; let y = 51;
    for (const block of column.blocks) {
      pdf.setFillColor(231, 240, 244); pdf.setDrawColor(197, 212, 219); pdf.setLineWidth(.15); pdf.rect(x, y, width, 13, 'FD');
      drawBilingual(pdf, { fr: `${block.type.code} - ${block.type.fr}`, en: block.type.en }, x + 2, y + 4, width - 4, fontSize);
      y += 13;
      for (const row of block.rows) {
        pdf.setDrawColor(197, 212, 219); pdf.rect(x, y, width, row.height); pdf.line(x + 12, y, x + 12, y + row.height);
        pdf.setTextColor(...NAVY); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(fontSize); pdf.text(clean(row.code), x + 2, y + 4);
        drawBilingual(pdf, row.text, x + 14, y + 4, textWidth, fontSize);
        y += row.height;
      }
      y += 4;
    }
  });
  const additionalGuidance = hasRecordedNotice
    ? { fr: 'Les points renseignés par matériel figurent dans la section précédente.', en: 'Checks recorded by equipment are listed in the previous section.' }
    : { fr: 'RO / GP : notices des aussières et grappins à compléter.', en: 'RO / GP: rope and grapple guidance to be supplied.' };
  drawBilingual(pdf, { fr: `ID : identification. CMU : charge maximale d’utilisation. Points transcrits de la notice du vérificateur ; limites spécifiques selon le fabricant. ${additionalGuidance.fr}`, en: `ID: identification. SWL: safe working load. Checks transcribed from the inspector’s guidance; equipment-specific limits follow the manufacturer. ${additionalGuidance.en}` }, 14, 267, 392, 8);
}
export function appendLiftingControlNotice(pdf: PdfDocument, autoTable: (doc: PdfDocument, options: UserOptions) => void, kind: LiftingKind, items: LiftingItem[] = []) {
  if (kind === 'lifting') {
    const hasRecordedNotice = appendRecordedLiftingNotice(pdf, autoTable, items);
    appendLiftingNotice(pdf, hasRecordedNotice);
    return;
  }
  const types: AccessoryDefinition[] = TOWING_TYPES.map((type) => ({ ...type, code: 'TL', aliases: [] }));
  const codes = CONTROL_CODES.filter((code) => types.some((type) => type.checks[code]));
  pdf.addPage('a3', 'landscape');
  const noticePage = pdf.getNumberOfPages();
  const margin = 12; const width = pdf.internal.pageSize.getWidth() - margin * 2;
  const codeWidth = 12; const colWidth = (width - codeWidth) / types.length;
  let fontSize = 8.5;
  const measure = () => codes.map((code) => Math.max(10, ...types.map((type) => type.checks[code] ? bilingualLayout(pdf, type.checks[code]!, colWidth - 4, fontSize).height : 10)));
  let heights = measure();
  while (heights.reduce((a, b) => a + b, 0) > 195 && fontSize > 7.5) { fontSize -= .25; heights = measure(); }
  if (heights.reduce((a, b) => a + b, 0) > 195) throw new Error('La notice dépasse la dernière page. Réduisez son contenu ou adaptez sa mise en page.');
  pdf.setTextColor(...NAVY); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(15);
  pdf.text('NOTICE EXPLICATIVE DES CONTRÔLES', margin, 40);
  pdf.setFont('helvetica', 'italic'); pdf.setFontSize(9); pdf.text('Inspection guide - control codes by accessory type', margin, 46);
  autoTable(pdf, {
    startY: 51, margin: { left: margin, right: margin, top: 51, bottom: 30 }, theme: 'grid',
    styles: { cellPadding: 2, fontSize, textColor: NAVY, lineColor: [197, 212, 219], lineWidth: .15 },
    headStyles: { fillColor: [231, 240, 244], textColor: NAVY, fontStyle: 'bold' },
    head: [['Code', ...types.map((type) => `${clean(type.fr)}\n${type.en}`)]],
    body: codes.map((code, index) => [{ content: code, styles: { fontStyle: 'bold', minCellHeight: heights[index], valign: 'middle', halign: 'center' } }, ...types.map(() => '')]),
    columnStyles: Object.fromEntries([0, ...types.map((_, i) => i + 1)].map((i) => [i, { cellWidth: i === 0 ? codeWidth : colWidth }])),
    didParseCell: (data) => { if (data.section === 'head' && data.column.index > 0) { data.cell.text = []; data.cell.styles.minCellHeight = 17; } },
    didDrawCell: (data) => {
      if (data.column.index === 0) return;
      const type = types[data.column.index - 1];
      if (data.section === 'head') drawBilingual(pdf, { fr: type.fr, en: type.en }, data.cell.x + 2, data.cell.y + 4, colWidth - 4, fontSize);
      else {
        const content = type.checks[codes[data.row.index]];
        if (content) drawBilingual(pdf, content, data.cell.x + 2, data.cell.y + 4, colWidth - 4, fontSize);
        else { pdf.setFont('helvetica', 'normal'); pdf.setFontSize(fontSize); pdf.setTextColor(130, 141, 148); pdf.text('-', data.cell.x + colWidth / 2, data.cell.y + data.cell.height / 2, { align: 'center' }); }
      }
    }, rowPageBreak: 'avoid',
  });
  if (pdf.getNumberOfPages() !== noticePage) throw new Error('La notice doit tenir sur la dernière page du rapport.');
  const y = (pdf as PdfDocument & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;
  const footnote = { fr: 'Codes des remorques définis par le vérificateur ; descriptions adaptées aux chaînes, câbles et textiles de la notice fournie. NID : identification.', en: 'Towing-line codes defined by the inspector; descriptions follow the supplied chain, wire-rope and textile guidance. NID: identification.' };
  drawBilingual(pdf, footnote, margin, y, width, 8);
}
export async function buildLiftingPdf(report: LiftingInspection, entries: InspectionEntry[], stamp?: Uint8Array, options: { specimen?: boolean } = {}) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const pdf = new jsPDF({ format: 'a4', orientation: 'landscape', unit: 'mm', compress: true });
  const draft = !stamp; const specimen = Boolean(options.specimen);
  const title = report.kind === 'towing' ? 'REGISTRE DE SUIVI DES REMORQUES' : LIFTING_REGISTER_TITLE.toUpperCase();
  if (report.kind === 'lifting') pdf.setProperties({ title: LIFTING_REGISTER_TITLE });
  const subtitle = report.kind === 'towing' ? 'Register of Towing Lines' : 'Register of Lifting Accessories';
  const vessel = report.vessel_snapshot;
  const codes = report.kind === 'towing' ? ['EG', 'NID', 'V1', 'V2', 'V3', 'V4', 'V5'] as const : ['EG', 'ID', 'V1', 'V2', 'V3', 'V4', 'V5'] as const;
  const lastY = () => (pdf as typeof pdf & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 35;
  autoTable(pdf, {
    startY: 35, margin: { left: 14, right: 14 }, theme: 'plain', styles: { fontSize: 9, cellPadding: 1.8 },
    body: [
      ['Navire / Ship', clean(vessel.name), 'Immatriculation / Official number', clean(vessel.registration_number)],
      ['Signal distinctif / Call sign', clean(vessel.call_sign), 'Port / Port of registry', clean(vessel.registration_port)],
      ['Armateur / Owner', 'BENJAMIN BON TRAVAUX MARITIMES', 'Vérificateur / Inspector', INSPECTOR],
      ['Émission / Issued on', formatLiftingDate(report.issued_on), 'Échéance / Valid until', formatLiftingDate(report.expires_on)],
    ], columnStyles: { 0: { fontStyle: 'bold' }, 2: { fontStyle: 'bold' } },
  });
  const groups = groupByAccessory(entries, (entry) => entry.item_snapshot);
  const body: CellInput[][] = []; const rowEntries = new Map<number, InspectionEntry>();
  let showNotice = false;
  for (const group of groups) {
    const categoryLabel = group.definition?.en ? `${group.label} / ${group.definition.en}` : group.label;
    body.push([{ content: clean(categoryLabel), colSpan: 11, styles: { fillColor: [225, 236, 241], fontStyle: 'bold', fontSize: 8.5 } }]);
    for (const entry of group.rows) {
      const item = entry.item_snapshot; const applicable = entryControlKeys(entry);
      const { capacity, breaking, needsNotice } = pdfRatings(item);
      showNotice ||= needsNotice;
      rowEntries.set(body.length, entry);
      body.push([
        { content: clean(item.reference), styles: { fontStyle: 'bold', textColor: entry.condition === 'withdrawn' ? RED : NAVY, valign: 'middle', halign: 'center' } },
        clean(item.description) + (item.serial_number ? `\nN° ${clean(item.serial_number)}` : '')
          + (breaking ? '\n' + breaking : ''),
        capacity || '-',
        ...codes.map((code) => ({ content: entry.condition === 'pending' ? '?' : applicable.includes(code) ? entry.checks[code] === 'ok' ? 'OK' : entry.checks[code] === 'defect' ? 'NC' : '?' : '-', styles: { halign: 'center' as const, cellPadding: { top: 7, bottom: 2, left: 1, right: 1 }, textColor: entry.checks[code] === 'defect' ? RED : NAVY } })),
        `${CONDITION_LABELS[entry.condition]}\n${decisionEn[entry.condition]}${entry.observations ? `\n\nObservation : ${clean(entry.observations)}` : ''}`,
      ]);
    }
  }
  autoTable(pdf, {
    startY: lastY() + 6, margin: { top: 33, left: 14, right: 14, bottom: 18 }, theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2, overflow: 'linebreak', textColor: NAVY },
    headStyles: { fillColor: NAVY, textColor: [255, 255, 255], fontSize: 8 },
    alternateRowStyles: { fillColor: [246, 249, 250] },
    head: [['N°', 'Description / Identification', 'CMU (t)\nSWL', ...codes, 'Décision et observations / Decision and remarks']], body,
    columnStyles: { 0: { cellWidth: 12 }, 1: { cellWidth: 61 }, 2: { cellWidth: 20 }, 3: { cellWidth: 9 }, 4: { cellWidth: 9 }, 5: { cellWidth: 9 }, 6: { cellWidth: 9 }, 7: { cellWidth: 9 }, 8: { cellWidth: 9 }, 9: { cellWidth: 9 } },
    didDrawCell: (data) => {
      if (data.section !== 'body') return;
      const entry = rowEntries.get(data.row.index); if (!entry) return;
      if (data.column.index >= 3 && data.column.index <= 9 && entry.condition !== 'pending') {
        const code = codes[data.column.index - 3]; const value = entry.checks[code];
        if (entryControlKeys(entry).includes(code) && (value === 'ok' || value === 'defect')) resultIcon(pdf, data.cell.x + data.cell.width / 2, data.cell.y + 3.5, value === 'defect', 1.45);
      }
    }, rowPageBreak: 'avoid',
  });
  const lastTablePage = pdf.getNumberOfPages();
  let y = lastY() + 7;
  if (y > 135) { pdf.addPage('a4', 'landscape'); y = 37; }
  drawBilingual(pdf, { fr: 'OK : point satisfaisant. NC et icône rouge : point insatisfaisant. Un seul point NC rend le résultat du matériel insatisfaisant. - : non applicable. ? : non contrôlé.', en: 'OK: satisfactory. NC and red icon: unsatisfactory. A single NC point makes the item result unsatisfactory. -: not applicable. ?: not inspected.' }, 14, y, 269, 8);
  y += 18; pdf.setFont('helvetica', 'bold'); pdf.setFontSize(10); pdf.setTextColor(...NAVY);
  const bad = entries.filter(entryUnsatisfactory).length; const pending = entries.filter((entry) => entry.condition === 'pending').length;
  pdf.text(`${entries.length} matériels - ${bad} résultats insatisfaisants${pending ? ` - ${pending} à contrôler` : ''}`, 14, y);
  y += 7;
  drawBilingual(pdf, { fr: 'Les réparations doivent être réalisées avant remise en service. Les matériels mis au rebut doivent être retirés du service.', en: 'Repairs must be completed before return to service. Items designated for scrapping must be removed from service.' }, 14, y, 269, 8);
  y += 16; pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); pdf.setTextColor(...NAVY);
  pdf.text(`Examen réalisé par : ${INSPECTOR}`, 14, y); pdf.text(`Date : ${formatLiftingDate(report.issued_on)}`, 14, y + 7);
  if (stamp) pdf.addImage(stamp, 'PNG', 218, y - 3, 57, 32);
  else pdf.text('BROUILLON - non signé - ne vaut pas rapport finalisé', 14, y + 16);
  appendLiftingControlNotice(pdf, autoTable, report.kind, entries.map((entry) => entry.item_snapshot));
  const pageCount = pdf.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    pdf.setPage(page); const right = pdf.internal.pageSize.getWidth() - 14; const bottom = pdf.internal.pageSize.getHeight() - 14;
    pdf.setTextColor(...NAVY); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(16); pdf.text(title, 14, 15);
    pdf.setFontSize(9); pdf.setFont('helvetica', 'italic'); pdf.text(subtitle, 14, 21);
    pdf.setFont('helvetica', 'normal'); pdf.text(`${clean(vessel.name)} / ${report.inspection_year}${draft ? ' / BROUILLON' : ''}`, right, 26, { align: 'right' });
    if (showNotice && page <= lastTablePage) pdf.setFontSize(8).text(ratingNotice, 14, 26);
    pdf.setDrawColor(195, 208, 214); pdf.line(14, 29, right, 29); pdf.line(14, bottom, right, bottom);
    pdf.setFontSize(8); pdf.text(`BBTM | Rapport LEV-${report.id} | Révision ${report.revision} | ${formatLiftingDate(report.issued_on)}`, 14, bottom + 6);
    pdf.text(`${page} / ${pageCount}`, right, bottom + 6, { align: 'right' });
    if (specimen) { pdf.setTextColor(...RED); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8); pdf.text('EXEMPLE DE PRÉSENTATION - RÉSULTATS SIMULÉS - NON VALABLE', right, 21, { align: 'right' }); }
  }
  return { blob: pdf.output('blob'), filename: liftingReportFilename(report, draft).replace('.pdf', specimen ? ' - EXEMPLE.pdf' : '.pdf') };
}
export function saveLiftingBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob); const anchor = document.createElement('a');
  anchor.href = url; anchor.download = filename; anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
