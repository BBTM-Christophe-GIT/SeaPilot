import type { Group } from 'three';
import { krokdurTanks } from './krokdurTanks';
import { mirror, paint as p, shipBuilder, sideName, sides, type Point, type Station } from './shipBuilder';
import { addVesselTanks } from './vesselTankMeshes';

// KDR, 01/07/2023, profile and deck plan. Datum at the aft end, x forward.
// Silhouette, working deck and extended GUERRA crane from BBTM’s 2026 photos.
// The equipment is indicative. No safety inventory is inferred from photographs.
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
const blue = 0x1e4a82;

function structure({ hull, select, bar, box, strip, lettering, ring }: Builder) {
  hull(stations, 1.8, 0x909a9d);
  for (const s of sides) {
    select('main', 'Plat-bord ' + sideName(s));
    const edge: Point[] = stations.map(([x, w, , h]) => [x, h, s * w]);
    const rail: Point[] = edge.map(([x, h, z]) => [x, h + 0.15, z]);
    strip(p.topside, edge, rail);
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
    // Câbles souples le long des filières.
    for (const [first, last] of [[1, 4], [4, 6], [6, 8], [8, 10]]) {
      const [x0, y0, z0] = rail[first], [x1, y1, z1] = rail[last];
      const points: Point[] = [];
      for (let i = 0; i <= 5; i++) {
        const f = i / 5;
        points.push([x0 + f * (x1 - x0), y0 + f * (y1 - y0) + .75 - 1.24 * f * (1 - f), (z0 + f * (z1 - z0)) * .982]);
        if (i) bar(p.rubber, points[i - 1], points[i], .018);
      }
    }
    select('hull', 'Tunnel avant ' + sideName(s), 'Propulsion');
    ring(p.dark, [12.05, 0.96, 1.64 * s], 0.16, 0.043, s * 0.31);
    lettering('KROKDUR', [12.17, 2.92, 1.91 * s], 1.65, 0.28, s > 0 ? 0.39 : Math.PI - 0.39);
  }
  select('hull', 'Écubier et ancre tribord', 'Amarrage');
  strip(p.rubber, [[12.78, 1.8, 1.47], [13.49, 1.8, 1.18]],
    [[13.12, 3.25, 1.42], [13.98, 3.37, .82]]);
  bar(p.gold, [13.67, 2.98, 1.13], [13.14, 2.21, 1.46], .062);
  bar(p.gold, [12.94, 2.44, 1.57], [13.38, 2.05, 1.34], .073);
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

function house({ select, box, windows, plate, strip, bar, cylinder, ring }: Builder) {
  select('main', 'Rouf arrière');
  box(p.white, [2.4, deck, 0], [1.63, 0.73, 2.8]);
  for (const s of sides) {
    for (const x of [2.04, 2.84]) {
      box(p.dark, [x, 3.28, s * 1.41], [0.62, 0.39, 0.04]);
      box(p.glass, [x, 3.33, s * 1.437], [0.51, 0.29, 0.02]);
    }
  }
  box(p.steel, [2.4, 3.83, 0], [1.73, .055, 2.96]);
  for (const side of sides) {
    const z = .75 * side;
    bar(p.white, [1.93, 4.12, z], [2.92, 4.12, z], .255);
    for (const x of [2.15, 2.71]) bar(p.steel, [x, 4.12, z], [x + .046, 4.12, z], .266);
    bar(p.silver, [1.85, 3.87, z], [1.85, 4.55, z], .023);
  }
  bar(p.silver, [1.85, 4.55, -.75], [1.85, 4.55, .75], .025);
  select('main', 'Timonerie');
  box(p.white, [4.9, deck, 0], [3.46, 1.16, 2.87]);
  box(p.white, [4.53, 4.26, 0], [2.31, 0.87, 2.87]);
  for (const s of sides) {
    bar(p.white, [3.15, 3.8, s * 1.39], [3.91, 5.12, s * 1.39], 0.075);
    ring(orange, [4.24, 3.8, 1.55 * s], .34, .075);
    for (const a of [-1, 1]) {
      box(p.white, [4.24 + a * .34, 3.75, 1.552 * s], [.157, .1, .16]);
      box(p.white, [4.24, 3.75 + a * .34, 1.552 * s], [.10, .157, .16]);
    }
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
  for (const s of sides) {
    const z = s * .94;
    box(orange, [4.17, 5.24, z], [.66, .35, .49]);
    box(p.rubber, [4.17, 5.35, z + s * .25], [.51, .11, .016]);
    box(p.dark, [6.23, 5.24, 1.48 * s], [.5, .15, .16]);
    box(s > 0 ? 0x299e6a : p.red, [6.33, 5.26, 1.57 * s], [.17, .11, .05]);
    bar(p.white, [6.67, 4.29, .41 * s], [7.03, 3.93, .41 * s], .19, .61);
    box(p.steel, [6.86, 4.13, .41 * s], [.27, .046, .54]).rotation.z = -.36;
  }
  bar(p.dark, [4.21, 5.59, -.92], [4.29, 5.89, -.92], .092);
  box(orange, [5.06, 5.24, 0], [.65, .11, .66]);
  select('main', 'Mât de timonerie', 'Passerelle');
  for (const s of sides) {
    bar(p.ivory, [5.39, 5.24, s * 0.58], [5.89, 6.84, 0], 0.04);
    bar(p.steel, [6.39, 5.24, 0.49 * s], [5.89, 6.84, 0], 0.031);
    cylinder(p.dark, [5.98, 6.19, s * 0.62], 0.014, 1.31);
  }
  bar(p.ivory, [5.85, 5.24, 0], [5.78, 7.37, 0], 0.051);
  bar(p.steel, [5.98, 6.19, -0.66], [5.98, 6.19, 0.66], 0.035);
  box(p.white, [6.09, 6.37, 0], [0.42, 0.17, 1.03]);
  bar(p.white, [5.84, 6.82, 0], [6.34, 6.82, 0], .032);
  cylinder(p.white, [6.22, 6.85, 0], .2, .085);
  for (const y of [6.05, 6.51, 7.08]) cylinder(p.rubber, [5.85, y, 0], .066, .116);
  bar(p.steel, [5.78, 7.32, 0], [5.68, 7.75, 0], .013);
}

function foredeck({ select, plate, box, bar, cylinder, bollards, ring, strip }: Builder) {
  select('main', 'Pont de travail en bois');
  // Le platelage suit la tonture. Les deux passes sur les côtés restent libres.
  const stations = [[6.66, 3.124], [7.28, 3.124], [8.98, 3.184], [10.26, 3.264], [11.53, 3.374]];
  for (let plank = -11; plank < 11; plank++) {
    const edge = (z: number): Point[] => stations.map(([x, y]) => [x, y, z]);
    strip(plank % 2 ? 0x7d604e : 0x765844, edge(plank * .162), edge(plank * .162 + .16));
  }
  for (const [x, y] of stations.slice(1)) {
    for (const s of sides) ring(p.red, [x, y, s * 1.94], .087, .016).rotation.x = Math.PI / 2;
  }
  select('main', 'Panneau de cale', 'Accès');
  plate(p.steel, mirror([[7.27, 1.05], [7.52, 1.26], [9.78, 1.26], [10.06, 1.04]]), 3.11, .16);
  for (const x of [8.04, 9.28]) {
    box(0x684d3e, [x, 3.27, 0], [1.2, .035, 2.23]);
    for (let i = -5; i <= 5; i++) box(0x47372e, [x, 3.305, i * .19], [1.2, .006, .014]);
    for (const s of sides) box(p.ivory, [x, 3.3, s * 1.12], [1.2, .015, .034]);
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
  // Grue articulée en position de travail, dirigée vers la cale.
  const joints: Point[] = [[12.25, 4, 0], [12.4, 5.2, 0], [10.84, 6.34, 0], [9.68, 6.46, 0], [8.56, 6.55, 0]];
  for (let i = 1; i < joints.length; i++) bar(blue, joints[i - 1], joints[i], i < 3 ? .147 : .103, i < 3 ? .285 : .196);
  for (const [x, y] of joints.slice(1, 4)) {
    bar(blue, [x, y, -.2], [x, y, .2], .16);
    bar(p.gold, [x, y, -.21], [x, y, .21], .066);
  }
  for (const s of sides) {
    bar(p.silver, [12.16, 4.65, s * .176], [11.25, 5.95, s * .176], .038);
    bar(blue, [12.16, 4.65, s * .176], [11.61, 5.43, s * .176], .077);
    bar(p.dark, [12.04, 4.04, s * .12], [12.18, 5.27, s * .18], .022);
    bar(p.dark, [12.18, 5.27, s * .18], [11.18, 6.08, s * .18], .022);
    bar(p.gold, [11.18, 6.08, s * .18], [10.95, 6.58, s * .12], .02);
    bar(p.gold, [10.95, 6.58, s * .12], [10.33, 6.5, s * .1], .02);
  }
  bar(p.dark, [10.15, 6.19, -.19], [10.15, 6.19, .19], .17);
  bar(p.rubber, [10.15, 6.07, 0], [8.56, 6.46, 0], .014);
  bar(p.rubber, [8.56, 6.46, 0], [8.56, 5.96, 0], .012);
  cylinder(p.dark, [8.56, 5.82, 0], .072, .14);
  ring(p.gold, [8.56, 5.75, 0], .08, .023);
}

export function buildShip(): Group {
  const b = shipBuilder();
  structure(b);
  house(b);
  foredeck(b);
  addVesselTanks(b.ship, krokdurTanks);
  return b.ship;
}
