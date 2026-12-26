import * as THREE from 'three';
import { mirror, paint as p, shipBuilder, sideName, sides, type Point } from './shipBuilder';
import { capRail, halfWidthAt, stanTug1906Hull } from './stanTug1906Hull';
import { rozelExtinguishers } from './rozelSafety';
import { rozelFreshWater, rozelTanks } from './rozelTanks';
import { addVesselTanks } from './vesselTankMeshes';
import { vesselTankName } from './vesselTanks';
import { buildLsaModel } from '../../lsa/buildLsaModel';

// Le Rozel, Damen Stan Tug 1906. Sources: safety plan 6103-1600 F, plan
// général 6103-0000 F, dossier de stabilité v4 (pp. 2, 10–13). Dimensions
// en mètres. Reconstitution visuelle, carènes et apparaux simplifiés.
export const levels = [
  { key: 'top', label: 'Passerelle supérieure', y: 6.4, cut: 11.6 },
  { key: 'bridge', label: 'Timonerie', y: 4, cut: 6.01 },
  { key: 'main', label: 'Pont principal', y: 2.7, cut: 3.85 },
  { key: 'below', label: 'Pont inférieur', y: 1.09, cut: 2.48 },
];

// Le plan 6103 utilise la ligne de base pour les niveaux de coupe et les
// repères des équipements. Seule la coque est translatée depuis la flottaison.
const waterline = 1.83;
const deckLine = [[0, 2.7], [9.71, 2.7], [11.58, 2.76], [13.21, 2.85],
  [14.68, 2.98], [15.79, 3.07], [16.71, 3.16], [17.41, 3.24], [18.07, 3.31], [18.62, 3.36]];

function deckHeight(x: number) {
  for (let i = 1; i < deckLine.length; i++) {
    const [xa, a] = deckLine[i - 1], [xb, b] = deckLine[i];
    if (x <= xb) return a + (b - a) * (x - xa) / (xb - xa);
  }
  return deckLine[deckLine.length - 1][1];
}

type Builder = ReturnType<typeof shipBuilder>;

function structure({ ship, strip, select, bar, ring, box, cylinder, lettering }: Builder) {
  const { submerged, topsides } = stanTug1906Hull();
  for (const [geometry, color] of [[submerged, p.base], [topsides, p.topside]] as const) {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
      color: new THREE.Color(color).convertSRGBToLinear(), side: THREE.DoubleSide, roughness: 0.55, metalness: 0.25,
    }));
    mesh.name = 'Coque';
    mesh.userData.part = { deck: 'hull', name: mesh.name, cat: 'Structure' };
    mesh.position.y = waterline;
    ship.add(mesh);
  }
  select('hull', 'Défense de poussage');
  for (const side of sides) {
    bar(p.rubber, [18.8, 1.52, side * 0.23], [18.96, 3.55, side * 0.23], 0.24);
    bar(p.rubber, [18.96, 3.55, side * 0.23], [18.78, 4.52, side * 0.23], 0.24);
  }
  select('hull', 'Tableau arrière');
  box(p.rubber, [0.105, 2.53, 0], [0.21, 0.24, 2.72]);

  for (const side of sides) {
    const suffix = sideName(side);
    const edge: Point[] = capRail.map(({ x }) => {
      const y = deckHeight(x);
      return [x, y, side * halfWidthAt(x, y - waterline)];
    });
    select('main', 'Pont principal');
    strip(0x778490, edge, edge.map(([x, y]) => [x, y, 0]));
    select('hull', 'Défense longitudinale ' + suffix);
    const rubRail: Point[] = edge.map(([x, y]) => [x, y - 0.18, side * (halfWidthAt(x, y - 0.18 - waterline) + 0.02)]);
    strip(p.rubber, rubRail, edge);
    for (let i = 3; i < edge.length; i++) {
      bar(p.rubber, edge[i - 1], edge[i], edge[i][0] < 9.7 ? 0.129 : 0.055);
    }

    select('main', 'Pavois ' + suffix);
    const cap: Point[] = capRail.map(({ x, y, z }) => [x, y + waterline, z * side]);
    for (let i = 2; i < cap.length; i++) {
      bar(p.dark, cap[i - 1], cap[i], 0.054);
      if (i % 2 === 0 && cap[i][0] < 18.5) {
        const [x, y, z] = edge[i], [, top, beam] = cap[i];
        bar(p.steel, [x, y, z - side * 0.055], [x, top, beam - side * 0.055], 0.05);
      }
    }
    bar(p.dark, cap[1], [0.19, 2.76, 0.96 * side], 0.05);
    bar(p.rubber, edge[2], [0.14, 2.7, 0], 0.124);
    // The name is on the narrowing bow above the tyre lashings.
    const nameZ = halfWidthAt(15.06, 3.79 - waterline) + 0.04;
    lettering('LE ROZEL', [15.06, 3.79, side * nameZ], 1.69, 0.28, side < 0 ? Math.PI - 0.23 : 0.23);

    select('hull', 'Défenses pneumatiques ' + suffix);
    for (const [x, y, angle] of [[9.7, 2.57, 0], [11.48, 2.6, 0.05],
      [13.26, 2.65, 0.12], [15.09, 2.82, 0.3], [16.82, 3, 0.48], [17.97, 3.2, 0.69]]) {
      const z = halfWidthAt(x, y - waterline);
      ring(p.rubber, [x, y, side * (z + 0.15)], 0.39, 0.163, angle * side);
      for (const dx of [-0.16, 0.16]) {
        const hookX = x + dx * 1.5;
        const hookZ = halfWidthAt(hookX, y + 0.95 - waterline);
        bar(p.dark, [x + dx, y + 0.4, side * (z + 0.17)], [hookX, y + 0.95, side * hookZ], 0.018);
      }
    }

    select('hull', 'Hélice et gouvernail ' + suffix, 'Propulsion');
    const z = side * 1.27;
    bar(p.steel, [1.61, 0.65, z], [5.91, 1.05, z], 0.105);
    bar(p.dark, [2.69, 0.72, z], [2.91, 1.58, z], 0.11);
    // Duct and lower rudder shoe in the profile of drawing 6103-0000 F.
    const section = (x: number, radius: number): Point[] => Array.from({ length: 33 }, (_, i) => {
      const t = i * Math.PI / 16;
      return [x, 0.65 + radius * Math.cos(t), z + radius * Math.sin(t)];
    });
    const aft = section(1.63, 0.75), fore = section(2.36, 0.77);
    strip(p.steel, aft, fore);
    strip(p.dark, section(1.63, 0.697), section(2.36, 0.72));
    for (const x of [1.63, 2.36]) ring(p.steel, [x, 0.65, z], x === 1.63 ? 0.724 : 0.745, 0.031, Math.PI / 2);
    bar(p.dark, [1.11, -0.14, z], [2.36, -0.14, z], 0.052, 0.14);
    bar(p.gold, [1.68, 0.65, z], [2.07, 0.65, z], 0.15);
    for (let i = 0; i < 4; i++) {
      const t = i * Math.PI / 2;
      const blade = box(p.gold, [1.94, 0.36 + Math.cos(t) * 0.37, z + Math.sin(t) * 0.37], [0.087, 0.59, 0.214]);
      blade.rotation.set(t, side * 0.47, 0, 'XYZ');
    }
    box(p.dark, [1.02, -0.06, z], [0.86, 1.4, 0.099]);
    cylinder(p.steel, [1.25, -0.12, z], 0.098, 1.89);
  }
}

function lowerDeck({ select, plate, box, wall, bar, engine, stairs, cylinder }: Builder) {
  select('below', 'Local de barre');
  plate(p.floor, mirror([[0.39, 1.94], [0.83, 2.4], [2.51, 2.55]]), 1.79, 0.06);
  for (const s of sides) {
    cylinder(p.dark, [1.25, 1.85, 1.27 * s], 0.22, 0.38);
    bar(p.steel, [1.25, 2.14, 1.27 * s], [1.74, 2.14, 0], 0.055);
    wall(p.ivory, [2.51, 2.26 * s], [2.51, 0.32 * s], 1.6, 1.05);
  }

  select('below', 'Salle des machines');
  plate(p.floor, mirror([[2.53, 2.26], [4.58, 2.41], [5.45, 2.45]]), 1.54, 0.07);
  plate(p.floor, mirror([[5.45, 1.7], [6.26, 2.38], [10.59, 2.51]]), 0.63, 0.07);
  for (const s of sides) {
    const z = 1.27 * s;
    select('below', 'Moteur principal ' + sideName(s), 'Propulsion');
    engine([6.56, 0.75, z], 2.6);
    select('below', 'Groupe auxiliaire ' + sideName(s), 'Machines');
    box(p.dark, [3.76, 1.61, z], [1.32, 0.16, 0.68]);
    box(p.engine, [3.96, 1.77, z], [0.79, 0.41, 0.56]);
    bar(p.silver, [3.14, 1.98, z], [3.63, 1.98, z], 0.25);
    for (let j = 0; j < 5; j++) box(p.steel, [3.65 + 0.15 * j, 2.18, z], [0.1, 0.09, 0.51]);
  }
  select('below', 'Salle des machines');
  plate(p.floor, mirror([[5.34, 2.35], [6.36, 2.43]]), 0.94, 0.063);
  select('below', 'Descente machine', 'Accès');
  stairs([10.51, 0.7, 0.34], -0.75, 2, 0.61, 8);
  wall(p.ivory, [10.58, -2.51], [10.58, 2.51], 0.7, 1.96);

  select('below', 'Compartiment CO₂ fixe', 'Sécurité incendie');
  box(p.ivory, [10.11, 0.7, 1.44], [0.97, 1.54, 0.071]);
  box(p.ivory, [9.69, 0.7, 1.97], [0.07, 1.54, 1.1]);
  for (const z of [1.69, 1.98, 2.27]) cylinder(p.red, [10.04, 0.7, z], 0.122, 1.06);

  select('below', 'Coursive avant');
  plate(p.room, mirror([[10.6, 2.54], [12.93, 2.35], [15.92, 1.63]]), 1.01, 0.08);
  wall(p.ivory, [10.6, 0], [13.65, 0], 1.09, 1.53);
  for (const s of sides) {
    select('below', 'Cabine deux places ' + sideName(s), 'Emménagements');
    const x = s < 0 ? 13.02 : 13.66;
    wall(p.ivory, [10.62, s * 0.77], [x - 0.71, s * 0.77], 1.09, 1.57);
    wall(p.ivory, [x, s * 0.77], [x, s * 2.27], 1.09, 1.57);
    for (const y of [1.25, 1.98]) {
      box(0x94684b, [11.82, y, s * 1.94], [2.06, 0.12, 0.77], s * 0.113);
      box(0x93afc5, [11.82, y + 0.12, s * 1.94], [2, 0.116, 0.736], s * 0.113);
      box(p.ivory, [11.1, y + 0.23, s * 2.03], [0.37, 0.08, 0.57]);
    }
    select('below', 'Casiers ' + sideName(s), 'Emménagements');
    for (let i = 0; i < 4; i++) {
      box(0xc69c75, [13.89 + 0.52 * i, 1.09, s * (1.79 - 0.17 * i)], [0.51, 1.28, 0.73], s * 0.32);
    }
  }
  select('below', 'Escaliers avant', 'Accès');
  stairs([10.74, 1.09, -0.37], 1.15, 1.7, 0.62, 8);
  stairs([12.95, 1.09, 1.09], 1.31, 1.85, 0.64, 8);

  select('below', vesselTankName(rozelFreshWater), 'Capacités');
  plate(0x2f7fb8, mirror([[15.97, 1.65], [16.63, 1.36], [17.38, 0.94]]), 1.19, 1.08);
  select('below', 'Cloison du pic avant');
  wall(p.ivory, [15.94, -1.78], [15.94, 1.78], 1.1, 1.5);
}


function mainDeck({ select, box, bar, cylinder, plate, bollards, hatch, stairs, wall, ring }: Builder) {
  for (const s of sides) {
    select('main', 'Bittes d’amarrage ' + sideName(s), 'Amarrage');
    bollards([1.92, 2.7, s * 1.59], 0.54);
    bollards([15.76, 3.11, s * 1.76], 0.48);
    select('main', 'Treuil de brêlage ' + sideName(s), 'Remorquage');
    box(p.dark, [8.52, 2.7, s * 0.87], [0.45, 0.57, 0.82]);
    bar(p.steel, [8.31, 3.07, s * 0.87], [8.73, 3.07, s * 0.87], 0.31);
  }
  select('main', 'Panneaux arrière', 'Accès');
  hatch([2.12, 2.7, 0], 0.64, 0.7);
  hatch([2.8, 2.7, 0], 0.64, 0.7);
  select('main', 'Panneau avant', 'Accès');
  hatch([15.52, 3.09, 0], 0.67, 0.7);
  select('main', 'Guindeau avant', 'Amarrage');
  box(p.dark, [17.13, 3.23, 0], [0.66, 0.42, 0.88]);
  bar(p.steel, [17.13, 3.7, -0.5], [17.13, 3.7, 0.5], 0.19);
  for (const s of sides) bar(p.dark, [17.13, 3.7, s * 0.17], [17.13, 3.7, s * 0.25], 0.28);
  cylinder(p.dark, [17.63, 3.31, 0], 0.12, 1.4);

  select('main', 'Treuil de remorquage', 'Remorquage');
  box(p.dark, [9.13, 2.7, 0], [0.94, 0.18, 0.91]);
  bar(p.silver, [9.13, 3.23, -0.41], [9.13, 3.23, 0.41], 0.34);
  for (const s of sides) bar(p.dark, [9.13, 3.23, s * 0.36], [9.13, 3.23, s * 0.43], 0.44);
  for (let i = -5; i <= 5; i++) ring(p.steel, [9.13, 3.23, i * 0.063], 0.34, 0.024);

  select('main', 'Grue hydraulique repliée', 'Levage');
  cylinder(p.dark, [7.71, 2.7, 0.49], 0.53, 0.54);
  cylinder(p.yellow, [7.71, 3.24, 0.49], 0.46, 0.26);
  bar(p.yellow, [7.71, 3.47, 0.49], [7.71, 5.19, 0.42], 0.216, 0.42);
  bar(p.yellow, [7.71, 5.19, 0.42], [7.71, 3.94, -1.35], 0.195, 0.315);
  bar(p.yellow, [7.71, 3.94, -1.35], [7.71, 3.51, 0.24], 0.156, 0.25);
  bar(p.steel, [7.54, 4.28, 0.34], [7.54, 4.05, -1.14], 0.08);
  bar(p.yellow, [7.54, 4.28, 0.34], [7.54, 4.14, -0.41], 0.119);
  for (const [y, z] of [[5.19, 0.42], [3.94, -1.35]]) {
    bar(p.yellow, [7.46, y, z], [7.96, y, z], 0.21);
    bar(p.dark, [7.44, y, z], [7.98, y, z], 0.07);
  }

  select('main', 'Magasin');
  const outline = mirror([[9.71, 1.85], [14.51, 1.49], [15.1, 0.54]]);
  plate(p.room, outline, 2.71, 0.05);
  for (const [x, z] of [[11.3, -0.37], [13.52, 1.09], [10.18, 0.34]]) {
    const y = x > 13 ? 3.04 : 2.82;
    box(p.dark, [x, y, z], [0.98, 0.022, 0.58]);
    for (let i = 0; i < 5; i++) box(p.steel, [x + i * 0.19 - 0.38, y + 0.023, z], [0.13, 0.022, 0.58]);
  }
  outline.forEach((v, i) => wall(p.ivory, v, outline[(i + 1) % outline.length], 2.71, 1.26));
  wall(p.ivory, [11.77, -1.64], [11.77, -0.3], 2.74, 1.18);
  wall(p.ivory, [10.11, -0.76], [11.77, -0.76], 2.74, 1.18);
  select('main', 'Sanitaires', 'Emménagements');
  cylinder(p.white, [11.35, 2.79, -1.24], 0.245, 0.46);
  box(p.silver, [10.76, 3.22, -1], [0.43, 0.1, 0.37]);
  select('main', 'Porte du magasin', 'Accès');
  box(p.steel, [12.13, 2.82, -1.699], [0.67, 1.13, 0.049], -0.075);
  // Three lifebuoy callouts on drawing 6103-1600 F.
  for (const [x, s, name] of [
    [13.1, 1, 'Bouée à lampe tribord'],
    [13.2, -1, 'Bouée à ligne de vie bâbord (arrière du magasin)'],
    [14.1, -1, 'Bouée à ligne de vie bâbord (avant du magasin)'],
  ] as const) {
    select('main', name, 'Sauvetage');
    const z = s * (1.75 - (x - 13) * 0.075);
    const y = 3.47;
    ring(0xed5627, [x, y, z], 0.293, 0.068, s * 0.075);
    for (const d of sides) {
      bar(p.white, [x + 0.293 * d, y - 0.05, z], [x + 0.293 * d, y + 0.05, z], 0.07);
      bar(p.white, [x - 0.052, y + d * 0.293, z], [x + 0.052, y + d * 0.293, z], 0.07);
    }
  }
  select('main', 'Accès à la timonerie', 'Accès');
  stairs([8.87, 2.7, 1.33], 0.89, 1.3, 0.66, 6);
}

function bridge({ select, plate, wall, windows, box, cylinder, bar, ring }: Builder) {
  select('bridge', 'Passerelle');
  plate(p.floor, mirror([[9.71, 1.85], [14.51, 1.49], [15.1, 0.54]]), 3.91, 0.09);
  select('bridge', 'Timonerie');
  for (const s of sides) {
    const z = s * 1.78;
    wall(p.ivory, [10.6, z], [14.25, s * 1.49], 4, 1.22);
    wall(p.ivory, [14.25, s * 1.49], [14.86, s * 0.54], 4, 1.22);
    windows([10.6, z], [14.25, s * 1.49], 5.22, 1.03, 3, 0.26);
    windows([14.25, s * 1.49], [14.86, s * 0.54], 5.22, 1.03, 1, 0.26);
  }
  wall(p.ivory, [14.86, -0.54], [14.86, 0.54], 4, 1.22);
  windows([14.86, -0.54], [14.86, 0.54], 5.22, 1.03, 1, 0.26);
  wall(p.ivory, [10.6, -1.78], [10.6, 1.05], 4, 1.22);
  windows([10.6, -1.78], [10.6, 1.05], 5.22, 1.03, 2);
  for (const s of sides) wall(p.ivory, [10.6, s * 1.77], [10.81, s * 1.77], 5.22, 1.03);
  select('bridge', 'Porte arrière', 'Accès');
  box(p.dark, [10.57, 4, 1.41], [0.12, 2.25, 0.76]);
  box(p.ivory, [10.51, 4.05, 1.41], [0.065, 2.1, 0.68]);
  box(p.glass, [10.47, 5.21, 1.41], [0.035, 0.84, 0.54]);

  for (const s of sides) {
    bar(p.steel, [10.67, 4.23, s * 1.82], [14.19, 4.23, s * 1.55], 0.03);
  }
  select('bridge', 'Couverture incendie (timonerie tribord)', 'Sécurité incendie');
  box(p.red, [11.42, 4.84, 1.62], [0.29, 0.38, 0.06], 0.08);
  box(p.white, [11.42, 5.04, 1.58], [0.17, 0.08, 0.01], 0.08);
  select('bridge', 'Cuisine', 'Emménagements');
  box(p.steel, [10.99, 4, 0], [0.64, 0.81, 1.45]);
  box(p.silver, [10.99, 4.81, 0], [0.66, 0.051, 1.49]);
  for (const x of [10.85, 11.12]) {
    for (const z of [0.2, 0.5]) cylinder(p.dark, [x, 4.86, z], 0.106, 0.025);
  }
  box(p.floor, [10.99, 4.86, -0.32], [0.39, 0.02, 0.41]);
  select('bridge', 'Carré', 'Emménagements');
  for (let i = 0; i < 4; i++) {
    box(0x456582, [12.11 + 0.56 * i, 4.11, -1.17], [0.54, 0.43, 0.64]);
    box(0x456582, [12.11 + 0.56 * i, 4.52, -1.44], [0.54, 0.39, 0.11]);
  }
  box(0xb68b5c, [12.7, 4.72, -0.5], [1.32, 0.07, 0.53]);
  cylinder(p.steel, [12.7, 4, -0.5], 0.083, 0.72);
  select('bridge', 'Pupitre de conduite', 'Passerelle');
  box(p.dark, [14.29, 4, 0], [0.53, 0.95, 1.91]);
  for (const z of [-0.59, 0, 0.59]) {
    box(p.rubber, [14.45, 4.95, z], [0.106, 0.42, 0.54]);
    box(0x537989, [14.391, 4.99, z], [0.022, 0.34, 0.46]);
  }
  ring(p.rubber, [13.972, 4.87, 0], 0.205, 0.023, Math.PI / 2);
  // Renvois du plan 6103-1600 F. Hauteurs de pose schématiques.
  select('bridge', 'Transpondeur SART (timonerie)', 'Sécurité & secours');
  cylinder(p.yellow, [10.79, 4.93, 0.94], 0.067, 0.35);
  cylinder(p.dark, [10.79, 5.28, 0.94], 0.046, 0.09);
  select('bridge', 'Boîte de fusées de détresse (timonerie)', 'Sauvetage');
  box(0xe35722, [12.73, 4.54, -1.12], [0.39, 0.18, 0.25]);
  box(p.ivory, [12.73, 4.72, -1.12], [0.41, 0.04, 0.27]);
  select('bridge', 'Radios VHF portatives (timonerie)', 'Sécurité & secours');
  for (const x of [14.1, 14.28]) {
    box(p.yellow, [x, 4.95, -0.85], [0.09, 0.21, 0.065]);
    cylinder(p.dark, [x, 5.16, -0.85], 0.011, 0.12);
  }
  select('bridge', 'Descente intérieure', 'Accès');
  box(p.dark, [12.53, 4.01, 1.1], [1.07, 0.01, 0.65]);
  for (let i = 0; i < 5; i++) box(p.silver, [12.12 + i * 0.2, 4.02, 1.1], [0.14, 0.01, 0.58]);
}

function upperDeck({ ship, select, plate, strip, bar, box, cylinder, ring }: Builder) {
  select('top', 'Passerelle supérieure');
  const roof = mirror([[9.68, 2.06], [11.84, 1.92], [12.02, 2.08], [14.68, 1.89], [15.53, 0.67]]);
  const top = mirror([[9.74, 1.97], [11.86, 1.83], [12.04, 1.98], [14.45, 1.77], [15.14, 0.59]]);
  plate(p.ivory, roof, 6.19, 0.052);
  plate(p.ivory, top, 6.36, 0.04);
  select('top', 'Visière inclinée de timonerie');
  strip(0xe37429, [...roof, roof[0]].map(([x, z]) => [x, 6.19, z]), [...top, top[0]].map(([x, z]) => [x, 6.4, z]));
  for (const s of sides) {
    const rail: Point[] = [[10.41, 6.89, 1.7 * s], [11.52, 6.89, 1.64 * s], [12.55, 6.89, 1.67 * s],
      [13.63, 6.89, 1.65 * s], [14.35, 6.89, 1.63 * s], [15.02, 6.89, 0.52 * s]];
    rail.forEach(([x, y, z], i) => {
      bar(p.steel, [x, 6.4, z], [x, y, z], 0.023);
      if (i) bar(p.steel, rail[i - 1], rail[i], 0.026);
    });
  }
  bar(p.steel, [15.02, 6.89, -0.52], [15.02, 6.89, 0.52], 0.026);
  select('top', 'Batterie de secours', 'Électricité');
  box(p.steel, [10.36, 6.4, -1.08], [0.39, 0.42, 0.61]);
  box(p.dark, [10.36, 6.82, -1.08], [0.41, 0.05, 0.63]);
  select('top', 'Échelle extérieure', 'Accès');
  for (const x of [9.99, 10.36]) bar(p.dark, [x, 4, 1.96], [x, 6.49, 1.96], 0.028);
  for (let i = 0; i < 10; i++) bar(p.steel, [9.99, 4.16 + i * 0.242, 1.96], [10.36, 4.16 + i * 0.242, 1.96], 0.023);
  select('top', 'Poste de pilotage extérieur', 'Passerelle');
  box(p.ivory, [13.83, 6.4, 0], [0.56, 1, 0.96]);
  box(p.dark, [13.83, 7.4, 0], [0.59, 0.065, 1]);
  ring(p.dark, [13.49, 7.29, 0], 0.19, 0.023, Math.PI / 2);
  for (const s of sides) {
    for (const x of [12.07, 14.24]) bar(p.ivory, [x, 6.4, s * 0.58], [x + (13.19 - x) * 0.31, 8.29, s * 0.51], 0.039);
  }
  box(p.ivory, [13.19, 8.29, 0], [2.4, 0.075, 1.47]);
  select('top', 'Radar et antennes', 'Passerelle');
  cylinder(p.steel, [13.19, 8.36, 0], 0.16, 0.21);
  box(p.white, [13.19, 8.57, 0], [1.45, 0.13, 0.16]);
  cylinder(p.steel, [9.94, 6.4, -1.31], 0.034, 1.76);
  cylinder(p.white, [9.94, 8.16, -1.31], 0.163, 0.29);
  cylinder(p.dark, [14.2, 8.36, 0.46], 0.012, 1.03);
  select('top', 'Mât de signalisation', 'Passerelle');
  cylinder(p.dark, [11.53, 6.4, 0], 0.091, 4.55, 0.045);
  for (const y of [9.9, 10.44, 10.87]) {
    bar(p.dark, [11.53, y, -0.54], [11.53, y, 0.54], 0.026);
    for (const s of sides) cylinder(s < 0 ? p.red : p.ivory, [11.53, y, s * 0.48], 0.066, 0.17);
  }
  // Two documented cradles, with no evidence tying either serial to a side.
  const raft = buildLsaModel('raft');
  raft.material.color.setScalar(.53);
  for (const [x, z, along] of [[10.11, 0, 0], [13.32, 1.28, 1]]) {
    select('top', 'Radeau six personnes ' + (along ? 'tribord' : 'arrière'), 'Sauvetage');
    const yaw = along ? 0 : Math.PI / 2;
    const support = box(p.steel, [x, 6.4, z], [.86, .025, .52], yaw);
    const container = raft.clone();
    container.userData = { part: support.userData.part, sharedRaft: true };
    container.name = support.name;
    container.position.set(x, 6.425, z);
    container.rotation.y = yaw;
    container.scale.setScalar(.8);
    ship.add(container);
  }
}

export function buildShip(): THREE.Group {
  const b = shipBuilder();
  structure(b);
  lowerDeck(b);
  mainDeck(b);
  bridge(b);
  upperDeck(b);
  for (const { name, deck, x, y, z, type } of rozelExtinguishers) {
    b.select(deck, name, 'Sécurité incendie');
    b.cylinder(p.red, [x, y, z], 0.102, 0.48);
    b.cylinder(p.red, [x, y + 0.48, z], 0.102, 0.062, 0.032);
    b.cylinder(type.startsWith('mousse') ? p.yellow : p.ivory, [x, y + 0.17, z], 0.104, 0.129);
    b.bar(p.dark, [x, y + 0.557, z], [x + 0.14, y + 0.557, z], 0.019);
    b.bar(p.dark, [x + 0.14, y + 0.557, z], [x + 0.14, y + 0.13, z], 0.015);
  }
  addVesselTanks(b.ship, rozelTanks);
  return b.ship;
}
