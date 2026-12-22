import type { SupabaseClient } from '@supabase/supabase-js';

// Prices are integer euro cents. A null EM II price means it is not budgeted.
export const DEFAULT_TRAINING_COSTS = {
  cfbs: 140000, cgo: 80000, cro: 60000, em1: 20000, em2: null, em3: 200000,
} as const;
export type TrainingCostKey = keyof typeof DEFAULT_TRAINING_COSTS;
export type TrainingCosts = Record<TrainingCostKey, number | null>;
export interface TrainingCostSchedule {
  costs: TrainingCosts;
  revision: number;
}

export const TRAINING_COST_RULES = [
  {
    key: 'cfbs', code: 'CFBS', label: 'CFBS - Certificat de Formation de Base à la Sécurité',
    pattern: /\bcfbs\b|\bcertificat de formation de base\b|\bformation de base a la securite\b/,
  },
  {
    key: 'cgo', code: 'CGO', label: "CGO - Certificat Général d'Opérateur",
    pattern: /\bcgo\b|\bcertificat general d'operateur\b/,
  },
  {
    key: 'cro', code: 'CRO', label: "CRO - Certificat Restreint d'Opérateur",
    pattern: /\bcro\b|\bcertificat restreint d'operateur\b/,
  },
  {
    key: 'em1', code: 'EM I', label: 'Enseignement Médical de niveau I',
    pattern: /\b(?:enseignement medical de niveau|em) i\b/,
  },
  {
    key: 'em2', code: 'EM II', label: 'Enseignement Médical de niveau II',
    pattern: /\b(?:enseignement medical de niveau|em) ii\b/,
  },
  {
    key: 'em3', code: 'EM III', label: 'Enseignement Médical de niveau III',
    pattern: /\b(?:enseignement medical de niveau|em) iii\b/,
  },
] as const satisfies readonly { key: TrainingCostKey; code: string; label: string; pattern: RegExp }[];

export function parseTrainingCost(value: string): number | null {
  const match = /^(\d{1,6}|\d{1,3}[ \u00a0\u202f]\d{3})(?:[,.](\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  return Number(match[1].replace(/\s/g, '')) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

export function isTrainingCosts(value: unknown): value is TrainingCosts {
  if (!value || typeof value !== 'object' || Object.keys(value).length !== TRAINING_COST_RULES.length) return false;
  return TRAINING_COST_RULES.every(({ key }) => {
    const cents = (value as Record<string, unknown>)[key];
    return (key === 'em2' && cents === null)
      || (typeof cents === 'number' && Number.isSafeInteger(cents) && cents >= 0 && cents <= 99999999);
  });
}

function readSchedule(data: unknown, savedRevision?: number): TrainingCostSchedule {
  if (data && typeof data === 'object' && 'revision' in data && 'costs' in data) {
    const { revision, costs } = data;
    if (savedRevision === undefined && revision === 0 && costs === null) {
      return { costs: { ...DEFAULT_TRAINING_COSTS }, revision: 0 };
    }
    if (typeof revision === 'number' && Number.isSafeInteger(revision) && revision > 0
      && (savedRevision === undefined || revision === savedRevision) && isTrainingCosts(costs)) {
      return { costs, revision };
    }
  }
  throw new Error('Le barème des formations est incomplet. Rechargez les coûts.');
}

export async function loadTrainingCosts(client: SupabaseClient): Promise<TrainingCostSchedule> {
  const { data, error } = await client.rpc('get_hr_training_costs');
  if (error) throw new Error('Impossible de charger les coûts des formations. Réessayez.', { cause: error });
  return readSchedule(data);
}

export async function saveTrainingCosts(client: SupabaseClient, costs: TrainingCosts, expectedRevision: number): Promise<TrainingCostSchedule> {
  if (!isTrainingCosts(costs) || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
    throw new Error('Vérifiez les coûts des formations avant d’enregistrer.');
  }
  const { data, error } = await client.rpc('save_hr_training_costs', {
    p_costs: costs, p_expected_revision: expectedRevision,
  });
  if (error?.code === '40001') throw new Error('Les coûts ont changé. Rechargez-les avant d’enregistrer.', { cause: error });
  if (error) throw new Error('Impossible d’enregistrer les coûts. Réessayez.', { cause: error });
  return readSchedule(data, expectedRevision + 1);
}
