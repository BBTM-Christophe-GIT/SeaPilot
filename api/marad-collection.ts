import { timingSafeEqual } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { createClient } from '@supabase/supabase-js';
import type { MaradJobsSummary, MaradPartsSummary } from '../src/features/marad/maradData';
import { configuredMaradNames, isVesselId, loadMaradVesselResource, positiveId, readMaradVesselSnapshot, resolveMaradName } from './marad-indicators.js';

const HEADERS = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const COLLECTION_BUDGET_MS = 250_000;
const API_TIMEOUT_MS = 8_000;
const DATABASE_TIMEOUT_MS = 10_000;
const MARAD_WINDOW_MS = 60_000;
const COLLECTION_CALLS_PER_WINDOW = 12;

interface CollectionVessel {
  id: number;
  name: string;
  enabled: boolean;
  recordedToday: boolean;
}

interface CapturedSummary {
  vesselId: number;
  checkedAt: string;
  jobs: MaradJobsSummary;
  parts: MaradPartsSummary;
}

interface CollectionBackend {
  vessels: (companyId: number, signal: AbortSignal) => Promise<unknown>;
  record: (companyId: number, summary: CapturedSummary, signal: AbortSignal) => Promise<boolean>;
}

interface CollectionDependencies {
  getEnv: (name: string) => string | undefined;
  backend: () => CollectionBackend;
  fetcher?: typeof fetch;
  now?: () => Date;
  wait?: (ms: number, signal: AbortSignal) => Promise<void>;
}

function isCollectionVessel(value: unknown): value is CollectionVessel {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const { id, name, enabled, recordedToday } = value as Partial<CollectionVessel>;
  return isVesselId(id) && typeof name === 'string' && Boolean(name.trim())
    && typeof enabled === 'boolean' && typeof recordedToday === 'boolean';
}

function matchesCronSecret(request: Request, secret: string): boolean {
  const token = /^Bearer ([^\s]{1,4096})$/.exec(request.headers.get('authorization') || '')?.[1];
  return Boolean(token && Buffer.byteLength(token) === Buffer.byteLength(secret)
    && timingSafeEqual(Buffer.from(token), Buffer.from(secret)));
}

/** Record only server-derived, paired job and stock summaries for the configured fleet. */
export function createMaradCollectionGateway({ getEnv, backend, fetcher = fetch, now = () => new Date(),
  wait = (ms, signal) => delay(ms, undefined, { signal }) }: CollectionDependencies) {
  return async (request: Request): Promise<Response> => {
    const reply = (status: string, code: number) => Response.json({ status }, { status: code, headers: HEADERS });
    if (request.method !== 'GET') return new Response(null, { status: 405, headers: { ...HEADERS, Allow: 'GET' } });
    const secret = getEnv('CRON_SECRET');
    if (!secret) return reply('unconfigured', 503);
    if (!matchesCronSecret(request, secret) || new URL(request.url).search) return reply('forbidden', 401);

    const apiKey = getEnv('MARAD_API_KEY')?.trim();
    const companyId = positiveId(getEnv('MARAD_SEAPILOT_COMPANY_ID')?.trim() || '');
    const names = configuredMaradNames(getEnv);
    if (!apiKey || companyId === null || !names) return reply('unconfigured', 503);

    const startedAt = now().getTime();
    const deadline = startedAt + COLLECTION_BUDGET_MS;
    const runSignal = AbortSignal.any([request.signal, AbortSignal.timeout(COLLECTION_BUDGET_MS)]);
    const databaseSignal = () => AbortSignal.any([runSignal, AbortSignal.timeout(DATABASE_TIMEOUT_MS)]);
    let adapter: CollectionBackend;
    let fleet: CollectionVessel[];
    try {
      adapter = backend();
      const vessels = await adapter.vessels(companyId, databaseSignal());
      if (!Array.isArray(vessels) || !vessels.every(isCollectionVessel)
        || new Set(vessels.map(({ id }) => id)).size !== vessels.length) return reply('unavailable', 502);
      fleet = vessels.map(vessel => ({ ...vessel, name: vessel.name.trim() }));
    } catch { return reply('unavailable', 502); }

    const enabled = fleet.filter(vessel => vessel.enabled);
    const pending = enabled.filter(vessel => !vessel.recordedToday).sort((a, b) => a.id - b.id);
    // At the daily slot, the UTC and Paris dates are the same. Rotate priorities
    // so the end of a large fleet isn't deferred on every run.
    const offset = pending.length ? Math.floor(startedAt / 86_400_000) % pending.length : 0;
    const queue = [...pending.slice(offset), ...pending.slice(0, offset)];
    const report = { selected: enabled.length, recorded: 0, alreadyRecorded: enabled.length - pending.length, failed: 0, deferred: 0, rateLimited: false };
    const calls: number[] = [];

    for (const [index, vessel] of queue.entries()) {
      const vesselName = resolveMaradName(vessel, fleet, names);
      if (vesselName === null) { report.failed++; continue; }
      // Reserve room for both upstream requests under the shared 15/minute
      // provider limit, leaving room for a small amount of interactive usage.
      const blockingCall = calls[calls.length - (COLLECTION_CALLS_PER_WINDOW - 1)];
      const waitMs = blockingCall === undefined ? 0 : Math.max(0, blockingCall + MARAD_WINDOW_MS - now().getTime());
      if (runSignal.aborted || now().getTime() + waitMs + 2 * API_TIMEOUT_MS + DATABASE_TIMEOUT_MS >= deadline) {
        report.deferred = queue.length - index;
        break;
      }
      if (waitMs > 0) {
        try { await wait(waitMs, runSignal); }
        catch { report.deferred = queue.length - index; break; }
      }
      const snapshot = await readMaradVesselSnapshot(vessel.id, resource => {
        calls.push(now().getTime());
        return loadMaradVesselResource(fetcher, resource, apiKey, vesselName,
          AbortSignal.any([runSignal, AbortSignal.timeout(API_TIMEOUT_MS)]));
      }, now);
      if (snapshot.jobs.status === 'rate_limited' || snapshot.parts.status === 'rate_limited') {
        report.rateLimited = true;
        report.deferred = queue.length - index;
        break;
      }
      if (snapshot.jobs.status !== 'ready' || snapshot.parts.status !== 'ready') { report.failed++; continue; }
      try {
        const recorded = await adapter.record(companyId, {
          vesselId: vessel.id, checkedAt: snapshot.checkedAt, jobs: snapshot.jobs.summary, parts: snapshot.parts.summary,
        }, databaseSignal());
        if (recorded) report.recorded++;
        else report.alreadyRecorded++;
      } catch { report.failed++; }
    }
    return Response.json({ status: report.failed || report.deferred ? 'partial' : 'ready', ...report }, { headers: HEADERS });
  };
}

const handler = createMaradCollectionGateway({ getEnv: name => process.env[name], backend: () => {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('MARAD history is not configured');
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return {
    vessels: async (companyId, signal) => {
      const { data, error } = await client.rpc('get_marad_collection_vessels', { target_company_id: companyId }).abortSignal(signal);
      if (error) throw error;
      return data;
    },
    record: async (companyId, snapshot, signal) => {
      const { data, error } = await client.rpc('record_marad_daily_snapshot', {
        target_company_id: companyId, p_vessel_id: snapshot.vesselId, p_checked_at: snapshot.checkedAt,
        p_jobs: snapshot.jobs, p_parts: snapshot.parts,
      }).abortSignal(signal);
      if (error || typeof data !== 'boolean') throw error ?? new Error('Unable to verify the MARAD snapshot');
      return data;
    },
  };
} });

export default { fetch: handler };
