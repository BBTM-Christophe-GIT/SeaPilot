import { buildHrAgePyramid } from './hrAgePyramidModel';
import type { HrKpiReportSection } from './hrKpiReportPdf';
import {
  HR_SEDENTARY_FUNCTIONS,
  type HumanResourcesDashboardGroup,
  type HumanResourcesDashboardMetrics,
  type PersonRecord,
  type WorkforceTurnoverMetric,
} from './peopleQueries';

export const HR_KPI_REPORT_CHOICES = [
  { id: 'effectif', label: 'Effectif RH' },
  { id: 'revalidation', label: 'À revalider' },
  { id: 'urgent', label: 'Urgent' },
  { id: 'conformite', label: 'Conformité médicale' },
  { id: 'turnover', label: 'Turnover CDI' },
  { id: 'sorties', label: 'Sorties tous contrats' },
  { id: 'anciennete', label: 'Ancienneté moyenne' },
  { id: 'evolution', label: 'Évolution des effectifs' },
  { id: 'fonctions', label: 'Effectifs par fonction' },
  { id: 'ages', label: 'Pyramide des âges et répartition hommes-femmes' },
] as const;

interface CountItem { label: string; value: number; ariaLabel?: string }

export function getHrCountBreakdowns(metrics: HumanResourcesDashboardMetrics) {
  const renewal: CountItem[] = [
    { ariaLabel: 'Certificats a revalider', label: 'Certificats', value: metrics.certificateRenewals },
    { ariaLabel: 'Visites medicales a revalider', label: 'Visites médicales', value: metrics.medicalVisitRenewals },
  ];
  if (metrics.otherRenewals > 0) {
    renewal.push({ ariaLabel: 'Autres documents a revalider', label: 'Autres documents', value: metrics.otherRenewals });
  }

  return {
    population: [
      { label: 'Sédentaires', value: metrics.sedentaryPeople },
      { label: 'Navigants', value: metrics.seafarerPeople },
      { label: 'Stagiaires', value: metrics.trainees },
    ],
    renewal,
    urgent: [
      { ariaLabel: 'Documents echus', label: 'Documents échus', value: metrics.expiredDocuments },
      { ariaLabel: 'Documents manquants', label: 'Documents manquants', value: metrics.missing },
    ],
  };
}

export function getHrFunctionDistribution(groups: HumanResourcesDashboardGroup[]) {
  const sedentaryLabels = new Set<string>(HR_SEDENTARY_FUNCTIONS);
  const firstSedentaryIndex = groups.findIndex(({ label }) => sedentaryLabels.has(label));
  const distribution = groups.filter(({ label }) => !sedentaryLabels.has(label))
    .map(({ label, people }) => ({ label, count: people.length }));

  if (firstSedentaryIndex !== -1) {
    const count = groups.reduce((total, group) => total + (sedentaryLabels.has(group.label) ? group.people.length : 0), 0);
    if (count > 0) distribution.splice(firstSedentaryIndex, 0, { label: 'Sédentaires', count });
  }

  return distribution;
}

export function formatHrMetric(value: number, maximumFractionDigits = 1): string {
  return Number.isInteger(value) ? String(value) : value.toLocaleString('fr-FR', { maximumFractionDigits });
}

function reportCountItems(totalLabel: string, total: number, items: readonly CountItem[]) {
  return [{ label: totalLabel, value: String(total) }, ...items.map(({ label, value }) => ({ label, value: String(value) }))];
}

function reportRateItem(label: string, metric: WorkforceTurnoverMetric, unit: 'départ CDI' | 'sortie') {
  const pluralUnit = unit === 'départ CDI' ? 'départs CDI' : 'sorties';
  return {
    label,
    value: `${formatHrMetric(metric.rate)} %`,
    detail: `${metric.departures} ${metric.departures > 1 ? pluralUnit : unit} · Effectif moyen ${formatHrMetric(metric.averageHeadcount, 2)} · Périmètre RH`,
  };
}

export function buildHrKpiReportSections({
  selectedIds, metrics, breakdowns, asOf, agePeople, distribution, evolution, evolutionPeriod, selectedYear,
  trailingTurnover, periodTurnover, periodExits,
}: {
  selectedIds: readonly string[];
  metrics: HumanResourcesDashboardMetrics;
  breakdowns: ReturnType<typeof getHrCountBreakdowns>;
  asOf: string;
  agePeople: readonly PersonRecord[];
  distribution: ReturnType<typeof getHrFunctionDistribution>;
  evolution: readonly { label: string; count: number }[];
  evolutionPeriod: string;
  selectedYear: number | null;
  trailingTurnover: WorkforceTurnoverMetric;
  periodTurnover: WorkforceTurnoverMetric;
  periodExits: WorkforceTurnoverMetric;
}): HrKpiReportSection[] {
  const sections: Record<(typeof HR_KPI_REPORT_CHOICES)[number]['id'], (title: string) => HrKpiReportSection> = {
    effectif: (title) => ({ title, kind: 'metrics', items: reportCountItems('Collaborateurs en poste', metrics.activePeople, breakdowns.population) }),
    revalidation: (title) => ({ title, kind: 'metrics', items: reportCountItems('Documents à revalider', metrics.renewalDue, breakdowns.renewal) }),
    urgent: (title) => ({ title, kind: 'metrics', items: reportCountItems('Documents urgents', metrics.urgent, breakdowns.urgent) }),
    turnover: (title) => ({ title, kind: 'metrics', items: [
      reportRateItem('12 derniers mois', trailingTurnover, 'départ CDI'),
      ...(selectedYear === null ? [] : [reportRateItem(String(selectedYear), periodTurnover, 'départ CDI')]),
    ] }),
    anciennete: (title) => ({ title, kind: 'metrics', items: [
      { label: title, value: `${formatHrMetric(metrics.averageTenureYears)} ans`, detail: 'Périodes travaillées cumulées' },
    ] }),
    conformite: (title) => ({ title, kind: 'metrics', items: [
      { label: 'Dossiers à jour', value: `${formatHrMetric(metrics.medicalComplianceRate)} %` },
    ] }),
    evolution: (title) => ({ title, kind: 'trend', periodLabel: evolutionPeriod, points: evolution }),
    sorties: (title) => ({ title, kind: 'metrics', items: [reportRateItem(selectedYear === null ? '12 derniers mois' : String(selectedYear), periodExits, 'sortie')] }),
    fonctions: (title) => ({ title, kind: 'functions', groups: distribution }),
    ages: (title) => ({ title, kind: 'age', model: buildHrAgePyramid(agePeople, asOf) }),
  };

  const selection = new Set(selectedIds);
  return HR_KPI_REPORT_CHOICES.filter(({ id }) => selection.has(id)).map(({ id, label }) => sections[id](label));
}
