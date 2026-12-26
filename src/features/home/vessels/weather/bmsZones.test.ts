import { expect, it } from 'vitest';
import { BMS_ZONES } from './bmsCatalog';
import geometry from './bmsGeometry.json';
import { bmsZones } from './bmsZones';

it('conserve les bulletins côte et large pour GOURY au centre du parc de Dieppe – Le Tréport', () => {
  expect(bmsZones(50.149727, 1.128467)).toEqual([
    {
      id: 'BMSCOTE-01-02', name: 'Baie de Somme / Cap de la Hague',
      path: '/meteo-marine/baie-de-somme-cap-de-la-hague/BMSCOTE-01-02',
    },
    { id: 'BMSLARGE-02-04', name: 'Antifer', path: '/meteo-marine/large/antifer/BMSLARGE-02-04' },
  ]);
});

it.each([
  ['Pas-de-Calais', 51.14, 2.1, ['BMSCOTE-01-01', 'BMSLARGE-02-03']],
  ['au large de Cherbourg', 49.75, -1.6, ['BMSCOTE-01-02', 'BMSLARGE-02-04']],
  ['ouest du Cotentin', 49.5, -2.1, ['BMSCOTE-01-03', 'BMSLARGE-01-01']],
  ['estuaire de la Loire', 47.18, -2.42, ['BMSCOTE-01-04', 'BMSLARGE-01-04']],
  ['mer Celtique', 48.6, -8, ['BMSLARGE-01-09']],
  ['au large de Marseille', 43.2, 5.25, ['BMSCOTE-02-02', 'BMSLARGE-03-05']],
  ['Corse ouest', 41.85, 8.49, ['BMSCOTE-02-04', 'BMSLARGE-03-07']],
  ['Corse est', 42.719, 9.63, ['BMSCOTE-02-04', 'BMSLARGE-03-10']],
  ['limite de deux zones côte', 49.9866, -2.288, ['BMSCOTE-01-02', 'BMSCOTE-01-03', 'BMSLARGE-01-01']],
  ['limite de deux zones large', 47.9, -6, ['BMSLARGE-01-08', 'BMSLARGE-01-03']],
] as const)('identifie toutes les zones BMS applicables (%s)', (_, latitude, longitude, expected) => {
  expect(bmsZones(latitude, longitude).map(zone => zone.id)).toEqual(expected);
});

it.each([
  [42.4, 9.2], // Inside the hole in the coastal polygon around Corsica.
  [47.217, -1.55], [51.5, -.12], [16.24, -61.53], [0, 0], [NaN, 1], [49, Infinity],
])('ne sélectionne pas de zone par défaut pour une position à terre, hors couverture ou invalide (%s, %s)', (lat, lon) => {
  expect(bmsZones(lat, lon)).toEqual([]);
});

it('garde le catalogue des liens officiels et les 40 contours synchronisés', () => {
  const ids = new Set(BMS_ZONES.map(zone => zone.id));
  expect(ids.size).toBe(40);
  expect(ids).toEqual(new Set(geometry.polygons.map(polygon => polygon.code)));
  for (const { id, path } of BMS_ZONES) {
    expect(path).toMatch(/^\/meteo-marine\/(?:large\/)?[a-z0-9-]+\/BMS(?:COTE|LARGE)-\d{2}-\d{2}$/);
    expect(path.endsWith('/' + id)).toBe(true);
  }
});

it('inclut tous les sommets des contours, même après conversion en degrés décimaux', () => {
  for (const { code, rings } of geometry.polygons) {
    for (const ring of rings) {
      let x = 0, y = 0;
      for (let i = 0; i < ring.length; i += 2) {
        x += ring[i];
        y += ring[i + 1];
        const zones = bmsZones(y / geometry.scale, x / geometry.scale);
        expect(zones.some(zone => zone.id === code)).toBe(true);
      }
    }
  }
});
