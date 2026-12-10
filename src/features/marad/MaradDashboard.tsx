import { ClipboardCheck, Package, Wrench } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { MaradCharts } from './MaradCharts';
import { MaradDashboardRecords, type MaradRecordEntry } from './MaradDashboardRecords';
import { MaradPngExportButton } from './MaradPngExportButton';
import {
  combineMaradMaintenance, MARAD_MAINTENANCE_WEIGHTS, summarizeMaradSnapshots,
  type MaradJobsSummary, type MaradPartsSummary, type MaradSnapshot,
} from './maradData';
import type { fetchMaradSnapshot, MaradVessel } from './maradQueries';

type SnapshotResult = Exclude<Awaited<ReturnType<typeof fetchMaradSnapshot>>, { status: 'rate_limited' }>;
type ReadingSource = MaradSnapshot['jobs'] | MaradSnapshot['parts'];

interface VesselReading {
  latest?: SnapshotResult;
  displayed?: MaradSnapshot;
}

export type MaradVesselReadings = Partial<Record<number, VesselReading>>;

const readingTime = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Paris' });
const countFormat = new Intl.NumberFormat('fr-FR');
const scoreFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const readingStatus = {
  unconfigured: 'Configuration API requise',
  forbidden: 'Accès refusé',
  unavailable: 'Relevé indisponible',
};

const jobMetrics: Metric<MaradJobsSummary>[] = [
  { field: 'total', label: 'Tâches au total' },
  { field: 'onSchedule', label: 'À jour', tone: 'success' },
  { field: 'aboutToExpire', label: 'Échéance proche', tone: 'warning' },
  { field: 'overdue', label: 'En retard', tone: 'danger' },
  { field: 'criticalOverdue', label: 'Critiques en retard', tone: 'danger' },
  { field: 'noInterval', label: 'Sans intervalle' },
];

const partMetrics: Metric<MaradPartsSummary>[] = [
  { field: 'total', label: 'Références' },
  { field: 'stockKnown', label: 'Stock renseigné' },
  { field: 'stockCompliant', label: 'Stock conforme', tone: 'success' },
  { field: 'outOfStock', label: 'Ruptures', tone: 'danger' },
  { field: 'belowMinimum', label: 'Sous le minimum', tone: 'warning' },
  { field: 'criticalShortages', label: 'Pénuries critiques', tone: 'danger' },
];

interface Metric<Summary> {
  field: keyof Summary;
  label: string;
  tone?: 'success' | 'warning' | 'danger';
}

export function updateMaradVesselReading(latest: SnapshotResult, previous?: VesselReading): VesselReading {
  if (latest.status === 'forbidden') return { latest };
  const prior = previous?.displayed;
  if (latest.status !== 'ready') return { latest, displayed: prior };
  const checkedAt = latest.jobs.status === 'ready' || latest.parts.status === 'ready'
    ? latest.checkedAt : prior?.checkedAt ?? latest.checkedAt;
  return {
    latest,
    displayed: {
      ...latest,
      checkedAt,
      jobs: latest.jobs.status !== 'ready' && prior?.jobs.status === 'ready' ? prior.jobs : latest.jobs,
      parts: latest.parts.status !== 'ready' && prior?.parts.status === 'ready' ? prior.parts : latest.parts,
    },
  };
}

export function savedMaradVesselReadings(snapshots: MaradSnapshot[]): MaradVesselReadings {
  return Object.fromEntries(snapshots.map((snapshot) => [snapshot.vesselId, { displayed: snapshot }]));
}

function isSavedSource(source?: ReadingSource) {
  return source?.status === 'ready' && source.rows === undefined;
}

function formatScore(value: number | null): string {
  return value === null ? '—' : `${scoreFormat.format(value)} %`;
}

export function MaradDashboard({ vessels, readings, pendingVesselIds, scopeLabel, history }: {
  vessels: MaradVessel[];
  readings: MaradVesselReadings;
  pendingVesselIds: number[];
  scopeLabel: string;
  history: ReactNode;
}) {
  const displayed = useMemo(() => (
    vessels.map((vessel) => ({ vessel, snapshot: readings[vessel.id]?.displayed }))
  ), [readings, vessels]);
  const snapshots = displayed.flatMap(({ snapshot }) => snapshot ? [snapshot] : []);
  const expected = vessels.length;
  const { jobs, parts, jobsRead, partsRead } = summarizeMaradSnapshots(snapshots);
  const { score, jobsScore, partsScore } = combineMaradMaintenance(snapshots, expected);
  const partial = jobsRead < expected || partsRead < expected;
  const saved = snapshots.some(({ jobs, parts }) => isSavedSource(jobs) || isSavedSource(parts));
  const retained = vessels.some(({ id }) => {
    const reading = readings[id];
    if (!reading?.latest || !reading.displayed) return false;
    const live = reading.latest.status === 'ready' ? reading.latest : undefined;
    return (reading.displayed.jobs.status === 'ready' && live?.jobs.status !== 'ready')
      || (reading.displayed.parts.status === 'ready' && live?.parts.status !== 'ready');
  });
  const lastCheckedAt = Math.max(0, ...snapshots
    .filter(({ jobs, parts }) => jobs.status === 'ready' || parts.status === 'ready')
    .map(({ checkedAt }) => Date.parse(checkedAt)));
  const { jobsRows, partsRows, jobsRecords, partsRecords, jobsDetails, partsDetails } = useMemo(() => {
    const jobsRows: MaradRecordEntry[] = [];
    const partsRows: MaradRecordEntry[] = [];
    const jobsDetails = { vessels: 0, total: 0 };
    const partsDetails = { vessels: 0, total: 0 };
    for (const { vessel, snapshot } of displayed) {
      if (snapshot?.jobs.status === 'ready' && snapshot.jobs.rows) {
        jobsDetails.vessels++;
        jobsDetails.total += snapshot.jobs.summary.total;
        snapshot.jobs.rows.forEach((row, index) => jobsRows.push({ vessel: vessel.name, key: `${vessel.id}:${index}:${row.id ?? ''}`, row }));
      }
      if (snapshot?.parts.status === 'ready' && snapshot.parts.rows) {
        partsDetails.vessels++;
        partsDetails.total += snapshot.parts.summary.total;
        snapshot.parts.rows.forEach((row, index) => partsRows.push({ vessel: vessel.name, key: `${vessel.id}:${index}:${row.id ?? ''}`, row }));
      }
    }
    return { jobsRows, partsRows, jobsRecords: jobsRows.map(({ row }) => row), partsRecords: partsRows.map(({ row }) => row), jobsDetails, partsDetails };
  }, [displayed]);

  return (
    <div className="marad-dashboard">
      <section className="marad-dashboard__summary" aria-labelledby="marad-indicators-heading" data-marad-kpi-summary>
        <div className="marad-dashboard__hero">
          <div className="marad-dashboard__hero-title">
            <ClipboardCheck size={26} aria-hidden="true" />
            <div>
              <h2 id="marad-indicators-heading">Indicateurs de maintenance</h2>
              <p>{scopeLabel}{lastCheckedAt > 0 && (
                <> · Dernière lecture le <time dateTime={new Date(lastCheckedAt).toISOString()}>{readingTime.format(lastCheckedAt)}</time></>
              )}</p>
            </div>
            <MaradPngExportButton key={scopeLabel} scopeLabel={scopeLabel} readings={snapshots} expectedVesselCount={expected} />
          </div>
          <dl className="marad-dashboard__scores">
            <div><dt>Score global</dt><dd>{formatScore(score)}</dd></div>
            <div><dt>Ponctualité des tâches ({MARAD_MAINTENANCE_WEIGHTS.jobs} %)</dt><dd>{formatScore(jobsScore)}</dd></div>
            <div><dt>Conformité du stock ({MARAD_MAINTENANCE_WEIGHTS.parts} %)</dt><dd>{formatScore(partsScore)}</dd></div>
          </dl>
          {(partial || saved || retained) && (
            <p className="marad-dashboard__coverage">
              {partial && 'Couverture partielle des relevés.'}
              {partial && (saved || retained) && ' '}
              {saved ? 'Certaines valeurs proviennent de relevés sauvegardés.'
                : retained && 'Certaines valeurs proviennent d’un relevé précédent.'}
            </p>
          )}
        </div>

        {history}

        <div className="marad-dashboard__metrics-panels">
          <MetricsPanel title="Tâches de maintenance" id="marad-jobs-summary" icon={<Wrench size={20} aria-hidden="true" />}
            values={jobs} metrics={jobMetrics} available={jobsRead} expected={expected} />
          <MetricsPanel title="Stock de pièces" id="marad-parts-summary" icon={<Package size={20} aria-hidden="true" />}
            values={parts} metrics={partMetrics} available={partsRead} expected={expected} />
        </div>
        {lastCheckedAt > 0 && (jobsRead > 0 || partsRead > 0) && (
          <MaradCharts key={scopeLabel} jobs={jobsRecords} parts={partsRecords} stock={parts}
            checkedAt={lastCheckedAt} scopeLabel={scopeLabel} jobsAvailable={jobsDetails.vessels > 0}
            partsAvailable={partsDetails.vessels > 0} stockAvailable={partsRead > 0}
            coverage={{ jobs: jobsDetails.vessels, parts: partsDetails.vessels, expected }} />
        )}
      </section>

      <section className="sp-panel marad-page__panel" aria-labelledby="marad-vessel-readings">
        <h2 id="marad-vessel-readings">Relevés par navire</h2>
        <div className="marad-page__table-wrap" role="region" aria-label="Couverture des relevés" tabIndex={0}>
          <table className="marad-page__table" aria-labelledby="marad-vessel-readings">
            <thead>
              <tr><th scope="col">Navire</th><th scope="col">Tâches</th><th scope="col">Stock</th><th scope="col">Score global</th><th scope="col">Dernière lecture</th></tr>
            </thead>
            <tbody>
              {vessels.map(({ id, name }) => {
                const reading = readings[id];
                const latest = reading?.latest;
                const pending = pendingVesselIds.includes(id);
                const snapshot = latest?.status === 'ready' ? latest : null;
                const displayed = reading?.displayed;
                const hasReading = displayed?.jobs.status === 'ready' || displayed?.parts.status === 'ready';
                const missing = latest && latest.status !== 'ready' ? readingStatus[latest.status] : pending ? 'Lecture en attente' : 'Non relevé';
                return (
                  <tr key={id}>
                    <th scope="row">{name}</th>
                    <td><SourceStatus live={snapshot?.jobs} displayed={displayed?.jobs} missing={missing} failed={Boolean(latest)} /></td>
                    <td><SourceStatus live={snapshot?.parts} displayed={displayed?.parts} missing={missing} failed={Boolean(latest)} /></td>
                    <td>{displayed ? formatScore(combineMaradMaintenance([displayed], 1).score) : '—'}</td>
                    <td>
                      {hasReading ? <time dateTime={displayed.checkedAt}>{readingTime.format(new Date(displayed.checkedAt))}</time> : '—'}
                      {hasReading && pending && <span className="marad-dashboard__source-note">Actualisation en attente</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {jobsDetails.vessels > 0 && <MaradDashboardRecords kind="jobs" rows={jobsRows} total={jobsDetails.total} />}
      {partsDetails.vessels > 0 && <MaradDashboardRecords kind="parts" rows={partsRows} total={partsDetails.total} />}
    </div>
  );
}

function MetricsPanel<Summary extends Record<keyof Summary, number>>({ title, id, icon, values, metrics, available, expected }: {
  title: string;
  id: string;
  icon: ReactNode;
  values: Summary;
  metrics: Metric<Summary>[];
  available: number;
  expected: number;
}) {
  return (
    <section className="sp-panel marad-dashboard__metrics" aria-labelledby={id}>
      <header>
        <h3 id={id}>{icon}{title}</h3>
        <p>{available} / {expected} {expected === 1 ? 'navire relevé' : 'navires relevés'}</p>
      </header>
      <dl>
        {metrics.map(({ field, label, tone }) => (
          <div key={String(field)}>
            <dt>{label}</dt>
            <dd data-tone={tone}>{available ? countFormat.format(values[field]) : '—'}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function SourceStatus({ live, displayed, missing, failed }: {
  live?: ReadingSource;
  displayed?: ReadingSource;
  missing: string;
  failed: boolean;
}) {
  if (live?.status === 'ready') return <span data-tone="success">Relevé disponible</span>;
  if (!failed && displayed?.status === 'ready') return <span>Relevé sauvegardé</span>;
  const label = live?.status === 'rate_limited' ? 'Limité par MARAD' : live ? 'Relevé indisponible' : missing;
  return (
    <>
      <span data-tone={live?.status === 'rate_limited' ? 'warning' : failed ? 'danger' : undefined}>{label}</span>
      {displayed?.status === 'ready' && (
        <span className="marad-dashboard__source-note">{isSavedSource(displayed) ? 'Relevé sauvegardé affiché' : 'Relevé précédent affiché'}</span>
      )}
    </>
  );
}
