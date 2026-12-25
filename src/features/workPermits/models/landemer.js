/* eslint-disable @typescript-eslint/no-unused-vars -- Les générateurs des plans fournis partagent des primitives de dessin. */
import * as THREE from 'three';
import { hullGrey, hullRed } from './hullPaint';
import { buildLsaModel } from '../../lsa/buildLsaModel';
import DATA from './landemer.json';
import { landemerTanks } from './landemerTanks';
import { addVesselTanks } from './vesselTankMeshes';
import extinguishers from './landemerSafety.json';
// Géométrie adaptée de landemer-permis-3d.html. Coordonnées locales en mètres.

const PT = 0.03528, X0PT = 37.7, BASEPT = 353.8, WL = 1.90;          // 1 pt du plan = 3,528 cm réels (1/100)
const Xm = p => (p - X0PT) * PT, Ym = p => (BASEPT - p) * PT - WL;     // pt du plan → m (x depuis poupe, y/flottaison)
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const C = hex => new THREE.Color(hex).convertSRGBToLinear();            // couleurs sRGB → espace linéaire (rendu sRGB + tone mapping)
/* ── registre des pièces : chaque équipement du navire est une « pièce » nommée et sélectionnable ── */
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
function interp(tab, x) {                                               // interpolation linéaire sur [[x,y],…]
  if (x <= tab[0][0]) return tab[0][1]; const n = tab.length; if (x >= tab[n - 1][0]) return tab[n - 1][1];
  let i = 1; while (tab[i][0] < x) i++; const a = tab[i - 1], b = tab[i]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
}
/* Courbes relevées sur la vue de profil (pt du plan → m) */
const KEEL  = [[37.7,313],[60,314.5],[84,316.5],[108,321.5],[132,327.5],[156,334],[180,338.9],[204,344.4],[228,348.7],[252,351.6],[276,352.8],[300,352.6],[348,352.9],[400,352],[432,350.4],[456,349.2],[480,349],[504,347.5],[516,343],[528,338.5],[540,334],[552,331.8],[564,330],[574.6,328.5]].map(([x, y]) => [Xm(x), Ym(y)]);
const DECKC = [[37.7,271.5],[292,271.5],[299,262],[306,256],[470,247],[574.6,245]].map(([x, y]) => [Xm(x), Ym(y)]);        // pont principal (bord)
const SHEER = [[37.7,250.8],[262,250.9],[272,246],[283,241],[470,229.4],[574.6,215.8]].map(([x, y]) => [Xm(x), Ym(y)]);      // sommet du pavois
const HB = DATA.hb.map(h => [h[0], h[1]]); HB.unshift([0, 1.35], [0.05, 1.72]); HB.push([19.0, 0.02]);
const LEN = 19.0;
const bAt = x => interp(HB, x), keelY = x => interp(KEEL, x), deckY = x => interp(DECKC, x), sheerY = x => interp(SHEER, x);
const TOP_Y = Ym(154.4);        // toit de timonerie / pont supérieur
const FLOOR_AFT = -1.18, FLOOR_FWD = -0.62, FLOOR_BOW = -1.22;                              // plancher salle des machines / locaux avant
const Y_WH = 2.35, Y_CELL = 1.0;                                            // sol timonerie (poste de pilotage) ; cellule intermédiaire (niveau du pont arrière)
const STAIR_HOLES = [[10.41, 11.35, 1.12, 1.87], [8.8, 10.41, 0.40, 2.07], [10.41, 11.06, 0.40, 1.12]];   // trappes dans le pont (escalier en U ; cellule)                         // [x0, x1, z0, z1] trappes dans le pont principal
const floorY = x => x < 9.4 ? FLOOR_AFT : x < 14.0 ? FLOOR_FWD : FLOOR_BOW;

/* Niveaux de coupe : 'y' = plan de coupe, 'draw' = hauteur des tracés du plan */
const LEVELS = {
  full:  { label: 'Navire complet',                 cut: 20,           draw: null },
  top:   { label: 'Pont supérieur (Topdeck)',       cut: TOP_Y + 1.35, draw: x => TOP_Y,              plan: 'top',   pick: TOP_Y },
  main:  { label: 'Pont principal (Maindeck)',      cut: 3.42,         draw: x => deckY(x),           plan: 'main',  pick: 2.0 },
  below: { label: 'Sous pont principal (Below maindeck)', cut: 0.95,   draw: x => floorY(x),          plan: 'below', pick: -1.0 }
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
    hull:  base(hullGrey), hullIn: base(0xb9c3cb, { side: THREE.DoubleSide }), inner: base(0xc4ced6, { side: THREE.BackSide }),
    under: base(hullRed), deck: base(0xaab5be, { side: THREE.DoubleSide, roughness: .9 }),
    white: base(0xeef2f4), steel: base(0x6c7a86, { metalness: .35 }), dark: base(0x2b3138), black: base(0x15181b, { metalness: .3 }),
    yellow: base(0xe9b82a), orange: base(0xe8742a), red: base(0xc0392b), glass: base(0x1f4968, { roughness: .08, metalness: .6, envMapIntensity: 1.3, transparent: true, opacity: .85 }),
    tyre: base(0x16191c, { roughness: 1 }), engine: base(0x5d7a8c, { metalness: .3 }), engineB: base(0x3f5463), item: base(0xcfd6dc), wall: base(0xe3e9ed, { side: THREE.DoubleSide }),
    wallLo: base(0xcad3da, { side: THREE.DoubleSide }), floor: base(0x9aa7b1, { side: THREE.DoubleSide, roughness: .95 }),
    prop: base(0xc89b3c, { metalness: .6, roughness: .4 }), screen: base(0x0f3d57, { roughness: .2, metalness: .3, emissive: 0x0b3350 }), pipe: base(0x8d9aa5, { metalness: .5 }),
    wood: base(0x9b7653), cushion: base(0x3f5a73, { roughness: .95 }), counter: base(0xd9d4c7), orangeL: base(0xe8742a, { roughness: .6 })
  };
  const plate = platingTex(), grit = gritTex();
  [M0.hull, M0.under].forEach(m => { m.map = plate; m.roughness = .55; m.metalness = .25; m.envMapIntensity = 1; });
  M0.deck.map = grit; M0.floor.map = grit; M0.tyre.roughness = .95; M0.black.roughness = .5; M0.steel.roughness = .38; M0.steel.metalness = .75; M0.pipe.roughness = .35; M0.pipe.metalness = .8; M0.prop.roughness = .3; M0.prop.metalness = .9;
  M0.white.roughness = .5; M0.white.envMapIntensity = .9; M0.engine.roughness = .45; M0.engine.metalness = .5; M0.engineB.roughness = .5; M0.engineB.metalness = .45; M0.orange.roughness = .45;
  return M0;
}

/* ───────────────────────── construction de la coque ───────────────────────── */
function sectionPts(x) {                                                   // demi-section droite [[z, y], …] du fond vers le pavois
  const b = Math.max(bAt(x), 0.02), k = keelY(x), d = deckY(x), s = sheerY(x), h = d - k;
  return [[0, k], [0.40 * b, k + 0.03 * h], [0.74 * b, k + 0.10 * h], [0.90 * b, k + 0.26 * h], [0.975 * b, k + 0.56 * h], [b, d], [b, s]];
}
function halfWidthAt(x, y) {                                               // demi-largeur de la coque à la hauteur y (grille réelle issue de Blender)
  const H = DATA.hull; if (!H) { const p = sectionPts(x); for (let i = 1; i < p.length; i++) if (y <= p[i][1] || i === p.length - 1) { const a = p[i - 1], c = p[i], t = clamp((y - a[1]) / ((c[1] - a[1]) || 1), 0, 1); return a[0] + (c[0] - a[0]) * t; } }
  const NS = H.ns, nz = H.nz, X = i => H.q[i * nz * 3] / 100;
  const at = i => { let w = 0; for (let j = 0; j < nz - 1; j++) { const o = (i * nz + j) * 3, o2 = o + 3, h0 = H.q[o + 2] / 100, h1 = H.q[o2 + 2] / 100; if (y >= Math.min(h0, h1) && y <= Math.max(h0, h1)) { const t = (y - h0) / ((h1 - h0) || 1); w = Math.max(w, H.q[o + 1] / 100 + (H.q[o2 + 1] - H.q[o + 1]) / 100 * clamp(t, 0, 1)); } } return w; };
  if (x <= X(0)) return at(0); if (x >= X(NS - 1)) return at(NS - 1);
  let a = 0, b = NS - 1; while (b - a > 1) { const m = (a + b) >> 1; if (X(m) <= x) a = m; else b = m; }
  const t = (x - X(a)) / ((X(b) - X(a)) || 1); return at(a) * (1 - t) + at(b) * t;
}
/* cloison verticale découpée en tranches : chaque tranche s'arrête à la tôle de la coque (évite qu'un mur dépasse de la carène) */
function mergeGroup(tg, mat) {                                           // fusionne les maillages d'un groupe (même matériau) en un seul
  const P = [], N = [], U = [], I = []; let off = 0; tg.updateMatrixWorld(true);
  tg.children.forEach(m => { if (!m.isMesh) return; const g2 = m.geometry.clone().applyMatrix4(m.matrixWorld), pa = g2.attributes.position, na = g2.attributes.normal, ua = g2.attributes.uv;
    for (let i = 0; i < pa.count; i++) { P.push(pa.getX(i), pa.getY(i), pa.getZ(i)); if (na) N.push(na.getX(i), na.getY(i), na.getZ(i)); U.push(ua ? ua.getX(i) : 0, ua ? ua.getY(i) : 0); }
    if (g2.index) for (let i = 0; i < g2.index.count; i++) I.push(g2.index.getX(i) + off); else for (let i = 0; i < pa.count; i++) I.push(i + off); off += pa.count; g2.dispose(); });
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); if (N.length) geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); geo.setIndex(I);
  const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; return m;
}
function hullWall(g, mat, a, b, y0, y1, th, ops, margin) {
  const out = g; g = new PartGroup();
  margin = margin == null ? 0.015 : margin;
  const L0 = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L0 < 0.02) return; const ux = (b[0] - a[0]) / L0, uz = (b[1] - a[1]) / L0;
  const N = Math.max(1, Math.ceil((y1 - y0) / 0.06));
  for (let k = 0; k < N; k++) {
    const ya = y0 + (y1 - y0) * k / N, yb = y0 + (y1 - y0) * (k + 1) / N, ym = (ya + yb) / 2;
    const cl = p => { const w = Math.max(halfWidthAt(p[0], ya) - margin, 0.05), q = [p[0], p[1]]; q[1] = Math.max(-w, Math.min(w, q[1])); return q; };
    const a2 = cl(a), b2 = cl(b), L = Math.hypot(b2[0] - a2[0], b2[1] - a2[1]); if (L < 0.02) continue;
    const d = (a2[0] - a[0]) * ux + (a2[1] - a[1]) * uz;
    const o2 = (ops || []).map(o => [o[0] - d, o[1] - d, Math.max(ya, Math.min(yb, o[2])), Math.max(ya, Math.min(yb, o[3]))]).filter(o => o[1] > 0 && o[0] < L).map(o => [Math.max(o[0], 0), Math.min(o[1], L), o[2], o[3]]);
    wallSeg(g, mat, a2, b2, ya, yb, th, o2);
  }
  if (g.children.length) out.add(mergeGroup(g, mat));
}
function stations() { const xs = [0, 0.04, 0.1, 0.2]; for (let x = 0.4; x < LEN - 0.6; x += 0.3) xs.push(x); xs.push(18.5, 18.7, 18.85, 18.93, 18.98, 19.0); return xs; }
function buildHull(M) {
  PART('Coque', 'Structure', 'hull'); const g = new PartGroup(), xs = stations(), H = DATA.hull, nO = 2 * H.nz - 1, NS = H.ns;
  // coque : grille issue du loft Blender (stations × points de section, cm), miroir bâbord/tribord
  const pos = [];
  for (let i = 0; i < NS; i++) {
    const r = []; for (let j = 0; j < H.nz; j++) { const o = (i * H.nz + j) * 3; r.push([H.q[o] / 100, H.q[o + 1] / 100, H.q[o + 2] / 100]); }
    r.slice(1).reverse().forEach(p => pos.push(p[0], p[2], -p[1])); r.forEach(p => pos.push(p[0], p[2], p[1]));
  }
  const mk = (p, ix, mat) => { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); { const uv = [], hz = mat === M.deck; for (let i = 0; i < p.length; i += 3) uv.push(hz ? p[i] / 1.4 : p[i] / 2.6, hz ? p[i + 2] / 1.4 : p[i + 1] / 0.8); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); } geo.setIndex(ix); geo.computeVertexNormals(); const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  // Partager les arêtes exactement à la flottaison au lieu d’attribuer
  // tout le panneau à la couleur de son centre.
  const li = [], hi2 = [], crossing = new Map();
  const h = i => pos[i * 3 + 1];
  function waterline(a, b) {
    if (h(a) === 0) return a;
    if (h(b) === 0) return b;
    const edge = Math.min(a, b) * nO * NS + Math.max(a, b);
    if (!crossing.has(edge)) {
      const t = h(a) / (h(a) - h(b));
      const at = k => pos[3 * a + k] * (1 - t) + pos[3 * b + k] * t;
      crossing.set(edge, pos.length / 3);
      pos.push(at(0), 0, at(2));
    }
    return crossing.get(edge);
  }
  function panel(face) {
    if (face.every(i => h(i) <= 0)) { li.push(...face); return; }
    if (face.every(i => h(i) >= 0)) { hi2.push(...face); return; }
    for (const sign of [-1, 1]) {
      const verts = [], out = sign < 0 ? li : hi2;
      for (let k = 0; k < 3; k++) {
        const a = face[k], b = face[(k + 1) % 3];
        if (sign * h(a) >= 0) verts.push(a);
        if (h(a) * h(b) < 0) verts.push(waterline(a, b));
      }
      for (let k = 2; k < verts.length; k++) out.push(verts[0], verts[k - 1], verts[k]);
    }
  }
  for (let i = 0; i < NS - 1; i++) for (let j = 0; j < nO - 1; j++) {
    const a = i * nO + j, c = a + nO;
    panel([a, c, a + 1]);
    panel([a + 1, c, c + 1]);
  }
  // Fermer les sections extrêmes du maillage, en laissant le passage du
  // rouleau de poupe au-dessus du pont arrière.
  for (const first of [0, (NS - 1) * nO]) {
    const aft = first === 0;
    for (let j = 0; j < H.nz - 1; j++) {
      const a = first + j, b = first + nO - 1 - j;
      if (aft && h(a) > deckY(0)) continue;
      panel(aft ? [b, a, a + 1] : [a, b, a + 1]);
      if (j < H.nz - 2) panel(aft ? [b - 1, b, a + 1] : [b, b - 1, a + 1]);
    }
  }
  mk(pos, li, M.under); mk(pos, hi2, M.hull); mk(pos, li, M.inner).castShadow = false; mk(pos, hi2, M.inner).castShadow = false;
  // pavois : face intérieure + chant supérieur
  const ip = [], ii = [], ns = xs.length;
  xs.forEach(x => { const b = Math.max(bAt(x) - 0.11, 0.01), d = deckY(x), s = sheerY(x); [-1, 1].forEach(sg => ip.push(x, d, sg * b, x, s, sg * b, x, s, sg * Math.max(bAt(x), 0.02))); });
  // (par station : [gauche d, gauche s_in, gauche s_out, droite d, droite s_in, droite s_out])
  for (let i = 0; i < ns - 1; i++) { const o = i * 6, n = o + 6; [[0, 1], [1, 2], [3, 4], [4, 5]].forEach(([a, b]) => ii.push(o + a, n + a, o + b, o + b, n + a, n + b)); }
  PART('Pavois (face intérieure)', 'Structure', 'hull'); mk(ip, ii, M.hullIn);
  // pont principal : bande continue, avec la descente d'escalier tribord (plan Maindeck 762-860 × 688-800 pt)
  const dp = [], di = [], HOLES = STAIR_HOLES, ZB = [-9]; HOLES.forEach(h => ZB.push(h[2], h[3])); ZB.push(9); ZB.sort((p, q) => p - q);
  const dx = xs.slice(); HOLES.forEach(h => { dx.push(h[0], h[1]); }); dx.sort((p, q) => p - q);
  const dxu = dx.filter((v, i) => i === 0 || v - dx[i - 1] > 1e-4), nz = ZB.length;
  dxu.forEach(x => { const b = Math.max(bAt(x) - 0.11, 0.01), d = deckY(x); ZB.forEach(z => dp.push(x, d, Math.max(-b, Math.min(b, z)))); });
  for (let i = 0; i < dxu.length - 1; i++) for (let j = 0; j < nz - 1; j++) {
    const xm = (dxu[i] + dxu[i + 1]) / 2, zm = (ZB[j] + ZB[j + 1]) / 2; if (HOLES.some(h => xm > h[0] && xm < h[1] && zm > h[2] && zm < h[3])) continue;
    const a = i * nz + j, b2 = a + 1, c = a + nz, d2 = c + 1; di.push(a, c, b2, b2, c, d2); }
  PART('Pont principal', 'Structure', 'main'); const deck = mk(dp, di, M.deck); deck.userData.deck = true; g.userData.deck = deck;
  return g;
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

/* ───────────────────────── superstructure : timonerie, mât, apparaux ───────────────────────── */
function buildHouse(M) {
  PART('Murs de la timonerie', 'Structure', 'main'); const g = new PartGroup(), yB = deckY(9.2), yWall = Ym(205.6), yRoof = TOP_Y;
  const half = (xa, xb, xc, wa, wb, wc) => [[xa, -wa], [xb, -wb], [xc, -wc], [xc, wc], [xb, wb], [xa, wa]];
  const base = half(8.8, 14.1, 15.0, 2.1, 2.1, 0.9);                       // empreinte de la timonerie (plan Maindeck)
  // Dévers des baies et retour du bandeau orange, lus sur le profil et les photos.
  const topP = half(8.41, 14.48, 15.38, 2.2, 2.2, 1.0);
  const roof = half(8.8, 14.18, 14.9, 1.86, 1.86, .9);
  // corps inférieur : murs minces (0,12 m) du niveau de la cellule jusqu'au bas des fenêtres ; porte arrière tribord (z 1,30–1,92)
  for (let i = 0; i < base.length; i++) { const p = base[i], q = base[(i + 1) % base.length];
    wallSeg(g, M.white, p, q, Y_CELL - 0.05, yWall, 0.12, i === 5 ? [[0.18, 0.80, Y_CELL + 0.02, yWall - 0.03]] : null); }
  // sol de la timonerie (poste de pilotage) avec trappe de l'escalier ; sol de la cellule intermédiaire
  PART('Sol de la timonerie (poste de pilotage)', 'Structure', 'main'); { const shp = polyShape([[8.85, -2.04], [14.1, -2.04], [14.95, -0.86], [14.95, 0.86], [14.1, 2.04], [11.06, 2.04], [11.06, 0.40], [8.85, 0.40]].map(p => [p[0], -p[1]]));   // le puits (cellule + escalier 2) reste ouvert
    const geo = new THREE.ExtrudeGeometry(shp, { depth: 0.06, bevelEnabled: false }); geo.rotateX(-Math.PI / 2); const fl = new THREE.Mesh(geo, M.floor); fl.position.y = Y_WH - 0.06; fl.receiveShadow = true; g.add(fl);
    PART('Sol de la cellule intermédiaire', 'Structure', 'main'); box(M, 1.56, 0.06, 1.67, 9.62, Y_CELL - 0.06, 1.235, g, M.floor);                                                   // sol de la cellule (niveau du pont arrière)
    PART('Garde-corps de la trémie d’escalier', 'Garde-corps & échelles', 'main'); [[[8.9, 0.40], [11.06, 0.40]], [[11.06, 2.0], [11.06, 1.12]]].forEach(([p, q]) => { [0.5, 1.0].forEach(h => beam(M, [p[0], Y_WH + h, p[1]], [q[0], Y_WH + h, q[1]], 0.02, M.steel, g)); const L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.round(L / 1.0)); for (let k = 0; k <= n; k++) cyl(M, 0.018, 1.0, p[0] + (q[0] - p[0]) * k / n, Y_WH, p[1] + (q[1] - p[1]) * k / n, g, M.steel, 6); });   // garde-corps du puits
  }
  const yBrow = yRoof - .56, yRim = yRoof - .06;
  const surround = (lower, upper, y0, y1, color) => {
    const pos = [], idx = [], n = lower.length;
    lower.forEach(([x, z]) => pos.push(x, y0, z));
    upper.forEach(([x, z]) => pos.push(x, y1, z));
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      idx.push(i, n + i, n + j, i, n + j, j);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    const mat = new THREE.MeshStandardMaterial({ color: C(color), flatShading: true,
      side: THREE.DoubleSide, roughness: .8, clippingPlanes: M.hull.clippingPlanes });
    const band = new THREE.Mesh(geo, mat);
    band.castShadow = true;
    g.add(band);
  };
  PART('Bande vitrée de la timonerie', 'Fenêtres & portes', 'main');
  surround(base, topP, yWall, yBrow, 0xe6ecef);
  PART('Bandeau incliné de la timonerie', 'Structure', 'top');
  surround(topP, roof, yBrow, yRim, 0xe7471e);

  // Cinq baies par bord, deux pans coupés, trois baies avant et cinq arrière.
  const tt = (p, q, u) => [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u], F0 = .07, F1 = .93;
  const glassMat = () => new THREE.MeshStandardMaterial({ color: C(0x1f4968), roughness: .15, metalness: .5, side: THREE.DoubleSide, clippingPlanes: M.hull.clippingPlanes, transparent: true, opacity: .88 });
  const win = (i, j, u0, u1, f0, f1, lower = base, upper = topP, y0 = yWall, y1 = yBrow) => {
    const mk = u => ({ p: tt(lower[i], lower[j], u), q: tt(upper[i], upper[j], u) });
    const A = mk(u0), B = mk(u1);
    const at = (S, f) => [S.p[0] + (S.q[0] - S.p[0]) * f, y0 + (y1 - y0) * f, S.p[1] + (S.q[1] - S.p[1]) * f];
    const a0 = at(A, f0), a1 = at(A, f1), b0 = at(B, f0), b1 = at(B, f1), V = a => new THREE.Vector3(...a);
    const nrm = new THREE.Vector3().subVectors(V(b0), V(a0)).cross(new THREE.Vector3().subVectors(V(a1), V(a0))).normalize(); const mid = V(a0).add(V(b1)).multiplyScalar(.5); if (nrm.dot(new THREE.Vector3(mid.x - 11.9, 0, mid.z)) < 0) nrm.negate(); nrm.multiplyScalar(0.014);
    const v = [a0, b0, b1, a1].map(q => [q[0] + nrm.x, q[1] + nrm.y, q[2] + nrm.z]), gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(v.flat(), 3)); gg.setIndex([0, 1, 2, 0, 2, 3]); gg.computeVertexNormals(); g.add(new THREE.Mesh(gg, glassMat())); const cf = [a0, b0, b1, a1].map(q => [q[0] + nrm.x * 1.6, q[1] + nrm.y * 1.6, q[2] + nrm.z * 1.6]); for (let q = 0; q < 4; q++) beam(M, cf[q], cf[(q + 1) % 4], 0.017, M.dark, g); };
  const WX = [[9.28, 10.32], [10.44, 11.24], [11.40, 12.20], [12.38, 13.17], [13.34, 14.37]], ux = x => Math.min(0.985, (x - 8.87) / 5.35);
  [[0, 1], [5, 4]].forEach(([i, j]) => WX.forEach(([xa, xb], k) => { PART('Fenêtre ' + (i === 0 ? 'bâbord' : 'tribord') + ' n°' + (k + 1), 'Fenêtres & portes', 'main'); win(i, j, ux(xa), ux(xb), F0, F1); }));
  [[1, 2], [4, 3]].forEach(([i, j]) => { PART('Fenêtre d’angle avant ' + (i === 1 ? 'bâbord' : 'tribord'), 'Fenêtres & portes', 'main'); win(i, j, 0.10, 0.92, F0, F1); });
  [[-.84, -.36], [-.28, .28], [.36, .84]].forEach(([za, zb], k) => {
    PART('Fenêtre frontale n°' + (k + 1), 'Fenêtres & portes', 'main');
    win(2, 3, (za + .9) / 1.8, (zb + .9) / 1.8, F0, F1);
    PART('Essuie-glace n°' + (k + 1), 'Fenêtres & portes', 'main');
    const zc = (za + zb) / 2;
    const arm = (f, dz) => [base[2][0] + (topP[2][0] - base[2][0]) * f + .044,
      yWall + (yBrow - yWall) * f, zc + dz];
    beam(M, arm(.1, -.12), arm(.54, .16), .011, M.black, g);
    cyl(M, .02, .06, ...arm(.1, -.12), g, M.black, 10);
  });
  [[-1.98, -1.24], [-1.19, -0.45], [-0.37, 0.37], [0.46, 1.20], [1.25, 1.99]].forEach(([za, zb], k) => { PART('Fenêtre arrière n°' + (k + 1), 'Fenêtres & portes', 'main'); win(5, 0, (2.1 - zb) / 4.2, (2.1 - za) / 4.2, F0, F1); });
  // hublot arrière (Ø 0,56 m, croisillon) et grilles de ventilation de la face arrière
  PART('Hublot arrière', 'Fenêtres & portes', 'main'); { const hx = 8.77; const gl = new THREE.Mesh(new THREE.CircleGeometry(0.27, 24), glassMat()); gl.rotation.y = -Math.PI / 2; gl.position.set(hx - 0.01, 3.12, 0.03); g.add(gl);
    const rg = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.03, 8, 24), M.steel); rg.rotation.y = Math.PI / 2; rg.position.set(hx - 0.01, 3.12, 0.03); g.add(rg);
    beam(M, [hx - 0.03, 3.12 - 0.27, 0.03], [hx - 0.03, 3.12 + 0.27, 0.03], 0.012, M.steel, g); beam(M, [hx - 0.03, 3.12, 0.03 - 0.27], [hx - 0.03, 3.12, 0.03 + 0.27], 0.012, M.steel, g);
    [[-1.08, -0.45], [0.55, 1.2]].forEach(([za, zb]) => { box(M, 0.03, 0.8, zb - za, hx - 0.03, 2.05, (za + zb) / 2, g, M.dark); for (let y = 2.1; y < 2.8; y += 0.09) box(M, 0.05, 0.03, zb - za - 0.06, hx - 0.05, y, (za + zb) / 2, g, M.steel); }); }
  // Les sept ouvertures du plan de toit sont dans la pente, au-dessus des baies.
  const lights = [[0, 1, .80, .96], [1, 2, .12, .88],
    [2, 3, .04, .30], [2, 3, .36, .64], [2, 3, .70, .96],
    [4, 3, .12, .88], [5, 4, .80, .96]];
  lights.forEach(([i, j, a, b], k) => {
    PART('Vitrage supérieur n°' + (k + 1), 'Fenêtres & portes', 'top');
    win(i, j, a, b, .16, .69, topP, roof, yBrow, yRim);
  });
  PART('Toit de la timonerie (pont supérieur)', 'Structure', 'top');
  const slab = extrude(roof, yRim, yRoof - yRim, M.white, g);
  slab.userData.top = true;
  return g;
}
function buildMast(M) {
  PART('Mât de signalisation', 'Électronique & navigation', 'top'); const g = new PartGroup(), mx = 10.0, y0 = TOP_Y;
  cyl(M, .066, 9.53 - y0, mx, y0, 0, g, M.white, 12);
  for (const y of [8.54, 7.96, 7.43]) {
    beam(M, [mx, y, -.65], [mx, y, .65], .025, M.white, g);
    for (const side of [-1, 1]) {
      beam(M, [mx, y - .28, 0], [mx, y, side * .43], .024, M.white, g);
      cyl(M, .062, .145, mx, y + .01, side * .65, g, M.dark, 10);
    }
    cyl(M, .07, .16, mx, y + .03, 0, g, M.black, 8);
  }
  // radar à antenne ouverte
  PART('Radar à antenne ouverte', 'Électronique & navigation', 'top'); const rx = Xm(364) , ry = TOP_Y + 1.1; cyl(M, 0.1, 0.9, rx, TOP_Y, 0, g, M.dark, 8);
  const rad = new PartGroup(); rad.position.set(rx, TOP_Y + 0.97, 0); rad.add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 1.45), M.white)); rad.add(new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.14, 0.2), M.black)); g.add(rad); g.userData.radar = rad;
  // Deux projecteurs au-dessous des ventilateurs, à l’arrière du bandeau.
  PART('Projecteurs de toit (caissons arrière)', 'Électronique & navigation', 'top');
  for (const z of [-.32, .13]) {
    box(M, .11, .13, .33, 8.33, TOP_Y - .49, z, g, M.black);
    box(M, .025, .09, .27, 8.268, TOP_Y - .47, z, g, M.white);
  }
  PART('Antenne fouet', 'Électronique & navigation', 'top'); beam(M, [Xm(330), TOP_Y + 0.1, -1.7], [Xm(330), TOP_Y + 2.8, -1.7], 0.012, M.dark, g);
  return g;
}
// Sections [rayon, position sur l’axe]. Un profil fermé conserve le passage
// central des tuyères et des pneus, y compris pour les rayons de sélection.
function revolved(profile, segments = 28) {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segments);
}

// Deux hélices de pas opposés. Le rapport FAL de juillet 2025 fixe le diamètre,
// le pas et le nombre de pales. Le contour et le calage des pales restent figuratifs.
function propellerBlades(hand) {
  const pos = [], indices = [];
  const sections = [[.09, .36], [.18, .45], [.34, .41], [.5, .31], [.61, .22], [.65, .12]];
  for (let blade = 0; blade < 4; blade++) {
    for (const [i, [r, span]] of sections.entries()) {
      for (let j = 0; j <= 6; j++) {
        const theta = (j / 3 - 1) * span;
        const angle = blade * Math.PI / 2 + theta + hand * r * .26;
        const n = pos.length / 3;
        pos.push(hand * 1.4 * theta / (2 * Math.PI), r * Math.cos(angle), r * Math.sin(angle));
        if (i && j) indices.push(n - 8, n - 7, n, n - 8, n, n - 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildStern(M) {
  // 6105-210-00-100 A, 6105-222-00-001. Vue longitudinale et coupe à
  // 1 250 mm de l’axe. Les abscisses et la pente sont lues graphiquement.
  const g = new PartGroup();
  const bronze = M.prop.clone();
  bronze.side = THREE.DoubleSide;
  // 213-2120-0022 G, profil arrondi simplifié, alésage 1 320, longueur 650 mm.
  const duct = revolved([[.70, -.325], [.745, -.318], [.78, .29], [.768, .325], [.73, .316],
    [.685, .22], [.66, .08], [.66, -.08], [.68, -.26], [.70, -.325]], 36);
  duct.rotateZ(-Math.PI / 2);
  for (const side of [-1, 1]) {
    const name = side < 0 ? 'bâbord' : 'tribord';
    const z = side * 1.25, shaftY = .57 - WL;
    PART('Ligne d’arbre ' + name, 'Propulsion', 'hull');
    const line = new PartGroup();
    line.position.set(1.75, shaftY, z);
    line.rotation.z = Math.atan(.105);
    g.add(line);
    cyl(M, .055, 4.1, 2.05, 0, 0, line, M.steel, 16, 'x');
    cyl(M, .096, .6, .48, 0, 0, line, M.under, 20, 'x');
    cyl(M, .105, 1.76, 3.13, 0, 0, line, M.under, 16, 'x');
    beam(M, [2.28, shaftY + .056, z], [2.47, -.46, z], .105, M.under, g);
    PART('Tuyère fixe ' + name, 'Propulsion', 'hull');
    line.add(new THREE.Mesh(duct, M.under));
    box(M, .55, .35, .37, 1.68, shaftY + .71, z, g, M.under);
    PART('Hélice quadripale ' + name, 'Propulsion', 'hull');
    const spinner = new THREE.Mesh(new THREE.SphereGeometry(.115, 16, 10), bronze);
    spinner.scale.x = 2.08;
    line.add(spinner, new THREE.Mesh(propellerBlades(side), bronze));

    // Safran indépendant en arrière de chaque tuyère, avec mèche et talon.
    PART('Safran ' + name, 'Gouverne', 'hull');
    const foil = [[.18, -.018], [.78, -.072], [1.035, -.059], [1.09, 0],
      [1.035, .059], [.78, .072], [.18, .018]].map(([x, offset]) => [x, z + offset]);
    extrude(foil, -2.05, 1.46, M.under, g);
    for (const y of [-2.07, -.59]) box(M, .94, .02, .17, .635, y, z, g, M.under);
    cyl(M, .045, 1.91, .88, -2.12, z, g, M.steel);
    cyl(M, .089, .28, .88, -.56, z, g, M.under);
    beam(M, [.88, -2.12, z], [1.965, -2.09, z], .046, M.under, g);
  }
  return g;
}

/* ───────────────────────── machines (plan Below maindeck) ───────────────────────── */
function buildEngines(M) {
  const g = new PartGroup(), P = (xa, ya, xb, yb, cy) => [Xm(xa), (ya - cy) * PT, Xm(xb), (yb - cy) * PT];
  // zones relevées sur le plan (pt) : moteurs principaux, groupes auxiliaires, silencieux, réservoir
  const z = [
    ['main', 175, 696, 262, 741, 1.55], ['main', 175, 778, 262, 814, 1.55],
    ['gen', 124, 719, 177, 735, 1.1], ['gen', 102, 780, 153, 800, 1.1]
  ];
  z.forEach(([t, xa, ya, xb, yb, h], zi) => { const [a, b, c, d] = P(xa, ya, xb, yb, 757.3), cx = (a + c) / 2, cz = (b + d) / 2, L = Math.abs(c - a), W = Math.abs(d - b), NM = t === 'main' ? 'Moteur principal ' + (zi === 0 ? 'bâbord' : 'tribord') : 'Groupe auxiliaire n°' + (zi - 1);
    // Le fond remonte vers la poupe. Garder les coins des bâtis à
    // l’intérieur de la grille de carène, aux abscisses du plan machine.
    let fy = FLOOR_AFT;
    while (fy < 0 && halfWidthAt(a, fy + .035) < Math.abs(cz) + W / 2 + .05) fy += .02;
    PART('Châssis – ' + NM, 'Machines', 'below');
    box(M, L, .28, W + .1, cx, fy + .06, cz, g, M.engineB);
    PART('Bloc – ' + NM, 'Machines', 'below'); box(M, L * 0.78, h * 0.55, W * 0.78, cx - L * 0.06, fy + 0.34, cz, g, M.engine);                  // bloc moteur
    PART('Culasses & collecteurs – ' + NM, 'Machines', 'below'); box(M, L * 0.5, h * 0.3, W * 0.6, cx - L * 0.1, fy + 0.34 + h * 0.55, cz, g, M.engineB);           // culasses / collecteurs
    PART('Volant / accouplement – ' + NM, 'Machines', 'below'); cyl(M, W * 0.46, 0.22, cx + L * 0.46, fy + 0.42, cz, g, M.dark, 24, 'x');
    PART('Turbocompresseur – ' + NM, 'Machines', 'below'); cyl(M, 0.1, 0.34, cx - L * 0.18, fy + 0.34 + h * 0.85 + 0.12, cz - W * 0.22, g, M.pipe, 24, 'z'); cyl(M, 0.065, 0.22, cx - L * 0.18, fy + 0.34 + h * 0.85 + 0.12, cz + W * 0.02, g, M.steel, 18, 'z');
    PART('Filtres & décanteurs – ' + NM, 'Machines', 'below'); [[-0.3, 1], [0.0, 1], [0.3, 1]].forEach(([f, sd]) => cyl(M, 0.055, 0.24, cx + L * f, fy + 0.34, cz + sd * (W * 0.39 + 0.06), g, M.orange, 18));
    if (t === 'gen') { PART('Alternateur – ' + NM, 'Machines', 'below'); cyl(M, W * 0.3, L * 0.3, cx + L * 0.64, fy + 0.5, cz, g, M.engineB, 24, 'x'); }                          // volant / accouplement
  });
  [[102, 140, 138, 185], [102, 140, 520, 556]].forEach(() => {});
  return g;
}

/* ───────────────────────── objets du plan : contours fermés → volumes ───────────────────────── */
function heightFor(L, level) {
  const m = Math.min(L.w, L.h), M_ = Math.max(L.w, L.h);
  if (L.a > 4) return 0.05;                                      // grandes plaques (écoutilles, plateformes)
  if (L.c && M_ > 1.2) return 0.06;                              // grands disques (plaques tournantes)
  if (L.c && M_ > 0.65) return 0.1;                              // trappes de visite Ø 0.7–1.2 m
  if (level === 'below' && L.a > 1.0 && L.a < 6) return 0.42;     // couchettes / banquettes
  if (L.c) return 0.55;                                          // bittes, tambours, évents
  if (m < 0.35) return 0.4;                                      // petits apparaux
  if (M_ > 1.6 && m < 0.7) return 0.55;
  return level === 'top' ? 0.35 : 0.3;
}
const LC = {};
function loopName(L, level) {
  const m = Math.min(L.w, L.h), M_ = Math.max(L.w, L.h);
  if (L.a > 4) return 'Plateforme / écoutille'; if (L.c && M_ > 1.2) return 'Plaque tournante'; if (L.c && M_ > 0.65) return 'Trappe de visite';
  if (level === 'below' && L.a > 1.0 && L.a < 6) return 'Couchette / banquette'; if (L.c) return 'Bitte / évent'; if (m < 0.35) return 'Petit apparaux'; if (M_ > 1.6 && m < 0.7) return 'Caisson allongé'; return 'Équipement';
}
function buildLoops(M, level, yFn) {
  const g = new PartGroup(); const skip = [];
  (DATA.loops[level] || []).forEach(L => {
    if (level === 'main' && ((L.cx > 1.2 && L.cx < 8.7 && Math.abs(L.cz) < 2.0 && L.a < 3) || (L.cx > 15.25 && L.cx < 19.1 && Math.abs(L.cz) < 2.3 && L.a < 2.5))) return;   // ponts arrière / avant : modèles dédiés
    if (level === 'top') return;                                                                                                       // pont supérieur : modèles dédiés (buildFurniture)
    if (level === 'main' && L.cx > 9.55 && L.cx < 14.1 && Math.abs(L.cz) < 1.95) return;                                              // timonerie : mobilier dédié
    if (level === 'below' && ((L.cx > 9.45 && L.cx < 11.4 && L.cz < -0.4 && L.cz > -2.1) || (L.cx > 9.5 && L.cx < 11.4 && L.cz > 0.35 && L.cz < 1.9) || (L.cx > 12.2 && L.cx < 12.95 && L.cz > 0.2 && L.cz < 1.4))) return;   // sanitaires, coin cuisine : dédiés
    if (level === 'below') { if (L.cx > 2.7 && L.cx < 7.6 && Math.abs(L.cz) > 0.35 && Math.abs(L.cz) < 2.6 && L.a < 3.2) return; }   // machines : volumes dédiés
    if (level === 'main' && L.cx > 8.5 && L.cx < 15.4 && Math.abs(L.cz) < 2.2 && L.a < 0.6) return;                                     // intérieur timonerie : traités à part
    const pts = []; for (let i = 0; i < L.p.length; i += 2) pts.push([L.p[i], L.p[i + 1]]); if (pts.length < 4) return; pts.pop();
    const y = yFn(L.cx), h = heightFor(L, level), lab = loopName(L, level); LC[level + lab] = (LC[level + lab] || 0) + 1; PART(lab + ' n°' + LC[level + lab], 'Équipements du plan', level);
    extrude(pts, y + 0.005, h, level === 'top' ? M.item : M.item, g);
  });
  return g;
}
function buildTyres(M) {                                                  // 2 × 21 pneus de défense (positions relevées sur le profil et le plan)
  const g = new PartGroup(), TY = [[51.5,281.5],[79.5,280.5],[106.5,280.4],[131.5,280.7],[156.5,280.4],[182,280.6],[207,280.3],[232,280.6],[257,280.3],[282,280.5],[307,280.2],[332,278.3],[357,275.3],[382,272.8],[407,270.7],[432,268.7],[457.5,266.4],[482,262],[507,257.6],[529,253.6],[557,250.4]];
  // Un pneu annulaire par station. Le vide central laisse voir le bordé.
  const geo = revolved([[.215, -.112], [.26, -.135], [.375, -.13], [.432, -.092],
    [.438, .092], [.375, .13], [.26, .135], [.215, .112], [.215, -.112]], 24);
  geo.rotateX(Math.PI / 2);
  TY.forEach(([xp, yp], ti) => {
    const x = Xm(xp), yc = Ym(yp), dx = .25;
    const ang = Math.atan2(bAt(x + dx) - bAt(x - dx), 2 * dx);
    for (const sd of [-1, 1]) {
      PART('Défense (pneu) ' + (sd < 0 ? 'bâbord' : 'tribord') + ' n°' + (ti + 1), 'Défenses', 'hull');
      const m = new THREE.Mesh(geo, M.tyre);
      m.castShadow = true;
      m.position.set(x, yc, sd * (bAt(x) + .13));
      m.rotation.y = -sd * ang;
      g.add(m);
    }
  });

  // Le bourrelet suit la courbure de la ferrure de poussée (photos de profil).
  PART('Genouillère de poussée (étrave)', 'Défenses', 'hull');
  const profile = new THREE.Shape();
  profile.moveTo(18.77, .05);
  profile.lineTo(19.05, .05);
  profile.quadraticCurveTo(19.53, 1.5, 19.05, 2.95);
  profile.lineTo(18.77, 2.95);
  const plate = new THREE.ExtrudeGeometry(profile, { depth: .85, bevelEnabled: false });
  plate.translate(0, 0, -.425);
  g.add(new THREE.Mesh(plate, M.black));
  const guard = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(19.05, .05, 0), new THREE.Vector3(19.53, 1.5, 0), new THREE.Vector3(19.05, 2.95, 0)
  );
  for (const z of [-.32, 0, .32]) {
    const tube = new THREE.TubeGeometry(guard, 12, .17, 12, false);
    tube.translate(0, 0, z);
    g.add(new THREE.Mesh(tube, M.tyre));
  }
  return g;
}

function buildAftGear(M, g) {
  // Variante de nivelage illustrée par BBTM. Les pieds, la flèche et les
  // tirants sont des lectures photographiques, sans indication de charge.
  const y = deckY(1), headX = -.72, headY = y + 3.48;
  PART('Rouleau de poupe', 'Remorquage', 'main');
  cyl(M, .18, 1.56, -.062, y - .11, 0, g, M.steel, 24, 'z');
  for (const side of [-1, 1]) {
    box(M, .55, .42, .12, .033, y - .32, side * .84, g, M.black);
  }
  PART('Portique de nivelage (configuration de travail)', 'Remorquage', 'main');
  for (const side of [-1, 1]) {
    const top = [headX, headY, side * .72];
    for (const [x, z, r] of [[.92, 1.27, .112], [4.1, 1.49, .055]]) {
      const foot = [x, y + .14, side * z];
      box(M, .45, .2, .28, x, y, side * z, g, M.black);
      cyl(M, .105, .38, ...foot, g, M.steel, 16, 'z');
      beam(M, foot, top, r, M.black, g);
    }
    beam(M, [headX + .25, headY - .51, side * .803], [headX, headY, side * .28], .049, M.black, g);
  }
  box(M, .22, .23, 1.73, headX, headY - .11, 0, g, M.black);
  PART('Poulie du portique', 'Remorquage', 'main');
  for (const z of [-.085, .085]) box(M, .21, .35, .038, headX, headY - .43, z, g, M.black);
  cyl(M, .166, .13, headX, headY - .373, 0, g, M.steel, 24, 'z');
  cyl(M, .055, .24, headX, headY - .373, 0, g, M.black, 16, 'z');

  PART('Cabestan tribord', 'Mouillage & amarrage', 'main');
  const drum = revolved([[0, 0], [.35, 0], [.35, .06], [.29, .1], [.29, .58],
    [.32, .62], [.21, .66], [.18, .8], [.21, .94], [.32, .97], [.32, 1.02], [0, 1.02]]);
  const capstan = new THREE.Mesh(drum, M.black);
  capstan.position.set(6.22, deckY(6.22), 1.66);
  g.add(capstan);
}

/* ───────────────────────── mobilier et équipements (relevés sur les plans Topdeck, Maindeck, Below maindeck) ───────────────────────── */
function buildFurniture(M) {
  const G = { top: new PartGroup(), main: new PartGroup(), below: new PartGroup(), stairs: new PartGroup() };
  const rb = (g, mat, x0, x1, z0, z1, y, h) => box(M, x1 - x0, h, z1 - z0, (x0 + x1) / 2, y, (z0 + z1) / 2, g, mat);   // boîte par bornes
  const T = (px, py) => [5.373 + px * 0.00842, (py - 310) * 0.00842];                                                     // px du rendu Topdeck → m
  const Mn = (px, py) => [5.373 + px * 0.006615, (py - 519) * 0.006615];                                                  // px du rendu Maindeck → m
  const Bl = (px, py) => [5.373 + px * 0.006615, (py - 599) * 0.006615];                                                  // px du rendu Below → m
  const poly = (g, mat, pts, y, h) => extrude(pts, y, h, mat, g);
  const ring = (g, mat, r, tube, x, y, z, ax) => { const m = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 6, 18), mat); m.position.set(x, y, z); if (ax === 'y') m.rotation.x = Math.PI / 2; else m.rotation.y = Math.PI / 2; g.add(m); return m; };

  /* ═══ PONT SUPÉRIEUR (toit de la timonerie) ═══ */
  { const g = G.top, y0 = TOP_Y;
    // garde-corps : tracé relevé sur le plan (tube Ø≈45 mm, main courante 1,0 m + lisse 0,5 m, montants ≈ tous les 1 m)
    PART('Garde-corps du pont supérieur', 'Garde-corps & échelles', 'top'); const R = [[437, 163], [995, 182], [1027, 205], [1027, 405], [995, 445], [655, 453]].map(p => T(p[0], p[1]));
    for (let i = 0; i < R.length - 1; i++) { const a = R[i], b = R[i + 1];
      [0.5, 1.0].forEach(h => beam(M, [a[0], y0 + h, a[1]], [b[0], y0 + h, b[1]], 0.022, M.steel, g));
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 1.0)); for (let k = (i ? 1 : 0); k <= n; k++) { const u = k / n; cyl(M, 0.02, 1.0, a[0] + (b[0] - a[0]) * u, y0, a[1] + (b[1] - a[1]) * u, g, M.steel, 6); } }
    // radeau de sauvetage bâbord (cradle + conteneur orange + sangles)
    const raft = (x0, x1, zc, r) => { const L = x1 - x0, xc = (x0 + x1) / 2; rb(g, M.dark, x0 - 0.05, x1 + 0.05, zc - r - 0.05, zc + r + 0.05, y0, 0.05);
      cyl(M, r, L, xc, y0 + 0.05 + r, zc, g, M.orange, 18, 'x'); [-0.38, -0.19, 0, 0.19, 0.38].forEach(f => cyl(M, r + 0.012, 0.04, xc + f * L, y0 + 0.05 + r, zc, g, M.dark, 18, 'x'));
      [x0, x1].forEach(x => { const c = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.orange); c.scale.set(0.35, 1, 1); c.rotation.z = (x === x0 ? 1 : -1) * Math.PI / 2; c.position.set(x === x0 ? x0 : x1, y0 + 0.05 + r, zc); g.add(c); }); };
    const RXs = px => 9.05 + (px - 228) * 0.012, RZs = py => (py - 310) * 0.012; let a = [RXs(305), RZs(258)], b = [RXs(380)]; PART('Radeau de sauvetage bâbord', 'Sauvetage', 'top'); raft(a[0], b[0], a[1], 0.27);
    a = [RXs(262), RZs(385)]; b = [RXs(340)]; PART('Radeau de sauvetage tribord', 'Sauvetage', 'top'); raft(a[0], b[0], a[1], 0.27);
    PART('Taquets d’arrimage des radeaux', 'Mouillage & amarrage', 'top'); [[545, 390], [610, 390]].forEach(p => { const q = T(p[0], p[1]); rb(g, M.dark, q[0] - 0.05, q[0] + 0.05, q[1] - 0.12, q[1] + 0.12, y0, 0.12); });   // taquets d'arrimage
    // pied de mât : socle + projecteur + embase d'antenne
    PART('Pied de mât & projecteur', 'Électronique & navigation', 'top'); let q = T(550, 243); cyl(M, 0.1, 0.32, q[0], y0, q[1], g, M.black, 12); cyl(M, 0.05, 0.1, q[0], y0 + 0.32, q[1], g, M.steel, 8);
    PART('Embase d’antenne', 'Électronique & navigation', 'top'); q = T(565, 300); cyl(M, 0.1, 0.28, q[0], y0, q[1], g, M.black, 12);
    PART('Plan de masse d’antenne', 'Électronique & navigation', 'top'); q = T(551, 357); const el = cyl(M, 0.22, 0.03, q[0], y0, q[1], g, M.steel, 20); el.scale.set(1, 1, 0.55);
    // Deux groupes de ventilation en surplomb. Dégager l’EPIRB, les
    // deux radeaux et la trémie d’accès au toit.
    [-.18, 1.01].forEach((z, i) => {
      PART('Ventilateur arrière du toit n°' + (i + 1), 'Équipements du pont', 'top');
      box(M, .89, .09, 1.16, 8.77, y0, z, g, M.white);
      box(M, .53, .88, 1.17, 8.59, y0 + .09, z, g, M.white);
      cyl(M, .326, .035, 8.315, y0 + .52, z, g, M.dark, 24, 'x');
      cyl(M, .069, .05, 8.295, y0 + .52, z, g, M.steel, 16, 'x');
      ring(g, M.steel, .33, .02, 8.305, y0 + .52, z, 'x');
      for (let k = 0; k < 8; k++) {
        const d = k * Math.PI / 8, h = .32 * Math.sin(d), w = .32 * Math.cos(d);
        beam(M, [8.29, y0 + .52 - h, z - w], [8.29, y0 + .52 + h, z + w], .009, M.steel, g);
      }
    });
    // feux de toit / projecteurs d'angle (boîtier + embase)
    [[515, 115], [515, 502]].forEach((p, pi) => { PART('Feu de toit ' + (pi ? 'tribord' : 'bâbord'), 'Électronique & navigation', 'top'); const q2 = T(p[0], p[1]); rb(g, M.white, q2[0] - 0.21, q2[0] + 0.21, q2[1] - 0.21, q2[1] + 0.21, y0, 0.2); cyl(M, 0.1, 0.28, q2[0], y0 + 0.2, q2[1], g, M.dark, 12); cyl(M, 0.07, 0.12, q2[0], y0 + 0.48, q2[1], g, M.steel, 10); });
    PART('Coffret technique (bâbord)', 'Équipements du pont', 'top'); q = T(835, 112); rb(g, M.dark, q[0] - 0.17, q[0] + 0.17, q[1] - 0.17, q[1] + 0.17, y0, 0.28);                       // coffret (bâbord)
    // haut-parleur (avant bâbord) + sa potence
    PART('Haut-parleur de pont (porte-voix)', 'Électronique & navigation', 'top'); q = T(1055, 180); cyl(M, 0.04, 0.5, q[0], y0, q[1], g, M.steel, 8); const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.16, 0.34, 12, 1, true), M.dark); horn.rotation.z = -Math.PI / 2; horn.position.set(q[0] + 0.2, y0 + 0.55, q[1]); g.add(horn);
    // robinet / valve à croix (avant tribord)
    PART('Robinet à croix (avant tribord)', 'Équipements du pont', 'top'); q = T(968, 437); cyl(M, 0.04, 0.3, q[0], y0, q[1], g, M.steel, 8); beam(M, [q[0] - 0.2, y0 + 0.3, q[1]], [q[0] + 0.2, y0 + 0.3, q[1]], 0.02, M.dark, g); beam(M, [q[0], y0 + 0.3, q[1] - 0.2], [q[0], y0 + 0.3, q[1] + 0.2], 0.02, M.dark, g);
    PART('Prises / œillets de pont', 'Équipements du pont', 'top'); [[1018, 150], [920, 470]].forEach(p => { const q2 = T(p[0], p[1]); cyl(M, 0.045, 0.06, q2[0], y0, q2[1], g, M.dark, 10); });   // œillets / prises
    // trappe ronde centrale avant + 2 petits capots + dôme
    PART('Trappe ronde centrale avant', 'Équipements du pont', 'top'); q = T(1075, 310); cyl(M, 0.21, 0.08, q[0], y0, q[1], g, M.steel, 22); cyl(M, 0.15, 0.04, q[0], y0 + 0.08, q[1], g, M.dark, 20);
    PART('Capots de ventilation avant', 'Équipements du pont', 'top'); [271, 348].forEach(py => { const q2 = T(1075, py); cyl(M, 0.06, 0.2, q2[0], y0, q2[1], g, M.item, 10); });
    PART('Dôme de toit', 'Équipements du pont', 'top'); q = T(1080, 410); const dome = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.white); dome.position.set(q[0], y0, q[1]); dome.castShadow = true; g.add(dome);
    // Échelle bâbord extérieure, contre le dévers de la paroi arrière.
    PART('Échelle d’accès au toit', 'Garde-corps & échelles', 'top');
    const yb = deckY(8.26) + .05, zl = -1.21;
    for (const z of [zl - .22, zl + .22]) {
      beam(M, [8.26, yb, z], [8.26, y0 + 1.0, z], .022, M.steel, g);
      beam(M, [8.26, y0 + 1.0, z], [8.89, y0 + 1.0, z], .022, M.steel, g);
      beam(M, [8.89, y0 + 1.0, z], [8.89, y0, z], .022, M.steel, g);
      beam(M, [8.26, yb + .84, z], [8.8, yb + .84, z], .022, M.steel, g);
    }
    for (let y = yb + .25; y < y0 + .12; y += .3) beam(M, [8.26, y, zl - .22], [8.26, y, zl + .22], .016, M.steel, g);
  }

  /* ═══ PONT ARRIÈRE (plan Maindeck, zone de remorquage) ═══ */
  { const g = G.main, A = (px, py) => [-0.0247 + px * 0.003568, (py - 913) * 0.003568], dy = x => deckY(x) + 0.005;
    // plaque de remorquage (2.4 × 2.0 m) + croc de remorquage articulé
    PART('Plaque de remorquage', 'Remorquage', 'main'); let a = A(1098, 617), b = [6.29, 0.93]; rb(g, M.steel, a[0], b[0], a[1], b[1], dy(5), 0.05);
    PART('Croc de remorquage', 'Remorquage', 'main'); const hook = new PartGroup(); hook.position.set(6.24, dy(6) + 0.05, 0.50); hook.rotation.y = 0.9;
    rb(hook, M.steel, -0.25, 0.25, -0.1, 0.1, 0, 0.22); rb(hook, M.dark, 0.2, 0.7, -0.05, 0.05, 0.05, 0.12); cyl(M, 0.1, 0.35, 0.8, 0, 0, hook, M.steel, 10); g.add(hook);
    buildAftGear(M, g);
    PART('Double bitte de remorquage', 'Remorquage', 'main');
    rb(g, M.black, 6.65, 7.03, -1.12, .93, dy(6.8), .12);
    for (const z of [-.63, .51]) {
      cyl(M, .2, 1.22, 6.84, dy(6.8) + .12, z, g, M.black, 16);
      cyl(M, .25, .06, 6.84, dy(6.8) + 1.34, z, g, M.steel, 16);
    }
    cyl(M, .15, 2.12, 6.84, dy(6.8) + .73, -.06, g, M.black, 22, 'z');
    // treuil de remorquage : 2 joues + tambour (axe transversal)
    PART('Treuil de remorquage', 'Remorquage', 'main'); rb(g, M.engine, 7.36, 8.39, -0.80, -0.55, dy(7.8), 0.82); rb(g, M.engine, 7.36, 8.39, 0.48, 0.73, dy(7.8), 0.82); cyl(M, 0.3, 1.05, 7.88, dy(7.8) + 0.4, -0.04, g, M.dark, 20, 'z'); rb(g, M.engineB, 7.7, 8.1, -0.55, 0.48, dy(7.8) + 0.7, 0.14); rb(g, M.engineB, 7.36, 8.39, -0.55, 0.48, dy(7.8), 0.12); rb(g, M.dark, 7.7, 8.0, 0.73, 0.88, dy(7.8), 0.12);
    // trappes de visite Ø0.8 (couvercle + cerclage)
    [[432, 700], [703, 1130]].forEach((p, pi) => { PART('Trappe de visite arrière ' + (pi ? 'tribord' : 'bâbord'), 'Équipements du pont', 'main'); const c = A(p[0], p[1]); cyl(M, 0.4, 0.07, c[0], dy(c[0]), c[1], g, M.steel, 22); ring(g, M.dark, 0.4, 0.02, c[0], dy(c[0]) + 0.07, c[1], 'y'); cyl(M, 0.03, 0.04, c[0], dy(c[0]) + 0.07, c[1], g, M.dark, 8); });
    // bittes d'angle (Ø 0.36 à 0.45 m) et pièces de guidage sur les cadres de pavois
    [[553, 542], [553, 1281]].forEach((p, pi) => { PART('Bitte d’angle arrière ' + (pi ? 'tribord' : 'bâbord'), 'Mouillage & amarrage', 'main'); const c = A(p[0], p[1]); cyl(M, 0.18, 0.45, c[0], dy(c[0]), c[1], g, M.steel, 16); cyl(M, 0.22, 0.05, c[0], dy(c[0]) + 0.45, c[1], g, M.steel, 16); });
    [[20, 452, 490, 520], [20, 1306, 490, 1374]].forEach((r, ri) => { PART('Pièce de guidage arrière ' + (ri ? 'tribord' : 'bâbord'), 'Mouillage & amarrage', 'main'); const p0 = A(r[0], r[1]), p1 = A(r[2], r[3]); rb(g, M.dark, p0[0], p1[0], Math.min(p0[1], p1[1]), Math.max(p0[1], p1[1]), dy(1), 0.1); });
    [[114, 452, 181, 500], [275, 452, 341, 500], [114, 1325, 181, 1374], [275, 1325, 341, 1374]].forEach((r, ri) => { PART('Chaumard arrière ' + (ri < 2 ? 'bâbord' : 'tribord') + ' n°' + (ri % 2 + 1), 'Mouillage & amarrage', 'main'); const p0 = A(r[0], r[1]), p1 = A(r[2], r[3]); rb(g, M.steel, p0[0], p1[0], Math.min(p0[1], p1[1]), Math.max(p0[1], p1[1]), dy(1) + 0.1, 0.22); });   // chaumards
    PART('Anneau d’amarrage', 'Mouillage & amarrage', 'main'); let q = A(590, 945); ring(g, M.steel, 0.06, 0.015, q[0], dy(2) + 0.06, q[1], 'y'); cyl(M, 0.02, 0.06, q[0], dy(2), q[1], g, M.steel, 6);   // anneau d'amarrage
    // caillebotis bâbord (cadre + barres) : X 2.4–6.0, z −2.76…−2.06
    PART('Caillebotis bâbord', 'Équipements du pont', 'main'); a = A(675, 140); b = A(1690, 335); const gx0 = a[0], gx1 = b[0], gz0 = a[1], gz1 = b[1], gy = dy(4) + 0.15;
    [gz0, gz1].forEach(z => beam(M, [gx0, gy, z], [gx1, gy, z], 0.03, M.steel, g)); [gx0, gx1].forEach(x => beam(M, [x, gy, gz0], [x, gy, gz1], 0.03, M.steel, g));
    for (let x = gx0; x <= gx1; x += 0.3) beam(M, [x, gy, gz0], [x, gy, gz1], 0.012, M.steel, g); beam(M, [gx0, gy, (gz0 + gz1) / 2], [gx1, gy, (gz0 + gz1) / 2], 0.012, M.steel, g);
    // porte arrière tribord de la timonerie (vantail ouvert, charnière plan Maindeck 625,720)
    const door = (hx, hz, ex, ez, y, h) => { const L = Math.hypot(ex - hx, ez - hz), m = new THREE.Mesh(new THREE.BoxGeometry(L, h, 0.04), M.white); m.position.set((hx + ex) / 2, y + h / 2, (hz + ez) / 2); m.rotation.y = -Math.atan2(ez - hz, ex - hx); m.castShadow = true; g.add(m); return m; };
    PART('Porte arrière tribord de la timonerie', 'Fenêtres & portes', 'main'); door(8.8, 1.30, 9.33, 1.62, Y_CELL + 0.02, 2.25);                                          // vantail ouvert vers la cellule (ouverture percée dans le mur)
    G.door = door;
  }
  /* ═══ PONT AVANT (plan Maindeck) : guindeaux, bittes, embase de ventilation ═══ */
  { const g = G.main, F = (px, py) => [12.605 + px * 0.004109, (py - 792) * 0.004109], dy = x => deckY(x) + 0.005;
    PART('Embase de ventilation avant', 'Équipements du pont', 'main'); let a = F(655, 670), b = F(830, 915); rb(g, M.item, a[0], b[0], a[1], b[1], dy(15.5), 0.04);                       // embase + ventilation ronde à persiennes
    let c = F(748, 792); cyl(M, 0.16, 0.22, c[0], dy(15.5) + 0.04, c[1], g, M.steel, 20); ring(g, M.dark, 0.16, 0.015, c[0], dy(15.5) + 0.26, c[1], 'y'); for (let k = -2; k <= 2; k++) beam(M, [c[0] - 0.14, dy(15.5) + 0.27, c[1] + k * 0.05], [c[0] + 0.14, dy(15.5) + 0.27, c[1] + k * 0.05], 0.01, M.dark, g);
    // guindeaux jumeaux : socle, noix à empreintes, volant à 4 branches, chaîne
    [[-0.42, -0.36], [0.26, 0.36]].forEach(([zw, zc]) => { PART('Guindeau ' + (zc < 0 ? 'bâbord' : 'tribord'), 'Mouillage & amarrage', 'main');
      const bs = F(1120, 627); const x0 = 17.22, x1 = 17.76; rb(g, M.engineB, x0, x1, zc - 0.22, zc + 0.22, dy(17.5), 0.16);
      cyl(M, 0.13, 0.28, 17.5, dy(17.5) + 0.16, zc, g, M.steel, 12); cyl(M, 0.08, 0.14, 17.5, dy(17.5) + 0.44, zc, g, M.dark, 10);
      const wx = F(1085, 0)[0]; ring(g, M.dark, 0.19, 0.018, wx, dy(17.1) + 0.45, zw, 'y'); beam(M, [wx - 0.19, dy(17.1) + 0.45, zw], [wx + 0.19, dy(17.1) + 0.45, zw], 0.014, M.dark, g); beam(M, [wx, dy(17.1) + 0.45, zw - 0.19], [wx, dy(17.1) + 0.45, zw + 0.19], 0.014, M.dark, g); cyl(M, 0.02, 0.45, wx, dy(17.1), zw, g, M.dark, 6);
      for (let x = 17.3; x < 18.25; x += 0.12) ring(g, M.dark, 0.035, 0.01, x, dy(17.7) + 0.045, zc, (Math.round((x - 17.3) / 0.12) % 2) ? 'y' : 'z'); });
    PART('Coffre / rouleau central d’étrave', 'Mouillage & amarrage', 'main'); a = F(1035, 740); b = F(1120, 830); rb(g, M.steel, a[0], b[0], a[1], b[1], dy(17), 0.22);                                // coffre / rouleau central
    // bittes à croisillon + plaques d'embase (bâbord / tribord)
    [[0, [[715, 250], [1030, 365], [975, 437], [713, 330]], [[803, 310], [928, 357]]], [1, [[715, 1334], [1030, 1219], [975, 1147], [713, 1254]], [[803, 1273], [928, 1227]]]].forEach(([s, pl, bt]) => {
      PART('Plaque d’embase de bitte ' + (s ? 'tribord' : 'bâbord'), 'Mouillage & amarrage', 'main'); extrude(pl.map(p => F(p[0], p[1])), dy(16.2), 0.04, M.item, g); bt.forEach((p, i) => { PART('Bitte à croisillon ' + (s ? 'tribord' : 'bâbord') + ' n°' + (i + 1), 'Mouillage & amarrage', 'main'); const q = F(p[0], p[1]); cyl(M, 0.13, 0.4, q[0], dy(16.2) + 0.04, q[1], g, M.steel, 16); const bar = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.07), M.steel); bar.position.set(q[0] + 0.05, dy(16.2) + 0.46, q[1] + (s ? 0.06 : -0.06)); bar.rotation.y = (s ? 1 : -1) * 0.3; bar.castShadow = true; g.add(bar); }); });
    [[1170, 445, 1240, 515], [1170, 1070, 1240, 1140]].forEach((r, ri) => { PART('Patte d’oie / oreille de levage ' + (ri ? 'tribord' : 'bâbord'), 'Mouillage & amarrage', 'main'); const p0 = F(r[0], r[1]), p1 = F(r[2], r[3]); rb(g, M.steel, p0[0], p1[0], p0[1], p1[1], dy(17.5), 0.22); });   // pattes d'oie / oreilles de levage
    // bitte d'étrave à traverse
    PART('Bitte d’étrave à traverse', 'Mouillage & amarrage', 'main'); c = F(1500, 792); cyl(M, 0.13, 0.4, c[0], dy(18.7), c[1], g, M.steel, 16); rb(g, M.steel, c[0] - 0.06, c[0] + 0.06, -0.39, 0.39, dy(18.7) + 0.4, 0.08);
    // banc / consoles des bossoirs et feu de pont : mains courantes sur les 2 faces de la passerelle avant (plan Maindeck : 565-665 px)
    // porte tribord arrière de la timonerie : voir buildFurniture
  }
  /* ═══ TIMONERIE (plan Maindeck) : mobilier à y = pont + 0.02 ═══ */
  { const g = G.main, fy = x => Y_WH + 0.02;
    // table à manger (pied central) et banquette en L qui l'entoure
    PART('Table à manger', 'Timonerie – mobilier', 'main'); let a = Mn(643, 333), b = Mn(915, 458), y = fy(10.5); rb(g, M.wood, a[0], b[0], a[1], b[1], y + 0.72, 0.04);
    [0.28, 0.72].forEach(f => cyl(M, 0.05, 0.72, a[0] + (b[0] - a[0]) * f, y, (a[1] + b[1]) / 2, g, M.steel, 8));
    PART('Banquette bâbord', 'Timonerie – mobilier', 'main'); a = Mn(643, 250); b = Mn(995, 325); rb(g, M.cushion, a[0], b[0], a[1], b[1], y, 0.45); rb(g, M.cushion, a[0], b[0], a[1], a[1] + 0.08, y + 0.45, 0.45);
    PART('Banquette en retour', 'Timonerie – mobilier', 'main'); a = Mn(925, 325); b = Mn(995, 465); rb(g, M.cushion, a[0], b[0], a[1], b[1], y, 0.45); rb(g, M.cushion, b[0] - 0.08, b[0], a[1], b[1], y + 0.45, 0.45);
    // caisson bâbord (placard / frigo) et plan de travail tribord (2 éléments, angle arrondi côté avant)
    PART('Caisson bâbord (placard / frigo)', 'Timonerie – mobilier', 'main'); a = Mn(1018, 243); b = Mn(1112, 465); y = fy(12.4); rb(g, M.counter, a[0], b[0], a[1], b[1], y, 0.9); rb(g, M.wood, a[0] - 0.01, b[0] + 0.01, a[1] - 0.01, b[1] + 0.01, y + 0.9, 0.03);
    [[865, 962], [962, 1125]].forEach((r, ri) => { PART('Plan de travail tribord n°' + (ri + 1), 'Timonerie – mobilier', 'main'); a = Mn(r[0], 708); b = Mn(r[1], 803); y = fy(11.9); rb(g, M.counter, a[0], b[0], a[1], b[1], y, 0.9); rb(g, M.wood, a[0] - 0.01, b[0] + 0.01, a[1] - 0.01, b[1] + 0.01, y + 0.9, 0.03); });
    // Le pupitre et ses deux ailes s’appuient sur la face intérieure de
    // la cloison avant (x = 15 m, épaisseur 12 cm). Le fauteuil reste libre.
    y = fy(13.1);
    const front = 15 - .12 / 2, desk = y + .80;
    const station = 'Timonerie – poste de conduite';
    const controls = 'Timonerie – écrans & commandes';
    for (const [side, name] of [[-1, 'bâbord'], [1, 'tribord']]) {
      PART('Console de conduite ' + name, station, 'main');
      const z = side * .59;
      box(M, front - 13.95, .76, .58, (13.95 + front) / 2, y, z, g, M.dark);
      box(M, front - 13.76, .04, .58, (13.76 + front) / 2, desk - .04, z, g, M.black);
    }
    PART('Pupitre central', station, 'main');
    rb(g, M.dark, 13.95, front, -.30, .30, y, .76);
    rb(g, M.black, 13.76, front, -.30, .30, desk - .04, .04);
    // Petite platine en porte-à-faux sous l’arrêt d’urgence déjà repéré
    // au plan G2. Le volume au-dessous demeure libre pour les jambes.
    rb(g, M.dark, 13.445, 13.81, -.206, .058, desk, .13);
    PART('Fauteuil du pilote', 'Timonerie – poste de conduite', 'main'); a = Mn(1120, 478); b = Mn(1195, 555); cyl(M, 0.06, 0.45, (a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2, g, M.steel, 8); rb(g, M.black, a[0], b[0], a[1], b[1], y + 0.45, 0.1); rb(g, M.black, a[0] - 0.02, a[0] + 0.1, a[1], b[1], y + 0.55, 0.55);
    [[1140, 465], [1140, 568]].forEach(p => { const q = Mn(p[0], p[1]); rb(g, M.black, q[0] - 0.12, q[0] + 0.12, q[1] - 0.03, q[1] + 0.03, y + 0.6, 0.05); });   // accoudoirs
    PART('Tapis de pied du pilote', 'Timonerie – poste de conduite', 'main'); a = Mn(1238, 475); b = Mn(1280, 550); rb(g, M.dark, a[0], b[0], a[1], b[1], y, 0.03);
    // écrans (radar/ECDIS, caméras, instruments) : cadre + dalle tournée vers le pilote, inclinés
    const mon = (x, yy, z, w, h) => { const grp = new PartGroup(); grp.position.set(x, yy, z); grp.rotation.z = 0.28; const fr = new THREE.Mesh(new THREE.BoxGeometry(0.035, h, w), M.black); fr.position.y = h / 2; grp.add(fr);
      const sc = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.04, h - 0.04), M.screen); sc.rotation.y = -Math.PI / 2; sc.position.set(-0.019, h / 2, 0); grp.add(sc); g.add(grp); };
    // Les six écrans regardent le siège et restent sous la coupe du pont principal.
    for (const [side, name] of [[-1, 'bâbord'], [1, 'tribord']]) {
      for (const [i, offset] of [.445, .728].entries()) {
        PART('Écran de console ' + name + ' n°' + (i + 1), controls, 'main');
        mon(14.30, desk, side * offset, .267, .237);
      }
      PART('Écran du pupitre central ' + name, controls, 'main');
      cyl(M, .02, .036, 14.41, desk, side * .144, g, M.dark, 6);
      mon(14.41, desk + .036, side * .144, .274, .202);
      PART('Manette de commande ' + name, controls, 'main');
      box(M, .10, .05, .07, 13.89, desk, side * .425, g, M.dark);
      cyl(M, .012, .12, 13.89, desk + .04, side * .425, g, M.black, 6);
      PART('Panneau de commande ' + name, controls, 'main');
      box(M, .15, .03, .14, 13.89, desk, side * .669, g, M.dark);
    }
    // escalier bâbord/tribord (voir stairs)
  }

  /* ═══ ESCALIERS : escalier en U tribord (sol des locaux → cellule au niveau du pont arrière → timonerie) + 3 marches vers la salle des machines ═══ */
  const flight = (g, xa, ya, xb, yb, z0, z1, n, rail) => {                                                           // volée de (xa,ya) à (xb,yb) montant dans le sens a→b
    [z0 + 0.03, z1 - 0.03].forEach(z => beam(M, [xa, ya - 0.02, z], [xb, yb - 0.02, z], 0.03, M.steel, g));
    for (let k = 1; k <= n; k++) { const f = k / n, xx = xa + (xb - xa) * f, yy = ya + (yb - ya) * f; rb(g, M.steel, xx - Math.abs(xb - xa) / n * 0.5, xx + Math.abs(xb - xa) / n * 0.5, z0 + 0.03, z1 - 0.03, yy - 0.035, 0.035); }
    if (rail) [z0 + 0.03, z1 - 0.03].forEach(z => beam(M, [xa, ya + 0.95, z], [xb, yb + 0.95, z], 0.02, M.steel, g)); };
  PART('Escalier en U – volée basse (locaux → cellule)', 'Escaliers', 'below'); flight(G.stairs, 11.35, FLOOR_FWD + 0.02, 10.41, Y_CELL, 1.12, 1.87, 9, true);                                     // volée 1 : montée vers l'arrière (flèche ← du plan Below)
  PART('Escalier en U – volée haute (cellule → timonerie)', 'Escaliers', 'main'); flight(G.stairs, 10.22, Y_CELL, 11.06, Y_WH, 0.40, 1.12, 7, true);                                                 // volée 2 : montée vers l'avant (flèche → du plan Maindeck)
  PART('Marches de la salle des machines', 'Escaliers', 'below'); flight(G.stairs, 8.53, FLOOR_AFT + 0.02, 9.46, FLOOR_FWD + 0.02, -0.37, 0.38, 3, false);                          // 3 marches : salle des machines → locaux (plan Below 477-617 × 543-657)
  PART('Escalier des cabines avant', 'Escaliers', 'below'); flight(G.stairs, 14.87, FLOOR_BOW + 0.02, 14.06, FLOOR_FWD + 0.02, -0.50, 0.25, 3, true);                         // 3 marches avant (plan Below 1313-1435 × 523-637)

  /* ═══ LOCAUX SOUS LE PONT (plan Below maindeck) : sanitaires + coin cuisine ═══ */
  { const g = G.below, fy = FLOOR_FWD + 0.02;
    PART('Bac de douche', 'Sanitaires & cuisine', 'below'); let a = Bl(680, 288), b = Bl(808, 415); rb(g, M.white, a[0], b[0], a[1], b[1], fy, 0.1);                               // bac de douche
    PART('Colonne de douche', 'Sanitaires & cuisine', 'below'); let q = Bl(703, 317); cyl(M, 0.03, 1.9, q[0], fy, q[1], g, M.steel, 6); cyl(M, 0.11, 0.03, q[0] + 0.05, fy + 1.9, q[1], g, M.steel, 14);
    PART('WC', 'Sanitaires & cuisine', 'below'); q = Bl(851, 315); const wc = cyl(M, 0.22, 0.4, q[0], fy, q[1], g, M.white, 18); wc.scale.set(1, 1, 1.5); const seat = cyl(M, 0.22, 0.03, q[0], fy + 0.4, q[1], g, M.dark, 18); seat.scale.set(0.95, 1, 1.4);
    PART('Réservoir de chasse', 'Sanitaires & cuisine', 'below'); a = Bl(817, 258); b = Bl(885, 292); rb(g, M.white, a[0], b[0], a[1], b[1], fy + 0.4, 0.45);                              // réservoir de chasse
    PART('Lavabo', 'Sanitaires & cuisine', 'below'); a = Bl(680, 426); b = Bl(736, 525); rb(g, M.white, a[0], b[0], a[1], b[1], fy, 0.85); q = Bl(708, 475); cyl(M, 0.15, 0.03, q[0], fy + 0.85, q[1], g, M.steel, 16);  // lavabo
    PART('Réfrigérateur', 'Sanitaires & cuisine', 'below'); a = Bl(630, 662); b = Bl(727, 757); rb(g, M.white, a[0], b[0], a[1], b[1], fy, 0.85);                                   // réfrigérateur
    PART('Plan de travail de la cuisine', 'Sanitaires & cuisine', 'below'); a = Bl(737, 660); b = Bl(903, 768); rb(g, M.counter, a[0], b[0], a[1], b[1], fy, 0.88); rb(g, M.wood, a[0] - 0.01, b[0] + 0.01, a[1] - 0.01, b[1] + 0.01, fy + 0.88, 0.03);   // plan de travail
    PART('Meuble de cuisine', 'Sanitaires & cuisine', 'below'); a = Bl(1045, 637); b = Bl(1130, 870); rb(g, M.counter, a[0], b[0], a[1], b[1], fy, 0.88);                               // meuble cuisine + plaque de cuisson
    PART('Plaque de cuisson', 'Sanitaires & cuisine', 'below'); a = Bl(1058, 683); b = Bl(1122, 772); rb(g, M.black, a[0], b[0], a[1], b[1], fy + 0.88, 0.02);
    [[1073, 700], [1103, 722], [1080, 750]].forEach(p => { const c = Bl(p[0], p[1]); cyl(M, 0.07, 0.015, c[0], fy + 0.9, c[1], g, M.steel, 14); });

    /* — cloisons du plan Below (px du rendu → m) avec ouvertures de portes —
       fy → plafond : sous-face du pont principal */
    let WN = 0; const yTop = x => deckY(x) - 0.05, WALL = (p0, p1, doors, th, nm) => { PART(nm || ('Cloison n°' + (++WN)), 'Cloisons', 'below'); const a = Bl(p0[0], p0[1]), b = Bl(p1[0], p1[1]), L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, y0 = floorY(a[0]) + 0.02;
      const ops = (doors || []).map(d => { const q0 = Bl(d[0], d[1]), q1 = Bl(d[2], d[3]), s0 = (q0[0] - a[0]) * ux + (q0[1] - a[1]) * uz, s1 = (q1[0] - a[0]) * ux + (q1[1] - a[1]) * uz; return [Math.min(s0, s1), Math.max(s0, s1), y0, y0 + 1.95]; });
      hullWall(g, M.wall, a, b, y0, yTop((a[0] + b[0]) / 2), th || 0.07, ops); };
    WALL([617, 120], [617, 1080], [[617, 548, 617, 655]], 0.1, 'Cloison de la salle des machines');                                  // cloison de la salle des machines (porte vers les 3 marches)
    WALL([617, 278], [898, 278], null, 0.07, 'Cloison latérale des sanitaires (bâbord)'); WALL([898, 120], [898, 535], null, 0.07, 'Cloison avant – soute bâbord'); WALL([898, 910], [898, 1080], null, 0.07, 'Cloison avant – soute tribord');   // sanitaires / soutes latérales
    WALL([617, 535], [898, 535], [[730, 535, 835, 535]], 0.07, 'Cloison des sanitaires (porte D1)');                                        // sanitaires – porte D1
    WALL([617, 910], [898, 910], null, 0.07, 'Cloison côté tribord (arrière)');
    WALL([898, 507], [1313, 507], [[1065, 507, 1160, 507]], 0.07, 'Cloison du couloir bâbord (porte D2)');                                     // couloir bâbord – porte D2 (cabine bâbord)
    WALL([1313, 168], [1313, 507], null, 0.07, 'Cloison de la cabine bâbord');
    WALL([1045, 637], [1460, 637], [[1160, 637, 1255, 637]], 0.07, 'Cloison du couloir tribord (porte D3)');                                    // couloir tribord – porte D3 (cabine tribord)
    WALL([1130, 637], [1130, 970], null, 0.07, 'Cloison de la cabine tribord (arrière)'); WALL([1457, 637], [1457, 925], null, 0.07, 'Cloison de la cabine tribord (avant)');
    { const x = 17.2; PART('Cloison d’abordage (x = 17,20 m)', 'Cloisons', 'below'); hullWall(g, M.wall, [x, -3.2], [x, 3.2], floorY(x) + 0.02, yTop(x), 0.08, null); }   // cloison avant (plan : x = 17,20 m)
    // vantaux ouverts, calés sur les arcs du plan (charnière, extrémité ouverte)
    const dr = (h, e) => { const hh = Bl(h[0], h[1]), ee = Bl(e[0], e[1]), L = Math.hypot(ee[0] - hh[0], ee[1] - hh[1]), m = new THREE.Mesh(new THREE.BoxGeometry(L, 1.95, 0.04), M.wood); m.position.set((hh[0] + ee[0]) / 2, fy + 0.975, (hh[1] + ee[1]) / 2); m.rotation.y = -Math.atan2(ee[1] - hh[1], ee[0] - hh[0]); m.castShadow = true; g.add(m); };
    PART('Porte D1 (sanitaires)', 'Fenêtres & portes', 'below'); dr([835, 540], [768, 628]); PART('Porte D2 (cabine bâbord)', 'Fenêtres & portes', 'below'); dr([1160, 507], [1122, 412]); PART('Porte D3 (cabine tribord)', 'Fenêtres & portes', 'below'); dr([1160, 640], [1200, 735]);
    /* — aménagements complémentaires du plan Below — */
    // cabines : couchettes (matelas + oreiller) bâbord avant (couchette en V) et tribord
    const bunk = (c, h) => { const P = c.map(p => Bl(p[0], p[1])); const sh = P.map(p => [p[0], p[1]]); extrude(sh, (floorY(P[0][0]) + 0.02), 0.22, M.wood, g); const mt = P.map((p, i) => { const q = P[(i + 1) % 4], r = P[(i + 3) % 4]; return [p[0] * 0.9 + (q[0] + r[0]) * 0.05 + (P[(i + 2) % 4][0] - p[0]) * 0.02, p[1] * 0.9 + (q[1] + r[1]) * 0.05 + (P[(i + 2) % 4][1] - p[1]) * 0.02]; }); extrude(mt, (floorY(P[0][0]) + 0.02) + 0.22, 0.2, M.cushion, g); };
    const Bf = (px, py) => [12.07 + px * 0.004410, (py - 938) * 0.004410];                                               // px du rendu avant (bfwd) → m
    PART('Couchette avant (en V)', 'Cabines', 'below'); { const P = [[555, 400], [995, 583], [900, 805], [452, 628]].map(p => Bf(p[0], p[1])); extrude(P, (floorY(P[0][0]) + 0.02), 0.22, M.wood, g); const cx = P.reduce((s, p) => s + p[0], 0) / 4, cz = P.reduce((s, p) => s + p[1], 0) / 4; extrude(P.map(p => [cx + (p[0] - cx) * 0.9, cz + (p[1] - cz) * 0.9]), (floorY(P[0][0]) + 0.02) + 0.22, 0.2, M.cushion, g); }
    PART('Couchette tribord', 'Cabines', 'below'); { const P = [[180, 1000], [660, 1010], [670, 1425], [180, 1495]].map(p => Bf(p[0], p[1])); const cx = P.reduce((s, p) => s + p[0], 0) / 4, cz = P.reduce((s, p) => s + p[1], 0) / 4; extrude(P, (floorY(P[0][0]) + 0.02), 0.22, M.wood, g); extrude(P.map(p => [cx + (p[0] - cx) * 0.92, cz + (p[1] - cz) * 0.92]), (floorY(P[0][0]) + 0.02) + 0.22, 0.2, M.cushion, g); }
    PART('Couchette bâbord', 'Cabines', 'below'); { const P = [[0, 360], [310, 380], [305, 575], [0, 562]].map(p => Bf(p[0], p[1])); const cx = P.reduce((s, p) => s + p[0], 0) / 4, cz = P.reduce((s, p) => s + p[1], 0) / 4; extrude(P, (floorY(P[0][0]) + 0.02), 0.22, M.wood, g); extrude(P.map(p => [cx + (p[0] - cx) * 0.92, cz + (p[1] - cz) * 0.92]), (floorY(P[0][0]) + 0.02) + 0.22, 0.2, M.cushion, g); }   // couchette bâbord
    [[350, 425, 418, 535], [565, 1285, 645, 1390]].forEach((r, ri) => { PART('Trappe de rangement ' + (ri ? 'tribord' : 'bâbord'), 'Cabines', 'below'); const p0 = Bf(r[0], r[1]), p1 = Bf(r[2], r[3]); rb(g, M.item, Math.min(p0[0], p1[0]), Math.max(p0[0], p1[0]), Math.min(p0[1], p1[1]), Math.max(p0[1], p1[1]), (floorY(p0[0]) + 0.02) + 0.2, 0.05); });  // trappes de rangement sous couchettes
    PART('Puits à chaîne', 'Mouillage & amarrage', 'below'); { const a2 = Bf(947, 832), b2 = Bf(1070, 1130); rb(g, M.counter, a2[0], b2[0], a2[1], b2[1], (floorY(a2[0]) + 0.02), 0.55); }           // caisson / puits à chaîne
    PART('Trappe du coqueron avant', 'Cabines', 'below');
    const aft = Bf(1163, 748), fore = Bf(1290, 1130);
    let hatchY = Math.max(floorY(aft[0]) + .02, keelY(fore[0]) + .13);
    while (hatchY < 0 && halfWidthAt(fore[0], hatchY) < Math.max(-aft[1], fore[1])) hatchY += .02;
    rb(g, M.item, aft[0], fore[0], aft[1], fore[1], hatchY, .1);
    // Les silencieux sont placés sous le pont latéral, au-dessus du bouchain.
    const Eg = (px, py) => [-.0247 + px * .003868, (py - 1070) * .003868], fe = -.54;
    [[622, 425, 958, 571], [622, 1569, 958, 1715]].forEach((r, ri) => { PART('Silencieux d’échappement ' + (ri ? 'tribord' : 'bâbord'), 'Machines', 'below'); const p0 = Eg(r[0], r[1]), p1 = Eg(r[2], r[3]); rb(g, M.pipe, p0[0], p1[0], p0[1], p1[1], fe + 0.35, 0.95); [0.25, 0.5, 0.75].forEach(f => rb(g, M.dark, p0[0] + (p1[0] - p0[0]) * f - 0.02, p0[0] + (p1[0] - p0[0]) * f + 0.02, p0[1] - 0.02, p1[1] + 0.02, fe + 0.35, 0.97)); });
    [[-1, 498, 540], [1, 1642, 1600]].forEach(([s, y1, y2]) => { PART('Ligne d’échappement ' + (s < 0 ? 'bâbord' : 'tribord'), 'Machines', 'below'); const o = Eg(958, y1), c = Eg(1030, y1), d = Eg(1250, 800 + (s > 0 ? 540 : 0)); beam(M, [o[0], fe + 0.9, o[1]], [c[0], fe + 0.9, c[1]], 0.07, M.pipe, g); beam(M, [c[0], fe + 0.9, c[1]], [d[0], fe + 0.9, d[1]], 0.07, M.pipe, g); });
    [[-1, 465, 528], [1, 1612, 1675]].forEach(([s, y1, y2]) => {
      PART('Sortie d’échappement ' + (s < 0 ? 'bâbord' : 'tribord'), 'Machines', 'below');
      const [x, z] = Eg(622, (y1 + y2) / 2);
      // Couper les sorties au niveau du bordé arrondi et non à x négatif.
      let end = 0;
      while (end < x && halfWidthAt(end, fe + .9) < Math.abs(z)) end += .02;
      cyl(M, .12, x - end + .06, (x + end - .06) / 2, fe + .9, z, g, M.pipe, 14, 'x');
      [[505, 545], [585, 605]].forEach(([fa, fb]) => {
        const mid = Eg((fa + fb) / 2, 0);
        cyl(M, .17, (fb - fa) * .003868, mid[0], fe + .9, z, g, M.steel, 14, 'x');
      });
    });
    // Les deux têtes de mèche sont au-dessus des safrans dans le local de barre.
    for (const side of [-1, 1]) {
      PART('Tête de mèche ' + (side < 0 ? 'bâbord' : 'tribord'), 'Gouverne', 'below');
      cyl(M, .136, .46, .88, -.24, side * 1.25, g, M.steel, 20);
      cyl(M, .18, .095, .88, .22, side * 1.25, g, M.engineB, 20);
      cyl(M, .07, .096, .88, .315, side * 1.25, g, M.dark, 10);
    }
    PART('Barre de liaison de gouverne', 'Gouverne', 'below');
    cyl(M, .046, 2.5, 1.01, .26, 0, g, M.steel, 10, 'z');
  }
  return G;
}

/* ───────────────────────── tracés du plan posés sur le pont ───────────────────────── */
// Le tracé d’origine dépasse du tableau arrière et les croix des soutes
// débordent du bordé. Leurs volumes dédiés remplacent ces seules marques.
function oldTankMark(a) {
  if (a.length !== 4) return false;
  const [x0, z0, x1, z1] = a;
  const aft = Math.min(x0, x1) >= -.56 && Math.max(x0, x1) <= .66 &&
    Math.max(Math.abs(z0), Math.abs(z1)) <= .84;
  const wing = Math.min(x0, x1) > 9.44 && Math.max(x0, x1) < 11.32 &&
    Math.abs(x0 - x1) > 1.8 && Math.abs(z0 - z1) > 1 && Math.abs(z0 + z1) > 5;
  return aft || wing;
}

function buildLinework(level, yFn, color) {
  const g = new PartGroup(), pos = [], hv = [], D = DATA.levels[level];
  const push = (arr, a, extra) => {
    if (level === 'below' && oldTankMark(a)) return;
    for (let i = 0; i + 3 < a.length; i += 2) {
      const x1 = a[i], z1 = a[i + 1], x2 = a[i + 2], z2 = a[i + 3];
      arr.push(x1, yFn(x1) + .012 + extra, z1, x2, yFn(x2) + .012 + extra, z2);
    }
  };
  D.lines.forEach(a => push(pos, a, 0)); D.heavy.forEach(a => push(hv, a, .004));
  const mk = (arr, col, op) => { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); return new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: C(col), transparent: op < 1, opacity: op })); };
  const l1 = mk(pos, color, 0.55), l2 = mk(hv, 0x0f2a47, 1); g.add(l1, l2); g.userData.mats = [l1.material, l2.material]; return g;
}

/* ───────────────────────── cloisons (traits épais des plans) ───────────────────────── */
function buildBulkheads(M, level) {
  const g = new PartGroup(), H = DATA.levels[level].heavy;
  if (level !== 'below') return g;
  H.filter(a => a.length / 2 <= 30 && !a.every((v, i) => i % 2 === 0 || Math.abs(v) > 2.7)).forEach((a, wi) => {
    // Conserver la numérotation des autres cloisons pour les permis existants.
    if (oldTankMark(a)) return;
    const points = a.map((v, i) => {
      if (i % 2 === 0) return v;
      const lim = Math.max(halfWidthAt(a[i - 1], floorY(a[i - 1]) + .3) - .04, .2);
      return Math.sign(v) * Math.min(Math.abs(v), lim);
    });
    PART('Cloison structurelle (plan) n°' + (wi + 1), 'Cloisons', 'below');
    wall(points, x => floorY(x) + .02, x => deckY(x) - .04, .05, M.wall, g);
  });
  return g;
}
/* ───────────────────────── équipements du Safety Plan (Damen Stan Tug 1906, dessin 570-00-001 rév. B) ───────────────────────── */
function buildSafety(M, g) {
  const SX = px => (px - 247) / 67.8, MZ = py => (py - 783) / 67.8, BZ = py => (py - 1443) / 67.8;   // px du plan de sécurité (pont principal / sous le pont) → m
  const RX = px => 9.05 + (px - 228) * 0.012, RZ = py => (py - 310) * 0.012;                          // px du plan du toit → m
  const dOff = deckY(5) - Y_CELL, fy = (x, z) => (x >= 8.8 && x <= 15.0) ? ((x <= 11.06 && z >= 0.4 && z <= 2.0) ? Y_CELL : Y_WH) : (x < 8.8 ? Y_CELL : deckY(x) - dOff);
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
  const ext = (name, x, y, z, deck, kind) => { PART(name, 'Sécurité incendie', deck); const col = { co2: M.red, foam: M.red, pow: M.red }[kind] || M.red, lab = { c5: 'CO2\n5kg', c2: 'CO2\n2kg', f6: 'F\n6l', p9: 'P\n9kg', p6: 'P\n6kg' }[kind];
    cyl(M, 0.075, 0.42, x, y, z, g, col, 20); cyl(M, 0.077, 0.045, x, y + 0.14, z, g, kind === 'f6' ? M.yellow : M.white, 20); cyl(M, 0.04, 0.06, x, y + 0.42, z, g, M.black, 14); box(M, 0.03, 0.025, 0.13, x, y + 0.5, z, g, M.black);
    const h = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.009, 6, 16, Math.PI * 1.3), M.black); h.position.set(x, y + 0.3, z); h.rotation.x = Math.PI / 2; g.add(h); post(x + 0.14, y, z, lab, WH, 0.95); };
  const locker = (name, cat, deck, x, y, z, w, h, d, mat, txt, col) => { PART(name, cat, deck); box(M, w, h, d, x, y, z, g, mat); sign(x, y + h * 0.55, z + (z > 0 ? -1 : 1) * (d / 2 + 0.004), txt, col, Math.min(0.24, h * 0.7)); };
  const ORG = M.orange, S = 'Sauvetage', I = 'Sécurité incendie', E = 'Sécurité & secours';

  /* ═══ PONT PRINCIPAL – timonerie ═══ */
  let x, z, y;
  [[838, 668, 'Pompe incendie (timonerie)'], [838, 685, 'Vanne d’urgence combustible'], [838, 698, 'Arrêt d’urgence ventilation machine']].forEach(([px, py, nm], i) => { x = SX(px) + 0.12; z = MZ(py); y = fy(x, z); PART(nm, i === 2 ? E : I, 'main');
    if (i === 0) { box(M, 0.4, 0.3, 0.3, x, y, z, g, M.engineB); cyl(M, 0.1, 0.12, x, y + 0.3, z, g, M.red, 18); sign(x, y + 0.5, z, '<', RD, 0.18); }
    if (i === 1) { cyl(M, 0.03, 0.5, x, y, z, g, M.steel, 8); cyl(M, 0.12, 0.03, x, y + 0.5, z, g, M.red, 16); sign(x, y + 0.95, z, 'FUEL\nVALVE', WH, 0.2); }
    if (i === 2) { box(M, 0.14, 0.2, 0.08, x, y + 1.2, z, g, M.red); cyl(M, 0.035, 0.04, x + 0.0, y + 1.32, z + 0.05, g, M.white, 12, 'z'); } });
  x = SX(905); z = MZ(643); y = fy(x, z) ; PART('Fermeture ventilation n°1', 'Sécurité & secours', 'main'); box(M, 0.28, 0.18, 0.06, x, y + 1.9, z, g, M.exit); sign(x, y + 1.9, z + 0.04, 'M', GR, 0.16);
  // 570-00-001 B. Les anneaux sont à l’extérieur des parois (±2,04 m).
  // Hauteur indicative pour conserver tout l’anneau dans la coupe du pont principal.
  for (const [px, side, name] of [[937, -1, 'Bouée avec ligne de vie (bâbord)'], [935, 1, 'Bouée avec lampe à éclat (tribord)']]) {
    PART(name, S, 'main');
    const bx = SX(px), by = Y_WH + 0.65, bz = side * 2.18;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.085, 14, 28), M.signR);
    ring.position.set(bx, by, bz);
    g.add(ring);
    for (let k = 0; k < 4; k++) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.088, 14, 6, Math.PI / 5), M.white);
      band.position.copy(ring.position);
      band.rotation.z = k * Math.PI / 2 + Math.PI * 0.2;
      g.add(band);
    }
    if (side < 0) cyl(M, 0.04, 0.12, bx + 0.35, by - 0.12, bz, g, M.steel, 8, 'z');
    else cyl(M, 0.04, 0.1, bx + 0.35, by, bz, g, M.yellow, 10);
    sign(bx - 0.55, by, bz, side < 0 ? 'LIGNE' : 'LAMPE', GR, 0.2, false, side < 0 ? Math.PI : 0);
  }
  x = SX(960); z = MZ(685); y = fy(x, z); locker('Casier combinaisons étanches ×6', S, 'main', x - 0.3, y, z, 0.5, 0.9, 0.45, ORG, 'SUIT\n×6', GR); locker('Casier gilets de sauvetage ×10', S, 'main', x + 0.3, y, z, 0.5, 0.9, 0.45, ORG, 'GILET\n×10', GR);
  x = SX(1062); z = MZ(685); y = fy(x, z); locker('Radios VHF portatives ×2', E, 'main', x, y + 1.1, z - 0.18, 0.3, 0.2, 0.12, M.dark, 'VHF\n×2', GR);
  x = SX(1075); locker('Balise de détresse SART', E, 'main', x, y + 1.1, z - 0.18, 0.22, 0.2, 0.12, M.dark, 'SART', GR);
  x = SX(1088); locker('Pharmacie', E, 'main', x, y + 0.9, z - 0.18, 0.4, 0.35, 0.18, M.white, '+', GR);
  x = SX(1095); z = MZ(648); y = fy(x, z); locker('Fusées de détresse ×3 (boîte étanche)', S, 'main', x, y + 0.9, z - 0.15, 0.4, 0.2, 0.18, M.orange, 'FUSÉES\n×3', GR);
  x = SX(1170); z = MZ(652); locker('Fumigènes flottants ×2', S, 'main', x, y + 0.9, z - 0.15, 0.4, 0.2, 0.18, M.orange, 'FUMI-\nGÈNE ×2', GR);
  [[1130, 'a'], [1190, 'b']].forEach(([px, k], i) => { x = SX(px); z = MZ(640); PART('Fermeture ventilation n°' + (2 + i), E, 'main'); box(M, 0.28, 0.18, 0.06, x, Y_WH + 1.9, z, g, M.exit); sign(x, Y_WH + 1.9, z + 0.04, 'M', GR, 0.16); });
  x = SX(1210); z = MZ(730); y = fy(x, z); PART('Alarme générale / alarme incendie', I, 'main'); cyl(M, 0.1, 0.12, x, y + 1.6, z, g, M.red, 18); sign(x, y + 1.9, z, 'ALARM', RD, 0.2);
  PART('Panneau de commande extinction fixe', I, 'main'); box(M, 0.34, 0.44, 0.1, x + 0.3, y + 1.0, z, g, M.white); sign(x + 0.3, y + 1.0, z + 0.06, '▲', WH, 0.25);
  x = SX(1165); z = MZ(777); y = fy(x, z); PART('Arrêt d’urgence (poste de conduite)', E, 'main'); box(M, 0.14, 0.14, 0.04, x, y + 0.95, z, g, M.yellow); cyl(M, 0.035, 0.03, x, y + 0.95 + 0.14 / 2, z, g, M.red, 14);
  x = SX(1275); z = MZ(828); y = fy(x, z); PART('Cloche du navire', E, 'main'); { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.13, 0.22, 16, 1, true), M.brass || M.steel); b.position.set(x, y + 1.5, z); g.add(b); const t = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), M.steel); t.position.set(x, y + 1.38, z); g.add(t); pole(x, y, z, 1.4); }


  x = SX(1075); z = MZ(882); y = fy(x, z); PART('Panneau contrôle détection incendie', I, 'main'); box(M, 0.4, 0.5, 0.1, x, y + 0.9, z + 0.2, g, M.white); sign(x, y + 1.15, z + 0.14, 'DETEC\nINCENDIE', RD, 0.2);
  PART('Plan de sécurité n°1', E, 'main'); post(SX(792), fy(SX(792), MZ(850)), MZ(850), 'FIRE\nPLAN', RD, 1.0);
  PART('Plan de sécurité n°2', E, 'main'); post(SX(927), fy(SX(927), MZ(885)), MZ(885), 'FIRE\nPLAN', RD, 1.0);
  x = SX(728); z = MZ(951); y = fy(x, z); PART('Bouche d’incendie (pont arrière)', I, 'main'); cyl(M, 0.05, 0.4, x, y, z, g, M.steel, 10); cyl(M, 0.12, 0.03, x, y + 0.4, z, g, M.red, 16); box(M, 0.1, 0.1, 0.1, x + 0.1, y + 0.2, z, g, M.red);
  // Le premier maillage de chaque pièce est l’ancrage du registre LSA.
  // Les deux coffrets partagent le même dessin, sans pied de présentation.
  const cabinet = buildLsaModel('fireCabinet');
  cabinet.material.clippingPlanes = CP;
  cabinet.material.color.setScalar(.53);
  const fireCabinet = (name, deck, x, y, z, yaw) => {
    PART(name, I, deck);
    const mesh = cabinet.clone();
    mesh.name = name;
    mesh.position.set(x, y + 1 - .58 / 2, z);
    mesh.rotation.y = yaw;
    g.add(mesh);
    sign(x, y + 1.5, z, 'HOSE', RD, .2, false, yaw).name = name;
  };
  x = SX(830); z = MZ(907);
  fireCabinet('Manche à incendie avec lance (pont)', 'main', x - .05, fy(x, z), z, 0);
  x = SX(889); z = MZ(928); y = fy(x, z); PART('Fermeture ventilation n°4', E, 'main'); box(M, 0.28, 0.18, 0.06, x, y + 1.9, z, g, M.exit); sign(x, y + 1.9, z - 0.04, 'M', GR, 0.16);
  x = SX(900); z = MZ(1000); PART('Fermeture ventilation n°5', E, 'main'); box(M, 0.28, 0.18, 0.06, SX(960), Y_WH + 1.9, MZ(912), g, M.exit);
  [[1160, 920, 'a'], [1190, 915, 'b'], [1215, 910, 'c']].forEach(([px, py], i) => { PART('Fermeture ventilation n°' + (6 + i), E, 'main'); box(M, 0.28, 0.18, 0.06, SX(px), Y_WH + 1.9, MZ(py), g, M.exit); });
  /* portes étanches, panneaux d’accès, sorties de secours (pont principal) */
  PART('Porte étanche (pont principal)', I, 'main'); sign(SX(862), Y_CELL + 1.5, MZ(895), 'WT', RD, 0.24, false, Math.PI / 2);
  [[362, 735], [427, 838], [1290, 780], [983, 877]].forEach(([px, py], i) => { x = SX(px); z = MZ(py); PART('Panneau d’accès étanche n°' + (i + 1), E, i < 3 ? 'main' : 'main'); sign(x, fy(x, z) + 0.05, z, 'X', GR, 0.34, true); });
  PART('Sorties de secours (pont principal)', E, 'main'); [[825, 883, Math.PI], [972, 875, Math.PI], [1330, 783, 0]].forEach(([px, py, a]) => { arrow(SX(px), fy(SX(px), MZ(py)), MZ(py), a, false); });

  /* ═══ SOUS LE PONT ═══ */
  const below = (px, py, nm, deck) => { const xx = SX(px), zz = BZ(py); return [xx, floorY(xx) + 0.02, zz]; };
  for (const { name, x, y, z, deck, kind } of extinguishers) ext(name, x, y, z, deck, kind);
  [[1083, 1308, 'Gilet de sauvetage (cabine bâbord)'], [1180, 1563, 'Gilet de sauvetage (cabine tribord)']].forEach(([px, py, nm]) => { const [a, b, c] = below(px, py); locker(nm, S, 'below', a, b, c, 0.4, 0.35, 0.3, ORG, 'GILET', GR); });
  { const [a, b, c] = below(1247, 1326); locker('Gilets de sauvetage ×2 (cabine avant)', S, 'below', a, b, c, 0.5, 0.35, 0.3, ORG, 'GILET\n×2', GR); }
  [[527, 1440], [787, 1440], [1055, 1362], [1045, 1500], [1292, 1442], [1150, 1538]].forEach(([px, py], i) => { const [a, b, c] = below(px, py); PART('Détecteur de fumée n°' + (i + 1), 'Sécurité incendie', 'below'); cyl(M, 0.07, 0.04, a, b + 2.0, c, g, M.white, 16); sign(a, b + 1.6, c, '?', RD, 0.12); pole(a, b + 1.6, c, 0.4); });
  [[1101, 1343], [1048, 1462], [1189, 1522], [1336, 1443]].forEach(([px, py], i) => { const [a, b, c] = below(px, py); PART('Détecteur CO n°' + (i + 1), 'Sécurité incendie', 'below'); box(M, 0.12, 0.12, 0.06, a, b + 1.7, c, g, M.red); sign(a, b + 1.76, c + (c > 0 ? -0.035 : 0.035), '▲', WH, 0.1); pole(a, b, c, 1.7); });
  [[582, 1440], [1005, 1440], [1155, 1427]].forEach(([px, py], i) => { const [a, b, c] = below(px, py); PART('Éclairage clignotant n°' + (i + 1), 'Sécurité & secours', 'below'); box(M, 0.14, 0.04, 0.14, a, b + 1.95, c, g, M.white); const d = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.signR); d.position.set(a, b + 1.99, c); g.add(d); });
  {
    const [a, b, c] = below(673, 1618);
    PART('Pompe incendie (salle des machines)', I, 'below');
    // Le fond remonte à tribord. Biseauter seulement le dessin de la pompe,
    // en gardant son origine, le panneau et la tige au point du plan G2.
    const base = box(M, .5, .25, .35, a, b, c, g, M.engineB);
    const head = cyl(M, .12, .2, a - .15, b + .25, c, g, M.red, 18);
    for (const { geometry, position } of [base, head]) {
      const vertices = geometry.getAttribute('position');
      for (let i = 0; i < vertices.count; i++) {
        const width = halfWidthAt(position.x + vertices.getX(i), position.y + vertices.getY(i));
        vertices.setZ(i, Math.min(vertices.getZ(i), width - position.z - .025));
      }
      geometry.computeVertexNormals();
    }
    sign(a, b + .75, c, '<', RD, .2);
    pole(a, b + .25, c, .4);
  }
  { const [a, b, c] = below(743, 1618); PART('Bouche d’incendie (salle des machines)', I, 'below'); cyl(M, 0.05, 0.4, a, b, c, g, M.steel, 10); cyl(M, 0.12, 0.03, a, b + 0.4, c, g, M.red, 16); }
  fireCabinet('Manche à incendie avec lance (salle des machines)', 'below', ...below(803, 1618), Math.PI);
  { const [a, b, c] = below(905, 1440); PART('Porte étanche (cloison A30)', I, 'below'); sign(a - 0.08, b + 1.5, c, 'WT', RD, 0.24, false, Math.PI / 2); }
  { const [a, b, c] = below(1083, 1480); PART('Couverture anti-feu', I, 'below'); box(M, 0.3, 0.1, 0.25, a, b + 0.9, c, g, M.red); pole(a, b, c, 0.9); }
  { const [a, b, c] = below(1257, 1540); PART('Équipement de pompier', I, 'below'); box(M, 0.5, 0.9, 0.4, a, b, c, g, M.red); sign(a, b + 0.5, c - 0.205, 'FIRE\nMAN', RD, 0.28); }
  { const [a, b, c] = below(1315, 1527); PART('Hache d’incendie', I, 'below'); box(M, 0.04, 0.7, 0.04, a, b + 0.9, c, g, M.red); box(M, 0.2, 0.14, 0.03, a + 0.08, b + 1.45, c, g, M.red); }
  { const [a, b, c] = below(1328, 1499); PART('Brancard', E, 'below'); box(M, 0.55, 0.06, 1.9, a, b + 0.2, c, g, M.orange); sign(a, b + 0.6, c, '+', GR, 0.22); pole(a, b, c, 0.4); }
  PART('Isolation incendie A30 (cloison)', I, 'below'); { const a = SX(893); box(M, 0.03, 0.06, Math.max(halfWidthAt(a, floorY(a) + 0.5) * 2 - 0.05, 3), a - 0.03, floorY(a) + 1.9, 0, g, M.red); }
  PART('Sorties de secours (sous le pont)', E, 'below'); [[395, 1435, 0], [850, 1455, 0], [1010, 1538, Math.PI], [1240, 1435, Math.PI]].forEach(([px, py, a]) => { const [xx, yy, zz] = below(px, py); arrow(xx, yy, zz, a, false); });
  PART('Sorties de secours secondaires', E, 'below'); [[377, 1390, Math.PI / 2], [433, 1470, -Math.PI / 2], [1285, 1478, Math.PI]].forEach(([px, py, a]) => { const [xx, yy, zz] = below(px, py); arrow(xx, yy, zz, a, true); });

  /* ═══ TOIT ═══ */
  PART('EPIRB (support arrière du toit)', E, 'top'); x = RX(232); z = RZ(258); box(M, 0.14, 0.34, 0.14, x, TOP_Y, z, g, M.orange); sign(x, TOP_Y + 0.55, z, 'EPIRB', GR, 0.24); pole(x, TOP_Y, z, 0.4);
  PART('Batterie de secours (toit)', E, 'top'); x = RX(395); z = RZ(368); box(M, 0.7, 0.3, 0.42, x, TOP_Y, z, g, M.dark); sign(x, TOP_Y + 0.31, z, 'BAT', RD, 0.3, true);
  PART('Sorties de secours (toit)', E, 'top'); arrow(RX(235), TOP_Y, RZ(245), Math.PI, false);
}

/* ───────────────────────── équipements complémentaires (sécurité, secours, armement du pavois) ───────────────────────── */
function buildExtras(M) {
  const g = new PartGroup();
  const ext = (name, x, y, z, deck) => { PART(name, 'Sécurité incendie', deck);
    cyl(M, 0.075, 0.42, x, y, z, g, M.red, 20); cyl(M, 0.077, 0.045, x, y + 0.14, z, g, M.white, 20); cyl(M, 0.04, 0.06, x, y + 0.42, z, g, M.black, 14); box(M, 0.03, 0.025, 0.13, x, y + 0.5, z, g, M.black);
    const h = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.009, 6, 16, Math.PI * 1.3), M.black); h.position.set(x, y + 0.3, z); h.rotation.x = Math.PI / 2; g.add(h); box(M, 0.2, 0.025, 0.02, x, y + 0.32, z, g, M.steel); };
  buildSafety(M, g);
  [-1, 1].forEach(sd => { PART('Lisse de pavois ' + (sd < 0 ? 'bâbord' : 'tribord'), 'Garde-corps & échelles', 'hull'); let prev = null;
    for (let x = 0.5; x <= 18.3; x += 0.55) { const p = [x, sheerY(x) + 0.02, sd * (bAt(x) - 0.06)]; if (prev) beam(M, prev, p, 0.028, M.steel, g); prev = p; } });
  PART('Signal sonore (corne de brume)', 'Électronique & navigation', 'top'); { const hn = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.11, 0.3, 16, 1, true), M.dark); hn.rotation.z = Math.PI / 2; hn.position.set(Xm(330) + 0.15, TOP_Y + 0.9, 1.7); g.add(hn); cyl(M, 0.04, 0.9, Xm(330), TOP_Y, 1.7, g, M.steel, 12); }
  return g;
}

function buildDecals(M) {
  const g = new PartGroup();
  const tex = textTex('LANDEMER', 1024, 160, '700 118px "Inter", Arial, sans-serif', '#ffffff', null);
  const label = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: .6,
    side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
    clippingPlanes: M.hull.clippingPlanes });
  for (const sd of [-1, 1]) {
    PART('Marquage LANDEMER ' + (sd < 0 ? 'bâbord' : 'tribord'), 'Structure', 'hull');
    // Plaquer les lettres sur le pavois courbe sans inverser le nom à bâbord.
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16, x = 13.6 + 2.6 * t;
      const y = (deckY(x) + sheerY(x)) / 2, u = sd > 0 ? t : 1 - t;
      for (const height of [y - .18, y + .18]) {
        const width = Math.max(bAt(x), halfWidthAt(x, height));
        pos.push(x, height, sd * (width + .022));
      }
      uv.push(u, 0, u, 1);
      const a = i * 2;
      if (i) idx.push(a - 2, a, a + 1, a - 2, a + 1, a - 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, label);
    m.renderOrder = 3;
    g.add(m);
  }
  return g;
}
function buildFloors(M) {                                                  // planchers (salle des machines / locaux avant)
  PART('Plancher des locaux (Below maindeck)', 'Structure', 'below'); const g = new PartGroup(), pos = [], idx = [], xs = []; for (let x = 0.5; x < 17.5; x += 0.4) xs.push(x);
  xs.forEach(x => {
    const y = Math.max(floorY(x), keelY(x) + .13);
    const w = Math.max(halfWidthAt(x, y) - .02, .05);
    pos.push(x, y, -w, x, y, w);
  });
  for (let i = 0; i < xs.length - 1; i++) { const o = i * 2, n = o + 2; idx.push(o, n, o + 1, o + 1, n, n + 1); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); { const uv = []; for (let i = 0; i < pos.length; i += 3) uv.push(pos[i] / 1.4, pos[i + 2] / 1.4); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); } geo.setIndex(idx); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, M.floor); m.receiveShadow = true; g.add(m); return g;
}

/* ═════════════════════════════ COMPOSANT ═════════════════════════════ */
export const levels = Object.entries(LEVELS).filter(([key]) => key !== 'full')
  .map(([key, { label, cut, pick, draw }]) => ({ key, label: label.split(' (')[0], cut, y: pick, draw }));

export function buildShip() {
  const ship = new THREE.Group();
  const M = makeMaterials(new THREE.Plane(new THREE.Vector3(0, -1, 0), 40));
  CUR = null;
  const hull = buildHull(M), house = buildHouse(M), mast = buildMast(M), stern = buildStern(M), eng = buildEngines(M), tyres = buildTyres(M), floors = buildFloors(M), furn = buildFurniture(M), extras = buildExtras(M);
  ship.add(hull, house, mast, stern, eng, tyres, floors, extras, furn.top, furn.main, furn.below, furn.stairs);
  const planGroups = {}, loopsG = {}, bulk = {};
  ['top', 'main', 'below'].forEach(k => {
    const yFn = LEVELS[k].draw; planGroups[k] = buildLinework(k, yFn, k === 'below' ? 0x23415f : 0x2b3f55);
    loopsG[k] = buildLoops(M, k, yFn); bulk[k] = buildBulkheads(M, k); for (const group of [planGroups[k], loopsG[k], bulk[k]]) { group.userData.overlay = k; ship.add(group); } });

  ship.add(buildDecals(M));
  CUR = null;
  addVesselTanks(ship, landemerTanks);
  return ship;
}
