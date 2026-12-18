import { decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFStream, type PDFPage } from 'pdf-lib';
import { expect, it } from 'vitest';
import { profileInset } from './towingLayout';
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

// Isolate the PDF graphics state containing the full reduced profile. Nested
// pairs of q/Q also wrap images, rope clips and individual connections.
function splitProfile(stream: string) {
  const lines = stream.split('\n');
  const start = lines.findIndex(line => line.endsWith(' cm') && Math.abs(parseFloat(line) - profileInset.scale) < 1e-6);
  expect(start).toBeGreaterThan(0);
  expect(lines[start - 1]).toBe('q');
  const [a, b, c, d, x, y] = lines[start].split(' ').map(Number);
  expect([a, b, c, d]).toEqual([expect.closeTo(.29), 0, 0, expect.closeTo(.29)]);
  expect(millimetres(x) + a * 210).toBeCloseTo(346, 2);
  expect(297 - millimetres(y) - d * (297 - 72)).toBeCloseTo(67, 2);
  let depth = 1;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === 'q') depth++;
    if (lines[i] === 'Q' && --depth === 0) {
      return { upper: lines.slice(start + 1, i).join('\n'), main: lines.slice(i + 1).join('\n') };
    }
  }
  throw new Error('Transformation du profil non refermée');
}

// In normal PDF space, the clipping rectangle is exactly the length of
// the rope. For rotated connections jsPDF emits a local frame in mm.
function ropeClips(stream: string) {
  return Array.from(stream.matchAll(/([\d.]+) ([\d.]+) ([\d.]+) -[\d.]+ re\s+W\s+n/g), m =>
    [millimetres(+m[1]), millimetres(+m[1] + +m[3])]);
}

function connectionFrames(stream: string) {
  return Array.from(stream.matchAll(/^([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) ([1-9][\d.]*) ([1-9][\d.]*) cm\n([\s\S]*?)\nQ/gm))
    .filter(m => +m[5] > 0 && Math.abs(Math.hypot(+m[1], +m[2]) - 1) < .001);
}

function drawnLines(stream: string) {
  return Array.from(stream.matchAll(/([\d.]+) ([\d.]+) m\s+([\d.]+) ([\d.]+) l\s+S/g),
    ([, x1, y1, x2, y2]) => [
      millimetres(Number(x1)), 297 - millimetres(Number(y1)),
      millimetres(Number(x2)), 297 - millimetres(Number(y2)),
    ]);
}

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
    'DÉSIGNATION', 'CMU / SWL', 'CMR / MBL', 'LONGUEUR', 'Manille lyre', 'Treuil de remorquage',
  ]));
  expect(labels.slice(labels.indexOf('CMU / SWL'), labels.indexOf('LONGUEUR') + 1)).toEqual(['CMU / SWL', 'CMR / MBL', 'LONGUEUR']);
  expect(stream).not.toContain('RUPTURE ESTIMÉE');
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

it.each([2, 15])('centre le repère 01 au-dessus de l’accolade de la patte d’oie pour un écartement de %i m', async spacing => {
  const plan = newTowingPlan('LE ROZEL');
  plan.markers[0].bridle = { port: 15, starboard: 15, spacing };
  const pdf = await PDFDocument.load(await makeTowingDrawing(plan));
  const train = drawingStream(pdf.getPage(0)).split('(TRAIN DE REMORQUE)')[0];
  expect(train.match(/\(01\) Tj/g)).toHaveLength(1);
  const beforeBadge = train.split('(01) Tj')[0];
  // The brace is a symmetric open path. Its cusp is centred below the badge.
  const brace = beforeBadge.match(/([\d.]+) ([\d.]+) m\s+[\d. ]+ c\s+[\d. ]+ l\s+(?:[\d.]+ ){4}([\d.]+) ([\d.]+) c\s+[\d. ]+ c\s+[\d. ]+ l\s+(?:[\d.]+ ){4}([\d.]+) ([\d.]+) c\s+S/);
  expect(brace).not.toBeNull();
  const [left, base, centre, cusp, right, end] = brace!.slice(1).map(Number).map(millimetres);
  const [plate] = plateBores(train);
  expect(left).toBeCloseTo(26, 2);
  expect(right).toBeCloseTo(plate.port[0], 2);
  expect(end).toBeCloseTo(base, 2);
  expect(cusp).toBeGreaterThan(base);
  expect(centre).toBeCloseTo((left + right) / 2, 2);
  const circle = beforeBadge.slice(beforeBadge.indexOf(brace![0]) + brace![0].length);
  const badge = circle.match(/[\d.]+ ([\d.]+) m\s+(?:[\d.]+ ){4}([\d.]+) [\d.]+ c/);
  expect(millimetres(Number(badge?.[2]))).toBeCloseTo(centre, 2);
  expect(millimetres(Number(badge?.[1]))).toBeGreaterThan(cusp);
});

it('aligne le repère 06 du LANDEMER sur le bout du câble, même après renumérotation', async () => {
  const plan = newTowingPlan('LANDEMER');
  // The square fixture occupies 105 mm centered at 310.5 mm on the A3 page.
  const anchorX = 258 + 105 * .385;
  for (const count of [6, 7]) {
    if (count === 7) plan.markers.splice(-1, 0, marker('line'));
    expect(plan.markers).toHaveLength(count);
    const pdf = await PDFDocument.load(await makeTowingDrawing(plan, image));
    const stream = drawingStream(pdf.getPage(0));
    const lines = drawnLines(stream);
    const clips = ropeClips(stream.split('(TRAIN DE REMORQUE)')[0]);
    expect(clips.at(-1)?.[1]).toBeCloseTo(anchorX, 2);
    expect(lines.some(([x, y, x2, y2]) => x < 220 && Math.abs(x2 - anchorX) < .01 && y === y2 && Math.abs(y - 134) < .01)).toBe(false);
    expect(lines).toContainEqual([anchorX, 77, anchorX, 134].map(value => expect.closeTo(value, 2)));
  }
});

it('couvre tout le fusible entre les manilles 02 et 04 et tout le câble du repère 04 au treuil 06', async () => {
  const plan = newTowingPlan('LE ROZEL');
  for (const divisions of [undefined, [.22, .76]]) {
    plan.layout = { lines: [{ divisions }] };
    const page = (await PDFDocument.load(await makeTowingDrawing(plan, image))).getPage(0);
    const [train, key] = drawingStream(page).split('(LÉGENDE DES SYMBOLES) Tj');
    const [plate] = plateBores(train);
    const clips = ropeClips(train);
    expect(clips).toHaveLength(2);
    const [[fuseStart, fuseEnd], [wireStart, wireEnd]] = clips;
    expect(fuseStart).toBeCloseTo(plate.outlet[0] + 10.4, 2);
    expect(wireStart - fuseEnd).toBeCloseTo(10.4, 2);
    expect(wireEnd).toBeCloseTo(258 + 105 * .485, 2);
    const [,, fuse,, wire] = train.split(/\(0[12345]\) Tj/);
    expect(new Set(tiles(fuse))).toEqual(new Set(tiles(legendIcon(key, 'Cordage'))));
    expect(new Set(tiles(wire))).toEqual(new Set(tiles(legendIcon(key, 'Câble acier'))));
    // The thin dash-dot vessel centreline begins outside the assembly.
    expect(drawnLines(train).some(([x, y, x2, y2]) =>
      x >= plate.outlet[0] && Math.abs(y - 134) < .01 && y === y2 && x2 - x > 12)).toBe(false);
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

it('indique la réduction du profil et distingue ouverture, calcul et limite', async () => {
  const plan = newTowingPlan('LE ROZEL');
  plan.markers[0].bridle = { port: 3, starboard: 4, spacing: 5, limit: 80 };
  plan.layout = { tugLengthM: 25, targetView: 'both', lines: [{
    angle: 45, port: { x: 80, y: 25 }, starboard: { x: 80, y: 75 }, tug: { x: 33, y: 60 },
  }] };
  plan.target = { kind: 'towed', id: 21, name: 'PONTON', rotation: 0, x: 45, y: 134,
    path: '21/dessin.png', profilePath: '21/profil.png', lengthOverallM: 50 };
  const pdf = await PDFDocument.load(await makeTowingDrawing(plan, image, undefined, image, undefined, {}, image));
  const stream = drawingStream(pdf.getPage(0)).replace(/\s+/g, ' ');
  expect(stream).toContain('NAVIRES 1:1389 / TRAIN HORS ÉCHELLE');
  expect(stream).toContain('Navires env. 1:' + Math.round(1389 / .29) + ' · Train hors échelle');
  expect(stream).toContain('Dessin 45° / Calcul 90°');
  expect(stream).toContain('Limite dépassée · 80°');
});

it.each([
  ['both', 'both', 2, 2], ['both', 'profile', 2, 1], ['both', 'plan', 1, 2],
  ['profile', 'both', 2, 1], ['plan', 'both', 1, 2],
] as const)('cadre le profil sur 120 mm et ne duplique aucun dessin (%s / %s)', async (view, targetView, upperCount, mainCount) => {
  const plan = newTowingPlan('LE ROZEL');
  plan.view = view;
  plan.layout = { targetView };
  plan.target = { kind: 'towed', id: 21, name: 'PONTON', rotation: 0, x: 45, y: 134,
    path: '21/dessin.png', profilePath: '21/profil.png' };
  // Use a vector chain so the only raster draws here are the vessels.
  plan.markers = [marker('chain'), marker('winch')];
  plan.gear = [{ id: 'winch', name: 'Cabestan', details: '', swl: '', x: 40, y: 25, profileX: 60, profileY: 75 }];
  const pdf = await PDFDocument.load(await makeTowingDrawing(plan, image, undefined, image, image, {}, image));
  const stream = drawingStream(pdf.getPage(0));
  expect(stream.match(/\(Vue de profil\) Tj/g)).toHaveLength(1);
  expect(stream).toContain('(Réduction indicative) Tj');
  const boxes = Array.from(stream.matchAll(/([\d.]+) ([\d.]+) ([\d.]+) -([\d.]+) re\s+S/g),
    ([, x, y, w, h]) => [millimetres(+x), 297 - millimetres(+y), millimetres(+w), millimetres(+h)]);
  expect(boxes).toContainEqual([286, 49, 400 * .3, 30].map(v => expect.closeTo(v, 2)));
  const { upper, main } = splitProfile(stream);
  expect(tiles(upper)).toHaveLength(upperCount);
  expect(tiles(main)).toHaveLength(mainCount);
  expect(upper.includes('(A) Tj')).toBe(view !== 'plan');
  expect(main.split('(TRAIN DE REMORQUE)')[0].includes('(A) Tj')).toBe(view !== 'profile');
  expect(upper).not.toMatch(/\(0\d\) Tj|DÉSIGNATION|TRAIN DE REMORQUE/);
  expect(main.match(/\(DÉSIGNATION\) Tj/g)).toHaveLength(1);
});

it('dessine la flottaison et la connexion de la bouée à droite en profil seul et en profil réduit', async () => {
  const plan = newTowingPlan('LE ROZEL');
  plan.target = { kind: 'buoy', name: 'BOUÉE B4', x: 45, y: 134, rotation: 0 };
  for (const view of ['profile', 'both', 'plan'] as const) {
    const pdf = await PDFDocument.load(await makeTowingDrawing({ ...plan, view }, image, undefined, undefined, image));
    const stream = drawingStream(pdf.getPage(0)).split('(BOUÉE B4) Tj')[0];
    if (view !== 'both') expect(stream).not.toContain('(Vue de profil) Tj');
    const { upper, main } = view === 'both' ? splitProfile(stream) : { upper: stream, main: stream };
    if (view !== 'plan') {
      const y = view === 'both' ? 72 : 134;
      const lines = drawnLines(upper);
      expect(lines).toContainEqual([26, y + 3, 64, y + 3].map(v => expect.closeTo(v, 2)));
      expect(lines.some(([from, , x, end]) => from > 60 && Math.abs(x - 60) < .01 && Math.abs(end - y) < .01)).toBe(true);
    }
    if (view !== 'profile') {
      const y = view === 'both' ? 157 : 134;
      expect(drawnLines(main)).toContainEqual([49.5, y, 56, y].map(v => expect.closeTo(v, 2)));
      expect(drawnLines(main)).not.toContainEqual([26, y + 3, 64, y + 3].map(v => expect.closeTo(v, 2)));
    }
  }
});

it('signale seulement les vues générées du remorqué effectivement affichées', async () => {
  const plan = newTowingPlan('LE ROZEL');
  plan.target = { kind: 'towed', id: 21, name: 'PONTON', rotation: 0, x: 45, y: 134,
    path: '21/dessin.png', lengthOverallM: 50,
    automatic: { v: 1, length: 50, breadth: 16.8, draft: .8, bow: null, spud: true } };
  const render = async () => drawingStream((await PDFDocument.load(
    await makeTowingDrawing(plan, image, undefined, image, undefined, {}, image)
  )).getPage(0));
  expect(await render()).not.toContain('SCHÉMA AUTOMATIQUE');
  plan.layout = { targetView: 'both' };
  const stream = await render();
  expect(stream).toContain('SCHÉMA AUTOMATIQUE');
  expect(stream).toContain('PROFIL');
  expect(stream).toContain('L 50 m · B 16,8 m · TE 0,8 m');
  expect(stream).toContain('Étrave non renseignée · Spuds symboliques');
});

it('superpose les deux brins de profil et garde les deux connexions en plan sans dupliquer les repères', async () => {
  const plan = newTowingPlan('LE ROZEL');
  plan.view = 'both';
  plan.markers[0].bridle = { port: 3, starboard: 4, spacing: 5, limit: 80 };
  plan.target = { kind: 'towed', id: 21, name: 'PONTON', rotation: 0, x: 45, y: 134,
    path: '21/dessin.png', profilePath: '21/profil.png' };
  plan.layout = { lines: [{
    port: { x: 90, y: 20 }, starboard: { x: 90, y: 80 }, tug: { x: 30, y: 40 },
    portSide: { x: 70, y: 30 }, starboardSide: { x: 80, y: 70 }, tugSide: { x: 20, y: 25 },
  }] };
  const pdf = await PDFDocument.load(await makeTowingDrawing(plan, image, undefined, image, image, {}, image));
  expect(pdf.getPageCount()).toBe(1);
  const stream = drawingStream(pdf.getPage(0)).split('(PONTON) Tj')[0];
  const lines = drawnLines(stream);
  const { upper, main } = splitProfile(stream);
  // Square drawings are 50 and 79 mm on deck, 36 mm on the upper row.
  for (const [x, y, trainY] of [[65, 142, 155], [65, 172, 155], [52.2, 64.8, 72]]) {
    expect(drawnLines(trainY === 72 ? upper : main).some(([, b, c, d]) =>
      Math.abs(c - x) < .01 && Math.abs(d - y) < .01 && Math.abs(b - trainY) < 38)).toBe(true);
  }
  expect(lines.some(([, , x, y]) => Math.abs(x - 55.8) < .01 && Math.abs(y - 79.2) < .01)).toBe(false);
  for (const [y, x2, y2] of [[155, 294.7, 149.1], [72, 299.7, 63]]) {
    const frame = connectionFrames(y === 72 ? upper : main).find(m => Math.abs(+m[5] - 220) < .01 && Math.abs(+m[6] - y) < .01)!;
    const length = Math.hypot(x2 - 220, y2 - y);
    expect(+frame[1]).toBeCloseTo((x2 - 220) / length, 3);
    expect(+frame[2]).toBeCloseTo((y2 - y) / length, 3);
    const clip = frame[7].match(/0\.? -[\d.]+ ([\d.]+) [\d.]+ re\s+W\s+n/);
    expect(Number(clip?.[1])).toBeCloseTo(length, 2);
    expect(tiles(frame[7])).toHaveLength(1); // First tile before the first PDF state restore.
    expect(lines).not.toContainEqual([220, y, x2, y2].map(value => expect.closeTo(value, 2)));
  }
  expect(plateBores(stream)).toHaveLength(1);
  expect(stream.match(/\(0\d\) Tj/g)).toHaveLength(plan.markers.length);
  expect(stream.match(/Limite dépassée/g)).toHaveLength(1);
});

it('prolonge chaque brin avec son propre matériau jusqu’aux connexions du profil et du plan', async () => {
  const plan = newTowingPlan('LE ROZEL');
  plan.view = 'both';
  plan.target = { kind: 'towed', id: 21, name: 'PONTON', rotation: 0, x: 45, y: 134,
    path: '21/dessin.png', profilePath: '21/profil.png' };
  plan.markers[0].legSymbols = ['dyneema_eye', 'wire'];
  plan.layout = { lines: [{ port: { x: 90, y: 20 }, starboard: { x: 90, y: 80 },
    portSide: { x: 70, y: 30 }, starboardSide: { x: 80, y: 70 } }] };
  const page = (await PDFDocument.load(await makeTowingDrawing(plan, image, undefined, image, image, {}, image))).getPage(0);
  const [train, key] = drawingStream(page).split('(LÉGENDE DES SYMBOLES) Tj');
  const legs = connectionFrames(train).filter(m => +m[1] < 0);
  expect(legs).toHaveLength(3);
  const wire = tiles(legendIcon(key, 'Câble acier'))[0];
  const eye = tiles(legendIcon(key, 'Dyneema avec boucle')).at(-1);
  expect(tiles(train).filter(id => id === eye)).toHaveLength(2);
  for (const [x, y, steel] of [[65, 142, false], [65, 172, true], [52.2, 64.8, false]] as const) {
    const leg = legs.find(m => Math.abs((x - +m[5]) * +m[2] - (y - +m[6]) * +m[1]) < .02)!;
    expect(tiles(leg[7])[0] === wire).toBe(steel);
    if (steel) {
      const clip = leg[7].match(/0\.? -[\d.]+ ([\d.]+) [\d.]+ re\s+W\s+n/);
      expect(Number(clip?.[1])).toBeCloseTo(Math.hypot(x - +leg[5], y - +leg[6]), 2);
    }
  }
});

it('relie trois lignes au même point et conserve dix repères et les valeurs individuelles sur une seule planche', async () => {
  const plan = newTowingPlan('LANDEMER');
  plan.markers[0].bridle = { port: 3, starboard: 4, spacing: 5, limit: 80 };
  const shared = { kind: 'lifting', assignment: 1, service: 1, description: 'Brin' } as const;
  plan.markers[0].items = [
    { ...shared, id: 1, reference: 'R-100', swl: '8,75 t', mbl: '28,45 tf' },
    { ...shared, id: 2, reference: 'R-120', swl: '10,5 t', mbl: '40,33 tf' },
  ];
  plan.target = { kind: 'buoy', name: 'BOUÉE B4', x: 45, y: 134, rotation: 0 };
  plan.extraLines = [[marker('plate'), marker('dyneema')], [marker('hook'), marker('chain')]];
  const pdf = await PDFDocument.load(await makeTowingDrawing(plan, image));
  expect(pdf.getPageCount()).toBe(1);
  const stream = drawingStream(pdf.getPage(0));
  const labels = Array.from(stream.matchAll(/\(([^()]*)\)\s*Tj/g), match => match[1]);
  expect(labels).toEqual(expect.arrayContaining([
    'BOUÉE B4', '90°', 'Limite dépassée · 80°', 'LIGNE 01', 'LIGNE 02', 'LIGNE 03',
    'R-100', 'R-120', 'arr. 9 t', 'arr. 11 t',
  ]));
  const refs = Array.from({ length: 10 }, (_, n) => String(n + 1).padStart(2, '0'));
  expect(labels.slice(0, labels.indexOf('BOUÉE B4')).filter(s => /^\d\d$/.test(s))).toEqual(refs);
  // An invalid bridle has no projected MBL. Individual leg values never
  // stand in for the resultant of the two legs.
  expect(labels).toContain('CMR / MBL');
  expect(labels).not.toContain('28,45 tf');
  expect(labels).not.toContain('40,33 tf');
  const table = labels.slice(labels.indexOf('LONGUEUR') + 1);
  expect(table.filter(s => /^\d\d$/.test(s))).toEqual(refs);
  expect(table).toEqual(expect.arrayContaining(['Plaque triangulaire', 'Dyneema', 'Croc', 'Chaîne']));
  const winch = 258 + 105 * .385;
  expect(ropeClips(stream).some(([, x]) => Math.abs(x - winch) < .01)).toBe(true);
  for (const y of [82, 186]) {
    const end = connectionFrames(stream).find(m => Math.abs(+m[5] - 220) < .01 && Math.abs(+m[6] - y) < .01)!;
    const length = Math.hypot(winch - 220, 134 - y);
    expect(+end[1] * length + 220).toBeCloseTo(winch, 2);
    expect(+end[2] * length + y).toBeCloseTo(134, 2);
  }
});

it('dessine chaque symbole en tête et gère une patte d’oie isolée avec son propre angle', async () => {
  const plan = newTowingPlan('LE ROZEL');
  plan.extraLines = [[{ ...marker('bridle'), bridle: { port: 20, starboard: 20, spacing: 20, limit: 60 } }]];
  const trains = new Set<string>();
  for (const kind of ['line', 'dyneema', 'dyneema_eye', 'wire', 'chain', 'shackle', 'plate', 'hook'] as const) {
    plan.markers = [marker(kind), marker('winch')];
    const pdf = await PDFDocument.load(await makeTowingDrawing(plan));
    const stream = drawingStream(pdf.getPage(0));
    expect(stream).toContain('(60°) Tj');
    expect(stream).not.toContain('Limite dépassée');
    expect(stream.match(/\(03\) Tj/g)).toHaveLength(2);
    expect(/\/I\d+ Do/.test(stream)).toBe(['line', 'wire', 'dyneema', 'dyneema_eye'].includes(kind));
    // Compare paths before any caption, key or table can introduce different text.
    trains.add(stream.split('(01) Tj')[0]);
  }
  expect(trains.size).toBe(8);
});

it.each(['tableau', 'bandeau'])('limite la légende aux symboles effectivement dessinés, sans doublons (%s)', async mode => {
  const plan = newTowingPlan('LE ROZEL');
  if (mode === 'bandeau') {
    plan.gear = [{ id: 'winch', name: 'Treuil', details: '', swl: '', x: 10, y: 30, profileX: 20, profileY: 40 }];
  }
  async function legendLabels() {
    const pdf = await PDFDocument.load(await makeTowingDrawing(plan, image));
    const stream = drawingStream(pdf.getPage(0));
    const labels = Array.from(stream.matchAll(/\(([^()]*)\)\s*Tj/g), m => m[1]);
    // Isolate the key between the title block and the first equipment table.
    // Names in that table, including the winch, are not part of the key.
    expect(labels.includes('ÉQUIPEMENTS FIXES DU NAVIRE')).toBe(mode === 'bandeau');
    return labels.slice(labels.indexOf('VERSION') + 2, labels.indexOf('REP.'))
      .filter(label => label !== 'LÉGENDE DES SYMBOLES').sort();
  }
  plan.markers = [marker('line'), marker('line'), marker('winch')];
  expect(await legendLabels()).toEqual(['Cordage']);
  plan.markers = [marker('plate'), marker('winch')];
  expect(await legendLabels()).toEqual(['Plaque triangulaire']);
  plan.markers = [marker('line'), marker('winch')];

  // Both materials appear only on the legs. The plate has no inventory marker.
  plan.extraLines = [
    [{ ...marker('bridle'), legSymbols: ['dyneema', 'wire'] }, marker('shackle')],
    [marker('hook'), marker('shackle')],
  ];
  const expected = [
    'Patte d\'oie', 'Dyneema', 'Câble acier', 'Manille', 'Cordage', 'Croc',
  ].sort();
  expect(await legendLabels()).toEqual(expected);
  plan.extraLines[0].splice(1, 0, marker('plate'));
  expect(await legendLabels()).toEqual(expected);
});

const tiles = (section: string) => section.match(/\/I\d+ Do/g) ?? [];

function legendIcon(key: string, label: string) {
  const parts = key.split(/\(([^()]*)\)\s*Tj/);
  expect(parts).toContain(label);
  return parts[parts.indexOf(label) - 1];
}

it('réutilise chaque texture sur le bon brin, la ligne et sa légende, sans déborder sur les autres symboles', async () => {
  const plan = newTowingPlan('LE ROZEL');
  plan.markers = [
    { ...marker('bridle'), legSymbols: ['dyneema', 'wire'] },
    marker('wire', 'Remorque principale'), marker('dyneema'), marker('chain'), marker('winch'),
  ];
  // No ship drawing or logo: only the two textures are raster resources.
  const pdf = await PDFDocument.load(await makeTowingDrawing(plan));
  const page = pdf.getPage(0);
  const images = page.node.Resources()!.lookup(PDFName.of('XObject'), PDFDict).keys();
  expect(images).toHaveLength(2);
  function texture(section: string) {
    const draws = tiles(section);
    expect(new Set(draws).size).toBe(1);
    expect(section.match(/\bW\s+n\b/g)).toHaveLength(1);
    return { id: draws[0], count: draws.length };
  }
  const [train, key] = drawingStream(page).split('(LÉGENDE DES SYMBOLES) Tj');
  const [legs, cable, braid, otherMarkers] = train.split(/\(0[123]\) Tj/);
  const steel = texture(cable), dyneema = texture(braid);
  expect(steel.id).not.toBe(dyneema.id);
  expect([...new Set(tiles(legs))]).toEqual([dyneema.id, steel.id]);
  expect(legs.match(/\bW\s+n\b/g)).toHaveLength(2);
  expect(tiles(otherMarkers)).toHaveLength(0);

  // Every legend icon precedes its own label. Long segments repeat the same tile.
  const wireKey = texture(legendIcon(key, 'Câble acier'));
  const braidKey = texture(legendIcon(key, 'Dyneema'));
  expect(wireKey.id).toBe(steel.id);
  expect(braidKey.id).toBe(dyneema.id);
  expect(steel.count).toBeGreaterThan(wireKey.count);
  expect(dyneema.count).toBeGreaterThan(braidKey.count);
  expect(tiles(key)).toHaveLength(wireKey.count + braidKey.count);
});

it('réserve l’œil au Dyneema avec boucle et prolonge sa tresse sur la ligne longue', async () => {
  const plan = newTowingPlan('LE ROZEL');
  plan.markers = [
    { ...marker('bridle'), legSymbols: ['dyneema_eye', 'dyneema'] },
    marker('dyneema_eye'), marker('dyneema'), marker('winch'),
  ];
  const pdf = await PDFDocument.load(await makeTowingDrawing(plan));
  const [train, key] = drawingStream(pdf.getPage(0)).split('(LÉGENDE DES SYMBOLES) Tj');
  const [legs, looped, plain] = train.split(/\(0[123]\) Tj/);
  const braid = tiles(plain)[0];
  expect(new Set(tiles(plain)).size).toBe(1);
  const eye = tiles(looped).filter(tile => tile !== braid);
  expect(eye).toHaveLength(1);
  expect(tiles(legs).filter(tile => tile !== braid)).toEqual(eye);
  expect(tiles(looped)).toContain(braid);
  expect(tiles(legendIcon(key, 'Dyneema avec boucle'))).toContain(eye[0]);
  expect(new Set(tiles(legendIcon(key, 'Dyneema')))).toEqual(new Set([braid]));
});

it.each([1, 3])('aligne les yeux et conserve le diamètre de la tresse, du col de boucle et du câble (%i ligne(s))', async count => {
  const plan = newTowingPlan('LE ROZEL');
  plan.markers = [
    { ...marker('bridle'), legSymbols: ['dyneema_eye', 'wire'], bridle: { port: 15, starboard: 15, spacing: 12 } },
    marker('winch'),
  ];
  if (count === 3) plan.extraLines = [[marker('line')], [marker('chain')]];
  const page = (await PDFDocument.load(await makeTowingDrawing(plan))).getPage(0);
  const legs = drawingStream(page).split('(01) Tj')[0];
  // Both legs have one rotation from the bore through the eye. sin(half-angle) = 12 / 30.
  const axes = [...legs.matchAll(/^(-[\d.]+) ([-\d.]+) ([-\d.]+) (-[\d.]+) [\d.]+ [\d.]+ cm$/gm)];
  expect(axes).toHaveLength(2);
  const images = page.node.Resources()!.lookup(PDFName.of('XObject'), PDFDict);
  const widths: Record<number, number> = { 448: 58 / 61, 744: 52 / 226, 404: 60 / 63 };
  for (const [i, axis] of axes.entries()) {
    expect(Number(axis[2])).toBeCloseTo(i === 0 ? -.4 : .4, 5);
    const part = legs.slice(axis.index, axes[i + 1]?.index);
    const draws = [...part.matchAll(/[\d.]+ 0 0 ([\d.]+) [\d.]+ ([\d.]+) cm\s+1 0 0 -1 0 0 cm\s+\/(I\d+) Do/g)];
    expect(draws.length).toBeGreaterThan(0);
    const types = draws.map(([, height, bottom, id]) => {
      const img = images.lookup(PDFName.of(id), PDFStream);
      const w = img.dict.lookup(PDFName.of('Width'), PDFNumber).asNumber();
      expect(Number(bottom)).toBeCloseTo(Number(height) / 2, 4);
      expect(Number(height) * widths[w]).toBeCloseTo(1.9, 4);
      return w;
    });
    expect(new Set(types)).toEqual(new Set(i ? [404] : [448, 744]));
    if (i) expect(part).toMatch(/(?:[\d. -]+ c\s+){4}S/);
  }
});

it.each([0, 90, 180, 270] as const)('conserve le centre du remorqué pour une rotation de %i°', async rotation => {
  const plan = newTowingPlan('LE ROZEL');
  plan.target = { kind: 'towed', id: 5, path: '5/test.png', name: 'PONTON', rotation, x: 56, y: 93 };
  const pdf = await PDFDocument.load(await makeTowingDrawing(plan, undefined, undefined, image));
  const stream = drawingStream(pdf.getPage(0));
  expect(stream).toContain('(PONTON) Tj');
  const matrix = stream.match(/[\d.]+ 0 0 [\d.]+ ([\d.]+) ([\d.]+) cm/);
  expect(matrix).not.toBeNull();
  const a = rotation * Math.PI / 180;
  const x = millimetres(Number(matrix![1])), y = 297 - millimetres(Number(matrix![2]));
  expect(x + 25 * (Math.cos(a) - Math.sin(a))).toBeCloseTo(56, 1);
  expect(y - 25 * (Math.cos(a) + Math.sin(a))).toBeCloseTo(93, 1);
});

it('sépare les équipements fixes, retourne leurs positions sur le pont du SUROIT et garde le profil au-dessus', async () => {
  const plan = newTowingPlan('SUROIT');
  plan.gear = [{ id: 'winch', name: 'Cabestan principal', details: 'Hydraulique', swl: '2,5 t',
    x: 20, y: 80, profileX: 75, profileY: 40 }];
  for (const view of ['both', 'plan', 'profile'] as const) {
    const pdf = await PDFDocument.load(await makeTowingDrawing({ ...plan, view }, image, undefined, undefined, image));
    expect(pdf.getPageCount()).toBe(1);
    const stream = drawingStream(pdf.getPage(0));
    const lines = drawnLines(stream);
    expect(stream.match(/\(A\) Tj/g)).toHaveLength(view === 'both' ? 3 : 2);
    expect(stream).toContain('ÉQUIPEMENTS FIXES DU NAVIRE');
    expect(stream).toContain('Cabestan principal');
    expect(stream).toContain('Hydraulique');
    expect(stream).toContain('(arr. 3 t) Tj');
    expect(stream).toContain('Arr. = valeur saisie arrondie');
    expect(stream).not.toContain('indisponible');
    if (view !== 'profile') {
      const w = view === 'both' ? 79 : 105, y = view === 'both' ? 157 : 134;
      expect(lines).toContainEqual([expect.any(Number), expect.any(Number), expect.closeTo(310.5 + .3 * w, 2),
        expect.closeTo(y - .3 * w, 2)]);
    }
    if (view !== 'plan') {
      const w = view === 'both' ? 36 : 105, y = view === 'both' ? 72 : 134;
      expect(lines).toContainEqual([expect.any(Number), expect.any(Number), expect.closeTo(310.5 + .25 * w, 2),
        expect.closeTo(y - .1 * w, 2)]);
    }
  }
  const pdf = await PDFDocument.load(await makeTowingDrawing({ ...plan, view: 'profile' }, image));
  const stream = drawingStream(pdf.getPage(0));
  expect(stream).toContain('Vue de profil indisponible');
  // Both ropes have a texture. The 1×1 plan fixture must not substitute for the missing profile.
  const images = pdf.getPage(0).node.Resources()!.lookup(PDFName.of('XObject'), PDFDict);
  expect(images.keys().map(key => images.lookup(key, PDFStream).dict.lookup(PDFName.of('Width'), PDFNumber).asNumber()))
    .toEqual([70, 404]);
});

// A plate is a closed, filled and stroked triangle followed by three bores.
function plateBores(stream: string) {
  const plates = stream.split(/[\d.]+ [\d.]+ m\s+(?:[\d.]+ [\d.]+ l\s+){3}h\s+B/g).slice(1);
  return plates.map(section => {
    // jsPDF circles consist of four cubic arcs. Average the two opposite
    // endpoints to measure the centre on the page independently of the radius.
    const circles = section.matchAll(/([\d.]+) ([\d.]+) m\s+[\d. ]+ c\s+(?:[\d.]+ ){4}([\d.]+) ([\d.]+) c\s+(?:[\d. ]+ c\s+){2}B/g);
    const centres = Array.from(circles, ([, x1, y1, x2, y2]) => [
      millimetres((Number(x1) + Number(x2)) / 2), 297 - millimetres((Number(y1) + Number(y2)) / 2),
    ]).slice(0, 3);
    expect(centres).toHaveLength(3);
    const [port, starboard, outlet] = centres;
    return { port, starboard, outlet };
  });
}

function expectPin(lines: number[][], [x, y]: number[], direction?: [number, number]) {
  const pins = lines.filter(([x1, y1, x2, y2]) => Math.hypot((x1 + x2) / 2 - x, (y1 + y2) / 2 - y) < .01);
  expect(pins, 'Axe centré sur le perçage (' + x + ', ' + y + ')').toHaveLength(direction ? 1 : 0);
  if (!direction) return;
  const [x1, y1, x2, y2] = pins[0];
  const dot = (x2 - x1) * direction[0] + (y2 - y1) * direction[1];
  expect(dot / (Math.hypot(x2 - x1, y2 - y1) * Math.hypot(...direction))).toBeCloseTo(0, 4);
}

it('dessine une seule plaque par patte, même sans plaque inventoriée, et conserve le repérage de la manille de sortie', async () => {
  const plan = newTowingPlan('LANDEMER');
  for (const explicit of [false, true]) {
    if (explicit) plan.markers.splice(1, 0, { ...marker('plate'), items: [{
      id: 37, kind: 'lifting', reference: 'PL-37', description: 'Plaque', assignment: 1, service: 1, swl: '8 t',
    }] });
    const pdf = await PDFDocument.load(await makeTowingDrawing(plan, image));
    const stream = drawingStream(pdf.getPage(0));
    const [train, key] = stream.split('(TRAIN DE REMORQUE)');
    const plates = plateBores(train);
    expect(plates).toHaveLength(1);
    expect(plateBores(key)).toHaveLength(1); // Composite bridle icon only
    const [legend, table] = key.split('(DÉSIGNATION) Tj');
    expect(legend).not.toContain('Plaque triangulaire');
    expect(table.includes('(Plaque triangulaire) Tj')).toBe(explicit);
    expect(table.includes('(PL-37) Tj')).toBe(explicit);
    expect(train.match(/\(\d\d\) Tj/g)).toHaveLength(explicit ? 7 : 6);
    const lines = drawnLines(train);
    expectPin(lines, plates[0].outlet, [1, 0]);
    expectPin(lines, plates[0].port);
    expectPin(lines, plates[0].starboard);
  }
});

it('fait pivoter la plaque avec les deux connexions sans décaler le trou de sortie ni les axes', async () => {
  const plan = newTowingPlan('LE ROZEL');
  plan.target = { kind: 'towed', id: 21, name: 'PONTON', rotation: 0, x: 45, y: 134, path: '21/dessin.png' };
  plan.markers = [
    { ...marker('bridle'), legSymbols: ['dyneema', 'wire'] },
    { ...marker('shackle'), leg: 'port' }, { ...marker('shackle'), leg: 'starboard' },
    marker('plate'), marker('shackle'), marker('wire'), marker('winch'),
  ];
  let pivot: number[] | undefined;
  for (const [upper, lower] of [[15, 85], [4, 36], [64, 96]]) {
    plan.layout = { lines: [{ port: { x: 90, y: upper }, starboard: { x: 90, y: lower } }] };
    const pdf = await PDFDocument.load(await makeTowingDrawing(plan, image, undefined, image));
    const train = drawingStream(pdf.getPage(0)).split('(PONTON)')[0];
    const [{ port, starboard, outlet }] = plateBores(train);
    pivot ??= outlet;
    expect(outlet).toEqual(pivot);
    // The test drawing is 50 mm square, centred at (45,134).
    const bearing = (p: number) => Math.atan2(outlet[1] - (109 + p / 2), outlet[0] - 65);
    const expected = (bearing(upper) + bearing(lower)) / 2;
    const actual = Math.atan2(port[0] - starboard[0], starboard[1] - port[1]);
    expect(actual).toBeCloseTo(expected, 4);
    const lines = drawnLines(train);
    expectPin(lines, port, [65 - port[0], 109 + upper / 2 - port[1]]);
    expectPin(lines, starboard, [65 - starboard[0], 109 + lower / 2 - starboard[1]]);
    expectPin(lines, outlet, [1, 0]);
  }
});

it('limite le profil seul à un brin visible et conserve les deux matériels du tableau', async () => {
  const plan = newTowingPlan('LE ROZEL');
  plan.view = 'profile';
  plan.markers = [{ ...marker('bridle'), legSymbols: ['dyneema', 'wire'] }, marker('line'), marker('winch')];
  const pdf = await PDFDocument.load(await makeTowingDrawing(plan, image, undefined, undefined, image));
  const stream = drawingStream(pdf.getPage(0));
  const [train, key] = stream.split('(LÉGENDE DES SYMBOLES) Tj');
  expect(connectionFrames(train).filter(m => +m[1] < 0)).toHaveLength(1);
  expect(key.split('(DÉSIGNATION)')[0]).not.toContain('Câble acier');
  expect(stream).toContain('Bâbord Dyneema / Tribord Câble acier');
});

it('relie les deux manilles aux trous de la plaque sur les brins orientés, sans doublons sur trois lignes', async () => {
  const plan = newTowingPlan('SUROIT');
  plan.target = { kind: 'towed', id: 1, name: 'PONTON', path: '1/test.png', x: 45, y: 134, rotation: 90 };
  plan.markers = [
    { ...marker('bridle'), legSymbols: ['dyneema', 'wire'], bridle: { port: 15, starboard: 15, spacing: 15 } },
    { ...marker('shackle', 'Manille bâbord'), leg: 'port' },
    { ...marker('shackle', 'Manille tribord'), leg: 'starboard' },
    marker('plate'), marker('shackle', 'Manille de sortie'), marker('dyneema'), marker('winch'),
  ];
  plan.extraLines = [
    [{ ...marker('bridle'), legSymbols: ['line', 'chain'] }],
    [{ ...marker('bridle'), bridle: { port: 3, starboard: 4, spacing: 5 } }, { ...marker('shackle'), leg: 'starboard' }],
  ];
  const pdf = await PDFDocument.load(await makeTowingDrawing(plan, image, undefined, image));
  const stream = drawingStream(pdf.getPage(0));
  const train = stream.split('(PONTON)')[0];
  const plates = plateBores(train);
  expect(plates).toHaveLength(3);
  expect(train).toContain('(60°) Tj');
  expect(train).toContain('(90°) Tj');
  expect(stream).toContain('Bâbord Dyneema / Tribord Câble acier');
  expect(Array.from(train.matchAll(/\((\d\d)\) Tj/g), m => m[1])).toEqual(['01', '02', '03', '04', '05', '06', '07', '08', '09', '10']);
  // The axis of each leg still points to its bore even if the shackle now
  // shortens the visible length of the rope.
  const bores = plates.flatMap(p => [p.port, p.starboard]);
  const legs = connectionFrames(train).filter(m => +m[1] < 0 && bores.some(([x, y]) =>
    Math.hypot(x - +m[5], y - +m[6]) < 8.01));
  expect(legs).toHaveLength(4);
  const lines = drawnLines(train);
  plates.forEach(({ port, starboard, outlet }, row) => {
    expectPin(lines, outlet, row === 0 ? [1, 0] : undefined);
    [port, starboard].forEach((bore, side) => {
      if (row === 2) {
        const segment = lines.find(([x, y, x2]) => x2 < x && Math.abs(Math.hypot(x - bore[0], y - bore[1]) - side * 8) < .01)!;
        const [x, y, x2, y2] = segment;
        expectPin(lines, bore, side ? [x2 - x, y2 - y] : undefined);
        return;
      }
      const [, cos, sin, , , x, y] = legs[row * 2 + side].map(Number);
      expect((bore[0] - x) * sin - (bore[1] - y) * cos).toBeCloseTo(0, 2);
      const selected = row === 0;
      expectPin(lines, bore, selected ? [cos, sin] : undefined);
    });
  });
  const textures = legs.map(leg => leg[7].match(/\/I\d+ Do/)?.[0]);
  expect(textures).toEqual([expect.any(String), expect.any(String), expect.any(String), undefined]);
  expect(new Set(textures.slice(0, 3)).size).toBe(3);
  const hawser = legs[2][7].match(/[\d.]+ 0 0 ([\d.]+) [\d.]+ [\d.]+ cm/);
  expect(Number(hawser?.[1]) * 40 / 46).toBeCloseTo(1.9, 4);
  expect(new Set(tiles(legendIcon(stream.split('(LÉGENDE DES SYMBOLES) Tj')[1], 'Cordage')))).toEqual(new Set([textures[2]]));
  expect(legs[3][7].match(/h\nB/g)?.length).toBeGreaterThan(1); // chain links
});

it('convertit la CRM du câble renseignée en kN sans lui attribuer de CMU', async () => {
  const plan = newTowingPlan('SUROIT');
  plan.markers = [{ ...marker('wire'), breaking: '426 kN' }, marker('winch')];
  const pdf = await PDFDocument.load(await makeTowingDrawing(plan));
  const table = drawingStream(pdf.getPage(0)).split('(LONGUEUR) Tj')[1];
  expect(table).not.toMatch(/\d t\) Tj/);
  expect(table).toContain('(43,44 tf) Tj');
  expect(table).not.toContain('Est. = calcul indicatif');
  expect(table).not.toContain('kN');
});

it('arrondit les CMU sans en déduire les CRM et distingue les CMU inférieures à une demi-tonne', async () => {
  const plan = newTowingPlan('SUROIT');
  plan.markers = [{ ...marker('wire'), capacity: '1,4 t' }, { ...marker('line'), breaking: '1,5 tf' },
    { ...marker('shackle'), capacity: '0,2 t' }, marker('winch')];
  plan.gear = [{ id: 'winch', name: 'Cabestan', details: '', swl: '2,5 kN', x: 20, y: 80, profileX: 75, profileY: 40 }];
  const pdf = await PDFDocument.load(await makeTowingDrawing(plan));
  const stream = drawingStream(pdf.getPage(0));
  for (const value of ['2,5 kN', 'arr. 1 t', '1,5 tf', '< 1 t']) {
    expect(stream).toContain(`(${value}) Tj`);
  }
  expect(stream).not.toContain('(0 t) Tj');
  expect(stream).not.toMatch(/est\. [\d=]/i);
  expect(stream.match(/ tf\) Tj/g)).toHaveLength(1);
});

it('sépare les charges des deux pièces et affiche la résultante des brins sans activer le bilan du train', async () => {
  const plan = newTowingPlan('SUROIT');
  const common = { kind: 'lifting', assignment: 1, service: 1, description: 'Essai', swl: '2 t' } as const;
  const bridle = { ...marker('bridle'), bridle: { port: 15, starboard: 15, spacing: 15 },
    items: [{ ...common, id: 1, reference: 'B1', mbl: '10 tf' }, { ...common, id: 2, reference: 'B2', mbl: '15 tf' }] };
  const pair = { ...marker('shackle'), lengthM: .25, items: [
    { ...common, id: 3, reference: 'M1', mbl: '30 tf', adjustment: { capacity: '5 t' } },
    { ...common, id: 4, reference: 'M2', mbl: '50 tf', adjustment: { breaking: '28,45 tf' } },
  ] };
  plan.markers = [bridle, { ...marker('plate'), breaking: '22 tf' }, pair, marker('winch')];
  const page = async () => drawingStream((await PDFDocument.load(await makeTowingDrawing(plan))).getPage(0));
  const first = await page();
  expect(first).not.toContain('RUPTURE ESTIMÉE');
  expect(first).toContain('(est. 17,32 tf) Tj');
  expect(first).toContain('(2 × 15 m) Tj');
  expect(first).toContain('Est. = calcul indicatif');
  const labels = Array.from(first.matchAll(/\(([^()]*)\)\s*Tj/g), match => match[1]);
  expect(labels.slice(labels.indexOf('M1'), labels.indexOf('0,25 m') + 1)).toEqual([
    'M1', 'M2', 'Manille', 'Essai', '5 t', '2 t', '30 tf', '28,45 tf', '0,25 m',
  ]);
  plan.showStrength = true;
  bridle.bridle.spacing = 18;
  const second = await page();
  expect(second).toContain('(est. 16 tf) Tj');
  expect(second).toContain('(Ligne 01 · 16 tf) Tj');
  expect(second).toContain('Limité par Brin bâbord · B1');
});

it('utilise l’angle de chaque ligne pour sa jonction et conserve deux matériels distincts dans le tableau', async () => {
  const plan = newTowingPlan('SUROIT');
  const component = { kind: 'lifting', assignment: 1, service: 1, description: 'Manille', swl: '8 t', bridleMblAngle: 60 } as const;
  const line = (id: number, spacing: number, bridleMbl: number) => [
    { ...marker('bridle'), bridle: { port: 15, starboard: 15, spacing } },
    { ...marker('shackle'), junction: 'shackle' as const, items: [{ ...component, id, reference: 'R' + id, bridleMbl }] },
  ];
  plan.markers = [...line(1, 15, 30), marker('winch')];
  plan.extraLines = [line(2, 20, 33)];
  const pdf = await PDFDocument.load(await makeTowingDrawing(plan));
  const table = drawingStream(pdf.getPage(0)).split('(LONGUEUR) Tj')[1];
  expect(table).toContain('(R1) Tj');
  expect(table).toContain('(R2) Tj');
  expect(table).toContain('(30 tf) Tj');
  expect(table).not.toContain('33 tf');
});

it('place le pousseur, personnalise le second remorqueur et affiche l’estimation sur demande', async () => {
  const plan = newTowingPlan('LE ROZEL');
  plan.markers = [{ ...marker('wire'), lengthM: 123.5, breaking: '23,75 tf' }, { ...marker('winch'), breaking: '11 tf' }];
  plan.showStrength = true;
  plan.layout = { push: { contact: true, gapM: 8 }, tugLengthM: 25 };
  plan.target = { kind: 'towed', id: 33, name: 'CHALAND', x: 45, y: 134, rotation: 0, path: '', lengthOverallM: 35,
    automatic: { v: 1, length: 35, breadth: 10, draft: 1, bow: false, spud: false } };
  plan.secondTug = { kind: 'generic', name: 'AIDE 02', lengthM: 25, beamM: 11, side: 'starboard', offset: 15 };
  const page = async () => drawingStream((await PDFDocument.load(await makeTowingDrawing(plan))).getPage(0));
  const contact = await page();
  expect(contact).toContain('LE ROZEL EN POUSSEUR');
  expect(contact).toContain('AU CONTACT');
  expect(contact).toContain('2e REMORQUEUR / AIDE 02');
  expect(contact).toContain('123,5 m');
  expect(contact).toContain('RUPTURE ESTIMÉE · TRACTION STATIQUE ÉQUILIBRÉE');
  expect(contact).toContain('(Ligne 01 · 23,75 tf) Tj');
  expect(contact).toContain('(23,75 tf) Tj');
  expect(contact).toContain('CMR / MBL');
  expect(contact).not.toContain('11 tf');
  const estimate = contact.match(/([\d.]+) ([\d.]+) Td\s+\(Ligne 01 · 23,75 tf\) Tj/)!;
  expect(millimetres(+estimate[1])).toBeGreaterThan(276);
  expect(297 - millimetres(+estimate[2])).toBeGreaterThan(215);
  expect(297 - millimetres(+estimate[2])).toBeLessThan(231.5);
  plan.layout.push!.contact = false;
  plan.showStrength = false;
  const clear = await page();
  expect(clear).toContain('ÉCART 8 m');
  expect(clear).toContain('(23,75 tf) Tj');
  expect(clear).not.toContain('RUPTURE ESTIMÉE');
  expect(clear).toContain('123,5 m');
});

it('dessine les deux trains dans les deux vues avec une manille centrale et deux tableaux sur la même feuille', async () => {
  const plan = newTowingPlan('LE ROZEL');
  plan.showStrength = true;
  plan.view = 'both';
  plan.profilePath = 'profil.png';
  plan.layout = { tugLengthM: 25, targetView: 'both', lines: [{}, {
    port: { x: 85, y: 15 }, starboard: { x: 85, y: 35 }, portSide: { x: 77, y: 40 },
  }] };
  plan.target = { kind: 'towed', id: 33, name: 'CHALAND', x: 45, y: 134, rotation: 0, path: '', lengthOverallM: 35,
    automatic: { v: 1, length: 35, breadth: 10, draft: 1, bow: false, spud: false } };
  plan.markers = [{ ...marker('wire'), breaking: '23 tf' }, marker('winch')];
  plan.secondTug = { kind: 'generic', name: 'ASSISTANT', lengthM: 26, beamM: 11, side: 'port', offset: 0 };
  plan.secondTrain = [{ ...marker('bridle'), legSymbols: ['chain', 'wire'] },
    { ...marker('shackle', 'Manille de jonction'), junction: 'shackle' }, marker('dyneema'), marker('winch')];
  plan.gear = [{ id: 'id', name: 'Grue', details: 'Détail', swl: '1 t', x: 18, y: 20, profileX: 24, profileY: 40 }];
  const draw = async () => {
    const pdf = await PDFDocument.load(await makeTowingDrawing(plan, image, undefined, image, image, {}, image));
    expect(pdf.getPageCount()).toBe(1);
    return splitProfile(drawingStream(pdf.getPage(0)));
  };
  const { main, upper } = await draw();
  for (const title of ['TRAIN DE REMORQUE / LE ROZEL', 'TRAIN DE REMORQUE / ASSISTANT', 'LIGNE 02 · ASSISTANT',
    'Manille de jonction', '23 tf', 'Ligne 02 · Indisponible', 'Grue']) expect(main).toContain(title);
  expect(main).not.toContain('Plaque triangulaire');
  expect(main.match(/\(LONGUEUR\)/g)).toHaveLength(2);
  expect(main.match(/\(CMR \/ MBL\)/g)).toHaveLength(2);
  expect(main.match(/\(06\) Tj/g)).toHaveLength(2);
  expect(main + upper).not.toMatch(/NaN|Infinity/);
  plan.layout.lines![1].portSide!.x = 63;
  const moved = await draw();
  expect(moved.upper).not.toEqual(upper);
  expect(moved.main).toEqual(main);
  plan.layout.lines![1].port!.y = 23;
  const movedAgain = await draw();
  expect(movedAgain.upper).toEqual(moved.upper);
  expect(movedAgain.main).not.toEqual(moved.main);
});
