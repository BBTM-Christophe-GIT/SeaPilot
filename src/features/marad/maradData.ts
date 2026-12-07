export type MaradValue = string | number | boolean | null | MaradRow | MaradValue[];
export interface MaradRow {
  [key: string]: MaradValue;
}

export interface MaradJobsSummary {
  total: number;
  overdue: number;
  criticalOverdue: number;
  aboutToExpire: number;
  onSchedule: number;
  noInterval: number;
}

export interface MaradPartsSummary {
  total: number;
  stockKnown: number;
  stockCompliant: number;
  outOfStock: number;
  belowMinimum: number;
  criticalShortages: number;
}

export type MaradResource<Summary> =
  | { status: 'ready'; summary: Summary; rows?: MaradRow[] }
  | { status: 'unavailable' }
  | { status: 'rate_limited'; retryAfter: string | null };

export interface MaradSnapshot {
  status: 'ready';
  vesselId: number;
  checkedAt: string;
  jobs: MaradResource<MaradJobsSummary>;
  parts: MaradResource<MaradPartsSummary>;
}

export const MARAD_MAINTENANCE_WEIGHTS = { jobs: 75, parts: 25 } as const;

export function calculateMaradMaintenance(jobs: MaradJobsSummary | null, parts: MaradPartsSummary | null) {
  const scheduled = jobs ? jobs.onSchedule + jobs.aboutToExpire + jobs.overdue : 0;
  const jobsScore = jobs && scheduled > 0 ? 100 * (jobs.onSchedule + jobs.aboutToExpire) / scheduled : null;
  const partsScore = parts && parts.stockKnown > 0 ? 100 * parts.stockCompliant / parts.stockKnown : null;
  const score = jobsScore !== null && partsScore !== null
    ? (MARAD_MAINTENANCE_WEIGHTS.jobs * jobsScore + MARAD_MAINTENANCE_WEIGHTS.parts * partsScore) / 100
    : null;
  return { score, jobsScore, partsScore };
}

export function summarizeMaradSnapshots(snapshots: MaradSnapshot[]) {
  const jobs: MaradJobsSummary = { total: 0, overdue: 0, criticalOverdue: 0, aboutToExpire: 0, onSchedule: 0, noInterval: 0 };
  const parts: MaradPartsSummary = { total: 0, stockKnown: 0, stockCompliant: 0, outOfStock: 0, belowMinimum: 0, criticalShortages: 0 };
  let jobsRead = 0;
  let partsRead = 0;
  let readings = 0;
  for (const snapshot of new Map(snapshots.map(entry => [entry.vesselId, entry])).values()) {
    if (snapshot.jobs.status === 'ready') {
      jobsRead++;
      const summary = snapshot.jobs.summary;
      jobs.total += summary.total;
      jobs.overdue += summary.overdue;
      jobs.criticalOverdue += summary.criticalOverdue;
      jobs.aboutToExpire += summary.aboutToExpire;
      jobs.onSchedule += summary.onSchedule;
      jobs.noInterval += summary.noInterval;
    }
    if (snapshot.parts.status === 'ready') {
      partsRead++;
      const summary = snapshot.parts.summary;
      parts.total += summary.total;
      parts.stockKnown += summary.stockKnown;
      parts.stockCompliant += summary.stockCompliant;
      parts.outOfStock += summary.outOfStock;
      parts.belowMinimum += summary.belowMinimum;
      parts.criticalShortages += summary.criticalShortages;
    }
    if (snapshot.jobs.status === 'ready' && snapshot.parts.status === 'ready') readings++;
  }
  return { jobs, parts, jobsRead, partsRead, readings };
}

export function combineMaradMaintenance(snapshots: MaradSnapshot[], expectedVesselCount: number) {
  const { jobs, parts, jobsRead, partsRead, readings } = summarizeMaradSnapshots(snapshots);
  const scores = calculateMaradMaintenance(
    expectedVesselCount > 0 && jobsRead === expectedVesselCount ? jobs : null,
    expectedVesselCount > 0 && partsRead === expectedVesselCount ? parts : null,
  );
  return { ...scores, readings, expectedVesselCount };
}
