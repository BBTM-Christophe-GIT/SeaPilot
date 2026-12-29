import type { PDFDocument, PDFFont, PDFImage } from 'pdf-lib';
import { frenchDate, type DisciplinaryLetter } from './disciplinaryModel';
import { disciplinaryParagraphs, type DisciplinaryParagraph, type DisciplinaryTextStyle } from './disciplinaryParagraphs';

// Points on the A4 stationery exported from disciplinary-letterhead-bbtm.docx.
const MARGIN = 71, TOP = 163, BOTTOM = 111;
const normal: DisciplinaryTextStyle = {
  font: 'Arial', size: 22, bold: false, italic: false, underline: false, align: 'left', href: '', quote: false,
};

function paragraph(text: string, align = 'right', bold = false): DisciplinaryParagraph {
  const style = { ...normal, align, bold };
  return { style, runs: [{ text, style }] };
}

async function letterhead() {
  const response = await fetch('/templates/disciplinary-letterhead-bbtm.pdf');
  if (!response.ok) throw new Error('Le papier à en-tête BBTM ne peut pas être chargé.');
  return new Uint8Array(await response.arrayBuffer());
}

async function embedSignature(pdf: PDFDocument, data: string, draft: boolean): Promise<PDFImage | undefined> {
  if (!data && draft) return;
  if (!data) throw new Error('La signature de l’émetteur manque sur le courrier validé.');
  const match = data.match(/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) throw new Error('La signature doit être une image PNG ou JPEG.');
  try {
    const bytes = Uint8Array.from(atob(match[2]), char => char.charCodeAt(0));
    return await (match[1] === 'png' ? pdf.embedPng(bytes) : pdf.embedJpg(bytes));
  } catch {
    throw new Error('La signature de l’émetteur est illisible. Vérifiez le fichier PNG ou JPEG.');
  }
}

interface Piece { text: string; width: number; font: PDFFont; size: number; underline: boolean }
interface Line { pieces: Piece[]; x: number; height: number; gap: number; marker?: string }

function wrapParagraph({ style, runs, list }: DisciplinaryParagraph, width: number, fontFor: (style: DisciplinaryTextStyle) => PDFFont) {
  const indent = list ? Math.min(list.depth + 1, 8) * 18 : style.quote ? 18 : 0;
  const available = width - indent;
  const lines: Line[] = [];
  let pieces: Piece[] = [], used = 0, space = false;
  function flush() {
    const offset = style.align === 'right' ? available - used : style.align === 'center' ? (available - used) / 2 : 0;
    const marker = !lines.length && list ? (list.ordered ? `${list.index}.` : '•') : undefined;
    lines.push({ pieces, x: MARGIN + indent + offset, height: style.size / 2 + 3, gap: 0, marker });
    pieces = [];
    used = 0;
    space = false;
  }
  for (const { text, style: run } of runs) {
    const font = fontFor(run), size = run.size / 2;
    const measure = (value: string) => font.widthOfTextAtSize(value, size);
    function append(value: string) {
      const width = measure(value);
      const last = pieces.at(-1), underline = run.underline || Boolean(run.href);
      if (last && last.font === font && last.size === size && last.underline === underline) {
        last.text += value;
        last.width += width;
      } else pieces.push({ text: value, width, font, size, underline });
      used += width;
    }
    const clean = text.normalize('NFC').replace(/\r\n?/g, '\n').replace(/[‐‑]/g, '-').replace(/[\u200b\ufeff]/g, '');
    for (const word of clean.match(/\n|[^\S\n]+|\S+/g) ?? []) {
      if (word === '\n') { flush(); continue; }
      if (!word.trim()) { space = used > 0; continue; }
      const wordWidth = measure(word);
      if (used && used + wordWidth + (space ? measure(' ') : 0) > available) flush();
      if (space) append(' ');
      space = false;
      if (wordWidth <= available) append(word);
      else {
        // A pasted reference or URL can be wider than a whole line.
        for (const char of word) {
          if (used + measure(char) > available) flush();
          append(char);
        }
      }
    }
  }
  if (pieces.length || !lines.length) flush();
  lines[lines.length - 1].gap = list ? 3 : 6;
  return lines;
}

/** Generate locally from the selected letter, including its own signature even when read from history. */
export async function buildDisciplinaryPdf(letter: DisciplinaryLetter, draft: boolean, templateBytes?: Uint8Array): Promise<Blob> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  const signature = await embedSignature(pdf, letter.signatureDataUrl, draft);
  const [paper] = await pdf.embedPdf(templateBytes ?? await letterhead(), [0]);
  const { width, height } = paper;
  const fonts = await Promise.all([
    StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.HelveticaOblique, StandardFonts.HelveticaBoldOblique,
    StandardFonts.TimesRoman, StandardFonts.TimesRomanBold, StandardFonts.TimesRomanItalic, StandardFonts.TimesRomanBoldItalic,
  ].map(font => pdf.embedFont(font)));
  const fontFor = (style: DisciplinaryTextStyle) => fonts[(style.font === 'Times New Roman' ? 4 : 0) + (style.italic ? 2 : 0) + (style.bold ? 1 : 0)];
  pdf.setTitle(`${draft ? 'PROJET — ' : ''}${letter.subject}`);
  pdf.setAuthor(letter.emitterName);
  pdf.setCreator('SeaPilot');
  const blocks = [
    paragraph(`${letter.employeeName}\n${letter.address}`),
    paragraph(`Cherbourg-en-Cotentin, le ${frenchDate(letter.date)}`),
    paragraph(`Objet : ${letter.subject}`, 'left', true),
    ...disciplinaryParagraphs(letter.body),
    paragraph(`${letter.emitterName}\n${letter.emitterFunction}`),
  ];
  const layout = blocks.map(block => {
    try { return wrapParagraph(block, width - MARGIN * 2, fontFor); }
    catch { throw new Error('Le courrier contient un caractère non pris en charge en PDF. Vérifiez les caractères spéciaux ou téléchargez le fichier Word.'); }
  });
  const imageSize = signature?.scaleToFit(144, 54);
  const signatureHeight = imageSize?.height ?? 14;
  const blockHeight = (lines: Line[]) => lines.reduce((sum, line) => sum + line.height + line.gap, 0);
  const closingHeight = blockHeight(layout[layout.length - 1]) + signatureHeight;

  function addPage() {
    const page = pdf.addPage([width, height]);
    page.drawPage(paper);
    if (draft) page.drawText('PROJET', { x: MARGIN, y: height - 58, font: fonts[1], size: 12, color: rgb(0.55, 0.26, 0.04) });
    return page;
  }
  let page = addPage(), y = height - TOP;
  function reserve(points: number) {
    if (y - points < BOTTOM && y < height - TOP) {
      page = addPage();
      y = height - TOP;
    }
  }
  layout.forEach((lines, index) => {
    // Keep headings with the next line, and the closing salutation with the signatory.
    const last = index === layout.length - 1, closing = index === layout.length - 2;
    const heading = index === 2 || blocks[index].style.size > 22;
    if (last) reserve(closingHeight);
    else if (closing && lines.length <= 4) reserve(blockHeight(lines) + closingHeight);
    else if (heading) reserve(blockHeight(lines) + layout[index + 1][0].height);
    for (const [lineIndex, line] of lines.entries()) {
      if (closing && lineIndex === lines.length - 1) reserve(line.height + line.gap + closingHeight);
      reserve(line.height);
      y -= line.height;
      let x = line.x;
      if (line.marker) page.drawText(line.marker, { x: x - 5 - fonts[0].widthOfTextAtSize(line.marker, 11), y, font: fonts[0], size: 11 });
      for (const piece of line.pieces) {
        page.drawText(piece.text, { x, y, font: piece.font, size: piece.size });
        if (piece.underline) page.drawLine({ start: { x, y: y - 1.5 }, end: { x: x + piece.width, y: y - 1.5 }, thickness: 0.5 });
        x += piece.width;
      }
      y -= line.gap;
    }
  });
  reserve(signatureHeight);
  if (signature && imageSize) {
    page.drawImage(signature, { x: width - MARGIN - imageSize.width, y: y - imageSize.height, ...imageSize });
  } else {
    const label = 'Signature à ajouter';
    page.drawText(label, { x: width - MARGIN - fonts[2].widthOfTextAtSize(label, 10), y: y - 10, font: fonts[2], size: 10 });
  }
  const pages = pdf.getPages();
  if (pages.length > 1) pages.forEach((sheet, index) => {
    const label = `${index + 1} / ${pages.length}`;
    sheet.drawText(label, { x: (width - fonts[0].widthOfTextAtSize(label, 9)) / 2, y: 30, font: fonts[0], size: 9 });
  });
  return new Blob([new Uint8Array(await pdf.save())], { type: 'application/pdf' });
}
