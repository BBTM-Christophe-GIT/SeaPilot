// Compact polygons from scripts/weather-geometry.mjs
type WeatherLayer = {
  scale: number;
  polygons: { code: string; bounds: number[]; rings: number[][] }[];
};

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

// A source vertex such as -4.0482 may scale to -4048200.0000000005.
// Restore the exact integer only for a point on the source grid.
function scaled(value: number, scale: number) {
  const raw = value * scale;
  const integer = Math.round(raw);
  return integer / scale === value ? integer : raw;
}

export function* weatherZoneCodes(layer: WeatherLayer, latitude: number, longitude: number): Generator<string, undefined> {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
  const x = scaled(longitude, layer.scale), y = scaled(latitude, layer.scale);
  for (const { code, bounds: [west, south, east, north], rings } of layer.polygons) {
    if (x < west || x > east || y < south || y > north) continue;
    if (contains(rings, x, y)) yield code;
  }
}
