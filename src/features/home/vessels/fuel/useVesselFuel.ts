import type { SupabaseClient } from '@supabase/supabase-js';
import type { SeaOperationFleetFuelLevel } from '../../../seaOperations/seaOperationFleetFuelQuery';
import { formatFuelVolume, fuelVolumeUnit } from '../../../seaOperations/seaOperationFuelVolume';
import { tankLevel, useSeaOperationFleetFuel } from '../../../seaOperations/useSeaOperationFleetFuel';
import { homeReadContext } from '../../homeReadCache';
import type { ManagerHomeViewer } from '../../managerHomeData';
import type { HomeVessel } from '../crew/roster';
import { allowed } from '../vesselActivity';
import type { VesselTankStatus } from './vesselTanks';

export interface VesselFuel {
  tanks?: VesselTankStatus[];
  tankSaved?: (tank: VesselTankStatus) => void;
  tankError?: boolean;
  refreshTanks?: () => void;
  level?: SeaOperationFleetFuelLevel;
  error?: boolean;
  refresh: () => void;
}

const percent = new Intl.NumberFormat('fr-FR', { style: 'percent', maximumFractionDigits: 1 });

// Keep the signed register intact. A sum is only meaningful for a complete set
// of main tanks. Day, sludge and other capacities never enter this total.
export function vesselStock({ tanks, level }: VesselFuel) {
  const main = tanks?.filter(tank => tank.key.startsWith('main-')) ?? [];
  const individual = main.some(tank => tank.individualLevel);
  if ((individual || level?.fuelLiters == null) && main.length && main.every(tank => tank.coversMain && tank.liters !== null)) {
    const fuelLiters = main.reduce((sum, tank) => sum + tank.liters!, 0);
    const capacityLiters = main.every(tank => tank.capacityLiters !== null)
      ? main.reduce((sum, tank) => sum + tank.capacityLiters!, 0) : level?.capacityLiters ?? null;
    return { fuelLiters, capacityLiters, derived: true, partial: false };
  }
  return { fuelLiters: level?.fuelLiters ?? null, capacityLiters: level?.capacityLiters ?? null, derived: false, partial: individual };
}

export function fuelSummary(fuel: VesselFuel) {
  const { fuelLiters, capacityLiters, partial, derived } = vesselStock(fuel);
  if (!derived && !fuel.level && (fuel.error || fuel.tankError)) return 'Indisponible';
  if (!fuel.level && !fuel.tanks) return 'Chargement…';
  if (partial) return 'Relevé partiel';
  if (fuelLiters === null) return 'Non renseigné';
  const { fill } = tankLevel(fuelLiters, capacityLiters);
  const volume = formatFuelVolume(fuelLiters, fuelVolumeUnit(capacityLiters));
  return fill === null ? volume : volume + ' · ' + percent.format(fill);
}

export function useVesselFuel(client: SupabaseClient, viewer: ManagerHomeViewer, day: string, fleet?: readonly HomeVessel[]) {
  const access = fleet?.length && viewer.roles.length && allowed(viewer, 'seaOperations')
    ? homeReadContext('fleet-fuel', viewer.roles, viewer.personId, viewer.moduleKeys, day) : null;
  const { rows, error, reload } = useSeaOperationFleetFuel(client, access);
  const writer = viewer.roles.some(role => ['admin', 'armement', 'direction', 'capitaine'].includes(role));

  function forVessel(vessel: HomeVessel): VesselFuel | undefined {
    if (!access || !fleet?.some(row => row.id === vessel.id)) return;
    const level = rows?.find(row => row.vesselId === vessel.id);
    if (rows && !level) return;
    return { level: level?.canSetBaseline && !writer ? { ...level, canSetBaseline: false } : level, error, refresh: reload };
  }
  return { forVessel };
}
