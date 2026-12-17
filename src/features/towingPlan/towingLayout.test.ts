import type { jsPDF } from 'jspdf';
import { describe, expect, it, vi } from 'vitest';
import { drawingKey } from './towingDrawingSources';
import {
  bridleRotation, drawingRatios, extent, imagePoint, insetPoint, legGeometry, lengths, mid, profileBridleAnchor, profileInset,
  projectionPoint, rail, sheetLayout, sheetPoint,
  targetView, towAnchor, type Frame,
} from './towingLayout';
import {
  bridleAngle, bridleLimitExceeded, marker, newTowingPlan, readTowingPlan, type PlanLayout, type TowingDraft,
} from './towingPlanModel';

const path = '8/a41344a2-a9f1-4ae3-9059-f48864852c0a.png';
const profilePath = '8/f8eb47d1-1abf-46a9-9b2c-7f24a400b307.jpg';
const ratios = { tug: .35, side: .3, target: .25, targetSide: .18 };
const automatic = { v: 1, length: 80, breadth: 20, draft: 1.8, bow: null, spud: false } as const;
const generated = {
  kind: 'towed', id: 8, name: 'Ponton', path: '', lengthOverallM: 80, x: 45, y: mid, rotation: 0, automatic,
} as const;

function example(layout: PlanLayout = {}): TowingDraft {
  return {
    ...newTowingPlan('SUROIT'),
    layout: { tugLengthM: 24, ...layout },
    target: { kind: 'towed', id: 8, name: 'Ponton', path, profilePath, lengthOverallM: 80, x: 45, y: mid, rotation: 0 },
  };
}

function checkBounds(frame: Frame) {
  const { width, height } = extent(frame);
  expect(frame.x - width / 2).toBeGreaterThanOrEqual(10);
  expect(frame.x + width / 2).toBeLessThanOrEqual(410);
  expect(frame.y - height / 2).toBeGreaterThanOrEqual(47);
  expect(frame.y + height / 2).toBeLessThanOrEqual(207);
}

describe('Échelle commune des navires', () => {
  it('place les attaches automatiques sur l’étrave et le pont sous les spuds, sans déplacer un choix manuel', () => {
    const target = { ...generated, automatic: { ...automatic, spud: true, bow: true } };
    const { tow, towSide } = sheetLayout({ ...example({ targetView: 'both' }), target }, ratios);
    const deck = imagePoint(tow!, towAnchor(tow!, {}, 'port', false, mid - 50, false));
    expect(deck.x).toBeLessThan(99);
    expect(deck.x).toBeGreaterThan(85);
    const side = imagePoint(towSide!, towAnchor(towSide!, {}, 'port', true, mid - 50, false));
    expect(side.y).toBeCloseTo(100 * 108 / (108 + 39 + 27), 2);
    const portSide = { x: 56, y: 72 };
    expect(towAnchor(towSide!, { portSide }, 'port', true, mid, false)).toEqual(sheetPoint(towSide!, portSide));
    const mixed = sheetLayout({ ...example({ targetView: 'both' }), target: { ...target, profilePath } }, ratios);
    expect(mixed.towSide!.automatic).toBeUndefined();
  });

  it('utilise le rapport hauteur/largeur propre à chaque fichier sans supposer de vue manquante', () => {
    const getImageProperties = vi.fn(([width, height]: Uint8Array) => ({ width, height }));
    const doc = { getImageProperties } as unknown as jsPDF;
    expect(drawingRatios(doc, {
      drawing: new Uint8Array([100, 35]), profileImage: new Uint8Array([100, 30]),
      targetImage: new Uint8Array([100, 25]), targetProfileImage: new Uint8Array([100, 18]),
    })).toEqual(ratios);
    expect(drawingRatios(doc, {}).tug).toBeUndefined();
    expect(getImageProperties).toHaveBeenCalledTimes(4);
  });

  it.each([[24, 80], [40, 12], [12, 300], [31.55, 31.55]])(
    'conserve les longueurs de %s et %s m à la même échelle dans les quatre vues',
    (tugLengthM, targetLengthM) => {
      const plan = example({ tugLengthM, targetLengthM, tugCenter: { x: 0, y: 297 }, targetCenter: { x: 420, y: 0 } });
      plan.view = 'both';
      const { tug, tugSide, tow, towSide, scale, left, right } = sheetLayout(plan, ratios);
      expect(scale).toBeGreaterThan(0);
      expect(left).toBeLessThan(right);
      // Millimetres on paper × denominator / 1000 recovers the length in metres.
      for (const [frame, length, ratio] of [
        [tug, tugLengthM, ratios.tug], [tugSide!, tugLengthM, ratios.side],
        [tow!, targetLengthM, ratios.target], [towSide!, targetLengthM, ratios.targetSide],
      ] as const) {
        checkBounds(frame);
        expect(frame.w * scale! / 1000).toBeCloseTo(length, 6);
        expect(frame.h / frame.w).toBeCloseTo(ratio, 6);
      }
    },
  );

  it('utilise la longueur du projet ou celle du plan, jamais une échelle inventée', () => {
    const plan = example();
    expect(lengths(plan)).toEqual({ tug: 24, target: 80 });
    expect(sheetLayout(plan, ratios).tow!.w / sheetLayout(plan, ratios).tug.w).toBeCloseTo(80 / 24);
    expect(lengths(example({ targetLengthM: 42 }))).toEqual({ tug: 24, target: 42 });
    expect(sheetLayout({ ...plan, layout: undefined }, ratios).scale).toBeUndefined();
    expect(sheetLayout(plan, { tug: .5 }).scale).toBeUndefined();
    expect(sheetLayout({ ...plan, view: 'both' }, { ...ratios, side: undefined }).scale).toBeUndefined();
    expect(sheetLayout({ ...plan, target: { kind: 'buoy', name: 'B', x: 45, y: mid, rotation: 0 } }, ratios).scale).toBeUndefined();
  });

  it('choisit les vues du remorqué indépendamment du remorqueur et accepte un profil seul', () => {
    const plan = example({ targetView: 'profile' });
    if (plan.target?.kind !== 'towed') throw new Error('Remorqué attendu');
    plan.target.rotation = 90;
    const { tow, side, profile } = sheetLayout(plan, ratios);
    expect(side).toBe(true);
    expect(profile).toBe(false);
    expect(tow!.rotation).toBe(0);
    expect(tow!.h / tow!.w).toBeCloseTo(ratios.targetSide);
    expect(targetView({ ...plan, target: { ...plan.target, profilePath: undefined } })).toBe('plan');
    const onlySide = { ...plan, layout: { tugLengthM: 24 }, target: { ...plan.target, path: '' } };
    expect(targetView(onlySide)).toBe('profile');
    expect(sheetLayout(onlySide, { tug: .35, targetSide: .18 }).scale).toBeGreaterThan(0);
    expect(readTowingPlan(onlySide, plan.vessel)).toEqual(onlySide);
  });
});

describe('Dessins automatiques du remorqué', () => {
  it.each([generated, { ...generated, path }, { ...generated, profilePath }])(
    'propose les deux vues à l’échelle et conserve les données de la version %#', target => {
      const plan: TowingDraft = { ...example(), target, view: 'both', profilePath: '2/' + profilePath.slice(2) };
      const restored = readTowingPlan(JSON.parse(JSON.stringify(plan)), plan.vessel);
      expect(restored).toEqual(plan);
      expect(targetView(restored)).toBe('both');
      const { main, upper, scale } = sheetLayout(restored, ratios);
      expect(main.tow!.w * scale! / 1000).toBeCloseTo(80);
      expect(upper!.tow!.w * scale! / 1000).toBeCloseTo(80);
      for (const view of ['plan', 'profile', 'both'] as const) {
        expect(targetView({ ...plan, view: 'plan', layout: { targetView: view } })).toBe(view);
      }
    },
  );

  it('recharge un dessin après chaque changement de géométrie, indépendamment de l’ordre des propriétés', () => {
    const key = drawingKey({ ...example(), target: generated });
    for (const patch of [{ length: 75 }, { breadth: 21 }, { draft: null }, { bow: false }, { spud: true }]) {
      const shape = { ...automatic, ...patch };
      const target = { ...generated, lengthOverallM: shape.length, automatic: shape };
      expect(drawingKey({ ...example(), target })).not.toBe(key);
    }
    const reordered = { spud: false, bow: null, draft: 1.8, v: 1, breadth: 20, length: 80 } as const;
    expect(drawingKey({ ...example(), target: { ...generated, automatic: reordered } })).toBe(key);
  });

  it('refuse une génération incohérente ou un chemin invalide même en présence des dimensions', () => {
    const plan = example();
    for (const patch of [
      { automatic: null }, { automatic: { ...automatic, v: 2 } }, { automatic: { ...automatic, breadth: 0 } },
      { automatic: { ...automatic, bow: 'oui' } }, { lengthOverallM: 75 }, { lengthOverallM: undefined },
      { path, profilePath }, { profilePath: '9/' + profilePath.slice(2) }, { path: '9/' + path.slice(2) },
      { path: '../' + path }, { profilePath: 'https://example.com/image.png' }, { path: null }, { profilePath: '' },
    ]) expect(() => readTowingPlan({ ...plan, target: { ...generated, ...patch } }, plan.vessel)).toThrow('format du plan');
  });
});

describe('Ancrages liés aux dessins', () => {
  it('projette les poignées dans le profil réduit et retrouve leurs coordonnées après un déplacement', () => {
    expect(profileInset.w).toBe(400 * .3);
    for (const point of [{ x: 10, y: 54 }, { x: 410, y: 90 }, { x: 210, y: 72 }]) {
      const local = insetPoint(point);
      expect(local.x).toBeGreaterThan(profileInset.x);
      expect(local.x).toBeLessThan(profileInset.x + profileInset.w);
      expect(local.y).toBeGreaterThan(profileInset.y);
      expect(local.y).toBeLessThan(profileInset.y + profileInset.h);
      const moved = projectionPoint({ x: local.x + 2.9, y: local.y - 1.45 });
      expect(moved.x).toBeCloseTo(point.x + 10);
      expect(moved.y).toBeCloseTo(point.y - 5);
    }
  });

  it('raccorde la bouée de profil à son œil sauf placement manuel', () => {
    const buoy = { x: 40, y: 72, w: 30, h: 30, rotation: 0 };
    expect(towAnchor(buoy, {}, 'single', true, 55, true, 72, 22)).toEqual({ x: 55, y: 72 });
    expect(profileBridleAnchor(buoy, {}, 90, true, 72, 22)).toEqual({ x: 55, y: 72 });
    expect(profileBridleAnchor(buoy, { portSide: { x: 80, y: 20 } }, 90, true, 72, 22)).toEqual({ x: 49, y: 63 });
  });

  it.each([
    [0, 120, 115], [90, 95, 100], [180, 80, 125], [270, 105, 140],
  ] as const)('retrouve le point original après une rotation de %i°', (rotation, x, y) => {
    const frame = { x: 100, y: 120, w: 80, h: 20, rotation };
    const position = { x: 75, y: 25 };
    const point = sheetPoint(frame, position);
    expect(point.x).toBeCloseTo(x);
    expect(point.y).toBeCloseTo(y);
    expect(imagePoint(frame, point)).toEqual(position);
    expect(imagePoint(frame, sheetPoint(frame, { x: 111, y: -7 }))).toEqual({ x: 100, y: 0 });
    const plan = example();
    plan.target!.rotation = rotation;
    const { scale, tow } = sheetLayout(plan, ratios);
    checkBounds(tow!);
    expect(Math.max(...Object.values(extent(tow!))) * scale! / 1000).toBeCloseTo(80);
  });

  it('suit les deux coques après translation, changement de taille et demi-tour du SUROIT', () => {
    const line = { tug: { x: 15, y: 20 }, port: { x: 90, y: 15 }, starboard: { x: 95, y: 85 } };
    const plan = example({ lines: [line] });
    for (const orientation of [0, 180] as const) {
      const layout = { ...plan.layout, targetLengthM: 36, tugCenter: { x: 360, y: 149 }, targetCenter: { x: 95, y: 90 } };
      const { tug, tow, lanes } = sheetLayout({ ...plan, layout, orientation }, ratios);
      expect(tug.rotation).toBe(orientation);
      expect(imagePoint(tug, lanes[0].winch)).toEqual(line.tug);
      for (const key of ['port', 'starboard'] as const) {
        const point = towAnchor(tow!, line, key, false, 134, false);
        expect(imagePoint(tow!, point)).toEqual(line[key]);
      }
    }
  });

  it('distingue les amarrages de profil et de plan, et place les ancrages automatiques sur le cercle de la bouée', () => {
    const line = { tug: { x: 8, y: 12 }, tugSide: { x: 9, y: 82 }, single: { x: 74, y: 44 }, singleSide: { x: 18, y: 72 } };
    const plan = example({ lines: [line] });
    plan.view = 'profile';
    const { tug, tow, lanes } = sheetLayout(plan, ratios);
    expect(imagePoint(tug, lanes[0].winch)).toEqual(line.tugSide);
    expect(imagePoint(tow!, towAnchor(tow!, line, 'single', true, mid, false))).toEqual(line.singleSide);
    const buoy = { x: 40, y: mid, w: 30, h: 30, rotation: 0 };
    for (const y of [mid - 70, mid, mid + 70]) {
      const point = towAnchor(buoy, {}, 'single', false, y, true);
      expect(Math.hypot(point.x - buoy.x, point.y - buoy.y)).toBeCloseTo(15, 6);
    }
  });
});

describe('Centrage du train de remorque', () => {
  it.each(['plan', 'profile', 'both'] as const)('aligne les coques et la ligne sans déformer les dessins (%s)', view => {
    const line = {
      rise: 5, angle: 52, plateOffset: 4, divisions: [.22, .71],
      tug: { x: 25, y: 30 }, tugSide: { x: 36, y: 78 },
      port: { x: 85, y: 12 }, starboard: { x: 90, y: 74 }, portSide: { x: 92, y: 33 },
    };
    const plan = example({ tugCenter: { x: 367, y: 175 }, targetCenter: { x: 97, y: 105 }, lines: [line] });
    plan.view = view;
    plan.profilePath = '2/' + profilePath.slice(2);
    plan.target!.rotation = 90;
    const free = sheetLayout(plan, ratios);
    const centered = sheetLayout({ ...plan, layout: { ...plan.layout, centered: true } }, ratios);
    expect(centered.scale).toBeGreaterThan(0);
    expect(centered.scale).toBe(free.scale);
    if (view === 'both') expect(centered.upper!.center).toBeLessThan(centered.main.center);
    else expect(centered.main.center).toBe(mid);
    for (const projection of [centered.main, centered.upper]) {
      if (!projection) continue;
      const before = projection === centered.main ? free.main : free.upper!;
      const { tug, tow, center, span, lanes: [lane] } = projection;
      expect(tug).toEqual({ ...before.tug, y: center });
      expect(tow).toEqual({ ...before.tow, y: center });
      checkBounds(tug!);
      checkBounds(tow!);
      expect(lane).toMatchObject({ y: center, angle: line.angle, start: before.lanes[0].start });
      expect(rail(lane, centered.railEnd, true).boundaries).toEqual(rail(before.lanes[0], free.railEnd, true).boundaries);
      expect(imagePoint(tug!, lane.winch)).toEqual(projection.profile ? line.tugSide : line.tug);
      if (projection.side) {
        const point = profileBridleAnchor(tow!, lane.settings, lane.y, false, center, span);
        expect(imagePoint(tow!, point)).toEqual(line.portSide);
      } else {
        for (const key of ['port', 'starboard'] as const) {
          expect(imagePoint(tow!, towAnchor(tow!, lane.settings, key, false, lane.y, false))).toEqual(line[key]);
        }
      }
    }
  });

  it.each([['plan', 2], ['profile', 3], ['both', 2], ['both', 3]] as const)(
    'centre le groupe en laissant les lignes distinctes et ordonnées (%s, %i lignes)', (view, count) => {
      const plan = example({ centered: true, lines: [{ rise: 3 }, { rise: 1 }, { rise: -2 }].slice(0, count) });
      plan.view = view;
      plan.extraLines = [[marker('wire')], [marker('chain')]].slice(0, count - 1);
      const { main, upper } = sheetLayout(plan, ratios);
      for (const projection of [main, upper]) {
        if (!projection) continue;
        const { center, lanes } = projection;
        expect(projection.tow!.y).toBe(center);
        expect(projection.tug!.y).toBe(center);
        expect(lanes).toHaveLength(count);
        lanes.forEach(({ y }, i) => {
          expect((y + lanes[count - 1 - i].y) / 2).toBeCloseTo(center);
          if (i) expect(y).toBeGreaterThan(lanes[i - 1].y);
        });
      }
    },
  );

  it('respecte la rangée du profil seul lorsque le remorqué affiche les deux vues', () => {
    const plan = example({ centered: true, targetView: 'both', lines: [{ rise: -4 }] });
    plan.view = 'profile';
    plan.target = generated;
    const { main, upper } = sheetLayout(plan, ratios);
    expect(main.tug).toBeUndefined();
    expect(main.tow!.y).toBe(main.center);
    expect(main.lanes[0].y).toBe(main.center);
    expect(upper!.tug!.y).toBe(upper!.center);
    expect(upper!.tow!.y).toBe(upper!.center);
    expect(upper!.lanes[0].y).toBe(upper!.center);
  });

  it('centre aussi une ligne simple sans échelle et conserve les hauteurs pour un déplacement horizontal', () => {
    const plan = example({ centered: true, tugCenter: { x: 300, y: 153 }, lines: [{ rise: 6 }] });
    plan.markers = [marker('wire'), marker('winch')];
    plan.target!.y = 109;
    const { main, scale, freeY } = sheetLayout(plan, {});
    expect(scale).toBeUndefined();
    expect(freeY).toEqual({ tug: 153, tow: 109 });
    const lane = main.lanes[0];
    const connection = towAnchor(main.tow!, lane.settings, 'single', false, lane.y, false, main.center, main.span);
    expect([main.tug!.y, main.tow!.y, lane.y, lane.winch.y, connection.y]).toEqual([mid, mid, mid, mid, mid]);
  });

  it('conserve les hauteurs libres après sauvegarde et les rétablit à la désactivation', () => {
    const plan = example({ tugCenter: { x: 330, y: 162 }, targetCenter: { x: 46, y: 108 }, lines: [{ rise: -7 }] });
    plan.target = { kind: 'buoy', name: 'Bouée', x: 52, y: 97, rotation: 0 };
    const free = sheetLayout(plan, ratios);
    expect([free.tug.y, free.tow!.y, free.lanes[0].y]).toEqual([162, 108, mid - 7]);
    const snapshot = { ...plan, layout: { ...plan.layout, centered: true } };
    const saved = readTowingPlan(JSON.parse(JSON.stringify(snapshot)), plan.vessel);
    const { tug, tow, lanes } = sheetLayout(saved, ratios);
    expect([tug.y, tow!.y, lanes[0].y]).toEqual([mid, mid, mid]);
    expect(saved).toEqual(snapshot);
    const disabled = readTowingPlan({ ...saved, layout: { ...saved.layout, centered: false } }, plan.vessel);
    expect(disabled.layout?.centered).toBe(false);
    expect(sheetLayout(disabled, ratios)).toEqual(free);
  });
});

describe('Disposition du train de remorque', () => {
  it('oriente la plaque sur la bissectrice quelle que soit la longueur de chaque brin', () => {
    const pivot = { x: 90, y: 120 };
    expect(bridleRotation(pivot, { x: 80, y: 110 }, { x: 70, y: 140 })).toBeCloseTo(0);
    expect(bridleRotation(pivot, { x: 80, y: 110 }, { x: 60, y: 120 })).toBeCloseTo(Math.PI / 8);
    expect(bridleRotation(pivot, { x: 10, y: 120 }, { x: 80, y: 130 })).toBeCloseTo(-Math.PI / 8);
    expect(bridleRotation(pivot, pivot, pivot)).toBe(0);
  });

  it('répartit les trois lignes sur deux rangées sans croiser les vues ni partager les connexions', () => {
    const plan = example({ lines: [{}, { single: { x: 75, y: 49 }, singleSide: { x: 20, y: 15 },
      tug: { x: 88, y: 81 }, tugSide: { x: 40, y: 10 } }, {}] });
    plan.view = 'both';
    plan.extraLines = [[marker('wire')], [marker('bridle'), marker('chain')]];
    const { main, upper, left } = sheetLayout(plan, ratios);
    for (const view of [main, upper!]) {
      expect(view.lanes).toHaveLength(3);
      const { settings, winch, y } = view.lanes[1];
      expect(imagePoint(view.tug!, winch)).toEqual(view.profile ? settings.tugSide : settings.tug);
      const anchor = towAnchor(view.tow!, settings, 'single', view.side, y, false, view.center, view.span);
      expect(imagePoint(view.tow!, anchor)).toEqual(view.side ? settings.singleSide : settings.single);
      for (const lane of view.lanes) {
        if (view.side) {
          const point = profileBridleAnchor(view.tow!, lane.settings, lane.y, false, view.center, view.span);
          expect(point.y).toBeGreaterThan(47);
          expect(point.y).toBeLessThan(98);
          continue;
        }
        const leg = legGeometry(lane, left);
        expect(lane.y - leg.rise - 3).toBeGreaterThan(view.side ? 47 : 98);
        expect(lane.y + leg.rise + 3).toBeLessThan(view.side ? 98 : 207);
      }
    }
    expect(main.lanes.map(l => l.start)).toEqual(upper!.lanes.map(l => l.start));
  });

  it('rattache une vue unique du navire opposé à la bonne rangée et garde les deux vues de la bouée', () => {
    const plan = example();
    plan.view = 'both';
    const deckOnly = sheetLayout({ ...plan, layout: { targetView: 'plan' } }, ratios);
    expect(deckOnly.upper?.tow).toBeUndefined();
    expect(deckOnly.main.tow!.y).toBeGreaterThan(100);
    const sideOnly = sheetLayout({ ...plan, layout: { targetView: 'profile' } }, ratios);
    expect(sideOnly.main.tow).toBeUndefined();
    expect(sideOnly.upper!.tow!.y).toBe(72);
    const buoy = sheetLayout({ ...plan, target: { kind: 'buoy', name: 'B', x: 45, y: mid, rotation: 0 } }, ratios);
    expect(buoy.upper!.tow!.y).toBe(72);
    expect(buoy.main.tow!.y).toBeGreaterThan(100);
  });

  it.each([1, 45, 115, 179])('dessine %i° sans modifier le calcul physique ni ses alertes', angle => {
    const plan = example({ lines: [{ angle }] });
    const bridle = plan.markers[0];
    bridle.bridle = { port: 3, starboard: 4, spacing: 5, limit: 80 };
    const { left, lanes: [lane] } = sheetLayout(plan, ratios);
    const leg = legGeometry(lane, left);
    expect(leg.x).toBeGreaterThanOrEqual(left - .0001);
    expect(leg.rise).toBeLessThanOrEqual(lane.maxRise + .0001);
    expect(2 * Math.atan2(leg.rise, leg.length * leg.cos) * 180 / Math.PI).toBeCloseTo(angle, 6);
    expect(lane.autoAngle).toBeCloseTo(90);
    expect(bridleAngle(bridle)).toBeCloseTo(90);
    expect(bridleLimitExceeded(bridle)).toBe(true);
    expect(sheetLayout({ ...plan, layout: undefined }, ratios).lanes[0].angle).toBeCloseTo(90);
  });

  it('conserve les trois lignes et leurs réglages indépendants sans écraser un accessoire adjacent', () => {
    const plan = example({ lines: [
      { angle: 40, rise: -2, plateOffset: 4, divisions: [.1, .95] },
      { angle: 70, rise: 2, plateOffset: -3 }, { rise: 1, divisions: [.7] },
    ] });
    plan.extraLines = [[marker('bridle'), marker('wire')], [marker('dyneema'), marker('hook')]];
    const { lanes, railEnd } = sheetLayout(plan, ratios);
    expect(lanes.map(lane => lane.y - lane.rowY)).toEqual([-2, 2, 1]);
    expect(lanes.slice(0, 2).map(lane => lane.angle)).toEqual([40, 70]);
    expect(lanes.slice(0, 2).map(lane => lane.start - lane.base)).toEqual([4, -3]);
    const [main, second, third] = lanes.map((lane, i) => rail(lane, railEnd, i === 0));
    expect(main.boundaries).toHaveLength(4);
    expect(second.boundaries).toHaveLength(2);
    expect(third.boundaries).toHaveLength(3);
    expect(third.boundaries[1]).toBeCloseTo(third.boundaries[0] + .7 * (railEnd - third.boundaries[0]));
    for (const { boundaries, min } of [main, second, third]) {
      expect(boundaries.at(-1)).toBe(railEnd);
      expect(min).toBeGreaterThan(0);
      for (let i = 1; i < boundaries.length; i++) expect(boundaries[i] - boundaries[i - 1]).toBeGreaterThanOrEqual(min - .0001);
    }
    const restored = readTowingPlan(JSON.parse(JSON.stringify(plan)), plan.vessel);
    expect(restored).toEqual(plan);
    expect(sheetLayout(restored, ratios)).toEqual(sheetLayout(plan, ratios));
  });

  it('refuse les coordonnées, longueurs, angles et divisions invalides des versions sauvegardées', () => {
    const plan = example();
    for (const layout of [
      null, [], { centered: null }, { centered: 'true' }, { centered: 1 },
      { tugLengthM: -1 }, { targetLengthM: 0 }, { tugLengthM: Infinity }, { targetView: 'front' },
      { tugCenter: { x: 425, y: 0 } }, { targetCenter: { x: 0 } }, { lines: [{}, {}, {}, {}] },
      ...[null, { angle: 0 }, { angle: 180 }, { angle: '45' }, { plateOffset: NaN }, { rise: 180 }, { port: { x: 101, y: 8 } },
        { tugSide: { x: -1, y: 50 } }, { singleSide: null }, { divisions: [.6, .5] }, { divisions: [1.01] },
      ].map(line => ({ lines: [line] })),
    ]) expect(() => readTowingPlan({ ...plan, layout }, plan.vessel)).toThrow('format du plan');
    for (const fields of [{ profilePath: '9/' + profilePath.slice(2) }, { path: '', profilePath: undefined }, { lengthOverallM: -1 }]) {
      expect(() => readTowingPlan({ ...plan, target: { ...plan.target, ...fields } }, plan.vessel)).toThrow('format du plan');
    }
  });
});
