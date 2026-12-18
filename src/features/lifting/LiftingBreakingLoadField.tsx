import { useId, useState } from 'react';
import {
  convertBreakingLoad, displayLoad, formatBreakingLoad, formatWorkingLoad, formatWorkingTonnes,
  type BreakingLoadUnit, type LiftingItem, type LiftingRatings,
} from './liftingModel';

function roundingNote(value: number | null) {
  if (value == null || value <= 0 || Number.isInteger(value)) return;
  return `CMU saisie · ${String(value).replace('.', ',')} t. Affichage arrondi.`;
}

export function LiftingWorkingLoad({ item, empty = '—' }: { item: LiftingItem; empty?: string }) {
  return <strong title={roundingNote(item.swl_tonnes)}>{formatWorkingLoad(item) || empty}</strong>;
}

export function LiftingBreakingLoadField({ swl, onSwlChange, ratings, onChange }: {
  swl: number | null;
  onSwlChange?: (swl: number | null) => void;
  ratings: Partial<LiftingRatings>;
  onChange: (patch: Partial<LiftingRatings>) => void;
}) {
  const hint = useId();
  const loadId = useId();
  const [unit, setUnit] = useState<BreakingLoadUnit>('tf');
  const [editingSwl, setEditingSwl] = useState(false);
  const [typed, setTyped] = useState<string>();
  const { length_m: length, mbl_tonnes: mbl } = ratings;
  // Unit changes never reparse a rounded display value.
  const load = convertBreakingLoad(mbl, 'tf', unit);
  const note = roundingNote(swl);
  const label = formatWorkingTonnes(swl);
  // Preserve the exact CMU for editing and validation. Show "< 1 t" instead of a misleading zero.
  const showExact = editingSwl || (swl != null && swl < 0.001);
  const restingValue = swl != null && swl >= 0.5 ? Math.round(swl) : '';
  const conversion = unit === 'kN' && mbl != null ? `CRM en tonnes-force · ${formatBreakingLoad(mbl)}.` : '';
  return <>
    <label>Longueur (m)
      <input type="number" step="any" min="0" max="100000" inputMode="decimal" value={length ?? ''}
        placeholder="Non renseignée" onChange={({ currentTarget: field }) => {
          field.setCustomValidity(field.valueAsNumber <= 0 ? 'La longueur doit être supérieure à zéro.' : '');
          onChange({ length_m: field.value ? field.valueAsNumber : null });
        }} />
    </label>
    <label className="lifting-working">CMU (tonnes)
      <input type="number" readOnly={!onSwlChange} min="0.001" step="any" inputMode="decimal"
        value={showExact ? swl ?? '' : restingValue} placeholder={label || 'Non renseignée'}
        title={note} aria-valuetext={showExact ? undefined : label || undefined} aria-describedby={note ? hint : undefined}
        onFocus={() => setEditingSwl(true)} onBlur={() => setEditingSwl(false)}
        onChange={({ currentTarget: field }) => onSwlChange?.(field.value ? field.valueAsNumber : null)} />
    </label>
    <div className="lifting-breaking">
      <label htmlFor={loadId}>Charge de rupture minimale (CRM / MBL, {unit})</label>
      <input id={loadId} type="number" min="0" step="any" inputMode="decimal"
        aria-describedby={conversion ? hint : undefined} placeholder="Non renseignée"
        value={typed ?? (load == null ? '' : displayLoad(load))}
        onChange={({ currentTarget: field }) => {
          const tf = convertBreakingLoad(field.valueAsNumber, unit, 'tf');
          field.setCustomValidity(field.value && tf == null ? 'La charge doit être supérieure à zéro.' : '');
          setTyped(field.value || undefined);
          onChange({ mbl_tonnes: tf });
        }} />
      <select aria-label="Unité de la CRM" value={unit} onChange={({ currentTarget: field }) => {
        setUnit(field.value === 'kN' ? 'kN' : 'tf');
        if (mbl != null) setTyped(undefined);
      }}>
        <option value="tf">tf</option>
        <option value="kN">kN</option>
      </select>
    </div>
    {(note || conversion) && <small id={hint} className="lifting-muted lifting-span" aria-live="polite">
      {note} {conversion}
    </small>}
  </>;
}

export function LiftingItemRatings({ item }: { item: LiftingItem }) {
  return <div className="lifting-cmu">
    <div><span>CMU</span><LiftingWorkingLoad item={item} /></div>
    <div><span title="Charge de rupture minimale">MBL</span><strong>{formatBreakingLoad(item.mbl_tonnes) || '—'}</strong></div>
    {item.length_m != null && <div><span>Longueur</span><strong>{String(item.length_m).replace('.', ',')} m</strong></div>}
  </div>;
}
