import type { ProcessPerformanceSources } from './processPerformance';

type Dated = { created_at?: string; updated_at?: string; issued_on?: string; resolved_at?: string };
const parisDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' });
export function historyDate(stamp: string | null | undefined) {
  if (!stamp) return '';
  const millis = Date.parse(stamp);
  return Number.isFinite(millis) ? parisDate.format(millis) : '';
}
const prior = (stamp: string | null | undefined, day: string) => {
  const date = historyDate(stamp);
  return Boolean(date && date <= day);
};

/** Replay only dated facts. A later receipt, validation or finding resolution
 * must never improve a previous month's score. Undated states are unknown. */
export function historicalSources(raw: ProcessPerformanceSources, day: string): ProcessPerformanceSources {
  const known = (row: object) => prior((row as Dated).updated_at, day);
  const created = (row: object) => prior((row as Dated).created_at, day);
  const documents = raw.documents?.filter((item) => item.issuedOn ? item.issuedOn <= day : known(item))
    .map((item) => item.expiresOn && ['expired', 'renew_due'].includes(item.status)
      ? { ...item, status: 'valid' as const } : item) ?? null;
  const reviews = raw.reviews?.filter(created).map((review) => ({
    ...review, status: review.manager_validated_at && !prior(review.manager_validated_at, day)
      ? 'scheduled' : review.status,
  })) ?? null;
  const purchases = raw.purchases?.filter((item) => prior(item.requested_on, day)).map((item) => {
    const ordered = prior(item.ordered_on, day);
    const received = prior(item.received_on, day);
    return { ...item, ordered_on: ordered ? item.ordered_on : null, received_on: received ? item.received_on : null,
      expected_delivery_on: ordered || known(item) ? item.expected_delivery_on : null,
      status: received ? 'Reçu' : known(item) && !item.received_on ? item.status : '',
      approval_status: known(item) ? item.approval_status : null };
  }) ?? null;
  const audits = raw.audits?.filter(created) ?? null;
  const findings = raw.findings?.filter(created).map((item) => ({
    ...item, status: ['resolved', 'closed'].includes(item.status) && !prior((item as Dated).resolved_at, day)
      ? 'open' : item.status,
  })) ?? null;
  const fleetDocuments = raw.fleetDocuments?.filter((item) => {
    const issued = (item as Dated).issued_on;
    return issued ? issued <= day : known(item);
  }).map((item) => ({ ...item, planned_on: known(item) ? item.planned_on : null,
    status: item.expires_on && /expired|échu|expir|renew|revalid/i.test(item.status ?? '') ? 'valid' : item.status })) ?? null;
  return {
    ...raw, documents, reviews, purchases, audits, findings, fleetDocuments,
    actions: raw.actions?.filter((item) => known(item) || prior(item.completedOn, day)) ?? null,
    auditSites: raw.auditSites?.filter(created) ?? null,
    procedures: raw.procedures?.filter((item) => prior(item.diffusion_on, day)) ?? null,
  };
}
