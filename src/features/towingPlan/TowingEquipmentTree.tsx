import { useState } from 'react';
import { Check, ChevronRight, Folder, Plus } from 'lucide-react';
import { normalizeFleetName } from '../fleet/fleetDisplay';
import { accessoryDefinition, TOWING_TYPES } from '../lifting/liftingControls';
import { equipmentSnapshot, marker, matchEquipment, type Marker } from './towingPlanModel';
import { capacityLabel, loadLabel } from './towingLoads';
import type { TowingPlanItem } from './towingPlanQueries';
import './towingEquipmentTree.css';

function category(item: TowingPlanItem) {
  if (item.kind === 'towing') return TOWING_TYPES.find(t => t.key === item.towing_type)?.fr || 'Autres remorques';
  if (item.accessory_code?.startsWith('CUSTOM_')) return item.material_type;
  return accessoryDefinition(item.accessory_code || item.material_type)?.fr || item.material_type || 'Autres accessoires';
}

function groupedItems(items: TowingPlanItem[], search: string, kind: string) {
  const groups = new Map<string, { label: string; kind: string; items: TowingPlanItem[] }>();
  const filter = normalizeFleetName(search.trim());
  for (const item of items) {
    if (kind && item.kind !== kind) continue;
    const label = category(item);
    const key = item.kind + ':' + label;
    if (filter && !normalizeFleetName([label, item.reference, item.description, item.material_type, item.serial_number].join(' ')).includes(filter)) continue;
    if (!groups.has(key)) groups.set(key, { label, kind: item.kind, items: [] });
    groups.get(key)!.items.push(item);
  }
  return [...groups].sort(([, a], [, b]) => a.label.localeCompare(b.label, 'fr', { numeric: true }));
}

interface Props {
  inventory: TowingPlanItem[];
  row: Marker;
  taken: Set<number>;
  connector: boolean;
  onChange: (items: Marker['items']) => void;
}

export function TowingEquipmentTree({ inventory, row, taken, connector, onChange }: Props) {
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('');
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const groups = groupedItems(inventory, query, row.junction ? 'lifting' : kind);
  const selected = row.items.map(i => i.id);
  const remove = (id: number) => onChange(row.items.filter(i => i.id !== id));
  return <>
    <div className="tp-line">
      <label>Rechercher dans les registres<input type="search" value={query} placeholder="Catégorie, n°, description, série…"
        onChange={e => { setQuery(e.target.value); setOpened({}); }}/></label>
      {!row.junction && <label>Inventaire<select value={kind} onChange={e => { setKind(e.target.value); setOpened({}); }}>
        <option value="">Tous les matériels</option><option value="lifting">Accessoires de levage</option><option value="towing">Remorques</option>
      </select></label>}
    </div>
    <div className="tp-selected" aria-live="polite">
      {!selected.length && <span>{connector ? 'Choisissez le matériel de jonction.' : 'Choisissez un ou deux matériels pour ce repère.'}</span>}
      {row.items.map(s => <button key={s.id} type="button" className="sp-button sp-button--secondary" onClick={() => remove(s.id)}>
        {matchEquipment(inventory, s) ? '' : 'À remplacer · '}Retirer le n° {s.reference}
      </button>)}
    </div>
    <div className="tp-list tp-categories" role="group" aria-label="Matériels du navire">
      {!groups.length && <p>Aucun matériel ne correspond à la recherche.</p>}
      {groups.map(([key, group]) => {
        const expanded = opened[key] ?? (!!query.trim() || groups.length === 1 || group.items.some(item => selected.includes(item.id)));
        return <div key={key}>
          <button type="button" className="tp-category" aria-expanded={expanded}
            onClick={() => setOpened({ ...opened, [key]: !expanded })}>
            <ChevronRight size={15}/><Folder size={17}/><span>{group.label}</span>
            <small>{group.kind === 'lifting' ? 'Levage' : 'Remorques'} · {group.items.length}</small>
          </button>
          {expanded && <div role="group" aria-label={group.label}>
            {group.items.map(item => {
              const active = selected.includes(item.id);
              const used = taken.has(item.id);
              const snapshot = equipmentSnapshot(item);
              const source: Marker = row.junction ? { ...marker('shackle'), junction: 'shackle' } : marker('line');
              const load = loadLabel(source, snapshot);
              const capacity = capacityLabel(source, snapshot);
              const count = item.certificates.length;
              return <button type="button" key={item.id} className="tp-option tp-equipment" aria-pressed={active}
                disabled={used || (!active && selected.length >= (connector ? 1 : 2))}
                onClick={() => active ? remove(item.id) : onChange([...row.items, snapshot])}>
                {active ? <Check size={16}/> : <Plus size={16}/>}
                <strong>{item.reference}</strong>
                <span>{item.description || item.material_type}
                  <small>{[item.serial_number, snapshot.lengthM && snapshot.lengthM.toLocaleString('fr-FR') + ' m',
                    capacity && 'CMU ' + capacity, load && 'CRM ' + load].filter(Boolean).join(' · ')}</small>
                </span>
                <small className={count ? 'tp-ok' : 'tp-caution'}>{used ? 'Déjà utilisé' : count ? count + ' certificat' + (count > 1 ? 's' : '') : 'Sans certificat'}</small>
              </button>;
            })}
          </div>}
        </div>;
      })}
    </div>
  </>;
}
