import type { SupabaseClient } from '@supabase/supabase-js';
import type { ModuleKey } from '../permissions/moduleAccess';
import type { RoleKey } from '../permissions/roles';
import { performanceToday, type ProcessPerformance } from '../home/processPerformance';
import { fetchProcessPerformanceDashboard, preparePerformanceHistory } from '../home/processPerformanceQueries';
import { canViewCompanyPerformance } from '../home/processPerformanceScope';
import { canReadSafetyRates, withSafetyPerformance } from '../home/safetyPerformance';
import { combineMaradMaintenance } from '../marad/maradData';
import { fetchMaradHistory, type MaradHistoryMonth } from '../marad/maradQueries';
import { consumptionYears } from './qhseConsumption';
import { buildKpiSafetyChart, buildKpiOverview } from './kpiOverviewData';
import type { QhseReportSnapshot } from './qhseReportData';

type Score = number | null;
export interface RadarAxisReport {
  key: string;
  label: string;
  score: Score;
  criteria: { id: string; label: string; values: Score[] }[];
}
export interface RadarYear { year: number; asOf: string; axes: RadarAxisReport[] }
export interface RadarReport { scope: string; years: RadarYear[] }

export function radarDates(year: number, cutoff: string): string[] {
  return Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(year, i + 1, 0)).toISOString().slice(0, 10))
    .filter((day) => day.slice(0, 7) <= cutoff.slice(0, 7)).map((day) => day > cutoff ? cutoff : day);
}

type Reading = Pick<ProcessPerformance, 'key' | 'label' | 'score'> & {
  criteria: Pick<ProcessPerformance['criteria'][number], 'id' | 'label' | 'score'>[];
};

/** Export aggregate percentages only. Never copy task lists, names or detail text into a PDF. */
export function radarYear(year: number, asOf: string, months: Reading[][]): RadarYear {
  const axes = new Map<string, RadarAxisReport>();
  months.forEach((readings, month) => {
    for (const { key, label, score, criteria } of readings) {
      if (key === 'medicalLogbook') continue;
      const axis: RadarAxisReport = axes.get(key) ?? { key, label, score: null, criteria: [] };
      if (month === months.length - 1) axis.score = score;
      for (const criterion of criteria) {
        let series = axis.criteria.find((item) => item.id === criterion.id);
        if (!series) {
          series = { id: criterion.id, label: criterion.label, values: Array<Score>(12).fill(null) };
          axis.criteria.push(series);
        }
        series.values[month] = criterion.score;
      }
      axes.set(key, axis);
    }
  });
  return { year, asOf, axes: [...axes.values()] };
}

function maintenance(month: MaradHistoryMonth | undefined, vesselIds: number[], day: string): Reading {
  const readings = month && month.observedOn <= day
    ? month.snapshots.filter((item) => !vesselIds.length || vesselIds.includes(item.vesselId)) : [];
  const result = combineMaradMaintenance(readings, vesselIds.length || month?.expectedVesselCount || 0);
  const rounded = (score: Score) => score === null ? null : Math.round(score);
  return { key: 'maintenance', label: 'Maintenance', score: rounded(result.score), criteria: [
    { id: 'jobs', label: 'Tâches de maintenance', score: rounded(result.jobsScore) },
    { id: 'parts', label: 'Pièces en stock', score: rounded(result.partsScore) },
  ] };
}

export function radarRates(snapshot: QhseReportSnapshot, today: string) {
  const options = { asOfDate: today };
  const annual = buildKpiOverview(snapshot, options).annual[0];
  const tf = buildKpiSafetyChart(snapshot, 'tf', options).series[0].values;
  const tg = buildKpiSafetyChart(snapshot, 'tg', options).series[0].values;
  // A full-year reference may be usable on 31 December without supporting a monthly split.
  return (day: string) => {
    const month = Number(day.slice(5, 7)) - 1;
    return day.endsWith('-12-31') && annual.reference ? { tf: annual.tf, tg: annual.tg }
      : { tf: tf[month], tg: tg[month] };
  };
}

function aggregateReading({ key, label, score, criteria, safetyRegisters }: ProcessPerformance): Reading {
  const rows = criteria.map(({ id, label, score }) => ({ id, label, score }));
  for (const register of safetyRegisters || []) {
    if (register.key === 'emergencyExercises') continue;
    const prefix = register.key === 'pharmacy' ? 'Pharmacie' : register.key === 'lsa' ? 'LSA' : 'Chimie';
    for (const item of register.criteria) {
      rows.push({ id: register.key + ':' + item.id, label: prefix + ' · ' + item.label, score: item.score });
    }
  }
  return { key, label, score, criteria: rows };
}

export async function fetchRadarReport(client: SupabaseClient, snapshot: QhseReportSnapshot, roles: RoleKey[],
  personId: number | null, moduleKeys?: ModuleKey[], allowMarad = true, period: 'monthly' | 'closing' = 'monthly'): Promise<RadarReport> {
  const today = snapshot.scope.cutoffDate || performanceToday();
  const years = period === 'closing' ? [snapshot.scope.year] : consumptionYears(snapshot);
  const vesselIds = snapshot.scope.vesselIds?.length ? snapshot.scope.vesselIds : snapshot.scope.vesselId ? [snapshot.scope.vesselId] : [];
  const history = await preparePerformanceHistory(client, roles, today, personId, moduleKeys, vesselIds, years[0] + '-01-01');
  const ids = history.vesselIds;
  const office = canViewCompanyPerformance(roles);
  const marad = allowMarad && history.moduleKeys.includes('marad') && (office || ids.length > 0);
  const authorizedRates = canReadSafetyRates(roles, history.moduleKeys) && (office || ids.length > 0);
  const current = years.includes(Number(today.slice(0, 4))) && vesselIds.length <= 1
    ? await fetchProcessPerformanceDashboard(client, roles, today, personId, moduleKeys, { includeEntities: !!vesselIds.length, entityIds: vesselIds })
    : null;
  const live = vesselIds.length ? current?.entities.find(({ id }) => id === vesselIds[0])?.processes : current?.processes;
  const annual: RadarYear[] = [];
  for (const year of years) {
    const dates = radarDates(year, today);
    if (!dates.length) continue;
    const readings = marad ? await fetchMaradHistory(client, year, ids.length === 1 ? ids[0] : null, AbortSignal.timeout(15000))
      .catch(() => undefined) : undefined;
    const rates = !(period === 'closing' && live) && authorizedRates && history.moduleKeys.includes('emergencyExercises')
      ? radarRates({ ...snapshot, scope: { ...snapshot.scope, years: [year], year, vesselIds: ids } }, today) : null;
    const months: Reading[][] = [];
    for (const day of dates) {
      // Cards use only the last observation. Leave the other calendar slots empty.
      if (period === 'closing' && day !== dates.at(-1)) { months.push([]); continue; }
      const processes = day === today && live ? live : withSafetyPerformance(await history.at(day), rates?.(day) ?? null);
      const values = processes.map(aggregateReading);
      if (marad) {
        const month = readings?.status === 'ready' ? readings.months.find((reading) => reading.month === Number(day.slice(5, 7))) : undefined;
        values.push(maintenance(month, ids, day));
      }
      months.push(values);
    }
    annual.push(radarYear(year, dates[dates.length - 1], months));
  }
  return { scope: history.label, years: annual };
}
