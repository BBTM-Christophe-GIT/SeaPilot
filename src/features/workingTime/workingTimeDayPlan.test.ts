import { describe, expect, it } from 'vitest';
import { exampleDayPolicy, planningDayKind, rollingWorkEvidence, suggestDayPlan } from './workingTimeDayPlan';

function period(start: string, end: string, day = 14) {
  const d = '2026-12-' + String(day).padStart(2, '0') + 'T';
  return { startsAt: d + start + ':00+01:00', endsAt: d + end + ':00+01:00' };
}

const input = {
  date: '2026-12-14', now: new Date('2026-12-14T12:00:00+01:00'), kind: 'sea' as const,
  intervals: [period('07:00', '12:00')], policy: exampleDayPolicy,
  requestedMinutes: 240, earliestMinute: 780, historyConfirmed: true, weeklyRestConfirmed: true,
};

describe('today planning, independent from saved compliance', () => {
  it('finds a breach despite a six-hour rest, without repeating it on a later day off', () => {
    const shifts = [period('08:00', '20:00', 13), period('02:00', '14:00'), period('03:00', '04:00')];
    expect(rollingWorkEvidence(input.date, shifts)).toMatchObject([{ limit: 14, hours: 18 }]);
    expect(rollingWorkEvidence('2026-12-15', shifts)).toEqual([]);
    expect(rollingWorkEvidence(input.date, [period('06:00', '20:00')])).toEqual([]);
  });
  it('does not drop the earlier week when the date changes', () => {
    const shifts = Array.from({ length: 7 }, (_, index) => period('08:00', '20:00', index + 7));
    const evidence = rollingWorkEvidence(input.date, [...shifts, period('02:00', '14:00')]);
    expect(evidence).toMatchObject([{ limit: 14, hours: 18 }, { limit: 84, hours: 90 }]);
  });
  it('distinguishes the review threshold, the 84 h ceiling and one minute beyond it', () => {
    const shifts = Array.from({ length: 6 }, (_, index) => period('07:00', '19:00', index + 8));
    const evidence = (end: string) => rollingWorkEvidence(input.date, [...shifts, period('07:00', end)]);
    expect(rollingWorkEvidence(input.date, shifts.slice(1).concat(period('07:00', '19:00')))).toEqual([]);
    expect(evidence('07:01')[0].limit).toBe(72);
    expect(evidence('19:00')).toMatchObject([{ limit: 72, hours: 84 }]);
    expect(evidence('19:01')[0].limit).toBe(84);
  });
  it('plans above 72 h only for a confirmed cycle and preserves the 72 h weekly average', () => {
    const week = Array.from({ length: 6 }, (_, i) =>
      [period('07:00', '12:30', 8 + i), period('13:30', '19:00', 8 + i)]).flat();
    const busy = { ...input, intervals: [...week, ...input.intervals] };
    const cycle = { startsOn: '2026-12-08', weeks: 2, totalMinutes: 71 * 60, confirmed: true };
    expect(suggestDayPlan(busy)).toMatchObject({ status: 'partial', addedMinutes: 60, totalWeekMinutes: 72 * 60 });
    expect(suggestDayPlan({ ...busy, cycle })).toMatchObject({
      status: 'ready', addedMinutes: 240, totalWeekMinutes: 75 * 60, cycleMinutesLeft: 69 * 60,
    });
    expect(suggestDayPlan({ ...busy, cycle: { ...cycle, totalMinutes: 143 * 60 } }))
      .toMatchObject({ addedMinutes: 60, cycleMinutesLeft: 0 });
    expect(suggestDayPlan({ ...busy, cycle: { ...cycle, totalMinutes: 144 * 60 } }))
      .toMatchObject({ status: 'blocked', proposed: [] });
    expect(suggestDayPlan({ ...busy, cycle, policy: { ...input.policy, maxWork7d: 73 } }))
      .toMatchObject({ addedMinutes: 120, totalWeekMinutes: 73 * 60 });
    for (const change of [{ startsOn: '2026-12-15' }, { startsOn: '2026-11-30' }, { weeks: 7 }, { weeks: 0 },
      { weeks: 1.1 }, { confirmed: false }, { totalMinutes: 70 * 60 }, { totalMinutes: NaN }]) {
      expect(suggestDayPlan({ ...busy, cycle: { ...cycle, ...change } })).toMatchObject({ status: 'unconfirmed', proposed: [] });
    }
  });
  it('never plans past 84 h even if the policy or the cycle total would allow it', () => {
    const week = Array.from({ length: 6 }, (_, i) => period('07:00', '19:00', 8 + i));
    const plan = suggestDayPlan({
      ...input, intervals: [period('17:00', '22:00', 7), ...week, ...input.intervals],
      policy: { ...input.policy, maxWork7d: 96, nightStartsAt: '17:00' },
      cycle: { startsOn: '2026-12-07', weeks: 2, totalMinutes: 82 * 60, confirmed: true },
    });
    expect(plan).toMatchObject({ addedMinutes: 120, totalWeekMinutes: 84 * 60 });
  });
  it('requests a review rather than counting a short interruption as qualifying rest', () => {
    expect(suggestDayPlan({ ...input, intervals: [period('07:00', '09:00'), period('09:05', '12:00')] }))
      .toMatchObject({ status: 'unconfirmed', proposed: [] });
  });
  it('only picks the two documented planning statuses', () => {
    expect(planningDayKind('En Mer')).toBe('sea');
    expect(planningDayKind(' À  Terre ')).toBe('shore');
    expect(planningDayKind('Formation')).toBeNull();
    expect(planningDayKind('Repos')).toBeNull();
  });
  it('preserves the morning and reserves rest without changing the register', () => {
    const before = JSON.stringify(input);
    expect(suggestDayPlan(input)).toMatchObject({
      status: 'ready', proposed: [{ start: 780, end: 1020 }], existing: [{ start: 420, end: 720 }],
      todayMinutes: 540, totalWeekMinutes: 540, amplitudeMinutes: 600, restUntil: '2026-12-15T06:00:00.000Z',
    });
    expect(JSON.stringify(input)).toBe(before);
  });
  it('uses the shore target to plan without declaring a breach', () => {
    expect(suggestDayPlan({ ...input, kind: 'shore' })).toMatchObject({
      status: 'partial', proposed: [{ start: 780, end: 960 }], todayMinutes: 480,
    });
    expect(suggestDayPlan({ ...input, kind: 'shore', earliestMinute: 1020 }).proposed).toEqual([]);
  });
  it('does not turn a six-hour rest into a reset of 24 h totals', () => {
    const intervals = [period('08:00', '20:00', 13), period('02:00', '07:00')];
    expect(suggestDayPlan({ ...input, intervals })).toMatchObject({ status: 'blocked', proposed: [] });
  });
  it('uses actual elapsed time even if a period starts on the previous day', () => {
    const intervals = [{ startsAt: '2026-12-13T23:00:00+01:00', endsAt: '2026-12-14T01:00:00+01:00' }];
    expect(suggestDayPlan({ ...input, intervals })).toMatchObject({ status: 'unconfirmed', todayMinutes: 60, proposed: [] });
  });
  it('conserves a more restrictive night boundary, even when the browser is outside France', () => {
    expect(suggestDayPlan({ ...input, policy: { ...input.policy, nightStartsAt: '15:30:00' } }))
      .toMatchObject({ status: 'partial', proposed: [{ start: 780, end: 930 }] });
  });
  it('does not offer an already elapsed slot', () => {
    expect(suggestDayPlan({ ...input, now: new Date('2026-12-14T13:00:01+01:00') }).proposed[0].start).toBe(795);
  });
  it('reserves an hour break for a long new service', () => {
    const plan = suggestDayPlan({ ...input, intervals: [], earliestMinute: 420,
      now: new Date('2026-12-14T05:30:00+01:00'), requestedMinutes: 660 });
    expect(plan.proposed).toEqual([{ start: 420, end: 750 }, { start: 810, end: 1140 }]);
  });
  it('will not assume the 84-hour exception or erase a prior service at a week boundary', () => {
    const intervals = Array.from({ length: 6 }, (_, idx) => period('07:00', '19:00', 8 + idx));
    expect(suggestDayPlan({ ...input, policy: { ...input.policy, maxWork7d: 84, minRest7d: 52 }, intervals }))
      .toMatchObject({ status: 'blocked', proposed: [] });
  });
  it('keeps already scheduled work and handles overlapping intervals without double counting', () => {
    const intervals = [period('07:00', '11:00'), period('10:00', '12:00'), period('04:00', '08:00', 15)];
    expect(suggestDayPlan({ ...input, intervals })).toMatchObject({ status: 'blocked', todayMinutes: 300 });
  });
  it.each([{ historyConfirmed: false }, { weeklyRestConfirmed: false }, { policy: null },
    { policy: { ...input.policy, nightStartsAt: null } }, { date: '2026-12-15' },
    { date: '2026-10-25', now: new Date('2026-10-25T10:00Z') },
    { date: '2026-03-29', now: new Date('2026-03-29T10:00Z') },
    { intervals: [{ startsAt: 'invalid', endsAt: 'invalid' }] },
  ])('does not infer compliance from an uncertain context %#', change => {
    expect(suggestDayPlan({ ...input, ...change })).toMatchObject({ status: 'unconfirmed', proposed: [] });
  });
});
