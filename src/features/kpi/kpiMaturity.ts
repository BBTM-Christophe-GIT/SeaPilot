import type { SupabaseClient } from '@supabase/supabase-js';
import { withQhsePolicyUploads } from '../qhsePolicy/qhsePolicyAttachments';
import { isQhsePolicyId, validateQhsePolicyObjectiveDraft, validateQhsePolicyObjectiveUpdateDraft,
  type QhsePolicyAdditionalOwner, type QhsePolicyObjectiveDraft, type QhsePolicySnapshot } from '../qhsePolicy/qhsePolicyModel';

export type KpiMaturityLevel = { id: string; label: string; threshold: number };
export type KpiMaturityTask = {
  id: string;
  objectiveId?: string;
  processId: string;
  section: string;
  category: string;
  task: string;
  pilot: string;
  goals: string[];
  done: string[];
};
export type KpiMaturity = {
  levels: KpiMaturityLevel[];
  tasks: KpiMaturityTask[];
  pilots: string[];
};
export type KpiMaturitySnapshot = { config: KpiMaturity | null; revision: number; canEdit: boolean };
/** One placement per task, in the configured order, independent of completed levels. */
export function maturityLevelIndex(levels: readonly KpiMaturityLevel[], task: KpiMaturityTask) {
  const first = levels.findIndex(({ id }) => task.goals.includes(id));
  return first === -1 ? levels.length : first;
}

/** A new check completes the task. Removing a target or resaving a reopened task does not. */
export function newlyCompletedTask(task: KpiMaturityTask, previous?: KpiMaturityTask): boolean {
  const completed = (row: KpiMaturityTask) => row.goals.length > 0 && row.goals.every((id) => row.done.includes(id));
  return completed(task) && (!previous || !completed(previous))
    && task.goals.some((id) => !previous?.done.includes(id));
}

/** Only complete targeted levels. A later progress change must not erase a saved validation. */
export function completeMaturityTask(task: KpiMaturityTask, progress: number | null | undefined): KpiMaturityTask {
  if (progress !== 100) return task;
  const missing = task.goals.filter((id) => !task.done.includes(id));
  return missing.length ? { ...task, done: [...task.done, ...missing] } : task;
}

export function completeCurrentMaturity(config: KpiMaturity, policy: QhsePolicySnapshot): KpiMaturity {
  const activeAxes = new Set(policy.processes.filter((axis) => !axis.archived).map(({ id }) => id));
  const completed = new Set(policy.objectives
    .filter((item) => item.progress === 100 && !item.archived && activeAxes.has(item.processId))
    .map(({ id }) => id.toLowerCase()));
  const tasks = config.tasks.map((task) => task.objectiveId && completed.has(task.objectiveId.toLowerCase())
    ? completeMaturityTask(task, 100) : task);
  return tasks.some((task, index) => task !== config.tasks[index]) ? { ...config, tasks } : config;
}

export type MaturityObjectiveChange = {
  taskId: string;
  draft: QhsePolicyObjectiveDraft;
  additionalOwners?: QhsePolicyAdditionalOwner[];
  followup?: { progress: number; occurredOn: string; note: string; files: File[] };
};

export function defaultKpiMaturity(): KpiMaturity {
  return {
    levels: [1, 2, 3].map((level) => ({ id: 'level' + level, label: 'Niveau ' + level, threshold: 100 })),
    tasks: [],
    pilots: [],
  };
}

const isId = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(value);
const nonBlank = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const exactFields = (row: unknown, fields: string[]): row is Record<string, unknown> =>
  row !== null && typeof row === 'object' && !Array.isArray(row)
  && Object.keys(row).length === fields.length && fields.every((key) => Object.hasOwn(row, key));
export const isKpiMaturityYear = (year: unknown): year is number =>
  typeof year === 'number' && Number.isInteger(year) && year >= 1 && year <= 9999;

/** Match the storage constraint. In particular, a completed cell need not be a goal. */
export function isKpiMaturity(input: unknown): input is KpiMaturity {
  if (!exactFields(input, ['levels', 'tasks', 'pilots']) || !Array.isArray(input.levels) || !input.levels.length
    || !Array.isArray(input.tasks) || !Array.isArray(input.pilots)) return false;
  const levels = new Set<string>();
  for (const level of input.levels) {
    if (!exactFields(level, ['id', 'label', 'threshold']) || !isId(level.id) || levels.has(level.id)
      || !nonBlank(level.label) || typeof level.threshold !== 'number' || !Number.isFinite(level.threshold)
      || level.threshold < 1 || level.threshold > 100) return false;
    levels.add(level.id);
  }
  const validCells = (cells: unknown): cells is string[] => Array.isArray(cells) && new Set(cells).size === cells.length
    && cells.every((cell) => levels.has(cell));
  const tasks = new Set<string>();
  const objectives = new Set<string>();
  for (const row of input.tasks) {
    const fields = ['id', 'processId', 'section', 'category', 'task', 'pilot', 'goals', 'done'];
    if (row && Object.hasOwn(row, 'objectiveId')) fields.push('objectiveId');
    if (!exactFields(row, fields)
      || !isId(row.id) || tasks.has(row.id) || !isId(row.processId) || typeof row.task !== 'string'
      || typeof row.section !== 'string' || typeof row.category !== 'string' || typeof row.pilot !== 'string'
      || !validCells(row.goals) || !validCells(row.done)) return false;
    if (!row.task.trim() && (!row.category.trim() || row.goals.length || row.done.length)) return false;
    if ('objectiveId' in row) {
      if (!row.task.trim() || !isQhsePolicyId(row.objectiveId) || row.objectiveId !== row.objectiveId.toLowerCase()
        || objectives.has(row.objectiveId)) return false;
      objectives.add(row.objectiveId);
    }
    tasks.add(row.id);
  }
  return input.pilots.every(nonBlank) && new Set(input.pilots.map((name: string) => name.trim())).size === input.pilots.length;
}

/** Only goal cells contribute to completion. Empty levels do not interrupt progression. */
export function maturitySummary(config: KpiMaturity, processId: string) {
  const counts = new Map(config.levels.map(({ id }) => [id, { done: 0, total: 0 }]));
  let total = 0;
  let done = 0;
  for (const task of config.tasks) {
    if (processId && task.processId !== processId) continue;
    for (const id of task.goals) {
      const count = counts.get(id);
      if (!count) continue;
      count.total++;
      total++;
      if (task.done.includes(id)) {
        count.done++;
        done++;
      }
    }
  }
  let attained = 0;
  // The gauge follows the first unfinished level, or the last targeted level if all passed.
  let current: { level: number; label: string; done: number; total: number; percent: number } | null = null;
  for (const [index, level] of config.levels.entries()) {
    const count = counts.get(level.id)!;
    if (!count.total) continue;
    current = { level: index + 1, label: level.label, ...count, percent: 100 * count.done / count.total };
    if (current.percent < level.threshold) break;
    attained = current.level;
  }
  const label = attained ? config.levels[attained - 1].label : total ? 'Niveau non atteint' : 'Non évalué';
  return { label, done, total, level: attained, levelCount: config.levels.length, current };
}

function failure(error: { code?: string }) {
  let message = 'Impossible d’accéder à la matrice de maturité. Réessayez.';
  if (error.code === '42501') message = 'Votre profil ne permet pas cette opération sur la matrice de maturité.';
  if (error.code === '40001') message = 'La matrice ou la fiche a été modifiée entre-temps. Actualisez la page avant de réessayer.';
  if (error.code === '22023') message = 'Vérifiez l’année, les niveaux, les seuils, les tâches et les pilotes.';
  if (error.code === 'PGRST202') message = 'La matrice de maturité nécessite une mise à jour de la base de données.';
  return new Error(message, { cause: error });
}

export async function fetchKpiMaturity(client: SupabaseClient, year: number): Promise<KpiMaturitySnapshot> {
  if (!isKpiMaturityYear(year)) throw failure({ code: '22023' });
  const { data, error } = await client.rpc('kpi_maturity_snapshot', { p_year: year });
  if (error) throw failure(error);
  if (!data || typeof data.can_edit !== 'boolean' || !Number.isSafeInteger(data.revision) || data.revision < 0
    || (data.revision === 0 ? data.config !== null : !isKpiMaturity(data.config))) {
    throw new Error('La matrice de maturité reçue est incomplète.');
  }
  return { config: data.config, revision: data.revision, canEdit: data.can_edit };
}

export async function saveKpiMaturity(client: SupabaseClient, year: number, config: KpiMaturity, expectedRevision: number): Promise<number> {
  if (!isKpiMaturityYear(year) || !isKpiMaturity(config)) throw failure({ code: '22023' });
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) throw new Error('Actualisez la matrice de maturité.');
  const { data, error } = await client.rpc('kpi_save_maturity', {
    p_year: year, p_config: config, p_expected_revision: expectedRevision,
  });
  if (error) throw failure(error);
  if (data !== expectedRevision + 1) throw new Error('Révision de la matrice inattendue. Actualisez la page pour vérifier l’enregistrement.');
  return data;
}

/** Save both revisions in one transaction, including an optional progress entry. */
export async function saveMaturityObjective(client: SupabaseClient, year: number, config: KpiMaturity,
  expectedRevision: number, { taskId, draft, additionalOwners, followup }: MaturityObjectiveChange): Promise<{ config: KpiMaturity; revision: number }> {
  const task = config.tasks.find((item) => item.id === taskId);
  if (!isKpiMaturityYear(year) || !isKpiMaturity(config) || !task?.task.trim() || task.objectiveId !== (draft.id ?? undefined)
    || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0) throw failure({ code: '22023' });
  const { id, expectedRevision: revision, indicatorId, indicatorIds, ...fields } = validateQhsePolicyObjectiveDraft(draft);
  const objective = {
    taskId, ...fields, ...(id ? { id, expectedRevision: revision } : {}),
    ...(indicatorIds ? { indicatorIds } : id && indicatorId === undefined ? {} : { indicatorId: indicatorId ?? null }),
    ...(additionalOwners ? { additionalOwners } : {}),
  };
  async function commit(update?: { progress: number; occurredOn: string; note: string; uploadIds: string[] }) {
    const { data, error } = await client.rpc('kpi_save_maturity_objectives', {
      p_year: year, p_config: config, p_expected_revision: expectedRevision,
      p_objectives: [update ? { ...objective, followup: update } : objective],
    });
    if (error) throw failure(error);
    if (data?.revision !== expectedRevision + 1 || !isKpiMaturity(data.config)
      || !data.config.tasks.some((row: KpiMaturityTask) => row.id === taskId && row.objectiveId && (!id || row.objectiveId === id))) {
      throw new Error('Liaison de l’objectif à vérifier. Actualisez la page avant de continuer.');
    }
    return { config: data.config as KpiMaturity, revision: data.revision as number };
  }
  if (!followup) return commit();
  if (!id || revision == null) throw failure({ code: '22023' });
  const { progress, occurredOn, note } = validateQhsePolicyObjectiveUpdateDraft({
    ...followup, objectiveId: id, expectedRevision: revision,
  });
  return withQhsePolicyUploads(client, id, followup.files, (uploadIds) => commit({ progress, occurredOn, note, uploadIds }));
}
