import { describe, expect, it, vi } from 'vitest';
import { fetchQhseReportProjectOptions, fetchQhseReportSnapshot } from './qhseReportData';

function createClient(extra: Record<string, Array<Record<string, unknown>>> = {}) {
  const tables: Record<string, Array<Record<string, unknown>>> = {
    projects: [
      { id: 1, project_code: 'P144', title: 'Projet clôturé', archived_at: '2026-10-10T10:00:00Z' },
      { id: 2, project_code: 'P145', title: 'Projet actif', archived_at: null },
    ],
    vessels: [{ id: 3, name: 'GOURY' }],
    dpr_reports: [{ id: 42, report_date: '2026-09-01', project_id: 1, vessel_id: 3, status: 'validated' }],
    dpr_daily_metrics: [{ dpr_id: 42, fuel_consumed_liters: 125 }],
    ...extra,
  };
  const queries: Array<{ table: string; is: ReturnType<typeof vi.fn>; select: ReturnType<typeof vi.fn> }> = [];
  const from = vi.fn((table: string) => {
    let rows = tables[table] || [];
    const query: Record<string, unknown> = {
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(resolve, reject),
    };
    ['order', 'in', 'eq', 'gte', 'lte', 'limit'].forEach((method) => {
      query[method] = vi.fn(() => query);
    });
    const select = vi.fn((columns: string) => {
      if (table === 'people' || table === 'hr_documents') {
        rows = rows.map((row) => Object.fromEntries(columns.split(',').map((column) => [column, row[column]])));
      }
      return query;
    });
    query.select = select;
    query.neq = (column: string, value: unknown) => {
      rows = rows.filter((row) => row[column] !== value);
      return query;
    };
    const is = vi.fn((column: string, value: unknown) => {
      rows = rows.filter((row) => value === null ? row[column] == null : row[column] === value);
      return query;
    });
    query.is = is;
    query.range = vi.fn((start: number, end: number) => Promise.resolve({ data: rows.slice(start, end + 1), error: null }));
    queries.push({ table, is, select });
    return query;
  });
  return { client: { from, rpc: vi.fn().mockResolvedValue({ data: [], error: null }) } as never, queries };
}

describe('KPI personnel and document projections', () => {
  const scope = { year: 2026, vesselId: null, vesselName: '' };
  const seed = { actions: [], actionTypes: [], hseDashboard: null };
  it('skips both HR tables when the role or the radar-only request excludes personnel', async () => {
    const { client, queries } = createClient();
    const snapshot = await fetchQhseReportSnapshot(client, scope, seed, { includeHr: false });
    expect(queries.some(({ table }) => table === 'people' || table === 'hr_documents')).toBe(false);
    expect(snapshot.people).toEqual([]);
    expect(snapshot.hrDocuments).toBeUndefined();
    expect(snapshot.reports).toHaveLength(1);
  });

  it('does not request disabled document sections or medical rows and flags', async () => {
    const blocked = createClient({ hr_visibility_rules: [{ scope: 'section', item_key: 'documents', visible_to_roles: ['admin'] }] });
    await fetchQhseReportSnapshot(blocked.client, scope, seed, { includeHr: true, hrRoles: ['armement'] });
    expect(blocked.queries.some(({ table }) => table === 'hr_documents')).toBe(false);
    const restricted = createClient({
      hr_visibility_rules: [{ scope: 'document_type', item_key: 'medical_visit', visible_to_roles: ['admin'] }],
      hr_documents: [{ id: 1, person_id: 1, category_key: 'medical_visit' }, { id: 2, person_id: 1, category_key: 'deck' }],
    });
    const data = await fetchQhseReportSnapshot(restricted.client, scope, seed, { includeHr: true, hrRoles: ['direction'] });
    expect(data.hrDocuments?.map(({ id }) => id)).toEqual([2]);
    expect(restricted.queries.find(({ table }) => table === 'hr_documents')?.select.mock.calls[0][0]).not.toContain('medical_unfit');
  });

  it('paginates minimal projections while retaining contracts, demographics, compliance and training dates', async () => {
    const periods = [{ hiredOn: '2021-01-03', departedOn: '2024-01-03', contractType: 'CDI', departureReason: 'Retraite' }];
    const { client, queries } = createClient({
      people: Array.from({ length: 501 }, (_, i) => ({
        id: i + 1, first_name: 'Jean', last_name: 'Exemple', function_label: 'Matelot', grade_label: 'Pont',
        role_label: 'Navigant', sex: 'M', birth_date: '1980-03-10', contract_type: 'CDI', hired_on: '2021-01-03',
        departed_on: '2024-01-03', departure_reason: 'Retraite', employment_periods: periods, active: false,
        emergency_contact_name: 'Privé', phone: 'Privé', identity_document_number: 'Privé',
      })),
      hr_documents: Array.from({ length: 501 }, (_, i) => ({
        id: i + 1, person_id: i + 1, title: 'Visite', category_key: 'medical_visit', issued_on: '2025-01-05',
        expires_on: '2026-01-05', status: 'valid', medical_unfit: true, medical_restriction: 'Privé', notes: 'Privé', storage_path: 'Privé',
      })),
    });
    const snapshot = await fetchQhseReportSnapshot(client, scope, seed, { includeHr: true });
    expect(snapshot.people[500]).toMatchObject({
      id: 501, userId: null, firstName: 'Jean', lastName: 'Exemple', functionLabel: 'Matelot', gradeLabel: 'Pont', roleLabel: 'Navigant',
      sex: 'M', birthDate: '1980-03-10', contractType: 'CDI', hiredOn: '2021-01-03', departedOn: '2024-01-03',
      departureReason: 'Retraite', employmentPeriods: periods,
    });
    expect(snapshot.hrDocuments?.[500]).toMatchObject({
      personId: 501, title: 'Visite', categoryKey: 'medical_visit', medicalUnfit: true, issuedOn: '2025-01-05', expiresOn: '2026-01-05', status: 'valid',
    });
    const hrQueries = queries.filter(({ table }) => table === 'people' || table === 'hr_documents');
    expect(hrQueries).toHaveLength(4);
    for (const { select } of hrQueries) {
      expect(select.mock.calls[0][0]).not.toMatch(/\*|user_id|phone|emergency_contact|identity_document|photo|email|address|notes|medical_restriction|medical_bridge_watch|storage|drive|file_url/);
    }
    expect(JSON.stringify(snapshot)).not.toContain('Privé');
  });
});

describe('QHSE project lifecycle', () => {
  it('offers only active projects in the scope selector', async () => {
    const { client, queries } = createClient();
    expect(await fetchQhseReportProjectOptions(client)).toEqual([{ id: 2, label: 'P145 · Projet actif' }]);
    expect(queries.find((query) => query.table === 'projects')?.is).toHaveBeenCalledWith('archived_at', null);
  });

  it('retains closed project labels and consumption in historical reports', async () => {
    const { client, queries } = createClient();
    const snapshot = await fetchQhseReportSnapshot(client, { year: 2026, vesselId: null, vesselName: '' }, {
      actions: [], actionTypes: [], hseDashboard: null,
    });
    expect(snapshot.reports).toEqual([expect.objectContaining({ id: 42, projectId: 1, projectLabel: 'P144 · Projet clôturé' })]);
    expect(snapshot.metrics).toEqual([expect.objectContaining({ dprId: 42, fuelConsumedLiters: 125 })]);
    expect(queries.find((query) => query.table === 'projects')?.is).not.toHaveBeenCalledWith('archived_at', null);
  });
});
