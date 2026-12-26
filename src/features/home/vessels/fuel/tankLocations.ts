import { fleetCatalogName, normalizeFleetName } from '../../../fleet/fleetDisplay';
import type { ShipTankLevel } from '../../../workPermits/models/shipTankLevels';
import { vesselTankCatalog, type TankEntry } from '../../../workPermits/models/vesselTankCatalog';
import { tankFluid } from './tankFluid';
import type { VesselTankStatus } from './vesselTanks';

type Tank = Pick<VesselTankStatus, 'key' | 'name' | 'capacityLiters' | 'sectionName'>;

const sides: Record<string, [port: string, starboard: string]> = {
  LANDEMER: ['Fuel Oil Prt', 'Fuel Oil Stb'],
  'LE ROZEL': ['MDO-P', 'MDO-S'],
  'HIRONDELLE DE LA MANCHE': ['GO bâbord', 'GO tribord'],
  KROKDUR: ['GO bâbord', 'GO tribord'],
};

function plateCode(vessel: string, tank: Tank, entries: TankEntry[]) {
  const name = normalizeFleetName(tank.name);
  const main = /^main-([1-9]\d*)$/.exec(tank.key);
  if (vessel === 'GOURY' && (main || tank.key === 'day')) {
    const number = main ? Number(main[1]) : 0;
    const plate = entries.find(entry => entry.fuelNumber === number);
    // Several opposing tanks have identical capacities. Never override a
    // conflicting physical code with the ordinal of a reordered fleet record.
    const code = /(?:^| )(\d{2}) ?([PS])$/.exec(name);
    if (code && plate?.code !== code[1] + '-' + code[2]) return;
    return plate?.code;
  }
  if (tank.key.startsWith('capacity-')) {
    // Custom sections carry no ordinal. Require an unambiguous plate or use
    // on this ship, with a matching capacity checked below.
    if (vessel === 'SUROIT') {
      // The historical plan leaves the use of compartment 2 open.
      if (name === 'SLUDGES TANK 2' && normalizeFleetName(tank.sectionName ?? '') === 'SLUDGES EAU HUILEUSE'
        && tank.capacityLiters === 27740) return '2';
      const code = /(?:^| )TANK (\d+)$/.exec(name)?.[1];
      if (code === '6' || code === '10') return code;
    }
    const matches = entries.filter(entry => {
      if (entry.fuelNumber !== undefined || !entry.part || !entry.litres) return false;
      const code = normalizeFleetName(entry.code);
      const plate = code.replace(/^(\d+) ([PSC])$/, '$1$2');
      const use = normalizeFleetName(entry.use);
      // ED5 and ED6 hold the same amount. A conflicting side makes a
      // renamed tank unsafe to edit from the corresponding 3D plate.
      if (entry.fluid === 'water') {
        if (use.includes('TRIBORD') && name.includes('BABORD') || use.includes('BABORD') && name.includes('TRIBORD')) return false;
        if (entry.plate && name === normalizeFleetName(entry.plate)) return true;
      }
      return name === use || /[A-Z]/.test(code)
        && (name === code || name.endsWith(' ' + code) || name === plate || name.endsWith(' ' + plate));
    });
    if (matches.length === 1) return matches[0].code;
    return;
  }
  if (!main) return;
  if (vessel === 'SUROIT') return /(?:^| )TANK ([34])$/.exec(name)?.[1];
  if (vessel === 'ILE DE FRANCE') return /^(GO[1-4])(?: |$)/.exec(name)?.[1];
  if (vessel === 'HOLENN EUSA' && tank.key === 'main-1') return 'C5–6';
  const pair = sides[vessel];
  if (pair && name === 'CUVE BABORD') return pair[0];
  if (pair && name === 'CUVE TRIBORD') return pair[1];
}

/** Match only configured tanks with a documented plate on this vessel. */
export function tankPart(vesselName: string, tank: Tank): { deck: string; part: string } | undefined {
  const catalog = vesselTankCatalog(vesselName);
  if (!catalog) return;
  const code = plateCode(fleetCatalogName(vesselName), tank, catalog.entries);
  const entry = catalog.entries.find(candidate => candidate.code === code);
  if (!entry?.part) return;
  if (entry.litres !== null && entry.litres !== tank.capacityLiters
    && !(entry.approximateVolume && tank.capacityLiters === null)) return;
  return { deck: entry.deck, part: entry.part };
}

/** Unlinked or ambiguous plates retain their identities but show no invented measurement. */
export function buildTankLevels(vesselName: string, tanks: readonly (Tank & { liters: number | null })[]): ShipTankLevel[] {
  const rows = new Map<string, typeof tanks[number] | undefined>();
  for (const tank of tanks) {
    const target = tankPart(vesselName, tank);
    if (target) rows.set(target.part, rows.has(target.part) ? undefined : tank);
  }
  const levels: ShipTankLevel[] = [];
  for (const entry of vesselTankCatalog(vesselName)?.entries ?? []) {
    if (!entry.part) continue;
    const row = rows.get(entry.part);
    const capacity = row?.capacityLiters ?? null;
    const value = row?.liters ?? null;
    const liters = value !== null && Number.isFinite(value) && value >= 0
      && (capacity === null || Number.isFinite(capacity) && capacity > 0 && value <= capacity) ? value : null;
    const fraction = liters !== null && capacity !== null ? liters / capacity : null;
    const fluid = entry.fluid === 'fuel' ? 'diesel' : entry.fluid === 'water' ? 'water'
      : entry.fluid === 'other' && row ? tankFluid(row) : 'other';
    levels.push({
      part: entry.part, code: entry.plate ?? entry.code, deck: entry.deck,
      fluid, liters, fraction,
    });
  }
  return levels;
}
