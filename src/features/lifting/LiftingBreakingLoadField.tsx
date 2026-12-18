import { useId } from 'react';
import { isCustomLiftingCategory } from './liftingControls';
import type { BridleRating } from './liftingModel';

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

export function LiftingBridleLoadFields({ category, rating, hasRating, onChange }: {
  category?: string;
  hasRating: boolean;
  rating: Partial<BridleRating>;
  onChange: (value: BridleRating) => void;
}) {
  const loadHint = useId();
  const angleHint = useId();
  const { bridle_mbl_tonnes: load = null, bridle_mbl_angle_deg: angle = null } = rating;
  if (category !== 'SH' && !isCustomLiftingCategory(category)) return null;

  return <details key={category} className="lifting-span lifting-bridle-rating" open={category === 'SH' || hasRating}>
    <summary>Manille de jonction · Patte d’oie</summary>
    <div className="lifting-form-grid">
      <div>
        <label>Charge de rupture à deux brins (tf)
          <input type="number" step="any" min="0" inputMode="decimal" aria-describedby={loadHint}
            placeholder="Non renseignée" value={load ?? ''}
            onChange={({ currentTarget: field }) => {
              field.setCustomValidity(field.valueAsNumber <= 0 ? 'La charge doit être supérieure à zéro.' : '');
              onChange({ bridle_mbl_tonnes: field.value ? field.valueAsNumber : null, bridle_mbl_angle_deg: angle });
            }} />
        </label>
        <small id={loadHint} className="lifting-muted">Saisissez la résultante des deux brins donnée par le fabricant. Laissez vide si elle est inconnue.</small>
      </div>
      <div>
        <label>Angle maximal entre les brins (°)
          <input type="number" step="any" min="0" max="180" inputMode="decimal" aria-describedby={angleHint}
            placeholder="Selon le fabricant" value={load === null ? '' : angle ?? ''} disabled={load === null}
            onChange={({ currentTarget: field }) => {
              field.setCustomValidity(field.valueAsNumber <= 0 || field.valueAsNumber >= 180 ? 'L’angle doit être supérieur à 0° et inférieur à 180°.' : '');
              onChange({ bridle_mbl_tonnes: load, bridle_mbl_angle_deg: field.value ? field.valueAsNumber : null });
            }} />
        </label>
        <small id={angleHint} className="lifting-muted">Laissez vide uniquement si le fabricant autorise cette valeur sans restriction d’angle.</small>
      </div>
    </div>
  </details>;
}
