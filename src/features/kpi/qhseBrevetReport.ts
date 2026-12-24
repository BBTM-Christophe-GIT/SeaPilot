import {
  buildHrKpiReportSections, getHrCountBreakdowns, getHrFunctionDistribution, HR_KPI_REPORT_CHOICES,
} from '../humanResources/hrKpiReportData';
import type { HrKpiReportSection } from '../humanResources/hrKpiReportPdf';
import {
  buildHumanResourcesDashboard, buildMonthlyStaffEvolution, buildPermanentWorkforceTurnover,
  buildStaffEvolution, buildWorkforceExitBreakdown, buildWorkforceTurnover, isPersonEmployedOn,
  type WorkforceExitBreakdown, type WorkforceTurnoverMetric,
} from '../humanResources/peopleQueries';
import { consumptionCutoff, consumptionYears } from './qhseConsumption';
import { scopeMaritimeSnapshot } from './qhseMaritimeReports';
import type { QhseReportOptions, QhseReportSnapshot } from './qhseReportData';

// The RH export covers nine sections. The dashboard also displays exits for all contract types.
const exitsChoice = { id: 'sorties', label: 'Sorties tous contrats' } as const;
export const BREVET_REPORT_CHOICES = [...HR_KPI_REPORT_CHOICES, exitsChoice] as const;
export interface BrevetExits {
  kind: 'exits';
  title: string;
  period: string;
  rate: WorkforceTurnoverMetric;
  breakdown: WorkforceExitBreakdown;
}

export function buildBrevetReport(input: QhseReportSnapshot, options: QhseReportOptions = {}) {
  const selected = new Set(options.brevetIds ?? BREVET_REPORT_CHOICES.map(({ id }) => id));
  if (!BREVET_REPORT_CHOICES.some(({ id }) => selected.has(id))) {
    throw new Error('Sélectionnez au moins un indicateur RH.');
  }
  const roster = input.brevet ?? input;
  const canReadMedical = input.brevet?.canReadMedical !== false;
  const { people, scope, warnings } = scopeMaritimeSnapshot({ ...input, people: roster.people, hrDocuments: roster.hrDocuments }, options);
  const asOf = consumptionCutoff(options);
  const years = consumptionYears(input).filter((year) => year <= Number(asOf.slice(0, 4)));
  const assignedOnly = Boolean(scope.vesselId || scope.vesselIds?.length || scope.projectId || scope.projectIds?.length);
  const sections: Array<HrKpiReportSection | BrevetExits> = [];
  if (!people.length || !years.length) {
    const message = !years.length ? 'Aucune année écoulée ou en cours dans la sélection.'
      : assignedOnly ? 'Aucune affectation RH disponible pour les navires et projets sélectionnés.'
        : 'Aucune donnée RH disponible sur le périmètre autorisé.';
    return { asOf, sections, message };
  }

  // The status in hr_documents is a current snapshot, not an end-of-year history.
  // Match the default RH roster for the cards, functions and age pyramid. Former employees
  // remain part of the workforce history and of the turnover denominator.
  const current = people.filter((person) => isPersonEmployedOn(person, asOf));
  const currentIds = new Set(current.map(({ id }) => id));
  const documents = roster.hrDocuments?.filter(({ personId, categoryKey }) =>
    (canReadMedical || categoryKey !== 'medical_visit') && (personId === null ? !assignedOnly : currentIds.has(personId))) ?? [];
  const dashboard = buildHumanResourcesDashboard(current, documents, asOf);
  const breakdowns = getHrCountBreakdowns(dashboard.metrics);
  if (!canReadMedical) breakdowns.renewal = breakdowns.renewal.filter((item) => item.label !== 'Visites médicales');
  const missingDocuments = !roster.hrDocuments || warnings.some((warning) => warning.startsWith('Documents RH'));
  const documentChoices = new Set(['revalidation', 'urgent', 'conformite']);
  const available = [...selected].filter((id) => (canReadMedical || id !== 'conformite') && (!missingDocuments || !documentChoices.has(id)));
  const message = available.length === selected.size ? '' : missingDocuments
    ? 'Documents RH indisponibles. Les indicateurs liés aux documents ne sont pas calculés.'
    : 'Ce rapport se limite aux catégories de documents accessibles à votre profil.';

  const selectedYear = years.length === 1 ? years[0] : null;
  const evolution = selectedYear === null
    ? buildStaffEvolution(people, years, asOf).map(({ year, count }) => ({ label: String(year), count }))
    : buildMonthlyStaffEvolution(people, selectedYear, asOf);
  const evolutionPeriod = selectedYear === null
    ? 'Fin de période par année'
    : `Janvier - ${evolution.at(-1)?.label} ${selectedYear}`;
  const startsOn = selectedYear === null ? undefined : `${selectedYear - 1}-12-31`;
  const endsOn = selectedYear === null || selectedYear === Number(asOf.slice(0, 4)) ? asOf : `${selectedYear}-12-31`;
  const trailingTurnover = buildPermanentWorkforceTurnover(people, asOf);
  const periodTurnover = selectedYear === null ? trailingTurnover : buildPermanentWorkforceTurnover(people, endsOn, startsOn);
  sections.push(...buildHrKpiReportSections({
    selectedIds: available, metrics: dashboard.metrics, breakdowns,
    asOf, agePeople: current, distribution: getHrFunctionDistribution(dashboard.activePeople),
    evolution, evolutionPeriod, selectedYear, trailingTurnover, periodTurnover,
  }));
  if (selected.has(exitsChoice.id)) {
    sections.push({
      kind: 'exits', title: exitsChoice.label, period: selectedYear === null ? '12 derniers mois' : String(selectedYear),
      rate: buildWorkforceTurnover(people, endsOn, startsOn),
      breakdown: buildWorkforceExitBreakdown(people, endsOn, startsOn),
    });
  }
  const { metrics } = dashboard;
  const numericValues: Record<string, number> = Object.fromEntries(Object.entries({
    effectif: metrics.activePeople,
    revalidation: metrics.renewalDue,
    urgent: metrics.urgent,
    conformite: metrics.medicalComplianceRate,
    turnover: periodTurnover.rate,
    anciennete: metrics.averageTenureYears,
  }).filter(([id]) => available.includes(id)));
  return { asOf, sections, message, numericValues };
}
