import type { LsaCatalog } from './lsaModel';
import type { PlanEntry } from './lsaCabinets';
import type { LsaLocation } from './lsaLocations';
import { extinguisherModel, lsaModelFor, type LsaModel } from './lsaModels';
import { rozelExtinguishers } from '../workPermits/models/rozelSafety';
import type { ShipFocus, ShipHit } from '../workPermits/vesselPlans';

export type LsaObject = {
  id: number; index: number; kind: LsaModel;
  target: ShipFocus; origin?: ShipFocus;
};

export function itemModel(item: PlanEntry, catalog?: LsaCatalog, slot?: number): LsaModel {
  if (item.cabinet) return 'fireCabinet';
  if (slot !== undefined) return extinguisherModel(rozelExtinguishers[slot].type);
  return lsaModelFor(item, catalog?.designations.find(d => d.id === item.designation_id)?.name);
}

// One object per independently identifiable slot. Shared stowages and room markers
// stay on the plan without assigning any particular item to a rack or a side.
export function lsaObjects(items: PlanEntry[], locations: Map<number, LsaLocation>, catalog?: LsaCatalog,
  preview?: { id: number; index: number; hit: ShipHit }): LsaObject[] {
  const result: LsaObject[] = [];
  for (const item of items) {
    const loc = locations.get(item.id);
    const candidate = preview?.id === item.id ? preview : undefined;
    if (!candidate && !loc) continue;
    const slots = loc?.extinguisherSlots;
    const indices = slots ? slots.map((_, i) => i) : [candidate?.index ?? 0];
    for (const index of indices) {
      const hit = candidate?.index === index && candidate.hit;
      const slot = slots?.[index];
      const saved = loc?.targets[index];
      const target = hit ? {
        deck: hit.key.slice(3), x: hit.point.x, y: hit.point.y, part: hit.name, height: hit.height,
      } : saved;
      if (!target || 'zone' in target || (!hit && !slots && loc?.scope !== 'equipment')) continue;
      const origin = slot !== undefined ? { deck: rozelExtinguishers[slot].deck, part: rozelExtinguishers[slot].name }
        : loc?.original ?? (loc?.scope === 'equipment' && saved && !('height' in saved) ? saved : undefined);
      result.push({ id: item.id, index, kind: itemModel(item, catalog, slot), target, origin });
    }
  }
  return result;
}
