import { useId, useRef, useState } from 'react';
import { estimatedBreakingLoad, formatBreakingLoad, type LiftingItem, type LiftingRatings } from './liftingModel';

export function LiftingBreakingLoadField({ swl, ratings, onChange }: {
  swl: number | null;
  ratings: Partial<LiftingRatings>;
  onChange: (patch: Partial<LiftingRatings>) => void;
}) {
  const hint = useId();
  const fieldRef = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState(false);
  const { length_m: length, mbl_factor: factor = 5, mbl_tonnes: manual } = ratings;
  const estimate = estimatedBreakingLoad(swl, factor);
  // Only an explicit manual value is submitted as a documented MBL.
  // Show the estimate as a placeholder while typing so it can be overwritten.
  const value = manual ?? (editing ? '' : estimate ?? '');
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
    <div>
      <label>Charge de rupture minimale (CRM / MBL, tf)
        <input ref={fieldRef} type="number" min="0" step="any" inputMode="decimal" aria-describedby={hint}
          placeholder={estimate == null ? 'Non renseignée' : String(estimate).replace('.', ',')} value={value}
          onFocus={() => setEditing(true)} onBlur={() => setEditing(false)}
          onChange={({ currentTarget: field }) => {
            field.setCustomValidity(field.valueAsNumber <= 0 ? 'La charge doit être supérieure à zéro.' : '');
            onChange({ mbl_tonnes: field.value ? field.valueAsNumber : null });
          }} />
      </label>
      <div className="lifting-rating-help">
        <small id={hint} className="lifting-muted" aria-live="polite">
          {manual != null ? 'Valeur saisie prioritaire.' : estimate != null
            ? `Estimation · CMU × ${String(factor).replace('.', ',')} = ${formatBreakingLoad(estimate)}. À vérifier sur le certificat.`
            : 'Renseignez la CMU pour une estimation ou saisissez la valeur documentée en tonnes-force.'}
        </small>
        {manual != null && <button type="button" className="sp-button sp-button--secondary"
          onClick={() => { fieldRef.current?.setCustomValidity(''); onChange({ mbl_tonnes: null }); }}>Calcul automatique</button>}
      </div>
    </div>
  </>;
}

export function LiftingItemRatings({ item }: { item: LiftingItem }) {
  const mbl = item.mbl_tonnes ?? estimatedBreakingLoad(item.swl_tonnes, item.mbl_factor);
  const estimated = mbl != null && item.mbl_tonnes == null;
  return <div className="lifting-cmu">
    <div><span>CMU</span><strong>{item.swl_tonnes == null ? '—' : `${String(item.swl_tonnes).replace('.', ',')} t`}</strong></div>
    <div><span title="Charge de rupture minimale">{estimated ? 'MBL estimée' : 'MBL'}</span><strong>{formatBreakingLoad(mbl) || '—'}</strong></div>
    {item.length_m != null && <div><span>Longueur</span><strong>{String(item.length_m).replace('.', ',')} m</strong></div>}
  </div>;
}
