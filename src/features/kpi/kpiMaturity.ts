import type { SupabaseClient } from '@supabase/supabase-js';

export type KpiMaturityLevel = { id: string; label: string; threshold: number };
export type KpiMaturityTask = {
  id: string;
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
  for (const row of input.tasks) {
    if (!exactFields(row, ['id', 'processId', 'section', 'category', 'task', 'pilot', 'goals', 'done'])
      || !isId(row.id) || tasks.has(row.id) || !isId(row.processId) || typeof row.task !== 'string'
      || typeof row.section !== 'string' || typeof row.category !== 'string' || typeof row.pilot !== 'string'
      || !validCells(row.goals) || !validCells(row.done)) return false;
    if (!row.task.trim() && (!row.category.trim() || row.goals.length || row.done.length)) return false;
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
  let label = total ? 'Niveau non atteint' : 'Non évalué';
  for (const level of config.levels) {
    const count = counts.get(level.id)!;
    if (!count.total) continue;
    if (100 * count.done / count.total < level.threshold) break;
    label = level.label;
  }
  return { label, done, total };
}

function failure(error: { code?: string }) {
  let message = 'Impossible d’accéder à la matrice de maturité. Réessayez.';
  if (error.code === '42501') message = 'Votre profil ne permet pas cette opération sur la matrice de maturité.';
  if (error.code === '40001') message = 'La matrice de maturité a été modifiée entre-temps. Actualisez la page avant de réessayer.';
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
