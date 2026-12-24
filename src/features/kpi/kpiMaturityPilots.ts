import type { SupabaseClient } from '@supabase/supabase-js';
import type { ActionPlanData } from '../actionPlan/actionPlanQueries';
import { compareFleetAssets, fleetAssetKind } from '../fleet/fleetDisplay';
import { formatPersonName, isPersonEmployedOn, mapPersonRows, type EmploymentPeriod } from '../humanResources/peopleQueries';
import { todayQhsePolicyDate } from '../qhsePolicy/qhsePolicyModel';
import { collectQhsePages } from './qhseReportData';

/** Reuse the current company's active fleet, independently of the KPI report filters. */
export function kpiMaturityGroups(vessels: ActionPlanData['vessels']): string[] {
  const names = vessels.filter((vessel) => fleetAssetKind(vessel) === 'vessel')
    .sort(compareFleetAssets).map(({ name }) => name.trim().toLocaleUpperCase('fr-FR')).filter(Boolean);
  return [...new Set(names)].flatMap((name) => [
    'Capitaines ' + name, 'Chefs Mécaniciens ' + name, 'Équipages ' + name,
  ]);
}

/** The directory is always current, even when editing an older campaign. */
export async function fetchKpiMaturityPeople(client: SupabaseClient): Promise<string[]> {
  const today = todayQhsePolicyDate();
  const rows = await collectQhsePages((from, to) => client.from('people')
    .select('id,first_name,last_name,hired_on,departed_on')
    .or('departed_on.is.null,departed_on.gt.' + today).order('id').range(from, to));

  // hired_on mirrors the latest contract. Only a scheduled return can hide an
  // earlier contract still in effect, so avoid fetching everyone's HR history.
  const periods = new Map<number, EmploymentPeriod[]>();
  if (rows.some((row) => row.hired_on > today)) {
    const future = await collectQhsePages((from, to) => client.from('people')
      .select('id,employment_periods').gt('hired_on', today).order('id').range(from, to));
    for (const row of future) periods.set(row.id, row.employment_periods);
  }
  const people = mapPersonRows(rows.map((row) => ({
    ...row, user_id: null, employment_periods: periods.get(row.id),
  })) as unknown as Parameters<typeof mapPersonRows>[0]);
  return people.filter((person) => isPersonEmployedOn(person, today))
    .map((person) => formatPersonName(person).trim().replace(/\s+/g, ' ')).filter(Boolean)
    .sort((a, b) => a.localeCompare(b, 'fr'));
}
