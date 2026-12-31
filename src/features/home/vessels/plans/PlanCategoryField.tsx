import { useState } from 'react';
import { compareCategories } from './PlanTree';

// Adaptation for the fleet of the plan families in Division 130, annexes A.1 and A.2.
const groups = [
  ['Plans du navire', ['Plans généraux', 'Coque et structure', 'Pont et aménagements', 'Franc-bord et marques', 'Stabilité', 'Modèles 3D']],
  ['Installations techniques', ['Propulsion et gouverne', 'Fluides et machines', 'Électricité et automatismes',
    'Navigation et signalisation', 'Radiocommunications', 'Remorquage et amarrage', 'Levage et manutention']],
  ['Sécurité et environnement', ['Sécurité', 'Sécurité incendie', 'Sauvetage et évacuation', 'Prévention de la pollution']],
  ['Documentation', ['Manuels de bord', 'Manuels et notices', 'Maintenance', 'Études techniques']],
] as const;
const defaults = new Set<string>(groups.flatMap(([, names]) => [...names]));

interface Props {
  label: string;
  initial: string;
  categories: string[];
  busy: boolean;
  onChange(value: string): void;
}

export function PlanCategoryField({ label, initial, categories, busy, onChange }: Props) {
  const [selected, select] = useState(initial || ' ');
  const [custom, setCustom] = useState('');
  const other = [...new Set([...categories, initial])].filter(name => name && !defaults.has(name)).sort(compareCategories);
  const resolve = (text: string) => {
    const name = text.trim().replace(/\s+/g, ' ');
    return [...defaults, ...other].find(option => option.localeCompare(name, 'fr', { sensitivity: 'accent' }) === 0) ?? name;
  };
  return <>
    <label>{label}
      <select value={selected} disabled={busy} onChange={event => {
        const value = event.target.value;
        select(value);
        onChange(value || resolve(custom));
      }}>
        <option value=" " disabled>Choisir une catégorie</option>
        <option value="">+ Nouvelle catégorie…</option>
        {groups.map(([group, names]) => <optgroup key={group} label={group}>
          {names.map(name => <option key={name}>{name}</option>)}
        </optgroup>)}
        {other.length > 0 && <optgroup label="Autres catégories">
          {other.map(name => <option key={name}>{name}</option>)}
        </optgroup>}
      </select>
    </label>
    {!selected && <label>Nom de la catégorie
      <input autoFocus required maxLength={120} value={custom} disabled={busy} onChange={event => {
        setCustom(event.target.value);
        onChange(resolve(event.target.value));
      }} />
    </label>}
  </>;
}
