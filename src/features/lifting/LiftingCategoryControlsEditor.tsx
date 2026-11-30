import { useRef } from 'react';
import { Plus, X } from 'lucide-react';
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
  const addButton = useRef<HTMLButtonElement>(null);
  const nextFocus = useRef<{ code: LiftingControlPoint['code']; field: 'code' | 'french' } | null>(null);
  const unusedCodes = LIFTING_CATEGORY_CONTROL_CODES.filter((code) => !points.some((point) => point.code === code));

  function updatePoint(code: LiftingControlPoint['code'], update: Partial<LiftingControlPoint>) {
    onChange(points.map((point) => point.code === code ? { ...point, ...update } : point));
  }

  function addPoint() {
    const [code] = unusedCodes;
    if (!code) return;
    nextFocus.current = { code, field: 'french' };
    onChange([...points, { code, fr: '' }]);
  }

  function removePoint(code: LiftingControlPoint['code']) {
    const remaining = points.filter((point) => point.code !== code);
    if (unusedCodes.length) addButton.current?.focus();
    else if (remaining[0]) nextFocus.current = { code: remaining[0].code, field: 'code' };
    onChange(remaining);
  }

  function focusPoint(element: HTMLElement | null, code: LiftingControlPoint['code'], field: 'code' | 'french') {
    if (element && nextFocus.current?.code === code && nextFocus.current.field === field) {
      nextFocus.current = null;
      element.focus();
    }
  }

  return (
    <fieldset aria-label={`Points de contrôle pour ${categoryLabel}`} className="lifting-category-controls-editor" disabled={disabled}>
      {points.length > 0 && <ul className="lifting-category-controls-editor__points">
        {points.map((point) => (
          <li key={point.code} className="lifting-category-controls-editor__point">
            <label className="lifting-category-controls-editor__code">
              Code
              <select
                aria-label={`Code du point ${point.code}`}
                ref={(element) => focusPoint(element, point.code, 'code')}
                value={point.code}
                onChange={(event) => {
                  const code = unusedCodes.find((candidate) => candidate === event.currentTarget.value);
                  if (!code) return;
                  nextFocus.current = { code, field: 'code' };
                  updatePoint(point.code, { code });
                }}
              >
                {LIFTING_CATEGORY_CONTROL_CODES
                  .filter((code) => code === point.code || unusedCodes.includes(code))
                  .map((code) => <option key={code} value={code}>{code}</option>)}
              </select>
            </label>
            <label className="lifting-category-controls-editor__french">
              Libellé français
              <textarea
                aria-label={`Libellé français du point ${point.code}`}
                aria-required="true"
                maxLength={500}
                ref={(element) => focusPoint(element, point.code, 'french')}
                rows={2}
                value={point.fr}
                onChange={(event) => updatePoint(point.code, { fr: event.currentTarget.value })}
              />
            </label>
            <label className="lifting-category-controls-editor__english">
              Anglais facultatif
              <textarea
                aria-label={`Anglais facultatif du point ${point.code}`}
                lang="en"
                maxLength={500}
                rows={2}
                value={point.en ?? ''}
                onChange={(event) => updatePoint(point.code, { en: event.currentTarget.value })}
              />
            </label>
            <button
              aria-label={`Retirer le point ${point.code}`}
              className="sp-button sp-button--secondary lifting-category-controls-editor__remove"
              onClick={() => removePoint(point.code)}
              type="button"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>}
      <button
        className="sp-button sp-button--secondary"
        disabled={!unusedCodes.length}
        onClick={addPoint}
        ref={addButton}
        type="button"
      >
        <Plus size={16} aria-hidden="true" />
        Ajouter un point de contrôle
      </button>
    </fieldset>
  );
}
