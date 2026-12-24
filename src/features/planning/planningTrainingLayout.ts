import { addPlanningDays, rangesOverlap } from './planningDates';
import type { PlanningHrTraining } from './planningHrTrainings';
import {
  dateGridPlacement, planningEventAtSeaOn,
  type PlanningCrewEvent, type PlanningTimelineDay,
} from './planningModel';

type Period = { startsOn: string; endsOn: string };
export type TrainingConflict = { date: string; event: PlanningCrewEvent };
export type TrainingPlacement = {
  training: PlanningHrTraining;
  start: number;
  span: number;
  gridRow: number;
  conflicts: TrainingConflict[];
  stripes: { start: number; span: number }[];
};
type EventSegment = Period & { event: PlanningCrewEvent; gridRow: number };

function overlaps(left: Period, right: Period) {
  return rangesOverlap(left.startsOn, left.endsOn, right.startsOn, right.endsOn);
}

/** Split the display only. All edits, drag operations and IDs still refer to the original assignment. */
export function planningTrainingLayout(
  days: PlanningTimelineDay[], events: PlanningCrewEvent[], trainings: PlanningHrTraining[] | undefined,
  absences: Period[], hasDeparture: boolean, sourceEvents = events,
) {
  const cells: TrainingPlacement[] = [];
  const trainingDays = new Set<string>();
  const tracks: Period[][] = [[]];
  const gridRow = (track: number) => track + 1 + (hasDeparture && track > 0 ? 1 : 0);
  const reserve = (period: Period, minimum: number) => {
    let track = minimum;
    while (tracks[track]?.some(item => overlaps(item, period))) track++;
    (tracks[track] ??= []).push(period);
    return gridRow(track);
  };
  for (const training of trainings ?? []) {
    const placement = dateGridPlacement(training.startsOn, training.endsOn, days);
    if (!placement) continue;
    const { start, span } = placement;
    const conflicts: TrainingConflict[] = [];
    const stripes: TrainingPlacement['stripes'] = [];
    const covered = days.slice(start - 1, start - 1 + span);
    covered.forEach(({ date }, index) => {
      const atSea = sourceEvents.filter(event => planningEventAtSeaOn(event, date, sourceEvents));
      if (!atSea.length) return;
      atSea.forEach(event => conflicts.push({ date, event }));
      const previous = stripes.at(-1);
      if (previous && previous.start + previous.span === index) previous.span++;
      else stripes.push({ start: index, span: 1 });
    });
    const occupied = !conflicts.length && (events.some(event => overlaps(event, training))
      || absences.some(absence => overlaps(absence, training)));
    const row = reserve(training, occupied ? 1 : 0);
    // Two different courses can overlap. A course on a second track still
    // replaces sea duty on the days it extends beyond the first one.
    if (row === 1 || conflicts.length) covered.forEach(day => trainingDays.add(day.date));
    cells.push({ training, start, span, conflicts, stripes, gridRow: row });
  }

  const segments: EventSegment[] = [];
  for (const event of events) {
    if (!trainingDays.size || !cells.some(cell => overlaps(event, cell.training))) {
      segments.push({ event, startsOn: event.startsOn, endsOn: event.endsOn, gridRow: 1 });
      continue;
    }
    // A daily rest, leave or other independent status inside an assignment
    // must not disappear just because the surrounding days are at sea.
    let segment: EventSegment | undefined;
    for (const { date } of days) {
      if (date < event.startsOn || date > event.endsOn) continue;
      const covered = trainingDays.has(date);
      if (covered && planningEventAtSeaOn(event, date)) {
        segment = undefined;
        continue;
      }
      if (!segment || covered !== (segment.gridRow > 1)) {
        segment = { event, startsOn: date, endsOn: date, gridRow: covered ? 2 : 1 };
        segments.push(segment);
      } else segment.endsOn = date;
    }
  }
  for (const segment of segments) {
    if (segment.gridRow > 1) segment.gridRow = reserve(segment, 1);
  }
  const absenceRows = absences.map(absence => cells.some(cell => cell.gridRow === 1 && overlaps(cell.training, absence))
    ? reserve(absence, 1) : 1);
  return { cells, segments, absenceRows };
}

export function trainingConflictPeriods(conflicts: TrainingConflict[]) {
  const periods: (Period & { event: PlanningCrewEvent })[] = [];
  const latest = new Map<string, typeof periods[number]>();
  for (const { date, event } of conflicts) {
    const previous = latest.get(event.id);
    if (previous && addPlanningDays(previous.endsOn, 1) === date) previous.endsOn = date;
    else {
      const period = { startsOn: date, endsOn: date, event };
      periods.push(period);
      latest.set(event.id, period);
    }
  }
  return periods;
}
