import { describe, expect, it } from 'vitest';
import {
  addPlanningDays,
  buildPlanningCertificateAlerts,
  buildPlanningControlCenter,
  buildPlanningCrewRows,
  buildPlanningHrAlerts,
  buildPlanningTimeline,
  buildPlanningExportRows,
  evaluatePlanningAssignment,
  hasBlockingPlanningControls,
  getAllPlanningCrewEvents,
  getUnassignedPlanningPeople,
  getBillablePlanningProjects,
  isPlanningPersonEmployedDuring,
  isSedentaryPlanningFunction,
  normalizePlanningStatus,
  planningEventAtSeaOn,
  planningExpiredDocumentsForDate,
  planningReferenceMonthLabel,
  planningReferenceMonthRange,
  planningStatusDisplayLabel,
  planningStatusTone,
  projectStatusTone,
  timelineRange,
} from './planningModel';
import { getPlanningConflicts, getPlanningConflictEventIds } from './planningOverlap';
import { PLANNING_OUT_OF_PROJECT_SOURCE } from './planningOutOfProject';
import { planningCrewEventType } from './planningViews';
import type { PlanningAssignmentRecord, PlanningOverview } from './planningQueries';

const overview: PlanningOverview = {
  vessels: [{ id: 1, name: 'GOURY', acronym: 'GRY', active: true }],
  people: [
    { id: 1, firstName: 'Anne', lastName: 'CAPITAINE', functionLabel: 'Capitaine', gradeLabel: '', roleLabel: '', contractType: 'CDI', hiredOn: '2020-01-01', departedOn: '', active: true },
    { id: 2, firstName: 'Marc', lastName: 'LIBRE', functionLabel: 'Matelot', gradeLabel: '', roleLabel: '', contractType: 'CDI', hiredOn: '2024-01-01', departedOn: '', active: true },
  ],
  assignments: [],
  days: [],
  periods: [{ id: 10, personId: 1, vesselId: 1, crewName: 'Anne CAPITAINE', vesselName: 'GOURY', watchGroup: 'Bordée 1', functionLabel: 'Capitaine', sailorStatus: 'Embarqué', startsOn: '2026-07-01', endsOn: '2026-07-20', yearNumber: 2026, comments: '', slot365SourceId: '1', slot365SourceKey: 'slot', sourceLabel: 'sharepoint' }],
  projects: [
    { id: 20, title: 'Mission A', startsOn: '2026-07-02', endsOn: '2026-07-15', description: '', clientName: '', primaryVesselId: 1, primaryVesselName: 'GOURY', secondaryVesselId: null, secondaryVesselName: '', eventType: 'operation', responsibleName: '', status: 'Validé', sourceLabel: 'sharepoint' },
    { id: 21, title: 'Mission B', startsOn: '2026-08-02', endsOn: '2026-08-15', description: '', clientName: '', primaryVesselId: 1, primaryVesselName: 'GOURY', secondaryVesselId: null, secondaryVesselName: '', eventType: 'operation', responsibleName: '', status: 'Facturé', sourceLabel: 'sharepoint' },
  ],
  certificates: [{ id: 30, vesselId: 1, vesselName: 'GOURY', title: 'Franc-bord', status: 'expired', expiresOn: '2026-07-01', fileUrl: '' }],
  hrDocuments: [{
    id: 40,
    personId: 1,
    personName: 'Anne CAPITAINE',
    categoryKey: 'medical',
    title: 'Visite médicale',
    status: 'renew_due',
    expiresOn: '2026-08-01',
    requiresCaptainValidation: false,
    medicalRestriction: '',
    medicalUnfit: false,
    fileUrl: '',
  }],
  rules: [],
  publications: [],
  versions: [],
  history: [],
  handovers: [],
  derogations: [],
  derogationHistory: [],
};

describe('planning timeline rules', () => {
  it('exposes accepted annual reviews as read-only HR planning events', () => {
    const events = getAllPlanningCrewEvents({
      ...overview,
      annualReviews: [{
        id: 91, employeePersonId: 2, employeeName: 'Marc LIBRE', employeeFunction: 'Matelot',
        managerName: 'Anne CAPITAINE', startsAt: '2026-07-08T08:00:00Z', endsAt: '2026-07-08T09:00:00Z',
        meetingMode: 'in_person', meetingLocation: 'Bureau Armement', videoUrl: '', status: 'scheduled',
      }],
    });
    const review = events.find((event) => event.kind === 'annualReview');
    expect(review).toMatchObject({
      id: 'annual-review-91', personId: 2, person: 'Marc LIBRE', vessel: 'Armement',
      board: 'Ressources Humaines', status: 'Entretien professionnel', startsOn: '2026-07-08',
    });
    expect(planningCrewEventType(review!)).toBe('annual_review');
  });

  it('builds day, week, fortnight, month and year ranges', () => {
    expect(buildPlanningTimeline('2026-07-12', 'day')).toHaveLength(7);
    expect(timelineRange(buildPlanningTimeline('2026-07-12', 'day'))).toEqual({ start: '2026-07-09', end: '2026-07-15' });
    expect(buildPlanningTimeline('2026-07-12', 'week')).toHaveLength(7);
    expect(buildPlanningTimeline('2026-07-12', 'fortnight')).toHaveLength(14);
    expect(buildPlanningTimeline('2026-07-12', 'month')).toHaveLength(124);
    expect(timelineRange(buildPlanningTimeline('2026-07-12', 'month'))).toEqual({
      start: '2026-05-12',
      end: '2026-09-12',
    });
    expect(timelineRange(buildPlanningTimeline('2026-02-12', 'month'))).toEqual({
      start: '2025-12-12',
      end: '2026-04-12',
    });
    expect(timelineRange(buildPlanningTimeline('2026-07-29', 'month'))).toEqual({
      start: '2026-05-29',
      end: '2026-09-29',
    });
    expect(timelineRange(buildPlanningTimeline('2026-07-12', 'year'))).toEqual({
      start: '2025-11-01',
      end: '2027-02-28',
    });
    expect(buildPlanningTimeline('2026-07-12', 'year')).toHaveLength(485);
    expect(timelineRange(buildPlanningTimeline('2026-07-12', 'week'))).toEqual({ start: '2026-07-06', end: '2026-07-12' });
    expect(timelineRange(buildPlanningTimeline('2026-07-12', 'fortnight'))).toEqual({ start: '2026-07-06', end: '2026-07-19' });
  });

  it.each([
    ['2026-01-15', '2025-11-15', '2026-03-15'],
    ['2026-10-16', '2026-08-16', '2026-12-16'],
    ['2026-04-30', '2026-02-28', '2026-06-30'],
    ['2023-12-31', '2023-10-31', '2024-02-29'],
    ['2024-02-29', '2023-12-29', '2024-04-29'],
  ])('includes two calendar months on each side of %s', (anchor, start, end) => {
    expect(timelineRange(buildPlanningTimeline(anchor, 'month'))).toEqual({ start, end });
  });

  it('keeps every day continuous across years and leap day in the centered month window', () => {
    const days = buildPlanningTimeline('2024-02-29', 'month');
    expect(days).toHaveLength(123);
    expect(new Set(days.map((day) => day.date)).size).toBe(days.length);
    days.slice(1).forEach((day, index) => {
      expect(day.date).toBe(addPlanningDays(days[index].date, 1));
    });
    expect(days.find((day) => day.date === '2024-02-29')).toMatchObject({
      day: 29, month: 2, year: 2024, weekday: 3, isWeekend: false,
    });
  });

  it('normalizes imported crew and project statuses', () => {
    expect(normalizePlanningStatus('Embarqué')).toBe('En Mer');
    expect(planningStatusDisplayLabel('Vacance')).toBe('Congés');
    expect(planningStatusDisplayLabel('Vacances')).toBe('Congés');
    expect(normalizePlanningStatus('Congés')).toBe('Vacance');
    expect(planningStatusTone('Congés')).toBe('vacation');
    expect(normalizePlanningStatus(' congés paternité ')).toBe('Congés Paternité');
    expect(normalizePlanningStatus('CONGE PATERNITE')).toBe('Congés Paternité');
    expect(normalizePlanningStatus('Congés Paternités')).toBe('Congés Paternité');
    expect(normalizePlanningStatus(' CONGE PATERNITES ')).toBe('Congés Paternité');
    expect(planningStatusDisplayLabel('congés paternité')).toBe('Congés Paternité');
    expect(planningStatusTone('Congés Paternité')).toBe('paternity-leave');
    expect(planningStatusDisplayLabel('Congés Paternités')).toBe('Congés Paternité');
    expect(planningStatusTone('Congés Paternités')).toBe('paternity-leave');
    expect(normalizePlanningStatus(' rtt ')).toBe('RTT');
    expect(planningStatusDisplayLabel('RTT')).toBe('RTT');
    expect(planningStatusTone('RTT')).toBe('rest');
    expect(planningStatusDisplayLabel('Repos')).toBe('Repos');
    expect(normalizePlanningStatus('arrêt maladie')).toBe('Arrêt Maladie');
    expect(normalizePlanningStatus('accident du travail')).toBe('Accident du Travail');
    expect(planningStatusTone('Arrêt Maladie')).toBe('sick-leave');
    expect(planningStatusTone('Accident du Travail')).toBe('accident');
    expect(planningStatusTone('Formation')).toBe('training');
    expect(projectStatusTone('À facturer')).toBe('billed');
    expect(projectStatusTone('Validé')).toBe('valid');
    expect(projectStatusTone('Non validé')).toBe('unvalidated');
  });

  it('checks employment dates against the complete reference month', () => {
    const january2025 = planningReferenceMonthRange('2025-01-18');
    expect(january2025).toEqual({ start: '2025-01-01', end: '2025-01-31' });
    expect(planningReferenceMonthLabel('2025-01-18')).toBe('Janvier 2025');
    expect(planningReferenceMonthLabel('2026-08-25')).toBe('Août 2026');
    expect(isPlanningPersonEmployedDuring({ hiredOn: '2022-03-01', departedOn: '2025-01-12' }, january2025)).toBe(true);
    expect(isPlanningPersonEmployedDuring({ hiredOn: '2025-01-31', departedOn: '' }, january2025)).toBe(true);
    expect(isPlanningPersonEmployedDuring({ hiredOn: '2025-02-01', departedOn: '' }, january2025)).toBe(false);
    expect(isPlanningPersonEmployedDuring({ hiredOn: '2020-01-01', departedOn: '2024-12-31' }, january2025)).toBe(false);
  });

  it('checks each employment period independently for months and assignment controls', () => {
    const person = {
      ...overview.people[1], hiredOn: '2027-01-12', departedOn: '2027-01-26',
      employmentPeriods: [
        { hiredOn: '2026-09-10', departedOn: '2026-10-01', contractType: 'CDD' },
        { hiredOn: '2026-12-01', departedOn: '2026-12-01', contractType: 'CDD' },
        { hiredOn: '2027-01-12', departedOn: '2027-01-26', contractType: 'CDD' },
      ],
    };
    expect(isPlanningPersonEmployedDuring(person, planningReferenceMonthRange('2026-11-15'))).toBe(false);
    expect(isPlanningPersonEmployedDuring(person, planningReferenceMonthRange('2026-12-15'))).toBe(true);
    const unavailable = (startsOn: string, endsOn = startsOn) => evaluatePlanningAssignment(
      { ...overview, people: [person] },
      { id: 'return', personId: person.id, person: 'Marc LIBRE', vessel: 'GOURY', functionLabel: 'Matelot',
        status: 'En Mer', startsOn, endsOn },
    ).some(({ code }) => code === 'inactive_person');
    expect(unavailable('2026-10-01')).toBe(false);
    expect(unavailable('2026-12-01')).toBe(false);
    expect(unavailable('2026-12-02', '2027-01-11')).toBe(true);
    expect(unavailable('2027-01-12', '2027-01-26')).toBe(false);
    expect(unavailable('2027-01-27')).toBe(true);
  });

  it('uses employment dates instead of the current active flag for historical assignments', () => {
    const historicalPerson = {
      ...overview.people[1],
      id: 37,
      firstName: 'Loic',
      lastName: 'ALIX',
      hiredOn: '2024-07-01',
      departedOn: '2025-12-02',
      active: false,
    };
    const historicalOverview = {
      ...overview,
      people: [...overview.people, historicalPerson],
      rules: [{
        id: 90,
        code: 'inactive_person',
        name: 'Période d’emploi',
        description: '',
        scope: 'availability',
        controlLevel: 'blocking' as const,
        active: true,
        effectiveFrom: '2020-01-01',
        configuration: {},
        sourceReference: '',
        version: 1,
      }],
    };

    expect(evaluatePlanningAssignment(historicalOverview, {
      id: 'historical-valid',
      personId: historicalPerson.id,
      person: 'Loic ALIX',
      vessel: 'GOURY',
      functionLabel: 'Matelot',
      status: 'En Mer',
      startsOn: '2025-01-10',
      endsOn: '2025-01-20',
    })).not.toEqual(expect.arrayContaining([expect.objectContaining({ code: 'inactive_person' })]));

    expect(evaluatePlanningAssignment(historicalOverview, {
      id: 'historical-invalid',
      personId: historicalPerson.id,
      person: 'Loic ALIX',
      vessel: 'GOURY',
      functionLabel: 'Matelot',
      status: 'En Mer',
      startsOn: '2026-01-10',
      endsOn: '2026-01-20',
    })).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'inactive_person' })]));
  });

  it('detects a sailor assigned to two different vessels on overlapping dates', () => {
    const event = getAllPlanningCrewEvents(overview)[0];
    const conflicts = getPlanningConflicts(overview, { ...event, id: 'new', vessel: 'SUROIT', startsOn: '2026-07-10', endsOn: '2026-07-12' });
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].date).toBe('2026-07-10');
  });

  it('identifies every event involved in a cross-vessel conflict', () => {
    const conflictingOverview = {
      ...overview,
      vessels: [...overview.vessels, { id: 2, name: 'SUROIT', acronym: 'SRT', active: true }],
      periods: [
        ...overview.periods,
        { ...overview.periods[0], id: 11, vesselId: 2, vesselName: 'SUROIT', startsOn: '2026-07-10', endsOn: '2026-07-12' },
      ],
    };
    expect([...getPlanningConflictEventIds(conflictingOverview)].sort()).toEqual(['period-10', 'period-11']);
    expect(buildPlanningControlCenter(conflictingOverview)).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'assignment_overlap', level: 'warning' }),
    ]));
  });

  it.each(['Repos', 'RTT'])('blocks work planned over a %s period', (sailorStatus) => {
    const unavailableOverview: PlanningOverview = {
      ...overview,
      periods: [{ ...overview.periods[0], sailorStatus }],
    };
    const controls = evaluatePlanningAssignment(unavailableOverview, {
      id: 'new',
      personId: 1,
      person: 'Anne CAPITAINE',
      vessel: 'GOURY',
      functionLabel: 'Capitaine',
      status: 'En Mer',
      startsOn: '2026-07-10',
      endsOn: '2026-07-12',
    });

    expect(controls).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'crew_unavailability', level: 'blocking' }),
    ]));
    expect(hasBlockingPlanningControls(controls)).toBe(true);
  });

  it('keeps paternity leave unavailable for a concurrent working assignment', () => {
    const controls = evaluatePlanningAssignment({ ...overview, periods: [{ ...overview.periods[0], sailorStatus: 'Congés Paternité' }] }, {
      id: 'new', personId: 1, person: 'Anne CAPITAINE', vessel: 'GOURY', functionLabel: 'Capitaine',
      status: 'En Mer', startsOn: '2026-07-10', endsOn: '2026-07-12',
    });
    expect(controls).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'crew_absence', level: 'blocking', detail: expect.stringContaining('Congés Paternité') })]));
    expect(hasBlockingPlanningControls(controls)).toBe(true);
  });

  it('treats document expiry as a visual alert instead of an assignment control', () => {
    const controls = evaluatePlanningAssignment({
      ...overview,
      people: overview.people.map((person) => ({ ...person, deckCertificateLabel: 'Capitaine 500' })),
    }, {
      id: 'new',
      personId: 1,
      person: 'Anne CAPITAINE',
      vessel: 'GOURY',
      functionLabel: 'Capitaine',
      status: 'En Mer',
      startsOn: '2026-08-01',
      endsOn: '2026-08-15',
    });

    expect(controls).toEqual([]);
    expect(hasBlockingPlanningControls(controls)).toBe(false);
  });

  it('finds every expired document for a sailor and a calendar date', () => {
    const documents = [
      { ...overview.hrDocuments[0], id: 41, title: 'Brevet pont', expiresOn: '2026-07-31' },
      { ...overview.hrDocuments[0], id: 42, title: 'Visite médicale', expiresOn: '2026-08-01' },
      { ...overview.hrDocuments[0], id: 43, title: 'Document administratif', expiresOn: '', status: 'expired' },
      { ...overview.hrDocuments[0], id: 44, title: 'Date à contrôler', expiresOn: '20232-11-18', status: 'valid' },
    ];
    expect(planningExpiredDocumentsForDate(documents, 1, '2026-08-01').map((document) => document.title)).toEqual([
      'Brevet pont',
      'Document administratif',
    ]);
    expect(planningExpiredDocumentsForDate(documents, 1, '2026-08-02')).toHaveLength(3);
  });

  it('uses the shore status for the sedentary functions defined by BBTM', () => {
    expect(isSedentaryPlanningFunction('Directeur QHSE / Chef de Projet')).toBe(true);
    expect(isSedentaryPlanningFunction('Directrice Administrative et Financière')).toBe(true);
    expect(isSedentaryPlanningFunction('Capitaine')).toBe(false);
  });

  it('exports one auditable row per sailor and calendar day', () => {
    const rows = buildPlanningExportRows(overview, 'Anne CAPITAINE', { start: '2026-07-10', end: '2026-07-12' });
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({ date: '2026-07-10', worked: 'Oui', functionLabel: 'Capitaine', vessel: 'GOURY' });
  });
});

describe('training and sea duty warnings', () => {
  const course = {
    id: 48, personId: 1, title: 'CFBS', startsOn: '2026-07-19', endsOn: '2026-07-20', status: 'Formation' as const,
  };
  const period = getAllPlanningCrewEvents(overview)[0];
  const assignment = { ...period, kind: 'assignment' as const, id: 'assignment-7', assignmentId: 7 };
  const withTraining = { ...overview, hrTrainings: [course] };
  const warnings = (data: PlanningOverview, events = getAllPlanningCrewEvents(data)) =>
    buildPlanningControlCenter(data, events).filter(control => control.code === 'training_overlap');

  it('lists the first visible conflicting date once in Alerts and drops conflicts outside the calendar', () => {
    const forDay = (date: string) => buildPlanningHrAlerts(withTraining, date,
      buildPlanningControlCenter(withTraining, [assignment], { start: date, end: date }))
      .filter(alert => alert.statusLabel === 'Conflit');
    expect(forDay('2026-07-20')).toMatchObject([{ date: '2026-07-20', tone: 'warning', subtitle: expect.stringContaining('CFBS') }]);
    expect(forDay('2026-07-21')).toEqual([]);
  });

  it('warns once for adjacent appointments on the first effective day at sea, including the final day', () => {
    const data = { ...overview, hrTrainings: [
      { ...course, id: 49, startsOn: '2026-07-20', endsOn: '2026-07-21' },
      { ...course, endsOn: '2026-07-19' },
    ] };
    const event = { ...assignment, dailyStatuses: { '2026-07-19': 'Repos' } };
    const results = warnings(data, [event]);
    expect(results).toEqual([expect.objectContaining({
      level: 'warning', date: '2026-07-20', personId: 1, eventId: event.id, detail: expect.stringContaining('CFBS'),
    })]);
    expect(hasBlockingPlanningControls(results)).toBe(false);
    expect(warnings(data, [assignment])).toMatchObject([{ date: '2026-07-19' }]);
    expect(getPlanningConflictEventIds(data)).toEqual(new Set());
    expect(warnings(overview, [event])).toEqual([]);
    expect(planningEventAtSeaOn(event, '2026-07-21')).toBe(false);
  });

  it('uses daily decisions and ignores cancelled duties, other people and non-sea days', () => {
    const dayAtSea = { ...assignment, status: 'Repos', dailyStatuses: { '2026-07-19': 'En Mer' } };
    expect(warnings(withTraining, [dayAtSea])).toMatchObject([{ date: '2026-07-19' }]);
    expect(warnings(withTraining, [
      { ...assignment, confirmationStatus: 'cancelled' },
      { ...period, personId: 2 },
      { ...period, kind: 'annualReview' },
      { ...period, endsOn: '2026-07-18' },
      { ...period, dailyStatuses: { '2026-07-19': 'Repos', '2026-07-20': 'RTT' } },
    ])).toEqual([]);
  });

  it('keeps only the latest assignment for the covered days on the same ship', () => {
    const rest = { ...assignment, id: 'assignment-8', assignmentId: 8, startsOn: '2026-07-19', status: 'Repos' };
    const events = [rest, assignment, period];
    expect(warnings(withTraining, events)).toEqual([]);
    expect(warnings({ ...overview, hrTrainings: [{ ...course, startsOn: '2026-07-18' }] }, events))
      .toMatchObject([{ date: '2026-07-18', eventId: assignment.id }]);
    expect(warnings(withTraining, [{ ...rest, vesselId: 2, vessel: 'SUROIT' }, assignment, period]))
      .toMatchObject([{ date: '2026-07-19', eventId: assignment.id }]);
  });

  it('includes imported periods and only infers missing person IDs for unambiguous names', () => {
    expect(warnings(withTraining)).toMatchObject([{ eventId: period.id }]);
    const imported = { ...period, personId: null };
    expect(warnings(withTraining, [imported])).toMatchObject([{ personId: 1 }]);
    const people = [overview.people[0], { ...overview.people[0], id: 2 }];
    expect(warnings({ ...withTraining, people }, [imported])).toEqual([]);
  });

  it('groups successive daily records by ship and keeps separate ships distinct', () => {
    const first = { ...period, vesselId: null, endsOn: '2026-07-19' };
    const second = { ...assignment, startsOn: '2026-07-20' };
    const otherShip = { ...second, vessel: 'SUROIT', vesselId: 2, id: 'assignment-9', assignmentId: 9 };
    expect(warnings(withTraining, [second, first, otherShip])).toMatchObject([
      { date: '2026-07-19', eventId: first.id },
      { date: '2026-07-20', eventId: otherShip.id },
    ]);
  });
});

describe('planning hierarchy and side panels', () => {
  it('replaces a contained old assignment only for the same person and ship', () => {
    const assignment: PlanningAssignmentRecord = { id: 1, vesselId: 1, vesselName: 'GOURY', captainPersonId: 1,
      captainName: 'Anne CAPITAINE', crewPersonId: 1, crewName: 'Anne CAPITAINE', startsOn: '2026-10-02',
      endsOn: '2026-10-12', assignmentRole: 'Capitaine', statusLabel: 'En Mer', confirmationStatus: 'confirmed',
      watchGroup: 'Bordée 1', comments: '', sourceLabel: 'seapilot', updatedAt: '2026-10-01T10:00:00Z' };
    const events = getAllPlanningCrewEvents({ ...overview, periods: [], assignments: [assignment,
      { ...assignment, id: 2, startsOn: '2026-10-01', endsOn: '2026-10-14', updatedAt: '2026-10-02T10:00:00Z' },
      { ...assignment, id: 3, vesselId: 2, vesselName: 'LANDEMER', updatedAt: '2026-10-03T10:00:00Z' },
      { ...assignment, id: 4, crewPersonId: 2, crewName: 'Marc LIBRE', updatedAt: '2026-10-03T10:00:00Z' },
      { ...assignment, id: 5, startsOn: '2026-10-15', endsOn: '2026-10-20', updatedAt: '2026-10-03T10:00:00Z' },
    ] });
    expect(events.map((event) => event.assignmentId)).toEqual([2, 3, 4, 5]);
  });

  it('attaches per-day texts to their assignment without exposing technical rows', () => {
    const assignment = {
      id: 50, vesselId: 1, vesselName: 'GOURY', captainPersonId: 1, captainName: 'Anne CAPITAINE',
      crewPersonId: 1, crewName: 'Anne CAPITAINE', startsOn: '2026-07-01', endsOn: '2026-07-20',
      startsAt: '2026-07-01T06:00:00Z', endsAt: '2026-07-20T18:00:00Z', assignmentRole: 'Capitaine',
      statusLabel: 'En Mer', confirmationStatus: 'confirmed' as const, watchGroup: 'Bordée 1', comments: '', sourceLabel: 'seapilot',
    };
    const technicalDay = {
      id: 51, personId: 1, vesselId: 1, crewName: 'Anne CAPITAINE', captainName: 'Anne CAPITAINE', vesselName: 'GOURY',
      manualVesselName: '', workDate: '2026-07-14', disembarkOn: '2026-07-14', yearNumber: 2026, monthNumber: 7,
      monthLabel: 'Juillet', dayNumber: 14, functionLabel: 'Capitaine', sailorStatus: 'Repos', dayStatus: 'État quotidien',
      rhythmLabel: '', watchGroup: 'Bordée 1', slot365: 'assignment:50', departureOn: '2026-07-14', workedHours: 0,
      rest24h: 0, cumulative7d: 0, comments: 'Cherbourg', sourceLabel: 'seapilot-assignment-note',
    };
    const events = getAllPlanningCrewEvents({ ...overview, assignments: [assignment], periods: [], days: [technicalDay] });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ assignmentId: 50, dailyNotes: { '2026-07-14': 'Cherbourg' }, dailyStatuses: { '2026-07-14': 'Repos' } });
  });

  it('groups visible crew by vessel, watch and role', () => {
    const rows = buildPlanningCrewRows(overview, buildPlanningTimeline('2026-07-12', 'month'), { vesselName: '', personName: '' });
    expect(rows.map((row) => [row.type, row.label])).toEqual([
      ['vessel', 'GOURY'],
      ['board', 'Bordée 1'],
      ['person', 'Anne CAPITAINE'],
    ]);
    expect(rows[0].projects).toHaveLength(2);
  });

  it('uses the current HR function for a crew row without rewriting the historical assignment role', () => {
    const adrienOverview: PlanningOverview = {
      ...overview,
      people: [{
        ...overview.people[0],
        id: 6,
        firstName: 'Adrien',
        lastName: 'BOIS',
        functionLabel: 'Capitaine',
      }],
      periods: [{
        ...overview.periods[0],
        id: 156,
        personId: 6,
        crewName: 'Adrien BOIS',
        watchGroup: 'Bordée 2',
        functionLabel: '2nd Capitaine',
      }],
    };

    const events = getAllPlanningCrewEvents(adrienOverview);
    const rows = buildPlanningCrewRows(
      adrienOverview,
      buildPlanningTimeline('2026-07-12', 'month'),
      { vesselName: '', personName: '' },
      events,
    );

    expect(events[0].functionLabel).toBe('2nd Capitaine');
    expect(rows.find((row) => row.type === 'person')).toMatchObject({
      label: 'Adrien BOIS',
      functionLabel: 'Capitaine',
    });
  });

  it('orders every board hierarchy by the HR function sequence', () => {
    const functions = [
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
    ];
    const firstNames = ['Zoé', 'Yann', 'Xavier', 'William', 'Violette', 'Victor', 'Ulysse', 'Thomas', 'Simon', 'Rémi', 'Quentin'];
    const people = functions.map((functionLabel, index) => ({
      ...overview.people[0],
      id: index + 100,
      firstName: firstNames[index],
      lastName: `ROLE${index + 1}`,
      functionLabel,
    }));
    const periods = functions.map((functionLabel, index) => ({
      ...overview.periods[0],
      id: index + 100,
      personId: people[index].id,
      crewName: `${people[index].firstName} ${people[index].lastName}`,
      functionLabel,
    })).reverse();

    const rows = buildPlanningCrewRows({ ...overview, people, periods }, buildPlanningTimeline('2026-07-12', 'month'), { vesselName: '', personName: '' });

    expect(rows.filter((row) => row.type === 'person').map((row) => row.functionLabel)).toEqual(functions);
  });

  it('uses the catalog vessel label to merge historical Armement spellings', () => {
    const armementOverview: PlanningOverview = {
      ...overview,
      vessels: [{ id: 13, name: 'Armement - Cherbourg', acronym: 'ARM', active: true }],
      periods: [{
        ...overview.periods[0],
        vesselId: 13,
        vesselName: 'ARMEMENT CHERBOURG',
        watchGroup: 'Armement',
      }],
      projects: [],
    };
    const events = getAllPlanningCrewEvents(armementOverview);
    const rows = buildPlanningCrewRows(
      armementOverview,
      buildPlanningTimeline('2026-07-12', 'month'),
      { vesselName: '', personName: '' },
      events,
    );

    expect(events).toEqual([
      expect.objectContaining({ vesselId: 13, vessel: 'Armement - Cherbourg', board: 'Armement' }),
    ]);
    expect(rows.filter((row) => row.type === 'vessel').map((row) => row.label)).toEqual(['Armement - Cherbourg']);
  });

  it.each([
    ['before the visible range', '2026-05-01', '2026-05-11', false],
    ['overlapping its first day', '2026-05-01', '2026-05-12', true],
    ['in the following visible month', '2026-08-10', '2026-08-12', true],
    ['overlapping its last day', '2026-09-12', '2026-10-01', true],
    ['after the visible range', '2026-09-13', '2026-10-01', false],
  ])('only shows a saved crew row with an assignment %s', (_label, startsOn, endsOn, visible) => {
    const rows = buildPlanningCrewRows({
      ...overview,
      periods: [{ ...overview.periods[0], startsOn, endsOn }],
      boardRows: [{ id: 90, vesselId: 1, personId: 1, watchGroup: 'Bordée 1', functionLabel: 'Capitaine', createdAt: '' }],
    }, buildPlanningTimeline('2026-07-12', 'month'), { vesselName: '', personName: '' });
    expect(rows.some((row) => row.type === 'person' && row.personId === 1)).toBe(visible);
    expect(rows.some((row) => row.type === 'board')).toBe(true);
  });

  it('only shows explicitly pending empty rows in their own board and respects filters', () => {
    const pendingOverview: PlanningOverview = {
      ...overview,
      periods: [],
      boardRows: [
        { id: 90, vesselId: 1, personId: 2, watchGroup: 'Bordée 1', functionLabel: 'Matelot', createdAt: '' },
        { id: 91, vesselId: 1, personId: 2, watchGroup: 'Bordée 2', functionLabel: 'Matelot', createdAt: '' },
      ],
    };
    const days = buildPlanningTimeline('2026-07-12', 'month');
    const filters = { vesselName: '', personName: '' };
    expect(buildPlanningCrewRows(pendingOverview, days, filters).filter((row) => row.type === 'person')).toEqual([]);
    const options = { pendingBoardRowIds: new Set([91]) };
    expect(buildPlanningCrewRows(pendingOverview, days, filters, [], options).filter((row) => row.type === 'person'))
      .toEqual([expect.objectContaining({ personId: 2, board: 'Bordée 2', events: [], hasAnyRecords: false })]);
    expect(buildPlanningCrewRows(pendingOverview, days, { ...filters, personName: 'Anne CAPITAINE' }, [], options)
      .filter((row) => row.type === 'person')).toEqual([]);
  });

  it('hides a saved row when its only visible assignment is cancelled', () => {
    const events = getAllPlanningCrewEvents(overview).map((event) => ({ ...event, confirmationStatus: 'cancelled' as const }));
    const rows = buildPlanningCrewRows({
      ...overview,
      boardRows: [{ id: 90, vesselId: 1, personId: 1, watchGroup: 'Bordée 1', functionLabel: 'Capitaine', createdAt: '' }],
    }, buildPlanningTimeline('2026-07-12', 'month'), { vesselName: '', personName: '' }, events);
    expect(rows.filter((row) => row.type === 'person')).toEqual([]);
  });

  it('hides departed sailors even when an empty board row exists', () => {
    const departedPerson = {
      id: 3,
      firstName: 'Alain',
      lastName: 'ANCIEN',
      functionLabel: 'Matelot',
      gradeLabel: '',
      roleLabel: '',
      contractType: 'CDD',
      hiredOn: '2020-01-01',
      departedOn: '2025-12-31',
      active: false,
    };
    const rows = buildPlanningCrewRows({
      ...overview,
      people: [...overview.people, departedPerson],
      boardRows: [{
        id: 90,
        vesselId: 1,
        personId: 3,
        watchGroup: 'Bordée 2',
        functionLabel: 'Matelot',
        createdAt: '2026-07-17T08:00:00Z',
      }],
    }, buildPlanningTimeline('2026-07-12', 'month'), { vesselName: '', personName: '' });

    expect(rows.find((row) => row.label === 'Alain ANCIEN')).toBeUndefined();
  });

  it('finds active unassigned marins for the visible range', () => {
    const overviewWithDepartedDuplicate = {
      ...overview,
      people: [
        ...overview.people,
        {
          ...overview.people[1],
          id: 55,
          firstName: 'Nicolas',
          lastName: 'BODINIER',
          hiredOn: '2025-05-05',
          departedOn: '2025-07-31',
          active: false,
        },
      ],
    };

    expect(
      getUnassignedPlanningPeople(
        overviewWithDepartedDuplicate,
        { start: '2026-07-01', end: '2026-07-31' },
        { vesselName: '', personName: '' },
      ).map((person) => person.id),
    ).toEqual([2]);
  });

  it('builds the 90-day certificate and HR alarms', () => {
    expect(buildPlanningCertificateAlerts(overview, '2026-07-12')[0]).toMatchObject({ title: 'Franc-bord', tone: 'danger' });
    expect(buildPlanningHrAlerts(overview, '2026-07-12')[0]).toMatchObject({ title: 'Anne CAPITAINE', tone: 'warning' });
  });

  it('flags malformed expiry dates without guessing the year or losing valid deadlines', () => {
    const dates = ['20232-11-18', '2027-03-30', '', '2027-03-29', '2026-12-28'];
    const data = {
      ...overview,
      certificates: dates.map((expiresOn, id) => ({ ...overview.certificates[0], id, expiresOn })),
      hrDocuments: dates.map((expiresOn, id) => ({ ...overview.hrDocuments[0], id, expiresOn })),
    };
    for (const alerts of [buildPlanningCertificateAlerts(data, '2026-12-29'), buildPlanningHrAlerts(data, '2026-12-29')]) {
      expect(alerts).toMatchObject([
        { date: '2026-12-28', days: -1, tone: 'danger' },
        { date: '2027-03-29', days: 90, tone: 'warning' },
        { date: '20232-11-18', days: null, statusLabel: 'Date à vérifier', tone: 'warning' },
      ]);
    }
  });

  it('keeps only active, validated projects that overlap the billing year', () => {
    const project = overview.projects[0];
    const overviewWithEveryBillingStatus: PlanningOverview = {
      ...overview,
      projects: [
        ...overview.projects,
        { ...project, id: 22, title: 'Mission non validée', status: 'Non validé' },
        { ...project, id: 23, title: 'Mission météo', status: 'Stand-by météo' },
        { ...project, id: 24, title: 'HP - Entretien', sourceLabel: PLANNING_OUT_OF_PROJECT_SOURCE },
        { ...project, id: 25, catalogProjectId: 701, title: 'Mission sous contrat' },
        { ...project, id: 26, catalogProjectId: 701, title: 'Mission brouillon', status: 'Brouillon' },
        { ...project, id: 27, catalogProjectId: 701, title: 'Mission annulée', cancelledAt: '2026-07-01T10:00:00Z' },
        { ...project, id: 28, catalogProjectId: 702, title: 'Opération validée d’un projet brouillon', catalogProjectBillingExcluded: true },
        { ...project, id: 29, title: 'Mission annulée importée', status: 'Annulé' },
        { ...project, id: 30, title: 'Mission hors période', startsOn: '2027-01-01', endsOn: '2027-01-01' },
      ],
    };

    expect(getBillablePlanningProjects(overviewWithEveryBillingStatus, 2026).map((project) => project.title)).toEqual(['Mission A', 'Mission sous contrat']);
  });
});
