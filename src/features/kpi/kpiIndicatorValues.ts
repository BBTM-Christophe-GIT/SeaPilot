import { formatHrMetric } from '../humanResources/hrKpiReportData';
import { KPI_INDICATOR_OPTIONS, type KpiIndicatorOption } from './kpiIndicatorCatalog';
import { buildKpiOverview } from './kpiOverviewData';
import { BREVET_REPORT_CHOICES, buildBrevetReport } from './qhseBrevetReport';
import { consumptionCutoff } from './qhseConsumption';
import {
  environmentIndicators, maritimeYearSnapshot, portCallIndicators, preventionIndicators, trainingIndicators,
} from './qhseMaritimeReports';
import { QHSE_REPORT_CATALOG, type QhseReportId } from './qhseReportCatalog';
import { buildQhseReportContent, type QhseReportMetric, type QhseReportOptions, type QhseReportSnapshot } from './qhseReportData';

interface Reading {
  value: string | null;
  detail: string;
  /** Unrounded in the displayed unit. Percentages use 0–100, survey scores use 0–4. */
  numericValue?: number | null;
}
export interface KpiIndicatorValue extends KpiIndicatorOption, Reading {}

const date = (day: string) => day.split('-').reverse().join('/');
const read = (value: string | null, detail = '', numericValue: number | null = null): Reading => ({
  value: value === '—' ? null : value, detail,
  numericValue: value !== null && value !== '—' && Number.isFinite(numericValue) ? numericValue : null,
});
const number = (value: number | null, detail = '', unit = '', digits = 2) =>
  read(value === null ? null : formatHrMetric(value, digits) + unit, detail, value);
const metric = (item: QhseReportMetric, detail = item.detail) => read(item.value, detail, item.numericValue);
type Readings = Record<string, Reading>;

function brevetReadings(snapshot: QhseReportSnapshot, options: QhseReportOptions): Readings {
  // Only the roster and documents explicitly authorized for the Brevets chapter may be used.
  if (!snapshot.brevet) return {};
  const selected = BREVET_REPORT_CHOICES.filter(({ id }) => !options.brevetIds || options.brevetIds.includes(id));
  if (!selected.length) return {};
  const { sections, asOf, message, numericValues } = buildBrevetReport(snapshot, options);
  const readings: Readings = {};
  const current = 'Au ' + date(asOf);
  for (const { id, label } of selected) {
    const key = 'brevet.' + id;
    const section = sections.find(({ title }) => title === label);
    if (!section) {
      readings[key] = read(null, message);
      continue;
    }
    switch (section.kind) {
      case 'metrics': {
        const [first, ...others] = section.items;
        if (id === 'turnover') {
          const period = others[0] ?? first;
          readings[key] = read(period.value, [period.detail, '12 derniers mois · ' + first.value].join(' · '), numericValues?.[id]);
        } else {
          const detail = others.map(({ label, value }) => label + ' ' + value);
          readings[key] = read(first.value, [current, first.detail, ...detail].filter(Boolean).join(' · '), numericValues?.[id]);
        }
        break;
      }
      case 'trend': {
        const first = section.points[0];
        const last = section.points.at(-1);
        const months = section.points.map(({ label, count }) => label + ' ' + count);
        readings[key] = first && last
          ? read(first.count + ' à ' + last.count, [section.periodLabel, 'Dernier effectif ' + last.count, ...months].join(' · '), last.count)
          : read(null);
        break;
      }
      case 'functions':
        readings[key] = number(section.groups.length, [current, ...section.groups.map((g) => g.label + ' ' + g.count)].join(' · '));
        break;
      case 'age': {
        const { population, totals, bands, unknownAge } = section.model;
        const ages = bands.map((band) => band.label + ' ' + (band.women + band.men));
        readings[key] = number(population, [current, 'Femmes ' + totals.women, 'Hommes ' + totals.men,
          'Genre inconnu ' + totals.unknownSex, 'Âge inconnu ' + unknownAge, ...ages].join(' · '));
        break;
      }
      case 'exits':
        readings[key] = number(section.rate.rate,
          [section.rate.departures + ' départ(s)', ...section.breakdown.byContract.map((g) => g.label + ' ' + g.count)].join(' · '), ' %', 1);
        break;
    }
  }
  return readings;
}

/** Scope the authorized roster before deriving either annual figures or monthly history. */
export function indicatorScope(input: QhseReportSnapshot, options: QhseReportOptions) {
  const year = input.scope.year;
  const cutoff = options.asOfDate || input.scope.cutoffDate || consumptionCutoff();
  const asOfDate = cutoff < `${year}-12-31` ? cutoff : `${year}-12-31`;
  const observed = cutoff.startsWith(`${year}-`);
  const snapshot = maritimeYearSnapshot({ ...input, people: input.brevet?.people ?? [], hrDocuments: input.brevet?.hrDocuments }, year, { asOfDate });
  return { snapshot, asOfDate, cutoff, observed };
}

/** DPR measures use exactly the same raw amounts and units for a single month and for the year. */
export function dprIndicatorReadings(snapshot: QhseReportSnapshot, period: QhseReportOptions): Readings {
  const readings: Readings = {};
  // Distinguish an empty declaration from a missing register. Keep incompatible waste units separate.
  if (snapshot.reports.length) {
    const { exercises, tbt } = preventionIndicators(snapshot);
    readings['safety.exercises'] = metric(exercises, 'DPR soumis ou validés');
    readings['safety.tbt'] = metric(tbt);
    const { water, fuel, emitted, avoided, baseline, solids, liquids } = environmentIndicators(snapshot);
    readings['environment.water'] = metric(water, 'Avitaillements déclarés');
    readings['environment.fuel'] = metric(fuel);
    readings['environment.emitted'] = metric(emitted, 'Émissions estimées');
    readings['environment.avoided'] = metric(avoided, 'Réduction estimée');
    readings['environment.baseline'] = number(baseline, 'Facteur MDO à la date du DPR', ' tCO₂e');
    for (const [key, unit, waste] of [['solid', 'kg', solids], ['liquid', 'L', liquids]] as const) {
      readings['environment.' + key] = number(waste.length ? waste.reduce((sum, row) => sum + row.quantity, 0) : null,
        'Quantités déclarées', ' ' + unit);
    }
  }
  if (snapshot.reports.length || snapshot.portCalls.length) {
    const { count, duration, average, incomplete, categories } = portCallIndicators(snapshot, period);
    readings['operations.calls'] = metric(count);
    readings['operations.duration'] = metric(duration, 'Escales complètes');
    readings['operations.average'] = metric(average, 'Escales complètes');
    readings['operations.incomplete'] = metric(incomplete);
    for (const [key, category] of [['call14', 'port-call-14h'], ['call24', 'port-call-24h'], ['standby', 'weather-standby']]) {
      const row = categories.find((item) => item.key === category);
      if (row) readings['operations.' + key] = number(row.average, row.timed + ' durée(s) complète(s)', ' h');
    }
  }
  return readings;
}

/** One year per view. No average of annual rates, carry-forward of missing months or export of individual records. */
export function buildKpiIndicatorValues(input: QhseReportSnapshot, options: QhseReportOptions = {}): KpiIndicatorValue[] {
  const year = input.scope.year;
  const { snapshot, asOfDate, cutoff, observed } = indicatorScope(input, options);
  const period = { asOfDate };
  const { annual: [annual], renewals, open, overdue } = buildKpiOverview(snapshot, { asOfDate: cutoff });
  const content = (id: QhseReportId) =>
    buildQhseReportContent(QHSE_REPORT_CATALOG.find((report) => report.id === id)!, snapshot, period);
  const stock = 'Stock au ' + date(asOfDate);
  const readings: Readings = {
    'safety.tf': number(annual.tf, 'Accidents avec arrêt par million d’heures'),
    'safety.tg': number(annual.tg, 'Jours perdus pour 1 000 h', '', 3),
    'safety.trir': number(annual.trir, 'Accidents enregistrables par million d’heures'),
    'safety.far': number(annual.far, 'Décès pour 100 millions d’heures'),
    'safety.hours': number(annual.hours, annual.reference ? 'Historique annuel officiel' : 'Registre d’exposition', ' h'),
    'safety.personDays': number(annual.personDays, 'Journées-personnes'),
    'safety.open': number(open, stock),
    'safety.overdue': number(overdue, stock),
    ...brevetReadings(snapshot, { ...options, asOfDate }),
    ...dprIndicatorReadings(snapshot, period),
  };
  for (const key of ['lostDays', 'tri', 'lti', 'fat', 'lwdc', 'rwc', 'mtc', 'fac', 'nearMiss', 'observations', 'commuting'] as const) {
    readings['safety.' + key] = number(annual.available ? annual[key] : null, 'Registre HSE');
  }

  if (snapshot.brevet && snapshot.people.length && !snapshot.warnings.some((warning) => warning.startsWith('Ressources humaines'))) {
    const [headcount, hires, departures, roles] = content('hr-management').metrics;
    const [, knownAge, averageAge, missingGender] = content('hr-age-pyramid').metrics;
    Object.assign(readings, {
      'hr.headcount': metric(headcount), 'hr.hires': metric(hires), 'hr.departures': metric(departures),
      'hr.roles': metric(roles), 'hr.knownAge': metric(knownAge), 'hr.averageAge': metric(averageAge),
      'hr.missingGender': metric(missingGender),
    });
    if (snapshot.hrDocuments && !snapshot.warnings.some((warning) => warning.startsWith('Documents RH'))) {
      const { renewals: due, affected, visits, undated } = trainingIndicators(snapshot, period);
      readings['training.month'] = number(renewals, 'Échéances de ' + asOfDate.slice(5, 7) + '/' + asOfDate.slice(0, 4));
      readings['training.renewals'] = metric(due);
      readings['training.people'] = metric(affected, 'Renouvellements de titres');
      if (visits) readings['training.medical'] = metric(visits);
      readings['training.undated'] = metric(undated);
    }
  }

  const source = input.socialGovernance;
  const governance = source?.byYear?.[year] ?? (source?.years.length === 1 && source.years[0] === year ? source : undefined);
  if (governance) {
    const company = 'Entreprise · ' + year;
    readings['governance.reviews'] = number(governance.reviewCount, company);
    readings['governance.respondents'] = number(governance.respondentCount, company);
    readings['governance.proposals'] = number(governance.proposals.filter((item) => item.selected).length, company);
    readings['governance.discrimination'] = number(governance.discriminationCount, company);
    for (const axis of governance.radar) {
      readings['governance.' + axis.key] = number(axis.responseCount ? axis.value : null, company + ' · ' + axis.responseCount + ' réponse(s)', ' / 4');
    }
  }
  const radar = snapshot.radar?.years.find((item) => item.year === year);
  if (radar && radar.asOf <= asOfDate) {
    const month = Number(radar.asOf.slice(5, 7)) - 1;
    const detail = 'Radar au ' + date(radar.asOf) + ' · tous projets';
    for (const axis of radar.axes) {
      for (const criterion of axis.criteria) {
        readings['radar.' + axis.key + '.' + criterion.id] = number(criterion.values[month] ?? null, detail, ' %');
      }
    }
  }
  // The current state of a dossier or action has no historical archive.
  if (!observed) {
    for (const id of ['safety.open', 'safety.overdue', 'brevet.revalidation', 'brevet.urgent', 'brevet.conformite', 'training.undated', 'training.month']) {
      if (readings[id]) readings[id] = read(null, 'État non archivé pour cette année');
    }
  }
  return KPI_INDICATOR_OPTIONS.flatMap((indicator) => {
    if (indicator.processKey === 'humanResources' && indicator.reportId !== 'home-radar' && !snapshot.brevet) return [];
    if (snapshot.brevet?.canReadMedical === false
      && ['training.medical', 'brevet.conformite', 'radar.humanResources.medical'].includes(indicator.id)) return [];
    const reading = readings[indicator.id];
    // Optional chapters only expose the selected, authorized indicators.
    if (!reading && (indicator.reportId === 'hr-brevets' || indicator.reportId === 'home-radar')) return [];
    return [{ ...indicator, ...(asOfDate < `${year}-01-01` ? read(null, 'Année à venir') : reading ?? read(null, 'Données indisponibles')) }];
  });
}
