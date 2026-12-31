import { useEffect, useMemo, useReducer } from 'react';
import { vesselMmsi } from '../../../fleet/vesselMmsi';
import type { VesselFix } from '../../../seaOperations/seaOperationVesselPositions';
import type { FleetPositions } from './useFleetPositions';

const recent = 30 * 60_000;
const earliestReport = Date.UTC(2000, 0, 1);
const clock = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' });
const shortDate = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: '2-digit' });

// MarineTraffic sometimes redirects a MMSI lookup to the world map. Never match by vessel name.
const marineTrafficIds: Record<string, number> = {
  '228467700': 402837, '228098070': 7096179, '228505800': 190052, '227779340': 9002132,
  '227485930': 4927515, '227008930': 6684995, '227906620': 8468813,
};

export function shiptrailUrl(value: unknown) {
  const mmsi = vesselMmsi(value);
  return mmsi && 'https://shiptrail.io/vessel/' + mmsi;
}

export function marineTrafficUrl(value: string) {
  const mmsi = vesselMmsi(value);
  if (!mmsi) return;
  const shipId = marineTrafficIds[mmsi];
  return shipId ? 'https://www.marinetraffic.com/en/ais/home/shipid:' + shipId + '/zoom:14'
    : 'https://www.marinetraffic.com/fr/ais/details/ships/mmsi:' + mmsi;
}

function observation(at: string | null | undefined, latitude: number | null | undefined,
  longitude: number | null | undefined, now: number) {
  if (!at || typeof latitude !== 'number' || typeof longitude !== 'number' || !Number.isFinite(latitude) || !Number.isFinite(longitude)
    || Math.abs(latitude) > 90 || Math.abs(longitude) > 180 || (!latitude && !longitude)) return;
  const instant = Date.parse(at);
  if (!Number.isFinite(instant) || instant > now || instant < earliestReport) return;
  return { latitude, longitude, at, instant, fresh: now - instant < recent,
    label: clock.format(instant), date: shortDate.format(instant), freshUntil: instant + recent };
}

function aisSource(source: VesselFix['ais_provider'], id: string) {
  switch (source) {
    case 'shiptrail': return { provider: 'Shiptrail', url: shiptrailUrl(id) } as const;
    case 'vesselfinder': return { provider: 'VesselFinder', url: 'https://www.vesselfinder.com/vessels/details/' + id } as const;
    case 'marinetraffic': return { provider: 'MarineTraffic', url: marineTrafficUrl(id) } as const;
    case 'kpler': return { provider: 'Kpler AIS', url: undefined } as const;
  }
}

export function vesselSignal(fix: VesselFix | undefined, now: number) {
  if (!fix) return;
  const id = vesselMmsi(fix.ais_mmsi);
  const source = id && aisSource(fix.ais_provider, id);
  const gps = observation(fix.gps_observed_at, fix.gps_latitude, fix.gps_longitude, now);
  const radio = source
    ? observation(fix.ais_observed_at, fix.ais_latitude, fix.ais_longitude, now) : undefined;
  if (gps && (!radio || gps.instant > radio.instant)) {
    return { ...gps, kind: 'GPS', provider: 'GPS du bord', url: undefined, aisLabel: radio?.label } as const;
  }
  if (!radio || !source) return;
  return { ...radio, kind: 'AIS', ...source } as const;
}

export type FleetSignal = NonNullable<ReturnType<typeof vesselSignal>>;

// The timer only changes the freshness badge. Keep the last known report until a newer one arrives.
export function useFleetSignals(fleet: FleetPositions['fleet'], locate: FleetPositions['locate']) {
  const [revision, tick] = useReducer(value => value + 1, 0);
  const signals = useMemo(() => {
    const result = new Map<number, FleetSignal>();
    const now = Date.now();
    for (const ship of fleet) {
      const reading = vesselSignal(locate(ship).fix, now);
      if (reading) result.set(ship.id, reading);
    }
    return result;
  }, [fleet, locate, revision]);
  useEffect(() => {
    const expires = Math.min(...Array.from(signals.values(), item => item.fresh ? item.freshUntil : Infinity));
    if (!Number.isFinite(expires)) return;
    const resume = () => { if (!document.hidden && Date.now() >= expires) tick(); };
    const timer = window.setTimeout(tick, Math.max(0, expires - Date.now() + 1));
    document.addEventListener('visibilitychange', resume);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [signals]);
  return signals;
}
