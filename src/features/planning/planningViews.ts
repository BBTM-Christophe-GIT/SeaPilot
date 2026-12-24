import { rangesOverlap } from './planningDates';
import { planningTrainingsByPerson, type PlanningHrTraining } from './planningHrTrainings';
import { comparePlanningCrewPeriods, planningCrewPeriod } from './planningCrewOrder';
import { compareCrewNames, crewFunctionRank, DEFAULT_CREW_PREFERENCES, formatCrewName, type CrewDisplayPreferences } from './planningCrewPreferences';
import {
  getAllPlanningCrewEvents,
  isPlanningPersonEmployedDuring,
  isSedentaryPlanningFunction,
  formatPlanningPerson,
  normalizePlanningStatus,
  normalizePlanningText,
  hasPlanningPaternityFilter,
  planningPaternityEventMatchesFilters,
  planningPersonLookup,
  planningVesselsByName,
  type PlanningCrewEvent,
  type PlanningDateRange,
  type PlanningFilters,
} from './planningModel';
import type {
  PlanningConfirmationStatus,
  PlanningAssignmentRecord,
  PlanningDayRecord,
  PlanningFleetEventType,
  PlanningOverview,
  PlanningProjectRecord,
  PlanningVessel,
} from './planningQueries';
import { PLANNING_ASSIGNMENT_NOTE_SOURCE, PLANNING_VESSEL_LOCATION_SOURCE } from './planningQueries';

export type PlanningPerspective = 'fleet' | 'projects' | 'crew';
export type PlanningCrewGrouping = 'people' | 'teams';

/** Select today's posting, never an old or future assignment. A manual fleet
 * selection is handled by the page and takes precedence over this default. */
export function defaultPlanningVesselName(overview: PlanningOverview, personId: number | null, date: string): string {
  if (personId === null) return '';
  const vessels = new Map(overview.vessels.filter((vessel) => vessel.active).map((vessel) => [vessel.id, vessel.name]));
  const day = overview.days.filter((item) => item.personId === personId && item.workDate === date
    && item.sourceLabel !== PLANNING_ASSIGNMENT_NOTE_SOURCE && item.sourceLabel !== PLANNING_VESSEL_LOCATION_SOURCE)
    .sort((left, right) => right.id - left.id)[0];
  if (day) return normalizePlanningStatus(day.sailorStatus || day.dayStatus) === 'En Mer'
    ? vessels.get(day.vesselId ?? -1) || '' : '';
  const assignment = overview.assignments.filter((item) =>
    (item.crewPersonId === personId || item.captainPersonId === personId)
    && item.startsOn <= date && item.endsOn >= date
    && item.confirmationStatus !== 'cancelled' && vessels.has(item.vesselId)
    && normalizePlanningStatus(item.statusLabel) === 'En Mer',
  ).sort((left, right) => Number(right.crewPersonId === personId) - Number(left.crewPersonId === personId)
    || Number(right.confirmationStatus === 'confirmed') - Number(left.confirmationStatus === 'confirmed')
    || right.startsOn.localeCompare(left.startsOn) || right.id - left.id)[0];
  if (assignment) return vessels.get(assignment.vesselId) || '';
  const period = overview.periods.filter((item) => item.personId === personId
    && item.startsOn <= date && item.endsOn >= date
    && normalizePlanningStatus(item.sailorStatus) === 'En Mer',
  ).sort((left, right) => right.startsOn.localeCompare(left.startsOn) || right.id - left.id)[0];
  return vessels.get(period?.vesselId ?? -1) || '';
}

export interface PlanningFleetLane {
  key: string;
  vesselId: number | null;
  label: string;
  detail: string;
  vessel: string;
  projects: PlanningProjectRecord[];
  assignments: PlanningAssignmentRecord[];
  locations: PlanningDayRecord[];
}

export interface PlanningCrewLane {
  hrTrainings?: PlanningHrTraining[];
  trainingSourceEvents?: PlanningCrewEvent[];
  key: string;
  label: string;
  detail: string;
  personId: number | null;
  vesselId?: number | null;
  vessel: string;
  watchGroup: string;
  functionLabel?: string;
  events: PlanningCrewEvent[];
}

export interface PlanningEventMutation {
  vesselId: number;
  vesselName: string;
  startsOn: string;
  endsOn: string;
  startsAt?: string;
  endsAt?: string;
  statusLabel: string;
  confirmationStatus: PlanningConfirmationStatus;
  functionLabel: string;
  watchGroup: string;
  comments: string;
}

const FLEET_EVENT_LABELS: Record<PlanningFleetEventType, string> = {
  operation: 'Opération',
  transit: 'Transit',
  maintenance: 'Maintenance',
  unavailability: 'Indisponibilité',
};

const CONFIRMATION_LABELS: Record<PlanningConfirmationStatus, string> = {
  provisional: 'Provisoire',
  confirmed: 'Confirmée',
  cancelled: 'Annulée',
};

export function planningFleetEventTypeLabel(type: PlanningFleetEventType): string {
  return FLEET_EVENT_LABELS[type];
}

export function planningConfirmationLabel(status: PlanningConfirmationStatus): string {
  return CONFIRMATION_LABELS[status];
}

export function planningCrewEventType(event: Pick<PlanningCrewEvent, 'status' | 'kind'>): string {
  if (event.kind === 'annualReview') return 'annual_review';
  const status = normalizePlanningStatus(event.status);
  if (status === 'Repos') return 'rest';
  if (status === 'Vacance') return 'leave';
  if (status === 'Congés Paternité') return 'paternity_leave';
  if (status === 'RTT') return 'rtt';
  if (status === 'Formation') return 'training';
  if (status === 'Arrêt de travail') return 'unavailability';
  return 'assignment';
}

export function planningCrewEventTypeLabel(type: string): string {
  return {
    assignment: 'Embarquement / affectation',
    rest: 'Repos',
    leave: 'Congés',
    paternity_leave: 'Congés Paternité',
    rtt: 'RTT',
    training: 'Formation',
    unavailability: 'Indisponibilité',
    annual_review: 'Entretien professionnel',
  }[type] || type;
}

function normalizedEquals(left: string, right: string): boolean {
  return normalizePlanningText(left) === normalizePlanningText(right);
}

function crewStatusEquals(left: string, right: string): boolean {
  const leftStatus = normalizePlanningStatus(left);
  const rightStatus = normalizePlanningStatus(right);
  return leftStatus === 'Congés Paternité' || rightStatus === 'Congés Paternité'
    ? leftStatus === rightStatus : normalizedEquals(left, right);
}

function projectMatchesFilters(project: PlanningProjectRecord, filters: PlanningFilters): boolean {
  return (
    (!filters.vesselName || (project.vesselNames || [project.primaryVesselName, project.secondaryVesselName]).includes(filters.vesselName))
    && (!filters.eventType || project.eventType === filters.eventType)
    && (!filters.status || normalizedEquals(project.status, filters.status))
    && (!filters.responsible || project.responsibleName === filters.responsible)
  );
}

function crewEventMatchesStatusAndType(event: PlanningCrewEvent, filters: PlanningFilters, range: PlanningDateRange): boolean {
  return hasPlanningPaternityFilter(filters)
    ? planningPaternityEventMatchesFilters(event, filters, range)
    : (!filters.eventType || planningCrewEventType(event) === filters.eventType)
      && (!filters.status || crewStatusEquals(event.status, filters.status) || event.confirmationStatus === filters.status);
}

function vesselDetail(vessel: PlanningVessel | undefined): string {
  if (!vessel) return 'Navire historique';
  return vessel.acronym || 'Navire actif';
}

export function buildPlanningProjectLanes(
  overview: PlanningOverview,
  range: PlanningDateRange,
  filters: PlanningFilters,
): PlanningFleetLane[] {
  const lanes = buildPlanningFleetLanes({ ...overview, assignments: [], days: [] }, range, filters, []);
  const lanesByVessel = new Map(lanes.map((lane) => [lane.vessel, lane]));
  overview.vessels.filter((vessel) => vessel.active).forEach((vessel) => {
    if (lanesByVessel.has(vessel.name)) return;
    lanesByVessel.set(vessel.name, {
      key: `fleet-${vessel.id}`,
      vesselId: vessel.id,
      label: vessel.name,
      detail: vesselDetail(vessel),
      vessel: vessel.name,
      projects: [],
      assignments: [],
      locations: [],
    });
  });
  return [...lanesByVessel.values()]
    .filter((lane) => !filters.vesselName || lane.vessel === filters.vesselName)
    .sort((left, right) => (
      Number(normalizePlanningText(right.vessel).includes('ARMEMENT')) - Number(normalizePlanningText(left.vessel).includes('ARMEMENT'))
      || left.label.localeCompare(right.label, 'fr')
    ));
}

export function buildPlanningFleetLanes(
  overview: PlanningOverview,
  range: PlanningDateRange,
  filters: PlanningFilters,
  eventPool: PlanningCrewEvent[] = getAllPlanningCrewEvents(overview),
  includeEmptyVessels = false,
  pendingBoardRowIds?: ReadonlySet<number>,
): PlanningFleetLane[] {
  const uniqueProjects = [...new Map(overview.projects.map((project) => [
    `${project.id}:${(project.vesselIds || [project.primaryVesselId, project.secondaryVesselId]).join(',')}:${project.startsOn}:${project.endsOn}`,
    project,
  ])).values()];
  const projects = uniqueProjects.filter((project) => (
    project.startsOn
    && rangesOverlap(project.startsOn, project.endsOn || project.startsOn, range.start, range.end)
    && projectMatchesFilters(project, filters)
  ));
  const paternityFilter = hasPlanningPaternityFilter(filters);
  const { matchesPerson } = planningPersonLookup(overview.people, filters.personName);
  const effectiveAssignments = new Map(eventPool.filter((event) => event.kind === 'assignment').map((event) => [event.assignmentId, event]));
  const assignments = overview.assignments.filter((assignment) => (
    assignment.confirmationStatus !== 'cancelled'
    && rangesOverlap(assignment.startsOn, assignment.endsOn, range.start, range.end)
    && (!filters.vesselName || assignment.vesselName === filters.vesselName)
    && matchesPerson({ person: assignment.crewName, personId: assignment.crewPersonId })
    && (paternityFilter
      ? Boolean(effectiveAssignments.get(assignment.id) && planningPaternityEventMatchesFilters(effectiveAssignments.get(assignment.id)!, filters, range))
      : (!filters.eventType || filters.eventType === 'assignment')
        && (!filters.status || crewStatusEquals(assignment.statusLabel, filters.status) || assignment.confirmationStatus === filters.status))
    && (!filters.responsible || assignment.captainName === filters.responsible)
  ));
  const locations = overview.days.filter((day) => (
    day.sourceLabel === PLANNING_VESSEL_LOCATION_SOURCE
    && day.workDate >= range.start
    && day.workDate <= range.end
    && (!filters.vesselName || day.vesselName === filters.vesselName)
  ));
  const vesselNames = new Set(
    [
      ...(!filters.eventType && !filters.status && !filters.responsible ? (overview.boardRows || []).flatMap((row) => {
        if (!pendingBoardRowIds?.has(row.id)) return [];
        const vessel = overview.vessels.find((item) => item.id === row.vesselId);
        const person = overview.people.find((item) => item.id === row.personId);
        return vessel && person && (!filters.vesselName || vessel.name === filters.vesselName)
          && (!filters.personName || formatPlanningPerson(person) === filters.personName) ? [vessel.name] : [];
      }) : []),
      ...(!filters.personName ? (overview.genericCrewRows || []).flatMap((row) => {
        const vessel = overview.vessels.find((item) => item.id === row.vesselId);
        return vessel && (!filters.vesselName || vessel.name === filters.vesselName) ? [vessel.name] : [];
      }) : []),
      ...(includeEmptyVessels && !filters.personName ? overview.vessels
        .filter((vessel) => vessel.active && (!filters.vesselName || vessel.name === filters.vesselName))
        .map((vessel) => vessel.name) : []),
      ...eventPool
      .filter((event) => (
        event.confirmationStatus !== 'cancelled'
        && rangesOverlap(event.startsOn, event.endsOn, range.start, range.end)
        && (!filters.vesselName || event.vessel === filters.vesselName)
        && matchesPerson(event)
      ))
      .map((event) => event.vessel)
      .filter(Boolean),
      ...projects.flatMap((project) => (
        project.vesselNames || [project.primaryVesselName, project.secondaryVesselName]
      )).filter(Boolean),
    ],
  );
  const vesselsByName = planningVesselsByName(overview.vessels);

  return [...vesselNames]
    .sort((left, right) => left.localeCompare(right, 'fr'))
    .map((vesselName) => {
      const vessel = vesselsByName.get(vesselName);
      return {
        key: `fleet-${vessel?.id || normalizePlanningText(vesselName)}`,
        vesselId: vessel?.id || null,
        label: vesselName,
        detail: vesselDetail(vessel),
        vessel: vesselName,
        projects: projects.filter((project) => (
          project.vesselNames || [project.primaryVesselName, project.secondaryVesselName]
        ).includes(vesselName)),
        assignments: assignments.filter((assignment) => assignment.vesselName === vesselName),
        locations: locations.filter((location) => location.vesselName === vesselName),
      };
    });
}

export function buildPlanningCrewLanes(
  overview: PlanningOverview,
  range: PlanningDateRange,
  filters: PlanningFilters,
  grouping: PlanningCrewGrouping,
  eventPool: PlanningCrewEvent[] = getAllPlanningCrewEvents(overview),
  preferences: CrewDisplayPreferences = DEFAULT_CREW_PREFERENCES,
): PlanningCrewLane[] {
  const peopleById = new Map(overview.people.map((person) => [person.id, person]));
  const { resolvePersonId, matchesPerson } = planningPersonLookup(overview.people, filters.personName);
  const trainings = planningTrainingsByPerson(overview.hrTrainings, range, filters);
  const trainingSources = new Map<number, PlanningCrewEvent[]>();
  const vesselsByName = planningVesselsByName(overview.vessels);
  const events = eventPool.filter((event) => event.confirmationStatus !== 'cancelled'
    && rangesOverlap(event.startsOn, event.endsOn, range.start, range.end)
    && (!filters.vesselName || event.vessel === filters.vesselName)
    && matchesPerson(event)
    && (!filters.responsible || event.responsible === filters.responsible))
    .map((event) => {
      const vessel = vesselsByName.get(event.vessel);
      return event.vesselId === null && vessel ? { ...event, vesselId: vessel.id } : event;
    });
  const groups = new Map<string, PlanningCrewLane>();
  events.forEach((event) => {
    const personId = resolvePersonId(event);
    // Keep the source before applying the Formation filter so a hidden duty
    // can still report a conflict on the selected ship.
    if ((filters.status || filters.eventType) && personId !== null && trainings.has(personId)) {
      const sources = trainingSources.get(personId) ?? [];
      sources.push(event);
      trainingSources.set(personId, sources);
    }
    if (!crewEventMatchesStatusAndType(event, filters, range)) return;
    const person = personId !== null ? peopleById.get(personId) : undefined;
    const key = personId !== null ? `person-${personId}` : `person-name-${normalizePlanningText(event.person)}`;
    const lane = groups.get(key) || { key, label: person ? formatCrewName(person, preferences.nameFormat) : event.person,
      detail: person?.functionLabel || event.functionLabel, personId,
      vesselId: event.vesselId, vessel: event.vessel, watchGroup: event.board,
      functionLabel: person?.functionLabel || event.functionLabel, events: [] };
    lane.events.push(event);
    groups.set(key, lane);
  });
  // Empty days still debit the counter, including a month with no assignment.
  if (!filters.vesselName && !filters.eventType && !filters.status && !filters.responsible) {
    overview.people.filter((person) => (person.active || Boolean(person.departedOn)) && Boolean(person.functionLabel)
      && isPlanningPersonEmployedDuring(person, range)
      && !isSedentaryPlanningFunction(person.functionLabel)
      && (!filters.personName || filters.personName === formatPlanningPerson(person))).forEach((person) => {
      const key = `person-${person.id}`;
      if (!groups.has(key)) groups.set(key, { key, label: formatCrewName(person, preferences.nameFormat), detail: person.functionLabel,
        personId: person.id, vesselId: null, vessel: '', watchGroup: '', functionLabel: person.functionLabel, events: [] });
    });
  }
  for (const [personId, hrTrainings] of trainings) {
    const person = peopleById.get(personId);
    if (!person || (filters.personName && filters.personName !== formatPlanningPerson(person))) continue;
    const key = `person-${personId}`;
    const lane = groups.get(key);
    const trainingSourceEvents = trainingSources.get(personId);
    if (lane) {
      lane.hrTrainings = hrTrainings;
      lane.trainingSourceEvents = trainingSourceEvents;
      continue;
    }
    // Filtering by Formation can remove the assignment that links the person
    // to the chosen vessel. Preserve the link without displaying that event.
    const context = filters.vesselName ? trainingSourceEvents?.[0] : undefined;
    if (filters.vesselName && !context) continue;
    groups.set(key, { key, label: formatCrewName(person, preferences.nameFormat), detail: person.functionLabel,
      personId, vesselId: context?.vesselId ?? null, vessel: context?.vessel || '', watchGroup: context?.board || '',
      functionLabel: person.functionLabel, events: [], hrTrainings, trainingSourceEvents });
  }
  const periodsByLane = new Map([...groups.values()].map((lane) => [lane.key, planningCrewPeriod(lane.events, range)]));
  return [...groups.values()].map((lane) => ({ ...lane,
    detail: [grouping === 'teams' ? lane.watchGroup || 'Sans équipe' : lane.functionLabel,
      ...new Set(lane.events.map((event) => event.vessel).filter(Boolean))].filter(Boolean).join(' · '),
  })).sort((left, right) => (preferences.sortOrder === 'period'
    ? comparePlanningCrewPeriods(periodsByLane.get(left.key) || null, periodsByLane.get(right.key) || null) : 0)
    || (grouping === 'teams' ? left.watchGroup.localeCompare(right.watchGroup, 'fr') : 0)
    || (preferences.sortOrder === 'function' ? crewFunctionRank(left.functionLabel || '') - crewFunctionRank(right.functionLabel || '') : 0)
    || compareCrewNames(
      peopleById.get(left.personId ?? -1) || { firstName: '', lastName: left.label },
      peopleById.get(right.personId ?? -1) || { firstName: '', lastName: right.label },
    )
    || left.key.localeCompare(right.key, 'fr', { numeric: true }));
}

export function patchPlanningEvent(
  overview: PlanningOverview,
  event: PlanningCrewEvent,
  mutation: PlanningEventMutation,
): PlanningOverview {
  const id = Number(event.id.split('-').pop());
  if (event.kind === 'assignment') {
    return {
      ...overview,
      assignments: overview.assignments.map((assignment) => assignment.id === id ? {
        ...assignment,
        vesselId: mutation.vesselId,
        vesselName: mutation.vesselName,
        startsOn: mutation.startsOn,
        endsOn: mutation.endsOn,
        startsAt: mutation.startsAt || assignment.startsAt,
        endsAt: mutation.endsAt || assignment.endsAt,
        assignmentRole: mutation.functionLabel,
        statusLabel: mutation.statusLabel,
        confirmationStatus: mutation.confirmationStatus,
        watchGroup: mutation.watchGroup,
        comments: mutation.comments,
      } : assignment),
    };
  }
  if (event.kind === 'period') {
    return {
      ...overview,
      periods: overview.periods.map((period) => period.id === id ? {
        ...period,
        vesselId: mutation.vesselId,
        vesselName: mutation.vesselName,
        startsOn: mutation.startsOn,
        endsOn: mutation.endsOn,
        functionLabel: mutation.functionLabel,
        sailorStatus: mutation.statusLabel,
        watchGroup: mutation.watchGroup,
        comments: mutation.comments,
      } : period),
    };
  }
  return {
    ...overview,
    days: overview.days.map((day) => day.id === id ? {
      ...day,
      vesselId: mutation.vesselId,
      vesselName: mutation.vesselName,
      workDate: mutation.startsOn,
      departureOn: mutation.startsOn,
      disembarkOn: mutation.endsOn,
      functionLabel: mutation.functionLabel,
      sailorStatus: mutation.statusLabel,
      watchGroup: mutation.watchGroup,
      comments: mutation.comments,
    } : day),
  };
}

export function removePlanningEvent(overview: PlanningOverview, event: PlanningCrewEvent): PlanningOverview {
  const id = Number(event.id.split('-').pop());
  if (event.kind === 'assignment') return { ...overview, assignments: overview.assignments.filter((item) => item.id !== id) };
  if (event.kind === 'period') return { ...overview, periods: overview.periods.filter((item) => item.id !== id) };
  return { ...overview, days: overview.days.filter((item) => item.id !== id) };
}

export function replacePlanningProject(overview: PlanningOverview, project: PlanningProjectRecord): PlanningOverview {
  return {
    ...overview,
    projects: overview.projects.some((item) => item.id === project.id)
      ? overview.projects.map((item) => item.id === project.id ? project : item)
      : [...overview.projects, project],
  };
}
