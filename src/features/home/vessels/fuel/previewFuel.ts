import { addPlanningDays, todayPlanningDate } from '../../../planning/planningDates';
import type { FleetFuelTankInput, SeaOperationFuelTanks } from '../../../seaOperations/seaOperationFleetFuelQuery';

// Fictional data for the local preview client only. Never read or write a live register.
type Vessel = { id: number; name: string };
type Reading = NonNullable<SeaOperationFuelTanks['reading']> & { date: string; time: string };
const records = new Map<number, Reading[]>();

function history({ id, name }: Vessel) {
  const saved = records.get(id);
  if (saved) return saved;
  const small = /TENDER|HOLENN/.test(name);
  const tanks = (small ? ['Cuve principale'] : ['Cuve bâbord', 'Cuve tribord']).map((label, index) => {
    const capacityLiters = small ? 100 : 6000;
    const value = Math.round(capacityLiters * (45 + id % 28 + index * 6) / 100);
    return { key: 'main-' + (index + 1), name: label, capacityLiters, unit: 'liters' as const, value, liters: value };
  });
  const initial: Reading[] = [{ date: addPlanningDays(todayPlanningDate(), -1), time: '12:00', savedAt: new Date().toISOString(),
    version: 1, tanks, mainLiters: tanks.reduce((sum, tank) => sum + tank.liters, 0), superseded: false, updatesFuelBaseline: true }];
  records.set(id, initial);
  return initial;
}

export function previewFuelRpc(name: string, args: Record<string, unknown>, vessels: readonly Vessel[]) {
  const success = (data: unknown) => ({ data: structuredClone(data), error: null });
  const failure = (message: string, code = '22023') => ({ data: null, error: { code, message } });
  if (name === 'sea_operation_fleet_fuel') return success(vessels.map(vessel => {
    const latest = history(vessel)[0];
    return { vesselId: vessel.id, vesselName: vessel.name, lengthOverall: null, maxSpeedKnots: null,
      capacityLiters: latest.tanks.reduce((sum, tank) => sum + (tank.capacityLiters ?? 0), 0),
      fuelLiters: latest.mainLiters, measuredAt: null, source: 'baseline', baselineDate: latest.date,
      canSetBaseline: true, latestTankReading: latest, rateLitersPerHour: null, rateSampleCount: 0 };
  }));
  if (name !== 'sea_operation_fuel_tanks' && name !== 'sea_operation_save_fuel_tanks') return;
  const vessel = vessels.find(row => row.id === args.p_vessel_id);
  if (!vessel) return failure('Navire de démonstration inaccessible.', '42501');
  const date = String(args.p_date);
  const time = args.p_time === null ? null : String(args.p_time);
  const saved = history(vessel);
  const tanks = saved[0].tanks.map(({ key, name, capacityLiters }) => ({ key, name, capacityLiters }));
  const onDate = saved.filter(row => row.date === date);
  const reading = onDate.find(row => row.time === time) ?? null;
  if (name === 'sea_operation_fuel_tanks') return success({
    vesselId: vessel.id, date, time, times: onDate.map(row => row.time).sort(), canSetBaseline: true, tanks, reading,
  });
  if ((reading?.version ?? null) !== args.p_expected_version) return failure('Relevé déjà modifié.', '40001');
  const inputs = args.p_readings as FleetFuelTankInput[];
  if (!time || !Array.isArray(inputs) || inputs.length !== tanks.length) return failure('Relevé incomplet.');
  const values: Reading['tanks'] = [];
  for (const tank of tanks) {
    const input = inputs.find(item => item.key === tank.key);
    if (!input || !tank.capacityLiters) return failure('Cuve inconnue.');
    const { value, unit } = input;
    const liters = unit === 'percent' ? tank.capacityLiters * value / 100 : unit === 'm3' ? value * 1000 : value;
    if (!Number.isFinite(liters) || liters < 0 || liters > tank.capacityLiters) return failure('Niveau incorrect.');
    values.push({ ...tank, unit, value, liters: Math.round(liters * 1000) / 1000 });
  }
  const next = { ...saved[0], date, time, version: (reading?.version ?? 0) + 1, savedAt: new Date().toISOString(),
    tanks: values, mainLiters: values.reduce((sum, row) => sum + row.liters, 0) };
  records.set(vessel.id, [...saved.filter(row => row !== reading), next].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time)));
  return success(next);
}
