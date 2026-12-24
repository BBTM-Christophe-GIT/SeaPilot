import type { SupabaseClient } from '@supabase/supabase-js';
import { useCallback, useEffect, useState } from 'react';
import { defaultKpiMaturity, fetchKpiMaturity, saveKpiMaturity, saveMaturityObjective, type KpiMaturity, type MaturityObjectiveChange } from './kpiMaturity';

type Matrix = { config: KpiMaturity; revision: number; canEdit: boolean };

export function useKpiMaturity(client: SupabaseClient, identity: string, year: number) {
  const key = JSON.stringify([identity, year]);
  const [state, setState] = useState<{ client: SupabaseClient; key: string; value: Matrix | null }>();
  const maturity = state?.key === key && state.client === client ? state.value : undefined;
  useEffect(() => {
    let active = true;
    void fetchKpiMaturity(client, year).then((snapshot) => {
      if (active) setState({ client, key, value: { ...snapshot, config: snapshot.config ?? defaultKpiMaturity() } });
    }).catch(() => { if (active) setState({ client, key, value: null }); });
    return () => { active = false; };
  }, [client, key, year]);

  const saveMaturity = useCallback(async (config: KpiMaturity, objective?: MaturityObjectiveChange) => {
    if (!maturity?.canEdit) throw new Error('Modification de la matrice indisponible.');
    const saved = objective ? await saveMaturityObjective(client, year, config, maturity.revision, objective)
      : { config, revision: await saveKpiMaturity(client, year, config, maturity.revision) };
    setState((current) => current?.value === maturity
      ? { ...current, value: { ...maturity, ...saved } } : current);
    return saved.config;
  }, [client, year, maturity]);
  return { maturity, saveMaturity };
}
