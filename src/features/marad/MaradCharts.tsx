import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import type { MaradPartsSummary, MaradRow } from './maradData';
import { maradCalendarMonth, parisMonthIndex, summarizeMaradMonths, type MaradMonthlyBucket } from './maradMonthly';
import './maradCharts.css';

const countFormat = new Intl.NumberFormat('fr-FR');
const shortMonth = new Intl.DateTimeFormat('fr-FR', { month: 'short', timeZone: 'UTC' });
const fullMonth = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const windowLength = 12;

const series = {
  jobs: [
    { key: 'otherTasks', label: 'Autres tâches', tone: 'primary' },
    { key: 'overdue', label: 'En retard', tone: 'warning' },
    { key: 'overdueCritical', label: 'Critiques en retard', tone: 'danger' },
  ],
  parts: [{ key: 'expiringParts', label: 'Pièces avec expiration', tone: 'primary' }],
} as const satisfies Record<string, readonly { key: keyof MaradMonthlyBucket; label: string; tone: string }[]>;

type Source = keyof typeof series;

export function MaradCharts({ jobs, parts, stock, jobsAvailable, partsAvailable, checkedAt }: {
  jobs: MaradRow[];
  parts: MaradRow[];
  stock: MaradPartsSummary;
  jobsAvailable: boolean;
  partsAvailable: boolean;
  checkedAt: number;
}) {
  const monthlyHeading = useId();
  const stockHeading = useId();
  const sourceId = useId();
  const [selection, setSelection] = useState<Source>();
  const [period, setPeriod] = useState(0);
  const source = selection ?? (jobsAvailable ? 'jobs' : 'parts');
  const baseMonth = parisMonthIndex(new Date(checkedAt));
  const start = baseMonth - 5 + period * windowLength;
  const end = start + windowLength - 1;

  const { months, undatedJobs, undatedParts } = useMemo(() => summarizeMaradMonths(jobs, parts), [jobs, parts]);
  const values = series[source];
  const points = Array.from({ length: windowLength }, (_, offset) => {
    const index = start + offset;
    const bucket = months.get(index);
    const counts = values.map(({ key }) => bucket?.[key] ?? 0);
    return { index, date: maradCalendarMonth(index), counts, total: counts.reduce((sum, count) => sum + count, 0) };
  });
  const max = Math.max(...points.map(({ total }) => total), 1);
  const dated = [...months].filter(([, bucket]) => values.some(({ key }) => bucket[key] > 0));
  const available = source === 'jobs' ? jobsAvailable : partsAvailable;
  const undated = source === 'jobs' ? undatedJobs : undatedParts;

  const distribution = [
    { label: 'Stock conforme', count: stock.stockCompliant, tone: 'success' },
    { label: 'Sous le minimum hors ruptures', count: stock.stockKnown - stock.stockCompliant - stock.outOfStock, tone: 'warning' },
    { label: 'Ruptures', count: stock.outOfStock, tone: 'danger' },
    { label: 'Quantité inconnue', count: stock.total - stock.stockKnown, tone: 'muted' },
  ];

  return (
    <div className="marad-dashboard__charts">
      <section className="sp-panel marad-chart" aria-labelledby={monthlyHeading}>
        <header className="marad-chart__header">
          <div>
            <h3 id={monthlyHeading}>Échéances et expirations par mois</h3>
            <p>Dates des fiches du dernier relevé.</p>
          </div>
          <div className="marad-chart__filter" data-html2canvas-ignore="true">
            <label htmlFor={sourceId}>Données du graphique</label>
            <select id={sourceId} value={source} onChange={(event) => {
              setSelection(event.target.value === 'parts' ? 'parts' : 'jobs');
              setPeriod(0);
            }}>
              <option value="jobs">Échéances de maintenance</option>
              <option value="parts">Expirations de pièces</option>
            </select>
          </div>
        </header>
        <div className="marad-chart__period">
          <strong>{source === 'jobs' ? 'Échéances de maintenance' : 'Expirations de pièces'}<span>{fullMonth.format(maradCalendarMonth(start))} à {fullMonth.format(maradCalendarMonth(end))}</span></strong>
          <div className="marad-chart__arrows" data-html2canvas-ignore="true">
            <button type="button" className="sp-button sp-button--secondary" aria-label="Douze mois précédents"
              disabled={!dated.some(([month]) => month < start)} onClick={() => setPeriod(period - 1)}><ChevronLeft size={16} aria-hidden="true" /></button>
            <button type="button" className="sp-button sp-button--secondary" aria-label="Douze mois suivants"
              disabled={!dated.some(([month]) => month > end)} onClick={() => setPeriod(period + 1)}><ChevronRight size={16} aria-hidden="true" /></button>
          </div>
        </div>
        {!available ? <p>Relevé indisponible pour cette source.</p> : !points.some(({ total }) => total > 0) ? (
          <p>{dated.length ? 'Aucune date dans cette période.' : 'Aucune date renseignée dans les fiches de ce relevé.'}</p>
        ) : (
          <div className="marad-chart__scroll" role="region" aria-label="Barres mensuelles" tabIndex={0}>
            <ol className="marad-chart__columns" aria-label={source === 'jobs' ? 'Tâches par mois d’échéance' : 'Pièces par mois d’expiration'}>
              {points.map(({ index, date, counts, total }) => (
                <li key={index} data-current={index === baseMonth || undefined} aria-label={`${fullMonth.format(date)}. ${values.map(({ label }, i) => `${label} ${counts[i]}`).join(', ')}`}>
                  <div className="marad-chart__column">
                    <span className="marad-chart__count" aria-hidden="true">{total > 0 ? countFormat.format(total) : '–'}</span>
                    <div className="marad-chart__stack" aria-hidden="true">
                      {values.map(({ key, tone }, i) => counts[i] > 0 && <span key={key} data-chart-tone={tone} style={{ height: `${100 * counts[i] / max}%` }} />)}
                    </div>
                  </div>
                  <span aria-hidden="true">{shortMonth.format(date)}</span>
                </li>
              ))}
            </ol>
          </div>
        )}
        {available && <ul className="marad-chart__key" aria-label="Légende des barres mensuelles">
          {values.map(({ key, label, tone }) => <li key={key}><i data-chart-tone={tone} aria-hidden="true" />{label}</li>)}
        </ul>}
        {available && undated > 0 && <p>{countFormat.format(undated)} {undated === 1 ? 'fiche' : 'fiches'} sans date renseignée.</p>}
      </section>

      <section className="sp-panel marad-chart" aria-labelledby={stockHeading}>
        <header>
          <h3 id={stockHeading}>Répartition du stock</h3>
          <p>Nombre de références au dernier relevé.</p>
        </header>
        {!partsAvailable ? <p>Relevé de stock indisponible.</p> : !stock.total ? <p>Aucune référence dans le relevé.</p> : (
          <ul className="marad-chart__stock-bars">
            {distribution.map(({ label, count, tone }) => (
              <li key={tone}>
                <span>{label}</span><strong>{countFormat.format(count)}</strong>
                <span className="marad-chart__stock-track" aria-hidden="true"><i data-chart-tone={tone} style={{ width: `${100 * count / stock.total}%` }} /></span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
