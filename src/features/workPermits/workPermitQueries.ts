import type { SupabaseClient } from '@supabase/supabase-js';
import type { FleetAssetKind } from '../fleet/fleetDisplay';

export interface PermitLocation {
  id: number;
  name: string;
  asset_kind: FleetAssetKind;
  active: boolean;
  acronym?: string | null;
  length_overall?: string | null;
  can_sign: boolean;
}

export type PermitAnswers = Record<string, string>;
export type PlanPoint = { x: number; y: number };
export type ExclusionZone = { planKey: string; points: PlanPoint[] };
export type PermitAction = 'sign' | 'pause' | 'resume' | 'close';

export interface EventLocation {
  title: string;
  plan_key: string | null;
  zone: string;
  point_x: number | null;
  point_y: number | null;
  point_height?: number | null;
}

export interface PermitValues extends EventLocation {
  permit_type: string;
  starts_at: string;
  exclusion_zones: ExclusionZone[];
  checklist_answers: PermitAnswers;
  closing_answers: PermitAnswers;
}

export interface WorkPermit extends PermitValues {
  id: string;
  vessel_id: number;
  status: 'draft' | 'open' | 'paused' | 'closed';
  ends_at: string | null;
  paused_at: string | null;
  paused_seconds: number;
  pause_history: unknown[];
  captain_signed_at: string | null;
  captain_signer_name: string | null;
  closed_at: string | null;
  updated_at: string;
}

const columns = 'id,vessel_id,status,title,permit_type,plan_key,zone,point_x,point_y,point_height,starts_at,ends_at,paused_at,paused_seconds,pause_history,exclusion_zones,checklist_answers,closing_answers,captain_signed_at,captain_signer_name,closed_at,updated_at';

export type EventKind = 'accident' | 'near_miss' | 'hazard';
export interface QhseEventValues extends EventLocation {
  kind: EventKind;
  description: string;
  occurred_at: string;
}

export interface QhseEvent extends QhseEventValues {
  id: string;
  vessel_id: number;
  treatment_status: 'untreated' | 'ongoing' | 'closed';
}

const eventColumns = 'id,vessel_id,title,kind,description,occurred_at,zone,plan_key,point_x,point_y,point_height,treatment_status';

export async function loadEvents(client: SupabaseClient, openOnVessels?: readonly number[]) {
  const events: QhseEvent[] = [];
  if (openOnVessels?.length === 0) return events;
  for (let offset = 0; ; offset += 500) {
    const query = client.from('qhse_events').select(eventColumns);
    if (openOnVessels) query.in('vessel_id', openOnVessels).neq('treatment_status', 'closed');
    const { data, error } = await query.order('occurred_at', { ascending: false }).order('id').range(offset, offset + 499);
    if (error) throw new Error(error.message);
    events.push(...(data ?? []) as QhseEvent[]);
    if (!data || data.length < 500) return events;
  }
}

export async function saveEvent(client: SupabaseClient, vesselId: number, values: QhseEventValues) {
  const { data, error } = await client.from('qhse_events').insert({ ...values, vessel_id: vesselId })
    .select(eventColumns).maybeSingle();
  if (error || !data) throw new Error(error?.message ?? 'Enregistrement impossible.');
  return data as QhseEvent;
}

export async function loadPermitLocations(client: SupabaseClient): Promise<PermitLocation[]> {
  const { data, error } = await client.rpc('list_work_permit_locations_with_lengths');
  if (error) throw new Error(error.message);
  const locations = (data ?? []) as PermitLocation[];
  // Only enrich the assigned IDs. The demo catalogue already supplies the fleet status.
  const ids = locations.filter(site => site.active == null).map(site => site.id);
  if (!ids.length) return locations;
  const fleet = await client.from('vessels').select('id,active,acronym').in('id', ids);
  if (fleet.error) throw new Error(fleet.error.message);
  const byId = new Map((fleet.data ?? []).map(row => [row.id, row]));
  return locations.map(site => {
    const vessel = byId.get(site.id);
    return { ...site, active: vessel?.active ?? site.active ?? false, acronym: vessel?.acronym ?? site.acronym };
  });
}

export async function loadWorkPermits(client: SupabaseClient) {
  const [locations, permits, events] = await Promise.all([
    loadPermitLocations(client),
    client.from('qhse_work_permits').select(columns).order('starts_at').order('id').range(0, 499),
    loadEvents(client),
  ]);
  if (permits.error) throw new Error(permits.error.message);
  const list = (permits.data ?? []) as WorkPermit[];
  // PostgREST limits each response. Page through the complete visible register.
  for (let offset = 500; list.length === offset; offset += 500) {
    const page = await client.from('qhse_work_permits').select(columns).order('starts_at').order('id').range(offset, offset + 499);
    if (page.error) throw new Error(page.error.message);
    list.push(...(page.data ?? []) as WorkPermit[]);
  }
  return { locations, permits: list, events };
}

export async function saveWorkPermit(client: SupabaseClient, locationId: number, values: Partial<PermitValues>, current?: WorkPermit) {
  const table = client.from('qhse_work_permits');
  const mutation = current
    ? table.update(values).eq('id', current.id).eq('updated_at', current.updated_at)
    : table.insert({ ...values, vessel_id: locationId });
  const { data, error } = await mutation.select(columns).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error('Le permis a été modifié ou votre accès a changé. Actualisez le registre avant de réessayer.');
  return data as WorkPermit;
}

export async function transitionWorkPermit(client: SupabaseClient, permit: WorkPermit, action: PermitAction) {
  const { error } = await client.rpc(`${action}_work_permit`, {
    p_permit_id: permit.id,
    p_expected_updated_at: permit.updated_at,
  });
  if (error) throw new Error(error.message);
}

export async function deleteWorkPermit(client: SupabaseClient, permit: WorkPermit) {
  const { error } = await client.rpc('delete_work_permit', {
    p_permit_id: permit.id,
    p_expected_updated_at: permit.updated_at,
  });
  if (error) throw new Error(error.message);
}
