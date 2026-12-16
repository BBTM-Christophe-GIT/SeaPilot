import { liftingDeadline, type LiftingInspection } from './liftingModel';

export type LiftingReportStatus = 'valid' | 'soon' | 'expired' | 'draft' | 'archived';

type ReportRow = { report: LiftingInspection; status: LiftingReportStatus };

// PostgreSQL stores microseconds. Date.parse alone can turn two publications into a tie.
function publishedAt(timestamp: string | null) {
  if (!timestamp) return 0;
  const micros = timestamp.match(/\.\d{3}(\d{1,3})/)?.[1] || '';
  return Date.parse(timestamp) * 1000 + Number(micros.padEnd(3, '0'));
}

// Match private.retire_previous_lifting_reports before applying any year filter.
export function liftingReportHistory(inspections: LiftingInspection[], today: string): ReportRow[] {
  const ordered = [...inspections].sort((a, b) =>
    b.issued_on.localeCompare(a.issued_on) || publishedAt(b.published_at) - publishedAt(a.published_at) || b.id - a.id,
  );
  const seen = new Set<string>();
  const current: ReportRow[] = [];
  const drafts: ReportRow[] = [];
  const archives: ReportRow[] = [];

  for (const report of ordered) {
    const key = `${report.company_id}:${report.vessel_id}:${report.kind}`;
    if (report.status === 'draft') {
      drafts.push({ report, status: 'draft' });
    } else if (seen.has(key)) {
      archives.push({ report, status: 'archived' });
    } else {
      seen.add(key);
      current.push({ report, status: liftingDeadline(report.expires_on, today) || 'valid' });
    }
  }

  return [...current, ...drafts, ...archives];
}
