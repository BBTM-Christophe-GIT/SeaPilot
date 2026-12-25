import type { SeaOperationPayload } from './seaOperationModel';
import { seaWaypointPosition } from './seaOperationNavigation';
import { seaOperationInstant } from './seaOperationRouteSchedule';
import { buildSeaOperationRouteLegs, formatSeaOperationVoyageDuration, seaOperationVoyageTiming,
  type SeaOperationRouteLegs, type SeaOperationVoyageTiming } from './seaOperationRouteLegs';

export const COMPACT_VOYAGE_SUMMARY_MEDIA = '(max-width: 720px)';

type VoyagePayload = Pick<SeaOperationPayload, 'waypoints' | 'vessel'>;

export interface SeaOperationVoyageSummary {
  route: SeaOperationRouteLegs;
  timing: SeaOperationVoyageTiming;
  durationLabel: string | null;
}

/** A reversed sequence is distinct from an incomplete route eligible for a speed estimate. */
function routeArrival(payload: Pick<SeaOperationPayload, 'waypoints'>): string | null | undefined {
  if (payload.waypoints.length < 2) return;
  let previous: number | null = null;
  for (const point of payload.waypoints) {
    const instant = seaOperationInstant(point.eta);
    if (!seaWaypointPosition(point) || instant === null) return;
    if (previous !== null && instant < previous) return null;
    previous = instant;
  }
  return payload.waypoints.at(-1)?.eta;
}

export function seaOperationRouteArrivalEta(payload: Pick<SeaOperationPayload, 'waypoints'>): string | undefined {
  return routeArrival(payload) ?? undefined;
}

/** Saved timestamps take precedence; exports need no live vessel speed to retain them. */
export function seaOperationVoyageSummary(payload: VoyagePayload, maxSpeedKnots?: number | null): SeaOperationVoyageSummary {
  const route = buildSeaOperationRouteLegs(payload.waypoints, maxSpeedKnots);
  const arrival = routeArrival(payload);
  const estimate = arrival === null ? null : route.totalDurationMinutes;
  const timing = seaOperationVoyageTiming(payload.waypoints[0]?.eta || payload.vessel.etd,
    estimate, arrival);
  return { route, timing, durationLabel: formatSeaOperationVoyageDuration(timing.durationMinutes ?? estimate) };
}
