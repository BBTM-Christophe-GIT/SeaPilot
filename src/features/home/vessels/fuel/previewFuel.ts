import { addPlanningDays, todayPlanningDate } from '../../../planning/planningDates';
import type { FleetFuelTankInput, SeaOperationFuelTanks } from '../../../seaOperations/seaOperationFleetFuelQuery';
import { gouryTanks } from '../../../workPermits/models/gouryTanks';
import type { VesselTankStatus } from './vesselTanks';

// Fictional data for the local preview client only. Never read or write a live register.
type Vessel = { id: number; name: string };
type Reading = NonNullable<SeaOperationFuelTanks['reading']> & { date: string; time: string };
const records = new Map<number, Reading[]>();
const changes = new Map<string, VesselTankStatus>();

function history({ id, name }: Vessel) {
  const saved = records.get(id);
  if (saved) return saved;
  const small = /TENDER|HOLENN/.test(name);
  const config = name === 'GOURY' ? gouryTanks.filter(tank => tank.fuelNumber !== undefined).map(tank => ({
    key: tank.fuelNumber ? 'main-' + tank.fuelNumber : 'day', capacityLiters: tank.litres,
    name: (tank.fuelNumber ? 'Caisse ' + tank.fuelNumber + ' - ' : 'Caisse journalière ') + tank.code,
  })) : (small ? ['Cuve principale'] : ['Cuve bâbord', 'Cuve tribord']).map((label, index) => ({
    key: 'main-' + (index + 1), name: label, capacityLiters: small ? 100 : 6000,
  }));
  const tanks = config.map((tank, index) => {
    const value = Math.round(tank.capacityLiters * (45 + id % 28 + (index % 5) * 6) / 100);
    return { ...tank, unit: 'liters' as const, value, liters: value };
  });
  const initial: Reading[] = [{ date: addPlanningDays(todayPlanningDate(), -1), time: '12:00', savedAt: new Date().toISOString(),
    version: 1, tanks, mainLiters: tanks.reduce((sum, tank) => sum + (tank.key === 'day' ? 0 : tank.liters), 0), superseded: false, updatesFuelBaseline: true }];
  records.set(id, initial);
  return initial;
}

export function previewFuelRpc(name: string, args: Record<string, unknown>, vessels: readonly Vessel[]) {
  const success = (data: unknown) => ({ data: structuredClone(data), error: null });
  const failure = (message: string, code = '22023') => ({ data: null, error: { code, message } });
  if (name === 'home_vessel_tanks' || name === 'home_save_vessel_tank') {
    const rows = vessels.flatMap(vessel => {
      const current = history(vessel)[0];
      return current.tanks.map((tank): VesselTankStatus => {
        const change = changes.get(vessel.id + '/' + tank.key);
        const individual = !!change?.individualLevel && change.levelUpdatedAt! > current.savedAt;
        return { ...tank, vesselId: vessel.id, sectionName: tank.key === 'day' ? 'Caisse journalière' : 'Carburant',
          alert: change?.alert ?? 'none', comment: change?.comment ?? '', coversMain: true, individualLevel: individual,
          updatedAt: change?.updatedAt ?? current.savedAt, version: change?.version ?? current.savedAt,
          liters: individual ? change.liters : tank.liters, levelUpdatedAt: individual ? change.levelUpdatedAt : current.savedAt };
      });
    });
    if (name === 'home_vessel_tanks') return success(rows);
    const row = rows.find(item => item.vesselId === args.p_vessel_id && item.key === args.p_key);
    if (!row) return failure('Cuve inconnue.', '42501');
    if (args.p_expected_version !== row.version) return failure('Cuve déjà modifiée.', '40001');
    const now = new Date().toISOString();
    const next = { ...row, comment: String(args.p_comment), alert: args.p_alert as VesselTankStatus['alert'], version: now, updatedAt: now };
    if (typeof args.p_liters === 'number' && args.p_liters !== row.liters) {
      next.liters = args.p_liters;
      next.individualLevel = true;
      next.levelUpdatedAt = now;
    }
    changes.set(row.vesselId + '/' + row.key, next);
    return success(next);
  }
  if (name === 'sea_operation_fleet_fuel') return success(vessels.map(vessel => {
    const latest = history(vessel)[0];
    return { vesselId: vessel.id, vesselName: vessel.name, lengthOverall: null, maxSpeedKnots: null,
      capacityLiters: latest.tanks.reduce((sum, tank) => sum + (tank.key === 'day' ? 0 : tank.capacityLiters ?? 0), 0),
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
    tanks: values, mainLiters: values.reduce((sum, row) => sum + (row.key === 'day' ? 0 : row.liters), 0) };
  records.set(vessel.id, [...saved.filter(row => row !== reading), next].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time)));
  return success(next);
}
