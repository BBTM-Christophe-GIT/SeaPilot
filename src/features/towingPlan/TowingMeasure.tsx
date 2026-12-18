import { useState } from 'react';

export function Measure({ label, value, min = .001, max = 10000, change }: {
  label: string; value?: number; min?: number; max?: number; change: (n: number) => void;
}) {
  const [typed, setTyped] = useState<string>();
  const valid = typed === undefined || (typed !== '' && Number(typed) >= min && Number(typed) <= max);
  return <label>{label}
    <input type="number" step="any" min={min} max={max} inputMode="decimal" value={typed ?? value ?? ''}
      aria-invalid={!valid} onChange={event => {
        const { value: text, valueAsNumber: n } = event.currentTarget;
        setTyped(text);
        if (n >= min && n <= max) change(n);
      }} onBlur={() => setTyped(undefined)}/>
    {!valid && <small className="tp-caution">Valeur attendue entre {min} et {max}. Le dernier réglage valide reste actif.</small>}
  </label>;
}
