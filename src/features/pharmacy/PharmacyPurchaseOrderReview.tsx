import { useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { AlertTriangle, FileText, RotateCcw, Search, ShoppingCart, Trash2 } from 'lucide-react';
import { AppDialog } from '../../components/AppDialog';
import { formatPharmacyStockQuantity, pharmacyDesignationKey, pharmacyMedicalSectionLabel } from './pharmacyModel';
import type { PharmacyPurchaseOrderLine } from './pharmacyPurchaseOrderLines';
import './pharmacyPurchaseOrder.css';

function reviewPriority(line: PharmacyPurchaseOrderLine) {
  if (line.pendingIssuer) return 2;
  if (line.uncounted) return 4;
  if (line.quantity !== null) return 1;
  if (!line.canSkipReview) return 0;
  return line.reason === 'Complément' ? 3 : 2;
}

function hiddenUntilRequested(line: PharmacyPurchaseOrderLine) {
  return line.uncounted && !line.dueSoon && !line.pendingIssuer;
}

function compareReviewLines(a: PharmacyPurchaseOrderLine, b: PharmacyPurchaseOrderLine) {
  if (a.dueSoon && b.dueSoon) return a.dueSoon.date.localeCompare(b.dueSoon.date);
  if (a.dueSoon || b.dueSoon) return a.dueSoon ? -1 : 1;
  return reviewPriority(a) - reviewPriority(b);
}

export function PharmacyPurchaseOrderReview({ vesselName, lines, busy, error, onClose, onSubmit }: {
  vesselName: string;
  lines: readonly PharmacyPurchaseOrderLine[];
  busy: boolean;
  error: string;
  onClose: () => void;
  onSubmit: (quantities: ReadonlyMap<number, string>) => void;
}) {
  const [query, setQuery] = useState('');
  const [onlyOrdered, setOnlyOrdered] = useState(false);
  const [includeUncounted, setIncludeUncounted] = useState(() => lines.every(hiddenUntilRequested));
  const [editing, setEditing] = useState<number | null>(null);
  const summaryButton = useRef<HTMLButtonElement>(null);
  const [quantities, setQuantities] = useState(() => {
    const overrides = new Map<number, string>();
    lines.forEach((line, index) => { if (line.pendingIssuer) overrides.set(index, ''); });
    return overrides;
  });
  function changeQuantity(index: number, value: string) {
    setQuantities((current) => new Map(current).set(index, value));
  }
  const rows = useMemo(() => lines.map((line, index) => ({
    line, index,
    suggested: line.quantity === null ? '' : String(line.quantity),
    search: pharmacyDesignationKey([line.designation, line.brand, line.packaging, line.strength, line.requiredStrength,
      line.dotation, line.category, line.catalogCode, line.sourceLabel, line.pendingIssuer,
      pharmacyMedicalSectionLabel(line.section)].filter(Boolean).join(' ')),
  })).sort((a, b) => compareReviewLines(a.line, b.line)), [lines]);
  const search = pharmacyDesignationKey(query);
  const ordered = (index: number) => Number(quantities.get(index) ?? lines[index].quantity) > 0;
  const count = lines.filter((_, index) => ordered(index)).length;
  const uncounted = lines.filter(hiddenUntilRequested).length;
  const visible = rows.map((row) => row.search.includes(search) && (ordered(row.index) || editing === row.index
    || (!onlyOrdered && (search || includeUncounted || !hiddenUntilRequested(row.line)))));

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
        <button ref={summaryButton} className="sp-button sp-button--secondary" type="button" aria-pressed={onlyOrdered}
          disabled={busy} onClick={() => { setOnlyOrdered(!onlyOrdered); setQuery(''); }}>
          <ShoppingCart size={16} aria-hidden="true" /> Sur le bon ({count})
        </button>
      </div>
      <p>{onlyOrdered ? 'Désactivez « Sur le bon » pour retrouver tous les articles.'
        : 'Modifiez les quantités proposées ou ajoutez un article, même à stock complet.'}</p>
      {!onlyOrdered && uncounted > 0 && !search ? <label className="pharmacy-order-uncounted">
        <input type="checkbox" checked={includeUncounted} disabled={busy}
          onChange={(event) => setIncludeUncounted(event.target.checked)} />
        Afficher les articles non comptés ({uncounted})
      </label> : null}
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
        flushSync(() => { setQuery(''); setOnlyOrdered(false); setIncludeUncounted(true); });
      }
    }}>
      <div className="pharmacy-order-head" aria-hidden="true"><span>Article</span><span>À bord</span><span>À commander</span></div>
      {rows.map(({ line, index, suggested }, position) => {
        const boxes = line.unit === 'boîte';
        const name = [line.designation, line.dotation, line.sourceLabel].filter(Boolean).join(' · ');
        const value = quantities.get(index) ?? suggested;
        const required = !line.pendingIssuer && line.quantity === null && !line.canSkipReview;
        const restore = !line.pendingIssuer && line.quantity !== null && !Number(value);
        const unknownStock = line.stockQuantity === 'À vérifier';
        const details = [line.dotation, line.sourceLabel, line.brand, line.presentation || line.requiredStrength || line.strength,
          !line.presentation && line.packaging].filter(Boolean).join(' · ');
        return <div key={index} hidden={!visible[position]} className="pharmacy-order-row">
          <div className="pharmacy-order-item">
            <strong>{line.designation}</strong>
            {unknownStock && line.reason === 'Stock à vérifier' ? null : <span>{line.reason}</span>}
            {line.pendingIssuer ? <small className="pharmacy-order-pending">En Commande · {line.pendingIssuer}</small> : null}
            {line.dueSoon ? <small className="pharmacy-order-expiry">
              <AlertTriangle size={14} aria-hidden="true" /> Péremption proche · {line.dueSoon.label}
            </small> : null}
            {details ? <small>{details}</small> : null}
            {line.remarks ? <small>{line.remarks}</small> : null}
            {required && !value ? <small className="pharmacy-order-required">Quantité obligatoire ou 0 pour retirer</small> : null}
            {!line.pendingIssuer && line.quantity !== null && value !== suggested
              ? <small>Quantité calculée · {formatPharmacyStockQuantity(line.quantity, line.unit)}</small> : null}
          </div>
          <div className="pharmacy-order-stock">
            {unknownStock ? 'Stock à vérifier' : <><span>À bord · </span>{line.stockQuantity || '—'}</>}
            {line.requiredQuantity && line.requiredQuantity !== '—' ? <small>Requis · {line.requiredQuantity}</small> : null}
          </div>
          <div className="pharmacy-order-controls">
            <label className="pharmacy-order-quantity">
              <input type="number" disabled={busy} required={required} value={value}
                aria-label={`Quantité (${line.unit}) pour ${name}`}
                min={0} max={1e12} step={boxes ? 1 : 0.001}
                inputMode={boxes ? 'numeric' : 'decimal'}
                onFocus={() => setEditing(index)} onBlur={() => setEditing(null)}
                onChange={(event) => changeQuantity(index, event.target.value)} />
              {line.unit}
            </label>
            {restore || ordered(index) || (required && !value) ? <button
              className={`pharmacy-icon-button${restore ? ' is-restore' : ''}`} type="button" disabled={busy}
              aria-label={restore ? `Rétablir la quantité calculée pour ${name}` : `Retirer ${name} du bon`}
              title={restore ? 'Rétablir la quantité calculée' : 'Retirer du bon'}
              onClick={(event) => {
                if (onlyOrdered) summaryButton.current?.focus();
                else event.currentTarget.parentElement?.querySelector('input')?.focus();
                changeQuantity(index, restore ? suggested : required ? '0' : '');
              }}>
              {restore ? <RotateCcw aria-hidden="true" size={16} /> : <Trash2 aria-hidden="true" size={16} />}
            </button> : null}
          </div>
        </div>;
      })}
      {!visible.some(Boolean) ? <p className="pharmacy-empty" role="status">{search ? 'Aucun article trouvé.' : onlyOrdered
        ? 'Aucun article sur le bon.' : 'Recherchez un article ou affichez les articles non comptés.'}</p> : null}
    </div>
  </AppDialog>;
}
