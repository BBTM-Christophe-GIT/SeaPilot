import type { SupabaseClient } from '@supabase/supabase-js';
import { fleetCatalogName } from '../../fleet/fleetDisplay';
import { BBTM_FLEET_PHOTOS } from '../../fleet/fleetPhotoCatalog';
import { canAccessModule, type ModuleKey } from '../../permissions/moduleAccess';
import type { EventLocation, WorkPermit } from '../../workPermits/workPermitQueries';
import type { ManagerHomeItem, ManagerHomeViewer } from '../managerHomeData';
import type { MaintenanceNotice } from '../homeMaintenance';
import { performanceToday, type ProcessPerformance } from '../processPerformance';
import { crewAccess, type CrewAction } from './crew/crewAccess';
import type { HomeVessel } from './crew/roster';
import type { VesselTankStatus } from './fuel/vesselTanks';
import { incidentLabels, treatmentLabels, type Incident } from './incidents/incidentQueries';
import type { VesselAuditAlert } from './vesselAuditAlerts';

export const layers = {
  crew: 'Équipage', permits: 'Permis de travail', accident: 'Accidents', near_miss: 'Presque accidents',
  hazard: 'Situations dangereuses', lsa: 'Sécurité LSA', certificates: 'Certificats', winch: 'Treuils et remorques',
  machinery: 'Équipements', tanks: 'Soutes', chemicals: 'Produits chimiques', pharmacy: 'Pharmacie',
  emergencyExercises: 'Exercices', medicalLogbook: 'Registre médical', procedures: 'Procédures QHSE',
  purchaseRequests: 'Achats', internalAudits: 'Audits ISM', ecmid: 'Audits eCMID', ovid: 'Audits OVID', marad: 'Maintenance',
};
export type Layer = keyof typeof layers;
export const registers = ['pharmacy', 'emergencyExercises', 'medicalLogbook', 'procedures', 'chemicals', 'certificates', 'lsa'] as const;
export type Register = typeof registers[number];
export type OpenPermit = Pick<WorkPermit, 'id' | 'vessel_id' | 'status' | 'title' | 'zone' | 'plan_key' | 'point_x' | 'point_y' | 'point_height' | 'starts_at' | 'exclusion_zones'>;
export interface Activity {
  id: string;
  layer: Layer;
  title: string;
  detail: string;
  tone: 'danger' | 'warning' | 'info';
  to: string;
  crewAction?: CrewAction;
  personId?: number;
  itemId?: number;
  location?: EventLocation;
  incident?: Incident;
  tank?: { vessel: string; row: VesselTankStatus };
}
export function tankActivities(vessel: HomeVessel, tanks?: VesselTankStatus[]): Activity[] {
  return (tanks ?? []).filter(tank => tank.vesselId === vessel.id).map((row): Activity => ({
    layer: 'tanks', id: 'tank-' + vessel.id + '-' + row.key, tank: { vessel: vessel.name, row }, title: row.name,
    tone: row.alert === 'none' ? 'info' : row.alert, to: '/seapilot-beta',
    detail: [row.sectionName, row.liters == null ? 'Non renseigné' : row.liters.toLocaleString('fr-FR') + ' L',
      row.alert === 'danger' ? 'Alerte rouge' : row.alert === 'warning' ? 'Alerte orange' : '', row.comment].filter(Boolean).join(' · '),
  }));
}

export function withTankAlerts(items: Activity[], tanks: Activity[], showAll: boolean) {
  const rank = { danger: 0, warning: 1, info: 2 };
  const visible = showAll ? tanks : tanks.filter(item => item.tone !== 'info');
  return visible.length ? [...visible, ...items].sort((a, b) => rank[a.tone] - rank[b.tone]) : items;
}
export function visibleActivities(items: Activity[], selected: Layer[]) {
  if (!selected.length) return items.filter(item => item.crewAction !== 'workingTime');
  return items.filter(item => selected.includes(item.layer) || (item.layer === 'emergencyExercises' && selected.includes('crew')));
}

// Use the authorized rows before applying the module selection. A shared
// obligation (e.g. one sailor on two rosters) counts once across the fleet.
export function moduleAlertCounts(byVessel: Activity[][], showWorkingTime: boolean) {
  const counts = new Map<Layer, { danger: number; warning: number }>();
  const seen = new Map<string, 'danger' | 'warning'>();
  for (const rows of byVessel) {
    for (const { id, layer, tone, crewAction } of rows) {
      if (tone === 'info' || (crewAction === 'workingTime' && !showWorkingTime)) continue;
      const key = layer + ':' + id;
      const previous = seen.get(key);
      if (previous === tone || previous === 'danger') continue;
      const total = counts.get(layer) ?? { danger: 0, warning: 0 };
      if (previous) total[previous]--;
      total[tone]++;
      counts.set(layer, total);
      seen.set(key, tone);
    }
  }
  return counts;
}

export function illustration(name: string) {
  const vessel = BBTM_FLEET_PHOTOS.find(item => fleetCatalogName(item.name) === fleetCatalogName(name));
  return vessel && '/vessels/models/' + vessel.slug + '.webp';
}
export function hasCabinet(name: string) {
  return !/^(?:HOLENN\b|(?:BBTM )?TENDER\b)/.test(fleetCatalogName(name));
}
export function registerLink(to: string, vessel: HomeVessel) {
  if (!vessel.demoRegisterIds) return to;
  const url = new URL(to, 'https://seapilot.local');
  const nativeId = vessel.demoRegisterIds[url.pathname.split('/')[2]];
  if (!nativeId || Number(url.searchParams.get('vessel')) !== vessel.id) return to;
  url.searchParams.set('vessel', String(nativeId));
  return url.pathname + url.search + url.hash;
}
export function allowed(viewer: ManagerHomeViewer, key: ModuleKey) {
  return viewer.moduleKeys?.includes(key) ?? canAccessModule(viewer.roles, key);
}
export function visibleLayers(viewer: ManagerHomeViewer) {
  const permissions: Partial<Record<Layer, ModuleKey>> = {
    accident: 'workPermits', near_miss: 'workPermits', hazard: 'workPermits', permits: 'workPermits',
    winch: 'lifting', machinery: 'fleet', tanks: 'home',
  };
  return (Object.keys(layers) as Layer[]).filter(layer => layer === 'crew'
    || allowed(viewer, permissions[layer] ?? layer as ModuleKey));
}

export async function fetchOpenPermits(client: SupabaseClient, ids: number[]) {
  const permits: OpenPermit[] = [];
  if (!ids.length) return permits;
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await client.from('qhse_work_permits')
      .select('id,vessel_id,status,title,zone,plan_key,point_x,point_y,point_height,starts_at,exclusion_zones')
      .in('vessel_id', ids).in('status', ['open', 'paused']).order('starts_at').order('id').range(offset, offset + 499);
    if (error || !data) throw new Error('Permis de travail indisponibles.');
    permits.push(...data as OpenPermit[]);
    if (data.length < 500) return permits;
  }
}

function layerForModule(module: string): Layer | undefined {
  switch (module) {
    case 'workingTime': case 'humanResources': return 'crew';
    case 'lifting': return 'winch';
    default: return Object.hasOwn(layers, module) ? module as Layer : undefined;
  }
}

function subject(to: string) {
  const url = new URL(to, 'https://seapilot.local');
  const module = url.pathname.split('/')[2];
  return { module, layer: layerForModule(module), params: url.searchParams };
}

function itemKey(layer: Layer, params: URLSearchParams, id: string) {
  const item = Number(params.get('item'));
  if (layer === 'pharmacy' && !item && params.has('vessel')) return 'pharmacy-control-' + params.get('vessel');
  if (item && ['pharmacy', 'lsa', 'winch'].includes(layer)) return layer + '-' + item;
  if (layer === 'certificates' && params.has('certificate')) return 'fleet-' + params.get('certificate');
  return id;
}

export interface ActivitySources {
  items: ManagerHomeItem[];
  processes: ProcessPerformance[];
  permits: OpenPermit[];
  incidents: Incident[];
  maintenance: MaintenanceNotice[];
  auditAlerts?: VesselAuditAlert[];
}

export function activities(vessel: HomeVessel, viewer: ManagerHomeViewer, sources: ActivitySources, exerciseYear = performanceToday().slice(0, 4)) {
  const { id, name, crew } = vessel;
  const list = new Map<string, Activity>();
  const layers = visibleLayers(viewer);
  const match = (other: string) => fleetCatalogName(other) === fleetCatalogName(name);
  for (const item of sources.items) {
    if (item.tone === 'success' && !item.urgent) continue;
    if (!item.vessels.some(ref => ref.key === 'vessel:' + id || (ref.key.startsWith('name:') && match(ref.name)))) continue;
    const { module, layer, params } = subject(item.to);
    if (!layer || !layers.includes(layer) || !allowed(viewer, module as ModuleKey)) continue;
    const crewAction = module === 'workingTime' || module === 'humanResources' ? module : undefined;
    if (crewAction) {
      const member = crew.find(person => person.personId === item.personId);
      if (!member || !crewAccess(member, viewer)[crewAction]) continue;
    }
    const key = itemKey(layer, params, item.id);
    list.set(key, { id: key, layer, personId: item.personId, itemId: Number(params.get('item')) || undefined,
      crewAction,
      title: item.title, detail: item.deadline, tone: item.urgent || item.tone === 'danger' ? 'danger' : 'warning', to: item.to });
  }
  // These register tasks come from the radar's shared, authorized snapshot. A
  // company score never grants access to the private tasks behind the score.
  for (const process of sources.processes) {
    for (const task of process.tasks) {
      const { layer, params } = subject(task.to);
      if (!layer || !layers.includes(layer) || layer === 'crew') continue;
      const due = task.dueOn ? task.dueOn.slice(0, 10).split('-').reverse().join('/') : '';
      const state = { overdue: 'En retard', unplanned: 'À planifier', planned: 'Planifié', in_progress: 'En cours' }[task.state];
      if (layer === 'emergencyExercises') {
        // The authorized obligation follows the person. The vessels recorded in the
        // register describe past service, not the current crew or the marker position.
        if (task.dueOn.slice(0, 4) !== exerciseYear) continue;
        const member = crew.find(person => person.personId === Number(params.get('person')));
        if (!member || (viewer.personId !== member.personId &&
          !viewer.roles.some(role => ['admin', 'armement', 'direction', 'capitaine'].includes(role)))) continue;
        params.delete('vessel');
        const key = exerciseYear + '-' + task.id;
        list.set(key, { id: key, layer, personId: member.personId, title: task.title,
          detail: [member.name, state, due].filter(Boolean).join(' · '), tone: task.state === 'overdue' ? 'danger' : 'warning',
          to: '/modules/emergencyExercises?' + params });
        continue;
      }
      const associated = params.has('vessel') ? Number(params.get('vessel')) === id
        : task.vesselIds?.includes(id) || (layer === 'internalAudits' && match(task.location));
      if (!associated) continue;
      const key = itemKey(layer, params, task.id);
      const existing = list.get(key);
      if (existing) {
        if (layer === 'pharmacy' && task.context) existing.detail += ' · ' + task.context;
        if (task.state === 'overdue') existing.tone = 'danger';
        continue;
      }
      list.set(key, { id: key, layer, title: task.title, detail: [task.context, state, due].filter(Boolean).join(' · '),
        itemId: Number(params.get('item')) || undefined, tone: task.state === 'overdue' ? 'danger' : 'warning', to: task.to });
    }
  }
  for (const alert of sources.auditAlerts ?? []) {
    if (alert.vesselId === id && layers.includes(alert.layer)) list.set(alert.id, alert);
  }
  if (layers.includes('marad')) sources.maintenance.forEach(notice => {
    if (notice.vesselId !== id) return;
    const key = 'marad-' + id + '-' + notice.title;
    list.set(key, { ...notice, id: key, layer: 'marad', tone: notice.danger ? 'danger' : 'warning' });
  });
  if (layers.includes('permits')) {
    for (const permit of sources.permits) {
      if (permit.vessel_id !== id || !['open', 'paused'].includes(permit.status)) continue;
      list.set(permit.id, { id: permit.id, layer: 'permits', title: permit.title, tone: 'info', location: permit,
        detail: [permit.status === 'open' ? 'Permis ouvert' : 'Permis en pause', permit.zone].filter(Boolean).join(' · '),
        to: '/modules/workPermits?vessel=' + id + '&permit=' + permit.id });
    }
    for (const incident of sources.incidents) {
      if (incident.vessel_id !== id || incident.treatment_status === 'closed') continue;
      list.set(incident.id, { id: incident.id, layer: incident.kind, title: incident.title, location: incident, incident,
        detail: [incidentLabels[incident.kind], treatmentLabels[incident.treatment_status], incident.zone].filter(Boolean).join(' · '),
        tone: incident.kind === 'accident' ? 'danger' : 'warning', to: '/modules/workPermits?vessel=' + id + '&incident=' + incident.id });
    }
  }
  const rank = { danger: 0, warning: 1, info: 2 };
  const result = [...list.values()].sort((a, b) => rank[a.tone] - rank[b.tone]);
  if (vessel.demoRegisterIds) for (const item of result) item.to = registerLink(item.to, vessel);
  return result;
}
