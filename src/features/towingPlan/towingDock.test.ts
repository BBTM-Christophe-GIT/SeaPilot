import { describe, expect, it } from 'vitest';
import { blankEdges } from './towingHull';
import { quayGeometry } from './towingQuay';
import {
  connectionAnchor, mid, sheetLayout, sheetPoint, towAnchor, towDeckDefault, tugDeckDefault, type Frame,
} from './towingLayout';
import { newTowingPlan, readTowingPlan, type PlanLayout, type Quay, type TowingDraft } from './towingPlanModel';

const ratios = { tug: .35, side: .3, target: .25, targetSide: .18 };
const quay: Quay = { side: 'port', spacingM: 7.5 };
const target = {
  kind: 'towed', id: 8, name: 'Ponton', x: 45, y: mid, rotation: 0, lengthOverallM: 80,
  path: '8/a41344a2-a9f1-4ae3-9059-f48864852c0a.png',
  profilePath: '8/f8eb47d1-1abf-46a9-9b2c-7f24a400b307.jpg',
} as const;

function plan(layout: PlanLayout, view: TowingDraft['view'] = 'plan'): TowingDraft {
  return { ...newTowingPlan('SUROIT'), target, view, profilePath: 'profil.png', layout: { tugLengthM: 24, ...layout } };
}

const deckY = (frame: Frame, percent: number) => frame.y - frame.h / 2 + frame.h * percent / 100;
const edge = (frame: Frame, up: boolean) => frame.y + (up ? -.5 : .5) * (frame.rotation % 180 ? frame.w : frame.h);

describe('Position à couple', () => {
  it('repère les marges blanches ou transparentes du fichier sans modifier les pixels', () => {
    const data = new Uint8ClampedArray(10 * 10 * 4);
    data.fill(255, 0, 40);
    data.set([30, 60, 90, 255], 40);
    data.set([0, 0, 0, 255], 280);
    const original = data.slice();
    expect(blankEdges(data, 10, 10)).toEqual({ top: .1, bottom: .2, left: 0, right: .9 });
    expect(data).toEqual(original);
    expect(blankEdges(data.fill(255), 10, 10)).toBeUndefined();
  });

  it('met les bords visibles au contact même avec des marges asymétriques et une rotation', () => {
    const draft = plan({ alongside: 'port', quay });
    const dimensions = { ...ratios, tugMargin: { top: .05, bottom: .1 }, towMargin: { top: .02, bottom: .08 } };
    const sheet = sheetLayout(draft, dimensions);
    const { tug, tow } = sheet;
    expect(tug.rotation).toBe(180);
    expect(tug.y - .4 * tug.h).toBeCloseTo(sheet.quayFace!, 8);
    expect(tug.y + .45 * tug.h).toBeCloseTo(tow!.y - .48 * tow!.h, 8);
    expect(sheetPoint(tug, { x: 50, y: 50 })).toEqual({ x: tug.x, y: tug.y });
  });

  it.each([
    ['port', 0, -1], ['starboard', 0, 1], ['port', 180, 1], ['starboard', 180, -1],
  ] as const)('place le remorqueur à %s du remorqué orienté à %s°', (alongside, rotation, direction) => {
    const draft = { ...plan({ alongside }), target: { ...target, rotation } };
    const { tug, tow, lanes, right } = sheetLayout(draft, ratios);
    expect(tug.x).toBeCloseTo(tow!.x);
    expect(direction * (tug.y - tow!.y)).toBeCloseTo((tug.h + tow!.h) / 2, 8);
    expect(tug.w / tow!.w).toBeCloseTo(24 / 80);
    expect(right).toBeLessThan(Math.min(tug.x - tug.w / 2, tow!.x - tow!.w / 2));
    // Les connexions par défaut doivent se faire face, même lorsque le SUROIT est retourné.
    expect(direction * (tug.y - lanes[0].winch.y)).toBeGreaterThan(0);
    const anchor = towAnchor(tow!, {}, 'single', false, mid, false);
    expect(direction * (anchor.y - tow!.y)).toBeGreaterThan(0);
  });

  it.each([0, 180] as const)('oriente le quai et les brins symétriques avec la coque à %s°', rotation => {
    const draft = plan({ alongside: 'port', quay });
    draft.target = { ...target, rotation };
    draft.markers[0].bridle = { port: 15, starboard: 15, spacing: 12 };
    const sheet = sheetLayout(draft, ratios);
    const dock = quayGeometry(draft, sheet, sheet.main)!;
    expect(dock.up).toBe(rotation === 0);
    expect(edge(sheet.tug, dock.up)).toBeCloseTo(dock.face, 8);
    expect(edge(sheet.tug, !dock.up)).toBeCloseTo(edge(sheet.tow!, dock.up), 8);
    const lane = sheet.lanes[0];
    const a = connectionAnchor(sheet.tow!, sheet.main, lane, 'port', false);
    const b = connectionAnchor(sheet.tow!, sheet.main, lane, 'starboard', false);
    expect(a.y).toBeCloseTo(b.y);
    expect(a.x).toBeLessThan(b.x);
    expect((a.x + b.x) / 2).toBeCloseTo(lane.winch.x);
    expect(lane.angle).toBeCloseTo(47.156);
  });

  it.each([-100, 100])('maintient les contacts entre coques et avec le quai à %s %% de décalage', alongsideOffset => {
    for (const side of ['port', 'starboard'] as const) {
      for (const alongside of ['port', 'starboard'] as const) {
        for (const tugLengthM of [undefined, 24, 80]) {
          const draft = plan({ alongside, alongsideOffset, tugLengthM, quay: { ...quay, side } });
          const sheet = sheetLayout(draft, ratios);
          const { tug, tow, right } = sheet;
          const dock = quayGeometry(draft, sheet, sheet.main)!;
          const [inner, outer] = side === alongside ? [tug, tow!] : [tow!, tug];
          expect(dock.up).toBe(side === 'port');
          expect(edge(inner, dock.up)).toBeCloseTo(dock.face, 8);
          expect(edge(inner, !dock.up)).toBeCloseTo(edge(outer, dock.up), 8);
          expect(Math.sign(tug.x - tow!.x)).toBe(Math.sign(alongsideOffset));
          expect(Math.abs(tug.x - tow!.x)).toBeLessThan((tug.w + tow!.w) / 2);
          for (const frame of [tug, tow!]) {
            expect(frame.x - frame.w / 2).toBeGreaterThan(right);
            expect(frame.x + frame.w / 2).toBeLessThanOrEqual(403);
          }
        }
      }
    }
  });

  it('garde les connexions manuelles et les profils distincts du détail du train en plan', () => {
    const line = { tug: { x: 17, y: 62 }, port: { x: 81, y: 6 }, tugSide: { x: 19, y: 75 } };
    const { tug, tow, main, upper } = sheetLayout(plan({ alongside: 'port', lines: [line] }, 'both'), ratios);
    expect(main.lanes[0].winch).toEqual(sheetPoint(tug, line.tug));
    expect(towAnchor(tow!, line, 'port', false, mid, false)).toEqual(sheetPoint(tow!, line.port));
    expect(upper!.lanes[0].winch).toEqual(sheetPoint(upper!.tug!, line.tugSide));
    expect(upper!.tow!.x + upper!.tow!.w / 2).toBeLessThan(upper!.left);
    expect(upper!.lanes[0].start).toBeGreaterThan(upper!.left);
    expect(upper!.lanes[0].start).toBeLessThan(upper!.end);
    expect(upper!.end).toBeLessThan(upper!.tug!.x - upper!.tug!.w / 2);
  });

  it('évite une orientation perpendiculaire et ne met pas le remorqueur à couple d’une bouée', () => {
    const draft = plan({ alongside: 'port' });
    for (const rotation of [90, 270] as const) {
      const result = sheetLayout({ ...draft, target: { ...target, rotation } }, ratios);
      expect(result.tow!.rotation).toBe(0);
    }
    const buoy = { kind: 'buoy', name: 'Bouée', x: 45, y: mid, rotation: 0 } as const;
    expect(sheetLayout({ ...draft, target: buoy }, ratios).alongside).toBeUndefined();
  });
});

describe('Quai au niveau des ponts de franc-bord', () => {
  it.each(['profile', 'both'] as const)('contient les profils aux niveaux de pont opposés (%s)', view => {
    for (const tugLengthM of [24, undefined]) {
      const draft = plan({ tugLengthM, targetLengthM: 30, quay: { ...quay, tugDeck: 0, towDeck: 100 } }, view);
      const { main, upper, scale } = sheetLayout(draft, { ...ratios, side: .7, targetSide: .65 });
      const { tug, tow, deck, center } = upper ?? main;
      if (tugLengthM) {
        expect(tug!.w * scale! / 1000).toBeCloseTo(tugLengthM);
        expect(tow!.w * scale! / 1000).toBeCloseTo(30);
        expect(main.tug!.w).toBeCloseTo(tug!.w);
        expect(main.tow!.w).toBeCloseTo(tow!.w);
      } else expect(scale).toBeUndefined();
      expect(deck).toBeCloseTo(deckY(tug!, 0));
      expect(deck).toBeCloseTo(deckY(tow!, 100));
      const halfHeight = upper ? 30 : 63;
      expect(tow!.y - tow!.h / 2).toBeGreaterThanOrEqual(center - halfHeight - 1e-6);
      expect(tug!.y + tug!.h / 2).toBeLessThanOrEqual(center + halfHeight + 1e-6);
    }
  });

  it.each(['port', 'starboard'] as const)('aligne les deux flancs au quai à %s en ligne, même sans centrage', side => {
    for (const centered of [true, false]) {
      for (const view of ['plan', 'both'] as const) {
        const draft = plan({
          centered, quay: { ...quay, side }, tugCenter: { x: 300, y: 180 }, targetCenter: { x: 100, y: 110 },
        }, view);
        const sheet = sheetLayout(draft, ratios);
        const dock = quayGeometry(draft, sheet, sheet.main)!;
        expect(dock.up).toBe(side === 'port');
        expect(edge(sheet.tug, dock.up)).toBeCloseTo(dock.face, 8);
        expect(edge(sheet.tow!, dock.up)).toBeCloseTo(dock.face, 8);
      }
    }
  });

  it.each([undefined, 'port', 'starboard'] as const)('masque le quai sans modifier les vues ni perdre ses réglages (%s)', alongside => {
    const layout = { alongside, centered: false, tugCenter: { x: 360, y: 145 }, targetCenter: { x: 110, y: 183 } };
    const settings = { ...quay, hidden: true, tugDeck: 83, towDeck: 25 };
    const draft = plan({ ...layout, quay: settings }, 'both');
    const reopened = readTowingPlan(JSON.parse(JSON.stringify(draft)), draft.vessel);
    expect(reopened.layout?.quay).toEqual(settings);
    const sheet = sheetLayout(reopened, ratios);
    expect(sheet).toStrictEqual(sheetLayout(plan(layout, 'both'), ratios));
    expect(quayGeometry(reopened, sheet, sheet.main)).toBeUndefined();
    expect(quayGeometry(reopened, sheet, sheet.upper!)).toBeUndefined();
  });

  it('reporte le même espacement réel entre les bollards dans chaque projection', () => {
    const draft = plan({ alongside: 'port', quay }, 'both');
    const sheet = sheetLayout(draft, ratios);
    for (const view of [sheet.main, sheet.upper!]) {
      const dock = quayGeometry(draft, sheet, view)!;
      if (view === sheet.upper) expect(dock.face).toBeCloseTo(view.deck!);
      else expect(dock.left).toBeGreaterThan(sheet.right);
      expect(dock.positions.length).toBeGreaterThan(1);
      for (let i = 1; i < dock.positions.length; i++) {
        const interval = dock.positions[i] - dock.positions[i - 1];
        expect(interval * sheet.scale! / 1000).toBeCloseTo(quay.spacingM);
      }
    }
  });

  it('évite les bollards sans échelle et les intervalles trop petits pour être lisibles', () => {
    for (const draft of [plan({ tugLengthM: undefined, quay }), plan({ quay: { ...quay, spacingM: .1 } })]) {
      const sheet = sheetLayout(draft, ratios);
      expect(quayGeometry(draft, sheet, sheet.main)?.positions).toEqual([]);
    }
  });

  it.each(['profile', 'both'] as const)('aligne les niveaux sur les profils fournis (%s)', view => {
    for (const settings of [quay, { ...quay, tugDeck: 73, towDeck: 21 }]) {
      const layout = sheetLayout(plan({ alongside: 'starboard', quay: settings }, view), ratios);
      const profile = layout.upper ?? layout.main;
      expect(profile.deck).toBeCloseTo(deckY(profile.tug!, settings.tugDeck ?? tugDeckDefault));
      expect(profile.deck).toBeCloseTo(deckY(profile.tow!, settings.towDeck ?? towDeckDefault));
      if (view === 'both') expect(layout.main.deck).toBeUndefined();
      else expect(layout.alongside).toBeUndefined();
    }
  });

  it.each([true, false])('utilise le pont du dessin automatique, spuds présents = %s', spud => {
    const draft = plan({ quay: { ...quay, towDeck: 80 } }, 'both');
    const automatic = { v: 1, length: 80, breadth: 20, draft: 1.8, bow: false, spud } as const;
    draft.target = { ...target, profilePath: undefined, automatic };
    const { upper } = sheetLayout(draft, ratios);
    // Dessin de 1200 unités : franc-bord graphique de 39 et tirant d’eau de 27.
    const top = spud ? 108 : 2;
    expect(upper!.deck).toBeCloseTo(deckY(upper!.tow!, 100 * top / (top + 39 + 27)));
    expect(upper!.deck).toBeCloseTo(deckY(upper!.tug!, tugDeckDefault));
    draft.target = { ...target, path: '', automatic };
    const imported = sheetLayout(draft, ratios);
    expect(imported.upper!.deck).toBeCloseTo(deckY(imported.upper!.tow!, 80));
  });
});

describe('Relecture des dispositions sauvegardées', () => {
  it('préserve les plans antérieurs sans ajouter de quai ni de mise à couple', () => {
    for (const old of [newTowingPlan('SUROIT'), plan({ centered: true, lines: [{ angle: 45 }] }, 'both')]) {
      const reopened = readTowingPlan(JSON.parse(JSON.stringify(old)), old.vessel);
      expect(reopened).toStrictEqual(old);
      const layout = sheetLayout(reopened, ratios);
      expect(layout.alongside).toBeUndefined();
      expect(layout.main.deck).toBeUndefined();
      expect(layout.upper?.deck).toBeUndefined();
    }
  });

  it.each([
    { alongside: 'port', alongsideOffset: -100, quay: { side: 'starboard', spacingM: .1, tugDeck: 0, towDeck: 100 } },
    { alongside: 'starboard', alongsideOffset: 100, quay: { side: 'port', spacingM: 1000, tugDeck: 100, towDeck: 0 } },
  ] as const)('conserve le côté et les réglages limites à $alongsideOffset %', layout => {
    const draft = plan(layout, 'both');
    expect(readTowingPlan(JSON.parse(JSON.stringify(draft)), draft.vessel)).toStrictEqual(draft);
  });

  it.each([
    { alongside: 'left' }, { alongsideOffset: -100.01 }, { alongsideOffset: 100.01 }, { alongsideOffset: NaN },
    { quay: null }, { quay: [] }, { quay: { side: 'port' } }, { quay: { ...quay, side: 'left' } },
    { quay: { ...quay, hidden: 'true' } }, { quay: { ...quay, hidden: true, spacingM: 0 } },
    ...[.099, 1000.01, Infinity, '10'].map(spacingM => ({ quay: { ...quay, spacingM } })),
    ...['tugDeck', 'towDeck'].flatMap(field => [-.01, 100.01, null, NaN].map(n => ({ quay: { ...quay, [field]: n } }))),
  ])('refuse la disposition invalide %j', layout => {
    expect(() => readTowingPlan({ ...plan({}), layout }, 'SUROIT')).toThrow(/format/);
  });
});
