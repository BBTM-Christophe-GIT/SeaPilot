import type { SupabaseClient } from '@supabase/supabase-js';
import type { SeaOperationFleetFuelLevel } from '../../../seaOperations/seaOperationFleetFuelQuery';
import { formatFuelVolume, fuelVolumeUnit } from '../../../seaOperations/seaOperationFuelVolume';
import { tankLevel, useSeaOperationFleetFuel } from '../../../seaOperations/useSeaOperationFleetFuel';
import { homeReadContext } from '../../homeReadCache';
import type { ManagerHomeViewer } from '../../managerHomeData';
import type { HomeVessel } from '../crew/roster';
import { allowed } from '../vesselActivity';

export interface VesselFuel {
  level?: SeaOperationFleetFuelLevel;
  error?: boolean;
  refresh: () => void;
}

const percent = new Intl.NumberFormat('fr-FR', { style: 'percent', maximumFractionDigits: 1 });

export function fuelSummary({ level, error }: VesselFuel) {
  if (error) return 'Indisponible';
  if (!level) return 'Chargement…';
  const { fuelLiters, capacityLiters } = level;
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
