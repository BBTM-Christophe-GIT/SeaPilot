import { useId, useState } from 'react';
import {
  convertBreakingLoad, displayLoad, estimatedBreakingLoad, estimatedWorkingLoad, formatBreakingLoad,
  formatWorkingTonnes, type BreakingLoadUnit, type LiftingItem, type LiftingRatings,
} from './liftingModel';

function roundingNote(value: number | null, estimated: boolean) {
  if (value == null || value <= 0 || Number.isInteger(value)) return;
  const exact = estimated ? displayLoad(value) : String(value);
  return `CMU ${estimated ? 'estimée' : 'saisie'} · ${exact.replace('.', ',')} t. Affichage arrondi.`;
}

export function LiftingWorkingLoad({ item, empty = '—' }: { item: LiftingItem; empty?: string }) {
  const working = item.swl_tonnes ?? estimatedWorkingLoad(item.mbl_tonnes, item.mbl_factor);
  return <strong title={roundingNote(working, item.swl_tonnes == null)}>{formatWorkingTonnes(working, item.swl_tonnes == null) || empty}</strong>;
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
  const [editing, setEditing] = useState<'swl' | 'mbl'>();
  const [typed, setTyped] = useState<string>();
  const { length_m: length, mbl_factor: factor = 5, mbl_tonnes: manual } = ratings;
  // Only documented loads are saved. Unit changes never reparse a rounded display value.
  const estimatedMbl = estimatedBreakingLoad(swl, factor);
  const estimatedSwl = estimatedWorkingLoad(manual, factor);
  const load = convertBreakingLoad(manual ?? estimatedMbl, 'tf', unit);
  const working = swl ?? estimatedSwl;
  const note = roundingNote(working, swl == null);
  const label = formatWorkingTonnes(working, swl == null);
  // Keep the numeric input precise while editing, including invalid values for native validation.
  // Loads below half a tonne use the "< 1 t" label in the placeholder rather than a misleading zero.
  const showExact = editing === 'swl' || (swl != null && swl < 0.001);
  const restingValue = working != null && working >= 0.5 ? Math.round(working) : '';
  const editingValue = swl ?? (!onSwlChange && working != null ? displayLoad(working) : '');
  const placeholder = showExact && working != null ? displayLoad(working).replace('.', ',') : label;
  const breaking = load == null ? '' : displayLoad(load);
  const both = manual != null && swl != null;
  const conversion = unit === 'kN' && manual != null && manual > 0 ? `CRM en tonnes-force · ${formatBreakingLoad(manual)}. ` : '';
  return <>
    <label>Longueur (m)
      <input type="number" step="any" min="0" max="100000" inputMode="decimal" value={length ?? ''}
        placeholder="Non renseignée" onChange={({ currentTarget: field }) => {
          field.setCustomValidity(field.valueAsNumber <= 0 ? 'La longueur doit être supérieure à zéro.' : '');
          onChange({ length_m: field.value ? field.valueAsNumber : null });
        }} />
    </label>
    <label>Coefficient de sécurité
      <input type="number" min="1" step="any" required inputMode="decimal" value={Number.isFinite(factor) ? factor : ''}
        onChange={({ currentTarget: field }) => onChange({ mbl_factor: field.valueAsNumber })} />
    </label>
    <label className="lifting-working">CMU (tonnes)
      <input type="number" readOnly={!onSwlChange} min={swl != null ? '0.001' : undefined} step="any"
        aria-describedby={hint} inputMode="decimal" value={showExact ? editingValue : restingValue}
        title={note} aria-valuetext={showExact ? undefined : label || undefined}
        placeholder={placeholder || 'Non renseignée'}
        onFocus={() => setEditing('swl')} onBlur={() => setEditing(undefined)}
        onChange={({ currentTarget: field }) => onSwlChange?.(field.value ? field.valueAsNumber : null)} />
    </label>
    <div className="lifting-breaking">
      <label htmlFor={loadId}>Charge de rupture minimale (CRM / MBL, {unit})</label>
      <input id={loadId} type="number" min="0" step="any" inputMode="decimal" aria-describedby={hint}
        placeholder={breaking.replace('.', ',') || 'Non renseignée'}
        value={typed ?? (editing === 'mbl' && manual == null ? '' : breaking)}
        onFocus={() => setEditing('mbl')} onBlur={() => setEditing(undefined)}
        onChange={({ currentTarget: field }) => {
          const tf = convertBreakingLoad(field.valueAsNumber, unit, 'tf');
          field.setCustomValidity(field.value && tf == null ? 'La charge doit être supérieure à zéro.' : '');
          setTyped(field.value || undefined);
          onChange({ mbl_tonnes: tf });
        }} />
      <select aria-label="Unité de la CRM" value={unit} onChange={({ currentTarget: field }) => {
        setUnit(field.value === 'kN' ? 'kN' : 'tf');
        if (manual != null) setTyped(undefined);
      }}>
        <option value="tf">tf</option>
        <option value="kN">kN</option>
      </select>
    </div>
    <div className="lifting-rating-help lifting-span">
      <small id={hint} className="lifting-muted" aria-live="polite">
        {conversion}
        {!showExact && note && swl != null && note + ' '}
        {both ? 'Les deux valeurs saisies sont conservées.'
          : estimatedSwl != null ? `CMU estimée · CRM en tf ÷ ${String(factor).replace('.', ',')} = ${displayLoad(estimatedSwl).replace('.', ',')} t.${note && !showExact ? ' Affichage arrondi.' : ''} À vérifier sur le certificat.`
          : estimatedMbl != null ? `CRM estimée · CMU × ${String(factor).replace('.', ',')} = ${formatBreakingLoad(estimatedMbl)}. À vérifier sur le certificat.`
          : onSwlChange ? 'Renseignez la CMU ou la CRM pour estimer l’autre valeur.' : 'Saisissez la CRM du nouveau matériel.'}
      </small>
      {both && onSwlChange && <button type="button" className="sp-button sp-button--secondary"
        disabled={estimatedSwl == null} onClick={() => onSwlChange(null)}>Recalculer la CMU</button>}
      {both && <button type="button" className="sp-button sp-button--secondary" disabled={estimatedMbl == null}
        onClick={() => { setTyped(undefined); onChange({ mbl_tonnes: null }); }}>Recalculer la CRM</button>}
    </div>
  </>;
}

export function LiftingItemRatings({ item }: { item: LiftingItem }) {
  const mbl = item.mbl_tonnes ?? estimatedBreakingLoad(item.swl_tonnes, item.mbl_factor);
  const estimated = mbl != null && item.mbl_tonnes == null;
  return <div className="lifting-cmu">
    <div><span>{item.mbl_tonnes != null && item.swl_tonnes == null ? 'CMU estimée' : 'CMU'}</span><LiftingWorkingLoad item={item} /></div>
    <div><span title="Charge de rupture minimale">{estimated ? 'MBL estimée' : 'MBL'}</span><strong>{formatBreakingLoad(mbl) || '—'}</strong></div>
    {item.length_m != null && <div><span>Longueur</span><strong>{String(item.length_m).replace('.', ',')} m</strong></div>}
  </div>;
}
