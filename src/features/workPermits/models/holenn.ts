import type { Group } from 'three';
import { addVesselTanks } from './vesselTankMeshes';
import { holennTanks } from './launchTanks';
import { mirror, paint as p, shipBuilder, sideName, sides, type Point, type Station } from './shipBuilder';

// HOLENN EUSA. Open aluminium workboat. LOA includes the pushing pads.
// The steering station, benches and waterjet fairing are schematic.
const sole = 0.62;
export const levels = [{ key: 'main', label: 'Pont principal', y: sole, cut: 2.95 }];
const aluminium = 0xa2adb2;
const blue = 0x21a8c1;
const sections: Station[] = [
  [0.23, 1.02, 0.11, 0.87], [0.48, 1.08, 0.09, 0.87], [1.32, 1.14, 0.03, 0.88],
  [2.77, 1.14, 0, 0.89], [4.1, 1.14, 0, 0.91], [4.96, 1.08, 0.09, 0.94],
  [5.66, 0.93, 0.26, 0.97], [6.06, 0.74, 0.53, 1.01], [6.38, 0.53, 0.85, 1.04],
];
type Builder = ReturnType<typeof shipBuilder>;

function shell({ select, strip, plate, box, bar, lettering }: Builder) {
  const rim: Point[] = [];
  for (const s of sides) {
    select('hull', 'Coque');
    const keel: Point[] = sections.map(([x, , k]) => [x, k, 0]);
    const chine: Point[] = sections.map(([x, w, k, h]) => [x, k + (h - k) * 0.33, 0.86 * w * s]);
    const edge: Point[] = sections.map(([x, w, , h]) => [x, h, w * s]);
    strip(0x54636e, keel, chine);
    strip(0x78838c, chine, edge);
    for (const i of [0, sections.length - 1]) {
      const curve = [keel[i], chine[i], edge[i]];
      strip(0x66747f, curve, curve.map(([x, y]) => [x, y, 0]));
    }
    select('main', 'Plat-bord ' + sideName(s));
    const inner: Point[] = edge.map(([x, y, z]) => [x, y, z - s * 0.12]);
    const toe: Point[] = inner.map(([x, , z]) => [x, x > 5.15 ? 0.95 : sole, z - s * 0.035]);
    strip(aluminium, inner, edge);
    strip(p.steel, inner, toe);
    strip(0x939ca0, toe, toe.map(([x, y]) => [x, y, 0]));
    for (let i = 1; i < edge.length; i++) bar(p.silver, edge[i - 1], edge[i], 0.024);
    rim.push(edge[0]);
    lettering('HOLENN EUSA', [4.99, 0.78, s * 1.083], 1.08, 0.115, s > 0 ? 0.15 : Math.PI - 0.15);
  }
  select('main', 'Tableau arrière');
  bar(p.silver, rim[0], rim[1], 0.025);
  box(aluminium, [0.33, sole, 0], [0.2, 0.25, 2]);
  select('main', 'Plage avant');
  plate(aluminium, mirror([[5.14, 1], [5.66, 0.91], [6.08, 0.73], [6.38, 0.52]]), 0.86, 0.158);
  box(p.steel, [5.21, sole, 0], [0.14, 0.25, 1.93]);
  select('hull', 'Front de poussage');
  for (const s of sides) {
    box(p.steel, [6.46, 0.51, 0.298 * s], [0.39, 0.51, 0.32]);
    box(p.rubber, [6.77, 0.43, 0.298 * s], [0.26, 0.6, 0.32]);
    box(p.dark, [6.69, 0.48, 0.298 * s], [0.038, 0.46, 0.35]);
  }
  select('hull', 'Hydrojet arrière', 'Propulsion');
  bar(p.dark, [0.02, 0.34, 0], [0.29, 0.34, 0], 0.113);
  bar(p.steel, [0.08, 0.34, 0], [0.24, 0.34, 0], 0.137);
  box(p.steel, [0.09, 0.44, 0], [0.18, 0.067, 0.32]);
}

function steering({ select, box, bar, cylinder, ring }: Builder) {
  select('main', 'Capot moteur intérieur', 'Propulsion');
  box(p.steel, [1.1, sole, 0], [1.3, 0.37, 1.57]);
  box(aluminium, [1.1, 0.99, 0], [1.34, 0.043, 1.63]);
  for (const s of sides) box(p.dark, [1.43, 1.036, s * 0.6], [0.145, 0.016, 0.032]);
  select('main', 'Console de pilotage', 'Passerelle');
  box(p.steel, [2.65, sole, 0], [0.46, 0.78, 0.91]);
  box(aluminium, [2.58, 1.4, 0], [0.61, 0.084, 0.97]);
  box(0x89796c, [2.81, 1.49, 0], [0.023, 0.63, 0.85]);
  for (const s of sides) {
    bar(p.silver, [2.76, 1.48, s * 0.44], [2.76, 2.13, s * 0.44], 0.02);
    bar(p.steel, [2.76, 1.57, s * 0.44], [2.36, 1.47, s * 0.44], 0.02);
  }
  bar(p.silver, [2.76, 2.13, -0.44], [2.76, 2.13, 0.44], 0.02);
  box(p.dark, [2.49, 1.48, -0.24], [0.12, 0.16, 0.25]);
  box(p.glass, [2.424, 1.499, -0.24], [0.015, 0.116, 0.21]);
  bar(p.steel, [2.27, 1.53, 0.11], [2.52, 1.35, 0.11], 0.041);
  ring(p.rubber, [2.27, 1.53, 0.11], 0.168, 0.016, Math.PI / 2);
  for (let i = 0; i < 3; i++) {
    const t = i * 2 * Math.PI / 3;
    bar(p.steel, [2.27, 1.53, 0.11], [2.27, 1.53 + 0.164 * Math.cos(t), 0.11 + 0.164 * Math.sin(t)], 0.011);
  }
  select('main', 'Arceau arrière');
  for (const s of sides) {
    bar(p.silver, [1.93, sole, s * 0.91], [1.93, 2.43, s * 0.91], 0.03);
    bar(p.silver, [1.93, 2.43, s * 0.91], [1.93, 2.56, s * 0.78], 0.03);
  }
  bar(p.silver, [1.93, 2.56, -0.78], [1.93, 2.56, 0.78], 0.03);
  select('main', 'Bittard arrière', 'Remorquage');
  cylinder(p.steel, [0.35, 0.87, 0], 0.066, 0.31);
  bar(p.steel, [0.35, 1.09, -0.14], [0.35, 1.09, 0.14], 0.043);
}

function seating({ select, box, bar }: Builder) {
  for (const [x, label] of [[3.31, 'centrale'], [4.79, 'avant']] as const) {
    select('main', 'Banquette ' + label);
    box(aluminium, [x, sole, 0], [0.53, 0.39, 1.83]);
    box(blue, [x, 1.01, 0], [0.51, 0.061, 1.74]);
    for (const s of sides) {
      bar(p.silver, [x + 0.21, 1, s * 0.84], [x + 0.21, 1.63, s * 0.84], 0.024);
      bar(p.silver, [x + 0.21, 1.63, s * 0.84], [x + 0.21, 1.74, s * 0.73], 0.024);
    }
    bar(p.silver, [x + 0.21, 1.74, -0.73], [x + 0.21, 1.74, 0.73], 0.024);
  }
}

export function buildShip(): Group {
  const b = shipBuilder();
  shell(b);
  steering(b);
  seating(b);
  addVesselTanks(b.ship, holennTanks);
  return b.ship;
}
