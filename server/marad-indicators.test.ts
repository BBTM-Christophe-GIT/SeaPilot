// @vitest-environment node
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { createMaradIndicatorsGateway } from '../api/marad-indicators';

const settings: Record<string, string> = {
  MARAD_API_KEY: 'test-secret',
  MARAD_SEAPILOT_COMPANY_ID: '42',
};
const roles = ['admin', 'direction', 'armement', 'marin', 'capitaine'];
const now = () => new Date('2026-03-28T23:30:00Z');
const fleet = [
  { id: 17, name: 'Pilote SeaPilot', length_overall: '28,40' },
  { id: 26, name: 'Vaisseau & Nord', length_overall: null },
];
const directory = [
  { id: 17, name: 'Pilote SeaPilot', lengthOverall: '28,40' },
  { id: 26, name: 'Vaisseau & Nord', lengthOverall: null },
];

interface ActorOptions {
  role?: string;
  company?: number;
  assigned?: number[];
  visible?: string[];
  activeFleet?: typeof fleet;
  enabledFleet?: number[];
  activeCompany?: boolean;
  validUser?: boolean;
  anonymous?: boolean;
  history?: unknown[];
  historyDenied?: boolean;
  savedSnapshots?: unknown[];
  savedSnapshotsError?: string;
}

function supabaseActor(options: ActorOptions = {}) {
  const {
    role = 'admin', company = 42, assigned = [17], visible = roles, activeFleet = fleet, activeCompany = true,
    enabledFleet = activeFleet.map(({ id }) => id), validUser = true, anonymous = false, history = [], historyDenied = false,
    savedSnapshots = [], savedSnapshotsError,
  } = options;
  function rows(data: unknown) {
    const result = Promise.resolve({ data, error: null });
    return { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn(() => result),
      then: result.then.bind(result) };
  }
  const permissions = rows(visible.map(role_key => ({ role_key })));
  const companies = rows(activeCompany ? { id: 42 } : null);
  const vessels = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    range: vi.fn(async (start: number, end: number) => ({ data: activeFleet.slice(start, end + 1), error: null })),
  };
  const actor = {
    from: vi.fn((table: string) => {
      if (table === 'role_module_permissions') return permissions;
      if (table === 'companies') return companies;
      if (table === 'vessels') return vessels;
      throw new Error('Unexpected table');
    }),
    rpc: vi.fn(async (name: string, args?: { target_company_id: number; required_roles?: string[]; p_vessel_ids?: number[] }) => {
      if (name === 'has_company_role') {
        return { data: args?.target_company_id === company && args.required_roles?.includes(role), error: null };
      }
      if (name === 'assigned_vessel_read_scope') return { data: assigned, error: null };
      if (name === 'get_marad_vessel_settings' && args?.target_company_id === company) return { data: enabledFleet, error: null };
      if (name === 'set_marad_vessel_settings' && args?.target_company_id === company) return { data: args.p_vessel_ids, error: null };
      if (name === 'get_marad_monthly_history') return historyDenied || args?.target_company_id !== company
        ? { data: null, error: { code: '42501' } } : { data: history, error: null };
      if (name === 'get_marad_latest_snapshots') {
        const code = args?.target_company_id === company ? savedSnapshotsError : '42501';
        return code ? { data: savedSnapshots, error: { code } } : { data: savedSnapshots, error: null };
      }
      throw new Error('Unexpected RPC');
    }),
    auth: { getUser: vi.fn(async () => ({
      data: { user: validUser ? { id: 'real-profile-fixture', is_anonymous: anonymous } : null }, error: null,
    })) },
  };
  return { actor, permissions, companies, vessels };
}

function fixture(options: ActorOptions = {}, env: Record<string, string | undefined> = {}) {
  const supabase = supabaseActor(options);
  const actor = vi.fn(() => supabase.actor as unknown as SupabaseClient);
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => Response.json([]));
  const configuration = { ...settings, ...env };
  return { ...supabase, backend: actor, fetcher, handler: createMaradIndicatorsGateway({
    getEnv: name => configuration[name], actor, fetcher, now,
  }) };
}

function request(search = '', init: RequestInit = {}) {
  return new Request('https://sea.test/api/marad-indicators' + search, {
    ...init,
    headers: init.headers ?? { Authorization: 'Bearer sea-jwt' },
  });
}

function saveSettings(vesselIds: unknown) {
  return request('', { method: 'PUT', body: JSON.stringify({ vesselIds }) });
}

describe('MARAD indicators gateway', () => {
  it('opens with scoped saved readings even without an upstream API key', async () => {
    const saved = {
      vesselId: 17, checkedAt: '2026-03-28T08:00:00Z',
      jobs: { total: 1, overdue: 0, criticalOverdue: 0, aboutToExpire: 0, onSchedule: 1, noInterval: 0 },
      parts: { total: 1, stockKnown: 1, stockCompliant: 1, outOfStock: 0, belowMinimum: 0, criticalShortages: 0 },
    };
    const { handler, actor, fetcher } = fixture({
      role: 'capitaine', savedSnapshots: [saved, { ...saved, vesselId: 26 }],
    }, { MARAD_API_KEY: undefined });
    const response = await handler(request('?view=opening'));
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await response.json()).toEqual({ status: 'ready', vessels: [directory[0]], snapshots: [saved] });
    expect(actor.rpc).toHaveBeenCalledWith('get_marad_latest_snapshots', { target_company_id: 42 });
    expect(await (await handler(request())).json()).toEqual({ status: 'unconfigured' });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('preserves the administrator directory when stored readings cannot be loaded', async () => {
    const { handler, fetcher } = fixture({ savedSnapshots: [{ vesselId: 17 }], savedSnapshotsError: 'PGRST202' });
    const response = await handler(request('?view=opening'));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ready', vessels: directory, settings: { vessels: directory } });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('discards saved readings if the database refuses their scope', async () => {
    const { handler } = fixture({ savedSnapshots: [{ vesselId: 17 }], savedSnapshotsError: '42501' });
    const response = await handler(request('?view=opening'));
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ status: 'forbidden' });
  });

  it('returns an empty opening directory without a saved-reading lookup', async () => {
    const { handler, actor, fetcher } = fixture({ role: 'marin', assigned: [17], enabledFleet: [26] });
    expect(await (await handler(request('?view=opening'))).json()).toEqual({ status: 'ready', vessels: [] });
    expect(actor.rpc.mock.calls.some(([name]) => name === 'get_marad_latest_snapshots')).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('requires an authenticated GET and accepts no additional opening query parameters', async () => {
    const { handler, actor } = fixture();
    for (const search of ['?view=opening&vesselId=17', '?view=opening&year=2026',
      '?view=opening&companyId=42', '?view=opening&view=opening']) {
      expect((await handler(request(search))).status).toBe(403);
    }
    expect((await handler(request('?view=opening', { method: 'PUT' }))).status).toBe(403);
    expect((await handler(request('?view=opening', { headers: {} }))).status).toBe(403);
    expect(actor.auth.getUser).not.toHaveBeenCalled();
    expect(actor.rpc).not.toHaveBeenCalled();
  });

  it.each([null, 17])('reads monthly aggregate history for scope %s through the authenticated database without calling MARAD', async vesselId => {
    const history = [{ month: 3, observedOn: '2026-03-29', expectedVesselCount: 1, snapshots: [] }];
    const { handler, actor, fetcher } = fixture({ role: 'capitaine', history }, { MARAD_API_KEY: undefined });
    const response = await handler(request(`?view=history&year=2026${vesselId === null ? '' : `&vesselId=${vesselId}`}`));
    expect(await response.json()).toEqual({ status: 'ready', year: 2026, months: history });
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(actor.rpc).toHaveBeenCalledExactlyOnceWith('get_marad_monthly_history', { target_company_id: 42, p_year: 2026, p_vessel_id: vesselId });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('preserves authenticated history scope and rejects invalid inputs before querying the database', async () => {
    const { handler, actor, fetcher } = fixture({ historyDenied: true });
    for (const search of ['?view=history', '?view=history&year=26', '?view=history&year=2026&vesselId=0',
      '?view=history&year=2026&year=2025', '?view=history&year=2026&companyId=5']) {
      expect((await handler(request(search))).status).toBe(403);
    }
    expect(actor.rpc).not.toHaveBeenCalled();
    expect((await handler(request('?view=history&year=2026&vesselId=26'))).status).toBe(403);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it.each(['admin', 'direction', 'armement'])('lists the active SeaPilot fleet for %s without contacting MARAD', async role => {
    const { handler, fetcher, actor, permissions, companies, vessels } = fixture({ role, assigned: [] });
    const response = await handler(request());
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await response.json()).toEqual(role === 'admin'
      ? { status: 'ready', vessels: directory, settings: { vessels: directory } }
      : { status: 'ready', vessels: directory });
    expect(actor.auth.getUser).toHaveBeenCalledWith('sea-jwt');
    expect(actor.rpc).toHaveBeenCalledWith('has_company_role', { target_company_id: 42, required_roles: ['admin', 'direction', 'armement'] });
    expect(actor.rpc).not.toHaveBeenCalledWith('assigned_vessel_read_scope');
    expect(permissions.eq.mock.calls).toEqual([['module_key', 'marad'], ['is_visible', true]]);
    expect(companies.eq.mock.calls).toEqual([['id', 42], ['active', true]]);
    expect(vessels.select).toHaveBeenCalledWith('id,name,length_overall');
    expect(vessels.eq.mock.calls).toEqual([['company_id', 42], ['asset_kind', 'vessel'], ['active', true]]);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('only reads enabled vessels and gives the administrator every settings candidate', async () => {
    const { handler, fetcher } = fixture({ enabledFleet: [17] });
    const response = await handler(request());
    expect(await response.json()).toEqual({ status: 'ready', vessels: [directory[0]], settings: { vessels: directory } });
    expect((await handler(request('?vesselId=26'))).status).toBe(403);
    expect(fetcher).not.toHaveBeenCalled();
    expect((await handler(request('?vesselId=17'))).status).toBe(200);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it.each([[[26]], [[]]])('replaces the company selection with %j, including an empty selection', async ids => {
    const { actor, handler, fetcher } = fixture({ enabledFleet: [] });
    expect((await handler(saveSettings(ids))).status).toBe(204);
    expect(actor.rpc).toHaveBeenCalledWith('set_marad_vessel_settings', { target_company_id: 42, p_vessel_ids: ids });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each(['direction', 'armement', 'marin', 'capitaine'])('%s cannot change the company selection', async role => {
    const { actor, handler } = fixture({ role });
    expect((await handler(saveSettings([17]))).status).toBe(403);
    expect(actor.rpc.mock.calls.some(([name]) => name === 'set_marad_vessel_settings')).toBe(false);
  });

  it('rejects invalid selection payloads and foreign ids without writing settings', async () => {
    const { actor, handler } = fixture();
    for (const ids of [null, '17', [17, 17], ['17'], [99], [0]]) {
      expect((await handler(saveSettings(ids))).status).toBe(400);
    }
    expect((await handler(request('', { method: 'PUT', body: '{' }))).status).toBe(400);
    expect(actor.rpc.mock.calls.some(([name]) => name === 'set_marad_vessel_settings')).toBe(false);
  });

  it('includes every available SeaPilot vessel across database pages', async () => {
    const activeFleet = Array.from({ length: 201 }, (_, index) => ({ id: index + 1, name: 'Vessel ' + (index + 1), length_overall: null }));
    const { handler, fetcher, vessels } = fixture({ activeFleet });
    const response = await handler(request());
    expect(response.status).toBe(200);
    const body = await response.json() as { vessels: unknown[] };
    expect(body.vessels).toHaveLength(201);
    expect(body.vessels.at(-1)).toEqual({ id: 201, name: 'Vessel 201', lengthOverall: null });
    expect(vessels.order.mock.calls).toEqual([['id'], ['id']]);
    expect(vessels.range.mock.calls).toEqual([[0, 199], [200, 399]]);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('uses the trusted SeaPilot name to count overdue maintenance in one MARAD request', async () => {
    const { handler, fetcher } = fixture();
    fetcher.mockResolvedValueOnce(Response.json([
      { id: 'job-secret-a', status: 'Overdue', critical: true },
      { id: 'job-secret-b', status: 'overdue', critical: false },
    ]));
    const response = await handler(request('?vesselId=26'));
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await response.json()).toEqual({
      status: 'ready',
      vesselId: 26,
      checkedAt: '2026-03-28T23:30:00.000Z',
      indicators: { overdueTasks: 2, overdueCriticalTasks: 1 },
    });
    expect(fetcher.mock.calls.map(([url, init]) => [String(url), init?.method])).toEqual([
      ['https://external02.marad.ms/api/JobOperations?vesselName=Vaisseau+%26+Nord&status=Overdue', 'GET'],
    ]);
    const init = fetcher.mock.calls[0][1];
    expect(init).toEqual(expect.objectContaining({ cache: 'no-store', credentials: 'omit', redirect: 'error', signal: expect.any(AbortSignal) }));
    const headers = new Headers(init?.headers);
    expect(headers.get('apiKey')).toBe('test-secret');
    expect(headers.has('Authorization')).toBe(false);
  });

  it('reads both resources for the selected vessel and projects all documented fields for the dashboard', async () => {
    const { handler, fetcher } = fixture({}, { MARAD_VESSEL_NAMES: '{"26":"Nom MARAD & Nord"}' });
    const job = {
      id: 'job-id', componentId: 'component-id', status: 'Overdue', jobCategory: 'Machine', name: 'Contrôle',
      jobCard: '<script>Texte MARAD</script>', counterDeviceName: 'Compteur', code: 'A4', ranks: ['Chef mécanicien'],
      startDate: '2026-03-01T10:00:00Z', dueDate: null, interval: 30, intervalType: 1, startCounter: 10,
      dueCounter: 40, maxInterval: 100, maxIntervalType: 2, beforeDue: 5, beforeDueType: 1, afterDue: 3,
      afterDueType: 1, jobType: 1, reocurrenceType: 2, critical: true,
    };
    const supplier = {
      id: 'supplier-id', name: 'Fournisseur', supplierNo: 'F1', currency: 'EUR', externalReferenceId: 'ref', catalog: 'A',
      page: '1', price: 20.25, discount: null, deliveryTime: 3, deliveryIntervalType: 1, isDefault: true,
    };
    const part = {
      id: 'part-id', name: 'Filtre', ownNumber: 'A01', manufacturerNumber: 'AT1', manufacturer: 'Fabricant',
      storage: 'Atelier', barcode: '3311', unit: 'pièce', size: 'M', costCode: '2', drawingNumber: 'P1', positionNumber: '4',
      impa: 'I1', issa: 'S1', hs: 'H1', remarks: 'Texte libre', rob: 5.5, minimum: 5.5, maximum: 10.5, critical: true,
      isLibraryPart: false, allowDecimals: true, isHazardous: null, interval: 3, intervalType: 1, decimalsMultiplier: 10,
      createdOn: '2026-03-01T10:00:00Z', expiryDate: null, modifiedOn: '2026-03-02T10:00:00Z',
      category: { id: 'category-id', name: 'Filtres' }, components: [{ id: 'component-id', name: null }],
      suppliers: [supplier],
    };
    const uppercaseKeys = (row: Record<string, unknown>) => Object.fromEntries(
      Object.entries(row).map(([field, value]) => [field.toUpperCase(), value]),
    );
    fetcher.mockResolvedValueOnce(Response.json([{
      ...uppercaseKeys(job), status: 'Overdue', STATUS: 'OnSchedule', componentID: 'component-id', COMPONENTID: 'wrong',
      unsupported: 'undocumented-order', jobHistory: [{ reason: 'undocumented-history' }],
    }])).mockResolvedValueOnce(Response.json([{
      ...uppercaseKeys(part),
      CATEGORY: { ID: 'category-id', NAME: 'Filtres', internal: 'undocumented-category' },
      components: [{ ID: 'component-id', NAME: null, internal: 'undocumented-component' }],
      suppliers: [{ ...uppercaseKeys(supplier), externalReferenceID: 'ref', EXTERNALREFERENCEID: 'wrong', internal: 'undocumented-supplier' }],
      ROB: 10, rob: 5.5, internal: 'undocumented-part',
    }]));

    const response = await handler(request('?vesselId=26&view=dashboard'));
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await response.json()).toEqual({
      status: 'ready', vesselId: 26, checkedAt: '2026-03-28T23:30:00.000Z',
      jobs: {
        status: 'ready', rows: [job],
        summary: { total: 1, overdue: 1, criticalOverdue: 1, aboutToExpire: 0, onSchedule: 0, noInterval: 0 },
      },
      parts: {
        status: 'ready', rows: [part],
        summary: { total: 1, stockKnown: 1, stockCompliant: 1, outOfStock: 0, belowMinimum: 0, criticalShortages: 0 },
      },
    });
    expect(fetcher.mock.calls.map(([url]) => String(url))).toEqual([
      'https://external02.marad.ms/api/JobOperations?vesselName=Nom+MARAD+%26+Nord',
      'https://external02.marad.ms/api/Parts/GetPartsPerVessel?vesselName=Nom+MARAD+%26+Nord',
    ]);
    for (const [, init] of fetcher.mock.calls) {
      expect(init).toMatchObject({ method: 'GET', cache: 'no-store', credentials: 'omit', redirect: 'error' });
      expect(new Headers(init?.headers).get('apiKey')).toBe('test-secret');
      expect(new Headers(init?.headers).has('Authorization')).toBe(false);
    }
  });

  it('returns only summaries for Maintenance and excludes unknown values from assessed counts', async () => {
    const { handler, fetcher } = fixture();
    fetcher.mockResolvedValueOnce(Response.json([
      { STATUS: ' overdue ', CRITICAL: true }, { status: 'Overdue', Critical: false }, { status: 'AboutToExpire' },
      { status: 'OnSchedule' }, { status: 'NoInterval' }, { status: 'Other' }, { status: null, critical: true },
    ])).mockResolvedValueOnce(Response.json([
      { ROB: 5, Minimum: 5, Critical: true }, { rob: 0, minimum: 2, critical: true }, { rob: 1, minimum: 2 },
      { rob: -1, minimum: 0, critical: true }, { rob: 2, minimum: -1 }, { rob: '4', minimum: 2, critical: true },
      { rob: null, minimum: 2, critical: true },
    ]));

    const response = await handler(request('?view=maintenance&vesselId=17'));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: 'ready', vesselId: 17, checkedAt: '2026-03-28T23:30:00.000Z',
      jobs: { status: 'ready', summary: { total: 7, overdue: 2, criticalOverdue: 1, aboutToExpire: 1, onSchedule: 1, noInterval: 1 } },
      parts: { status: 'ready', summary: { total: 7, stockKnown: 5, stockCompliant: 2, outOfStock: 2, belowMinimum: 2, criticalShortages: 2 } },
    });
  });

  it.each(['marin', 'capitaine'])('applies the existing assignment and enabled scope to both views for %s', async role => {
    const { handler, fetcher } = fixture({ role, assigned: [17], enabledFleet: [26] });
    for (const view of ['dashboard', 'maintenance']) {
      for (const id of [17, 26]) {
        expect((await handler(request(`?vesselId=${id}&view=${view}`))).status).toBe(403);
      }
    }
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each([
    ['jobs', new TypeError('private jobs transport error'), { reason: 'transport' }],
    ['parts', Response.json(['private part row']), { reason: 'invalid_row' }],
  ] as const)('preserves partial data when %s is unavailable and logs only fixed diagnostics', async (resource, failure, details) => {
    const { handler, fetcher } = fixture();
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    if (failure instanceof Error) fetcher.mockRejectedValueOnce(failure).mockResolvedValueOnce(Response.json([]));
    else fetcher.mockResolvedValueOnce(Response.json([])).mockResolvedValueOnce(failure);
    try {
      const response = await handler(request('?vesselId=17&view=dashboard'));
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        status: 'ready', jobs: { status: resource === 'jobs' ? 'unavailable' : 'ready' },
        parts: { status: resource === 'parts' ? 'unavailable' : 'ready' },
      });
      expect(warning.mock.calls).toEqual([[JSON.stringify({ event: 'marad_upstream_failure', resource, ...details })]]);
      expect(fetcher).toHaveBeenCalledTimes(2);
    } finally {
      warning.mockRestore();
    }
  });

  it('skips Parts after a Jobs HTTP 429 and returns a shared valid retry delay', async () => {
    const { handler, fetcher } = fixture();
    fetcher.mockResolvedValueOnce(new Response('private', { status: 429, headers: { 'Retry-After': '60' } }));
    const response = await handler(request('?vesselId=17&view=dashboard'));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      status: 'ready', jobs: { status: 'rate_limited', retryAfter: '60' }, parts: { status: 'rate_limited', retryAfter: '60' },
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('keeps Jobs after a Parts HTTP 429 and drops an invalid retry value', async () => {
    const { handler, fetcher } = fixture();
    fetcher.mockResolvedValueOnce(Response.json([]))
      .mockResolvedValueOnce(new Response('private', { status: 429, headers: { 'Retry-After': 'private upstream text' } }));
    const response = await handler(request('?vesselId=17&view=maintenance'));
    expect(response.status).toBe(200);
    expect(response.headers.get('Retry-After')).toBeNull();
    expect(await response.json()).toMatchObject({
      status: 'ready', jobs: { status: 'ready', summary: { total: 0 } }, parts: { status: 'rate_limited', retryAfter: null },
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('counts MARAD jobs with different field casing without emitting a warning', async () => {
    const { handler, fetcher } = fixture();
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    fetcher.mockResolvedValueOnce(Response.json([
      { Status: 'Overdue', Critical: true },
      { STATUS: 'OVERDUE', CRITICAL: false },
      { sTaTuS: 'overdue', cRiTiCaL: true },
      { Status: 'OnSchedule', Critical: true, status: 'Overdue', critical: false },
    ]));
    try {
      const response = await handler(request('?vesselId=17'));
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        status: 'ready',
        indicators: { overdueTasks: 4, overdueCriticalTasks: 2 },
      });
      expect(warning).not.toHaveBeenCalled();
    } finally {
      warning.mockRestore();
    }
  });

  it.each(['marin', 'capitaine'])('requires the real %s profile assignment for both discovery and reading', async role => {
    const { handler, fetcher, actor } = fixture({ role, assigned: [17, 26, 81], enabledFleet: [17] });
    const listing = await handler(request());
    expect(listing.status).toBe(200);
    expect(await listing.json()).toEqual({ status: 'ready', vessels: [directory[0]] });
    expect(fetcher).not.toHaveBeenCalled();
    const allowed = await handler(request('?vesselId=17'));
    expect(allowed.status).toBe(200);
    expect(await allowed.json()).toMatchObject({ vesselId: 17, indicators: { overdueTasks: 0, overdueCriticalTasks: 0 } });
    expect(actor.rpc).toHaveBeenCalledWith('has_company_role', { target_company_id: 42, required_roles: ['marin', 'capitaine'] });
    expect(actor.rpc).toHaveBeenCalledWith('assigned_vessel_read_scope');
    expect(fetcher).toHaveBeenCalledTimes(1);

    for (const id of [26, 81]) {
      const denied = await handler(request('?vesselId=' + id));
      expect(denied.status).toBe(403);
      expect(await denied.json()).toEqual({ status: 'forbidden' });
    }
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('returns an empty directory for a field user without assignments and denies any selected vessel', async () => {
    const { handler, fetcher } = fixture({ role: 'marin', assigned: [] });
    const listing = await handler(request());
    expect(listing.status).toBe(200);
    expect(await listing.json()).toEqual({ status: 'ready', vessels: [] });
    expect((await handler(request('?vesselId=17'))).status).toBe(403);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each([
    { company: 99 },
    { activeCompany: false },
    { role: 'marin', visible: ['capitaine'] },
    { role: 'direction', visible: [] },
    { anonymous: true },
    { validUser: false },
  ])('does not expose the directory or contact MARAD for an out-of-scope actor (%j)', async options => {
    const { handler, fetcher } = fixture(options);
    expect((await handler(request())).status).toBe(403);
    expect((await handler(request('?vesselId=17'))).status).toBe(403);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('refuses non-GET, anonymous, cross-origin and unrecognized query requests before consulting either provider', async () => {
    const { handler, backend, fetcher } = fixture();
    expect((await handler(request('', { method: 'POST' }))).status).toBe(405);
    expect((await handler(request('', { headers: {} }))).status).toBe(403);
    expect((await handler(request('', { headers: { Authorization: 'Bearer sea-jwt', Origin: 'https://other.test' } }))).status).toBe(403);
    for (const query of ['?vesselName=Other', '?vesselId=17&vesselId=26', '?vesselId=17&vesselName=Other',
      '?vesselId=0', '?vesselId=-1', '?vesselId=17.0', '?vesselId=9007199254740992', '?vesselId=', '?view=maintenance',
      '?vesselId=17&view=other', '?vesselId=17&view=', '?vesselId=17&view=dashboard&status=Overdue',
      '?vesselId=17&view=dashboard&view=maintenance', '?vesselId=17&vesselId=26&view=dashboard']) {
      expect((await handler(request(query))).status).toBe(403);
    }
    expect((await handler(request('?vesselId=17&view=dashboard', { method: 'PUT' }))).status).toBe(403);
    expect(backend).not.toHaveBeenCalled();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('reports missing provider configuration without releasing fleet data or contacting MARAD', async () => {
    const { handler, fetcher, actor } = fixture({}, { MARAD_API_KEY: undefined });
    for (const query of ['', '?vesselId=17']) {
      const response = await handler(request(query));
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ status: 'unconfigured' });
    }
    expect(actor.from).not.toHaveBeenCalled();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('uses overrides before legacy and exact SeaPilot names while keeping the directory neutral', async () => {
    const legacy = { MARAD_SEAPILOT_VESSEL_ID: '17', MARAD_VESSEL_NAME: 'Ancien nom' };
    const custom = fixture({}, { ...legacy, MARAD_VESSEL_NAMES: '{"17":"Nom MARAD","26":"Autre nom"}' });
    const listing = await custom.handler(request());
    expect(await listing.json()).toEqual({ status: 'ready', vessels: directory, settings: { vessels: directory } });
    expect(custom.fetcher).not.toHaveBeenCalled();
    expect((await custom.handler(request('?vesselId=17'))).status).toBe(200);
    expect((await custom.handler(request('?vesselId=26'))).status).toBe(200);
    expect(custom.fetcher.mock.calls.map(([url]) => new URL(String(url)).searchParams.get('vesselName'))).toEqual(['Nom MARAD', 'Autre nom']);

    const old = fixture({}, { ...legacy, MARAD_VESSEL_NAMES: '{"26":"Autre nom"}' });
    expect((await old.handler(request('?vesselId=17'))).status).toBe(200);
    expect(new URL(String(old.fetcher.mock.calls[0][0])).searchParams.get('vesselName')).toBe('Ancien nom');
  });

  it.each([
    { MARAD_SEAPILOT_VESSEL_ID: '17' },
    { MARAD_VESSEL_NAME: 'Ancien nom' },
    { MARAD_SEAPILOT_VESSEL_ID: 'invalid', MARAD_VESSEL_NAME: 'Ancien nom' },
  ])('ignores a dangling or invalid legacy alias (%j)', async legacy => {
    const { handler, fetcher } = fixture({}, legacy);
    expect((await handler(request('?vesselId=17'))).status).toBe(200);
    expect(new URL(String(fetcher.mock.calls[0][0])).searchParams.get('vesselName')).toBe('Pilote SeaPilot');
  });

  it.each(['{', '[]', 'null', '{"0":"Nameless"}', '{"17":77}', '{"17":"   "}'])(
    'reports malformed alias configuration for a reading without hiding the directory (%s)', async mapping => {
      const { handler, fetcher } = fixture({}, { MARAD_VESSEL_NAMES: mapping });
      expect(await (await handler(request())).json()).toEqual({ status: 'ready', vessels: directory, settings: { vessels: directory } });
      const response = await handler(request('?vesselId=17'));
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ status: 'unconfigured' });
      expect(fetcher).not.toHaveBeenCalled();
    },
  );

  it('does not send an ambiguous alias upstream even if the other vessel is outside a field account’s scope', async () => {
    const { handler, fetcher } = fixture({ role: 'marin', assigned: [17] }, { MARAD_VESSEL_NAMES: '{"17":"Vaisseau & Nórd"}' });
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      expect(await (await handler(request())).json()).toEqual({ status: 'ready', vessels: [directory[0]] });
      const response = await handler(request('?vesselId=17'));
      expect(response.status).toBe(502);
      expect(await response.json()).toEqual({ status: 'unavailable' });
      expect(fetcher).not.toHaveBeenCalled();
      expect(warning.mock.calls).toEqual([[JSON.stringify({ event: 'marad_gateway_failure', reason: 'ambiguous_name' })]]);
    } finally {
      warning.mockRestore();
    }
  });

  it.each([
    ['HTTP error', () => new Response('private upstream text', { status: 401 }),
      { reason: 'http_status', upstreamStatus: 401 }],
    ['non-JSON body', () => new Response('private upstream text'),
      { reason: 'invalid_json' }],
    ['non-array body', () => Response.json({ private: 'job-secret' }),
      { reason: 'not_array' }],
    ['invalid job', () => Response.json(['job-secret']),
      { reason: 'invalid_job' }],
    ['missing status', () => Response.json([{ Critical: true, id: 'job-secret' }]),
      { reason: 'missing_status' }],
    ['incorrect status', () => Response.json([{ status: 'OnSchedule', critical: true, id: 'job-secret' }]),
      { reason: 'invalid_status', statusType: 'string' }],
    ['numeric status', () => Response.json([{ Status: 12, Critical: true, id: 'job-secret' }]),
      { reason: 'invalid_status', statusType: 'number' }],
    ['missing critical', () => Response.json([{ Status: 'Overdue', id: 'job-secret' }]),
      { reason: 'missing_critical' }],
    ['incorrect critical', () => Response.json([{ Status: 'Overdue', Critical: 'true', id: 'job-secret' }]),
      { reason: 'invalid_critical' }],
  ] as const)('reports safe diagnostics for %s and keeps the response generic', async (_, upstream, details) => {
    const { handler, fetcher } = fixture();
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    fetcher.mockResolvedValueOnce(upstream());
    try {
      const response = await handler(request('?vesselId=17'));
      expect(response.status).toBe(502);
      expect(await response.json()).toEqual({ status: 'unavailable' });
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(warning.mock.calls).toEqual([[JSON.stringify({ event: 'marad_upstream_failure', ...details })]]);
    } finally {
      warning.mockRestore();
    }
  });

  it.each([
    ['a timeout', new DOMException('private upstream timeout', 'TimeoutError'), { reason: 'timeout' }],
    ['a known transport error', new TypeError('private upstream error', { cause: { code: 'ECONNRESET' } }),
      { reason: 'transport', causeCode: 'ECONNRESET' }],
    ['an unknown transport error', new TypeError('private upstream error', { cause: { code: 'test-secret' } }),
      { reason: 'transport' }],
  ])('reports %s without retrying or logging the raw error', async (_, error, details) => {
    const { handler, fetcher } = fixture();
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    fetcher.mockRejectedValueOnce(error);
    try {
      const response = await handler(request('?vesselId=17'));
      expect(response.status).toBe(502);
      expect(await response.json()).toEqual({ status: 'unavailable' });
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(warning.mock.calls).toEqual([[JSON.stringify({ event: 'marad_upstream_failure', ...details })]]);
    } finally {
      warning.mockRestore();
    }
  });

  it.each([
    ['120', '120'],
    ['Sun, 29 Mar 2026 00:00:00 GMT', 'Sun, 29 Mar 2026 00:00:00 GMT'],
    ['unexpected upstream text', null],
  ])('reports throttling and forwards only a valid Retry-After header (%s)', async (retryAfter, expected) => {
    const { handler, fetcher } = fixture();
    fetcher.mockResolvedValueOnce(new Response('private', { status: 429, headers: { 'Retry-After': retryAfter } }));
    const response = await handler(request('?vesselId=17'));
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe(expected);
    expect(await response.json()).toEqual({ status: 'rate_limited' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
