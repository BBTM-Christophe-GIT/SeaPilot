import { createVigilanceReader } from '../server/vigilanceMap.js';

const read = createVigilanceReader();

// The nationwide public bulletin is shared across the fleet. No ship identifier,
// coordinates, session or provider options are sent to Météo-France.
export async function vigilanceResponse(request: Request, reader = read) {
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });
  try {
    const map = await reader();
    return Response.json(map, { headers: {
      'Cache-Control': 'public, max-age=60, must-revalidate',
      'Vercel-CDN-Cache-Control': 'public, s-maxage=60, must-revalidate',
      'X-Content-Type-Options': 'nosniff',
    } });
  } catch {
    return Response.json({ error: 'VIGILANCE_UNAVAILABLE' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}

export default { fetch: (request: Request) => vigilanceResponse(request) };
