import type { SupabaseClient, User } from '@supabase/supabase-js';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useMenuPreference } from './useMenuPreference';

const families = ['Accueil', 'QHSE'] as const;
const account = (id: string, mode?: string): User => ({
  id, app_metadata: {}, aud: 'authenticated', created_at: '2026-01-01T00:00:00Z',
  user_metadata: { full_name: 'Exemple', seapilot_menu_mode: mode },
});

function setup(mode?: string, preview = false) {
  const updateUser = vi.fn(async ({ data }) => ({ data: { user: account('a', data.seapilot_menu_mode) }, error: null }));
  const client = { auth: { updateUser } } as unknown as SupabaseClient;
  return { updateUser, ...renderHook((user) => useMenuPreference(client, user, preview, families), {
    initialProps: account('a', mode),
  }) };
}

describe('Préférence du menu', () => {
  it('garde le menu ouvert sans choix valide et ne mémorise que les choix explicites', async () => {
    const { result, rerender, updateUser } = setup('unknown');
    expect([...result.current.open]).toEqual(families);
    act(() => result.current.toggleFamily('Accueil', false));
    rerender(account('a'));
    expect([...result.current.open]).toEqual(['QHSE']);
    act(() => result.current.toggleCompact());
    expect(result.current.compact).toBe(true);
    expect(updateUser).not.toHaveBeenCalled();
    await act(() => result.current.choose('sections'));
    expect(updateUser).toHaveBeenCalledWith({ data: { seapilot_menu_mode: 'sections' } });
    expect(result.current.open.size).toBe(0);
    expect(result.current.compact).toBe(false);
    rerender(account('a', 'sections'));
    act(() => result.current.toggleFamily('QHSE', false));
    rerender(account('a', 'sections'));
    expect([...result.current.open]).toEqual(['QHSE']);
    await act(() => result.current.choose('sections'));
    expect(result.current.open.size).toBe(0);
    expect(updateUser).toHaveBeenCalledTimes(1);
  });

  it('isole les comptes sur un même navigateur et ignore une réponse tardive', async () => {
    const { result, rerender, updateUser } = setup('sections');
    type Response = Awaited<ReturnType<typeof updateUser>>;
    let resolve!: (value: Response) => void;
    updateUser.mockReturnValueOnce(new Promise<Response>((done) => { resolve = done; }));
    let response: Promise<void>;
    act(() => { response = result.current.choose('icons'); });
    expect(result.current.saving).toBe(true);
    rerender(account('b', 'expanded'));
    await act(async () => {
      resolve({ data: { user: account('a', 'icons') }, error: null });
      await response;
    });
    expect(result.current.mode).toBe('expanded');
    expect(result.current.saving).toBe(false);
    expect([...result.current.open]).toEqual(families);
    rerender(account('a', 'icons'));
    expect(result.current.compact).toBe(true);
    act(() => result.current.toggleFamily('Accueil', true));
    expect(result.current.compact).toBe(true);
    act(() => result.current.toggleFamily('Accueil', false));
    expect(result.current.compact).toBe(false);
    expect([...result.current.open]).toEqual(['Accueil']);
  });

  it('conserve le réglage précédent en cas d’échec et permet de réessayer', async () => {
    const { result, updateUser } = setup();
    updateUser.mockRejectedValueOnce(new Error('offline'));
    await act(() => result.current.choose('sections'));
    expect(result.current.error).toContain('Réessayez');
    expect(result.current.mode).toBe('expanded');
    await act(() => result.current.choose('sections'));
    expect(result.current.mode).toBe('sections');
    expect(result.current.error).toBe('');
  });

  it('ne lit ni ne modifie les préférences du compte en préversion', async () => {
    const { result, updateUser } = setup('icons', true);
    expect(result.current.mode).toBe('expanded');
    await act(() => result.current.choose('sections'));
    expect(result.current.open.size).toBe(0);
    expect(updateUser).not.toHaveBeenCalled();
  });
});
