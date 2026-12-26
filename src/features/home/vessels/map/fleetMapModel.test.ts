import { expect, it } from 'vitest';
import { routeMapPositionAt } from '../../../seaOperations/seaOperationRouteMapGeometry';
import { baseLayers, fleetGeometry, fleetLabels, projectPoint } from './fleetMapModel';

const fleet = [
  { id: 1, name: 'GOURY', latitude: 50.149727, longitude: 1.128467 },
  { id: 2, name: 'LE ROZEL', latitude: 49.646288, longitude: -1.616874 },
  { id: 3, name: 'SUROIT', latitude: 49.646288, longitude: -1.616874 },
  { id: 4, name: 'LANDEMER', latitude: 49.486858, longitude: 0.115342 },
  { id: 5, name: 'HIRONDELLE DE LA MANCHE', latitude: 49.277, longitude: -0.25 },
];

it('utilise le fond régional pour la Manche et réserve le fond mondial aux vues hors couverture', () => {
  const local = fleetGeometry(880, 440, 'fleet', fleet);
  expect(baseLayers(local).land).toMatch(/^M/);
  expect(baseLayers(fleetGeometry(880, 440, { centerLatitude: 30, centerLongitude: -80, longitudeSpan: 5 }, [])).land).toBeNull();
});

it.each([[364, 370], [1126, 472]])('cadre la flotte et sépare les étiquettes à quai en %i × %i', (width, height) => {
  for (const frame of ['fleet', 'france'] as const) {
    const map = fleetGeometry(width, height, frame, fleet);
    const { labels } = fleetLabels(map, fleet);
    expect(labels).toHaveLength(fleet.length);
    for (const [i, { ship, box }] of labels.entries()) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThan(width);
      expect(box.y + box.height).toBeLessThan(height);
      for (const { box: b } of labels.slice(i + 1)) {
        expect(box.x + box.width <= b.x || b.x + b.width <= box.x || box.y + box.height <= b.y || b.y + b.height <= box.y).toBe(true);
      }
      const point = routeMapPositionAt(map, ship.x, ship.y);
      expect(point?.latitude).toBeCloseTo(ship.latitude, 7);
      expect(point?.longitude).toBeCloseTo(ship.longitude, 7);
    }
  }
});

it('couvre la métropole et le cours de la Seine sans position, conserve un repère côtier avec un seul navire', () => {
  const france = fleetGeometry(950, 420, 'fleet', []);
  expect(baseLayers(france).seine).toMatch(/^M.*L/);
  for (const [longitude, latitude] of [[-5.15, 48.47], [9.6, 41.3], [2.38, 51.04], [1.08, 49.43]]) {
    const { x, y } = projectPoint(france, longitude, latitude);
    expect(x > 0 && x < 950 && y > 0 && y < 420).toBe(true);
  }
  const single = fleetGeometry(950, 420, 'fleet', [fleet[0]]);
  expect(single.viewport!.longitudeSpan).toBeGreaterThan(1);
  expect(projectPoint(single, fleet[0].longitude, fleet[0].latitude).x).toBeCloseTo(475);
});
