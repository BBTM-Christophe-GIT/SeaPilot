import { describe, expect, it } from 'vitest';
import { buildCollectivePreview, createCollectivePreviewAbsences } from './planningCollectivePreview';
import type { PlanningCollectiveInput, PlanningCollectiveRange } from './planningCollectiveStatus';
import type { PlanningAbsenceRecord } from './planningP12';
import { createPlanningPreviewOverview } from './planningPreviewData';
import { PLANNING_ASSIGNMENT_NOTE_SOURCE, PLANNING_VESSEL_LOCATION_SOURCE } from './planningQueries';

const input: PlanningCollectiveInput = {
  startsOn: '2026-03-27', endsOn: '2026-03-31', absenceType: 'rtt', reason: ' Fermeture exceptionnelle ',
};
const fixture = createPlanningPreviewOverview(input.startsOn);

function range(personId: number, from: number, through: number, state: PlanningCollectiveRange['state'] = 'available'): PlanningCollectiveRange {
  return { personId, startsOn: `2026-03-${from}`, endsOn: `2026-03-${through}`, state };
}

function absence(id: number, personId: number, status: PlanningAbsenceRecord['status'], startsAt: string, endsAt: string): PlanningAbsenceRecord {
  return {
    id, personId, status, startsAt, endsAt, absenceType: 'leave', startsOn: '', endsOn: '',
    reason: '', requestedBy: '', reviewedBy: '', reviewedAt: '', reviewComment: '', createdAt: '', updatedAt: '',
  };
}

describe('collective planning in preview', () => {
  it('includes sedentary and unassigned employees across inclusive contract dates and weekends', () => {
    const people = fixture.people.filter(({ id }) => [111, 112, 113, 116, 118].includes(id)).map(person => person.id === 112
      ? { ...person, hiredOn: '2026-03-28', departedOn: '2026-03-30' }
      : person);
    const overview = { ...fixture, people, assignments: [], days: [], periods: [] };

    expect(buildCollectivePreview(overview, [], input)).toEqual([
      range(111, 27, 31), range(112, 28, 30), range(116, 27, 31),
    ]);
  });

  it('protects work, assignment notes and daily entries while ignoring cancelled assignments and vessel notes', () => {
    const people = fixture.people.filter(({ id }) => [101, 106, 111].includes(id));
    const assignment = {
      ...fixture.assignments[0], id: 700, startsOn: '2026-03-27', endsOn: '2026-03-30',
      crewPersonId: 101, captainPersonId: 106, statusLabel: 'En Mer', confirmationStatus: 'provisional' as const,
    };
    const overview = {
      ...fixture, people,
      assignments: [
        assignment,
        { ...assignment, id: 701, crewPersonId: 111, confirmationStatus: 'cancelled' as const },
      ],
      days: [
        { ...fixture.days[0], personId: 101, workDate: '2026-03-28', workedHours: 0, sailorStatus: 'Repos', slot365: 'assignment:700', sourceLabel: PLANNING_ASSIGNMENT_NOTE_SOURCE },
        { ...fixture.days[0], personId: 101, workDate: '2026-03-29', workedHours: 1, sailorStatus: 'Repos', slot365: 'assignment:700', sourceLabel: PLANNING_ASSIGNMENT_NOTE_SOURCE },
        { ...fixture.days[0], personId: 101, workDate: '2026-03-30', workedHours: 0, sailorStatus: '', dayStatus: 'État quotidien', slot365: 'assignment:700', sourceLabel: PLANNING_ASSIGNMENT_NOTE_SOURCE },
        { ...fixture.days[0], personId: 111, workDate: '2026-03-27', sailorStatus: 'En Mer', slot365: 'assignment:701', sourceLabel: PLANNING_ASSIGNMENT_NOTE_SOURCE },
        { ...fixture.days[0], personId: 111, workDate: '2026-03-28', sailorStatus: 'En Mer', sourceLabel: PLANNING_VESSEL_LOCATION_SOURCE },
        { ...fixture.days[0], personId: 111, workDate: '2026-03-29', sailorStatus: 'Vacance', workedHours: 0 },
        { ...fixture.days[0], personId: 111, workDate: '2026-03-30', sailorStatus: '', dayStatus: '', workedHours: 1 },
        { ...fixture.days[0], personId: 111, workDate: '2026-03-31', sailorStatus: '', dayStatus: 'Travaillé', workedHours: 0 },
      ],
    };
    const approvedWhileWorking = absence(1, 101, 'approved', '2026-03-27T10:00:00Z', '2026-03-27T11:00:00Z');

    expect(buildCollectivePreview(overview, [approvedWhileWorking], input)).toEqual([
      range(101, 27, 27, 'work'), range(101, 28, 28, 'occupied'), range(101, 29, 30, 'work'), range(101, 31, 31),
      range(106, 27, 30, 'work'), range(106, 31, 31),
      range(111, 27, 28), range(111, 29, 29, 'occupied'), range(111, 30, 31, 'work'),
    ]);
  });

  it('protects both possible employees when a historical period names an unresolved homonym', () => {
    const people = fixture.people.filter(({ id }) => [111, 112].includes(id))
      .map(person => ({ ...person, firstName: 'Zoé', lastName: 'Marchand' }));
    const legacy = {
      id: 900, personId: null, vesselId: null, crewName: 'MARCHAND Zoe', vesselName: '', watchGroup: '',
      functionLabel: '', sailorStatus: 'Embarquement', startsOn: '2026-03-28', endsOn: '2026-03-29',
      yearNumber: 2026, comments: '', slot365SourceId: '', slot365SourceKey: '', sourceLabel: 'preview',
    };
    const overview = { ...fixture, people, assignments: [], days: [], periods: [legacy] };

    expect(buildCollectivePreview(overview, [], input)).toEqual([
      range(111, 27, 27), range(111, 28, 29, 'work'), range(111, 30, 31),
      range(112, 27, 27), range(112, 28, 29, 'work'), range(112, 30, 31),
    ]);
  });

  it('blocks partial absences and respects the exclusive Paris end across daylight saving', () => {
    const overview = { ...fixture, people: fixture.people.filter(({ id }) => id === 111), assignments: [], days: [], periods: [] };
    const absences = [
      absence(1, 111, 'requested', '2026-03-27T12:15:00Z', '2026-03-27T12:30:00Z'),
      absence(2, 111, 'approved', '2026-03-28T23:00:00Z', '2026-03-29T22:00:00Z'),
      absence(3, 111, 'cancelled', '2026-03-30T12:00:00Z', '2026-03-30T13:00:00Z'),
      absence(4, 111, 'rejected', '2026-03-31T12:00:00Z', '2026-03-31T13:00:00Z'),
    ];

    expect(buildCollectivePreview(overview, absences, input)).toEqual([
      range(111, 27, 27, 'occupied'), range(111, 28, 28), range(111, 29, 29, 'occupied'), range(111, 30, 31),
    ]);
  });

  it('creates only the available runs as new approved absences using Paris midnights', () => {
    const existing = [absence(9001, 111, 'approved', '2026-03-31T16:00:00Z', '2026-03-31T17:00:00Z')];
    const ranges = [range(111, 27, 27, 'work'), range(111, 28, 29), range(111, 30, 31, 'occupied'), range(112, 28, 29)];
    const created = createCollectivePreviewAbsences(ranges, input, existing);

    expect(existing).toHaveLength(1);
    expect(created).toHaveLength(2);
    expect(created[0]).toMatchObject({
      id: 9002, personId: 111, absenceType: 'rtt', startsAt: '2026-03-27T23:00:00.000Z',
      endsAt: '2026-03-29T22:00:00.000Z', startsOn: '2026-03-28', endsOn: '2026-03-29',
      reason: 'Fermeture exceptionnelle', status: 'approved',
    });
    expect(created[1]).toMatchObject({ id: 9003, personId: 112, status: 'approved' });
  });
});
