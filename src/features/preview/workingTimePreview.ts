import { addPlanningDays, isPlanningDate, planningLocalDateTimeToUtc, todayPlanningDate } from '../planning/planningDates';
import { workingTimeEntryDateIsOpen } from '../workingTime/workingTimeEntryWindow';
import { analyzeWorkingTimePreview } from '../workingTime/preview/workingTimePreviewProjection';

type Row = Record<string, unknown>;
type Rows = (name: string) => Row[];
const crew = [
  { person_id: 9301, first_name: 'Arthur', last_name: 'DEMO', function_label: 'Capitaine', is_self: true },
  { person_id: 9303, first_name: 'Luc', last_name: 'MARTIN', function_label: 'Chef mécanicien', is_self: false },
  { person_id: 9304, first_name: 'Hugo', last_name: 'BERNARD', function_label: 'Matelot', is_self: false },
  { person_id: 9302, first_name: 'Camille', last_name: 'DURAND', function_label: '2nd Capitaine', is_self: false },
];

function assignmentFor(rows: Rows, person: number, date: string) {
  return rows('planning_assignments').find(item => item.crew_person_id === person
    && item.confirmation_status === 'confirmed' && String(item.starts_on) <= date && String(item.ends_on) >= date);
}

function registerFor(rows: Rows, person: number, date: string) {
  return rows('working_time_registers').find(item => item.person_id === person && item.period_kind === 'monthly'
    && !item.discarded_at && String(item.period_start) <= date && String(item.period_end) >= date);
}

// Use one stable register per month and crew member. The original signed August
// fixtures and any changes made in this tab must survive subsequent reads.
function prepareMonth(rows: Rows, date: string) {
  const start = date.slice(0, 7) + '-01';
  const after = addPlanningDays(start, 31).slice(0, 7) + '-01';
  const end = addPlanningDays(after, -1);
  const today = todayPlanningDate();
  let created = 0;
  crew.forEach(({ person_id, first_name, last_name, function_label }, index) => {
    if (registerFor(rows, person_id, start)) return;
    const id = Number(start.slice(0, 7).replace('-', '')) * 100 + index;
    rows('working_time_registers').push({
      id, company_id: 1, person_id, period_kind: 'monthly', period_start: start, period_end: end,
      status: 'draft', work_rest_policy_id: 9701, people: { first_name, last_name, function_label },
    });
    created++;
    if (today < start) return;
    const anchor = today <= end ? today : end;
    const from = ['07:00', '06:00', '08:00', '08:00'][index];
    const until = ['12:00', '11:00', '12:00', '12:00'][index];
    for (let offset = 0; offset < 3; offset++) {
      const day = addPlanningDays(anchor, -offset);
      if (day < start) break;
      const assignment = assignmentFor(rows, person_id, day);
      const starts_at = planningLocalDateTimeToUtc(day + 'T' + from);
      rows('working_time_intervals').push({
        id: id * 10 + offset, company_id: 1, person_id, register_id: id, local_work_date: day,
        starts_at, ends_at: planningLocalDateTimeToUtc(day + 'T' + until), timezone_name: 'Europe/Paris',
        utc_offset_minutes: (Date.parse(day + 'T' + from + ':00Z') - Date.parse(starts_at)) / 60000,
        vessel_id: assignment?.vessel_id ?? null, watch_group: assignment?.watch_group ?? null,
        comment: 'Service du matin · Démonstration', author_user_id: 'preview-user', author_person_id: 9301,
        source_type: 'manual', source_reference: null, source_record_key: null, voided_at: null,
      });
    }
  });
  return created;
}

function assignmentAnalysis(rows: Rows, args: Row, person: number, start: string, end: string) {
  const excluded = new Set(Array.isArray(args.p_exclude_interval_ids) ? args.p_exclude_interval_ids : []);
  const recorded = rows('working_time_intervals').filter(row =>
    row.person_id === person && !row.voided_at && !excluded.has(row.id));
  const pending = Array.isArray(args.p_phases) ? args.p_phases as Row[] : [];
  const history = [...recorded, ...pending].map(row => ({ startsAt: String(row.starts_at), endsAt: String(row.ends_at) }));
  const scopes = [];
  // Show projections only. A preview has no signed evidence of complete rest.
  for (let day = start; day <= end; day = addPlanningDays(day, 1)) {
    const assignment = assignmentFor(rows, person, day);
    const starts = planningLocalDateTimeToUtc(day + 'T00:00');
    const ends = planningLocalDateTimeToUtc(addPlanningDays(day, 1) + 'T00:00');
    const shifts = history.filter(item => Date.parse(item.startsAt) < Date.parse(ends) && Date.parse(item.endsAt) > Date.parse(starts));
    const gaps = shifts.flatMap(shift => {
      const estimate = analyzeWorkingTimePreview({ selectedDate: day, history, phases: [shift] });
      if (!estimate.rules.some(rule => rule.status === 'deviation') && estimate.window24.workHours <= 14) return [];
      return [{ starts_at: shift.startsAt, ends_at: shift.endsAt }];
    });
    scopes.push({
      assignment_id: assignment?.id ?? null, scope_starts_at: starts, scope_ends_at: ends,
      status: gaps.length ? 'uncovered' : assignment && shifts.length ? 'projected' : 'unknown',
      windows: [], uncovered_ranges: gaps,
    });
  }
  return { status: scopes.some(scope => scope.status === 'uncovered') ? 'non_conforme' : 'alerte',
    policy_id: 9701, assignment_coverage: scopes };
}

export function previewWorkingTimeRpc(name: string, args: Row, rows: Rows) {
  const person = Number(args.p_person_id);
  if (name === 'working_time_entry_context') {
    return { current_person_id: 9301, readable_people: crew, editable_people: crew };
  }
  if (name === 'ensure_working_time_registers_for_period') {
    const { p_starts_on: start, p_ends_on: end } = args;
    if (!isPlanningDate(start) || !isPlanningDate(end) || start > end) return undefined;
    let count = 0;
    for (let day = start.slice(0, 7) + '-01'; day <= end; day = addPlanningDays(day, 31).slice(0, 7) + '-01') {
      count += prepareMonth(rows, day);
    }
    return count;
  }
  if (!crew.some(item => item.person_id === person)) return undefined;
  if (name === 'get_or_create_working_time_register' && args.p_period_kind === 'monthly' && isPlanningDate(args.p_period_start)) {
    prepareMonth(rows, args.p_period_start);
    return registerFor(rows, person, args.p_period_start)?.id;
  }
  if (name === 'working_time_day_context' && isPlanningDate(args.p_local_work_date)) {
    const date = args.p_local_work_date;
    const register = registerFor(rows, person, date);
    if (!register) return undefined;
    const assignment = assignmentFor(rows, person, date);
    return {
      register_id: register.id,
      actor_can_edit_day: register.status === 'draft' && workingTimeEntryDateIsOpen(date, todayPlanningDate()),
      actor_can_modify_recorded_data: rows('working_time_edit_settings')[0]?.unrestricted_editing_enabled === true,
      assignment_id: assignment?.id ?? null, vessel_id: assignment?.vessel_id ?? null,
      watch_group: assignment?.watch_group ?? null, status_label: assignment ? 'En mer' : null,
      approver_person_id: assignment?.captain_person_id ?? null,
      captain_candidates: assignment ? [{ ...crew[0], name: 'Arthur DEMO' }] : [],
    };
  }
  if (name === 'working_time_assignment_analysis' && isPlanningDate(args.p_period_start) && isPlanningDate(args.p_period_end)) {
    return assignmentAnalysis(rows, args, person, args.p_period_start, args.p_period_end);
  }
  return undefined;
}
