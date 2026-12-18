import { degrees, PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream, type PDFPage } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import type { InspectionEntry, LiftingInspection, LiftingItem } from '../lifting/liftingModel';
import { buildLiftingPdf } from '../lifting/liftingPdf';
import { assembleTowingPlanParts, assembleTowingPlanPdf, type TowingPlanAnnexInput } from './towingPlanAnnexes';

const pixel = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC'), c => c.charCodeAt(0));
const report: LiftingInspection = {
  id: 8, company_id: 1, vessel_id: 4, kind: 'lifting', inspection_year: 2026,
  issued_on: '2026-10-10', expires_on: '2027-10-10', inspector_name: 'TEST', status: 'published',
  revision: 1, certificate_id: null, storage_path: null, published_at: null, notes: '',
  vessel_snapshot: { id: 4, company_id: 1, name: 'TEST', acronym: 'TEST', registration_number: '', call_sign: '', registration_port: '' },
};

function item(id: number, reference = String(id)): LiftingItem {
  return {
    id, reference, company_id: 1, vessel_id: 4, kind: 'lifting', material_type: 'Manilles', description: 'Accessoire ' + reference,
    serial_number: 'Serie ' + id, swl_tonnes: 1, location: '', notes: '', active: true, source_label: '', updated_at: '2026-10-10',
  };
}

async function register(items: LiftingItem[], inspection = report) {
  const entries = items.map((item): InspectionEntry => ({
    id: item.id, inspection_id: inspection.id, item_id: item.id, item_snapshot: item, condition: 'pending', observations: '', checks: {},
  }));
  const { blob } = await buildLiftingPdf(inspection, entries, pixel);
  return { inspectionId: inspection.id, entries, bytes: new Uint8Array(await blob.arrayBuffer()) };
}

async function sample(title: string, rotations = [0]) {
  const pdf = await PDFDocument.create();
  for (const angle of rotations) {
    const page = pdf.addPage([340, 500]);
    page.setCropBox(10, 20, 320, 460);
    page.setRotation(degrees(angle));
    page.drawText(title, { x: 10, y: 460 });
  }
  return pdf.save();
}

function content(page: PDFPage) {
  const contents = page.node.Contents();
  return (contents instanceof PDFArray ? contents.asArray() : [contents]).map((ref) => {
    const stream = page.doc.context.lookup(ref);
    if (!(stream instanceof PDFRawStream)) return '';
    return new TextDecoder('latin1').decode(decodePDFRawStream(stream).decode())
      .replace(/<([0-9A-F]+)>(?= Tj)/g, (_, hex: string) => hex.replace(/../g, val => String.fromCharCode(parseInt(val, 16))));
  }).join('\n');
}

async function input(): Promise<TowingPlanAnnexInput> {
  const inventory = [item(1), item(2, 'AC-244-01')];
  return {
    drawing: await sample('Dessin'), vesselName: 'TEST', inventory, apave: await sample('Annexe finale'),
    markers: [{ number: 3, item: inventory[1], certificates: [{ fileName: 'test.pdf', bytes: await sample('Justificatif') }] }],
  };
}

describe('towing plan annexes', () => {
  it('imprime la CMU estimée et la charge de rupture en tf dans l’inventaire joint', async () => {
    const data = await input();
    Object.assign(data.markers[0].item, { swl_tonnes: null, mbl_tonnes: 426 / 9.80665, mbl_factor: 5 });
    const parts = await assembleTowingPlanParts(data);
    const list = content((await PDFDocument.load(parts[2].bytes)).getPage(0));
    expect(list).toContain('(est. 9) Tj');
    expect(list).toContain('MBL 43,44 tf');
    expect(list).toContain('MBL est. 5 tf');
    expect(list).toContain('Est. = valeur calculée');
  });

  it('annote séparément les registres de deux navires qui emploient la même référence et garde APAVE en fin de PDF', async () => {
    const data = await input();
    data.register = await register(data.inventory);
    const secondItem = { ...item(20, data.inventory[1].reference), vessel_id: 9 };
    const attachedItem = { ...item(21, 'A13'), vessel_id: 9 };
    const inventory = [secondItem, attachedItem];
    data.second = {
      vesselName: 'LANDEMER', inventory,
      register: await register(inventory, { ...report, id: 33, vessel_id: 9,
        vessel_snapshot: { ...report.vessel_snapshot, id: 9, name: 'LANDEMER' } }),
      markers: [
        { number: 12, item: attachedItem, certificates: [{ fileName: 'A.pdf', bytes: await sample('Deuxième pièce') }] },
        { number: 11, item: secondItem, certificates: [] },
      ],
    };
    const pages = (await PDFDocument.load(await assembleTowingPlanPdf(data))).getPages().map(content);
    const firstPages = (await PDFDocument.load(data.register.bytes)).getPageCount();
    const secondPages = (await PDFDocument.load(data.second.register!.bytes)).getPageCount();
    expect(pages).toHaveLength(4 + firstPages + secondPages);
    expect(pages[1]).toContain('Repère 3 - AC-244-01 - Manilles - TEST');
    expect(pages[2]).toContain('Repère 12 - A13 - Manilles - LANDEMER');
    expect(pages[3]).toContain('Rapport LEV-8');
    expect(pages[3]).toContain('03 Tj');
    expect(pages[3]).not.toContain('11 Tj');
    const secondRegister = pages[3 + firstPages];
    expect(secondRegister).toContain('Rapport LEV-33');
    expect(secondRegister).toContain('11 Tj');
    expect(secondRegister).toContain('12 Tj');
    expect(secondRegister).not.toContain('03 Tj');
    expect(pages.at(-1)).toContain('Annexe finale');
    expect(pages.join('')).not.toContain('Certificat non fourni');
  });

  it('marks only the identified row on the original SeaPilot layout, including a wrapped historical reference', async () => {
    const data = await input();
    data.register = await register(data.inventory);
    data.markers[0].item = { ...data.inventory[1], reference: 'NEW' };
    const source = await PDFDocument.load(data.register.bytes);
    const pdf = await PDFDocument.load(await assembleTowingPlanPdf(data));
    const pages = pdf.getPages().map(content);
    expect(pages).toHaveLength(source.getPageCount() + 3);
    expect(pages[0]).toContain('Dessin');
    expect(pages[1]).toContain('Repère 3 - NEW');
    expect(pages[1]).toContain('Justificatif');
    expect(pages[2]).toContain('Rapport LEV-8');
    expect(pages[2]).toContain('Copie annotée');
    const mark = pages[2].match(/1 0 0 1 ([\d.]+) ([\d.]+) Tm\s+03 Tj/);
    expect(mark).not.toBeNull();
    // The ID column starts 14 mm from the left. The label ends in the margin.
    expect(Number(mark![1]) + 12).toBeLessThan(14 * 72 / 25.4);
    expect(pages[2].match(/1 0\.84 0\.16 rg/g)).toHaveLength(1);
    expect(pages.at(-1)).toContain('Annexe finale');
    expect(content(source.getPage(0))).not.toContain('Copie annotée');
  });

  it('retains all documents for two items under a shared marker and extends each rotated crop box outside the original', async () => {
    const data = await input();
    data.markers[0].number = 1;
    data.markers[0].certificates = [
      { fileName: 'directions.pdf', bytes: await sample('Original', [0, 90, 180, 270]) },
      { fileName: 'image.png', bytes: pixel },
    ];
    data.markers.push({ number: 1, item: data.inventory[0], certificates: [{ fileName: '../nom:*?.pdf', bytes: await sample('Autre') }] });
    const parts = await assembleTowingPlanParts(data);
    expect(parts.map(p => p.fileName.slice(0, 2))).toEqual(['01', '02', '03', '04', '05', '06']);
    expect(parts[0].bytes).toBe(data.drawing);
    expect(parts.at(-1)?.bytes).toBe(data.apave);
    expect(parts[3].fileName).not.toMatch(/[/:*?]/);
    const cert = await PDFDocument.load(parts[1].bytes);
    expect(cert.getPages().map(p => p.getCropBox())).toEqual([
      { x: 10, y: 20, width: 320, height: 492 }, { x: -22, y: 20, width: 352, height: 460 },
      { x: 10, y: -12, width: 320, height: 492 }, { x: 10, y: 20, width: 352, height: 460 },
    ]);
    for (const page of cert.getPages()) {
      expect(content(page)).toContain('Original');
      expect(content(page)).toContain('Repère 1 - AC-244-01');
    }
    expect(content((await PDFDocument.load(parts[2].bytes)).getPage(0))).toContain('image.png');
    expect(content((await PDFDocument.load(parts[3].bytes)).getPage(0))).toContain('Repère 1 - 1');
  });

  it('uses a highlighted inventory plus the report for transferred, replaced, or ambiguous equipment and scans', async () => {
    const data = await input();
    const [first, second] = data.inventory;
    const valid = await register(data.inventory);
    const duplicate = await register([{ ...first, reference: second.reference }, second]);
    for (const [selected, source] of [
      [{ ...second, assignment_version: 2 }, valid],
      [{ ...second, service_version: 2 }, valid],
      [{ ...second, latestEntry: null }, valid],
      [second, duplicate],
      [second, { ...valid, bytes: await sample('Scan') }],
    ] as const) {
      data.register = source;
      data.markers[0].item = selected;
      const parts = await assembleTowingPlanParts(data);
      expect(parts[2].fileName).toContain('Inventaire');
      const list = content((await PDFDocument.load(parts[2].bytes)).getPage(0));
      expect(list).toContain('AC-244-01');
      expect(list).toContain('Serie 1');
      expect(list).toContain('(03) Tj');
      expect(list).toContain('1. 0.92 0.54 rg');
      expect(parts[3].fileName).toContain('LEV-8');
      expect(parts[3].bytes).toBe(source.bytes);
      expect(content((await PDFDocument.load(parts[3].bytes)).getPage(0))).not.toContain('Copie annotée');
    }
  });

  it('marks later register pages only once per item, listing all its marker numbers and keeping towing lines in the inventory', async () => {
    const data = await input();
    data.inventory = Array.from({ length: 22 }, (_, i) => item(i + 1));
    data.register = await register(data.inventory);
    const gear = data.inventory[21];
    data.markers = [
      { number: 2, item: gear, certificates: [] },
      { number: 4, item: gear, certificates: [] },
      { number: 5, item: { ...item(23), kind: 'towing', material_type: 'Remorque' }, certificates: [] },
    ];
    const parts = await assembleTowingPlanParts(data);
    expect(parts).toHaveLength(4);
    expect(parts.some(p => p.fileName.includes('Certificat absent'))).toBe(false);
    const inventory = await PDFDocument.load(parts[1].bytes);
    expect(inventory.getPages().map(content).join('')).toContain('(Remorque) Tj');
    const pages = (await PDFDocument.load(parts[2].bytes)).getPages().map(content);
    expect(pages[0]).not.toContain('Copie annotée');
    expect(pages.filter(page => page.includes('Copie annotée'))).toHaveLength(1);
    expect(pages.join('')).toContain('02, 04');
  });

  it('conserve les numéros des certificats fournis et les repères sans certificat dans le registre uniquement', async () => {
    const data = await input();
    data.markers.unshift({ number: 1, item: data.inventory[0], certificates: [] });
    const pages = (await PDFDocument.load(await assembleTowingPlanPdf(data))).getPages().map(content);
    expect(pages).toHaveLength(4);
    expect(pages[1]).toContain('Repère 3 - AC-244-01');
    expect(pages[2]).toContain('(01) Tj');
    expect(pages[2]).toContain('(03) Tj');
    expect(pages[3]).toContain('Annexe finale');
    expect(pages.join('')).not.toContain('Certificat non fourni');
    const parts = await assembleTowingPlanParts(data);
    expect(parts).toHaveLength(4);
    expect(parts[1].fileName).toContain('02 - Repère 3');
    expect(parts[2].fileName).toContain('03 - Inventaire');
  });

  it('omet la page du certificat manquant sans modifier les autres annexes de démonstration', async () => {
    const data = await input();
    data.markers[0].certificates = [];
    const pdf = await PDFDocument.load(await assembleTowingPlanPdf({ ...data, demo: true, apave: undefined }));
    const pages = pdf.getPages().map(content);
    expect(pages).toHaveLength(3);
    expect(pages.join('')).not.toContain('Certificat non fourni');
    expect(pages[1]).toContain('Inventaire');
    expect(pages[2]).toContain('Document APAVE non fourni');
    for (const page of pages.slice(1)) expect(page).toContain('DÉMONSTRATION');
  });

  it('identifies an unreadable certificate instead of silently omitting the attachment', async () => {
    const data = await input();
    data.markers[0].certificates[0].bytes = new Uint8Array();
    await expect(assembleTowingPlanPdf(data)).rejects.toThrow('test.pdf');
  });
});
