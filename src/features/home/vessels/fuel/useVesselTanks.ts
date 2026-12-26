import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useReducer, useState } from 'react';
import { homeReadContext } from '../../homeReadCache';
import type { ManagerHomeViewer } from '../../managerHomeData';
import type { HomeVessel } from '../crew/roster';
import { allowed } from '../vesselActivity';
import type { VesselFuel } from './useVesselFuel';
import { fetchVesselTanks, type VesselTankStatus } from './vesselTanks';

type Result = { scope: string; client: SupabaseClient; tanks?: VesselTankStatus[]; failed?: boolean };

export function useVesselTanks(client: SupabaseClient, viewer: ManagerHomeViewer, day: string, fleet?: HomeVessel[]) {
  const scope = fleet?.length && viewer.roles.length && allowed(viewer, 'home')
    ? homeReadContext('home-tanks', viewer.roles, viewer.personId, viewer.moduleKeys, day + '/' + fleet.map(v => v.id).join(','))
    : undefined;
  const [result, setResult] = useState<Result>();
  const [attempt, refresh] = useReducer(value => value + 1, 0);
  useEffect(() => {
    if (!scope) return;
    let active = true;
    void fetchVesselTanks(client).then(tanks => {
      if (active) setResult({ client, scope, tanks });
    }).catch(() => {
      if (active) setResult({ client, scope, failed: true });
    });
    return () => { active = false; };
  }, [scope, client, attempt]);
  useEffect(() => {
    if (!scope) return;
    const update = () => { if (!document.hidden) refresh(); };
    window.addEventListener('focus', update);
    const timer = window.setInterval(update, 60_000);
    return () => { window.removeEventListener('focus', update); window.clearInterval(timer); };
  }, [scope]);
  const current = result?.client === client && result.scope === scope ? result : undefined;
  function forVessel(vessel: HomeVessel, stock?: VesselFuel): VesselFuel | undefined {
    if (!scope || !fleet?.some(row => row.id === vessel.id)) return stock;
    const tanks = current?.tanks?.filter(tank => tank.vesselId === vessel.id);
    const saved = (tank: VesselTankStatus) => {
      setResult(prev => prev?.client === client && prev.scope === scope && tank.vesselId === vessel.id
        ? { ...prev, tanks: prev.tanks?.map(row => row.vesselId === vessel.id && row.key === tank.key ? tank : row) } : prev);
      refresh();
    };
    return { ...stock, tanks, tankError: current?.failed, tankSaved: saved, refreshTanks: refresh,
      refresh: () => { stock?.refresh(); refresh(); } };
  }
  return { forVessel, failed: !!current?.failed, refresh };
}
