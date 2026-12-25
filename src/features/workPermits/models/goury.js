/* eslint-disable @typescript-eslint/no-unused-vars -- Les générateurs des plans fournis partagent des primitives de dessin. */
import * as THREE from 'three';
import { hullGrey, hullRed } from './hullPaint';
import extinguishers from './gourySafety.json';
import { gouryTankName } from './gouryTanks';
// Géométrie adaptée de goury-permis-3d.html. Coordonnées locales en mètres.

const WL = 2.95;                                                          // ligne de flottaison supposée (m au-dessus de la ligne de base)
const LEN = 30.62;
const Mx = p => (p - 70) * 0.01752, Mz = p => (p - 290) * 0.01752;       // px du plan « Pont principal » → m
const Sx = p => (p - 28) * 0.02415, Sz = p => (p - 199) * 0.02415;       // px du plan « Pont supérieur »
const Bx = p => (p - 65) * 0.0227,  Bz = p => (p - 220.5) * 0.0227;      // px du plan « Sous pont principal »
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const C = hex => new THREE.Color(hex).convertSRGBToLinear();
/* ── registre des pièces ── */
// Le marquage reste local au modèle, sans modifier le prototype de Three.js.
let CUR;
function PART(name, cat, deck) {
  CUR = { name, cat, deck, key: deck + '|' + name };
  return CUR;
}
class PartGroup extends THREE.Group {
  add(...nodes) {
    for (const node of nodes) if (CUR && !node.userData.part) node.userData.part = CUR;
    return super.add(...nodes);
  }
}
function interp(tab, x) {
  if (x <= tab[0][0]) return tab[0][1]; const n = tab.length; if (x >= tab[n - 1][0]) return tab[n - 1][1];
  let i = 1; while (tab[i][0] < x) i++; const a = tab[i - 1], b = tab[i]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
}
/* Contours relevés sur les plans (px → m) */
const HBM = [[70,190],[100,215],[130,235],[170,246],[1200,248],[1250,238],[1300,225],[1350,207],[1400,185],[1450,165],[1500,138],[1550,95],[1600,45],[1650,13],[1680,0]].map(([p, h]) => [Mx(p), h * 0.01752]);   // demi-largeur au pont principal
const HBS = [[28,150],[40,170],[60,176.5],[925,176.5],[1000,175],[1071,170],[1140,155],[1214,131],[1250,105],[1279,70],[1290,35],[1296,0]].map(([p, h]) => [Sx(p), h * 0.02415]);                                // demi-largeur au pont supérieur
const KEEL = [[0,3.04],[1.6,2.95],[2.95,2.79],[3.25,2.5],[3.75,1.0],[4.25,.04],[4.85,-.44],[6.65,-0.4],[8.9,-0.31],[11.1,-0.22],[13.3,-0.13],[15.6,-0.07],[17.8,0.02],[20,0.11],[22.2,0.2],[24.5,0.38],[25.6,0.65],[26.8,1.5],[27.9,2.65],[28.6,3.7]];   // quille (profil)
const Y_MAIN = 3.69, Y_SH = 6.47, Y_WD = 8.6, Y_WR = 11.2;                // pont principal · pont supérieur (shelter) · pont passerelle · toit de timonerie
// Profil et pont supérieur COPREXMA 568-10-06 B, dans le repère des
// maquettes. Le bord du gaillard rentre sous la lisse évasée de 1,20 m.
const SHEER = [[0,7.0],[12,6.92],[18,7.06],[22,7.49],[26,7.73],[LEN,8.24]];
const SHD = [[0,Y_SH],[22,Y_SH],[25.7,6.73],[29.42,7.12]];
const STEM = [[WL,27.32],[3.4,27.43],[3.7,27.56],[4.4,27.92],[5.3,28.5],[6.2,28.98],[7.12,29.42],[8.24,LEN]];
const stemX = y => interp(STEM, y);
const stationX = (x, y) => x <= 22 ? x : 22 + (x - 22) * (stemX(y) - 22) / (LEN - 22);
function stationY(x, height) {
  let y = height(x);
  for (let n = 0; n < 4; n++) y = height(stationX(x, y));
  return y;
}
const bAt = x => interp(HBS, x), keelY = x => interp(KEEL, x), sheerY = x => interp(SHEER, x), shdY = x => interp(SHD, x);
const FL_ER = 0.9;                                                         // plancher de la salle des machines
const FRAME = [[0, 0], [.1, .52], [.2, .78], [.3, .88], [.4, .94], [.5, .97], [.7, .995], [1, 1]];
const FULLNESS = [[0, 0], [3, 0], [5, .42], [6.5, .88], [9, 1], [19, 1], [22.9, .8], [26, 0]];
function hbAt(x, h) {                                                      // demi-largeur de la coque à la hauteur h
  if (x > 22) {
    // L'étrave se resserre sur l'axe à chaque hauteur. Le pavois s'évase
    // entre le contour intérieur du pont et le contour extérieur de la lisse.
    const u = clamp((x - 22) / (stemX(h) - 22), 0, 1);
    const lower = (1 - u ** 1.45) ** .86;
    const deck = Math.sqrt(1 - u ** 1.57);
    const rim = Math.sqrt(1 - u ** 2.85);
    const t = clamp((h - Y_MAIN) / (shdY(x) - Y_MAIN), 0, 1);
    const flare = clamp((h - shdY(x)) / (sheerY(x) - shdY(x)), 0, 1);
    return hbAt(22, h) * (lower * (1 - t) + deck * t + (rim - deck) * flare);
  }
  const m = interp(HBM, x), s = interp(HBS, x), ky = keelY(x);
  if (h >= Y_MAIN) { const t = clamp((h - Y_MAIN) / (Y_SH - Y_MAIN), 0, 1); return m + (s - m) * t; }
  // Le plan des formes AR-522-020 A (p. 22) présente un fond relativement
  // plat au maître-couple. Raccorder ces sections aux extrémités plus fines.
  const u = clamp((h - ky) / (Y_MAIN - ky), 0, 1);
  const mid = interp(FRAME, u), full = interp(FULLNESS, x);
  const width = Math.pow(u, .52) * (1 - full) + mid * full;
  return (m > .05 ? .22 : 0) + Math.max(m - .22, 0) * width;
}
const floorY = x => x < 5.0 ? 3.0 : (x < 12.5 ? FL_ER : (x < 22.9 ? 1.6 : 3.0));
const LEVELS = {
  full:    { label: 'Navire complet',                       cut: 30,      draw: null },
  wh:      { label: 'Pont passerelle (Wheelhouse deck)',    cut: Y_WD + 1.6,    draw: x => Y_WD,           plan: 'wh',      pick: Y_WD + 0.02 },
  shelter: { label: 'Pont supérieur (Shelter deck)',        cut: 8.3,     draw: x => shdY(x),        plan: 'shelter', pick: Y_SH + 0.02 },
  main:    { label: 'Pont principal (Main deck)',           cut: 6.3,     draw: x => Y_MAIN,         plan: 'main',    pick: Y_MAIN + 0.02 },
  below:   { label: 'Sous pont principal (Below main deck)', cut: 3.5,   draw: x => floorY(x),      plan: 'below',   pick: 1.0 }
};

/* ───────────────────────── textures procédurales ───────────────────────── */
function canvasTex(w, h, draw, srgb) { const c = globalThis.document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb !== false) t.encoding = THREE.sRGBEncoding; return t; }
const rnd = (() => { let a = 12345; return () => (a = (a * 1664525 + 1013904223) >>> 0) / 4294967296; })();
function platingTex() {                                                    // tôles : joints horizontaux / verticaux, cordons de soudure, légères salissures
  return canvasTex(512, 256, (x, w, h) => { x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { x.fillStyle = `rgba(${rnd() < .5 ? '30,40,50' : '255,255,255'},${(rnd() * .05).toFixed(3)})`; x.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 6, 1 + rnd() * 2); }
    for (let i = 0; i < 40; i++) { const g = x.createLinearGradient(0, 0, 0, h); x.fillStyle = `rgba(60,50,40,${(rnd() * .035).toFixed(3)})`; x.fillRect(rnd() * w, 0, 1 + rnd() * 3, h); }
    x.strokeStyle = 'rgba(25,35,45,.55)'; x.lineWidth = 2.2; x.beginPath(); x.moveTo(0, 1); x.lineTo(w, 1); x.moveTo(1, 0); x.lineTo(1, h); x.stroke();
    x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 1.2; x.beginPath(); x.moveTo(0, 4); x.lineTo(w, 4); x.moveTo(4, 0); x.lineTo(4, h); x.stroke();
    x.fillStyle = 'rgba(20,30,40,.28)'; for (let i = 8; i < w; i += 14) { x.beginPath(); x.arc(i, 9, 1.4, 0, 7); x.fill(); } for (let j = 8; j < h; j += 14) { x.beginPath(); x.arc(9, j, 1.4, 0, 7); x.fill(); } });
}
function gritTex() {                                                       // revêtement antidérapant
  return canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#e8ebee'; x.fillRect(0, 0, w, h); for (let i = 0; i < 9000; i++) { const v = 150 + rnd() * 105 | 0; x.fillStyle = `rgba(${v},${v},${v + 4},.55)`; x.fillRect(rnd() * w, rnd() * h, 1.6, 1.6); } });
}

function textTex(text, w, h, font, fg, bg) { return canvasTex(w, h, (x) => { if (bg) { x.fillStyle = bg; x.fillRect(0, 0, w, h); } x.fillStyle = fg; x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, w / 2, h / 2 + 2); }); }


function makeMaterials(clip) {
  let M_; const base = (color, o) => { o = Object.assign({}, o || {}); if (o.emissive != null && !o.emissive.isColor) o.emissive = C(o.emissive); return new THREE.MeshStandardMaterial(Object.assign({ color: C(color), roughness: .72, metalness: .1, envMapIntensity: .75, clippingPlanes: [clip], clipShadows: true }, o)); };
  const M0 = {
    green: base(0x2e9e5b), exit: base(0x1e9a55, { emissive: 0x0b3a1d, side: THREE.DoubleSide }), signR: base(0xc0392b, { emissive: 0x3a0a08 }),
    hull:  base(0x7f8c98), hullTop: base(0x24384f), brass: base(0xb08d3a, { metalness: .7 }), hullIn: base(0xb9c3cb, { side: THREE.DoubleSide }), inner: base(0xc4ced6, { side: THREE.BackSide }),
    under: base(hullRed), deck: base(0xaab5be, { side: THREE.DoubleSide, roughness: .9 }),
    white: base(0xeef2f4), steel: base(0x6c7a86, { metalness: .35 }), dark: base(0x2b3138), black: base(0x15181b, { metalness: .3 }),
    yellow: base(0xe9b82a), orange: base(0xe8742a), red: base(0xc0392b), glass: base(0x1f4968, { roughness: .08, metalness: .6, envMapIntensity: 1.3, transparent: true, opacity: .85 }),
    tyre: base(0x16191c, { roughness: 1 }), engine: base(0x5d7a8c, { metalness: .3 }), engineB: base(0x3f5463), item: base(0xcfd6dc), wall: base(0xe3e9ed, { side: THREE.DoubleSide }),
    wallLo: base(0xcad3da, { side: THREE.DoubleSide }), floor: base(0x9aa7b1, { side: THREE.DoubleSide, roughness: .95 }),
    prop: base(0xc89b3c, { metalness: .6, roughness: .4 }), screen: base(0x0f3d57, { roughness: .2, metalness: .3, emissive: 0x0b3350 }), pipe: base(0x8d9aa5, { metalness: .5 }),
    wood: base(0x9b7653), cushion: base(0x3f5a73, { roughness: .95 }), counter: base(0xd9d4c7), orangeL: base(0xe8742a, { roughness: .6 })
  };
  const plate = platingTex(), grit = gritTex();
  [M0.hull, M0.under, M0.hullTop].forEach(m => { m.map = plate; m.roughness = .55; m.metalness = .25; m.envMapIntensity = 1; });
  M0.deck.map = grit; M0.floor.map = grit; M0.tyre.roughness = .95; M0.black.roughness = .5; M0.steel.roughness = .38; M0.steel.metalness = .75; M0.pipe.roughness = .35; M0.pipe.metalness = .8; M0.prop.roughness = .3; M0.prop.metalness = .9;
  M0.white.roughness = .5; M0.white.envMapIntensity = .9; M0.engine.roughness = .45; M0.engine.metalness = .5; M0.engineB.roughness = .5; M0.engineB.metalness = .45; M0.orange.roughness = .45;
  return M0;
}

/* ───────────────────────── helpers de géométrie ───────────────────────── */
function polyShape(pts) { const s = new THREE.Shape(); pts.forEach((p, i) => i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1])); return s; }
function extrude(pts, y0, h, mat, parent) {                               // pts [[x,z]…] → prisme vertical
  if (pts.length < 3) return null; const shp = polyShape(pts.map(p => [p[0], -p[1]]));     // -z : l'axe Y du Shape devient -Z après rotation
  const geo = new THREE.ExtrudeGeometry(shp, { depth: Math.max(h, 0.01), bevelEnabled: false, curveSegments: 4 }); geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, mat); m.position.y = y0; m.castShadow = m.receiveShadow = true; parent.add(m); return m;
}
function box(M, w, h, d, x, y, z, parent, mat) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat || M.item); m.position.set(x, y + h / 2, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m; }
function cyl(M, r, h, x, y, z, parent, mat, seg, axis) { seg = Math.max(seg || 16, 16); const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg || 14), mat || M.item); m.position.set(x, y + (axis ? 0 : h / 2), z); if (axis === 'x') m.rotation.z = Math.PI / 2; if (axis === 'z') m.rotation.x = Math.PI / 2; m.castShadow = true; parent.add(m); return m; }
function beam(M, a, b, r, mat, parent) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length(); const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, L, 6), mat); m.position.copy(A).add(B).multiplyScalar(.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); m.castShadow = true; parent.add(m); return m; }
function wall(pts, y0, y1, th, mat, parent) {                              // cloison le long d'une polyligne [x,z,x,z,…]
  const pos = [], idx = []; let n = 0;
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const x1 = pts[i], z1 = pts[i + 1], x2 = pts[i + 2], z2 = pts[i + 3]; if (Math.hypot(x2 - x1, z2 - z1) < 0.01) continue;
    const ya = typeof y0 === 'function' ? y0(x1) : y0, yb = typeof y0 === 'function' ? y0(x2) : y0, yc = typeof y1 === 'function' ? y1(x1) : y1, yd = typeof y1 === 'function' ? y1(x2) : y1;
    pos.push(x1, ya, z1, x2, yb, z2, x2, yd, z2, x1, yc, z1); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); n += 4;
  }
  if (!n) return null; const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; parent.add(m); return m;
}

function wallSeg(g, mat, a, b, y0, y1, th, ops) {                           // cloison d'épaisseur th entre a et b [x,z] ; ops [[t0,t1,ySeuil,yLinteau]] (m le long du mur)
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.02) return; const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, ang = -Math.atan2(b[1] - a[1], b[0] - a[0]);
  const piece = (t0, t1, ya, yb) => { if (t1 - t0 < 0.005 || yb - ya < 0.005) return; const m = new THREE.Mesh(new THREE.BoxGeometry(t1 - t0, yb - ya, th), mat), tm = (t0 + t1) / 2; m.position.set(a[0] + ux * tm, (ya + yb) / 2, a[1] + uz * tm); m.rotation.y = ang; m.castShadow = m.receiveShadow = true; g.add(m); };
  let tt = 0; (ops || []).slice().sort((p, q) => p[0] - q[0]).forEach(o => { piece(tt, o[0], y0, y1); piece(o[0], o[1], y0, o[2]); piece(o[0], o[1], o[3], y1); tt = o[1]; }); piece(tt, L, y0, y1);
}

function mergeGroup(tg, mat) {                                           // fusionne les maillages d'un groupe (même matériau) en un seul
  const P = [], N = [], U = [], I = []; let off = 0; tg.updateMatrixWorld(true);
  tg.children.forEach(m => { if (!m.isMesh) return; const g2 = m.geometry.clone().applyMatrix4(m.matrixWorld), pa = g2.attributes.position, na = g2.attributes.normal, ua = g2.attributes.uv;
    for (let i = 0; i < pa.count; i++) { P.push(pa.getX(i), pa.getY(i), pa.getZ(i)); if (na) N.push(na.getX(i), na.getY(i), na.getZ(i)); U.push(ua ? ua.getX(i) : 0, ua ? ua.getY(i) : 0); }
    if (g2.index) for (let i = 0; i < g2.index.count; i++) I.push(g2.index.getX(i) + off); else for (let i = 0; i < pa.count; i++) I.push(i + off); off += pa.count; g2.dispose(); });
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); if (N.length) geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); geo.setIndex(I);
  const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; return m;
}
/* ───────────────────────── coque (tracée à partir du profil et des contours des 3 plans) ───────────────────────── */
function halfWidthAt(x, y) { return hbAt(Math.max(x, 0.02), y); }
// Photo de face BBTM et plan de profil. L'ancre est à poste dans l'axe,
// au-dessus des deux chaumards latéraux, sur la partie évasée du pavois.
function buildBowFittings(M, g) {
  PART('Ancre d’étrave', 'Mouillage & amarrage', 'hull');
  const y = 7.84, x = stemX(y);
  const recess = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), M.dark);
  recess.position.set(x + .01, y, 0);
  recess.rotation.z = -.79;
  recess.scale.set(.12, .32, .44);
  g.add(recess);
  cyl(M, .13, 1.08, x + .14, y, 0, g, M.black, 16, 'z');
  for (const sd of [-1, 1]) {
    PART('Ancre d’étrave', 'Mouillage & amarrage', 'hull');
    beam(M, [x + .16, y, sd * .46], [x - .14, y - .41, sd * .36], .09, M.black, g);
    box(M, .19, .23, .21, x - .12, y - .44, sd * .38, g, M.black).rotation.z = .61;
    PART('Chaumards avant ' + (sd < 0 ? 'bâbord' : 'tribord'), 'Mouillage & amarrage', 'hull');
    for (const [cx, cy] of [[24.44, 7.14], [28.43, 7.42]]) {
      const points = [], indices = [], vertices = [cx, cy, sd * (hbAt(cx, cy) + .035)];
      for (let i = 0; i < 20; i++) {
        const a = i * Math.PI / 10;
        const px = cx + .215 * Math.cos(a), py = cy + .135 * Math.sin(a);
        const p = new THREE.Vector3(px, py, sd * (hbAt(px, py) + .045));
        points.push(p);
        vertices.push(...p.toArray());
        indices.push(0, i + 1, (i + 1) % 20 + 1);
      }
      const face = new THREE.BufferGeometry();
      face.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
      face.setIndex(indices);
      face.computeVertexNormals();
      const dark = M.dark.clone();
      dark.side = THREE.DoubleSide;
      g.add(new THREE.Mesh(face, dark));
      g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, true), 20, .04, 6, true), M.white));
    }
  }
}

function buildForedeck(M, g) {
  const x = 25.02, y = shdY(x);
  PART('Guindeau', 'Mouillage & amarrage', 'shelter');
  box(M, 1.05, .18, 1.46, x, y - .03, -.22, g, M.steel);
  cyl(M, .095, 1.66, x, y + .55, -.22, g, M.dark, 16, 'z');
  for (const s of [-1, 1]) {
    box(M, .68, .47, .12, x, y + .14, -.22 + s * .43, g, M.engineB);
    cyl(M, .31, .23, x, y + .55, -.22 + s * .63, g, M.steel, 20, 'z');
    cyl(M, .37, .055, x, y + .55, -.22 + s * .76, g, M.dark, 20, 'z');
  }
  cyl(M, .32, .36, x, y + .55, 0, g, M.dark, 20, 'z');
  // Carré d'accès à tribord du guindeau sur les deux vues en plan.
  const hatchX = 25.8, hatchZ = .76, seat = shdY(hatchX);
  PART('Échappée de la plage avant', 'Écoutilles', 'shelter');
  box(M, .8, .47, .78, hatchX, seat - .05, hatchZ, g, M.white);
  box(M, .89, .055, .87, hatchX, seat + .42, hatchZ, g, M.dark);
  box(M, .87, .08, .85, hatchX, seat + .475, hatchZ, g, M.orange);
  for (const dz of [-.21, .21]) {
    cyl(M, .048, .17, hatchX + .43, seat + .5, hatchZ + dz, g, M.steel, 12, 'z');
    box(M, .065, .18, .07, hatchX - .42, seat + .32, hatchZ + dz, g, M.dark);
  }
  for (const dz of [-.125, .125]) cyl(M, .018, .075, hatchX - .15, seat + .55, hatchZ + dz, g, M.steel);
  cyl(M, .021, .28, hatchX - .15, seat + .625, hatchZ, g, M.steel, 12, 'z');
  PART('Échelle de l’échappée avant', 'Escaliers', 'main');
  for (const dz of [-.24, .24]) cyl(M, .025, seat - Y_MAIN, hatchX + .27, Y_MAIN, hatchZ + dz, g, M.steel);
  for (let i = 1; i <= 10; i++) cyl(M, .022, .48, hatchX + .27, Y_MAIN + i * .29, hatchZ, g, M.steel, 12, 'z');
  PART('Ligne de mouillage avant', 'Mouillage & amarrage', 'shelter');
  beam(M, [x, y + .84, 0], [29.93, 7.78, 0], .046, M.black, g);
  box(M, .29, .45, .32, 28.9, shdY(28.9) - .02, 0, g, M.dark);
  cyl(M, .14, .42, 28.9, 7.61, 0, g, M.steel, 16, 'z');
  for (const sd of [-1, 1]) {
    const side = sd < 0 ? 'bâbord' : 'tribord';
    PART('Bitte double avant ' + side, 'Mouillage & amarrage', 'shelter');
    const z = sd * 1.81;
    box(M, 1.14, .11, .38, 26, shdY(26) - .05, z, g, M.black).rotation.z = .09;
    for (const bx of [25.61, 26.39]) {
      cyl(M, .12, .44, bx, shdY(bx), z, g, M.dark, 14);
      cyl(M, .15, .045, bx, shdY(bx) + .44, z, g, M.black, 14);
    }
    PART('Renforts de pavois avant ' + side, 'Structure', 'shelter');
    for (const bx of [22.9, 23.8, 24.9, 26, 27, 27.8, 28.5]) {
      const base = shdY(bx), head = sheerY(bx) - .06;
      beam(M, [bx, base, sd * (hbAt(bx, base) - .11)], [bx, head, sd * (hbAt(bx, head) - .06)], .046, M.steel, g);
    }
  }
}

function buildHull(M) {
  PART('Coque', 'Structure', 'hull'); const g = new PartGroup(), xs = [];
  for (let x = 0; x < LEN; x += (x < 1.5 || x > 26 ? 0.25 : 0.5)) xs.push(x);
  xs.push(2.95, 3.25, 3.75, 4.25, 4.85, 29.95, 30.15, 30.31, 30.43, 30.53, 30.59, LEN);
  xs.push(5.4); xs.sort((p, q) => p - q);
  const SEG = [10, 1, 14, 1, 2], NR = SEG.reduce((p, q) => p + q, 0), R = [], pos = [], iA = [], iS = [], iC = [], iB = [], rowSeg = [];
  SEG.forEach((n, k) => { for (let t = 0; t < n; t++) rowSeg.push(k); });
  const tiers = x => {
    const bottom = stationX(x, WL);
    const ky = bottom <= 26.8 ? keelY(bottom) : 1.5 + (bottom - 26.8) * (WL - 1.5) / .52;
    const sh = stationY(x, sheerY);
    const deckEdge = stationY(x, shdY);
    const band = x < 5.4 ? sh - 1.15 : x <= 18 ? sh - .72 : x >= 22 ? deckEdge : sh - .72 - (x - 18) * .075;
    return [ky, WL + .75, WL + 1, band - .07, band, sh];
  };
  xs.forEach((x, i) => {
    const T = tiers(x);
    R[i] = [];
    function add(y) {
      const px = stationX(x, y);
      R[i].push(pos.length / 3);
      pos.push(px, y, hbAt(px, y));
    }
    SEG.forEach((n, k) => {
      for (let t = 0; t < n; t++) add(T[k] + (T[k + 1] - T[k]) * t / n);
    });
    add(T[5]);
  });
  const off = pos.length / 3; for (let k = 0; k < off; k++) pos.push(pos[3 * k], pos[3 * k + 1], -pos[3 * k + 2]);
  const pick = (k, x) => k === 0 ? iA : (k === 1 || k === 3) ? iS : k === 2 ? iC : (x < 5.4 ? iS : iB);
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < NR; j++) {
    const a = R[i][j], b = R[i + 1][j], c = R[i][j + 1], d = R[i + 1][j + 1], T = pick(rowSeg[j], (xs[i] + xs[i + 1]) / 2);
    T.push(a, b, c, b, d, c); T.push(a + off, c + off, b + off, b + off, c + off, d + off); }
  for (let i = 0; i < xs.length - 1; i++) iA.push(R[i][0], R[i][0] + off, R[i + 1][0], R[i][0] + off, R[i + 1][0] + off, R[i + 1][0]);       // fond
  for (let j = 0; j < NR; j++) { const a = R[0][j], c = R[0][j + 1], T = pick(rowSeg[j], 0); T.push(a, c, a + off, a + off, c, c + off); }      // tableau arrière
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  { const uv = []; for (let k = 0; k < pos.length; k += 3) uv.push(pos[k] / 2.4, pos[k + 1] / 2.4); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); }
  geo.setIndex(iA.concat(iS, iC, iB)); geo.addGroup(0, iA.length, 0); geo.addGroup(iA.length, iS.length, 1); geo.addGroup(iA.length + iS.length, iC.length, 2); geo.addGroup(iA.length + iS.length + iC.length, iB.length, 3); geo.computeVertexNormals();
  const mS = M.hullTop.clone(); mS.color.copy(M.white.color); const mC = M.hullTop.clone(); mC.color.set(C(hullGrey)); const mU = M.hullTop.clone(); mU.color.set(C(0xb7bdc2)); const hull = new THREE.Mesh(geo, [M.under, mS, mC, mU]); hull.castShadow = hull.receiveShadow = true; g.add(hull);
  const inner = new THREE.Mesh(geo, M.inner); g.add(inner);
  indexHullProbes(geo, [hull, inner]);
  // Les deux lisses suivent les mêmes couples que le bordé. Le bulbe
  // arrondi rejoint le brion en retrait sous le départ de l'étrave.
  PART('Liston de pavois', 'Structure', 'hull');
  for (const sd of [-1, 1]) {
    const pts = R.map(row => {
      const v = row[NR] * 3;
      return new THREE.Vector3(pos[v], pos[v + 1] + .02, sd * pos[v + 2]);
    });
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 78, .045, 6), M.dark));
  }
  PART('Bulbe d’étrave', 'Structure', 'hull');
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), M.under);
  bulb.scale.set(1.63, .82, .64);
  bulb.rotation.z = .32;
  bulb.position.set(26.97, 1.82, 0);
  bulb.castShadow = true;
  g.add(bulb);
  buildBowFittings(M, g);
  // nervures du pavois arrière (tôle ondulée blanche)
  PART('Pavois arrière (nervures)', 'Structure', 'hull'); [-1, 1].forEach(sd => { for (let x = 0.4; x < 5.3; x += 0.42) { const yc = sheerY(x) - 0.58; box(M, 0.07, 1.1, 0.045, x, yc - 0.55, sd * (hbAt(x, yc) + 0.02), g, M.steel); } });
  // bande jaune verticale (repère d’embarquement) de part et d’autre, vers x = 9,9 m
  [-1, 1].forEach(sd => { PART('Bande jaune de coque ' + (sd < 0 ? 'bâbord' : 'tribord'), 'Structure', 'hull'); const x0 = 9.7, x1 = 10.1, ya = WL - 0.5, yb = sheerY(9.9) - 0.05, N = 14, pos = [], idx = [];
    for (let k = 0; k <= N; k++) { const y = ya + (yb - ya) * k / N, z = sd * (hbAt(9.9, y) + 0.015); pos.push(x0, y, z, x1, y, z); }
    for (let k = 0; k < N; k++) { const o = k * 2; if (sd > 0) idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); else idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const mt = M.yellow.clone(); mt.color.set(C(0xe6a800)); mt.clippingPlanes = M.hull.clippingPlanes; mt.polygonOffset = true; mt.polygonOffsetFactor = -2; mt.polygonOffsetUnits = -2; const m = new THREE.Mesh(geo, mt); m.renderOrder = 3; g.add(m); });
  // hublots de coque (plan de profil : x = 15,4 · 18,7 · 23,2 · 24,2 m)
  [-1, 1].forEach(sd => { PART('Hublots de coque ' + (sd < 0 ? 'bâbord' : 'tribord'), 'Fenêtres & portes', 'hull'); [15.4, 18.7, 23.2, 24.2].forEach(x => { const y = 5.4, z = sd * (hbAt(x, y) + 0.012);
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 20), M.steel); r.rotation.x = Math.PI / 2; r.position.set(x, y, z); g.add(r);
    const gl = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.06, 20), M.black); gl.rotation.x = Math.PI / 2; gl.position.set(x, y, z + sd * 0.005); g.add(gl); }); });
  // pare-battage (tribord) et bouée
  PART('Pare-battage tribord', 'Mouillage & amarrage', 'hull'); [3.3, 9.5, 12.6, 27.4].forEach(x => { const yt = sheerY(x) - 0.1, z = hbAt(x, yt - 0.9) + 0.18, h = x > 26 ? 1.0 : 0.9;
    cyl(M, 0.17, h, x, yt - h - 0.15, z, g, M.white, 16); const s1 = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8), M.white); s1.position.set(x, yt - h - 0.15, z); g.add(s1); const s2 = s1.clone(); s2.position.y = yt - 0.15; g.add(s2); beam(M, [x, yt + 0.05, z - 0.14], [x, yt - 0.18, z], 0.012, M.black, g); });
  PART('Bouée de repérage rouge', 'Sauvetage', 'hull'); { const x = 17.4, yt = sheerY(x) - 0.1, z = hbAt(x, yt - 0.9) + 0.3; const bs = new THREE.Mesh(new THREE.SphereGeometry(0.34, 18, 12), M.red); bs.position.set(x, yt - 0.9, z); g.add(bs); beam(M, [x, yt + 0.05, z - 0.25], [x, yt - 0.6, z], 0.012, M.black, g); }
  return g;
}
function outlinePts(tab, x0, x1, step) {                                  // contour fermé (tribord puis bâbord) d'une table de demi-largeurs
  const up = [], dn = []; for (let x = x0; x < x1 - 0.01; x += step) { const w = Math.max(interp(tab, x) - 0.06, 0.02); up.push([x, w]); dn.push([x, -w]); }
  const w1 = Math.max(interp(tab, x1) - 0.06, 0.02); up.push([x1, w1]); dn.push([x1, -w1]); return up.concat(dn.reverse());
}
function plate(M, pts, y, th, holes, mat, parent) {                       // plaque de pont extrudée avec trous rectangulaires [x0,x1,z0,z1]
  const shp = polyShape(pts.map(p => [p[0], -p[1]])); (holes || []).forEach(h => { const p = new THREE.Path(); p.moveTo(h[0], -h[2]); p.lineTo(h[1], -h[2]); p.lineTo(h[1], -h[3]); p.lineTo(h[0], -h[3]); p.lineTo(h[0], -h[2]); shp.holes.push(p); });
  const geo = new THREE.ExtrudeGeometry(shp, { depth: th, bevelEnabled: false, curveSegments: 4 }); geo.rotateX(-Math.PI / 2);
  { const p = geo.attributes.position, uv = geo.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 1.6, p.getZ(i) / 1.6); }
  const m = new THREE.Mesh(geo, mat); m.position.y = y; m.castShadow = m.receiveShadow = true; parent.add(m); return m;
}
function buildDecks(M) {
  const g = { main: new PartGroup(), shelter: new PartGroup(), wh: new PartGroup(), below: new PartGroup(), fore: new PartGroup() };
  const mk = (pts) => pts.map(p => [p[0], p[1] * 0.985]);
  const mainOutline = HBM.filter(([x]) => x < 22);
  for (let i = 0; i <= 30; i++) {
    const x = 22 + i * (stemX(Y_MAIN) - 22) / 30;
    mainOutline.push([x, hbAt(x, Y_MAIN)]);
  }
  PART('Pont principal (tôle de pont)', 'Structure', 'main'); plate(M, mk(outlinePts(mainOutline, 0, stemX(Y_MAIN), 0.32)), Y_MAIN - 0.1, 0.1, [[12.93, 14.28, -0.68, 0.68], [5.1, 6.0, -3.2, -1.7]], M.deck, g.main);
  PART('Pont supérieur (tôle de pont)', 'Structure', 'shelter'); plate(M, mk(outlinePts(HBS, 0, 22.0, 0.45)), Y_SH - 0.1, 0.1, [[12.95, 14.45, -0.75, 0.75], [4.1, 5.9, -2.0, 2.0]], M.deck, g.shelter);
  PART('Gaillard / pont de la plage avant', 'Structure', 'shelter');
  // Même courbe sur la rive du pont et sur la base du pavois.
  const positions = [], indices = [], uv = [];
  for (let i = 0; i <= 40; i++) {
    const x = 22 + 7.42 * Math.sin(i * Math.PI / 80);
    const y = shdY(x), width = hbAt(x, y);
    for (const z of [-width, width]) {
      positions.push(x, y, z);
      uv.push(x / 1.6, z / 1.6);
    }
    const a = i * 2;
    if (i) indices.push(a - 2, a - 1, a, a - 1, a + 1, a);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const surface = new THREE.Mesh(geo, M.deck);
  surface.receiveShadow = surface.castShadow = true;
  g.fore.add(surface);
  PART('Pont passerelle (toit des emménagements)', 'Structure', 'wh'); plate(M, mk(outlinePts(HBS, 14.9, 20.55, 0.4)), Y_WD - 0.1, 0.1, [[17.7, 18.7, 2.5, 3.7]], M.deck, g.wh);
  // Le plan distingue la façade de timonerie, la casquette et le bord
  // du pont. La coursive relie les deux passavants devant les vitrages.
  PART('Coursive avant de la timonerie', 'Structure', 'wh');
  const edge = [[21.58, -4.13], [22.04, -2.52], [22.04, 2.52], [21.58, 4.13]];
  plate(M, [[20.55, -4.13], ...edge, [20.55, 4.13]], Y_WD - .1, .1, [], M.deck, g.wh);
  const rail = (parent, y, points) => {
    points.forEach(([x, z], i) => {
      cyl(M, .024, 1.15, x, y, z, parent, M.white);
      if (!i) return;
      const [a, b] = points[i - 1];
      for (const h of [.58, 1.15]) beam(M, [a, y + h, b], [x, y + h, z], .021, M.white, parent);
    });
  };
  PART('Garde-corps de la coursive', 'Structure', 'wh');
  const sideRail = s => [15.1, 16.25, 17.45, 19.65, 20.6].map(x => [x, s * 4.11]);
  rail(g.wh, Y_WD, [...sideRail(-1), [21.54, -4.11], [22, -2.52], [22, -1.26],
    [22, 0], [22, 1.26], [22, 2.52], [21.54, 4.11], ...sideRail(1).reverse()]);
  PART('Lisses au droit des bouées du pont supérieur', 'Structure', 'shelter');
  for (const s of [-1, 1]) rail(g.shelter, Y_SH, [6.8, 7.6, 9.0, 10.1].map(x => [x, s * 4.11]));
  // plancher de la salle des machines et du compartiment arrière
  PART('Plancher de la salle des machines', 'Structure', 'below'); plate(M, [[5.05, -2.1], [12.45, -2.1], [12.45, 2.1], [5.05, 2.1]], FL_ER - 0.08, 0.08, [[6.6, 10.5, -0.95, 0.95]], M.floor, g.below);
  return g;
}

/* ───────────────────────── aménagements du pont principal (cloisons relevées sur le plan, mobilier indicatif) ───────────────────────── */
const ROOMS = [   // [nom, x0px, y0px, x1px, y1px] sur le plan « Pont principal »
  ['Atelier machine', 70, 44, 445, 190], ['Local barre', 70, 190, 470, 392], ['Cambuse froide', 70, 392, 180, 485], ['Cambuse sèche', 70, 485, 360, 540], ['Échappée machine', 360, 440, 470, 540],
  ['Salle de travail', 470, 44, 940, 540], ['Vestiaire', 940, 44, 1060, 240], ['Cabine 3 pers. bâbord', 1060, 44, 1180, 190], ['Cabine 2 pers.', 1180, 44, 1430, 190],
  ['Cabine du capitaine', 1270, 190, 1430, 330], ['Cuisine', 940, 240, 1240, 480], ['Carré', 940, 380, 1240, 480], ['Escalier tribord', 940, 480, 1240, 540], ['Coursive', 1230, 325, 1430, 375],
  ['Cabine 3 pers. tribord', 1270, 375, 1430, 500], ['Sanitaires', 1430, 190, 1545, 480], ['Magasin avant', 1545, 190, 1700, 400]
];
function roomOf(x, z) { for (const r of ROOMS) { const x0 = Mx(r[1]), x1 = Mx(r[3]), z0 = Mz(r[2]), z1 = Mz(r[4]); if (x >= x0 - 0.05 && x <= x1 + 0.05 && z >= z0 - 0.05 && z <= z1 + 0.05) return r[0]; } return 'Divers'; }
function buildInterior(M) {
  const G = { main: new PartGroup(), shelter: new PartGroup(), stairs: new PartGroup() }, g = G.main;
  const H = 2.55, y0 = Y_MAIN;
  /* ═══ bloc habitation (x ≥ 930 px) : cloisons relevées à la main sur le plan, avec portes ═══ */
  { const SC = 0.01752, doorLeaf = (grp, a, b, th) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = Math.atan2(b[1] - a[1], b[0] - a[0]); const m = new THREE.Mesh(new THREE.BoxGeometry(L * 0.96, 2.0, 0.04), M.counter); m.geometry.translate(L * 0.48, 1.0, 0); const hg = new PartGroup(); hg.position.set(a[0], y0, a[1]); const dl = Math.sin(ang + 1.25) * a[1] <= Math.sin(ang - 1.25) * a[1] ? 1.25 : -1.25; hg.rotation.y = -ang - dl; hg.add(m); m.castShadow = true; grp.add(hg); };
    const GRP = {};
    // W(nom de local, x0,y0,x1,y1 en px plan, épaisseur, [[g0,g1],…] = ouvertures de porte le long du mur en px)
    const W = (nm, x0, y0, x1, y1, th, gaps) => { const g1 = GRP[nm] = GRP[nm] || { tg: new PartGroup(), dg: new PartGroup() }; const horiz = Math.abs(y1 - y0) < Math.abs(x1 - x0);
      const clampZ = (x, z) => { const lim = Math.min(hbAt(Mx(x), Y_MAIN), hbAt(Mx(x), Y_MAIN + H)) - .12; return clamp(z, -lim, lim); };
      const A = [Mx(x0), clampZ(x0, Mz(y0))], B = [Mx(x1), clampZ(x1, Mz(y1))], L = Math.hypot(B[0] - A[0], B[1] - A[1]); if (L < 0.2) return;
      const ops = (gaps || []).map(([a, b]) => { const s0 = horiz ? x0 : y0; return [(a - s0) * SC, (b - s0) * SC, y0 + 0, y0 + 2.0]; }).map(o => [o[0], o[1], Y_MAIN - 0.0, Y_MAIN + 2.0]);
      wallSeg(g1.tg, M.wall, A, B, Y_MAIN, Y_MAIN + H, th, ops);
      ops.forEach(o => { const ux = (B[0] - A[0]) / L, uz = (B[1] - A[1]) / L; doorLeaf(g1.dg, [A[0] + ux * o[0], A[1] + uz * o[0]], [A[0] + ux * o[1], A[1] + uz * o[1]]); }); };
    const T = 0.14, N = 0.08;
    // cuisine / carré : enceinte fermée (mur arrière derrière la plaque de cuisson), intérieur totalement ouvert
    W('Cuisine & carré', 941, 233, 1229, 233, T, [[1037, 1077]]);
    W('Cuisine & carré', 941, 233, 941, 545, T, [[445, 500]]);          // + porte vers la salle de travail
    W('Cuisine & carré', 1229, 233, 1229, 545, T, []);
    W('Cuisine & carré', 941, 477, 1100, 477, T, [[951, 985]]);        // fermeture côté escalier (porte de l'escalier)
    // arrière du pont principal : seuls les locaux fermés du plan (la salle de travail est un pont ouvert)
    W('Atelier machine', 70, 191, 472, 191, N, [[200, 228]]); W('Atelier machine', 472, 44, 472, 191, T, [[88, 136]]);
    W('Local barre', 70, 397, 472, 397, N, []); W('Local barre', 472, 191, 472, 397, T, [[330, 378]]);
    W('Cambuse froide', 75, 398, 178, 398, T, []); W('Cambuse froide', 178, 398, 178, 500, T, [[404, 436]]);
    W('Cambuse sèche', 178, 482, 350, 482, N, [[265, 325]]); W('Échappée machine', 350, 482, 350, 540, N, []); W('Échappée machine', 472, 397, 472, 540, T, []);
    // vestiaire & escalier bâbord
    W('Vestiaire', 941, 93, 941, 233, T, [[190, 225]]); W('Vestiaire', 941, 93, 1018, 93, N, []); W('Vestiaire', 1018, 50, 1018, 233, T, [[197, 227]]);
    // cabines bâbord et coursive
    W('Cabines bâbord', 1018, 191, 1425, 191, T, [[1135, 1167], [1238, 1268]]);
    W('Cabines bâbord', 1175, 50, 1175, 191, T, []); W('Cabines bâbord', 1330, 90, 1330, 191, N, []);
    W('Cabines bâbord', 1335, 98, 1375, 98, N, []); W('Cabines bâbord', 1335, 138, 1375, 138, N, []); W('Cabines bâbord', 1375, 98, 1375, 138, N, []);
    W('Cabine du capitaine', 1273, 191, 1273, 325, T, []); W('Cabine du capitaine', 1273, 325, 1425, 325, T, [[1393, 1425]]);
    W('Coursive', 1229, 368, 1488, 368, T, [[1388, 1425]]); W('Coursive', 1273, 368, 1273, 483, N, []); W('Coursive', 1229, 483, 1273, 483, T, []);
    // sanitaires, douches, magasin
    W('Sanitaires', 1427, 125, 1427, 455, T, [[335, 367]]); W('Sanitaires', 1427, 230, 1540, 230, T, [[1488, 1530]]);
    W('Sanitaires', 1540, 230, 1540, 400, T, []); W('Sanitaires', 1488, 350, 1540, 350, T, []); W('Sanitaires', 1488, 350, 1488, 425, T, []);
    W('Sanitaires', 1332, 140, 1332, 191, N, []); W('Sanitaires', 1480, 150, 1480, 230, N, []);
    Object.keys(GRP).forEach(nm => { PART('Cloisons – ' + nm, 'Cloisons', 'main'); g.add(mergeGroup(GRP[nm].tg, M.wall)); PART('Portes – ' + nm, 'Portes', 'main'); g.add(GRP[nm].dg); }); }
  // parois extérieures du local « Atelier / local barre » : cloison transversale de la salle de travail (ligne pleine)
  /* ─ mobilier ─ */
  const R = (px0, py0, px1, py1) => [Mx(px0), Mx(px1), Mz(py0), Mz(py1)];
  const bx = (nm, cat, r, y, h, mat) => { PART(nm, cat, 'main'); return box(M, r[1] - r[0], h, r[3] - r[2], (r[0] + r[1]) / 2, y0 + y, (r[2] + r[3]) / 2, g, mat || M.item); };
  bx('Machine-outil (atelier)', 'Machines', R(120, 98, 255, 132), 0, 0.95, M.engineB); bx('Établi de l’atelier', 'Machines', R(120, 130, 200, 152), 0, 0.9, M.wood);
  const dayTank = bx(gouryTankName('80-P'), 'Capacités', R(250, 148, 330, 190), 0, 1.15, M.orange);
  tankPlate(g, dayTank.userData.part, '80-P', dayTank.position.x, y0 + 1.16, dayTank.position.z);
  bx('Réservoir 497 L · plan de sécurité, fluide non précisé', 'Capacités', R(86, 142, 150, 188), 0, 0.9, M.orange);
  [130, 153, 177].forEach((py, i) => { PART('Pompe d’assèchement n°' + (i + 1), 'Machines', 'main'); cyl(M, 0.28, 0.5, Mx(427), y0, Mz(py), g, M.engine, 22); cyl(M, 0.12, 0.28, Mx(427), y0 + 0.5, Mz(py), g, M.pipe, 14); });
  PART('Servomoteur de gouverne (local barre)', 'Propulsion', 'main'); [272, 308].forEach(py => { cyl(M, 0.18, 0.5, Mx(205), y0, Mz(py), g, M.dark, 18); box(M, 0.9, 0.12, 0.14, Mx(150), y0 + 0.35, Mz(py), g, M.steel); });
  bx('Caisson de lisse (local barre)', 'Structure', R(240, 175, 266, 405), 0, 1.0, M.floor);
  PART('Escalier de la salle des machines (descente)', 'Escaliers', 'main'); { const x0 = Mx(362), x1 = Mx(408), z0 = Mz(105), z1 = Mz(185); const n = 12; for (let i = 0; i < n; i++) box(M, (x1 - x0) / n, 0.06, z1 - z0, x0 + (i + 0.5) * (x1 - x0) / n, Y_MAIN - 0.2 - i * 0.22, (z0 + z1) / 2, G.stairs, M.steel); }
  // panneaux d'accès machine (surbaux)
  [[707, 128, 765, 188, 'bâbord'], [707, 398, 765, 458, 'tribord']].forEach(([a, b, c, d, nm]) => { PART('Panneau d’accès machine ' + nm, 'Écoutilles', 'main'); const r = R(a, b, c, d); box(M, r[1] - r[0], 0.15, r[3] - r[2], (r[0] + r[1]) / 2, y0, (r[2] + r[3]) / 2, g, M.steel); box(M, r[1] - r[0] - 0.1, 0.03, r[3] - r[2] - 0.1, (r[0] + r[1]) / 2, y0 + 0.15, (r[2] + r[3]) / 2, g, M.orange); });
  PART('Panneau de cale à poisson (1350×1350)', 'Écoutilles', 'main'); { const r = R(805, 250, 890, 335); box(M, 1.5, 0.15, 1.5, (r[0] + r[1]) / 2, y0, (r[2] + r[3]) / 2, g, M.steel); box(M, 1.34, 0.04, 1.34, (r[0] + r[1]) / 2, y0 + 0.15, (r[2] + r[3]) / 2, g, M.orange); }
  // cuisine & carré
  bx('Plaque de cuisson', 'Sanitaires & cuisine', R(948, 312, 990, 350), 0, 0.9, M.dark); bx('Évier de la cuisine', 'Sanitaires & cuisine', R(948, 280, 972, 302), 0, 0.9, M.steel);
  bx('Comptoir de la cuisine', 'Sanitaires & cuisine', R(1082, 285, 1185, 300), 0, 0.92, M.counter); bx('Table de la cuisine', 'Mobilier', R(1105, 428, 1162, 466), 0, 0.75, M.wood);
  bx('Banquette du carré (L)', 'Mobilier', R(1078, 380, 1210, 416), 0, 0.45, M.cushion); bx('Banquette du carré (côté tribord)', 'Mobilier', R(1180, 416, 1210, 515), 0, 0.45, M.cushion);
  bx('Réfrigérateur / congélateur', 'Sanitaires & cuisine', R(1142, 488, 1212, 518), 0, 1.8, M.white);
  [1100, 1133, 1165].forEach((px, i) => { PART('Tabouret de cuisine n°' + (i + 1), 'Mobilier', 'main'); cyl(M, 0.2, 0.5, Mx(px), y0, Mz(340), g, M.cushion, 14); });
  // cabines : couchettes (0,75 × 1,95)
  const bunk = (nm, px, py, px1, py1) => {
    PART(nm, 'Cabines', 'main');
    const [x0, x1, z0, z1] = R(px, py, px1, py1), depth = z1 - z0;
    const limit = Math.min(hbAt(x0, y0), hbAt(x1, y0)) - depth / 2 - .09;
    const z = clamp((z0 + z1) / 2, -limit, limit);
    box(M, x1 - x0, .4, depth, (x0 + x1) / 2, y0 + .25, z, g, M.cushion);
    box(M, x1 - x0 + .04, .22, depth + .04, (x0 + x1) / 2, y0, z, g, M.wood);
  };
  bunk('Couchette 1 – cabine 3 pers. bâbord', 1068, 130, 1105, 190); bunk('Couchette 2 – cabine 3 pers. bâbord', 1112, 130, 1150, 190); bunk('Couchette 3 – cabine 3 pers. bâbord', 1068, 56, 1105, 118);
  bunk('Couchette 1 – cabine 2 pers.', 1290, 60, 1330, 120); bunk('Couchette 2 – cabine 2 pers.', 1290, 125, 1330, 185);
  bunk('Couchette du capitaine', 1285, 300, 1425, 318); bunk('Couchette 1 – cabine 3 pers. tribord', 1280, 382, 1330, 405); bunk('Couchette 2 – cabine 3 pers. tribord', 1335, 400, 1385, 430); bunk('Couchette 3 – cabine 3 pers. tribord', 1370, 448, 1420, 485);
  bx('Bureau du capitaine', 'Cabines', R(1295, 200, 1415, 222), 0, 0.75, M.wood); bx('Armoire / vestiaire', 'Cabines', R(945, 100, 1015, 200), 0, 2.0, M.wood);
  // sanitaires
  [[1448, 150, 'WC 1'], [1500, 185, 'WC 2'], [1435, 262, 'Lavabo / douche 1'], [1440, 330, 'Lavabo / douche 2']].forEach(([px, py, nm]) => { PART(nm, 'Sanitaires & cuisine', 'main'); box(M, 0.4, 0.4, 0.5, Mx(px), y0, Mz(py), g, M.white); });
  bx('Douche (cabine 2 pers.)', 'Sanitaires & cuisine', R(1340, 98, 1375, 132), 0, 2.0, M.white);
  // escalier tribord (montée vers le pont supérieur)
  PART('Escalier tribord (pont principal → pont supérieur)', 'Escaliers', 'main'); { const x0 = Mx(990), x1 = Mx(1125), z0 = Mz(487), z1 = Mz(525), n = 15; for (let i = 0; i < n; i++) box(M, (x1 - x0) / n, 0.05, z1 - z0, x0 + (i + 0.5) * (x1 - x0) / n, y0 + 0.2 + i * 0.17, (z0 + z1) / 2, G.stairs, M.steel); }
  PART('Escalier bâbord (pont principal → pont supérieur)', 'Escaliers', 'main'); { const x0 = Mx(945), x1 = Mx(1050), z0 = Mz(50), z1 = Mz(100), n = 12; for (let i = 0; i < n; i++) box(M, (x1 - x0) / n, 0.05, z1 - z0, x0 + (i + 0.5) * (x1 - x0) / n, y0 + 0.2 + i * 0.2, (z0 + z1) / 2, G.stairs, M.steel); }
  // local CO₂ (bâbord, Safety Plan « CO2 ROOM ») : bouteilles
  PART('Local CO₂ – batterie fixe de bouteilles', 'Sécurité incendie', 'main');
  for (let i = 0; i < 8; i++) cyl(M, 0.11, 1.4, 5.94 + Math.floor(i / 4) * 0.25, y0, -2.94 + (i % 4) * 0.28, g, M.red, 14);
  /* ═══ pont supérieur : cloisons du château (relevées sur le plan) ═══ */
  const gs = G.shelter, Hs = Y_WD - Y_SH - 0.05; PART('Cloisons du château (pont supérieur)', 'Cloisons', 'shelter'); const tg = new PartGroup();
  { const SH = Hs, sw = (ax, ay, bx, by, gaps) => { const A = [Sx(ax), Sz(ay)], B = [Sx(bx), Sz(by)], L = Math.hypot(B[0] - A[0], B[1] - A[1]), horiz = Math.abs(by - ay) < Math.abs(bx - ax); const ops = (gaps || []).map(([p, q]) => { const s0 = horiz ? ax : ay; return [(p - s0) * 0.02415, (q - s0) * 0.02415, Y_SH, Y_SH + 2.0]; }); wallSeg(tg, M.wall, A, B, Y_SH, Y_SH + Math.min(SH, 2.4), 0.12, ops);
      ops.forEach(o => { const ux = (B[0] - A[0]) / L, uz = (B[1] - A[1]) / L, a0 = [A[0] + ux * o[0], A[1] + uz * o[0]], w = o[1] - o[0]; const m = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, 2.0, 0.04), M.counter); m.geometry.translate(w * 0.48, 1.0, 0); const hg = new PartGroup(); hg.position.set(a0[0], Y_SH, a0[1]); hg.rotation.y = -Math.atan2(B[1] - A[1], B[0] - A[0]) - 1.25; hg.add(m); tg.add(hg); }); };
    // sas d'escalier bâbord (pont supérieur → passerelle) et escalier tribord
    sw(645, 29, 712, 29, []); sw(645, 62, 712, 62, [[660, 690]]); sw(645, 29, 645, 62, []); sw(712, 29, 712, 62, []);
    sw(701, 285, 811, 285, []); sw(811, 285, 811, 375, []); sw(701, 285, 701, 375, [[300, 335]]); }
  return G;
}

/* ───────────────────────── sous pont principal : machines, capacités, cale, cloisons ───────────────────────── */
function bulkheadAt(M, x, nm, g) {
  PART(nm, 'Cloisons étanches', 'below'); const ys = []; for (let y = keelY(x) + 0.02; y <= Y_MAIN; y += 0.25) ys.push(y); ys.push(Y_MAIN);
  const pts = ys.map(y => [hbAt(x, y) - .12, y]).concat(ys.slice().reverse().map(y => [-(hbAt(x, y) - .12), y]));
  const shp = polyShape(pts), geo = new THREE.ExtrudeGeometry(shp, { depth: 0.1, bevelEnabled: false }); geo.rotateY(Math.PI / 2);
  const m = new THREE.Mesh(geo, M.wallLo); m.position.x = x - 0.05; m.castShadow = m.receiveShadow = true; g.add(m);
}
// En coupe, le code reste lisible et sélectionnable même pour les quatre
// caisses sous le plancher. La plaque renvoie à la même pièce que le volume.
function tankPlate(g, part, code, x, y, z, background = '#653c1d') {
  const compact = /^(10|55|65)-/.test(code);
  const label = new THREE.Mesh(new THREE.PlaneGeometry(compact ? .88 : 1.12, .43),
    new THREE.MeshBasicMaterial({ map: textTex(code, 240, 92, 'bold 77px Arial', '#fff', background) }));
  label.rotation.x = -Math.PI / 2;
  label.position.set(x, y, z);
  label.userData.part = part;
  part.labelAnchor = { x, y, z };
  g.add(label);
}
// Sections longitudinales. Les limites extérieures suivent la carène à chaque
// hauteur, y compris au fond et aux extrémités. Ce ne sont pas des tables de jauge.
function tank(M, g, name, color, x0, x1, bottom, top, side, inner, outer) {
  const part = PART(name, 'Capacités', 'below');
  const mat = new THREE.MeshStandardMaterial({ color: C(color), transparent: true, opacity: .42, roughness: .5,
    depthWrite: false, clippingPlanes: M.hull.clippingPlanes, clipShadows: true });
  const vertices = [], indices = [];
  const count = Math.ceil((x1 - x0) / .25);
  for (let i = 0; i <= count; i++) {
    const t = i / count, x = x0 + (x1 - x0) * t;
    const low = Math.max(bottom, keelY(x) + .29);
    const limit = Array.isArray(outer) ? outer[0] + (outer[1] - outer[0]) * t : outer;
    const inset = typeof inner === 'function' ? inner(x) : inner;
    const row = [];
    for (const y of [low, (low + top) / 2, top]) {
      const w = Math.min(limit, hbAt(x, y) - .16);
      row.push([x, y, side > 0 ? inset : -w], [x, y, side < 0 ? -inset : w]);
    }
    const a = i * 6;
    for (const point of row) vertices.push(...point);
    if (!i) continue;
    for (const [j, k] of [[0, 1], [1, 3], [3, 5], [5, 4], [4, 2], [2, 0]]) {
      indices.push(a - 6 + j, a + j, a + k, a - 6 + j, a + k, a - 6 + k);
    }
  }
  for (const a of [0, 2]) {
    indices.push(a, a + 1, a + 3, a, a + 3, a + 2);
    const b = count * 6 + a;
    indices.push(b, b + 3, b + 1, b, b + 2, b + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  g.add(new THREE.Mesh(geo, mat));
  g.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 28),
    new THREE.LineBasicMaterial({ color: C(color), clippingPlanes: M.hull.clippingPlanes })));
  return part;
}
function buildBelow(M) {
  const g = new PartGroup(), fe = FL_ER;
  [4.99, 12.48, 22.9].forEach((x, i) => bulkheadAt(M, x, ['Cloison étanche A-60 – arrière machine', 'Cloison étanche A-60 – machine / cale', 'Cloison étanche – cale / pic avant'][i], g));
  // Ligne d'arbre dégagée sous la voûte, d'après le profil 568-10-06 B.
  const shaftY = 1.32, shaftX = 2.28;
  PART('Arbre d’hélice', 'Propulsion', 'below');
  cyl(M, .145, 3.58, 4.07, shaftY, 0, g, M.steel, 20, 'x');
  cyl(M, .28, 1.08, 3.43, shaftY, 0, g, M.under, 20, 'x');
  PART('Hélice', 'Propulsion', 'below');
  cyl(M, .245, .59, shaftX, shaftY, 0, g, M.prop, 24, 'x');
  const blade = new THREE.Shape();
  blade.moveTo(.12, -.08);
  blade.bezierCurveTo(.68, -.42, 1.15, -.26, 1.19, .08);
  blade.bezierCurveTo(1.2, .38, 1.01, .58, .77, .44);
  blade.bezierCurveTo(.55, .32, .35, .15, .12, .09);
  blade.closePath();
  const vane = new THREE.ExtrudeGeometry(blade, { depth: .055, bevelEnabled: false, curveSegments: 8 });
  vane.rotateY(Math.PI / 2);
  vane.rotateZ(.61);
  for (let i = 0; i < 4; i++) {
    const mesh = new THREE.Mesh(vane, M.prop);
    mesh.position.set(shaftX, shaftY, 0);
    mesh.rotation.x = i * Math.PI / 2 + .47;
    g.add(mesh);
  }
  // Les deux lèvres et la virole translucide laissent les pales lisibles
  // de profil sans masquer le diamètre de la tuyère.
  PART('Tuyère Kort', 'Propulsion', 'below');
  const sleeve = M.under.clone();
  Object.assign(sleeve, { side: THREE.DoubleSide, transparent: true, opacity: .20, depthWrite: false });
  const duct = new THREE.Mesh(new THREE.CylinderGeometry(1.32, 1.3, .92, 40, 1, true), sleeve);
  duct.rotation.z = Math.PI / 2;
  duct.position.set(shaftX, shaftY, 0);
  g.add(duct);
  for (const side of [-1, 1]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.31, .06, 8, 40), M.under);
    rim.rotation.y = Math.PI / 2;
    rim.position.set(shaftX + side * .46, shaftY, 0);
    g.add(rim);
  }
  box(M, 1.14, .3, .34, shaftX, 2.65, 0, g, M.under);
  PART('Safran', 'Propulsion', 'below');
  extrude([[.15,-.035],[1.1,-.15],[1.46,-.08],[1.52,0],[1.46,.08],[1.1,.15],[.15,.035]], -.16, 2.66, M.under, g);
  box(M, 1.19, .08, .26, .85, 2.5, 0, g, M.under);
  PART('Mèche de safran', 'Propulsion', 'below');
  cyl(M, .14, .64, 1.08, 2.5, 0, g, M.steel, 16);
  PART('Talon de quille', 'Structure', 'below');
  beam(M, [.92, -.28, 0], [4.85, -.39, 0], .105, M.under, g);
  cyl(M, .155, .18, 1.08, -.3, 0, g, M.dark, 16);
  // ─ moteur principal ─
  const NM = 'moteur principal', cx = 8.5, L = 3.2, W = 1.5, h = 1.15;
  PART('Châssis – ' + NM, 'Machines', 'below'); box(M, L, 0.28, W + 0.2, cx, fe + 0.02, 0, g, M.engineB);
  PART('Bloc – ' + NM, 'Machines', 'below'); box(M, L * 0.82, h * 0.55, W * 0.8, cx - 0.1, fe + 0.3, 0, g, M.engine);
  PART('Culasses & collecteurs – ' + NM, 'Machines', 'below'); box(M, L * 0.7, h * 0.34, W * 0.66, cx - 0.1, fe + 0.3 + h * 0.55, 0, g, M.engineB);
  PART('Volant / accouplement – ' + NM, 'Machines', 'below'); cyl(M, W * 0.42, 0.22, cx - L * 0.5 - 0.1, fe + 0.75, 0, g, M.dark, 24, 'x');
  PART('Turbocompresseur – ' + NM, 'Machines', 'below'); cyl(M, 0.2, 0.46, cx - 0.6, fe + 0.3 + h * 0.9, -0.4, g, M.pipe, 24, 'z'); cyl(M, 0.13, 0.35, cx - 0.6, fe + 0.3 + h * 0.9 + 0.1, 0.0, g, M.pipe, 20);
  PART('Filtres & décanteurs – ' + NM, 'Machines', 'below'); [-0.8, 0, 0.8].forEach(f => cyl(M, 0.1, 0.45, cx + f, fe + 0.3, 0.88, g, M.orange, 18));
  PART('Réducteur-inverseur', 'Propulsion', 'below'); box(M, 1.25, 1.05, 1.0, 5.85, fe + 0.05, 0, g, M.engineB); cyl(M, 0.3, 0.25, 5.2, 1.5, 0, g, M.steel, 20, 'x');
  PART('Prise de force / pompes d’engrenage', 'Machines', 'below'); box(M, 1.3, 0.9, 0.95, 11.4, fe + 0.05, 0, g, M.engine); cyl(M, 0.25, 0.4, 12.2, fe + 0.5, 0, g, M.steel, 18, 'x');
  PART('Ligne d’échappement', 'Machines', 'below');
  beam(M, [7.7, fe + 1.95, -.4], [5.2, fe + 1.95, 0], .13, M.pipe, g);
  beam(M, [5.2, fe + 1.95, 0], [4.1, fe + 1.95, 0], .13, M.pipe, g);
  beam(M, [4.1, fe + 1.95, 0], [4.1, 3.6, 0], .13, M.pipe, g);
  PART('Groupe électrogène auxiliaire', 'Machines', 'below'); { const z = 2.15; box(M, 2.8, 0.2, 0.9, 8.95, fe + 0.0, z, g, M.engineB); box(M, 1.8, 0.8, 0.75, 8.5, fe + 0.2, z, g, M.engine); cyl(M, 0.32, 0.9, 9.9, fe + 0.5, z, g, M.engineB, 20, 'x'); }
  PART('Centrale hydraulique', 'Machines', 'below'); box(M, .82, .50, .85, 11.85, 1.41, 1.81, g, M.orange);
  PART('Pompe d’assèchement (machine)', 'Machines', 'below'); box(M, 0.5, 0.3, 0.4, 7.6, fe, -2.3, g, M.engineB); cyl(M, 0.14, 0.34, 7.6, fe + 0.3, -2.3, g, M.pipe, 14);
  PART('Échelle de descente machine', 'Escaliers', 'below'); for (let i = 0; i < 10; i++) box(M, 0.06, 0.04, 0.55, 5.5, fe + 0.25 + i * 0.28, -2.4, g, M.steel);
  // Le plan 568-10-06 B situe les cloisons. Les volumes, eux, sont lus dans
  // les tables 568-10-08 B, indépendamment des dimensions graphiques.
  const fuel = 0x8b5a2b, water = 0x2f7fb8, oil = 0xb47c24;
  const capacity = (code, color, ...shape) => tank(M, g, gouryTankName(code), color, ...shape);
  const port = capacity('25-P', fuel, 23, 25.32, .62, 3.48, -1, .05, 1.10);
  const starboard = capacity('20-S', fuel, 23, 25.32, .62, 3.48, 1, .05, 3.2);
  tankPlate(g, port, '25-P', 24.16, 3.49, -.58);
  tankPlate(g, starboard, '20-S', 24.16, 3.49, 1.02);
  const waste = capacity('28-P', 0x6b6b6b, 23, 25.32, 2.74, 3.48, -1, 1.16, 3.2);
  tankPlate(g, waste, '28-P', 23.88, 3.49, -1.73, '#434c59');
  const service = capacity('55-S', oil, 11.34, 12.39, 1.41, 3.18, 1, 2.30, 3.87);
  tankPlate(g, service, '55-S', 11.86, 3.19, 3.09, '#754710');
  // À l’arrière, les deux réserves 65 occupent l’évidement des 60 près de l’axe.
  const sternInset = x => x < 3.68 ? .16 : 1.05;
  for (const [side, letter] of [[-1, 'P'], [1, 'S']]) {
    const forward = capacity('30-' + letter, fuel, 17.48, 22.82, .25, 1.38, side, .06, [3.45, 1.85]);
    const aft = capacity('40-' + letter, fuel, 12.62, 17.40, .15, 1.13, side, .06, 3.45);
    const stern = capacity('60-' + letter, fuel, 2.47, 4.9, 2.05, 3.48, side, sternInset, 4.05);
    const reserve = capacity('65-' + letter, oil, 3.98, 4.90, 1.95, 3.48, side, .16, 1.00);
    const transom = capacity('70-' + letter, fuel, .10, 2.39, 2.70, 3.48, side, .13, 4.05);
    const fresh = capacity('50-' + letter, water, 6.95, 12.4, .39, 1.39, side, 1.48, 4.05);
    tankPlate(g, forward, '30-' + letter, 19.75, 1.99, side * 1.1);
    tankPlate(g, aft, '40-' + letter, 15.85, 1.99, side * 1.1);
    tankPlate(g, stern, '60-' + letter, 3.70, 3.49, side * 2.1);
    tankPlate(g, reserve, '65-' + letter, 4.44, 3.49, side * .56, '#754710');
    tankPlate(g, transom, '70-' + letter, 1.25, 3.49, side * 1.8);
    tankPlate(g, fresh, '50-' + letter, 9.40, 1.41, side * 2.91, '#075786');
    // Le plan signale du ballast autour de 10-C, sans autre jauge identifiée.
    tank(M, g, 'Zone de ballast du plan · sans capacité distincte établie', 0x3aa17a, 25.4, 26.87, 2.58, 3.48, side, .43, 1.85);
  }
  const peak = capacity('10-C', water, 25.4, 26.38, 1.0, 3.48, 0, 0, .36);
  tankPlate(g, peak, '10-C', 25.89, 3.49, 0, '#075786');
  // ─ cale à poisson ─
  PART('Cale à poisson – plancher', 'Cale à poisson', 'below'); box(M, 10.2, 0.1, 5.0, 17.7, 1.5, 0, g, M.white);
  PART('Cale à poisson – parois isolées', 'Cale à poisson', 'below'); [[-2.55], [2.55]].forEach(([z]) => box(M, 10.2, 2.3, 0.1, 17.7, 1.55, z, g, M.white)); box(M, 0.1, 2.3, 5.0, 12.7, 1.55, 0, g, M.white); box(M, 0.1, 2.3, 5.0, 22.7, 1.55, 0, g, M.white);
  PART('Cale à poisson – bacs / caillebotis', 'Cale à poisson', 'below'); for (let i = 0; i < 5; i++) for (let k = 0; k < 2; k++) box(M, 1.8, 0.35, 1.9, 13.9 + i * 1.95, 1.62, -1.1 + k * 2.2, g, M.item);
  // ─ pic avant : ancre / chaînes ─
  PART('Puits à chaînes', 'Mouillage & amarrage', 'below');
  for (const side of [-1, 1]) cyl(M, .15, .81, 26.73, 2.69, side * .21, g, M.dark, 18);
  PART('Hélice d’étrave', 'Propulsion', 'below');
  cyl(M, .32, 1.46, 26, 1.98, 0, g, M.steel, 20, 'z');
  return g;
}

/* ───────────────────────── pont supérieur, château, passerelle, mât ───────────────────────── */
function buildShelter(M) {
  const g = new PartGroup(), y = Y_SH, ry = Y_SH + 0.0;
  // château (emménagements) : parois extérieures, portes
  PART('Château – parois extérieures', 'Structure', 'shelter'); { const tg = new PartGroup(), h = Y_WD - Y_SH - 0.1;
    [-1, 1].forEach(sd => { const a = [14.9, sd * (hbAt(14.9, Y_SH + 1) - 0.1)], b = [21.7, sd * (hbAt(21.7, Y_SH + 1) - 0.1)]; wallSeg(g, M.white, a, b, y, y + h, 0.12, [[0.7, 1.7, y + 2.0, y + h]]); });
    wallSeg(g, M.white, [14.9, -hbAt(14.9, Y_SH + 1) + 0.1], [14.9, hbAt(14.9, Y_SH + 1) - 0.1], y, y + h, 0.14, [[3.6, 4.6, y + 2.05, y + h]]);
    wallSeg(g, M.white, [21.7, -hbAt(21.7, Y_SH + 1) + 0.1], [21.7, hbAt(21.7, Y_SH + 1) - 0.1], y, y + h, 0.14, [[3.9, 4.9, y + 2.05, y + h]]);
    // hublots
    [-1, 1].forEach(sd => [16.6, 17.6, 18.6, 19.6, 20.6].forEach(x => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 20), M.glass); m.rotation.x = Math.PI / 2; m.position.set(x, y + 1.35, sd * (hbAt(x, Y_SH + 1) - 0.04)); g.add(m); })); }
  // arche arrière jaune (relevé sur photos) : 2 colonnes (embase carrée + fût cylindrique), poutre transversale avec passerelle à garde-corps,
  // bras à échelle sur la colonne tribord se terminant par une poutre en console (SWL 7 t) et une plateforme à garde-corps
  // Le plan donne 3,40 m aux embases. Le fût et la traverse sont déportés
  // vers le tableau, le bras supérieur est incliné vers l'avant.
  const baseX = 3.40, shaftX = 3.31, XC = 3.11, ZC = 2.92, headX = 4.77;
  PART('Portique arrière (A-frame)', 'Apparaux de pont', 'shelter'); {
    const Y = M.yellow;
    Y.color.set(C(0xe3a300));
    const P = (x, h, z) => [x, y + h, z];
    const bb = (a, b, w, d, mat) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), dv = B.clone().sub(A), L = dv.length(); const m = new THREE.Mesh(new THREE.BoxGeometry(w, L, d), mat); m.position.copy(A).add(B).multiplyScalar(.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dv.normalize()); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
    const rail = (x0, z0, x1, z1, h0, hs) => { hs.forEach(h => beam(M, P(x0, h0 + h, z0), P(x1, h0 + h, z1), 0.025, Y, g)); };
    [-1, 1].forEach(sd => { const z = sd * ZC;
      box(M, 1, 2, .8, baseX, y, z, g, Y);
      box(M, 1.05, .1, .9, baseX, y + 2, z, g, Y);
      cyl(M, .4, 1.7, shaftX, y + 2.1, z, g, Y, 24);
      box(M, 1, .3, 1, shaftX, y + 3.8, z, g, Y);
      // Feu sur la face intérieure du fût.
      cyl(M, 0.1, 0.18, shaftX, y + 2.2, z - sd * .39, g, M.white, 12); });
    box(M, 1.1, 0.75, 5.6, XC, y + 2.85, 0, g, Y); box(M, 1.9, 0.06, 5.6, XC, y + 3.6, 0, g, M.steel);                                         // poutre transversale + caillebotis de la passerelle
    for (let k = -2; k <= 2; k++) { const z = k * 0.9; if (Math.abs(z) > 2.0) continue; beam(M, P(XC - 0.95, 3.66, z), P(XC - 0.95, 4.66, z), 0.03, Y, g); beam(M, P(XC + 0.95, 3.66, z), P(XC + 0.95, 4.66, z), 0.03, Y, g); }
    rail(XC - 0.95, -2.1, XC - 0.95, 2.1, 3.66, [0.5, 1.0]); rail(XC + 0.95, -2.1, XC + 0.95, 2.1, 3.66, [0.5, 1.0]);                                // garde-corps arrière / avant
    // projecteur + poteau sur la colonne bâbord, poulie noire pendante
    cyl(M, 0.04, 0.9, XC, y + 4.1, -ZC, g, M.black, 8); box(M, 0.28, 0.36, 0.14, XC, y + 5.0, -ZC, g, M.black); box(M, 0.2, 0.26, 0.04, XC, y + 5.04, -ZC - 0.1, g, M.white);
    // bras tribord : fût incliné vers l'axe + poutre en console + plateforme de tête
    bb(P(shaftX, 3.9, ZC), P(headX, 6.3, ZC - 0.55), 0.8, 0.85, Y); box(M, 0.95, 0.25, 1.0, shaftX, y + 3.9, ZC - 0.02, g, Y);
    box(M, 0.7, 0.7, 2.6, headX, y + 5.8, ZC - 1.35, g, Y); [0.45, 0.9].forEach(d => box(M, 0.12, 0.34, 0.12, headX, y + 5.46, ZC - 1 - d, g, M.black));
    box(M, 1.7, 0.06, 3.2, headX, y + 6.5, ZC - 1.0, g, M.steel); [[-0.8, .32], [0.8, .32], [0.8, 3.52], [-0.8, 3.52]].forEach(([dx, z]) => beam(M, P(headX + dx, 6.5, z), P(headX + dx, 7.55, z), 0.03, Y, g));
    [0.5, 1.05].forEach(h => { const e = 6.5 + h, z0 = ZC - 1.0 - 1.6, z1 = ZC - 1.0 + 1.6; beam(M, P(headX - 0.8, e, z0), P(headX + 0.8, e, z0), 0.025, Y, g); beam(M, P(headX - 0.8, e, z1), P(headX + 0.8, e, z1), 0.025, Y, g); beam(M, P(headX - 0.8, e, z0), P(headX - 0.8, e, z1), 0.025, Y, g); beam(M, P(headX + 0.8, e, z0), P(headX + 0.8, e, z1), 0.025, Y, g); });
    box(M, 0.34, 0.42, 0.16, headX + 0.2, y + 7.55, ZC - 2.4, g, M.black); box(M, 0.22, 0.3, 0.04, headX + 0.2, y + 7.6, ZC - 2.5, g, M.white);   // projecteur de tête
    // échelle sur la face arrière du bras
    const rung = (t, dz) => P(shaftX - .49 + (headX - shaftX) * t, 3.95 + 2.6 * t, ZC + dz - .55 * t);
    for (const dz of [-.2, .2]) beam(M, rung(0, dz), rung(1, dz), .025, Y, g);
    for (let k = 0; k < 9; k++) beam(M, rung((k + .5) / 9, -.2), rung((k + .5) / 9, .2), .02, Y, g);
    // lisses de garde-corps jaunes devant chaque colonne (sur le pont)
    [-1, 1].forEach(sd => { const z = sd * (ZC - 1.35); beam(M, P(XC + 0.95, 0, z), P(XC + 0.95, 1.0, z), 0.03, Y, g); beam(M, P(XC + 0.95, 1.0, z), P(XC + 1.7, 1.0, z), 0.03, Y, g); beam(M, P(XC + 1.7, 1.0, z), P(XC + 1.7, 0, z), 0.03, Y, g); });
    // projecteurs de poupe
    [-1, 1].forEach(sd => { const x = 1.9, z = sd * 3.5; cyl(M, 0.06, 3.0, x, y, z, g, Y, 12); box(M, 0.3, 0.26, 0.36, x, y + 3.0, z, g, M.black); box(M, 0.05, 0.2, 0.28, x + 0.16, y + 3.04, z, g, M.white); }); }
  PART('Poulie & croc du portique', 'Apparaux de pont', 'shelter'); {
    const hookX = 2.39, t = new THREE.Mesh(new THREE.CylinderGeometry(.27, .27, .14, 20), M.black);
    t.rotation.z = Math.PI / 2;
    t.position.set(hookX, y + 3.2, -ZC + .4);
    g.add(t);
    box(M, 0.08, 0.3, 0.16, hookX, y + 3.35, -ZC + 0.4, g, M.steel); cyl(M, 0.012, 0.8, hookX, y + 2.2, -ZC + 0.4, g, M.black, 6); box(M, 0.16, 0.24, 0.1, hookX, y + 1.95, -ZC + 0.4, g, M.steel); }
  PART('Capot machine (pont supérieur)', 'Écoutilles', 'shelter'); box(M, 1.7, 0.1, 3.9, 5.0, y, 0, g, M.steel); box(M, 1.2, 0.03, 3.4, 5.0, y + 0.1, 0, g, M.orange);
  [-1, 1].forEach(sd => { PART('Bitte de poupe ' + (sd < 0 ? 'bâbord' : 'tribord'), 'Mouillage & amarrage', 'shelter'); const x = 1.9, z = sd * 3.45; cyl(M, 0.13, 0.5, x, y, z, g, M.black, 14); cyl(M, 0.13, 0.5, x + 0.4, y, z, g, M.black, 14); box(M, 0.8, 0.06, 0.4, x + 0.2, y, z, g, M.black);
    PART('Chaumard de poupe ' + (sd < 0 ? 'bâbord' : 'tribord'), 'Mouillage & amarrage', 'shelter'); box(M, 0.5, 0.3, 0.3, 0.7, y + 0.5, sd * 3.7, g, M.dark); });
  PART('Panneau de débarque 1500×1500', 'Écoutilles', 'shelter'); box(M, 1.7, 0.15, 1.7, 13.7, y, 0, g, M.steel); box(M, 1.5, 0.04, 1.5, 13.7, y + 0.15, 0, g, M.orange);
  // embarcation de sauvetage (semi-rigide orange à bande noire, hors-bord noir, suspendue au bossoir blanc) – tribord
  const bx = 12.3, bz = 2.95, boatY = Y_WD, eyeHeight = 1.75;
  PART('Embarcation de sauvetage (rescue boat)', 'Sauvetage', 'wh'); { const cm = (c, o) => { const m = (o || M.orange).clone(); m.color.set(C(c)); m.clippingPlanes = (o || M.orange).clippingPlanes; return m; };
    const mT = cm(0xe0501c), mH = cm(0x8d949a, M.steel), mF = cm(0x4a4f55, M.steel), mB = cm(0x1b1e21, M.black), mS = cm(0x2f64b8, M.steel);
    const rb = new PartGroup(); rb.position.set(bx, boatY, bz);
    const U = [-2.0, -0.8, 0.5, 1.3, 1.85, 2.12], WD = [0.62, 0.64, 0.6, 0.45, 0.2, 0.0], hw = u => { for (let i = 0; i < U.length - 1; i++) if (u <= U[i + 1]) return WD[i] + (WD[i + 1] - WD[i]) * (u - U[i]) / (U[i + 1] - U[i]); return 0; };
    const path = (k, dy, dz) => { const pts = []; U.forEach((u, i) => pts.push(new THREE.Vector3(u, 0.62 + dy, -(WD[i] * k + dz) * (i === U.length - 1 ? 0 : 1)))); for (let i = U.length - 2; i >= 0; i--) pts.push(new THREE.Vector3(U[i], 0.62 + dy, (WD[i] * k + dz))); return new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.3); };
    const tube = (cv, r, mat) => { const m = new THREE.Mesh(new THREE.TubeGeometry(cv, 90, r, 14, false), mat); m.castShadow = true; rb.add(m); return m; };
    tube(path(1, 0, 0), 0.23, mT); tube(path(1.07, -0.14, 0.03), 0.075, mB); tube(path(1.0, 0.24, 0.06), 0.012, mB);                                      // boudin orange + bande noire + main courante
    [-1, 1].forEach(sd => { const c = new THREE.Mesh(new THREE.SphereGeometry(0.23, 14, 10), mT); c.position.set(-2.0, 0.62, sd * 0.62); rb.add(c); const pad = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.02), M.white); pad.position.set(0.4, 0.7, sd * 0.865); rb.add(pad); });
    // coque en V (gris) : loft de stations
    { const pos = [], idx = [], us = []; for (let u = -2.0; u <= 2.1; u += 0.15) us.push(Math.min(u, 2.1)); us.forEach(u => { const w = Math.max(hw(u), 0.01), yk = 0.02 + Math.max(0, u - 0.2) * 0.3; pos.push(u, 0.58, -w, u, yk, 0, u, 0.58, w); });
      for (let i = 0; i < us.length - 1; i++) { const o = i * 3, n = o + 3; idx.push(o, n, o + 1, n, n + 1, o + 1, o + 1, n + 1, o + 2, n + 1, n + 2, o + 2); }
      const gm = new THREE.BufferGeometry(); gm.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); gm.setIndex(idx); gm.computeVertexNormals(); const mm = mH.clone(); mm.side = THREE.DoubleSide; mm.clippingPlanes = mH.clippingPlanes; const hm = new THREE.Mesh(gm, mm); hm.castShadow = true; rb.add(hm); }
    const fl = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.03, 0.95), mF); fl.position.set(-0.1, 0.55, 0); rb.add(fl);                                      // plancher
    const tr = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.55, 1.3), mH); tr.position.set(-1.98, 0.3, 0); rb.add(tr);                                      // tableau arrière
    const sb = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.26, 0.95), mF); sb.position.set(-0.55, 0.68, 0); rb.add(sb);                                    // banc
    const cs = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.55), mB); cs.position.set(0.55, 0.82, 0); rb.add(cs); const ws = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.3, 0.5), M.glass); ws.position.set(0.82, 1.2, 0); ws.rotation.z = -0.35; rb.add(ws);   // console + pare-brise
    // hors-bord noir
    const ob = (w, h, d, x, yy, z, m) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); q.position.set(x, yy, z); q.castShadow = true; rb.add(q); return q; };
    ob(0.14, 0.45, 0.42, -2.08, 0.82, 0, mB); ob(0.5, 0.5, 0.34, -2.34, 1.12, 0, mB); ob(0.52, 0.12, 0.36, -2.34, 1.42, 0, mF); ob(0.2, 0.62, 0.17, -2.36, 0.62, 0, mB); const pr = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.04, 14), mF); pr.rotation.z = Math.PI / 2; pr.position.set(-2.4, 0.22, 0); rb.add(pr); ob(0.2, 0.08, 0.02, -2.34, 1.15, 0.18, cm(0xc0201c, M.red));
    // élingue de levage (4 brins bleus) + œil
    const eye = new THREE.Vector3(0, eyeHeight, 0); [[-1.2, -0.58], [-1.2, 0.58], [1.1, -0.45], [1.1, 0.45]].forEach(([u, z]) => { const A = new THREE.Vector3(u, 0.85, z), d = new THREE.Vector3().subVectors(eye, A), L = d.length(), m = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, L, 6), mS); m.position.copy(A).add(eye).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); rb.add(m); });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.02, 8, 16), M.steel); ring.position.copy(eye); rb.add(ring);
    g.add(rb); }
  // Le canot est suspendu à tribord, au niveau passerelle. Le berceau
  // reste sous la quille. La grue de travail à bâbord est indépendante.
  PART('Berceau de l’embarcation', 'Sauvetage', 'wh');
  for (const z of [bz - .58, bz + .58]) {
    beam(M, [10.55, boatY - .33, z], [15.15, boatY - .33, z], .06, M.steel, g);
    beam(M, [10.65, y, z], [10.65, boatY - .33, z], .045, M.steel, g);
    beam(M, [12.1, y, z], [14.95, boatY - .33, z], .055, M.steel, g);
  }
  for (const f of [-1.4, 0, 1.4]) box(M, .13, .1, 1.26, bx + f, boatY - .31, bz, g, M.steel);
  PART('Bossoir de mise à l’eau de l’embarcation', 'Sauvetage', 'wh');
  {
    const foot = 15.15, head = boatY + 3.03, pivot = boatY + 1.67;
    box(M, .44, .1, .48, foot, boatY, bz, g, M.steel);
    cyl(M, .16, 1.65, foot, boatY, bz, g, M.white);
    beam(M, [foot, pivot, bz], [bx, head, bz], .12, M.white, g);
    beam(M, [foot, boatY + .85, bz], [bx + .07, head, bz], .06, M.white, g);
    cyl(M, .14, .21, bx, head, bz, g, M.steel, 16, 'z');
    beam(M, [bx, head, bz], [bx, boatY + eyeHeight + .1, bz], .016, M.black, g);
    box(M, .10, .12, .09, bx, boatY + eyeHeight + .08, bz, g, M.steel);
  }
  // Échelles d’embarquement au droit de la vedette, à l’extérieur du bordé.
  [-1, 1].forEach(sd => {
    PART('Échelle d’embarquement ' + (sd < 0 ? 'bâbord' : 'tribord'), 'Sauvetage', 'shelter');
    const x = 11.66, z = sd * (hbAt(x, Y_SH) + 0.1);
    [-0.2, 0.2].forEach(d => {
      beam(M, [x + d, y + 0.9, z], [x + d, y - 1.8, z + sd * 0.05], 0.015, M.black, g);
      beam(M, [x + d, y + 0.9, z], [x + d, y, z - sd * 0.24], 0.015, M.black, g);
    });
    for (let k = 0; k < 8; k++) box(M, 0.5, 0.03, 0.12, x, y + 0.7 - k * 0.32, z + sd * 0.02, g, M.wood);
  });
  // treuils d'amarrage / de pont (portique transversal)
  [[-2.45, 'bâbord'], [0, 'central'], [2.45, 'tribord']].forEach(([z, nm]) => { PART('Treuil de pont ' + nm, 'Apparaux de pont', 'shelter'); const x = 21.0; box(M, 1.3, 0.55, 1.1, x, y, z, g, M.engineB); cyl(M, 0.38, 1.0, x, y + 0.55, z, g, M.orange, 24, 'z'); cyl(M, 0.5, 0.06, x, y + 0.55, z - 0.55, g, M.steel, 24, 'z'); cyl(M, 0.5, 0.06, x, y + 0.55, z + 0.55, g, M.steel, 24, 'z'); });
  PART('Poutre transversale des treuils', 'Apparaux de pont', 'shelter'); cyl(M, 0.1, 5.6, 21.0, y + 0.45, 0, g, M.steel, 12, 'z');
  buildForedeck(M, g);
  return g;
}
// Profil COPREXMA 568-10-06 B et vue BBTM de face. L'inclinaison commence
// au-dessus de l'allège pour garder les passages et points d'appui du pont.
function bridgeWindows(M, g, outline) {
  const sill = Y_WD + 1, head = Y_WD + 2.15;
  // Trois baies de face, dont la baie centrale plus large, et deux par pan coupé.
  // Les montants latéraux symétriques laissent libres les supports des bouées.
  const panes = [
    [0, .25, .50, .75, 1], [0, .25, .54, .75, 1], [0, .50, 1],
    [0, .27, .73, 1], [0, .50, 1], [0, .25, .46, .75, 1],
  ];
  const cube = new THREE.BoxGeometry(1, 1, 1);
  for (let i = 0; i < panes.length; i++) {
    const [xa, za] = outline[i], [xb, zb] = outline[i + 1];
    const length = Math.hypot(xb - xa, zb - za);
    const nx = (za - zb) / length, nz = (xb - xa) / length;
    function panel(left, right, bottom, top, depth, material) {
      // Une face inclinée ne peut pas servir d'appui sur toute sa boîte englobante.
      const geometry = new THREE.BufferGeometry().copy(cube);
      const pos = geometry.attributes.position;
      for (let j = 0; j < pos.count; j++) {
        const t = pos.getX(j) < 0 ? left : right;
        const y = pos.getY(j) < 0 ? bottom : top;
        const flare = Math.min(1, (y - sill) / (head - sill));
        const x = xa + t * (xb - xa), z = za + t * (zb - za);
        const offset = pos.getZ(j) * depth;
        pos.setXYZ(j, x + (x - 17.4) * 0.09 * flare + nx * offset, y,
          z * (1 + 0.035 * flare) + nz * offset);
      }
      geometry.computeVertexNormals();
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = mesh.receiveShadow = true;
      g.add(mesh);
    }
    const edges = panes[i];
    const half = .055 / length;
    PART('Timonerie – vitrage', 'Fenêtres & portes', 'wh');
    for (let k = 1; k < edges.length; k++) panel(edges[k - 1] + half, edges[k] - half, sill, head, .05, M.glass);
    PART('Timonerie – montants & bandeau haut', 'Structure', 'wh');
    edges.forEach(t => panel(Math.max(0, t - half), Math.min(1, t + half), sill, head, .115, M.white));
    panel(0, 1, head, Y_WD + 2.4, .14, M.white);
  }
}

function buildBridge(M) {
  const g = new PartGroup(), y = Y_WD, h = 2.4;
  // timonerie : plan avec pans coupés à l'avant
  const P = [[16.2, -3.45], [16.2, 3.45], [20.07, 3.45], [20.55, 1.55], [20.55, -1.55], [20.07, -3.45], [16.2, -3.45]];
  PART('Timonerie – parois pleines', 'Structure', 'wh'); for (let i = 0; i < P.length - 1; i++) wallSeg(g, M.white, P[i], P[i + 1], y, y + 1.0, 0.14, i === 1 ? [] : (i === 0 ? [[1.2, 2.2, y, y + 1.0]] : (i === 4 ? [] : (i === 5 ? [[0.8, 1.8, y, y + 1.0]] : []))));
  bridgeWindows(M, g, P);
  PART('Timonerie – toit', 'Structure', 'wh');
  const roof = [[15.8, -3.8], [15.8, 3.8], [21.55, 3.8], [22.1, 1.7], [22.1, -1.7], [21.55, -3.8]];
  const cap = extrude(roof, y + h, Y_WR + 0.14 - y - h, M.orangeL, g);
  const top = cap.geometry.attributes.position;
  for (let i = 0; i < top.count; i++) {
    if (top.getY(i) > .01) top.setXYZ(i, 19 + (top.getX(i) - 19) * .93, top.getY(i), top.getZ(i) * .94);
  }
  cap.geometry.computeVertexNormals();
  PART('Garde-corps du toit de timonerie', 'Structure', 'wh');
  const rail = roof.map(([x, z]) => [19 + (x - 19) * .9, z * .92]);
  // Réserver à l'arrière les deux dégagements des radeaux existants.
  rail.forEach(([x, z], i) => {
    const [endX, endZ] = rail[(i + 1) % rail.length];
    if (i === 0) return;
    const count = Math.ceil(Math.hypot(x - endX, z - endZ) / 1.55);
    const base = Y_WR + .14;
    for (let k = 0; k < count; k++) cyl(M, .02, .87, x + (endX - x) * k / count, base, z + (endZ - z) * k / count, g, M.white);
    if (i === rail.length - 1) cyl(M, .02, .87, endX, base, endZ, g, M.white);
    for (const height of [.44, .87]) beam(M, [x, base + height, z], [endX, base + height, endZ], .022, M.white, g);
  });
  PART('Porte de la timonerie bâbord', 'Fenêtres & portes', 'wh'); box(M, 0.9, 1.9, 0.06, 16.5 + 0.0, y, -3.45, g, M.glass);
  // poste de conduite
  PART('Console de navigation (avant)', 'Timonerie – poste de conduite', 'wh'); box(M, 0.68, 1.0, 2.56, 19.85, y, 0, g, M.dark); [-.96, -.32, .32, .96].forEach((z, i) => { const s = box(M, 0.05, 0.5, .58, 19.68, y + 1.0 + (i % 2) * 0.02, z, g, M.screen); s.rotation.z = -0.35; });
  PART('Siège du commandant', 'Timonerie – poste de conduite', 'wh'); cyl(M, 0.08, 0.5, 18.95, y, 0.0, g, M.steel, 12); box(M, 0.55, 0.12, 0.55, 18.95, y + 0.5, 0, g, M.cushion); box(M, 0.1, 0.6, 0.55, 18.7, y + 0.6, 0, g, M.cushion);
  PART('Siège de veille', 'Timonerie – poste de conduite', 'wh'); [-1.6, 1.6].forEach(z => { cyl(M, 0.08, 0.5, 18.95, y, z, g, M.steel, 12); box(M, 0.5, 0.12, 0.5, 18.95, y + 0.5, z, g, M.cushion); });
  PART('Table à cartes', 'Mobilier', 'wh'); box(M, 1.6, 0.9, 0.9, 17.2, y, 2.8, g, M.wood);
  PART('Pupitre de commandes de pont (arrière)', 'Timonerie – poste de conduite', 'wh'); box(M, 0.6, 1.0, 2.2, 16.9, y, -1.2, g, M.dark); [-1.9, -0.5].forEach(z => { const s = box(M, 0.05, 0.4, 0.6, 17.05, y + 1.0, z, g, M.screen); s.rotation.z = 0.3; });
  PART('Essuie-glaces', 'Timonerie – poste de conduite', 'wh'); [-1.1, -0.35, 0.35, 1.1].forEach(z => beam(M, [20.62, y + 1.1, z - 0.2], [20.82, y + 1.9, z + 0.3], 0.012, M.black, g));
  // toit de timonerie : radars, mât, projecteurs
  return g;
}
function buildMast(M) {
  const g = new PartGroup(), y0 = Y_WR + 0.14; g.userData = {};
  // Le mât est incliné vers la poupe. Les deux antennes ouvertes sont
  // déportées vers l'avant du fût, à deux niveaux distincts sur le profil.
  const mastX = rise => 17.95 - .18 * rise;
  PART('Mât de signalisation', 'Électronique & navigation', 'wh');
  const mast = extrude([[17.55, -.3], [18.35, -.3], [18.35, .3], [17.55, .3]], y0, 5.4, M.white, g);
  const position = mast.geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const rise = position.getY(i), taper = 1 - .12 * rise;
    position.setXYZ(i, mastX(rise) + (position.getX(i) - mastX(0)) * taper, rise, position.getZ(i) * taper);
  }
  mast.geometry.computeVertexNormals();
  for (const z of [-1.6, 1.6]) beam(M, [mastX(3.2), y0 + 3.2, 0], [18.1, y0, z], .045, M.white, g);
  for (const [rise, reach, span, name, key] of [
    [1.05, 18.97, 2.0, 'Radar à antenne ouverte n°1 (bande X)', 'radar'],
    [1.97, 19.04, 2.4, 'Radar à antenne ouverte n°2 (bande S)', 'radar2'],
  ]) {
    const foot = mastX(rise);
    box(M, reach - foot + .22, .09, .6, (foot + reach + .22) / 2, y0 + rise, 0, g, M.white);
    beam(M, [mastX(rise - .55), y0 + rise - .55, 0], [reach, y0 + rise, 0], .065, M.white, g);
    PART(name, 'Électronique & navigation', 'wh');
    const antenna = new PartGroup();
    antenna.position.set(reach, y0 + rise + .09, 0);
    cyl(M, .13, .25, 0, 0, 0, antenna, M.dark);
    box(M, .09, .14, span, 0, .25, 0, antenna, M.white);
    g.add(antenna);
    g.userData[key] = antenna;
    PART('Mât de signalisation', 'Électronique & navigation', 'wh');
  }
  PART('Projecteurs & feux de mât', 'Électronique & navigation', 'wh');
  for (const rise of [3.25, 4.35, 5.35]) {
    const x = mastX(rise);
    beam(M, [x, y0 + rise, 0], [x + .42, y0 + rise, 0], .035, M.white, g);
    cyl(M, .09, .17, x + .42, y0 + rise, 0, g, M.black);
    cyl(M, .095, .08, x + .42, y0 + rise + .05, 0, g, M.yellow);
  }
  cyl(M, .04, .5, mastX(5.4), y0 + 5.4, 0, g, M.white);
  PART('Antenne fouet', 'Électronique & navigation', 'wh'); beam(M, [16.6, y0, -3.2], [16.6, y0 + 3.4, -3.2], 0.015, M.dark, g); beam(M, [16.8, y0, 3.2], [16.8, y0 + 3.0, 3.2], 0.015, M.dark, g);
  PART('Cheminée de ventilation de timonerie', 'Structure', 'wh'); cyl(M, 0.3, 1.0, 20.3, y0, 2.6, g, M.white, 16); cyl(M, 0.34, 0.1, 20.3, y0 + 1.0, 2.6, g, M.dark, 16);
  PART('Projecteur de recherche', 'Électronique & navigation', 'wh'); box(M, 0.35, 0.5, 0.35, 20.9, y0, 0, g, M.white); box(M, 0.4, 0.4, 0.5, 20.9, y0 + 0.5, 0, g, M.yellow);
  // grue de pont articulée (blanche) : flèche télescopique pointée vers l'arrière, relevée à ~27° (profil + photos)
  { const z = -2.9, Y = Y_WD, W = M.white;
    PART('Grue hydraulique – colonne', 'Apparaux de pont', 'wh'); cyl(M, 0.3, 0.9, 15.1, Y, z, g, W, 18); box(M, 1.0, 0.85, 0.85, 15.1, Y + 0.9, z, g, M.dark); box(M, 0.5, 0.5, 0.5, 15.45, Y + 1.0, z - 0.55, g, M.engineB); box(M, 0.9, 0.04, 0.9, 15.1, Y, z, g, M.steel);
    PART('Grue hydraulique – flèche', 'Apparaux de pont', 'wh'); const P0 = [14.8, Y + 1.55, z], P1 = [13.0, Y + 2.55, z - 0.05], P2 = [11.3, Y + 3.4, z - 0.08];
    beam(M, P0, P1, 0.16, W, g); beam(M, P1, P2, 0.1, M.steel, g); beam(M, [15.0, Y + 1.0, z - 0.25], [13.7, Y + 2.15, z - 0.25], 0.05, M.steel, g); beam(M, [15.0, Y + 1.0, z + 0.25], [13.7, Y + 2.15, z + 0.25], 0.05, M.steel, g);
    box(M, 0.22, 0.22, 0.3, 11.15, Y + 3.3, z - 0.08, g, M.dark); cyl(M, 0.012, 1.9, 11.2, Y + 1.45, z - 0.08, g, M.black, 6); box(M, 0.14, 0.2, 0.1, 11.2, Y + 1.3, z - 0.08, g, M.steel); }
  return g;
}
function buildLiferafts(M) {
  const g = new PartGroup(), y0 = Y_WR + 0.14;
  [[-1, 'bâbord'], [1, 'tribord']].forEach(([sd, nm]) => { PART('Radeau de sauvetage 6 pers. ' + nm, 'Sauvetage', 'wh'); const x = 16.7, z = sd * 2.5;
    box(M, 1.35, 0.06, 0.8, x, y0, z, g, M.dark); cyl(M, 0.3, 1.2, x, y0 + 0.36, z, g, M.orange, 18, 'x'); [-0.4, 0, 0.4].forEach(f => cyl(M, 0.315, 0.04, x + f, y0 + 0.36, z, g, M.dark, 18, 'x')); [-1, 1].forEach(e => { const sp = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 8), M.orange); sp.position.set(x + e * 0.6, y0 + 0.36, z); g.add(sp); }); });
  return g;
}


// GOURY, plan incendie et sauvetage 568-10-06 B (09/2018). Les points de rappel
// sont rapportés au tableau arrière et à l’axe, bâbord en Z négatif. Les volumes
// restent indicatifs, en particulier la hauteur des supports le long du bordé.
function buildSafety(M, g) {
  const mats = {}, CP = M.hull.clippingPlanes;
  const plate = (txt, bg, fg) => { const k = txt + bg + fg; return mats[k] || (mats[k] = new THREE.MeshStandardMaterial({ roughness: .5, metalness: 0, side: THREE.DoubleSide, clippingPlanes: CP, clipShadows: true,
    map: canvasTex(128, 128, (x, w, h) => { x.fillStyle = bg; x.fillRect(0, 0, w, h); x.strokeStyle = fg; x.lineWidth = 7; x.strokeRect(6, 6, w - 12, h - 12); x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle';
      const L = txt.split('\n'), fs = L.some(l => l.length > 5) ? 25 : (L.some(l => l.length > 2) ? 38 : 70); x.font = '700 ' + fs + 'px Arial'; L.forEach((l, i) => x.fillText(l, w / 2, h / 2 + (i - (L.length - 1) / 2) * (fs + 4))); }) })); };
  const GR = ['#1e9a55', '#ffffff'], RD = ['#c0212b', '#ffffff'], WH = ['#ffffff', '#c0212b'];
  const sign = (x, y, z, txt, col, s, flat, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(s || 0.22, s || 0.22), plate(txt, col[0], col[1])); m.position.set(x, y, z);
    if (flat) m.rotation.x = -Math.PI / 2; else m.rotation.y = ry != null ? ry : (z > 0 ? Math.PI : 0); g.add(m); return m; };
  const pole = (x, y, z, h) => cyl(M, 0.012, h, x, y, z, g, M.steel, 6);
  const post = (x, y, z, txt, col, h) => { pole(x, y, z, h || 1.1); sign(x, y + (h || 1.1) + 0.11, z, txt, col); };      // pictogramme sur potence
  const arrow = (x, y, z, ang, dashed) => { const s = new THREE.Shape(), L = dashed ? 0.5 : 0.85; if (dashed) { s.moveTo(-0.25, -0.06); s.lineTo(-0.1, -0.06); s.lineTo(-0.1, 0.06); s.lineTo(-0.25, 0.06); s.lineTo(-0.25, -0.06); const h = new THREE.Path(); }
    else { s.moveTo(-L / 2, -0.07); s.lineTo(L / 2 - 0.2, -0.07); s.lineTo(L / 2 - 0.2, -0.17); s.lineTo(L / 2 + 0.05, 0); s.lineTo(L / 2 - 0.2, 0.17); s.lineTo(L / 2 - 0.2, 0.07); s.lineTo(-L / 2, 0.07); s.lineTo(-L / 2, -0.07); }
    const geos = [new THREE.ShapeGeometry(s)]; if (dashed) { const s2 = new THREE.Shape(); s2.moveTo(0.0, -0.06); s2.lineTo(0.1, -0.06); s2.lineTo(0.1, 0.06); s2.lineTo(0.0, 0.06); const s3 = new THREE.Shape(); s3.moveTo(0.2, -0.16); s3.lineTo(0.42, 0); s3.lineTo(0.2, 0.16); geos.push(new THREE.ShapeGeometry(s2), new THREE.ShapeGeometry(s3)); }
    const gr = new PartGroup(); geos.forEach(ge => { const m = new THREE.Mesh(ge, M.exit); m.rotation.x = -Math.PI / 2; gr.add(m); }); gr.position.set(x, y + 0.025, z); gr.rotation.y = ang; g.add(gr); };
  const ext = (name, x, y, z, deck, kind) => {
    PART(name, 'Sécurité incendie', deck);
    const lab = { p2: 'P\n2kg', p6: 'P\n6kg', f6: 'F\n6l', co5: 'CO2\n5kg' }[kind];
    cyl(M, 0.075, 0.42, x, y, z, g, M.red, 20); cyl(M, 0.077, 0.045, x, y + 0.14, z, g, kind === 'f6' ? M.yellow : M.white, 20); cyl(M, 0.04, 0.06, x, y + 0.42, z, g, M.black, 14); box(M, 0.03, 0.025, 0.13, x, y + 0.5, z, g, M.black);
    const h = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.009, 6, 16, Math.PI * 1.3), M.black);
    h.position.set(x, y + 0.3, z); h.rotation.x = Math.PI / 2; g.add(h);
    // Garder le pictogramme sous la coupe, y compris les deux supports hauts en machine.
    post(x + 0.14, y, z, lab, WH, Math.min(0.95, LEVELS[deck].cut - y - 0.25));
  };
  const locker = (name, cat, deck, x, y, z, w, h, d, mat, txt, col) => { PART(name, cat, deck); box(M, w, h, d, x, y, z, g, mat); sign(x, y + h * 0.55, z + (z > 0 ? -1 : 1) * (d / 2 + 0.004), txt, col, Math.min(0.24, h * 0.7)); };
  const ORG = M.orange, S = 'Sauvetage', I = 'Sécurité incendie', E = 'Sécurité & secours';
  const fl = { wh: Y_WD, sh: Y_SH, main: Y_MAIN, below: FL_ER, roof: Y_WR + 0.14 };
  const L = (nm, cat, deck, x, y, z, w, hh, d, mat, txt, col) => locker(nm, cat, deck, x, y, z, w, hh, d, mat, txt, col);
  const flat = (nm, cat, deck, x, y, z, txt, col, s) => { PART(nm, cat, deck); sign(x, y, z, txt, col, s || 0.3, false, z > 0 ? Math.PI : 0); };
  const WRAP = (nm, cat, deck, x, y, z, txt, col, ry) => { PART(nm, cat, deck); box(M, 0.3, 0.3, 0.07, x, y, z, g, M.white); sign(x, y + 0.15, z + (ry === Math.PI ? -0.045 : 0.045), txt, col, 0.26, false, ry || 0); };
  /* ═══ TIMONERIE (pont passerelle) ═══ */
  let y = fl.wh;
  L('Radio VHF portative (engin de sauvetage)', E, 'wh', 17.24, y + 1.0, -3.3, 0.3, 0.22, 0.14, M.dark, 'VHF', GR);
  L('Transpondeur radar (SART)', E, 'wh', 16.4, y + 1.15, 1.55, 0.2, 0.22, 0.14, M.dark, 'SART', GR);
  L('Fusées parachutes ×12', S, 'wh', 16.55, y + 1.0, 1.04, 0.45, 0.28, 0.2, ORG, 'FUSÉES\n×12', GR);
  L('Fusées à main ×6 et fumigènes ×2', S, 'wh', 16.55, y + 0.65, 1.04, 0.45, 0.28, 0.2, ORG, 'MAIN ×6\nFUMI ×2', GR);
  L('Lance-amarre (4 fusées, 4 lignes)', S, 'wh', 17.28, y + 1.0, 1.04, 0.9, 0.18, 0.14, M.dark, 'LANCE\nAMARRE', GR);
  L('Gilet de sauvetage (timonerie)', S, 'wh', 20.02, y + 0.4, -1.5, 0.4, 0.35, 0.3, ORG, 'GILET', GR);
  L('Combinaison d’immersion (timonerie)', S, 'wh', 20.02, y + 0.8, -1.5, 0.4, 0.35, 0.3, ORG, 'SUIT', GR);
  flat('Poste de rassemblement (muster station)', E, 'wh', 17.15, y + 1.32, 0, 'MUSTER', GR, 0.4);
  flat('Poste de contrôle (C)', E, 'wh', 19.14, y + 1.32, -0.78, 'C', RD, 0.34);
  PART('Bouton-poussoir d’alarme générale', I, 'wh');
  box(M, 0.1, 0.2, 0.2, 20.19, y + 1.0, -0.85, g, M.red);
  cyl(M, 0.06, 0.04, 20.13, y + 1.1, -0.85, g, M.black, 14, 'x');
  PART('Centrale de détection et d’alarme incendie', I, 'wh');
  box(M, 0.12, 0.55, 0.5, 20.18, y + 1.0, -0.22, g, M.white);
  sign(20.11, y + 1.3, -0.22, 'ALARM', RD, 0.28, false, -Math.PI / 2);
  PART('Détecteur de fumée (timonerie)', I, 'wh'); cyl(M, 0.07, 0.04, 19.32, LEVELS.wh.cut - 0.08, -0.26, g, M.white, 16);

  // toit de timonerie
  y = fl.roof;
  L('Conteneur du plan de sécurité (SB)', E, 'wh', 19.4, y, 3.1, 0.5, 0.35, 0.2, ORG, 'FIRE\nPLAN', RD);
  L('Balise de détresse EPIRB (toit, tribord)', E, 'wh', 20.6, y, 3.0, 0.25, 0.4, 0.2, M.orange, 'EPIRB', GR);
  /* ═══ PONT SUPÉRIEUR (shelter deck) ═══ */
  y = fl.sh;
  L('Casier de gilets de sauvetage ×10', S, 'shelter', 15.1, y, 3.7, 0.7, 0.6, 0.4, ORG, 'GILET\n×10', GR);
  L('Casier d’équipement de pompier (FE)', I, 'shelter', 17.07, y, 1.75, 0.7, 0.9, 0.5, M.red, 'FE', RD);
  // Commandes groupées à tribord, en bordure du capot machine.
  const stops = [
    ['Arrêt à distance ventilation emménagements (A)', 'A', '#1d4ed8'],
    ['Arrêt à distance ventilation machine (M)', 'M', '#1e9a55'],
    ['Arrêt d’urgence pompes combustible', 'FUEL', '#c0a020'],
    ['Arrêt d’urgence pompes hydrauliques', 'HYD', '#e08020'],
    ['Fermeture rapide des vannes combustible', 'VANNE', '#8a5a20'],
  ];
  stops.forEach(([name, text, color], i) => {
    PART(name, E, 'shelter');
    const x = 4.75 + (i - 2) * 0.36;
    box(M, 0.34, 0.34, 0.08, x, y + 1, 2.05, g, M.white);
    sign(x, y + 1.17, 2.1, text, [color, '#ffffff'], 0.28, false, 0);
  });
  for (const [side, name] of [[-1, 'bâbord'], [1, 'tribord']]) {
    for (const [x, offset] of [[3.38, 2.55], [4.22, 2.93]]) {
      PART('Fermeture ventilation machine ' + name + (x < 4 ? ' arrière' : ' avant'), E, 'shelter');
      box(M, 0.35, 0.25, 0.25, x, y + 1, side * offset, g, M.exit);
      sign(x, y + 1.13, side * (offset - 0.14), 'M', GR, 0.2);
    }
  }
  [[16.22, 1.97], [19.16, 2.87]].forEach(([x, z], i) => {
    PART('Fermeture ventilation emménagements n°' + (i + 1), E, 'shelter');
    box(M, 0.2, 0.25, 0.35, x, y + 1.4, z, g, M.exit);
    sign(x - 0.11, y + 1.52, z, 'A', ['#1d4ed8', '#ffffff'], 0.2, false, -Math.PI / 2);
  });

  const lifebuoy = (name, deck, x, z, kind) => {
    const part = PART(name, S, deck);
    part.railMounted = true;
    const yc = LEVELS[deck].draw(x) + 1.05;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.085, 14, 28), kind === 'line' ? M.orange : M.signR);
    ring.position.set(x, yc, z);
    g.add(ring);
    // Deux attaches courtes sur la lisse, sans pied jusqu'au pont.
    for (const d of [-.28, .28]) {
      beam(M, [x + d, yc + .1, z], [x + d, fl[deck === 'wh' ? 'wh' : 'sh'] + 1.15, Math.sign(z) * 4.11], .022, M.steel, g);
    }
    for (let k = 0; k < 4; k++) {
      const strip = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.088, 14, 6, Math.PI / 5), M.white);
      strip.position.copy(ring.position);
      strip.rotation.z = k * Math.PI / 2 + Math.PI * 0.2;
      g.add(strip);
    }
    if (kind === 'line') {
      const line = new THREE.Mesh(new THREE.TorusGeometry(0.405, 0.014, 6, 28), M.white);
      line.position.copy(ring.position);
      g.add(line);
    } else {
      cyl(M, 0.045, kind === 'smoke' ? 0.25 : 0.12, x + 0.39, yc, z, g, M.yellow, 10);
    }
  };
  for (const [side, name] of [[-1, 'bâbord'], [1, 'tribord']]) {
    lifebuoy('Bouée de sauvetage avec lampe (pont supérieur ' + name + ')', 'shelter', 8.3, side * 3.92, 'light');
    // Le plan superpose le gaillard et la passerelle. Écarter les deux anneaux
    // autour de leur milieu commun pour les rendre sélectionnables séparément.
    lifebuoy('Bouée avec ligne de vie (gaillard ' + name + ')', 'wh', 18.08, side * 3.73, 'line');
    lifebuoy('Bouée avec feu et fumigène (gaillard ' + name + ')', 'wh', 18.98, side * 3.73, 'smoke');
  }

  // Cinq bouches et quatre manches. Le gaillard est représenté en coupe
  // passerelle et la bouche arrière du pont supérieur est seule sur le plan.
  const hydrant = (name, deck, x, base, z) => {
    PART('Bouche d’incendie (' + name + ')', I, deck);
    cyl(M, 0.05, 0.4, x, base, z, g, M.steel, 10);
    cyl(M, 0.12, 0.03, x, base + 0.4, z, g, M.red, 16);
    box(M, 0.1, 0.1, 0.1, x + 0.1, base + 0.2, z, g, M.red);
    const top = Math.min(base + 0.9, LEVELS[deck].cut - 0.14);
    sign(x, top, z, 'W', GR, 0.2);
    pole(x, base + 0.4, z, top - base - 0.5);
  };
  const hose = (name, deck, x, base, z) => {
    PART('Manche à incendie avec lance (' + name + ')', I, deck);
    const center = Math.min(base + 1.0, LEVELS[deck].cut - 0.34);
    cyl(M, 0.26, 0.12, x, center, z, g, M.red, 22, 'z');
    pole(x, base, z, center - base - 0.2);
    sign(x, center, z + 0.065, 'HOSE', RD, 0.2);
  };
  hydrant('pont supérieur arrière bâbord', 'shelter', 9.55, y, -3.88);
  hydrant('pont supérieur avant bâbord', 'shelter', 22.35, shdY(22.35), -3.9);
  hose('pont supérieur bâbord', 'shelter', 21.98, y, -3.78);
  hydrant('gaillard bâbord', 'wh', 19.28, fl.wh, -4.04);
  hose('gaillard bâbord', 'wh', 16.74, fl.wh, -3.76);
  hydrant('salle de travail bâbord', 'main', 10.63, fl.main, -4.06);
  hose('salle de travail bâbord', 'main', 10.97, fl.main, -4.06);
  hydrant('salle des machines bâbord', 'below', 8.44, 2.6, -3.48);
  hose('salle des machines bâbord', 'below', 8.92, 2.6, -3.48);
  L('Local des batteries de secours (gaillard bâbord)', E, 'wh', 16.42, fl.wh, -1.86, 0.3, 1.4, 0.8, M.white, 'BAT', RD);
  /* ═══ PONT PRINCIPAL ═══ */
  y = fl.main;
  for (const [name, x, label] of [['de secours', 6, 'EMERG\nPUMP'], ['', 6.4, 'START\nPUMP']]) {
    PART(('Démarrage / arrêt de la pompe incendie ' + name).trim(), I, 'main');
    box(M, 0.3, 0.4, 0.1, x, y + 1.3, -4.05, g, M.white);
    sign(x, y + 1.5, -3.99, label, RD, 0.25);
  }
  PART('Déclenchement à distance du CO₂ (local CO₂)', I, 'main');
  box(M, 0.3, 0.45, 0.1, 6.2, y + 1.45, -2.46, g, M.white);
  sign(6.2, y + 1.68, -2.4, 'CO₂', RD, 0.3);
  PART('Poste d’alarme manuel (coursive)', I, 'main'); box(M, 0.2, 0.2, 0.08, 19.1, y + 1.3, -1.12, g, M.red);
  PART('Cloche d’alarme incendie (coursive)', I, 'main'); { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.15, 0.2, 16), M.red); b.position.set(18.64, y + 2.2, -1.23); g.add(b); }
  PART('Détecteur de fumée (coursive)', I, 'main'); cyl(M, 0.07, 0.04, 19.7, y + 2.5, -1.3, g, M.white, 16);
  PART('Détecteur de chaleur (cuisine)', I, 'main'); cyl(M, 0.07, 0.04, 16.71, y + 2.5, 0.66, g, M.white, 16); sign(16.71, y + 2.3, 0.66, 'T', RD, 0.12, true);
  PART('Couverture anti-feu (cuisine)', I, 'main'); box(M, 0.3, 0.1, 0.25, Mx(960), y + 1.5, Mz(300), g, M.red);
  PART('Commande à distance de la hotte (coursive bâbord)', E, 'main'); box(M, 0.2, 0.2, 0.08, 16.74, y + 1.3, -1.12, g, M.white);
  L('Armoire à pharmacie (coursive)', E, 'main', Mx(1310), y + 1.2, Mz(334), 0.4, 0.35, 0.18, M.white, '+', GR);
  PART('Brancard (salle de travail)', E, 'main');
  box(M, 0.18, 1.9, 0.55, 14.74, y, 0, g, M.orange);
  sign(14.64, y + 1.1, 0, '+', GR, 0.22, false, -Math.PI / 2);

  /* ═══ SALLE DES MACHINES ═══ */
  y = fl.below;
  [11.2, 11.6].forEach((x, i) => {
    PART('Klaxon CO₂ (salle des machines n°' + (i + 1) + ')', I, 'below');
    const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.14, 0.3, 14, 1, true), M.dark);
    horn.rotation.z = Math.PI / 2;
    horn.position.set(x, y + 2.4, -1.82);
    g.add(horn);
  });
  PART('Cloche d’alarme incendie (salle des machines)', I, 'below');
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.15, 0.2, 16), M.red);
  bell.position.set(11.39, y + 2.4, -2.15);
  g.add(bell);
  for (const [location, x] of [['salle des machines', 11.81], ['cale à poisson', 15.43]]) {
    PART('Détecteur de gaz (' + location + ')', I, 'below');
    box(M, 0.14, 0.14, 0.08, x, 3.2, 0, g, M.red);
    sign(x, 3.27, 0.05, '▲', WH, 0.12);
  }
  PART('Détecteur de chaleur (salle des machines)', I, 'below');
  cyl(M, 0.07, 0.04, 11.24, y + 2.45, -2.72, g, M.white, 16);
  PART('Buses du système CO₂ fixe (salle des machines)', I, 'below'); [[6.5, -1.6], [6.5, 1.6], [9.0, -1.6], [9.0, 1.6], [11.0, 0.0], [8.5, 0.0]].forEach(([x, z]) => { cyl(M, 0.05, 0.12, x, LEVELS.below.cut - 0.15, z, g, M.red, 12); });
  // Les deux pompes sont repérées ensemble à bâbord. Leur ordre sur le
  // support reste schématique, comme les hauteurs des équipements de machine.
  for (const [suffix, x] of [[' de secours', 7.16], ['', 7.88]]) {
    PART('Pompe incendie' + suffix + ' (azcue GA5052, 25 m³/h)', I, 'below');
    box(M, 0.6, 0.3, 0.4, x, 2.52, -3.39, g, M.engineB);
    cyl(M, 0.15, 0.35, x, 2.82, -3.39, g, M.red, 18);
    sign(x, 3.32, -3.39, '<', RD, 0.2);
    pole(x, 3.17, -3.39, 0.05);
  }

  /* ═══ cheminements d’évacuation et éclairages de secours ═══ */
  const ar = (x, yy, z, a, d) => arrow(x, yy, z, a, d);
  PART('Cheminement d’évacuation (pont principal)', E, 'main'); [[Mx(1395), Mz(348), Math.PI], [Mx(1350), Mz(348), Math.PI], [Mx(1300), Mz(300), Math.PI / 2 * 1], [Mx(1185), Mz(270), Math.PI], [Mx(1100), Mz(252), Math.PI], [Mx(1030), Mz(252), Math.PI], [Mx(960), Mz(250), Math.PI], [Mx(1420), Mz(437), Math.PI]].forEach(([x, z, a]) => ar(x, Y_MAIN, z, a, false));
  PART('Cheminement d’évacuation (salle de travail → pont supérieur)', E, 'main'); [[Mx(520), Mz(290), Math.PI], [Mx(380), Mz(120), 0], [Mx(380), Mz(150), Math.PI / 2]].forEach(([x, z, a]) => ar(x, Y_MAIN, z, a, false));
  PART('Cheminement secondaire d’évacuation', E, 'main'); [[Mx(430), Mz(500), Math.PI / 2], [Mx(1010), Mz(500), 0]].forEach(([x, z, a]) => ar(x, Y_MAIN, z, a, true));
  PART('Cheminement d’évacuation (salle des machines)', E, 'below'); [[5.7, -2.3, Math.PI / 2], [6.5, -0.4, Math.PI]].forEach(([x, z, a]) => ar(x, FL_ER, z, a, false));
  PART('Cheminement d’évacuation (château)', E, 'shelter'); [[16.5, 0.0, Math.PI], [18.8, 0.0, 0]].forEach(([x, z, a]) => ar(x, Y_SH, z, a, false));
  [[Mx(405), Y_MAIN + 2.0, Mz(520)], [Mx(1050), Y_MAIN + 2.1, Mz(230)], [Mx(1380), Y_MAIN + 2.1, Mz(350)]].forEach(([x, yy, z], i) => { PART('Éclairage de secours (pont principal n°' + (i + 1) + ')', E, 'main'); box(M, 0.35, 0.06, 0.18, x, yy, z, g, M.exit); });
  [[8.2, Y_MAIN + 2.0, 1.5], [10.5, Y_MAIN + 2.0, -1.5]].forEach(([x, yy, z], i) => { PART('Éclairage de secours (machines n°' + (i + 1) + ')', E, 'below'); box(M, 0.35, 0.06, 0.18, x, FL_ER + 2.5, z, g, M.exit); });
  PART('Sortie de secours (échappée machine)', E, 'main'); sign(5.7, Y_MAIN + 2.0, 4.04, 'SORTIE', GR, 0.3, false, Math.PI);
  PART('Sortie de secours (château)', E, 'shelter'); sign(16.0, LEVELS.shelter.cut - 0.2, -3.8, 'SORTIE', GR, 0.3, false, 0);
  for (const { name, x, y, z, deck, kind } of extinguishers) ext(name, x, y, z, deck, kind);
}

/* ───────────── ancrage des équipements du Safety Plan : tout élément sans appui (sol, cloison, hiérarchie) reçoit un montant jusqu'au pont ───────────── */
// Hull triangles are already ordered by longitudinal station within each band.
// Bound short runs without changing any indices, normals, groups or materials.
function indexHullProbes(geometry, faces) {
  const runs = [], vertex = new THREE.Vector3();
  const { index, attributes: { position } } = geometry;
  for (let start = 0; start < index.count; start += 192) {
    const end = Math.min(start + 192, index.count), bounds = new THREE.Box3();
    for (let i = start; i < end; i++) bounds.expandByPoint(vertex.fromBufferAttribute(position, index.getX(i)));
    runs.push({ start, end, bounds: bounds.expandByScalar(1e-6) });
  }
  const inverse = new THREE.Matrix4(), local = new THREE.Ray();
  for (const mesh of faces) {
    const raycast = mesh.raycast;
    mesh.raycast = function (caster, hits) {
      local.copy(caster.ray).applyMatrix4(inverse.copy(this.matrixWorld).invert());
      const { start, count } = geometry.drawRange;
      try {
        for (const run of runs) {
          if (!local.intersectsBox(run.bounds)) continue;
          const first = Math.max(start, run.start), end = Math.min(start + count, run.end);
          if (end <= first) continue;
          geometry.setDrawRange(first, end - first);
          raycast.call(this, caster, hits);
        }
      } finally {
        geometry.setDrawRange(start, count);
      }
    };
  }
}

function anchorSafety(ship, safetyG, M) {
  ship.updateMatrixWorld(true); const solids = [], boxes = [];
  ship.children.forEach(c => { if (c === safetyG) return; c.traverse(o => { if (!o.isMesh) return; const m = Array.isArray(o.material) ? o.material[0] : o.material; if (m && m.transparent && m.opacity < 0.95) return; const t = o.geometry.type;
    if (t === 'PlaneGeometry' || t === 'ShapeGeometry') return; solids.push(o); if (t === 'BoxGeometry' || t === 'CylinderGeometry') { const e = o.matrixWorld.elements; const al = [0, 4, 8].every(i => { const v = [e[i], e[i + 1], e[i + 2]], n = Math.hypot(...v); return Math.max(...v.map(Math.abs)) / n > 0.985; }); if (al) boxes.push(new THREE.Box3().setFromObject(o)); } }); });
  const items = [], partOf = o => { let q = o; while (q && !(q.userData && q.userData.part)) q = q.parent; return q && q.userData.part; };
  safetyG.traverse(o => { if (!o.isMesh) return; const b = new THREE.Box3().setFromObject(o); if (b.isEmpty()) return; items.push({ o, b, part: partOf(o), id: items.length }); });
  const par = items.map((_, i) => i), find = i => par[i] === i ? i : (par[i] = find(par[i]));
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) if (items[i].part === items[j].part && items[i].b.clone().expandByScalar(0.06).intersectsBox(items[j].b)) par[find(j)] = find(i);
  const cl = {}; items.forEach((it, i) => { const r = find(i); (cl[r] = cl[r] || { part: it.part, box: new THREE.Box3() }).box.union(it.b); });
  const mats = new Set(); solids.forEach(o => (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => mats.add(m))); const side0 = new Map(); mats.forEach(m => { side0.set(m, m.side); m.side = THREE.DoubleSide; });
  // The structure stays fixed while the supports are built. Cull only solids
  // outside the probe segment, keeping original order for coincident faces.
  const bounds = solids.map(mesh => new THREE.Box3().setFromObject(mesh).expandByScalar(1e-6));
  const rc = new THREE.Raycaster(), end = new THREE.Vector3(), segment = new THREE.Box3();
  const hit = (o, d, far) => {
    rc.set(o, d);
    rc.far = far;
    end.copy(o).addScaledVector(d, far);
    segment.makeEmpty().expandByPoint(o).expandByPoint(end);
    const candidates = solids.filter((_, i) => bounds[i].intersectsBox(segment) && rc.ray.intersectsBox(bounds[i]));
    return rc.intersectObjects(candidates, false)[0];
  };
  const DN = new THREE.Vector3(0, -1, 0), added = [];
  Object.values(cl).forEach(c => { const b = c.box, mn = b.min, mx = b.max, cx = (mn.x + mx.x) / 2, cz = (mn.z + mx.z) / 2, cy = (mn.y + mx.y) / 2;
    if (c.part?.railMounted) return;
    const nearby = b.clone().expandByScalar(0.05);
    let ok = boxes.some(q => q.intersectsBox(nearby));
    if (!ok) for (const [x, z] of [[cx, cz], [mn.x, mn.z], [mn.x, mx.z], [mx.x, mn.z], [mx.x, mx.z]]) if (hit(new THREE.Vector3(x, mn.y + 0.04, z), DN, 0.12)) { ok = true; break; }
    if (!ok) { const far = Math.hypot(mx.x - mn.x, mx.z - mn.z) / 2 + 0.1; for (let a = 0; a < 8 && !ok; a++) if (hit(new THREE.Vector3(cx, cy, cz), new THREE.Vector3(Math.cos(a * Math.PI / 4), 0, Math.sin(a * Math.PI / 4)), far)) ok = true; }
    if (ok) return;
    const rod = (A, B, r) => { const d = new THREE.Vector3().subVectors(B, A), L = d.length(); if (L < 0.04) return; const m = new THREE.Mesh(new THREE.CylinderGeometry(r || 0.03, r || 0.03, L, 8), M.steel); m.position.copy(safetyG.worldToLocal(A.clone().add(B).multiplyScalar(0.5))); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); m.castShadow = true; m.userData.part = c.part; safetyG.add(m); added.push(c.part && c.part.name); };
    const dx = mx.x - mn.x, dz = mx.z - mn.z, g0 = hit(new THREE.Vector3(cx, mn.y + 0.03, cz), DN, 15), h0 = g0 ? mn.y - g0.point.y : 99;
    if (h0 > 1.7) {                                                              // élément en hauteur : tige jusqu'au plafond (pont du dessus), sinon console jusqu'à la cloison la plus proche
      const up = hit(new THREE.Vector3(cx, mx.y - 0.03, cz), new THREE.Vector3(0, 1, 0), 4); if (up) { rod(new THREE.Vector3(cx, mx.y - 0.05, cz), new THREE.Vector3(cx, up.point.y + 0.02, cz), 0.02); return; }
      let best = null; for (let a = 0; a < 8; a++) { const d = new THREE.Vector3(Math.cos(a * Math.PI / 4), 0, Math.sin(a * Math.PI / 4)), h = hit(new THREE.Vector3(cx, cy, cz), d, 3); if (h && (!best || h.distance < best.distance)) best = h; }
      if (best) { rod(new THREE.Vector3(cx, cy, cz), best.point.clone().add(new THREE.Vector3(0, 0, 0)), 0.025); return; } }
    const pts = dx > 0.8 ? [[mn.x + dx * 0.25, cz], [mn.x + dx * 0.75, cz]] : dz > 0.8 ? [[cx, mn.z + dz * 0.25], [cx, mn.z + dz * 0.75]] : [[cx, cz]];
    pts.forEach(([x, z]) => { const h = hit(new THREE.Vector3(x, mn.y + 0.03, z), DN, 15); if (!h) return; const gy = h.point.y, hh = mn.y + 0.05 - gy; if (hh < 0.04) return;
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, hh, 8), M.steel); p.position.copy(safetyG.worldToLocal(new THREE.Vector3(x, gy + hh / 2, z))); p.castShadow = true; p.userData.part = c.part; safetyG.add(p); added.push(c.part && c.part.name); }); });
  side0.forEach((v, m) => { m.side = v; }); return added;
}


function buildDecals(M) {                                                 // « GOURY » sur les bordés avant (tribord, bâbord) et sur le tableau arrière
  const g = new PartGroup(), tex = textTex('GOURY', 1024, 200, '700 150px "Inter", Arial, sans-serif', '#15181b', null), tex2 = textTex('GOURY\nLE HAVRE', 1024, 320, '700 120px "Inter", Arial, sans-serif', '#f4f7fa', null);
  const mat = () => new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: .6, side: THREE.FrontSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, clippingPlanes: M.hull.clippingPlanes });
  [[1, 'tribord'], [-1, 'bâbord']].forEach(([sd]) => { PART('Nom du navire (' + (sd > 0 ? 'tribord' : 'bâbord') + ')', 'Structure', 'hull'); const x0 = 24.64, x1 = 27.15, hh = 0.53, N = 10, pos = [], uv = [], idx = [];
    for (let i = 0; i <= N; i++) { const x = x0 + (x1 - x0) * i / N, u = sd > 0 ? i / N : 1 - i / N; [[sheerY(x) - 0.49 - hh / 2, 0], [sheerY(x) - 0.49 + hh / 2, 1]].forEach(([yy, v]) => { pos.push(x, yy, sd * (hbAt(x, yy) + 0.02)); uv.push(u, v); }); }
    for (let i = 0; i < N; i++) { const o = i * 2; if (sd < 0) idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
      else idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals(); const m = new THREE.Mesh(geo, mat()); m.renderOrder = 3; g.add(m); });
  PART('Nom et port d’attache (tableau arrière)', 'Structure', 'hull'); { const m = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.9), new THREE.MeshStandardMaterial({ map: textTex('GOURY · LE HAVRE', 1024, 270, '700 100px "Inter", Arial, sans-serif', '#f4f7fa', null), transparent: true, roughness: .6, side: THREE.DoubleSide, depthWrite: false, clippingPlanes: M.hull.clippingPlanes })); m.rotation.y = -Math.PI / 2; m.position.set(-0.03, Y_MAIN + 1.7, 0); g.add(m); }
  return g;
}


export const overviewDirection = [-.34, .27, 1];
export const levels = Object.entries(LEVELS).filter(([key]) => key !== 'full')
  .map(([key, { label, cut, pick, draw }]) => ({ key, label: label.split(' (')[0], cut, y: pick, draw }));

export function buildShip() {
  const ship = new THREE.Group();
  const M = makeMaterials(new THREE.Plane(new THREE.Vector3(0, -1, 0), 40));
  CUR = null;
  const hull = buildHull(M), decks = buildDecks(M), inter = buildInterior(M), below = buildBelow(M), shelter = buildShelter(M), bridge = buildBridge(M), mast = buildMast(M), rafts = buildLiferafts(M), safetyG = new PartGroup();
  buildSafety(M, safetyG);
  ship.add(hull, decks.main, decks.shelter, decks.wh, decks.fore, decks.below, inter.main, inter.shelter, inter.stairs, below, shelter, bridge, mast, rafts, safetyG);
  anchorSafety(ship, safetyG, M);

  ship.add(buildDecals(M));
  CUR = null;
  return ship;
}
