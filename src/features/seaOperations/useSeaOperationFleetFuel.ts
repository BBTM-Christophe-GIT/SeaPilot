import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { fetchSeaOperationFleetFuel, type SeaOperationFleetFuelLevel } from './seaOperationFleetFuelQuery';

export function tankLevel(fuelLiters: number | null, capacityLiters: number | null) {
  const fill = fuelLiters !== null && capacityLiters !== null && capacityLiters > 0 ? fuelLiters / capacityLiters : null;
  const level = fill === null ? 'unknown' : fill < .25 ? 'critical' : fill <= .35 ? 'warning' : 'normal';
  return { fill, level, fillPercent: `${Math.min((fill ?? 0) * 100, 100)}%` } as const;
}

export function useSeaOperationFleetFuel(client: SupabaseClient, accessKey: string | null, refresh = 0, operationIds = '') {
  const [retry, setRetry] = useState(0);
  const [response, setResponse] = useState<{ client: SupabaseClient; accessKey: string;
    rows?: SeaOperationFleetFuelLevel[]; error?: boolean }>();
  useEffect(() => {
    if (!accessKey) return;
    let active = true;
    void fetchSeaOperationFleetFuel(client).then(rows => {
      if (active) setResponse({ client, accessKey, rows });
    }).catch(() => {
      if (active) setResponse({ client, accessKey, error: true });
    });
    return () => { active = false; };
  }, [client, accessKey, refresh, operationIds, retry]);
  useEffect(() => {
    if (!accessKey) return;
    const refreshOnFocus = () => setRetry(value => value + 1);
    window.addEventListener('focus', refreshOnFocus);
    return () => window.removeEventListener('focus', refreshOnFocus);
  }, [accessKey]);
  const current = response?.client === client && response.accessKey === accessKey ? response : undefined;
  return { rows: current?.rows, error: current?.error, reload: () => setRetry(value => value + 1) };
}
