import { fleetCatalogName, normalizeFleetName } from '../../../fleet/fleetDisplay';
import { vesselTankCatalog, type TankEntry } from '../../../workPermits/models/vesselTankCatalog';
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
  if (vessel === 'SUROIT' && tank.key.startsWith('capacity-')) {
    // The historical plan has the compartment but leaves its usage open.
    if (name === 'SLUDGES TANK 2' && normalizeFleetName(tank.sectionName ?? '') === 'SLUDGES EAU HUILEUSE'
      && tank.capacityLiters === 27740) return '2';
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
