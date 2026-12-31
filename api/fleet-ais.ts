import { timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { collectFleetAis, fleetAisMmsis, type AisPosition } from '../server/fleetAis.js';

const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };

interface Store {
  targets: (signal: AbortSignal) => Promise<string[]>;
  save: (rows: AisPosition[], signal: AbortSignal) => Promise<number>;
}

interface Dependencies {
  env: (name: string) => string | undefined;
  store: () => Store;
  collect?: typeof collectFleetAis;
}

// The cron is fleet-wide. Neither a request parameter nor a user's session can select another tenant.
export function fleetAisGateway({ env, store, collect = collectFleetAis }: Dependencies) {
  return async (request: Request): Promise<Response> => {
    const reply = (status: string, code: number) => Response.json({ status }, { status: code, headers });
    if (request.method !== 'GET') return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET' } });
    const secret = env('CRON_SECRET');
    if (!secret) return reply('unconfigured', 503);
    const auth = Buffer.from(request.headers.get('authorization') ?? '');
    const expected = Buffer.from('Bearer ' + secret);
    if (auth.length !== expected.length || !timingSafeEqual(auth, expected) || new URL(request.url).search) {
      return reply('forbidden', 401);
    }
    if (env('VERCEL_ENV') !== 'production' || env('FLEET_AIS_DISABLED') === '1') return reply('disabled', 200);

    try {
      const storage = store();
      const targets = await storage.targets(AbortSignal.timeout(6000));
      const ids = [...fleetAisMmsis(targets)];
      if (!ids.length) return reply('empty', 200);
      const result = await collect(ids, {
        kplerKey: env('KPLER_AIS_LATEST_KEY')?.trim() || undefined,
        marineTrafficKey: env('MARINETRAFFIC_VESSEL_POSITIONS_KEY')?.trim() || undefined,
        vesselFinderKey: env('VESSELFINDER_VESSELSLIST_KEY')?.trim() || undefined,
        signal: AbortSignal.timeout(24000),
      });
      const updated = result.positions.length ? await storage.save(result.positions, AbortSignal.timeout(6000)) : 0;
      const incomplete = result.failed > 0 || result.rateLimited;
      const unavailable = !result.positions.length && (result.rateLimited || result.failed >= ids.length);
      return Response.json({
        status: unavailable ? 'unavailable' : incomplete ? 'partial' : 'ready',
        targets: ids.length, received: result.positions.length, updated, failed: result.failed,
        rateLimited: result.rateLimited,
      }, { status: unavailable ? 502 : 200, headers });
    } catch {
      // Upstream errors can include the private subscription URL. Never return or log these.
      return reply('unavailable', 503);
    }
  };
}

export default { fetch: fleetAisGateway({ env: name => process.env[name], store: () => {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Missing storage');
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const company = { p_company_code: 'bbtm' };
  return {
    targets: async signal => {
      const { data, error } = await db.rpc('fleet_ais_targets', company).abortSignal(signal);
      if (error || !Array.isArray(data)) throw new Error('Unavailable fleet');
      return data.map(row => row.mmsi);
    },
    save: async (rows, signal) => {
      const { data, error } = await db.rpc('fleet_ais_store', { ...company, p_positions: rows }).abortSignal(signal);
      if (error || !Number.isInteger(data)) throw new Error('Unavailable cache');
      return data;
    },
  };
} }) };
