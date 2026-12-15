import type { SupabaseClient } from '@supabase/supabase-js';
import type { ModuleKey } from '../permissions/moduleAccess';
import type { RoleKey } from '../permissions/roles';
import type { ProcessPerformance, ProcessPerformanceCriterion } from './processPerformance';
import type { ProcessPerformanceDashboard } from './processPerformanceQueries';

// CNAM 2024, NAF 5010Z + 5020Z, all CTN. Keep in sync with radar_safety_scores.
// The denominator is pooled exposure, not a mean of the two branches' rates.
export const MARITIME_REFERENCE = {
  tf: 57 * 1_000_000 / 13_482_800,
  tg: 3_774 * 1_000 / 13_482_800,
} as const;
type SafetyRates = { tf: number | null; tg: number | null };
type SafetyScores = { tfScore: number | null; tgScore: number | null };
const fmt = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 3 });

/** Reading the underlying HSE ledger in reports requires more rights than the ship's aggregate. */
export function canReadSafetyRates(roles: readonly RoleKey[], moduleKeys: readonly ModuleKey[]): boolean {
  return (moduleKeys.includes('kpi') || moduleKeys.includes('actionPlan'))
    && roles.some((role) => ['admin', 'direction', 'armement', 'capitaine'].includes(role));
}

export function safetyRateScore(rate: number | null, kind: keyof SafetyRates): number | null {
  if (rate === null || !Number.isFinite(rate) || rate < 0) return null;
  return Math.round(Math.max(0, 100 - 20 * rate / MARITIME_REFERENCE[kind]));
}

/** Apply the same weighting to a report snapshot and the privacy-preserving home RPC. */
export function withSafetyPerformance(processes: ProcessPerformance[], rates: SafetyRates | null): ProcessPerformance[] {
  return withScores(processes, rates && { tfScore: safetyRateScore(rates.tf, 'tf'), tgScore: safetyRateScore(rates.tg, 'tg') });
}

const registerKeys = ['emergencyExercises', 'lsa', 'pharmacy', 'chemicals'] as const;

function withScores(processes: ProcessPerformance[], scores: SafetyScores | null): ProcessPerformance[] {
  const registers = registerKeys.flatMap((key) => processes.filter((item) => item.key === key));
  if (!registers.length) return processes;
  const first = registers[0];
  const exercises = first.key === 'emergencyExercises' ? first : undefined;
  const { tfScore = null, tgScore = null } = scores || {};
  const criteria: ProcessPerformanceCriterion[] = registers.map(({ key, label, score, summary }) => ({
    id: key, label, score, detail: summary, weight: 20,
  }));
  if (exercises) {
    for (const kind of ['tf', 'tg'] as const) {
      const points = kind === 'tf' ? tfScore : tgScore;
      const label = kind === 'tf' ? 'Taux de fréquence (TF)' : 'Taux de gravité (TG)';
      const unit = kind === 'tf' ? 'accidents avec arrêt par million d’heures' : 'jours perdus pour 1 000 heures';
      criteria.push({ id: kind, label, score: points, weight: 10,
        detail: points === null ? 'Taux indisponible sur ce périmètre. Aucun point attribué ni retiré.'
          : `Cumul depuis janvier. Un taux nul vaut 100 %. Le repère maritime de ${fmt.format(MARITIME_REFERENCE[kind])} ${unit} vaut 80 %.` });
    }
  }
  const available = criteria.filter((item) => item.score !== null);
  const weight = available.reduce((sum, item) => sum + item.weight, 0);
  const unavailableSources = registers.flatMap((item) => item.unavailableSources);
  const score = !weight || unavailableSources.length ? null
    : Math.round(available.reduce((sum, item) => sum + item.score! * item.weight, 0) / weight);
  const order = { overdue: 0, unplanned: 1, in_progress: 2, planned: 3 };
  const tasks = registers.flatMap((item) => item.tasks).sort((a, b) => order[a.state] - order[b.state]
    || (a.dueOn || '9999').localeCompare(b.dueOn || '9999'));
  const summary = [
    exercises && tfScore === null && tgScore === null ? 'TF et TG indisponibles' : '',
    registers.length > 1 ? registers.map((item) => item.shortLabel).join(' · ') : first.summary,
    exercises && (tfScore !== null || tgScore !== null) ? 'TF / TG' : '',
  ].filter(Boolean).join(' · ');
  const safety: ProcessPerformance = {
    ...first, key: 'emergencyExercises', label: 'Sécurité', shortLabel: 'Sécurité', tasks, summary, score, unavailableSources,
    scopeNote: registers.length > 1 && exercises?.scopeNote ? 'Exercices · ' + exercises.scopeNote : first.scopeNote,
    criteria: criteria.map((item) => ({ ...item, weight: !weight || item.score === null ? 0 : Math.round(item.weight * 10000 / weight) / 100 })),
    safetyRegisters: registers.map(({ key, label, score, to, criteria }) => ({ key, label, score, to, criteria })),
  };
  return processes.flatMap((item) => item === first ? [safety] : registers.includes(item) ? [] : [item]);
}

function readScores(value: unknown): SafetyScores | null {
  if (!value || typeof value !== 'object') return null;
  const { tfScore, tgScore } = value as SafetyScores;
  const valid = (score: unknown) => score === null || (typeof score === 'number' && Number.isInteger(score) && score >= 0 && score <= 100);
  return valid(tfScore) && valid(tgScore) ? { tfScore, tgScore } : null;
}

/** Only normalized, rounded scores cross the RPC boundary, even for an assigned sailor. */
export async function fetchSafetyScores(client: SupabaseClient, details: ProcessPerformanceDashboard, office: boolean) {
  if (!details.processes.some(({ key }) => key === 'emergencyExercises')) return {};
  // The aggregate of multiple assignments must not vary with the tabs already opened.
  const ids = new Set(details.entities.filter((entity) => !office || entity.processesLoaded).map((entity) => entity.id));
  if (details.singleVesselId) ids.add(details.singleVesselId);
  if (!office && !ids.size) return {};
  try {
    const { data, error } = await client.rpc('radar_safety_scores', { target_vessel_ids: [...ids] });
    if (!error && data && typeof data === 'object') return data as Record<string, unknown>;
  } catch { /* Older servers still provide exercise coverage. Never infer zero accidents. */ }
  return {};
}

export function withDashboardSafety(dashboard: ProcessPerformanceDashboard, scores: Record<string, unknown>): ProcessPerformanceDashboard {
  return { ...dashboard,
    processes: withScores(dashboard.processes, readScores(scores[dashboard.singleVesselId ?? 'scope'])),
    entities: dashboard.entities.map((entity) => entity.processesLoaded
      ? { ...entity, processes: withScores(entity.processes, readScores(scores[entity.id])) } : entity),
  };
}
