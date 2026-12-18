import { describe, expect, it } from 'vitest';
import { allMarkers, bridleAngle, bridleError, bridleLimitExceeded, marker, markerBreaking, markerCapacity, newTowingPlan, readTowingPlan, type Bridle, type Equipment } from './towingPlanModel';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchSymbols, itemSymbol, saveSymbols } from './towingSymbols';
import type { TowingPlanItem } from './towingPlanQueries';

describe('Géométrie de la patte d’oie', () => {
  const bridle = (dimensions: Bridle) => ({ ...marker('bridle'), bridle: dimensions });
  it('mesure l’angle inclus entre les brins égaux ou inégaux sans déduire une limite', () => {
    const row = bridle({ port: 12, starboard: 12, spacing: 12, limit: 60 });
    expect(bridleAngle(row)).toBeCloseTo(60);
    expect(bridleLimitExceeded(row)).toBe(false);
    const unequal = bridle({ port: 3, starboard: 4, spacing: 5 });
    expect(bridleAngle(unequal)).toBeCloseTo(90);
    expect(bridleLimitExceeded(unequal)).toBe(false);
    expect(bridleLimitExceeded(bridle({ ...unequal.bridle, limit: 89.9 }))).toBe(true);
    expect(bridleAngle(bridle({}))).toBeNull();
    expect(bridleError(bridle({}))).toBe('');
  });
  it.each([[3, 5, 2], [3, 5, 8], [0, 0, 0], [1, 1, 4], [3, NaN, 3], [3, 4, undefined]])(
    'refuse un triangle impossible ou incomplet (%s, %s, %s)', (port, starboard, spacing) => {
      const row = bridle({ port, starboard, spacing });
      expect(bridleAngle(row)).toBeNull();
      expect(bridleError(row)).not.toBe('');
    });
});

it('distingue la CRM estimée et celle du registre sans additionner les matériels', () => {
  const item: Equipment = { id: 1, service: 1, assignment: 1, kind: 'towing', reference: 'R1', description: 'Essai', swl: '4 t' };
  const row = { ...marker('line'), items: [item, { ...item, id: 2, mbl: '15 tf' }] };
  expect(markerCapacity(row)).toBe('4 t / pièce');
  expect(markerBreaking(row)).toBe('≈ 20 tf / 15 tf');
  expect(markerBreaking({ ...row, items: [item] })).toBe('≈ 20 tf');
  expect(markerBreaking({ ...row, items: [{ ...item, swl: '' }] })).toBe('');
});

it('distingue les catégories de remorques et les codes personnalisés sans deviner la fibre', () => {
  const line = { kind: 'towing', accessory_code: 'TL', towing_type: 'textile_line' } as TowingPlanItem;
  expect(itemSymbol(line, {})).toBe('line');
  expect(itemSymbol(line, { 'towing:textile_line': 'dyneema' })).toBe('dyneema');
  expect(itemSymbol({ ...line, towing_type: 'chain_bridle' }, {})).toBe('bridle');
  expect(itemSymbol({ ...line, kind: 'lifting', accessory_code: 'CUSTOM_9' }, { 'lifting:CUSTOM_9': 'plate' })).toBe('plate');
});

it('charge et enregistre uniquement les correspondances ciblées de la société', async () => {
  const rows = [{ category: 'lifting:HK', symbol: 'hook' }];
  const client = {
    from: (table: string) => {
      expect(table).toBe('towing_category_symbols');
      return {
        select: () => ({ eq: (field: string, value: number) => {
          expect([field, value]).toEqual(['company_id', 8]);
          return { data: rows };
        } }),
        upsert: (changes: unknown) => {
          expect(changes).toEqual([{ company_id: 8, category: 'lifting:HK', symbol: 'hook' }]);
          return { select: () => ({ data: rows }) };
        },
      };
    },
  } as unknown as SupabaseClient;
  const settings = await fetchSymbols(client, 8);
  expect(settings).toEqual({ 'lifting:HK': 'hook' });
  await saveSymbols(client, 8, settings);
});

it('lit les anciennes versions et vérifie les lignes, les positions des vues et les pièces de la version', () => {
  const original = newTowingPlan('LE ROZEL');
  expect(readTowingPlan(original, original.vessel)).toEqual(original);
  const plan = { ...original, extraLines: [[marker('wire'), marker('hook')], [marker('dyneema')]] };
  expect(allMarkers(readTowingPlan(plan, original.vessel)).map(row => row.symbol).slice(-3)).toEqual(['wire', 'hook', 'dyneema']);
  for (const patch of [
    { extraLines: [[]] }, { extraLines: [[marker('winch')]] }, { extraLines: [Array(5).fill(marker('hook'))] },
    { extraLines: [[marker('wire'), marker('bridle')]] }, { target: { kind: 'buoy', name: 'A', x: -1, y: 134, rotation: 0 } },
    { view: 'both' }, { gear: [{ x: 2 }] }, { view: 'other' },
  ]) expect(() => readTowingPlan({ ...plan, ...patch }, original.vessel)).toThrow('format du plan');
});

it('conserve dix repères par navire et refuse les jonctions orphelines et le matériel d’un générique', () => {
  const first = newTowingPlan('LE ROZEL');
  const secondTug = { kind: 'generic', side: 'port', offset: 0, name: 'PORT', lengthM: 25, beamM: 9 } as const;
  const join = { ...marker('shackle'), junction: 'shackle' } as const;
  const secondTrain = [marker('bridle'), join, ...Array.from({ length: 7 }, () => marker('wire')), marker('winch')];
  const draft = { ...first, extraLines: [[marker('wire'), marker('line')], [marker('wire'), marker('line')]],
    secondTug, secondTrain, layout: { lines: [{}, {}, {}, { singleSide: { x: 25, y: 30 } }] } };
  const load = (patch: object) => readTowingPlan(JSON.parse(JSON.stringify({ ...draft, ...patch })), first.vessel);
  expect(allMarkers(load({}))).toHaveLength(20);
  expect(load({}).secondTrain).toEqual(secondTrain);
  for (const patch of [
    { secondTug: undefined }, { secondTrain: [] }, { secondTrain: [marker('wire')] },
    { secondTrain: [join, marker('winch')] }, { secondTrain: [marker('bridle'), join, join, marker('winch')] },
    { secondTrain: [marker('bridle'), marker('wire'), join, marker('winch')] },
    { secondTrain: [marker('bridle'), { ...join, items: [{ id: 8, reference: 'R', description: 'M', swl: '' }] }, marker('winch')] },
    { secondTrain: [marker('bridle'), marker('hook'), ...secondTrain.slice(1)] },
  ]) expect(() => load(patch)).toThrow('format du plan');
});
