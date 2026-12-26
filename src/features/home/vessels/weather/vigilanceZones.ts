import geometry from './vigilanceGeometry.json';

// Generated from data.gouv.fr, IGN ADMIN EXPRESS (ODbL) and Météo-France
// (Licence Ouverte 2.0). See geometry.sources and scripts/prepare-vigilance-geometry.mjs.
const names: Readonly<Record<string, string>> = geometry.names;

export function departmentName(code: string): string | undefined {
  return Object.hasOwn(names, code) ? names[code] : undefined;
}

// The first pair is an absolute vertex, then signed offsets including closure.
// Count horizontal ray crossings across all rings so that holes stay outside.
function contains(rings: number[][], x: number, y: number) {
  let inside = false;
  for (const ring of rings) {
    let ax = ring[0], ay = ring[1];
    for (let i = 2; i < ring.length; i += 2) {
      const dx = ring[i], dy = ring[i + 1];
      const bx = ax + dx, by = ay + dy;
      if (x >= Math.min(ax, bx) && x <= Math.max(ax, bx) && y >= Math.min(ay, by) && y <= Math.max(ay, by)
        && (x - ax) * dy === (y - ay) * dx) return true;
      if ((ay > y) !== (by > y) && x < ax + (y - ay) * dx / dy) inside = !inside;
      ax = bx;
      ay = by;
    }
  }
  return inside;
}

function locate(layer: typeof geometry.land, longitude: number, latitude: number) {
  const x = longitude * layer.scale, y = latitude * layer.scale;
  for (const { code, bounds: [west, south, east, north], rings } of layer.polygons) {
    if (x < west || x > east || y < south || y > north) continue;
    if (contains(rings, x, y)) return code;
  }
}

export function vigilanceZones({ latitude, longitude }: { latitude: number; longitude: number }) {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
  const coast = locate(geometry.coastal, longitude, latitude);
  // A simplified coastal boundary can intersect land. Respect the land
  // department there, and never infer a department from the nearest coast.
  const department = locate(geometry.land, longitude, latitude) ?? coast;
  if (!department) return;
  return { department, name: names[department], coastal: coast === department };
}
