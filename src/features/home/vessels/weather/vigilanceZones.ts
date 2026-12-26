import geometry from './vigilanceGeometry.json';
import { weatherZoneCodes } from './weatherGeometry';

// Generated from data.gouv.fr, IGN ADMIN EXPRESS (ODbL) and Météo-France
// (Licence Ouverte 2.0). See geometry.sources and scripts/prepare-vigilance-geometry.mjs.
const names: Readonly<Record<string, string>> = geometry.names;

export function departmentName(code: string): string | undefined {
  return Object.hasOwn(names, code) ? names[code] : undefined;
}

export function vigilanceZones({ latitude, longitude }: { latitude: number; longitude: number }) {
  const coast = weatherZoneCodes(geometry.coastal, latitude, longitude).next().value;
  // A simplified coastal boundary can intersect land. Respect the land
  // department there, and never infer a department from the nearest coast.
  const department = weatherZoneCodes(geometry.land, latitude, longitude).next().value ?? coast;
  if (!department) return;
  return { department, name: names[department], coastal: coast === department };
}
