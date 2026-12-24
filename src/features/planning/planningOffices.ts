import { fleetAssetKind, normalizeFleetName } from '../fleet/fleetDisplay';
import type { PlanningVessel } from './planningQueries';

/** Match only against the fleet already visible to this planning profile. */
export function planningOfficeMatcher(vessels: readonly PlanningVessel[]): (id: number | null, name: string) => boolean {
  const byId = new Map<number, boolean>();
  const byName = new Map<string, PlanningVessel>();
  for (const vessel of vessels) {
    byId.set(vessel.id, fleetAssetKind(vessel) === 'office');
    const name = normalizeFleetName(vessel.name);
    if (vessel.active || !byName.get(name)?.active) byName.set(name, vessel);
  }
  return (id, name) => {
    const known = id === null ? undefined : byId.get(id);
    if (known !== undefined) return known;
    const key = normalizeFleetName(name);
    const vessel = byName.get(key);
    if (vessel) return byId.get(vessel.id)!;
    // Imported or published rows can lack a catalogue entry. The bare label
    // "Armement" is also used for annual reviews, with no associated office.
    return key !== 'ARMEMENT' && fleetAssetKind({ name }) === 'office';
  };
}
