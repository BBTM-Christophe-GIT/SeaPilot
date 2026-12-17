import { decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFStream, type PDFPage } from 'pdf-lib';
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
    const [plate] = plateBores(stream);
    const cable = lines.filter(([x]) => x > plate.outlet[0] && x < anchorX);
    expect(cable).toContainEqual([expect.any(Number), expect.closeTo(134, 2), expect.closeTo(anchorX, 2), expect.closeTo(134, 2)]);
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

it('garde les deux vues du remorqué à échelle commune et distingue ouverture, calcul et limite', async () => {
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
  expect(stream).toContain('Dessin 45° / Calcul 90°');
  expect(stream).toContain('Limite dépassée · 80°');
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

it('relie chaque projection aux six points enregistrés et ne duplique pas les repères sur la planche A3', async () => {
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
  // Square drawings are 50 and 79 mm on deck, 36 mm on the upper row.
  for (const [x, y, trainY] of [[65, 142, 155], [65, 172, 155], [52.2, 64.8, 72], [55.8, 79.2, 72]]) {
    expect(lines.some(([a, b, , d]) => Math.abs(a - x) < .01 && Math.abs(b - y) < .01 && Math.abs(d - trainY) < 38)).toBe(true);
  }
  for (const [y, x2, y2] of [[155, 294.7, 149.1], [72, 299.7, 63]]) {
    expect(lines).toContainEqual([220, y, x2, y2].map(value => expect.closeTo(value, 2)));
  }
  expect(plateBores(stream)).toHaveLength(2);
  expect(stream.match(/\(0\d\) Tj/g)).toHaveLength(plan.markers.length);
  expect(stream.match(/Limite dépassée/g)).toHaveLength(1);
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
    'R-100', 'R-120', '8,75 t', '10,5 t', '28,45 tf', '40,33 tf',
  ]));
  const refs = Array.from({ length: 10 }, (_, n) => String(n + 1).padStart(2, '0'));
  expect(labels.slice(0, labels.indexOf('BOUÉE B4')).filter(s => /^\d\d$/.test(s))).toEqual(refs);
  const table = labels.slice(labels.indexOf('CRM / MBL') + 1);
  expect(table.filter(s => /^\d\d$/.test(s))).toEqual(refs);
  expect(table).toEqual(expect.arrayContaining(['Plaque triangulaire', 'Dyneema', 'Croc', 'Chaîne']));
  const lines = drawnLines(stream);
  for (const y of [82, 134, 186]) {
    expect(lines).toContainEqual([220, y, 258 + 105 * .385, 134].map(n => expect.closeTo(n, 2)));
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

  // Both materials appear only on the legs. The plate has no inventory marker.
  plan.extraLines = [
    [{ ...marker('bridle'), legSymbols: ['dyneema', 'wire'] }, marker('shackle')],
    [marker('hook'), marker('shackle')],
  ];
  expect(await legendLabels()).toEqual([
    'Patte d\'oie', 'Plaque triangulaire', 'Dyneema', 'Câble acier', 'Manille', 'Cordage', 'Croc',
  ].sort());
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
    expect(stream).toContain('2,5 t');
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
    const [port, outlet, starboard] = centres.sort((a, b) => a[1] - b[1]);
    return { port, starboard, outlet };
  });
}

function expectPin(lines: number[][], [x, y]: number[], direction?: [number, number]) {
  const pins = lines.filter(([x1, y1, x2, y2]) => Math.hypot((x1 + x2) / 2 - x, (y1 + y2) / 2 - y) < .01);
  expect(pins, 'Axe centré sur le perçage (' + x + ', ' + y + ')').toHaveLength(direction ? 1 : 0);
  if (!direction) return;
  const [x1, y1, x2, y2] = pins[0];
  const dot = (x2 - x1) * direction[0] + (y2 - y1) * direction[1];
  expect(dot / Math.hypot(x2 - x1, y2 - y1)).toBeCloseTo(0, 4);
}

it('dessine une seule plaque par patte, même sans plaque inventoriée, et conserve le repérage de la manille de sortie', async () => {
  const plan = newTowingPlan('LANDEMER');
  for (const explicit of [false, true]) {
    if (explicit) plan.markers.splice(1, 0, marker('plate'));
    const pdf = await PDFDocument.load(await makeTowingDrawing(plan, image));
    const stream = drawingStream(pdf.getPage(0));
    const [train, key] = stream.split('(TRAIN DE REMORQUE)');
    const plates = plateBores(train);
    expect(plates).toHaveLength(1);
    expect(plateBores(key)).toHaveLength(2); // bridle and standalone plate
    expect(train.match(/\(\d\d\) Tj/g)).toHaveLength(explicit ? 7 : 6);
    const lines = drawnLines(train);
    expectPin(lines, plates[0].outlet, [1, 0]);
    expectPin(lines, plates[0].port);
    expectPin(lines, plates[0].starboard);
  }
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
  const legs = Array.from(train.matchAll(/\n(-[\d.]+) ([-\d.]+) ([-\d.]+) (-[\d.]+) ([\d.]+) ([\d.]+) cm\n([\s\S]*?)\nQ/g))
    .filter(m => Number(m[5]) > 0); // Exclude the SUROIT's half-turn about its local origin.
  expect(legs).toHaveLength(6);
  const lines = drawnLines(train);
  plates.forEach(({ port, starboard, outlet }, row) => {
    expectPin(lines, outlet, row === 0 ? [1, 0] : undefined);
    [port, starboard].forEach((bore, side) => {
      const [, cos, sin, , , x, y] = legs[row * 2 + side].map(Number);
      expect((bore[0] - x) * sin - (bore[1] - y) * cos).toBeCloseTo(0, 2);
      const selected = row === 0 || (row === 2 && side === 1);
      expectPin(lines, bore, selected ? [cos, sin] : undefined);
    });
  });
  const textures = legs.map(leg => leg[7].match(/\/I\d+ Do/)?.[0]);
  expect(textures).toEqual([expect.any(String), expect.any(String), expect.any(String), undefined, undefined, undefined]);
  expect(new Set(textures.slice(0, 3)).size).toBe(3);
  const hawser = legs[2][7].match(/[\d.]+ 0 0 ([\d.]+) [\d.]+ [\d.]+ cm/);
  expect(Number(hawser?.[1]) * 40 / 46).toBeCloseTo(1.9, 4);
  expect(new Set(tiles(legendIcon(stream.split('(LÉGENDE DES SYMBOLES) Tj')[1], 'Cordage')))).toEqual(new Set([textures[2]]));
  expect(legs[3][7].match(/h\nB/g)?.length).toBeGreaterThan(1); // chain links
});
