/* eslint-disable @typescript-eslint/no-unused-vars -- Les générateurs des plans fournis partagent des primitives de dessin. */
import * as THREE from 'three';
import extinguishers from './suroitSafety.json';
// Géométrie adaptée de suroit-permis-3d.html. Coordonnées locales en mètres.

const WL = 1.3;                                                           // ligne de flottaison (m au-dessus de la ligne de base)
const LEN = 18.7;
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
/* Multicat 1908 (plan général 518503) — x : de la poupe (0) vers l'étrave ; z > 0 : tribord ; y : au-dessus de la ligne de base.
   Poupe à gauche et étrave à droite sur tous les plans ; timonerie sur l'arrière, pont de travail et grue à l'avant. */
const HULLHB = [[0, 2.9], [0.1, 3.3], [0.35, 3.62], [0.9, 3.83], [16.9, 3.83], [17.4, 3.55], [17.9, 3.05], [18.2, 2.55]];   // demi-largeur du pont (bordé)
const KEEL = [[0, 1.08], [1.2, 0.8], [3, 0.45], [5, 0.22], [7.5, 0.05], [12.7, 0], [14.5, 0.15], [16, 0.62], [17.3, 1.35], [18.2, 2.3]];
const Y_MAIN = 2.75, Y_BR = 5.2, Y_TOP = 7.7, Y_RAIL = 3.65;
const craneBase = { x: 15.1, z: -2.38, radius: 0.8 };
const HX0 = 5.6, HX1 = 9.5, HZ0 = -3.25, HZ1 = -0.45;                       // timonerie (Bridgedeck)
const AX0 = 6.05, AX1 = 9.2;                                               // bloc emménagements (salle de repos, cuisine) au pont principal
const bAt = x => interp(HULLHB, x), keelY = x => interp(KEEL, x), sheerY = x => Y_MAIN;
function hbAt(x, h) { const d = bAt(x), c = h < 0.6 ? 0.5 * Math.pow(1 - h / 0.6, 2) : 0; return Math.max(d - c, 0.05); }
const floorY = x => x < 2.0 ? 1.07 : 0.62;
const LEVELS = {
  full:   { label: 'Navire complet',                       cut: 30,    draw: null },
  top:    { label: 'Toit de la timonerie',       cut: 12.6,  draw: x => Y_TOP + 0.1,   plan: 'top',    pick: Y_TOP + 0.12 },
  bridge: { label: 'Timonerie',               cut: 7.35,  draw: x => Y_BR,          plan: 'bridge', pick: Y_BR + 0.02 },
  main:   { label: 'Pont principal',            cut: 4.7,   draw: x => Y_MAIN,        plan: 'main',   pick: Y_MAIN + 0.02 },
  below:  { label: 'Sous le pont principal', cut: 2.66,  draw: x => floorY(x),     plan: 'below',  pick: 0.64 }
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
    under: base(0x8a3d36), deck: base(0xaab5be, { side: THREE.DoubleSide, roughness: .9 }),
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
/* ───────────────────────── coque : barge Multicat — fond plat, fond relevé vers l'étrave, tableau arrière carré, étrave tronquée ───────────────────────── */
function outlineLoop(inset) {                                              // contour du pont [[x,z]…] sens horaire vu de dessus
  const xs = []; for (let x = 0; x <= 18.2; x += (x < 1 || x > 16.8 ? 0.1 : 0.7)) xs.push(+x.toFixed(3)); if (xs[xs.length - 1] < 18.2) xs.push(18.2);
  const P = xs.map(x => [x, -Math.max(bAt(x) - inset, 0.05)]), S = xs.slice().reverse().map(x => [x, Math.max(bAt(x) - inset, 0.05)]); return P.concat(S);
}
function buildHull(M) {
  PART('Coque', 'Structure', 'hull'); const g = new PartGroup(), xs = [];
  for (let x = 0; x < 18.2; x += (x < 1.2 || x > 16.6 ? 0.1 : 0.6)) xs.push(+x.toFixed(3)); xs.push(18.2);
  const SEG = [6, 3, 1], NR = SEG.reduce((p, q) => p + q, 0), R = [], pos = [], iA = [], iS = [], iC = [], rowSeg = [];
  SEG.forEach((n, k) => { for (let t = 0; t < n; t++) rowSeg.push(k); });
  const tiers = x => { const ky = keelY(x), c = v => clamp(v, ky, Y_MAIN); const b1 = c(WL + 0.12), b2 = Math.max(b1, c(2.38)); return [ky, b1, b2, Y_MAIN]; };
  xs.forEach((x, i) => { const T = tiers(x); R[i] = []; let j = 0;
    SEG.forEach((n, k) => { for (let t = 0; t < n; t++, j++) { const y = T[k] + (T[k + 1] - T[k]) * t / n; R[i][j] = pos.length / 3; pos.push(x, y, -hbAt(x, y)); } });
    R[i][j] = pos.length / 3; pos.push(x, T[3], -hbAt(x, T[3])); });
  const off = pos.length / 3; for (let k = 0; k < off; k++) pos.push(pos[3 * k], pos[3 * k + 1], -pos[3 * k + 2]);
  const pick = k => k === 0 ? iA : k === 1 ? iS : iC;
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < NR; j++) {
    const a = R[i][j], b = R[i + 1][j], c = R[i][j + 1], d = R[i + 1][j + 1], T = pick(rowSeg[j]);
    T.push(a, c, b, b, c, d); T.push(a + off, b + off, c + off, b + off, d + off, c + off); }
  for (let i = 0; i < xs.length - 1; i++) iA.push(R[i][0], R[i + 1][0], R[i][0] + off, R[i][0] + off, R[i + 1][0], R[i + 1][0] + off);       // fond
  for (let j = 0; j < NR; j++) { const a = R[0][j], c = R[0][j + 1], T = pick(rowSeg[j]); T.push(a, a + off, c, a + off, c + off, c); }                        // tableau arrière
  { const n = xs.length - 1; for (let j = 0; j < NR; j++) { const a = R[n][j], c = R[n][j + 1], T = pick(rowSeg[j]); T.push(a, c, a + off, a + off, c, c + off); } }       // étrave tronquée
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  { const uv = []; for (let k = 0; k < pos.length; k += 3) uv.push(pos[k] / 2.4, pos[k + 1] / 2.4); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); }
  geo.setIndex(iA.concat(iS, iC)); geo.addGroup(0, iA.length, 0); geo.addGroup(iA.length, iS.length, 1); geo.addGroup(iA.length + iS.length, iC.length, 2); geo.computeVertexNormals();
  const mS = M.hullTop.clone(); mS.color.set(C(0x1d2c3d)); const mC = M.hullTop.clone(); mC.color.set(C(0x3a4650)); M.under.color.set(C(0x7c2026));
  [mS, mC].forEach(m => { m.clippingPlanes = M.hull.clippingPlanes; });
  const hull = new THREE.Mesh(geo, [M.under, mS, mC]); hull.castShadow = hull.receiveShadow = true; g.add(hull);
  const inner = new THREE.Mesh(geo, M.inner); g.add(inner);
  // pont principal (tôle) — le revêtement en bois est ajouté plus loin
  PART('Pont principal (tôle)', 'Structure', 'main'); extrude(outlineLoop(0.04), Y_MAIN - 0.05, 0.05, M.deck, g);
  // fond de cale (tank top)
  PART('Double fond', 'Structure', 'below'); { const mk = (x0, x1, y) => { const P = [], S = []; for (let x = x0; x <= x1 + 1e-6; x += 0.4) { const w = hbAt(x, y) - 0.04; P.push([x, -w]); S.unshift([x, w]); } extrude(P.concat(S), y - 0.04, 0.04, M.floor, g); }; mk(0.3, 2.0, 1.07); mk(2.0, 16.4, 0.62); }
  // gardes-corps
  PART('Garde-corps & filières', 'Structure', 'main');
  { const L = outlineLoop(0.1), pts = []; let acc = 0; L.forEach((p, i) => { const q = L[(i + 1) % L.length]; const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (i === 0 || acc >= 1.15) { pts.push(p); acc = 0; } acc += d; });
    const gap = (p) => (p[0] > 5.3 && p[0] < 9.4 && p[1] < -2.7) ? true : false;                                         // le bloc d’emménagements touche presque le bord
    pts.forEach(p => { cyl(M, 0.018, Y_RAIL - Y_MAIN - 0.02, p[0], Y_MAIN, p[1], g, M.steel, 8); });
    for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 2.2) continue; [Y_RAIL - 0.03, Y_MAIN + 0.5].forEach(h => beam(M, [a[0], h, a[1]], [b[0], h, b[1]], 0.014, M.steel, g)); } }
  // défenses : demi-cylindres de caoute (poupe, flancs, étrave)
  PART('Défenses de coque', 'Mouillage & amarrage', 'hull');
  { const fx = [2.3, 3.9, 5.1, 6.5, 7.8, 8.9, 10, 11.3, 12.4, 14.1, 16.3], roll = (cx, cy, cz, len, ax) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, len, 18), M.tyre); if (ax === 'x') m.rotation.z = Math.PI / 2; else m.rotation.x = Math.PI / 2; m.position.set(cx, cy, cz); m.castShadow = true; g.add(m); return m; };
    [-1, 1].forEach(sd => fx.forEach(x => roll(x, 2.5, sd * (bAt(x) + 0.1), 1.15, 'x')));
    [-3.4, -2.4, -1.0, 0.3, 1.7, 2.9].forEach(z => roll(-0.12, 2.5, z, 0.95, 'z'));
    // Défenses en festons des deux bords, comme sur le cliché BBTM du SUROIT.
    for (const side of [-1, 1]) {
      const z = side * (bAt(9) + .21);
      for (let i = 0; i < fx.length - 1; i += 2) {
        const x0 = fx[i], x1 = fx[i + 2];
        const rope = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(x0, 2.64, z), new THREE.Vector3((x0 + x1) / 2, 1.08, z), new THREE.Vector3(x1, 2.64, z));
        const mesh = new THREE.Mesh(new THREE.TubeGeometry(rope, 14, .065, 8, false), M.tyre);
        mesh.castShadow = true;
        g.add(mesh);
      }
    }
  }
  // Le plan 518503 montre un rouleau transversal entre deux joues,
  // indépendant du petit rouleau à l'arrière. La fiche BBTM le confirme.
  PART('Rouleau d’étrave', 'Mouillage & amarrage', 'main');
  cyl(M, .26, 4.26, 18.17, Y_MAIN - .23, 0, g, M.dark, 32, 'z');
  for (const z of [-2.11, 2.11]) cyl(M, .28, .09, 18.17, Y_MAIN - .23, z, g, M.steel, 24, 'z');
  PART('Barres de poussée d’étrave', 'Mouillage & amarrage', 'hull');
  for (const side of [-1, 1]) {
    const z = side * 2.4;
    const cheek = new THREE.ExtrudeGeometry(polyShape([
      [17.27, Y_MAIN], [17.39, 3.73], [18.18, 3.73], [18.39, 2.68],
      [18.37, 1.95], [17.31, 1.42], [17.14, 1.85], [17.9, Y_MAIN],
    ]), { depth: .12, bevelEnabled: false });
    for (const offset of [-.21, .21]) {
      const plate = new THREE.Mesh(cheek, M.hullTop);
      plate.position.z = z + offset - .06;
      plate.castShadow = plate.receiveShadow = true;
      g.add(plate);
    }
    box(M, .85, .08, .55, 17.78, 3.69, z, g, M.hullTop);
    const pad = box(M, .21, 1.3, .56, 18.29, 2.4, z, g, M.tyre);
    pad.rotation.z = .24;
    cyl(M, .1, .52, 18.17, Y_MAIN - .23, z, g, M.steel, 16, 'z');
  }
  // propulsion : 2 tuyères avec hélice + safran, appareil à gouverner à l’arrière
  PART('Propulsion (hélices sous tuyère & safrans)', 'Propulsion', 'hull');
  [-1, 1].forEach(sd => { const z = sd * 1.95, tube = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.66, 1.1, 28, 1, true), M.dark); tube.rotation.z = Math.PI / 2; tube.position.set(1.55, 0.35, z); tube.material = M.dark.clone(); tube.material.side = THREE.DoubleSide; tube.material.clippingPlanes = M.hull.clippingPlanes; tube.castShadow = true; g.add(tube);
    const pr = new PartGroup(); pr.position.set(1.5, 0.35, z); cyl(M, 0.12, 0.34, 0, 0, 0, pr, M.prop, 14, 'x'); for (let k = 0; k < 4; k++) { const bl = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.52, 0.2), M.prop); bl.position.set(0, 0.32, 0); const a = new PartGroup(); a.rotation.x = k * Math.PI / 2; a.add(bl); pr.add(a); } g.add(pr);
    box(M, 0.55, 1.45, 0.09, 0.4, -0.25, z, g, M.dark); cyl(M, 0.05, 0.9, 0.62, 0.9, z, g, M.steel, 8); });
  PART('Appareil à gouverner (peak arrière)', 'Propulsion', 'below');
  { box(M, 0.12, 0.1, 3.9, 0.7, 1.45, 0, g, M.steel); [-1, 1].forEach(sd => { cyl(M, 0.1, 0.4, 0.7, 1.07, sd * 1.95, g, M.engineB, 14); cyl(M, 0.05, 1.2, 0.95, 1.3, sd * 1.4, g, M.pipe, 10, 'z'); }); cyl(M, 0.07, 0.4, 0.7, 1.07, 0, g, M.steel, 10); }
  return g;
}

/* ───────────────────────── emménagements (pont principal), timonerie (Bridgedeck), toit (Topdeck), mât ───────────────────────── */
function doorLeaf(g, M, x, y0, z, w, h, dir, mat) {                         // vantail ouvert à ~75° ; dir 'z' → s'ouvre vers +x, '-z' → vers -x
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.045), mat || M.dark); m.geometry.translate(w / 2, h / 2, 0); m.castShadow = true;
  const pv = new PartGroup(); pv.position.set(x, y0, z); pv.rotation.y = dir === 'z' ? -Math.PI / 2 + 1.3 : -Math.PI / 2 - 1.3; pv.add(m); g.add(pv); return pv;
}
function winSeg(g, M, a, b, y0, y1, th, ops, glassOps) {                   // cloison blanche percée + vitrage dans chaque ouverture
  wallSeg(g, M.white, a, b, y0, y1, th, ops);
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, ang = -Math.atan2(b[1] - a[1], b[0] - a[0]);
  (glassOps || []).forEach(o => { const m = new THREE.Mesh(new THREE.BoxGeometry(o[1] - o[0], o[3] - o[2], 0.025), M.glass), tm = (o[0] + o[1]) / 2; m.position.set(a[0] + ux * tm, (o[2] + o[3]) / 2, a[1] + uz * tm); m.rotation.y = ang; g.add(m); });
}
function buildHouse(M) {
  const g = new PartGroup(), Y0 = Y_MAIN + 0.05, Y = Y_MAIN;
  PART('Bloc emménagements (parois extérieures)', 'Structure', 'main');
  const A = [AX0, HZ0], B = [AX1, HZ0], Cc = [AX1, HZ1 + 0.02], D = [AX0, HZ1 + 0.02], yT = Y_BR, th = 0.09;
  const sillW = Y0 + 0.95, linW = Y0 + 1.75;
  winSeg(g, M, A, D, Y0, yT, th, [[0.35, 1.25, Y0, Y0 + 1.95]], []);                                                      // paroi arrière (porte d’accès à l’arrière)
  winSeg(g, M, A, B, Y0, yT, th, [[0.55, 1.2, sillW, linW], [1.75, 2.4, sillW, linW]], [[0.55, 1.2, sillW, linW], [1.75, 2.4, sillW, linW]]);   // bâbord
  winSeg(g, M, B, Cc, Y0, yT, th, [[0.85, 1.7, Y0, Y0 + 1.95]], []);                                                      // paroi avant (porte vers le pont de travail)
  winSeg(g, M, Cc, D, Y0, yT, th, [[0.5, 1.15, sillW, linW], [1.75, 2.4, sillW, linW]], [[0.5, 1.15, sillW, linW], [1.75, 2.4, sillW, linW]]);  // tribord
  box(M, AX1 - AX0 + 0.1, 0.06, HZ1 - HZ0 + 0.1, (AX0 + AX1) / 2 - (AX1 - AX0 + 0.1) / 2 + (AX1 - AX0 + 0.1) / 2, yT - 0.06, (HZ0 + HZ1) / 2, g, M.white);   // plafond / plancher timonerie
  PART('Bandeau noir & logo (emménagements)', 'Structure', 'main'); { const gm = clipMat(M, M.dark, 0x4a5056, { roughness: .6 }); [HZ0 - 0.06, HZ1 + 0.08].forEach(z => box(M, AX1 - AX0 + 0.1, 0.4, 0.04, (AX0 + AX1) / 2, Y_BR - 0.6, z, g, gm)); [AX0 - 0.06, AX1 + 0.06].forEach(x => box(M, 0.04, 0.4, HZ1 - HZ0 + 0.12, x, Y_BR - 0.6, (HZ0 + HZ1) / 2, g, gm)); }
  // portes étanches (battants ouverts à 90°)
  PART('Porte étanche du bloc emménagements (arrière)', 'Structure', 'main'); doorLeaf(g, M, AX0 + 0.04, Y0, -2.9, 0.9, 1.9, '-z', M.dark);
  PART('Porte étanche du bloc emménagements (avant)', 'Structure', 'main'); doorLeaf(g, M, AX1 - 0.04, Y0, -2.4, 0.85, 1.9, 'z', M.dark);
  // cloisons intérieures
  PART('Cloisons intérieures (WC / local technique)', 'Structure', 'main');
  wallSeg(g, M.wall, [7.05, HZ0], [7.05, -2.45], Y0, Y0 + 2.25, 0.07, []); wallSeg(g, M.wall, [AX0, -1.95], [7.05, -1.95], Y0, Y0 + 2.25, 0.07, [[0.2, 0.2, Y0, Y0]]); wallSeg(g, M.wall, [7.05, -2.45], [7.05, -1.95], Y0, Y0 + 2.25, 0.07, [[0.1, 0.4, Y0, Y0 + 1.9]]);
  // WC / douche
  PART('WC & lavabo', 'Aménagements', 'main');
  { const t = box(M, 0.4, 0.4, 0.55, 6.5, Y0, -2.95, g, M.white); cyl(M, 0.2, 0.08, 6.5, Y0 + 0.4, -2.95, g, M.white, 18); box(M, 0.4, 0.3, 0.14, 6.5, Y0 + 0.4, -3.15, g, M.white); box(M, 0.5, 0.12, 0.4, 6.75, Y0 + 0.85, -2.2, g, M.white); box(M, 0.4, 0.8, 0.3, 6.75, Y0, -2.2, g, M.wall); }
  // salle de repos & cuisine
  PART('Banquette de la salle de repos', 'Aménagements', 'main'); box(M, 1.0, 0.45, 0.45, 8.4, Y0, -2.07, g, M.cushion); box(M, 1.0, 0.5, 0.1, 8.4, Y0 + 0.45, -2.3, g, M.cushion);
  PART('Table de la salle de repos', 'Aménagements', 'main'); box(M, 0.9, 0.04, 0.45, 8.3, Y0 + 0.73, -1.52, g, M.wood); cyl(M, 0.04, 0.73, 8.3, Y0, -1.52, g, M.steel, 10);
  PART('Cuisine (évier, plan de travail, cuisinière)', 'Aménagements', 'main'); box(M, 0.6, 0.85, 0.5, 6.55, Y0, -0.72, g, M.counter); box(M, 0.4, 0.04, 0.3, 6.55, Y0 + 0.85, -0.72, g, M.steel); box(M, 0.5, 0.85, 0.5, 7.15, Y0, -0.72, g, M.dark); [-0.1, 0.1].forEach(d => cyl(M, 0.07, 0.02, 7.15 + d, Y0 + 0.85, -0.72, g, M.black, 14));
  PART('Réfrigérateur', 'Aménagements', 'main'); box(M, 0.55, 1.0, 0.5, 8.6, Y0, -0.72, g, M.white);
  PART('Placards de la cuisine', 'Aménagements', 'main'); box(M, 1.1, 0.5, 0.3, 7.35, Y0 + 1.3, -0.62, g, M.counter);
  // escalier d’accès au sous-pont (marches visibles en coupe « sous-pont »)
  PART('Escalier d’accès au sous-pont (emménagements)', 'Structure', 'below');
  { const n = 10, x0 = 7.75, x1 = 9.05; for (let i = 0; i < n; i++) { const y = Y_MAIN - 0.05 - (i + 1) * (Y_MAIN - 0.62) / n; box(M, 0.16, 0.05, 0.8, x0 + (x1 - x0) * i / n - 0.0, y, -2.72, g, M.steel); } beam(M, [x0, Y_MAIN - 0.1, -3.14], [x1, 0.62, -3.14], 0.025, M.steel, g); beam(M, [x0, Y_MAIN - 0.1, -2.3], [x1, 0.62, -2.3], 0.025, M.steel, g); }
  PART('Trappe d’accès au sous-pont (emménagements)', 'Structure', 'main'); box(M, 1.35, 0.025, 0.8, 8.4, Y_MAIN, -2.72, g, M.dark);
  // escalier extérieur → Bridgedeck, plate-forme et échelle vers le toit
  PART('Escalier extérieur vers la timonerie', 'Structure', 'main');
  { const x0 = 3.2, x1 = 5.0, zc = -2.2, n = 11, rise = Y_BR - Y_MAIN, st = rise / n;
    const SB = clipMat(M, M.black, 0x15181b, { roughness: .5 }); [-0.45, 0.45].forEach(s => { beam(M, [x0, Y_MAIN, zc + s], [x1, Y_BR, zc + s], 0.04, SB, g); beam(M, [x0, Y_MAIN + 1.0, zc + s], [x1, Y_BR + 1.0, zc + s], 0.025, SB, g); });
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; box(M, 0.2, 0.04, 0.9, x0 + (x1 - x0) * t - 0.1, Y_MAIN + st * (i + 1) - 0.04, zc, g, M.floor); } }
  PART('Plate-forme de la timonerie (palier)', 'Structure', 'bridge');
  { box(M, 0.65, 0.05, 1.1, 5.28, Y_BR - 0.05, -2.2, g, M.floor); [-0.55, 0.55].forEach(s => { cyl(M, 0.018, 1.0, 5.0, Y_BR, -2.2 + s, g, M.steel, 8); beam(M, [5.0, Y_BR + 1.0, -2.2 + s], [5.6, Y_BR + 1.0, -2.2 + s], 0.016, M.steel, g); }); beam(M, [5.0, Y_BR + 0.5, -2.75], [5.6, Y_BR + 0.5, -2.75], 0.014, M.steel, g); }
  PART('Caisson machine & échappement (bâbord)', 'Structure', 'main');
  { const x0 = 4.85, x1 = 5.55, z0 = -3.35, z1 = -2.72, top = 7.45; box(M, x1 - x0, top - Y_MAIN, z1 - z0, (x0 + x1) / 2, Y_MAIN, (z0 + z1) / 2, g, M.white); box(M, x1 - x0 + 0.06, 0.08, z1 - z0 + 0.06, (x0 + x1) / 2, top, (z0 + z1) / 2, g, M.dark);
    [-0.16, 0.16].forEach(d => { cyl(M, 0.1, 0.45, (x0 + x1) / 2 + d, top + 0.08, (z0 + z1) / 2, g, M.black, 14); const el = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.1, 10, 14, Math.PI / 2), M.black); el.position.set((x0 + x1) / 2 + d - 0.12, top + 0.53, (z0 + z1) / 2); el.rotation.y = Math.PI / 2; g.add(el); });
    const fl = box(M, 0.05, 0.6, 0.55, x0 - 0.02, Y_BR + 1.5, (z0 + z1) / 2, g, M.white); fl.rotation.z = 0.5; fl.position.x = x0 - 0.2; box(M, 0.03, 0.8, 0.5, x0 - 0.005, Y_BR + 1.2, (z0 + z1) / 2, g, M.dark);
    [-0.2, 0.2].forEach(s => box(M, 0.04, top - Y_BR - 0.1, 0.04, x0 + 0.1 + s * 0.0 + 0.05 + (s + 0.2) * 0.5, Y_BR + 0.1, z1 + 0.03, g, M.black)); for (let y = Y_BR + 0.3; y < top; y += 0.28) box(M, 0.03, 0.03, 0.2, x0 + 0.35, y, z1 + 0.03, g, M.black); }
  PART('Plate-forme grillagée au pied de l’escalier', 'Structure', 'main');
  { box(M, 1.0, 0.14, 1.1, 2.7, Y_MAIN, -2.2, g, M.white); box(M, 0.96, 0.03, 1.06, 2.7, Y_MAIN + 0.14, -2.2, g, M.steel); }
  PART('Panneaux de consignes (tribord du bloc)', 'Structure', 'main');
  { const mk = (t, bg, fg) => new THREE.MeshStandardMaterial({ map: canvasTex(128, 192, (x, w, hh) => { x.fillStyle = bg; x.fillRect(0, 0, w, hh); x.fillStyle = fg; x.font = '700 15px Arial'; x.textAlign = 'center'; t.split('\n').forEach((l, i) => x.fillText(l, w / 2, 24 + i * 22)); }), roughness: .6, clippingPlanes: M.hull.clippingPlanes });
    [[7.78, 'DANGER\nCRANE IN\nOPERATION\nAUTHORISED\nPERSONNEL', '#f2c200', '#222'], [7.78, 'LIFEJACKETS\nMUST BE WORN\nAT ALL TIMES', '#1d4ed8', '#fff']].forEach(([x, t, bg, fg], i) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.3), mk(t, bg, fg)); p.position.set(x + (i ? 0.0 : 0.0), Y + 1.55 - i * 0.0 + (i ? -0.4 : 0.0), HZ1 + 0.02 + 0.05); g.add(p); }); }
  PART('Prises d’air & colonnes blanches (tribord du bloc)', 'Structure', 'main');
  { [[8.55, 0.14], [8.9, 0.1]].forEach(([x, r], i) => { cyl(M, r * 0.9, 0.8, x, Y, -0.2, g, M.white, 14); cyl(M, r * 1.15, 0.06, x, Y + 0.8, -0.2, g, M.white, 14); }); const gn = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.04, 8, 14, Math.PI), clipMat(M, M.engineB, 0x8a4b22)); gn.position.set(8.25, Y + 0.55, -0.2); gn.rotation.z = 0; g.add(gn); cyl(M, 0.04, 0.55, 8.12, Y, -0.2, g, clipMat(M, M.engineB, 0x8a4b22), 10); cyl(M, 0.04, 0.55, 8.38, Y, -0.2, g, clipMat(M, M.engineB, 0x8a4b22), 10); }
  return g;
}
function buildBridge(M) {
  const g = new PartGroup(), Y = Y_BR, yT = Y_TOP - .30, th = 0.09;
  PART('Timonerie (parois & vitrages)', 'Structure', 'bridge');
  const A = [HX0, HZ0], B = [HX1, HZ0], Cc = [HX1, HZ1], D = [HX0, HZ1], sW = Y + 0.95, lW = Y + 2.05;
  const opsS = [[0.22, 1.28, sW, lW], [1.42, 2.48, sW, lW], [2.62, 3.68, sW, lW]];
  const front = [[.15, .91, sW, lW], [1.02, 1.78, sW, lW], [1.89, 2.65, sW, lW]];
  winSeg(g, M, A, D, Y, yT, th, [[0.5, 1.4, Y, Y + 1.95]], []);                    // paroi arrière : porte du palier + hublot
  wallSeg(g, M.white, A, B, Y, sW, th, []);
  wallSeg(g, M.white, B, Cc, Y, sW, th, []);
  // Le profil tribord Damen montre un vitrage bas sous la baie centrale.
  const lower = [[1.45, 2.45, Y + .28, Y + .78]];
  winSeg(g, M, Cc, D, Y, sW, th, lower, lower);
  const start = g.children.length;
  for (const [a, b, windows] of [[A, B, opsS], [B, Cc, front], [Cc, D, opsS]]) {
    winSeg(g, M, a, b, sW, lW, th, windows, windows);
    wallSeg(g, M.white, a, b, lW, yT, th, []);
  }
  // Évasement vers l'avant à partir des allèges. Le palier, la cloison
  // arrière et les fixations de sécurité restent à leur place.
  for (const mesh of g.children.slice(start)) {
    mesh.updateMatrix();
    const inverse = mesh.matrix.clone().invert();
    const position = mesh.geometry.attributes.position;
    const p = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(mesh.matrix);
      const rise = clamp((p.y - sW) / (lW - sW), 0, 1);
      const flare = rise * (p.x - HX0) / (HX1 - HX0);
      p.x += .30 * flare;
      p.z += .10 * (p.z - (HZ0 + HZ1) / 2) * flare;
      p.applyMatrix4(inverse);
      position.setXYZ(i, p.x, p.y, p.z);
    }
    mesh.geometry.computeVertexNormals();
  }
  box(M, HX1 - HX0 + 0.5, 0.05, HZ1 - HZ0 + 0.3, (HX0 + HX1) / 2, Y - 0.05, (HZ0 + HZ1) / 2, g, M.floor);
  PART('Porte étanche de la timonerie', 'Structure', 'bridge'); doorLeaf(g, M, HX0 + 0.04, Y, -2.75, 0.9, 1.95, '-z', M.dark);
  // poste de conduite
  PART('Pupitre de navigation (avant)', 'Passerelle', 'bridge'); { box(M, 0.5, 0.95, 1.7, HX1 - 0.45, Y, -1.8, g, M.dark); box(M, 0.46, 0.04, 1.6, HX1 - 0.46, Y + 0.95, -1.8, g, M.black); [-0.55, 0.0, 0.55].forEach(d => { const s = box(M, 0.04, 0.32, 0.46, HX1 - 0.28, Y + 1.0, -1.8 + d, g, M.screen); s.rotation.z = -0.3; }); }
  PART('Siège du capitaine', 'Passerelle', 'bridge'); { cyl(M, 0.04, 0.45, 7.6, Y, -1.84, g, M.steel, 10); box(M, 0.5, 0.1, 0.5, 7.6 - 0.25, Y + 0.45, -1.84, g, M.cushion); box(M, 0.1, 0.6, 0.5, 7.6 - 0.31, Y + 0.55, -1.84, g, M.cushion); }
  PART('Siège de quart (bâbord avant)', 'Passerelle', 'bridge'); { cyl(M, 0.04, 0.45, 8.5, Y, -2.87, g, M.steel, 10); box(M, 0.5, 0.1, 0.5, 8.25, Y + 0.45, -2.87, g, M.cushion); box(M, 0.1, 0.6, 0.5, 8.19, Y + 0.55, -2.87, g, M.cushion); }
  PART('Pupitre arrière tribord (cartes, radios)', 'Passerelle', 'bridge'); { box(M, 0.45, 0.9, 1.0, HX0 + 0.3, Y, -1.0, g, M.dark); box(M, 0.4, 0.03, 0.9, HX0 + 0.3, Y + 0.9, -1.0, g, M.black); box(M, 0.2, 0.25, 0.4, HX0 + 0.3, Y + 0.93, -1.0, g, M.screen); }
  PART('Casiers muraux de la timonerie (bâbord)', 'Passerelle', 'bridge'); box(M, 2.1, 0.5, 0.3, 7.1, Y + 1.2, HZ0 + 0.2, g, M.wall); box(M, 2.1, 0.8, 0.3, 7.1, Y, HZ0 + 0.2, g, M.counter);
  return g;
}
function buildRoof(M) {
  const g = new PartGroup(), x0 = HX0 - 0.15, x1 = HX1 + 0.15, z0 = HZ0 - 0.1, z1 = HZ1 + 0.1;
  PART('Toit de la timonerie (Topdeck)', 'Structure', 'top');
  {
    const rm = clipMat(M, M.orange, 0xe0561b);
    const cap = box(M, x1 - x0, .36, z1 - z0, (x0 + x1) / 2, Y_TOP - .30, (z0 + z1) / 2, g, rm);
    const pos = cap.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) > 0) continue;
      const x = pos.getX(i), z = pos.getZ(i);
      pos.setXYZ(i, x + (x > 0 ? .32 : -.06), pos.getY(i), z * 1.12);
    }
    cap.geometry.computeVertexNormals();
    [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].forEach(([x, z], i) => {
      const offsetX = i % 3 === 0 ? .1 : -.1;
      box(M, .3, .2, .22, x + offsetX, Y_TOP + .06, z + (i < 2 ? .12 : -.12), g, M.dark);
      box(M, .26, .16, .04, x + offsetX, Y_TOP + .1, z + (i < 2 ? .24 : -.24), g, M.white);
    });
  }
  PART('Garde-corps du toit', 'Structure', 'top');
  { const P = [[x0 + 0.05, z0 + 0.05], [x1 - 0.05, z0 + 0.05], [x1 - 0.05, z1 - 0.05], [x0 + 0.05, z1 - 0.05]], pts = [];
    for (let i = 0; i < 4; i++) { const a = P[i], b = P[(i + 1) % 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(L / 1.0); for (let k = 0; k < n; k++) pts.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); }
    pts.forEach(p => cyl(M, 0.018, 0.95, p[0], Y_TOP, p[1], g, M.steel, 8)); for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; [Y_TOP + 0.95, Y_TOP + 0.5].forEach(h => beam(M, [a[0], h, a[1]], [b[0], h, b[1]], 0.014, M.steel, g)); } }
  PART('Mât treillis & feux de navigation', 'Passerelle', 'top');
  { const mx = 7.0, mz = -1.85, H = 3.9; [[-0.12, -0.12], [0.12, -0.12], [0.12, 0.12], [-0.12, 0.12]].forEach(([a, b]) => cyl(M, 0.016, H, mx + a, Y_TOP + 0.05, mz + b, g, M.steel, 8));
    for (let y = 0.3; y < H; y += 0.55) { [[-0.12, -0.12, 0.12, -0.12], [0.12, -0.12, 0.12, 0.12], [0.12, 0.12, -0.12, 0.12], [-0.12, 0.12, -0.12, -0.12]].forEach(([a, b, c, d]) => beam(M, [mx + a, Y_TOP + y, mz + b], [mx + c, Y_TOP + y + 0.3, mz + d], 0.008, M.steel, g)); }
    for (let y = 1.0; y < 2.8; y += 0.45) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.01, 6, 24), M.black); t.rotation.x = Math.PI / 2; t.position.set(mx, Y_TOP + y, mz); g.add(t); }
    [3.7, 2.8, 2.0].forEach((y, i) => { const lp = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), i === 0 ? M.red : M.dark); lp.position.set(mx + 0.3, Y_TOP + y, mz); g.add(lp); beam(M, [mx + 0.1, Y_TOP + y, mz], [mx + 0.3, Y_TOP + y, mz], 0.012, M.steel, g); });
    [-0.9, 1.1].forEach(dz => cyl(M, 0.012, 3.2, mx + 0.2, Y_TOP + 0.05, mz + dz, g, M.steel, 6)); }
  PART('Radar de navigation', 'Passerelle', 'top');
  { const rg = new PartGroup(); rg.position.set(7.5, Y_TOP + 1.5, -2.4); cyl(M, 0.1, 0.12, 0, 0, 0, rg, M.dark, 14); const bar = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.1, 0.06), M.white); bar.position.y = 0.2; rg.add(bar); rg.userData.spin = bar; g.add(rg); g.userData.radar = rg; cyl(M, 0.07, 1.5, 7.5, Y_TOP, -2.4, g, M.steel, 10); }
  PART('Antennes GPS / satcom', 'Passerelle', 'top'); { const s = new THREE.Mesh(new THREE.SphereGeometry(0.22, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), M.white); s.position.set(8.5, Y_TOP + 0.55, -0.95); g.add(s); cyl(M, 0.2, 0.55, 8.5, Y_TOP, -0.95, g, M.white, 18); cyl(M, 0.02, 0.9, 6.0, Y_TOP, -0.7, g, M.steel, 6); cyl(M, 0.02, 0.9, 6.3, Y_TOP, -0.7, g, M.steel, 6); }
  PART('Projecteur de manœuvre', 'Passerelle', 'top'); { cyl(M, 0.04, 0.3, 9.1, Y_TOP, -0.65, g, M.steel, 8); const sl = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.3, 16), M.orange); sl.rotation.z = Math.PI / 2; sl.position.set(9.2, Y_TOP + 0.45, -0.65); g.add(sl); }
  PART('Coffret & armoires du toit', 'Structure', 'top'); { box(M, 0.9, 0.35, 0.4, 7.8, Y_TOP, -0.7, g, M.dark); box(M, 0.5, 0.5, 0.35, 5.95, Y_TOP, -3.0, g, M.wall); }
  return g;
}

/* ───────────────────────── pont principal : équipements de pont, pont en bois, conteneur, grue Heila ───────────────────────── */
function tube(M, A, B, r, mat, parent, seg) { const a = new THREE.Vector3(...A), b = new THREE.Vector3(...B), d = b.clone().sub(a), L = d.length(); const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, L, seg || 14), mat); m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); m.castShadow = true; parent.add(m); return m; }
function clipMat(M, base, color, o) { const m = base.clone(); if (color != null) m.color.set(C(color)); m.clippingPlanes = M.hull.clippingPlanes; if (o) Object.assign(m, o); return m; }
function plankTex() { return canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#a39683'; x.fillRect(0, 0, w, h); for (let k = 0; k < 4; k++) { const y = k * 64; x.fillStyle = `rgba(${105 + rnd() * 30 | 0},${90 + rnd() * 20 | 0},70,.35)`; x.fillRect(0, y, w, 64); x.fillStyle = 'rgba(30,20,10,.65)'; x.fillRect(0, y, w, 2.5); for (let i = 0; i < 60; i++) { x.fillStyle = `rgba(60,40,25,${rnd() * .18})`; x.fillRect(rnd() * w, y + 4 + rnd() * 54, 10 + rnd() * 40, 1); } const jx = (k * 97) % 256; x.fillStyle = 'rgba(30,20,10,.6)'; x.fillRect(jx, y, 2, 64); } }); }
function buildDecks(M) {
  const g = new PartGroup(), Y = Y_MAIN;
  // pont en bois (zone de chargement avant)
  PART('Pont en bois (aire de chargement)', 'Structure', 'main');
  { const wm = clipMat(M, M.wood, 0xffffff, { map: plankTex(), roughness: .9 }), x0 = 9.4, x1 = 17.35, P = [], S = [];
    for (let x = x0; x <= x1 + 1e-6; x += 0.5) { const w = Math.min(bAt(x) - 0.28, 3.55); P.push([x, -w]); S.unshift([x, w]); } extrude(P.concat(S), Y, 0.04, wm, g); }
  // treuil de remorquage / mouillage (grand carter à hublot rond)
  PART('Treuil de remorquage', 'Mouillage & amarrage', 'main');
  { box(M, 1.5, 0.35, 1.25, 7.1, Y, 0.35, g, M.engineB); box(M, 1.35, 0.55, 1.1, 7.1, Y + 0.35, 0.35, g, M.steel); cyl(M, 0.3, 1.0, 7.0, Y + 0.95, 0.35, g, M.engine, 22, 'z'); [-1, 1].forEach(s => { const d = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.04, 28), M.steel); d.rotation.x = Math.PI / 2; d.position.set(6.7, Y + 0.65, 0.35 + s * 0.62); g.add(d); const r = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.025, 8, 28), M.black); r.position.copy(d.position); g.add(r); }); box(M, 0.5, 0.5, 0.5, 7.7, Y + 0.9, 0.35, g, M.dark); }
  PART('Cabestan d’amarrage', 'Mouillage & amarrage', 'main'); { cyl(M, 0.24, 0.45, 6.8, Y, 1.35, g, M.engineB, 20); cyl(M, 0.2, 0.22, 6.8, Y + 0.45, 1.35, g, M.steel, 20); cyl(M, 0.27, 0.04, 6.8, Y + 0.65, 1.35, g, M.steel, 20); }
  PART('Bitte de remorquage en croix (double)', 'Mouillage & amarrage', 'main');
  { const bk = clipMat(M, M.black, 0x0c0e10, { roughness: .28, metalness: .5 }); box(M, 0.9, 0.12, 1.9, 5.0, Y, 0, g, bk); [-0.55, 0.55].forEach(z => { cyl(M, 0.2, 1.25, 5.0, Y + 0.12, z, g, bk, 24); cyl(M, 0.23, 0.07, 5.0, Y + 1.37, z, g, bk, 24); cyl(M, 0.07, 0.95, 5.0, Y + 0.85, z, g, bk, 14, 'x'); });
    box(M, 0.2, 0.18, 1.15, 5.0, Y + 0.65, 0, g, bk); }
  PART('Rouleau & mâchoires de poupe', 'Mouillage & amarrage', 'main'); { box(M, 0.7, 0.2, 0.6, 4.1, Y, 0, g, M.steel); cyl(M, 0.1, 0.55, 4.1, Y + 0.3, 0, g, M.engineB, 16, 'z'); box(M, 0.5, 0.15, 0.5, 3.6, Y, 0, g, M.dark); }
  [[6.5, 3.45], [8.9, 3.45], [11.2, 3.45], [14.0, 3.45], [11.2, -3.4], [14.1, -3.4], [17.4, 2.3], [17.4, -2.3]].forEach(([x, z], i) => { PART('Bitte d’amarrage n°' + (i + 1), 'Mouillage & amarrage', 'main'); [-0.14, 0.14].forEach(d => { cyl(M, 0.085, 0.42, x + d, Y, z, g, M.steel, 14); cyl(M, 0.115, 0.05, x + d, Y + 0.42, z, g, M.steel, 14); }); box(M, 0.36, 0.1, 0.2, x, Y, z, g, M.engineB); });
  PART('Capot de visite arrière tribord', 'Structure', 'main'); { cyl(M, 0.32, 0.07, 0.65, Y, 2.85, g, M.steel, 28); cyl(M, 0.05, 0.1, 0.65, Y + 0.07, 2.85, g, M.black, 12); }
  PART('Capot de visite avant tribord', 'Structure', 'main'); { cyl(M, 0.36, 0.07, 16.9, Y, 1.9, g, M.steel, 28); cyl(M, 0.05, 0.1, 16.9, Y + 0.07, 1.9, g, M.black, 12); }
  PART('Capot de visite avant bâbord', 'Structure', 'main'); { cyl(M, 0.32, 0.07, 16.3, Y, -0.3, g, M.steel, 28); }
  PART('Coffre de pont tribord (arrière)', 'Structure', 'main'); { box(M, 0.9, 0.7, 0.65, 3.95, Y, 3.1, g, M.dark); box(M, 0.95, 0.05, 0.7, 3.95, Y + 0.7, 3.1, g, M.steel); cyl(M, 0.05, 0.9, 4.55, Y, 3.0, g, M.steel, 10); beam(M, [4.55, Y + 0.9, 3.0], [4.55, Y + 0.9, 2.65], 0.05, M.steel, g); beam(M, [4.55, Y + 0.9, 2.65], [4.1, Y + 0.9, 2.65], 0.05, M.steel, g); }
  PART('Descente de peak arrière (capot & main courante)', 'Structure', 'main'); { box(M, 1.0, 0.09, 1.1, 0.85, Y, -1.65, g, M.dark); beam(M, [1.5, Y, -2.2], [1.5, Y + 0.9, -2.2], 0.025, M.steel, g); beam(M, [1.5, Y + 0.9, -2.2], [1.5, Y + 0.9, -1.1], 0.025, M.steel, g); beam(M, [1.5, Y + 0.9, -1.1], [1.5, Y, -1.1], 0.025, M.steel, g); }
    PART('Ventilateur d’extraction (machine)', 'Structure', 'main'); { cyl(M, 0.3, 0.55, 5.35, Y, -1.95, g, M.engineB, 22); cyl(M, 0.26, 0.04, 5.35, Y + 0.55, -1.95, g, M.dark, 22); for (let k = 0; k < 6; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.015, 0.06), M.steel); b.position.set(5.35, Y + 0.6, -1.95); b.rotation.y = k * Math.PI / 3; g.add(b); } }
  PART('Plaque d’arrimage tribord (œillets)', 'Structure', 'main'); { box(M, 2.1, 0.03, 1.3, 5.75, Y, 2.35, g, M.steel); [[-0.8, -0.5], [-0.8, 0.5], [0.8, -0.5], [0.8, 0.5]].forEach(([a, b]) => { const t = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.015, 6, 14), M.black); t.rotation.x = Math.PI / 2; t.position.set(5.75 + a, Y + 0.06, 2.35 + b); g.add(t); }); }
  PART('Plaque d’arrimage tribord avant (œillets)', 'Structure', 'main'); { box(M, 2.1, 0.03, 1.3, 7.95, Y, 2.35, g, M.steel); [[-0.8, -0.5], [-0.8, 0.5], [0.8, -0.5], [0.8, 0.5]].forEach(([a, b]) => { const t = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.015, 6, 14), M.black); t.rotation.x = Math.PI / 2; t.position.set(7.95 + a, Y + 0.06, 2.35 + b); g.add(t); }); }
  PART('Trappe d’évacuation de l’équipage (bâbord)', 'Structure', 'main'); { box(M, 0.8, 0.12, 0.8, 12.4, Y, -1.9, g, M.engineB); cyl(M, 0.11, 0.04, 12.4, Y + 0.12, -1.9, g, M.steel, 14); }
  PART('Trappe d’évacuation (arrière bâbord)', 'Structure', 'main'); { box(M, 0.8, 0.12, 1.0, 0.75, Y, -3.0, g, M.engineB); }
  // Milieu entre la face avant de la passerelle et le bord arrière de l’embase.
  // Le repère de la trappe est conservé à son emplacement sur le plan fourni.
  PART('Conteneur rouge (pont de travail)', 'Manutention', 'main');
  {
    const container = new PartGroup();
    container.name = 'Conteneur rouge';
    const wheelhouseCenterZ = (HZ0 + HZ1) / 2;
    container.position.set(
      (HX1 + craneBase.x - craneBase.radius) / 2,
      Y + 0.04,
      (wheelhouseCenterZ + craneBase.z) / 2,
    );
    container.userData.coveredPart = 'Trappe d’évacuation bâbord';
    container.scale.setScalar(0.5);
    g.add(container);
    const L = 6, W = 2.45, H = 2.6;
    const ct = canvasTex(256, 128, (x, w, h) => { x.fillStyle = '#d6190f'; x.fillRect(0, 0, w, h); x.fillStyle = 'rgba(0,0,0,.28)'; for (let i = 0; i < w; i += 8) x.fillRect(i, 6, 3, h - 12); x.fillStyle = 'rgba(255,255,255,.12)'; for (let i = 4; i < w; i += 8) x.fillRect(i, 6, 2, h - 12); x.fillStyle = 'rgba(0,0,0,.4)'; x.fillRect(0, 0, w, 6); x.fillRect(0, h - 6, w, 6); }), cm = clipMat(M, M.red, 0xffffff, { map: ct, roughness: .6, side: THREE.DoubleSide });
    box(M, L, H, W, 0, 0.12, 0, container, cm);
    box(M, L + 0.02, 0.14, W + 0.02, 0, 0, 0, container, M.dark);
    for (const side of [-1, 1]) {
      for (const end of [-1, 1]) {
        box(M, 0.2, H + 0.04, 0.2, end * (L / 2 - 0.1), 0.12, side * (W / 2 - 0.1), container, M.dark);
      }
      for (const offset of [0.275, 0.575]) {
        cyl(M, 0.018, H - 0.2, -L / 2 + 0.06, 0.22, side * offset, container, M.steel, 8);
      }
    }
    box(M, 0.03, H - 0.3, 0.02, -L / 2 - 0.01, 0.25, 0, container, M.black);
  }
  return { main: g };
}
function buildCrane(M) {
  const g = new PartGroup(), GY = clipMat(M, M.item, 0x9a9f8c, { roughness: .6, metalness: .3 }), GD = clipMat(M, M.item, 0x5a6168, { roughness: .6, metalness: .4 }), BK = clipMat(M, M.black, 0x111315, { roughness: .5 });
  const { x: px, z: pz } = craneBase, Y = Y_MAIN, ang = 19 * Math.PI / 180, dx = Math.cos(ang), dz = Math.sin(ang);
  PART('Grue hydraulique Heila — embase & couronne d’orientation', 'Manutention', 'main');
  { const cn = new THREE.Mesh(new THREE.CylinderGeometry(0.55, craneBase.radius, 1.0, 32), BK); cn.position.set(px, Y + 0.5, pz); cn.castShadow = true; g.add(cn);
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4, gs = box(M, 0.1, 0.8, 0.55, px + Math.cos(a) * 0.78, Y, pz + Math.sin(a) * 0.78, g, BK); gs.rotation.y = -a; }
    cyl(M, 0.62, 0.2, px, Y + 1.0, pz, g, GD, 32); cyl(M, 0.66, 0.06, px, Y + 1.2, pz, g, BK, 32); }
  PART('Grue Heila — colonne & bloc moteur', 'Manutention', 'main');
  { cyl(M, 0.36, 1.2, px, Y + 1.26, pz, g, GY, 24); box(M, 0.95, 0.9, 0.8, px - 0.1, Y + 2.45, pz, g, GY); box(M, 0.5, 0.5, 0.5, px - 0.55, Y + 1.4, pz + 0.2, g, GD);
    cyl(M, 0.14, 0.7, px + 0.25, Y + 1.3, pz - 0.38, g, GY, 14); cyl(M, 0.14, 0.7, px + 0.25, Y + 1.3, pz + 0.38, g, GY, 14);
    const lb = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.2), new THREE.MeshStandardMaterial({ map: textTex('HEILA', 256, 100, '700 70px Arial', '#222', '#f2c200'), roughness: .6, clippingPlanes: M.hull.clippingPlanes, side: THREE.DoubleSide })); lb.position.set(px - 0.1, Y + 2.9, pz + 0.41); g.add(lb);
    const bx = box(M, 0.34, 0.4, 0.16, px + 0.38, Y + 2.3, pz + 0.5, g, clipMat(M, M.item, 0x1d5fa8)); cyl(M, 0.03, 0.04, px + 0.38, Y + 2.45, pz + 0.6, g, M.red, 10, 'z'); }
  PART('Grue Heila — flexibles hydrauliques', 'Manutention', 'main');
  { [[-0.5, 2.7, 0.3, 0.6, 4.0, 0.25], [-0.55, 2.9, 0.1, 0.8, 4.3, 0.05], [-0.45, 2.6, -0.3, 0.7, 4.1, -0.28]].forEach(([a, b, c, d, e, f]) => { tube(M, [px + a, Y + b, pz + c], [px + dx * d + a * 0.2, Y + e, pz + dz * d + f], 0.03, BK, g, 8); }); }
  PART('Grue Heila — poste de commande', 'Manutention', 'main'); { box(M, 0.5, 0.12, 0.5, 15.45, Y + 0.55, -1.4, g, M.cushion); box(M, 0.1, 0.5, 0.5, 15.25, Y + 0.65, -1.4, g, M.cushion); cyl(M, 0.05, 0.55, 15.45, Y, -1.4, g, M.steel, 10); box(M, 0.4, 0.5, 0.5, 15.75, Y + 0.5, -1.4, g, GD); }
  const P0 = [px, Y + 3.3, pz], P1 = [px + dx * 1.7, Y + 4.75, pz + dz * 1.7], P2 = [px + dx * 4.2, Y + 4.6, pz + dz * 4.2], P3 = [px + dx * 7.2, Y + 4.5, pz + dz * 7.2], P4 = [px + dx * 10.2, Y + 4.45, pz + dz * 10.2];
  PART('Grue Heila — flèche principale', 'Manutention', 'main');
  { tube(M, P0, P1, 0.2, GY, g, 16); cyl(M, 0.22, 0.4, P0[0], P0[1] - 0.2, P0[2], g, GD, 18, 'z').rotation.y = -ang; cyl(M, 0.2, 0.36, P1[0], P1[1] - 0.18, P1[2], g, GD, 18, 'z').rotation.y = -ang; tube(M, P1, P2, 0.16, GY, g, 16);
    tube(M, [px + 0.25, Y + 2.2, pz - 0.35], [px + dx * 1.1, Y + 4.0, pz + dz * 1.1 - 0.15], 0.08, GY, g, 12); }
  PART('Grue Heila — flèche télescopique', 'Manutention', 'main');
  { tube(M, P2, P3, 0.13, GY, g, 16); tube(M, P3, P4, 0.1, GD, g, 14); tube(M, [P1[0] + dx * 0.2, P1[1] - 0.3, P1[2]], [px + dx * 2.4, Y + 3.7, pz + dz * 2.4], 0.065, GY, g, 12); tube(M, [P2[0], P2[1] + 0.12, P2[2]], [P2[0] + dx * 2.3, P2[1] + 0.12, P2[2] + dz * 2.3], 0.045, M.steel, g, 8); }
  PART('Grue Heila — chaîne & crochet', 'Manutention', 'main');
  { const hx = P4[0], hy = P4[1], hz = P4[2]; for (let k = 0; k < 11; k++) { const l = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.011, 6, 12), M.steel); l.position.set(hx, hy - 0.12 - k * 0.085, hz); l.rotation.y = (k % 2) * Math.PI / 2; l.scale.y = 1.5; g.add(l); }
    const hk = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.035, 8, 18, Math.PI * 1.45), GD); hk.position.set(hx, hy - 1.18, hz); hk.rotation.y = Math.PI / 2; hk.rotation.z = Math.PI * 0.8; g.add(hk); cyl(M, 0.04, 0.22, hx, hy - 1.1, hz, g, GD, 10); }
  return g;
}

/* ───────────────────────── sous-pont principal : peak arrière, citernes, salle des machines, local équipage, peak avant ───────────────────────── */
function buildBelow(M) {
  const g = new PartGroup(), F = 0.62, H = Y_MAIN - 0.05, TK = clipMat(M, M.glass, 0x3b82c4, { opacity: 0.2, transparent: true, depthWrite: false, side: THREE.DoubleSide }), TF = clipMat(M, M.glass, 0xd09a2a, { opacity: 0.22, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const hw = (x) => hbAt(x, 1.0) - 0.03;
  const bulk = (x, name) => { PART(name, 'Structure', 'below'); const w = hw(x); box(M, 0.07, H - F, 2 * w, x, F, 0, g, M.wallLo); };
  bulk(1.46, 'Cloison étanche n°1 (peak arrière)'); bulk(3.73, 'Cloison étanche n°2 (avant des citernes arrière)'); bulk(9.2, 'Cloison étanche n°3 (avant de la salle des machines)'); bulk(15.4, 'Cloison étanche n°4 (cloison de collision)');
  const tank = (name, x0, x1, z0, z1, mat, y0, y1) => { PART(name, 'Citernes', 'below'); const m = box(M, x1 - x0, (y1 || 2.2) - (y0 || F), z1 - z0, (x0 + x1) / 2, y0 || F, (z0 + z1) / 2, g, mat || TK); m.castShadow = false; };
  tank('Citerne de ballast 7,0 m³ (bâbord)', 1.5, 3.7, -3.55, -2.3); tank('Citerne de ballast 7,0 m³ (tribord)', 1.5, 3.7, 2.3, 3.55); tank('Citerne d’eau douce 14,8 m³', 1.5, 3.7, -1.4, 1.4);
  tank('Citerne de gazole 7,5 m³', 9.27, 10.1, -1.5, 2.6, TF); tank('Citerne de gazole cargo 18,8 m³', 10.15, 12.7, -1.5, 2.6, TF); tank('Peak avant — ballast 9,0 m³', 15.45, 17.1, -2.3, 2.3, TK, F, 1.8);
  PART('Puits à chaînes', 'Structure', 'below'); box(M, 1.1, 1.3, 0.55, 16.0, F, -3.3, g, M.wallLo);
  // salle des machines : moteurs principaux, groupe électrogène, lignes d’arbre, silencieux
  const eng = (nm, x, z, gen) => { PART(nm, 'Machine', 'below'); box(M, 1.7, 0.3, 0.95, x + 0.85, F, z, g, M.steel); box(M, 1.6, 0.85, 0.8, x + 0.85, F + 0.3, z, g, M.engineB);
    for (let k = 0; k < 6; k++) box(M, 0.16, 0.18, 0.62, x + 0.35 + k * 0.22, F + 1.15, z, g, M.engine); cyl(M, 0.2, 0.35, x + 1.2, F + 1.0, z + (z < 0 ? 0.52 : -0.52), g, M.engine, 14, 'z');
    if (gen) { box(M, 0.5, 0.6, 0.62, x + 2.05, F + 0.3, z, g, M.engine); cyl(M, 0.25, 0.6, x + 2.05, F + 0.3, z, g, M.dark, 18, 'x'); } else { box(M, 0.5, 0.7, 0.75, x - 0.05, F + 0.3, z, g, M.dark); cyl(M, 0.14, 0.4, x - 0.3, F + 0.6, z, g, M.steel, 12, 'x'); }
    cyl(M, 0.09, 0.9, x + 1.4, F + 1.2, z, g, M.pipe, 12); };
  eng('Moteur principal bâbord', 5.1, -1.95, false); eng('Groupe électrogène', 5.0, 0.0, true); eng('Moteur principal tribord', 5.1, 1.95, false);
  [-1, 1].forEach(sd => { PART('Ligne d’arbre ' + (sd < 0 ? 'bâbord' : 'tribord'), 'Propulsion', 'below'); cyl(M, 0.07, 3.5, 1.55, 0.95, sd * 1.95, g, M.steel, 12, 'x').position.x = 3.3; [2.2, 3.1, 4.2].forEach(x => box(M, 0.14, 0.3, 0.3, x, 0.7, sd * 1.95, g, M.engineB)); });
  PART('Silencieux d’échappement bâbord', 'Machine', 'below'); { cyl(M, 0.26, 2.3, 4.45, 1.55, -1.65, g, M.engineB, 22, 'z'); [-0.7, 0.7].forEach(d => box(M, 0.12, 0.9, 0.12, 4.45, F, -1.65 + d, g, M.steel)); tube(M, [5.3, F + 1.2, -2.0], [4.6, 1.7, -2.4], 0.07, M.pipe, g, 10); }
  PART('Silencieux d’échappement tribord', 'Machine', 'below'); { cyl(M, 0.27, 2.0, 4.1, 1.55, 1.1, g, M.engineB, 22, 'z'); [-0.6, 0.6].forEach(d => box(M, 0.12, 0.9, 0.12, 4.1, F, 1.1 + d, g, M.steel)); tube(M, [5.3, F + 1.2, 1.9], [4.4, 1.7, 1.9], 0.07, M.pipe, g, 10); }
  PART('Réservoir d’huile hydraulique 0,6 m³', 'Machine', 'below'); box(M, 1.0, 0.6, 0.4, 8.5, F, -3.5, g, M.engineB);
  PART('Caisse à eaux usées 0,9 m³', 'Machine', 'below'); box(M, 1.1, 0.6, 0.4, 5.8, F, -3.55, g, M.engineB);
  PART('Pompe de cale & circuit d’assèchement', 'Machine', 'below'); { box(M, 0.5, 0.3, 0.3, 7.0, F, 1.3, g, M.engine); cyl(M, 0.11, 0.4, 7.0, F + 0.3, 1.3, g, M.dark, 14); box(M, 0.3, 0.45, 0.25, 7.6, F, 1.5, g, M.engineB); tube(M, [7.0, F + 0.15, 1.3], [8.5, F + 0.15, 1.3], 0.04, M.pipe, g, 8); }
  PART('Pompe d’incendie 25 m³/h', 'Machine', 'below'); { box(M, 0.55, 0.3, 0.35, 6.95, F, 2.9, g, M.engine); cyl(M, 0.14, 0.45, 7.2, F + 0.3, 2.9, g, M.red, 16); }
  PART('Coffre à batteries', 'Machine', 'below'); box(M, 0.9, 0.4, 0.5, 4.6, F, 3.35, g, M.dark);
  PART('Caisse d’huile sale 0,9 m³', 'Machine', 'below'); box(M, 0.6, 0.5, 0.4, 3.0, F, 3.3, g, M.engineB);
  PART('Générateur de gaz inerte / tableau principal', 'Machine', 'below'); box(M, 0.5, 1.4, 1.1, 8.85, F, 1.2, g, M.wall);
  // local équipage 4 couchettes
  PART('Local équipage (cloisons)', 'Aménagements', 'below'); { const z0 = -3.5, z1 = -1.73; wallSeg(g, M.wall, [10.2, z0], [14.75, z0], F, H, 0.06, []); wallSeg(g, M.wall, [10.2, z1], [14.75, z1], F, H, 0.06, [[1.7, 2.4, F, F + 1.9]]); wallSeg(g, M.wall, [10.2, z0], [10.2, z1], F, H, 0.06, [[0.6, 1.3, F, F + 1.9]]); wallSeg(g, M.wall, [14.75, z0], [14.75, z1], F, H, 0.06, []); }
  PART('Couchettes superposées (équipage)', 'Aménagements', 'below'); [[10.5, 12.0], [13.3, 14.55]].forEach(([a, b]) => { [0, 0.9].forEach(h => { box(M, b - a, 0.12, 0.75, (a + b) / 2, F + 0.35 + h, -3.1, g, M.cushion); }); [a, b].forEach(x => box(M, 0.05, 1.6, 0.05, x, F, -3.45, g, M.steel)); [a, b].forEach(x => box(M, 0.05, 1.6, 0.05, x, F, -2.75, g, M.steel)); });
  PART('Table & banquette du local équipage', 'Aménagements', 'below'); { box(M, 0.9, 0.04, 0.6, 12.65, F + 0.72, -2.25, g, M.wood); cyl(M, 0.04, 0.72, 12.65, F, -2.25, g, M.steel, 10); }
  PART('Échelle d’évacuation de l’équipage', 'Structure', 'below'); { [-0.2, 0.2].forEach(s => box(M, 0.04, H - F, 0.04, 12.4, F, -1.9 + s, g, M.steel)); for (let y = F + 0.25; y < H; y += 0.3) box(M, 0.03, 0.03, 0.4, 12.4, y, -1.9, g, M.steel); }
  PART('Établi de l’atelier / magasin', 'Aménagements', 'below'); { box(M, 1.6, 0.9, 0.6, 12.6, F, 3.2, g, M.counter); box(M, 1.0, 1.4, 0.4, 14.4, F, 3.25, g, M.wall); }
  return g;
}

/* ───────────────────────── équipements du Safety Plan (518503-570-001-B) ───────────────────────── */
function buildSafety(M, g) {
  const mats = {}, CP = M.hull.clippingPlanes;
  const plate = (txt, bg, fg) => { const k = txt + bg + fg; return mats[k] || (mats[k] = new THREE.MeshStandardMaterial({ roughness: .5, metalness: 0, side: THREE.DoubleSide, clippingPlanes: CP, clipShadows: true,
    map: canvasTex(128, 128, (x, w, h) => { x.fillStyle = bg; x.fillRect(0, 0, w, h); x.strokeStyle = fg; x.lineWidth = 7; x.strokeRect(6, 6, w - 12, h - 12); x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle';
      const L = txt.split('\n'), fs = L.some(l => l.length > 5) ? 25 : (L.some(l => l.length > 2) ? 38 : 70); x.font = '700 ' + fs + 'px Arial'; L.forEach((l, i) => x.fillText(l, w / 2, h / 2 + (i - (L.length - 1) / 2) * (fs + 4))); }) })); };
  const GR = ['#1e9a55', '#ffffff'], RD = ['#c0212b', '#ffffff'], WH = ['#ffffff', '#c0212b'], BL = ['#1d4ed8', '#ffffff'], BK = ['#15181b', '#ffffff'];
  const sign = (x, y, z, txt, col, s, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(s || 0.22, s || 0.22), plate(txt, col[0], col[1])); m.position.set(x, y, z); m.rotation.y = ry || 0; g.add(m); return m; };
  const FACE = { '+z': [0, 1, 0], '-z': [0, -1, Math.PI], '+x': [1, 0, Math.PI / 2], '-x': [-1, 0, -Math.PI / 2] };
  const pole = (x, y, z, h) => cyl(M, 0.012, h, x, y, z, g, M.steel, 6);
  const post = (x, y, z, txt, col, h, ry) => { pole(x, y, z, h || 1.1); sign(x, y + (h || 1.1) + 0.11, z, txt, col, 0.22, ry != null ? ry : 0); };
  const U = (name, cat, deck, cx, y, cz, w, h, d, mat, txt, col, face) => { PART(name, cat, deck); box(M, w, h, d, cx, y, cz, g, mat); const f = FACE[face || '+z'], s = Math.min(0.26, h * 0.8, (f[0] ? d : w) * 0.9);
    sign(cx + f[0] * (w / 2 + 0.004), y + h * 0.55, cz + f[1] * (d / 2 + 0.004), txt, col, s, f[2]); };
  const ARR = (x, y, z, ang) => { const s = new THREE.Shape(), L = 0.85; s.moveTo(-L / 2, -0.07); s.lineTo(L / 2 - 0.2, -0.07); s.lineTo(L / 2 - 0.2, -0.17); s.lineTo(L / 2 + 0.05, 0); s.lineTo(L / 2 - 0.2, 0.17); s.lineTo(L / 2 - 0.2, 0.07); s.lineTo(-L / 2, 0.07); s.lineTo(-L / 2, -0.07);
    const m = new THREE.Mesh(new THREE.ShapeGeometry(s), M.exit); m.rotation.x = -Math.PI / 2; const gr = new PartGroup(); gr.add(m); gr.position.set(x, y + 0.025, z); gr.rotation.y = ang; g.add(gr); };
  const ring = (name, cat, deck, x, y, z, axis, txt, col) => { PART(name, cat, deck); const rg = new PartGroup(); rg.position.set(x, y, z); if (axis === 'x') rg.rotation.y = Math.PI / 2;
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.085, 12, 28), M.signR); rg.add(t); for (let k = 0; k < 4; k++) { const a = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.088, 12, 6, Math.PI / 5), M.white); a.rotation.z = k * Math.PI / 2 + Math.PI * 0.2; rg.add(a); }
    cyl(M, 0.04, 0.12, 0.38, 0, 0, rg, M.yellow, 10); g.add(rg); return rg; };
  const ext = (name, x, y, z, deck, kind) => { PART(name, 'Sécurité incendie', deck); const lab = { p6: 'P\n6kg', co5: 'CO2\n5kg' }[kind];
    cyl(M, 0.075, 0.42, x, y, z, g, M.red, 20); cyl(M, 0.077, 0.045, x, y + 0.14, z, g, kind === 'co5' ? M.black : M.white, 20); cyl(M, 0.04, 0.06, x, y + 0.42, z, g, M.black, 14); box(M, 0.03, 0.025, 0.13, x, y + 0.5, z, g, M.black);
    post(x + 0.15, y, z, lab, WH, 0.95); };
  const closer = (name, deck, x, y, z, face, lab) => { const f = FACE[face], col = lab === 'ER' ? ['#1e9a55', '#ffffff'] : BL; PART(name, 'Sécurité & secours', deck); box(M, f[0] ? 0.14 : 0.5, 0.34, f[0] ? 0.5 : 0.14, x, y, z, g, M.exit); sign(x + f[0] * 0.075, y + 0.17, z + f[1] * 0.075, lab, col, 0.22, f[2]); };
  const B0 = Y_BR, Y = Y_MAIN, YW = Y_MAIN + 0.045, S = 'Sauvetage', I = 'Sécurité incendie', E = 'Sécurité & secours';
  /* ═══ PONT PRINCIPAL ═══ */
  // Damen 518503-570-001 B et plan général 518503. Dégager le caisson bâbord et le coffre tribord.
  [[4.2, -3.05, 'bâbord'], [2.8, 3.1, 'tribord']].forEach(([x, z, nm]) => { PART('Radeau de sauvetage 6 personnes (' + nm + ')', S, 'main'); [-0.4, 0.4].forEach(d => box(M, 0.1, 0.28, 0.62, x + d, Y, z, g, M.steel)); const cn = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 1.2, 24), M.orange); cn.rotation.z = Math.PI / 2; cn.position.set(x, Y + 0.28 + 0.27, z); cn.castShadow = true; g.add(cn);
    [-0.3, 0.3].forEach(d => { const b = new THREE.Mesh(new THREE.TorusGeometry(0.295, 0.015, 6, 24), M.black); b.rotation.y = Math.PI / 2; b.position.set(x + d, Y + 0.55, z); g.add(b); }); post(x - 0.84, Y, z + (z < 0 ? 0.25 : -0.25), '6\nPERS', GR, 0.8); });
  U('Filet d’embarquement (rangé)', S, 'main', 2.35, Y + 0.3, -3.58, 1.0, 0.55, 0.12, M.item, 'FILET', GR, '+z'); [-0.4, 0.4].forEach(d => cyl(M, 0.02, 0.35, 2.35 + d, Y, -3.58, g, M.steel, 8));
  U('Gilets de sauvetage ×4', S, 'main', 7.9, Y + 0.55, HZ1 + 0.02 + 0.16, 0.9, 0.5, 0.3, M.orange, 'GILET\n×4', GR, '+z'); U('Combinaisons d’immersion ×4', S, 'main', 6.95, Y + 0.55, HZ1 + 0.02 + 0.16, 0.9, 0.5, 0.3, M.orange, 'SUIT\n×4', GR, '+z');
  { ring('Bouée de sauvetage avec ligne (bloc emménagements)', S, 'main', 6.75, Y + 1.5, -0.28, 'z'); box(M, 0.12, 0.1, 0.12, 6.75, Y + 1.83, -0.34, g, M.steel); }
  { ring('Bouée avec feu et fumigène (palier arrière de la timonerie)', S, 'bridge', 5.2, B0 + 1.0, -1.55, 'x'); box(M, 0.08, 0.12, 0.12, 5.2, B0 + 1.33, -1.55, g, M.steel); }
  { const x = 17.2, z = 3.15; ring('Bouée avec feu et fumigène (étrave tribord)', S, 'main', x, Y + 0.62, z, 'z'); }
  U('Trousse de secours type A', E, 'main', 8.0, Y + 1.3, HZ0 - 0.02 - 0.1, 0.45, 0.32, 0.2, M.white, '+', GR, '-z');
  U('Armoire à pharmacie (cuisine)', E, 'main', 8.1, Y + 1.2, HZ1 - 0.15, 0.5, 0.55, 0.25, M.white, '+', GR, '+z');
  U('Bouton d’alarme manuel (extérieur bâbord)', I, 'main', 7.45, Y + 1.25, HZ0 - 0.02 - 0.05, 0.16, 0.2, 0.08, M.red, 'MCP', RD, '-z');
  PART('Cloche d’alarme', I, 'main'); { pole(16.8, Y, -2.4, 1.0); const c = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.15, 0.2, 18, 1, true), M.brass || M.yellow); c.position.set(16.8, Y + 1.1, -2.4); c.material = (M.brass || M.yellow).clone(); c.material.side = THREE.DoubleSide; c.material.clippingPlanes = CP; g.add(c); { const sp = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), M.black); sp.position.set(16.8, Y + 1.0, -2.4); g.add(sp); } sign(16.8, Y + 1.5, -2.4, 'BELL', RD, 0.2, 0); }
  U('Local batterie CO₂ (2 × 45 kg)', I, 'main', AX1 + 0.35, Y, -1.95, 0.55, 1.2, 0.95, M.red, 'CO₂\n2×45kg', WH, '+x');
  PART('Station de déclenchement CO₂', I, 'main'); box(M, 0.12, 0.3, 0.25, AX1 + 0.63, Y + 0.5, -1.2, g, M.red); sign(AX1 + 0.695, Y + 0.65, -1.2, 'CO₂', RD, 0.2, Math.PI / 2);
  PART('Vanne de section CO₂', I, 'main'); { cyl(M, 0.05, 0.25, AX1 + 0.2, Y + 1.2, -1.3, g, M.steel, 10); box(M, 0.28, 0.06, 0.06, AX1 + 0.2, Y + 1.43, -1.3, g, M.red); beam(M, [AX1 + 0.05, Y + 1.25, -1.3], [AX1 + 0.2, Y + 1.25, -1.3], 0.03, M.steel, g); }
  PART('Étui du plan de sécurité', E, 'main'); { pole(12.0, Y, -3.45, 1.1); box(M, 0.34, 0.24, 0.04, 12.0, Y + 1.0, -3.45, g, M.black); sign(12.0, Y + 1.12, -3.426, 'SAFETY\nPLAN', ['#ffffff', '#15181b'], 0.2, Math.PI); }
  PART('Trappe étanche — évacuation (peak arrière)', E, 'main'); post(0.4, Y, -1.0, 'WT', GR, 1.0);
  PART('Trappe étanche — évacuation (tribord arrière)', E, 'main'); post(3.4, Y, 2.75, 'WT', GR, 1.0);
  PART('Trappe étanche — évacuation (local équipage)', E, 'main'); post(12.95, YW, -1.35, 'WT', GR, 1.0);
  PART('Voie d’évacuation principale (flèches)', E, 'main'); ARR(1.07, Y, -0.54, -Math.PI / 2); ARR(3.95, Y, 2.1, Math.PI / 2); ARR(10.0, YW, -1.73, 0); ARR(11.7, YW, -1.73, Math.PI);
  U('Hache d’incendie', I, 'main', AX0 - 0.1, Y + 1.2, -0.95, 0.12, 0.45, 0.25, M.red, '▲', WH, '-x');
  [[6.0, 3.45, 'n°1'], [12.7, -3.45, 'n°2']].forEach(([x, z, n]) => { U('Manche à incendie avec lance 10 m (' + n + ')', I, 'main', x, Y + (x > 9 ? 0.04 : 0), z, 0.5, 0.55, 0.28, M.red, 'HOSE\n10m', WH, z > 0 ? '-z' : '+z'); });

  PART('Détecteur de fumée (salle de repos)', I, 'main'); cyl(M, 0.07, 0.04, 8.1, Y_BR - 0.1, -1.5, g, M.white, 16);
  PART('Cloche d’alarme incendie (salle de repos)', I, 'main'); { const c = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), M.red); c.position.set(8.6, Y + 2.0, HZ1 - 0.08); c.rotation.x = Math.PI / 2; g.add(c); }
  U('Vanne de ventilation à commande à distance — mazout n°1', I, 'main', 6.8, Y + 1.5, HZ0 - 0.02 - 0.1, 0.3, 0.3, 0.2, M.exit, 'V1', GR, '-z'); U('Vanne de ventilation à commande à distance — mazout n°2', I, 'main', 7.15, Y + 1.5, HZ0 - 0.02 - 0.1, 0.3, 0.3, 0.2, M.exit, 'V2', GR, '-z');
  U('Vanne d’incendie (collecteur) n°1', I, 'main', 4.7, Y, 2.45, 0.28, 0.35, 0.28, M.red, 'FM', WH, '+z');
  closer('Fermeture ventilation machine (ER) — bâbord', 'main', 6.3, Y + 1.8, HZ0 - 0.02 - 0.08, '-z', 'ER'); closer('Fermeture ventilation emménagements (A) — bâbord', 'main', 8.6, Y + 1.8, HZ0 - 0.02 - 0.08, '-z', 'A');
  /* ═══ BRIDGEDECK ═══ */
  const B = Y_BR;
  U('Lampe de sécurité', E, 'bridge', 6.45, B + 1.25, -2.77, 0.5, 0.25, 0.26, M.dark, 'LAMPE', GR, '+z'); U('Gilets de sauvetage ×2 (timonerie)', S, 'bridge', 7.1, B + 1.25, -2.77, 0.55, 0.25, 0.26, M.orange, 'GILET\n×2', GR, '+z'); U('Fusées parachutes ×6 (timonerie)', S, 'bridge', 7.8, B + 1.25, -2.77, 0.6, 0.25, 0.26, M.orange, 'FUSÉES\n×6', GR, '+z');

  PART('Détecteur de fumée (timonerie)', I, 'bridge'); cyl(M, 0.07, 0.04, 6.8, Y_TOP - 0.18, -1.8, g, M.white, 16);
  U('Arrêt d’urgence des moteurs principaux', I, 'bridge', HX1 - 0.4, B + 0.95, -1.35, 0.2, 0.1, 0.34, M.black, '', RD, '+x'); PART('Arrêt d’urgence des moteurs principaux', I, 'bridge'); [-0.08, 0.08].forEach(d => cyl(M, 0.045, 0.04, HX1 - 0.4, B + 1.05, -1.35 + d, g, M.red, 14));
  PART('Bouton d’alarme générale (timonerie)', I, 'bridge'); { cyl(M, 0.07, 0.04, HX1 - 0.4, B + 0.96, -0.95, g, M.black, 16); }
  U('Radios portatives VHF ×2 (GMDSS)', E, 'bridge', HX0 + 0.35, B + 0.95, HZ1 - 0.18, 0.4, 0.2, 0.25, M.dark, 'VHF\n×2', GR, '-z');
  U('Transpondeur radar de détresse (SART)', E, 'bridge', 6.3, B + 1.15, HZ1 - 0.12, 0.28, 0.4, 0.16, M.dark, 'SART', GR, '-z');
  U('Balise de détresse EPIRB', E, 'bridge', HX0 - 0.1, B + 1.2, HZ1 - 0.15, 0.2, 0.42, 0.22, M.orange, 'EPIRB', GR, '-x');
  U('Bouton d’appel manuel (timonerie)', I, 'bridge', HX0 + 0.1, B + 1.3, -1.65, 0.1, 0.2, 0.16, M.red, 'MCP', RD, '+x');
  PART('Cloche d’alarme (timonerie)', I, 'bridge'); { const c = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), M.red); c.position.set(6.0, B + 2.0, HZ0 + 0.1); c.rotation.x = -Math.PI / 2; g.add(c); }
  closer('Fermeture ventilation emménagements (A) — arrière timonerie n°1', 'bridge', HX0 - 0.08, B + 2.05, -1.75, '-x', 'A'); closer('Fermeture ventilation emménagements (A) — arrière timonerie n°2', 'bridge', HX0 - 0.08, B + 2.05, -1.0, '-x', 'A');
  closer('Fermeture ventilation machine (ER) — arrière timonerie', 'bridge', HX0 - 0.08, B + 2.05, -2.45, '-x', 'ER');
  /* ═══ TOPDECK ═══ */
  U('Batterie de secours', E, 'top', 6.0, Y_TOP, -0.75, 0.5, 0.4, 0.35, M.dark, 'BAT', RD, '+z'); closer('Fermeture ventilation emménagements (A) — toit n°1', 'top', 9.4, Y_TOP + 0.17, -2.6, '+x', 'A'); closer('Fermeture ventilation emménagements (A) — toit n°2', 'top', 9.4, Y_TOP + 0.17, -1.9, '+x', 'A');
  closer('Fermeture ventilation machine (ER) — toit', 'top', 5.85, Y_TOP + 0.17, -2.9, '-x', 'ER');
  /* ═══ SOUS-PONT ═══ */
  const F = 0.62;
  PART('Détecteur de fumée (salle des machines n°1)', I, 'below'); cyl(M, 0.07, 0.04, 6.6, Y_MAIN - 0.1, -2.5, g, M.white, 16); PART('Détecteur de fumée (salle des machines n°2)', I, 'below'); cyl(M, 0.07, 0.04, 6.4, Y_MAIN - 0.1, 1.2, g, M.white, 16); PART('Détecteur de fumée (local équipage)', I, 'below'); cyl(M, 0.07, 0.04, 12.3, Y_MAIN - 0.1, -2.6, g, M.white, 16);
  PART('Détecteur de chaleur (salle des machines)', I, 'below'); cyl(M, 0.06, 0.1, 6.6, Y_MAIN - 0.15, -0.9, g, M.white, 14); PART('Détecteur de chaleur (atelier)', I, 'below'); cyl(M, 0.06, 0.1, 12.2, Y_MAIN - 0.15, 2.0, g, M.white, 14);
  U('Voyant d’alarme CO₂', I, 'below', 9.15, F + 1.7, -1.5, 0.1, 0.3, 0.3, M.red, 'CO₂', WH, '-x'); U('Klaxon d’alarme CO₂', I, 'below', 9.15, F + 1.4, -0.9, 0.12, 0.2, 0.3, M.black, 'CO₂\nHORN', WH, '-x');
  U('Voyant d’alarme générale', I, 'below', 9.15, F + 1.7, 0.9, 0.1, 0.3, 0.3, M.red, 'ALARM', WH, '-x'); U('Klaxon d’alarme générale', I, 'below', 9.15, F + 1.4, 1.5, 0.12, 0.2, 0.3, M.black, 'HORN', WH, '-x');
  PART('Local protégé par CO₂ (diffuseur)', I, 'below'); { cyl(M, 0.04, 0.45, 5.76, Y_MAIN - 0.5, -1.13, g, M.steel, 8); const c = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.14, 18, 1, true), M.red); c.material = M.red.clone(); c.material.side = THREE.DoubleSide; c.material.clippingPlanes = CP; c.position.set(5.76, Y_MAIN - 0.55, -1.13); g.add(c); }
  PART('Local protégé par détection automatique d’incendie (FD)', I, 'below'); sign(4.6, F + 0.25, 3.09, 'FD', RD, 0.22, Math.PI);
  U('Porte étanche à charnières (local équipage)', E, 'below', 10.17, F, -2.55, 0.07, 1.9, 0.7, M.dark, 'W.T.', GR, '-x'); U('Porte étanche à charnières (cloison machine)', E, 'below', 9.17, F, 2.4, 0.08, 1.95, 0.8, M.dark, 'W.T.', GR, '-x');

  U('Manche à incendie avec lance 10 m (n°3, salle des machines)', I, 'below', 9.1, F + 0.9, 0.2, 0.12, 0.55, 0.5, M.red, 'HOSE\n10m', WH, '-x');
  U('Vanne d’incendie (collecteur) n°2', I, 'below', 7.6, F, 3.0, 0.28, 0.35, 0.28, M.red, 'FM', WH, '-z');
  U('Appel manuel (sous-pont)', I, 'below', 9.15, F + 1.3, -2.8, 0.1, 0.2, 0.16, M.red, 'MCP', RD, '-x');
  U('Arrêt d’urgence à distance des pompes combustible', I, 'below', 9.15, F + 1.2, 2.9, 0.1, 0.3, 0.3, M.red, 'FUEL', WH, '-x');
  U('Fermeture ventilation machine (ER) — sous-pont', 'Sécurité & secours', 'below', 4.2, Y_MAIN - 0.55, 3.72, 0.5, 0.34, 0.14, M.exit, 'ER', GR, '-z');
  PART('Commande de coupure ventilation machine', E, 'below'); box(M, 0.3, 0.3, 0.14, 8.2, F + 1.4, 3.72, g, M.exit); sign(8.2, F + 1.55, 3.645, 'ER', GR, 0.2, Math.PI);
  U('Lampe de secours', E, 'below', 8.6, F + 1.9, -3.72, 0.3, 0.2, 0.1, M.yellow, 'LAMPE', RD, '+z');
  PART('Trappe étanche — évacuation (salle des machines)', E, 'below'); post(3.9, F, 0.0, 'WT', GR, 1.2);
  PART('Voie d’évacuation (flèches, sous-pont)', E, 'below'); ARR(9.9, F, 0.4, 0); ARR(1.4, 1.07, 0.0, Math.PI); ARR(8.4, F, -1.4, -Math.PI / 2);
  PART('Charges de rechange extincteurs poudre 6 kg ×5', I, 'below'); { for (let k = 0; k < 5; k++) cyl(M, 0.06, 0.3, 11.0 + k * 0.16, F + 0.9, 3.45, g, M.red, 12); box(M, 1.0, 0.04, 0.3, 11.35, F + 0.86, 3.45, g, M.steel); box(M, 1.0, 1.0, 0.04, 11.35, F + 0.0, 3.55, g, M.wallLo); }
  PART('Charge de rechange extincteur CO₂ 5 kg', I, 'below'); { cyl(M, 0.07, 0.35, 12.3, F + 0.9, 3.45, g, M.black, 12); box(M, 0.3, 0.04, 0.3, 12.3, F + 0.86, 3.45, g, M.steel); }
  for (const { name, x, y, z, deck, kind } of extinguishers) ext(name, x, y, z, deck, kind);
  return g;
}
function buildLiferafts(M) { return new PartGroup(); }

/* ───────────── ancrage des équipements du Safety Plan : tout élément sans appui (sol, cloison, hiérarchie) reçoit un montant jusqu'au pont ───────────── */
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
  const rc = new THREE.Raycaster(), hit = (o, d, far) => { rc.set(o, d); rc.far = far; return rc.intersectObjects(solids, false)[0]; };
  const DN = new THREE.Vector3(0, -1, 0), added = [];
  Object.values(cl).forEach(c => { const b = c.box, mn = b.min, mx = b.max, cx = (mn.x + mx.x) / 2, cz = (mn.z + mx.z) / 2, cy = (mn.y + mx.y) / 2; let ok = boxes.some(q => q.intersectsBox(b.clone().expandByScalar(0.05)));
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


function buildMast(M) { return buildRoof(M); }
function buildDecals(M) {                                                 // « SUROIT » sur les bordés et sur le tableau arrière
  const g = new PartGroup(), mk = t => new THREE.MeshStandardMaterial({ map: textTex(t, 1024, 220, '700 150px "Inter", Arial, sans-serif', '#f4f7fa', null), transparent: true, roughness: .6, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, clippingPlanes: M.hull.clippingPlanes });
  [[1, 'tribord'], [-1, 'bâbord']].forEach(([sd, nm]) => { PART('Nom du navire (' + nm + ')', 'Structure', 'hull'); const m = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.7), mk('SUROIT')); m.position.set(12.6, 1.92, sd * (hbAt(12.6, 1.92) + 0.015)); if (sd < 0) m.rotation.y = Math.PI; m.renderOrder = 3; g.add(m); });
  PART('Nom du navire (tableau arrière)', 'Structure', 'hull'); { const m = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.6), mk('SUROIT')); m.position.set(-0.012, 1.7, 0); m.rotation.y = -Math.PI / 2; m.renderOrder = 3; g.add(m); }
  PART('Marques de tirant d’eau', 'Structure', 'hull'); [-1, 1].forEach(sd => { for (let k = 0; k < 6; k++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.1), new THREE.MeshBasicMaterial({ color: C(0xf4f7fa), clippingPlanes: M.hull.clippingPlanes, side: THREE.DoubleSide })); m.position.set(17.7, 1.25 + k * 0.1, sd * (hbAt(17.7, 1.3) - 0.01)); g.add(m); } });
  return g;
}

export const levels = Object.entries(LEVELS).filter(([key]) => key !== 'full')
  .map(([key, { label, cut, pick, draw }]) => ({ key, label: label.split(' (')[0], cut, y: pick, draw }));

export function buildShip() {
  const ship = new THREE.Group();
  const M = makeMaterials(new THREE.Plane(new THREE.Vector3(0, -1, 0), 40));
  CUR = null;
  const hull = buildHull(M), decks = buildDecks(M), house = buildHouse(M), bridge = buildBridge(M), mast = buildMast(M), crane = buildCrane(M), below = buildBelow(M), safetyG = new PartGroup();
  buildSafety(M, safetyG);
  ship.add(hull, decks.main, house, bridge, mast, crane, below, safetyG);
  anchorSafety(ship, safetyG, M);

  ship.add(buildDecals(M));
  CUR = null;
  return ship;
}
