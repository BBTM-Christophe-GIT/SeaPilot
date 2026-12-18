import { planLines, type TowingDraft } from './towingPlanModel';
import { tonnesLabel } from './towingLoads';
import { trainStrength } from './towingStrength';

export function strengthLabels(plan: TowingDraft) {
  return planLines(plan).map((rows, i) => {
    const result = trainStrength(rows);
    const line = 'Ligne ' + String(i + 1).padStart(2, '0');
    // Keep the displayed estimate below or equal to the computed threshold.
    const value = result.tonnes == null ? 'Indisponible' : tonnesLabel(result.tonnes);
    return { line, value, note: result.reason ?? 'Limité par ' + result.weakest };
  });
}
