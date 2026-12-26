import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { workingTimeNonCompliantDates } from './workingTimeCompliance';
import {
  fetchWorkingTimeEntryRecommendation,
  fetchWorkingTimePhasesRecommendation,
  fetchWorkingTimeAssignmentAnalysis,
  fetchWorkingTimeDayContext,
  fetchWorkingTimeWorkspace,
  getOrCreateWorkingTimeRegister,
  saveWorkingTimeDayComment,
  saveWorkingTimeInterval,
  saveWorkingTimePhases,
  transitionWorkingTimeRegister,
  workingTimeErrorMessage,
} from './workingTimeQueries';

function queryResult(data: unknown, onCall?: (method: string, args: unknown[]) => void) {
  const result = { data, error: null };
  let from = 0;
  let to = 999;
  let scoped = data;
  const query = new Proxy({}, {
    get(_target, property) {
      if (property === 'then') {
        return (resolve: (value: typeof result) => unknown) => Promise.resolve({
          ...result, data: Array.isArray(scoped) ? scoped.slice(from, to + 1) : scoped,
        }).then(resolve);
      }
      return (...args: unknown[]) => {
        onCall?.(String(property), args);
        if (property === 'range') [from, to] = args as [number, number];
        if (property === 'in' && Array.isArray(scoped)) {
          const [column, values] = args as [string, unknown[]];
          scoped = scoped.filter((row) => values.includes((row as Record<string, unknown>)[column]));
        }
        return query;
      };
    },
  });
  return query;
}

function workspaceClient() {
  const queryCalls: Array<{ table: string; method: string; args: unknown[] }> = [];
  const rows: Record<string, unknown[]> = {
    working_time_registers: [{
      id: 10, company_id: 1, person_id: 42, period_kind: 'weekly',
      period_start: '2026-08-03', period_end: '2026-08-09', status: 'draft',
      work_rest_policy_id: 5,
      people: { first_name: 'Alex', last_name: 'MARIN', function_label: 'Matelot' },
    }],
    working_time_intervals: [{
      id: 20, register_id: 10, company_id: 1, person_id: 42,
      local_work_date: '2026-08-03', starts_at: '2026-08-03T06:00:00Z', ends_at: '2026-08-03T14:00:00Z',
      timezone_name: 'Europe/Paris', utc_offset_minutes: 120, vessel_id: 7,
      watch_group: 'Bordée 1', comment: null, author_user_id: 'user', author_person_id: 42,
      source_type: 'manual', source_reference: null, source_record_key: null,
    }],
    working_time_calculation_windows: [{
      id: 30, company_id: 1, person_id: 42, window_end: '2026-08-03T16:00:00Z',
      local_window_end_date: '2026-08-03', timezone_name: 'Europe/Paris', vessel_id: 7,
      work_rest_policy_id: 5, work_24h_seconds: 28800, rest_24h_seconds: 57600,
      longest_rest_24h_seconds: 57600, rest_period_count_24h: 1,
      work_7d_seconds: 28800, rest_7d_seconds: 576000, night_work_24h_seconds: 0,
      is_compliant: false, violation_codes: ['work_24h'], calculation_version: 1,
      calculated_at: '2026-08-03T16:00:01Z',
    }],
    planning_work_rest_policies: [{
      id: 5, name: 'Politique datée', max_work_24h: 12, min_rest_24h: 10,
      max_work_7d: 84, min_rest_7d: 52, min_consecutive_rest_hours: 6,
      max_rest_periods_24h: 6, max_night_work_24h: 10,
    }],
    working_time_day_comments: [{
      id: 40, register_id: 10, person_id: 42, local_work_date: '2026-08-03',
      cause_category: 'unexpected_operation', operational_context: 'Opération pont prolongée',
      immediate_action: 'Relève organisée', compensatory_rest_plan: 'Repos le lendemain',
      comment: 'Opération urgente', authored_by: 'captain', authored_by_person_id: 9,
      updated_at: '2026-08-03T17:00:00Z',
    }],
    working_time_profile_signatures: [{
      id: 50, person_id: 42, version_number: 2, storage_bucket: 'working-time-signatures',
      storage_path: '1/42/signature.png', mime_type: 'image/png', file_size_bytes: 1234,
      sha256: 'a'.repeat(64), valid_from: '2026-01-01T00:00:00Z',
    }],
    working_time_validations: [{
      id: 60, register_id: 10, event_type: 'sailor_signed', previous_status: 'awaiting_sailor_signature', new_status: 'submitted',
      actor_identity_snapshot: { first_name: 'Alex', last_name: 'MARIN', roles: ['marin'] },
      signature_snapshot: { signature_id: 50, signer_person_id: 42, signer_name: 'Alex MARIN', signer_roles: ['marin'], signed_at: '2026-08-03T18:00:00Z', version_number: 2, storage_bucket: 'working-time-signatures', storage_path: '1/42/signature.png', mime_type: 'image/png', file_size_bytes: 1234, sha256: 'a'.repeat(64) },
      interval_snapshot: [], non_compliance_snapshot: [], comment: 'Signature explicite', occurred_at: '2026-08-03T18:00:00Z',
    }],
    vessels: [{ id: 7, name: 'Navire Test', acronym: 'NT', registration_number: 'CH 1234', imo_number: '9213870' }],
  };
  const client = {
    from: vi.fn((table: string) => queryResult(rows[table] || [], (method, args) => {
      queryCalls.push({ table, method, args });
    })),
    rpc: vi.fn().mockResolvedValue({
      data: {
        current_person_id: 42,
        readable_people: [{ person_id: 42, first_name: 'Alex', last_name: 'MARIN', function_label: 'Matelot', grade_label: 'Pont', departed_on: null, active: true, is_self: true }],
        editable_people: [{ person_id: 42, first_name: 'Alex', last_name: 'MARIN', function_label: 'Matelot', grade_label: 'Pont', departed_on: null, active: true, is_self: true }],
      },
      error: null,
    }),
  } as unknown as SupabaseClient;
  return { client, queryCalls, rows };
}

describe('working-time workflow queries', () => {
  it('restricts vessel queries to the readable target and retains the approver signature', async () => {
    const { client, queryCalls } = workspaceClient();
    vi.mocked(client.rpc).mockResolvedValue({
      data: { current_person_id: 9, readable_people: [{ person_id: 42 }, { person_id: 9 }] },
      success: true, error: null, status: 200, statusText: 'OK', count: null,
    });
    const result = await fetchWorkingTimeWorkspace(client, { start: '2026-08-01', end: '2026-08-31' }, 42);
    expect(result.readablePeople.map(person => person.personId)).toEqual([42]);
    for (const table of ['working_time_registers', 'working_time_intervals', 'working_time_calculation_windows', 'working_time_day_comments']) {
      expect(queryCalls).toContainEqual({ table, method: 'in', args: ['person_id', [42]] });
    }
    expect(queryCalls).toContainEqual({ table: 'working_time_profile_signatures', method: 'in', args: ['person_id', [42, 9]] });
    expect(queryCalls).toContainEqual({ table: 'working_time_day_approvals', method: 'eq', args: ['person_id', 42] });
  });

  it('fails closed before reading registers when the selected person is outside the authorized scope', async () => {
    const { client } = workspaceClient();
    await expect(fetchWorkingTimeWorkspace(client, { start: '2026-08-01', end: '2026-08-31' }, 99)).rejects.toThrow('inaccessible');
    expect(client.from).not.toHaveBeenCalled();
  });

  it('retains server violation codes including calculation-day and future codes without changing the verdict', async () => {
    const { client, rows } = workspaceClient();
    rows.working_time_calculation_windows = [{
      ...(rows.working_time_calculation_windows[0] as Record<string, unknown>),
      violation_codes: ['amplitude', 'rest_interval', 'future_server_rule'],
      calculation_version: 4,
      is_compliant: false,
    }];

    const result = await fetchWorkingTimeWorkspace(client, { start: '2026-08-01', end: '2026-08-31' });

    expect(result.calculations[0]).toMatchObject({
      violationCodes: ['amplitude', 'rest_interval', 'future_server_rule'],
      calculationVersion: 4,
      isCompliant: false,
    });
  });

  it('reads the actual amplitude and rest-interval thresholds instead of assuming default values', async () => {
    const { client, rows, queryCalls } = workspaceClient();
    rows.planning_work_rest_policies = [{
      ...(rows.planning_work_rest_policies[0] as Record<string, unknown>),
      max_amplitude_hours: '15.5',
      max_interval_between_rests_hours: 13.25,
      night_starts_at: '20:00:00',
      night_ends_at: '06:00:00',
    }];

    const result = await fetchWorkingTimeWorkspace(client, { start: '2026-08-01', end: '2026-08-31' });

    expect(result.policies[0]).toMatchObject({ maxAmplitudeHours: 15.5, maxIntervalBetweenRestsHours: 13.25,
      nightStartsAt: '20:00:00', nightEndsAt: '06:00:00' });
    const select = queryCalls.find((call) => call.table === 'planning_work_rest_policies' && call.method === 'select');
    expect(String(select?.args[0]).split(',')).toEqual(expect.arrayContaining(['max_amplitude_hours', 'max_interval_between_rests_hours']));
  });

  it('preserves unavailable amplitude and rest-interval thresholds as null for historical payloads', async () => {
    const { client } = workspaceClient();

    const result = await fetchWorkingTimeWorkspace(client, { start: '2026-08-01', end: '2026-08-31' });

    expect(result.policies[0]).toMatchObject({ maxAmplitudeHours: null, maxIntervalBetweenRestsHours: null });
  });

  it.each([true, false, null])('preserves an explicit daily edit permission and does not coerce %s', async (permission) => {
    const rpc = vi.fn().mockResolvedValue({ data: { assignment_id: null, captain_candidates: [], actor_can_edit_day: permission, register_id: 10 }, error: null });
    const result = await fetchWorkingTimeDayContext({ rpc } as unknown as SupabaseClient, { personId: 42, registerId: 10, localWorkDate: '2026-08-03' });
    expect(rpc).toHaveBeenCalledOnce();
    expect(result.canEdit).toBe(typeof permission === 'boolean' ? permission : undefined);
  });
  it('rejects a daily permission bound to another monthly register', async () => {
    const client = { rpc: vi.fn().mockResolvedValue({ data: { actor_can_edit_day: true, register_id: 99 }, error: null }) } as unknown as SupabaseClient;
    await expect(fetchWorkingTimeDayContext(client, { personId: 42, registerId: 10, localWorkDate: '2026-08-03' })).rejects.toThrow('ne correspond plus au registre');
  });
  it('distinguishes entry and signature access from the grant to modify already recorded data', async () => {
    const client = { rpc: vi.fn().mockResolvedValue({ data: {
      actor_can_edit_day: true, actor_can_modify_recorded_data: false, day_has_recorded_data: true, register_id: 10,
    }, error: null }) } as unknown as SupabaseClient;
    await expect(fetchWorkingTimeDayContext(client, { personId: 42, registerId: 10, localWorkDate: '2026-08-03' })).resolves.toMatchObject({
      canEdit: true, canModifyRecordedData: false, dayHasRecordedData: true,
    });
  });
  it('loads every historical validation for the visible registers beyond the global row cap', async () => {
    const { client, rows, queryCalls } = workspaceClient();
    const event = rows.working_time_validations[0] as Record<string, unknown>;
    rows.working_time_validations = [
      ...Array.from({ length: 1001 }, (_, index) => ({ ...event, id: index + 1, register_id: 999 })),
      ...Array.from({ length: 1201 }, (_, index) => ({ ...event, id: index + 2000, register_id: 10 })),
    ];
    const result = await fetchWorkingTimeWorkspace(client, { start: '2026-08-01', end: '2026-08-31' });
    expect(result.validations).toHaveLength(1201);
    expect(result.validations.at(-1)?.signatureSnapshot).toMatchObject({ signerName: 'Alex MARIN', storagePath: '1/42/signature.png' });
    expect(queryCalls).toContainEqual({ table: 'working_time_validations', method: 'in', args: ['register_id', [10]] });
    expect(queryCalls).toContainEqual({ table: 'working_time_validations', method: 'range', args: [1000, 1499] });
    expect(queryCalls).toContainEqual({ table: 'working_time_validations', method: 'order', args: ['id'] });
    expect(queryCalls.some((call) => call.table === 'working_time_validations' && call.method === 'limit')).toBe(false);
  });
  it('loads late-month violations and approvals beyond the API row cap', async () => {
    const { client, rows, queryCalls } = workspaceClient();
    const calculation = rows.working_time_calculation_windows[0] as Record<string, unknown>;
    rows.working_time_calculation_windows = Array.from({ length: 1201 }, (_, index) => ({
      ...calculation, id: index + 1, is_compliant: index === 1200,
      violation_codes: index === 1200 ? [] : ['work_24h'],
    }));
    // The only late-month violation must survive after two complete pages.
    rows.working_time_calculation_windows[1200] = {
      ...calculation, id: 1201, window_end: '2026-08-24T16:00:00Z', local_window_end_date: '2026-08-24',
    };
    const interval = rows.working_time_intervals[0] as Record<string, unknown>;
    rows.working_time_intervals = Array.from({ length: 1201 }, (_, index) => ({ ...interval, id: index + 1 }));
    rows.working_time_intervals[1200] = {
      ...interval, id: 1201, local_work_date: '2026-08-24', starts_at: '2026-08-24T06:00:00Z', ends_at: '2026-08-24T14:00:00Z',
    };
    rows.working_time_day_approvals = Array.from({ length: 2101 }, (_, index) => ({
      id: index + 1, company_id: 1, register_id: 10, person_id: 42, local_work_date: '2026-08-24',
      status: 'submitted', approver_person_id: 9,
    }));
    const workspace = await fetchWorkingTimeWorkspace(client, { start: '2026-08-01', end: '2026-08-31' });
    expect(workspace.calculations).toHaveLength(1201);
    expect(workspace.intervals).toHaveLength(1201);
    expect(workspace.dayApprovals).toHaveLength(2101);
    expect(workingTimeNonCompliantDates(workspace.calculations, workspace.intervals)).toContain('2026-08-24');
    expect(queryCalls).toContainEqual({ table: 'working_time_calculation_windows', method: 'range', args: [1000, 1499] });
    expect(queryCalls).toContainEqual({ table: 'working_time_calculation_windows', method: 'order', args: ['id'] });
  });

  it('retains adjacent-month context for rolling violations without widening the register scope', async () => {
    const { client, rows, queryCalls } = workspaceClient();
    const interval = rows.working_time_intervals[0] as Record<string, unknown>;
    rows.working_time_intervals.push({
      ...interval, id: 21, local_work_date: '2026-07-31', starts_at: '2026-07-31T06:00:00Z', ends_at: '2026-07-31T20:00:00Z',
    });
    const calculation = rows.working_time_calculation_windows[0] as Record<string, unknown>;
    rows.working_time_calculation_windows.push({
      ...calculation, id: 31, local_window_end_date: '2026-09-01', window_end: '2026-09-01T01:00:00Z',
    });
    const workspace = await fetchWorkingTimeWorkspace(client, { start: '2026-08-01', end: '2026-08-31' });
    expect(workspace.intervals.some((item) => item.localWorkDate === '2026-07-31')).toBe(true);
    expect(workspace.calculations.some((item) => item.localWindowEndDate === '2026-09-01')).toBe(true);
    expect(queryCalls).toContainEqual({ table: 'working_time_intervals', method: 'gte', args: ['local_work_date', '2026-07-25'] });
    expect(queryCalls).toContainEqual({ table: 'working_time_calculation_windows', method: 'lte', args: ['local_window_end_date', '2026-09-07'] });
    expect(queryCalls).toContainEqual({ table: 'working_time_registers', method: 'gte', args: ['period_end', '2026-08-01'] });
  });

  it('rejects a failed later page instead of displaying incomplete compliance as zero alerts', async () => {
    const { client, rows } = workspaceClient();
    const originalFrom = vi.mocked(client.from).getMockImplementation()!;
    vi.mocked(client.from).mockImplementation(((table: string) => {
      if (table !== 'working_time_calculation_windows') return originalFrom(table);
      const query = new Proxy({}, {
        get(_target, property) {
          if (property === 'range') return (from: number) => Promise.resolve(from === 0
            ? { data: Array.from({ length: 500 }, () => rows[table][0]), error: null }
            : { data: null, error: { message: 'Calculation page unavailable' } });
          return () => query;
        },
      });
      return query;
    }) as typeof client.from);
    await expect(fetchWorkingTimeWorkspace(client, { start: '2026-08-01', end: '2026-08-31' }))
      .rejects.toThrow('Calculation page unavailable');
  });

  it('loads and maps all read-only workflow sources in one workspace request', async () => {
    const { client, queryCalls } = workspaceClient();
    const workspace = await fetchWorkingTimeWorkspace(client, { start: '2026-08-01', end: '2026-08-31' });

    expect(client.rpc).toHaveBeenNthCalledWith(1, 'ensure_working_time_registers_for_period', {
      p_starts_on: '2026-08-01',
      p_ends_on: '2026-08-31',
    });
    expect(client.rpc).toHaveBeenNthCalledWith(2, 'working_time_entry_context', {
      p_starts_on: '2026-08-01',
      p_ends_on: '2026-08-31',
    });
    expect(workspace.currentPersonId).toBe(42);
    expect(workspace.readablePeople[0]).toMatchObject({ personId: 42, gradeLabel: 'Pont', departedOn: null, active: true, isSelf: true });
    expect(workspace.editablePeople[0]).toMatchObject({ personId: 42, gradeLabel: 'Pont', active: true, isSelf: true });
    expect(workspace.registers[0]).toMatchObject({ id: 10, personName: 'Alex MARIN', status: 'draft' });
    expect(workspace.intervals[0]).toMatchObject({ id: 20, timezoneName: 'Europe/Paris' });
    expect(workspace.calculations[0]).toMatchObject({ isCompliant: false, violationCodes: ['work_24h'] });
    expect(workspace.policies[0]).toMatchObject({ id: 5, name: 'Politique datée', maxWork24h: 12 });
    expect(workspace.dayComments[0].comment).toBe('Opération urgente');
    expect(workspace.dayComments[0].causeCategory).toBe('unexpected_operation');
    expect(workspace.signatures[0]).toMatchObject({ personId: 42, versionNumber: 2 });
    expect(workspace.validations[0].signatureSnapshot).toMatchObject({ signerName: 'Alex MARIN', versionNumber: 2 });
    expect(workspace.vessels[0]).toMatchObject({ registrationNumber: 'CH 1234', imoNumber: '9213870' });
    expect(queryCalls.filter(({ method }) => method === 'in')).toEqual(expect.arrayContaining([
      { table: 'working_time_registers', method: 'in', args: ['person_id', [42]] },
      { table: 'working_time_intervals', method: 'in', args: ['person_id', [42]] },
      { table: 'working_time_calculation_windows', method: 'in', args: ['person_id', [42]] },
      { table: 'working_time_day_comments', method: 'in', args: ['person_id', [42]] },
      { table: 'working_time_profile_signatures', method: 'in', args: ['person_id', [42]] },
    ]));
    expect(queryCalls).toContainEqual({
      table: 'working_time_day_approvals',
      method: 'or',
      args: ['person_id.in.(42),approver_person_id.eq.42'],
    });
  });

  it('sends only raw timestamps and interval context to the authoritative RPC', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 20, error: null });
    const client = { rpc } as unknown as SupabaseClient;

    await saveWorkingTimeInterval(client, {
      registerId: 10,
      startsAt: '2026-08-03T06:00:00Z',
      endsAt: '2026-08-03T14:00:00Z',
      timezoneName: 'Europe/Paris',
      vesselId: 7,
      watchGroup: 'Bordée 1',
      comment: 'Quart',
      intervalId: null,
    });

    expect(rpc).toHaveBeenCalledWith('save_working_time_interval', {
      p_register_id: 10,
      p_starts_at: '2026-08-03T06:00:00Z',
      p_ends_at: '2026-08-03T14:00:00Z',
      p_timezone_name: 'Europe/Paris',
      p_vessel_id: 7,
      p_watch_group: 'Bordée 1',
      p_comment: 'Quart',
      p_interval_id: null,
    });
  });

  it('maps the authoritative entry guidance without calculating quotas in the browser', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: {
        status: 'conforme', policy_id: 5, policy_name: 'Politique datée', already_non_compliant: false,
        available_24h_seconds: 14400, available_7d_seconds: 180000,
        work_24h_seconds: 28800, work_7d_seconds: 79200,
        rest_24h_seconds: 57600, longest_rest_24h_seconds: 43200,
        rest_impact_seconds: -14400, consecutive_rest_impact_seconds: -3600,
        max_additional_seconds: 14400, latest_end_at: '2026-08-03T16:00:00Z',
        next_resume_at: '2026-08-03T22:00:00Z', violation_codes: [],
      },
      error: null,
    });
    const client = { rpc } as unknown as SupabaseClient;

    const result = await fetchWorkingTimeEntryRecommendation(client, {
      personId: 42,
      proposedStart: '2026-08-03T08:00:00Z',
      proposedEnd: '2026-08-03T12:00:00Z',
      timezoneName: 'Europe/Paris',
      vesselId: 7,
      watchGroup: 'Bordée 1',
      excludeIntervalId: 20,
    });

    expect(rpc).toHaveBeenCalledWith('working_time_interval_recommendation', {
      p_person_id: 42,
      p_proposed_start: '2026-08-03T08:00:00Z',
      p_proposed_end: '2026-08-03T12:00:00Z',
      p_timezone_name: 'Europe/Paris',
      p_vessel_id: 7,
      p_watch_group: 'Bordée 1',
      p_exclude_interval_id: 20,
    });
    expect(result).toMatchObject({
      status: 'conforme',
      available24hSeconds: 14400,
      maxAdditionalSeconds: 14400,
      latestEndAt: '2026-08-03T16:00:00Z',
    });
  });

  it('sends disjoint phases as one authoritative recommendation and one atomic save', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { status: 'conforme', phase_count: 2 }, error: null });
    const client = { rpc } as unknown as SupabaseClient;
    const phases = [
      { startsAt: '2026-08-03T08:00:00Z', endsAt: '2026-08-03T10:00:00Z' },
      { startsAt: '2026-08-03T14:00:00Z', endsAt: '2026-08-03T16:00:00Z' },
    ];

    await fetchWorkingTimePhasesRecommendation(client, { personId: 42, phases, timezoneName: 'Europe/Paris', vesselId: 7, watchGroup: 'A' });
    rpc.mockResolvedValueOnce({ data: [31, 32], error: null });
    await expect(saveWorkingTimePhases(client, { registerId: 10, phases, timezoneName: 'Europe/Paris', vesselId: 7, watchGroup: 'A', comment: null })).resolves.toEqual([31, 32]);

    expect(rpc).toHaveBeenNthCalledWith(1, 'working_time_phases_recommendation', expect.objectContaining({
      p_person_id: 42,
      p_phases: [{ starts_at: phases[0].startsAt, ends_at: phases[0].endsAt }, { starts_at: phases[1].startsAt, ends_at: phases[1].endsAt }],
    }));
    expect(rpc).toHaveBeenNthCalledWith(2, 'save_working_time_phases', expect.objectContaining({ p_register_id: 10 }));
  });

  it('uses explicit RPCs for register creation, captain comments and workflow transitions', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 99, error: null });
    const client = { rpc } as unknown as SupabaseClient;

    await getOrCreateWorkingTimeRegister(client, { personId: 42, periodKind: 'weekly', periodStart: '2026-08-03' });
    await saveWorkingTimeDayComment(client, {
      registerId: 99,
      localWorkDate: '2026-08-04',
      causeCategory: 'unexpected_operation',
      operationalContext: 'Opération prolongée',
    });
    await transitionWorkingTimeRegister(client, { registerId: 99, action: 'captain_validate' });

    expect(rpc).toHaveBeenNthCalledWith(1, 'get_or_create_working_time_register', {
      p_person_id: 42, p_period_kind: 'weekly', p_period_start: '2026-08-03',
    });
    expect(rpc).toHaveBeenNthCalledWith(2, 'save_working_time_day_comment', {
      p_register_id: 99,
      p_local_work_date: '2026-08-04',
      p_cause_category: 'unexpected_operation',
      p_operational_context: 'Opération prolongée',
      p_immediate_action: null,
      p_compensatory_rest_plan: null,
      p_comment: null,
    });
    expect(rpc).toHaveBeenNthCalledWith(3, 'transition_working_time_register', {
      p_register_id: 99, p_action: 'captain_validate', p_comment: null,
    });
  });

  it('parses assignment chains and sends all pending dates and correction ids in one read-only batch', async () => {
    const rpc = vi.fn().mockResolvedValue({ error: null, data: {
      status: 'conforme', analysis_version: 3,
      assignment_coverage: [{ assignment_id: '42', scope_starts_at: '2026-10-12T00:00:00Z',
        scope_ends_at: '2026-10-19T00:00:00Z', status: 'projected',
        windows: [{ starts_at: '2026-10-12T00:00:00Z', ends_at: '2026-10-13T00:00:00Z' }], uncovered_ranges: [] }],
      available_slots: [{ starts_at: '2026-10-13T18:00:00Z', ends_at: '2026-10-13T18:30:00Z' }],
    } });
    const phases = [{ startsAt: '2026-10-13T04:00:00Z', endsAt: '2026-10-13T12:00:00Z' },
      { startsAt: '2026-10-14T04:00:00Z', endsAt: '2026-10-14T12:00:00Z' }];
    const result = await fetchWorkingTimeAssignmentAnalysis({ rpc } as unknown as SupabaseClient, {
      personId: 9, periodStart: '2026-10-01', periodEnd: '2026-10-31', timezoneName: 'UTC', phases, excludeIntervalIds: [15, 16],
    });
    expect(rpc).toHaveBeenCalledWith('working_time_assignment_analysis', expect.objectContaining({
      p_phases: phases.map((phase) => ({ starts_at: phase.startsAt, ends_at: phase.endsAt })), p_exclude_interval_ids: [15, 16],
    }));
    expect(result.assignmentCoverage?.[0]).toMatchObject({ assignmentId: 42, status: 'projected', uncoveredRanges: [],
      windows: [{ startsAt: '2026-10-12T00:00:00Z', endsAt: '2026-10-13T00:00:00Z' }] });
    expect(result.availableSlots).toEqual([{ startsAt: '2026-10-13T18:00:00Z', endsAt: '2026-10-13T18:30:00Z' }]);
  });

  it('ignores malformed explanatory windows and keeps an unknown assignment neutral', async () => {
    const rpc = vi.fn().mockResolvedValue({ error: null, data: { status: 'conforme', assignment_coverage: [null,
      { assignment_id: null, scope_starts_at: '2026-10-12T00:00:00Z', scope_ends_at: '2026-10-13T00:00:00Z', status: 'unknown', windows: [], uncovered_ranges: [] }],
      analysis_windows: [{ code: 'rest_24h', value: 'wrong', threshold: 36000, window_starts_at: 'bad', window_ends_at: 'bad' }],
      available_slots: [{ starts_at: 'bad', ends_at: 'bad' }],
    } });
    const result = await fetchWorkingTimeAssignmentAnalysis({ rpc } as unknown as SupabaseClient, {
      personId: 9, periodStart: '2026-10-01', periodEnd: '2026-10-31', timezoneName: 'UTC',
    });
    expect(result.assignmentCoverage).toHaveLength(1);
    expect(result.assignmentCoverage?.[0].status).toBe('unknown');
    expect(result.analysisWindows).toEqual([]);
    expect(result.availableSlots).toEqual([]);
  });

  it('translates server authorization failures into actionable interface messages', () => {
    expect(workingTimeErrorMessage(new Error('WORKING_TIME_CAPTAIN_NOT_IN_WATCH.')))
      .toBe('Sélectionnez un capitaine affecté à votre bordée pour cette journée.');
    expect(workingTimeErrorMessage(new Error('WORKING_TIME_NON_COMPLIANCE_DETAILS_REQUIRED.')))
      .toBe('Chaque journée non conforme exige une catégorie de cause et un contexte opérationnel.');
    expect(workingTimeErrorMessage(new Error('WORKING_TIME_ENTRY_WINDOW_CLOSED.')))
      .toBe('La saisie de ce mois est clôturée depuis le 6 du mois suivant.');
    expect(workingTimeErrorMessage(new Error('WORKING_TIME_DRAFT_DISCARD_FORBIDDEN.')))
      .toBe('Seul un registre entièrement vide peut être retiré. Les heures enregistrées sont protégées.');
    expect(workingTimeErrorMessage(new Error('canceling statement due to statement timeout')))
      .toBe('Le serveur a mis trop de temps à actualiser le suivi. Vérifiez l’état de la journée avant de relancer l’action.');
  });
});
