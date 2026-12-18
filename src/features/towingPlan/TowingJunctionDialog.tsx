import { useState } from 'react';
import { AppDialog } from '../../components/AppDialog';
import {
  equipmentSnapshot, marker, ropeSymbols, selectEquipment, symbols,
  type Equipment, type Marker, type RopeSymbol,
} from './towingPlanModel';
import { assembleJunction, junctionParts, junctionShackle, type Junction } from './towingJunction';
import { itemSymbol, type SymbolMap } from './towingSymbols';
import { markerLabel, symbolLabel, useSymbolDesigns } from './towingSymbolCatalog';
import { SymbolSample } from './TowingSymbolSample';
import { useRopeLength } from './useRopeLength';
import { TowingBridleFields } from './TowingBridleCard';
import type { TowingPlanItem } from './towingPlanQueries';

interface Props {
  rows: Marker[];
  maximum: number;
  taken: number[];
  inventory: TowingPlanItem[];
  settings: SymbolMap;
  onClose: () => void;
  onSave: (rows: Marker[]) => void;
}

type Part = 'portPin' | 'starboardPin' | 'plate' | 'outlet' | 'tow';

export function TowingJunctionDialog({ rows, maximum, taken, inventory, settings, onClose, onSave }: Props) {
  const designs = useSymbolDesigns();
  const [parts, setParts] = useState(() => junctionParts(rows));
  const [validBridle, setValidBridle] = useState(true);
  const length = useRopeLength(parts.tow, 'Longueur de la liaison en sortie (m)');
  const result = assembleJunction({ ...parts, tow: parts.tow && { ...parts.tow, lengthM: length.lengthM } });
  const used = new Set([...taken, ...result.flatMap(row => row.items.map(i => i.id))]);
  const excess = result.length - maximum;
  const invalid = excess > 0 || !validBridle || length.invalid;
  function change(patch: Partial<Junction>) { setParts({ ...parts, ...patch }); }
  function toggle(key: Part, value: Marker | undefined) {
    setParts({ ...parts, [key]: value });
  }
  function ropeType(item: Equipment | undefined, fallback: RopeSymbol) {
    const material = item && inventory.find(i => i.id === item.id);
    const matched = material ? itemSymbol(material, settings) : undefined;
    return ropeSymbols.find(symbol => symbol === matched) ?? fallback;
  }

  function equipment(label: string, value: Equipment | undefined, symbol: Marker['symbol'], update: (item?: Equipment) => void) {
    const candidates = inventory.filter(item => item.id === value?.id || !used.has(item.id));
    const suggested = candidates.filter(item => itemSymbol(item, settings) === symbol);
    const others = candidates.filter(item => itemSymbol(item, settings) !== symbol);
    const option = (item: TowingPlanItem) => <option value={item.id} key={item.id}>
      {item.reference} · {item.description || item.material_type}
    </option>;
    return <label>{label}
      <select value={value?.id ?? ''} onChange={event => {
        const item = candidates.find(i => i.id === Number(event.target.value));
        update(item ? equipmentSnapshot(item) : undefined);
      }}>
        <option value="">Matériel à choisir</option>
        {value && !candidates.some(item => item.id === value.id) && <option value={value.id}>À remplacer · {value.reference}</option>}
        {!!suggested.length && <optgroup label="Catégories correspondantes">{suggested.map(option)}</optgroup>}
        {!!others.length && <optgroup label="Autres matériels">{others.map(option)}</optgroup>}
      </select>
    </label>;
  }
  function itemField(key: Part, title: string) {
    const part = parts[key];
    if (!part) return null;
    if (part.items.length > 1) return <small>{title} · {part.items.map(i => i.reference).join(' / ')} · Modifiable depuis le repère.</small>;
    return equipment(title, part.items[0], part.symbol, item => {
      if (key === 'tow' && part.items.length) length.reset();
      const symbol = key === 'tow' ? ropeType(item, part.symbol as RopeSymbol) : part.symbol;
      const name = markerLabel(part, {}) === symbols[part.symbol] ? symbols[symbol] : part.name;
      toggle(key, { ...selectEquipment(part, item ? [item] : []), symbol, name, manualSymbol: true });
    });
  }
  function connection(key: Exclude<Part, 'tow'>, label: string, make: () => Marker) {
    return <div className="tp-fields">
      <label className="tp-check"><input type="checkbox" checked={!!parts[key]} onChange={e => toggle(key, e.target.checked ? make() : undefined)}/>
        {label}</label>
      {itemField(key, 'Matériel · ' + label)}
    </div>;
  }
  const options = ropeSymbols.map(s => <option key={s} value={s}>{symbolLabel(s, designs)}</option>);
  const plate = symbolLabel('plate', designs);
  const identifyPlate = plate === symbols.plate ? 'Identifier la plaque' : 'Identifier la plaque · ' + plate;
  function leg(side: 'port' | 'starboard') {
    const port = side === 'port';
    const name = port ? 'bâbord' : 'tribord';
    const type = port ? parts.left : parts.right;
    return <fieldset className="tp-geometry">
      <legend>Brin {name}</legend>
      <div className="tp-line"><label>Type du brin {name}
        <select value={type} onChange={e => change({ [port ? 'left' : 'right']: e.target.value })}>{options}</select>
      </label><SymbolSample symbol={type}/></div>
      {equipment('Matériel du brin ' + name, parts[side], type,
        item => change({ [side]: item, [port ? 'left' : 'right']: ropeType(item, type) }))}
      {connection(port ? 'portPin' : 'starboardPin', markerLabel(junctionShackle(side), designs), () => junctionShackle(side))}
    </fieldset>;
  }
  return <AppDialog size="lg" title="Assembler la patte d’oie" onClose={onClose}
    description="Les deux brins rejoignent les deux perçages de la plaque. La sortie part du troisième perçage vers le remorqueur."
    onSubmit={event => { event.preventDefault(); if (!invalid) onSave(result); }}
    footer={<div className="app-dialog__actions">
      {excess > 0 && <span className="form-error" role="alert">Retirez {excess} repère(s) pour tenir sur la feuille A3.</span>}
      <button type="button" className="is-secondary" onClick={onClose}>Annuler</button>
      <button type="submit" className="is-primary" disabled={invalid}>Appliquer l’assemblage</button>
    </div>}>
    <div className="tp-fields">
      <div className="tp-dimensions">{leg('port')}{leg('starboard')}</div>
      <TowingBridleFields row={parts.bridle} onValidityChange={setValidBridle}
        onChange={bridle => change({ bridle: { ...parts.bridle, bridle } })}/>
      <fieldset className="tp-geometry">
        <legend>Plaque et sortie vers le remorqueur</legend>
        <div className="tp-dimensions">
          {connection('plate', identifyPlate, () => ({ ...marker('plate'), manualSymbol: true }))}
          {connection('outlet', markerLabel(junctionShackle(), designs), () => junctionShackle())}
          <label>Liaison en sortie
            <select value={parts.tow?.symbol ?? ''} onChange={e => {
              const type = e.target.value as RopeSymbol;
              if (!type) { length.reset(); toggle('tow', undefined); return; }
              const next = parts.tow ?? marker(type);
              const name = markerLabel(next, {}) === symbols[next.symbol] ? symbols[type] : next.name;
              toggle('tow', { ...next, symbol: type, name, manualSymbol: true });
            }}><option value="">Suite du train existant</option>{options}</select>
          </label>
          {itemField('tow', 'Matériel de sortie')}
          {length.field}
        </div>
      </fieldset>
      <small>La plaque est toujours dessinée. Cochez « {identifyPlate} » pour lui attribuer un repère et joindre ses certificats. Les deux brins partagent le repère de la patte d’oie.</small>
    </div>
  </AppDialog>;
}
