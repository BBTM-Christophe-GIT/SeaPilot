import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { defaultKpiOrganization, resolveObjectiveProcess, type KpiOrganization } from '../kpi/kpiOrganization';
import type { RoleKey } from '../permissions/roles';
import { kpiProcessScores, targetFor, type KpiMeasurement } from '../kpi/kpiProcessScores';
import { fetchKpiOrganization } from '../kpi/kpiOrganizationQueries';
import type { QhsePolicySnapshot } from '../qhsePolicy/qhsePolicyModel';
import { fetchQhsePolicySnapshot } from '../qhsePolicy/qhsePolicyQueries';
import type { ProcessPerformance } from './processPerformance';

const dprIndicators = [
  { process: 'operations', id: 'operations.calls', label: 'Escales renseignées' },
  { process: 'environment', id: 'environment.fuel', label: 'Carburant consommé' },
];

export interface HomeKpi {
  organization: KpiOrganization;
  policy: Pick<QhsePolicySnapshot, 'processes' | 'objectives'>;
  warnings: string[];
  directIndicators?: typeof dprIndicators;
  load?: (vesselId: number | null) => Promise<KpiMeasurement[]>;
}

// The organization and company policy are independent of the selected vessel.
// Invalidate both on a profile change, even while the next requests are pending.
export function useHomeKpi(client: SupabaseClient, contextKey: string, refresh: number, canReadKpi: boolean, canReadPolicy: boolean,
  rolesKey: string, hasHr: boolean, hasDpr: boolean, today: string) {
  const [state, setState] = useState<{ client: SupabaseClient; contextKey: string; data: HomeKpi }>();
  useEffect(() => {
    if (!canReadKpi) return;
    let active = true;
    void Promise.all([
      fetchKpiOrganization(client).catch(() => null),
      canReadPolicy ? fetchQhsePolicySnapshot(client).catch(() => null) : null,
    ]).then(([settings, policy]) => {
      if (!active) return;
      const warnings = [];
      if (!settings) warnings.push('Organisation indisponible. Le classement par défaut est affiché.');
      if (canReadPolicy && !policy) warnings.push('Les objectifs de la politique sont indisponibles.');
      const organization = settings?.config ?? defaultKpiOrganization();
      const owner = (id: string) => organization.categories.find(category => category.id === organization.indicatorCategories[id])?.processId;
      const activeTargets = organization.indicatorOrder.filter((id) => {
        const rule = targetFor(organization, id);
        return rule.target !== null && rule.weight > 0;
      });
      // Respect the company's classification. A configured target with missing data must stay unrated.
      const rated = new Set(activeTargets.map(owner));
      const directIndicators = settings && hasDpr
        ? dprIndicators.filter(({ process, id }) => owner(id) === process && !rated.has(process)) : [];
      const ids = [...activeTargets.filter(id => !id.startsWith('radar.')), ...directIndicators.map(item => item.id)];
      setState({ client, contextKey, data: {
        organization, directIndicators,
        load: ids.length ? async (vesselId) => {
          const { fetchAdditionalMeasurements } = await import('../kpi/kpiMeasurements');
          return fetchAdditionalMeasurements(client, ids, rolesKey.split(',') as RoleKey[], hasHr, today, vesselId);
        } : undefined,
        policy: { processes: policy?.processes ?? [], objectives: policy?.objectives ?? [] },
        warnings,
      } });
    });
    return () => { active = false; };
  }, [client, contextKey, refresh, canReadKpi, canReadPolicy, rolesKey, hasHr, hasDpr, today]);
  if (!canReadKpi) return null;
  return state?.client === client && state.contextKey === contextKey ? state.data : undefined;
}

export function homeKpiCards(kpi: HomeKpi, processes: ProcessPerformance[], extra: KpiMeasurement[] | undefined) {
  const scores = kpiProcessScores(kpi.organization, extra ? [...technicalMeasurements(processes), ...extra] : []);
  return scores.map(card => {
    const indicator = kpi.directIndicators?.find(item => item.process === card.id);
    const value = indicator && extra?.find(item => item.id === indicator.id)?.numericValue;
    if (!indicator || value == null || !Number.isFinite(value)) return { ...card, reading: undefined };
    const number = value.toLocaleString('fr-FR', { maximumFractionDigits: 3 });
    const display = indicator.id === 'operations.calls' ? number + (value > 1 ? ' escales' : ' escale') : number + ' m³';
    return { ...card, reading: { label: indicator.label, display } };
  });
}

export function useHomeMeasurements(kpi: HomeKpi | null | undefined, vesselId: number | null) {
  const load = kpi?.load;
  const [state, setState] = useState<{ load: typeof load; vesselId: number | null; values: KpiMeasurement[]; failed: boolean }>();
  useEffect(() => {
    if (!load) return;
    let active = true;
    void load(vesselId).then((values) => {
      if (active) setState({ load, vesselId, values, failed: false });
    }).catch(() => {
      if (active) setState({ load, vesselId, values: [], failed: true });
    });
    return () => { active = false; };
  }, [load, vesselId]);
  if (!load) return { values: [], failed: false };
  return state?.load === load && state.vesselId === vesselId ? state : null;
}

export function technicalMeasurements(readings: ProcessPerformance[]): KpiMeasurement[] {
  return readings.flatMap((axis) => [
    ...axis.criteria.map((item) => ({ id: 'radar.' + axis.key + '.' + item.id, numericValue: item.score })),
    ...(axis.safetyRegisters ?? []).filter(({ key }) => key !== 'emergencyExercises').flatMap((register) =>
      register.criteria.map((item) => ({ id: 'radar.' + axis.key + '.' + register.key + ':' + item.id, numericValue: item.score }))),
  ]);
}

export function homeKpiDetail({ organization, policy }: HomeKpi, processId: string, readings: ProcessPerformance[]) {
  const axes = new Map(policy.processes.filter((axis) => !axis.archived).map((axis) => [axis.id, axis]));
  const objectives = policy.objectives.filter((item) => !item.archived && axes.has(item.processId)
    && resolveObjectiveProcess(organization, item, axes.get(item.processId)) === processId);
  const categories = new Set(organization.categories.filter((item) => item.processId === processId).map((item) => item.id));
  const sources = readings.flatMap((reading) => {
    const assigned = (id: string) => categories.has(organization.indicatorCategories[`radar.${reading.key}.${id}`]);
    const criteria = reading.criteria.filter((criterion) => assigned(criterion.id));
    const hasRegister = reading.safetyRegisters?.some((register) => register.key !== 'emergencyExercises'
      && register.criteria.some((item) => assigned(`${register.key}:${item.id}`)));
    return criteria.length || hasRegister ? [{ key: reading.key, label: reading.label, criteria }] : [];
  });
  return { objectives, sources };
}
