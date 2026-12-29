import { comparePlanningRevision } from './planningSourcePriority';
import { planningTrainingsByPerson, type PlanningHrTraining } from './planningHrTrainings';
import { genericCrewEvents, type GenericCrewRow } from './planningGenericCrew';
import {
  PLANNING_ASSIGNMENT_NOTE_SOURCE,
  PLANNING_VESSEL_LOCATION_SOURCE,
  type PlanningAssignmentRecord,
  type PlanningAnnualReviewRecord,
  type PlanningDayRecord,
  type PlanningHrDocumentRecord,
  type PlanningOverview,
  type PlanningPeriodRecord,
  type PlanningPerson,
  type PlanningProjectRecord,
  type PlanningVessel,
} from './planningQueries';
import {
  addPlanningDays,
  daysBetween,
  formatPlanningDate,
  isPlanningDate,
  isoDate,
  parsePlanningDate,
  planningWeekNumber,
  rangesOverlap,
  shiftPlanningMonths,
  shiftPlanningYears,
  startOfPlanningWeek,
} from './planningDates';

import { planningEventFunctionOnDate } from './planningFunctions';
import { comparePlanningCrewPeriods, planningCrewPeriod } from './planningCrewOrder';
import { comparePlanningFleetFunctions, planningFleetEffectiveFunction } from './planningFleetOrder';
import { isPlanningOutOfProject } from './planningOutOfProject';

export { addPlanningDays, daysBetween, formatPlanningDate, isoDate, rangesOverlap } from './planningDates';

export type PlanningViewMode = 'day' | 'week' | 'fortnight' | 'month' | 'year';

export interface PlanningTimelineDay {
  date: string;
  day: number;
  month: number;
  year: number;
  weekday: number;
  week: number;
  isWeekend: boolean;
}

export interface PlanningMonthSegment {
  key: string;
  label: string;
  startIndex: number;
  span: number;
}

export interface PlanningCrewEvent {
  id: string;
  kind: 'assignment' | 'day' | 'period' | 'annualReview';
  personId: number | null;
  vesselId: number | null;
  person: string;
  vessel: string;
  board: string;
  functionLabel: string;
  status: string;
  confirmationStatus: 'provisional' | 'confirmed' | 'cancelled';
  responsible: string;
  rhythm: string;
  startsOn: string;
  endsOn: string;
  startsAt: string;
  endsAt: string;
  comments: string;
  sourceLabel: string;
  assignmentId?: number;
  updatedAt?: string;
  dailyNotes?: Record<string, string>;
  dailyStatuses?: Record<string, string>;
  dailyFunctionLabels?: Record<string, string>;
}

export interface PlanningCrewRow {
  hrTrainings?: PlanningHrTraining[];
  genericRow?: GenericCrewRow;
  key: string;
  type: 'vessel' | 'board' | 'person';
  personId: number | null;
  vesselId: number | null;
  label: string;
  vessel: string;
  board: string;
  functionLabel: string;
  boardRowId: number | null;
  hasAnyRecords: boolean;
  vesselKey: string;
  boardKey: string;
  events: PlanningCrewEvent[];
  projects: PlanningProjectRecord[];
}

export interface PlanningFilters {
  vesselName: string;
  personName: string;
  eventType?: string;
  status?: string;
  responsible?: string;
}

export interface PlanningDateRange {
  start: string;
  end: string;
}

function annualReviewPlanningDate(value: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(value));
  const valueFor = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value || '';
  return `${valueFor('year')}-${valueFor('month')}-${valueFor('day')}`;
}

function crewEventFromAnnualReview(review: PlanningAnnualReviewRecord): PlanningCrewEvent {
  return {
    id: `annual-review-${review.id}`,
    kind: 'annualReview',
    personId: review.employeePersonId,
    vesselId: null,
    person: review.employeeName,
    vessel: 'Armement',
    board: 'Ressources Humaines',
    functionLabel: review.employeeFunction,
    status: 'Entretien professionnel',
    confirmationStatus: 'confirmed',
    responsible: review.managerName,
    rhythm: '',
    startsOn: annualReviewPlanningDate(review.startsAt),
    endsOn: annualReviewPlanningDate(review.endsAt),
    startsAt: review.startsAt,
    endsAt: review.endsAt,
    comments: review.meetingMode === 'video' ? `Visioconférence · ${review.videoUrl}` : review.meetingLocation,
    sourceLabel: 'annual_review',
  };
}

export interface PlanningCrewRowOptions {
  employmentRange?: PlanningDateRange;
  includeEmptyVessels?: boolean;
  pendingBoardRowIds?: ReadonlySet<number>;
  functionOrder?: readonly string[];
  referenceDate?: string;
}

export interface PlanningAlert {
  trainingConflict?: PlanningTrainingAlert;
  id: string;
  title: string;
  subtitle: string;
  date: string;
  days: number | null;
  statusLabel: string;
  tone: 'danger' | 'warning';
  vesselName?: string;
}

const MONTH_LABELS = [
  'Janvier',
  'Février',
  'Mars',
  'Avril',
  'Mai',
  'Juin',
  'Juillet',
  'Août',
  'Septembre',
  'Octobre',
  'Novembre',
  'Décembre',
];

export const PLANNING_PERSONNEL_FUNCTIONS = [
  'Président',
  'Capitaine',
  'Chef Mécanicien',
  '2nd Capitaine',
  '2nd Mécanicien',
  "Maître d'Equipage",
  'Matelot polyvalent',
  'Matelot Qualifié',
  'Directeur QHSE / Chef de Projet',
  'Directrice Administrative et Financière',
  'Stagiaire',
] as const;

const PLANNING_PERSONNEL_FUNCTION_ALIASES = [
  ['PRESIDENT'],
  ['CAPITAINE'],
  ['CHEFMECANICIEN', 'CHEFMECANICIENNE'],
  ['2NDCAPITAINE', 'SECONDCAPITAINE', '2EMECAPITAINE'],
  ['2NDMECANICIEN', 'SECONDMECANICIEN', '2EMEMECANICIEN'],
  ['BOSCO', 'MAITREDEQUIPAGE'],
  ['MATELOTPOLYVALENT', 'MATELOTPOLYVALENTPONTMACHINE'],
  ['MATELOTQUALIFIE', 'MATELOTQUALIFIEPONT'],
  ['DIRECTEURQHSECHEFDEPROJET'],
  ['DIRECTRICEADMINISTRATIVEETFINANCIERE'],
  ['STAGIAIRE'],
] as const;

function buildDays(start: string, count: number): PlanningTimelineDay[] {
  return Array.from({ length: count }, (_, index) => {
    const date = parsePlanningDate(addPlanningDays(start, index));
    const weekday = (date.getUTCDay() + 6) % 7;
    return {
      date: isoDate(date),
      day: date.getUTCDate(),
      month: date.getUTCMonth() + 1,
      year: date.getUTCFullYear(),
      weekday,
      week: planningWeekNumber(isoDate(date)),
      isWeekend: weekday >= 5,
    };
  });
}

export function buildPlanningTimeline(anchorDate: string, mode: PlanningViewMode): PlanningTimelineDay[] {
  const anchor = parsePlanningDate(anchorDate);
  if (mode === 'year') {
    const year = anchor.getUTCFullYear();
    const start = `${year - 1}-11-01`;
    const end = addPlanningDays(`${year + 1}-03-01`, -1);
    return buildDays(start, daysBetween(start, end) + 1);
  }
  if (mode === 'day') return buildDays(addPlanningDays(anchorDate, -3), 7);
  if (mode === 'week') return buildDays(startOfPlanningWeek(anchorDate), 7);
  if (mode === 'fortnight') return buildDays(startOfPlanningWeek(anchorDate), 14);

  const start = shiftPlanningMonths(anchorDate, -2);
  const end = shiftPlanningMonths(anchorDate, 2);
  return buildDays(start, daysBetween(start, end) + 1);
}

export function buildPlanningMonthSegments(days: PlanningTimelineDay[]): PlanningMonthSegment[] {
  const segments: PlanningMonthSegment[] = [];
  days.forEach((day, index) => {
    const key = `${day.year}-${day.month}`;
    const last = segments[segments.length - 1];
    if (last?.key === key) {
      last.span += 1;
      return;
    }
    segments.push({ key, label: `${MONTH_LABELS[day.month - 1]} ${day.year}`, startIndex: index, span: 1 });
  });
  return segments;
}

export function timelineRange(days: PlanningTimelineDay[]): PlanningDateRange {
  return { start: days[0]?.date || '', end: days[days.length - 1]?.date || '' };
}

export function planningReferenceMonthRange(anchorDate: string): PlanningDateRange {
  const start = `${anchorDate.slice(0, 7)}-01`;
  return { start, end: addPlanningDays(shiftPlanningMonths(start, 1), -1) };
}

export function planningReferenceMonthLabel(anchorDate: string): string {
  const [year, month] = anchorDate.split('-').map(Number);
  return `${MONTH_LABELS[month - 1]} ${year}`;
}

type PlanningEmployment = Pick<PlanningPerson, 'hiredOn' | 'departedOn' | 'employmentPeriods'> & { contractType?: string };

// Planning includes the departure day. The summary fields describe only the latest contract.
export function planningEmploymentPeriodsDuring(
  person: PlanningEmployment,
  range: PlanningDateRange,
) {
  const periods = person.employmentPeriods?.length ? person.employmentPeriods : [person];
  return periods.filter(({ hiredOn, departedOn }) =>
    rangesOverlap(hiredOn || range.start, departedOn || range.end, range.start, range.end),
  );
}

export function isPlanningPersonEmployedDuring(person: PlanningEmployment, range: PlanningDateRange): boolean {
  return planningEmploymentPeriodsDuring(person, range).length > 0;
}

export function isPlanningPersonEmployedOn(
  person: Pick<PlanningPerson, 'active' | 'hiredOn' | 'departedOn'>,
  date: string,
): boolean {
  return person.active
    && (!person.hiredOn || person.hiredOn <= date)
    && (!person.departedOn || person.departedOn > date);
}

export function planningPeriodTitle(days: PlanningTimelineDay[], mode: PlanningViewMode): string {
  if (!days.length) return '';
  if (mode === 'year') return String(days[0].year);
  if (mode === 'day') return formatPlanningDate(days[0].date);
  if (mode === 'week' || mode === 'fortnight') {
    return `${formatPlanningDate(days[0].date)} – ${formatPlanningDate(days[days.length - 1].date)}`;
  }
  const anchor = days[Math.min(14, days.length - 1)];
  return `${MONTH_LABELS[anchor.month - 1]} ${anchor.year}`;
}

export function shiftPlanningAnchor(anchorDate: string, mode: PlanningViewMode, amount: number): string {
  if (mode === 'day') return addPlanningDays(anchorDate, amount);
  if (mode === 'week') return addPlanningDays(anchorDate, amount * 7);
  if (mode === 'fortnight') return addPlanningDays(anchorDate, amount * 14);
  return mode === 'year' ? shiftPlanningYears(anchorDate, amount) : shiftPlanningMonths(anchorDate, amount);
}

export function dateGridPlacement(startsOn: string, endsOn: string, days: PlanningTimelineDay[]) {
  if (!days.length) return null;
  const range = timelineRange(days);
  if (!rangesOverlap(startsOn, endsOn || startsOn, range.start, range.end)) return null;
  const clippedStart = startsOn < range.start ? range.start : startsOn;
  const clippedEnd = (endsOn || startsOn) > range.end ? range.end : endsOn || startsOn;
  return { start: daysBetween(range.start, clippedStart) + 1, span: daysBetween(clippedStart, clippedEnd) + 1 };
}

export function normalizePlanningText(value: string): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '')
    .toUpperCase();
}

/** Historical imports may lack an ID. Only infer it when the whole directory
 * has exactly one match. Never replace a saved ID with a namesake's ID. */
export function planningPersonLookup(people: readonly PlanningPerson[], selectedName = '') {
  const personIds = new Map<string, number | null>();
  for (const person of people) {
    const name = normalizePlanningText(formatPlanningPerson(person));
    if (name) personIds.set(name, personIds.has(name) ? null : person.id);
  }
  const resolvePersonId = (event: Pick<PlanningCrewEvent, 'person' | 'personId'>) =>
    event.personId ?? personIds.get(normalizePlanningText(event.person)) ?? null;
  const selectedId = personIds.get(normalizePlanningText(selectedName)) ?? null;
  const matchesPerson = (event: Pick<PlanningCrewEvent, 'person' | 'personId'>) =>
    !selectedName || (selectedId === null ? event.person === selectedName : resolvePersonId(event) === selectedId);
  return { resolvePersonId, matchesPerson };
}

export function normalizePlanningStatus(value: string): string {
  const key = normalizePlanningText(value);
  if (key.includes('EMBAR') || key === 'ENMER' || key === 'TRAVAILLE') return 'En Mer';
  if (key === 'ATERRE') return 'A Terre';
  if (key === 'RTT') return 'RTT';
  if (key.includes('REPOS') || key.includes('DEBAR')) return 'Repos';
  if (/^CONGES?PATERNITES?$/.test(key)) return 'Congés Paternité';
  if (key.includes('VACAN') || key === 'CONGE' || key === 'CONGES') return 'Vacance';
  if (key.includes('ACCIDENT') && key.includes('TRAVAIL')) return 'Accident du Travail';
  if (key.includes('ARRET') && key.includes('MALADIE')) return 'Arrêt Maladie';
  if (key.includes('ARRET')) return 'Arrêt de travail';
  if (key.includes('FORMAT')) return 'Formation';
  return value || 'En Mer';
}

export function planningStatusDisplayLabel(value: string): string {
  const status = normalizePlanningStatus(value);
  return status === 'Vacance' ? 'Congés' : status === 'Congés Paternité' ? status : value;
}

export function planningStatusTone(value: string): string {
  const key = normalizePlanningText(normalizePlanningStatus(value));
  if (key === 'ENMER') return 'sea';
  if (key === 'ATERRE') return 'shore';
  if (key === 'EXTRA') return 'extra';
  if (key === 'REPOS' || key === 'RTT') return 'rest';
  if (key === 'VACANCE') return 'vacation';
  if (key === 'CONGESPATERNITE') return 'paternity-leave';
  if (key === 'ARRETMALADIE') return 'sick-leave';
  if (key === 'ACCIDENTDUTRAVAIL') return 'accident';
  if (key === 'ARRETDETRAVAIL') return 'sick';
  if (key === 'FORMATION') return 'training';
  return 'neutral';
}

export function hasPlanningPaternityFilter(filters: PlanningFilters): boolean {
  return filters.eventType === 'paternity_leave' || normalizePlanningStatus(filters.status || '') === 'Congés Paternité';
}

/** Use the saved daily decision. A partial replacement only supersedes the
 * previous assignment on the same vessel for the dates covered by the edit. */
export function planningEventAtSeaOn(event: PlanningCrewEvent, date: string, events?: readonly PlanningCrewEvent[]): boolean {
  if (event.kind === 'annualReview' || event.confirmationStatus === 'cancelled'
    || date < event.startsOn || date > event.endsOn
    || normalizePlanningStatus(event.dailyStatuses?.[date] || event.status) !== 'En Mer') return false;
  return !events?.some(other => other !== event && other.kind === 'assignment'
    && other.confirmationStatus !== 'cancelled' && other.startsOn <= date && other.endsOn >= date
    && isSamePlanningPerson(event, other)
    && (event.vesselId !== null && other.vesselId !== null
      ? other.vesselId === event.vesselId : normalizePlanningText(other.vessel) === normalizePlanningText(event.vessel))
    && (event.kind !== 'assignment' || comparePlanningRevision(
      { updatedAt: other.updatedAt, sourceId: other.assignmentId },
      { updatedAt: event.updatedAt, sourceId: event.assignmentId },
    ) > 0));
}

/** Match the event's effective daily decision in its visible date range.
 * Callers supply current events instead of rereading raw assignment notes. */
export function planningPaternityEventMatchesFilters(event: PlanningCrewEvent, filters: PlanningFilters, range: PlanningDateRange): boolean {
  if (event.kind === 'annualReview' || (filters.eventType && filters.eventType !== 'paternity_leave')) return false;
  if (filters.status && normalizePlanningStatus(filters.status) !== 'Congés Paternité' && event.confirmationStatus !== filters.status) return false;
  const start = event.startsOn > range.start ? event.startsOn : range.start;
  const end = event.endsOn < range.end ? event.endsOn : range.end;
  for (let date = start; date <= end; date = addPlanningDays(date, 1)) {
    if (normalizePlanningStatus(event.dailyStatuses?.[date] || event.status) === 'Congés Paternité') return true;
  }
  return false;
}

const SEDENTARY_FUNCTIONS = [
  'DIRECTEURQHSECHEFDEPROJET',
  'DIRECTRICEADMINISTRATIVEETFINANCIERE',
  'FLEETTECHNICALMANAGER',
  'PRESIDENT',
  'YARDMANAGERLEHAVRE',
];

export function isSedentaryPlanningFunction(value: string): boolean {
  const key = normalizePlanningText(value);
  return SEDENTARY_FUNCTIONS.some((functionKey) => key.includes(functionKey));
}

export function projectStatusTone(value: string): string {
  const key = normalizePlanningText(value);
  if (key.includes('FACTUR')) return 'billed';
  if (key === 'NONVALIDE') return 'unvalidated';
  if (key.includes('STAND') && key.includes('METEO')) return 'progress';
  if (key.includes('VALID')) return 'valid';
  if (key.includes('COURS') || key.includes('PROGRESS')) return 'progress';
  if (key.includes('PLAN')) return 'planned';
  return 'other';
}

export function planningPersonnelFunctionRank(value: string): number {
  const key = normalizePlanningText(value);
  const rank = PLANNING_PERSONNEL_FUNCTION_ALIASES.findIndex((aliases) => aliases.some((alias) => key === alias));
  return rank === -1 ? PLANNING_PERSONNEL_FUNCTIONS.length : rank;
}

export function comparePlanningPersonnelFunctions(left: string, right: string): number {
  return planningPersonnelFunctionRank(left) - planningPersonnelFunctionRank(right)
    || left.localeCompare(right, 'fr', { sensitivity: 'base' });
}

function crewEventFromPeriod(period: PlanningPeriodRecord, vesselName = period.vesselName): PlanningCrewEvent {
  return {
    id: `period-${period.id}`,
    kind: 'period',
    personId: period.personId,
    vesselId: period.vesselId,
    person: period.crewName,
    vessel: vesselName,
    board: period.watchGroup,
    functionLabel: period.functionLabel,
    status: normalizePlanningStatus(period.sailorStatus),
    confirmationStatus: 'confirmed',
    responsible: '',
    rhythm: '',
    startsOn: period.startsOn,
    endsOn: period.endsOn,
    startsAt: '',
    endsAt: '',
    comments: period.comments,
    sourceLabel: period.sourceLabel,
  };
}

function crewEventFromAssignment(assignment: PlanningAssignmentRecord, vesselName = assignment.vesselName): PlanningCrewEvent {
  return {
    id: `assignment-${assignment.id}`,
    updatedAt: assignment.updatedAt,
    kind: 'assignment',
    personId: assignment.crewPersonId,
    vesselId: assignment.vesselId,
    person: assignment.crewName,
    vessel: vesselName,
    board: assignment.watchGroup || 'Affectation',
    functionLabel: assignment.assignmentRole,
    status: normalizePlanningStatus(assignment.statusLabel),
    confirmationStatus: assignment.confirmationStatus,
    responsible: assignment.captainName === '-' ? '' : assignment.captainName,
    rhythm: '',
    startsOn: assignment.startsOn,
    endsOn: assignment.endsOn,
    startsAt: assignment.startsAt || '',
    endsAt: assignment.endsAt || '',
    comments: assignment.comments,
    sourceLabel: assignment.sourceLabel,
    assignmentId: assignment.id,
  };
}

function crewEventFromDay(day: PlanningDayRecord, vesselName = day.vesselName): PlanningCrewEvent {
  return {
    id: `day-${day.id}`,
    kind: 'day',
    personId: day.personId,
    vesselId: day.vesselId,
    person: day.crewName,
    vessel: vesselName,
    board: day.watchGroup,
    functionLabel: day.functionLabel,
    status: normalizePlanningStatus(day.sailorStatus || day.dayStatus),
    confirmationStatus: 'confirmed',
    responsible: day.captainName,
    rhythm: day.rhythmLabel,
    startsOn: day.workDate,
    endsOn: day.workDate,
    startsAt: '',
    endsAt: '',
    comments: day.comments,
    sourceLabel: day.sourceLabel,
  };
}

export function getAllPlanningCrewEvents(
  overview: Pick<PlanningOverview, 'vessels' | 'periods' | 'annualReviews' | 'days' | 'assignments'> & Partial<Pick<PlanningOverview, 'people'>>,
): PlanningCrewEvent[] {
  const { resolvePersonId } = planningPersonLookup(overview.people ?? []);
  const personKey = (event: PlanningCrewEvent) => {
    const id = resolvePersonId(event);
    return id === null ? `name:${normalizePlanningText(event.person)}` : `id:${id}`;
  };
  const eventKey = (event: PlanningCrewEvent) => event.kind === 'annualReview' ? event.id :
    [personKey(event), normalizePlanningText(event.vessel), normalizePlanningText(event.board), event.startsOn, event.endsOn].join('|');
  const vesselNamesById = new Map(overview.vessels.map((vessel) => [vessel.id, vessel.name]));
  const canonicalVesselName = (vesselId: number | null, fallback: string) => (
    vesselId === null ? fallback : vesselNamesById.get(vesselId) || fallback
  );
  const events = overview.periods.map((period) => crewEventFromPeriod(
    period,
    canonicalVesselName(period.vesselId, period.vesselName),
  ));
  events.push(...(overview.annualReviews || []).map(crewEventFromAnnualReview));
  const eventIndexesByKey = new Map(events.map((event, index) => [eventKey(event), index]));
  const notesByAssignment = new Map<number, Record<string, string>>();
  const statusesByAssignment = new Map<number, Record<string, string>>();
  const functionsByAssignment = new Map<number, Record<string, string>>();
  overview.days.forEach((day) => {
    if (day.sourceLabel !== PLANNING_ASSIGNMENT_NOTE_SOURCE) return;
    const assignmentId = Number(day.slot365.replace('assignment:', ''));
    if (!Number.isSafeInteger(assignmentId) || assignmentId <= 0) return;
    const notes = notesByAssignment.get(assignmentId) || {};
    notes[day.workDate] = day.comments;
    notesByAssignment.set(assignmentId, notes);
    const statuses = statusesByAssignment.get(assignmentId) || {};
    statuses[day.workDate] = normalizePlanningStatus(day.sailorStatus);
    statusesByAssignment.set(assignmentId, statuses);
    if (day.functionLabel.trim()) {
      const functions = functionsByAssignment.get(assignmentId) || {};
      functions[day.workDate] = day.functionLabel.trim();
      functionsByAssignment.set(assignmentId, functions);
    }
  });
  overview.assignments.filter((assignment) => assignment.confirmationStatus !== 'cancelled')
    .sort((a, b) => comparePlanningRevision({ ...a, sourceId: a.id }, { ...b, sourceId: b.id })).map((assignment) => crewEventFromAssignment(
    assignment,
    canonicalVesselName(assignment.vesselId, assignment.vesselName),
  )).forEach((event) => {
    const enriched = {
      ...event,
      dailyNotes: notesByAssignment.get(event.assignmentId || 0) || {},
      dailyStatuses: statusesByAssignment.get(event.assignmentId || 0) || {},
      dailyFunctionLabels: functionsByAssignment.get(event.assignmentId || 0) || {},
    };
    const key = eventKey(event);
    const existingIndex = eventIndexesByKey.get(key);
    if (existingIndex === undefined) {
      eventIndexesByKey.set(key, events.length);
      events.push(enriched);
    } else {
      events[existingIndex] = enriched;
    }
  });
  const eventsByPersonVessel = new Map<string, PlanningCrewEvent[]>();
  const coverageKey = (event: PlanningCrewEvent) => (
    `${personKey(event)}|${normalizePlanningText(event.vessel)}`
  );
  events.forEach((event) => {
    const key = coverageKey(event);
    const groupedEvents = eventsByPersonVessel.get(key);
    if (groupedEvents) groupedEvents.push(event);
    else eventsByPersonVessel.set(key, [event]);
  });
  overview.days
    .filter((day) => day.sourceLabel !== PLANNING_VESSEL_LOCATION_SOURCE && day.sourceLabel !== PLANNING_ASSIGNMENT_NOTE_SOURCE)
    .map((day) => crewEventFromDay(day, canonicalVesselName(day.vesselId, day.vesselName)))
    .forEach((event) => {
      const key = coverageKey(event);
      const covered = (eventsByPersonVessel.get(key) || []).some(
        (current) =>
          current.startsOn <= event.startsOn &&
          current.endsOn >= event.endsOn,
      );
      if (!covered) {
        events.push(event);
        const groupedEvents = eventsByPersonVessel.get(key);
        if (groupedEvents) groupedEvents.push(event);
        else eventsByPersonVessel.set(key, [event]);
      }
    });
  // A later saved assignment can supersede an old role on the same ship.
  // Preserve unresolved cross-ship conflicts and all successive date ranges.
  const assignmentsByPersonVessel = new Map<string, PlanningCrewEvent[]>();
  const assignmentKey = (event: PlanningCrewEvent) => `${personKey(event)}:${event.vesselId}`;
  for (const event of events) {
    if (event.kind !== 'assignment') continue;
    const key = assignmentKey(event);
    const assignments = assignmentsByPersonVessel.get(key);
    if (assignments) assignments.push(event);
    else assignmentsByPersonVessel.set(key, [event]);
  }
  return events.filter((event) => event.kind !== 'assignment' || !assignmentsByPersonVessel.get(assignmentKey(event))!.some((other) => (
    other !== event && other.startsOn <= event.startsOn && other.endsOn >= event.endsOn
    && comparePlanningRevision({ ...other, sourceId: other.assignmentId }, { ...event, sourceId: event.assignmentId }) > 0
  )));
}

function safeKey(value: string): string {
  return normalizePlanningText(value) || 'NONRENSEIGNE';
}

export function planningVesselsByName(vessels: PlanningVessel[]): Map<string, PlanningVessel> {
  const byName = new Map<string, PlanningVessel>();
  for (const vessel of vessels) {
    if (vessel.active || !byName.get(vessel.name)?.active) byName.set(vessel.name, vessel);
  }
  return byName;
}

export function buildPlanningCrewRows(
  overview: PlanningOverview,
  days: PlanningTimelineDay[],
  filters: PlanningFilters,
  eventPool: PlanningCrewEvent[] = getAllPlanningCrewEvents(overview),
  options: PlanningCrewRowOptions = {},
): PlanningCrewRow[] {
  const range = timelineRange(days);
  const employmentRange = options.employmentRange || range;
  const functionOrder = options.functionOrder || [];
  const referenceDate = options.referenceDate || range.start;
  const allEvents = eventPool;
  const { resolvePersonId, matchesPerson } = planningPersonLookup(overview.people, filters.personName);
  const paternityFilter = hasPlanningPaternityFilter(filters);
  const events = allEvents.filter(
    (event) =>
      event.confirmationStatus !== 'cancelled' &&
      rangesOverlap(event.startsOn, event.endsOn, range.start, range.end) &&
      (!filters.vesselName || event.vessel === filters.vesselName) &&
      matchesPerson(event) &&
      (!paternityFilter || planningPaternityEventMatchesFilters(event, filters, range)),
  );
  const projects = overview.projects.filter(
    (project) =>
      project.startsOn &&
      rangesOverlap(project.startsOn, project.endsOn || project.startsOn, range.start, range.end) &&
      (!filters.vesselName || project.primaryVesselName === filters.vesselName || project.secondaryVesselName === filters.vesselName),
  );
  const vesselsById = new Map(overview.vessels.map((vessel) => [vessel.id, vessel]));
  const vesselsByName = planningVesselsByName(overview.vessels);
  const visibleGenericRows = (overview.genericCrewRows || []).filter((row) => !paternityFilter
    || genericCrewEvents(row, vesselsById.get(row.vesselId)?.name || '').some((event) => planningPaternityEventMatchesFilters(event, filters, range)));
  const peopleById = new Map(overview.people.map((person) => [person.id, person]));
  const allEventRecordKeys = new Set<string>();
  allEvents.forEach((event) => {
    const board = event.board || (normalizePlanningText(event.vessel).includes('ARMEMENT') ? 'Armement' : 'Bordée');
    const prefix = `${event.vessel}|${board}|`;
    const personId = resolvePersonId(event);
    allEventRecordKeys.add(personId === null ? `${prefix}name:${event.person}` : `${prefix}id:${personId}`);
  });
  const boardRows = (overview.boardRows || []).flatMap((boardRow) => {
    const vessel = vesselsById.get(boardRow.vesselId);
    const person = peopleById.get(boardRow.personId);
    if (!vessel || !person) return [];
    const personName = formatPlanningPerson(person);
    if (filters.vesselName && filters.vesselName !== vessel.name) return [];
    if (filters.personName && filters.personName !== personName) return [];
    if (filters.eventType || filters.status || filters.responsible) return [];
    return [{ boardRow, vessel, person, personName }];
  });
  const vesselNames = new Set([
    ...events.map((event) => event.vessel),
    ...boardRows.map((entry) => entry.vessel.name),
    ...visibleGenericRows.flatMap((row) => {
      const vessel = vesselsById.get(row.vesselId);
      return vessel && !filters.personName && (!filters.vesselName || filters.vesselName === vessel.name) ? [vessel.name] : [];
    }),
    ...(options.includeEmptyVessels && !filters.personName ? overview.vessels
      .filter((vessel) => vessel.active && (!filters.vesselName || vessel.name === filters.vesselName))
      .map((vessel) => vessel.name) : []),
  ]);

  const rows: PlanningCrewRow[] = [];
  [...vesselNames]
    .filter(Boolean)
    .sort((left, right) => {
      const leftOffice = normalizePlanningText(left).includes('ARMEMENT') ? 0 : 1;
      const rightOffice = normalizePlanningText(right).includes('ARMEMENT') ? 0 : 1;
      return leftOffice - rightOffice || left.localeCompare(right, 'fr');
    })
    .forEach((vessel) => {
      const vesselKey = `vessel-${safeKey(vessel)}`;
      const vesselEvents = events.filter((event) => event.vessel === vessel);
      const vesselBoardRows = boardRows.filter((entry) => entry.vessel.name === vessel);
      const vesselRecord = vesselsByName.get(vessel);
      const activeVesselId = vesselRecord?.active ? vesselRecord.id : null;
      const vesselProjects = projects.filter((project) => project.primaryVesselName === vessel || project.secondaryVesselName === vessel);
      rows.push({
        key: vesselKey,
        type: 'vessel',
        personId: null,
        vesselId: vesselRecord?.id || vesselEvents[0]?.vesselId || null,
        label: vessel,
        vessel,
        board: '',
        functionLabel: '',
        boardRowId: null,
        hasAnyRecords: false,
        vesselKey,
        boardKey: '',
        events: [],
        projects: vesselProjects,
      });

      const boards = new Map<string, { events: PlanningCrewEvent[]; rows: typeof vesselBoardRows }>();
      vesselEvents.forEach((event) => {
        const defaultBoard = normalizePlanningText(vessel).includes('ARMEMENT') ? 'Armement' : 'Bordée';
        const board = event.board || defaultBoard;
        const current = boards.get(board) || { events: [], rows: [] };
        boards.set(board, { ...current, events: [...current.events, event] });
      });
      vesselBoardRows.forEach((entry) => {
        const current = boards.get(entry.boardRow.watchGroup) || { events: [], rows: [] };
        boards.set(entry.boardRow.watchGroup, { ...current, rows: [...current.rows, entry] });
      });
      const genericRows = !filters.personName ? visibleGenericRows.filter((row) => row.vesselId === vesselRecord?.id) : [];
      genericRows.forEach((row) => {
        if (!boards.has(row.watchGroup)) boards.set(row.watchGroup, { events: [], rows: [] });
      });
      [...boards.entries()]
        .sort(([left], [right]) => left.localeCompare(right, 'fr', { numeric: true }))
        .forEach(([board, boardContent]) => {
          const boardEvents = boardContent.events;
          const boardKey = `${vesselKey}-board-${safeKey(board)}`;
          rows.push({
            key: boardKey,
            type: 'board',
            personId: null,
            vesselId: activeVesselId ?? boardEvents[0]?.vesselId ?? vesselRecord?.id ?? null,
            label: board,
            vessel,
            board,
            functionLabel: '',
            boardRowId: null,
            hasAnyRecords: false,
            vesselKey,
            boardKey,
            events: [],
            projects: [],
          });
          genericRows.filter((row) => row.watchGroup === board)
            .sort((a, b) => comparePlanningFleetFunctions(a.functionLabel, b.functionLabel, functionOrder)
              || comparePlanningPersonnelFunctions(a.functionLabel, b.functionLabel) || a.id - b.id)
            .forEach((genericRow) => rows.push({
              key: `${boardKey}-generic-${genericRow.id}`, type: 'person', personId: null,
              vesselId: genericRow.vesselId, label: genericRow.functionLabel, vessel, board,
              functionLabel: genericRow.functionLabel, boardRowId: null, hasAnyRecords: genericRow.periods.length > 0,
              vesselKey, boardKey, events: genericCrewEvents(genericRow, vessel), projects: [], genericRow,
            }));
          // Keep an ambiguous name-only import separate from both namesakes.
          const people = new Map<number | string, { person: string; personId: number | null; personEvents: PlanningCrewEvent[] }>();
          const group = (person: string, personId: number | null) => {
            const key = personId ?? person;
            const entry = people.get(key) ?? { person, personId, personEvents: [] as PlanningCrewEvent[] };
            people.set(key, entry);
            return entry;
          };
          boardEvents.forEach(event => group(event.person, resolvePersonId(event)).personEvents.push(event));
          boardContent.rows.forEach(entry => group(entry.personName, entry.person.id));
          [...people.values()]
            .map(entry => {
              const { personId, personEvents } = entry;
              const linkedPerson = personId === null ? undefined : peopleById.get(personId);
              const boardRow = boardContent.rows.find(row => row.person.id === personId)?.boardRow;
              const hrFunction = linkedPerson?.functionLabel || boardRow?.functionLabel || '';
              const role = functionOrder.length ? planningFleetEffectiveFunction(personEvents, referenceDate, hrFunction)
                : hrFunction || personEvents[0]?.functionLabel || '';
              return { ...entry, linkedPerson, boardRow, role, period: planningCrewPeriod(personEvents, range) };
            })
            .sort((left, right) => comparePlanningFleetFunctions(left.role, right.role, functionOrder)
              || comparePlanningCrewPeriods(left.period, right.period)
              || comparePlanningPersonnelFunctions(left.role, right.role) || left.person.localeCompare(right.person, 'fr'))
            .forEach(({ person, personId, personEvents, linkedPerson, boardRow }) => {
              if (linkedPerson && !isPlanningPersonEmployedDuring(linkedPerson, employmentRange)) return;
              const isPendingBoardRow = Boolean(boardRow && options.pendingBoardRowIds?.has(boardRow.id));
              if (!personEvents.length && !isPendingBoardRow) return;
              const recordPrefix = `${vessel}|${board}|`;
              const hasAnyRecords = allEventRecordKeys.has(personId === null ? `${recordPrefix}name:${person}` : `${recordPrefix}id:${personId}`);
              const suffix = personId !== null && resolvePersonId({ person, personId: null }) !== personId ? `-${personId}` : '';
              rows.push({
                key: `${boardKey}-person-${safeKey(person)}${suffix}`,
                type: 'person',
                personId,
                vesselId: activeVesselId ?? boardRow?.vesselId ?? personEvents[0]?.vesselId ?? vesselRecord?.id ?? null,
                label: person,
                vessel,
                board,
                functionLabel: linkedPerson?.functionLabel || boardRow?.functionLabel || personEvents[0]?.functionLabel || '',
                boardRowId: boardRow?.id || null,
                hasAnyRecords,
                vesselKey,
                boardKey,
                events: personEvents.sort((left, right) => left.startsOn.localeCompare(right.startsOn)),
                projects: [],
              });
            });
        });
    });
  // A course belongs to a person across their watches. Never create a vessel
  // assignment to make an otherwise unassigned colleague visible.
  const trainings = planningTrainingsByPerson(overview.hrTrainings, range, filters);
  if (trainings.size) {
    const displayed = new Set<number>();
    for (const row of rows) {
      if (row.personId === null || !trainings.has(row.personId)) continue;
      row.hrTrainings = trainings.get(row.personId);
      displayed.add(row.personId);
    }
    if (!filters.vesselName) {
      for (const person of overview.people) {
        if (displayed.has(person.id) || !trainings.has(person.id)) continue;
        const label = formatPlanningPerson(person);
        if (filters.personName && label !== filters.personName) continue;
        rows.push({
          key: `hr-training-person-${person.id}`, type: 'person', personId: person.id, label,
          vessel: '', vesselKey: '', vesselId: null, board: '', boardKey: '', boardRowId: null,
          functionLabel: person.functionLabel, hasAnyRecords: true, events: [], projects: [],
          hrTrainings: trainings.get(person.id),
        });
      }
    }
  }
  return rows;
}

export function formatPlanningPerson(person: Pick<PlanningPerson, 'firstName' | 'lastName'>): string {
  return [person.firstName, person.lastName].filter(Boolean).join(' ');
}

export function getUnassignedPlanningPeople(
  overview: PlanningOverview,
  range: PlanningDateRange,
  filters: PlanningFilters,
  eventPool: PlanningCrewEvent[] = getAllPlanningCrewEvents(overview),
): PlanningPerson[] {
  const assigned = new Set(
    eventPool
      .filter(
        (event) =>
          rangesOverlap(event.startsOn, event.endsOn, range.start, range.end) &&
          normalizePlanningText(event.vessel) !== 'NAVIRENONRENSEIGNE',
      )
      .map((event) => normalizePlanningText(event.person)),
  );
  return overview.people.filter((person) => {
    const name = formatPlanningPerson(person);
    return (
      person.active &&
      isPlanningPersonEmployedDuring(person, range) &&
      (!filters.personName || name === filters.personName) &&
      !assigned.has(normalizePlanningText(name))
    );
  });
}

export type PlanningControlLevel = 'information' | 'warning' | 'blocking';

export type PlanningControlCode =
  | 'invalid_period'
  | 'inactive_person'
  | 'crew_unavailability'
  | 'crew_absence'
  | 'assignment_overlap'
  | 'training_overlap'
  | 'function_mismatch'
  | 'missing_qualification'
  | 'medical_unfit'
  | 'medical_restriction'
  | 'pending_validation';

export interface PlanningAssignmentCandidate {
  id: string;
  personId: number | null;
  person: string;
  vessel: string;
  functionLabel: string;
  status: string;
  startsOn: string;
  endsOn: string;
  startsAt?: string;
  endsAt?: string;
}

export interface PlanningControlResult {
  trainingConflict?: PlanningTrainingAlert;
  id: string;
  code: PlanningControlCode;
  level: PlanningControlLevel;
  title: string;
  detail: string;
  date: string;
  eventId: string;
  personId: number | null;
}

const DEFAULT_PLANNING_CONTROL_LEVELS: Record<PlanningControlCode, PlanningControlLevel> = {
  invalid_period: 'blocking',
  inactive_person: 'blocking',
  crew_unavailability: 'blocking',
  crew_absence: 'blocking',
  assignment_overlap: 'warning',
  training_overlap: 'warning',
  function_mismatch: 'information',
  missing_qualification: 'warning',
  medical_unfit: 'blocking',
  medical_restriction: 'warning',
  pending_validation: 'warning',
};

const ABSENCE_STATUS_TONES = new Set(['vacation', 'paternity-leave', 'sick']);
const UNAVAILABLE_STATUS_TONES = new Set(['rest', 'training']);
const DECK_FUNCTION_TOKENS = ['CAPITAINE', 'PONT', 'MATELOT', 'BOSCO', 'OFFICIER'];
const ENGINE_FUNCTION_TOKENS = ['MACHINE', 'MECANICIEN', 'CHEFMECANICIEN'];

function planningRuleLevel(
  overview: PlanningOverview,
  code: PlanningControlCode,
  effectiveOn: string,
): PlanningControlLevel | null {
  const configured = overview.rules.find((rule) => rule.code === code);
  if (!configured) return DEFAULT_PLANNING_CONTROL_LEVELS[code];
  if (!configured.active || configured.effectiveFrom > effectiveOn) return null;
  return configured.controlLevel;
}

function isSamePlanningPerson(
  left: Pick<PlanningAssignmentCandidate, 'personId' | 'person'>,
  right: Pick<PlanningCrewEvent, 'personId' | 'person'>,
): boolean {
  if (left.personId !== null && right.personId !== null) return left.personId === right.personId;
  return normalizePlanningText(left.person) === normalizePlanningText(right.person);
}

export function planningExpiredDocumentsForDate(
  documents: readonly PlanningHrDocumentRecord[],
  personId: number | null,
  workDate: string,
): PlanningHrDocumentRecord[] {
  if (personId === null) return [];
  return documents.filter((document) => {
    if (document.personId !== personId) return false;
    if (isPlanningDate(document.expiresOn)) return document.expiresOn < workDate;
    return normalizePlanningText(document.status).includes('EXPIRED');
  });
}

function controlResult(
  overview: PlanningOverview,
  candidate: PlanningAssignmentCandidate,
  code: PlanningControlCode,
  input: Omit<PlanningControlResult, 'code' | 'level' | 'eventId' | 'personId'>,
): PlanningControlResult | null {
  const level = planningRuleLevel(overview, code, candidate.startsOn || '9999-12-31');
  if (!level) return null;
  return { ...input, code, level, eventId: candidate.id, personId: candidate.personId };
}

export function evaluatePlanningAssignment(
  overview: PlanningOverview,
  candidate: PlanningAssignmentCandidate,
  eventPool: PlanningCrewEvent[] = getAllPlanningCrewEvents(overview),
): PlanningControlResult[] {
  const results: PlanningControlResult[] = [];
  const add = (result: PlanningControlResult | null) => {
    if (result) results.push(result);
  };

  if (!candidate.startsOn || !candidate.endsOn || candidate.endsOn < candidate.startsOn) {
    add(controlResult(overview, candidate, 'invalid_period', {
      id: `invalid-period-${candidate.id}`,
      title: 'Période incohérente',
      detail: 'La date de fin doit être postérieure ou égale à la date de début.',
      date: candidate.startsOn,
    }));
    return results;
  }

  const person = candidate.personId !== null
    ? overview.people.find((item) => item.id === candidate.personId)
    : overview.people.find((item) => normalizePlanningText(formatPlanningPerson(item)) === normalizePlanningText(candidate.person));
  if (person && !isPlanningPersonEmployedDuring(person, { start: candidate.startsOn, end: candidate.endsOn })) {
    add(controlResult(overview, candidate, 'inactive_person', {
      id: `inactive-person-${candidate.id}-${person.id}`,
      title: 'Marin indisponible administrativement',
      detail: `La période d'emploi de ${formatPlanningPerson(person)} ne couvre pas toute la période sélectionnée.`,
      date: candidate.startsOn,
    }));
  }

  eventPool.forEach((event) => {
    if (event.id === candidate.id || !isSamePlanningPerson(candidate, event)) return;
    if (!rangesOverlap(event.startsOn, event.endsOn, candidate.startsOn, candidate.endsOn)) return;

    const overlapDate = event.startsOn > candidate.startsOn ? event.startsOn : candidate.startsOn;
    const candidateTone = planningStatusTone(candidate.status);
    const eventTone = planningStatusTone(event.status);
    if (
      ['sea', 'shore'].includes(candidateTone)
      && ['sea', 'shore'].includes(eventTone)
      && normalizePlanningText(event.vessel) !== normalizePlanningText(candidate.vessel)
    ) {
      const pair = [candidate.id, event.id].sort().join('-');
      add(controlResult(overview, candidate, 'assignment_overlap', {
        id: `assignment-overlap-${pair}`,
        title: 'Double affectation',
        detail: `${candidate.person} est également affecté au ${event.vessel} le ${formatPlanningDate(overlapDate)}.`,
        date: overlapDate,
      }));
    }

    if (['sea', 'shore'].includes(candidateTone) && ABSENCE_STATUS_TONES.has(eventTone)) {
      add(controlResult(overview, candidate, 'crew_absence', {
        id: `crew-absence-${candidate.id}-${event.id}`,
        title: 'Absence sur la période',
        detail: `${candidate.person} est déclaré « ${planningStatusDisplayLabel(event.status)} » du ${formatPlanningDate(event.startsOn)} au ${formatPlanningDate(event.endsOn)}.`,
        date: overlapDate,
      }));
    } else if (['sea', 'shore'].includes(candidateTone) && UNAVAILABLE_STATUS_TONES.has(eventTone)) {
      add(controlResult(overview, candidate, 'crew_unavailability', {
        id: `crew-unavailability-${candidate.id}-${event.id}`,
        title: 'Indisponibilité sur la période',
        detail: `${candidate.person} est déclaré « ${planningStatusDisplayLabel(event.status)} » du ${formatPlanningDate(event.startsOn)} au ${formatPlanningDate(event.endsOn)}.`,
        date: overlapDate,
      }));
    }
  });

  if (person?.functionLabel && candidate.functionLabel) {
    const expected = normalizePlanningText(person.functionLabel);
    const assigned = normalizePlanningText(candidate.functionLabel);
    if (expected && assigned && !expected.includes(assigned) && !assigned.includes(expected)) {
      add(controlResult(overview, candidate, 'function_mismatch', {
        id: `function-mismatch-${candidate.id}-${person.id}`,
        title: 'Fonction à confirmer',
        detail: `Fonction RH : ${person.functionLabel} · fonction planifiée : ${candidate.functionLabel}.`,
        date: candidate.startsOn,
      }));
    }
  }

  if (person && candidate.functionLabel) {
    const assignedFunction = normalizePlanningText(candidate.functionLabel);
    const needsDeckQualification = DECK_FUNCTION_TOKENS.some((token) => assignedFunction.includes(token));
    const needsEngineQualification = ENGINE_FUNCTION_TOKENS.some((token) => assignedFunction.includes(token));
    if ((needsDeckQualification && !person.deckCertificateLabel) || (needsEngineQualification && !person.engineCertificateLabel)) {
      add(controlResult(overview, candidate, 'missing_qualification', {
        id: `missing-qualification-${candidate.id}-${person.id}`,
        title: 'Qualification manquante',
        detail: `${candidate.functionLabel} requiert une qualification ${needsEngineQualification ? 'machine' : 'pont'} renseignée dans le dossier RH.`,
        date: candidate.startsOn,
      }));
    }
  }

  overview.hrDocuments.filter((document) => document.personId === candidate.personId).forEach((document) => {
    const documentKey = normalizePlanningText(document.status);

    if (document.medicalUnfit) {
      add(controlResult(overview, candidate, 'medical_unfit', {
        id: `medical-unfit-${candidate.id}-${document.id}`,
        title: 'Inaptitude médicale active',
        detail: `${document.title} signale une inaptitude médicale. L'affectation doit être revue.`,
        date: candidate.startsOn,
      }));
    }
    if (document.medicalRestriction) {
      add(controlResult(overview, candidate, 'medical_restriction', {
        id: `medical-restriction-${candidate.id}-${document.id}`,
        title: 'Restriction médicale',
        detail: document.medicalRestriction,
        date: candidate.startsOn,
      }));
    }
    if (document.requiresCaptainValidation && documentKey.includes('PENDING')) {
      add(controlResult(overview, candidate, 'pending_validation', {
        id: `pending-validation-${candidate.id}-${document.id}`,
        title: 'Document en attente de validation',
        detail: `${document.title} doit encore être validé par le capitaine.`,
        date: candidate.startsOn,
      }));
    }
  });

  const levelRank: Record<PlanningControlLevel, number> = { blocking: 0, warning: 1, information: 2 };
  return results.sort((left, right) => levelRank[left.level] - levelRank[right.level] || left.date.localeCompare(right.date));
}

export type PlanningTrainingAlert = { training: PlanningHrTraining; vessel: string; person: string };

// Keep training warnings out of the generic assignment conflict resolver.
// One warning per course and ship, even for adjacent imported daily records.
function trainingOverlapControls(overview: PlanningOverview, eventPool: PlanningCrewEvent[], range?: PlanningDateRange): PlanningControlResult[] {
  if (!overview.hrTrainings?.length) return [];
  const trainings = planningTrainingsByPerson(overview.hrTrainings, range);
  const { resolvePersonId } = planningPersonLookup(overview.people);
  const assignments = new Map<number, PlanningCrewEvent[]>();
  for (const event of eventPool) {
    if (event.kind === 'annualReview' || event.confirmationStatus === 'cancelled') continue;
    const personId = resolvePersonId(event);
    if (personId === null || !trainings.has(personId)) continue;
    const events = assignments.get(personId) ?? [];
    events.push(event);
    assignments.set(personId, events);
  }
  const controls = new Map<string, PlanningControlResult>();
  const vessels = planningVesselsByName(overview.vessels);
  for (const [personId, courses] of trainings) {
    const events = assignments.get(personId);
    if (!events) continue;
    for (const course of courses) {
      const firstDay = range && range.start > course.startsOn ? range.start : course.startsOn;
      const lastDay = range && range.end < course.endsOn ? range.end : course.endsOn;
      for (const event of events) {
        const start = firstDay > event.startsOn ? firstDay : event.startsOn;
        const end = lastDay < event.endsOn ? lastDay : event.endsOn;
        if (start > end) continue;
        const vesselKey = event.vesselId ?? vessels.get(event.vessel)?.id ?? normalizePlanningText(event.vessel);
        const id = `training-overlap-${course.id}-${vesselKey}`;
        const previous = controls.get(id);
        for (let date = start; date <= end && (!previous || date < previous.date); date = addPlanningDays(date, 1)) {
          if (!planningEventAtSeaOn(event, date, events)) {
            if (date === end) break;
            continue;
          }
          const title = course.title === 'Formation' ? '' : ` « ${course.title} »`;
          const vessel = event.vessel ? ` sur ${event.vessel}` : '';
          controls.set(id, {
            id, code: 'training_overlap', level: DEFAULT_PLANNING_CONTROL_LEVELS.training_overlap, eventId: event.id, personId, date,
            title: 'Formation et affectation en mer',
            trainingConflict: { training: course, vessel: event.vessel, person: event.person },
            detail: `${event.person} est en formation${title} pendant son affectation en mer${vessel}.`,
          });
          break;
        }
      }
    }
  }
  return [...controls.values()];
}

export function buildPlanningControlCenter(
  overview: PlanningOverview,
  eventPool: PlanningCrewEvent[] = getAllPlanningCrewEvents(overview),
  trainingRange?: PlanningDateRange,
): PlanningControlResult[] {
  const unique = new Map<string, PlanningControlResult>();
  for (const control of trainingOverlapControls(overview, eventPool, trainingRange)) unique.set(control.id, control);
  const eventsByPerson = new Map<string, PlanningCrewEvent[]>();
  eventPool.forEach((event) => {
    const key = normalizePlanningText(event.person);
    eventsByPerson.set(key, [...(eventsByPerson.get(key) || []), event]);
  });
  eventPool.forEach((event) => {
    evaluatePlanningAssignment(overview, {
      id: event.id,
      personId: event.personId,
      person: event.person,
      vessel: event.vessel,
      functionLabel: event.functionLabel,
      status: event.status,
      startsOn: event.startsOn,
      endsOn: event.endsOn,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
    }, eventsByPerson.get(normalizePlanningText(event.person)) || []).forEach((result) => unique.set(result.id, result));
  });
  const levelRank: Record<PlanningControlLevel, number> = { blocking: 0, warning: 1, information: 2 };
  return [...unique.values()].sort(
    (left, right) => levelRank[left.level] - levelRank[right.level] || left.date.localeCompare(right.date) || left.title.localeCompare(right.title, 'fr'),
  );
}

export function hasBlockingPlanningControls(results: PlanningControlResult[]): boolean {
  return results.some((result) => result.level === 'blocking');
}

export interface PlanningExportRow {
  date: string;
  person: string;
  worked: string;
  status: string;
  functionLabel: string;
  vessel: string;
  watchGroup: string;
  comments: string;
  source: string;
}

export function buildPlanningExportRows(
  overview: PlanningOverview,
  personName: string,
  range: PlanningDateRange,
): PlanningExportRow[] {
  const personKey = normalizePlanningText(personName);
  const rows: PlanningExportRow[] = [];
  getAllPlanningCrewEvents(overview)
    .filter((event) => normalizePlanningText(event.person) === personKey && rangesOverlap(event.startsOn, event.endsOn, range.start, range.end))
    .forEach((event) => {
      const start = event.startsOn < range.start ? range.start : event.startsOn;
      const end = event.endsOn > range.end ? range.end : event.endsOn;
      for (let date = start; date <= end; date = addPlanningDays(date, 1)) {
        rows.push({
          date,
          person: event.person,
          worked: normalizePlanningStatus(event.dailyStatuses?.[date] || event.status) === 'En Mer' ? 'Oui' : 'Non',
          status: normalizePlanningStatus(event.dailyStatuses?.[date] || event.status),
          functionLabel: planningEventFunctionOnDate(event, date),
          vessel: event.vessel,
          watchGroup: event.board,
          comments: event.dailyNotes?.[date] ?? event.comments,
          source: event.sourceLabel,
        });
      }
    });
  return rows.sort((left, right) => left.date.localeCompare(right.date) || left.vessel.localeCompare(right.vessel, 'fr'));
}

function durationLabel(days: number): string {
  const absolute = Math.abs(days);
  if (absolute < 31) return `${absolute} j`;
  const months = Math.floor(absolute / 30.44);
  const remainder = Math.round(absolute - months * 30.44);
  return `${months} mois${remainder ? ` ${remainder} j` : ''}`;
}

function expiryAlert(date: string, today: string, horizon: string): Pick<PlanningAlert, 'date' | 'days' | 'statusLabel' | 'tone'> | null {
  if (!date) return null;
  // PostgreSQL accepts years longer than four digits. Do not compare them
  // lexically or infer a replacement date for a regulatory deadline.
  if (!isPlanningDate(date)) return { date, days: null, statusLabel: 'Date à vérifier', tone: 'warning' };
  if (date > horizon) return null;
  const days = daysBetween(today, date);
  return {
    date, days,
    statusLabel: days < 0 ? `expiré depuis ${durationLabel(days)}` : `expire dans ${durationLabel(days)}`,
    tone: days < 0 ? 'danger' : 'warning',
  };
}

function compareAlerts(left: PlanningAlert, right: PlanningAlert): number {
  return (left.days ?? Infinity) - (right.days ?? Infinity) || left.title.localeCompare(right.title, 'fr');
}

export function buildPlanningCertificateAlerts(overview: PlanningOverview, today: string): PlanningAlert[] {
  const horizon = addPlanningDays(today, 90);
  return overview.certificates.flatMap((certificate) => {
    const expiry = expiryAlert(certificate.expiresOn, today, horizon);
    return expiry ? [{
      ...expiry, id: `certificate-${certificate.id}`, title: certificate.title,
      subtitle: 'Alarme échéance', vesselName: certificate.vesselName,
    }] : [];
  }).sort(compareAlerts);
}

export function buildPlanningHrAlerts(overview: PlanningOverview, today: string, controls: PlanningControlResult[] = []): PlanningAlert[] {
  const horizon = addPlanningDays(today, 90);
  const activeIds = new Set(overview.people.filter((person) => person.active).map((person) => person.id));
  const documents = overview.hrDocuments.flatMap((document) => {
    if (document.personId === null || !activeIds.has(document.personId)) return [];
    const expiry = expiryAlert(document.expiresOn, today, horizon);
    return expiry ? [{
      ...expiry, id: `hr-${document.id}`, title: document.personName || document.title, subtitle: document.title,
    }] : [];
  });
  const trainings = controls.filter(control => control.code === 'training_overlap').map(control => ({
    id: control.id, title: control.title, subtitle: control.detail, date: control.date,
    trainingConflict: control.trainingConflict,
    days: daysBetween(today, control.date), statusLabel: 'Conflit', tone: 'warning' as const,
  }));
  return [...trainings, ...documents].sort(compareAlerts);
}

export function getBillablePlanningProjects(overview: PlanningOverview, year: number): PlanningProjectRecord[] {
  const range = { start: `${year}-01-01`, end: `${year}-12-31` };
  return overview.projects.filter(
    (project) =>
      !isPlanningOutOfProject(project) &&
      !project.cancelledAt &&
      !project.catalogProjectBillingExcluded &&
      project.startsOn &&
      rangesOverlap(project.startsOn, project.endsOn || project.startsOn, range.start, range.end) &&
      normalizePlanningText(project.status) === 'VALIDE',
  );
}
