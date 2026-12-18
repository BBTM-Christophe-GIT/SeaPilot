import { decodePDFRawStream, PDFArray, PDFDocument, PDFRawStream } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { sheetLayout } from './towingLayout';
import { makeTowingDrawing } from './towingPlanDrawing';
import { newTowingPlan, type TowingDraft } from './towingPlanModel';
import { quayGeometry } from './towingQuay';

const image = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC'), c => c.charCodeAt(0));

const target = {
  kind: 'towed', id: 21, name: 'PONTON', rotation: 0, x: 45, y: 134,
  path: '21/dessin.png', profilePath: '21/profil.png', lengthOverallM: 32,
} as const;

async function drawing(plan: TowingDraft) {
  const pdf = await PDFDocument.load(await makeTowingDrawing(plan, image, undefined, image, image, {}, image));
  expect(pdf.getPageCount()).toBe(1);
  const contents = pdf.getPage(0).node.Contents();
  const streams = contents instanceof PDFArray ? contents.asArray() : [contents];
  return streams.map(ref => {
    const stream = pdf.context.lookup(ref);
    if (!(stream instanceof PDFRawStream)) throw new Error('Flux de dessin PDF manquant');
    return new TextDecoder('latin1').decode(decodePDFRawStream(stream).decode());
  }).join('\n');
}

describe('Quai sur la planche de remorquage', () => {
  it.each([
    ['plan', 'port', undefined],
    ['profile', 'starboard', undefined],
    ['plan', 'starboard', 'port'],
    ['both', 'port', 'starboard'],
  ] as const)('indique le quai et le pas sur chaque vue (%s, quai %s, à couple %s)', async (view, side, alongside) => {
    const stream = await drawing({
      ...newTowingPlan('LE ROZEL'), view, profilePath: '2/profil.png', target,
      layout: { alongside, tugLengthM: 24, quay: { side, spacingM: 7.5 } },
    });
    const label = side === 'port' ? 'QUAI BÂBORD' : 'QUAI TRIBORD';
    const views = view === 'both' ? 2 : 1;
    expect(stream.match(/QUAI (?:BÂBORD|TRIBORD)/g)).toEqual(Array(views).fill(label));
    expect(stream.match(/Bollards · 7,5 m/g)).toHaveLength(views);
    if (alongside) {
      expect(stream).toContain('À COUPLE À ' + (alongside === 'port' ? 'BÂBORD' : 'TRIBORD'));
      expect(stream).toContain('DÉTAIL DU TRAIN DE REMORQUE');
    } else {
      expect(stream).not.toMatch(/À COUPLE|DÉTAIL DU TRAIN DE REMORQUE/);
    }
  });

  it.each([undefined, 'port'] as const)('retrouve le même dessin PDF en masquant le quai (%s)', async alongside => {
    const plan: TowingDraft = {
      ...newTowingPlan('LE ROZEL'), view: 'both', profilePath: '2/profil.png', target,
      layout: { alongside, centered: false, tugLengthM: 24 },
    };
    const quay = { side: 'starboard', spacingM: 8, tugDeck: 81, towDeck: 25 } as const;
    const hidden = await drawing({ ...plan, layout: { ...plan.layout, quay: { ...quay, hidden: true } } });
    expect(hidden).not.toMatch(/QUAI (?:BÂBORD|TRIBORD)|Bollards/);
    expect(hidden).toBe(await drawing(plan));
    const visible = await drawing({ ...plan, layout: { ...plan.layout, quay: { ...quay, hidden: false } } });
    expect(visible.match(/QUAI TRIBORD/g)).toHaveLength(2);
    expect(visible.match(/Bollards · 8 m/g)).toHaveLength(2);
  });

  it('ne fait apparaître ni quai ni bollards en l’absence de quai', async () => {
    const stream = await drawing(newTowingPlan('SUROIT'));
    expect(stream).not.toMatch(/QUAI (?:BÂBORD|TRIBORD)|Bollards/);
  });

  it.each([
    [undefined, 10, 'Longueur requise'],
    [24, .1, 'Espacement trop faible pour cette échelle'],
  ] as const)('explique dans le PDF un pas non représentable (%s m, pas %s m)', async (tugLengthM, spacingM, message) => {
    const stream = await drawing({
      ...newTowingPlan('SUROIT'), layout: { tugLengthM, quay: { side: 'port', spacingM } },
    });
    expect(stream).toContain(message);
    expect(stream).not.toContain('Bollards ·');
  });

  it('calibre le pas sur chaque dessin du remorqueur seul, même si les deux vues sont à des échelles différentes', () => {
    const tugLengthM = 24;
    const spacingM = 6.25;
    const plan: TowingDraft = {
      ...newTowingPlan('SUROIT'), view: 'both', profilePath: '3/profil.png',
      layout: { tugLengthM, quay: { side: 'starboard', spacingM } },
    };
    const sheet = sheetLayout(plan, { tug: .3, side: .42 });
    expect(sheet.main.tug!.w).not.toBeCloseTo(sheet.upper!.tug!.w);
    const berth = quayGeometry(plan, sheet, sheet.main)!;
    expect(sheet.tug.y + sheet.tug.h / 2).toBeCloseTo(berth.face, 8);
    for (const view of [sheet.main, sheet.upper!]) {
      const { positions } = quayGeometry(plan, sheet, view)!;
      expect(positions.length).toBeGreaterThan(1);
      const metresPerMm = tugLengthM / view.tug!.w;
      for (let i = 1; i < positions.length; i++) {
        expect((positions[i] - positions[i - 1]) * metresPerMm).toBeCloseTo(spacingM);
      }
    }
  });
});
