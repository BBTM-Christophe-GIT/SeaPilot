import { useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { FileText, Search, ShoppingCart } from 'lucide-react';
import { AppDialog } from '../../components/AppDialog';
import { formatPharmacyStockQuantity, pharmacyDesignationKey, pharmacyMedicalSectionLabel } from './pharmacyModel';
import type { PharmacyPurchaseOrderLine } from './pharmacyPurchaseOrderLines';
import './pharmacyPurchaseOrder.css';

function reviewPriority(line: PharmacyPurchaseOrderLine) {
  if (line.quantity !== null) return 1;
  if (!line.canSkipReview) return 0;
  return line.reason === 'Complément' ? 3 : 2;
}

export function PharmacyPurchaseOrderReview({ vesselName, lines, busy, error, onClose, onSubmit }: {
  vesselName: string;
  lines: readonly PharmacyPurchaseOrderLine[];
  busy: boolean;
  error: string;
  onClose: () => void;
  onSubmit: (quantities: Map<number, number>) => void;
}) {
  const [query, setQuery] = useState('');
  const [onlyOrdered, setOnlyOrdered] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const [quantities, setQuantities] = useState(new Map<number, number>());
  const rows = useMemo(() => lines.map((line, index) => ({
    line, index,
    search: pharmacyDesignationKey([line.designation, line.brand, line.packaging, line.strength, line.requiredStrength,
      line.dotation, line.category, pharmacyMedicalSectionLabel(line.section)].join(' ')),
  })).sort((a, b) => reviewPriority(a.line) - reviewPriority(b.line)), [lines]);
  const search = pharmacyDesignationKey(query);
  const ordered = (index: number) => (lines[index].quantity ?? quantities.get(index) ?? 0) > 0;
  const count = lines.filter((_, index) => ordered(index)).length;
  const visible = rows.map((row) => row.search.includes(search) && (!onlyOrdered || ordered(row.index) || editing === row.index));

  return <AppDialog
    title="Vérifier les quantités du bon"
    eyebrow={`Bon de commande Pharmacie · ${vesselName}`}
    description={<div className="pharmacy-order-tools">
      <div>
        <label className="pharmacy-search">
          <Search size={16} aria-hidden="true" />
          <input type="search" aria-label="Rechercher un médicament ou du matériel" placeholder="Rechercher…"
            disabled={busy} value={query} onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }} />
        </label>
        <button className="sp-button sp-button--secondary" type="button" aria-pressed={onlyOrdered}
          disabled={busy} onClick={() => { setOnlyOrdered(!onlyOrdered); setQuery(''); }}>
          <ShoppingCart size={16} aria-hidden="true" /> Sur le bon ({count})
        </button>
      </div>
      <p>{onlyOrdered ? 'Désactivez « Sur le bon » pour retrouver tous les articles.'
        : 'Saisissez une quantité pour ajouter un article, même à stock complet.'}</p>
      {error ? <p className="pharmacy-message is-error" role="alert">{error}</p> : null}
    </div>}
    icon={<FileText aria-hidden="true" size={20} />}
    isBusy={busy}
    onClose={onClose}
    onSubmit={(event) => {
      event.preventDefault();
      onSubmit(quantities);
    }}
    footer={<div className="app-dialog__actions pharmacy-order-actions">
      <button className="sp-button sp-button--secondary" disabled={busy} onClick={onClose} type="button">Annuler</button>
      <button className="sp-button sp-button--primary" disabled={busy || !count} type="submit">{busy ? 'Émission…' : 'Émettre le PDF signé'}</button>
    </div>}
  >
    <div className={`pharmacy-order-list${onlyOrdered ? ' is-summary' : ''}`} onInvalid={(event) => {
      // Reveal a filtered-out field before the browser focuses the first invalid quantity.
      if (event.target instanceof HTMLInputElement && event.target.closest('[hidden]')) {
        flushSync(() => { setQuery(''); setOnlyOrdered(false); });
      }
    }}>
      <div className="pharmacy-order-head" aria-hidden="true"><span>Article</span><span>À bord</span><span>À commander</span></div>
      {rows.map(({ line, index }, position) => {
        const boxes = line.unit === 'boîte';
        const unknownStock = line.stockQuantity === 'À vérifier';
        const details = [line.dotation, line.brand, line.presentation || line.requiredStrength || line.strength,
          !line.presentation && line.packaging].filter(Boolean).join(' · ');
        return <div key={index} hidden={!visible[position]} className="pharmacy-order-row">
          <div className="pharmacy-order-item">
            <strong>{line.designation}</strong>
            {unknownStock && line.reason === 'Stock à vérifier' ? null : <span>{line.reason}</span>}
            {details ? <small>{details}</small> : null}
            {line.remarks ? <small>{line.remarks}</small> : null}
            {line.quantity === null && !line.canSkipReview
              ? <small className={!quantities.has(index) ? 'pharmacy-order-required' : undefined}>
                {line.canExclude ? 'Quantité obligatoire · 0 pour exclure' : 'Quantité obligatoire'}
              </small> : null}
          </div>
          <div className="pharmacy-order-stock">
            {unknownStock ? 'Stock à vérifier' : <><span>À bord · </span>{line.stockQuantity || '—'}</>}
            {line.requiredQuantity && line.requiredQuantity !== '—' ? <small>Requis · {line.requiredQuantity}</small> : null}
          </div>
          {line.quantity !== null
            ? <strong className="pharmacy-order-total">{formatPharmacyStockQuantity(line.quantity, line.unit)}</strong>
            : <label className="pharmacy-order-quantity">
              <input type="number" disabled={busy} required={!line.canSkipReview}
                aria-label={`Quantité (${line.unit}) pour ${line.designation}${line.dotation ? ` · ${line.dotation}` : ''}`}
                min={line.canExclude ? 0 : boxes ? 1 : 0.001} max={1e12} step={boxes ? 1 : 0.001}
                inputMode={boxes ? 'numeric' : 'decimal'}
                onFocus={() => setEditing(index)} onBlur={() => setEditing(null)}
                onChange={(event) => {
                  const value = line.canSkipReview && !event.target.value ? 0 : event.target.valueAsNumber;
                  setQuantities((current) => new Map(current).set(index, value));
                }} />
              {line.unit}
            </label>}
        </div>;
      })}
      {!visible.some(Boolean) ? <p className="pharmacy-empty" role="status">{search ? 'Aucun article trouvé.' : 'Aucun article sur le bon.'}</p> : null}
    </div>
  </AppDialog>;
}
