import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const MARAD_JOBS_URL = 'https://external02.marad.ms/api/JobOperations';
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
  | { reason: 'invalid_json' | 'not_array' | 'invalid_job' | 'invalid_critical' }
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

function positiveId(value: string) {
  const id = Number(value);
  return /^[1-9]\d*$/.test(value) && Number.isSafeInteger(id) ? id : null;
}

function isVesselId(id: unknown): id is number {
  return typeof id === 'number' && Number.isSafeInteger(id) && id > 0;
}

function configuredNames(getEnv: Dependencies['getEnv']): Map<number, string> | null {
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

function readMaradJobField(job: Record<string, unknown>, key: 'status' | 'critical'): unknown {
  if (Object.hasOwn(job, key)) return job[key];
  const alternateKey = Object.keys(job).find(name => name.toLowerCase() === key);
  return alternateKey === undefined ? undefined : job[alternateKey];
}

function calculateIndicators(jobs: unknown) {
  if (!Array.isArray(jobs)) throw new MaradUpstreamFailure({ reason: 'not_array' });
  let overdueCriticalTasks = 0;
  for (const job of jobs as unknown[]) {
    if (!job || typeof job !== 'object' || Array.isArray(job)) {
      throw new MaradUpstreamFailure({ reason: 'invalid_job' });
    }
    const fields = job as Record<string, unknown>;
    const status = readMaradJobField(fields, 'status');
    if (status === undefined) throw new MaradUpstreamFailure({ reason: 'missing_status' });
    if (typeof status !== 'string' || status.toLowerCase() !== 'overdue') {
      const statusType = status === null ? 'null' : Array.isArray(status) ? 'array' : typeof status;
      throw new MaradUpstreamFailure({ reason: 'invalid_status', statusType });
    }
    const critical = readMaradJobField(fields, 'critical');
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

async function fetchMaradJobs(fetcher: typeof fetch, apiKey: string, vesselName: string, signal: AbortSignal) {
  const url = new URL(MARAD_JOBS_URL);
  url.searchParams.set('vesselName', vesselName);
  url.searchParams.set('status', 'Overdue');
  let response: Response;
  try {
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
    const jobs: unknown = await response.json();
    return jobs;
  } catch (error) {
    if (error instanceof SyntaxError) throw new MaradUpstreamFailure({ reason: 'invalid_json' });
    throw maradTransportFailure(error);
  }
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
    const invalidQuery = url.search && (managing || url.searchParams.size !== 1 || vesselId === null);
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

      const apiKey = getEnv('MARAD_API_KEY')?.trim();
      const companyId = positiveId(getEnv('MARAD_SEAPILOT_COMPANY_ID')?.trim() || '');
      if (!apiKey || companyId === null) return reply('unconfigured', managing ? 503 : 200);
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
        const settings = fleet.canManage ? { vessels: fleet.vessels } : undefined;
        return Response.json({ status: 'ready', vessels, settings }, { headers: HEADERS });
      }

      if (!enabledIds.has(vesselId)) return reply('forbidden', 403);
      const vessel = fleet.vessels.find(candidate => candidate.id === vesselId);
      if (!vessel) return reply('forbidden', 403);
      const names = configuredNames(getEnv);
      if (!names) return reply('unconfigured');
      const vesselName = names.get(vessel.id) ?? vessel.name;
      const ambiguous = fleet.vessels.some(candidate => candidate.id !== vessel.id
        && MARAD_NAME_COLLATOR.compare(names.get(candidate.id) ?? candidate.name, vesselName) === 0);
      if (ambiguous) {
        warnMaradGatewayFailure('ambiguous_name');
        return reply('unavailable', 502);
      }

      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]);
      const jobs = await fetchMaradJobs(fetcher, apiKey, vesselName, signal);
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
