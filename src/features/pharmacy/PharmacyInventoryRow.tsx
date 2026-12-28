import { Fragment, useState } from 'react';
import { AlertTriangle, Check, ChevronDown, Pencil, Trash2 } from 'lucide-react';
import { formatPharmacyItemExpiry, formatPharmacyStockQuantity, parsePharmacyQuantity, pharmacyItemExpiryStatus,
  pharmacyItemStrength, pharmacyQuantityLabel,
  type PharmacyDotationRequirement, type PharmacyItem } from './pharmacyModel';
import { inventoryStatus, type InventoryRow } from './pharmacyInventory';

const expiryLabels = { expired: 'Périmé', due: 'Échéance ≤ 30 j', unknown: 'Date à vérifier', valid: 'Date valide' };
function QuantityDetails({ values }: { values: Array<string | null | undefined> }) {
  const details = values.filter(Boolean);
  return details.length ? <small className="pharmacy-quantity-details">
    {details.map((detail, index) => <Fragment key={index}>{index > 0 ? ' · ' : ''}<span>{detail}</span></Fragment>)}
  </small> : null;
}
function InlineStockQuantity({ designation, initialValue = '', unit, busy, onSave }: {
  designation: string; initialValue?: string; unit?: string | null; busy: boolean; onSave: (quantity: number) => void;
}) {
  const [value, setValue] = useState(initialValue);
  const [invalid, setInvalid] = useState(false);
  const changed = value.trim() !== initialValue.trim();
  return <form className="pharmacy-stock-entry" onSubmit={(event) => {
    event.preventDefault();
    if (!changed || busy) return;
    const quantity = parsePharmacyQuantity(value);
    if (quantity === null) { setInvalid(true); return; }
    onSave(quantity);
  }}>
    <input aria-label={`Quantité à bord de ${designation}`} aria-invalid={invalid || undefined}
      inputMode="decimal" maxLength={24} placeholder="—" value={value} disabled={busy}
      onChange={(event) => { setValue(event.target.value); setInvalid(false); }}
      onKeyDown={(event) => { if (event.key === 'Escape') { setValue(initialValue); setInvalid(false); } }} />
    {unit ? <small className="pharmacy-stock-unit">{unit}</small> : null}
    <button className="sp-button sp-button--secondary" aria-label={`Enregistrer la quantité de ${designation}`}
      title="Enregistrer la quantité" disabled={busy || !changed} type="submit"><Check aria-hidden="true" size={16} /></button>
    {invalid ? <small className="pharmacy-stock-error" role="alert">Saisissez un nombre positif ou zéro.</small> : null}
  </form>;
}

interface Props {
  row: InventoryRow;
  manager: boolean;
  current: boolean;
  busy: boolean;
  selected?: number;
  canLink: boolean;
  onSelect: (item: PharmacyItem) => void;
  onAssign: (item: PharmacyItem) => void;
  onRemove: (item: PharmacyItem) => void;
  onEdit: (item?: PharmacyItem, reference?: PharmacyDotationRequirement) => void;
  onCount: (quantity: number, item?: PharmacyItem, reference?: PharmacyDotationRequirement) => void;
}
export function PharmacyInventoryRow({ row, manager, current, busy, selected, canLink, onSelect, onEdit, onRemove, onCount, onAssign }: Props) {
  const [open, setOpen] = useState(false);
  const { ref, name, lots, orders } = row;
  const multiple = lots.length > 1;
  const status = inventoryStatus(row);
  const earliest = lots.filter(l => !l.no_expiry && l.expires_on).sort((a, b) => a.expires_on!.localeCompare(b.expires_on!))[0];
  const render = (item?: PharmacyItem, child = false) => {
    const summary = !item && multiple;
    const label = item && child ? item.designation || item.brand : name;
    const expiryItem = item ?? earliest;
    const expiry = expiryItem && pharmacyItemExpiryStatus(expiryItem);
    const dosage = item && (item.stock_quantity != null ? pharmacyItemStrength(item) : item.strength);
    const details = item ? [item.designation !== label && item.designation, item.brand, item.lot_number && 'Lot ' + item.lot_number].filter(Boolean).join(' · ') : '';
    const canEdit = manager && !summary && (!!item || (current && row.source !== 'na'));
    const target = ref ?? item;
    return <tr role="row" data-pharmacy-item={item?.id} key={item?.id ?? 'summary'}
      className={['pharmacy-item-row', item && !item.active && 'is-inactive', item && selected === item.id && 'is-selected', child && 'is-lot'].filter(Boolean).join(' ')}>
      <td role="cell"><div className="pharmacy-item-name">
        {summary ? <button className="pharmacy-item-title" type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
          <ChevronDown size={14} aria-hidden="true" /> {name} · {lots.length} lots</button>
          : item ? <button className="pharmacy-item-title" onClick={() => onSelect(item)} type="button">{label || 'Article sans désignation'}</button>
          : <strong>{label}</strong>}
        {details || ref?.catalog_code || item ? <small>{[!child && ref?.catalog_code, details || (!ref && item?.category)].filter(Boolean).join(' · ')}</small> : null}
        {item?.outside_dotation ? <em>(hors dotation obligatoire)</em> : null}
        {item && item.active && canLink && !item.outside_dotation ? <button type="button" className="pharmacy-link-action" disabled={busy}
          aria-label={'Rapprochement de ' + (item.designation || item.brand)} onClick={() => onAssign(item)}>
          {row.source === 'unmatched' ? 'Rapprocher' : 'Affectation'}</button> : null}
      </div></td>
      <td role="cell" data-label="À bord" className={!child && row.status === 'low' ? 'pharmacy-low-value' : ''}>
        {summary ? row.available ? <>{row.available}<small className="pharmacy-expiry-detail">disponibles</small></> : 'À vérifier'
          : canEdit && (item?.active ?? true) ? <InlineStockQuantity key={item?.revision} designation={label}
            initialValue={item?.stock_quantity?.toString().replace('.', ',') ?? item?.quantity}
            unit={item ? item.stock_unit : ref?.required_stock_unit} busy={busy} onSave={quantity => onCount(quantity, item, ref)} />
          : item ? pharmacyQuantityLabel(item, 'stock') : '—'}
        <QuantityDetails values={[dosage ? dosage + ' par unité' : null, item?.package_size ? item.package_size + ' par boîte' : null, item?.stock_packaging]} />
      </td>
      <td role="cell" data-label="Dotation">{child || !target || item?.outside_dotation || row.source === 'na' ? '—' :
        row.source === 'unmatched' ? 'À confirmer' : <>
          {target.required_stock_quantity == null ? target.required_quantity : formatPharmacyStockQuantity(target.required_stock_quantity, target.required_stock_unit)}
          <QuantityDetails values={[ref?.packaging || (target.required_strength ? target.required_strength + ' par unité' : null),
            target.required_package_size ? target.required_package_size + ' par boîte' : null, ref?.regulatory_notes]} />
        </>}</td>
      <td role="cell" data-label="Péremption">{expiryItem ? formatPharmacyItemExpiry(expiryItem) : '—'}
        {expiryItem && !expiryItem.no_expiry && expiryItem.expiry_precision === 'month' && expiryItem.expires_on ? <small className="pharmacy-expiry-detail">Mois indiqué</small> : null}</td>
      <td role="cell" data-label="État"><div className="pharmacy-row-status">
        {!child && orders.map(o => <span className="pharmacy-pending" key={o.id}><strong>En Commande</strong> · {o.signer_name}</span>)}
        {item?.outside_dotation ? <span className="pharmacy-badge is-unknown">Hors dotation</span> : null}
        {expiry && expiry !== 'none' ? <span className={'pharmacy-badge is-' + expiry}>{expiry === 'expired' || expiry === 'due' ? <AlertTriangle size={12} /> : expiry === 'valid' ? <Check size={12} /> : null}{expiryLabels[expiry]}</span> : null}
        {!child && status ? <span className={row.status === 'low' ? 'pharmacy-stock-low' : row.status === 'ok' ? 'pharmacy-stock-ok' : 'pharmacy-stock-unknown'}>{status}</span> : null}
      </div></td>
      <td role="cell">{canEdit ? <div className="pharmacy-row-actions">
        <button className="sp-button sp-button--secondary" aria-label={'Modifier ' + label} disabled={busy} onClick={() => onEdit(item, ref)} type="button"><Pencil aria-hidden="true" size={16} /></button>
        <button className="sp-button sp-button--secondary" aria-label={'Supprimer ' + (label || 'Article sans désignation')} title={!item ? 'Aucun stock enregistré pour cette référence' : item.active ? 'Supprimer de l’inventaire' : 'Article déjà retiré'} disabled={busy || !item?.active} onClick={() => item && onRemove(item)} type="button"><Trash2 aria-hidden="true" size={16} /></button>
      </div> : item ? <button className="pharmacy-icon-button" aria-label={'Détails ' + label} onClick={() => onSelect(item)} type="button"><ChevronDown size={16} /></button> : null}</td>
    </tr>;
  };
  return <Fragment>{render(multiple ? undefined : lots[0])}{multiple && open ? lots.map(lot => render(lot, true)) : null}</Fragment>;
}
