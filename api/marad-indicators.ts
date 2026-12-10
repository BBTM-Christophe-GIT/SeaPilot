import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  MaradJobsSummary, MaradPartsSummary, MaradResource, MaradRow, MaradSnapshot, MaradValue,
} from '../src/features/marad/maradData';

const MARAD_JOBS_URL = 'https://external02.marad.ms/api/JobOperations';
const MARAD_PARTS_URL = 'https://external02.marad.ms/api/Parts/GetPartsPerVessel';
const OFFICE_ROLES = ['admin', 'direction', 'armement'];
const FIELD_ROLES = ['marin', 'capitaine'];
const HEADERS = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const FLEET_PAGE_SIZE = 200;
const MARAD_NAME_COLLATOR = new Intl.Collator('en', { sensitivity: 'base', usage: 'search' });
const MARAD_TRANSPORT_CODES = new Set([
  'EAI_AGAIN', 'ENOTFOUND', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT',
  'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT', 'UND_ERR_SOCKET',
  'CERT_HAS_EXPIRED', 'ERR_TLS_CERT_ALTNAME_INVALID', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
]);

interface Vessel {
  id: number;
  name: string;
  lengthOverall: string | null;
}

interface FleetAccess {
  vessels: Vessel[];
  assigned: Set<number> | null;
  canManage: boolean;
}

interface Dependencies {
  getEnv: (name: string) => string | undefined;
  actor: (jwt: string, signal: AbortSignal) => SupabaseClient;
  fetcher?: typeof fetch;
  now?: () => Date;
}

class MaradRateLimit extends Error {
  readonly retryAfter: string | null;

  constructor(retryAfter: string | null) {
    super('MARAD rate limit');
    this.retryAfter = retryAfter;
  }
}

type MaradFailureDetails =
  | { reason: 'transport' | 'timeout' | 'aborted'; causeCode?: string }
  | { reason: 'http_status'; upstreamStatus: number }
  | { reason: 'invalid_json' | 'not_array' | 'invalid_job' | 'invalid_critical' | 'invalid_row' }
  | { reason: 'invalid_status'; statusType: string }
  | { reason: 'missing_status' | 'missing_critical' };

class MaradUpstreamFailure extends Error {
  readonly details: MaradFailureDetails;

  constructor(details: MaradFailureDetails) {
    super('MARAD upstream failure');
    this.details = details;
  }
}

function maradTransportFailure(error: unknown): MaradUpstreamFailure {
  const name = error instanceof Error ? error.name : undefined;
  const reason = name === 'TimeoutError' ? 'timeout' : name === 'AbortError' ? 'aborted' : 'transport';
  const cause = error instanceof Error ? error.cause : undefined;
  const code = cause && typeof cause === 'object' && 'code' in cause ? cause.code : undefined;
  const causeCode = typeof code === 'string' && MARAD_TRANSPORT_CODES.has(code) ? code : undefined;
  return new MaradUpstreamFailure({ reason, causeCode });
}

function warnMaradGatewayFailure(reason: 'ambiguous_name' | 'internal') {
  console.warn(JSON.stringify({ event: 'marad_gateway_failure', reason }));
}

export function positiveId(value: string) {
  const id = Number(value);
  return /^[1-9]\d*$/.test(value) && Number.isSafeInteger(id) ? id : null;
}

export function isVesselId(id: unknown): id is number {
  return typeof id === 'number' && Number.isSafeInteger(id) && id > 0;
}

export function configuredMaradNames(getEnv: Dependencies['getEnv']): Map<number, string> | null {
  const overrides = getEnv('MARAD_VESSEL_NAMES')?.trim() || '';
  const names = new Map<number, string>();
  if (overrides) {
    let configured: unknown;
    try {
      configured = JSON.parse(overrides);
    } catch {
      return null;
    }
    if (!configured || typeof configured !== 'object' || Array.isArray(configured)) return null;
    for (const [key, value] of Object.entries(configured)) {
      const id = positiveId(key);
      if (id === null || typeof value !== 'string' || !value.trim()) return null;
      names.set(id, value.trim());
    }
  }

  const legacyId = positiveId(getEnv('MARAD_SEAPILOT_VESSEL_ID')?.trim() || '');
  const legacyName = getEnv('MARAD_VESSEL_NAME')?.trim();
  if (legacyId !== null && legacyName && !names.has(legacyId)) names.set(legacyId, legacyName);
  return names;
}

export function resolveMaradName(vessel: Pick<Vessel, 'id' | 'name'>, fleet: readonly Pick<Vessel, 'id' | 'name'>[], names: Map<number, string>): string | null {
  const name = names.get(vessel.id) ?? vessel.name;
  return fleet.some(candidate => candidate.id !== vessel.id
    && MARAD_NAME_COLLATOR.compare(names.get(candidate.id) ?? candidate.name, name) === 0) ? null : name;
}

async function authorizedFleet(actor: SupabaseClient, companyId: number, requestedId: number | null, managing: boolean): Promise<FleetAccess | null> {
  const { data: permissions, error: permissionsError } = await actor.from('role_module_permissions')
    .select('role_key').eq('module_key', 'marad').eq('is_visible', true);
  if (permissionsError || !permissions) throw new Error('Unable to verify MARAD module permissions');
  const visibleRoles = new Set(permissions.map(({ role_key }) => role_key));
  const hasVisibleRole = async (roles: string[]) => {
    const required_roles = roles.filter(role => visibleRoles.has(role));
    if (required_roles.length === 0) return false;
    const { data, error } = await actor.rpc('has_company_role', { target_company_id: companyId, required_roles });
    if (error) throw new Error('Unable to verify company role');
    return data === true;
  };

  const office = await hasVisibleRole(OFFICE_ROLES);
  const canManage = requestedId === null && office && await hasVisibleRole(['admin']);
  if (managing && !canManage) return null;

  let assigned: Set<number> | null = null;
  if (!office) {
    if (!await hasVisibleRole(FIELD_ROLES)) return null;
    const { data, error } = await actor.rpc('assigned_vessel_read_scope');
    if (error || !Array.isArray(data) || !data.every(isVesselId)) throw new Error('Unable to verify assigned vessels');
    assigned = new Set(data);
    if (requestedId !== null && !assigned.has(requestedId)) return null;
  }

  const company = await actor.from('companies').select('id').eq('id', companyId).eq('active', true).maybeSingle();
  if (company.error) throw new Error('Unable to verify the configured company');
  if (company.data?.id !== companyId) return null;

  // Fetch the active reference fleet to detect ambiguous names even on field accounts.
  // Never return reference vessels outside the actor's assignment scope.
  const vessels: Vessel[] = [];
  for (let offset = 0; ; offset += FLEET_PAGE_SIZE) {
    const { data, error } = await actor.from('vessels').select('id,name,length_overall')
      .eq('company_id', companyId).eq('asset_kind', 'vessel').eq('active', true)
      .order('id').range(offset, offset + FLEET_PAGE_SIZE - 1);
    if (error || !data) throw new Error('Unable to verify the active fleet');
    for (const row of data) {
      if (!isVesselId(row.id) || typeof row.name !== 'string' || !row.name.trim()
        || (row.length_overall !== null && typeof row.length_overall !== 'string')) {
        throw new Error('Invalid SeaPilot vessel');
      }
      vessels.push({ id: row.id, name: row.name.trim(), lengthOverall: row.length_overall });
    }
    if (data.length < FLEET_PAGE_SIZE) return { vessels, assigned, canManage };
  }
}

async function requestedVesselIds(request: Request): Promise<number[] | null> {
  try {
    const body = await request.json();
    if (!body || typeof body !== 'object' || !('vesselIds' in body)) return null;
    const ids = body.vesselIds;
    return Array.isArray(ids) && ids.every(isVesselId) && new Set(ids).size === ids.length ? ids : null;
  } catch {
    return null;
  }
}

function readMaradField(row: Record<string, unknown>, key: string): unknown {
  if (Object.hasOwn(row, key)) return row[key];
  const foldedKey = key.toLowerCase();
  const alternateKey = Object.keys(row).find(name => name.toLowerCase() === foldedKey);
  return alternateKey === undefined ? undefined : row[alternateKey];
}

function calculateIndicators(jobs: unknown) {
  if (!Array.isArray(jobs)) throw new MaradUpstreamFailure({ reason: 'not_array' });
  let overdueCriticalTasks = 0;
  for (const job of jobs as unknown[]) {
    if (!job || typeof job !== 'object' || Array.isArray(job)) {
      throw new MaradUpstreamFailure({ reason: 'invalid_job' });
    }
    const fields = job as Record<string, unknown>;
    const status = readMaradField(fields, 'status');
    if (status === undefined) throw new MaradUpstreamFailure({ reason: 'missing_status' });
    if (typeof status !== 'string' || status.toLowerCase() !== 'overdue') {
      const statusType = status === null ? 'null' : Array.isArray(status) ? 'array' : typeof status;
      throw new MaradUpstreamFailure({ reason: 'invalid_status', statusType });
    }
    const critical = readMaradField(fields, 'critical');
    if (critical === undefined) throw new MaradUpstreamFailure({ reason: 'missing_critical' });
    if (typeof critical !== 'boolean') throw new MaradUpstreamFailure({ reason: 'invalid_critical' });
    if (critical) overdueCriticalTasks++;
  }
  return { overdueTasks: jobs.length, overdueCriticalTasks };
}

function validRetryAfter(value: string | null): value is string {
  if (!value) return false;
  if (/^\d+$/.test(value) && Number.isSafeInteger(Number(value))) return true;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toUTCString() === value;
}

async function fetchMaradVesselData(
  fetcher: typeof fetch, endpoint: typeof MARAD_JOBS_URL | typeof MARAD_PARTS_URL,
  apiKey: string, vesselName: string, signal: AbortSignal, overdueOnly = false,
): Promise<unknown> {
  const url = new URL(endpoint);
  url.searchParams.set('vesselName', vesselName);
  if (overdueOnly) url.searchParams.set('status', 'Overdue');
  let response: Response;
  try {
    signal.throwIfAborted();
    response = await fetcher(url, {
      method: 'GET', headers: { Accept: 'application/json', apiKey },
      cache: 'no-store', credentials: 'omit', redirect: 'error', signal,
    });
  } catch (error) {
    throw maradTransportFailure(error);
  }
  if (!response.ok) {
    void response.body?.cancel().catch(() => undefined);
    if (response.status === 429) throw new MaradRateLimit(response.headers.get('Retry-After'));
    throw new MaradUpstreamFailure({ reason: 'http_status', upstreamStatus: response.status });
  }
  try {
    return await response.json() as unknown;
  } catch (error) {
    if (error instanceof SyntaxError) throw new MaradUpstreamFailure({ reason: 'invalid_json' });
    throw maradTransportFailure(error);
  }
}

type FieldRule = 'text' | 'boolean' | 'number' | 'integer' | { fields: FieldRules } | { item: FieldRule };
type FieldRules = Readonly<Record<string, FieldRule>>;

const JOB_FIELDS: FieldRules = {
  id: 'text', componentID: 'text', status: 'text', jobCategory: 'text', name: 'text', jobCard: 'text',
  counterDeviceName: 'text', code: 'text', ranks: { item: 'text' }, startDate: 'text', dueDate: 'text',
  interval: 'integer', intervalType: 'integer', startCounter: 'integer', dueCounter: 'integer',
  maxInterval: 'integer', maxIntervalType: 'integer', beforeDue: 'integer', beforeDueType: 'integer',
  afterDue: 'integer', afterDueType: 'integer', jobType: 'integer', reocurrenceType: 'integer', critical: 'boolean',
};

const NAMED_REFERENCE: FieldRule = { fields: { id: 'text', name: 'text' } };
const SUPPLIER: FieldRule = { fields: {
  id: 'text', name: 'text', supplierNo: 'text', currency: 'text', externalReferenceID: 'text', catalog: 'text',
  page: 'text', price: 'number', discount: 'number', deliveryTime: 'integer', deliveryIntervalType: 'integer',
  isDefault: 'boolean',
} };
const PART_FIELDS: FieldRules = {
  id: 'text', name: 'text', ownNumber: 'text', manufacturerNumber: 'text', manufacturer: 'text', storage: 'text',
  barcode: 'text', unit: 'text', size: 'text', costCode: 'text', drawingNumber: 'text', positionNumber: 'text',
  impa: 'text', issa: 'text', hs: 'text', remarks: 'text', rob: 'number', minimum: 'number', maximum: 'number',
  critical: 'boolean', isLibraryPart: 'boolean', allowDecimals: 'boolean', isHazardous: 'boolean',
  interval: 'integer', intervalType: 'integer', decimalsMultiplier: 'integer', createdOn: 'text', expiryDate: 'text',
  modifiedOn: 'text', category: NAMED_REFERENCE, components: { item: NAMED_REFERENCE }, suppliers: { item: SUPPLIER },
};

function isMaradRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function finiteMaradNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function selectMaradValue(value: unknown, rule: FieldRule): MaradValue | undefined {
  if (value === null) return null;
  if (typeof rule === 'object') {
    if ('fields' in rule) return isMaradRecord(value) ? selectMaradFields(value, rule.fields) : undefined;
    if (!Array.isArray(value)) return undefined;
    return (value as unknown[]).flatMap(item => {
      const selected = selectMaradValue(item, rule.item);
      return selected === undefined || selected === null ? [] : [selected];
    });
  }
  switch (rule) {
    case 'text': return typeof value === 'string' ? value : undefined;
    case 'boolean': return typeof value === 'boolean' ? value : undefined;
    case 'number': return finiteMaradNumber(value) ? value : undefined;
    case 'integer': return finiteMaradNumber(value) && Number.isInteger(value)
      && value >= -2_147_483_648 && value <= 2_147_483_647 ? value : undefined;
  }
}

function selectMaradFields(row: Record<string, unknown>, fields: FieldRules): MaradRow {
  const selected: MaradRow = {};
  for (const [field, rule] of Object.entries(fields)) {
    const value = selectMaradValue(readMaradField(row, field), rule);
    if (value !== undefined) selected[field.replace(/ID$/, 'Id')] = value;
  }
  return selected;
}

function summarizeJobs(rows: Record<string, unknown>[]): MaradJobsSummary {
  const summary = { total: rows.length, overdue: 0, criticalOverdue: 0, aboutToExpire: 0, onSchedule: 0, noInterval: 0 };
  for (const row of rows) {
    const field = readMaradField(row, 'status');
    const status = typeof field === 'string' ? field.trim().toLowerCase() : undefined;
    switch (status) {
      case 'overdue':
        summary.overdue++;
        if (readMaradField(row, 'critical') === true) summary.criticalOverdue++;
        break;
      case 'abouttoexpire': summary.aboutToExpire++; break;
      case 'onschedule': summary.onSchedule++; break;
      case 'nointerval': summary.noInterval++; break;
    }
  }
  return summary;
}

function summarizeParts(rows: Record<string, unknown>[]): MaradPartsSummary {
  const summary = { total: rows.length, stockKnown: 0, stockCompliant: 0, outOfStock: 0, belowMinimum: 0, criticalShortages: 0 };
  for (const row of rows) {
    const stock = readMaradField(row, 'rob');
    if (!finiteMaradNumber(stock)) continue;

    const minimum = readMaradField(row, 'minimum');
    const outOfStock = stock <= 0;
    const belowMinimum = finiteMaradNumber(minimum) && minimum > 0 && stock < minimum;
    summary.stockKnown++;
    if (outOfStock) summary.outOfStock++;
    if (belowMinimum) summary.belowMinimum++;
    if (!outOfStock && !belowMinimum) summary.stockCompliant++;
    else if (readMaradField(row, 'critical') === true) summary.criticalShortages++;
  }
  return summary;
}

async function readMaradResource<Summary>(
  resource: 'jobs' | 'parts', load: () => Promise<unknown>, summarize: (rows: Record<string, unknown>[]) => Summary,
  fields?: FieldRules,
): Promise<MaradResource<Summary>> {
  try {
    const rows = await load();
    if (!Array.isArray(rows)) throw new MaradUpstreamFailure({ reason: 'not_array' });
    if (!rows.every(isMaradRecord)) throw new MaradUpstreamFailure({ reason: 'invalid_row' });
    const summary = summarize(rows);
    return fields ? { status: 'ready', summary, rows: rows.map(row => selectMaradFields(row, fields)) } : { status: 'ready', summary };
  } catch (error) {
    if (error instanceof MaradRateLimit) {
      return { status: 'rate_limited', retryAfter: validRetryAfter(error.retryAfter) ? error.retryAfter : null };
    }
    const details = error instanceof MaradUpstreamFailure ? error.details : { reason: 'internal' };
    console.warn(JSON.stringify({ event: 'marad_upstream_failure', resource, ...details }));
    return { status: 'unavailable' };
  }
}

export function loadMaradVesselResource(fetcher: typeof fetch, resource: 'jobs' | 'parts', apiKey: string, vesselName: string, signal: AbortSignal) {
  return fetchMaradVesselData(fetcher, resource === 'jobs' ? MARAD_JOBS_URL : MARAD_PARTS_URL, apiKey, vesselName, signal);
}

export async function readMaradVesselSnapshot(vesselId: number, load: (resource: 'jobs' | 'parts') => Promise<unknown>, now: () => Date, showRows = false): Promise<MaradSnapshot> {
  const jobs = await readMaradResource('jobs', () => load('jobs'), summarizeJobs, showRows ? JOB_FIELDS : undefined);
  // Both endpoints share the provider's limit.
  const parts = jobs.status === 'rate_limited' ? jobs
    : await readMaradResource('parts', () => load('parts'), summarizeParts, showRows ? PART_FIELDS : undefined);
  return { status: 'ready', vesselId, checkedAt: now().toISOString(), jobs, parts };
}

export function createMaradIndicatorsGateway({ getEnv, actor, fetcher = fetch, now = () => new Date() }: Dependencies) {
  return async (request: Request): Promise<Response> => {
    const reply = (status: string, code = 200) => Response.json({ status }, { status: code, headers: HEADERS });
    const managing = request.method === 'PUT';
    if (request.method !== 'GET' && !managing) return new Response(null, { status: 405, headers: { ...HEADERS, Allow: 'GET, PUT' } });
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    const jwt = /^Bearer ([^\s]{1,16384})$/.exec(request.headers.get('Authorization') || '')?.[1];
    const vesselId = positiveId(url.searchParams.get('vesselId') || '');
    const view = url.searchParams.get('view');
    const detailView = view === 'dashboard' || view === 'maintenance';
    const historyView = view === 'history';
    const openingView = view === 'opening';
    const year = Number(url.searchParams.get('year'));
    const hasVessel = url.searchParams.has('vesselId');
    const invalidQuery = url.search && (managing || (openingView
      ? url.searchParams.size !== 1
      : historyView
        ? !/^[1-9]\d{3}$/.test(url.searchParams.get('year') || '') || (hasVessel && vesselId === null)
          || url.searchParams.size !== (hasVessel ? 3 : 2)
        : vesselId === null || (view !== null && !detailView) || url.searchParams.size !== (detailView ? 2 : 1)));
    if (!jwt || invalidQuery || (origin && origin !== url.origin) || request.headers.get('Sec-Fetch-Site') === 'cross-site') {
      return reply('forbidden', 403);
    }
    try {
      const authSignal = AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]);
      const authenticated = actor(jwt, authSignal);
      const { data, error } = await authenticated.auth.getUser(jwt);
      if (error && error.status !== 400 && error.status !== 401 && error.status !== 403) {
        if (vesselId !== null) warnMaradGatewayFailure('internal');
        return reply('unavailable', 502);
      }
      if (error || !data.user || data.user.is_anonymous) return reply('forbidden', 403);

      const companyId = positiveId(getEnv('MARAD_SEAPILOT_COMPANY_ID')?.trim() || '');
      if (companyId === null) return reply('unconfigured', managing ? 503 : 200);
      if (historyView) {
        // The RPC reuses the active-company, visible role and assigned vessel scope.
        const history = await authenticated.rpc('get_marad_monthly_history', {
          target_company_id: companyId, p_year: year, p_vessel_id: vesselId,
        });
        if (history.error?.code === '42501') return reply('forbidden', 403);
        if (history.error?.code === '22023') return reply('invalid_selection', 400);
        if (history.error || !Array.isArray(history.data)) return reply('unavailable', 502);
        return Response.json({ status: 'ready', year, months: history.data }, { headers: HEADERS });
      }

      const apiKey = getEnv('MARAD_API_KEY')?.trim() ?? '';
      if (!apiKey && !openingView) return reply('unconfigured', managing ? 503 : 200);
      const fleet = await authorizedFleet(authenticated, companyId, vesselId, managing);
      if (!fleet) return reply('forbidden', 403);
      if (managing) {
        const ids = await requestedVesselIds(request);
        const candidates = new Set(fleet.vessels.map(({ id }) => id));
        if (!ids || ids.some(id => !candidates.has(id))) return reply('invalid_selection', 400);
        const { error } = await authenticated.rpc('set_marad_vessel_settings', { target_company_id: companyId, p_vessel_ids: ids });
        if (error?.code === '42501') return reply('forbidden', 403);
        if (error?.code === '22023') return reply('invalid_selection', 400);
        if (error) throw new Error('Unable to save MARAD vessel settings');
        return new Response(null, { status: 204, headers: HEADERS });
      }

      const enabled = await authenticated.rpc('get_marad_vessel_settings', { target_company_id: companyId });
      if (enabled.error?.code === '42501') return reply('forbidden', 403);
      if (enabled.error || !Array.isArray(enabled.data) || !enabled.data.every(isVesselId)) {
        throw new Error('Unable to verify MARAD vessel settings');
      }
      const enabledIds = new Set(enabled.data);
      if (vesselId === null) {
        const vessels = fleet.vessels.filter(({ id }) => enabledIds.has(id) && (!fleet.assigned || fleet.assigned.has(id)));
        const settings = fleet.canManage && apiKey ? { vessels: fleet.vessels } : undefined;
        const directory = { status: 'ready', vessels, settings };
        if (openingView && vessels.length) {
          try {
            const saved = await authenticated.rpc('get_marad_latest_snapshots', { target_company_id: companyId });
            if (saved.error?.code === '42501') return reply('forbidden', 403);
            if (!saved.error && Array.isArray(saved.data)) {
              const eligibleIds = new Set(vessels.map(({ id }) => id));
              const snapshots = saved.data.filter((snapshot) => snapshot && eligibleIds.has(snapshot.vesselId));
              return Response.json({ ...directory, snapshots }, { headers: HEADERS });
            }
          } catch {
            // Opening can still list vessels when the saved readings are temporarily unavailable.
          }
        }
        return Response.json(directory, { headers: HEADERS });
      }

      if (!enabledIds.has(vesselId)) return reply('forbidden', 403);
      const vessel = fleet.vessels.find(candidate => candidate.id === vesselId);
      if (!vessel) return reply('forbidden', 403);
      const names = configuredMaradNames(getEnv);
      if (!names) return reply('unconfigured');
      const vesselName = resolveMaradName(vessel, fleet.vessels, names);
      if (vesselName === null) {
        warnMaradGatewayFailure('ambiguous_name');
        return reply('unavailable', 502);
      }

      if (detailView) {
        // Keep both sequential upstream attempts within the 30-second function budget.
        const upstreamSignal = () => AbortSignal.any([request.signal, AbortSignal.timeout(8_000)]);
        const snapshot = await readMaradVesselSnapshot(vesselId,
          resource => loadMaradVesselResource(fetcher, resource, apiKey, vesselName, upstreamSignal()), now, view === 'dashboard');
        return Response.json(snapshot, { headers: HEADERS });
      }

      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]);
      const jobs = await fetchMaradVesselData(fetcher, MARAD_JOBS_URL, apiKey, vesselName, signal, true);
      const indicators = calculateIndicators(jobs);
      return Response.json({ status: 'ready', vesselId, checkedAt: now().toISOString(), indicators }, { headers: HEADERS });
    } catch (error) {
      if (error instanceof MaradRateLimit) {
        const headers = new Headers(HEADERS);
        if (validRetryAfter(error.retryAfter)) headers.set('Retry-After', error.retryAfter);
        return Response.json({ status: 'rate_limited' }, { status: 429, headers });
      }
      if (error instanceof MaradUpstreamFailure) {
        console.warn(JSON.stringify({ event: 'marad_upstream_failure', ...error.details }));
      } else {
        warnMaradGatewayFailure('internal');
      }
      return reply('unavailable', 502);
    }
  };
}

const handler = createMaradIndicatorsGateway({
  getEnv: name => process.env[name],
  actor: (jwt, signal) => {
    const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const key = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
    if (!url || !key) throw new Error('Authentication is unavailable');
    return createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        headers: { Authorization: 'Bearer ' + jwt },
        fetch: (input, init) => fetch(input, { ...init, signal, cache: 'no-store', redirect: 'error' }),
      },
    });
  },
});

export const config = { maxDuration: 30 };
export default { fetch: handler };
