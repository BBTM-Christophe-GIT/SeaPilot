import { Fuel } from 'lucide-react';
import { tankLevel } from '../../seaOperations/useSeaOperationFleetFuel';
import type { HomeVessel } from './crew/roster';
import { fuelSummary, type VesselFuel } from './fuel/useVesselFuel';

interface Props {
  vessel: HomeVessel;
  fuel: VesselFuel;
  onClick: () => void;
  disabled?: boolean;
}

export function FuelButton({ vessel, fuel, onClick, disabled }: Props) {
  const summary = fuelSummary(fuel);
  const { fuelLiters, capacityLiters } = fuel.level ?? {};
  const { level } = tankLevel(fuelLiters ?? null, capacityLiters ?? null);
  return <button type="button" className="hv-fuel" data-level={level} aria-label={'Soutes de ' + vessel.name + ' · ' + summary}
    title={'État des soutes de ' + vessel.name} onClick={onClick} disabled={disabled}>
    <Fuel size={15} aria-hidden="true" /><span>Soutes</span><strong>{summary}</strong>
  </button>;
}
