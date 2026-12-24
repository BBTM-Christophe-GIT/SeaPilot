import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { defaultKpiOrganization, resolveObjectiveProcess, type KpiOrganization } from '../kpi/kpiOrganization';
import { fetchKpiOrganization } from '../kpi/kpiOrganizationQueries';
import type { QhsePolicySnapshot } from '../qhsePolicy/qhsePolicyModel';
import { fetchQhsePolicySnapshot } from '../qhsePolicy/qhsePolicyQueries';
import type { ProcessPerformance } from './processPerformance';

export interface HomeKpi {
  organization: KpiOrganization;
  policy: Pick<QhsePolicySnapshot, 'processes' | 'objectives'>;
  warnings: string[];
}

// The organization and company policy are independent of the selected vessel.
// Invalidate both on a profile change, even while the next requests are pending.
export function useHomeKpi(client: SupabaseClient, contextKey: string, refresh: number, canReadKpi: boolean, canReadPolicy: boolean) {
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
      setState({ client, contextKey, data: {
        organization: settings?.config ?? defaultKpiOrganization(),
        policy: { processes: policy?.processes ?? [], objectives: policy?.objectives ?? [] },
        warnings,
      } });
    });
    return () => { active = false; };
  }, [client, contextKey, refresh, canReadKpi, canReadPolicy]);
  if (!canReadKpi) return null;
  return state?.client === client && state.contextKey === contextKey ? state.data : undefined;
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
