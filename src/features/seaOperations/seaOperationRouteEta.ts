import type { SeaOperationPayload, SeaOperationWaypoint } from './seaOperationModel';
import type { SeaOperationFleetFuelLevel } from './seaOperationFleetFuelQuery';
import { buildSeaOperationRouteLegs, seaOperationVoyageTiming } from './seaOperationRouteLegs';
import { seaOperationEtaUtc } from './seaOperationWeatherModel';
import { updateSeaOperationWaypoint } from './seaOperationWaypointSnapshots';

const paris = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
const towageWord = /(?<![\p{L}\p{N}])remorquage(?![\p{L}\p{N}])/iu;

export function seaOperationNavigationSpeedOverride(payload: Pick<SeaOperationPayload, 'project' | 'applicability' | 'planning'>,
  profiles: SeaOperationFleetFuelLevel['navigationProfiles'], projectIsTowage?: boolean): number | null | undefined {
  const towing = projectIsTowage === true || towageWord.test(payload.project)
    || !payload.planning?.projectId && payload.applicability.towing === 'yes';
  return towing ? profiles?.towing?.speedKnots ?? null : profiles?.normal?.speedKnots;
}

export function seaOperationWaypointEtaIsAutomatic(point: Pick<SeaOperationWaypoint, 'eta' | 'etaMode'>): boolean {
  return point.etaMode === 'automatic' || point.etaMode === undefined && !point.eta.trim();
}

export function seaOperationRouteNeedsNavigationSpeed(payload: Pick<SeaOperationPayload, 'waypoints'>): boolean {
  return payload.waypoints.some((point, index) => index > 0 && seaOperationWaypointEtaIsAutomatic(point));
}

/** Old derived times must not survive a departure edit while the navigation speed is unavailable. */
export function updateSeaOperationDepartureEta(waypoints: SeaOperationWaypoint[], eta: string): SeaOperationWaypoint[] {
  const first = waypoints[0];
  if (!first || first.eta === eta && first.etaMode === 'manual') return waypoints;
  const nextAnchor = waypoints.findIndex((point, index) => index > 0 && !seaOperationWaypointEtaIsAutomatic(point));
  return waypoints.map((point, index) => {
    if (index === 0) return updateSeaOperationWaypoint(point, { eta, etaMode: 'manual' });
    return first.eta !== eta && point.eta && (nextAnchor < 0 || index < nextAnchor)
      ? updateSeaOperationWaypoint(point, { eta: '' }) : point;
  });
}

/** A local datetime must remain representable by the existing unambiguous Paris ETA contract. */
function calculatedEta(time: number): string {
  if (!Number.isFinite(time)) return '';
  const rounded = Math.round(time / 60_000) * 60_000;
  const date = new Date(rounded);
  if (!Number.isFinite(date.getTime()) || date.getUTCFullYear() < 1000 || date.getUTCFullYear() > 9999) return '';
  const parts = paris.formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(item => item.type === type)!.value;
  const value = `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`;
  try { return Date.parse(seaOperationEtaUtc(value)) === rounded ? value : ''; } catch { return ''; }
}

/** Event-time default for a new route only; never run this while restoring saved records. */
export function initialSeaOperationDepartureEta(now = new Date()): string {
  // Keep the current Paris day and the picker's five-minute increments, including midnight.
  return calculatedEta(Math.floor(now.getTime() / 300_000) * 300_000);
}

/**
 * Prefill editable automatic slots from explicit manual waypoint anchors, never from ETD.
 * Distances accumulate without per-leg rounding until the next manual anchor. A missing
 * coordinate breaks the chain. Historical/manual values, including an explicitly cleared
 * manual slot, remain untouched. Callers must not run this against signed records.
 */
export function updateSeaOperationRouteEtas(payload: SeaOperationPayload, maxSpeedKnots?: number | null,
  navigationSpeedKnots?: number | null): SeaOperationPayload {
  const route = buildSeaOperationRouteLegs(payload.waypoints, maxSpeedKnots, navigationSpeedKnots);
  const legs = new Map(route.legs.map(leg => [leg.toIndex, leg]));
  let anchor: number | null = null, distance = 0, changed = false;
  const waypoints = payload.waypoints.map((point, index) => {
    if (!seaOperationWaypointEtaIsAutomatic(point)) {
      const utc = seaOperationVoyageTiming(point.eta, 0).etdUtc;
      anchor = utc === null ? null : Date.parse(utc); distance = 0;
      return point;
    }
    let eta = '';
    const leg = legs.get(index + 1);
    if (index === 0 || anchor === null || route.cruiseSpeedKnots === null || !leg) {
      anchor = null; distance = 0;
    } else {
      distance += leg.distanceNm;
      eta = calculatedEta(anchor + distance / route.cruiseSpeedKnots * 3_600_000);
    }
    if (eta === point.eta && (eta === '' || point.etaMode === 'automatic')) return point;
    // A still-empty unmarked slot stays compatible; only populated or previously-auto slots acquire metadata.
    if (!eta && point.etaMode === undefined && !point.eta.trim()) return point;
    changed = true;
    return updateSeaOperationWaypoint(point, { eta, etaMode: 'automatic' });
  });
  return changed ? { ...payload, waypoints } : payload;
}
