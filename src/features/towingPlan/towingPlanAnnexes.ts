import {
  BlendMode, degrees, PDFArray, PDFDocument, PDFName, PDFRawStream, StandardFonts,
  decodePDFRawStream, rgb, type PDFPage,
} from 'pdf-lib';
import { formatLiftingDate, type InspectionEntry, type LiftingItem } from '../lifting/liftingModel';
import { pdfRatings, ratingNotice } from '../lifting/liftingPdf';
import { LIFTING_REGISTER_TITLE } from '../lifting/liftingSections';

interface PdfPart { fileName: string; bytes: Uint8Array }
interface Marker { number: number; item: LiftingItem & { latestEntry?: InspectionEntry | null }; certificates: PdfPart[] }
interface Register { inspectionId: number; bytes: Uint8Array; entries: InspectionEntry[] }
export interface VesselAnnexes {
  vesselName: string;
  markers: Marker[];
  inventory: LiftingItem[];
  register?: Register;
}
export interface TowingPlanAnnexInput extends VesselAnnexes {
  drawing: Uint8Array;
  second?: VesselAnnexes;
  apave?: Uint8Array;
  demo?: boolean;
}

const navy = rgb(.07, .19, .29);
const yellow = rgb(1, .84, .16);
const demoLabel = 'DÉMONSTRATION - SANS VALEUR DE CERTIFICATION';
const printable = (value: string) => value.normalize('NFC').replace(/\s+/g, ' ').replace(/[^ -~\u00a0-\u00ffŒœ’–—…]/gu, '?');
const markerLabel = ({ number, item }: Marker) => 'Repère ' + number + ' - ' + item.reference + ' - ' + item.material_type;

async function readPdf(bytes: Uint8Array, name: string) {
  try {
    const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
    if (!pdf.getPageCount()) throw new Error('Document sans page.');
    return pdf;
  } catch (cause) {
    throw new Error('Impossible de joindre « ' + name + ' ». Vérifiez que le PDF est lisible et non protégé.', { cause });
  }
}

// Extend the displayed top edge, including for scanned or cropped documents
// with /Rotate. No original cell, stamp or signature is covered by the label.
async function labelCertificate(pdf: PDFDocument, title: string) {
  const font = await pdf.embedFont(StandardFonts.HelveticaBold);
  for (const page of pdf.getPages()) {
    const { x, y, width, height } = page.getCropBox();
    const angle = (page.getRotation().angle % 360 + 360) % 360;
    const span = angle % 180 ? height : width;
    const band = Math.min(32, span / 9);
    const originX = angle >= 180 ? x + width : x;
    const originY = angle === 0 || angle === 270 ? y + height : y;
    const bounds = {
      x: angle === 90 ? x - band : x,
      y: angle === 180 ? y - band : y,
      width: angle % 180 ? width + band : width,
      height: angle % 180 ? height : height + band,
    };
    page.setMediaBox(bounds.x, bounds.y, bounds.width, bounds.height);
    page.setCropBox(bounds.x, bounds.y, bounds.width, bounds.height);
    const rotate = degrees(angle);
    page.drawRectangle({ x: originX, y: originY, width: span, height: band, rotate, color: navy });
    const radians = angle * Math.PI / 180;
    const inset = band * .42;
    const size = band * .37;
    const full = printable(title);
    let label = full;
    while (label.length && font.widthOfTextAtSize(label + '…', size) > span - 2 * inset) label = label.slice(0, -1);
    page.drawText(label.length < full.length ? label + '…' : label, {
      x: originX + inset * Math.cos(radians) - band * .36 * Math.sin(radians),
      y: originY + inset * Math.sin(radians) + band * .36 * Math.cos(radians),
      color: rgb(1, 1, 1), font, size, rotate,
    });
  }
}

async function certificatePdf({ bytes, fileName }: PdfPart, title: string) {
  const png = bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71;
  const jpeg = bytes[0] === 255 && bytes[1] === 216;
  const pdf = png || jpeg ? await PDFDocument.create() : await readPdf(bytes, fileName);
  if (png || jpeg) {
    try {
      const image = png ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
      const page = pdf.addPage(image.width > image.height ? [841.89, 595.28] : [595.28, 841.89]);
      const { width, height } = image.scaleToFit(page.getWidth() - 40, page.getHeight() - 40);
      page.drawImage(image, { x: (page.getWidth() - width) / 2, y: (page.getHeight() - height) / 2, width, height });
    } catch (cause) {
      throw new Error('Image de certificat illisible : ' + fileName, { cause });
    }
  }
  await labelCertificate(pdf, title);
  return pdf;
}

async function missingPart(title: string, context: string, demo?: boolean) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage();
  const font = await pdf.embedFont(StandardFonts.HelveticaBold);
  page.drawRectangle({ x: 42, y: 697, width: 42, height: 5, color: yellow });
  page.drawText(demo ? demoLabel : 'PLAN DE REMORQUAGE', { x: 42, y: 676, size: 10, font, color: navy });
  page.drawText(title, { x: 42, y: 623, size: 22, font, color: navy });
  page.drawText(printable(context), { x: 42, y: 592, size: 13, lineHeight: 18, maxWidth: 506, color: navy });
  return pdf;
}

interface RegisterCell { page: PDFPage; reference: string; x: number; top: number; height: number }
const referenceKey = (value: string) => value.replace(/\s+/g, '').replace(/[’‘]/g, "'").replace(/[–—]/g, '-');

// Only recognise the fixed jsPDF table layout in liftingPdf.ts. Text from
// descriptions, serial numbers, the control notice and imported scans is never
// used to locate an item. Fail closed to a separate inventory for other layouts.
function registerCells(pdf: PDFDocument, inspectionId: number) {
  const cells: RegisterCell[] = [];
  if (!pdf.getProducer()?.startsWith('jsPDF') || pdf.catalog.has(PDFName.of('AcroForm')) || pdf.catalog.has(PDFName.of('Perms'))) return cells;
  for (const page of pdf.getPages()) {
    if (page.getRotation().angle || Math.abs(page.getWidth() - 841.89) > 1 || Math.abs(page.getHeight() - 595.28) > 1) continue;
    const contents = page.node.Contents();
    for (const ref of contents instanceof PDFArray ? contents.asArray() : [contents]) {
      const stream = pdf.context.lookup(ref);
      if (!(stream instanceof PDFRawStream)) continue;
      const text = new TextDecoder('latin1').decode(decodePDFRawStream(stream).decode());
      if (!text.includes('(BBTM | Rapport LEV-' + inspectionId + ' |')
        || !text.includes('(' + LIFTING_REGISTER_TITLE.toUpperCase() + ') Tj')) continue;
      const rectangles = [...text.matchAll(/^(\d+\.\d+) (\d+\.\d+) (\d+\.\d+) -(\d+\.\d+) re\nB$/gm)];
      for (const [i, rect] of rectangles.entries()) {
        const [, x, top, width, height] = rect.map(Number);
        // 14 mm margin and 12 mm reference cell. A long reference may wrap.
        if (Math.abs(x - 39.685) > .01 || Math.abs(width - 34.016) > .01 || top - height < 40 || top > 505) continue;
        const body = text.slice(rect.index, rectangles[i + 1]?.index);
        const lines = [...body.matchAll(/^\(([^()\n]+)\) Tj$/gm)];
        if (!lines.length || !body.includes('/F2 8 Tf') || lines.length !== body.match(/ Tj$/gm)?.length) continue;
        const reference = referenceKey(lines.map((match) => match[1]).join(''));
        if (reference) cells.push({ page, reference, x, top, height });
      }
    }
  }
  return cells;
}

function markerNumbers(markers: Marker[], itemId: number) {
  return [...new Set(markers.filter(({ item }) => item.id === itemId).map(({ number }) => number))]
    .sort((a, b) => a - b).map(number => String(number).padStart(2, '0')).join(', ');
}

function matchesSnapshot(item: Marker['item'], entry: InspectionEntry) {
  const snapshot = entry.item_snapshot;
  if (item.latestEntry === null || (item.replaced_on && !item.latestEntry)) return false;
  return item.id === entry.item_id && snapshot.id === item.id && item.company_id === snapshot.company_id
    && (!item.latestEntry || item.latestEntry.id === entry.id)
    && item.kind === 'lifting' && item.vessel_id === snapshot.vessel_id && item.kind === snapshot.kind
    && (item.service_version ?? 1) === (snapshot.service_version ?? 1)
    && (item.assignment_version ?? 1) === (snapshot.assignment_version ?? 1);
}

async function markRegister(pdf: PDFDocument, register: Register, markers: Marker[], demo?: boolean) {
  let cells: RegisterCell[];
  try { cells = registerCells(pdf, register.inspectionId); } catch { return 'none'; }
  if (!cells.length) return 'none';
  const entries = register.entries.filter((entry) => entry.inspection_id === register.inspectionId);
  const items = new Map(markers.map(({ item }) => [item.id, item]));
  const marked = new Set<PDFPage>();
  const font = await pdf.embedFont(StandardFonts.HelveticaBold);
  let count = 0;
  for (const item of items.values()) {
    const matches = entries.filter((entry) => matchesSnapshot(item, entry));
    if (matches.length !== 1) continue;
    const key = referenceKey(matches[0].item_snapshot.reference);
    const rows = cells.filter((cell) => cell.reference === key);
    if (rows.length !== 1 || entries.filter((entry) => referenceKey(entry.item_snapshot.reference) === key).length !== 1) continue;
    const { page, x, top, height } = rows[0];
    const numbers = markerNumbers(markers, item.id);
    page.drawRectangle({
      x, y: top - height, width: page.getWidth() - 2 * x, height,
      color: yellow, opacity: .46, blendMode: BlendMode.Multiply,
    });
    // Reserve the left margin for the plan number. Never cover the ID itself.
    const radius = Math.min(10.5, height * .42);
    const halfWidth = numbers.length > 2 ? (x - 8) / 2 : radius;
    const center = x - 4 - halfWidth;
    const middle = top - height / 2;
    const size = Math.min(radius * .94, 1.65 * halfWidth / font.widthOfTextAtSize(numbers, 1));
    page.drawEllipse({ x: center, y: middle, xScale: halfWidth, yScale: radius, color: rgb(0, 90 / 255, 148 / 255) });
    page.drawText(numbers, {
      font, size, x: center - font.widthOfTextAtSize(numbers, size) / 2,
      y: middle - size * .34, color: rgb(1, 1, 1),
    });
    if (!marked.has(page)) {
      page.drawText(demo ? demoLabel : 'Copie annotée - Repères du plan de remorquage', { font, x: 410, y: 23, size: 8, color: navy });
      marked.add(page);
    }
    count++;
  }
  return !count ? 'none' : count === items.size ? 'all' : 'some';
}

async function inventoryPdf({ markers, inventory, vesselName, register }: VesselAnnexes, demo?: boolean) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const pdf = new jsPDF({ orientation: 'landscape', compress: true });
  const selected = new Map(markers.map(({ item }) => [item.id, item]));
  const items = new Map(inventory.filter((item) => item.kind === 'lifting').map((item) => [item.id, item]));
  for (const [id, item] of selected) items.set(id, item);
  const rows = [...items.values()].sort((a, b) => a.reference.localeCompare(b.reference, 'fr', { numeric: true }));
  const color: [number, number, number] = [19, 51, 66];
  let showNotice = false;
  autoTable(pdf, {
    margin: { left: 14, right: 14, top: 39, bottom: 17 },
    styles: { fontSize: 9, cellPadding: 2.5, textColor: color, valign: 'middle' },
    headStyles: { fillColor: color, textColor: [255, 255, 255] },
    alternateRowStyles: { fillColor: [242, 247, 249] },
    columnStyles: { 0: { cellWidth: 20 }, 1: { cellWidth: 25 }, 2: { cellWidth: 46 }, 4: { cellWidth: 36 }, 5: { cellWidth: 23 }, 6: { cellWidth: 26 }, 7: { cellWidth: 26 } },
    rowPageBreak: 'avoid',
    head: [['Repère', 'ID', 'Matériel', 'Désignation', 'N° de série', 'CMU (t)', 'Contrôle', 'Échéance']],
    body: rows.map((item) => {
      const { capacity, breaking, needsNotice } = pdfRatings(item);
      showNotice ||= needsNotice;
      return [
        markerNumbers(markers, item.id), item.reference, item.material_type, [item.description, breaking].filter(Boolean).join(' · '),
        item.serial_number || '-', capacity || '-', formatLiftingDate(item.last_control_on ?? ''), formatLiftingDate(item.inspection_due_on ?? ''),
      ].map(printable);
    }),
    didParseCell: ({ section, row, cell, column }) => {
      if (section === 'body' && selected.has(rows[row.index].id)) {
        cell.styles.fillColor = [255, 235, 137];
        cell.styles.fontStyle = 'bold';
        if (column.index === 0) cell.text = [];
      }
    },
    didDrawCell: ({ section, row, column, cell }) => {
      if (section !== 'body' || column.index !== 0 || !selected.has(rows[row.index].id)) return;
      const label = markerNumbers(markers, rows[row.index].id);
      const middle = cell.y + cell.height / 2;
      const radius = Math.min(3.7, cell.height * .42);
      const halfWidth = label.length > 2 ? 8 : radius;
      const center = cell.x + cell.width - halfWidth - 1.5;
      pdf.saveGraphicsState();
      pdf.setFillColor(0, 90, 148).ellipse(center, middle, halfWidth, radius, 'F');
      pdf.setTextColor(255, 255, 255).setFont('helvetica', 'bold').setFontSize(9);
      pdf.setFontSize(Math.min(9, 9 * halfWidth * 1.65 / pdf.getTextWidth(label)));
      pdf.text(label, center, middle, { align: 'center', baseline: 'middle' });
      pdf.restoreGraphicsState();
    },
    didDrawPage: ({ pageNumber }) => {
      pdf.setTextColor(...color).setFont('helvetica', 'bold').setFontSize(15);
      pdf.text(LIFTING_REGISTER_TITLE + ' - Inventaire', 14, 15);
      pdf.setFontSize(10).text(printable(vesselName) + '  /  Plan de remorquage', 14, 23);
      pdf.setFont('helvetica', 'normal').setFontSize(9);
      pdf.text('Les lignes jaunes identifient les matériels du plan, remorques comprises. Cet inventaire ne vaut pas rapport de contrôle.', 14, 31);
      if (showNotice) pdf.text(ratingNotice, 14, 36);
      pdf.text(demo ? demoLabel : register ? 'Rapport de visite joint : LEV-' + register.inspectionId : 'Aucun rapport de visite joint.', 14, 201);
      pdf.text(String(pageNumber), 283, 201, { align: 'right' });
    },
  });
  return PDFDocument.load(pdf.output('arraybuffer'));
}

interface DocumentPart { title: string; pdf: PDFDocument; original?: Uint8Array }

async function* documents(input: TowingPlanAnnexInput): AsyncGenerator<DocumentPart> {
  const { drawing, second, apave, demo, vesselName } = input;
  const vessels = second ? [input, second] : [input];
  yield { title: 'Plan de remorquage', pdf: await readPdf(drawing, 'Plan de remorquage'), original: drawing };
  // The train of the second tug is numbered after all lines of the first.
  for (const vessel of vessels) {
    for (const marker of [...vessel.markers].sort((a, b) => a.number - b.number)) {
      // Keep every selection for the highlighted register, even without an attachment.
      if (!marker.certificates.length) continue;
      const title = markerLabel(marker) + (second ? ' - ' + vessel.vesselName : '');
      for (const certificate of marker.certificates) {
        const label = title + ' - ' + certificate.fileName;
        yield {
          title: label.replace(/\.(?:pdf|jpe?g|png)$/i, ''),
          pdf: await certificatePdf(certificate, (demo ? 'DÉMONSTRATION  /  ' : '') + label),
        };
      }
    }
  }
  for (const vessel of vessels) {
    const { register, markers } = vessel;
    const title = LIFTING_REGISTER_TITLE + (second ? ' - ' + vessel.vesselName : '');
    const report = register ? await readPdf(register.bytes, title) : undefined;
    const marked = report && register ? await markRegister(report, register, markers, demo) : 'none';
    if (marked !== 'all') {
      yield { title: 'Inventaire - ' + title, pdf: await inventoryPdf(vessel, demo) };
    }
    if (report && register) {
      yield { title: title + ' - LEV-' + register.inspectionId, pdf: report, original: marked === 'none' ? register.bytes : undefined };
    }
  }
  if (apave) yield { title: 'APAVE', pdf: await readPdf(apave, 'APAVE'), original: apave };
  else yield { title: 'APAVE - Document absent', pdf: await missingPart('Document APAVE non fourni', vesselName, demo) };
}

export async function assembleTowingPlanParts(input: TowingPlanAnnexInput): Promise<PdfPart[]> {
  const parts: PdfPart[] = [];
  for await (const { title, pdf, original } of documents(input)) {
    const index = String(parts.length + 1).padStart(2, '0');
    const name = printable(title).replace(/[<>:"/\\|?*]+/g, '-').slice(0, 130).trim();
    parts.push({ fileName: index + ' - ' + name + '.pdf', bytes: original ?? await pdf.save() });
  }
  return parts;
}

export async function assembleTowingPlanPdf(input: TowingPlanAnnexInput): Promise<Uint8Array> {
  const result = await PDFDocument.create();
  result.setTitle('Plan de remorquage - ' + input.vesselName);
  for await (const { pdf } of documents(input)) {
    const pages = await result.copyPages(pdf, pdf.getPageIndices());
    for (const page of pages) result.addPage(page);
  }
  return result.save();
}
