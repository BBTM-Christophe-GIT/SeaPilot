import { useEffect, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { planBreaking } from './towingStrength';
import { junctionParts } from './towingJunction';
import { decimal } from './towingLayout';
import { bridleAngle, bridleError, bridleLimitExceeded, type Bridle, type Equipment, type Marker } from './towingPlanModel';
import { markerLabel, symbolLabel, useSymbolDesigns } from './towingSymbolCatalog';
import './towingBridleCard.css';

interface CardProps {
  rows: Marker[];
  angle: number;
  manual?: number;
  onAngle: (value?: number) => void;
  onBridle: (value: Bridle) => void;
  onValidityChange?: (valid: boolean) => void;
}

interface FieldProps {
  row: Marker;
  onChange: (value: Bridle) => void;
  onValidityChange?: (valid: boolean) => void;
  compact?: boolean;
}

const degrees = (value: number) => value.toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + '°';
const text = (value?: number) => String(value ?? '').replace('.', ',');
const number = (value: string) => !value ? undefined
  : /^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(value) ? Number(value.replace(',', '.')) : NaN;

type Values = { length: string; spacing: string; limit: string };

function dimensions(values: Values, saved?: Bridle): Bridle {
  // A historical unequal pair stays untouched until a common length is entered.
  const length = number(values.length);
  const legacy = length === undefined && saved && saved.port !== saved.starboard;
  return { port: legacy ? saved.port : length, starboard: legacy ? saved.starboard : length,
    spacing: number(values.spacing), limit: number(values.limit) };
}

export function TowingBridleFields({ row, onChange, onValidityChange, compact }: FieldProps) {
  const saved = row.bridle;
  const legacy = !!saved && saved.port !== saved.starboard;
  // Retain partial decimal input locally. The plan and PDF receive only a valid triangle.
  const [draft, setDraft] = useState<{ source?: Bridle; values: Values }>();
  const values = draft && draft.source === saved ? draft.values
    : { length: legacy ? '' : text(saved?.port), spacing: text(saved?.spacing), limit: text(saved?.limit) };
  const candidate = { ...row, bridle: dimensions(values, saved) };
  const error = bridleError(candidate);
  const angle = bridleAngle(candidate);
  const exceeded = bridleLimitExceeded(candidate);
  const valid = !error;

  useEffect(() => {
    onValidityChange?.(valid);
    return () => { if (!valid) onValidityChange?.(true); };
  }, [valid, onValidityChange]);

  function field(key: keyof Values, label: string) {
    return <label>{label}
      <input type="text" inputMode="decimal" maxLength={14} placeholder={compact ? '—' : 'Non renseigné'}
        disabled={key === 'spacing' && legacy} value={values[key]} onChange={event => {
          const next = { ...values, [key]: event.target.value.trim() };
          const bridle = dimensions(next, saved);
          const invalid = bridleError({ ...row, bridle });
          setDraft({ source: invalid ? saved : bridle, values: next });
          if (!invalid) onChange(bridle);
        }}/>
    </label>;
  }
  const fields = <>
    {legacy && <small className="tp-caution">Ancienne version · Bâbord {text(saved.port)} m · Tribord {text(saved.starboard)} m.
      Saisissez une longueur commune pour les remplacer.</small>}
    <div className={compact ? 'tp-bridle-measures' : 'tp-dimensions'}>
      {field('length', compact ? 'Longueur des brins (m)' : 'Longueur de chaque brin (m)')}
      {field('spacing', compact ? 'Écartement (m)' : 'Écartement des points de connexion (m)')}
      {!compact && field('limit', 'Limite du montage (°, facultative)')}
    </div>
    {error ? <span className="tp-caution" role="alert">{error}</span> :
      <div className="tp-bridle-result" role="status">
        <strong className={exceeded ? 'tp-caution' : ''}>{compact ? 'Angle calculé' : 'Angle inclus'} · {angle == null ? 'Non renseigné' : degrees(angle)}
          {exceeded && ' · Limite dépassée'}</strong>
        {angle != null && !legacy && <span>{degrees(angle / 2)} de chaque côté de l’axe</span>}
        {!compact && angle != null && !values.limit && <span>Limite à vérifier</span>}
      </div>}
  </>;
  return compact ? fields : <fieldset className="tp-geometry">
    <legend>Angle au sommet de la patte d’oie</legend>
    {fields}
    <small>Les deux brins ont la même longueur. Mesurez un brin tendu du sommet à sa connexion, puis la distance entre les deux connexions. Utilisez la limite documentée pour ce montage.</small>
  </fieldset>;
}

function Composition({ rows }: { rows: Marker[] }) {
  const designs = useSymbolDesigns();
  const { bridle, port, starboard, plate, portPin, starboardPin, outlet } = junctionParts(rows);
  const pins = [portPin, starboardPin, outlet].filter((pin): pin is Marker => !!pin);
  function leg(index: number, item?: Equipment) {
    const kind = bridle.legSymbols?.[index];
    return [kind ? symbolLabel(kind, designs) : item?.description || 'À définir', item?.reference].filter(Boolean).join(' · ');
  }
  const fittings = [plate ? markerLabel(plate, designs) : symbolLabel('plate', designs), ...plate?.items.map(item => item.reference) ?? [],
    pins.length ? pins.length + ' × ' + symbolLabel('shackle', designs) : '',
    pins.flatMap(pin => pin.items.map(item => item.reference)).join(' / ')];
  return <div role="group" aria-label="Composition de la patte d’oie" className="tp-bridle-parts">
    <span><b>Bâbord</b> · {leg(0, port)}</span>
    <span><b>Tribord</b> · {leg(1, starboard)}</span>
    <span>{fittings.filter(Boolean).join(' · ')}</span>
  </div>;
}

export function TowingBridleCard({ rows, angle, manual, onAngle, onBridle, onValidityChange }: CardProps) {
  const projected = planBreaking(rows[0]);
  const [typed, setTyped] = useState<string>();
  return <section className="tp-bridle-card" aria-label="Patte d’oie">
    <h3>Patte d’oie</h3>
    {projected && <small>CRM dans l’axe des deux brins · {projected}</small>}
    <Composition rows={rows}/>
    <TowingBridleFields compact row={rows[0]} onChange={onBridle} onValidityChange={onValidityChange}/>
    <div className="tp-bridle-opening">
      <label>Ouverture du dessin (°)
        <input aria-label="Ouverture du dessin" type="range" min="1" max="179" step="any" value={angle}
          onChange={e => onAngle(decimal(e.target.valueAsNumber))}/>
      </label>
      <div className="tp-angle-controls">
        <button type="button" className="sp-button sp-button--secondary" aria-label="Diminuer de 1°"
          onClick={() => onAngle(Math.max(1, decimal(angle - 1)))}><Minus size={15}/></button>
        <input type="number" step="any" min="1" max="179" inputMode="decimal" required aria-label="Angle graphique en degrés"
          value={typed ?? angle} onChange={event => {
            const { value, valueAsNumber } = event.currentTarget;
            setTyped(value);
            if (valueAsNumber >= 1 && valueAsNumber <= 179) onAngle(valueAsNumber);
          }} onBlur={() => setTyped(undefined)}/>
        <button type="button" className="sp-button sp-button--secondary" aria-label="Augmenter de 1°"
          onClick={() => onAngle(Math.min(179, decimal(angle + 1)))}><Plus size={15}/></button>
        <button type="button" className="sp-button sp-button--secondary" disabled={manual === undefined}
          aria-label="Ouverture automatique" title="Ouverture automatique" onClick={() => onAngle(undefined)}>Auto</button>
      </div>
    </div>
  </section>;
}
