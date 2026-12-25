import type { SupabaseClient } from '@supabase/supabase-js';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useNotificationSource } from './useNotificationSource';

const client = {} as SupabaseClient;

describe('notification sources', () => {
  it('keeps the last success across a failed refresh, never across account or permission changes', async () => {
    let finish!: (value: string[]) => void;
    const pending = new Promise<string[]>(resolve => { finish = resolve; });
    const load = vi.fn().mockResolvedValueOnce(['Compte A']).mockRejectedValueOnce(new Error('indisponible'))
      .mockReturnValueOnce(pending).mockResolvedValueOnce(['Compte B']).mockRejectedValue(new Error('interdit'));
    const hook = renderHook(({ scope }) => useNotificationSource<string>(client, scope, 'Congés', 'changed', load),
      { initialProps: { scope: 'a:marin' } });
    await waitFor(() => expect(hook.result.current.items).toEqual(['Compte A']));
    const { dismiss, updatedAt } = hook.result.current;
    await act(async () => hook.result.current.refresh());
    expect(hook.result.current).toMatchObject({ error: true, items: ['Compte A'], updatedAt });
    act(() => hook.result.current.refresh());
    hook.rerender({ scope: 'b:marin' });
    expect(hook.result.current.items).toEqual([]);
    await act(async () => finish(['Réponse tardive A']));
    act(() => dismiss(() => true));
    expect(hook.result.current.items).toEqual(['Compte B']);
    hook.rerender({ scope: 'b:capitaine' });
    await waitFor(() => expect(hook.result.current.error).toBe(true));
    expect(hook.result.current.updatedAt).toBeUndefined();
    expect(hook.result.current.items).toEqual([]);
  });
});
