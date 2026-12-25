import { convertBreakingLoad, displayLoad, formatWorkingTonnes } from '../lifting/liftingModel';
import type { Equipment, Marker } from './towingPlanModel';

// Registry snapshots use French decimal commas and narrow non-breaking spaces.
// Require force units even for manual values. A bare "t" is not explicit.
export function tonnesForce(raw: string) {
  const match = /^(\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d+)([.,]\d+)?[ \u00a0\u202f]*(tf|kN)$/.exec(raw.trim());
  if (!match) return;
  const n = Number(match[1].replace(/\s/g, '') + (match[2] ?? '').replace(',', '.'));
  return convertBreakingLoad(n, match[3] === 'kN' ? 'kN' : 'tf', 'tf') ?? undefined;
}

export function tonnesLabel(tf: number) {
  if (tf < .01) return '< 0,01 tf';
  // Truncate the decimal representation, avoiding e.g. floor(1.15 * 100) = 114.
  const [whole, fraction = ''] = String(tf).split('.');
  const truncated = tf >= 1e15 ? tf : Number(whole + '.' + fraction.slice(0, 2));
  return truncated.toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' tf';
}

export function forceLabel(value: number | null | undefined, unit: string) {
  return value == null ? '' : value.toLocaleString('fr-FR', { maximumSignificantDigits: 17 }) + ' ' + unit;
}

// Input without a unit is in the field's displayed units (t of SWL, tf of MBL).
export function withUnit(value: string, unit: 't' | 'tf') {
  const clean = value.trim();
  return /^\d+(?:[.,]\d+)?$/.test(clean) ? clean + ' ' + unit : clean;
}

export function swlTonnes(value: string) {
  return tonnesForce(withUnit(value, 't').replace(/(\d)\s*t$/, '$1 tf'));
}

export interface LoadAdjustment {
  capacity?: string;
  breaking?: string;
  breakingReason?: string;
}

export const MAX_BREAKING_REASON = 240;

export function validAdjustment(value?: LoadAdjustment) {
  return value === undefined || (!!value && typeof value === 'object' && !Array.isArray(value)
    && (value.capacity === undefined || typeof value.capacity === 'string')
    && (value.breaking === undefined || typeof value.breaking === 'string')
    && (value.breakingReason === undefined || typeof value.breakingReason === 'string' && value.breakingReason.length <= MAX_BREAKING_REASON));
}

function registryBreaking(row: Marker, item?: Equipment) {
  if (row.junction && item?.bridleMbl != null) return forceLabel(item.bridleMbl, 'tf');
  return item?.mbl || '';
}

// Source fields stay immutable for export checks. Adjustments belong to the
// saved plan only and apply separately to the two items of a single marker.
export function componentLoad(row: Marker, item?: Equipment) {
  const capacity = item?.adjustment?.capacity ?? (row.capacity || item?.swl || '');
  const breaking = item?.adjustment?.breaking ?? (registryBreaking(row, item) || (!item || row.items.length === 1 ? row.breaking : ''));
  return { capacity, breaking };
}

// Compare the saved registry snapshot with the plan entry before display rounding.
// As in trainStrength, the two-leg manufacturer limit and legacy marker load still apply.
export function breakingComparison(row: Marker, item: Equipment) {
  const registry = registryBreaking(row, item);
  const { breaking } = componentLoad(row, item);
  const baseline = tonnesForce(registry);
  const entered = tonnesForce(breaking);
  const increased = item.adjustment?.breaking != null && entered != null && baseline != null
    && entered - baseline > Number.EPSILON * Math.max(entered, baseline);
  const reason = increased ? item.adjustment?.breakingReason?.trim() : undefined;
  const limit = row.junction ? item.bridleMbl : tonnesForce(row.breaking);
  const capped = entered != null && limit != null && entered > limit;
  const retained = capped ? (row.junction ? registry : row.breaking) : breaking;
  const summary = [
    'CRM du registre ' + (registry || 'non renseignée'),
    ...(capped ? ['saisie ' + breaking] : []),
    'CRM retenue ' + (entered == null ? (breaking ? 'à vérifier' : 'non renseignée') : retained),
  ].join(' · ');
  const explanation = increased ? (reason ? 'Justification de la hausse · ' + reason : 'Hausse à justifier') : '';
  return { summary, increased, reason, explanation, needsReason: increased && !reason };
}

// Compact French labels for display only. Keep the unrounded source in the
// saved plan, including older kN entries, for the strength calculation.
export function planForce(value: string, unit: 't' | 'tf', digits = 3) {
  const number = unit === 't' ? swlTonnes(value) : tonnesForce(value);
  return number == null ? value : displayLoad(number, digits).replace('.', ',') + ' ' + unit;
}

export function loadLabel(row: Marker, item?: Equipment) {
  return planForce(componentLoad(row, item).breaking, 'tf');
}

export function capacityLabel(row: Marker, item?: Equipment) {
  const { capacity } = componentLoad(row, item);
  return formatWorkingTonnes(swlTonnes(capacity)) || capacity;
}
