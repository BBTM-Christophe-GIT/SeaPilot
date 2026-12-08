import type { SupabaseClient } from '@supabase/supabase-js';
import type { MaradJobsSummary, MaradPartsSummary, MaradResource, MaradRow, MaradSnapshot, MaradValue } from './maradData';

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
export type MaradDirectory =
  | { status: 'ready'; vessels: MaradVessel[]; settings?: { vessels: MaradVessel[] }; snapshots?: MaradSnapshot[] }
  | MaradFailure
  | MaradRateLimit;
export type MaradReading =
  | { status: 'ready'; vesselId: number; checkedAt: string; indicators: MaradIndicators }
  | MaradFailure
  | MaradRateLimit;
type MaradView = 'dashboard' | 'maintenance';
export type MaradSnapshotResult = MaradSnapshot | MaradFailure | MaradRateLimit;
export interface MaradHistoryMonth {
  month: number;
  observedOn: string;
  expectedVesselCount: number;
  snapshots: MaradSnapshot[];
}
export type MaradHistoryResult = { status: 'ready'; year: number; months: MaradHistoryMonth[] } | MaradFailure | MaradRateLimit;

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

async function requestMarad(client: SupabaseClient, signal: AbortSignal, vesselId?: number, view?: MaradView | 'history' | 'opening', year?: number): Promise<
  { status: 'ready'; body: Record<string, unknown> } | MaradFailure | MaradRateLimit
> {
  try {
    const { data, error } = await client.auth.getSession();
    const token = data.session?.access_token;
    if (error || !token) return { status: 'forbidden' };

    const params = new URLSearchParams();
    if (vesselId !== undefined) params.set('vesselId', String(vesselId));
    if (view !== undefined) params.set('view', view);
    if (year !== undefined) params.set('year', String(year));
    const path = params.size ? `/api/marad-indicators?${params}` : '/api/marad-indicators';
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

function uniqueVessels(value: unknown): value is MaradVessel[] {
  return Array.isArray(value) && value.every(isMaradVessel)
    && new Set(value.map(({ id }) => id)).size === value.length;
}

export async function fetchMaradDirectory(client: SupabaseClient, signal: AbortSignal, includeSnapshots = false): Promise<MaradDirectory> {
  const response = await requestMarad(client, signal, undefined, includeSnapshots ? 'opening' : undefined);
  if (response.status !== 'ready') return response;
  const { vessels, settings, snapshots } = response.body;
  if (!uniqueVessels(vessels)) return { status: 'unavailable' };
  const directory: Extract<MaradDirectory, { status: 'ready' }> = { status: 'ready', vessels };
  if (includeSnapshots && Array.isArray(snapshots)) {
    const saved = decodeSavedSnapshots(snapshots, new Set(vessels.map(({ id }) => id)));
    if (saved) directory.snapshots = saved;
  }
  if (settings === undefined) return directory;
  if (!settings || typeof settings !== 'object' || !('vessels' in settings) || !uniqueVessels(settings.vessels)) {
    return { status: 'unavailable' };
  }
  const candidateIds = new Set(settings.vessels.map(({ id }) => id));
  if (vessels.some(({ id }) => !candidateIds.has(id))) return { status: 'unavailable' };
  return { ...directory, settings: { vessels: settings.vessels } };
}

export async function saveMaradVesselSettings(client: SupabaseClient, vesselIds: number[]): Promise<void> {
  const { data, error } = await client.auth.getSession();
  const token = data.session?.access_token;
  if (error || !token) throw new Error('Session MARAD indisponible');

  const response = await fetch('/api/marad-indicators', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ vesselIds }),
    cache: 'no-store',
  });
  if (response.status !== 204) throw new Error('Enregistrement des navires MARAD impossible');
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

const jobSummaryFields = ['total', 'overdue', 'criticalOverdue', 'aboutToExpire', 'onSchedule', 'noInterval'] as const;
const partSummaryFields = ['total', 'stockKnown', 'stockCompliant', 'outOfStock', 'belowMinimum', 'criticalShortages'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isMaradRow(value: unknown): value is MaradRow {
  return isRecord(value) && Object.values(value).every(isMaradValue);
}

function isMaradValue(value: unknown): value is MaradValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  return Array.isArray(value) ? value.every(isMaradValue) : isMaradRow(value);
}

function hasSummaryFields<Key extends string>(value: unknown, fields: readonly Key[]): value is Record<Key, number> {
  return isRecord(value) && fields.every(field => {
    const count = value[field];
    return typeof count === 'number' && Number.isSafeInteger(count) && count >= 0;
  });
}

function isJobsSummary(value: unknown): value is MaradJobsSummary {
  return hasSummaryFields(value, jobSummaryFields)
    && value.criticalOverdue <= value.overdue
    && value.overdue + value.aboutToExpire + value.onSchedule + value.noInterval <= value.total;
}

function isPartsSummary(value: unknown): value is MaradPartsSummary {
  return hasSummaryFields(value, partSummaryFields)
    && value.stockKnown <= value.total && value.stockCompliant <= value.stockKnown
    && Math.max(value.outOfStock, value.belowMinimum, value.criticalShortages) <= value.stockKnown - value.stockCompliant;
}

function decodeMaradResource<Summary>(value: unknown, validSummary: (value: unknown) => value is Summary, view: MaradView): MaradResource<Summary> {
  if (!isRecord(value)) return { status: 'unavailable' };
  if (value.status === 'rate_limited') {
    return { status: 'rate_limited', retryAfter: typeof value.retryAfter === 'string' ? value.retryAfter : null };
  }
  if (value.status !== 'ready' || !validSummary(value.summary)) return { status: 'unavailable' };
  if (view === 'maintenance') return { status: 'ready', summary: value.summary };
  if (!Array.isArray(value.rows) || !value.rows.every(isMaradRow)) return { status: 'unavailable' };
  return { status: 'ready', summary: value.summary, rows: value.rows };
}

export async function fetchMaradSnapshot(client: SupabaseClient, vesselId: number, signal: AbortSignal, view: MaradView = 'dashboard'): Promise<MaradSnapshotResult> {
  const response = await requestMarad(client, signal, vesselId, view);
  if (response.status !== 'ready') return response;
  const { checkedAt, jobs, parts } = response.body;
  if (response.body.vesselId !== vesselId || typeof checkedAt !== 'string' || !Number.isFinite(Date.parse(checkedAt))) {
    return { status: 'unavailable' };
  }
  return {
    status: 'ready', vesselId, checkedAt,
    jobs: decodeMaradResource(jobs, isJobsSummary, view),
    parts: decodeMaradResource(parts, isPartsSummary, view),
  };
}

const parisDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' });

function decodeSavedSnapshots(values: unknown[], allowedIds?: ReadonlySet<number>): MaradSnapshot[] | null {
  if (allowedIds && values.length > allowedIds.size) return null;
  const snapshots = new Map<number, MaradSnapshot>();
  for (const value of values) {
    if (!isRecord(value)) return null;
    const { vesselId, checkedAt, jobs, parts } = value;
    if (typeof vesselId !== 'number' || !Number.isSafeInteger(vesselId) || vesselId <= 0
      || (allowedIds && !allowedIds.has(vesselId)) || snapshots.has(vesselId)
      || typeof checkedAt !== 'string' || !Number.isFinite(Date.parse(checkedAt))
      || !isJobsSummary(jobs) || !isPartsSummary(parts)) return null;
    snapshots.set(vesselId, { status: 'ready', vesselId, checkedAt,
      jobs: { status: 'ready', summary: jobs }, parts: { status: 'ready', summary: parts } });
  }
  return [...snapshots.values()];
}

function parseHistoryMonth(value: unknown, year: number, vesselId: number | null): MaradHistoryMonth | null {
  if (!isRecord(value)) return null;
  const { month, observedOn, expectedVesselCount, snapshots } = value;
  if (typeof month !== 'number' || !Number.isInteger(month) || month < 1 || month > 12
    || typeof observedOn !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(observedOn)
    || !observedOn.startsWith(`${year}-${String(month).padStart(2, '0')}-`)
    || typeof expectedVesselCount !== 'number' || !Number.isSafeInteger(expectedVesselCount) || expectedVesselCount < 1
    || (vesselId !== null && expectedVesselCount !== 1)
    || !Array.isArray(snapshots) || !snapshots.length || snapshots.length > expectedVesselCount) return null;

  const decoded = decodeSavedSnapshots(snapshots, vesselId === null ? undefined : new Set([vesselId]));
  if (!decoded || decoded.some(({ checkedAt }) => parisDay.format(new Date(checkedAt)) !== observedOn)) return null;
  return { month, observedOn, expectedVesselCount, snapshots: decoded };
}

export async function fetchMaradHistory(client: SupabaseClient, year: number, vesselId: number | null, signal: AbortSignal): Promise<MaradHistoryResult> {
  const response = await requestMarad(client, signal, vesselId ?? undefined, 'history', year);
  if (response.status !== 'ready') return response;
  if (response.body.year !== year || !Array.isArray(response.body.months) || response.body.months.length > 12) return { status: 'unavailable' };
  const months = new Map<number, MaradHistoryMonth>();
  for (const value of response.body.months as unknown[]) {
    const month = parseHistoryMonth(value, year, vesselId);
    if (!month || months.has(month.month)) return { status: 'unavailable' };
    months.set(month.month, month);
  }
  return { status: 'ready', year, months: [...months.values()].sort((a, b) => a.month - b.month) };
}

export function maradSnapshotRetryAt(snapshot: MaradSnapshot): number | null {
  const deadlines = [snapshot.jobs, snapshot.parts].flatMap(resource => resource.status === 'rate_limited'
    ? [retryAtFrom(resource.retryAfter)] : []);
  return deadlines.length ? Math.max(...deadlines) : null;
}
