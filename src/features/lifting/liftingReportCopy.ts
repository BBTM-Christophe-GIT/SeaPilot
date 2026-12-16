import type { SupabaseClient } from '@supabase/supabase-js';
import { LIFTING_REGISTER_TITLE } from './liftingSections';

const seapilotReport = /^\d+\/[^/]+\/lifting\/(\d+)\/\d+-[0-9a-f-]{36}\.pdf$/i;
const oldHeading = '(REGISTRE DES APPARAUX DE LEVAGE) Tj';
const newHeading = '(' + LIFTING_REGISTER_TITLE.toUpperCase() + ') Tj';

export function isLiftingReportPath(path: string) {
  return seapilotReport.test(path);
}

// Change just the jsPDF heading in a disposable copy. The inspection snapshot,
// inspector's stamp, dates and stored original must never be regenerated.
export async function liftingReportCopy(source: Blob, path: string): Promise<Blob> {
  const match = seapilotReport.exec(path);
  if (!match) return source;
  try {
    const { PDFDocument, PDFName, PDFRef, PDFRawStream, decodePDFRawStream, rgb } = await import('pdf-lib');
    const pdf = await PDFDocument.load(await source.arrayBuffer(), { updateMetadata: false });
    if (!pdf.getProducer()?.startsWith('jsPDF') || pdf.catalog.has(PDFName.of('AcroForm'))
      || pdf.catalog.has(PDFName.of('Perms'))) return source;

    const pages = pdf.getPages();
    if (!pages.length) return source;
    for (const page of pages) {
      const ref = page.node.get(PDFName.of('Contents'));
      const content = page.node.Contents();
      if (!(ref instanceof PDFRef) || !(content instanceof PDFRawStream)) return source;
      const bytes = decodePDFRawStream(content).decode();
      // The decoder is only used to locate the ASCII header. Preserve all
      // original bytes outside it, including accents in the observations.
      const text = new TextDecoder('latin1').decode(bytes);
      const offset = text.indexOf(oldHeading);
      if (offset < 0 || offset !== text.lastIndexOf(oldHeading)
        || !text.includes('(BBTM | Rapport LEV-' + match[1] + ' |')) return source;
      const updated = new Uint8Array(bytes.length + newHeading.length - oldHeading.length);
      updated.set(bytes.subarray(0, offset));
      updated.set(new TextEncoder().encode(newHeading), offset);
      updated.set(bytes.subarray(offset + oldHeading.length), offset + newHeading.length);
      pdf.context.assign(ref, pdf.context.flateStream(updated));
      page.drawText('Copie - intitulé actualisé', {
        x: page.getWidth() - 132, y: page.getHeight() - 42, size: 8, color: rgb(0.28, 0.35, 0.4),
      });
    }
    pdf.setTitle(LIFTING_REGISTER_TITLE);
    return new Blob([new Uint8Array(await pdf.save())], { type: 'application/pdf' });
  } catch {
    // An unsupported legacy file must remain available in its original form.
    return source;
  }
}

export async function downloadLiftingReport(client: SupabaseClient, path: string): Promise<Blob> {
  const { data, error } = await client.storage.from('fleet-certificates').download(path);
  if (error || !data?.size) throw error || new Error('Rapport introuvable.');
  return liftingReportCopy(data, path);
}
