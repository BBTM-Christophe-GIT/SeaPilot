import { useState, type ReactNode } from 'react';
import { exteriorOnly, planPoint, shipLoader, type ShipHit, type ShipPin } from './vesselPlans';
import type { EventLocation, ExclusionZone, PlanPoint } from './workPermitQueries';

export interface EmbeddedPlan {
  hit?: ShipHit;
  controls: ReactNode;
  zones: ExclusionZone[];
  drawing: boolean;
}

/** Reposition a draft from the host scene without resetting text, media or checklist answers. */
export function usePlacedValues<T extends EventLocation>(initial: () => T, plan?: EmbeddedPlan) {
  const [values, setValues] = useState(initial);
  const [previous, setPrevious] = useState(plan?.hit);
  if (plan && previous !== plan.hit) {
    setPrevious(plan.hit);
    setValues({ ...values, ...pointFields(plan.hit) });
  }
  return [values, setValues] as const;
}

export function pointFields(hit?: ShipHit) {
  return {
    zone: hit?.name.slice(0, 250) ?? '', plan_key: hit?.key ?? null,
    point_x: hit?.point.x ?? null, point_y: hit?.point.y ?? null, point_height: hit?.height ?? null,
  };
}

export function usePlanPlacement(name: string) {
  const [unavailable, setUnavailable] = useState(false);
  return {
    onUnavailable: () => setUnavailable(true),
    // On the new exterior-only models a location entered as text is still sufficient.
    requiresPoint: !!shipLoader(name) && !unavailable && !exteriorOnly(name),
  };
}

// Recalage en lecture seule des anciens plans du Goury sur le tableau arrière
// et l’axe du navire. Le profil de côté ne permet pas de retrouver la largeur.
function historicPoint(key: string, { x, y }: PlanPoint) {
  switch (key) {
    case 'pont-principal': return { key: '3d-main', point: planPoint((1188 * x - 67) * .0283, (359 * y - 181.5) * .0283) };
    case 'pont-superieur': return { key: '3d-shelter', point: planPoint((1230 * x - 32) * .0278, (399 * y - 181.5) * .0278) };
    case 'sous-pont-principal': return { key: '3d-below', point: planPoint((1151 * x - 55) * .0283, (360 * y - 179.5) * .0283) };
  }
}

export function planPins(records: (EventLocation & { id: string; kind?: string })[], selectedId?: string): ShipPin[] {
  return records.flatMap((item) => {
    if (!item.plan_key || item.point_x === null || item.point_y === null) return [];
    const point = { x: item.point_x, y: item.point_y };
    const position = item.plan_key.startsWith('3d-') ? { key: item.plan_key, point } : historicPoint(item.plan_key, point);
    if (!position) return [];
    return [{
      ...position, id: item.id, label: item.title || item.zone, selected: item.id === selectedId,
      incident: !!item.kind, height: item.point_height, approximate: position.key !== item.plan_key,
    }];
  });
}
