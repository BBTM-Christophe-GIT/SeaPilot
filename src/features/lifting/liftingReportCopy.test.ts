import type { SupabaseClient } from '@supabase/supabase-js';
import { jsPDF } from 'jspdf';
import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import {
  loadFleetCertificatePreview, prepareFleetCertificateDownload, type FleetCertificateRecord,
} from '../fleetCertificates/fleetCertificateQueries';
import { downloadLiftingReport, liftingReportCopy } from './liftingReportCopy';
import { LIFTING_REGISTER_TITLE } from './liftingSections';

const path = '1/GRY/lifting/281/4-abc12345-ffff-4c33-abc1-123456789abc.pdf';
const oldTitle = 'REGISTRE DES APPARAUX DE LEVAGE';
function fixture(title = oldTitle) {
  const doc = new jsPDF({ compress: true, format: 'a4', orientation: 'landscape' });
  for (let i = 0; i < 2; i++) {
    if (i) doc.addPage();
    doc.text(title, 14, 15);
    doc.text('Contrôle effectué · État vérifié', 14, 60);
    doc.text('BBTM | Rapport LEV-281 | Révision 4 | 21/09/2026', 14, 202);
  }
  return doc.output('blob');
}

async function pages(file: Blob) {
  const pdf = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
  return pdf.getPages().map(page => {
    const contents = page.node.Contents();
    const streams = contents instanceof PDFArray ? contents.asArray().map(ref => pdf.context.lookup(ref)) : [contents];
    return streams.filter((stream): stream is PDFRawStream => stream instanceof PDFRawStream)
      .map(stream => new TextDecoder('latin1').decode(decodePDFRawStream(stream).decode())).join('\n');
  });
}

describe('Copies du registre de levage', () => {
  it('actualise le titre dans le registre, la prévisualisation et le téléchargement flotte sans écraser le PDF publié', async () => {
    const source = fixture();
    const download = vi.fn().mockResolvedValue({ data: source, error: null });
    const client = { storage: { from: () => ({ download }) } } as unknown as SupabaseClient;
    const certificate = {
      storagePath: path, storageBucket: 'fleet-certificates', categoryKey: '08-3-accessoires-levage',
      fileName: 'GRY - ' + LIFTING_REGISTER_TITLE + ' - 2026-09-21 - LEV-281.pdf', originalFileName: 'historique.pdf',
    } as FleetCertificateRecord;
    const exported = await prepareFleetCertificateDownload(client, [certificate]);
    const preview = await loadFleetCertificatePreview(client, certificate);
    const register = await downloadLiftingReport(client, path);
    expect(exported.fileName).toBe(certificate.fileName);
    expect(download).toHaveBeenCalledWith(path);
    for (const copy of [exported.blob, preview as Blob, register]) {
      const result = await pages(copy);
      expect(result).toHaveLength(2);
      for (const page of result) {
        expect(page).toContain(LIFTING_REGISTER_TITLE.toUpperCase());
        expect(page).not.toContain(oldTitle);
        expect(page).toContain('Contrôle effectué · État vérifié');
        expect(page).toContain('BBTM | Rapport LEV-281 | Révision 4 | 21/09/2026');
      }
    }
    expect((await pages(source)).every(page => page.includes(oldTitle))).toBe(true);
  });

  it('ne transforme ni les imports, ni les remorques, ni les rapports déjà à jour ou non reconnus', async () => {
    const old = fixture();
    expect(await liftingReportCopy(old, '1/GRY/sharepoint/ancienne-visite.pdf')).toBe(old);
    expect(await liftingReportCopy(old, path.replace('/281/', '/100/'))).toBe(old);
    for (const original of [fixture(LIFTING_REGISTER_TITLE.toUpperCase()), fixture('REGISTRE DE SUIVI DES REMORQUES'), new Blob(['inconnu'])]) {
      expect(await liftingReportCopy(original, path)).toBe(original);
    }
  });
});
