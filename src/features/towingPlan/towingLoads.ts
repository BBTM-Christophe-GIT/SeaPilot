import { convertBreakingLoad, displayLoad, estimatedBreakingLoad, estimatedWorkingLoad, formatWorkingTonnes } from '../lifting/liftingModel';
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
  // Empty string requests automatic calculation instead of the registry value.
  breaking?: string;
  factor?: number;
}

export function validAdjustment(value?: LoadAdjustment) {
  return value === undefined || (!!value && typeof value === 'object' && !Array.isArray(value)
    && (value.factor === undefined || (Number.isFinite(value.factor) && value.factor >= 1))
    && (value.capacity === undefined || typeof value.capacity === 'string')
    && (value.breaking === undefined || typeof value.breaking === 'string'));
}

// Source fields stay immutable for export checks. Adjustments belong to the
// saved plan only and apply separately to the two items of a single marker.
export function componentLoad(row: Marker, item?: Equipment) {
  const explicitCapacity = item?.adjustment?.capacity ?? (row.capacity || item?.swl || '');
  const factor = item?.adjustment?.factor ?? row.factor ?? item?.factor ?? 5;
  const specific = row.junction && item?.bridleMbl != null ? forceLabel(item.bridleMbl, 'tf') : '';
  const input = item?.adjustment?.breaking ?? (specific || item?.mbl || (!item || row.items.length === 1 ? row.breaking : ''));
  // Only derive a missing value from the explicit opposite field. Neither
  // a winch brake nor a projected pair of legs is an individual rating.
  const component = row.symbol !== 'winch' && (row.symbol !== 'bridle' || !!item);
  const computed = component ? estimatedBreakingLoad(swlTonnes(explicitCapacity), factor) : null;
  const working = component ? estimatedWorkingLoad(tonnesForce(input), factor) : null;
  const automatic = !input && computed != null;
  const estimatedCapacity = !explicitCapacity && working != null;
  const capacity = explicitCapacity || forceLabel(working, 't');
  const breaking = input || forceLabel(computed, 'tf');
  return { capacity, factor, breaking, automatic, estimatedCapacity, computed, working };
}

// Compact French labels for display only. Keep the unrounded source in the
// saved plan, including older kN entries, for the strength calculation.
export function planForce(value: string, unit: 't' | 'tf', digits = 3) {
  const number = unit === 't' ? swlTonnes(value) : tonnesForce(value);
  return number == null ? value : displayLoad(number, digits).replace('.', ',') + ' ' + unit;
}

export function loadLabel(row: Marker, item?: Equipment) {
  const { breaking, automatic } = componentLoad(row, item);
  return (automatic ? '≈ ' : '') + planForce(breaking, 'tf');
}

export function capacityLabel(row: Marker, item?: Equipment) {
  const { capacity, estimatedCapacity } = componentLoad(row, item);
  return formatWorkingTonnes(swlTonnes(capacity), estimatedCapacity) || capacity;
}
