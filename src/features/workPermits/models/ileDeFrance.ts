import type * as THREE from 'three';
import { mirror, paint as p, shipBuilder, sideName, sides, type PlanPoint, type Point, type Station } from './shipBuilder';

// Socarenam, plan d'ensemble 105 A. The 22 × 7.48 m outline and longitudinal
// arrangement come from the supplied views. The keel is the vertical datum.
// Local heights and machinery shapes are approximate. No safety inventory
// is inferred from this general arrangement.
export const levels = [
  { key: 'top', label: 'Toit de la timonerie', y: 4, cut: 8.2 },
  { key: 'main', label: 'Pont principal et timonerie', y: 2, cut: 3.78 },
  { key: 'below', label: 'Sous le pont principal', y: 0.34, cut: 1.87 },
];

const blue = 0x17497a;
const deck = 0x995f52;
const stations: Station[] = [
  [0.125, 1.1, 0.94, 2], [0.2, 1.86, 0.77, 2], [0.35, 2.45, 0.67, 2],
  [0.58, 2.94, 0.56, 2], [0.97, 3.31, 0.45, 2], [1.5, 3.54, 0.32, 2],
  [2.26, 3.68, 0.19, 2], [3.18, 3.71, 0.08, 2], [5.1, 3.71, 0.03, 2],
  [7.2, 3.71, 0, 2], [9.18, 3.71, 0, 2], [11.53, 3.71, 0, 2], [13.54, 3.71, 0, 2],
  [15.16, 3.67, 0, 2], [16.98, 3.49, 0, 2], [18.47, 3.14, 0, 2], [19.49, 2.76, 0, 2],
  [20.4, 2.26, 0.07, 2], [21.08, 1.71, 0.28, 2], [21.53, 1.11, 0.58, 2],
  [21.79, 0.48, 0.98, 2], [21.86, 0.05, 1.25, 2],
];

type Builder = ReturnType<typeof shipBuilder>;

function structure({ hull, select, strip, bar, plate, box, cylinder, lettering }: Builder) {
  hull(stations, 1.04, blue, deck);
  for (const s of sides) {
    select('main', 'Pavois ' + sideName(s));
    const base: Point[] = stations.map(([x, w]) => [x, 2, s * w]);
    const cap: Point[] = stations.map(([x, w]) => [
      x + Math.max(0, 2 - x) * 0.23 - Math.max(0, x - 19) * 0.19,
      x > 16.9 ? 2.78 : 2.89, s * w * 0.97,
    ]);
    strip(blue, base, cap);
    for (let i = 1; i < cap.length; i++) {
      bar(blue, cap[i - 1], cap[i], 0.046);
      if (i > 3 && i < 17) bar(blue, base[i], cap[i], 0.047);
    }
    for (let i = 0; i < 14; i++) {
      const x = 2.8 + i * 0.94;
      bar(blue, [x, 1.4, 3.59 * s], [x + 0.27, 1.95, 3.68 * s], 0.052);
    }
    lettering('L’ÎLE DE FRANCE', [17.83, 2.41, 3.29 * s], 2.22, 0.26, s < 0 ? Math.PI - 0.25 : 0.25);
    // Recesses visible on the forward bulwark in the Brigade fluviale view.
    select('main', 'Écubiers avant ' + sideName(s), 'Amarrage');
    for (const i of [17, 18, 19]) {
      const centre = (k: number) => (base[i][k] + base[i + 1][k] + cap[i][k] + cap[i + 1][k]) / 4;
      const angle = Math.atan2(Math.abs(base[i][2] - base[i + 1][2]), base[i + 1][0] - base[i][0]);
      const at = (out: number): Point => [centre(0) + Math.sin(angle) * out, centre(1) + 0.04, centre(2) + s * Math.cos(angle) * out];
      bar(blue, at(-0.04), at(0.055), 0.122);
      bar(p.rubber, at(0.055), at(0.059), 0.085);
    }
    // Plan 105 A, end elevations. The rubber belt follows both quarters,
    // flaring down the centre of the stem rather than forming a round tube.
    for (const bow of [false, true]) {
      select('hull', (bow ? 'Défense d’étrave ' : 'Défense arrière ') + sideName(s));
      const arc = bow ? stations.slice(17) : stations.slice(0, 7);
      const face = (upper: boolean, outer: boolean): Point[] => arc.map(([x, w]) => {
        const depth = bow ? 0.44 + Math.max(0, 1.2 - w) * 0.85 : 0.36 + Math.max(0, 2.4 - w) * 0.21;
        const end = bow ? Math.max(0, x - 19.49) / 2.37 : Math.max(0, 2.26 - x) / 2.135;
        return [x + (outer ? end * (bow ? 0.14 : -0.125) : 0), upper ? 2.1 : 2.1 - depth,
          s * (w * (upper ? 1 : 0.983) + (outer ? 0.115 * (1 - end) : -0.02))];
      });
      const upper = face(true, true), lower = face(false, true);
      strip(p.rubber, upper, lower);
      strip(p.rubber, upper, face(true, false));
      strip(p.rubber, lower, face(false, false));
    }
  }
  select('main', 'Pavois arrière');
  strip(blue, [[0.125, 2, -1.1], [0.125, 2, 1.1]], [[0.557, 2.89, -1.067], [0.557, 2.89, 1.067]]);
  select('hull', 'Défense de tableau');
  box(p.rubber, [0.07, 1.46, 0], [0.14, 0.64, 2.2]);
  select('hull', 'Patin de poussage avant');
  box(p.rubber, [21.91, 0.68, 0], [0.18, 1.42, 0.33]);
  select('hull', 'Dérive arrière');
  const skeg: Point[] = [[0.36, 0.82, 0], [1.24, -1.08, 0], [4.5, -1.08, 0], [5.18, 0.11, 0]];
  strip(p.base, skeg, skeg.map(([x, , z]): Point => [x, 1, z]));
  bar(p.base, skeg[1], skeg[2], 0.068);
  select('hull', 'Protection des propulseurs');
  plate(p.base, mirror([[13.75, 1.96], [14.37, 2.31], [16.19, 2.31], [16.55, 1.94]]), -1.18, 0.13);
  for (const s of sides) {
    for (const dir of sides) {
      bar(p.base, [15.18 + 1.31 * dir, -1.08, s * 1.92], [15.18 + 2.76 * dir, 0.23, s * 2.54], 0.087);
    }
    const z = 1.23 * s;
    select('hull', 'Propulseur Voith ' + sideName(s), 'Propulsion');
    cylinder(p.dark, [15.18, -0.07, z], 1.02, 0.17);
    cylinder(p.steel, [15.18, -0.14, z], 0.91, 0.08);
    for (let i = 0; i < 5; i++) {
      const angle = 2 * Math.PI * i / 5;
      box(p.steel, [15.18 + 0.71 * Math.cos(angle), -0.98, z + 0.71 * Math.sin(angle)],
        [0.35, 0.85, 0.063], -angle + 1.34);
    }
  }
}

function belowDeck({ select, plate, box, wall, bar, cylinder, engine }: Builder) {
  select('below', 'Peak arrière');
  plate(p.floor, mirror([[0.55, 1.95], [1.04, 2.61], [2.08, 3.1]]), 0.87, 0.07);
  wall(p.ivory, [2.08, -3.1], [2.08, 3.1], 0.88, 1.11);
  select('below', 'Salle des pompes');
  plate(p.floor, mirror([[2.1, 2.82], [3.24, 3.02], [6.04, 3.02]]), 0.34, 0.08);
  wall(p.ivory, [6.04, -3.09], [6.04, 3.09], 0.35, 1.61);
  for (const s of sides) {
    wall(p.ivory, [3.09, 2.71 * s], [5.96, 3.11 * s], 0.47, 1.48);
    wall(p.ivory, [3.09, 2.71 * s], [3.09, 0.31 * s], 0.47, 1.48);
    bar(p.steel, [4.72, 0.77, 0.95 * s], [5.66, 0.77, 0.95 * s], 0.285);
    cylinder(p.engine, [4.52, 0.43, 0.95 * s], 0.32, 0.82);
    bar(p.silver, [4.52, 1.19, 0.95 * s], [4.52, 1.19, 2.13 * s], 0.082);
  }
  select('below', 'Salle des machines');
  plate(p.floor, mirror([[6.08, 3.055], [15.01, 3.055], [17.02, 2.85]]), 0.27, 0.07);
  for (const s of sides) {
    const z = 1.23 * s;
    select('below', 'Soute à gazole ' + sideName(s), 'Réservoirs');
    box(p.steel, [8.78, 0.36, 2.47 * s], [5.49, 1.31, 1.09]);
    box(0x577585, [8.78, 1.67, 2.47 * s], [5.48, 0.051, 1.08]);
    cylinder(p.silver, [9.41, 1.72, 2.47 * s], 0.142, 0.04);
    select('below', 'Moteur ' + sideName(s), 'Propulsion');
    engine([9.49, 0.34, z], 2.8);
    bar(p.steel, [10.82, 0.89, z], [14.39, 0.89, z], 0.115);
    box(p.dark, [11.41, 0.35, z], [0.79, 0.81, 0.91]);
    select('below', 'Transmission Voith ' + sideName(s), 'Propulsion');
    cylinder(p.dark, [15.18, 0.34, z], 1.02, 0.24);
    cylinder(p.steel, [15.18, 0.58, z], 0.89, 0.57, 0.74);
    cylinder(p.engine, [15.18, 1.15, z], 0.74, 0.21);
    cylinder(p.silver, [15.18, 1.36, z], 0.34, 0.086);
    for (let i = 0; i < 10; i++) {
      const a = i * Math.PI * 0.2;
      cylinder(p.dark, [15.18 + 0.62 * Math.cos(a), 1.36, z + 0.62 * Math.sin(a)], 0.043, 0.052);
    }
  }
  select('below', 'Caisse à eau et compartiment avant');
  plate(p.room, mirror([[17.03, 2.85], [18.47, 2.55], [19.56, 2.16]]), 0.35, 0.07);
  wall(p.ivory, [17.04, -2.95], [17.04, 2.95], 0.39, 1.59);
  wall(p.ivory, [19.55, -2.15], [19.55, 2.15], 0.43, 1.52);
  box(0x76a1b5, [18.27, 0.43, -1.19], [2.28, 1.19, 1.84]);
  select('below', 'Peak avant');
  plate(p.floor, mirror([[19.61, 2.05], [20.39, 1.77], [21.51, 0.65]]), 0.87, 0.05);
}

function workingDeck({ select, box, bar, cylinder, ring, hatch, bollards }: Builder) {
  select('main', 'Plage arrière');
  box(deck, [5.87, 2.01, 0], [6.53, 0.009, 6.43]);
  for (const x of [3.02, 6.15, 9.66]) box(0x75463b, [x, 2.021, 0], [0.038, 0.013, 6.68]);
  for (const s of sides) {
    select('main', 'Bittes d’amarrage ' + sideName(s), 'Amarrage');
    for (const x of [4.05, 11.45]) bollards([x, 2, s * 3.19], 0.44, 0.43);
    bollards([17.26, 2, s * 2.08], 0.4, 0.42);
  }
  select('main', 'Panneaux de pont', 'Accès');
  hatch([6.56, 2.02, 2.91], 0.75, 0.68);
  hatch([17.48, 2, 0], 0.87, 0.73);
  hatch([19.58, 2, -0.84], 0.71, 0.68);

  select('main', 'Grue et flèche articulée', 'Levage');
  cylinder(blue, [9.48, 2, 0], 0.64, 0.65);
  cylinder(p.ivory, [9.48, 2.65, 0], 0.52, 1.06, 0.32);
  bar(p.ivory, [9.48, 3.69, 0], [6.38, 4.65, 0], 0.227, 0.49);
  bar(p.ivory, [6.38, 4.65, 0], [2.35, 3.68, 0], 0.148, 0.34);
  bar(p.steel, [9.46, 3.24, 0], [7.26, 4.14, 0], 0.119);
  bar(p.white, [9.46, 3.24, 0], [8.11, 3.79, 0], 0.151);
  bar(p.steel, [6.17, 4.35, 0], [3.05, 3.65, 0], 0.067);
  for (const [x, y] of [[9.46, 3.7], [6.38, 4.65], [2.35, 3.68]]) {
    bar(p.ivory, [x, y, -0.26], [x, y, 0.26], 0.236);
    bar(blue, [x, y, -0.28], [x, y, 0.28], 0.092);
  }
  bar(p.dark, [2.35, 3.68, 0], [2.35, 3.19, 0], 0.019);
  ring(p.gold, [2.35, 3.13, 0], 0.095, 0.026);

  select('main', 'Guindeau et plage avant', 'Amarrage');
  box(blue, [19.13, 2, 0], [0.56, 0.37, 1.04]);
  bar(p.dark, [19.13, 2.52, -0.69], [19.13, 2.52, 0.69], 0.156);
  for (const s of sides) bar(p.silver, [19.13, 2.52, s * 0.31], [19.13, 2.52, s * 0.42], 0.283);
  select('main', 'Lance avant', 'Pont');
  cylinder(p.ivory, [17.9, 2, 0], 0.16, 1.26);
  bar(p.ivory, [17.75, 3.3, 0], [20.13, 3.3, 0], 0.077);
  bar(p.steel, [19.81, 3.3, 0], [20.18, 3.3, 0], 0.103);
}

const house = mirror([[10.43, 2.21], [15.79, 2.21], [16.7, 0.77]]);

function wheelhouse({ select, plate, wall, windows, box, cylinder, bar, strip }: Builder) {
  select('main', 'Timonerie');
  plate(0x768c98, house, 2.005, 0.063);
  house.forEach((v, i) => {
    const end = house[(i + 1) % house.length];
    wall(p.ivory, v, end, 2.07, 0.91);
    if (i === 0 || i === 4) {
      const s = Math.sign(v[1]);
      wall(p.ivory, [10.43, s * 2.21], [13.54, s * 2.21], 2.98, 0.94);
      windows([13.54, s * 2.21], [15.79, s * 2.21], 2.98, 0.79, 3);
      strip(p.ivory, [[15.79, 2.98, s * 2.21], [15.79, 3.77, s * 2.21]],
        [[15.8, 2.98, s * 2.21], [16.05, 3.77, s * 2.21]]);
    } else if (i === 5) {
      for (const s of sides) wall(p.ivory, [v[0], s * 0.79], [v[0], s * 2.21], 2.98, 0.94);
      windows([v[0], -0.79], [v[0], 0.79], 2.98, 0.94, 2);
    } else {
      windows(v, end, 2.98, 0.79, 2, 0.26);
    }
  });
  for (const s of sides) {
    select('main', 'Porte ' + sideName(s), 'Accès');
    box(0x995635, [12.97, 2.09, 2.269 * s], [0.75, 1.77, 0.045]);
    box(p.glass, [12.97, 3.06, 2.294 * s], [0.55, 0.67, 0.025]);
    for (let i = 0; i < 6; i++) box(p.steel, [11.58, 3.02 + i * 0.13, 2.27 * s], [0.58, 0.064, 0.048]);
    select('main', 'Pupitre ' + sideName(s), 'Passerelle');
    wall(p.dark, [15.68, 1.95 * s], [16.49, 0.68 * s], 2.05, 0.84, 0.37);
    box(blue, [16.01, 2.9, 1.33 * s], [0.094, 0.32, 0.66], s * 0.56);
    cylinder(p.steel, [15.12, 2.08, 1.09 * s], 0.092, 0.49);
    box(p.dark, [15.12, 2.57, 1.09 * s], [0.48, 0.089, 0.54]);
    box(p.dark, [14.91, 2.66, 1.09 * s], [0.085, 0.51, 0.54]);
  }
  select('main', 'Poste de conduite', 'Passerelle');
  box(p.dark, [16.49, 2.06, 0], [0.39, 0.87, 1.3]);
  for (const s of sides) {
    bar(p.steel, [16.38, 2.93, s * 0.31], [16.31, 3.14, s * 0.31], 0.031);
    cylinder(p.rubber, [16.31, 3.14, s * 0.31], 0.06, 0.065);
  }
  select('main', 'Office et sanitaires', 'Emménagements');
  for (const s of sides) {
    wall(p.ivory, [10.45, s * 0.57], [13.18, s * 0.57], 2.05, 1.76);
    wall(p.ivory, [11.19, s * 0.57], [11.19, s * 2.13], 2.05, 1.76);
    wall(p.ivory, [13.18, s * 1.28], [13.18, s * 2.13], 2.05, 1.76);
  }
  cylinder(p.white, [11.56, 2.08, 1.15], 0.229, 0.4);
  box(p.steel, [12.12, 2.08, -1.85], [1.82, 0.88, 0.52]);
  box(p.white, [12.12, 2.96, -1.85], [1.86, 0.057, 0.56]);
}

function roofDeck({ select, plate, cylinder, bar, hatch, box, strip }: Builder) {
  select('top', 'Toit de la timonerie');
  const roof: PlanPoint[] = mirror([[10.34, 2.34], [13.54, 2.34], [15.8, 2.08], [16.58, 0.72]]);
  plate(p.ivory, roof, 3.91, 0.09);
  roof.forEach((v, i) => {
    const next = roof[(i + 1) % roof.length];
    bar(p.steel, [v[0], 4.01, v[1]], [next[0], 4.01, next[1]], 0.032);
  });
  // The six forward lights on the end elevation have a second, sloped
  // row of lights above them. Their outer sill overhangs the windscreen.
  select('top', 'Vitrages inclinés du toit');
  const sill = mirror([[13.54, 2.34], [16.13, 2.34], [17.07, 0.81]]);
  const inner = mirror([[13.54, 2.34], [15.8, 2.08], [16.58, 0.72]]);
  const outerRow: Point[] = sill.map(([x, z]) => [x, 3.77, z]);
  const innerRow: Point[] = inner.map(([x, z]) => [x, 3.97, z]);
  strip(p.ivory, outerRow, innerRow);
  for (let i = 0; i < sill.length - 1; i++) {
    bar(p.ivory, outerRow[i], outerRow[i + 1], 0.044);
    const pane = (u: number, v: number): Point => {
      const axis = (k: number) => outerRow[k][0] * (1 - v) + innerRow[k][0] * v;
      const beam = (k: number) => outerRow[k][2] * (1 - v) + innerRow[k][2] * v;
      return [axis(i) * (1 - u) + axis(i + 1) * u, 3.783 + v * 0.2, beam(i) * (1 - u) + beam(i + 1) * u];
    };
    for (const left of [0.05, 0.55]) {
      if ((i === 0 && left < 0.5) || (i === 4 && left > 0.5)) continue;
      strip(p.glass, [pane(left, 0.18), pane(left + 0.4, 0.18)], [pane(left, 0.82), pane(left + 0.4, 0.82)]);
    }
  }
  hatch([14.47, 4, 0], 0.81, 0.74);
  for (const s of sides) {
    bar(p.steel, [11.11, 4.12, s * 1.88], [15.6, 4.12, s * 1.88], 0.034);
    for (const x of [11.12, 12.63, 14.14, 15.58]) cylinder(p.steel, [x, 4, s * 1.88], 0.032, 0.12);
  }
  select('top', 'Mât de signalisation', 'Passerelle');
  for (const s of sides) {
    bar(p.ivory, [11.79, 4, s * 0.84], [11.79, 5.11, s * 0.46], 0.064);
    bar(p.ivory, [11.79, 5.11, s * 0.46], [11.79, 5.11, 0], 0.059);
    bar(p.dark, [11.79, 6.39, 0], [12.54, 4, s * 1.52], 0.013);
  }
  cylinder(p.ivory, [11.79, 5.11, 0], 0.072, 2.22, 0.046);
  for (const [i, y] of [5.66, 6.24, 6.74, 7.22].entries()) {
    bar(p.ivory, [11.79, y, -0.34], [11.79, y, 0.34], 0.032);
    for (const s of sides) cylinder(i % 2 ? p.red : p.dark, [11.79, y, s * 0.28], 0.069, 0.143);
  }
  select('top', 'Projecteur', 'Passerelle');
  cylinder(p.steel, [16.17, 4, 0], 0.059, 0.22);
  bar(p.ivory, [16.03, 4.36, 0], [16.4, 4.36, 0], 0.182);
  bar(p.glass, [16.4, 4.36, 0], [16.41, 4.36, 0], 0.142);
  select('top', 'Antenne', 'Passerelle');
  cylinder(p.dark, [14.08, 4, -1.62], 0.023, 0.81);
  box(p.silver, [14.08, 4.81, -1.62], [0.53, 0.054, 0.44]);
}

export function buildShip(): THREE.Group {
  const b = shipBuilder();
  structure(b);
  belowDeck(b);
  workingDeck(b);
  wheelhouse(b);
  roofDeck(b);
  return b.ship;
}
