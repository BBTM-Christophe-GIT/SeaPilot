import { useId } from 'react';

export function LiftingBreakingLoadField({ value, onChange }: {
  value?: number | null;
  onChange: (value: number | null) => void;
}) {
  const hint = useId();
  return <div>
    <label>Charge de rupture minimale (MBL, tf)
      <input type="number" min="0.001" step="any" inputMode="decimal" aria-describedby={hint}
        placeholder="Non renseignée" value={value ?? ''}
        onChange={(event) => onChange(event.target.value ? event.target.valueAsNumber : null)} />
    </label>
    <small id={hint} className="lifting-muted">En tonnes-force, selon le certificat ou la fiche du fabricant. Laisser vide si inconnue.</small>
  </div>;
}
