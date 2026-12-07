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
}

function supabaseActor(options: ActorOptions = {}) {
  const {
    role = 'admin', company = 42, assigned = [17], visible = roles, activeFleet = fleet, activeCompany = true,
    enabledFleet = activeFleet.map(({ id }) => id), validUser = true, anonymous = false,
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
      '?vesselId=0', '?vesselId=-1', '?vesselId=17.0', '?vesselId=9007199254740992', '?vesselId=']) {
      expect((await handler(request(query))).status).toBe(403);
    }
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
