import { isQhsePolicyId, type QhsePolicyObjective, type QhsePolicyProcess } from '../qhsePolicy/qhsePolicyModel';
import { KPI_INDICATOR_OPTIONS } from './kpiIndicatorCatalog';

type Process = { id: string; label: string };
type Category = Process & { processId: string };

export type KpiTarget = {
  /** null explicitly disables the target, including the default for a radar criterion. */
  target: number | null;
  weight: number;
  direction: 'min' | 'max';
};

export type KpiOrganization = {
  processes: Process[];
  categories: Category[];
  indicatorCategories: Record<string, string>;
  indicatorOrder: string[];
  objectiveProcesses: Record<string, string>;
  targets?: Record<string, KpiTarget>;
};

// The data source stays the same when a user moves a KPI. Only the initial grouping lives here.
const groups: Array<Process & { categories: Array<[id: string, label: string, indicators: string[]]> }> = [
  { id: 'humanResources', label: 'Ressources humaines', categories: [
    ['workforce', 'Effectifs et fonctions', ['brevet.effectif', 'brevet.evolution', 'hr.headcount', 'brevet.fonctions', 'hr.roles']],
    ['movements', 'Entrées, sorties et ancienneté', ['hr.hires', 'hr.departures', 'brevet.sorties', 'brevet.turnover', 'brevet.anciennete']],
    ['demographics', 'Âges et répartition femmes-hommes', ['brevet.ages', 'hr.averageAge', 'hr.knownAge', 'hr.missingGender']],
    ['certificates', 'Brevets et certificats', ['radar.humanResources.certificates', 'brevet.revalidation', 'brevet.urgent']],
    ['training', 'Formation et renouvellements', ['training.month', 'training.renewals', 'training.people', 'training.undated', 'radar.humanResources.planning']],
    ['reviews', 'Entretiens annuels', ['radar.humanResources.reviews', 'governance.reviews']],
  ] },
  { id: 'quality', label: 'Qualité', categories: [
    ['sms', 'SMS et suivi documentaire', ['radar.procedures.reviews']],
    ['audits', 'Audits ISM internes', ['radar.internalAudits.cycles', 'radar.internalAudits.findings']],
    ['actions', 'Plan d’action', ['safety.open', 'safety.overdue']],
    ['governance', 'Gouvernance et droits humains', ['governance.proposals', 'governance.discrimination']],
    ['satisfaction', 'Satisfaction des collaborateurs', ['governance.respondents', 'governance.presence', 'governance.missions',
      'governance.crew', 'governance.position', 'governance.recognition']],
  ] },
  { id: 'safety', label: 'Sécurité', categories: [
    ['rates', 'Exposition, fréquence et gravité', ['safety.hours', 'safety.personDays', 'safety.tf', 'safety.tg', 'safety.trir', 'safety.far',
      'radar.emergencyExercises.tf', 'radar.emergencyExercises.tg']],
    ['accidents', 'Accidents du travail et de trajet', ['safety.tri', 'safety.lti', 'safety.fat', 'safety.lwdc', 'safety.lostDays',
      'safety.rwc', 'safety.mtc', 'safety.fac', 'safety.commuting']],
    ['prevention', 'Prévention et exercices d’urgence', ['safety.nearMiss', 'safety.observations', 'safety.tbt',
      'safety.exercises', 'radar.emergencyExercises.emergencyExercises']],
    ['lsa', 'Sauvetage et registre LSA', ['radar.emergencyExercises.lsa', 'radar.emergencyExercises.lsa:validity', 'radar.emergencyExercises.lsa:dates']],
    ['chemicals', 'Produits chimiques', ['radar.emergencyExercises.chemicals', 'radar.emergencyExercises.chemicals:fds', 'radar.emergencyExercises.chemicals:storage']],
  ] },
  { id: 'environment', label: 'Environnement', categories: [
    ['consumption', 'Carburant et eau', ['environment.fuel', 'environment.water']],
    ['emissions', 'Émissions de gaz à effet de serre', ['environment.baseline', 'environment.emitted', 'environment.avoided']],
    ['waste', 'Déchets', ['environment.solid', 'environment.liquid']],
  ] },
  { id: 'health', label: 'Santé', categories: [
    ['medical', 'Visites et conformité médicales', ['brevet.conformite', 'training.medical', 'radar.humanResources.medical']],
    ['pharmacy', 'Pharmacie', ['radar.emergencyExercises.pharmacy', 'radar.emergencyExercises.pharmacy:expiry',
      'radar.emergencyExercises.pharmacy:stock', 'radar.emergencyExercises.pharmacy:data', 'radar.emergencyExercises.pharmacy:controls']],
  ] },
  { id: 'maintenance', label: 'Maintenance', categories: [
    ['marad', 'Maintenance et pièces de rechange', ['radar.maintenance.jobs', 'radar.maintenance.parts']],
    ['fleet', 'Certificats de la flotte', ['radar.fleet.documents']],
    ['lifting', 'Levage et remorques', ['radar.lifting.lifting-controls', 'radar.lifting.towing-controls']],
  ] },
  { id: 'operations', label: 'Opérations', categories: [
    ['calls', 'Suivi des escales', ['operations.calls', 'operations.incomplete', 'operations.duration', 'operations.average']],
    ['durations', 'Durées par type d’escale', ['operations.call14', 'operations.call24', 'operations.standby']],
    ['purchases', 'Achats', ['radar.purchases.workflow']],
  ] },
];

export function defaultKpiTarget(id: string): KpiTarget {
  // Radar components already contribute to their parent criterion.
  return { target: id.startsWith('radar.') && !id.includes(':') ? 100 : null, weight: 1, direction: 'min' };
}

export function defaultKpiOrganization(): Required<KpiOrganization> {
  const processes = groups.map(({ id, label }) => ({ id, label }));
  const categories: Category[] = [];
  const indicatorCategories: Record<string, string> = {};
  const indicatorOrder: string[] = [];
  for (const process of groups) {
    for (const [id, label, indicators] of process.categories) {
      categories.push({ id, label, processId: process.id });
      indicatorOrder.push(...indicators);
      for (const key of indicators) indicatorCategories[key] = id;
    }
  }
  const targets = Object.fromEntries(indicatorOrder.map((id) => [id, defaultKpiTarget(id)]));
  return { processes, categories, indicatorCategories, indicatorOrder, objectiveProcesses: {}, targets };
}

const indicatorIds = new Set(KPI_INDICATOR_OPTIONS.map(({ id }) => id));
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && Object.prototype.toString.call(value) === '[object Object]';
const withinLimit = (value: unknown, limit: number) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= limit;

export function isKpiTarget(value: unknown): value is KpiTarget {
  return record(value) && Object.keys(value).length === 3
    && Object.hasOwn(value, 'target') && Object.hasOwn(value, 'weight') && Object.hasOwn(value, 'direction')
    && (value.target === null || withinLimit(value.target, 1e12))
    && withinLimit(value.weight, 1000)
    && (value.direction === 'min' || value.direction === 'max');
}

const labeled = (row: unknown): row is Process => record(row)
  && typeof row.id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(row.id)
  && typeof row.label === 'string' && row.label.trim().length > 0 && row.label.length <= 200;

export function isKpiOrganizationStructure(value: unknown): value is Pick<KpiOrganization, 'processes' | 'categories'> & Record<string, unknown> {
  if (!record(value) || !Array.isArray(value.processes) || !value.processes.length || !value.processes.every(labeled)
    || !Array.isArray(value.categories) || !value.categories.length) return false;
  const processes = new Set(value.processes.map(({ id }) => id));
  return processes.size === value.processes.length
    && value.categories.every((item) => labeled(item) && 'processId' in item && typeof item.processId === 'string' && processes.has(item.processId))
    && new Set(value.categories.map(({ id }) => id)).size === value.categories.length;
}

/** Before saving, reject incomplete drafts instead of silently undoing the user's changes. */
export function isKpiOrganization(input: unknown): input is KpiOrganization {
  if (!isKpiOrganizationStructure(input) || !record(input.indicatorCategories) || !record(input.objectiveProcesses)
    || !Array.isArray(input.indicatorOrder)) return false;
  if (input.targets !== undefined && (!record(input.targets)
    || !Object.entries(input.targets).every(([id, value]) => indicatorIds.has(id) && isKpiTarget(value)))) return false;
  const categories = new Set(input.categories.map(({ id }) => id));
  const processes = new Set(input.processes.map(({ id }) => id));
  return input.indicatorOrder.length === indicatorIds.size && new Set(input.indicatorOrder).size === indicatorIds.size
    && input.indicatorOrder.every((id) => indicatorIds.has(id))
    && Object.keys(input.indicatorCategories).length === indicatorIds.size
    && Object.entries(input.indicatorCategories).every(([id, category]) =>
      indicatorIds.has(id) && typeof category === 'string' && categories.has(category))
    && Object.entries(input.objectiveProcesses).every(([id, process]) =>
      isQhsePolicyId(id) && typeof process === 'string' && processes.has(process));
}

/** On read, preserve the saved order and place KPIs introduced since the last edit. */
export function normalizeKpiOrganization(input: unknown): Required<KpiOrganization> {
  const defaults = defaultKpiOrganization();
  if (!isKpiOrganizationStructure(input)) return defaults;
  const processes = input.processes.map(({ id, label }) => ({ id, label: label.trim() }));
  const categories = input.categories.map(({ id, label, processId }) => ({ id, label: label.trim(), processId }));
  const processIds = new Set(processes.map(({ id }) => id));
  const categoryIds = new Set(categories.map(({ id }) => id));
  const saved = record(input.indicatorCategories) ? input.indicatorCategories : {};
  const order = Array.isArray(input.indicatorOrder) ? input.indicatorOrder : [];
  const indicatorOrder = [...new Set([...order, ...defaults.indicatorOrder].filter((id) => indicatorIds.has(id)))];
  const indicatorCategories: Record<string, string> = {};
  for (const id of indicatorOrder) {
    const assigned = saved[id];
    if (typeof assigned === 'string' && categoryIds.has(assigned)) {
      indicatorCategories[id] = assigned;
      continue;
    }
    const fallback = defaults.indicatorCategories[id];
    const owner = defaults.categories.find((category) => category.id === fallback)?.processId;
    indicatorCategories[id] = categoryIds.has(fallback) ? fallback
      : (categories.find((category) => category.processId === owner) ?? categories[0]).id;
  }
  const objectiveProcesses: Record<string, string> = {};
  if (record(input.objectiveProcesses)) {
    for (const [id, processId] of Object.entries(input.objectiveProcesses)) {
      if (isQhsePolicyId(id) && typeof processId === 'string' && processIds.has(processId)) objectiveProcesses[id] = processId;
    }
  }
  const { targets } = defaults;
  if (record(input.targets)) {
    for (const [id, value] of Object.entries(input.targets)) {
      if (!indicatorIds.has(id)) continue;
      // An absent entry uses the initial default. Never reactivate an explicitly
      // disabled or damaged entry by falling back to a radar target of 100.
      targets[id] = isKpiTarget(value) ? { ...value } : { target: null, weight: 1, direction: 'min' };
    }
  }
  return { processes, categories, indicatorCategories, indicatorOrder, objectiveProcesses, targets };
}

const normalizedName = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const aliases = new Map([
  ['rh', 'humanResources'], ['personnel', 'humanResources'], ['brevets', 'humanResources'],
  ['sms', 'quality'], ['qsms', 'quality'], ['procedures', 'quality'], ['audits', 'quality'],
  ['audits internes', 'quality'], ['gouvernance', 'quality'], ['social et gouvernance', 'quality'],
  ['prevention', 'safety'], ['sante securite', 'safety'], ['surete', 'safety'],
  ['visites medicales', 'health'], ['pharmacie', 'health'],
  ['technique', 'maintenance'], ['certificats', 'maintenance'], ['flotte', 'maintenance'],
  ['suivi des certificats', 'maintenance'], ['certificats flotte', 'maintenance'], ['levage', 'maintenance'],
  ['achats', 'operations'], ['demandes d achats', 'operations'], ['escales', 'operations'], ['exploitation', 'operations'],
]);

const axisIcons: Partial<Record<NonNullable<QhsePolicyProcess['iconKey']>, string>> = {
  safety: 'safety', health: 'health', environment: 'environment', technical: 'maintenance',
  ethics: 'quality', customer: 'operations', cybersecurity: 'safety',
};

export function resolveObjectiveProcess(organization: KpiOrganization, objective: QhsePolicyObjective, axis?: QhsePolicyProcess): string {
  const { processes, categories, objectiveProcesses, indicatorCategories } = organization;
  const exists = (id: string | undefined) => processes.some((item) => item.id === id);
  const assigned = objectiveProcesses[objective.id];
  if (exists(assigned)) return assigned;
  if (axis) {
    const name = normalizedName(axis.name);
    const processId = processes.find((item) => normalizedName(item.label) === name)?.id
      ?? categories.find((item) => normalizedName(item.label) === name)?.processId
      ?? groups.find((item) => normalizedName(item.label) === name)?.id
      ?? aliases.get(name) ?? (axis.iconKey && axisIcons[axis.iconKey]);
    if (processId && exists(processId)) return processId;
  }
  const categoryId = objective.indicatorId && indicatorCategories[objective.indicatorId];
  const processId = categories.find((item) => item.id === categoryId)?.processId;
  if (processId && exists(processId)) return processId;
  return exists('quality') ? 'quality' : processes[0]?.id ?? 'quality';
}
