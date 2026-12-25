export type SeaOperationUkcLevel = 'danger' | 'warning' | 'success';

export interface SeaOperationUkcAssessment {
  level: SeaOperationUkcLevel;
  valueMeters: number;
  draftMeters: number;
  formattedValue: string;
  label: string;
  tooltip: string;
}

const metres = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 20 });
const requiredDepthFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 12 });

/** Same admissible range as the Navires draft_m field. */
export function isVesselDraftMeters(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 50;
}

export function seaOperationRequiredDepthMeters(draftMeters: number | null | undefined): number | undefined {
  return isVesselDraftMeters(draftMeters) ? draftMeters + 2 : undefined;
}

export function formatSeaOperationRequiredDepth(depthMeters: number): string {
  return `Profondeur requise > ${requiredDepthFormat.format(depthMeters)} m`;
}

export function seaOperationUkcGuidance(draftMeters: number): string {
  const requiredDepth = seaOperationRequiredDepthMeters(draftMeters);
  if (requiredDepth === undefined) return '';
  const limit = requiredDepthFormat.format(requiredDepth);
  return `Le repère de profondeur requise (> ${limit} m, tirant d’eau + 2 m) concerne la hauteur d’eau totale. ` +
    `Les couleurs portent sur l’UKC, la marge restante sous la quille après déduction du tirant d’eau. ` +
    `Rouge jusqu’à ${metres.format(draftMeters)} m inclus, orange jusqu’à ${limit} m inclus, vert au-delà de ${limit} m d’UKC ` +
    `(profondeur > ${requiredDepthFormat.format(requiredDepth + draftMeters)} m). La décision revient au Capitaine.`;
}

/** Historical annotations remain plain text; never classify a partially parsed value. */
export function seaOperationUkcMeters(value: string, fromModel = false): number | undefined {
  // String(estimate.ukcMeters) can use exponential notation close to zero.
  if (fromModel && value.includes('e')) {
    const modelValue = Number(value);
    if (Number.isFinite(modelValue) && String(modelValue) === value) return modelValue;
  }
  const match = /^([+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+))\s*(?:m|mètres?)?$/iu.exec(value.trim());
  if (!match) return undefined;
  const parsed = Number(match[1].replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function isNegativeSeaOperationUkc(value: string, fromModel = false): boolean {
  return (seaOperationUkcMeters(value, fromModel) ?? 0) < 0;
}

/** User-defined display bands; this assessment never changes the captain's GO / NO GO. */
export function assessSeaOperationUkc(value: string, draftMeters: unknown, fromModel = false): SeaOperationUkcAssessment | undefined {
  const valueMeters = seaOperationUkcMeters(value, fromModel);
  if (valueMeters === undefined || !isVesselDraftMeters(draftMeters)) return undefined;
  const level = valueMeters <= draftMeters ? 'danger' : valueMeters <= draftMeters + 2 ? 'warning' : 'success';
  const label = level === 'danger' ? 'UKC inférieure ou égale au tirant d’eau'
    : level === 'warning' ? 'UKC supérieure au tirant d’eau, jusqu’à +2 m inclus'
      : 'UKC supérieure au tirant d’eau +2 m';
  // Keep the entered precision: rounding a value just above a boundary could
  // otherwise show "4 m" in green while exactly 4 m belongs to orange.
  const formattedValue = `${value.trim().replace(/\s*(?:m|mètres?)$/iu, '').trim().replace('.', ',')} m`;
  return { level, valueMeters, draftMeters, formattedValue, label,
    tooltip: `${label}. UKC : ${formattedValue} ; tirant d’eau de référence : ${metres.format(draftMeters)} m. Comparaison indicative selon les seuils définis, sans validation de l’appareillage. ${seaOperationUkcGuidance(draftMeters)}` };
}
