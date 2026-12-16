import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { loadTowingAssets } from './towingPlanAssets';

const signature = String.fromCharCode(137, 80, 78, 71, 13, 10, 26, 10);
const pdf = '%PDF-1.6';
const sources = { drawing_base64: btoa(signature + 'a'), apave_base64: btoa(pdf) };
const bytes = (value: string) => Uint8Array.from(value, char => char.charCodeAt(0));
const withRpc = (rpc: ReturnType<typeof vi.fn>) => ({ rpc } as unknown as SupabaseClient);

describe('Documents partagés du plan', () => {
  it('demande le seul navire choisi et lit les mêmes octets APAVE avec deux sessions distinctes', async () => {
    const first = vi.fn().mockResolvedValueOnce({ data: sources }).mockResolvedValueOnce({
      data: { ...sources, drawing_base64: btoa(signature + 'b') },
    });
    const other = vi.fn().mockResolvedValue({ data: sources });
    const files = await loadTowingAssets(withRpc(first), 8);
    expect(files).toEqual({ drawing: bytes(signature + 'a'), apave: bytes(pdf) });
    expect(await loadTowingAssets(withRpc(other), 8)).toEqual(files);
    expect(await loadTowingAssets(withRpc(first), 4)).toEqual({ drawing: bytes(signature + 'b'), apave: files.apave });
    expect(first).toHaveBeenNthCalledWith(1, 'get_towing_plan_assets', { p_vessel_id: 8 });
    expect(first).toHaveBeenNthCalledWith(2, 'get_towing_plan_assets', { p_vessel_id: 4 });
    expect(other).toHaveBeenCalledOnce();
  });

  it('ne réutilise pas les pièces après un refus, même pour le même bateau', async () => {
    const client = withRpc(vi.fn().mockResolvedValueOnce({ data: sources })
      .mockResolvedValueOnce({ error: { code: '42501' }, data: sources })
      .mockResolvedValueOnce({ error: { code: 'NETWORK' } }));
    await loadTowingAssets(client, 1);
    await expect(loadTowingAssets(client, 1)).rejects.toThrow('refusé');
    await expect(loadTowingAssets(client, 1)).rejects.toThrow('Impossible de charger');
  });

  it('signale les sources absentes sans inventer une pièce', async () => {
    const client = withRpc(vi.fn().mockResolvedValue({ data: { ...sources, drawing_base64: null } }));
    expect(await loadTowingAssets(client, 1)).toEqual({ drawing: undefined, apave: bytes(pdf) });
  });

  it.each([{ apave_base64: '#' }, { apave_base64: sources.drawing_base64 }, { drawing_base64: sources.apave_base64 },
    { drawing_base64: undefined }, { drawing_base64: '' }])('refuse une réponse mal formée %o', async change => {
    const client = withRpc(vi.fn().mockResolvedValue({ data: { ...sources, ...change } }));
    await expect(loadTowingAssets(client, 1)).rejects.toThrow('illisible');
  });
});
