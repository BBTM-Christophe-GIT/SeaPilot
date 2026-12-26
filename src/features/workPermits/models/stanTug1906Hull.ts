import { BufferGeometry, Float32BufferAttribute } from 'three';
import loft from './stanTug1906Hull.json';

// LANDEMER et LE ROZEL, sister-ships Damen Stan Tug 1906 (19,20 × 6,10 m hors tout).
// https://www.bbtm.fr/flotte-navires-professionnels-pavillon-francais.php
// Grille du modèle Blender de LANDEMER, 38 demi-couples de 25 points
// (distance au tableau, demi-largeur, hauteur / flottaison), en cm.
const { ns, nz, q } = loft;
const rows = Array.from({ length: ns }, (_, i) =>
  Array.from({ length: nz }, (_, j) => {
    const offset = (i * nz + j) * 3;
    return { x: q[offset] / 100, y: q[offset + 2] / 100, z: q[offset + 1] / 100 };
  }));
export const capRail = rows.map(row => row[nz - 1]);

// Intersection du bordé avec un plan horizontal, pour ajuster les cloisons
// intérieures et plaquer les défenses et les marquages contre le navire.
export function halfWidthAt(x: number, y: number) {
  function width(i: number) {
    let result = 0;
    const row = rows[i];
    for (let j = 1; j < nz; j++) {
      const a = row[j - 1], b = row[j];
      if (y < Math.min(a.y, b.y) || y > Math.max(a.y, b.y)) continue;
      const t = (y - a.y) / (b.y - a.y || 1);
      result = Math.max(result, a.z + t * (b.z - a.z));
    }
    return result;
  }
  if (x <= capRail[0].x) return width(0);
  if (x >= capRail[ns - 1].x) return width(ns - 1);
  let a = 0, b = ns - 1;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (capRail[m].x <= x) a = m;
    else b = m;
  }
  const t = (x - capRail[a].x) / (capRail[b].x - capRail[a].x);
  return width(a) * (1 - t) + width(b) * t;
}

// La peinture est découpée exactement à y = 0, au milieu des panneaux
// traversant la flottaison. Les deux couleurs partagent la même arête.
export function stanTug1906Hull() {
  const stride = 2 * nz - 1;
  const vertices: number[] = [];
  for (const row of rows) {
    for (let j = nz - 1; j > 0; j--) vertices.push(row[j].x, row[j].y, -row[j].z);
    for (const { x, y, z } of row) vertices.push(x, y, z);
  }
  const lower: number[] = [], upper: number[] = [];
  const crossings = new Map<number, number>();
  const height = (i: number) => vertices[3 * i + 1];
  function waterline(a: number, b: number) {
    const edge = Math.min(a, b) * stride * ns + Math.max(a, b);
    const previous = crossings.get(edge);
    if (previous !== undefined) return previous;
    const t = height(a) / (height(a) - height(b));
    const at = (axis: number) => vertices[3 * a + axis] * (1 - t) + vertices[3 * b + axis] * t;
    const index = vertices.length / 3;
    vertices.push(at(0), 0, at(2));
    crossings.set(edge, index);
    return index;
  }

  function panel(face: [number, number, number]) {
    if (face.every(i => height(i) <= 0)) { lower.push(...face); return; }
    if (face.every(i => height(i) >= 0)) { upper.push(...face); return; }
    for (const sign of [-1, 1]) {
      const polygon: number[] = [], out = sign < 0 ? lower : upper;
      for (let k = 0; k < 3; k++) {
        const a = face[k], b = face[(k + 1) % 3];
        if (sign * height(a) >= 0) polygon.push(a);
        if (height(a) * height(b) < 0) polygon.push(waterline(a, b));
      }
      for (let k = 2; k < polygon.length; k++) out.push(polygon[0], polygon[k - 1], polygon[k]);
    }
  }

  for (let i = 0; i < ns - 1; i++) {
    for (let j = 0; j < stride - 1; j++) {
      const a = i * stride + j, c = a + stride;
      panel([a, c, a + 1]);
      panel([a + 1, c, c + 1]);
    }
  }
  // Fermeture de l'étrave et du tableau, ouvert au-dessus du rouleau de poupe.
  for (const first of [0, (ns - 1) * stride]) {
    const aft = first === 0;
    for (let j = 0; j < nz - 1; j++) {
      const a = first + j, b = first + stride - 1 - j;
      if (aft && height(a) > 1) continue;
      panel(aft ? [b, a, a + 1] : [a, b, a + 1]);
      if (j < nz - 2) panel(aft ? [b - 1, b, a + 1] : [b, b - 1, a + 1]);
    }
  }

  function plating(faces: number[]) {
    const position: number[] = [], uv: number[] = [];
    const indices = new Map<number, number>();
    const geometry = new BufferGeometry();
    geometry.setIndex(faces.map(i => {
      const previous = indices.get(i);
      if (previous !== undefined) return previous;
      const index = position.length / 3;
      indices.set(i, index);
      const x = vertices[3 * i], y = height(i);
      position.push(x, y, vertices[3 * i + 2]);
      uv.push(x / 2.6, y / 0.8);
      return index;
    }));
    geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    geometry.computeVertexNormals();
    return geometry;
  }
  return { submerged: plating(lower), topsides: plating(upper) };
}
