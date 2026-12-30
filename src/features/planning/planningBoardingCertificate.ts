import { PDFDocument, StandardFontEmbedder, StandardFonts, isStandardFont, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { formatPlanningDate, isPlanningDate, todayPlanningDate } from './planningDates';
import { formatPlanningPerson } from './planningModel';
import type { PlanningOverview } from './planningQueries';
import { planningServicePeriods, visibleBoardingPeriods, type BoardingCertificateInput, type BoardingCertificatePeriod } from './boardingCertificatePeriods';

export type { BoardingCertificateInput, BoardingCertificatePeriod } from './boardingCertificatePeriods';
export type BoardingCertificateFormat = 'docx' | 'pdf';

export interface BoardingCertificateData {
  personName: string;
  sailorNumber: string;
  certificates: string;
  birthDate: string;
  periods: BoardingCertificatePeriod[];
  totalDays: number;
  generatedOn: string;
}

export interface BoardingCertificateTemplates {
  docx?: ArrayBuffer;
  pdf?: ArrayBuffer;
  signature?: ArrayBuffer;
}

export interface GeneratedBoardingCertificate {
  blob: Blob;
  fileName: string;
  data: BoardingCertificateData;
}

const TEMPLATE_ROOT = '/templates';
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const PDF_MIME = 'application/pdf';
const PDF_MAX_PERIODS = 18;
const PDF_ROW_HEIGHT = 17;
// Match the fixed Word table grid (twentieths of a point) and its cell margins.
const COLUMN_WIDTHS = [3124, 2116, 1843, 1984, 1276].map(twips => twips / 20);
const CELL_PADDING = 3;
const CERTIFICATE_CATEGORY_ORDER = new Map([['deck', 0], ['engine', 1]]);

function distinctLabels(values: Array<string | undefined>): string {
  const seen = new Set<string>();
  const labels: string[] = [];
  values.flatMap((value) => (value || '').split(/[,;\n]+/)).forEach((value) => {
    const label = value.trim();
    const key = label.toLocaleUpperCase('fr-FR');
    if (!label || seen.has(key)) return;
    seen.add(key);
    labels.push(label);
  });
  return labels.join(', ');
}

export function buildBoardingCertificateData(
  overview: PlanningOverview,
  input: BoardingCertificateInput,
): BoardingCertificateData {
  const person = overview.people.find((item) => item.id === input.personId);
  if (!person) throw new Error('Le marin sélectionné est introuvable.');
  if (!input.vesselIds.length) throw new Error('Sélectionnez au moins un navire.');
  if (input.startsOn && !isPlanningDate(input.startsOn)) throw new Error('La date de début est invalide.');
  const source = input.periods ?? planningServicePeriods(overview, person.id, input.aliasPersonIds);
  const periods = visibleBoardingPeriods(source, input);
  if (!periods.length && input.startsOn) {
    throw new Error(`Aucune période en mer à partir du ${formatPlanningDate(input.startsOn)} pour les navires sélectionnés.`);
  }
  const hrCertificates = overview.hrDocuments
    .filter((document) => document.personId === person.id && ['deck', 'engine'].includes(document.categoryKey.toLocaleLowerCase('fr-FR')))
    .sort((left, right) => (CERTIFICATE_CATEGORY_ORDER.get(left.categoryKey.toLocaleLowerCase('fr-FR')) || 0)
      - (CERTIFICATE_CATEGORY_ORDER.get(right.categoryKey.toLocaleLowerCase('fr-FR')) || 0))
    .map((document) => document.title);
  const certificates = distinctLabels(hrCertificates.length
    ? hrCertificates
    : [person.deckCertificateLabel, person.engineCertificateLabel]);
  const missing = [
    !person.sailorNumber ? 'numéro de marin' : '',
    !person.birthDate ? 'date de naissance' : '',
    !certificates ? 'brevet Pont ou Machine' : '',
    !periods.length ? 'période en mer' : '',
    periods.some((period) => !period.registrationNumber) ? 'immatriculation du navire' : '',
    periods.some((period) => !period.functionLabel) ? 'fonction à bord' : '',
  ].filter(Boolean);
  if (missing.length) throw new Error(`Attestation incomplète : ${missing.join(', ')}.`);
  return {
    personName: formatPlanningPerson(person),
    sailorNumber: person.sailorNumber || '',
    certificates,
    birthDate: person.birthDate || '',
    periods,
    totalDays: periods.reduce((total, period) => total + period.dayCount, 0),
    generatedOn: input.generatedOn || todayPlanningDate(),
  };
}

function xmlEscape(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function arrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function exactTextPattern(value: string): RegExp {
  return new RegExp(`(<w:t(?:\\s[^>]*)?>)${value}(</w:t>)`);
}

function replaceExactText(xml: string, placeholder: string, value: string | string[]): string {
  const pattern = exactTextPattern(placeholder);
  if (!pattern.test(xml)) throw new Error(`Emplacement ${placeholder} absent du modèle Word.`);
  const text = Array.isArray(value) ? value.map(xmlEscape).join('</w:t><w:br/><w:t>') : xmlEscape(value);
  return xml.replace(pattern, (_, open, close) => open + text + close);
}

function periodLabel(period: BoardingCertificatePeriod): string {
  return `${formatPlanningDate(period.startsOn)} au ${formatPlanningDate(period.endsOn)}`;
}

async function buildDocx(template: ArrayBuffer, signature: ArrayBuffer, data: BoardingCertificateData): Promise<Blob> {
  const { default: JSZip } = await import('jszip');
  const archive = await JSZip.loadAsync(template);
  const documentPart = archive.file('word/document.xml');
  if (!documentPart) throw new Error('Le modèle Word ne contient pas word/document.xml.');
  let xml = await documentPart.async('string');
  const rows = [...xml.matchAll(/<w:tr(?:\s[^>]*)?>[\s\S]*?<\/w:tr>/g)].map((match) => match[0]);
  const templateRow = rows.find((row) => ['8', '7', '5', '6', '9'].every((value) => exactTextPattern(value).test(row)));
  if (!templateRow) throw new Error('La ligne des périodes est absente du modèle Word.');
  // Use the PDF font metrics for Word's compatible Arial face without creating a PDF.
  const fontName: string = StandardFonts.Helvetica;
  if (!isStandardFont(fontName)) throw new Error('La police de l’attestation est indisponible.');
  const metrics = StandardFontEmbedder.for(fontName);
  const generatedRows = data.periods.map((period, index) => {
    // Keep the last service with the template's linked total and signature rows.
    let row = index === data.periods.length - 1
      ? templateRow.replaceAll('<w:pPr>', '<w:pPr><w:keepNext/>')
      : templateRow;
    row = replaceExactText(row, '8', periodLabel(period));
    row = replaceExactText(row, '7', period.functionLabel);
    row = replaceExactText(row, '6', period.registrationNumber);
    row = replaceExactText(row, '9', String(period.dayCount));
    return replaceExactText(row, '5', cellLines(period.vesselName, metrics, COLUMN_WIDTHS[2] - 2 * CELL_PADDING));
  }).join('');
  // Fill the document before inserting service rows. A duration such as 10
  // or 11 days must never be treated as a template placeholder.
  xml = replaceExactText(xml, '1', data.personName);
  xml = replaceExactText(xml, '2', data.sailorNumber);
  xml = replaceExactText(xml, '3', data.certificates);
  xml = replaceExactText(xml, '4', formatPlanningDate(data.birthDate));
  xml = replaceExactText(xml, '11', formatPlanningDate(data.generatedOn));
  xml = replaceExactText(xml, '10', String(data.totalDays));
  xml = xml.replace(templateRow, () => generatedRows);
  archive.file('word/document.xml', xml);
  if (!archive.file('word/media/image1.png')) throw new Error('Emplacement de signature absent du modèle Word.');
  archive.file('word/media/image1.png', signature);
  const bytes = await archive.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  return new Blob([arrayBuffer(bytes)], { type: DOCX_MIME });
}

function pdfY(page: PDFPage, top: number, fontSize: number): number {
  return page.getHeight() - top - fontSize;
}

function drawFittedText(
  page: PDFPage,
  text: string,
  font: PDFFont,
  options: { x: number; top: number; width: number; size?: number; minSize?: number; align?: 'left' | 'center' },
) {
  let size = options.size || 11;
  const minSize = options.minSize || 7;
  while (size > minSize && font.widthOfTextAtSize(text, size) > options.width) size -= 0.25;
  const textWidth = font.widthOfTextAtSize(text, size);
  const x = options.align === 'center' ? options.x + Math.max(0, (options.width - textWidth) / 2) : options.x;
  page.drawText(text, { x, y: pdfY(page, options.top, size), font, size, color: rgb(0, 0, 0) });
}

function cellLines(value: string, font: Pick<PDFFont, 'widthOfTextAtSize'>, width: number): string[] {
  const text = value.trim().replace(/\s+/g, ' ');
  // Approximate unsupported glyphs for measurement only. Word retains the original text.
  const measure = (value: string) => font.widthOfTextAtSize(value.replace(/[^\x20-\x7e\xa0-\xff]/gu, 'M'), 1);
  if (measure(text) * 8.5 <= width) return [text];

  // Balance the two lines by printed width, keeping whole words whenever possible.
  const breaks = [...text.matchAll(/ /g)].map(match => match.index);
  if (!breaks.length) {
    const characters = Array.from(text);
    const middle = Math.ceil(characters.length / 2);
    return [characters.slice(0, middle).join(''), characters.slice(middle).join('')];
  }
  const longestLine = (at: number) => Math.max(measure(text.slice(0, at).trim()), measure(text.slice(at).trim()));
  const split = breaks.reduce((best, at) => longestLine(at) < longestLine(best) ? at : best);
  return [text.slice(0, split).trim(), text.slice(split).trim()];
}

function drawServiceCell(page: PDFPage, font: PDFFont, value: string, x: number, top: number, width: number) {
  const lines = cellLines(value, font, width);
  if (lines.length === 1) {
    drawFittedText(page, lines[0], font, { x, top: top + 3.1, width, size: 8.5, minSize: 6.75, align: 'center' });
    return;
  }
  const size = Math.min(7.25, width / Math.max(...lines.map(line => font.widthOfTextAtSize(line, 1))));
  const lineHeight = 7.75;
  const capHeight = font.heightAtSize(size, { descender: false });
  const firstBaseline = top + (PDF_ROW_HEIGHT - lineHeight + capHeight) / 2;
  lines.forEach((line, index) => {
    drawFittedText(page, line, font, { x, top: firstBaseline + index * lineHeight - size, width, size, align: 'center' });
  });
}

function drawTopLine(page: PDFPage, x1: number, x2: number, top: number, width = 0.48) {
  const y = page.getHeight() - top;
  page.drawLine({ start: { x: x1 - width / 2, y }, end: { x: x2 + width / 2, y }, thickness: width, color: rgb(0, 0, 0) });
}

function drawVerticalLine(page: PDFPage, x: number, top: number, bottom: number, width = 0.48) {
  page.drawLine({
    start: { x, y: page.getHeight() - top },
    end: { x, y: page.getHeight() - bottom },
    thickness: width,
    color: rgb(0, 0, 0),
  });
}

async function buildPdf(template: ArrayBuffer, signatureBytes: ArrayBuffer, data: BoardingCertificateData): Promise<Blob> {
  const document = await PDFDocument.load(template);
  const pageCount = Math.ceil(data.periods.length / PDF_MAX_PERIODS);
  if (pageCount > 1) {
    const retainedTemplate = await PDFDocument.load(template);
    for (let pageIndex = 1; pageIndex < pageCount; pageIndex += 1) {
      const [page] = await document.copyPages(retainedTemplate, [0]);
      document.addPage(page);
    }
  }
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const signature = await document.embedPng(signatureBytes);
  const white = rgb(1, 1, 1);

  document.getPages().forEach((page, pageIndex) => {
    const periods = data.periods.slice(pageIndex * PDF_MAX_PERIODS, (pageIndex + 1) * PDF_MAX_PERIODS);
    const infoSlots = [
      { x: 196, top: 96, width: 355, height: 15, text: data.personName },
      { x: 233.5, top: 110.5, width: 318, height: 15, text: data.sailorNumber },
      { x: 110, top: 125, width: 441, height: 16, text: data.certificates },
      { x: 170, top: 139.5, width: 381, height: 16, text: formatPlanningDate(data.birthDate) },
    ];
    infoSlots.forEach((slot) => {
      page.drawRectangle({ x: slot.x, y: page.getHeight() - slot.top - slot.height, width: slot.width, height: slot.height, color: white });
      drawFittedText(page, slot.text, regular, { x: slot.x + 3, top: slot.top + 1.5, width: slot.width - 5, size: 11, minSize: 8 });
    });

    const tableWidth = COLUMN_WIDTHS.reduce((sum, width) => sum + width, 0);
    const columns = [(page.getWidth() - tableWidth) / 2];
    for (const width of COLUMN_WIDTHS) columns.push(columns.at(-1)! + width);
    const headerTop = 283.85;
    const tableTop = 324.53;
    const periodsBottom = tableTop + periods.length * PDF_ROW_HEIGHT;
    const lastPage = pageIndex === pageCount - 1;
    const tableBottom = periodsBottom + (lastPage ? 15 : 0);

    drawTopLine(page, columns[0], columns.at(-1)!, headerTop);
    drawTopLine(page, columns[0], columns.at(-1)!, tableTop);
    periods.forEach((period, index) => {
      const top = tableTop + index * PDF_ROW_HEIGHT;
      const values = [periodLabel(period), period.functionLabel, period.vesselName, period.registrationNumber, String(period.dayCount)];
      values.forEach((value, column) => {
        const x = columns[column] + CELL_PADDING;
        const width = COLUMN_WIDTHS[column] - 2 * CELL_PADDING;
        drawServiceCell(page, regular, value, x, top, width);
      });
      drawTopLine(page, columns[0], columns.at(-1)!, top + PDF_ROW_HEIGHT);
    });
    // Each border spans the header and body. The total merges the first three cells.
    columns.forEach((x, index) => drawVerticalLine(page, x, headerTop, index === 1 || index === 2 ? periodsBottom : tableBottom));
    if (!lastPage) return;

    drawTopLine(page, columns[0], columns.at(-1)!, tableBottom);
    drawFittedText(page, 'Durée totale du service en mer', bold, {
      x: columns[0], top: periodsBottom + 0.5, width: columns[3] - columns[0], size: 11, minSize: 9, align: 'center',
    });
    drawFittedText(page, String(data.totalDays), bold, {
      x: columns[4], top: periodsBottom + 0.5, width: columns[5] - columns[4], size: 11, align: 'center',
    });

    const legalTop = tableBottom + 22;
    drawFittedText(page, 'Pour servir et valoir ce que de droit.', regular, { x: 76.2, top: legalTop, width: 300, size: 11 });
    drawFittedText(page, `Date de délivrance : ${formatPlanningDate(data.generatedOn)}`, regular, { x: 76.2, top: legalTop + 14, width: 300, size: 11 });
    drawFittedText(page, 'Benjamin BON', bold, { x: 438, top: legalTop - 1, width: 110, size: 11, align: 'center' });
    drawFittedText(page, 'Président BBTM', regular, { x: 438, top: legalTop + 13, width: 110, size: 11, align: 'center' });
    page.drawImage(signature, {
      x: 450,
      y: page.getHeight() - legalTop - 100,
      width: 100,
      height: 70,
    });
  });

  const bytes = await document.save();
  return new Blob([arrayBuffer(bytes)], { type: PDF_MIME });
}

async function fetchTemplate(path: string): Promise<ArrayBuffer> {
  const response = await fetch(`${TEMPLATE_ROOT}/${path}`, { cache: 'no-cache' });
  if (!response.ok) throw new Error('Le modèle d’attestation est indisponible.');
  return response.arrayBuffer();
}

function certificateFileName(data: BoardingCertificateData, format: BoardingCertificateFormat): string {
  const generatedDate = data.generatedOn.split('-').reverse().join('-');
  return `Attestation d'embarquement - ${data.personName} - ${generatedDate}.${format}`;
}

export async function generateBoardingCertificate(
  format: BoardingCertificateFormat,
  overview: PlanningOverview,
  input: BoardingCertificateInput,
  templates: BoardingCertificateTemplates = {},
): Promise<GeneratedBoardingCertificate> {
  const data = buildBoardingCertificateData(overview, input);
  if (!templates.signature?.byteLength) throw new Error('La signature privée est indisponible.');
  const blob = format === 'docx'
    ? await buildDocx(templates.docx || await fetchTemplate('attestation-embarquement.docx'), templates.signature, data)
    : await buildPdf(
      templates.pdf || await fetchTemplate('attestation-embarquement.pdf'),
      templates.signature,
      data,
    );
  return { blob, fileName: certificateFileName(data, format), data };
}
