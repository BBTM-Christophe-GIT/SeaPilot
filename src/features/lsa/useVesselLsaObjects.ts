import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import type { AppShellOutletContext } from '../shell/AppShell';
import { fleetCatalogName } from '../fleet/fleetDisplay';
import type { LsaItem } from './lsaModel';
import { lsaLocations, lsaPlans } from './lsaLocations';
import { lsaObjects, type LsaObject } from './lsaEquipment';
import { fetchCabinets } from './lsaCabinets';

// A plan remains usable when the optional register cannot be read. Never load
// attachments, identities, or expiry history just to draw a model.
export function useVesselLsaObjects(vesselId: number, name: string) {
  const context = useOutletContext<AppShellOutletContext | null>();
  const client = context?.client;
  const enabled = !!client && !context?.previewMode && context?.visibleModules?.some(m => m.key === 'lsa')
    && lsaPlans.has(fleetCatalogName(name));
  const scope = JSON.stringify([vesselId, name, context?.userId, context?.roles, !!enabled]);
  const [snapshot, setSnapshot] = useState<{
    scope: string; client: typeof client; items?: LsaObject[]; locations?: ReturnType<typeof lsaLocations>; cabinetsUnavailable?: boolean;
  }>();

  useEffect(() => {
    if (!enabled || !client) return;
    let active = true;
    async function read() {
      const items: LsaItem[] = [];
      const designations = await client!.from('lsa_designations').select('id,name');
      if (designations.error) throw designations.error;
      for (let offset = 0; ; offset += 750) {
        const { data, error } = await client!.from('lsa_items')
          .select('id,vessel_name,vessel_id,designation_id,title,document_title,notes,model,plan_positions')
          .eq('vessel_id', vesselId).is('deleted_at', null).order('id').range(offset, offset+749);
        if (!active) return;
        if (error) throw error;
        items.push(...(data ?? []) as LsaItem[]);
        if (!data || data.length < 750) break;
      }
      const catalog = { types: [], designations: (designations.data ?? []) as import('./lsaModel').LsaDesignation[] };
      if (!active) return;
      const vessel = { name, id: vesselId };
      // Cabinet overrides are independent of the register. A failed request
      // must not replace the other saved placements with the original plan.
      const cabinets = await fetchCabinets(client!, vessel).catch(() => null);
      const entries = [...items, ...(cabinets ?? [])];
      const locations = lsaLocations(vessel, entries, catalog);
      if (active) setSnapshot({ scope, client, items: lsaObjects(entries, locations, catalog), locations, cabinetsUnavailable: cabinets === null });
    }
    void read().catch(() => { if (active) setSnapshot({ scope, client }); });
    return () => { active = false; };
  }, [scope, client, enabled, name, vesselId]);

  return enabled && snapshot?.scope === scope && snapshot.client === client ? snapshot : undefined;
}
