import { collectiveDateError, type PlanningCollectiveInput, type PlanningCollectiveRange } from './planningCollectiveStatus';
import { addPlanningDays, planningDateFromTimestamp, planningLocalDateTimeToUtc } from './planningDates';
import { normalizePlanningText } from './planningModel';
import type { PlanningAbsenceRecord } from './planningP12';
import { PLANNING_ASSIGNMENT_NOTE_SOURCE, PLANNING_VESSEL_LOCATION_SOURCE, type PlanningOverview } from './planningQueries';

type ProtectedState = Exclude<PlanningCollectiveRange['state'], 'available'>;

const WORK_STATUSES = new Set(['ENMER', 'ATERRE', 'EMBARQUE', 'EMBARQUEMENT', 'EXTRA', 'FORMATION', 'TRAVAILLE']);

function protectedStatus(status: string): ProtectedState {
  return WORK_STATUSES.has(normalizePlanningText(status)) ? 'work' : 'occupied';
}

function* civilDates(startsOn: string, endsOn: string) {
  for (let date = startsOn; date <= endsOn; date = addPlanningDays(date, 1)) yield date;
}

function blockingAbsenceDates(absence: PlanningAbsenceRecord) {
  if (absence.status !== 'requested' && absence.status !== 'approved') return null;
  const start = Date.parse(absence.startsAt);
  const end = Date.parse(absence.endsAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
  return {
    startsOn: planningDateFromTimestamp(absence.startsAt),
    endsOn: planningDateFromTimestamp(new Date(end - 1).toISOString()),
  };
}

export function buildCollectivePreview(
  overview: PlanningOverview,
  absences: PlanningAbsenceRecord[],
  input: PlanningCollectiveInput,
): PlanningCollectiveRange[] {
  if (collectiveDateError(input)) return [];
  const people = overview.people.filter((person) => person.active
    && (Boolean(person.functionLabel.trim()) || !['EQUIPAGE', 'EQUIPAGES'].includes(normalizePlanningText(person.firstName))))
    .sort((left, right) => left.id - right.id);
  const personnel = new Set(people.map(({ id }) => id));
  const peopleByName = new Map<string, number[]>();
  for (const person of people) {
    const names = new Set([
      normalizePlanningText(`${person.firstName} ${person.lastName}`),
      normalizePlanningText(`${person.lastName} ${person.firstName}`),
    ]);
    for (const name of names) {
      if (name) peopleByName.set(name, [...(peopleByName.get(name) ?? []), person.id]);
    }
  }
  const personIds = (personId: number | null, name: string) =>
    personId === null ? peopleByName.get(normalizePlanningText(name)) ?? [] : [personId];
  const states = new Map<number, Map<string, ProtectedState>>();
  function protect(personId: number, date: string, state: ProtectedState) {
    if (!personnel.has(personId)) return;
    const days = states.get(personId) ?? new Map<string, ProtectedState>();
    if (days.get(date) !== 'work') days.set(date, state);
    states.set(personId, days);
  }
  const notes = new Map<string, ProtectedState>();
  for (const day of overview.days) {
    if (day.workDate < input.startsOn || day.workDate > input.endsOn || day.sourceLabel === PLANNING_VESSEL_LOCATION_SOURCE) continue;
    const assignmentNote = day.sourceLabel === PLANNING_ASSIGNMENT_NOTE_SOURCE;
    const status = day.sailorStatus.trim() || (assignmentNote ? '' : day.dayStatus.trim());
    const hoursWorked = (day.workedHours ?? 0) > 0;
    if (!status && !hoursWorked) continue;
    const state = hoursWorked ? 'work' : protectedStatus(status);
    if (assignmentNote) {
      const key = `${day.slot365}:${day.workDate}`;
      if (notes.get(key) !== 'work') notes.set(key, state);
    } else {
      for (const id of personIds(day.personId, day.crewName)) protect(id, day.workDate, state);
    }
  }
  const clipStart = (startsOn: string) => startsOn > input.startsOn ? startsOn : input.startsOn;
  const clipEnd = (endsOn: string) => endsOn < input.endsOn ? endsOn : input.endsOn;
  for (const assignment of overview.assignments) {
    if (assignment.confirmationStatus === 'cancelled') continue;
    const state = protectedStatus(assignment.statusLabel);
    for (const date of civilDates(clipStart(assignment.startsOn), clipEnd(assignment.endsOn))) {
      protect(assignment.crewPersonId, date, notes.get(`assignment:${assignment.id}:${date}`) ?? state);
      if (assignment.captainPersonId !== null && assignment.captainPersonId !== assignment.crewPersonId) {
        protect(assignment.captainPersonId, date, state);
      }
    }
  }
  for (const period of overview.periods) {
    if (!period.sailorStatus.trim()) continue;
    const state = protectedStatus(period.sailorStatus);
    for (const id of personIds(period.personId, period.crewName)) {
      for (const date of civilDates(clipStart(period.startsOn), clipEnd(period.endsOn))) protect(id, date, state);
    }
  }
  for (const absence of absences) {
    const dates = blockingAbsenceDates(absence);
    if (!dates) continue;
    for (const date of civilDates(clipStart(dates.startsOn), clipEnd(dates.endsOn))) protect(absence.personId, date, 'occupied');
  }

  const ranges: PlanningCollectiveRange[] = [];
  for (const person of people) {
    const days = states.get(person.id);
    let previous: PlanningCollectiveRange | undefined;
    for (const date of civilDates(clipStart(person.hiredOn || input.startsOn), clipEnd(person.departedOn || input.endsOn))) {
      const state = days?.get(date) ?? 'available';
      if (previous?.state === state) previous.endsOn = date;
      else {
        previous = { personId: person.id, startsOn: date, endsOn: date, state };
        ranges.push(previous);
      }
    }
  }
  return ranges;
}

export function createCollectivePreviewAbsences(
  ranges: PlanningCollectiveRange[],
  input: PlanningCollectiveInput,
  existing: PlanningAbsenceRecord[],
): PlanningAbsenceRecord[] {
  let nextId = existing.reduce((highest, { id }) => Math.max(highest, id), 0) + 1;
  const now = new Date().toISOString();
  return ranges.filter(({ state }) => state === 'available').map(({ personId, startsOn, endsOn }) => ({
    id: nextId++,
    simulated: true,
    personId,
    absenceType: input.absenceType,
    startsOn,
    endsOn,
    startsAt: planningLocalDateTimeToUtc(`${startsOn}T00:00`),
    endsAt: planningLocalDateTimeToUtc(`${addPlanningDays(endsOn, 1)}T00:00`),
    reason: input.reason.trim(),
    status: 'approved',
    requestedBy: 'preview',
    reviewedBy: 'preview-admin',
    reviewedAt: now,
    reviewComment: '',
    createdAt: now,
    updatedAt: now,
  }));
}
