import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

type Report = {
  p_digest: string;
  p_latitude: number;
  p_longitude: number;
  p_observed_at: string;
};

const reply = (status: number) => new Response(null, {
  status, headers: { 'Cache-Control': 'private, no-store', ...(status === 405 && { Allow: 'POST' }) },
});

// Only the onboard relay can submit a position. The key identifies one vessel.
// No coordinates or credentials in the URL, logs or response, including on failure.
export function fleetGpsGateway(production: boolean, store: (report: Report) => Promise<boolean>) {
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'POST') return reply(405);
    if (!production) return reply(403);
    const token = /^Bearer ([0-9a-f]{64})$/.exec(request.headers.get('authorization') ?? '')?.[1];
    if (!token) return reply(401);
    if (new URL(request.url).search || request.headers.has('origin')) return reply(400);
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return reply(415);
    if (Number(request.headers.get('content-length')) > 512) return reply(413);
    const text = await request.text().catch(() => '');
    if (text.length > 512) return reply(413);
    let data;
    try { data = JSON.parse(text); } catch { return reply(400); }
    if (!data || typeof data !== 'object' || Object.keys(data).length !== 3) return reply(400);
    const { latitude, longitude, observed_at: at } = data;
    if (typeof latitude !== 'number' || typeof longitude !== 'number' ||
      !(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) || (!latitude && !longitude) ||
      typeof at !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,7})?Z$/.test(at)) return reply(400);
    const time = Date.parse(at);
    const age = Date.now() - time;
    if (!(age >= 0 && age <= 120_000) || new Date(time).toISOString().slice(0, 19) !== at.slice(0, 19)) return reply(400);
    try {
      const accepted = await store({ p_digest: createHash('sha256').update(token).digest('hex'),
        p_latitude: latitude, p_longitude: longitude, p_observed_at: new Date(time).toISOString() });
      return reply(accepted ? 204 : 401);
    } catch { return reply(503); }
  };
}

export default { fetch: fleetGpsGateway(process.env.VERCEL_ENV === 'production', async report => {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Missing storage');
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await db.rpc('fleet_gps_store', report).abortSignal(AbortSignal.timeout(6000));
  if (error || typeof data !== 'boolean') throw new Error('Unavailable storage');
  return data;
}) };
