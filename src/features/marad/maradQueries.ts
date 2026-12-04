import type { SupabaseClient } from '@supabase/supabase-js';

export const MARAD_PORTAL = 'https://www.marad.online/';

export const MARAD_METRICS = {
  overdueTasks: 'Tâches de maintenance en retard',
  overdueCriticalTasks: 'Dont tâches critiques',
} as const;

export type MaradIndicators = Record<keyof typeof MARAD_METRICS, number>;

export interface MaradVessel {
  id: number;
  name: string;
  lengthOverall: string | null;
}

type MaradFailure = { status: 'unconfigured' } | { status: 'forbidden' } | { status: 'unavailable' };
type MaradRateLimit = { status: 'rate_limited'; retryAt: number };
export type MaradDirectory = { status: 'ready'; vessels: MaradVessel[] } | MaradFailure | MaradRateLimit;
export type MaradReading =
  | { status: 'ready'; vesselId: number; checkedAt: string; indicators: MaradIndicators }
  | MaradFailure
  | MaradRateLimit;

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

function retryAtFrom(value: string | null): number {
  const now = Date.now();
  const retryAfter = value?.trim() || '';
  const deadline = /^\d+$/.test(retryAfter) ? now + Number(retryAfter) * 1_000 : Date.parse(retryAfter);
  const validFormat = /^\d+$/.test(retryAfter) || (Number.isFinite(deadline) && new Date(deadline).toUTCString() === retryAfter);
  return validFormat && Number.isSafeInteger(deadline) && deadline >= now && deadline - now <= 2_147_483_647
    ? deadline
    : now + 60_000;
}

async function requestMarad(client: SupabaseClient, signal: AbortSignal, vesselId?: number): Promise<
  { status: 'ready'; body: Record<string, unknown> } | MaradFailure | MaradRateLimit
> {
  try {
    const { data, error } = await client.auth.getSession();
    const token = data.session?.access_token;
    if (error || !token) return { status: 'forbidden' };

    const path = vesselId === undefined ? '/api/marad-indicators' : `/api/marad-indicators?vesselId=${vesselId}`;
    const response = await fetch(path, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
      signal,
    });
    if (response.status === 401 || response.status === 403) return { status: 'forbidden' };
    if (response.status === 429) return { status: 'rate_limited', retryAt: retryAtFrom(response.headers.get('Retry-After')) };
    if (!response.ok) return { status: 'unavailable' };

    const body = await response.json();
    if (body?.status === 'unconfigured') return { status: 'unconfigured' };
    return body?.status === 'ready' ? { status: 'ready', body } : { status: 'unavailable' };
  } catch {
    return { status: 'unavailable' };
  }
}

function isMaradVessel(value: unknown): value is MaradVessel {
  if (!value || typeof value !== 'object') return false;
  const { id, name, lengthOverall } = value as Partial<MaradVessel>;
  return typeof id === 'number' && Number.isSafeInteger(id) && id > 0
    && typeof name === 'string' && Boolean(name.trim())
    && (lengthOverall === null || typeof lengthOverall === 'string');
}

export async function fetchMaradDirectory(client: SupabaseClient, signal: AbortSignal): Promise<MaradDirectory> {
  const response = await requestMarad(client, signal);
  if (response.status !== 'ready') return response;
  const { vessels } = response.body;
  return Array.isArray(vessels) && vessels.every(isMaradVessel) && new Set(vessels.map(({ id }) => id)).size === vessels.length
    ? { status: 'ready', vessels }
    : { status: 'unavailable' };
}

export async function fetchMaradReading(client: SupabaseClient, vesselId: number, signal: AbortSignal): Promise<MaradReading> {
  const response = await requestMarad(client, signal, vesselId);
  if (response.status !== 'ready') return response;
  const { checkedAt, indicators } = response.body;
  if (response.body.vesselId !== vesselId || typeof checkedAt !== 'string' || !Number.isFinite(Date.parse(checkedAt))
    || !indicators || typeof indicators !== 'object') return { status: 'unavailable' };

  const { overdueTasks, overdueCriticalTasks } = indicators as Partial<MaradIndicators>;
  if (typeof overdueTasks !== 'number' || !Number.isSafeInteger(overdueTasks) || overdueTasks < 0
    || typeof overdueCriticalTasks !== 'number' || !Number.isSafeInteger(overdueCriticalTasks)
    || overdueCriticalTasks < 0 || overdueCriticalTasks > overdueTasks) return { status: 'unavailable' };

  return { status: 'ready', vesselId, checkedAt, indicators: { overdueTasks, overdueCriticalTasks } };
}
