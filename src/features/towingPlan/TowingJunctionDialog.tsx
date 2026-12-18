import { useState } from 'react';
import { AppDialog } from '../../components/AppDialog';
import {
  bridleAngle, equipmentSnapshot, marker, ropeSymbols, selectEquipment, sharedLength, symbols,
  type Equipment, type Marker, type RopeSymbol,
} from './towingPlanModel';
import { assembleJunction, junctionConnector, junctionParts, junctionShackle, type Junction } from './towingJunction';
import { junctionRating, planBreaking } from './towingStrength';
import { loadLabel } from './towingLoads';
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

  function equipment(label: string, value: Equipment | undefined, symbol: Marker['symbol'], update: (item?: Equipment) => void, central = false) {
    if (!inventory.length && !value) return null;
    const candidates = inventory.filter(item => (!central || item.kind === 'lifting') && (item.id === value?.id || !used.has(item.id)));
    const suggested = candidates.filter(item => itemSymbol(item, settings) === symbol);
    const others = candidates.filter(item => itemSymbol(item, settings) !== symbol);
    const option = (item: TowingPlanItem) => <option value={item.id} key={item.id}>
      {item.reference} · {item.description || item.material_type}{item.length_m != null && ' · ' + item.length_m.toLocaleString('fr-FR') + ' m'}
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
      if (key === 'tow') length.reset(item?.lengthM);
      const symbol = key === 'tow' ? ropeType(item, part.symbol as RopeSymbol) : part.symbol;
      const name = markerLabel(part, {}) === symbols[part.symbol] ? symbols[symbol] : part.name;
      toggle(key, { ...selectEquipment(part, item ? [item] : []), symbol, name, manualSymbol: true });
    }, !!part.junction);
  }
  function connection(key: Exclude<Part, 'tow'>, label: string, make: () => Marker) {
    return <div className="tp-fields">
      <label className="tp-check"><input type="checkbox" checked={!!parts[key]} onChange={e => toggle(key, e.target.checked ? make() : undefined)}/>
        {label}</label>
      {itemField(key, 'Matériel · ' + label)}
    </div>;
  }
  const options = ropeSymbols.map(s => <option key={s} value={s}>{symbolLabel(s, designs)}</option>);
  const connector = parts.plate?.junction ?? 'plate';
  const rating = parts.plate?.junction && junctionRating(parts.plate, bridleAngle(parts.bridle));
  const projected = planBreaking(result[0]);
  const unequal = parts.port?.lengthM != null && parts.starboard?.lengthM != null && parts.port.lengthM !== parts.starboard.lengthM;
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
        item => {
          const other = port ? parts.starboard : parts.port;
          const previous = parts[side];
          const pair = [item, other].filter((i): i is Equipment => !!i);
          const common = sharedLength(pair);
          const current = parts.bridle.bridle;
          const update = common != null || (previous?.lengthM != null && previous.lengthM === current?.port)
            || (item?.lengthM != null && other?.lengthM != null);
          change({ [side]: item, [port ? 'left' : 'right']: ropeType(item, type),
            ...(update && { bridle: { ...parts.bridle, bridle: { ...current, port: common, starboard: common } } }) });
        })}
      {parts[side] && <small>CRM / MBL · {loadLabel(marker(type), parts[side]) || 'Non renseignée'}</small>}
      {connection(port ? 'portPin' : 'starboardPin', markerLabel(junctionShackle(side), designs), () => junctionShackle(side))}
    </fieldset>;
  }
  return <AppDialog size="lg" title="Assembler la patte d’oie" onClose={onClose}
    description="Choisissez la pièce qui réunit les deux brins, puis les éléments de liaison vers le remorqueur."
    onSubmit={event => { event.preventDefault(); if (!invalid) onSave(result); }}
    footer={<div className="app-dialog__actions">
      {excess > 0 && <span className="form-error" role="alert">Retirez {excess} repère(s) pour tenir sur la feuille A3.</span>}
      <button type="button" className="is-secondary" onClick={onClose}>Annuler</button>
      <button type="submit" className="is-primary" disabled={invalid}>Appliquer l’assemblage</button>
    </div>}>
    <div className="tp-fields">
      <div className="tp-dimensions">
        <div className="tp-line">
          <label>Connexion entre les brins
            <select value={connector} onChange={event => toggle('plate',
              junctionConnector(event.target.value === 'shackle' ? 'shackle' : 'plate'))}>
              <option value="plate">{plate}</option>
              <option value="shackle">{symbolLabel('shackle', designs)}</option>
            </select>
          </label>
          <SymbolSample symbol={connector}/>
        </div>
        {connector === 'shackle' ? itemField('plate', 'Matériel · ' + markerLabel(junctionConnector('shackle'), designs))
          : connection('plate', identifyPlate, () => junctionConnector('plate'))}
      </div>
      {rating && <small role="status" className={rating.reason ? 'tp-caution' : 'tp-ok'}>
        {!parts.plate?.items.length ? 'Sélectionnez une manille du registre de levage.'
          : rating.reason ?? 'Manille de jonction · ' + planBreaking(parts.plate, parts.bridle) + ' · Vérifier le montage avec le fabricant.'}
      </small>}
      <div className="tp-dimensions">{leg('port')}{leg('starboard')}</div>
      {unequal && <small className="tp-caution">Les longueurs du registre diffèrent. Indiquez la longueur utile commune aux deux brins tendus pour calculer l’angle.</small>}
      <TowingBridleFields row={parts.bridle} onValidityChange={setValidBridle}
        onChange={bridle => change({ bridle: { ...parts.bridle, bridle } })}/>
      {projected && <strong>CRM dans l’axe des deux brins · {projected}</strong>}
      <fieldset className="tp-geometry">
        <legend>Sortie vers le remorqueur</legend>
        <div className="tp-dimensions">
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
      <small>{connector === 'plate' && <>Cochez « {identifyPlate} » pour lui attribuer un repère. </>}
        Les deux brins partagent le repère de la patte d’oie. La manille de sortie est facultative et possède son propre repère.</small>
    </div>
  </AppDialog>;
}
