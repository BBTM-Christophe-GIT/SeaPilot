import { useEffect, useMemo, useState } from 'react';
import { bmsZones, portBmsZones, type VesselZone } from './bmsZones';
import type { VesselWeather } from './useVesselWeather';

interface Bulletin {
  number: string;
  issuedAt: string;
  startsAt: string | null;
  expiresAt: string;
  text: string;
}
interface Report { zone: string; checkedAt: string; bulletin: Bulletin | null }
type Reading = { zone: VesselZone; report?: Report | null };
const minute = 60_000;
const shared = new Map<string, { until: number; promise: Promise<Report> }>();

async function fetchReport(id: string) {
  const response = await fetch('/api/bms?zone=' + id, {
    credentials: 'omit', cache: 'no-cache', signal: AbortSignal.timeout(27_000),
  });
  if (!response.ok) throw new Error('BMS indisponible');
  const data: Report = await response.json();
  const bms = data.bulletin;
  const age = Date.now() - Date.parse(data.checkedAt);
  if (data.zone !== id || !(age >= -minute && age < 5 * minute) || (bms !== null && (
    !bms?.text || typeof bms.text !== 'string' || !/^\d+$/.test(bms.number) || !(Date.parse(bms.expiresAt) > Date.now())
    || !(Date.parse(bms.issuedAt) < Date.parse(bms.expiresAt))
    || (bms.startsAt !== null && !(Date.parse(bms.startsAt) < Date.parse(bms.expiresAt)))))) {
    throw new Error('BMS invalide');
  }
  return data;
}

// One public request per zone across all tiles, including simultaneous reads.
// A failed or expired reading must never be treated as an all-clear.
async function read(zone: VesselZone): Promise<Reading> {
  const now = Date.now();
  let item = shared.get(zone.id);
  if (!item || item.until <= now) {
    item = { until: now + 2 * minute, promise: fetchReport(zone.id) };
    shared.set(zone.id, item);
  }
  try {
    const report = await item.promise;
    if (report.bulletin) item.until = Math.min(item.until, Date.parse(report.bulletin.expiresAt));
    return { zone, report };
  } catch {
    item.until = Math.min(item.until, now + 30_000);
    return { zone, report: null };
  }
}

export function useBms(position: VesselWeather['position']) {
  const lat = position?.latitude, lon = position?.longitude;
  const port = position?.source === 'dpr';
  const zones = useMemo<VesselZone[]>(() => lat == null || lon == null ? []
    : port ? portBmsZones(lat, lon) : bmsZones(lat, lon), [lat, lon, port]);
  const [snapshot, setSnapshot] = useState<{ zones: VesselZone[]; readings: Reading[] }>();
  useEffect(() => {
    if (!zones.length) return;
    let active = true;
    const readings: Reading[] = zones.map(zone => ({ zone }));
    function publish(index: number, entry: Reading) {
      readings[index] = entry;
      setSnapshot({ zones, readings: readings.slice() });
    }

    // Refresh each zone independently. A stalled sector must not hide another
    // warning or keep its text on screen after the end of validity.
    const stops = zones.map((zone, index) => {
      let timer: number;
      let busy = false;
      let refreshAt = 0;
      let expiresAt = Infinity;
      function update() {
        if (!active) return;
        window.clearTimeout(timer);
        if (document.hidden) return;
        const now = Date.now();
        if (now >= expiresAt) {
          expiresAt = Infinity;
          publish(index, { zone });
          refreshAt = 0;
        }
        if (!busy && now >= refreshAt) {
          busy = true;
          void read(zone).then(item => {
            if (!active) return;
            busy = false;
            const end = item.report?.bulletin?.expiresAt;
            expiresAt = end ? Date.parse(end) : Infinity;
            refreshAt = Date.now() + (item.report ? 3 * minute : minute);
            publish(index, item);
            update();
          });
        }
        const next = busy ? expiresAt : Math.min(refreshAt, expiresAt);
        if (Number.isFinite(next)) timer = window.setTimeout(update, next - now);
      }
      update();
      document.addEventListener('visibilitychange', update);
      window.addEventListener('pageshow', update);
      return () => {
        window.clearTimeout(timer);
        document.removeEventListener('visibilitychange', update);
        window.removeEventListener('pageshow', update);
      };
    });
    return () => { active = false; stops.forEach(stop => stop()); };
  }, [zones]);
  return { zones, readings: snapshot?.zones === zones ? snapshot.readings : undefined };
}
