import { decodePDFRawStream, PDFArray, PDFDocument, PDFRawStream, type PDFPage } from 'pdf-lib';
import { expect, it } from 'vitest';
import { makeTowingDrawing } from './towingPlanDrawing';
import { marker, newTowingPlan } from './towingPlanModel';

function drawingStream(page: PDFPage) {
  const contents = page.node.Contents();
  return (contents instanceof PDFArray ? contents.asArray() : [contents]).map(ref => {
    const stream = page.doc.context.lookup(ref);
    if (!(stream instanceof PDFRawStream)) return '';
    return new TextDecoder('latin1').decode(decodePDFRawStream(stream).decode());
  }).join('\n');
}

const millimetres = (points: number) => points * 25.4 / 72;

it('conserve le navire, la date et la version sur une page A3 paysage avec le tableau réduit en bas à droite', async () => {
  const plan = { ...newTowingPlan('LE ROZEL'), date: '2026-10-28', version: 47 };
  const pdf = await PDFDocument.load(await makeTowingDrawing(plan));
  expect(pdf.getPageCount()).toBe(1);
  const page = pdf.getPage(0);
  expect(millimetres(page.getWidth())).toBeCloseTo(420, 1);
  expect(millimetres(page.getHeight())).toBeCloseTo(297, 1);

  const stream = drawingStream(page);
  const labels = Array.from(stream.matchAll(/\(([^()]*)\)\s*Tj/g), match => match[1]);
  expect(labels).toEqual(expect.arrayContaining([
    'LE ROZEL', '28/10/2026', 'VERSION', '47',
    'DÉSIGNATION', 'CMU / SWL', 'CRM / MBL', 'Manille lyre', 'Treuil de remorquage',
  ]));
  const text = labels.join(' ').toUpperCase();
  expect(text).not.toMatch(/IDENTIFICATION DU PLAN|\bFORMAT\b|\bA3\b|OBSERVATIONS|PR[ÉE]VERSION|POUR V[ÉE]RIFICATION/);
  expect(labels[labels.indexOf('TRAIN DE REMORQUE') + 1]).toBe('LE ROZEL');
  expect(text).not.toMatch(/\/\s*VUE DE PONT/);

  // Keep the 212 mm baseline while centering each label on its own drawing.
  const captions = Array.from(stream.matchAll(/([\d.]+) ([\d.]+) Td\s+\((TRAIN DE REMORQUE|LE ROZEL)\) Tj/g))
    .filter(match => Math.abs(297 - millimetres(Number(match[2])) - 212) < .1);
  expect(captions.map(match => match[3])).toEqual(['TRAIN DE REMORQUE', 'LE ROZEL']);
  const { jsPDF } = await import('jspdf');
  const metrics = new jsPDF().setFont('helvetica', 'bold').setFontSize(9.5);
  captions.forEach((match, index) => {
    const center = millimetres(Number(match[1])) + metrics.getTextWidth(match[3]) / 2;
    expect(center).toBeCloseTo(index === 0 ? 123 : 310.5, 1);
  });

  // The PDF rectangle operator uses points, with the origin at the bottom left.
  const rectangles = Array.from(stream.matchAll(/([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) re\b/g),
    match => match.slice(1).map(value => millimetres(Number(value))));
  const table = rectangles.find(([, , width, height]) => Math.abs(width - 131) < .1 && Math.abs(Math.abs(height) - 53.5) < .1);
  expect(table).toBeDefined();
  expect(table![0] + table![2]).toBeCloseTo(407, 1);
  expect(297 - table![1] - table![3]).toBeCloseTo(285, 1);
});

const image = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC'), c => c.charCodeAt(0));

it('aligne le repère 06 du LANDEMER sur le bout du câble, même après renumérotation', async () => {
  const plan = newTowingPlan('LANDEMER');
  // The square fixture occupies 105 mm centered at 310.5 mm on the A3 page.
  const anchorX = 258 + 105 * .385;
  for (const count of [6, 7]) {
    if (count === 7) plan.markers.splice(-1, 0, marker('line'));
    expect(plan.markers).toHaveLength(count);
    const pdf = await PDFDocument.load(await makeTowingDrawing(plan, image));
    const stream = drawingStream(pdf.getPage(0));
    const lines = Array.from(stream.matchAll(/([\d.]+) ([\d.]+) m\s+([\d.]+) ([\d.]+) l\s+S/g),
      ([, x1, y1, x2, y2]) => [
        millimetres(Number(x1)), 297 - millimetres(Number(y1)),
        millimetres(Number(x2)), 297 - millimetres(Number(y2)),
      ]);
    expect(lines).toContainEqual([91, 134, anchorX, 134].map(value => expect.closeTo(value, 2)));
    expect(lines).toContainEqual([anchorX, 77, anchorX, 134].map(value => expect.closeTo(value, 2)));
  }
});

it('retourne uniquement la vue du SUROIT autour de son centre en gardant les autres dessins et le logo droits', async () => {
  for (const [vessel, orientation] of [['SUROIT', 180], ['SUROIT', 0], ['LE ROZEL', 0], ['LANDEMER', 0]] as const) {
    const pdf = await PDFDocument.load(await makeTowingDrawing({ ...newTowingPlan(vessel), orientation }, image, image));
    const stream = drawingStream(pdf.getPage(0));
    const reverse = orientation === 180;
    const rotations = stream.match(/-1\.0+ -?0\.0+ -?0\.0+ -1\.0+ 0 0 cm/g) ?? [];
    expect(rotations).toHaveLength(reverse ? 1 : 0);
    if (reverse) {
      const corner = stream.match(/1 0 0 1 ([\d.]+) ([\d.]+) cm\s+-1\.0+/);
      expect(corner).not.toBeNull();
      expect(millimetres(Number(corner![1])) - 105 / 2).toBeCloseTo(310.5, 1);
      expect(297 - millimetres(Number(corner![2])) + 105 / 2).toBeCloseTo(134, 1);
    }
  }
});
