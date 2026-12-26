import type { SupabaseClient } from '@supabase/supabase-js';
import { useCallback, useEffect, useMemo, useReducer, useState } from 'react';
import { fleetCatalogName } from '../../../fleet/fleetDisplay';
import { utcToPlanningLocalDateTime } from '../../../planning/planningDates';
import type { SeaPosition } from '../../../seaOperations/seaOperationNavigation';
import { fetchVesselFixes, PositionConflict, saveVesselFix, type VesselFix } from '../../../seaOperations/seaOperationVesselPositions';
import { assertHomeReadRevision, cachedHomeRead, discardHomeRead, homeReadContext, homeReadRevision } from '../../homeReadCache';
import type { ManagerHomeViewer } from '../../managerHomeData';
import type { HomeVessel } from '../crew/roster';
import { allowed } from '../vesselActivity';
import { gouryWeatherPosition } from '../weather/gouryWeatherPosition';

type Arrival = { vessel_id: number; port_name: string; report_date: string };
type Reference = Awaited<ReturnType<typeof gouryWeatherPosition>>
  | (SeaPosition & { source: 'dpr'; reportDate: string; label: string });
export type FleetPoint = Reference | (SeaPosition & { source: 'manual'; label: string });
export interface FleetLocation {
  point?: FleetPoint;
  fix?: VesselFix;
  status: 'loading' | 'hidden' | 'no-position' | 'ready' | 'unavailable';
}
interface Snapshot {
  scope: string;
  client: SupabaseClient;
  fixes: Map<number, VesselFix>;
  references: Map<number, Reference | undefined>;
  errors: string[];
}

const time = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' });
export function currentPoint(fix?: VesselFix, reference?: Reference): FleetPoint | undefined {
  if (!fix?.changed_at || fix.latitude == null || fix.longitude == null) return reference;
  // DPR references have day precision. A fix takes priority on the same Paris calendar day.
  if (reference?.source === 'dpr' && reference.reportDate > utcToPlanningLocalDateTime(fix.changed_at).slice(0, 10)) return reference;
  return { latitude: fix.latitude, longitude: fix.longitude, source: 'manual', label: 'Relevé du ' + time.format(new Date(fix.changed_at)) };
}

async function ports(client: SupabaseClient, key: string, ids: number[]) {
  const request = cachedHomeRead(client, key, async () => {
    const { data, error } = await client.rpc('home_vessel_dpr_arrivals', { p_vessel_ids: ids });
    if (error || !Array.isArray(data)) throw new Error('Ports des DPR indisponibles');
    return data as Arrival[];
  });
  const arrivals = await request.catch(error => {
    discardHomeRead(client, key, request);
    throw error;
  });
  const result = new Map<number, Reference>();
  if (!arrivals.length) return result;
  const { dprPortPosition } = await import('../weather/dprPorts');
  for (const arrival of arrivals) {
    if (!ids.includes(arrival.vessel_id) || !arrival.port_name?.trim()) continue;
    const point = dprPortPosition(arrival.port_name);
    if (point) result.set(arrival.vessel_id, { ...point, source: 'dpr', label: arrival.port_name.trim(), reportDate: arrival.report_date });
  }
  return result;
}

export function canLocateVessel(vessel: HomeVessel, viewer: ManagerHomeViewer) {
  return allowed(viewer, 'seaOperations') && (viewer.roles.some(role => ['admin', 'armement', 'direction'].includes(role))
    || vessel.crew.some(member => member.personId === viewer.personId));
}

const interval = 2 * 60_000;

export function useFleetPositions(client: SupabaseClient, fleet: readonly HomeVessel[] | undefined,
  viewer: ManagerHomeViewer, preview: boolean, day: string) {
  const visible = useMemo(() => fleet?.filter(v => canLocateVessel(v, viewer)) ?? [], [fleet, viewer]);
  const goury = visible.find(v => fleetCatalogName(v.name) === 'GOURY')?.id;
  const dpr = allowed(viewer, 'dpr');
  const ids = visible.map(v => v.id).join(',');
  const scope = homeReadContext('fleet-positions', viewer.roles, viewer.personId, viewer.moduleKeys, JSON.stringify([ids, goury, preview, day]));
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [attempt, refresh] = useReducer(value => value + 1, 0);
  const state = snapshot?.scope === scope && snapshot.client === client ? snapshot : undefined;

  useEffect(() => {
    if (!ids) return;
    const controller = new AbortController();
    const revision = homeReadRevision(client);
    const vesselIds = ids.split(',').map(Number);
    const others = vesselIds.filter(id => id !== goury);
    const errors: string[] = [];
    const fixesRequest = fetchVesselFixes(client, vesselIds).catch(() => { errors.push('relevés'); return []; });
    // The port lookup and project plan are independent. Publish each group as soon as its fixes arrive.
    async function publish(group: number[], source: Promise<Map<number, Reference>>, label: string) {
      const [rows, points] = await Promise.all([fixesRequest, source.catch(() => {
        errors.push(label); return new Map<number, Reference>();
      })]);
      if (controller.signal.aborted || revision !== homeReadRevision(client)) return;
      const issues = errors.slice();
      setSnapshot(previous => {
        const last = previous?.client === client && previous.scope === scope ? previous : undefined;
        const references = new Map(last?.references);
        const fixes = new Map(last?.fixes);
        for (const id of group) {
          // A failed refresh must not bring an older fix back in place of a newer DPR.
          references.set(id, issues.includes(label) ? last?.references.get(id) : points.get(id));
          const old = last?.fixes.get(id);
          const row = rows.find(row => row.vessel_id === id);
          if (row) fixes.set(id, old && old.version > row.version ? old : row);
          else if (old && issues.includes('relevés')) fixes.set(id, { ...old, can_edit: false });
          else fixes.delete(id);
        }
        return { scope, client, fixes, references, errors: issues };
      });
    }
    if (others.length) void publish(others, dpr ? ports(client, scope + '-ports', others) : Promise.resolve(new Map()), 'ports DPR');
    if (goury) void publish([goury], gouryWeatherPosition(client, preview, controller.signal)
      .then(project => new Map([[goury, project]])), 'P144');
    const start = Date.now();
    const resume = () => { if (!document.hidden && Date.now() - start >= interval) refresh(); };
    const timer = window.setTimeout(resume, interval);
    document.addEventListener('visibilitychange', resume);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [client, ids, scope, attempt, preview, goury, dpr]);

  const locate = useCallback((vessel: HomeVessel): FleetLocation => {
    if (!canLocateVessel(vessel, viewer)) return { status: 'hidden' };
    if (!state?.references.has(vessel.id)) return { status: !dpr && vessel.id !== goury ? 'hidden' : 'loading' };
    const fix = state.fixes.get(vessel.id);
    if (!fix && state.errors.includes('relevés')) return { status: 'unavailable' };
    const point = currentPoint(fix, state.references.get(vessel.id));
    if (!point && !dpr && vessel.id !== goury && !fix) return { status: 'hidden' };
    return { point, fix, status: point ? 'ready' : state.errors.length ? 'unavailable' : 'no-position' };
  }, [dpr, goury, state, viewer]);

  async function save(fix: VesselFix, point: SeaPosition | null) {
    if (!fix.can_edit || !state?.fixes.get(fix.vessel_id)?.can_edit) throw new Error('Modification indisponible.');
    const revision = homeReadRevision(client);
    try {
      const updated = await saveVesselFix(client, fix, point);
      assertHomeReadRevision(client, revision);
      setSnapshot(previous => {
        if (previous?.client !== client || previous.scope !== scope || (previous.fixes.get(updated.vessel_id)?.version ?? 0) > updated.version) return previous;
        // A manual save returns only the report. Keep the independent AIS observation.
        const merged = { ...previous.fixes.get(updated.vessel_id), ...updated };
        return { ...previous, fixes: new Map(previous.fixes).set(updated.vessel_id, merged) };
      });
    } catch (error) {
      if (error instanceof PositionConflict) refresh();
      throw error;
    }
  }

  return { fleet: visible, locate, save, refresh, pending: state?.references.size !== visible.length, errors: state?.errors ?? [] };
}

export type FleetPositions = ReturnType<typeof useFleetPositions>;
