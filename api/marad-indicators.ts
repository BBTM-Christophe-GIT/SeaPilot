import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const MARAD_ORIGIN = 'https://external.marad.ms';
const OFFICE_ROLES = ['admin', 'direction', 'armement'];
const FIELD_ROLES = ['marin', 'capitaine'];
const HEADERS = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const PARIS_DATE = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit',
});

interface Pilot {
  apiKey: string;
  companyId: number;
  vesselId: number;
  maradVesselName: string;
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

function configuredPilot(getEnv: Dependencies['getEnv']): Pilot | null {
  const apiKey = getEnv('MARAD_API_KEY')?.trim() || '';
  const companyId = getEnv('MARAD_SEAPILOT_COMPANY_ID')?.trim() || '';
  const vesselId = getEnv('MARAD_SEAPILOT_VESSEL_ID')?.trim() || '';
  const maradVesselName = getEnv('MARAD_VESSEL_NAME')?.trim() || '';
  const validId = (id: string) => /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id));
  if (!apiKey || !maradVesselName || !validId(companyId) || !validId(vesselId)) return null;
  return { apiKey, companyId: Number(companyId), vesselId: Number(vesselId), maradVesselName };
}

async function authorizedVessel(actor: SupabaseClient, pilot: Pilot): Promise<string | null> {
  const { data: permissions, error: permissionsError } = await actor.from('role_module_permissions')
    .select('role_key').eq('module_key', 'marad').eq('is_visible', true);
  if (permissionsError || !permissions) throw new Error('Unable to verify MARAD module permissions');
  const visibleRoles = new Set(permissions.map(({ role_key }) => role_key));
  const hasVisibleRole = async (roles: string[]) => {
    const required_roles = roles.filter(role => visibleRoles.has(role));
    if (required_roles.length === 0) return false;
    const { data, error } = await actor.rpc('has_company_role', { target_company_id: pilot.companyId, required_roles });
    if (error) throw new Error('Unable to verify company role');
    return data === true;
  };

  if (!await hasVisibleRole(OFFICE_ROLES)) {
    if (!await hasVisibleRole(FIELD_ROLES)) return null;
    const { data, error } = await actor.rpc('assigned_vessel_read_scope');
    if (error) throw new Error('Unable to verify assigned vessels');
    if (!Array.isArray(data) || !data.includes(pilot.vesselId)) return null;
  }

  const [company, vessel] = await Promise.all([
    actor.from('companies').select('id').eq('id', pilot.companyId).eq('active', true).maybeSingle(),
    actor.from('vessels').select('name').eq('company_id', pilot.companyId).eq('id', pilot.vesselId)
      .eq('asset_kind', 'vessel').eq('active', true).maybeSingle(),
  ]);
  if (company.error || vessel.error) throw new Error('Unable to verify the configured vessel');
  return company.data && typeof vessel.data?.name === 'string' && vessel.data.name.trim() ? vessel.data.name : null;
}

function parisDate(date: Date): string {
  const parts = PARIS_DATE.formatToParts(date);
  const part = (type: 'year' | 'month' | 'day') => parts.find(item => item.type === type)?.value;
  return [part('year'), part('month'), part('day')].join('-');
}

function expirationDate(value: unknown): string {
  const match = typeof value === 'string'
    ? /^(\d{4}-\d{2}-\d{2})(?:T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?)?$/.exec(value)
    : null;
  if (!match) throw new Error('Invalid MARAD certificate date');
  const calendarDate = new Date(match[1] + 'T00:00:00.000Z');
  if (Number.isNaN(calendarDate.getTime()) || calendarDate.toISOString().slice(0, 10) !== match[1]) {
    throw new Error('Invalid MARAD certificate date');
  }
  // An unzoned value represents the calendar date recorded in MARAD.
  return match[2] ? parisDate(new Date(match[0])) : match[1];
}

function calculateIndicators(jobs: unknown, certificates: unknown, checkedAt: Date) {
  if (!Array.isArray(jobs) || !Array.isArray(certificates)) throw new Error('Invalid MARAD response');

  let overdueCriticalTasks = 0;
  for (const job of jobs) {
    if (!job || typeof job.status !== 'string' || job.status.toLowerCase() !== 'overdue' || typeof job.critical !== 'boolean') {
      throw new Error('Invalid MARAD overdue job');
    }
    if (job.critical) overdueCriticalTasks++;
  }

  const today = parisDate(checkedAt);
  const endDate = new Date(today + 'T00:00:00.000Z');
  endDate.setUTCDate(endDate.getUTCDate() + 30);
  const dueBy = endDate.toISOString().slice(0, 10);
  let certificatesDueIn30Days = 0;
  let expiredCertificates = 0;
  for (const certificate of certificates) {
    if (!certificate || (typeof certificate.enabled !== 'boolean' && certificate.enabled !== null)) {
      throw new Error('Invalid MARAD certificate');
    }
    if (certificate.enabled !== true || certificate.expirationDate === null) continue;
    const date = expirationDate(certificate.expirationDate);
    if (date < today) expiredCertificates++;
    else if (date <= dueBy) certificatesDueIn30Days++;
  }

  return { overdueTasks: jobs.length, overdueCriticalTasks, certificatesDueIn30Days, expiredCertificates };
}

function validRetryAfter(value: string | null): value is string {
  if (!value) return false;
  if (/^\d+$/.test(value) && Number.isSafeInteger(Number(value))) return true;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toUTCString() === value;
}

async function fetchMarad(fetcher: typeof fetch, pilot: Pilot, path: '/api/JobOperations' | '/api/Certificates', signal: AbortSignal) {
  const url = new URL(path, MARAD_ORIGIN);
  url.searchParams.set('vesselName', pilot.maradVesselName);
  if (path === '/api/JobOperations') url.searchParams.set('status', 'Overdue');
  const response = await fetcher(url, {
    method: 'GET', headers: { Accept: 'application/json', ApiKey: pilot.apiKey },
    cache: 'no-store', credentials: 'omit', redirect: 'error', signal,
  });
  if (!response.ok) {
    void response.body?.cancel().catch(() => undefined);
    if (response.status === 429) throw new MaradRateLimit(response.headers.get('Retry-After'));
    throw new Error('MARAD request failed');
  }
  return response.json() as Promise<unknown>;
}

export function createMaradIndicatorsGateway({ getEnv, actor, fetcher = fetch, now = () => new Date() }: Dependencies) {
  return async (request: Request): Promise<Response> => {
    const reply = (status: string, code = 200) => Response.json({ status }, { status: code, headers: HEADERS });
    if (request.method !== 'GET') return new Response(null, { status: 405, headers: { ...HEADERS, Allow: 'GET' } });
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    const jwt = /^Bearer ([^\s]{1,16384})$/.exec(request.headers.get('Authorization') || '')?.[1];
    if (!jwt || url.search || (origin && origin !== url.origin) || request.headers.get('Sec-Fetch-Site') === 'cross-site') {
      return reply('forbidden', 403);
    }
    try {
      const authSignal = AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]);
      const authenticated = actor(jwt, authSignal);
      const { data, error } = await authenticated.auth.getUser(jwt);
      if (error && error.status !== 400 && error.status !== 401 && error.status !== 403) return reply('unavailable', 502);
      if (error || !data.user || data.user.is_anonymous) return reply('forbidden', 403);

      const pilot = configuredPilot(getEnv);
      if (!pilot) return reply('unconfigured');
      const vesselName = await authorizedVessel(authenticated, pilot);
      if (!vesselName) return reply('forbidden', 403);

      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]);
      const jobs = await fetchMarad(fetcher, pilot, '/api/JobOperations', signal);
      const certificates = await fetchMarad(fetcher, pilot, '/api/Certificates', signal);
      const checkedAt = now();
      const indicators = calculateIndicators(jobs, certificates, checkedAt);
      return Response.json({ status: 'ready', vesselName, checkedAt: checkedAt.toISOString(), indicators }, { headers: HEADERS });
    } catch (error) {
      if (error instanceof MaradRateLimit) {
        const headers = new Headers(HEADERS);
        if (validRetryAfter(error.retryAfter)) headers.set('Retry-After', error.retryAfter);
        return Response.json({ status: 'rate_limited' }, { status: 429, headers });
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
