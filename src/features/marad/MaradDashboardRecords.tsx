import { ClipboardCheck, Package, Search } from 'lucide-react';
import { useDeferredValue, useEffect, useId, useMemo, useState } from 'react';
import { AppDialog } from '../../components/AppDialog';
import type { MaradRow, MaradValue } from './maradData';

export interface MaradRecordEntry {
  key: string;
  vessel: string;
  row: MaradRow;
}

const pageSize = 20;
const jobStatuses: Record<string, string> = {
  nointerval: 'Sans intervalle',
  onschedule: 'À jour',
  abouttoexpire: 'Échéance proche',
  overdue: 'En retard',
};

const fieldLabels: Record<string, string> = {
  id: 'Identifiant',
  componentId: 'Identifiant du composant',
  status: 'Statut',
  jobCategory: 'Catégorie de tâche',
  name: 'Nom',
  jobCard: 'Fiche de tâche',
  counterDeviceName: 'Compteur',
  code: 'Code',
  ranks: 'Fonctions',
  startDate: 'Date de début',
  dueDate: 'Échéance',
  interval: 'Intervalle',
  intervalType: 'Type d’intervalle',
  startCounter: 'Valeur de départ du compteur',
  dueCounter: 'Valeur du compteur à l’échéance',
  maxInterval: 'Intervalle maximal',
  maxIntervalType: 'Type d’intervalle maximal',
  beforeDue: 'Délai avant échéance',
  beforeDueType: 'Type de délai avant échéance',
  afterDue: 'Délai après échéance',
  afterDueType: 'Type de délai après échéance',
  jobType: 'Type de tâche',
  reocurrenceType: 'Type de récurrence',
  critical: 'Critique',
  ownNumber: 'Référence interne',
  manufacturerNumber: 'Référence du fabricant',
  manufacturer: 'Fabricant',
  storage: 'Emplacement',
  barcode: 'Code-barres',
  unit: 'Unité',
  size: 'Taille',
  costCode: 'Code de coût',
  drawingNumber: 'Numéro de plan',
  positionNumber: 'Numéro de position',
  impa: 'Code IMPA',
  issa: 'Code ISSA',
  hs: 'Code SH',
  remarks: 'Remarques',
  rob: 'Stock indiqué',
  minimum: 'Stock minimum',
  maximum: 'Stock maximum',
  isLibraryPart: 'Pièce de la bibliothèque',
  allowDecimals: 'Décimales autorisées',
  isHazardous: 'Dangereux',
  decimalsMultiplier: 'Multiplicateur décimal',
  createdOn: 'Date de création',
  expiryDate: 'Date d’expiration',
  modifiedOn: 'Date de modification',
  category: 'Catégorie',
  components: 'Composants',
  suppliers: 'Fournisseurs',
  supplierNo: 'Numéro de fournisseur',
  currency: 'Devise',
  externalReferenceId: 'Référence externe',
  catalog: 'Catalogue',
  page: 'Page',
  price: 'Prix',
  discount: 'Remise',
  deliveryTime: 'Délai de livraison',
  deliveryIntervalType: 'Type de délai de livraison',
  isDefault: 'Fournisseur par défaut',
};

const sourceLabels = {
  jobs: { title: 'Détail des tâches', search: 'Rechercher une tâche', singular: 'Tâche', icon: ClipboardCheck },
  parts: { title: 'Détail des pièces', search: 'Rechercher une pièce', singular: 'Pièce', icon: Package },
};

type RecordKind = keyof typeof sourceLabels;

function normalizedSearch(value: string) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('fr-FR');
}

function visibleText(value: MaradValue | undefined): string {
  if (typeof value === 'boolean') return value ? 'Oui' : 'Non';
  return typeof value === 'string' || typeof value === 'number' ? (String(value) || '—') : '—';
}

function jobStatus(status: MaradValue | undefined): string {
  const key = typeof status === 'string' ? status.trim().toLowerCase() : '';
  return Object.hasOwn(jobStatuses, key) ? jobStatuses[key] : visibleText(status);
}

function rowName(row: MaradRow, kind: RecordKind): string {
  const primary = typeof row.name === 'string' ? row.name.trim() : '';
  const secondary = kind === 'jobs' ? row.code : row.ownNumber ?? row.manufacturerNumber;
  return primary || (typeof secondary === 'string' && secondary.trim()) || `${sourceLabels[kind].singular} sans nom`;
}

export function MaradDashboardRecords({ kind, rows, total }: { kind: RecordKind; rows: MaradRecordEntry[]; total: number }) {
  const headingId = useId();
  const searchId = useId();
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [detailKey, setDetailKey] = useState<string | null>(null);
  const deferredQuery = useDeferredValue(query);
  const source = sourceLabels[kind];
  const Icon = source.icon;
  const selected = detailKey === null ? undefined : rows.find(({ key }) => key === detailKey);

  useEffect(() => {
    if (detailKey !== null && !selected) setDetailKey(null);
  }, [detailKey, selected]);

  const index = useMemo(() => rows.map((entry) => ({
    entry,
    text: normalizedSearch(`${entry.vessel} ${kind === 'jobs' ? jobStatus(entry.row.status) : ''} ${JSON.stringify(entry.row)}`),
  })), [kind, rows]);
  const words = normalizedSearch(deferredQuery).trim().split(/\s+/).filter(Boolean);
  const found = words.length ? index.filter(({ text }) => words.every((word) => text.includes(word))).map(({ entry }) => entry) : rows;
  const pageCount = Math.max(1, Math.ceil(found.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const first = (currentPage - 1) * pageSize;
  const pageRows = found.slice(first, first + pageSize);

  return (
    <section className="sp-panel marad-page__panel" aria-labelledby={headingId}>
      <header className="marad-dashboard__records-header">
        <h2 id={headingId}><Icon size={20} aria-hidden="true" />{source.title}</h2>
        {rows.length > 0 && (
          <div className="marad-dashboard__search">
            <label htmlFor={searchId}>{source.search}</label>
            <div>
              <Search size={16} aria-hidden="true" />
              <input id={searchId} value={query} type="search" onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }} />
            </div>
          </div>
        )}
      </header>

      {rows.length > 0 && rows.length < total && <p>{rows.length} détails disponibles sur {total} références relevées.</p>}
      {rows.length === 0 && <p>{total ? 'Aucun détail disponible pour ce relevé.' : 'Aucun élément dans le relevé.'}</p>}
      {rows.length > 0 && found.length === 0 && <p role="status">Aucun résultat pour cette recherche.</p>}
      {pageRows.length > 0 && (
        <>
          <div className="marad-page__table-wrap" role="region" aria-label={source.title} tabIndex={0}>
            <table className="marad-page__table marad-dashboard__records" aria-labelledby={headingId}>
              <thead>
                <tr>
                  <th scope="col">{source.singular}</th>
                  <th scope="col">Navire</th>
                  {kind === 'jobs' ? (
                    <><th scope="col">Statut</th><th scope="col">Échéance</th><th scope="col">Critique</th></>
                  ) : (
                    <><th scope="col">Référence</th><th scope="col">Stock indiqué</th><th scope="col">Minimum</th><th scope="col">Critique</th></>
                  )}
                </tr>
              </thead>
              <tbody>
                {pageRows.map(({ key, vessel, row }) => (
                  <tr key={key}>
                    <th scope="row">
                      <button className="marad-dashboard__record-button" type="button" aria-haspopup="dialog"
                        onClick={() => setDetailKey(key)}>{rowName(row, kind)}</button>
                    </th>
                    <td>{vessel}</td>
                    {kind === 'jobs' ? (
                      <><td>{jobStatus(row.status)}</td><td>{visibleText(row.dueDate)}</td></>
                    ) : (
                      <><td>{visibleText(row.ownNumber ?? row.manufacturerNumber)}</td>
                        <td>{visibleText(row.rob)}</td><td>{visibleText(row.minimum)}</td></>
                    )}
                    <td>{visibleText(row.critical)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="marad-dashboard__pagination">
            <p role="status">{first + 1}–{first + pageRows.length} sur {found.length}</p>
            {pageCount > 1 && (
              <div aria-label={`Pagination · ${source.title}`} role="group">
                <button className="sp-button sp-button--secondary" type="button" disabled={currentPage === 1}
                  onClick={() => setPage(currentPage - 1)}>Précédent</button>
                <button className="sp-button sp-button--secondary" type="button" disabled={currentPage === pageCount}
                  onClick={() => setPage(currentPage + 1)}>Suivant</button>
              </div>
            )}
          </div>
        </>
      )}
      {selected && (
        <AppDialog title={rowName(selected.row, kind)} description={selected.vessel}
          icon={<Icon size={20} aria-hidden="true" />} size="lg" onClose={() => setDetailKey(null)}>
          <RecordFields record={selected.row} />
        </AppDialog>
      )}
    </section>
  );
}

function RecordFields({ record }: { record: MaradRow }) {
  return (
    <dl className="marad-dashboard__detail-fields">
      {Object.entries(record).map(([field, value]) => (
        <div key={field}>
          <dt>{Object.hasOwn(fieldLabels, field) ? fieldLabels[field] : field}</dt>
          <dd><RecordValue value={value} /></dd>
        </div>
      ))}
    </dl>
  );
}

function RecordValue({ value }: { value: MaradValue }) {
  if (value === null) return <>Non renseigné</>;
  if (Array.isArray(value)) {
    return value.length > 0
      ? <ul className="marad-dashboard__detail-list">{value.map((element, index) => <li key={index}><RecordValue value={element} /></li>)}</ul>
      : <>Aucun élément</>;
  }
  if (typeof value === 'object') return Object.keys(value).length ? <RecordFields record={value} /> : <>Aucun détail</>;
  return <>{visibleText(value)}</>;
}
