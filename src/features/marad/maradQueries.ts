import type { SupabaseClient } from '@supabase/supabase-js';

export const MARAD_PORTAL = 'https://www.marad.online/';

export const MARAD_METRICS = {
  overdueTasks: 'Tâches de maintenance en retard',
  overdueCriticalTasks: 'Dont tâches critiques',
  expiredCertificates: 'Certificats expirés',
  certificatesDueIn30Days: 'Certificats à échéance sous 30 jours',
} as const;

type MaradMetric = keyof typeof MARAD_METRICS;

export type MaradReading =
  | { status: 'ready'; vesselName: string; checkedAt: string; indicators: Record<MaradMetric, number> }
  | { status: 'unconfigured' | 'forbidden' | 'unavailable' | 'rate_limited' };

export async function fetchMaradPortal(client: SupabaseClient, signal: AbortSignal): Promise<string> {
  const { data, error } = await client.from('useful_links')
    .select('url')
    .or('url.like.https://www.marad.online/main/vessel/%,url.like.https://marad.online/main/vessel/%')
    .abortSignal(signal);
  if (error) return MARAD_PORTAL;

  const links = new Set((data || []).flatMap(({ url }) => {
    try {
      const link = new URL(url);
      const isMarad = link.origin === 'https://www.marad.online' || link.origin === 'https://marad.online';
      const isVessel = /^\/main\/vessel\/[\da-f-]{36}(?:\/|$)/i.test(link.pathname);
      return isMarad && isVessel && !link.username && !link.password
        ? [new URL(link.pathname, MARAD_PORTAL).href]
        : [];
    } catch {
      return [];
    }
  }));
  return links.size === 1 ? [...links][0] : MARAD_PORTAL;
}

export async function fetchMaradReading(client: SupabaseClient, signal: AbortSignal): Promise<MaradReading> {
  const { data, error } = await client.auth.getSession();
  const token = data.session?.access_token;
  if (error || !token) return { status: 'forbidden' };

  const response = await fetch('/api/marad-indicators', {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
    signal,
  });
  if (response.status === 401 || response.status === 403) return { status: 'forbidden' };
  if (response.status === 429) return { status: 'rate_limited' };
  if (!response.ok) return { status: 'unavailable' };

  const body: Partial<Extract<MaradReading, { status: 'ready' }>> | { status: 'unconfigured' } = await response.json();
  if (body?.status === 'unconfigured') return { status: 'unconfigured' };
  if (
    body?.status !== 'ready'
    || typeof body.vesselName !== 'string'
    || !body.vesselName.trim()
    || typeof body.checkedAt !== 'string'
    || !Number.isFinite(Date.parse(body.checkedAt))
    || !body.indicators
  ) return { status: 'unavailable' };

  const { vesselName, checkedAt, indicators } = body;
  const keys = Object.keys(MARAD_METRICS) as MaradMetric[];
  if (!keys.every((key) => Number.isSafeInteger(indicators[key]) && indicators[key] >= 0)) {
    return { status: 'unavailable' };
  }
  return { status: 'ready', vesselName, checkedAt, indicators };
}
