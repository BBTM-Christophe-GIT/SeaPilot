import type { Group } from 'three';
import { krokdurTanks } from './krokdurTanks';
import { mirror, paint as p, shipBuilder, sideName, sides, type Point, type Station } from './shipBuilder';
import { addVesselTanks } from './vesselTankMeshes';

// KDR, 01/07/2023, profile and deck plan. Datum at the aft end, x forward.
// The curved sheer and crane are schematic. No safety symbols are transcribed.
const deck = 3.1;
export const levels = [{ key: 'main', label: 'Pont principal', y: deck, cut: 7.8 }];
const stations: Station[] = [
  [0.07, 2.03, 2.09, 3.23], [0.22, 2.16, 2.02, 3.19], [1.32, 2.26, 1.74, 3.14],
  [1.63, 2.29, 1.46, 3.13], [1.77, 2.31, 0.14, 3.12], [3.45, 2.46, 0.05, deck],
  [5.51, 2.54, 0.1, deck], [7.28, 2.53, 0.16, deck], [8.98, 2.46, 0.22, 3.16],
  [10.26, 2.29, 0.29, 3.24], [11.53, 2.04, 0.36, 3.35], [12.4, 1.76, 0.54, 3.47],
  [13.15, 1.39, 0.94, 3.56], [13.82, 0.98, 1.8, 3.66], [14.57, 0.38, 3.03, 3.78],
  [14.9, 0.12, 3.59, 3.86],
];
type Builder = ReturnType<typeof shipBuilder>;
const orange = 0xe94c16;
const blue = 0x16416d;

function structure({ hull, select, bar, box, strip, lettering, ring }: Builder) {
  hull(stations, 1.8, 0x596573, 0x909a9d);
  for (const s of sides) {
    select('main', 'Plat-bord ' + sideName(s));
    const edge: Point[] = stations.map(([x, w, , h]) => [x, h, s * w]);
    const rail: Point[] = edge.map(([x, h, z]) => [x, h + 0.15, z]);
    strip(p.steel, edge, rail);
    for (let i = 1; i < edge.length; i++) {
      bar(p.rubber, edge[i - 1], edge[i], 0.059);
      const [x, y, z] = rail[i];
      if (i > 1 && i < 15) {
        const [ax, ay, az] = rail[i - 1];
        for (const height of [0.38, 0.82]) {
          bar(p.silver, [ax, ay + height, az * 0.97], [x, y + height, z * 0.97], 0.022);
        }
        bar(p.silver, [x, y - 0.13, z * 0.97], [x, y + 0.82, z * 0.97], 0.025);
      }
    }
    bar(p.silver, [0.22, 3.19, 2.095 * s], [0.22, 4.16, 2.095 * s], 0.026);
    bar(p.silver, [0.22, 4.16, 2.095 * s], [0.22, 4.16, 0], 0.024);
    select('hull', 'Tunnel avant ' + sideName(s), 'Propulsion');
    ring(p.dark, [12.05, 0.96, 1.64 * s], 0.16, 0.043, s * 0.31);
    lettering('KROKDUR', [12.17, 2.92, 1.91 * s], 1.65, 0.28, s > 0 ? 0.39 : Math.PI - 0.39);
  }
  select('hull', 'Davier avant', 'Amarrage');
  bar(p.dark, [14.44, 3.8, 0], [14.88, 4.08, 0], 0.084);
  bar(p.steel, [14.87, 4.08, -0.22], [14.87, 4.08, 0.22], 0.13);
  select('hull', 'Arbre, hélice et gouvernail', 'Propulsion');
  bar(p.dark, [0.58, 0.07, 0], [2.26, 0.07, 0], 0.07, 0.15);
  bar(p.steel, [1.09, 0.99, 0], [1.91, 0.99, 0], 0.09);
  for (let i = 0; i < 3; i++) {
    const a = i * 2 * Math.PI / 3;
    const blade = box(p.gold, [1.27, 0.77 + 0.23 * Math.cos(a), 0.23 * Math.sin(a)], [0.084, 0.44, 0.15]);
    blade.rotation.set(a, 0.48, 0);
  }
  box(p.dark, [0.43, 0.21, 0], [0.63, 1.53, 0.12]);
  bar(p.steel, [0.62, 0.08, 0], [0.62, 2.25, 0], 0.066);
}

function house({ select, box, windows, plate, strip, bar, cylinder }: Builder) {
  select('main', 'Rouf arrière');
  box(p.white, [2.4, deck, 0], [1.63, 0.73, 2.8]);
  for (const s of sides) {
    for (const x of [2.04, 2.84]) {
      box(p.dark, [x, 3.28, s * 1.41], [0.62, 0.39, 0.04]);
      box(p.glass, [x, 3.33, s * 1.437], [0.51, 0.29, 0.02]);
    }
  }
  select('main', 'Timonerie');
  box(p.white, [4.9, deck, 0], [3.46, 1.16, 2.87]);
  box(p.white, [4.53, 4.26, 0], [2.31, 0.87, 2.87]);
  for (const s of sides) {
    bar(p.white, [3.15, 3.8, s * 1.39], [3.91, 5.12, s * 1.39], 0.075);
    box(p.dark, [4.2, 4.21, s * 1.45], [0.4, 0.8, 0.04]);
    box(p.glass, [4.2, 4.27, s * 1.48], [0.3, 0.67, 0.022]);
    windows([5.68, 1.435 * s], [6.63, 1.435 * s], 4.26, 0.86, 2);
    strip(p.ivory, [[6.63, 4.26, 1.435 * s], [6.63, 5.12, 1.435 * s]],
      [[6.64, 4.26, 1.435 * s], [6.91, 5.12, 1.435 * s]]);
    select('main', 'Porte ' + sideName(s), 'Accès');
    box(p.steel, [5.19, 3.22, 1.455 * s], [0.67, 1.86, 0.048]);
    box(p.ivory, [5.19, 3.27, 1.483 * s], [0.58, 1.76, 0.02]);
    box(p.glass, [5.19, 4.31, 1.501 * s], [0.44, 0.64, 0.018]);
    bar(p.dark, [5.29, 4.11, 1.535 * s], [5.44, 4.11, 1.535 * s], 0.019);
    select('main', 'Timonerie');
  }
  windows([6.63, -1.435], [6.63, 1.435], 4.26, 0.86, 3, 0.28);
  const visor = mirror([[3.7, 1.59], [6.77, 1.59], [7.12, 1.33]]);
  plate(orange, visor, 5.09, 0.15);
  box(orange, [4.23, 5.24, 0], [0.64, 0.22, 1.73]);
  select('main', 'Mât de timonerie', 'Passerelle');
  for (const s of sides) {
    bar(p.ivory, [5.39, 5.24, s * 0.58], [5.89, 6.84, 0], 0.04);
    bar(p.steel, [6.39, 5.24, 0.49 * s], [5.89, 6.84, 0], 0.031);
    cylinder(p.dark, [5.98, 6.19, s * 0.62], 0.014, 1.31);
  }
  bar(p.ivory, [5.85, 5.24, 0], [5.78, 7.37, 0], 0.051);
  bar(p.steel, [5.98, 6.19, -0.66], [5.98, 6.19, 0.66], 0.035);
  box(p.white, [6.09, 6.37, 0], [0.42, 0.17, 1.03]);
}

function foredeck({ select, plate, box, bar, cylinder, bollards }: Builder) {
  select('main', 'Panneau de cale', 'Accès');
  plate(p.steel, mirror([[7.27, 1.05], [7.52, 1.26], [9.78, 1.26], [10.06, 1.04]]), 3.11, 0.24);
  for (const x of [8.04, 9.28]) {
    box(0xb5aa94, [x, 3.35, 0], [1.2, 0.054, 2.23]);
    for (let i = -5; i <= 5; i++) box(p.steel, [x, 3.403, i * 0.19], [1.2, 0.012, 0.014]);
  }
  select('main', 'Bittes d’amarrage', 'Amarrage');
  for (const s of sides) {
    bollards([0.98, 3.2, s * 1.89], 0.33, 0.32);
    bollards([12.82, 3.55, s * 1.24], 0.33, 0.32);
  }
  select('main', 'Cabestan arrière', 'Amarrage');
  cylinder(p.dark, [1.2, 3.15, 0], 0.31, 0.39, 0.22);
  cylinder(p.steel, [1.2, 3.54, 0], 0.32, 0.07);
  select('main', 'Grue hydraulique avant', 'Levage');
  cylinder(p.dark, [12.25, 3.4, 0], 0.42, 0.24);
  cylinder(blue, [12.25, 3.64, 0], 0.31, 0.39);
  const joints: Point[] = [[12.25, 4, 0], [12.48, 5.27, 0], [11.07, 4.12, 0], [12.64, 4.28, 0]];
  for (let i = 1; i < joints.length; i++) bar(blue, joints[i - 1], joints[i], 0.14, 0.24);
  for (const [x, y] of joints.slice(1, 3)) {
    bar(blue, [x, y, -0.22], [x, y, 0.22], 0.16);
    bar(p.gold, [x, y, -0.23], [x, y, 0.23], 0.064);
  }
  bar(p.silver, [11.43, 4.13, 0.18], [12.27, 5.01, 0.18], 0.043);
  bar(blue, [11.43, 4.13, 0.18], [11.96, 4.68, 0.18], 0.085);
}

export function buildShip(): Group {
  const b = shipBuilder();
  structure(b);
  house(b);
  foredeck(b);
  addVesselTanks(b.ship, krokdurTanks);
  return b.ship;
}
