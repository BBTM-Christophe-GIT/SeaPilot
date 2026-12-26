import * as THREE from 'three';
import { hullGrey, hullRed } from './hullPaint';

export type Point = [x: number, y: number, z: number];
export type PlanPoint = [x: number, z: number];
export type Station = [x: number, halfBeam: number, keel: number, deck: number];
type Deck = 'hull' | 'below' | 'main' | 'bridge' | 'top';

export const paint = {
  ivory: 0xd3cfc5, white: 0xe7edf1, steel: 0x788791, silver: 0xa2b1b8, dark: 0x263646,
  rubber: 0x1e232b, glass: 0x275674, red: 0xd83930, gold: 0xdbab5b, yellow: 0xf5b71f,
  engine: 0x418c8b, floor: 0x687d8b, base: hullRed, topside: hullGrey, room: 0x83939a,
};
export const sides = [-1, 1];
export const sideName = (side: number) => side < 0 ? 'bâbord' : 'tribord';

export function mirror(edge: PlanPoint[]): PlanPoint[] {
  return [...edge, ...edge.slice().reverse().map(([x, z]): PlanPoint => [x, -z])];
}

// Local construction context. A deck and a named part follow each mesh, including
// the small fittings, so the QHSE picker can recover them in the exploded views.
export function shipBuilder() {
  const ship = new THREE.Group();
  const materials = new Map<number, THREE.MeshStandardMaterial>();
  let part: { deck: Deck; name: string; cat: string };

  function select(deck: Deck, name: string, cat = 'Structure') {
    part = { deck, name, cat };
  }

  function add(shape: THREE.BufferGeometry, color: number, position: Point) {
    if (!materials.has(color)) {
      const glazed = color === paint.glass;
      const plating = color === hullGrey || color === hullRed;
      // Keep sunlit horizontal surfaces legible under the shared three-light rig.
      const albedo = new THREE.Color(color).convertSRGBToLinear();
      const peak = Math.max(albedo.r, albedo.g, albedo.b);
      if (peak > 0.41) albedo.multiplyScalar(0.41 / peak);
      materials.set(color, new THREE.MeshStandardMaterial({
        color: albedo, side: THREE.DoubleSide, roughness: plating ? 0.55 : glazed ? 0.18 : 0.76,
        metalness: plating ? 0.25 : color === paint.steel ? 0.35 : 0.06,
      }));
    }
    const mesh = new THREE.Mesh(shape, materials.get(color)!);
    mesh.position.set(...position);
    mesh.userData.part = part;
    mesh.name = part.name;
    ship.add(mesh);
    return mesh;
  }

  // Positions for boxes and cylinders refer to the centre of the base.
  function box(color: number, [x, y, z]: Point, [length, height, width]: Point, yaw = 0) {
    const mesh = add(new THREE.BoxGeometry(length, height, width), color, [x, y + height / 2, z]);
    mesh.rotation.y = yaw;
    return mesh;
  }

  function cylinder(color: number, [x, y, z]: Point, radius: number, height: number, topRadius = radius) {
    return add(new THREE.CylinderGeometry(topRadius, radius, height, 20), color, [x, y + height / 2, z]);
  }

  function bar(color: number, a: Point, b: Point, radius: number, depth?: number) {
    const delta = new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
    const centre = new THREE.Vector3(...a).addScaledVector(delta, 0.5);
    const shape = depth === undefined
      ? new THREE.CylinderGeometry(radius, radius, delta.length(), 10)
      : new THREE.BoxGeometry(radius * 2, delta.length(), depth);
    const mesh = add(shape, color, [centre.x, centre.y, centre.z]);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
    return mesh;
  }

  function ring(color: number, position: Point, radius: number, tube: number, yaw = 0) {
    const mesh = add(new THREE.TorusGeometry(radius, tube, 10, 32), color, position);
    mesh.rotation.y = yaw;
    return mesh;
  }

  function plate(color: number, outline: PlanPoint[], base: number, thickness: number) {
    const profile = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
    const shape = new THREE.ExtrudeGeometry(profile, { depth: thickness, bevelEnabled: false });
    shape.rotateX(-Math.PI / 2);
    return add(shape, color, [0, base, 0]);
  }

  function wall(color: number, a: PlanPoint, b: PlanPoint, base: number, height: number, thickness = 0.08) {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    return box(color, [(a[0] + b[0]) / 2, base, (a[1] + b[1]) / 2],
      [Math.hypot(dx, dz) + 0.012, height, thickness], -Math.atan2(dz, dx));
  }

  // Curved strips follow the changing keel, waterline, beam and sheer.
  function strip(color: number, a: Point[], b: Point[]) {
    const shape = new THREE.BufferGeometry();
    const vertices: number[] = [];
    const indices: number[] = [];
    a.forEach((point, i) => {
      vertices.push(...point, ...b[i]);
      const k = i * 2;
      if (i > 0) indices.push(k - 2, k, k - 1, k - 1, k, k + 1);
    });
    shape.setIndex(indices);
    shape.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    shape.computeVertexNormals();
    add(shape, color, [0, 0, 0]);
  }

  // Clip each original triangle at a constant height, including the end plates.
  // The keel and chines can rise above the waterline near the stem or transom.
  // Keep the hard chines and batch each half-shell into just two draw calls.
  function hullPlating(waterline: number, rows: Point[][], railTop?: Point[]) {
    const panels = rows.slice(1).map((row, i) => [rows[i], row]);
    for (const i of [0, rows[0].length - 1]) {
      const edge = rows.map(row => row[i]);
      if (railTop) edge.push(railTop[i]);
      panels.push([edge, edge.map(([x, y]): Point => [x, y, 0])]);
    }
    for (const color of [hullRed, hullGrey]) {
      const positions: number[] = [];
      const indices: number[] = [];
      for (const [a, b] of panels) {
        const shared = new Map<string, number>();
        function vertex(point: Point) {
          const key = point.join('/');
          const known = shared.get(key);
          if (known !== undefined) return known;
          const index = positions.length / 3;
          positions.push(...point);
          shared.set(key, index);
          return index;
        }
        function triangle(...points: Point[]) {
          const face: number[] = [];
          for (let i = 0; i < 3; i++) {
            const p = points[i], q = points[(i + 1) % 3];
            if (color === hullRed ? p[1] <= waterline : p[1] >= waterline) face.push(vertex(p));
            if ((p[1] - waterline) * (q[1] - waterline) < 0) {
              const t = (waterline - p[1]) / (q[1] - p[1]);
              face.push(vertex([p[0] + t * (q[0] - p[0]), waterline, p[2] + t * (q[2] - p[2])]));
            }
          }
          for (let i = 2; i < face.length; i++) indices.push(face[0], face[i - 1], face[i]);
        }
        for (let i = 1; i < a.length; i++) {
          triangle(a[i - 1], a[i], b[i - 1]);
          triangle(b[i - 1], a[i], b[i]);
        }
      }
      if (!indices.length) continue;
      const geometry = new THREE.BufferGeometry();
      geometry.setIndex(indices);
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.computeVertexNormals();
      add(geometry, color, [0, 0, 0]);
    }
  }

  function hull(stations: Station[], waterline: number, deckColor: number) {
    for (const side of sides) {
      const line = (height: number, breadth: number): Point[] =>
        stations.map(([x, beam, keel, y]) => [x, keel + (y - keel) * height, side * beam * breadth]);
      const bottom = line(0, 0), chine = line(0.10, 0.835), top = line(1, 1);
      const boot: Point[] = stations.map(([x, beam, keel, y]) =>
        [x, Math.max(waterline, keel + (y - keel) * 0.25), side * beam * 0.944]);
      const rubRail = line(0.9, 0.995);
      select('hull', 'Coque');
      hullPlating(waterline, [bottom, chine, boot, rubRail], top);
      select('hull', 'Défense longitudinale ' + sideName(side));
      strip(paint.rubber, rubRail, top);
      select('main', 'Pont principal');
      strip(deckColor, top, line(1, 0));
    }
  }

  // A glazed upper section may rake forward, independently of the sill.
  function windows(a: PlanPoint, b: PlanPoint, y: number, height: number, panes: number, rake = 0) {
    const point = (fraction: number, h: number): Point =>
      [a[0] + (b[0] - a[0]) * fraction + h * rake, y + h * height, a[1] + (b[1] - a[1]) * fraction];
    strip(paint.glass, [point(0, 0), point(1, 0)], [point(0, 1), point(1, 1)]);
    for (const i of [0, 1]) bar(paint.ivory, point(0, i), point(1, i), 0.065);
    for (let i = 0; i <= panes; i++) {
      const t = i / panes;
      bar(paint.ivory, point(t, 0), point(t, 1), 0.069);
    }
  }

  function bollards([x, y, z]: Point, gap: number, height = 0.56) {
    box(paint.dark, [x, y, z], [gap + 0.36, 0.065, 0.39]);
    for (const side of sides) {
      const centre = x + gap * side / 2;
      cylinder(paint.dark, [centre, y + 0.05, z], 0.118, height);
      cylinder(paint.steel, [centre, y + height + 0.05, z], 0.155, 0.052);
    }
  }

  function hatch([x, y, z]: Point, length: number, width: number) {
    box(paint.dark, [x, y, z], [length, 0.045, width]);
    box(paint.silver, [x, y + 0.042, z], [length - 0.055, 0.032, width - 0.055]);
    bar(paint.dark, [x - 0.085, y + 0.079, z], [x + 0.085, y + 0.079, z], 0.018);
  }

  function stairs([x, y, z]: Point, run: number, rise: number, width: number, count: number) {
    for (let i = 1; i <= count; i++) {
      box(paint.silver, [x + run * (i - 0.5) / count, y + i * rise / count - 0.06, z],
        [Math.abs(run / count), 0.055, width]);
    }
    for (const side of sides) {
      const edge = z + width * side / 2;
      for (const h of [0, 0.78]) bar(paint.dark, [x, y + h, edge], [x + run, y + rise + h, edge], 0.028);
      for (const t of [0, 1]) bar(paint.dark, [x + t * run, y + t * rise, edge], [x + t * run, y + t * rise + 0.78, edge], 0.025);
    }
  }

  function engine([x, y, z]: Point, length: number) {
    box(paint.dark, [x, y, z], [length, 0.14, 1.01]);
    box(paint.engine, [x, y + 0.14, z], [length * 0.8, 0.68, 0.79]);
    for (const side of sides) {
      for (let i = -2; i <= 2; i++) {
        box(paint.silver, [x + length * i * 0.15, y + 0.78, z + 0.26 * side],
          [length * 0.128, 0.15, 0.32]);
      }
      bar(paint.steel, [x - length * 0.43, y + 0.7, z + side * 0.48],
        [x + length * 0.41, y + 0.7, z + side * 0.48], 0.071);
    }
    bar(paint.dark, [x - length * 0.45, y + 0.47, z], [x - length * 0.63, y + 0.47, z], 0.29);
    bar(paint.steel, [x - length * 0.38, y + 0.96, z], [x + length * 0.38, y + 0.96, z], 0.088);
  }

  function lettering(text: string, position: Point, width: number, height: number, yaw: number) {
    if (typeof CanvasRenderingContext2D === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.width = 768;
    canvas.height = 96;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.fillStyle = '#ffffff';
    context.textAlign = 'center';
    context.font = 'bold 83px Arial';
    context.fillText(text, 384, 79, 755);
    const mesh = add(new THREE.PlaneGeometry(width, height), paint.white, position);
    mesh.material = mesh.material.clone();
    mesh.material.map = new THREE.CanvasTexture(canvas);
    mesh.material.alphaTest = 0.33;
    mesh.rotation.y = yaw;
  }

  return { ship, select, box, cylinder, bar, ring, plate, wall, strip, hullPlating, hull, windows, bollards, hatch, stairs, engine, lettering };
}
