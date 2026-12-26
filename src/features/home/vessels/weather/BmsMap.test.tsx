import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import BmsMap from './BmsMap';
import { bmsMap } from './bmsMapModel';
import sectors from './bmsGeometry.json';

const goury = {
  vesselName: 'GOURY', latitude: 50.149727, longitude: 1.128467, label: 'Dieppe – Le Tréport · P144',
};

it('situe GOURY à Dieppe et change de contour quand le bulletin passe de la côte au large', () => {
  const view = render(<BmsMap {...goury} zoneId="BMSCOTE-01-02" />);
  const chart = screen.getByRole('img', { name: /Baie de Somme.*GOURY.*Dieppe.*P144/ });
  const coast = chart.querySelector('.hv-bms-sector')?.getAttribute('d');
  expect(screen.getByText('Dieppe')).toBeVisible();
  expect(screen.getByText(/50° 08.984′ N/)).toBeVisible();
  expect(chart.querySelector('image')).toBeNull();
  view.rerender(<BmsMap {...goury} zoneId="BMSLARGE-02-04" />);
  expect(screen.getByRole('img', { name: /Antifer.*GOURY.*Dieppe/ })).toBeVisible();
  expect(screen.getByText('Dieppe')).toBeVisible();
  expect(chart.querySelector('.hv-bms-sector')?.getAttribute('d')).not.toBe(coast);
});

it('projette le point du port sans le déplacer vers la mer', () => {
  const zone = 'BMSCOTE-01-02';
  const position = bmsMap(zone, 49.646288, -1.616874)!;
  const east = bmsMap(zone, 49.646288, -1.516874)!;
  const north = bmsMap(zone, 49.746288, -1.616874)!;
  expect(east.point.x).toBeGreaterThan(position.point.x);
  expect(north.point.y).toBeLessThan(position.point.y);
  expect(north.point.y).toBeCloseTo(position.point.y - 6 * position.scalePixels / position.miles);
  const inland = bmsMap(zone, 49.4, 1.82)!;
  const rightEdge = Math.max(...[...inland.sector.matchAll(/([\d.-]+),/g)].map(match => Number(match[1])));
  expect(inland.point.x).toBeGreaterThan(rightEdge);
  expect(inland.point.x).toBeLessThan(inland.width);
});

it('cadre le repère et tous les contours officiels, y compris le trou autour de la Corse', () => {
  for (const { code, rings } of sectors.polygons) {
    const [lon, lat] = rings[0];
    const map = bmsMap(code, lat / sectors.scale, lon / sectors.scale)!;
    expect(map.sector.match(/M/g)).toHaveLength(rings.length);
    expect(map.sector + map.land).not.toMatch(/NaN|Infinity/);
    const coordinates = [...map.sector.matchAll(/([\d.-]+),([\d.-]+)/g)];
    expect(coordinates.length).toBeGreaterThan(3);
    for (const [, x, y] of coordinates) {
      expect(Number(x)).toBeGreaterThanOrEqual(22.99);
      expect(Number(x)).toBeLessThanOrEqual(map.width - 22.99);
      expect(Number(y)).toBeGreaterThanOrEqual(22.99);
      expect(Number(y)).toBeLessThanOrEqual(map.height - 22.99);
    }
    expect(map.point.x).toBeCloseTo(Number(coordinates[0][1]), 1);
    expect(map.point.y).toBeCloseTo(Number(coordinates[0][2]), 1);
  }
  expect(bmsMap('BMSCOTE-02-04', 42.719, 9.63)?.sector.match(/M/g)).toHaveLength(2);
  expect(bmsMap('BMSLARGE-01-09', 49.3, -10.7)?.labels).toContainEqual(expect.objectContaining({ name: 'Penzance' }));
});

it('ne place aucun repère par défaut en cas de zone ou coordonnées invalides', () => {
  expect(bmsMap('BMSCOTE-01-02', NaN, 1.128467)).toBeUndefined();
  render(<BmsMap {...goury} zoneId="inconnu" />);
  expect(screen.queryByRole('img')).toBeNull();
  expect(screen.getByText('Carte du secteur indisponible.')).toBeVisible();
});
