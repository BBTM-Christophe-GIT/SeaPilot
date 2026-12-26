import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useReducer, useState } from 'react';
import { utcToPlanningLocalDateTime } from '../../../planning/planningDates';
import { fetchSeaOperationWaypointWeather, type SeaOperationWaypointWeather } from '../../../seaOperations/seaOperationWeatherQueries';
import { assertHomeReadRevision, homeReadContext, homeReadRevision } from '../../homeReadCache';
import type { ManagerHomeViewer } from '../../managerHomeData';
import type { HomeVessel } from '../crew/roster';
import { canLocateVessel, type FleetLocation, type FleetPoint } from '../map/useFleetPositions';

export interface VesselWeather {
  status: 'hidden' | 'loading' | 'no-position' | 'unavailable' | 'ready';
  position?: FleetPoint;
  forecast?: SeaOperationWaypointWeather;
  refresh: () => void;
}

type WeatherReading = Omit<VesselWeather, 'refresh'>;
type Position = Pick<FleetPoint, 'latitude' | 'longitude'>;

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
    return { status: available ? 'ready' : 'unavailable', forecast };
  } catch {
    return { status: 'unavailable' };
  }
}

export const canViewVesselWeather = canLocateVessel;

export function useVesselWeather(client: SupabaseClient, vessel: HomeVessel, viewer: ManagerHomeViewer, preview: boolean,
  location: FleetLocation): VesselWeather {
  const { id } = vessel;
  const enabled = canViewVesselWeather(vessel, viewer);
  const position = location.point;
  const latitude = position?.latitude, longitude = position?.longitude;
  const scope = homeReadContext('vessel-weather', viewer.roles, viewer.personId, viewer.moduleKeys,
    JSON.stringify([id, preview, latitude, longitude, location.fix?.version]));
  const [attempt, refresh] = useReducer(value => value + 1, 0);
  const [snapshot, setSnapshot] = useState<{ client: SupabaseClient; scope: string; attempt: number; reading: WeatherReading }>();

  useEffect(() => {
    if (!enabled || latitude == null || longitude == null) return;
    const controller = new AbortController();
    const started = Date.now();
    const commit = (reading: WeatherReading) => {
      if (!controller.signal.aborted) setSnapshot({ client, scope, attempt, reading });
    };
    const revision = homeReadRevision(client);
    void queuedWeather(client, id, { latitude, longitude }, preview, controller.signal).then(result => {
      assertHomeReadRevision(client, revision);
      commit(result);
    }).catch(() => commit({ status: 'unavailable' }));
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
  }, [client, id, preview, scope, enabled, attempt, latitude, longitude]);

  if (!enabled) return { status: 'hidden', refresh };
  if (!position) return { status: location.status, refresh };
  if (snapshot?.client !== client || snapshot.scope !== scope || snapshot.attempt !== attempt) return { status: 'loading', position, refresh };
  return { ...snapshot.reading, position, refresh };
}
