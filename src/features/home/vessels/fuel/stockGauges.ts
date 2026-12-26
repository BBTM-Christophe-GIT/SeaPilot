import { normalizeFleetName } from '../../../fleet/fleetDisplay';
import { tankFluid } from './tankFluid';
import { vesselStock, type VesselFuel } from './useVesselFuel';
import type { VesselTankStatus } from './vesselTanks';

export interface StockGauge {
  state: 'ready' | 'partial' | 'unknown' | 'unconfigured' | 'error' | 'loading';
  liters: number | null;
  capacityLiters: number | null;
  fill: number | null;
}

function missing(state: Exclude<StockGauge['state'], 'ready'>, capacityLiters: number | null = null): StockGauge {
  return { state, capacityLiters, liters: null, fill: null };
}

function measured(liters: number, capacityLiters: number | null): StockGauge {
  const fill = capacityLiters !== null && capacityLiters > 0 ? Math.min(liters / capacityLiters, 1) : null;
  return { state: 'ready', liters, capacityLiters, fill };
}

function totalCapacity(tanks: VesselTankStatus[]) {
  return tanks.length && tanks.every(tank => tank.capacityLiters !== null && tank.capacityLiters > 0)
    ? tanks.reduce((sum, tank) => sum + tank.capacityLiters!, 0) : null;
}

function dieselGauge(fuel: VesselFuel) {
  const stock = vesselStock(fuel);
  const main = fuel.tanks?.filter(tank => tank.key.startsWith('main-')) ?? [];
  const capacity = stock.capacityLiters ?? (main.every(tank => tank.coversMain) ? totalCapacity(main) : null);
  // A partial individual sounding supersedes the older register for display.
  if (stock.partial) return missing('partial', capacity);
  if (stock.fuelLiters !== null) return measured(stock.fuelLiters, capacity);
  if (main.some(tank => tank.liters !== null)) return missing('partial', capacity);
  if (!fuel.level && (fuel.error || fuel.tankError)) return missing('error', capacity);
  if (!fuel.level && !fuel.tanks) return missing('loading');
  return missing(!main.length && !fuel.level ? 'unconfigured' : 'unknown', capacity);
}

function freshWater(tank: VesselTankStatus) {
  if (!tank.key.startsWith('capacity-') || tankFluid(tank) !== 'water') return false;
  // Other water circuits, e.g. sea water, may also have blue plates.
  const label = normalizeFleetName((tank.sectionName ?? '') + ' ' + tank.name);
  return /\b(?:EAUX? (?:DOUCES?|POTABLES?)|FRESH ?WATER|FW|ED)\b/.test(label);
}

function waterGauge({ tanks, tankError }: VesselFuel) {
  if (!tanks) return missing(tankError ? 'error' : 'loading');
  const water = tanks.filter(freshWater);
  if (!water.length) return missing('unconfigured');
  const capacity = totalCapacity(water);
  if (water.some(tank => tank.liters === null)) {
    return missing(water.some(tank => tank.liters !== null) ? 'partial' : 'unknown', capacity);
  }
  return measured(water.reduce((sum, tank) => sum + tank.liters!, 0), capacity);
}

/** Both gauges use the register and visible tank rows already scoped to this vessel. */
export function stockGauges(fuel: VesselFuel) {
  return { diesel: dieselGauge(fuel), water: waterGauge(fuel) };
}
