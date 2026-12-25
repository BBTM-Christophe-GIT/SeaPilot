import {
  buildPermanentWorkforceTurnover, buildWorkforceTenure, buildWorkforceTurnover,
  getPersonEmploymentPeriods, isPersonEmployedOn,
} from '../humanResources/peopleQueries';
import { KPI_INDICATOR_OPTIONS } from './kpiIndicatorCatalog';
import { buildKpiIndicatorValues, dprIndicatorReadings, indicatorScope } from './kpiIndicatorValues';
import { monthlySafetyRates } from './kpiOverviewData';
import { maritimeAnnualSafety, portCallIndicators, trainingIndicators } from './qhseMaritimeReports';
import { workforceAgeMetrics, type QhseReportOptions, type QhseReportSnapshot } from './qhseReportData';

type History = Record<string, (number | null)[]>;
type Period = ReturnType<typeof indicatorScope>;
const monthOf = (day: string) => Number(day.slice(5, 7)) - 1;
const monthEnd = (year: number, month: number) => new Date(Date.UTC(year, month + 1, 0)).toISOString().slice(0, 10);

function dprHistory({ snapshot, asOfDate }: Period, result: History) {
  const { calls } = portCallIndicators(snapshot, { asOfDate });
  for (let month = 0; month <= monthOf(asOfDate); month++) {
    const reports = snapshot.reports.filter((row) => monthOf(row.reportDate) === month);
    const ids = new Set(reports.map((report) => report.id));
    const belongs = ({ dprId }: { dprId: number }) => ids.has(dprId);
    // Date calls by local arrival, as in the port report. Undated calls stay with their DPR.
    const portCalls = calls.filter((call) => call.arrivalDay
      ? call.arrivalDay.startsWith(`${snapshot.scope.year}-`) && monthOf(call.arrivalDay) === month && call.arrivalDay <= asOfDate
      : belongs(call));
    if (!reports.length && !portCalls.length) continue;
    const readings = dprIndicatorReadings({
      ...snapshot, reports, portCalls, metrics: snapshot.metrics.filter(belongs), supplies: snapshot.supplies.filter(belongs),
      exercises: snapshot.exercises.filter(belongs), hseActions: snapshot.hseActions.filter(belongs), waste: snapshot.waste.filter(belongs),
    }, { asOfDate });
    for (const [id, reading] of Object.entries(readings)) result[id][month] = reading.numericValue ?? null;
  }
}

function safetyHistory({ snapshot, cutoff, asOfDate }: Period, result: History) {
  const options = { asOfDate: cutoff };
  const [annual] = maritimeAnnualSafety(snapshot, options);
  const hours = annual.exposure.reduce((sum, item) => sum + item.hours, 0);
  const days = new Set(annual.exposure.filter((item) => item.personId !== null).map((item) => `${item.personId}:${item.date}`)).size;
  const splitHours = !annual.reference || Math.abs(hours - annual.reference.workedHours) < .01;
  const splitDays = !annual.reference || days === annual.reference.personDays;
  // Match the existing HSE charts: cumulative rates only where that month has exposure.
  // A historical official total without a matching monthly register is one year-end point.
  const rates = splitHours && annual.exposure.length ? monthlySafetyRates(annual, cutoff) : null;
  for (const key of ['tf', 'tg', 'trir', 'far'] as const) {
    if (rates) {
      result['safety.' + key] = rates[key];
    } else if (annual.reference) result['safety.' + key][11] = annual[key];
  }
  if (!splitHours || (annual.reference && !annual.exposure.length)) result['safety.hours'][11] = annual.hours;
  if (!splitDays || (annual.reference && !annual.exposure.length)) result['safety.personDays'][11] = annual.personDays;
  for (let month = 0; month <= monthOf(asOfDate); month++) {
    const exposureRecords = annual.exposure.filter((item) => monthOf(item.date) === month);
    const safetyEvents = annual.events.filter((item) => monthOf(item.date) === month);
    if (!exposureRecords.length && !safetyEvents.length) continue;
    // The annual registry already reconciled linked actions with their HSE events.
    const [row] = maritimeAnnualSafety({ ...snapshot, actions: [], annualReferences: [], exposureRecords, safetyEvents }, options);
    if (splitHours) result['safety.hours'][month] = row.hours;
    if (splitDays) result['safety.personDays'][month] = row.personDays;
    if (!annual.available) continue;
    for (const key of ['lostDays', 'tri', 'lti', 'fat', 'lwdc', 'rwc', 'mtc', 'fac', 'nearMiss', 'observations', 'commuting'] as const) {
      result['safety.' + key][month] = row[key];
    }
  }
}

function workforceHistory({ snapshot, asOfDate }: Period, result: History, visible: Set<string>) {
  const { people, scope, warnings } = snapshot;
  if (!snapshot.brevet || !people.length || warnings.some((item) => item.startsWith('Ressources humaines'))) return;
  // Match the Brevets population: documented assignments in the selected year and scope,
  // with headcount reconstructed from employment periods (including rehires).
  const contracts = people.flatMap(getPersonEmploymentPeriods);
  const startsOn = `${scope.year - 1}-12-31`;
  const training = snapshot.hrDocuments && !warnings.some((item) => item.startsWith('Documents RH'))
    ? trainingIndicators(snapshot, { asOfDate }) : null;
  for (let month = 0; month <= monthOf(asOfDate); month++) {
    const at = month === monthOf(asOfDate) ? asOfDate : monthEnd(scope.year, month);
    const inMonth = (day: string) => day.startsWith(at.slice(0, 7)) && day <= at;
    const current = people.filter((item) => isPersonEmployedOn(item, at));
    const { known, average, missingGender } = workforceAgeMetrics(current, at);
    result['hr.headcount'][month] = current.length;
    result['hr.hires'][month] = contracts.filter((item) => inMonth(item.hiredOn)).length;
    result['hr.departures'][month] = contracts.filter((item) => inMonth(item.departedOn)).length;
    result['hr.knownAge'][month] = known.length;
    result['hr.averageAge'][month] = average;
    result['hr.missingGender'][month] = missingGender;
    for (const id of ['brevet.effectif', 'brevet.evolution', 'brevet.ages']) {
      if (visible.has(id)) result[id][month] = current.length;
    }
    if (visible.has('brevet.anciennete')) result['brevet.anciennete'][month] = buildWorkforceTenure(current, at).averageTenureYears;
    if (visible.has('brevet.turnover')) result['brevet.turnover'][month] = buildPermanentWorkforceTurnover(people, at, startsOn).rate;
    if (visible.has('brevet.sorties')) result['brevet.sorties'][month] = buildWorkforceTurnover(people, at, startsOn).rate;
    if (!training) continue;
    // Calendar of known expiry dates, not a reconstruction of past compliance.
    const due = training.due.filter((item) => monthOf(item.expiresOn) === month);
    result['training.renewals'][month] = due.length;
    result['training.people'][month] = new Set(due.map((item) => item.personId)).size;
    result['training.month'][month] = due.length;
    if (training.medical) result['training.medical'][month] = training.medical.filter((item) => monthOf(item.expiresOn) === month).length;
  }
}

/**
 * One January–December series per catalog ID in the indicator's native unit.
 * Null covers missing, restricted and future data. Current stocks and role labels are
 * not versioned, and company-wide surveys are annual: never extend them over a year.
 * Radar inputs are already vessel-scoped and, like Home, cover all projects.
 */
export function buildKpiIndicatorHistory(input: QhseReportSnapshot, options: QhseReportOptions = {}): History {
  const result: History = Object.fromEntries(KPI_INDICATOR_OPTIONS.map(({ id }) => [id, Array<number | null>(12).fill(null)]));
  const period = indicatorScope(input, options);
  const { snapshot, asOfDate } = period;
  if (asOfDate < `${snapshot.scope.year}-01-01`) return result;
  const values = buildKpiIndicatorValues(input, options);
  const visible = new Set(values.map(({ id }) => id));
  const snapshots = new Set(['safety.open', 'safety.overdue', 'training.undated', 'brevet.urgent', 'brevet.revalidation',
    'brevet.conformite', 'brevet.fonctions', 'hr.roles']);
  for (const { id, numericValue } of values) {
    if (snapshots.has(id) || id.startsWith('governance.')) result[id][monthOf(asOfDate)] = numericValue ?? null;
  }
  dprHistory(period, result);
  safetyHistory(period, result);
  workforceHistory(period, result, visible);
  const radar = snapshot.radar?.years.find((item) => item.year === snapshot.scope.year);
  if (radar) {
    for (const axis of radar.axes) {
      for (const criterion of axis.criteria) {
        const id = `radar.${axis.key}.${criterion.id}`;
        if (!result[id] || (id === 'radar.humanResources.medical' && snapshot.brevet?.canReadMedical === false)) continue;
        for (let month = 0; month <= Math.min(monthOf(radar.asOf), monthOf(asOfDate)); month++) {
          const date = month === monthOf(radar.asOf) ? radar.asOf : monthEnd(radar.year, month);
          const value = criterion.values[month];
          if (date <= asOfDate && typeof value === 'number' && Number.isFinite(value)) result[id][month] = value;
        }
      }
    }
  }
  return result;
}
