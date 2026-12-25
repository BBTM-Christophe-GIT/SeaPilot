import type { SeaOperationPayload } from './seaOperationModel';
import { seaOperationDateTimeUtc } from './seaOperationRouteLegs';

const clockOnly = /^([01]\d|2[0-3]):[0-5]\d$/;
const parisDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' });

export function seaOperationInstant(value: string): number | null {
  if (!value) return null;
  try { return Date.parse(seaOperationDateTimeUtc(value)); } catch { return null; }
}

interface RouteTime { eta: string; instant: number | null }

/** Walk Paris calendar days, never 24-hour increments on a DST-sensitive instant. */
function adjacentTime(time: string, anchor: number | null, direction: 1 | -1): RouteTime {
  if (anchor !== null) {
    const day = Date.parse(parisDay.format(anchor) + 'T00:00Z');
    for (const date of [day, day + direction * 86_400_000]) {
      const eta = new Date(date).toISOString().slice(0, 10) + 'T' + time;
      const instant = seaOperationInstant(eta);
      // Do not guess which occurrence of an ambiguous local time was intended.
      if (instant === null) break;
      if ((instant - anchor) * direction >= 0) return { eta, instant };
    }
  }
  return { eta: time, instant: null };
}

/**
 * A legacy HH:mm can be dated only if walking forward from ETD and backwards
 * from arrival yields the same instant, including across midnight. An explicit
 * date always anchors its neighbours. Equal minutes are valid on short legs.
 */
export function seaOperationRouteSchedule({ vessel, waypoints }: Pick<SeaOperationPayload, 'vessel' | 'waypoints'>) {
  const departure = seaOperationInstant(vessel.etd), arrival = seaOperationInstant(vessel.eta);
  let previous = departure;
  const times = waypoints.map(({ eta }) => {
    const time = clockOnly.test(eta) ? adjacentTime(eta, previous, 1) : { eta, instant: seaOperationInstant(eta) };
    previous = time.instant;
    return time;
  });
  let next = arrival;
  for (let index = times.length - 1; index >= 0; index--) {
    const { eta } = waypoints[index];
    if (clockOnly.test(eta)) {
      next = adjacentTime(eta, next, -1).instant;
      if (times[index].instant !== next) times[index] = { eta, instant: null };
    } else next = times[index].instant;
  }
  previous = departure;
  const points = times.map(({ eta, instant }, index) => {
    let issue: string | null = null;
    if (instant === null) issue = 'doit comporter une date et une heure valides et non ambiguës (HH:mm, heure de Paris). Après minuit, précisez le jour suivant.';
    else if (previous !== null && instant < previous) issue = index === 0
      ? 'précède le départ prévu. Vérifiez la date et l’heure.'
      : 'précède le point précédent. Après minuit, choisissez la date du jour suivant.';
    else if (arrival !== null && (departure === null || arrival >= departure) && instant > arrival) issue = 'dépasse l’arrivée prévue. Vérifiez le jour et l’heure de l’arrivée.';
    if (instant !== null) previous = instant;
    return { eta, issue };
  });
  return { departure, arrival, points };
}
