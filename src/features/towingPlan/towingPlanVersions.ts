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
  plan_name?: string | null;
  is_default?: boolean;
  deleted_at?: string | null;
  created_on: string;
  saved_at: string;
  payload: unknown;
  created_by: string;
}

const planActions = ['default', 'rename', 'update', 'delete', 'rename_plan', 'delete_plan'] as const;
export type PlanAction = typeof planActions[number];

function versionError(error: { code: string; message: string }) {
  const messages: Record<string, string> = {
    TOWING_PLAN_VERSION_CONFLICT: 'Le plan a été modifié. Rechargez les versions avant de réessayer.',
    TOWING_PLAN_PERMISSION_DENIED: 'Vous ne pouvez pas enregistrer un plan pour ce navire.',
    TOWING_PLAN_INVALID: 'Vérifiez le titre et les informations du plan.',
  };
  return Object.assign(new Error(messages[error.message] || error.message), { code: error.code });
}

export async function fetchTowingPlanVersions(client: SupabaseClient, vesselId: number): Promise<TowingPlanVersion[]> {
  // Deleted versions still reserve their numbers, including at the end of a plan.
  const versions: TowingPlanVersion[] = [];
  const pageSize = 100;
  for (let start = 0; ; start += pageSize) {
    const { data, error } = await client.from('towing_plan_versions')
      .select('id,company_id,vessel_id,plan_id,version,title,plan_name,is_default,deleted_at,created_on,saved_at,payload,created_by')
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
      && Number.isSafeInteger(record.id) && record.id > 0
      && typeof record.plan_id === 'string' && Number.isSafeInteger(record.version) && record.version > 0
      && (record.is_default === undefined || typeof record.is_default === 'boolean')
      && (record.plan_name == null || typeof record.plan_name === 'string')
      && (record.deleted_at == null || (typeof record.deleted_at === 'string' && Number.isFinite(Date.parse(record.deleted_at))))
      && typeof record.title === 'string' && typeof record.saved_at === 'string' && Number.isFinite(Date.parse(record.saved_at))
      && typeof record.created_on === 'string') && new Set(records.map(row => row.id)).size === records.length) {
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

async function mutatePreview<T>(
  client: SupabaseClient, userId: string, vesselId: number,
  mutate: (versions: TowingPlanVersion[], scope: PreviewScope, now: string) => T,
) {
  const { scope } = await historySource(client, userId, vesselId);
  if (!scope) throw new Error('Le stockage partagé est disponible. Rechargez les versions du plan.');
  const write = () => {
    const versions = readPreviewVersions(scope);
    // Keep saved_at usable as a concurrency token even for rapid successive edits.
    const time = versions.reduce((next, row) => Math.max(next, Date.parse(row.saved_at) + 1), Date.now());
    const result = mutate(versions, scope, new Date(time).toISOString());
    versions.sort((a, b) => Date.parse(b.saved_at) - Date.parse(a.saved_at) || b.id - a.id);
    try {
      window.localStorage.setItem(scope.key, JSON.stringify(versions));
    } catch {
      throw new Error('Impossible d’enregistrer le plan dans ce navigateur. Vérifiez le stockage local.');
    }
    return result;
  };
  return navigator.locks ? navigator.locks.request(scope.key, write) : write();
}

function validPayload(value: unknown) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function conflict() {
  return versionError({ code: 'PT409', message: 'TOWING_PLAN_VERSION_CONFLICT' });
}

export async function storePlanVersion(
  client: SupabaseClient, userId: string, local: boolean, vesselId: number, planId: string,
  expectedVersion: number, title: string, payload: unknown,
): Promise<TowingPlanVersion> {
  if (!userId?.trim()) throw new Error('Connexion requise pour enregistrer le plan.');
  if (!local) return saveTowingPlanVersion(client, vesselId, planId, expectedVersion, title, payload);
  if (!planId || !title.trim() || title.trim().length > 250 || !validPayload(payload)) {
    throw versionError({ code: '22023', message: 'TOWING_PLAN_INVALID' });
  }
  return mutatePreview(client, userId, vesselId, (versions, scope, now) => {
    const group = versions.filter(record => record.plan_id === planId).sort((a, b) => b.version - a.version);
    const latest = group.find(record => !record.deleted_at);
    if ((group[0]?.version ?? 0) !== expectedVersion || (group.length && !latest)) throw conflict();
    const saved: TowingPlanVersion = {
      id: versions.reduce((max, row) => Math.max(max, row.id), 0) + 1,
      company_id: scope.companyId, vessel_id: vesselId, plan_id: planId,
      version: expectedVersion + 1, title: title.trim(), created_on: group[0]?.created_on ?? todayInParis(),
      plan_name: latest?.plan_name ?? latest?.title ?? title.trim(), is_default: false, deleted_at: null,
      saved_at: now, payload, created_by: userId,
    };
    versions.push(saved);
    return saved;
  });
}

export async function managePlanVersion(
  client: SupabaseClient, userId: string, local: boolean, vesselId: number, row: TowingPlanVersion,
  action: PlanAction, title?: string, payload?: unknown,
): Promise<TowingPlanVersion[]> {
  if (!userId?.trim()) throw new Error('Connexion requise pour modifier le plan.');
  if (row.vessel_id !== vesselId) throw versionError({ code: '42501', message: 'TOWING_PLAN_PERMISSION_DENIED' });
  if (row.deleted_at) throw conflict();
  const name = title?.trim() ?? '';
  const needsTitle = action === 'rename' || action === 'rename_plan' || action === 'update';
  if (!planActions.includes(action) || (needsTitle && (!name || name.length > 250)) || (action === 'update' && !validPayload(payload))) {
    throw versionError({ code: '22023', message: 'TOWING_PLAN_INVALID' });
  }
  if (!local) {
    const { error } = await client.rpc('manage_towing_plan_version', {
      p_vessel_id: vesselId, p_id: row.id, p_expected_saved_at: row.saved_at, p_action: action,
      p_title: needsTitle ? name : null, p_payload: action === 'update' ? payload : null,
    });
    if (error) throw versionError(error);
    return fetchTowingPlanVersions(client, vesselId);
  }
  return mutatePreview(client, userId, vesselId, (versions, scope, now) => {
    const target = versions.find(record => record.id === row.id);
    if (!target || row.company_id !== scope.companyId || row.created_by !== userId || row.plan_id !== target.plan_id) {
      throw versionError({ code: '42501', message: 'TOWING_PLAN_PERMISSION_DENIED' });
    }
    if (target.deleted_at || row.saved_at !== target.saved_at || row.version !== target.version) throw conflict();
    if (action === 'default') {
      for (const record of versions) if (!record.deleted_at) record.is_default = record === target;
      return versions;
    }
    const groupAction = action === 'rename_plan' || action === 'delete_plan';
    const affected = groupAction ? versions.filter(v => !v.deleted_at && v.plan_id === target.plan_id) : [target];
    if (affected.some(v => v.version > target.version)) throw conflict();
    for (const record of affected) {
      record.saved_at = now;
      if (action === 'delete' || action === 'delete_plan') {
        record.deleted_at = now;
        record.is_default = false;
      } else if (action === 'rename_plan') {
        record.plan_name = name;
      } else {
        record.plan_name ??= record.title;
        record.title = name;
        if (action === 'update') record.payload = payload;
      }
    }
    return versions;
  });
}
