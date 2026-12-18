import type { TowingDraft } from './towingPlanModel';
import { trainStrength } from './towingStrength';

function tonnesLabel(tf: number) {
  if (tf < .01) return '< 0,01 tf';
  // Truncate the decimal representation, avoiding e.g. floor(1.15 * 100) = 114.
  const [whole, fraction = ''] = String(tf).split('.');
  const truncated = tf >= 1e15 ? tf : Number(whole + '.' + fraction.slice(0, 2));
  return truncated.toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' tf';
}

export function strengthLabels(plan: TowingDraft) {
  return [plan.markers, ...plan.extraLines ?? []].map((rows, i) => {
    const result = trainStrength(rows);
    const line = 'Ligne ' + String(i + 1).padStart(2, '0');
    // Keep the displayed estimate below or equal to the computed threshold.
    const value = result.tonnes == null ? 'Indisponible' : tonnesLabel(result.tonnes);
    return { line, value, note: result.reason ?? 'Limité par ' + result.weakest };
  });
}
