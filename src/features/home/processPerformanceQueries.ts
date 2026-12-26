import { historicalSources } from './processPerformanceHistory';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { RoleKey } from '../permissions/roles';
import type { ModuleKey } from '../permissions/moduleAccess';
import { fetchAssignedVesselReadScope } from '../permissions/assignedVesselScope';
import { fetchVisibleModulesForRoles } from '../permissions/navigationPermissions';
import { fetchHrVisibilityRules, mapHrDocumentRows, mapPersonRows } from '../humanResources/peopleQueries';
import type { HrActionRecord } from '../humanResources/hrActionPlanning';
import { buildProcessPerformance, performanceToday, type ProcessPerformance, type ProcessPerformanceSources, type PerformanceAuditSite, type PerformanceAudit, type PerformanceFinding } from './processPerformance';
import { buildProcessPerformanceScope, buildPerformanceEntityScope, canViewCompanyPerformance, currentPerformanceAssignments, filterProcessPerformanceSources, performanceAssets, performanceVisibilityAllowed, type PerformanceAssignment, type ProcessPerformanceAsset, type ProcessPerformanceScope } from './processPerformanceScope';
import { createRegisterPerformanceCache, loadRegisterPerformance, type RegisterPerformanceCache } from './processPerformanceRegisters';
import { withVesselRadarScores } from './vesselRadarScores';
import { fetchSafetyScores, withDashboardSafety } from './safetyPerformance';
import { assertHomeReadRevision, cachedHomeRead, discardHomeRead, homeReadContext, homeReadRevision, invalidateHomeReadCache } from './homeReadCache';

export { buildProcessPerformanceScope, canViewCompanyPerformance, filterProcessPerformanceSources } from './processPerformanceScope';
export type { ProcessPerformanceScope } from './processPerformanceScope';

export interface ProcessPerformanceEntity extends ProcessPerformanceAsset {
  processes: ProcessPerformance[];
  /** False means a catalog entry, never an unrated or zero-scored computed entity. */
  processesLoaded?: boolean;
}
export interface ProcessPerformanceDashboard {
  readAt?: string;
  singleVesselId?: number;
  processes: ProcessPerformance[];
  scopeLabel: string;
  entities: ProcessPerformanceEntity[];
  maradAvailable?: boolean;
}
export interface ProcessPerformanceDashboardOptions {
  /** Defaults to true for existing consumers. False loads only the global view and entity catalog. */
  includeEntities?: boolean;
  /** With includeEntities true, compute only these authorized entities; omit to compare all. */
  entityIds?: number[];
  forceRefresh?: boolean;
}

interface PerformanceRowFilter {
  ids?: { column: string; values: Array<string | number> };
  lte?: { column: string; value: string };
  gte?: { column: string; value: string };
  neq?: { column: string; value: string };
}

/** Stable ordering and explicit ranges avoid silently rating only the first API page. */
export async function fetchPerformanceRows<T>(client: SupabaseClient, table: string, select: string, filters: PerformanceRowFilter = {}): Promise<T[]> {
  if (filters.ids && !filters.ids.values.length) return [];
  const batchSize = 500;
  const rows: T[] = [];
  for (let offset = 0; ; offset += batchSize) {
    let query = client.from(table).select(select).order('id', { ascending: true }).range(offset, offset + batchSize - 1);
    if (filters.ids) query = query.in(filters.ids.column, filters.ids.values);
    if (filters.lte) query = query.lte(filters.lte.column, filters.lte.value);
    if (filters.gte) query = query.gte(filters.gte.column, filters.gte.value);
    if (filters.neq) query = query.neq(filters.neq.column, filters.neq.value);
    const result = await query;
    if (result.error) throw result.error;
    const page = (result.data || []) as T[];
    rows.push(...page);
    if (page.length < batchSize) return rows;
  }
}

function mapAction(row: Record<string, unknown>): HrActionRecord {
  const text = (value: unknown) => value == null ? '' : String(value);
  return { id: Number(row.id), personId: Number(row.person_id), documentId: row.document_id == null ? null : Number(row.document_id),
    kind: row.kind as HrActionRecord['kind'], status: row.status as HrActionRecord['status'], title: text(row.title),
    dueOn: text(row.due_on), scheduledOn: text(row.scheduled_on), scheduledEndOn: text(row.scheduled_end_on), completedOn: text(row.completed_on), location: text(row.location), ownerName: text(row.owner_name), notes: text(row.notes) };
}

async function loadAudits(client: SupabaseClient, office: boolean, vesselIds: number[], names: string[] = []) {
  const siteSelect = 'id,name,anniversary_on,vessel_id,kind,created_at';
  const auditSelect = 'id,site_id,year,status,planned_on,performed_on,created_at';
  const findingSelect = 'id,audit_id,description,due_on,status,created_at,resolved_at';
  if (office) {
    const [auditSites, audits, findings] = await Promise.all([
      fetchPerformanceRows<PerformanceAuditSite>(client, 'internal_audit_sites', siteSelect),
      fetchPerformanceRows<PerformanceAudit>(client, 'internal_audits', auditSelect),
      fetchPerformanceRows<PerformanceFinding>(client, 'internal_audit_findings', findingSelect),
    ]);
    return { auditSites, audits, findings };
  }
  const [idSites, namedSites] = await Promise.all([
    fetchPerformanceRows<PerformanceAuditSite>(client, 'internal_audit_sites', siteSelect, { ids: { column: 'vessel_id', values: vesselIds } }),
    names.length ? fetchPerformanceRows<PerformanceAuditSite>(client, 'internal_audit_sites', siteSelect, { ids: { column: 'name', values: names } }) : Promise.resolve([]),
  ]);
  const auditSites = [...new Map([...idSites, ...namedSites.filter((site) => site.vessel_id == null)].map((site) => [site.id, site])).values()];
  const audits = await fetchPerformanceRows<PerformanceAudit>(client, 'internal_audits', auditSelect, { ids: { column: 'site_id', values: auditSites.map((site) => site.id) } });
  const findings = await fetchPerformanceRows<PerformanceFinding>(client, 'internal_audit_findings', findingSelect, { ids: { column: 'audit_id', values: audits.map((audit) => audit.id) } });
  return { auditSites, audits, findings };
}

interface SnapshotContext {
  moduleKeys: ModuleKey[];
  roles: RoleKey[];
  office: boolean;
  scope: ProcessPerformanceScope;
  today: string;
  membership: () => Promise<PerformanceAssignment[] | null>;
}
interface BaseSnapshot {
  context: SnapshotContext;
  rules: Awaited<ReturnType<typeof fetchHrVisibilityRules>>;
  raw: ProcessPerformanceSources;
  annualAuditVesselIds?: number[];
  includeDocuments: boolean;
  includeReviews: boolean;
  processes: ProcessPerformance[];
}
interface PerformanceSnapshot {
  readAt: string;
  revision: number;
  context: Promise<SnapshotContext>;
  base: Promise<BaseSnapshot | null>;
  vesselBase: Promise<BaseSnapshot | null>;
  catalogue?: Promise<ProcessPerformanceAsset[]>;
  entityProcesses: Map<number, Promise<ProcessPerformance[]>>;
  loadedEntities: Map<number, ProcessPerformance[]>;
  registerCache: RegisterPerformanceCache;
}
const EMPTY_DASHBOARD: ProcessPerformanceDashboard = { processes: [], scopeLabel: '', entities: [] };
const PEOPLE_SCORE_SELECT = 'id,user_id,first_name,last_name,function_label,grade_label,role_label,contract_type,hired_on,departed_on,departure_reason,employment_periods,active';
const DOCUMENT_SCORE_SELECT = 'id,person_id,person_name,category_key,title,status,issued_on,expires_on,requires_captain_validation,medical_unfit,updated_at';

function buildSnapshotProcesses(base: BaseSnapshot, scope: ProcessPerformanceScope, registers: ProcessPerformance[], membershipKnown = true): ProcessPerformance[] {
  const { raw, rules, includeDocuments, includeReviews, context } = base;
  const { roles, moduleKeys, office, today } = context;
  const sources = filterProcessPerformanceSources(raw, scope, roles, rules, includeReviews);
  if (!membershipKnown && moduleKeys.includes('humanResources')) { sources.people = null; sources.documents = null; sources.actions = null; sources.reviews = null; }
  const modules = { humanResources: 'humanResources', purchases: 'purchaseRequests', internalAudits: 'internalAudits', fleet: 'certificates', procedures: 'procedures' } as const;
  const core = buildProcessPerformance(sources, today, { includeReviews, annualAuditVesselIds: base.annualAuditVesselIds,
    hrScope: office && scope.kind !== 'company' ? 'unit' : scope.kind,
    reviewPersonIds: office ? undefined : [...new Set((sources.reviews || []).filter((review) => review.review_year === Number(today.slice(0, 4))).map((review) => review.employee_person_id))],
    includeDocuments, includeMedical: performanceVisibilityAllowed(rules, roles, 'document_type', 'medical_visit'),
  }).filter((process) => moduleKeys.includes(modules[process.key as keyof typeof modules]));
  return [...core, ...registers].map((process) => ({ ...process, scopeLabel: scope.label }));
}

// VesselCard obtains crew, purchase, certificate and SMS deadlines from the
// manager dashboard. Only audits and register tasks are located by the radar.
const vesselModules: ModuleKey[] = ['internalAudits', 'chemicals', 'emergencyExercises', 'lsa', 'pharmacy', 'lifting'];

async function loadVesselSources(client: SupabaseClient, context: SnapshotContext, registerCache: RegisterPerformanceCache) {
  const { moduleKeys, office, scope, today } = context;
  const audits = moduleKeys.includes('internalAudits');
  const [auditResult, registers, annualAuditVesselIds] = await Promise.all([
    audits ? loadAudits(client, office, scope.vesselIds, scope.vesselNames).catch(() => ({ auditSites: null, audits: null, findings: null })) : Promise.resolve({ auditSites: [], audits: [], findings: [] }),
    loadRegisterPerformance(client, moduleKeys, scope, today, registerCache),
    // A site may be readable through a single finding. Only the vessel read window
    // guarantees access to the whole campaign. Resolve it once per snapshot.
    !office && audits && scope.vesselIds.length
      ? fetchAssignedVesselReadScope(client).catch(() => [])
      : office ? undefined : [],
  ]);
  return { auditResult, registers, annualAuditVesselIds };
}

async function loadBaseSnapshot(client: SupabaseClient, context: SnapshotContext, vesselSources: ReturnType<typeof loadVesselSources>): Promise<BaseSnapshot> {
  const { moduleKeys, office, scope, roles } = context;
  const has = (key: ModuleKey) => moduleKeys.includes(key);
  const hr = has('humanResources');
  // Non-sensitive projections can start immediately. Hidden HR surfaces wait for their visibility rules.
  const rulesPromise = hr ? fetchHrVisibilityRules(client) : Promise.resolve([]);
  const peopleFilter = office ? {} : { ids: { column: 'id', values: scope.personIds } };
  const personFilter = office ? {} : { ids: { column: 'person_id', values: scope.personIds } };
  const vesselFilter = office ? {} : { ids: { column: 'vessel_id', values: scope.vesselIds } };
  const skip = () => Promise.resolve([]);
  const allowedDocuments = rulesPromise.then((rules) => hr && performanceVisibilityAllowed(rules, roles, 'section', 'documents'));
  const allowedReviews = rulesPromise.then((rules) => hr && has('annualReviews')
    && roles.some((role) => ['admin', 'direction', 'armement', 'capitaine'].includes(role))
    && performanceVisibilityAllowed(rules, roles, 'section', 'annualReviews'));
  const tasks = {
    people: hr ? fetchPerformanceRows<Parameters<typeof mapPersonRows>[0][number]>(client, 'people', PEOPLE_SCORE_SELECT, peopleFilter).then(mapPersonRows) : skip(),
    documents: allowedDocuments.then((allowed) => allowed ? fetchPerformanceRows<Parameters<typeof mapHrDocumentRows>[0][number]>(client, 'hr_documents', DOCUMENT_SCORE_SELECT, personFilter).then((rows) =>
      mapHrDocumentRows(rows).map((item, index) => ({ ...item, updated_at: (rows[index] as { updated_at?: string }).updated_at }))) : []),
    actions: allowedDocuments.then((allowed) => allowed ? fetchPerformanceRows<Record<string, unknown>>(client, 'hr_action_plans', 'id,person_id,document_id,kind,title,status,due_on,scheduled_on,scheduled_end_on,completed_on,location,owner_name,updated_at', personFilter).then((rows) => rows.map((row) => ({ ...mapAction(row), updated_at: row.updated_at }))) : []),
    reviews: allowedReviews.then((allowed) => allowed ? fetchPerformanceRows(client, 'annual_reviews', 'id,employee_person_id,employee_name_snapshot,review_year,status,starts_at,due_on,meeting_location,meeting_mode,video_url,manager_validated_at,created_at',
      office ? {} : { ids: { column: 'employee_person_id', values: scope.personIds } }) : []),
    purchases: has('purchaseRequests') ? fetchPerformanceRows(client, 'purchase_requests', 'id,request_number,title,status,approval_status,requested_on,ordered_on,expected_delivery_on,received_on,urgent,vessel_id,vessel_name,owner_name,updated_at', vesselFilter) : skip(),
    fleetDocuments: has('certificates') ? fetchPerformanceRows(client, 'fleet_certificates', 'id,vessel_id,vessel_name,document_title,title,status,issued_on,expires_on,planned_on,is_active_fleet,updated_at', vesselFilter) : skip(),
    procedures: has('procedures') ? fetchPerformanceRows(client, roles.some((role) => role === 'admin' || role === 'direction') ? 'procedures' : 'published_procedures', 'id,title,procedure_code,annual_review,diffusion_on,status,vessel_name,updated_at',
      office ? {} : { ids: { column: 'vessel_name', values: scope.vesselNames } }) : skip(),
  };
  const keys = Object.keys(tasks) as Array<keyof typeof tasks>;
  const [results, { auditResult, registers, annualAuditVesselIds }, rules] = await Promise.all([
    Promise.allSettled(keys.map((key) => tasks[key])),
    vesselSources, rulesPromise,
  ]);
  const raw = { ...Object.fromEntries(keys.map((key, index) => {
    const result = results[index];
    return [key, result.status === 'fulfilled' ? result.value : null];
  })), ...auditResult } as unknown as ProcessPerformanceSources;
  const base: BaseSnapshot = { context, rules, raw, annualAuditVesselIds,
    includeDocuments: await allowedDocuments, includeReviews: await allowedReviews, processes: [], };
  base.processes = buildSnapshotProcesses(base, scope, registers);
  return base;
}

function createSnapshot(client: SupabaseClient, roles: RoleKey[], personId: number | null, moduleKeys: ModuleKey[] | undefined, today: string): PerformanceSnapshot {
  const office = canViewCompanyPerformance(roles);
  let membership: Promise<PerformanceAssignment[] | null> | undefined;
  const getMembership = () => membership ??= fetchPerformanceRows<PerformanceAssignment>(client, 'planning_assignments', 'id,vessel_id,crew_person_id,captain_person_id,watch_group,starts_on,ends_on,confirmation_status,vessels(name)', {
    lte: { column: 'starts_on', value: today }, gte: { column: 'ends_on', value: today }, neq: { column: 'confirmation_status', value: 'cancelled' },
  }).then((rows) => currentPerformanceAssignments(rows, today)).catch((error) => { if (!office) throw error; return null; });
  const context = (moduleKeys === undefined ? fetchVisibleModulesForRoles(client, roles).then((modules) => modules.map((module) => module.key)) : Promise.resolve([...moduleKeys]))
    .then(async (keys): Promise<SnapshotContext> => {
      const assigned = !office && personId && keys.length ? await getMembership() : [];
      return { roles: [...roles], moduleKeys: keys, office, today,
        scope: buildProcessPerformanceScope(roles, personId, assigned || []),
        membership: !office ? () => Promise.resolve(assigned) : keys.includes('humanResources') ? getMembership : () => Promise.resolve([]),
      };
    });
  const registerCache = createRegisterPerformanceCache();
  // Both projections share the exact same grants, membership, audited sites
  // and register reads. Opening the fleet alone never starts the full radar.
  let vesselSources: ReturnType<typeof loadVesselSources> | undefined;
  const load = (vesselsOnly: boolean) => context.then(value => {
    const selected = vesselsOnly ? { ...value, moduleKeys: value.moduleKeys.filter(key => vesselModules.includes(key)) } : value;
    if (!selected.moduleKeys.length) return null;
    vesselSources ??= loadVesselSources(client, selected, registerCache);
    return loadBaseSnapshot(client, selected, vesselSources);
  });
  let base: PerformanceSnapshot['base'] | undefined;
  let vesselBase: PerformanceSnapshot['vesselBase'] | undefined;
  return { readAt: new Date().toISOString(), revision: homeReadRevision(client), context, registerCache,
    get base() { return base ??= load(false); },
    get vesselBase() { return vesselBase ??= load(true); },
    entityProcesses: new Map(), loadedEntities: new Map(),
  };
}

function snapshotFor(client: SupabaseClient, roles: RoleKey[], personId: number | null, moduleKeys: ModuleKey[] | undefined, today: string, vesselsOnly = false): PerformanceSnapshot {
  const key = homeReadContext('process-performance', roles, personId, moduleKeys, today);
  const snapshot = cachedHomeRead(client, key, () => createSnapshot(client, roles, personId, moduleKeys, today));
  // Errors and partial snapshots can be retried immediately; they never poison the short cache.
  const pending = vesselsOnly ? snapshot.vesselBase : snapshot.base;
  void pending.then((base) => {
    if (base?.processes.some((process) => process.unavailableSources.length)) discardHomeRead(client, key, snapshot);
  }, () => discardHomeRead(client, key, snapshot));
  return snapshot;
}

function entityCatalogue(client: SupabaseClient, snapshot: PerformanceSnapshot): Promise<ProcessPerformanceAsset[]> {
  return snapshot.catalogue ??= snapshot.context.then(async ({ moduleKeys, office, scope }) => {
    if (!moduleKeys.length) return [];
    const assets = await fetchPerformanceRows<{ id: number; name: string; asset_kind: ProcessPerformanceAsset['assetKind']; length_overall: number | string | null; active: boolean }>(client,
      'vessels', 'id,name,asset_kind,length_overall,active', office ? {} : { ids: { column: 'id', values: scope.vesselIds } }).catch(() => []);
    return performanceAssets(assets, scope);
  });
}

function loadEntity(client: SupabaseClient, snapshot: PerformanceSnapshot, base: BaseSnapshot, asset: ProcessPerformanceAsset): Promise<ProcessPerformance[]> {
  let pending = snapshot.entityProcesses.get(asset.id);
  if (!pending) {
    pending = base.context.membership().then(async (assignments) => {
      const scope = buildPerformanceEntityScope(base.context.scope, asset, assignments || []);
      // Global register reads have already primed this snapshot's scoped inventory cache.
      const registers = await loadRegisterPerformance(client, base.context.moduleKeys, scope, base.context.today, snapshot.registerCache);
      const processes = buildSnapshotProcesses(base, scope, registers, assignments !== null);
      assertHomeReadRevision(client, snapshot.revision);
      snapshot.loadedEntities.set(asset.id, processes);
      return processes;
    });
    snapshot.entityProcesses.set(asset.id, pending);
    void pending.catch(() => snapshot.entityProcesses.delete(asset.id));
  }
  return pending;
}

export function invalidateProcessPerformanceCache(client?: SupabaseClient): void { invalidateHomeReadCache(client); }

export async function fetchProcessPerformance(client: SupabaseClient, roles: RoleKey[], today = performanceToday(), personId: number | null = null, authorizedModuleKeys?: ModuleKey[]): Promise<ProcessPerformance[]> {
  if (!roles.length || authorizedModuleKeys?.length === 0) return [];
  const snapshot = snapshotFor(client, roles, personId, authorizedModuleKeys, today);
  const base = await snapshot.base;
  assertHomeReadRevision(client, snapshot.revision);
  return base?.processes || [];
}

export async function fetchVesselProcesses(client: SupabaseClient, roles: RoleKey[], today = performanceToday(), personId: number | null = null, authorizedModuleKeys?: ModuleKey[]): Promise<ProcessPerformance[]> {
  if (!roles.length || (authorizedModuleKeys && !authorizedModuleKeys.some(key => vesselModules.includes(key)))) return [];
  const snapshot = snapshotFor(client, roles, personId, authorizedModuleKeys, today, true);
  const base = await snapshot.vesselBase;
  assertHomeReadRevision(client, snapshot.revision);
  return base?.processes || [];
}

/** Authorized per-session details, including the private action lists. */
export async function fetchProcessPerformanceDetails(client: SupabaseClient, roles: RoleKey[], today = performanceToday(), personId: number | null = null, authorizedModuleKeys?: ModuleKey[], options: ProcessPerformanceDashboardOptions = {}): Promise<ProcessPerformanceDashboard> {
  if (!roles.length || authorizedModuleKeys?.length === 0) return { ...EMPTY_DASHBOARD };
  if (options.forceRefresh) invalidateProcessPerformanceCache(client);
  const snapshot = snapshotFor(client, roles, personId, authorizedModuleKeys, today);
  const [base, assets] = await Promise.all([snapshot.base, entityCatalogue(client, snapshot)]);
  assertHomeReadRevision(client, snapshot.revision);
  if (!base) return { ...EMPTY_DASHBOARD };
  if (options.includeEntities !== false) {
    const requested = options.entityIds === undefined ? assets : assets.filter((asset) => options.entityIds!.includes(asset.id));
    await Promise.all(requested.map((asset) => loadEntity(client, snapshot, base, asset)));
  }
  assertHomeReadRevision(client, snapshot.revision);
  const dashboard: ProcessPerformanceDashboard = { readAt: snapshot.readAt, processes: base.processes, scopeLabel: base.context.scope.label,
    singleVesselId: !base.context.office && base.context.scope.vesselIds.length === 1 ? base.context.scope.vesselIds[0] : undefined,
    maradAvailable: base.context.moduleKeys.includes('marad'),
    entities: assets.map((asset) => ({ ...asset, processes: snapshot.loadedEntities.get(asset.id) || [], processesLoaded: snapshot.loadedEntities.has(asset.id) })),
  };
  // Optional presentation adapter for isolated previews; it never grants access or changes scoring.
  const resolver = (client as SupabaseClient & {
    resolveProcessPerformanceTaskLinks?: (snapshot: ProcessPerformanceDashboard) => Promise<ProcessPerformanceDashboard>;
  }).resolveProcessPerformanceTaskLinks;
  const resolved = typeof resolver === 'function' ? await resolver(dashboard) : dashboard;
  assertHomeReadRevision(client, snapshot.revision);
  return resolved;
}

export async function fetchProcessPerformanceDashboard(client: SupabaseClient, roles: RoleKey[], today = performanceToday(),
  personId: number | null = null, authorizedModuleKeys?: ModuleKey[], options: ProcessPerformanceDashboardOptions = {}): Promise<ProcessPerformanceDashboard> {
  const details = await fetchProcessPerformanceDetails(client, roles, today, personId, authorizedModuleKeys, options);
  const revision = homeReadRevision(client);
  const [dashboard, safety] = await Promise.all([
    withVesselRadarScores(client, details, roles.includes('admin')),
    fetchSafetyScores(client, details, canViewCompanyPerformance(roles)),
  ]);
  assertHomeReadRevision(client, revision);
  return withDashboardSafety(dashboard, safety);
}

/** Reuse the authorized home snapshot, including the inventory and exercise
 * caches. Never request the live vessel score RPC for a historical date. */
export async function preparePerformanceHistory(client: SupabaseClient, roles: RoleKey[], today: string,
  personId: number | null, moduleKeys: ModuleKey[] | undefined, vesselIds: number[], from: string) {
  const snapshot = snapshotFor(client, roles, personId, moduleKeys, today);
  const [base, assets] = await Promise.all([snapshot.base, entityCatalogue(client, snapshot)]);
  if (!base) throw new Error('Données du radar indisponibles.');
  const { context } = base;
  const selected = assets.filter(({ id }) => vesselIds.includes(id));
  if (selected.length !== vesselIds.length) throw new Error('Navire hors du périmètre autorisé.');
  const scoped = selected.length > 0;
  const membership = scoped && context.office && context.moduleKeys.includes('humanResources')
    ? await fetchPerformanceRows<PerformanceAssignment>(client, 'planning_assignments',
      'id,vessel_id,crew_person_id,captain_person_id,watch_group,starts_on,ends_on,confirmation_status,vessels(name)', {
        ids: { column: 'vessel_id', values: vesselIds }, lte: { column: 'starts_on', value: today },
        gte: { column: 'ends_on', value: from }, neq: { column: 'confirmation_status', value: 'cancelled' },
      }).catch(() => null) : context.scope.assignments ?? [];
  const label = scoped ? selected.map((asset) => asset.name).join(', ') : context.scope.label;
  const allowedIds = scoped ? vesselIds : context.scope.vesselIds;
  return {
    label, vesselIds: allowedIds, moduleKeys: context.moduleKeys,
    async at(day: string): Promise<ProcessPerformance[]> {
      assertHomeReadRevision(client, snapshot.revision);
      const historical = day < today;
      const assignments = currentPerformanceAssignments(membership || [], day);
      const scopes = selected.map((asset) => buildPerformanceEntityScope(context.scope, asset, assignments));
      const scope: ProcessPerformanceScope = !scoped ? context.scope : {
        ...scopes[0], label, vesselIds, vesselNames: selected.map((asset) => asset.name),
        personIds: [...new Set(scopes.flatMap((unit) => unit.personIds))], assignments: scopes.flatMap((unit) => unit.assignments ?? []),
      };
      const registers = await loadRegisterPerformance(client, context.moduleKeys, scope, day,
        { ...snapshot.registerCache, archiveThrough: historical ? day : undefined });
      const raw = historical ? historicalSources(base.raw, day) : base.raw;
      const processes = buildSnapshotProcesses({ ...base, context: { ...context, today: day }, raw }, scope, registers, membership !== null);
      assertHomeReadRevision(client, snapshot.revision);
      return processes.map((process) => {
        if (!historical) return process;
        // No register evidence is different from a register known to be empty.
        const missing = (process.key === 'internalAudits' && !raw.auditSites?.length && !raw.findings?.length)
          || (process.key === 'humanResources' && !raw.documents?.length && !raw.reviews?.length && !raw.actions?.length);
        return missing ? { ...process, score: null, criteria: [] } : process;
      });
    },
  };
}
