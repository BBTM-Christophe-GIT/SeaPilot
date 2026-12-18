import { useId, useState } from 'react';
import { ropeSymbols, type Marker } from './towingPlanModel';

export function useRopeLength(row?: Marker, label = 'Longueur (m)') {
  const hint = useId();
  const format = (value?: number) => value?.toLocaleString('fr-FR', {
    useGrouping: false, maximumSignificantDigits: 17,
  }) ?? '';
  const [text, setText] = useState(() => format(row?.lengthM));
  const visible = row && row.symbol !== 'bridle' && row.symbol !== 'winch'
    && (ropeSymbols.some(symbol => symbol === row.symbol) || row.items.some(item => item.lengthM != null));
  const number = Number(text.replace(',', '.'));
  const invalid = visible && !!text && (!/^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(text) || number <= 0 || number > 100000);
  const lengthM = visible && text && !invalid ? number : undefined;
  const field = visible && <label>{label}
    <input type="text" inputMode="decimal" maxLength={14} placeholder="Non renseignée"
      value={text} onChange={event => setText(event.target.value.trim())}
      aria-invalid={invalid} aria-describedby={invalid ? hint : undefined}/>
    {invalid && <small className="tp-caution" id={hint} role="alert">Saisissez une longueur supérieure à 0 et inférieure ou égale à 100 000 m.</small>}
  </label>;
  return { field, invalid, lengthM, reset: (length?: number) => setText(format(length)) };
}
