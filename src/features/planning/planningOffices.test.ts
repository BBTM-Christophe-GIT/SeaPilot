import { describe, expect, it } from 'vitest';
import { planningOfficeMatcher } from './planningOffices';
import type { PlanningVessel } from './planningQueries';

const office: PlanningVessel = { id: 1, name: 'Siège de Caen', assetKind: 'office', active: true, acronym: '' };
const vessel: PlanningVessel = { id: 2, name: 'Armement des Îles', assetKind: 'vessel', active: true, acronym: '' };
const quay: PlanningVessel = { id: 3, name: 'Bureau du quai', assetKind: 'quay', active: true, acronym: '' };

describe('planningOfficeMatcher', () => {
  it('uses the authoritative type by ID despite legacy names or misleading labels', () => {
    const matches = planningOfficeMatcher([office, vessel, quay]);
    expect(matches(1, 'Ancien nom')).toBe(true);
    expect(matches(2, 'Siège de Caen')).toBe(false);
    expect(matches(3, 'Bureau du quai')).toBe(false);
  });

  it('resolves imported names against the active catalogue while respecting explicit historical IDs', () => {
    const previous = { ...vessel, id: 4, name: office.name, active: false };
    for (const catalogue of [[office, previous], [previous, office]]) {
      const matches = planningOfficeMatcher([...catalogue, vessel, quay]);
      expect(matches(null, ' SIEGE - DE CAEN ')).toBe(true);
      expect(matches(4, office.name)).toBe(false);
      expect(matches(null, 'ARMEMENT DES ILES')).toBe(false);
      expect(matches(null, 'Bureau du quai')).toBe(false);
    }
  });

  it('recognises legacy office names without matching generic HR labels, quays or vessels', () => {
    const matches = planningOfficeMatcher([{ ...office, assetKind: undefined, name: 'Armement - Cherbourg' }]);
    expect(matches(office.id, '')).toBe(true);
    for (const name of ['Armement - Cherbourg', ' BUREAUX – NANTES', 'Bureau de Brest']) {
      expect(matches(null, name)).toBe(true);
    }
    for (const name of ['Armement', 'Quai de Cherbourg', 'Yard - LE HAVRE', 'LE ROZEL', 'Navire Armement', '']) {
      expect(matches(null, name)).toBe(false);
    }
  });
});
