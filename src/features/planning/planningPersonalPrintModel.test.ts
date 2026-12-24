import { describe, expect, it } from 'vitest';
import {
  buildPlanningPersonalPrintMonths,
  planningPersonalPrintRange,
} from './planningPersonalPrintModel';
import type { PlanningAbsenceRecord } from './planningP12';
import {
  PLANNING_ASSIGNMENT_NOTE_SOURCE,
  type PlanningAssignmentRecord,
  type PlanningDayRecord,
  type PlanningOverview,
} from './planningQueries';
import { EMPTY_PLANNING_OVERVIEW } from './usePlanningOverview';

const printRange = planningPersonalPrintRange(2, new Date('2027-01-15T11:00:00Z'));

function assignment(id: number, startsOn: string, endsOn: string, overrides: Partial<PlanningAssignmentRecord> = {}): PlanningAssignmentRecord {
  return {
    id,
    vesselId: 1,
    vesselName: 'GRY',
    captainName: '',
    captainPersonId: null,
    crewPersonId: 10,
    crewName: 'Camille Moreau',
    startsOn,
    endsOn,
    assignmentRole: 'Matelot',
    statusLabel: 'En Mer',
    confirmationStatus: 'confirmed',
    watchGroup: 'Bordée 1',
    comments: '',
    sourceLabel: '',
    ...overrides,
  };
}

function dayNote(id: number, workDate: string, sailorStatus: string, comments: string): PlanningDayRecord {
  return {
    id, workDate, sailorStatus, comments,
    personId: 10, vesselId: 1, crewName: 'Camille Moreau', captainName: '', vesselName: 'GOURY',
    disembarkOn: '', yearNumber: null, monthNumber: null, monthLabel: '', dayNumber: null,
    functionLabel: '', dayStatus: '', rhythmLabel: '', watchGroup: '', slot365: 'assignment:1',
    departureOn: '', workedHours: null, rest24h: null, cumulative7d: null,
    sourceLabel: PLANNING_ASSIGNMENT_NOTE_SOURCE,
  };
}

function absence(overrides: Partial<PlanningAbsenceRecord> = {}): PlanningAbsenceRecord {
  return {
    id: 1, personId: 10, absenceType: 'leave', status: 'approved',
    startsAt: '', endsAt: '', startsOn: '2027-01-04', endsOn: '2027-01-05',
    reason: 'Un motif personnel ne figure pas sur le planning', requestedBy: '', reviewedBy: '',
    reviewedAt: '', reviewComment: '', createdAt: '', updatedAt: '',
    ...overrides,
  };
}

function buildMonths(overview: Partial<PlanningOverview>, absences: PlanningAbsenceRecord[] = []) {
  return buildPlanningPersonalPrintMonths({
    overview: {
      ...EMPTY_PLANNING_OVERVIEW,
      vessels: [{ id: 1, name: 'GOURY', acronym: 'GRY', active: true }],
      ...overview,
    },
    personId: 10,
    absences,
    range: printRange,
  });
}

describe('personal planning print range', () => {
  it('starts on the first day of the current Paris month and includes twelve full months at most', () => {
    expect(planningPersonalPrintRange(12, new Date('2026-11-30T23:30:00Z'))).toEqual({ start: '2026-12-01', end: '2027-11-30' });
    expect(planningPersonalPrintRange(1, new Date('2028-02-20T13:00:00Z'))).toEqual({ start: '2028-02-01', end: '2028-02-29' });
  });

  it.each([0, 1.5, 13, Number.NaN])('rejects invalid month count %s', (monthCount) => {
    expect(() => planningPersonalPrintRange(monthCount)).toThrow(RangeError);
  });
});

describe('personal planning print months', () => {
  it('groups the canonical full vessel name across adjacent assignments and restarts the group at a month boundary or a gap', () => {
    const [january, february] = buildMonths({
      assignments: [
        assignment(1, '2026-12-29', '2027-01-02'),
        assignment(2, '2027-01-03', '2027-01-03'),
        assignment(3, '2027-01-29', '2027-02-02'),
        assignment(4, '2027-02-03', '2027-02-03', { confirmationStatus: 'cancelled' }),
        assignment(5, '2027-02-04', '2027-02-04', { crewPersonId: 11 }),
        assignment(6, '2027-01-03', '2027-01-03', { crewPersonId: 11, statusLabel: 'Repos' }),
      ],
    });
    expect(january).toEqual({
      monthStart: '2027-01-01',
      daysInMonth: 31,
      groups: [
        { startDay: 1, endDay: 3, label: 'GOURY', tone: 'sea', track: 0 },
        { startDay: 29, endDay: 31, label: 'GOURY', tone: 'sea', track: 0 },
      ],
    });
    expect(february).toEqual({
      monthStart: '2027-02-01',
      daysInMonth: 28,
      groups: [{ startDay: 1, endDay: 2, label: 'GOURY', tone: 'sea', track: 0 }],
    });
  });

  it('uses daily statuses, groups identical annotations, and preserves legitimate overlaps', () => {
    const [january] = buildMonths({
      assignments: [
        assignment(1, '2027-01-01', '2027-01-05'),
        assignment(2, '2027-01-04', '2027-01-05', { vesselId: 2, vesselName: 'LANDEMER' }),
      ],
      days: [
        dayNote(1, '2027-01-02', 'Repos', 'Relève'),
        dayNote(2, '2027-01-03', 'Repos', 'Relève'),
      ],
    }, [
      absence(),
      absence({ id: 2, startsOn: '2027-01-06', endsOn: '2027-01-06', status: 'requested', absenceType: 'training' }),
      absence({ id: 3, startsOn: '2027-01-08', endsOn: '2027-01-08', status: 'rejected' }),
      absence({ id: 4, personId: 11, startsOn: '2027-01-09', endsOn: '2027-01-09' }),
    ]);
    expect(january.groups).toEqual([
      { startDay: 1, endDay: 1, label: 'GOURY', tone: 'sea', track: 0 },
      { startDay: 2, endDay: 3, label: 'Repos', tone: 'rest', track: 0 },
      { startDay: 2, endDay: 3, label: 'Relève', tone: 'rest', track: 1 },
      { startDay: 4, endDay: 5, label: 'GOURY', tone: 'sea', track: 0 },
      { startDay: 4, endDay: 5, label: 'LANDEMER', tone: 'sea', track: 1 },
      { startDay: 4, endDay: 5, label: 'Congés', tone: 'vacation', track: 2 },
      { startDay: 6, endDay: 6, label: 'Formation à valider', tone: 'absence-requested', track: 0 },
    ]);
  });

  it('replaces only the selected person’s days at sea with training titles, retaining distinct notes and courses', () => {
    const training = {
      id: 21, personId: 10, title: 'Recyclage CFBS', status: 'Formation' as const,
      startsOn: '2027-01-31', endsOn: '2027-02-02',
    };
    const [january, february] = buildMonths({
      assignments: [assignment(1, '2027-01-30', '2027-01-31')],
      days: [dayNote(1, '2027-01-31', 'En Mer', 'Relève')],
      hrTrainings: [
        training,
        { ...training, id: 22 },
        { ...training, id: 23, title: 'Radar', endsOn: '2027-01-31' },
        { ...training, id: 24, personId: 11, title: 'Brevet d’un autre marin' },
        { ...training, id: 25, title: 'Hors période', startsOn: '2027-03-01', endsOn: '2027-03-02' },
      ],
    });
    expect(january.groups).toEqual([
      { startDay: 30, endDay: 30, label: 'GOURY', tone: 'sea', track: 0 },
      { startDay: 31, endDay: 31, label: 'Recyclage CFBS', tone: 'training', track: 0 },
      { startDay: 31, endDay: 31, label: 'Radar', tone: 'training', track: 1 },
      { startDay: 31, endDay: 31, label: 'Relève', tone: 'neutral', track: 2 },
    ]);
    expect(february.groups).toEqual([
      { startDay: 1, endDay: 2, label: 'Recyclage CFBS', tone: 'training', track: 0 },
    ]);
  });

  it('prints one title for consecutive appointments with the same title and repeats it after a gap', () => {
    const training = { personId: 10, title: 'Recyclage CFBS', status: 'Formation' as const };
    const [january] = buildMonths({
      assignments: [assignment(1, '2027-01-03', '2027-01-10')],
      hrTrainings: [
        { ...training, id: 11, startsOn: '2027-01-04', endsOn: '2027-01-05' },
        { ...training, id: 12, startsOn: '2027-01-06', endsOn: '2027-01-06' },
        { ...training, id: 13, startsOn: '2027-01-08', endsOn: '2027-01-09' },
        { ...training, id: 14, personId: 11, startsOn: '2027-01-07', endsOn: '2027-01-07' },
      ],
    });
    expect(january.groups).toEqual([
      { startDay: 3, endDay: 3, label: 'GOURY', tone: 'sea', track: 0 },
      { startDay: 4, endDay: 6, label: 'Recyclage CFBS', tone: 'training', track: 0 },
      { startDay: 7, endDay: 7, label: 'GOURY', tone: 'sea', track: 0 },
      { startDay: 8, endDay: 9, label: 'Recyclage CFBS', tone: 'training', track: 0 },
      { startDay: 10, endDay: 10, label: 'GOURY', tone: 'sea', track: 0 },
    ]);
  });

  it('uses the effective day status and restores the original assignment when the appointment disappears', () => {
    const data = {
      assignments: [assignment(1, '2027-01-02', '2027-01-04', { statusLabel: 'A Terre' })],
      days: [dayNote(1, '2027-01-03', 'En Mer', ''), dayNote(2, '2027-01-04', 'Repos', '')],
    };
    const [withTraining] = buildMonths({
      ...data,
      hrTrainings: [{ personId: 10, id: 21, title: 'Radar', status: 'Formation', startsOn: '2027-01-02', endsOn: '2027-01-04' }],
    });
    expect(withTraining.groups).toEqual([
      { startDay: 2, endDay: 4, label: 'Radar', tone: 'training', track: 0 },
      { startDay: 2, endDay: 2, label: 'À terre', tone: 'shore', track: 1 },
      { startDay: 4, endDay: 4, label: 'Repos', tone: 'rest', track: 1 },
    ]);
    expect(buildMonths(data)[0].groups).toEqual([
      { startDay: 2, endDay: 2, label: 'À terre', tone: 'shore', track: 0 },
      { startDay: 3, endDay: 3, label: 'GOURY', tone: 'sea', track: 0 },
      { startDay: 4, endDay: 4, label: 'Repos', tone: 'rest', track: 0 },
    ]);
  });

  it('distinguishes provisional assignments from confirmed assignments on the same vessel', () => {
    const [january] = buildMonths({
      assignments: [
        assignment(1, '2027-01-01', '2027-01-02'),
        assignment(2, '2027-01-03', '2027-01-04', { confirmationStatus: 'provisional' }),
        assignment(3, '2027-01-05', '2027-01-05', { confirmationStatus: 'provisional' }),
        assignment(4, '2027-01-06', '2027-01-07'),
      ],
    });
    expect(january.groups).toEqual([
      { startDay: 1, endDay: 2, label: 'GOURY', tone: 'sea', track: 0 },
      { startDay: 3, endDay: 5, label: 'GOURY', tone: 'sea', provisional: true, track: 0 },
      { startDay: 6, endDay: 7, label: 'GOURY', tone: 'sea', track: 0 },
    ]);
  });
});
