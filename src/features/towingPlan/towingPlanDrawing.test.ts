import { decodePDFRawStream, PDFArray, PDFDocument, PDFRawStream, type PDFPage } from 'pdf-lib';
import { expect, it } from 'vitest';
import { makeTowingDrawing } from './towingPlanDrawing';
import { newTowingPlan } from './towingPlanModel';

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

  // The PDF rectangle operator uses points, with the origin at the bottom left.
  const rectangles = Array.from(stream.matchAll(/([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) re\b/g),
    match => match.slice(1).map(value => millimetres(Number(value))));
  const table = rectangles.find(([, , width, height]) => Math.abs(width - 131) < .1 && Math.abs(Math.abs(height) - 53.5) < .1);
  expect(table).toBeDefined();
  expect(table![0] + table![2]).toBeCloseTo(407, 1);
  expect(297 - table![1] - table![3]).toBeCloseTo(285, 1);
});
