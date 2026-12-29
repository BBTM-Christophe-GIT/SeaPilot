import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchActionPlanData } from '../actionPlan/actionPlanQueries';
import { canViewCompanyPerformance, performanceVisibilityAllowed } from '../home/processPerformanceScope';
import { fetchHrVisibilityRules, getHrFunctionVisibilityKey, normalizeHrFunctionLabel } from '../humanResources/peopleQueries';
import type { RoleKey } from '../permissions/roles';
import { fetchQhseReportSnapshot, type QhseReportSnapshot } from './qhseReportData';
import { buildKpiIndicatorValues } from './kpiIndicatorValues';
import { fetchKpiDprMeasurements } from './kpiDprMeasurements';

export async function authorizedBrevet(client: SupabaseClient, snapshot: QhseReportSnapshot, roles: RoleKey[]) {
  if (snapshot.hrVisibilityRules === null) throw new Error('Droits RH indisponibles.');
  const rules = snapshot.hrVisibilityRules ?? await fetchHrVisibilityRules(client);
  const people = snapshot.people.filter(({ functionLabel }) => normalizeHrFunctionLabel(functionLabel)
    && performanceVisibilityAllowed(rules, roles, 'function', getHrFunctionVisibilityKey(functionLabel)));
  const ids = new Set(people.map(({ id }) => id));
  const canReadDocuments = performanceVisibilityAllowed(rules, roles, 'section', 'documents');
  const canReadMedical = canReadDocuments && performanceVisibilityAllowed(rules, roles, 'document_type', 'medical_visit');
  return { people, canReadMedical, hrDocuments: !canReadDocuments ? undefined : snapshot.hrDocuments?.filter(({ personId, categoryKey }) =>
    (personId === null || ids.has(personId)) && performanceVisibilityAllowed(rules, roles, 'document_type', categoryKey)) };
}

// The home chart already has the technical criteria. Read other sources only when a configured target needs them.
export async function fetchAdditionalMeasurements(client: SupabaseClient, ids: string[], roles: RoleKey[],
  hasHr: boolean, cutoffDate: string, vesselId: number | null) {
  if (ids.length && ids.every(id => id === 'environment.fuel' || id === 'operations.calls')) {
    return fetchKpiDprMeasurements(client, ids, cutoffDate, vesselId);
  }
  const includeHr = hasHr && canViewCompanyPerformance(roles) && ids.some((id) => /^(hr|brevet|training)\./.test(id));
  const year = Number(cutoffDate.slice(0, 4));
  const seed = await fetchActionPlanData(client);
  const vesselName = seed.vessels.find(({ id }) => id === vesselId)?.name ?? '';
  const scope = { year, years: [year], cutoffDate, vesselId, vesselIds: vesselId === null ? [] : [vesselId], vesselName };
  const snapshot = await fetchQhseReportSnapshot(client, scope, seed, { includeHr, hrRoles: roles });
  const brevet = includeHr && snapshot.hrVisibilityRules !== null ? await authorizedBrevet(client, snapshot, roles) : undefined;
  return buildKpiIndicatorValues({ ...snapshot, brevet }, { asOfDate: cutoffDate })
    .filter(({ id }) => ids.includes(id)).map(({ id, numericValue }) => ({ id, numericValue }));
}
