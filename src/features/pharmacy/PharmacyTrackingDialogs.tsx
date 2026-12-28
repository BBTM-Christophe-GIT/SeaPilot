import { useState } from 'react';
import { Link2, PackageCheck } from 'lucide-react';
import { AppDialog } from '../../components/AppDialog';
import { formatPharmacyDate, pharmacyDesignationKey, pharmacyDotationLabel, pharmacyItemStrength, pharmacyMedicalSection,
  pharmacyQuantityLabel, type PharmacyDotationRequirement, type PharmacyItem } from './pharmacyModel';
import type { PharmacyAssignment, PharmacyOrder } from './pharmacyTracking';

interface DialogProps {
  vessel: string;
  busy: boolean;
  error: string;
  onClose: () => void;
}

const fold = (text: string) => pharmacyDesignationKey(text).replace(/[^a-z0-9]/g, '');

export function PharmacyAssignmentDialog({ item, assignment, references, onApply, vessel, busy, error, onClose }: DialogProps & {
  item: PharmacyItem; assignment?: PharmacyAssignment; references: PharmacyDotationRequirement[];
  onApply: (code: string | null, internal: boolean, revision: number) => void;
}) {
  const [query, setQuery] = useState('');
  const [choice, setChoice] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const localName = fold(item.designation);
  const candidates = references.filter(r => r.catalog_code && r.medical_section === pharmacyMedicalSection(item.medical_section));
  const suggested = candidates.find(r => localName && fold(r.designation) === localName);
  const current = assignment ? candidates.find(r => r.catalog_code === assignment.catalog_code)
    : candidates.find(r => r.designation_key === pharmacyDesignationKey(item.designation));
  const selected = candidates.find(r => r.catalog_code === choice);
  const visible = candidates.filter(r => r === selected || fold([r.designation, r.catalog_code, r.packaging, r.required_strength].join(' ')).includes(fold(query)))
    .sort((a, b) => Number(b === suggested) - Number(a === suggested) || a.designation.localeCompare(b.designation, 'fr'));
  const ready = !!choice && (choice === 'automatic' || confirmed);
  return <AppDialog title="Rapprocher une fiche" eyebrow={vessel + ' · ' + pharmacyDotationLabel(item.medical_dotation)}
    icon={<Link2 size={20} />} size="sm" isBusy={busy} onClose={onClose}
    footer={<div className="app-dialog__actions"><button type="button" className="is-secondary" disabled={busy} onClick={onClose}>Annuler</button>
      <button type="button" className="is-primary" disabled={busy || !ready}
        onClick={() => onApply(selected?.catalog_code || null, choice === 'internal', assignment?.revision ?? 0)}>Enregistrer</button></div>}>
    <div className="pharmacy-link-form">
      <div><strong>{item.designation}</strong><p>{[item.brand, item.lot_number && 'Lot ' + item.lot_number, pharmacyQuantityLabel(item, 'stock'),
        pharmacyItemStrength(item), item.stock_packaging, item.package_size && item.package_size + ' par boîte'].filter(Boolean).join(' · ')}</p></div>
      <p>Affectation actuelle · {current?.designation ?? (assignment?.catalog_code === null ? 'Complément armement' : 'À rapprocher')}</p>
      <label>Rechercher dans la Division 217<input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Nom, dosage ou code" /></label>
      <label>Nouvelle affectation<select value={choice} disabled={busy} onChange={event => { setChoice(event.target.value); setConfirmed(false); }}>
        <option value="">Choisir une affectation…</option>
        {assignment ? <option value="automatic">Annuler le rapprochement manuel</option> : null}
        <option value="internal">Complément armement</option>
        <optgroup label="Division 217">{visible.map(r => <option key={r.catalog_code} value={r.catalog_code}>
          {r === suggested ? 'Suggestion · ' : ''}{r.catalog_code} · {r.designation}{r.applicability === 'not_applicable' ? ' (non applicable)' : ''}
        </option>)}</optgroup>
      </select></label>
      {selected && <div><strong>{selected.designation}</strong><p>{[selected.packaging, selected.required_strength, selected.required_stock_unit,
        selected.required_package_size && selected.required_package_size + ' par boîte', selected.regulatory_notes].filter(Boolean).join(' · ')}</p></div>}
      {choice && choice !== 'automatic' && <label className="pharmacy-confirm"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
        {selected ? 'J’ai vérifié la forme, le dosage, l’unité et le conditionnement de ce lot.' : 'Je confirme la conservation de cette fiche et de son objectif comme complément armement.'}</label>}
      <p>La fiche d’origine et son historique sont conservés. Vous pourrez annuler cette affectation.</p>
      {error && <p className="pharmacy-message is-error" role="alert">{error}</p>}
    </div>
  </AppDialog>;
}

export function PharmacyOrdersDialog({ orders, onReceive, vessel, manager, busy, error, onClose }: DialogProps & {
  orders: PharmacyOrder[]; manager: boolean; onReceive: (id: number) => void;
}) {
  const [confirm, setConfirm] = useState<number>();
  return <AppDialog title="En Commande" eyebrow={'Pharmacie · ' + vessel} icon={<PackageCheck size={20} />} isBusy={busy} onClose={onClose}
    description="La confirmation de réception clôture la ligne. Renseignez séparément les quantités et les lots reçus dans l’inventaire."
    footer={<div className="app-dialog__actions"><button type="button" className="is-secondary" disabled={busy} onClick={onClose}>Fermer</button></div>}>
    {error && <p className="pharmacy-message is-error" role="alert">{error}</p>}
    {!orders.length && <p>Aucune ligne en attente de réception.</p>}
    {orders.map(o => <div key={o.id} className="pharmacy-order-receipt">
      <div><strong>{o.designation} · {o.quantity} {o.unit}</strong>
        <small>{[pharmacyDotationLabel(o.dotation_key), o.brand, o.strength].filter(Boolean).join(' · ')}</small>
        <small>Bon du {formatPharmacyDate(o.issued_on)} émis par {o.signer_name}</small></div>
      {manager && (confirm === o.id ? <div>
        <button type="button" className="sp-button sp-button--secondary" disabled={busy} onClick={() => setConfirm(undefined)}>Annuler</button>
        <button type="button" className="primary-button" disabled={busy} onClick={() => onReceive(o.id)}>Confirmer la réception</button>
      </div> : <button type="button" className="sp-button sp-button--secondary" disabled={busy} onClick={() => setConfirm(o.id)}>Marquer reçu</button>)}
    </div>)}
  </AppDialog>;
}
