import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { normalizeFleetName } from '../fleet/fleetDisplay';
import type { TowingDraft } from './towingPlanModel';
import { fetchTowingPlanInventory, type LiftingVessel, type TowingPlanInventory } from './towingPlanQueries';

export function useSecondInventory(client: SupabaseClient, vessels: LiftingVessel[], main: LiftingVessel, plan: TowingDraft) {
  const tug = plan.secondTrain ? plan.secondTug : undefined;
  const required = tug?.kind === 'fleet';
  const vessel = required ? vessels.find(v => v.id === tug.id && v.id !== main.id
    && v.company_id === main.company_id && normalizeFleetName(v.name) === normalizeFleetName(tug.name)) : undefined;
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState<{ vessel: LiftingVessel; inventory?: TowingPlanInventory; error?: string }>();
  useEffect(() => {
    let active = true;
    setData(undefined);
    if (!vessel) return;
    void fetchTowingPlanInventory(client, vessel).then(inventory => {
      if (active) setData({ vessel, inventory });
    }).catch(() => {
      if (active) setData({ vessel, error: 'Impossible de charger les registres de ' + vessel.name + '.' });
    });
    return () => { active = false; };
  }, [client, vessel, attempt]);

  const current = vessel && data?.vessel === vessel ? data : undefined;
  const error = required && !vessel ? 'Le deuxième remorqueur est indisponible. Vérifiez le navire sélectionné.' : current?.error;
  return { inventory: current?.inventory, error, retry: () => setAttempt(n => n + 1), pending: required && !current?.inventory };
}
