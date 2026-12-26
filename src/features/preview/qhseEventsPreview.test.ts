import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { compareFleetAssets } from '../fleet/fleetDisplay';
import { deleteWorkPermit, loadWorkPermits, saveEvent, saveWorkPermit, transitionWorkPermit } from '../workPermits/workPermitQueries';
import { previewSupabaseClient as client } from './previewSupabaseClient';

const now = '2026-12-20T12:00:00.000Z';
const point = { plan_key: '3d-main', point_x: 0.44, point_y: 0.62, point_height: 2.45 };
const work = { title: 'Contrôle du treuil', permit_type: 'electrique', zone: 'Pont principal', starts_at: now };
const event = { kind: 'hazard', title: 'Sol glissant', zone: 'Plage arrière',
  occurred_at: now, description: 'Présence d’huile', ...point } as const;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(now));
});
afterEach(() => vi.useRealTimers());

describe('QHSE demo client', () => {
  it('combines the vessel and certificate records without duplicating sites or granting fleet-wide signature access', async () => {
    const { locations } = await loadWorkPermits(client);
    expect(locations).toEqual([...locations].sort(compareFleetAssets));
    expect(new Set(locations.map(location => location.id)).size).toBe(locations.length);
    expect(locations.slice(0, 5).map(location => location.name)).toEqual(['GOURY', "L'ILE DE FRANCE", 'LANDEMER', 'LE ROZEL', 'SUROIT']);
    expect(locations.at(-1)?.asset_kind).toBe('quay');
    expect(locations.some(site => site.asset_kind === 'office')).toBe(false);
    expect(locations.filter(site => site.can_sign).map(site => site.id)).toEqual([9201]);
  });

  it('keeps the three kinds of report separate from permits and returns copies in occurrence order', async () => {
    for (const [index, kind] of (['accident', 'near_miss', 'hazard'] as const).entries()) {
      const input = { ...event, kind, occurred_at: new Date(Date.parse(now) - index * 60000).toISOString() };
      const data = await saveEvent(client, 9210, input);
      expect(data).toMatchObject({ ...input, id: expect.any(String), vessel_id: 9210 });
      data.title = 'Copie modifiée';
    }
    const { data } = await client.from('qhse_events').select().order('occurred_at', { ascending: false }).order('id').range(1, 2);
    expect(data).toEqual([expect.objectContaining({ ...point, kind: 'near_miss', title: event.title }), expect.objectContaining({ kind: 'hazard' })]);
    const snapshot = await loadWorkPermits(client);
    expect(snapshot.permits).toHaveLength(0);
    expect(snapshot.events.map(row => row.kind)).toEqual(['accident', 'near_miss', 'hazard']);
    await expect(saveEvent(client, 9210, { ...event, point_height: -11 })).rejects.toThrow('Coordonnées');
    await expect(saveEvent(client, 9210, { ...event, point_height: null })).rejects.toThrow('Coordonnées');
    await expect(saveEvent(client, 9210, { ...event, plan_key: '3d-wh' })).rejects.toThrow('plan');
    await expect(saveEvent(client, 2, event)).rejects.toThrow('inaccessible');
  });

  it('accepts a pin on the main deck of each exterior-only ship, including Tender 1', async () => {
    const { locations } = await loadWorkPermits(client);
    for (const name of ['KROKDUR', 'HIRONDELLE DE LA MANCHE', 'HOLENN EUSA', 'BBTM TENDER 1']) {
      const location = locations.find(site => site.name === name);
      expect(location).toBeDefined();
      await expect(saveEvent(client, location!.id, event)).resolves.toMatchObject({ plan_key: '3d-main' });
      await expect(saveEvent(client, location!.id, { ...event, plan_key: '3d-below' })).rejects.toThrow('plan');
    }
  });

  it('persists 3D pins through edits, rejects stale saves and reserves signatures to the assigned captain', async () => {
    const draft = await saveWorkPermit(client, 1, { ...work, ...point });
    expect(draft).toMatchObject({ ...point, status: 'draft', paused_seconds: 0 });
    const updated = await saveWorkPermit(client, 1, { checklist_answers: { '0-0': 'Oui' } }, draft);
    expect(updated).toMatchObject({ ...point, checklist_answers: { '0-0': 'Oui' } });
    await expect(saveWorkPermit(client, 1, { title: 'Autre titre' }, draft)).rejects.toThrow('modifié');
    await expect(transitionWorkPermit(client, updated, 'sign')).rejects.toThrow('capitaine');
    await expect(deleteWorkPermit(client, draft)).rejects.toThrow('modifié');
    await deleteWorkPermit(client, updated);
  });

  it('only accepts the quay level for new 3D pins at the yard', async () => {
    const site = (await loadWorkPermits(client)).locations.find(location => location.asset_kind === 'quay')!;
    const permit = await saveWorkPermit(client, site.id, { ...work, ...point, point_height: 0 });
    expect(permit).toMatchObject({ vessel_id: site.id, plan_key: '3d-main', point_height: 0 });
    await expect(saveWorkPermit(client, site.id, { plan_key: '3d-below' }, permit)).rejects.toThrow('plan');
    await deleteWorkPermit(client, permit);
  });

  it('accepts a pin on each vessel model and preserves historical coordinates and exclusion zones', async () => {
    for (const id of [1, 349, 5, 9210, 9211]) {
      const permit = await saveWorkPermit(client, id, { ...work, ...point });
      expect(permit).toMatchObject({ vessel_id: id, ...point });
      await deleteWorkPermit(client, permit);
    }
    const zones = [{ planKey: 'pont-principal', points: [{ x: 0.1, y: 0.1 }, { x: 0.3, y: 0.1 }, { x: 0.1, y: 0.3 }] }];
    const permit = await saveWorkPermit(client, 1, { ...work, plan_key: 'pont-principal', point_x: 0.2, point_y: 0.2, exclusion_zones: zones });
    expect(permit).toMatchObject({ point_height: null, exclusion_zones: zones });
    await deleteWorkPermit(client, permit);
  });

  it('tracks signatures, pauses, elapsed seconds and archiving on the assigned demo vessel', async () => {
    let permit = await saveWorkPermit(client, 9201, work);
    async function apply(action: 'sign' | 'pause' | 'resume' | 'close') {
      await transitionWorkPermit(client, permit, action);
      permit = (await loadWorkPermits(client)).permits.find(candidate => candidate.id === permit.id)!;
    }
    await apply('sign');
    expect(permit).toMatchObject({ status: 'open', captain_signer_name: 'Arthur DEMO' });
    permit = await saveWorkPermit(client, 9201, { zone: 'Pont arrière' }, permit);
    expect(permit).toMatchObject({ status: 'draft', captain_signer_name: null });
    await apply('sign');
    await apply('pause');
    vi.setSystemTime(Date.parse(now) + 60_000);
    await apply('resume');
    await expect(saveWorkPermit(client, 9201, { title: 'Autre titre' }, permit)).rejects.toThrow('suspendu');
    permit = await saveWorkPermit(client, 9201, { closing_answers: { '1-1': 'Oui' } }, permit);
    await apply('pause');
    vi.setSystemTime(Date.parse(now) + 90_000);
    await apply('close');
    expect(permit).toMatchObject({ status: 'closed', paused_at: null, paused_seconds: 90, closed_at: new Date().toISOString(),
      closing_answers: { '1-1': 'Oui' }, pause_history: [{ ended_with: 'resume' }, { ended_with: 'close' }] });
    await expect(apply('resume')).rejects.toThrow('incompatible');
    await deleteWorkPermit(client, permit);
  });
});
