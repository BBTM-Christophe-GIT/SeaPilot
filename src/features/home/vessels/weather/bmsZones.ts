import { BMS_ZONES, type BmsZone } from './bmsCatalog';
import geometry from './bmsGeometry.json';
import { weatherZoneCodes } from './weatherGeometry';

// Météo-France's offshore forecast extends to the coast. A vessel can receive
// both warnings and, on a shared boundary, the adjacent areas' warnings.
export function bmsZones(latitude: number, longitude: number): BmsZone[] {
  const codes = new Set(weatherZoneCodes(geometry, latitude, longitude));
  return BMS_ZONES.filter(zone => codes.has(zone.id));
}

// Port reference points can lie on a quay or inland of the generalized marine
// outline. Measure to the nearest segment, never to the centre of a sector.
// In this small neighbourhood use local east/north distances in nautical miles.
function distanceToSector(id: string, latitude: number, longitude: number) {
  const { scale } = geometry;
  const north = 60 / scale;
  const east = north * Math.cos(latitude * Math.PI / 180);
  let distance = Infinity;
  for (const polygon of geometry.polygons) {
    if (polygon.code !== id) continue;
    for (const ring of polygon.rings) {
      let x = (ring[0] - longitude * scale) * east, y = (ring[1] - latitude * scale) * north;
      for (let i = 2; i < ring.length; i += 2) {
        const dx = ring[i] * east, dy = ring[i + 1] * north;
        const length2 = dx * dx + dy * dy;
        if (!length2) continue;
        const t = Math.max(0, Math.min(1, -(x * dx + y * dy) / length2));
        distance = Math.min(distance, Math.hypot(x + t * dx, y + t * dy));
        x += dx;
        y += dy;
      }
    }
  }
  return distance;
}

export type VesselZone = BmsZone & { nearby?: boolean };

export function portBmsZones(latitude: number, longitude: number): VesselZone[] {
  const exact = bmsZones(latitude, longitude);
  return ['BMSCOTE-', 'BMSLARGE-'].flatMap(prefix => {
    const matches = exact.filter(zone => zone.id.startsWith(prefix));
    if (matches.length) return matches;
    let best = 5;
    let neighbour: BmsZone | undefined;
    for (const zone of BMS_ZONES) {
      if (!zone.id.startsWith(prefix)) continue;
      const distance = distanceToSector(zone.id, latitude, longitude);
      if (distance <= best) { best = distance; neighbour = zone; }
    }
    return neighbour ? [{ ...neighbour, nearby: true }] : [];
  });
}
