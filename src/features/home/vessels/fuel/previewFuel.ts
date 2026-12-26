import type { FleetCapacitySection } from '../../../fleet/fleetCapacityModel';
import { addPlanningDays, planningLocalDateTimeToUtc, todayPlanningDate } from '../../../planning/planningDates';
import type { FleetFuelTankInput, SeaOperationFuelTanks } from '../../../seaOperations/seaOperationFleetFuelQuery';
import { vesselTankCatalog } from '../../../workPermits/models/vesselTankCatalog';
import type { TankChange } from './tankHistoryQuery';
import type { VesselTankStatus } from './vesselTanks';

// Fictional data for the local preview client only. Never read or write a live register.
type Vessel = { id: number; name: string };
type Reading = NonNullable<SeaOperationFuelTanks['reading']> & { date: string; time: string };
const records = new Map<number, Reading[]>();
const changes = new Map<string, VesselTankStatus>();
const events = new Map<string, TankChange[]>();

function logChange(key: string, entry: Omit<TankChange, 'id'>) {
  const rows = events.get(key) ?? [];
  rows.unshift({ ...entry, id: entry.source + ':' + (rows.length + 1) });
  events.set(key, rows);
}

function logReading(id: number, reading: Reading, author: string) {
  const measuredAt = planningLocalDateTimeToUtc(reading.date + 'T' + reading.time);
  for (const tank of reading.tanks) logChange(id + '/' + tank.key, {
    author, changedAt: reading.savedAt, measuredAt, levelChanged: true, source: 'register',
    liters: tank.liters, capacityLiters: tank.capacityLiters, alert: null, comment: null,
  });
}

const sumMain = (tanks: Reading['tanks']) =>
  tanks.reduce((sum, tank) => sum + (tank.key.startsWith('main-') ? tank.liters : 0), 0);

type DemoTank = { key: string; name: string; capacityLiters: number; sectionName?: string };

function demoConfiguration(name: string): DemoTank[] {
  const config: DemoTank[] = [];
  for (const tank of vesselTankCatalog(name)?.entries ?? []) {
    if (!tank.part || !tank.litres) continue;
    if (tank.fluid === 'water') {
      config.push({ key: 'capacity-00000000-0000-4000-8000-' + String(config.length).padStart(12, '0'),
        capacityLiters: tank.litres, sectionName: 'Eau douce',
        name: name === 'SUROIT' ? 'Tank ' + tank.code : tank.code === 'Fresh Water' ? tank.use : tank.use + ' ' + tank.code });
    } else if (tank.fluid === 'fuel' && !tank.code.startsWith('CJ')) {
      const number = tank.fuelNumber ?? config.filter(row => row.key.startsWith('main-')).length + 1;
      const label = tank.fuelNumber !== undefined ? (number ? 'Caisse ' + number + ' - ' : 'Caisse journalière ') + tank.code
        : name === 'SUROIT' ? tank.use + ' - Tank ' + tank.code
        : /^GO\d$/.test(tank.code) ? tank.code + ' - ' + tank.use
        : /HOLENN/.test(name) ? 'Cuve principale' : number === 1 ? 'Cuve bâbord' : 'Cuve tribord';
      config.push({ key: number ? 'main-' + number : 'day', capacityLiters: tank.litres, name: label });
    }
  }
  // BBTM D-5-2 gives a total for KROKDUR without a position on the plan.
  if (name === 'KROKDUR') config.push({
    key: 'capacity-00000000-0000-4000-8000-000000000002', sectionName: 'Eau douce',
    name: 'Réserve totale d’eau douce', capacityLiters: 150,
  });
  if (config.length) return config;
  const small = /TENDER|KROKDUR/.test(name);
  return (small ? ['Cuve principale'] : ['Cuve bâbord', 'Cuve tribord']).map((label, index) => ({
    key: 'main-' + (index + 1), name: label, capacityLiters: small ? 100 : 6000,
  }));
}

export function previewWaterSections(name: string): FleetCapacitySection[] {
  const tanks = demoConfiguration(name)
    .filter(row => row.sectionName === 'Eau douce')
    .map(({ key, name, capacityLiters }) => ({
      id: key.slice('capacity-'.length), name, capacityLiters, showInSoutes: true,
    }));
  return tanks.length ? [{ name: 'Eau douce', tanks }] : [];
}

function history({ id, name }: Vessel) {
  const saved = records.get(id);
  if (saved) return saved;
  const tanks = demoConfiguration(name).map((tank, index) => {
    const value = Math.round(tank.capacityLiters * (45 + id % 28 + (index % 5) * 6) / 100);
    return { ...tank, unit: 'liters' as const, value, liters: value };
  });
  const date = addPlanningDays(todayPlanningDate(), -1);
  const initial: Reading[] = [{ date, time: '12:00', savedAt: planningLocalDateTimeToUtc(date + 'T12:05'),
    version: 1, tanks, mainLiters: sumMain(tanks), superseded: false, updatesFuelBaseline: true }];
  logReading(id, initial[0], 'Arthur DEMO');
  records.set(id, initial);
  return initial;
}

export function previewFuelRpc(name: string, args: Record<string, unknown>, vessels: readonly Vessel[]) {
  const success = (data: unknown) => ({ data: structuredClone(data), error: null });
  const failure = (message: string, code = '22023') => ({ data: null, error: { code, message } });
  if (name === 'home_vessel_tanks' || name === 'home_save_vessel_tank' || name === 'home_vessel_tank_history') {
    const rows = vessels.flatMap(vessel => {
      const current = history(vessel)[0];
      const observedAt = planningLocalDateTimeToUtc(current.date + 'T' + current.time);
      return current.tanks.map((tank): VesselTankStatus => {
        const change = changes.get(vessel.id + '/' + tank.key);
        const individual = !!change?.individualLevel && change.levelUpdatedAt! > observedAt;
        return { ...tank, vesselId: vessel.id, sectionName: tank.sectionName ?? (tank.key === 'day' ? 'Caisse journalière' : 'Carburant'),
          alert: change?.alert ?? 'none', comment: change?.comment ?? '', coversMain: true, individualLevel: individual,
          updatedAt: change?.updatedAt && change.updatedAt > observedAt ? change.updatedAt : observedAt,
          version: String(events.get(vessel.id + '/' + tank.key)?.length),
          liters: individual ? change.liters : tank.liters, levelUpdatedAt: individual ? change.levelUpdatedAt : observedAt };
      });
    });
    if (name === 'home_vessel_tanks') return success(rows);
    const row = rows.find(item => item.vesselId === args.p_vessel_id && item.key === args.p_key);
    if (!row) return failure('Cuve inconnue.', '42501');
    const key = row.vesselId + '/' + row.key;
    if (name === 'home_vessel_tank_history') {
      const offset = Number(args.p_offset ?? 0);
      return success(events.get(key)?.slice(offset, offset + Number(args.p_limit ?? 20)) ?? []);
    }
    if (args.p_expected_version !== row.version) return failure('Cuve déjà modifiée.', '40001');
    const now = new Date().toISOString();
    const next = { ...row, comment: String(args.p_comment), alert: args.p_alert as VesselTankStatus['alert'],
      version: String(Number(row.version) + 1), updatedAt: now };
    if (typeof args.p_liters === 'number' && args.p_liters !== row.liters) {
      next.liters = args.p_liters;
      next.individualLevel = true;
      next.levelUpdatedAt = now;
    }
    changes.set(key, next);
    const levelChanged = next.liters !== row.liters;
    logChange(key, { author: 'Administrateur Démonstration', source: 'individual', changedAt: now,
      levelChanged, measuredAt: levelChanged ? now : null, liters: levelChanged ? next.liters : null,
      capacityLiters: row.capacityLiters, alert: next.alert, comment: next.comment });
    return success(next);
  }
  if (name === 'sea_operation_fleet_fuel') return success(vessels.map(vessel => {
    const latest = history(vessel)[0];
    return { vesselId: vessel.id, vesselName: vessel.name, lengthOverall: null, maxSpeedKnots: null,
      capacityLiters: latest.tanks.reduce((sum, tank) => sum + (tank.key.startsWith('main-') ? tank.capacityLiters ?? 0 : 0), 0),
      fuelLiters: latest.mainLiters, measuredAt: null, source: 'baseline', baselineDate: latest.date,
      canSetBaseline: true, latestTankReading: latest, rateLitersPerHour: null, rateSampleCount: 0 };
  }));
  if (name !== 'sea_operation_fuel_tanks' && name !== 'sea_operation_save_fuel_tanks') return;
  const vessel = vessels.find(row => row.id === args.p_vessel_id);
  if (!vessel) return failure('Navire de démonstration inaccessible.', '42501');
  const date = String(args.p_date);
  const time = args.p_time === null ? null : String(args.p_time);
  const saved = history(vessel);
  const tanks = saved[0].tanks.map(({ key, name, capacityLiters, sectionName }) => ({ key, name, capacityLiters, sectionName }));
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
    tanks: values, mainLiters: sumMain(values) };
  logReading(vessel.id, next, 'Administrateur Démonstration');
  records.set(vessel.id, [...saved.filter(row => row !== reading), next].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time)));
  return success(next);
}
