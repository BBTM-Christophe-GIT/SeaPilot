import { useState } from 'react';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { AppDialog } from '../../components/AppDialog';
import { TowingEquipmentTree } from './TowingEquipmentTree';
import { TowingLoadFields } from './TowingLoadFields';
import { breakingComparison } from './towingLoads';
import type { TowingPlanItem } from './towingPlanQueries';
import { markerDetails, matchEquipment, selectEquipment, sharedLength, symbols, type Marker, type SymbolKind } from './towingPlanModel';
import { useRopeLength } from './useRopeLength';
import { TowingBridleFields } from './TowingBridleCard';
import { junctionParts } from './towingJunction';
import { itemSymbol, materialSymbols, type SymbolMap } from './towingSymbols';
import { markerLabel, symbolLabel, useSymbolDesigns } from './towingSymbolCatalog';
import { SymbolSample } from './TowingSymbolSample';

interface Props {
  rows: Marker[];
  index: number;
  offset: number;
  taken: number[];
  settings: SymbolMap;
  adding: boolean;
  inventory: TowingPlanItem[];
  vessel: string;
  onSave: (rows: Marker[]) => void;
  onClose: () => void;
}

export const rep = (n: number) => String(n).padStart(2, '0');

export function movableMarker(row?: Marker, central?: Marker) {
  return !!row && !row.leg && !row.junction && row !== central && row.symbol !== 'winch' && row.symbol !== 'bridle';
}

function withSymbol(row: Marker, symbol: SymbolKind): Marker {
  return { ...row, symbol, name: markerLabel(row, {}) === symbols[row.symbol] ? symbols[symbol] : row.name,
    bridle: symbol === 'bridle' ? row.bridle : undefined, legSymbols: symbol === 'bridle' ? row.legSymbols : undefined };
}

export function TowingMarkerDialog({ rows, index, offset, taken, settings, adding, inventory, vessel, onSave, onClose }: Props) {
  const designs = useSymbolDesigns();
  // Older versions may lack a length. Only restore this field from
  // the same service and assignment when opening the editor, without
  // mutating the saved plan or silently replacing an explicit plan length.
  const [row, setRow] = useState(() => {
    const saved = rows[index];
    if (!saved.items.some(item => item.lengthM === undefined)) return saved;
    const items = saved.items.map(item => {
      const current = item.lengthM === undefined && matchEquipment(inventory, item);
      return current ? { ...item, lengthM: current.length_m ?? undefined } : item;
    });
    return { ...saved, items, lengthM: saved.lengthM ?? (saved.symbol !== 'bridle' ? sharedLength(items) : undefined) };
  });
  // Keep the catalogue label out of the stored marker name until explicitly edited.
  const [editedName, setEditedName] = useState<string>();
  const label = markerLabel(row, designs);
  const [position, setPosition] = useState(index);
  const winch = row.symbol === 'winch';
  const central = rows[0].symbol === 'bridle' ? junctionParts(rows).plate : undefined;
  const connector = rows[index] === central;
  const locked = !!row.leg || connector || (index === 0 && (!!central || rows.some(r => r.leg)));
  const manualOnly = !inventory.length && !row.items.length;
  const assembled = !!row.legSymbols && row.symbol === 'bridle';
  const movable = movableMarker(row) && !locked;
  const fixedIds = new Set([...taken, ...rows.filter((_, n) => n !== index).flatMap(r => r.items.map(e => e.id))]);
  const [validBridle, setValidBridle] = useState(true);
  const length = useRopeLength(row);
  const invalid = !(editedName ?? label).trim() || !validBridle || length.invalid
    || (!winch && row.items.some(item => breakingComparison(row, item).needsReason));
  const remaining = rows.filter((_, n) => n !== index);

  function autoSymbol(next: Marker) {
    const first = next.items[0] && matchEquipment(inventory, next.items[0]);
    const symbol = first ? itemSymbol(first, settings) : 'default';
    if (symbol === 'default' || (symbol === 'bridle' && position !== 0)) return next;
    return withSymbol(next, symbol);
  }

  function updateItems(items: Marker['items']) {
    const selected = selectEquipment(row, items);
    const next = row.manualSymbol || locked ? selected : autoSymbol(selected);
    const common = sharedLength(items);
    length.reset(common);
    const updateBridle = next.symbol === 'bridle' && (common != null || items.some(i => i.lengthM != null)
      || (row.bridle?.port != null && sharedLength(row.items) === row.bridle.port));
    setRow(updateBridle ? { ...next, bridle: { ...next.bridle, port: common, starboard: common } } : next);
  }

  return <AppDialog size={winch ? 'md' : 'lg'} eyebrow={vessel + ' · Repère ' + rep(offset + position + 1)}
    title={adding ? 'Ajouter un repère' : 'Modifier le repère'} onClose={onClose}
    onSubmit={event => {
      event.preventDefault();
      if (invalid) return;
      const next = [...remaining];
      next.splice(position, 0, { ...row, lengthM: length.lengthM, name: (editedName ?? row.name).trim() });
      onSave(next);
    }}
    footer={<div className="app-dialog__actions">
      {movable && !adding && remaining.some(r => r.symbol !== 'winch') && <button className="sp-button sp-button--danger" type="button" onClick={() => onSave(remaining)}>
        <Trash2 size={16}/> Retirer du plan
      </button>}
      <button className="sp-button sp-button--secondary" type="button" onClick={onClose}>Annuler</button>
      <button className="sp-button sp-button--primary" disabled={invalid} type="submit">Appliquer</button>
    </div>}>
    <div className="tp-fields">
      <div className="tp-line">
        <label>Nom du repère<input required maxLength={54} value={editedName ?? label}
          onChange={e => setEditedName(e.target.value === label ? undefined : e.target.value)}/></label>
        {!winch && <><label>Symbole<select disabled={locked} value={row.manualSymbol ? row.symbol : 'auto'} onChange={e => {
          const symbol = e.target.value;
          setRow(symbol === 'auto' ? autoSymbol({ ...row, manualSymbol: false }) : withSymbol({ ...row, manualSymbol: true }, symbol as SymbolKind));
        }}>
          <option value="auto">Automatique · {symbolLabel(row.symbol, designs)}</option>
          {materialSymbols.filter(s => !position || s !== 'bridle').map(s => <option value={s} key={s}>{symbolLabel(s, designs)}</option>)}
        </select></label><SymbolSample symbol={row.symbol}/></>}
        {movable && <div className="tp-arrows">
          <button type="button" aria-label="Avancer le repère" title="Avancer" disabled={!movableMarker(remaining[position - 1], central)} className="sp-button sp-button--secondary" onClick={() => setPosition(position - 1)}><ArrowUp size={16}/></button>
          <button type="button" aria-label="Reculer le repère" title="Reculer" disabled={!movableMarker(remaining[position], central)} className="sp-button sp-button--secondary" onClick={() => setPosition(position + 1)}><ArrowDown size={16}/></button>
        </div>}
      </div>
      {assembled && <small>Modifiez les matériels de chaque brin et leurs raccords dans « Assembler la patte d’oie ».</small>}
      {connector && <small>Pour changer la connexion entre les brins, ouvrez « Assembler la patte d’oie ».</small>}
      {!winch && !assembled && !manualOnly && <TowingEquipmentTree inventory={inventory} row={row}
        taken={fixedIds} connector={connector} onChange={updateItems}/>}
      {row.symbol === 'bridle' && <TowingBridleFields row={row} onValidityChange={setValidBridle}
        onChange={bridle => setRow({ ...row, bridle, manualSymbol: true })}/>}
      <div className="tp-line">
        <label>Détails du dessin<input value={row.details} maxLength={120} placeholder={markerDetails(row) || 'Caractéristiques à préciser'} onChange={e => setRow({ ...row, details: e.target.value })}/></label>
        {length.field}
      </div>
      <TowingLoadFields row={row} onChange={setRow}/>
    </div>
  </AppDialog>;
}
