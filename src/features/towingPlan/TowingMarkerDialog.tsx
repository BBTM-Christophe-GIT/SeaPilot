import { useState } from 'react';
import { ArrowDown, ArrowUp, Check, Trash2 } from 'lucide-react';
import { AppDialog } from '../../components/AppDialog';
import { normalizeFleetName } from '../fleet/fleetDisplay';
import type { TowingPlanItem } from './towingPlanQueries';
import { bridleRatingLabel, equipmentSnapshot, markerBreaking, markerCapacity, markerDetails, matchEquipment, selectEquipment, symbols, type Marker, type SymbolKind } from './towingPlanModel';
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
  const [row, setRow] = useState(rows[index]);
  // Keep the catalogue label out of the stored marker name until explicitly edited.
  const [editedName, setEditedName] = useState<string>();
  const label = markerLabel(row, designs);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('');
  const [position, setPosition] = useState(index);
  const winch = row.symbol === 'winch';
  const central = rows[0].symbol === 'bridle' ? junctionParts(rows).plate : undefined;
  const connector = rows[index] === central;
  const locked = !!row.leg || connector || (index === 0 && (!!central || rows.some(r => r.leg)));
  const manualOnly = !inventory.length && !row.items.length;
  const assembled = !!row.legSymbols && row.symbol === 'bridle';
  const movable = movableMarker(row) && !locked;
  const fixedIds = new Set([...taken, ...rows.filter((_, n) => n !== index).flatMap(r => r.items.map(e => e.id))]);
  const autoSwl = row.items.some(item => item.swl) && !row.capacity;
  const autoMbl = !!row.junction || (row.items.some(item => item.mbl) && !row.breaking);
  const [validBridle, setValidBridle] = useState(true);
  const length = useRopeLength(row);
  const invalid = !(editedName ?? label).trim() || !validBridle || length.invalid;
  const matches = inventory.filter(item => (row.junction ? item.kind === 'lifting' : !kind || item.kind === kind)
    && normalizeFleetName([item.reference, item.description, item.material_type, item.serial_number].join(' ')).includes(normalizeFleetName(query)));
  const remaining = rows.filter((_, n) => n !== index);

  function autoSymbol(next: Marker) {
    const first = next.items[0] && matchEquipment(inventory, next.items[0]);
    const symbol = first ? itemSymbol(first, settings) : 'default';
    if (symbol === 'default' || (symbol === 'bridle' && position !== 0)) return next;
    return withSymbol(next, symbol);
  }

  function updateItems(items: Marker['items']) {
    if (row.items.length) length.reset();
    const next = selectEquipment(row, items);
    setRow(row.manualSymbol || locked ? next : autoSymbol(next));
  }

  function remove(id: number) {
    updateItems(row.items.filter(e => e.id !== id));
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
      {!winch && !assembled && !manualOnly && <>
        <div className="tp-line">
          <label>Rechercher dans les registres<input type="search" value={query} placeholder="N°, description, série…" onChange={e => setQuery(e.target.value)}/></label>
          {!row.junction && <label>Inventaire<select value={kind} onChange={e => setKind(e.target.value)}>
            <option value="">Tous les matériels</option><option value="lifting">Accessoires de levage</option><option value="towing">Remorques</option>
          </select></label>}
        </div>
        <div className="tp-selected" aria-live="polite">
          {row.items.length === 0 && <span>{connector ? 'Choisissez le matériel de jonction.' : 'Choisissez un ou deux matériels pour ce repère.'}</span>}
          {row.items.map(s => <button key={s.id} type="button" className="sp-button sp-button--secondary" onClick={() => remove(s.id)}>
            {matchEquipment(inventory, s) ? '' : 'À remplacer · '}Retirer le n° {s.reference}
          </button>)}
        </div>
        <div className="tp-list" role="group" aria-label="Matériels du navire">
          {!matches.length && <p>Aucun matériel ne correspond à la recherche.</p>}
          {matches.map(item => {
            const checked = row.items.some(s => s.id === item.id);
            const used = fixedIds.has(item.id);
            const count = item.certificates.length;
            const snapshot = equipmentSnapshot(item);
            return <label key={item.id} className="tp-option">
              <input checked={checked} type="checkbox" disabled={used || (!checked && row.items.length >= (connector ? 1 : 2))}
                onChange={() => checked ? remove(item.id) : updateItems([...row.items, equipmentSnapshot(item)])}/>
              <strong>{item.reference}</strong>
              <span>{item.description || item.material_type}<small>{item.kind === 'lifting' ? 'Levage' : 'Remorque'}{item.serial_number && ' · ' + item.serial_number}{item.swl_tonnes != null && ' · CMU ' + snapshot.swl}
                {row.junction ? ' · MBL à deux brins ' + (bridleRatingLabel(snapshot) || 'non renseignée') : snapshot.mbl && ' · CRM ' + snapshot.mbl}</small></span>
              <small className={count ? 'tp-ok' : 'tp-caution'}>{used ? 'Déjà utilisé' : count ? <><Check size={14}/> {count} certificat{count > 1 ? 's' : ''}</> : 'Sans certificat'}</small>
            </label>;
          })}
        </div>
      </>}
      {row.symbol === 'bridle' && <TowingBridleFields row={row} onValidityChange={setValidBridle}
        onChange={bridle => setRow({ ...row, bridle, manualSymbol: true })}/>}
      <div className="tp-line">
        <label>Détails du dessin<input value={row.details} maxLength={120} placeholder={markerDetails(row) || 'Caractéristiques à préciser'} onChange={e => setRow({ ...row, details: e.target.value })}/></label>
        {length.field}
      </div>
      <div className="tp-line">
        <label>{winch ? 'Traction' : 'CMU / SWL'}<input readOnly={autoSwl} value={markerCapacity(row)} maxLength={18} placeholder="Non renseignée" onChange={e => setRow({ ...row, capacity: e.target.value })}/></label>
        <label>{winch ? 'Frein' : row.junction ? 'MBL à deux brins' : 'CRM / MBL'}<input readOnly={autoMbl} value={markerBreaking(row)} maxLength={18} placeholder={row.junction ? 'Non renseignée' : winch ? 'Non renseigné' : 'Ex. 12,5 tf ou 120 kN'} onChange={e => setRow({ ...row, breaking: e.target.value })}/></label>
      </div>
      {!winch && <small>{row.junction ? 'La charge de rupture à deux brins provient uniquement du registre des accessoires de levage.' : manualOnly ? 'Aucun matériel disponible dans les registres de ce remorqueur. Renseignez les caractéristiques du repère à partir de sa documentation.'
        : 'Les charges du registre sont reprises par pièce. Le symbole automatique suit le premier matériel. La patte d’oie se place en tête de ligne. Changer de matériel réinitialise les précisions manuelles.'}</small>}
    </div>
  </AppDialog>;
}
