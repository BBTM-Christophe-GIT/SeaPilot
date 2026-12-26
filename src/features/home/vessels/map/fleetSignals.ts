import { useEffect, useMemo, useReducer } from 'react';
import type { VesselFix } from '../../../seaOperations/seaOperationVesselPositions';
import type { FleetPositions } from './useFleetPositions';

const recent = 30 * 60_000;
const earliestReport = Date.UTC(2000, 0, 1);
const clock = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' });
const shortDate = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: '2-digit' });

export function vesselSignal(fix: VesselFix | undefined, now: number) {
  if (!fix) return;
  const { ais_observed_at: at, ais_mmsi: id, ais_provider: source, ais_latitude: latitude, ais_longitude: longitude } = fix;
  if (!at || !id || !/^[2-7]\d{8}$/.test(id) || (source !== 'shiptrail' && source !== 'vesselfinder')
    || typeof latitude !== 'number' || typeof longitude !== 'number' || !Number.isFinite(latitude) || !Number.isFinite(longitude)
    || Math.abs(latitude) > 90 || Math.abs(longitude) > 180 || (!latitude && !longitude)) return;
  const instant = Date.parse(at);
  if (!Number.isFinite(instant) || instant > now || instant < earliestReport) return;
  const fresh = now - instant < recent;
  const provider = source === 'shiptrail' ? 'Shiptrail' : 'VesselFinder';
  const url = source === 'shiptrail' ? 'https://shiptrail.io/vessel/' + id : 'https://www.vesselfinder.com/vessels/details/' + id;
  return { latitude, longitude, at, provider, url, fresh, label: clock.format(instant), date: shortDate.format(instant),
    freshUntil: instant + recent };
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
