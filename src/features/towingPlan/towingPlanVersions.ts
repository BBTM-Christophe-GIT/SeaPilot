import type { SupabaseClient } from '@supabase/supabase-js';
import { isSeaPilotPreviewHostname } from '../preview/previewMode';
import { todayInParis } from './towingPlanModel';
import { fetchTowingPlanVessels } from './towingPlanQueries';

export interface TowingPlanVersion {
  id: number;
  company_id: number;
  vessel_id: number;
  plan_id: string;
  version: number;
  title: string;
  created_on: string;
  saved_at: string;
  payload: unknown;
  created_by: string;
}

function versionError(error: { code: string; message: string }) {
  const messages: Record<string, string> = {
    TOWING_PLAN_VERSION_CONFLICT: 'Une nouvelle version du plan a été enregistrée. Rechargez le plan avant de réessayer.',
    TOWING_PLAN_PERMISSION_DENIED: 'Vous ne pouvez pas enregistrer un plan pour ce navire.',
    TOWING_PLAN_INVALID: 'Vérifiez le titre et les informations du plan.',
  };
  return Object.assign(new Error(messages[error.message] || error.message), { code: error.code });
}

export async function fetchTowingPlanVersions(client: SupabaseClient, vesselId: number): Promise<TowingPlanVersion[]> {
  const versions: TowingPlanVersion[] = [];
  const pageSize = 100;
  for (let start = 0; ; start += pageSize) {
    const { data, error } = await client.from('towing_plan_versions')
      .select('id,company_id,vessel_id,plan_id,version,title,created_on,saved_at,payload,created_by')
      .eq('vessel_id', vesselId)
      .order('saved_at', { ascending: false }).order('id', { ascending: false })
      .range(start, start + pageSize - 1);
    if (error) throw versionError(error);
    const page = (data ?? []) as TowingPlanVersion[];
    versions.push(...page);
    if (page.length < pageSize) return versions;
  }
}

export async function saveTowingPlanVersion(
  client: SupabaseClient, vesselId: number, planId: string, expectedVersion: number,
  title: string, payload: unknown,
): Promise<TowingPlanVersion> {
  const { data, error } = await client.rpc('save_towing_plan_version', {
    p_vessel_id: vesselId,
    p_plan_id: planId,
    p_expected_version: expectedVersion,
    p_title: title.trim(),
    p_payload: payload,
  });
  if (error) throw versionError(error);
  const saved = (Array.isArray(data) ? data[0] : data) as TowingPlanVersion | null;
  if (!saved || saved.vessel_id !== vesselId || saved.plan_id !== planId || saved.version !== expectedVersion + 1) {
    throw new Error('Enregistrement non confirmé. Rechargez les versions du plan avant de réessayer.');
  }
  return saved;
}

interface PreviewScope {
  key: string;
  companyId: number;
  userId: string;
  vesselId: number;
}

function readPreviewVersions(scope: PreviewScope): TowingPlanVersion[] {
  try {
    const records = JSON.parse(window.localStorage.getItem(scope.key) ?? '[]');
    if (Array.isArray(records) && records.every(record =>
      record?.created_by === scope.userId && record.company_id === scope.companyId && record.vessel_id === scope.vesselId
      && typeof record.plan_id === 'string' && Number.isSafeInteger(record.version) && record.version > 0
      && typeof record.title === 'string' && typeof record.saved_at === 'string' && typeof record.created_on === 'string')) {
      return records;
    }
  } catch {
    // Never replace an unreadable history with an empty list.
  }
  throw new Error('Impossible de lire les versions enregistrées dans ce navigateur.');
}

async function historySource(client: SupabaseClient, userId: string, vesselId: number) {
  if (!userId?.trim()) throw new Error('Connexion requise pour consulter les plans.');
  try {
    return { versions: await fetchTowingPlanVersions(client, vesselId), scope: null };
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if ((code !== 'PGRST205' && code !== '42P01') || typeof window === 'undefined'
      || !isSeaPilotPreviewHostname(window.location.hostname)) throw error;
  }

  // Only an authenticated administrator on a SeaPilot preview may use a
  // browser history while the version table is unavailable.
  const [identity, admin, vessels] = await Promise.all([
    client.auth.getUser(), client.rpc('has_role', { required_role: 'admin' }), fetchTowingPlanVessels(client),
  ]);
  const vessel = vessels.find(candidate => candidate.id === vesselId);
  if (identity.error || identity.data.user?.id !== userId || admin.error || admin.data !== true || !vessel) {
    throw new Error('Vous ne pouvez pas accéder aux plans de ce navire.');
  }
  const scope = {
    key: `seapilot:towing-plans:v1:${vessel.company_id}:${userId}:${vesselId}`,
    companyId: vessel.company_id, userId, vesselId,
  };
  return { versions: readPreviewVersions(scope), scope };
}

export async function loadPlanHistory(
  client: SupabaseClient, userId: string, vesselId: number,
): Promise<{ versions: TowingPlanVersion[]; local: boolean }> {
  const { versions, scope } = await historySource(client, userId, vesselId);
  return { versions, local: scope !== null };
}

export async function storePlanVersion(
  client: SupabaseClient, userId: string, local: boolean, vesselId: number, planId: string,
  expectedVersion: number, title: string, payload: unknown,
): Promise<TowingPlanVersion> {
  if (!userId?.trim()) throw new Error('Connexion requise pour enregistrer le plan.');
  if (!local) return saveTowingPlanVersion(client, vesselId, planId, expectedVersion, title, payload);
  const { scope } = await historySource(client, userId, vesselId);
  if (!scope) throw new Error('Le stockage partagé est disponible. Rechargez les versions du plan.');
  if (!planId || !title.trim() || title.trim().length > 250 || !payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw versionError({ code: '22023', message: 'TOWING_PLAN_INVALID' });
  }
  const append = () => {
    const versions = readPreviewVersions(scope);
    const latest = versions.find(record => record.plan_id === planId);
    if ((latest?.version ?? 0) !== expectedVersion) {
      throw versionError({ code: 'PT409', message: 'TOWING_PLAN_VERSION_CONFLICT' });
    }
    const saved: TowingPlanVersion = {
      id: versions.length + 1, company_id: scope.companyId, vessel_id: vesselId, plan_id: planId,
      version: expectedVersion + 1, title: title.trim(), created_on: latest?.created_on ?? todayInParis(),
      saved_at: new Date().toISOString(), payload, created_by: userId,
    };
    try {
      window.localStorage.setItem(scope.key, JSON.stringify([saved, ...versions]));
    } catch {
      throw new Error('Impossible d’enregistrer le plan dans ce navigateur. Vérifiez le stockage local.');
    }
    return saved;
  };
  return navigator.locks ? navigator.locks.request(scope.key, append) : append();
}
