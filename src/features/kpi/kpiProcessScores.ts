import { defaultKpiTarget, type KpiOrganization, type KpiTarget } from './kpiOrganization';

export interface KpiMeasurement {
  id: string;
  numericValue?: number | null;
}

export function targetFor(organization: KpiOrganization, id: string): KpiTarget {
  return organization.targets?.[id] ?? defaultKpiTarget(id);
}

/** Return a percentage, not a ratio. Missing data and disabled targets have no weight. */
export function kpiAttainment(value: number | null | undefined, { weight, direction, target }: KpiTarget) {
  if (value == null || !Number.isFinite(value) || target === null || !Number.isFinite(target) || target < 0
    || !Number.isFinite(weight) || weight <= 0) return null;
  if (direction === 'max') return value <= target ? 100 : 100 * target / value;
  if (value >= target) return 100;
  return target === 0 ? 0 : 100 * Math.max(0, value) / target;
}

/** One source of truth for the dashboard, process cards and PDF, independent of print selections. */
export function kpiProcessScores(organization: KpiOrganization, indicators: readonly KpiMeasurement[]) {
  const values = new Map(indicators.map((item) => [item.id, item.numericValue]));
  const owner = new Map(organization.categories.map((category) => [category.id, category.processId]));
  const totals = new Map(organization.processes.map(({ id }) => [id, { sum: 0, weight: 0, count: 0, configured: 0 }]));
  for (const id of organization.indicatorOrder) {
    const rule = targetFor(organization, id);
    if (rule.weight <= 0 || rule.target === null) continue;
    const total = totals.get(owner.get(organization.indicatorCategories[id]) ?? '');
    if (!total) continue;
    total.configured++;
    const score = kpiAttainment(values.get(id), rule);
    if (score === null) continue;
    total.sum += rule.weight * score;
    total.weight += rule.weight;
    total.count++;
  }
  return organization.processes.map(({ id, label }) => {
    const { sum, weight, count, configured } = totals.get(id)!;
    const score = weight > 0 ? Math.round(sum / weight * 10) / 10 : null;
    const scoreLabel = !configured ? 'Aucune cible active' : !count ? 'Mesures indisponibles'
      : count + '/' + configured + (configured === 1 ? ' cible mesurée' : ' cibles mesurées');
    return { id, label, score, scoreLabel };
  });
}

export function kpiUnit(id: string) {
  if (id.startsWith('radar.') || ['safety.tbt', 'brevet.conformite', 'brevet.turnover', 'brevet.sorties'].includes(id)) return '%';
  if (/^governance\.(presence|missions|crew|position|recognition)$/.test(id)) return '/ 4';
  if (/^operations\.(duration|average|call14|call24|standby)$/.test(id) || id === 'safety.hours') return 'h';
  if (/^environment\.(emitted|baseline|avoided)$/.test(id)) return 'tCO₂e';
  if (id === 'environment.water' || id === 'environment.fuel') return 'm³';
  if (id === 'environment.solid') return 'kg';
  if (id === 'environment.liquid') return 'L';
  if (id === 'brevet.anciennete' || id === 'hr.averageAge') return 'ans';
  return '';
}

export function formatKpiTarget(id: string, rule: KpiTarget) {
  if (rule.target === null) return 'Sans cible';
  const unit = kpiUnit(id);
  return [rule.direction === 'max' ? '≤' : '≥', rule.target.toLocaleString('fr-FR', { maximumFractionDigits: 10 }), unit].filter(Boolean).join(' ');
}
