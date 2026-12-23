import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { previewRegulatoryFavorites } from './regulatoryPreview';
import { fetchRegulatoryFavorites, setRegulatoryFavorite } from './regulatoryQueries';

export function useRegulatoryFavorites(client: SupabaseClient, preview: boolean, enabled: boolean) {
  const [ids, setIds] = useState<Set<string> | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState('');

  // Keep the library and PDF reader available even if preferences cannot load.
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const request = preview ? Promise.resolve(new Set(previewRegulatoryFavorites)) : fetchRegulatoryFavorites(client);
    void request.then((data) => {
      if (active) setIds(data);
    }).catch(() => {
      if (active) setError('Impossible de charger vos favoris.');
    });
    return () => { active = false; };
  }, [client, preview, enabled, attempt]);

  async function toggle(id: string) {
    if (!ids || pending) return false;
    const favorite = !ids.has(id);
    setPending(id);
    setError('');
    try {
      if (preview) {
        if (favorite) previewRegulatoryFavorites.add(id);
        else previewRegulatoryFavorites.delete(id);
      } else {
        await setRegulatoryFavorite(client, id, favorite);
      }
      const next = new Set(ids);
      if (favorite) next.add(id);
      else next.delete(id);
      setIds(next);
      return true;
    } catch {
      setError('Impossible de modifier ce favori. Votre sélection est inchangée.');
      return false;
    } finally {
      setPending(null);
    }
  }

  return { ids, pending, error, toggle, retry: () => { setError(''); setAttempt((value) => value + 1); } };
}
