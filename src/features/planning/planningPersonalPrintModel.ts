import {
  addPlanningDays,
  daysBetween,
  planningDateFromTimestamp,
  rangesOverlap,
  shiftPlanningMonths,
} from './planningDates';
import {
  getAllPlanningCrewEvents,
  normalizePlanningStatus,
  planningEventAtSeaOn,
  planningReferenceMonthRange,
  planningStatusDisplayLabel,
  planningStatusTone,
  type PlanningDateRange,
} from './planningModel';
import { planningAbsenceTypeLabel, type PlanningAbsenceRecord } from './planningP12';
import type { PlanningOverview } from './planningQueries';

export const MAX_PLANNING_PRINT_MONTHS = 12;

const CREW_TONES = [
  'sea', 'shore', 'extra', 'training', 'vacation', 'paternity-leave',
  'rest', 'sick-leave', 'accident', 'sick', 'neutral',
] as const;

export type PlanningPersonalPrintTone = typeof CREW_TONES[number] | 'absence-approved' | 'absence-requested';

interface PlanningPrintNotation {
  label: string;
  tone: PlanningPersonalPrintTone;
  provisional?: boolean;
}

export interface PlanningPersonalPrintGroup extends PlanningPrintNotation {
  startDay: number;
  endDay: number;
  track: number;
}

export interface PlanningPersonalPrintMonth {
  monthStart: string;
  daysInMonth: number;
  groups: PlanningPersonalPrintGroup[];
}

export function planningPersonalPrintRange(monthCount: number, now = new Date()): PlanningDateRange {
  if (!Number.isInteger(monthCount) || monthCount < 1 || monthCount > MAX_PLANNING_PRINT_MONTHS) {
    throw new RangeError(`Le nombre de mois doit être compris entre 1 et ${MAX_PLANNING_PRINT_MONTHS}.`);
  }
  const { start } = planningReferenceMonthRange(planningDateFromTimestamp(now.toISOString()));
  return { start, end: addPlanningDays(shiftPlanningMonths(start, monthCount), -1) };
}

function crewNotation(status: string, vessel: string): PlanningPrintNotation {
  const resolvedStatus = normalizePlanningStatus(status);
  const eventTone = planningStatusTone(resolvedStatus);
  const tone = CREW_TONES.find((value) => value === eventTone) || 'neutral';
  const vesselName = vessel.trim();
  switch (tone) {
    case 'sea':
      return { label: vesselName && vesselName !== '-' ? vesselName : 'En mer', tone };
    case 'shore':
      return { label: 'À terre', tone };
    case 'sick-leave':
      return { label: 'Arrêt maladie', tone };
    case 'accident':
      return { label: 'Accident du travail', tone };
    default:
      return { label: planningStatusDisplayLabel(resolvedStatus), tone };
  }
}

function absenceNotation(absence: PlanningAbsenceRecord): PlanningPrintNotation {
  const label = planningAbsenceTypeLabel(absence.absenceType);
  if (absence.status === 'requested') return { label: label + ' à valider', tone: 'absence-requested' };
  return { label, tone: absence.absenceType === 'leave' ? 'vacation' : 'absence-approved' };
}

export function buildPlanningPersonalPrintMonths({
  overview, personId, absences, range,
}: {
  overview: PlanningOverview;
  personId: number;
  absences: readonly PlanningAbsenceRecord[];
  range: PlanningDateRange;
}): PlanningPersonalPrintMonth[] {
  const dailyNotations = new Map<string, Map<string, PlanningPrintNotation>>();
  function addNotation(date: string, notation: PlanningPrintNotation) {
    let labels = dailyNotations.get(date);
    if (!labels) {
      labels = new Map();
      dailyNotations.set(date, labels);
    }
    const key = `${notation.provisional ? 'provisional:' : ''}${notation.tone}:${notation.label}`;
    labels.set(key, notation);
  }

  function addPeriod(startsOn: string, endsOn: string, notation: PlanningPrintNotation) {
    const start = startsOn < range.start ? range.start : startsOn;
    const end = endsOn > range.end ? range.end : endsOn;
    for (let date = start; date <= end; date = addPlanningDays(date, 1)) addNotation(date, notation);
  }

  for (const training of overview.hrTrainings ?? []) {
    if (training.personId !== personId) continue;
    addPeriod(training.startsOn, training.endsOn, { label: training.title, tone: 'training' });
  }
  // Only the selected person's HR appointments can replace a day at sea.
  const trainingDates = new Set(dailyNotations.keys());

  // Scope first: imported planning entries can contain identical crew names.
  const events = getAllPlanningCrewEvents({
    vessels: overview.vessels,
    assignments: overview.assignments.filter((record) => record.crewPersonId === personId),
    annualReviews: overview.annualReviews?.filter((record) => record.employeePersonId === personId),
    days: overview.days.filter((record) => record.personId === personId),
    periods: overview.periods.filter((record) => record.personId === personId),
  });
  for (const event of events) {
    if (!rangesOverlap(event.startsOn, event.endsOn, range.start, range.end)) continue;
    const start = event.startsOn < range.start ? range.start : event.startsOn;
    const end = event.endsOn > range.end ? range.end : event.endsOn;
    const confirmation = event.kind === 'assignment' && event.confirmationStatus === 'provisional' ? { provisional: true } : {};
    for (let date = start; date <= end; date = addPlanningDays(date, 1)) {
      const notation = { ...crewNotation(event.dailyStatuses?.[date] || event.status, event.vessel), ...confirmation };
      const inTraining = trainingDates.has(date) && planningEventAtSeaOn(event, date);
      if (!inTraining) addNotation(date, notation);
      const note = event.dailyNotes?.[date]?.trim();
      if (note && note !== notation.label) {
        addNotation(date, inTraining ? { label: note, tone: 'neutral' } : { ...notation, label: note });
      }
    }
  }

  for (const absence of absences) {
    if (absence.personId !== personId || (absence.status !== 'approved' && absence.status !== 'requested')) continue;
    addPeriod(absence.startsOn, absence.endsOn, absenceNotation(absence));
  }

  const months: PlanningPersonalPrintMonth[] = [];
  for (let monthStart = range.start; monthStart <= range.end; monthStart = shiftPlanningMonths(monthStart, 1)) {
    const nextMonthStart = shiftPlanningMonths(monthStart, 1);
    const daysInMonth = daysBetween(monthStart, nextMonthStart);
    const groups: PlanningPersonalPrintGroup[] = [];
    const latestGroups = new Map<string, PlanningPersonalPrintGroup>();

    for (let day = 1; day <= daysInMonth; day += 1) {
      const notations = dailyNotations.get(addPlanningDays(monthStart, day - 1));
      if (!notations) continue;
      for (const [key, notation] of notations) {
        const previous = latestGroups.get(key);
        if (previous?.endDay === day - 1) {
          previous.endDay = day;
        } else {
          const group = { ...notation, startDay: day, endDay: day, track: 0 };
          groups.push(group);
          latestGroups.set(key, group);
        }
      }
    }

    // Add a line inside the month cell only where entries actually overlap.
    const trackEndDays: number[] = [];
    for (const group of groups) {
      const availableTrack = trackEndDays.findIndex((endDay) => endDay < group.startDay);
      group.track = availableTrack < 0 ? trackEndDays.length : availableTrack;
      trackEndDays[group.track] = group.endDay;
    }
    months.push({ monthStart, daysInMonth, groups });
  }
  return months;
}
