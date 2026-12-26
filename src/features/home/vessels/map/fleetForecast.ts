import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useReducer, useState } from 'react';
import { utcToPlanningLocalDateTime } from '../../../planning/planningDates';
import { isSeaPilotLocalPreview, isSeaPilotPreviewDeployment } from '../../../preview/previewMode';
import { seaOperationEtaUtc } from '../../../seaOperations/seaOperationWeatherModel';
import { assertHomeReadRevision, cachedHomeRead, discardHomeRead, homeReadRevision } from '../../homeReadCache';

export interface ForecastPoint { date: string; latitude: number; longitude: number }
export interface FleetForecastDay {
  date: string;
  time: string;
  symbol: string | null;
  windKnots: number | null;
  hsMeters: number | null;
  direction: number | null;
  temperature: number | null;
}
interface Forecast {
  status: 'empty' | 'loading' | 'ready' | 'unavailable';
  byDate: Map<string, FleetForecastDay>;
}

const refreshAfter = 15 * 60_000;
const absent = new Map<string, FleetForecastDay>();

function valid(value: unknown, min: number, max: number) {
  return value === null || typeof value === 'number' && value >= min && value <= max;
}

async function load(client: SupabaseClient, vesselId: number, days: ForecastPoint[], preview: boolean) {
  if (preview && !isSeaPilotPreviewDeployment()) throw new Error('Préversion indisponible.');
  // The explicitly local demo runs without any server functions. These isolated
  // examples are never used by Vercel previews or authenticated clients.
  if (preview && isSeaPilotLocalPreview(window.location.hostname, window.location.search)) {
    const symbols = ['partlycloudy_day', 'cloudy', 'rain', 'fair_day', 'clearsky_day', 'lightrain', 'fog'];
    return new Map(days.map(({ date }, i) => [date, { date, time: seaOperationEtaUtc(date + 'T12:00'),
      symbol: symbols[i], temperature: 10 + i, windKnots: 9 + i, direction: 200 + i * 10, hsMeters: 1 + i * .2 }]));
  }
  const session = preview ? null : await client.auth.getSession();
  const actor = session?.data.session?.user.id;
  const jwt = session?.data.session?.access_token;
  if (!preview && (!actor || !jwt || session?.error)) throw new Error('Session indisponible.');
  const transit = { vesselId: String(vesselId), date: utcToPlanningLocalDateTime(new Date().toISOString()).slice(0, 10) };
  const key = JSON.stringify(['fleet-week', actor, preview, transit, days]);
  const request = cachedHomeRead(client, key, async () => {
    const response = await fetch('/api/sea-operation-weather?week=1' + (preview ? '&preview=1' : ''), {
      method: 'POST', credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(20_000),
      headers: { ...(jwt && { Authorization: 'Bearer ' + jwt }), 'Content-Type': 'application/json' },
      body: JSON.stringify({ transit, days }),
    });
    if (!response.ok) throw new Error('Prévisions indisponibles.');
    const { results } = await response.json();
    if (!Array.isArray(results) || results.length > days.length) throw new Error('Prévisions invalides.');
    const byDate = new Map<string, FleetForecastDay>();
    for (const row of results) {
      if (!row || !days.some(day => day.date === row.date) || typeof row.time !== 'string'
        || !/^\d{4}-\d\d-\d\dT\d\d:00:00Z$/.test(row.time) || !Number.isFinite(Date.parse(row.time))
        || utcToPlanningLocalDateTime(row.time).slice(0, 10) !== row.date
        || !(row.symbol === null || typeof row.symbol === 'string' && /^[a-z_]{1,60}$/.test(row.symbol))
        || !valid(row.temperature, -100, 70) || !valid(row.windKnots, 0, 300) || !valid(row.direction, 0, 360)
        || (row.symbol === null && row.temperature === null && row.windKnots === null)) continue;
      byDate.set(row.date, { ...row, hsMeters: valid(row.hsMeters, 0, 100) ? row.hsMeters : null });
    }
    if (!byDate.size) throw new Error('Aucune prévision disponible.');
    return byDate;
  });
  const result = await request.catch(error => {
    discardHomeRead(client, key, request);
    throw error;
  });
  if (!preview) {
    const current = await client.auth.getSession();
    if (current.error || current.data.session?.user.id !== actor) throw new Error('Session modifiée.');
  }
  return result;
}

/** One request per selected vessel. Never keep another vessel's result on screen. */
export function useFleetForecast(client: SupabaseClient, vesselId: number, days: readonly ForecastPoint[], preview: boolean): Forecast {
  const points = JSON.stringify(days.map(({ date, latitude, longitude }) => ({ date, latitude, longitude })));
  const enabled = days.length > 0;
  const [attempt, refresh] = useReducer(value => value + 1, 0);
  const [state, setState] = useState<{ client: SupabaseClient; vesselId: number; points: string; preview: boolean; data: Forecast }>();
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const revision = homeReadRevision(client);
    const started = Date.now();
    const publish = (data: Forecast) => { if (active) setState({ client, vesselId, points, preview, data }); };
    void load(client, vesselId, JSON.parse(points), preview).then(byDate => {
      assertHomeReadRevision(client, revision);
      publish({ status: 'ready', byDate });
    }).catch(() => publish({ status: 'unavailable', byDate: absent }));
    const resume = () => { if (!document.hidden && Date.now() >= started + refreshAfter) refresh(); };
    const timer = window.setTimeout(resume, refreshAfter);
    document.addEventListener('visibilitychange', resume);
    return () => {
      active = false;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [client, vesselId, points, enabled, preview, attempt]);
  if (!enabled) return { status: 'empty', byDate: absent };
  return state?.client === client && state.vesselId === vesselId && state.preview === preview && state.points === points
    ? state.data : { status: 'loading', byDate: absent };
}
