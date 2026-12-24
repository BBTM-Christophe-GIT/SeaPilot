import type { QhsePolicyObjective, QhsePolicyProcess } from '../qhsePolicy/qhsePolicyModel';
import { resolveObjectiveProcess, type KpiOrganization } from './kpiOrganization';

interface Reading {
  key: string;
  score: number | null;
  criteria: readonly { id: string; score: number | null }[];
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** Shared by the home polygon, annual cards and export. Only normalized scores are comparable. */
export function kpiProcessScores(organization: KpiOrganization, objectives: readonly QhsePolicyObjective[],
  axes: readonly QhsePolicyProcess[], readings: readonly Reading[]) {
  const activeAxes = new Map(axes.filter((item) => !item.archived).map((item) => [item.id, item]));
  const progress = new Map<string, number[]>();
  for (const objective of objectives) {
    const axis = activeAxes.get(objective.processId);
    if (!axis || objective.archived) continue;
    const id = resolveObjectiveProcess(organization, objective, axis);
    const values = progress.get(id) ?? [];
    values.push(objective.progress);
    progress.set(id, values);
  }
  const owner = new Map(organization.categories.map((category) => [category.id, category.processId]));
  return organization.processes.map(({ id, label }) => {
    const targets = progress.get(id) ?? [];
    const technical: number[] = [];
    if (!targets.length) {
      for (const axis of readings) {
        if (axis.key === 'medicalLogbook' || axis.score === null) continue;
        // The register breakdowns are already reflected in their parent criterion.
        const criteria = axis.criteria.filter((criterion) => !criterion.id.includes(':'));
        const allocated = criteria.filter((criterion) =>
          owner.get(organization.indicatorCategories[`radar.${axis.key}.${criterion.id}`]) === id);
        if (!allocated.length) continue;
        if (allocated.length === criteria.length) technical.push(axis.score);
        else {
          const scores = allocated.flatMap((criterion) => criterion.score ?? []);
          if (scores.length) technical.push(mean(scores));
        }
      }
    }
    const values = targets.length ? targets : technical;
    const score = values.length ? Math.round(mean(values) * 10) / 10 : null;
    const scoreLabel = targets.length ? 'Avancement des objectifs' : technical.length ? 'Critères techniques' : 'Score indisponible';
    return { id, label, score, scoreLabel };
  });
}
