import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { fetchTowingPlanInventory, fetchTowingPlanVessels, towingVesselLength, type LiftingVessel } from './towingPlanQueries';

const vessel: LiftingVessel = {
  id: 8, company_id: 7, name: 'LE ROZEL', acronym: 'RZL',
  registration_number: '', call_sign: '', registration_port: '',
};
const item = {
  id: 11, vessel_id: 8, company_id: 7, kind: 'lifting', reference: '11',
  active: true, material_type: 'Manilles', service_version: 2, assignment_version: 3,
};
const published = {
  id: 1, vessel_id: 8, company_id: 7, kind: 'lifting', status: 'published', issued_on: '2026-03-01',
  published_at: '2026-03-05T12:00:00.800002Z', expires_on: '2027-03-01',
};

function clientFor(tables: Record<string, object[]>) {
  const from = vi.fn((name: string) => {
    let rows = [...(tables[name] ?? [])] as Record<string, unknown>[];
    const query = {
      select: () => query,
      eq: (field: string, value: unknown) => { rows = rows.filter(row => row[field] === value); return query; },
      in: (field: string, values: unknown[]) => { rows = rows.filter(row => values.includes(row[field])); return query; },
      order: () => query,
      range: (start: number, end: number) => { rows = rows.slice(start, end + 1); return query; },
      then: (resolve: (result: unknown) => void) => Promise.resolve({ data: rows, error: null }).then(resolve),
    };
    return query;
  });
  return { client: { from } as unknown as SupabaseClient, from };
}

describe('towing plan inventory', () => {
  it('uses the recorded overall length in metres only, never the default length used to sort the fleet', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [{ ...vessel, length_overall: ' 19,25 m ' }] });
    const [ship] = await fetchTowingPlanVessels({ rpc } as unknown as SupabaseClient);
    expect(towingVesselLength(ship)).toBe(19.25);
    expect(towingVesselLength({ ...ship, length_overall: '20.1' })).toBe(20.1);
    expect(towingVesselLength({ ...ship, length_overall: '18 mètres' })).toBe(18);
    for (const value of [null, '', '0', '-1', '12 cm', '20 ft', '10 x 3', 'inconnue']) {
      expect(towingVesselLength({ ...vessel, length_overall: value })).toBeUndefined();
    }
  });

  it('only offers eligible active vessels returned by the existing role-scoped RPC', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [
      vessel, { ...vessel, id: 2, name: 'Suroît' }, { ...vessel, id: 3, name: 'Landemer' },
      { ...vessel, id: 4, name: 'LANDEMER II' }, { ...vessel, id: 5, active: false },
      { ...vessel, id: 6, asset_kind: 'quay' },
    ] });
    const vessels = await fetchTowingPlanVessels({ rpc } as unknown as SupabaseClient);
    expect(rpc).toHaveBeenCalledWith('lifting_available_vessels');
    expect(vessels.map(row => row.id)).toEqual([3, 8, 2]);
  });

  it('matches the published report to the current equipment and filters the certificate generation', async () => {
    const transferred = { ...item, id: 12, reference: '12' };
    const replaced = { ...item, id: 13, reference: '13' };
    const inactive = { ...item, id: 14, reference: '14', active: false };
    const cable = { ...item, id: 15, reference: '15', kind: 'towing' };
    const { client, from } = clientFor({
      lifting_inventory: [item, transferred, replaced, inactive, cable, { ...item, id: 16, company_id: 42 }],
      lifting_inspections: [
        { ...published, id: 4, kind: 'towing', issued_on: '2026-10-01' },
        { ...published, id: 3, status: 'draft', issued_on: '2026-09-01' },
        { ...published, id: 2, published_at: '2026-03-05T12:00:00.800001Z' }, published,
      ],
      lifting_inspection_entries: [
        { id: 1, inspection_id: 1, item_id: 11, item_snapshot: { ...item, reference: 'Historical' } },
        { id: 2, inspection_id: 1, item_id: 12, item_snapshot: { ...transferred, assignment_version: 2 } },
        { id: 3, inspection_id: 1, item_id: 13, item_snapshot: { ...replaced, service_version: 1 } },
        { id: 4, inspection_id: 1, item_id: 14, item_snapshot: inactive },
        { id: 5, inspection_id: 2, item_id: 12, item_snapshot: transferred },
      ],
      lifting_item_certificates: [
        { id: 'a', item_id: 11, service_version: 2, storage_path: '7/old-ship/11/2/a.pdf' },
        { id: 'b', item_id: 11, service_version: 2, storage_path: '7/8/11/2/b.jpg' },
        { id: 'c', item_id: 11, service_version: 1 }, { id: 'd', item_id: 15, service_version: 2 },
      ],
    });
    const data = await fetchTowingPlanInventory(client, vessel);
    expect(data.latestInspection?.id).toBe(1);
    expect(data.entries.map(row => row.id)).toEqual([1, 2, 3, 4]);
    expect(data.items.map(row => row.id)).toEqual([11, 12, 13, 15]);
    expect(data.items.map(row => row.latestEntry?.item_snapshot.reference ?? null)).toEqual(['Historical', null, null, null]);
    expect(data.items.map(row => row.certificates.map(file => file.id))).toEqual([['a', 'b'], [], [], ['d']]);
    expect(from.mock.calls.filter(([name]) => name === 'lifting_item_certificates')).toHaveLength(1);
  });

  it('supports empty registers, drafts without published reports and missing certificates', async () => {
    const { client, from } = clientFor({ lifting_inspections: [{ ...published, status: 'draft' }] });
    expect(await fetchTowingPlanInventory(client, vessel)).toEqual({ vessel, items: [], latestInspection: null, entries: [], categories: expect.any(Array) });
    expect(from).not.toHaveBeenCalledWith('lifting_inspection_entries');
    expect(from).not.toHaveBeenCalledWith('lifting_item_certificates');
    const inventory = await fetchTowingPlanInventory(clientFor({ lifting_inventory: [item] }).client, vessel);
    expect(inventory.items[0]).toMatchObject({ latestEntry: null, certificates: [] });
    await expect(fetchTowingPlanInventory(client, { ...vessel, name: 'Non éligible' })).rejects.toThrow('navire');
  });
});
