import type { TowingPlanVersion } from './towingPlanVersions';

export type VersionSummary = Pick<TowingPlanVersion, 'plan_id' | 'version' | 'title' | 'saved_at' | 'id' | 'plan_name' | 'is_default' | 'deleted_at'>;

// The vessel card and the editor must open the same revision. Editing an
// earlier version never changes which number is the newest in its group.
export function groupPlans<T extends VersionSummary>(versions: T[]) {
  const groups = new Map<string, T[]>();
  for (const row of versions) {
    if (row.deleted_at) continue;
    const existing = groups.get(row.plan_id);
    if (existing) existing.push(row);
    else groups.set(row.plan_id, [row]);
  }
  return [...groups.values()].map(rows => {
    rows.sort((a, b) => b.version - a.version);
    const latest = rows[0];
    const preferred = rows.find(row => row.is_default) ?? latest;
    return { latest, preferred, rows, name: latest.plan_name || latest.title };
  }).sort((a, b) => Number(!!b.preferred.is_default) - Number(!!a.preferred.is_default)
    || Date.parse(b.latest.saved_at) - Date.parse(a.latest.saved_at) || b.latest.id - a.latest.id);
}
