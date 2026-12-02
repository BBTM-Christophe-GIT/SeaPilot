import { LIFTING_CATEGORY_CONTROL_CODES, type LiftingControlPoint } from './liftingControls';
import './liftingCategoryControlsEditor.css';

interface LiftingCategoryControlsEditorProps {
  categoryLabel: string;
  points: LiftingControlPoint[];
  onChange: (points: LiftingControlPoint[]) => void;
  disabled?: boolean;
}

export function LiftingCategoryControlsEditor({
  categoryLabel,
  points,
  onChange,
  disabled = false,
}: LiftingCategoryControlsEditorProps) {
  function updatePoint(code: LiftingControlPoint['code'], current: LiftingControlPoint | undefined, label: 'fr' | 'en', value: string) {
    const point = { code, fr: '', ...current, [label]: value };
    const remaining = points.filter((entry) => entry.code !== code);
    onChange(point.fr || point.en ? [...remaining, point] : remaining);
  }

  return (
    <fieldset aria-label={`Points de contrôle pour ${categoryLabel}`} className="lifting-category-controls-editor" disabled={disabled}>
      <ul className="lifting-category-controls-editor__points">
        {LIFTING_CATEGORY_CONTROL_CODES.map((code) => {
          const point = points.find((entry) => entry.code === code);
          return <li key={code} className="lifting-category-controls-editor__point">
            <strong className="lifting-category-controls-editor__code">{code}</strong>
            <label>
              Libellé français
              <textarea
                aria-label={`Libellé français du point ${code}`}
                aria-required={Boolean(point?.en?.trim())}
                maxLength={500}
                rows={2}
                value={point?.fr ?? ''}
                onChange={(event) => updatePoint(code, point, 'fr', event.currentTarget.value)}
              />
            </label>
            <label>
              Libellé anglais
              <textarea
                aria-label={`Libellé anglais du point ${code}`}
                aria-required={Boolean(point?.fr.trim())}
                lang="en"
                maxLength={500}
                rows={2}
                value={point?.en ?? ''}
                onChange={(event) => updatePoint(code, point, 'en', event.currentTarget.value)}
              />
            </label>
          </li>;
        })}
      </ul>
    </fieldset>
  );
}
