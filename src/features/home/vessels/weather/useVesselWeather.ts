import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useReducer, useState } from 'react';
import { fleetCatalogName } from '../../../fleet/fleetDisplay';
import { utcToPlanningLocalDateTime } from '../../../planning/planningDates';
import type { SeaOperationPayload } from '../../../seaOperations/seaOperationModel';
import { seaWaypointPosition, type SeaPosition } from '../../../seaOperations/seaOperationNavigation';
import { seaOperationInstant, seaOperationRouteSchedule } from '../../../seaOperations/seaOperationRouteSchedule';
import { fetchSeaOperationWaypointWeather, type SeaOperationWaypointWeather } from '../../../seaOperations/seaOperationWeatherQueries';
import { assertHomeReadRevision, homeReadContext, homeReadRevision } from '../../homeReadCache';
import type { ManagerHomeViewer } from '../../managerHomeData';
import type { HomeVessel } from '../crew/roster';
import { allowed } from '../vesselActivity';
import { gouryWeatherPosition } from './gouryWeatherPosition';

export interface VesselWeatherPosition extends SeaPosition {
  /** Scheduled passage in UTC. A GO is a plan, never a live GPS fix. */
  at: string;
  label: string;
}

export interface VesselWeather {
  status: 'hidden' | 'loading' | 'no-position' | 'unavailable' | 'ready';
  position?: VesselWeatherPosition | Awaited<ReturnType<typeof gouryWeatherPosition>>;
  forecast?: SeaOperationWaypointWeather;
  refresh: () => void;
}

type WeatherReading = Omit<VesselWeather, 'refresh'>;
interface Operation { status: string; superseded_by_id?: string | null; draft: SeaOperationPayload }

/** Reuse the register's clock-only ETA rules, including overnight crossings. */
function lastWaypoint(record: Operation, vesselId: number, now: number): VesselWeatherPosition | undefined {
  const draft = record.draft;
  if (record.status !== 'signed' || record.superseded_by_id || draft?.decision !== 'GO'
    || draft.vessel?.id !== String(vesselId) || !Array.isArray(draft.waypoints)) return;
  const schedule = seaOperationRouteSchedule(draft);
  if (schedule.departure === null || schedule.departure > now || schedule.arrival === null || schedule.arrival < schedule.departure) return;
  for (let index = schedule.points.length - 1; index >= 0; index--) {
    const time = schedule.points[index];
    const instant = !time.issue ? seaOperationInstant(time.eta) : null;
    if (instant === null || instant > now || instant < schedule.departure || instant > schedule.arrival) continue;
    const point = draft.waypoints[index];
    const position = seaWaypointPosition(point);
    if (position) return { ...position, at: new Date(instant).toISOString(), label: 'WP ' + (point.number.trim() || index + 1) };
  }
}

async function operationPosition(client: SupabaseClient, id: number, name: string, preview: boolean, signal: AbortSignal) {
  const now = Date.now();
  if (preview) {
    // The isolated demo uses its own vessel IDs and implements only the RPC catalogue.
    const { data, error } = await client.rpc('sea_operations_overview');
    if (error) throw error;
    const match = data.vessels.find((row: HomeVessel) => fleetCatalogName(row.name) === fleetCatalogName(name));
    if (!match) return;
    const points = (data.records as Operation[]).flatMap(row => lastWaypoint(row, match.id, now) ?? []);
    return points.sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
  }

  // Only request routing dates for this vessel under RLS. The detail RPC also
  // exposes superseded revisions which are not excluded by the table policy.
  const routes: { id: string; end: number }[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await client.from('sea_operations')
      .select('id,departure:draft->vessel->>etd,arrival:draft->vessel->>eta')
      .eq('vessel_id', id).eq('status', 'signed').eq('draft->>decision', 'GO')
      .order('signed_at', { ascending: false }).order('id').range(offset, offset + 499).abortSignal(signal);
    if (error) throw error;
    for (const row of data ?? []) {
      const start = seaOperationInstant(row.departure), end = seaOperationInstant(row.arrival);
      if (start !== null && start <= now && end !== null && end >= start) routes.push({ id: row.id, end });
    }
    if (!data || data.length < 500) break;
  }
  // Overlapping voyages can contain a more recent waypoint than the latest
  // signature. Stop when no remaining voyage can improve the selected time.
  let latest: VesselWeatherPosition | undefined;
  for (const route of routes.sort((a, b) => b.end - a.end)) {
    if (latest && route.end <= Date.parse(latest.at)) break;
    const { data, error } = await client.rpc('sea_operation_detail', { p_id: route.id }).abortSignal(signal);
    if (error) throw error;
    const point = lastWaypoint(data, id, now);
    if (point && (!latest || point.at > latest.at)) latest = point;
  }
  return latest;
}

const MINUTE = 60_000;
const REFRESH = 15 * MINUTE;

// Keep one of the gateway's four slots free for interactive GO/NO GO work.
const waiting: Array<() => void> = [];
let pending = 0;
async function queuedWeather(client: SupabaseClient, id: number, name: string, preview: boolean, signal: AbortSignal) {
  if (pending >= 3) await new Promise<void>(resolve => waiting.push(resolve));
  else pending++;
  try {
    signal.throwIfAborted();
    return await readWeather(client, id, name, preview, signal);
  } finally {
    const next = waiting.shift();
    if (next) next();
    else pending--;
  }
}

async function readWeather(client: SupabaseClient, id: number, name: string, preview: boolean, signal: AbortSignal): Promise<WeatherReading> {
  const revision = homeReadRevision(client);
  const position = fleetCatalogName(name) === fleetCatalogName('GOURY')
    ? await gouryWeatherPosition(client, preview, signal)
    : await operationPosition(client, id, name, preview, signal);
  signal.throwIfAborted();
  assertHomeReadRevision(client, revision);
  if (!position) return { status: 'no-position' };
  try {
    // The gateway rejects past ETAs. Use the next five-minute slot with room
    // for transport, never the old forecast stored with the signed passage.
    const now = Date.now();
    const slot = Math.ceil((now + MINUTE) / (5 * MINUTE)) * 5 * MINUTE;
    const forecast = await fetchSeaOperationWaypointWeather(client, {
      projectId: '', transit: { date: utcToPlanningLocalDateTime(new Date(now).toISOString()).slice(0, 10), vesselId: String(id) },
      pointId: 'vessel-' + id, latitude: position.latitude, longitude: position.longitude,
      eta: utcToPlanningLocalDateTime(new Date(slot).toISOString()),
    }, { preview, signal, sky: true });
    const available = !!forecast.sky || forecast.wind?.speedKnots != null || forecast.wind?.directionDegrees != null
      || forecast.seaState?.heightMeters != null || forecast.waves?.heightMeters != null;
    return { status: available ? 'ready' : 'unavailable', position, forecast };
  } catch {
    return { status: 'unavailable', position };
  } finally {
    assertHomeReadRevision(client, revision);
  }
}

export function canViewVesselWeather(vessel: HomeVessel, viewer: ManagerHomeViewer) {
  const office = viewer.roles.some(role => ['admin', 'armement', 'direction'].includes(role));
  return allowed(viewer, 'seaOperations') && (office || vessel.crew.some(member => member.personId === viewer.personId));
}

export function useVesselWeather(client: SupabaseClient, vessel: HomeVessel, viewer: ManagerHomeViewer, preview: boolean): VesselWeather {
  const { id, name } = vessel;
  const enabled = canViewVesselWeather(vessel, viewer);
  const scope = homeReadContext('vessel-weather', viewer.roles, viewer.personId, viewer.moduleKeys, JSON.stringify([id, name, preview]));
  const [attempt, refresh] = useReducer(value => value + 1, 0);
  const [snapshot, setSnapshot] = useState<{ client: SupabaseClient; scope: string; attempt: number; reading: WeatherReading }>();

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const started = Date.now();
    const commit = (reading: WeatherReading) => {
      if (!controller.signal.aborted) setSnapshot({ client, scope, attempt, reading });
    };
    void queuedWeather(client, id, name, preview, controller.signal).then(commit, () => commit({ status: 'unavailable' }));
    const resume = () => {
      if (!document.hidden && Date.now() - started >= REFRESH) refresh();
    };
    const timer = window.setTimeout(resume, REFRESH);
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('pageshow', resume);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('pageshow', resume);
    };
  }, [client, id, name, preview, scope, enabled, attempt]);

  if (!enabled) return { status: 'hidden', refresh };
  if (snapshot?.client !== client || snapshot.scope !== scope || snapshot.attempt !== attempt) return { status: 'loading', refresh };
  return { ...snapshot.reading, refresh };
}
