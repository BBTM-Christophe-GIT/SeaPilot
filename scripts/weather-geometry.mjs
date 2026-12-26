import { strict as assert } from 'node:assert';

// Each ring starts with the absolute vertex, then signed offsets, including closure.
export function weatherLayer(rows, scale, codeFor) {
  const polygons = [];
  for (const { properties, geometry } of rows) {
    const code = codeFor(properties);
    assert.ok(['Polygon', 'MultiPolygon'].includes(geometry.type));
    for (const polygon of geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates) {
      const bounds = [Infinity, Infinity, -Infinity, -Infinity];
      const rings = polygon.map(ring => {
        assert.ok(ring.length >= 4);
        assert.deepEqual(ring[0], ring.at(-1));
        const deltas = [];
        let x = 0, y = 0;
        for (const [longitude, latitude] of ring) {
          assert.ok(Math.abs(longitude) <= 180 && Math.abs(latitude) <= 90);
          const nextX = Math.round(longitude * scale), nextY = Math.round(latitude * scale);
          deltas.push(nextX - x, nextY - y);
          x = nextX;
          y = nextY;
          bounds[0] = Math.min(bounds[0], x);
          bounds[1] = Math.min(bounds[1], y);
          bounds[2] = Math.max(bounds[2], x);
          bounds[3] = Math.max(bounds[3], y);
        }
        return deltas;
      });
      polygons.push({ code, bounds, rings });
    }
  }
  return { scale, polygons };
}
