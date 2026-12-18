import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import type { LiftingControlPoint } from './liftingControls';
import { defaultChecks, INSPECTOR, type InspectionEntry, type LiftingInspection, type LiftingItem, type LiftingVessel } from './liftingModel';
import { buildLiftingPaperPdf } from './liftingPaperPdf';
import { buildLiftingPdf } from './liftingPdf';

const stamp = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC'), (character) => character.charCodeAt(0));
const recordedPoints: LiftingControlPoint[] = [
  { code: 'EG', fr: 'Premier point saisi par le vérificateur.' },
  { code: 'V3', fr: 'Deuxième point saisi par le vérificateur.', en: 'Second point entered by the inspector.' },
];
const demoVessel: LiftingVessel = {
  id: 1, company_id: 1, name: 'NAVIRE DÉMONSTRATION', acronym: 'DEMO',
  registration_number: '', call_sign: '', registration_port: '',
};
const report: LiftingInspection = {
  id: 1, company_id: 1, vessel_id: demoVessel.id, vessel_snapshot: demoVessel, kind: 'lifting', inspection_year: 2026,
  issued_on: '2026-11-29', expires_on: '2027-11-29', inspector_name: INSPECTOR, status: 'draft',
  revision: 1, certificate_id: null, storage_path: null, published_at: null, notes: '',
};

function configuredEntry(reference: number, points: LiftingControlPoint[], itemOverrides: Partial<LiftingItem> = {}): InspectionEntry {
  const item: LiftingItem = {
    id: reference, company_id: 1, vessel_id: demoVessel.id, kind: 'lifting',
    reference: String(reference), material_type: 'Grappins', description: `GRAPPIN ${reference}`,
    swl_tonnes: null, serial_number: '', location: '', notes: '', active: true, source_label: '', updated_at: '2026-11-29',
    ...itemOverrides, control_points: points,
  };
  const checks = defaultChecks(item);
  for (const point of points) checks[point.code] = 'ok';
  return {
    id: reference, inspection_id: report.id, item_id: reference, item_snapshot: item, checklist_version: 2,
    condition: 'good', observations: '', checks,
  };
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
  it('identifie la charge calculée depuis la valeur du contrôle sans modifier les valeurs renseignées', async () => {
    const cable = configuredEntry(100, recordedPoints, { mbl_tonnes: 426 / 9.80665, mbl_factor: 5 });
    const sling = configuredEntry(101, recordedPoints, { swl_tonnes: 3.5, mbl_factor: 7 });
    const shackle = configuredEntry(102, recordedPoints, { swl_tonnes: 6.5, mbl_tonnes: 39 });
    const { blob } = await buildLiftingPdf(report, [cable, sling, shackle], stamp);
    const { pageText } = await readPdf(blob);
    for (const label of ['MBL 43,44 tf', 'est. 9', 'MBL est. 24,5 tf', 'arr. 4', 'MBL 39 tf', 'arr. 7']) {
      expect(pageText[0]).toContain(`(${label}) Tj`);
    }
    expect(pageText[0]).not.toContain('est. 32,5');
    expect(pageText[0]).toContain('Est. = valeur calculée');
  });

  it('prints results and groups the frozen criteria by the equipment they apply to in a signed report', async () => {
    const first = configuredEntry(244, recordedPoints, { mbl_tonnes: 32.65 });
    const second = configuredEntry(245, recordedPoints);
    const third = configuredEntry(246, [{ code: 'EG', fr: 'Point propre au troisième matériel.' }]);
    const { blob, filename } = await buildLiftingPdf(report, [first, second, third], stamp);
    const { pdf, pageText } = await readPdf(blob);
    expect(pageText.join('')).toContain('MBL 32,65 tf');

    expect(filename).toBe('DEMO - Registre des Accessoires de Levage - 2026-11-29 - LEV-1.pdf');
    expect(pdf.getTitle()).toBe('Registre des Accessoires de Levage');
    for (const page of pageText) expect(page).toContain('REGISTRE DES ACCESSOIRES DE LEVAGE');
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

  it('uses the bilingual category captured with each item and identifies the separate standard guide', async () => {
    const category = { accessory_code: 'CUSTOM_8428AE', material_type: 'Palonniers' };
    const first = configuredEntry(401, recordedPoints, { ...category, description: 'PALONNIER 401', accessory_name_en: 'Lifting beams' });
    const second = configuredEntry(402, recordedPoints, { ...category, description: 'PALONNIER 402', accessory_name_en: 'Spreader beams' });
    const standard = configuredEntry(403, [{ code: 'V3', fr: 'Point révisé pour les manilles.' }], {
      description: 'MANILLE 403', accessory_code: 'SH', material_type: 'Manilles', accessory_name_en: 'Shackles',
    });
    const { blob } = await buildLiftingPdf(report, [first, second, standard], stamp);
    const { pageText } = await readPdf(blob);
    expect(pageText.join('\n')).not.toContain(category.accessory_code);
    expect(pageText[0]).toContain('Palonniers / Lifting beams');
    expect(pageText[0]).toContain('Palonniers / Spreader beams');
    expect(pageText[0].split('(OK)')).toHaveLength(6);
    const recordedNotice = pageText.at(-2);
    expect(recordedNotice).toContain('Palonniers / Lifting beams');
    expect(recordedNotice).toContain('Palonniers / Spreader beams');
    expect(recordedNotice).toContain('Matériel n° 401');
    expect(recordedNotice).toContain('Matériel n° 402');
    expect(recordedNotice).toContain('SH - Manilles / Shackles');
    expect(recordedNotice).toContain('Point révisé pour les manilles.');
    expect(pageText.at(-1)).toContain('Points standard par catégorie / Standard checks by category');
    expect(pageText.at(-1)).toContain('Suivre les points propres aux matériels listés dans la section précédente');
    expect(pageText.at(-1)).not.toContain('Point révisé pour les manilles.');
  });

  it('includes recorded points with the optional paper notice and draws blank boxes for their codes', async () => {
    const item = configuredEntry(244, recordedPoints, {
      description: 'PALONNIER 244', accessory_code: 'CUSTOM_8428AE', material_type: 'Palonniers', accessory_name_en: 'Lifting beams',
    }).item_snapshot;
    const withNotice = await buildLiftingPaperPdf(demoVessel, 'lifting', [item]);
    const withoutNotice = await buildLiftingPaperPdf(demoVessel, 'lifting', [item], { includeNotice: false });
    const paper = await readPdf(withNotice.blob);
    const paperWithoutNotice = await readPdf(withoutNotice.blob);
    const formPage = paper.pageText[0];
    expect(formPage).toContain('PALONNIER 244');
    expect(formPage).toContain('Palonniers / Lifting beams');
    expect(formPage.split('(C)')).toHaveLength(3);
    expect(formPage.split('(NC)')).toHaveLength(3);
    expect(formPage).not.toContain('Notice de contrôle à compléter.');
    expect(paper.pageText.at(-2)).toContain(recordedPoints[0].fr);
    expect(paperWithoutNotice.pageText.join('\n')).not.toContain(recordedPoints[0].fr);
  });
});
