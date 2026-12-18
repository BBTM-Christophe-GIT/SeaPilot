import { describe, expect, it } from 'vitest';
import { insetPoint, mid, profileInset, sheetLayout, type Frame } from './towingLayout';
import { newTowingPlan, readTowingPlan, type PlanLayout, type TowingDraft } from './towingPlanModel';
import { quayGeometry } from './towingQuay';
import type { SecondTug } from './towingSecondTugModel';

const ratios = { tug: .35, side: .3, target: .24, targetSide: .17 };
const target = {
  kind: 'towed', name: 'Ponton', id: 8, rotation: 0, x: 45, y: mid, lengthOverallM: 75,
  path: '8/a41344a2-a9f1-4ae3-9059-f48864852c0a.png',
  profilePath: '8/f8eb47d1-1abf-46a9-9b2c-7f24a400b307.jpg',
} as const;
const generic: SecondTug = {
  kind: 'generic', name: 'Assistant 2', side: 'port', offset: 0, lengthM: 28, beamM: 11,
};
const fleet: SecondTug = {
  ...generic, kind: 'fleet', name: 'SUROIT', id: 3, orientation: 180, lengthM: 23, beamM: 8,
  planPath: '3/00481333-f8c5-4948-abb2-b065fbb31b33.png',
  profilePath: '3/36e48cfc-3810-4a2d-bcee-85a08e021d88.jpg',
};
const push = { contact: true, gapM: 7.5 };
function plan(layout: PlanLayout, view: TowingDraft['view'] = 'plan', secondTug?: SecondTug): TowingDraft {
  return { ...newTowingPlan('LE ROZEL'), target, profilePath: 'profil.png', view,
    layout: { tugLengthM: 25, ...layout }, secondTug };
}

// Contacts are measured on the visible edges, not on the image rectangle.
const left = (f: Frame) => f.x - f.w * (.5 - (f.margin?.left ?? 0));
const right = (f: Frame) => f.x + f.w * (.5 - (f.margin?.right ?? 0));
const top = (f: Frame) => f.y - f.h * (.5 - (f.margin?.top ?? 0));
const bottom = (f: Frame) => f.y + f.h * (.5 - (f.margin?.bottom ?? 0));
const deck = (f: Frame, pct: number) => f.y + f.h * (pct / 100 - .5);

describe('Pousseur', () => {
  it.each(['plan', 'profile', 'both'] as const)('place les deux navires à gauche du détail en vue %s', view => {
    for (const contact of [true, false]) {
      const draft = plan({ push: { ...push, contact } }, view);
      const sheet = sheetLayout(draft, ratios);
      expect(!!sheet.upper).toBe(view === 'both');
      expect(sheet.scale).toBeGreaterThan(0);
      for (const row of sheet.upper ? [sheet.main, sheet.upper] : [sheet.main]) {
        const { tug, tow } = row;
        expect(tug!.x).toBeLessThan(tow!.x);
        expect(tug!.w * sheet.scale! / 1000).toBeCloseTo(25);
        expect(tow!.w * sheet.scale! / 1000).toBeCloseTo(75);
        expect((left(tow!) - right(tug!)) * sheet.scale! / 1000).toBeCloseTo(contact ? 0 : push.gapM, 8);
        expect(row.second).toBeUndefined();
      }
      expect(right(sheet.tow!)).toBeLessThan(sheet.main.left);
      expect(sheet.main.left).toBeLessThan(sheet.main.end);
    }
  });

  it.each([0, 180] as const)('maintient le contact visible avec des marges asymétriques et une rotation à %s°', rotation => {
    const draft = plan({ push }, 'both');
    draft.target = { ...target, rotation };
    const t = { top: .05, bottom: .1, left: .11, right: .04 };
    const r = { top: .07, bottom: .09, left: .03, right: .13 };
    const sheet = sheetLayout(draft, { ...ratios, tugMargin: t, towMargin: r, tugSideMargin: r, towSideMargin: t });
    const { tug, tow, upper } = sheet;
    expect(tug.margin?.right).toBe(t.right);
    expect(tow!.margin?.left).toBe(rotation === 180 ? r.right : r.left);
    expect(right(tug)).toBeCloseTo(left(tow!), 8);
    expect((right(tug) - left(tug)) / (right(tow!) - left(tow!))).toBeCloseTo(25 / 75, 8);
    const tugProfile: Frame = upper!.tug!;
    expect(tugProfile.margin?.right).toBe(r.right);
    expect(upper!.tow!.margin?.left).toBe(t.left);
    expect(right(tugProfile)).toBeCloseTo(left(upper!.tow!), 8);
  });

  it('applique les longueurs du plan et n’annonce aucune échelle faute de longueur déclarée', () => {
    const draft = plan({ push: { contact: false, gapM: 12 }, targetLengthM: 45 });
    const { tug, tow } = sheetLayout(draft, ratios);
    expect(tow!.w / tug.w).toBeCloseTo(45 / 25);
    expect((left(tow!) - right(tug)) / tug.w).toBeCloseTo(12 / 25);
    const incomplete = plan({ push, tugLengthM: undefined }, 'both', generic);
    const sheet = sheetLayout(incomplete, ratios);
    expect(sheet.scale).toBeUndefined();
    expect(left(sheet.tow!)).toBeCloseTo(right(sheet.tug));
    draft.target = { ...target, lengthOverallM: undefined };
    draft.layout = { push, tugLengthM: 25 };
    expect(sheetLayout(draft, ratios).scale).toBeUndefined();
  });
});

describe('Deuxième remorqueur', () => {
  it.each(['port', 'starboard'] as const)('place le générique à %s et le fait coulisser sans déplacer le pousseur', side => {
    const positions = [-100, 0, 100].map(offset => {
      const draft = plan({ push }, 'both', { ...generic, side, offset });
      const { main, scale, upper } = sheetLayout(draft, ratios);
      const second = main.second!;
      expect(second.w * scale! / 1000).toBeCloseTo(generic.lengthM);
      expect(second.h * scale! / 1000).toBeCloseTo(generic.beamM);
      expect(upper!.second!.w).toBeCloseTo(second.w);
      if (side === 'port') expect(bottom(second)).toBeCloseTo(top(main.tow!), 8);
      else expect(top(second)).toBeCloseTo(bottom(main.tow!), 8);
      expect(left(second)).toBeGreaterThan(0);
      expect(right(second)).toBeLessThan(main.left);
      expect(right(main.tug!)).toBeCloseTo(left(main.tow!), 8);
      return second.x;
    });
    expect(positions[0]).toBeLessThan(positions[1]);
    expect(positions[1]).toBeLessThan(positions[2]);
  });

  it('s’appuie sur le remorqué même quand sa largeur est inférieure à celle du pousseur', () => {
    const { main } = sheetLayout(plan({ push }, 'plan', generic), { ...ratios, target: .08 });
    expect(bottom(main.second!)).toBeCloseTo(top(main.tow!), 8);
  });

  it('utilise les proportions des dessins BBTM pour chaque vue et la même échelle sur les trois coques', () => {
    const sheet = sheetLayout(plan({ push: { ...push, contact: false } }, 'both', fleet),
      { ...ratios, second: .41, secondSide: .29 });
    const { main, upper, scale } = sheet;
    expect(main.second!.rotation).toBe(180);
    expect(main.second!.h / main.second!.w).toBeCloseTo(.41);
    expect(upper!.second!.h / upper!.second!.w).toBeCloseTo(.29);
    for (const row of [main, upper!]) {
      expect(row.second!.w * scale! / 1000).toBeCloseTo(fleet.lengthM);
      expect(row.second!.w / row.tow!.w).toBeCloseTo(fleet.lengthM / 75);
      expect(row.second!.w / row.tug!.w).toBeCloseTo(fleet.lengthM / 25);
      expect((left(row.tow!) - right(row.tug!)) * scale! / 1000).toBeCloseTo(push.gapM);
    }
    for (const frame of [upper!.tug!, upper!.tow!, upper!.second!]) {
      const start = insetPoint({ x: left(frame), y: top(frame) });
      const end = insetPoint({ x: right(frame), y: bottom(frame) });
      expect(start.x).toBeGreaterThan(profileInset.x);
      expect(start.y).toBeGreaterThan(profileInset.y);
      expect(end.x).toBeLessThan(profileInset.x + profileInset.w);
      expect(end.y).toBeLessThan(profileInset.y + profileInset.h);
    }
  });

  it.each(['port', 'starboard'] as const)('cale le quai à %s contre la coque exposée et les trois ponts de profil', side => {
    const quay = { side, spacingM: 6.25, tugDeck: 60, towDeck: 40 };
    for (const view of ['both', 'profile'] as const) {
      for (const position of ['port', 'starboard'] as const) {
        const draft = plan({ push, quay }, view, { ...generic, side: position });
        const sheet = sheetLayout(draft, ratios);
        expect(quayGeometry(draft, sheet, sheet.main)!.right).toBeLessThan(sheet.main.left);
        if (view === 'both') {
          const face = quayGeometry(draft, sheet, sheet.main)!.face;
          const frames = [sheet.tug, sheet.tow!, sheet.main.second!];
          const boundary = side === 'port' ? Math.min(...frames.map(top)) : Math.max(...frames.map(bottom));
          expect(face).toBeCloseTo(boundary, 8);
        }
        const profile = sheet.upper ?? sheet.main;
        const dock = quayGeometry(draft, sheet, profile)!;
        expect(dock.profile).toBe(true);
        expect(dock.face).toBeCloseTo(deck(profile.tug!, quay.tugDeck), 8);
        expect(dock.face).toBeCloseTo(deck(profile.tow!, quay.towDeck), 8);
        expect(dock.face).toBeCloseTo(deck(profile.second!, 65), 8);
        expect(dock.pitch! * sheet.scale! / 1000).toBeCloseTo(quay.spacingM);
      }
    }
  });

  it('conserve les coques au contact à couple avec le deuxième remorqueur sur l’autre bord', () => {
    const { main } = sheetLayout(plan({ alongside: 'starboard', alongsideOffset: -35 }, 'both', generic), ratios);
    expect(top(main.tug!)).toBeCloseTo(bottom(main.tow!), 8);
    expect(bottom(main.second!)).toBeCloseTo(top(main.tow!), 8);
    expect(main.tug!.x).toBeLessThan(main.tow!.x);
  });

  it('laisse le train en ligne entre les coques et conserve la place de l’assistant sur le profil', () => {
    const { main, upper } = sheetLayout(plan({}, 'both', generic), ratios);
    for (const row of [main, upper!]) {
      expect(right(row.tow!)).toBeLessThan(row.left);
      expect(row.left).toBeLessThan(row.end);
      expect(row.end).toBeLessThan(left(row.tug!));
      expect(row.second).toBeDefined();
    }
    expect(right(upper!.second!)).toBeLessThan(left(upper!.tow!));
  });

  it('réserve la place du deuxième remorqueur avant la sélection du remorqué', () => {
    const draft = { ...plan({}, 'both', generic), target: undefined };
    const { main, upper } = sheetLayout(draft, ratios);
    expect(main.tow).toBeUndefined();
    expect(bottom(main.second!)).toBeCloseTo(top(main.tug!), 8);
    expect(right(upper!.second!)).toBeLessThan(upper!.left);
    expect(upper!.left).toBeLessThan(upper!.end);
    expect(upper!.end).toBeLessThan(left(upper!.tug!));
  });

  it('masque le quai sur les deux vues sans modifier l’espacement de poussée', () => {
    const config = { ...push, contact: false };
    const draft = plan({ push: config, quay: { side: 'port', spacingM: 12, hidden: true } }, 'both', generic);
    const sheet = sheetLayout(draft, ratios);
    expect(sheet).toStrictEqual(sheetLayout(plan({ push: config }, 'both', generic), ratios));
    for (const row of [sheet.main, sheet.upper!]) {
      expect(quayGeometry(draft, sheet, row)).toBeUndefined();
      expect((left(row.tow!) - right(row.tug!)) * sheet.scale! / 1000).toBeCloseTo(config.gapM, 8);
    }
  });
});

describe('Relecture des options de formation', () => {
  it.each([generic, fleet])('conserve le deuxième remorqueur $kind et la distance réglée même en contact', second => {
    const draft = plan({ push, quay: { side: 'port', spacingM: 5 } }, 'both', second);
    draft.showStrength = false;
    expect(readTowingPlan(JSON.parse(JSON.stringify(draft)), draft.vessel)).toStrictEqual(draft);
  });

  it.each([
    { contact: 0, gapM: 5 }, { contact: true, gapM: NaN }, { contact: false, gapM: 0 },
    { contact: false, gapM: 1000.1 }, { contact: true, gapM: '7.5' },
  ])('refuse une distance ou un état de contact invalide (%j)', invalid => {
    const draft = plan({});
    expect(() => readTowingPlan({ ...draft, layout: { push: invalid } }, draft.vessel)).toThrow(/format/);
  });

  it('refuse les configurations incompatibles et garde les anciennes versions lisibles', () => {
    const draft = plan({});
    const read = (d: TowingDraft) => readTowingPlan(d, d.vessel);
    const old = read(newTowingPlan(draft.vessel));
    expect(old.layout?.push).toBeUndefined();
    expect(old.secondTug).toBeUndefined();
    expect(() => read({ ...draft, layout: { push, alongside: 'port' } })).toThrow(/format/);
    expect(() => read({ ...draft, layout: { push }, target: undefined })).toThrow(/format/);
    expect(() => read({ ...draft, layout: { push }, target: { ...target, kind: 'buoy' } })).toThrow(/format/);
    expect(() => readTowingPlan({ ...draft, showStrength: 'oui' }, draft.vessel)).toThrow(/format/);
  });
});
