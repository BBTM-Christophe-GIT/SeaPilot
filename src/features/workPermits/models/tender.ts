import type { Group } from 'three';
import { mirror, paint as p, shipBuilder, sideName, sides, type Point, type Station } from './shipBuilder';

// BBTM TENDER 1, photo du registre et gabarit 4,20 × 2,00 m.
// La référence verticale est le bas de l’embase. La flottaison indicative est à 0,60 m.
// Les sections du V, le profil des boudins et les équipements sont des estimations visuelles.
const deck = .68, graphite = 0x4c4a4b, shell = 0x839295;
type Builder = ReturnType<typeof shipBuilder>;
export const levels = [{ key: 'main', label: 'Pont principal', y: deck, cut: 2.25 }];

function rigidHull({ select, strip, box }: Builder) {
  const sections: Station[] = [
    [.57, .76, .25, deck], [1.32, .76, .23, deck], [2.4, .76, .22, deck],
    [3.05, .76, .27, deck], [3.39, .70, .32, deck], [3.67, .56, .42, deck],
    [3.86, .36, .51, .71], [3.96, .08, .68, .76],
  ];
  for (const s of sides) {
    const row = (breadth: number, rise: number) => sections.map(([x, w, k, h]): Point =>
      [x, k + rise * (h - k), s * w * breadth]);
    const keel = row(0, 0), chine = row(.88, .53), edge = row(1, 1);
    select('hull', 'Coque rigide en V');
    strip(0x546365, keel, chine);
    strip(0x637274, chine, edge);
    for (const i of [0, sections.length - 1]) {
      const curve = [keel[i], chine[i], edge[i]];
      strip(shell, curve, curve.map(([x, y]) => [x, y, 0]));
    }
    select('main', 'Pont principal');
    strip(shell, edge, row(0, 1));
  }
  select('main', 'Tableau arrière');
  box(shell, [.61, deck, 0], [.085, .23, 1.15]);
  box(p.dark, [.61, .91, 0], [.094, .02, .44]);
}

// Chaque section est orientée selon la normale locale au boudin, jusque dans
// l’arrondi de l’étrave. Les deux demi-coques se rejoignent dans le plan axial.
function inflatableCollar({ select, strip, bar, lettering }: Builder) {
  const radius = .228, centre = .758, axisY = .76;
  for (const s of sides) {
    const path = [
      { x: 0, z: centre, y: axisY, radius: 0, theta: 0 },
      { x: .045, z: centre, y: axisY, radius: .075, theta: 0 },
      { x: .24, z: centre, y: axisY, radius: .21, theta: 0 },
      { x: .31, z: centre, y: axisY, radius, theta: 0 },
      { x: 3.12, z: centre, y: axisY, radius, theta: 0 },
    ];
    for (let k = 1; k <= 12; k++) {
      const theta = k * Math.PI / 24;
      path.push({ x: 3.12 + .838 * Math.sin(theta), z: centre * Math.cos(theta),
        y: axisY + .136 * Math.sin(theta) ** 2, radius, theta });
    }
    const contour = (a: number, extra = 0) => path.map(({ x, z, y, radius: r, theta }): Point => {
      const extension = r * (1 + extra / radius) * Math.cos(a);
      return [x + extension * Math.sin(theta), y + r * Math.sin(a), s * (z + extension * Math.cos(theta))];
    });
    select('hull', 'Boudin ' + sideName(s));
    for (let i = 0; i < 20; i++) strip(graphite, contour(i * Math.PI / 10), contour((i + 1) * Math.PI / 10));
    select('hull', 'Bande de ragage ' + sideName(s));
    strip(p.rubber, contour(-.20, .007), contour(.20, .007));
    strip(p.white, contour(-.073, .014), contour(.073, .014));

    select('main', 'Ligne de vie ' + sideName(s), 'Accès');
    for (const x of [.36, .89, 1.42, 1.95, 2.48, 3.01]) {
      bar(p.rubber, [x, .966, s * .75], [x, 1.009, s * .79], .027);
      if (x > .36) {
        const mid: Point = [x - .265, .977, s * .89];
        bar(p.rubber, [x - .53, 1.002, s * .79], mid, .009);
        bar(p.rubber, mid, [x, 1.002, s * .79], .009);
      }
    }
    select('hull', 'Marquage TENDER 1 ' + sideName(s));
    lettering('TENDER 1', [2.28, .859, s * .976], .78, .085, s > 0 ? 0 : Math.PI);
  }
  select('main', 'Poignée d’étrave', 'Accès');
  bar(p.white, [3.965, 1.139, -.081], [3.965, 1.139, .081], .018);
  for (const s of sides) bar(p.white, [3.965, 1.139, s * .081], [3.965, 1.10, s * .106], .018);
}

function cockpit({ select, strip, box, plate, bar, ring }: Builder) {
  select('main', 'Siège sur coffre', 'Mobilier');
  box(shell, [1.24, deck, 0], [.48, .29, .64]);
  box(p.steel, [1.24, .97, 0], [.50, .037, .67]);
  box(p.ivory, [1.24, 1.007, 0], [.49, .067, .66]);

  select('main', 'Console de pilotage', 'Navigation');
  const foot = mirror([[1.90, .28], [2.46, .28], [2.52, .21]]);
  const top = mirror([[1.94, .222], [2.30, .222], [2.35, .18]]);
  const lower = foot.map(([x, z]): Point => [x, deck, z]);
  const upper = top.map(([x, z]): Point => [x, 1.42, z]);
  strip(shell, [...lower, lower[0]], [...upper, upper[0]]);
  plate(shell, top, 1.42, .022);
  const door = box(graphite, [2.447, .876, 0], [.043, .385, .306]);
  door.rotation.z = .226;
  bar(p.rubber, [2.464, 1.063, 0], [2.494, 1.068, 0], .026);

  select('main', 'Pare-brise et main courante', 'Navigation');
  const screen = box(p.glass, [2.241, 1.429, 0], [.014, .382, .407]);
  screen.rotation.z = .207;
  screen.material = screen.material.clone();
  screen.material.transparent = true;
  screen.material.opacity = .42;
  for (const s of sides) {
    bar(p.silver, [2.28, 1.42, s * .212], [2.20, 1.80, s * .212], .014);
    bar(p.silver, [2.20, 1.80, s * .212], [2.188, 1.836, s * .17], .014);
  }
  bar(p.silver, [2.188, 1.836, -.17], [2.188, 1.836, .17], .014);
  select('main', 'Barre à roue', 'Navigation');
  const hub: Point = [1.92, 1.48, 0];
  bar(p.dark, [2.025, 1.37, 0], hub, .031);
  const wheel = ring(p.rubber, hub, .128, .013, Math.PI / 2);
  wheel.rotateOnWorldAxis(wheel.up.clone().set(0, 0, 1), -.7);
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3;
    bar(p.steel, hub, [hub[0] + .082 * Math.cos(a), hub[1] + .098 * Math.cos(a), .128 * Math.sin(a)], .009);
  }
}

function motor({ select, box, bar, plate }: Builder) {
  select('main', 'Moteur hors-bord', 'Propulsion');
  box(p.rubber, [.484, .78, 0], [.24, .167, .27]);
  const cowl = mirror([[.085, .122], [.149, .19], [.387, .19], [.463, .136]]);
  plate(p.rubber, cowl, .924, .401);
  plate(0x31343a, cowl, 1.325, .05);
  box(p.dark, [.31, .75, 0], [.22, .21, .19]);
  select('hull', 'Embase du hors-bord', 'Propulsion');
  box(p.rubber, [.287, .155, 0], [.146, .627, .106]);
  box(p.rubber, [.25, .312, 0], [.31, .022, .198]);
  bar(p.rubber, [.132, .159, 0], [.415, .159, 0], .061);
  box(p.rubber, [.293, 0, 0], [.095, .124, .027]);
  select('hull', 'Hélice du hors-bord', 'Propulsion');
  bar(p.steel, [.057, .159, 0], [.148, .159, 0], .029);
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3;
    bar(p.steel, [.078, .159, 0], [.1, .159 + .14 * Math.cos(a), .14 * Math.sin(a)], .025, .04);
  }
}

export function buildShip(): Group {
  const builder = shipBuilder();
  rigidHull(builder);
  inflatableCollar(builder);
  cockpit(builder);
  motor(builder);
  return builder.ship;
}
