import type * as THREE from 'three';
import { paint as p, shipBuilder, sides } from './shipBuilder';

// Proportions estimées d’après la vue en perspective du quai du Havre.
// Le sol sert de référence aux zones d’exclusion, côté eau vers les z positifs.
export const quay = true;
export const levels = [{ key: 'main', label: 'Quai du Havre', y: 0, cut: 4 }];
type Builder = ReturnType<typeof shipBuilder>;

function platform({ select, box, bar, ring, cylinder }: Builder) {
  select('main', 'Palplanches');
  box(0x443c35, [11, -2.05, 0], [21.72, 1.28, 6.86]);
  for (const side of sides) {
    for (let i = 0; i < 22; i++) {
      box(0x655346, [i + 0.5, -2.05, side * 3.46], [0.41, 1.28, 0.26]);
    }
    for (let i = 0; i < 7; i++) {
      box(0x655346, [11 + side * 10.85, -2.05, i - 3], [0.28, 1.28, 0.41]);
    }
  }
  select('main', 'Couronnement du quai');
  box(0x928879, [11, -0.78, 0], [22, 0.72, 7.2]);
  for (const side of sides) {
    box(0xc8beac, [11, -0.06, side * 3.4], [22, 0.06, 0.4]);
    box(0xc8beac, [11 + side * 10.8, -0.06, 0], [0.4, 0.06, 6.4]);
  }
  for (let i = 0; i < 12; i++) {
    select('main', i < 5 ? 'Terre-plein côté portail' : i < 9 ? 'Terre-plein central' : 'Terre-plein côté bungalow');
    for (let j = 0; j < 4; j++) {
      box(0xb9ac9c, [1.3 + i * 1.8, -0.06, -2.4 + j * 1.6], [1.787, 0.06, 1.587]);
    }
  }

  for (const [i, x] of [1, 5.7, 10.3, 21.55].entries()) {
    select('main', 'Pare-battage ' + (i + 1), 'Amarrage');
    ring(p.rubber, [x, -1.17, 3.82], 0.407, 0.157);
    for (const side of sides) {
      const hook = x + side * 0.15;
      ring(p.gold, [hook, -0.26, 3.63], 0.062, 0.022);
      bar(p.silver, [hook, -0.3, 3.63], [hook, -0.76, 3.84], 0.021);
    }
  }
  for (const [i, x] of [0.96, 14.1, 21.48].entries()) {
    select('main', 'Bollard ' + (i + 1), 'Amarrage');
    box(p.yellow, [x, 0, 3.05], [0.69, 0.055, 0.66]);
    cylinder(p.yellow, [x, 0.055, 3.05], 0.237, 0.37, 0.208);
    cylinder(p.yellow, [x, 0.425, 3.05], 0.26, 0.072);
    bar(p.yellow, [x - 0.329, 0.26, 3.05], [x + 0.329, 0.26, 3.05], 0.051);
  }
}

function fence({ select, box, cylinder, bar }: Builder) {
  select('main', 'Clôture');
  for (const x of [0.32, 1.5, 2.7, 8.9, 10.5, 13.3, 15.8, 17.1, 18.9]) {
    box(p.steel, [x, 0, -3.32], [0.2, 0.038, 0.24]);
    box(p.silver, [x, 0.038, -3.32], [0.106, 2.23, 0.12]);
  }
  for (const [start, end] of [[0.32, 4], [8.2, 19.1]]) {
    for (let x = start; x < end; x += 0.14) box(p.steel, [x, 0.1, -3.32], [0.014, 2.11, 0.014]);
    for (let y = 0.1; y < 2.22; y += 0.21) box(p.steel, [(start + end) / 2, y, -3.32], [end - start, 0.018, 0.018]);
  }
  select('main', 'Portail d’accès', 'Accès');
  for (const x of [4, 8.2]) box(p.steel, [x, 0, -3.32], [0.17, 2.31, 0.22]);
  box(p.silver, [6.1, 0.1, -3.32], [4.1, 2.08, 0.086]);
  for (let i = 0; i < 36; i++) box(p.white, [4.14 + i * 0.112, 0.1, -3.32], [0.07, 2.08, 0.15]);
  for (const y of [0.08, 2.14]) box(p.white, [6.1, y, -3.32], [4.1, 0.098, 0.178]);
  box(p.dark, [8.07, 1.02, -3.215], [0.22, 0.16, 0.08]);
  for (const x of [0.45, 4.12]) {
    select('main', 'Balise de signalisation');
    for (let i = 0; i < 7; i++) cylinder(i % 2 ? p.white : p.red, [x, i * 0.12, -3.01], 0.04, 0.12);
  }
  select('main', 'Poteau près du bungalow');
  box(0x875934, [17.96, 0, -3.16], [0.23, 3.13, 0.23]);
  select('main', 'Extincteur près du bungalow', 'Sécurité');
  cylinder(p.red, [17.96, 0.86, -2.92], 0.12, 0.53);
  cylinder(p.red, [17.96, 1.39, -2.92], 0.12, 0.084, 0.035);
  box(p.white, [17.96, 1.04, -2.803], [0.13, 0.17, 0.013]);
  bar(p.dark, [17.86, 1.49, -2.92], [18.08, 1.49, -2.92], 0.026);
}

function office({ select, box, lettering }: Builder) {
  select('main', 'Bungalow du quai');
  box(p.white, [20.4, 0.08, -0.44], [2.4, 2.48, 5.82]);
  for (const y of [0, 2.54]) box(p.ivory, [20.4, y, -0.44], [2.47, 0.15, 5.92]);
  for (const x of [19.2, 21.6]) {
    for (const z of [-3.35, 2.47]) box(p.ivory, [x, 0, z], [0.12, 2.74, 0.12]);
  }
  select('main', 'Fenêtre du bungalow');
  box(p.steel, [20.4, 1, 2.48], [1.35, 1.24, 0.056]);
  box(p.glass, [20.4, 1.07, 2.51], [1.21, 1.1, 0.035]);
  select('main', 'Porte du bungalow', 'Accès');
  box(p.steel, [19.19, 0.14, -0.44], [0.065, 2.22, 1.09]);
  box(p.white, [19.15, 0.16, -0.44], [0.06, 2.14, 0.99]);
  box(p.dark, [19.1, 1.13, -0.8], [0.074, 0.04, 0.17]);
  box(p.dark, [19.113, 1.6, -0.44], [0.026, 0.32, 0.82]);
  lettering('bbtm.fr', [19.095, 1.76, -0.44], 0.73, 0.21, -Math.PI / 2);
}

export function buildShip(): THREE.Group {
  const builder = shipBuilder();
  platform(builder);
  fence(builder);
  office(builder);
  return builder.ship;
}
