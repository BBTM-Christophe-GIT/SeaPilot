// @vitest-environment node
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { createMaradIndicatorsGateway } from '../api/marad-indicators';

const settings: Record<string, string> = {
  MARAD_API_KEY: 'test-secret',
  MARAD_SEAPILOT_COMPANY_ID: '42',
  MARAD_SEAPILOT_VESSEL_ID: '17',
  MARAD_VESSEL_NAME: 'Vaisseau & Nord',
};
const roles = ['admin', 'direction', 'armement', 'marin', 'capitaine'];
const now = () => new Date('2026-03-28T23:30:00Z');

interface ActorOptions {
  role?: string;
  company?: number;
  assigned?: number[];
  visible?: string[];
  activeVessel?: boolean;
  activeCompany?: boolean;
  validUser?: boolean;
  anonymous?: boolean;
}

function supabaseActor(options: ActorOptions = {}) {
  const {
    role = 'admin', company = 42, assigned = [17], visible = roles, activeVessel = true, activeCompany = true,
    validUser = true, anonymous = false,
  } = options;
  function rows(data: unknown) {
    const result = Promise.resolve({ data, error: null });
    return { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn(() => result),
      then: result.then.bind(result) };
  }
  const permissions = rows(visible.map(role_key => ({ role_key })));
  const companies = rows(activeCompany ? { id: 42 } : null);
  const vessels = rows(activeVessel ? { name: 'Pilote SeaPilot' } : null);
  const actor = {
    from: vi.fn((table: string) => {
      if (table === 'role_module_permissions') return permissions;
      if (table === 'companies') return companies;
      if (table === 'vessels') return vessels;
      throw new Error('Unexpected table');
    }),
    rpc: vi.fn(async (name: string, args?: { target_company_id: number; required_roles: string[] }) => {
      if (name === 'has_company_role') {
        return { data: args?.target_company_id === company && args.required_roles.includes(role), error: null };
      }
      if (name === 'assigned_vessel_read_scope') return { data: assigned, error: null };
      throw new Error('Unexpected RPC');
    }),
    auth: { getUser: vi.fn(async () => ({
      data: { user: validUser ? { id: 'real-profile-fixture', is_anonymous: anonymous } : null }, error: null,
    })) },
  };
  return { actor, permissions, companies, vessels };
}

function fixture(options: ActorOptions = {}) {
  const supabase = supabaseActor(options);
  const actor = vi.fn(() => supabase.actor as unknown as SupabaseClient);
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => Response.json([]));
  return { ...supabase, backend: actor, fetcher, handler: createMaradIndicatorsGateway({ getEnv: name => settings[name], actor, fetcher, now }) };
}

function request(init: RequestInit = {}, search = '') {
  return new Request('https://sea.test/api/marad-indicators' + search, {
    ...init,
    headers: init.headers ?? { Authorization: 'Bearer sea-jwt' },
  });
}

describe('MARAD indicators gateway', () => {
  it('retrieves only the pilot vessel, counts overdue tasks and classifies enabled certificates by Paris calendar dates', async () => {
    const { handler, fetcher, actor, permissions, companies, vessels } = fixture();
    fetcher.mockResolvedValueOnce(Response.json([
      { id: 'job-secret-a', status: 'Overdue', critical: true },
      { id: 'job-secret-b', status: 'Overdue', critical: false },
    ])).mockResolvedValueOnce(Response.json([
      { enabled: true, expirationDate: '2026-03-28' },
      { enabled: true, expirationDate: '2026-03-29T00:00:00' },
      { enabled: true, expirationDate: '2026-04-28' },
      { enabled: true, expirationDate: '2026-04-27T22:30:00Z' },
      { enabled: true, expirationDate: '2026-04-28T22:30:00Z' },
      { enabled: false, expirationDate: '2026-03-28' },
      { enabled: null, expirationDate: '2026-03-28' },
      { enabled: true, expirationDate: null },
    ]));
    const response = await handler(request());
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await response.json()).toEqual({
      status: 'ready',
      vesselName: 'Pilote SeaPilot',
      checkedAt: '2026-03-28T23:30:00.000Z',
      indicators: { overdueTasks: 2, overdueCriticalTasks: 1, certificatesDueIn30Days: 3, expiredCertificates: 1 },
    });
    expect(actor.auth.getUser).toHaveBeenCalledWith('sea-jwt');
    expect(permissions.eq.mock.calls).toEqual([['module_key', 'marad'], ['is_visible', true]]);
    expect(companies.eq.mock.calls).toEqual([['id', 42], ['active', true]]);
    expect(vessels.eq.mock.calls).toEqual([['company_id', 42], ['id', 17], ['asset_kind', 'vessel'], ['active', true]]);
    expect(fetcher.mock.calls.map(([url, init]) => [String(url), init?.method])).toEqual([
      ['https://external.marad.ms/api/JobOperations?vesselName=Vaisseau+%26+Nord&status=Overdue', 'GET'],
      ['https://external.marad.ms/api/Certificates?vesselName=Vaisseau+%26+Nord', 'GET'],
    ]);
    for (const [, init] of fetcher.mock.calls) {
      expect(init).toEqual(expect.objectContaining({ cache: 'no-store', credentials: 'omit', redirect: 'error', signal: expect.any(AbortSignal) }));
      const headers = new Headers(init?.headers);
      expect(headers.get('ApiKey')).toBe('test-secret');
      expect(headers.has('Authorization')).toBe(false);
    }
  });

  it.each(['marin', 'capitaine'])('requires the real %s profile assignment to the pilot vessel', async role => {
    const allowed = fixture({ role, assigned: [17, 26] });
    const allowedResponse = await allowed.handler(request());
    expect(allowedResponse.status).toBe(200);
    expect(await allowedResponse.json()).toMatchObject({ indicators: {
      overdueTasks: 0, overdueCriticalTasks: 0, certificatesDueIn30Days: 0, expiredCertificates: 0,
    } });
    expect(allowed.actor.rpc).toHaveBeenCalledWith('has_company_role', { target_company_id: 42, required_roles: ['marin', 'capitaine'] });
    expect(allowed.actor.rpc).toHaveBeenCalledWith('assigned_vessel_read_scope');
    const denied = fixture({ role, assigned: [26] });
    const deniedResponse = await denied.handler(request());
    expect(deniedResponse.status).toBe(403);
    expect(await deniedResponse.json()).toEqual({ status: 'forbidden' });
    expect(denied.fetcher).not.toHaveBeenCalled();
  });

  it.each(['admin', 'direction', 'armement'])('authorizes %s in the configured company without an onboard assignment', async role => {
    const { handler, actor } = fixture({ role, assigned: [] });
    expect((await handler(request())).status).toBe(200);
    expect(actor.rpc).not.toHaveBeenCalledWith('assigned_vessel_read_scope');
  });

  it.each([
    { company: 99 },
    { activeVessel: false },
    { activeCompany: false },
    { role: 'marin', visible: ['capitaine'] },
    { role: 'direction', visible: [] },
    { anonymous: true },
    { validUser: false },
  ])('does not contact MARAD for an out-of-scope actor or pilot (%j)', async options => {
    const { handler, fetcher } = fixture(options);
    expect((await handler(request())).status).toBe(403);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('requires an authenticated GET without a caller-controlled vessel or cross-origin requests', async () => {
    const { handler, backend, fetcher } = fixture();
    expect((await handler(request({ method: 'POST' }))).status).toBe(405);
    expect((await handler(request({ headers: {} }))).status).toBe(403);
    expect((await handler(request({}, '?vesselName=Other'))).status).toBe(403);
    expect((await handler(request({ headers: { Authorization: 'Bearer sea-jwt', Origin: 'https://other.test' } }))).status).toBe(403);
    expect(backend).not.toHaveBeenCalled();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('reports an incomplete configuration without making an upstream request', async () => {
    const { backend, fetcher } = fixture();
    const handler = createMaradIndicatorsGateway({ getEnv: name => name === 'MARAD_API_KEY' ? undefined : settings[name],
      actor: backend, fetcher, now });
    const response = await handler(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'unconfigured' });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each([
    () => new Response('private upstream text', { status: 401 }),
    () => new Response('private upstream text', { status: 200 }),
    () => Response.json({ critical: false }),
    () => Response.json([{ status: 'Overdue', critical: 'true' }]),
    () => Response.json([{ status: 'OnSchedule', critical: true }]),
  ])('does not expose malformed data, upstream errors or raw credentials', async upstream => {
    const { handler, fetcher } = fixture();
    fetcher.mockResolvedValueOnce(upstream());
    const response = await handler(request());
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ status: 'unavailable' });
  });

  it('fails closed on an invalid enabled certificate date instead of reporting an inaccurate total', async () => {
    const { handler, fetcher } = fixture();
    fetcher.mockResolvedValueOnce(Response.json([]))
      .mockResolvedValueOnce(Response.json([{ enabled: true, expirationDate: '2026-02-31T00:00:00' }]));
    const response = await handler(request());
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ status: 'unavailable' });
  });

  it('reports a timeout without retrying', async () => {
    const { handler, fetcher } = fixture();
    fetcher.mockRejectedValueOnce(new DOMException('private upstream timeout', 'TimeoutError'));
    const response = await handler(request());
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ status: 'unavailable' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['120', '120'],
    ['Sun, 29 Mar 2026 00:00:00 GMT', 'Sun, 29 Mar 2026 00:00:00 GMT'],
    ['unexpected upstream text', null],
  ])('reports throttling and forwards only a valid Retry-After header (%s)', async (retryAfter, expected) => {
    const { handler, fetcher } = fixture();
    fetcher.mockResolvedValueOnce(new Response('private', { status: 429, headers: { 'Retry-After': retryAfter } }));
    const response = await handler(request());
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe(expected);
    expect(await response.json()).toEqual({ status: 'rate_limited' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
