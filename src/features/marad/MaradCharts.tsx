import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { MaradTimelinePngExportButton } from './MaradPngExportButton';
import type { MaradPartsSummary, MaradRow } from './maradData';
import { maradCalendarMonth, parisMonthIndex, summarizeMaradMonths, type MaradMonthlyBucket } from './maradMonthly';
import './maradCharts.css';

const countFormat = new Intl.NumberFormat('fr-FR');
const shortMonth = new Intl.DateTimeFormat('fr-FR', { month: 'short', timeZone: 'UTC' });
const fullMonth = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const readingTime = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Paris' });
const monthsInYear = 12;

const series = {
  jobs: [
    { key: 'otherTasks', label: 'Autres tâches', tone: 'primary' },
    { key: 'overdue', label: 'En retard', tone: 'warning' },
    { key: 'overdueCritical', label: 'Critiques en retard', tone: 'danger' },
  ],
  parts: [{ key: 'expiringParts', label: 'Pièces avec expiration', tone: 'primary' }],
} as const satisfies Record<string, readonly { key: keyof MaradMonthlyBucket; label: string; tone: string }[]>;

type Source = keyof typeof series;

export function MaradCharts({ jobs, parts, stock, jobsAvailable, partsAvailable, stockAvailable = partsAvailable, checkedAt, scopeLabel, coverage }: {
  jobs: MaradRow[];
  parts: MaradRow[];
  stock: MaradPartsSummary;
  jobsAvailable: boolean;
  partsAvailable: boolean;
  stockAvailable?: boolean;
  checkedAt: number;
  scopeLabel: string;
  coverage?: { jobs: number; parts: number; expected: number };
}) {
  const monthlyHeading = useId();
  const stockHeading = useId();
  const sourceId = useId();
  const yearId = useId();
  const [selection, setSelection] = useState<Source>();
  const [selectedYear, setSelectedYear] = useState<number>();
  const source = selection ?? (jobsAvailable ? 'jobs' : 'parts');
  const readingDate = new Date(checkedAt);
  const readingMonth = parisMonthIndex(readingDate);
  const readingYear = Math.floor(readingMonth / monthsInYear);

  const { months, undatedJobs, undatedParts } = useMemo(() => summarizeMaradMonths(jobs, parts), [jobs, parts]);
  const values = series[source];
  const datedYears = [...months].flatMap(([month, bucket]) => values.some(({ key }) => bucket[key] > 0) ? [Math.floor(month / monthsInYear)] : []);
  const calendarYears = [...new Set([readingYear, ...datedYears])].sort((a, b) => a - b);
  const year = selectedYear !== undefined && calendarYears.includes(selectedYear) ? selectedYear : readingYear;
  const yearIndex = calendarYears.indexOf(year);
  const points = Array.from({ length: monthsInYear }, (_, offset) => {
    const index = year * monthsInYear + offset;
    const bucket = months.get(index);
    const counts = values.map(({ key }) => bucket?.[key] ?? 0);
    return { index, date: maradCalendarMonth(index), counts, total: counts.reduce((sum, count) => sum + count, 0) };
  });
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
      <section className="sp-panel marad-chart" aria-labelledby={monthlyHeading} data-marad-timeline-export>
        <header className="marad-chart__header">
          <div>
            <h3 id={monthlyHeading}>Frise des échéances et expirations</h3>
            <p>{scopeLabel} · {year} · Dernier relevé le <time dateTime={readingDate.toISOString()}>{readingTime.format(readingDate)}</time>
              {available && coverage && coverage[source] < coverage.expected && (
                <> · {coverage[source]} / {coverage.expected} {coverage.expected === 1 ? 'navire relevé' : 'navires relevés'}</>
              )}
            </p>
          </div>
        </header>
        <div className="marad-chart__timeline-controls" data-html2canvas-ignore="true">
          <div className="marad-chart__filter">
            <label htmlFor={sourceId}>Données du graphique</label>
            <select id={sourceId} value={source} onChange={(event) => {
              setSelection(event.target.value === 'parts' ? 'parts' : 'jobs');
              setSelectedYear(undefined);
            }}>
              <option value="jobs">Échéances de maintenance</option>
              <option value="parts">Expirations de pièces</option>
            </select>
          </div>
          <div className="marad-chart__filter">
            <label htmlFor={yearId}>Année de la frise</label>
            <div className="marad-chart__arrows">
              <button type="button" className="sp-button sp-button--secondary" aria-label="Année précédente"
                disabled={yearIndex === 0} onClick={() => setSelectedYear(calendarYears[yearIndex - 1])}><ChevronLeft size={16} aria-hidden="true" /></button>
              <select id={yearId} value={year} onChange={(event) => setSelectedYear(Number(event.target.value))}>
                {calendarYears.map((option) => <option key={option} value={option}>{option}</option>)}
              </select>
              <button type="button" className="sp-button sp-button--secondary" aria-label="Année suivante"
                disabled={yearIndex === calendarYears.length - 1} onClick={() => setSelectedYear(calendarYears[yearIndex + 1])}><ChevronRight size={16} aria-hidden="true" /></button>
            </div>
          </div>
          <MaradTimelinePngExportButton key={`${scopeLabel}:${source}:${year}`} scopeLabel={scopeLabel} source={source} year={year} disabled={!available} />
        </div>
        <h4 className="marad-chart__source">{source === 'jobs' ? 'Échéances de maintenance' : 'Expirations de pièces'}</h4>
        {!available ? <p>Relevé indisponible pour cette source.</p> : (
          <div className="marad-chart__timeline-content">
            {!points.some(({ total }) => total > 0) && (
              <p>{datedYears.length ? 'Aucune date dans cette période.' : 'Aucune date renseignée dans les fiches de ce relevé.'}</p>
            )}
            <ol className="marad-chart__timeline" role="list" aria-label={source === 'jobs' ? 'Tâches par mois d’échéance' : 'Pièces par mois d’expiration'}>
              {points.map(({ index, date, counts, total }) => (
                <li key={index} aria-current={index === readingMonth ? 'date' : undefined} data-dated={total > 0 || undefined}
                  aria-label={`${fullMonth.format(date)}. ${source === 'jobs' ? `Total ${total}. ` : ''}${values.map(({ label }, i) => `${label} ${counts[i]}`).join(', ')}`}>
                  <time className="marad-chart__month" dateTime={`${String(year).padStart(4, '0')}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`}
                    aria-hidden="true">{shortMonth.format(date)}</time>
                  <span className="marad-chart__track" aria-hidden="true"><i /></span>
                  <span className="marad-chart__milestone-counts" aria-hidden="true">
                    {source === 'jobs' && total > 0 && <strong>{countFormat.format(total)}</strong>}
                    {total > 0 ? values.map(({ key, tone }, index) => counts[index] > 0 && (
                      <span key={key}><i data-chart-tone={tone} />{countFormat.format(counts[index])}</span>
                    )) : <span>–</span>}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        )}
        {available && <ul className="marad-chart__key" aria-label="Légende de la frise">
          {values.map(({ key, label, tone }) => <li key={key}><i data-chart-tone={tone} aria-hidden="true" />{label}</li>)}
        </ul>}
        {available && undated > 0 && <p>{countFormat.format(undated)} {undated === 1 ? 'fiche' : 'fiches'} sans date renseignée.</p>}
      </section>

      <section className="sp-panel marad-chart" aria-labelledby={stockHeading}>
        <header>
          <h3 id={stockHeading}>Répartition du stock</h3>
          <p>Nombre de références au dernier relevé.</p>
        </header>
        {!stockAvailable ? <p>Relevé de stock indisponible.</p> : !stock.total ? <p>Aucune référence dans le relevé.</p> : (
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
