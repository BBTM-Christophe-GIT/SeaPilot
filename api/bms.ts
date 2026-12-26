import { readMarinePage } from '../server/meteofranceMarine.js';
import { BMS_ZONES } from '../src/features/home/vessels/weather/bmsCatalog.js';

const cacheSeconds = 120;

export function createBmsHandler(read = readMarinePage) {
  type Reading = { zone: string; checkedAt: string; bulletin: Awaited<ReturnType<typeof read>> };
  const shared = new Map<string, { until: number; response: Promise<Reading> }>();
  return async (request: Request) => {
    if (request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });
    const params = new URL(request.url).searchParams;
    const zone = BMS_ZONES.find(item => item.id === params.get('zone'));
    if (!zone || params.size !== 1) return new Response(null, { status: 400 });
    const now = Date.now();
    let entry = shared.get(zone.id);
    if (!entry || entry.until <= now) {
      const response = read(zone).then(bulletin => ({ zone: zone.id, checkedAt: new Date().toISOString(), bulletin }));
      entry = { response, until: now + cacheSeconds * 1000 };
      shared.set(zone.id, entry);
    }
    try {
      const result = await entry.response;
      if (result.bulletin) entry.until = Math.min(entry.until, Date.parse(result.bulletin.expiresAt));
      const ttl = Math.max(0, Math.floor((entry.until - Date.now()) / 1000));
      return Response.json(result, { headers: {
        'Cache-Control': 'public, max-age=0, must-revalidate',
        'Vercel-CDN-Cache-Control': 'public, s-maxage=' + ttl + ', must-revalidate',
        'X-Content-Type-Options': 'nosniff',
      } });
    } catch {
      entry.until = Math.min(entry.until, Date.now() + 15_000);
      return Response.json({ error: 'BMS_UNAVAILABLE' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
  };
}

export default { fetch: createBmsHandler() };
