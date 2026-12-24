import type { SupabaseClient, User } from '@supabase/supabase-js';
import { useState } from 'react';

export type MenuMode = 'expanded' | 'sections' | 'icons';

function readMode(value: unknown): MenuMode {
  return value === 'sections' || value === 'icons' ? value : 'expanded';
}

function layout<Family extends string>(mode: MenuMode, families: readonly Family[]) {
  return {
    mode,
    compact: mode === 'icons',
    open: new Set<Family>(mode === 'expanded' ? families : []),
  };
}

// The account sets the initial layout. Ordinary clicks affect only the current visit.
export function useMenuPreference<Family extends string>(
  client: SupabaseClient, user: User | undefined, preview: boolean, families: readonly Family[],
) {
  const account = preview ? 'preview' : user?.id;
  const saved = readMode(preview ? undefined : user?.user_metadata?.seapilot_menu_mode);
  const initial = () => ({ account, saved, ...layout(saved, families), saving: false, error: '' });
  const [menu, setMenu] = useState(initial);
  // A change of identity or a new saved preference resets temporary changes.
  // Refreshes of the same session and route changes keep them.
  if (menu.account !== account || menu.saved !== saved) setMenu(initial());

  async function choose(mode: MenuMode) {
    if (menu.saving) return;
    if (preview || mode === menu.mode) {
      setMenu({ ...menu, ...layout(mode, families), error: '' });
      return;
    }
    setMenu({ ...menu, saving: true, error: '' });
    try {
      if (!user) throw new Error();
      const { data, error } = await client.auth.updateUser({ data: { seapilot_menu_mode: mode } });
      if (error || data.user?.id !== user.id || data.user.user_metadata?.seapilot_menu_mode !== mode) throw new Error();
      // AuthProvider may already have applied USER_UPDATED before this promise settles.
      setMenu((current) => current.account === account && current.saving
        ? { ...current, ...layout(mode, families), saving: false } : current);
    } catch {
      setMenu((current) => current.account === account && current.saving
        ? { ...current, saving: false, error: 'Le choix du menu n’a pas pu être enregistré. Réessayez.' } : current);
    }
  }

  function toggleFamily(family: Family, mobile: boolean) {
    setMenu((current) => {
      const open = new Set(current.open);
      const reveal = current.compact && !mobile;
      if (reveal || !open.has(family)) open.add(family);
      else open.delete(family);
      return { ...current, open, compact: reveal ? false : current.compact };
    });
  }

  return {
    ...menu, choose, toggleFamily,
    toggleCompact: () => setMenu((current) => ({ ...current, compact: !current.compact })),
  };
}
