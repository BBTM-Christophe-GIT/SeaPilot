import { qhsePolicyIndicatorIds, type QhsePolicySnapshot } from '../qhsePolicy/qhsePolicyModel';
import { orderQhsePolicyUpdates } from '../qhsePolicy/qhsePolicyPresentation';
import { kpiProcessScores, targetFor } from './kpiProcessScores';
import { KPI_INDICATOR_OPTIONS } from './kpiIndicatorCatalog';
import { defaultKpiOrganization, resolveObjectiveProcess, type KpiOrganization } from './kpiOrganization';
import type { KpiIndicatorValue } from './kpiIndicatorValues';
import { maturityLevelIndex, maturitySummary, type KpiMaturity } from './kpiMaturity';
import type { RadarReport } from './qhseRadarReport';
import type { QhseReportScope } from './qhseReportData';
import type { QhseReportId } from './qhseReportCatalog';

export interface KpiProcess {
  id: string;
  label: string;
  score: number | null;
  scoreLabel: string;
  maturity?: ReturnType<typeof maturitySummary>;
  hiddenTaskCount?: number;
  pilotFiltered?: boolean;
  objectives: {
    id: string;
    taskId?: string;
    level?: { id: string; label: string; index: number };
    title: string;
    progress: number;
    indicatorId?: string | null;
    indicatorLabel: string | null;
    indicatorValue: string | null;
    additionalIndicators?: { id: string; label: string; value: string | null }[];
  }[];
  indicators: { numericValue?: number | null; history?: (number | null)[]; target?: number | null;
    direction?: 'min' | 'max'; weight?: number; id: string; category?: string; label: string; value: string | null; detail: string; reportId: QhseReportId }[];
}

export interface KpiProcessReport {
  year: number;
  asOf: string;
  scope: string;
  warnings: string[];
  processes: KpiProcess[];
}

type Objectives = KpiProcess['objectives'];

/** Filter the displayed rows only. Maturity and scores still use the full campaign. */
export function filterProcessTasks(report: KpiProcessReport, hideCompleted: boolean, pilotTasks?: ReadonlySet<string>): KpiProcessReport {
  if (!hideCompleted && !pilotTasks) return report;
  const processes = report.processes.map((process) => {
    const objectives = process.objectives.filter((item) =>
      (!pilotTasks || !!item.taskId && pilotTasks.has(item.taskId)) && (!hideCompleted || !item.taskId || item.progress !== 100));
    const hiddenTaskCount = process.objectives.length - objectives.length;
    return hiddenTaskCount ? { ...process, objectives, hiddenTaskCount, ...(pilotTasks && { pilotFiltered: true }) } : process;
  });
  const scope = pilotTasks ? 'Filtre par pilote actif · ' + report.scope : report.scope;
  return { ...report, scope, processes };
}

export function hiddenTasksLabel(count: number, pilotFiltered?: boolean) {
  if (pilotFiltered) return count === 1 ? '1 objectif masqué par les filtres' : count + ' objectifs masqués par les filtres';
  return count === 1 ? '1 tâche à 100 % masquée' : count + ' tâches à 100 % masquées';
}

export function kpiObjectiveLevelGroups(objectives: Objectives) {
  const groups = new Map<string | undefined, { level?: Objectives[number]['level']; label: string; objectives: Objectives }>();
  const hasTasks = objectives.some((item) => item.level);
  for (const item of objectives) {
    const { level } = item;
    const group = groups.get(level?.id) ?? {
      level, label: level?.label ?? (hasTasks ? 'Autres objectifs' : ''), objectives: [] as Objectives,
    };
    group.objectives.push(item);
    groups.set(level?.id, group);
  }
  return [...groups.values()];
}

export function kpiProcessIndicatorIds(processes: readonly KpiProcess[], selection?: ReadonlySet<string>) {
  return new Set(processes.flatMap((process) => process.indicators.map(({ id }) => id))
    .filter((id) => !selection || selection.has(id)));
}

/** Reuse the same linked readings on cards and in the print preview and document. */
export function kpiObjectiveIndicatorLines(objective: KpiProcess['objectives'][number], included?: ReadonlySet<string>) {
  const { indicatorId, indicatorLabel, indicatorValue, additionalIndicators = [] } = objective;
  if (!indicatorId) return [];
  const links = [{ id: indicatorId, label: indicatorLabel, value: indicatorValue }, ...additionalIndicators];
  const lines = links.filter(({ id }) => !included || included.has(id))
    .map(({ id, label, value }) => ({ id, text: `${label ?? 'Indicateur hors catalogue'} · ${value ?? '—'}` }));
  return lines.length ? lines : [{ id: indicatorId, text: 'Hors sélection' }];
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
  organization: KpiOrganization = defaultKpiOrganization(), config?: KpiMaturity,
): KpiProcessReport {
  const year = scope.year;
  const historical = year < Number(cutoff.slice(0, 4));
  const asOf = historical ? `${year}-12-31` : cutoff;
  const warnings = [...sourceWarnings];
  if (scope.projectIds?.length || scope.projectId) warnings.push('Le radar de l’accueil est calculé par navire, tous projets confondus.');
  if (historical && policy) warnings.push('Objectifs actifs à ce jour, avec le dernier avancement enregistré à la clôture de l’année. Les liens et intitulés sont actuels.');
  const axes = new Map(policy?.processes.filter((axis) => !axis.archived).map((axis) => [axis.id, axis]));
  const active = activeObjectives(policy, asOf, historical).filter((objective) => axes.has(objective.processId));
  const byId = new Map(indicators.map((item) => [item.id, item]));
  const processes: KpiProcess[] = kpiProcessScores(organization, indicators)
    .map((item) => ({
      ...item, objectives: [], indicators: [],
      ...(config && { maturity: maturitySummary(config, item.id) }),
    }));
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
      process?.indicators.push({ ...item, ...targetFor(organization, item.id), category: category.label });
    }
  }
  // Only surface task titles when the policy is accessible. A linked task must
  // pass the same archive and year-end checks as its original objective.
  const tasks = policy && config ? config.tasks.filter((task) => task.task.trim()) : [];
  const levels = config?.levels ?? [];
  const placement = new Map(tasks.map((task, position) => {
    const index = maturityLevelIndex(levels, task);
    const target = levels[index];
    const level = target ? { id: target.id, label: target.label, index } : { id: '', label: 'Sans niveau', index: -1 };
    return [task.id, { level, index, position }];
  }));
  const links = new Map(tasks.flatMap((task) => task.objectiveId ? [[task.objectiveId.toLowerCase(), task] as const] : []));
  for (const item of active) {
    const { id, title, progress } = item;
    const task = links.get(id.toLowerCase());
    const [primary, ...additionalIndicators] = [...new Set(qhsePolicyIndicatorIds(item))].map((id) => {
      const current = byId.get(id);
      const label = current?.label ?? KPI_INDICATOR_OPTIONS.find((option) => option.id === id)?.label ?? 'Indicateur hors catalogue';
      return { id, label, value: current?.value ?? null };
    });
    const indicatorId = primary?.id ?? null;
    const processId = task && byProcess.has(task.processId) ? task.processId
      : resolveObjectiveProcess(organization, { ...item, indicatorId }, axes.get(item.processId));
    byProcess.get(processId)?.objectives.push({
      id, title, progress, indicatorId, indicatorLabel: primary?.label ?? null, indicatorValue: primary?.value ?? null,
      ...(additionalIndicators.length && { additionalIndicators }),
      ...(task && { taskId: task.id, level: placement.get(task.id)?.level }),
    });
  }
  for (const task of tasks) {
    if (task.objectiveId) continue;
    const done = task.goals.filter((level) => task.done.includes(level)).length;
    byProcess.get(task.processId)?.objectives.push({
      id: 'maturity:' + task.id, taskId: task.id, level: placement.get(task.id)?.level, title: task.task.trim(),
      progress: task.goals.length ? 100 * done / task.goals.length : 0,
      indicatorId: null, indicatorLabel: null, indicatorValue: null,
    });
  }
  // Keep the manual order within each level, then the original policy order for independent objectives.
  for (const process of processes) {
    process.objectives.sort((a, b) => {
      const left = a.taskId && placement.get(a.taskId);
      const right = b.taskId && placement.get(b.taskId);
      if (!left || !right) return Number(!!right) - Number(!!left);
      return left.index - right.index || left.position - right.position;
    });
  }
  const scopeLabel = [scope.vesselNames?.join(', ') || scope.vesselName || radar?.scope || 'Périmètre autorisé',
    scope.projectNames?.join(', ') || scope.projectName || 'Tous les projets'].join(' · ');
  return { year, asOf, scope: scopeLabel, processes, warnings };
}
