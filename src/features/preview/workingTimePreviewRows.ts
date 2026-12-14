import { isPlanningDate } from '../planning/planningDates';

type Row = Record<string, unknown>;
type Rows = Record<string, unknown[]>;
type Result = { data: unknown; error: { message: string } | null };
type Predicate = (row: Row) => boolean;
type Phase = { start: number; end: number; day: string; utcOffset: number };

const firstPreviewId = 300_000_000;
const millisecondsPerDay = 86_400_000;
const readTables = new Set([
  'working_time_registers', 'working_time_intervals', 'working_time_calculation_windows',
  'working_time_day_comments', 'working_time_day_approvals', 'working_time_profile_signatures',
  'working_time_validations', 'working_time_import_batches',
]);

function record(value: unknown): value is Row {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function tableRows(rows: Rows, table: string) {
  return (rows[table] ?? []).filter(record);
}

function ok(data: unknown): Result {
  return { data, error: null };
}

function error(message: string): Result {
  return { data: null, error: { message } };
}

function compare(left: unknown, right: unknown) {
  return typeof left === 'number' && typeof right === 'number'
    ? left - right : String(left).localeCompare(String(right));
}

function anyOf(expression: string): Predicate {
  // PostgREST sends the approval scope as person_id.in.(…) plus approver_person_id.eq.….
  const clauses = expression.match(/[^,(]+(?:\([^)]*\))?/g) ?? [];
  const checks = clauses.map((clause): Predicate => {
    const eq = /^([\w]+)\.eq\.(.+)$/.exec(clause);
    if (eq) return (row) => row[eq[1]] != null && String(row[eq[1]]) === eq[2];
    const inList = /^([\w]+)\.in\.\(([^()]*)\)$/.exec(clause);
    if (!inList) return () => false;
    const values = inList[2].split(',');
    return (row) => row[inList[1]] != null && values.includes(String(row[inList[1]]));
  });
  return (row) => checks.some((check) => check(row));
}

export function workingTimePreviewTable(table: string, rows: Rows): object | undefined {
  if (!readTables.has(table)) return undefined;
  const filters: Predicate[] = [];
  const ordering: Array<{ key: string; ascending: boolean }> = [];
  let from = 0;
  let to = Infinity;
  let single = false;
  const add = (filter: Predicate): object => { filters.push(filter); return query; };
  const readOnly = () => Promise.resolve(error('Cette table de démonstration est en lecture seule.'));
  const query = {
    select: (): object => query,
    eq: (key: string, value: unknown) => add((row) => row[key] === value),
    in: (key: string, values: readonly unknown[]) => add((row) => values.includes(row[key])),
    is: (key: string, value: unknown) => add((row) => value === null ? row[key] == null : row[key] === value),
    gte: (key: string, value: unknown) => add((row) => row[key] != null && compare(row[key], value) >= 0),
    lte: (key: string, value: unknown) => add((row) => row[key] != null && compare(row[key], value) <= 0),
    or: (expression: string) => add(anyOf(expression)),
    order: (key: string, options?: { ascending?: boolean }): object => {
      ordering.push({ key, ascending: options?.ascending !== false });
      return query;
    },
    range: (start: number, end: number): object => { from = start; to = end; return query; },
    maybeSingle: (): object => { single = true; return query; },
    insert: readOnly,
    update: readOnly,
    upsert: readOnly,
    delete: readOnly,
    then(resolve: (result: Result) => unknown, reject?: (reason: unknown) => unknown) {
      return Promise.resolve().then(() => {
        const selected = tableRows(rows, table).filter((row) => filters.every((filter) => filter(row)));
        selected.sort((left, right) => {
          for (const { key, ascending } of ordering) {
            const a = left[key], b = right[key];
            if (a == null && b == null) continue;
            const difference = a == null ? 1 : b == null ? -1 : compare(a, b);
            if (difference) return ascending ? difference : -difference;
          }
          return 0;
        });
        const page = structuredClone(selected.slice(from, to + 1));
        if (single && page.length > 1) return error('Plusieurs résultats correspondent à la requête.');
        return ok(single ? page[0] ?? null : page);
      }).then(resolve, reject);
    },
  };
  return query;
}

function positiveId(value: unknown): number | undefined {
  const numeric = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  return typeof numeric === 'number' && Number.isSafeInteger(numeric) && numeric > 0 ? numeric : undefined;
}

function findById(rows: Row[], value: unknown): Row | undefined {
  const id = positiveId(value);
  if (!id) return undefined;
  const matches = rows.filter((row) => positiveId(row.id) === id);
  return matches.length === 1 ? matches[0] : undefined;
}

function timestamp(value: unknown): number {
  return typeof value === 'string' && isPlanningDate(value.slice(0, 10))
    && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)
    ? Date.parse(value) : NaN;
}

function readPhase(input: unknown, formatter: Intl.DateTimeFormat): Phase | null {
  if (!record(input)) return null;
  const start = timestamp(input.starts_at);
  const end = timestamp(input.ends_at);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end - start > millisecondsPerDay) return null;
  const parts = Object.fromEntries(formatter.formatToParts(start).map((part) => [part.type, part.value]));
  const offset = /^GMT([+-])(\d{2}):(\d{2})$/.exec(parts.timeZoneName ?? '');
  const utcOffset = offset ? (offset[1] === '-' ? -1 : 1) * (Number(offset[2]) * 60 + Number(offset[3])) : 0;
  return { start, end, day: `${parts.year}-${parts.month}-${parts.day}`, utcOffset };
}

function isOpenDay(day: unknown, register: Row, approvals: Row[]): boolean {
  return isPlanningDate(day) && isPlanningDate(register.period_start) && isPlanningDate(register.period_end)
    && day >= register.period_start && day <= register.period_end
    && !approvals.some((approval) => positiveId(approval.register_id) === positiveId(register.id)
      && approval.local_work_date === day && approval.status !== 'draft');
}

export function editWorkingTimePreview(name: string, args: Row, rows: Rows): Result | undefined {
  if (name !== 'save_working_time_phases' && name !== 'save_working_time_interval' && name !== 'void_working_time_interval') return undefined;
  const voiding = name === 'void_working_time_interval';
  const intervals = tableRows(rows, 'working_time_intervals');
  const current = name !== 'save_working_time_phases' && args.p_interval_id != null
    ? findById(intervals, args.p_interval_id) : undefined;
  if ((voiding || (name === 'save_working_time_interval' && args.p_interval_id != null)) && (!current || current.voided_at != null)) {
    return error('Créneau de démonstration introuvable.');
  }

  const register = findById(tableRows(rows, 'working_time_registers'), args.p_register_id ?? (voiding ? current?.register_id : undefined));
  const personId = positiveId(register?.person_id);
  const companyId = positiveId(register?.company_id);
  const registerId = positiveId(register?.id);
  if (!register || !personId || !companyId || !registerId || register.discarded_at != null
    || (register.status !== 'draft' && register.status !== 'reopened')
    || (args.p_person_id != null && positiveId(args.p_person_id) !== personId)) {
    return error('Ce registre de démonstration ne peut pas être modifié.');
  }
  const approvals = tableRows(rows, 'working_time_day_approvals');
  if (current && (positiveId(current.register_id) !== registerId || positiveId(current.person_id) !== personId
    || positiveId(current.company_id) !== companyId || !isOpenDay(current.local_work_date, register, approvals))) {
    return error('Ce créneau ne peut pas être modifié dans ce registre.');
  }
  if (voiding && current) {
    Object.assign(current, {
      voided_at: new Date().toISOString(),
      voided_by: 'preview-user',
      void_reason: typeof args.p_reason === 'string' && args.p_reason.trim() ? args.p_reason.trim() : 'Retrait depuis le registre',
    });
    return ok(positiveId(current.id));
  }

  const timezone = args.p_timezone_name;
  let formatter: Intl.DateTimeFormat;
  try {
    if (typeof timezone !== 'string' || !timezone) return error('Fuseau horaire manquant.');
    formatter = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', timeZoneName: 'longOffset' });
  } catch {
    return error('Fuseau horaire invalide.');
  }
  const inputs = name === 'save_working_time_phases' ? args.p_phases : [{ starts_at: args.p_starts_at, ends_at: args.p_ends_at }];
  if (!Array.isArray(inputs) || !inputs.length) return error('Ajoutez au moins un créneau de travail.');
  const phases = inputs.map((input) => readPhase(input, formatter)).filter((phase): phase is Phase => phase !== null)
    .sort((left, right) => left.start - right.start);
  if (phases.length !== inputs.length || phases.some((phase) => !isOpenDay(phase.day, register, approvals))) {
    return error('Horaires invalides, hors du registre ou journée verrouillée.');
  }
  const existing = intervals.filter((row) => row !== current && row.voided_at == null && positiveId(row.person_id) === personId);
  if (phases.some((phase, index) => (index > 0 && phases[index - 1].end > phase.start)
    || existing.some((row) => phase.start < timestamp(row.ends_at) && phase.end > timestamp(row.starts_at)))) {
    return error('Les créneaux de travail de cette personne se chevauchent.');
  }
  const vesselId = args.p_vessel_id == null ? null : positiveId(args.p_vessel_id);
  if (vesselId === undefined) return error('Navire de démonstration invalide.');
  const workFields = (phase: Phase) => ({
    local_work_date: phase.day, starts_at: new Date(phase.start).toISOString(), ends_at: new Date(phase.end).toISOString(),
    timezone_name: timezone, utc_offset_minutes: phase.utcOffset, vessel_id: vesselId,
    watch_group: typeof args.p_watch_group === 'string' ? args.p_watch_group.trim() || null : null,
    comment: typeof args.p_comment === 'string' ? args.p_comment.trim() || null : null,
  });
  if (current) {
    Object.assign(current, workFields(phases[0]));
    return ok(positiveId(current.id));
  }

  const highest = intervals.reduce((maximum, row) => Math.max(maximum, positiveId(row.id) ?? 0), firstPreviewId - 1);
  if (!Number.isSafeInteger(highest + phases.length)) return error('Identifiant de démonstration indisponible.');
  const created = phases.map((phase, index) => ({
    ...workFields(phase), id: highest + index + 1, register_id: registerId, person_id: personId, company_id: companyId,
    author_user_id: 'preview-user', author_person_id: 9301, source_type: 'manual',
    source_reference: null, source_record_key: null, voided_at: null,
  }));
  (rows.working_time_intervals ??= []).push(...created);
  const ids = created.map((row) => row.id);
  return ok(name === 'save_working_time_phases' ? ids : ids[0]);
}
