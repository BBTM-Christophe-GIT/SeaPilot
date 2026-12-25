import { addPlanningDays } from '../planning/planningDates';
import { workingTimeIntervalMinutes, type WorkingTimeInterval } from './workingTimeModel';

const dates = new Map<string, Intl.DateTimeFormat>();

function localDay(instant: number, timeZone: string): string {
  let formatter = dates.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
    dates.set(timeZone, formatter);
  }
  return formatter.format(instant);
}

// Find the first real minute of this date, including zones where midnight moves.
function dayStart(day: string, timeZone: string): number {
  const utcMinutes = Date.parse(day + 'T00:00:00Z') / 60_000;
  let low = utcMinutes - 24 * 60;
  let high = utcMinutes + 24 * 60;
  while (low < high) {
    const midpoint = Math.floor((low + high) / 2);
    if (localDay(midpoint * 60_000, timeZone) < day) low = midpoint + 1;
    else high = midpoint;
  }
  return low * 60_000;
}

export function workingDaySeconds(day: string, timeZone: string): number {
  return (dayStart(addPlanningDays(day, 1), timeZone) - dayStart(day, timeZone)) / 1000;
}

/** Split only for display and reporting. Original identifiers and saved watches remain intact. */
export function dailyWorkingIntervals(intervals: readonly WorkingTimeInterval[], start: string, end: string): WorkingTimeInterval[] {
  const result: WorkingTimeInterval[] = [];
  const boundaries = new Map<string, number>();
  const midnight = (day: string, zone: string) => {
    const key = zone + ':' + day;
    let value = boundaries.get(key);
    if (value === undefined) {
      value = dayStart(day, zone);
      boundaries.set(key, value);
    }
    return value;
  };
  for (const interval of intervals) {
    const { timezoneName } = interval;
    const from = Date.parse(interval.startsAt);
    const until = Date.parse(interval.endsAt);
    if (!(until > from)) throw new Error('Intervalle de travail invalide.');
    const first = localDay(from, timezoneName);
    const last = localDay(until - 1, timezoneName);
    if (first > end || last < start) continue;
    if (first === last && first === interval.localWorkDate) {
      result.push(interval);
      continue;
    }
    for (let day = first < start ? start : first; day <= last && day <= end; day = addPlanningDays(day, 1)) {
      const lower = day === first ? from : midnight(day, timezoneName);
      const upper = day === last ? until : midnight(addPlanningDays(day, 1), timezoneName);
      if (upper > lower) result.push({
        ...interval, localWorkDate: day, startsAt: new Date(lower).toISOString(), endsAt: new Date(upper).toISOString(),
      });
    }
  }
  return result;
}

export function workedTimeSeconds(intervals: readonly WorkingTimeInterval[]): number {
  return intervals.reduce((total, interval) => total + workingTimeIntervalMinutes(interval) * 60, 0);
}
