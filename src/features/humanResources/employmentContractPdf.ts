import { PageSizes, PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import {
  EMPLOYMENT_CONTRACT_FIELDS, employmentContractValues, formatEmploymentContractDate, validateEmploymentContractDraft,
  type EmploymentContractDraft,
} from './employmentContractModel';
import {
  EMPLOYMENT_CONTRACT_RENEWAL_TITLE, validateEmploymentContractRenewal, type EmploymentContractRenewalDraft,
} from './employmentContractRenewal';
import { EMPLOYMENT_CONTRACT_PDF_LAYOUT } from './employmentContractPdfLayout';
import { renderEmploymentContractClauses } from './employmentContractClausesPdf';

export interface EmploymentContractEmployerSignature {
  bytes: Uint8Array;
  mimeType: 'image/png' | 'image/jpeg';
}

interface FieldRectangle {
  key: string; page: number; x: number; top: number; width: number; height: number;
  size: number; font: 'regular' | 'bold' | 'italic';
}

function printable(value: string): string {
  return value.replace(/[\u00a0\u202f]/g, ' ').replace(/\u2011/g, '-').replace(/\r\n|\r/g, '\n');
}

function wrap(value: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  for (const paragraph of value.split('\n')) {
    let line = '';
    for (const word of paragraph.trim().split(/\s+/).filter(Boolean)) {
      if (font.widthOfTextAtSize(line ? `${line} ${word}` : word, size) <= width) {
        line = line ? `${line} ${word}` : word;
        continue;
      }
      if (line) { lines.push(line); line = ''; }
      for (const character of word) {
        if (line && font.widthOfTextAtSize(line + character, size) > width) { lines.push(line); line = ''; }
        line += character;
      }
    }
    lines.push(line);
  }
  return lines;
}

function drawField(page: PDFPage, slot: FieldRectangle, value: string, font: PDFFont): void {
  const text = printable(value);
  const label = EMPLOYMENT_CONTRACT_FIELDS.find((field) => field.key === slot.key)?.label
    || (slot.key === 'fullName' ? 'Prénom et nom' : slot.key === 'collectiveClause' ? 'Convention collective applicable' : slot.key);
  try {
    for (const size of slot.size >= 10 ? [slot.size, slot.size - .5, slot.size - 1] : [slot.size]) {
      const lines = wrap(text, font, size, slot.width);
      const lineHeight = size * 1.15;
      const textHeight = font.heightAtSize(size) + (lines.length - 1) * lineHeight;
      if (textHeight > slot.height + .01) continue;
      const top = slot.top + (slot.height - textHeight) / 2;
      lines.forEach((line, index) => page.drawText(line, {
        x: slot.x, y: page.getHeight() - top - font.heightAtSize(size, { descender: false }) - index * lineHeight,
        size, font, color: rgb(0, 0, 0),
      }));
      return;
    }
  } catch {
    throw new Error(`${label} : le texte contient un caractère non pris en charge par le modèle PDF.`);
  }
  throw new Error(`${label} : le texte est trop long pour le modèle PDF BBTM. Corrigez la fiche RH avant de générer le contrat.`);
}

function validateEmployerSignature(signature: EmploymentContractEmployerSignature) {
  if (!signature.bytes?.length || signature.bytes.length > 2 * 1024 * 1024
    || !['image/png', 'image/jpeg'].includes(signature.mimeType)) {
    throw new Error('La signature enregistrée de Benjamin BON doit être une image PNG ou JPEG valide de moins de 2 Mo.');
  }
}

async function signAndSavePdf(
  pdf: PDFDocument, employerSignature: EmploymentContractEmployerSignature,
  boxes: { page: number; x: number; top: number; width: number; height: number }[],
  title: string, subject: string,
): Promise<Blob> {
  let signature;
  try {
    signature = employerSignature.mimeType === 'image/png'
      ? await pdf.embedPng(employerSignature.bytes) : await pdf.embedJpg(employerSignature.bytes);
  } catch { throw new Error('La signature enregistrée de Benjamin BON est illisible.'); }
  for (const box of boxes) {
    const scaled = signature.scaleToFit(box.width, box.height);
    const page = pdf.getPage(box.page);
    page.drawImage(signature, { x: box.x + (box.width - scaled.width) / 2,
      y: page.getHeight() - box.top - scaled.height, width: scaled.width, height: scaled.height });
  }
  pdf.setTitle(title);
  pdf.setAuthor('BBTM'); pdf.setCreator('SeaPilot');
  pdf.setSubject(subject);
  pdf.setCreationDate(new Date()); pdf.setModificationDate(new Date());
  return new Blob([new Uint8Array(await pdf.save())], { type: 'application/pdf' });
}

/** Fill the original unsigned BBTM layout and append the private Benjamin BON signature. */
export async function generateEmploymentContractPdf(
  draft: EmploymentContractDraft,
  employerSignature: EmploymentContractEmployerSignature,
  templateBytes?: ArrayBuffer | Uint8Array,
): Promise<Blob> {
  const signedDraft = {
    ...draft,
    signatureDate: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' }).format(new Date()),
    employerRepresentative: 'Benjamin BON',
  };
  const issues = validateEmploymentContractDraft(signedDraft);
  if (issues.length) throw new Error(issues.join('\n'));
  validateEmployerSignature(employerSignature);
  let bytes = templateBytes;
  if (!bytes) {
    const response = await fetch(`${import.meta.env.BASE_URL}templates/employment-contract-${draft.type.toLowerCase()}-bbtm.pdf`);
    if (!response.ok) throw new Error('Le modèle PDF BBTM du contrat est indisponible.');
    bytes = await response.arrayBuffer();
  }
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  if (pdf.getPageCount() !== 3) throw new Error('Le modèle PDF BBTM doit contenir ses trois pages.');
  const [regular, bold, italic, symbol] = await Promise.all([
    pdf.embedFont(StandardFonts.Helvetica), pdf.embedFont(StandardFonts.HelveticaBold), pdf.embedFont(StandardFonts.HelveticaOblique),
    pdf.embedFont(StandardFonts.Symbol),
  ]);
  const fonts = { regular, bold, italic, symbol };
  const values: Record<string, string> = {
    ...employmentContractValues(signedDraft),
    fullName: `${draft.firstName.trim()} ${draft.lastName.trim().toLocaleUpperCase('fr-FR')}`,
    collectiveClause: `La ${draft.collectiveAgreement.trim()}.`,
  };
  values.employeeSignatureLabel = `15. Signature de ${values.fullName}`;
  values.grossMonthlySalary += ' €';
  const layout = EMPLOYMENT_CONTRACT_PDF_LAYOUT[draft.type];
  for (const slot of layout.slots) {
    const page = pdf.getPage(slot.page);
    if (slot.page === 0 && (slot.key === 'signatureDate' || slot.key === 'employerRepresentative')) {
      // Both unsigned templates already contain “Le” at y=176.42 pt in the armateur cell.
      const date = slot.key === 'signatureDate';
      page.drawText(date ? values.signatureDate : 'Benjamin BON - Président', {
        x: slot.x, y: date ? 176.42 : 188.60, font: regular, size: 9.96,
      });
    } else drawField(page, slot, values[slot.key], fonts[slot.font]);
  }
  const box = await renderEmploymentContractClauses(pdf, signedDraft, values, fonts);
  const firstPageBox = { page: 0, x: 302.81, top: 672, width: 120, height: 48 };
  return signAndSavePdf(pdf, employerSignature, [firstPageBox, box], `Contrat ${draft.type} - ${values.fullName}`, `Contrat de travail ${draft.type}`);
}

/** A renewal changes only the term of the CDD. Keep the original pay and job clauses out of this PDF. */
export async function generateEmploymentContractRenewalPdf(
  draft: EmploymentContractRenewalDraft, employerSignature: EmploymentContractEmployerSignature,
): Promise<Blob> {
  const issues = validateEmploymentContractRenewal(draft);
  if (issues.length) throw new Error(issues.join('\n'));
  validateEmployerSignature(employerSignature);
  const response = await fetch(`${import.meta.env.BASE_URL}bbtm-report-logo.png`);
  if (!response.ok) throw new Error('Le logo BBTM de l’avenant est indisponible.');
  const pdf = await PDFDocument.create();
  const page = pdf.addPage(PageSizes.A4);
  const [regular, bold, logo] = await Promise.all([
    pdf.embedFont(StandardFonts.Helvetica), pdf.embedFont(StandardFonts.HelveticaBold),
    pdf.embedPng(await response.arrayBuffer()),
  ]);
  const { width, height } = page.getSize();
  const left = 71, bodyWidth = width - 2 * left;
  const blue = rgb(47 / 255, 84 / 255, 150 / 255);
  const black = rgb(0, 0, 0);
  const fullName = `${draft.firstName.trim()} ${draft.lastName.trim().toLocaleUpperCase('fr-FR')}`;
  const date = formatEmploymentContractDate;

  page.drawImage(logo, { x: left, y: height - 95, width: 56, height: 56 });
  page.drawRectangle({ x: left + 66, y: height - 97, width: bodyWidth - 66, height: 60, borderColor: black, borderWidth: .6 });
  const title = EMPLOYMENT_CONTRACT_RENEWAL_TITLE.replace(' À DURÉE', '\nÀ DURÉE');
  title.split('\n').forEach((line, index) => {
    const x = left + 66 + (bodyWidth - 66 - bold.widthOfTextAtSize(line, 14)) / 2;
    page.drawText(line, { x, y: height - 62 - index * 19, font: bold, size: 14, color: blue });
  });

  let top = 131;
  function paragraph(text: string, font = regular, color = black, gap = 0, size = 11) {
    top += gap;
    let lines: string[];
    try { lines = wrap(printable(text).replace(/\s+/g, ' '), font, size, bodyWidth); }
    catch { throw new Error('Le texte de l’avenant contient un caractère non pris en charge par le modèle PDF.'); }
    for (const line of lines) {
      page.drawText(line, { x: left, y: height - top, font, size, color });
      top += size * 1.4;
    }
  }
  paragraph('ENTRE', bold, blue);
  paragraph('Benjamin Bon Travaux Maritimes SAS', bold, black, 5);
  paragraph('15 impasse du Pou, 50340 Le Rozel');
  paragraph('SIRET 884 601 170 00019 · N° armateur SPR 9254');
  paragraph('Représentée par Benjamin BON, président.');
  paragraph('ET', bold, blue, 13);
  paragraph(fullName, bold, black, 5);
  if (draft.sailorNumber.trim()) paragraph(`N° de marin ${draft.sailorNumber.trim()}`);
  paragraph(`Le contrat d’engagement maritime à durée déterminée conclu entre les parties court du ${date(draft.originalStartDate)} au ${date(draft.previousEndDate)} inclus.`, regular, black, 16);
  paragraph(`ARTICLE 1 — RENOUVELLEMENT N° ${draft.renewalNumber} DU CONTRAT`, bold, blue, 15);
  paragraph(`Les parties conviennent de renouveler ce contrat du ${date(draft.renewalStartDate)} au ${date(draft.renewedEndDate)} inclus.`, regular, black, 5);
  if (draft.reason.trim()) {
    paragraph('Motif du renouvellement', bold, black, 8);
    paragraph(draft.reason, regular, black, 0, 10);
  }
  paragraph('ARTICLE 2 — DISPOSITIONS INCHANGÉES', bold, blue, 15);
  paragraph('Le contrat initial et ses éventuels avenants forment avec le présent acte un ensemble à lire conjointement. Les autres clauses restent inchangées. Aucun nouvel essai ne commence.', regular, black, 5, 10);

  // Reserve the signature area even for long reasons or names. Never issue clipped text.
  const tableTop = 635, cellWidth = bodyWidth / 2;
  if (top > tableTop - 34) throw new Error('Le texte est trop long pour le modèle PDF de l’avenant. Vérifiez le motif et l’identité du marin.');
  drawField(page, { key: 'signaturePlace', page: 0, x: left, top: tableTop - 32,
    width: bodyWidth, height: 29, size: 10, font: 'regular' },
    `Lieu de conclusion — ${draft.signaturePlace.trim()}, le ${date(draft.signatureDate, true)}, en deux exemplaires.`, regular);
  page.drawRectangle({ x: left, y: height - tableTop - 125, width: bodyWidth, height: 125, borderColor: black, borderWidth: .6 });
  page.drawLine({ start: { x: width / 2, y: height - tableTop }, end: { x: width / 2, y: height - tableTop - 125 }, thickness: .6 });
  page.drawLine({ start: { x: left, y: height - tableTop - 25 }, end: { x: width - left, y: height - tableTop - 25 }, thickness: .6 });
  page.drawText('Pour l’armateur', { x: left + 10, y: height - tableTop - 16, font: bold, size: 10 });
  page.drawText('Signature du marin', { x: left + cellWidth + 10, y: height - tableTop - 16, font: bold, size: 10 });
  page.drawText('Benjamin BON, président', { x: left + 10, y: height - tableTop - 43, font: regular, size: 10 });
  drawField(page, { key: 'fullName', page: 0, x: left + cellWidth + 10, top: tableTop + 28,
    width: cellWidth - 20, height: 23, size: 10, font: 'regular' }, fullName, regular);
  page.drawText('www.bbtm.fr', { x: left, y: 40, font: regular, size: 10, color: blue });
  page.drawText('1', { x: width - left - 6, y: 40, font: regular, size: 10, color: blue });
  return signAndSavePdf(pdf, employerSignature, [{ page: 0, x: left + 10, top: tableTop + 54, width: 125, height: 60 }],
    `Avenant CDD - ${fullName}`, EMPLOYMENT_CONTRACT_RENEWAL_TITLE);
}
