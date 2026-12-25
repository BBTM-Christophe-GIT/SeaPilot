import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { Equipment, Marker } from './towingPlanModel';
import { breakingComparison, capacityLabel, componentLoad, MAX_BREAKING_REASON, planForce, swlTonnes, tonnesForce, withUnit, type LoadAdjustment } from './towingLoads';
import { planBreaking } from './towingStrength';

interface Props {
  row: Marker;
  onChange: (value: Marker) => void;
}

function ComponentFields({ row, item, onChange }: Props & { item?: Equipment }) {
  const { capacity, breaking } = componentLoad(row, item);
  const comparison = item && breakingComparison(row, item);
  const [draft, setDraft] = useState<{ field: 'capacity' | 'breaking'; text: string }>();
  const part = row.items.length > 1 && item
    ? ' · ' + (item.bridleSide === 'port' ? 'Bâbord' : item.bridleSide === 'starboard' ? 'Tribord' : 'N° ' + item.reference) : '';
  function adjust(patch: LoadAdjustment) {
    if (!item) return onChange({ ...row, ...patch });
    const adjustment = { ...item.adjustment, ...patch };
    if (patch.breaking != null && patch.breaking !== breaking) delete adjustment.breakingReason;
    const items = row.items.map(i => i === item ? { ...i, adjustment } : i);
    onChange({ ...row, items, ...(patch.breaking != null && { breaking: '' }), ...(patch.capacity != null && { capacity: '' }) });
  }
  function field(key: 'capacity' | 'breaking', label: string, value: string) {
    const unit = key === 'capacity' ? 't' : 'tf';
    const valid = !value || (key === 'capacity' ? swlTonnes(value) : tonnesForce(value));
    const precise = planForce(value, unit, 6);
    const display = key === 'capacity' ? capacityLabel(row, item) : precise;
    return <label>{label}{part}
      <input type="text" maxLength={24} placeholder={unit} value={draft?.field === key ? draft.text : display}
        title={display !== precise ? 'Avant arrondi · ' + precise : undefined}
        onFocus={event => {
          if (key === 'capacity') setDraft({ field: key, text: precise });
          event.currentTarget.select();
        }} aria-invalid={!valid} ref={input => { input?.setCustomValidity(valid ? '' : 'Saisissez une valeur positive en ' + unit + ' ou en kN.'); }} onBlur={() => setDraft(undefined)}
        onChange={event => {
          const text = event.target.value;
          const normalized = withUnit(text, unit);
          setDraft({ field: key, text });
          adjust({ [key]: normalized });
        }}/>
    </label>;
  }
  return <div className="tp-loads">
    <div className="tp-load-fields">
      {field('capacity', 'CMU / SWL', capacity)}
      {field('breaking', 'CRM / MBL', breaking)}
    </div>
    {item && comparison && <>
      <small>{item.reference} · {comparison.summary}</small>
      {comparison.increased && <>
        <small className="tp-caution">La CRM saisie dépasse celle du registre. Vérifiez le certificat de cette pièce.</small>
        <label>Justification de la hausse · {item.reference}
          <input required maxLength={MAX_BREAKING_REASON} value={item.adjustment?.breakingReason ?? ''}
            placeholder="Référence du certificat ou motif" aria-invalid={comparison.needsReason}
            onChange={event => adjust({ breakingReason: event.target.value })}/>
        </label>
      </>}
    </>}
    {item?.adjustment && <div className="tp-line-actions">
      <button className="sp-button sp-button--secondary" type="button"
        onClick={() => { setDraft(undefined); onChange({ ...row, items: row.items.map(i => i === item ? { ...i, adjustment: undefined } : i) }); }}>
        <RotateCcw size={14}/>Valeurs du registre{part}
      </button>
    </div>}
  </div>;
}

export function TowingLoadFields({ row, onChange }: Props) {
  if (row.symbol === 'winch') return <div className="tp-line">
    <label>Traction<input value={row.capacity} maxLength={18} placeholder="Non renseignée" onChange={e => onChange({ ...row, capacity: e.target.value })}/></label>
    <label>Frein<input value={row.breaking} maxLength={18} placeholder="Non renseigné" onChange={e => onChange({ ...row, breaking: e.target.value })}/></label>
  </div>;
  const projected = row.symbol === 'bridle' && planBreaking(row);
  return <>
    {row.items.length ? row.items.map(item => <ComponentFields row={row} key={item.id} item={item} onChange={onChange}/>)
      : !row.junction && row.symbol !== 'bridle' && <ComponentFields row={row} onChange={onChange}/>}
    {projected && <strong>CRM dans l’axe des deux brins · {projected}</strong>}
    {row.junction && <small className="tp-caution">Vérifiez la résistance de cette manille pour l’angle et le montage retenus. La projection des brins ne détermine pas sa résistance propre.</small>}
    <small>Modifications limitées au plan. CMU arrondie en tonnes, valeur précise à la saisie. CRM en tf, ou ajoutez « kN » après le nombre pour la convertir.</small>
  </>;
}
