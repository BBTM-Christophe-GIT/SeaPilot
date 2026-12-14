import type { SupabaseClient } from '@supabase/supabase-js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { planningErrorMessage } from './planningErrors';
import {
  collectiveBandError, deleteCollectiveBand, fetchCollectiveBands, saveCollectiveBand,
  type PlanningCollectiveBand, type PlanningCollectiveInput,
} from './planningCollectiveStatus';

export function usePlanningCollectiveBands(client: SupabaseClient, enabled: boolean, preview: boolean) {
  const [bands, setBands] = useState<PlanningCollectiveBand[]>([]);
  const [error, setError] = useState('');
  const request = useRef(0);

  const reload = useCallback(async () => {
    if (!enabled || preview) return;
    const id = ++request.current;
    try {
      const result = await fetchCollectiveBands(client);
      if (request.current !== id) return;
      setBands(result);
      setError('');
    } catch (failure) {
      if (request.current === id) setError(planningErrorMessage(failure, 'Impossible de charger les bandes du planning.'));
    }
  }, [client, enabled, preview]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) void reload(); });
    return () => { active = false; request.current += 1; };
  }, [reload]);

  async function save(input: PlanningCollectiveInput, current?: PlanningCollectiveBand) {
    const message = collectiveBandError(input, bands, current?.id);
    if (message) throw new Error(message);
    const saved = preview ? {
      ...input, label: input.label.trim(),
      id: current?.id ?? 1 + bands.reduce((max, band) => Math.max(max, band.id), 0),
      revision: (current?.revision ?? 0) + 1,
    } : await saveCollectiveBand(client, input, current);
    request.current += 1;
    setBands(previous => [...previous.filter(band => band.id !== saved.id), saved]
      .sort((a, b) => a.startsOn.localeCompare(b.startsOn)));
    void reload();
    return saved;
  }

  async function remove(current: PlanningCollectiveBand) {
    if (!preview) await deleteCollectiveBand(client, current);
    request.current += 1;
    setBands(previous => previous.filter(band => band.id !== current.id));
    void reload();
  }

  return { bands, error, reload, save, remove };
}
