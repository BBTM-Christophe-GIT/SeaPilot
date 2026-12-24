import type { QhsePolicySnapshot } from '../qhsePolicy/qhsePolicyModel';
import { orderQhsePolicyUpdates } from '../qhsePolicy/qhsePolicyPresentation';
import { kpiProcessScores } from './kpiProcessScores';
import { KPI_INDICATOR_OPTIONS } from './kpiIndicatorCatalog';
import { defaultKpiOrganization, resolveObjectiveProcess, type KpiOrganization } from './kpiOrganization';
import type { KpiIndicatorValue } from './kpiIndicatorValues';
import type { RadarReport } from './qhseRadarReport';
import type { QhseReportScope } from './qhseReportData';
import type { QhseReportId } from './qhseReportCatalog';

export interface KpiProcess {
  id: string;
  label: string;
  score: number | null;
  scoreLabel: string;
  objectives: {
    id: string;
    title: string;
    progress: number;
    indicatorId?: string | null;
    indicatorLabel: string | null;
    indicatorValue: string | null;
  }[];
  indicators: { id: string; category?: string; label: string; value: string | null; detail: string; reportId: QhseReportId }[];
}

export interface KpiProcessReport {
  year: number;
  asOf: string;
  scope: string;
  warnings: string[];
  processes: KpiProcess[];
}

function activeObjectives(policy: QhsePolicySnapshot | null, asOf: string, historical: boolean) {
  if (!policy) return [];
  const active = policy.objectives.filter((item) => !item.archived);
  if (!historical) return active;
  const progress = new Map<string, number>();
  for (const update of orderQhsePolicyUpdates(policy.updates)) {
    if (update.occurredOn <= asOf && !progress.has(update.objectiveId)) progress.set(update.objectiveId, update.progress);
  }
  return active.flatMap((item) => {
    const value = progress.get(item.id);
    return value == null ? [] : [{ ...item, progress: value }];
  });
}

export function buildKpiProcessReport(
  scope: QhseReportScope, cutoff: string, policy: QhsePolicySnapshot | null, radar: RadarReport | undefined,
  indicators: readonly KpiIndicatorValue[], sourceWarnings: string[] = [],
  organization: KpiOrganization = defaultKpiOrganization(),
): KpiProcessReport {
  const year = scope.year;
  const annual = radar?.years.find((row) => row.year === year);
  const historical = year < Number(cutoff.slice(0, 4));
  const asOf = historical ? `${year}-12-31` : cutoff;
  const warnings = [...sourceWarnings];
  if (scope.projectIds?.length || scope.projectId) warnings.push('Le radar de l’accueil est calculé par navire, tous projets confondus.');
  if (historical && policy) warnings.push('Objectifs actifs à ce jour, avec le dernier avancement enregistré à la clôture de l’année. Les liens et intitulés sont actuels.');
  const axes = new Map(policy?.processes.filter((axis) => !axis.archived).map((axis) => [axis.id, axis]));
  const active = activeObjectives(policy, asOf, historical).filter((objective) => axes.has(objective.processId));
  const byId = new Map(indicators.map((item) => [item.id, item]));
  const month = Number(asOf.slice(5, 7)) - 1;
  const readings = (annual?.axes ?? []).map(({ key, score, criteria }) => ({
    key, score, criteria: criteria.map(({ id, values }) => ({ id, score: values[month] ?? null })),
  }));
  const processes: KpiProcess[] = kpiProcessScores(organization, active, policy?.processes ?? [], readings)
    .map((item) => ({ ...item, objectives: [], indicators: [] }));
  const byProcess = new Map(processes.map((item) => [item.id, item]));
  const grouped = new Map<string, KpiIndicatorValue[]>();
  for (const id of organization.indicatorOrder) {
    const indicator = byId.get(id);
    if (!indicator) continue;
    const categoryId = organization.indicatorCategories[id];
    const list = grouped.get(categoryId) ?? [];
    list.push(indicator);
    grouped.set(categoryId, list);
  }
  for (const category of organization.categories) {
    const process = byProcess.get(category.processId);
    for (const item of grouped.get(category.id) ?? []) {
      process?.indicators.push({ ...item, category: category.label });
    }
  }
  for (const item of active) {
    const { id, title, progress, indicatorId } = item;
    const processId = resolveObjectiveProcess(organization, item, axes.get(item.processId));
    const current = indicatorId ? byId.get(indicatorId) : undefined;
    const label = indicatorId ? current?.label ?? KPI_INDICATOR_OPTIONS.find((option) => option.id === indicatorId)?.label ?? 'Indicateur hors catalogue' : null;
    byProcess.get(processId)?.objectives.push({ id, title, progress, indicatorId, indicatorLabel: label, indicatorValue: current?.value ?? null });
  }
  const scopeLabel = [radar?.scope || scope.vesselNames?.join(', ') || scope.vesselName || 'Périmètre autorisé',
    scope.projectNames?.join(', ') || scope.projectName || 'Tous les projets'].join(' · ');
  return { year, asOf, scope: scopeLabel, processes, warnings };
}
