import type { FleetFuelTank } from './seaOperationFleetFuelQuery';
import { publishedFullTankHeight } from './seaOperationTankStabilitySources';

export type FuelVolumeUnit = 'L' | 'm³';
export type FuelTankDisplayUnit = 'auto' | FuelVolumeUnit | 'm';

const volume = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 3 });
const smallVolume = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 6 });

export function fuelVolumeUnit(capacityLiters?: number | null): FuelVolumeUnit {
  return (capacityLiters ?? 0) >= 3000 ? 'm³' : 'L';
}

export function fuelTankVolumeUnit(unit: FuelTankDisplayUnit, capacityLiters: number | null): FuelVolumeUnit {
  return unit === 'L' || unit === 'm³' ? unit : fuelVolumeUnit(capacityLiters);
}

export function fuelTankSoundingHeight(points: readonly [number, number][] | undefined, liters: number | null): number | null {
  if (!points || liters === null) return null;
  const upper = points.findIndex(([, pointLiters]) => pointLiters >= liters);
  if (upper < 0) return null;

  const [upperHeight, upperLiters] = points[upper];
  if (liters === upperLiters) return points[upper + 1]?.[1] === liters ? null : upperHeight / 1000;
  if (upper === 0) return null;

  const [lowerHeight, lowerLiters] = points[upper - 1];
  const fraction = (liters - lowerLiters) / (upperLiters - lowerLiters);
  return (lowerHeight + (upperHeight - lowerHeight) * fraction) / 1000;
}

export function formatFuelTankHeight(meters: number): string {
  return `${volume.format(meters)} m`;
}

export function formatFuelTankHeightLimit(vesselId: number, tank: FleetFuelTank, points = tank.soundingPoints): string {
  const fullHeight = publishedFullTankHeight(vesselId, tank);
  if (fullHeight !== undefined) return `Hauteur max. ${formatFuelTankHeight(fullHeight)}`;
  const maximum = points?.at(-1);
  if (!maximum) return 'Hauteur max. indisponible';
  const [height, liters] = maximum;
  const label = liters === tank.capacityLiters ? 'Hauteur max.' : 'Max. du barème';
  return `${label} ${formatFuelTankHeight(height / 1000)}`;
}

export function fuelVolumeAmount(liters: number, unit: FuelVolumeUnit): number {
  return unit === 'm³' ? liters / 1000 : liters;
}

export function formatFuelVolume(liters: number, unit: FuelVolumeUnit): string {
  const amount = fuelVolumeAmount(liters, unit);
  const format = amount > 0 && amount < .001 ? smallVolume : volume;
  return `${format.format(amount)} ${unit}`;
}
