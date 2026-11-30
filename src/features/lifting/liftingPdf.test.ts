import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import type { LiftingControlPoint } from './liftingControls';
import { defaultChecks, type InspectionEntry } from './liftingModel';
import { buildLiftingPaperPdf } from './liftingPaperPdf';
import { buildLiftingPdf } from './liftingPdf';
import { createLiftingPreviewClient, demoVessel } from './liftingPreview';
import { fetchInspectionEntries, fetchLiftingRegister, startLiftingInspection } from './liftingQueries';

const stamp = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC'), (character) => character.charCodeAt(0));
const recordedPoints: LiftingControlPoint[] = [
  { code: 'EG', fr: 'Premier point saisi par le vérificateur.' },
  { code: 'V3', fr: 'Deuxième point saisi par le vérificateur.', en: 'Second point entered by the inspector.' },
];

async function inspectionFixture() {
  const client = createLiftingPreviewClient();
  const id = await startLiftingInspection(client, demoVessel.id, 'lifting', '2026-11-29', '2027-11-29');
  const [entry] = await fetchInspectionEntries(client, id);
  const { inspections: [report] } = await fetchLiftingRegister(client, demoVessel.id, 'lifting');
  return { entry, report };
}

function grappleEntry(base: InspectionEntry, reference: number, points: LiftingControlPoint[]): InspectionEntry {
  const item = {
    ...base.item_snapshot, id: reference, reference: String(reference), material_type: 'Grappins',
    description: `GRAPPIN ${reference}`, control_points: points,
  };
  const checks = defaultChecks(item);
  for (const point of points) checks[point.code] = 'ok';
  return { ...base, id: reference, item_id: reference, item_snapshot: item, condition: 'good', checks };
}

async function readPdf(blob: Blob) {
  const pdf = await PDFDocument.load(await blob.arrayBuffer());
  const pageText = pdf.getPages().map((page) => {
    const contents = page.node.Contents();
    if (!contents) return '';
    const streams = contents instanceof PDFArray ? contents.asArray() : [contents];
    return streams.map((ref) => {
      const stream = pdf.context.lookup(ref);
      return stream instanceof PDFRawStream ? new TextDecoder('latin1').decode(decodePDFRawStream(stream).decode()) : '';
    }).join('\n');
  });
  return { pdf, pageText };
}

describe('recorded lifting control points in PDFs', () => {
  it('prints results and groups the frozen criteria by the equipment they apply to in a signed report', async () => {
    const { entry, report } = await inspectionFixture();
    const first = grappleEntry(entry, 244, recordedPoints);
    const second = grappleEntry(entry, 245, recordedPoints);
    const third = grappleEntry(entry, 246, [{ code: 'EG', fr: 'Point propre au troisième matériel.' }]);
    const { blob, filename } = await buildLiftingPdf(report, [first, second, third], stamp);
    const { pdf, pageText } = await readPdf(blob);

    expect(filename).not.toContain('BROUILLON');
    expect(pageText[0]).toContain('GRAPPIN 244');
    expect(pageText[0]).toContain('(OK)');
    const expandedNotice = pageText.at(-2)!;
    expect(expandedNotice).toContain('POINTS DE CONTRÔLE RENSEIGNÉS');
    expect(expandedNotice).toContain('GP - Grappins');
    expect(expandedNotice).toContain('Matériels n° 244, 245');
    expect(expandedNotice).toContain('Matériel n° 246');
    expect(expandedNotice).toContain('Point propre au troisième matériel.');
    expect(expandedNotice.split(recordedPoints[0].fr)).toHaveLength(2);
    expect(expandedNotice).toContain(recordedPoints[1].en);
    expect(pageText.at(-1)).toContain('NOTICE EXPLICATIVE DES CONTRÔLES');
    expect(pageText.at(-1)).toContain('Les points renseignés par matériel figurent dans la section précédente.');
    expect(pdf.getPages().at(-1)!.getWidth()).toBeCloseTo(1190.55, 0);
  });

  it('includes recorded points with the optional paper notice and draws blank boxes for their codes', async () => {
    const { entry } = await inspectionFixture();
    const item = grappleEntry(entry, 244, recordedPoints).item_snapshot;
    const withNotice = await buildLiftingPaperPdf(demoVessel, 'lifting', [item]);
    const withoutNotice = await buildLiftingPaperPdf(demoVessel, 'lifting', [item], { includeNotice: false });
    const paper = await readPdf(withNotice.blob);
    const paperWithoutNotice = await readPdf(withoutNotice.blob);
    const formPage = paper.pageText[0];
    expect(formPage).toContain('GRAPPIN 244');
    expect(formPage.split('(C)')).toHaveLength(3);
    expect(formPage.split('(NC)')).toHaveLength(3);
    expect(formPage).not.toContain('Notice de contrôle à compléter.');
    expect(paper.pageText.at(-2)).toContain(recordedPoints[0].fr);
    expect(paperWithoutNotice.pageText.join('\n')).not.toContain(recordedPoints[0].fr);
  });
});
