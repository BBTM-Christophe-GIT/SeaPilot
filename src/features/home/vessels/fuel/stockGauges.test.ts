import { expect, it, vi } from 'vitest';
import { stockGauges } from './stockGauges';
import type { VesselFuel } from './useVesselFuel';
import type { VesselTankStatus } from './vesselTanks';

const refresh = vi.fn();
const main: VesselTankStatus = {
  key: 'main-1', vesselId: 1, name: 'Cuve bâbord', sectionName: 'Carburant', liters: 100, capacityLiters: 500,
  coversMain: true, individualLevel: false, alert: 'none', updatedAt: null, levelUpdatedAt: null, version: 'v1', comment: '',
};
const water: VesselTankStatus = { ...main, key: 'capacity-p', sectionName: 'Eau douce', name: '50-P', capacityLiters: 8090, liters: 8090 };
const level: NonNullable<VesselFuel['level']> = {
  vesselId: 1, vesselName: 'GOURY', capacityLiters: 500, fuelLiters: 70, source: 'operation',
  lengthOverall: null, maxSpeedKnots: null, measuredAt: null, rateLitersPerHour: null, rateSampleCount: 0,
  canSetBaseline: false, baselineDate: null, baselineFuelLiters: null, deductedFuelLiters: null, refuelLiters: null,
};

it('utilise le stock calculé du registre puis la mesure individuelle, hors journalière et autres fluides', () => {
  const day = { ...main, key: 'day', name: 'Caisse journalière' };
  const fuel = { level, refresh, tanks: [main, day, water] };
  expect(stockGauges(fuel).diesel).toEqual({ state: 'ready', liters: 70, capacityLiters: 500, fill: .14 });
  const edited = { ...main, individualLevel: true, liters: 200 };
  expect(stockGauges({ ...fuel, tanks: [edited, day, water] }).diesel)
    .toEqual({ state: 'ready', liters: 200, capacityLiters: 500, fill: .4 });
});

it('pondère les trois cuves du GOURY par capacité et fonctionne sans accès à Opérations en mer', () => {
  const starboard = { ...water, key: 'capacity-s', name: '50-S', capacityLiters: 7920, liters: 0 };
  const forepeak = { ...water, key: 'capacity-c', name: '10-C', capacityLiters: 10150, liters: 2563.5, individualLevel: true };
  const gauges = stockGauges({ tanks: [main, water, starboard, forepeak], refresh });
  expect(gauges.diesel).toEqual({ state: 'ready', liters: 100, capacityLiters: 500, fill: .2 });
  expect(gauges.water).toEqual({ state: 'ready', liters: 10653.5, capacityLiters: 26160, fill: 10653.5 / 26160 });
  expect(refresh).not.toHaveBeenCalled();
});

it('sépare le Tank 6 du SUROIT des eaux usées, huileuses et autres circuits', () => {
  const tank = { ...water, name: 'Tank 6', sectionName: 'Eau Douce', capacityLiters: 14782, liters: 7391 };
  const others = ['Sludges - Eau huileuse', 'Sewage - Eau usées', 'Eaux grises', 'Eau de mer', 'Eau chaude', 'Water ballast']
    .map((sectionName, i) => ({ ...water, key: 'capacity-' + i, sectionName, name: 'Tank ' + i }));
  expect(stockGauges({ tanks: [...others, tank], refresh }).water)
    .toEqual({ state: 'ready', liters: 7391, capacityLiters: 14782, fill: .5 });
  expect(stockGauges({ tanks: others, refresh }).water.state).toBe('unconfigured');
});

it('prend en compte la réserve totale du KROKDUR sans plaque et distingue un vrai zéro', () => {
  const tank = { ...water, name: 'Réserve totale d’eau douce', capacityLiters: 150, liters: 0 };
  const gauges = stockGauges({ tanks: [tank, { ...main, liters: 0 }], refresh });
  expect(gauges.water).toEqual({ state: 'ready', liters: 0, capacityLiters: 150, fill: 0 });
  expect(gauges.diesel).toMatchObject({ state: 'ready', liters: 0, fill: 0 });
  expect(stockGauges({ tanks: [{ ...tank, liters: null }], refresh }).water)
    .toEqual({ state: 'unknown', liters: null, capacityLiters: 150, fill: null });
});

it('ne présente ni une somme partielle ni un ancien stock comme le volume restant', () => {
  const missing = { ...water, key: 'capacity-s', liters: null, capacityLiters: 7920 };
  const hidden = { ...main, coversMain: false, individualLevel: true };
  const gauges = stockGauges({ level, tanks: [hidden, water, missing], refresh });
  expect(gauges.water).toEqual({ state: 'partial', liters: null, capacityLiters: 16010, fill: null });
  expect(gauges.diesel).toEqual({ state: 'partial', liters: null, capacityLiters: 500, fill: null });
  expect(stockGauges({ tanks: [main, { ...main, key: 'main-2', liters: null }], refresh }).diesel.state).toBe('partial');
});

it('garde le volume mesuré sans inventer de pourcentage si la capacité manque', () => {
  const gauges = stockGauges({ refresh, tanks: [{ ...main, capacityLiters: null }, { ...water, capacityLiters: null }] });
  expect(gauges.diesel).toEqual({ state: 'ready', liters: 100, capacityLiters: null, fill: null });
  expect(gauges.water).toEqual({ state: 'ready', liters: 8090, capacityLiters: null, fill: null });
});

it('isole les erreurs et états de chargement des deux sources', () => {
  expect(stockGauges({ refresh })).toMatchObject({ diesel: { state: 'loading' }, water: { state: 'loading' } });
  expect(stockGauges({ refresh, tanks: [] })).toMatchObject({ diesel: { state: 'unconfigured' }, water: { state: 'unconfigured' } });
  expect(stockGauges({ refresh, tankError: true, level })).toMatchObject({ diesel: { state: 'ready' }, water: { state: 'error' } });
  expect(stockGauges({ refresh, tanks: [water], error: true })).toMatchObject({ diesel: { state: 'error' }, water: { state: 'ready' } });
});
