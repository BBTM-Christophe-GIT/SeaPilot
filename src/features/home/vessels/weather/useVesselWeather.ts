import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useReducer, useState } from 'react';
import { fleetCatalogName } from '../../../fleet/fleetDisplay';
import { utcToPlanningLocalDateTime } from '../../../planning/planningDates';
import type { SeaPosition } from '../../../seaOperations/seaOperationNavigation';
import { fetchSeaOperationWaypointWeather, type SeaOperationWaypointWeather } from '../../../seaOperations/seaOperationWeatherQueries';
import { assertHomeReadRevision, cachedHomeRead, discardHomeRead, homeReadContext, homeReadRevision } from '../../homeReadCache';
import type { ManagerHomeViewer } from '../../managerHomeData';
import type { HomeVessel } from '../crew/roster';
import { allowed } from '../vesselActivity';
import { gouryWeatherPosition } from './gouryWeatherPosition';

interface Arrival { vessel_id: number; port_name: string; report_date: string }

export interface VesselWeatherPosition extends SeaPosition {
  source: 'dpr';
  reportDate: string;
  label: string;
}

export interface VesselWeather {
  status: 'hidden' | 'loading' | 'no-position' | 'unavailable' | 'ready';
  position?: VesselWeatherPosition | Awaited<ReturnType<typeof gouryWeatherPosition>>;
  forecast?: SeaOperationWaypointWeather;
  refresh: () => void;
}

type WeatherReading = Omit<VesselWeather, 'refresh'>;
type Position = NonNullable<WeatherReading['position']>;

function isGoury(name: string) {
  return fleetCatalogName(name) === 'GOURY';
}

// Every authorized tile awaits the same small RPC. Unmounting one tile must
// not cancel the shared request for another member of this fleet.
async function arrivalPosition(client: SupabaseClient, key: string, ids: string, id: number) {
  const request = cachedHomeRead(client, key, async () => {
    const { data, error } = await client.rpc('home_vessel_dpr_arrivals', { p_vessel_ids: ids.split(',').map(Number) });
    if (error || !Array.isArray(data)) throw new Error('Ports des DPR indisponibles');
    return data as Arrival[];
  });
  const arrivals = await request.catch(error => {
    discardHomeRead(client, key, request);
    throw error;
  });
  const arrival = arrivals.find(row => row.vessel_id === id);
  if (!arrival?.port_name?.trim()) return;
  const { dprPortPosition } = await import('./dprPorts');
  const point = dprPortPosition(arrival.port_name);
  if (!point) return;
  return { ...point, source: 'dpr' as const, label: arrival.port_name.trim(), reportDate: arrival.report_date };
}

const MINUTE = 60_000;
const REFRESH = 15 * MINUTE;

// Keep one of the gateway's four slots free for interactive GO/NO GO work.
const waiting: Array<() => void> = [];
let pending = 0;
async function queuedWeather(client: SupabaseClient, id: number, position: Position, preview: boolean, signal: AbortSignal) {
  if (pending >= 3) await new Promise<void>(resolve => waiting.push(resolve));
  else pending++;
  try {
    signal.throwIfAborted();
    return await readWeather(client, id, position, preview, signal);
  } finally {
    const next = waiting.shift();
    if (next) next();
    else pending--;
  }
}

async function readWeather(client: SupabaseClient, id: number, position: Position, preview: boolean, signal: AbortSignal): Promise<WeatherReading> {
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
  }
}

export function canViewVesselWeather(vessel: HomeVessel, viewer: ManagerHomeViewer) {
  const office = viewer.roles.some(role => ['admin', 'armement', 'direction'].includes(role));
  return allowed(viewer, 'seaOperations') && (isGoury(vessel.name) || allowed(viewer, 'dpr'))
    && (office || vessel.crew.some(member => member.personId === viewer.personId));
}

export function useVesselWeather(client: SupabaseClient, vessel: HomeVessel, viewer: ManagerHomeViewer, preview: boolean,
  fleet: readonly HomeVessel[] = [vessel]): VesselWeather {
  const { id, name } = vessel;
  const enabled = canViewVesselWeather(vessel, viewer);
  const ids = enabled && !isGoury(name) ? fleet.filter(item => !isGoury(item.name) && canViewVesselWeather(item, viewer))
    .map(item => item.id).join(',') : '';
  const arrivalKey = homeReadContext('dpr-ports', viewer.roles, viewer.personId, viewer.moduleKeys, JSON.stringify([ids, preview]));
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
    const revision = homeReadRevision(client);
    async function read() {
      const position = isGoury(name) ? await gouryWeatherPosition(client, preview, controller.signal)
        : await arrivalPosition(client, arrivalKey, ids, id);
      controller.signal.throwIfAborted();
      assertHomeReadRevision(client, revision);
      if (!position) return commit({ status: 'no-position' });
      // Publish the point before queuing the forecast so the marine warnings
      // and the weather can load independently, even on a slow connection.
      commit({ status: 'loading', position });
      const result = await queuedWeather(client, id, position, preview, controller.signal);
      assertHomeReadRevision(client, revision);
      commit(result);
    }
    void read().catch(() => commit({ status: 'unavailable' }));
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
  }, [client, id, name, preview, scope, enabled, attempt, ids, arrivalKey]);

  if (!enabled) return { status: 'hidden', refresh };
  if (snapshot?.client !== client || snapshot.scope !== scope || snapshot.attempt !== attempt) return { status: 'loading', refresh };
  return { ...snapshot.reading, refresh };
}
