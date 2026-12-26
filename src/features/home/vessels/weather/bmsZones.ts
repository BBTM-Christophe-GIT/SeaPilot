import { BMS_ZONES, type BmsZone } from './bmsCatalog';
import geometry from './bmsGeometry.json';
import { weatherZoneCodes } from './weatherGeometry';

// Météo-France's offshore forecast extends to the coast. A vessel can receive
// both warnings and, on a shared boundary, the adjacent areas' warnings.
export function bmsZones(latitude: number, longitude: number): BmsZone[] {
  const codes = new Set(weatherZoneCodes(geometry, latitude, longitude));
  return BMS_ZONES.filter(zone => codes.has(zone.id));
}
