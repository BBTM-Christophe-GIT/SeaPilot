import { serializePlanningCalendar } from './ics.ts';
import type { PlanningCalendarFeed } from './ics.ts';

export interface PlanningCalendarDependencies {
  /** Only the SHA-256 digest is sent to the service-only database RPC. */
  getFeed: (tokenHash: string) => Promise<PlanningCalendarFeed | null>;
}

const allowedMethods = 'GET, HEAD, OPTIONS';
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': allowedMethods,
  'Access-Control-Allow-Headers': 'content-type',
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

function unavailable(status: 404 | 503, head: boolean): Response {
  const message = status === 404 ? 'Calendrier indisponible.' : 'Service temporairement indisponible.';
  return new Response(head ? null : message, {
    status,
    headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

export function createPlanningCalendarHandler(dependencies: PlanningCalendarDependencies) {
  return async (request: Request): Promise<Response> => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    const head = request.method === 'HEAD';
    if (request.method !== 'GET' && !head) {
      return new Response('Méthode non autorisée.', { status: 405, headers: { ...headers, Allow: allowedMethods } });
    }

    // Supabase Cloud and the local gateway use these two equivalent path prefixes.
    const match = /^\/(?:functions\/v1\/)?planning-calendar\/([a-f0-9]{64})\/planning\.ics$/.exec(new URL(request.url).pathname);
    if (!match) return unavailable(404, head);

    try {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(match[1]));
      const tokenHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
      const feed = await dependencies.getFeed(tokenHash);
      if (!feed) return unavailable(404, head);
      // HEAD must also fail when the corresponding GET cannot produce valid iCalendar.
      const calendar = serializePlanningCalendar(feed);
      return new Response(head ? null : calendar, {
        headers: {
          ...headers,
          'Content-Type': 'text/calendar; charset=utf-8',
          'Content-Disposition': 'attachment; filename="planning.ics"',
        },
      });
    } catch {
      // Do not log request URLs, capability tokens, RPC errors or personal planning.
      return unavailable(503, head);
    }
  };
}
