import { qhsePolicyIndicatorIds, qhsePolicyIndicatorLabel, qhsePolicyOwners, type QhsePolicyAdditionalOwner as Pilot, type QhsePolicyObjective, type QhsePolicySnapshot } from '../qhsePolicy/qhsePolicyModel';
import { orderQhsePolicyUpdates } from '../qhsePolicy/qhsePolicyPresentation';
import { maturityLevelIndex, type KpiMaturity, type KpiMaturityTask } from './kpiMaturity';
import type { KpiOrganization } from './kpiOrganization';
import { pilotKey, pilotSearch } from './kpiPilotDirectory';

export type PilotReportTask = {
  id: string;
  title: string;
  process: string;
  category: string;
  progress: number | null;
  source: 'policy' | 'levels' | 'unavailable' | 'archived';
  dueOn: string | null;
  levelId?: string;
  levels: { label: string; done: boolean }[];
  sharedWith: string[];
  pilots?: string[];
  indicators?: string[];
};
type PilotOption = { key: string; label: string };
type ReportGroup = PilotOption & { tasks: PilotReportTask[] };
export type PilotReport = {
  groupBy?: 'pilot' | 'process';
  pilot?: string;
  pilotCount?: number;
  hideCompleted?: boolean;
  year: number;
  asOf: string;
  process: string;
  search: string;
  draft: boolean;
  groups: ReportGroup[];
};
type Input = {
  config: KpiMaturity;
  policy?: QhsePolicySnapshot | null;
  organization: KpiOrganization;
  year: number;
  cutoff: string;
  processId: string;
  search: string;
  pilotKey?: string;
  pilotKeys?: string[];
  hideCompleted?: boolean;
  draft: boolean;
};
const unassigned = { key: 'unassigned', label: 'Sans pilote' };
const byName = (a: PilotOption, b: PilotOption) => a.label.localeCompare(b.label, 'fr', { sensitivity: 'base' })
  || a.key.localeCompare(b.key, 'fr', { numeric: true });

function taskOwners(task: KpiMaturityTask, objective?: QhsePolicyObjective): Pilot[] {
  if (!task.task.trim()) return [];
  if (objective) return qhsePolicyOwners(objective).filter((owner) => owner.label.trim());
  return task.pilot.split(' · ').map((part) => part.trim()).filter(Boolean)
    .map((label) => ({ kind: 'office', id: null, label }));
}

function reportTitle(task: string, title?: string) {
  const full = task.trim();
  // The policy editor caps the title at 250 characters but keeps the original task.
  if (full.length > 250 && title?.endsWith('…') && full.startsWith(title.slice(0, -1))) return full;
  return title || full;
}

// Resolve legacy text only against pilots already assigned in the visible campaign.
// Never infer a person from a label shared by two different records.
function campaignRows(config: KpiMaturity, policy?: QhsePolicySnapshot | null) {
  const objectives = new Map(policy?.objectives.map((item) => [item.id, item]));
  const rows = config.tasks.map((item) => {
    const objective = item.objectiveId ? objectives.get(item.objectiveId) : undefined;
    return { item, objective, owners: taskOwners(item, objective) };
  });
  const aliases = new Map<string, string | null>();
  const labels = new Map<string, string>();
  for (const { owners } of rows) for (const pilot of owners) {
    if (pilot.id === null) continue;
    const key = pilotKey(pilot);
    const name = pilotSearch(pilot.label);
    aliases.set(name, aliases.has(name) && aliases.get(name) !== key ? null : key);
    if (!labels.has(key)) labels.set(key, pilot.label.trim());
  }
  const keysFor = (list: Pilot[]) => {
    if (!list.length) return [unassigned.key];
    return [...new Set(list.map((pilot) => {
      const key = pilot.id === null ? aliases.get(pilotSearch(pilot.label)) ?? pilotKey(pilot) : pilotKey(pilot);
      if (!labels.has(key)) labels.set(key, pilot.label.trim());
      return key;
    }))];
  };
  const keysByTask = new Map(rows.map(({ item, owners }) => [item.id, item.task.trim() ? keysFor(owners) : []]));
  const options = Array.from(labels, ([key, label]) => ({ key, label })).sort(byName);
  const homonyms = new Map<string, PilotOption[]>();
  for (const option of options) {
    const name = pilotSearch(option.label);
    const matches = homonyms.get(name) ?? [];
    matches.push(option);
    homonyms.set(name, matches);
  }
  for (const matches of homonyms.values()) {
    if (matches.length < 2) continue;
    let number = 0;
    for (const option of matches) {
      option.label += option.key.startsWith('office:') ? ' (saisie libre)' : ' (' + ++number + ')';
    }
  }
  if (rows.some(({ item, owners }) => item.task.trim() && !owners.length)) options.push(unassigned);
  return { rows, keysByTask, options };
}

export function campaignPilots(config: KpiMaturity, policy?: QhsePolicySnapshot | null) {
  const { keysByTask, options } = campaignRows(config, policy);
  return { keysByTask, options };
}

export function buildPilotReport({ config, policy, organization, year, cutoff, processId, search, pilotKey, pilotKeys, hideCompleted, draft }: Input) {
  const historical = year < Number(cutoff.slice(0, 4));
  const asOf = historical ? `${year}-12-31` : cutoff;
  const closing = new Map<string, number>();
  if (historical && policy) {
    for (const update of orderQhsePolicyUpdates(policy.updates)) {
      if (update.occurredOn <= asOf && !closing.has(update.objectiveId)) closing.set(update.objectiveId, update.progress);
    }
  }
  const processes = new Map<string, ReportGroup>(organization.processes.map(({ id, label }) => [id, { key: id, label, tasks: [] }]));
  const axes = new Map(policy?.processes.map((item) => [item.id, item]));
  const { rows, keysByTask, options } = campaignRows(config, policy);
  const selected = new Set(pilotKey ? [pilotKey] : pilotKeys);
  const selectedLabels = options.filter(({ key }) => selected.has(key)).map(({ label }) => label);
  const groups = new Map<string, ReportGroup>(options.map((option) => [option.key, { ...option, tasks: [] }]));
  const filtered: KpiMaturityTask[] = [];
  const progressByTask = new Map<string, number | null>();
  const query = pilotSearch(search);
  const order = new Map<string, number>();
  for (const { item, objective, owners } of rows) {
    const axis = objective && axes.get(objective.processId);
    const process = processes.get(item.processId)?.label ?? 'Processus à réaffecter';
    const targets = config.levels.filter(({ id }) => item.goals.includes(id));
    const levels = targets.map(({ id, label }) => ({ label, done: item.done.includes(id) }));
    let source: PilotReportTask['source'];
    let progress: number | null = null;
    if (!item.objectiveId) {
      source = 'levels';
      if (levels.length) progress = 100 * levels.filter((level) => level.done).length / levels.length;
    } else if (objective?.archived || axis?.archived) {
      source = 'archived';
    } else {
      if (objective && axis) progress = historical ? closing.get(objective.id) ?? null : objective.progress;
      source = progress === null ? 'unavailable' : 'policy';
    }
    progressByTask.set(item.id, progress);
    if (hideCompleted && progress === 100) continue;
    if (processId && item.processId !== processId) continue;
    const keys = keysByTask.get(item.id)!;
    if (selected.size && !keys.some((key) => selected.has(key))) continue;
    const indicators = objective && !objective.archived && axis && !axis.archived
      ? qhsePolicyIndicatorIds(objective).map(qhsePolicyIndicatorLabel) : [];
    if (query && !pilotSearch([item.section, item.category, item.task, process, objective?.title, ...indicators,
      owners.map(({ label }) => label).join(' · '), axis?.archived ? '' : axis?.name].join(' ')).includes(query)) continue;
    filtered.push(item);
    if (!item.task.trim()) continue;
    const first = maturityLevelIndex(config.levels, item);
    order.set(item.id, first);
    const task = {
      id: item.id, title: reportTitle(item.task, objective?.title), process,
      category: [item.section, item.category].filter(Boolean).join(' · '),
      progress, source, dueOn: objective?.dueOn ?? null, levelId: config.levels[first]?.id ?? '', levels, indicators,
    };
    // Keep one task per process, with all its pilots even when filtering by a co-pilot.
    const pilots = keys.filter((key) => key !== unassigned.key).map((key) => groups.get(key)!.label);
    if (!processes.has(item.processId)) processes.set(item.processId, { key: item.processId, label: process, tasks: [] });
    processes.get(item.processId)!.tasks.push({ ...task, pilots, sharedWith: [] });
    for (const key of keys) {
      if (selected.size && !selected.has(key)) continue;
      const sharedWith = keys.filter((other) => other !== key).map((other) => groups.get(other)!.label);
      groups.get(key)!.tasks.push({ ...task, sharedWith });
    }
  }
  // Match the matrix: the first target determines the section, then keep the manual row order.
  function orderedGroups(byKey: Map<string, ReportGroup>) {
    const populated = [...byKey.values()].filter((group) => group.tasks.length);
    for (const group of populated) group.tasks.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
    return populated;
  }
  const report: PilotReport = {
    year, asOf, draft, search: search.trim(), groupBy: 'pilot', groups: orderedGroups(groups),
    ...(hideCompleted && { hideCompleted }),
    process: processId ? processes.get(processId)?.label ?? 'Processus à réaffecter' : 'Tous les processus',
    pilot: selected.size ? selectedLabels.join(' · ') || 'Pilote sans tâche' : 'Tous les pilotes',
    ...(selectedLabels.length > 1 && { pilotCount: selectedLabels.length }),
  };
  const processReport: PilotReport = { ...report, groupBy: 'process', groups: orderedGroups(processes) };
  return { options, filtered, report, processReport, progressByTask };
}
