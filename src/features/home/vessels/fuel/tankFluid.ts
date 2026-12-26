import { normalizeFleetName } from '../../../fleet/fleetDisplay';
import type { VesselTankStatus } from './vesselTanks';

/** Main and day tanks belong to the fuel register. Other fluids are named in Navires. */
export function tankFluid(tank: Pick<VesselTankStatus, 'key' | 'sectionName' | 'name'>) {
  if (tank.key.startsWith('main-') || tank.key === 'day') return 'diesel';
  const label = normalizeFleetName((tank.sectionName ?? '') + ' ' + tank.name);
  if (/\b(?:SLUDGES?|SEWAGE|HUILE\w*|USEES?|WASTE\w*|GRISES?|NOIRES?|OILY|BALLAST)\b/.test(label)) return 'other';
  if (/\b(?:EAU|EAUX|WATER|FRESHWATER|FW|ED)\b/.test(label)) return 'water';
  if (/\b(?:GAS ?OIL|GAZOLE|DIESEL|GO|MDO|FUEL|CARBURANT)\b/.test(label)) return 'diesel';
  return 'other';
}
