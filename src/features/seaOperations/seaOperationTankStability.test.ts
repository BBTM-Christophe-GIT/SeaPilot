import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchFleetCertificates, type FleetCertificateRecord } from '../fleetCertificates/fleetCertificateQueries';
import { fetchTankStabilityPage, resolveTankStabilityReference } from './seaOperationTankStability';

vi.mock('../fleetCertificates/fleetCertificateQueries', () => ({
  FLEET_CERTIFICATE_BUCKET: 'fleet-certificates', fetchFleetCertificates: vi.fn(),
}));

const goury = { id: 28, vesselId: 7, storageBucket: 'fleet-certificates', storagePath: 'goury/stability.pdf',
  fileName: 'Dossier de stabilité.pdf' } as FleetCertificateRecord;
const tank = { key: 'main-5', name: 'Tank 40S', capacityLiters: 13040 };

afterEach(() => vi.unstubAllGlobals());

describe('tank stability source', () => {
  it('associates GOURY 40S with page 51 and distinguishes the port-side tank', () => {
    expect(resolveTankStabilityReference([goury], 7, tank)?.reference.page).toBe(51);
    expect(resolveTankStabilityReference([goury], 7, { ...tank, name: 'Tank 40P' })?.reference.page).toBe(52);
    expect(resolveTankStabilityReference([goury], 8, tank)).toBeNull();
    expect(resolveTankStabilityReference([goury], 7, { ...tank, capacityLiters: 6210 })).toBeNull();
    expect(resolveTankStabilityReference([{ ...goury, id: 99 }], 7, tank)).toBeNull();
  });

  it('requests only the separate PDF page under the active session', async () => {
    vi.mocked(fetchFleetCertificates).mockResolvedValue([goury]);
    const reference = resolveTankStabilityReference([goury], 7, tank)!.reference;
    const bytes = new ArrayBuffer(reference.bytes);
    const fetch = vi.fn().mockResolvedValue(new Response(bytes, { headers: { 'Content-Type': 'application/pdf' } }));
    vi.stubGlobal('fetch', fetch);
    const client = { auth: { getSession: vi.fn().mockResolvedValue({ data: { session: {
      access_token: 'fixture-jwt', user: { id: 'fixture-user' },
    } }, error: null }) } } as unknown as SupabaseClient;
    const signal = new AbortController().signal;

    expect(await fetchTankStabilityPage(client, 7, tank, signal)).toEqual({ bytes, label: '51', sourceName: goury.fileName });
    expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/documents', expect.objectContaining({
      method: 'POST', signal, headers: expect.objectContaining({ Authorization: 'Bearer fixture-jwt' }),
      body: JSON.stringify({ operation: 'tank-stability-page', certificateId: 28, page: 51 }),
    }));
  });
});
