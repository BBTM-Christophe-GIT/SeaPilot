import type { Group } from 'three';
import { addVesselTanks } from './vesselTankMeshes';
import { hirondelleTanks } from './launchTanks';
import { mirror, paint as p, shipBuilder, sideName, sides, type Point, type Station } from './shipBuilder';

// HIRONDELLE DE LA MANCHE. Dimensions and deck arrangement from the two
// views in the BBTM sheet. Cross sections and heights are visual estimates.
export const levels = [{ key: 'main', label: 'Pont principal', y: 1.94, cut: 6.5 }];
const orange = 0xe54c18;
const waist = 0x82919c;
const sections: Station[] = [
  [0.86, 1.67, 0.19, 1.87], [1.32, 1.77, 0.11, 1.88], [3.4, 1.82, 0, 1.9],
  [5.26, 1.82, 0, 1.93], [6.8, 1.81, 0.03, 1.97], [8, 1.73, 0.09, 2.03],
  [9.18, 1.51, 0.22, 2.11], [10.26, 1.19, 0.54, 2.21], [11.11, 0.8, 1.21, 2.31],
  [11.58, 0.55, 1.91, 2.35], [11.71, 0.45, 2.06, 2.36],
];
type Builder = ReturnType<typeof shipBuilder>;

function hullAndCollar({ select, strip, bar, box, plate, lettering }: Builder) {
  for (const s of sides) {
    // The two chines run up to the narrow stem below the broad pushing face.
    const line = (height: number, width: number): Point[] => sections.map(([x, w, k, h]) =>
      [x, k + height * (h - k), w * s * width]);
    const keel = line(0, 0), bottom = line(0.27, 0.77), chine = line(0.55, 0.93), edge = line(1, 1);
    select('hull', 'Coque');
    strip(0x46525b, keel, bottom);
    strip(0x616d77, bottom, chine);
    strip(waist, chine, edge);
    for (const i of [0, sections.length - 1]) {
      const curve = [keel[i], bottom[i], chine[i], edge[i]];
      strip(waist, curve, curve.map(([x, y]) => [x, y, 0]));
    }
    select('main', 'Pont principal');
    strip(p.silver, edge, line(1, 0));
    select('hull', 'Défense périphérique ' + sideName(s));
    const collar: Point[] = edge.map(([x, y, z]) => [x, y - 0.05, z]);
    for (let i = 1; i < collar.length; i++) {
      const start = collar[i - 1], end = collar[i];
      bar(p.rubber, start, end, 0.23);
      const delta = end.map((v, j) => v - start[j]);
      bar(p.steel, start, [start[0] + delta[0] * 0.045, start[1] + delta[1] * 0.045, start[2] + delta[2] * 0.045], 0.236);
      bar(0x64737e, chine[i - 1], chine[i], 0.027);
    }
    bar(p.rubber, [0.64, 1.82, s * 1.64], collar[0], 0.227);
    lettering('HIRONDELLE DE LA MANCHE', [9.29, 1.62, s * 1.46], 2.05, 0.16, s > 0 ? 0.26 : Math.PI - 0.26);
  }
  select('hull', 'Face de poussage');
  box(p.rubber, [11.73, 2.08, 0], [0.44, 0.45, 1.07]);
  box(p.dark, [11.963, 2.13, 0], [0.034, 0.34, 0.94]);
  select('main', 'Plateforme arrière', 'Accès');
  plate(p.steel, mirror([[0, 1.22], [0.23, 1.5], [0.95, 1.59]]), 0.94, 0.12);
  for (const side of sides) {
    bar(p.steel, [0.16, 1.04, side * 1.34], [0.88, 1.83, side * 1.48], 0.04);
    box(p.steel, [1.04, 1.39, side * 1.34], [0.44, 0.11, 0.36]);
  }
}

function cabin({ select, plate, box, wall, strip, bar, windows }: Builder) {
  const windowSill = 2.79;
  select('main', 'Rouf et timonerie');
  const foot = mirror([[3.46, 1.23], [7.28, 1.23], [8.14, 0.96]]);
  plate(p.white, foot, 1.89, windowSill - 1.89);
  const corners = mirror([[3.46, 1.23], [7.2, 1.23], [7.89, 0.965]]);
  const roof = mirror([[3.52, 1.2], [6.91, 1.2], [7.18, 0.97]]);
  const head = 3.94;
  for (let i = 0; i < corners.length; i++) {
    const j = (i + 1) % corners.length;
    const a: Point = [corners[i][0], windowSill, corners[i][1]];
    const b: Point = [corners[j][0], windowSill, corners[j][1]];
    const c: Point = [roof[i][0], head, roof[i][1]];
    const d: Point = [roof[j][0], head, roof[j][1]];
    strip(p.glass, [a, b], [c, d]);
    bar(p.dark, a, b, 0.066);
    bar(p.dark, c, d, 0.052);
    bar(p.dark, a, c, 0.06);
    if (i === 2) bar(p.dark, [a[0], a[1], 0], [c[0], c[1], 0], 0.05);
  }
  for (const s of sides) {
    select('main', 'Baies latérales ' + sideName(s));
    for (const x of [3.57, 4.77, 5.86]) {
      bar(p.ivory, [x, windowSill, 1.239 * s], [x, head, 1.2 * s], 0.097, 0.135);
    }
    wall(p.ivory, [3.46, 1.23 * s], [3.95, 1.23 * s], windowSill, 1.15);
    windows([3.97, 1.24 * s], [5.77, 1.24 * s], windowSill + 0.05, 1.04, 2);
    bar(p.steel, [3.79, 2.54, s * 1.32], [7.25, 2.65, s * 1.32], 0.023);
    for (const x of [3.79, 5.48, 7.25]) bar(p.steel, [x, 2.54 + (x - 3.79) * 0.032, s * 1.22],
      [x, 2.54 + (x - 3.79) * 0.032, s * 1.32], 0.024);
  }
  select('main', 'Porte arrière', 'Accès');
  box(p.ivory, [3.45, 1.9, 0], [0.08, 2.05, 2.45]);
  box(p.steel, [3.385, 1.97, 0], [0.06, 1.96, 0.92]);
  box(p.glass, [3.34, 2.94, 0], [0.031, 0.8, 0.69]);
  bar(p.dark, [3.31, 2.8, 0.14], [3.31, 2.8, 0.35], 0.024);
  select('main', 'Casquette orange de timonerie');
  const visor = mirror([[3.11, 1.42], [6.91, 1.42], [7.41, 1.13]]);
  plate(orange, visor, 3.94, 0.15);
  const crown = mirror([[3.69, 0.77], [6.44, 0.77], [6.93, 0.57]]);
  strip(orange, [...visor, visor[0]].map(([x, z]) => [x, 4.09, z]), [...crown, crown[0]].map(([x, z]) => [x, 4.26, z]));
  plate(orange, crown, 4.24, 0.02);
  for (const s of sides) {
    strip(p.glass, [[7.35, 4.117, s * 0.12], [7.35, 4.117, s * 0.94]],
      [[7.03, 4.23, s * 0.1], [7.03, 4.23, s * 0.54]]);
  }
}

function fittings({ select, cylinder, bar, box, hatch }: Builder) {
  for (const s of sides) {
    select('main', 'Garde-corps ' + sideName(s));
    const rail: Point[] = [[1.09, 1.89, 1.44 * s], [2.4, 1.9, 1.48 * s], [3.51, 1.91, 1.49 * s],
      [5.12, 1.93, 1.49 * s], [6.77, 1.97, 1.49 * s], [7.94, 2.02, 1.41 * s],
      [9.34, 2.11, 1.14 * s], [10.93, 2.31, 0.64 * s]];
    rail.forEach(([x, y, z], i) => {
      const raised = i >= 5;
      const top = y + (i === 7 ? 0.13 : raised ? 1.04 : 0.77);
      bar(p.steel, [x, y, z], [x, top, z], 0.026);
      if (i === 0 || i === 5) return;
      const [ax, ay, az] = rail[i - 1];
      for (const t of [0.48, 1]) bar(p.steel, [ax, ay + t * (raised ? 1.04 : 0.77), az], [x, y + t * (top - y), z], 0.022);
    });
    bar(p.steel, [1.09, 2.66, s * 1.44], [1.09, 2.66, s * 0.43], 0.025);
    bar(p.steel, [1.09, 1.88, s * 0.43], [1.09, 2.66, s * 0.43], 0.025);
  }
  select('main', 'Plage avant');
  hatch([9.16, 2.15, 0], 0.76, 0.81);
  box(p.steel, [11.16, 2.32, 0], [0.39, 0.08, 0.46]);
  bar(p.steel, [11.16, 2.53, -0.17], [11.16, 2.53, 0.17], 0.128);
  select('main', 'Mât, radar et projecteurs', 'Passerelle');
  cylinder(p.steel, [5.31, 4.26, 0], 0.071, 1.62, 0.036);
  bar(p.ivory, [5.31, 4.79, -0.94], [5.31, 4.79, 0.94], 0.048);
  box(p.white, [5.31, 4.8, 0], [0.24, 0.15, 1.76]);
  for (const s of sides) {
    cylinder(p.dark, [4.32, 4.26, 0.63 * s], 0.014, 1.9);
    bar(p.ivory, [6.32, 4.35, 0.35 * s], [6.54, 4.35, 0.35 * s], 0.113);
    bar(p.glass, [6.54, 4.35, 0.35 * s], [6.55, 4.35, 0.35 * s], 0.086);
  }
}

export function buildShip(): Group {
  const b = shipBuilder();
  hullAndCollar(b);
  cabin(b);
  fittings(b);
  addVesselTanks(b.ship, hirondelleTanks);
  return b.ship;
}
