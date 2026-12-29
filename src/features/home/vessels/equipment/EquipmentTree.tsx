import { ChevronRight, Plus, Wrench } from 'lucide-react';
import { equipmentOptions, type EquipmentData } from './equipmentModel';
import { equipmentGroups, manualSfiCodes } from './equipmentSfi';

interface Props {
  data: EquipmentData;
  modelNames: readonly string[];
  folded: string[];
  onFold: (families: string[]) => void;
  onOpen: (id: string) => void;
  returnTo?: string;
}

export function EquipmentTree({ data, modelNames, folded, onFold, onOpen, returnTo }: Props) {
  const options = equipmentOptions(data, 'machinery', modelNames);
  const groups = equipmentGroups(options, manualSfiCodes(data));
  return <>
    <ul className="hv-equipment-tree" aria-label="Équipements par famille SFI">
      {Array.from(groups, ([family, entries]) => {
        const open = !folded.includes(family);
        return <li key={family}>
          <button type="button" className="hv-category" aria-expanded={open}
            onClick={() => onFold(open ? [...folded, family] : folded.filter(item => item !== family))}>
            <ChevronRight size={16} aria-hidden />
            <span>{family}</span><small>{entries.length}</small>
          </button>
          {open && <ul aria-label={family}>
            {entries.map(({ id, label, detail, sfi }) => <li key={id}>
              <button className="hv-row" type="button" autoFocus={returnTo === id} onClick={() => onOpen(id)}>
                <Wrench size={15} aria-hidden />
                <span>{label}{(sfi || detail) && <small>{[sfi?.code, detail].filter(Boolean).join(' · ')}</small>}</span>
                <ChevronRight size={15} aria-hidden />
              </button>
            </li>)}
          </ul>}
        </li>;
      })}
    </ul>
    <button className="hv-text" type="button" autoFocus={returnTo === ''} onClick={() => onOpen('')}>
      <Plus size={16} aria-hidden />Autre équipement…
    </button>
  </>;
}
