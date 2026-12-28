import { expect, it } from 'vitest';
import type { Deck } from '../../../workPermits/vesselPlans';
import type { VesselTankStatus } from '../fuel/vesselTanks';
import { elementId, partElement, planElements } from './planElements';

const decks = [
  { key: 'main', label: 'Pont principal', cut: 2, y: 1 },
  { key: 'below', label: 'Fond', cut: 1, y: 0 },
] as Deck[];
const parts = new Map([
  ['Bloc – moteur principal', new Set(['below'])],
  ['Culasses – moteur principal', new Set(['below'])],
  ['Treuil bâbord', new Set(['main'])],
  ['Porte', new Set(['main', 'below'])],
  ['Bastingage', new Set(['main'])],
  ['home/person-3', new Set(['main'])],
]);

it('distingue les pièces homonymes par pont et refuse un repère non identifié ou symbolique', () => {
  const pick = (name: string, key: string) => partElement({ name, key }, parts, decks);
  expect(pick('Porte', '3d-main')?.element_key).toBe('3d-main/Porte');
  expect(pick('Porte', '3d-below')?.element_key).toBe('3d-below/Porte');
  expect(pick('Porte', '3d-wh')).toBeUndefined();
  expect(pick('Bastingage', '3d-wh')?.element_key).toBe('3d-main/Bastingage');
  expect(pick('home/person-3', '3d-main')).toBeUndefined();
  expect(pick('Coque', '3d-main')).toBeUndefined();
});

it('conserve les identifiants des fiches de cuve, machine, treuil et sécurité sans dupliquer les maillages', () => {
  const tank = { key: 'main-1', name: 'Cuve A', capacityLiters: 500 } as VesselTankStatus;
  const item = { id: 8, index: 0, kind: 'raft' as const, target: { deck: 'main', part: 'Ber' } };
  const elements = planElements('Navire', parts, decks, [tank], [item, { ...item, index: 1 }, { ...item, id: -1 }]);
  expect(elements.map(elementId).sort()).toEqual([
    'lsa:8', 'machinery:Moteur principal', 'part:3d-below/Porte', 'part:3d-main/Bastingage', 'part:3d-main/Porte',
    'tank:main-1', 'winch:Treuil bâbord',
  ]);
});
