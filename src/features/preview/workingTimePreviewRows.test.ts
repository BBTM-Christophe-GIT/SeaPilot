import { describe, expect, it } from 'vitest';
import { editWorkingTimePreview, workingTimePreviewTable } from './workingTimePreviewRows';

type DemoRows = Record<string, unknown[]>;
type Query = PromiseLike<{ data: unknown; error: { message: string } | null }> & {
  select(columns: string): Query;
  eq(key: string, value: unknown): Query;
  in(key: string, values: readonly unknown[]): Query;
  is(key: string, value: unknown): Query;
  gte(key: string, value: unknown): Query;
  lte(key: string, value: unknown): Query;
  or(expression: string): Query;
  order(key: string, options?: { ascending?: boolean }): Query;
  range(start: number, end: number): Query;
  maybeSingle(): Query;
  delete(): PromiseLike<{ error: unknown }>;
};

const query = (table: string, rows: DemoRows) => workingTimePreviewTable(table, rows) as Query;

function fixtures() {
  const working_time_registers = [9303, 9301, 9304, 9303].map((person_id, index) => ({
    id: index + 10, person_id, company_id: 1, status: index === 2 ? 'submitted' : 'draft',
    period_start: '2026-08-01', period_end: '2026-08-31',
  }));
  const working_time_intervals = [{
    id: 21, register_id: 11, person_id: 9301, company_id: 1, voided_at: null,
    local_work_date: '2026-08-03', starts_at: '2026-08-03T08:00:00Z', ends_at: '2026-08-03T09:00:00Z',
  }, {
    id: 22, register_id: 13, person_id: 9303, company_id: 1, voided_at: null,
    local_work_date: '2026-08-04', starts_at: '2026-08-04T08:00:00Z', ends_at: '2026-08-04T09:00:00Z',
  }];
  return { working_time_registers, working_time_intervals, working_time_day_approvals: [] } as DemoRows;
}

const args = { p_register_id: 10, p_timezone_name: 'Europe/Paris', p_vessel_id: 9201, p_watch_group: ' Bordée 1 ' };

describe('working-time preview reads', () => {
  it('filters approval scope, keeps stable ordering and pages on each read', async () => {
    const rows = { working_time_day_approvals: [
      { id: 1, person_id: 9303, local_work_date: '2026-08-03', approver_person_id: 77 },
      { id: 3, person_id: 9304, local_work_date: '2026-08-03', approver_person_id: 9301 },
      { id: 2, person_id: 9305, local_work_date: '2026-08-03', approver_person_id: 77 },
      { id: 4, person_id: 9303, local_work_date: '2026-07-31', approver_person_id: 77 },
      { id: 5, person_id: 9303, local_work_date: '2026-08-18', approver_person_id: 77 },
    ] };
    const filtered = query('working_time_day_approvals', rows).select('*')
      .or('person_id.in.(9303,9304),approver_person_id.eq.9301')
      .gte('local_work_date', '2026-08-01').lte('local_work_date', '2026-08-31')
      .order('local_work_date', { ascending: false }).order('id');
    expect((await filtered.range(0, 1)).data).toEqual([rows.working_time_day_approvals[4], rows.working_time_day_approvals[0]]);
    expect((await filtered.range(2, 3)).data).toEqual([rows.working_time_day_approvals[1]]);
    expect((await filtered.range(4, 5)).data).toEqual([]);
  });

  it('returns independent copies and rejects writes on read tables', async () => {
    const rows = fixtures();
    const response = await query('working_time_registers', rows).in('person_id', [9303])
      .eq('id', 10).is('discarded_at', null).maybeSingle();
    expect(response.data).toMatchObject({ id: 10, person_id: 9303 });
    expect(response.data).not.toBe(rows.working_time_registers[0]);
    expect((await query('working_time_registers', rows).delete()).error).toBeTruthy();
    expect(workingTimePreviewTable('planning_work_rest_policies', rows)).toBeUndefined();
  });
});

describe('working-time preview entries', () => {
  it('saves ordered phases atomically and computes local dates and offsets', async () => {
    const rows = fixtures();
    const result = editWorkingTimePreview('save_working_time_phases', {
      ...args,
      p_phases: [
        { starts_at: '2026-07-31T23:00:00Z', ends_at: '2026-08-01T00:00:00Z' },
        { starts_at: '2026-07-31T22:00:00Z', ends_at: '2026-07-31T23:00:00Z' },
      ],
    }, rows);
    expect(result).toEqual({ data: [300_000_000, 300_000_001], error: null });
    expect((await query('working_time_intervals', rows).eq('register_id', 10).is('voided_at', null).order('id')).data)
      .toEqual([expect.objectContaining({ id: 300_000_000, person_id: 9303, local_work_date: '2026-08-01',
        starts_at: '2026-07-31T22:00:00.000Z', utc_offset_minutes: 120, watch_group: 'Bordée 1' }),
      expect.objectContaining({ id: 300_000_001, local_work_date: '2026-08-01' })]);
  });

  it('does not partially save a batch, and checks existing work across registers of the same person', () => {
    const rows = fixtures();
    const before = structuredClone(rows);
    const proposed = [
      { starts_at: '2026-08-04T06:00:00Z', ends_at: '2026-08-04T07:00:00Z' },
      { starts_at: '2026-08-04T08:15:00Z', ends_at: '2026-08-04T09:15:00Z' },
    ];
    expect(editWorkingTimePreview('save_working_time_phases', { ...args, p_phases: proposed }, rows)?.error?.message).toContain('chevauchent');
    expect(rows).toEqual(before);
    expect(editWorkingTimePreview('save_working_time_phases', { ...args, p_phases: [proposed[0], proposed[0]] }, rows)?.error?.message)
      .toContain('chevauchent');
    expect(rows).toEqual(before);
  });

  it('rejects invalid dates, unknown timezones, out-of-range days and attempts to edit another register', () => {
    const rows = fixtures();
    rows.working_time_day_approvals.push({ register_id: 10, local_work_date: '2026-08-06', status: 'validated' });
    const before = structuredClone(rows);
    const save = (p_starts_at: string, p_ends_at: string) => editWorkingTimePreview('save_working_time_interval', {
      ...args, p_starts_at, p_ends_at,
    }, rows);
    expect(save('2026-08-32T08:00:00Z', '2026-09-01T09:00:00Z')?.error).toBeTruthy();
    expect(save('2026-09-01T08:00:00Z', '2026-09-01T09:00:00Z')?.error).toBeTruthy();
    expect(save('2026-08-06T08:00:00Z', '2026-08-06T09:00:00Z')?.error).toBeTruthy();
    const period = { p_starts_at: '2026-08-05T08:00:00Z', p_ends_at: '2026-08-05T09:00:00Z' };
    expect(editWorkingTimePreview('save_working_time_interval', { ...args, ...period, p_timezone_name: 'Bad/Time' }, rows)?.error).toBeTruthy();
    expect(editWorkingTimePreview('save_working_time_interval', { ...args, ...period, p_interval_id: 21 }, rows)?.error).toBeTruthy();
    expect(editWorkingTimePreview('save_working_time_interval', { ...args, ...period, p_register_id: 12 }, rows)?.error).toBeTruthy();
    expect(editWorkingTimePreview('void_working_time_interval', { p_interval_id: 21, p_register_id: 10 }, rows)?.error).toBeTruthy();
    expect(rows).toEqual(before);
  });

  it('preserves the ID on edit, allows another person to work simultaneously, then withdraws without deleting', async () => {
    const rows = fixtures();
    const period = { p_starts_at: '2026-08-03T08:00:00Z', p_ends_at: '2026-08-03T09:00:00Z' };
    expect(editWorkingTimePreview('save_working_time_interval', { ...args, ...period }, rows)).toEqual({ data: 300_000_000, error: null });
    expect(editWorkingTimePreview('save_working_time_interval', { ...args, ...period, p_interval_id: 300_000_000,
      p_ends_at: '2026-08-03T10:00:00Z' }, rows)).toEqual({ data: 300_000_000, error: null });
    expect(editWorkingTimePreview('void_working_time_interval', { p_interval_id: 300_000_000 }, rows))
      .toEqual({ data: 300_000_000, error: null });
    expect(rows.working_time_intervals[2]).toMatchObject({ id: 300_000_000, ends_at: '2026-08-03T10:00:00.000Z',
      voided_at: expect.any(String) });
    expect((await query('working_time_intervals', rows).eq('register_id', 10).is('voided_at', null)).data).toEqual([]);
    expect(editWorkingTimePreview('validate_working_time_register', { p_register_id: 10 }, rows)).toBeUndefined();
  });
});
