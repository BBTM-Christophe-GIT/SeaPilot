import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useId, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { calculateMaradMaintenance, summarizeMaradSnapshots } from './maradData';
import { maradCalendarMonth, parisMonthIndex } from './maradMonthly';
import { MaradHistoryPngExportButton } from './MaradPngExportButton';
import { fetchMaradHistory, type MaradHistoryMonth, type MaradHistoryResult } from './maradQueries';
import './maradCharts.css';

const firstHistoryYear = 2026;
const monthsInYear = 12;
const shortMonth = new Intl.DateTimeFormat('fr-FR', { month: 'short', timeZone: 'UTC' });
const fullMonth = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const readingDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeZone: 'UTC' });
const valueFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const changeFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1, signDisplay: 'exceptZero' });

const scoreMetrics = [
  { key: 'score', label: 'Score global de maintenance', percent: true, color: 'var(--sp-primary)', dashes: undefined },
  { key: 'jobsScore', label: 'Ponctualité des tâches', percent: true, color: 'var(--sp-category-contract)', dashes: '7 4' },
  { key: 'partsScore', label: 'Conformité du stock', percent: true, color: 'var(--sp-success)', dashes: '2 4' },
] as const;
const metrics = [
  ...scoreMetrics,
  { key: 'overdue', label: 'Tâches en retard', percent: false },
  { key: 'criticalOverdue', label: 'Retards critiques', percent: false },
  { key: 'outOfStock', label: 'Références en rupture', percent: false },
] as const;
type Metric = typeof metrics[number];
type ScoreMetric = typeof scoreMetrics[number];
type MetricKey = Metric['key'] | 'scores';
const absentValues = {
  score: null, jobsScore: null, partsScore: null, overdue: null, criticalOverdue: null, outOfStock: null,
};
type MonthPoint = ReturnType<typeof monthValues> & { monthIndex: number; date: Date; batch?: MaradHistoryMonth };

function monthValues(batch: MaradHistoryMonth) {
  const { jobs, parts, jobsRead, partsRead } = summarizeMaradSnapshots(batch.snapshots);
  const jobsComplete = jobsRead === batch.expectedVesselCount;
  const partsComplete = partsRead === batch.expectedVesselCount;
  return {
    ...calculateMaradMaintenance(jobsComplete ? jobs : null, partsComplete ? parts : null),
    overdue: jobsComplete ? jobs.overdue : null,
    criticalOverdue: jobsComplete ? jobs.criticalOverdue : null,
    outOfStock: partsComplete ? parts.outOfStock : null,
  };
}

function coverageLabel(batch: MaradHistoryMonth) {
  return `${batch.snapshots.length} / ${batch.expectedVesselCount} ${batch.expectedVesselCount === 1 ? 'navire relevé' : 'navires relevés'}`;
}

function observationLabel(batch: MaradHistoryMonth) {
  return `${readingDate.format(new Date(batch.observedOn))} · ${coverageLabel(batch)}`;
}

function sameVessels(current: MaradHistoryMonth, previous: MaradHistoryMonth) {
  if (current.expectedVesselCount !== previous.expectedVesselCount || current.snapshots.length !== previous.snapshots.length) return false;
  const previousVessels = new Set(previous.snapshots.map(({ vesselId }) => vesselId));
  return current.snapshots.every(({ vesselId }) => previousVessels.has(vesselId));
}

function formatValue(value: number | null, metric: Metric) {
  return value === null ? '—' : `${valueFormat.format(value)}${metric.percent ? ' %' : ''}`;
}

function MaradScoreCurves({ points, series, currentMonth, hasValues }: {
  points: MonthPoint[];
  series: ScoreMetric[];
  currentMonth: number;
  hasValues: boolean;
}) {
  return (
    <>
      {hasValues ? (
        <div className="marad-history__curves" role="group" aria-label="Courbes des scores mensuels">
          <ul className="marad-chart__key">
            {series.map(({ key, label, color, dashes }) => (
              <li key={key}>
                <svg width="24" height="10" aria-hidden="true">
                  <line x1="1" x2="23" y1="5" y2="5" stroke={color} strokeWidth="2.5" strokeDasharray={dashes} />
                </svg>
                {label}
              </li>
            ))}
          </ul>
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={points} margin={{ top: 10, right: 12, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--sp-border)" />
              <XAxis dataKey="monthIndex" axisLine={false} tickLine={false} interval={0}
                tick={{ className: 'marad-history__month-tick', fill: 'var(--sp-muted)', fontSize: 11 }}
                tickFormatter={(index: number) => shortMonth.format(maradCalendarMonth(index)).replace('.', '')} />
              <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} width={46} axisLine={false} tickLine={false}
                tick={{ fill: 'var(--sp-muted)', fontSize: 11 }} tickFormatter={(value: number) => `${value} %`} />
              <Tooltip filterNull={false} cursor={{ stroke: 'var(--sp-border-strong)' }}
                labelFormatter={(index) => typeof index === 'number' ? fullMonth.format(maradCalendarMonth(index)) : ''}
                formatter={(value) => typeof value === 'number' ? formatValue(value, scoreMetrics[0]) : '—'} />
              {series.map(({ key, label, color, dashes }) => (
                <Line key={key} dataKey={key} name={label} stroke={color} strokeWidth={2.5} strokeDasharray={dashes}
                  dot={{ r: 3, fill: color, stroke: 'var(--sp-surface)', strokeWidth: 1 }} connectNulls={false} isAnimationActive={false} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : <p>Aucun score disponible pour ce périmètre et cette année.</p>}
      <details className="marad-history__values">
        <summary>Valeurs par mois</summary>
        <div className="marad-page__table-wrap" role="region" aria-label="Valeurs mensuelles des scores" tabIndex={0}>
          <table className="marad-page__table" aria-label="Résultats de janvier à décembre">
            <thead>
              <tr>
                <th scope="col">Mois</th>
                {series.map(({ key, label }) => <th key={key} scope="col">{label}</th>)}
                <th scope="col">Relevé</th>
              </tr>
            </thead>
            <tbody>
              {points.map((point) => (
                <tr key={point.monthIndex}>
                  <th scope="row" aria-current={point.monthIndex === currentMonth ? 'date' : undefined}>
                    {fullMonth.format(point.date)}{point.monthIndex === currentMonth && ' · En cours'}
                  </th>
                  {series.map((metric) => <td key={metric.key}>{formatValue(point[metric.key], metric)}</td>)}
                  <td>{point.batch ? observationLabel(point.batch) : 'Aucun relevé'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

function useMaradHistory(client: SupabaseClient, year: number, vesselId: number | null, attempt: number, enabled = true) {
  const [response, setResponse] = useState<{ client: SupabaseClient; key: string; result: MaradHistoryResult }>();
  const key = `${vesselId ?? 'fleet'}:${year}:${attempt}`;
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void fetchMaradHistory(client, year, vesselId, controller.signal).then((history) => {
      if (!controller.signal.aborted) setResponse({ client, key, result: history });
    });
    return () => controller.abort();
  }, [client, enabled, key, vesselId, year]);
  return enabled && response?.client === client && response.key === key ? response.result : undefined;
}

export function MaradPerformanceHistory({ client, scopeLabel, vesselId }: {
  client: SupabaseClient;
  scopeLabel: string;
  vesselId: number | null;
}) {
  const heading = useId();
  const yearId = useId();
  const metricId = useId();
  const currentMonth = parisMonthIndex(new Date());
  const currentYear = Math.floor(currentMonth / monthsInYear);
  const [selectedYear, setSelectedYear] = useState<number>();
  const [metricKey, setMetricKey] = useState<MetricKey>('scores');
  const [attempt, setAttempt] = useState(0);
  const year = selectedYear ?? currentYear;
  const result = useMaradHistory(client, year, vesselId, attempt);

  const metric = metrics.find(({ key: candidate }) => candidate === metricKey) ?? metrics[0];
  const series = scoreMetrics.filter(({ key }) => metricKey === 'scores' || key === metricKey);
  const years = Array.from({ length: Math.max(1, currentYear - firstHistoryYear + 1) }, (_, index) => currentYear - index);
  const batches = new Map(result?.status === 'ready' ? result.months.map((batch) => [batch.month, batch]) : []);
  const points = Array.from({ length: monthsInYear }, (_, index) => {
    const monthIndex = year * monthsInYear + index;
    const batch = batches.get(index + 1);
    return { monthIndex, date: maradCalendarMonth(monthIndex), batch, ...(batch ? monthValues(batch) : absentValues) };
  });
  const last = points.filter(({ batch }) => batch !== undefined).at(-1);
  const latestIsJanuary = last?.date.getUTCMonth() === 0;
  const requestDecember = latestIsJanuary && year > firstHistoryYear;
  const priorYear = useMaradHistory(client, year - 1, vesselId, attempt, requestDecember);
  const december = priorYear?.status === 'ready' ? priorYear.months.find(({ month }) => month === 12) : undefined;
  const previous = latestIsJanuary
    ? { date: maradCalendarMonth(year * monthsInYear - 1), batch: december, ...(december ? monthValues(december) : absentValues) }
    : last && points[last.date.getUTCMonth() - 1];
  let priorDetails = previous?.batch ? observationLabel(previous.batch) : previous ? `Aucun relevé en ${fullMonth.format(previous.date)}` : '';
  if (requestDecember && !priorYear) priorDetails = 'Chargement du relevé de décembre…';
  else if (requestDecember && priorYear?.status !== 'ready') priorDetails = 'Relevé de décembre indisponible.';
  const sameScope = last?.batch && previous?.batch && sameVessels(last.batch, previous.batch);
  const lastValue = last?.[metric.key] ?? null;
  const previousValue = previous?.[metric.key] ?? null;
  const change = sameScope && lastValue !== null && previousValue !== null ? lastValue - previousValue : null;
  const plottedMetrics = series.length ? series : [metric];
  const hasValues = points.some((point) => plottedMetrics.some(({ key }) => point[key] !== null));
  const maximum = Math.max(1, ...points.map((point) => point[metric.key] ?? 0));

  return (
    <section className="sp-panel marad-chart" aria-labelledby={heading} data-marad-history-export>
      <header>
        <h3 id={heading}>Évolution mensuelle de la maintenance</h3>
        <p>{scopeLabel} · {year}</p>
      </header>
      <div className="marad-chart__timeline-controls" data-html2canvas-ignore="true">
        <div className="marad-chart__filter">
          <label htmlFor={metricId}>Indicateur suivi</label>
          <select id={metricId} value={metricKey} onChange={(event) => setMetricKey(event.target.value as MetricKey)}>
            <option value="scores">Les trois scores</option>
            {metrics.map(({ key: option, label }) => <option key={option} value={option}>{label}</option>)}
          </select>
        </div>
        <div className="marad-chart__filter">
          <label htmlFor={yearId}>Année de l’historique</label>
          <select id={yearId} value={year} onChange={(event) => setSelectedYear(Number(event.target.value))}>
            {years.map((option) => <option key={option} value={option}>{option}</option>)}
          </select>
        </div>
        <MaradHistoryPngExportButton key={`${scopeLabel}:${metricKey}:${year}`} scopeLabel={scopeLabel}
          metric={metricKey} year={year} disabled={!hasValues || (requestDecember && !priorYear)} />
      </div>
      {!result ? <p role="status">Chargement de l’historique…</p> : result.status !== 'ready' ? (
        <div>
          <p role="status">Historique des indicateurs indisponible.</p>
          <button type="button" className="sp-button sp-button--secondary" onClick={() => setAttempt((value) => value + 1)}>
            Recharger l’historique
          </button>
        </div>
      ) : (
        <>
          {series.length > 0 && last && (
            <MaradScoreCurves points={points} series={series} currentMonth={currentMonth} hasValues={hasValues} />
          )}
          {last?.batch ? (
            <>
              <h4 className="marad-chart__source">Comparaison mensuelle · {metric.label}</h4>
              <dl className="marad-history__comparison">
                <div>
                  <dt>Dernier mois relevé</dt>
                  <dd><strong>{formatValue(lastValue, metric)}</strong>
                    <small>{observationLabel(last.batch)}</small>
                  </dd>
                </div>
                <div>
                  <dt>Mois précédent</dt>
                  <dd><strong>{formatValue(previousValue, metric)}</strong>
                    <small>{priorDetails}</small>
                  </dd>
                </div>
                <div>
                  <dt>Écart sur un mois</dt>
                  <dd>
                    <strong>{change !== null ? `${changeFormat.format(change)}${metric.percent ? ' pts' : ''}` : '—'}</strong>
                    {lastValue !== null && previousValue !== null && !sameScope && <small>Périmètre différent entre les deux mois.</small>}
                  </dd>
                </div>
              </dl>
            </>
          ) : <p>Aucun relevé enregistré pour ce périmètre et cette année.</p>}
          {!series.length && last && <div className="marad-chart__timeline-content">
            <ol className="marad-history__months" role="list" aria-label="Résultats de janvier à décembre">
              {points.map(({ monthIndex, date, batch, [metric.key]: value }) => {
                const inProgress = monthIndex === currentMonth;
                const incomplete = batch && batch.snapshots.length < batch.expectedVesselCount;
                const details = batch ? `${coverageLabel(batch)} · Relevé du ${readingDate.format(new Date(batch.observedOn))}` : 'Aucun relevé';
                return (
                  <li key={monthIndex} aria-current={inProgress ? 'date' : undefined}
                    aria-label={`${fullMonth.format(date)}${inProgress ? ' · En cours' : ''} · ${formatValue(value, metric)} · ${details}`}
                    title={details}>
                    <strong aria-hidden="true">{formatValue(value, metric)}</strong>
                    <span className="marad-history__bar-track" aria-hidden="true">
                      {value !== null && <i style={{ height: `${100 * value / maximum}%` }} />}
                    </span>
                    <time className="marad-chart__month" dateTime={`${year}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`}
                      aria-hidden="true">{shortMonth.format(date)}</time>
                    {inProgress && <small aria-hidden="true">En cours</small>}
                    {incomplete && <small aria-hidden="true">{batch.snapshots.length}/{batch.expectedVesselCount} nav.</small>}
                  </li>
                );
              })}
            </ol>
          </div>}
          {last && <p>Un relevé par mois, choisi selon la meilleure couverture du périmètre. Un tiret indique une valeur indisponible.</p>}
        </>
      )}
    </section>
  );
}
