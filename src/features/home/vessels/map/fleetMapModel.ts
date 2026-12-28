import type { SeaPosition } from '../../../seaOperations/seaOperationNavigation';
import { clipLand, dimensions, routeMapFrame, type RouteMapPosition, type RouteMapViewport, type SeaOperationRouteMapGeometry } from '../../../seaOperations/seaOperationMapProjection';
import coast from '../weather/bmsMapData.json';
import geography from '../weather/vigilanceGeometry.json';
import { seine } from './seine';
import type { FleetSignal } from './fleetSignals';

type Point = RouteMapPosition;
type Box = Point & { width: number; height: number };
export type Marker = SeaPosition & { id: number; name: string; signal?: FleetSignal };
export type Frame = 'fleet' | 'france' | RouteMapViewport;

export function fleetGeometry(width: number, height: number, frame: Frame, points: SeaPosition[]) {
  ({ width, height } = dimensions(width, height));
  const project = (view?: RouteMapViewport) => routeMapFrame(width, height, view, points).result;
  if (typeof frame === 'object') return project(frame);
  const france = frame === 'france' || !points.length;
  if (france) return project({
    centerLatitude: 46.25, centerLongitude: 2.25,
    longitudeSpan: Math.max(16.8, 11.6 * width / (height * Math.cos(46.25 * Math.PI / 180))),
  });
  const map = project();
  // A single ship or several ships at the same berth still need coastal context.
  const minimum = Math.max(1.3, 0.85 * width / height);
  if (map.viewport && map.viewport.longitudeSpan < minimum) {
    return project({ ...map.viewport, longitudeSpan: minimum });
  }
  return map;
}

export function projectPoint(map: SeaOperationRouteMapGeometry, longitude: number, latitude: number): Point {
  const projection = map.projection!;
  const delta = (longitude - projection.centerLongitude + 540) % 360 - 180;
  return { x: map.width / 2 + delta * projection.longitudePixelsPerDegree,
    y: map.height / 2 + (projection.centerLatitude - latitude) * projection.latitudePixelsPerDegree };
}

export function path(points: Point[]) {
  return 'M' + points.map(p => p.x.toFixed(1) + ',' + p.y.toFixed(1)).join('L');
}

// The BMS layer already contains the Natural Earth coastlines for the fleet's usual area.
function regionalLand(map: SeaOperationRouteMapGeometry) {
  const projection = map.projection!;
  const dx = map.width / (2 * projection.longitudePixelsPerDegree), dy = map.height / (2 * projection.latitudePixelsPerDegree);
  const w = projection.centerLongitude - dx, e = projection.centerLongitude + dx;
  const s = projection.centerLatitude - dy, n = projection.centerLatitude + dy;
  if (w < -20 || e > 21 || s < 30 || n > 57) return null;
  const source = w >= -15 && e <= 12 && s >= 40 ? 'europe' : 'world';
  const lines = [];
  for (const { code, bounds, rings } of coast.polygons) {
    if (code !== source || bounds[0] > e * coast.scale || bounds[1] > n * coast.scale ||
      bounds[2] < w * coast.scale || bounds[3] < s * coast.scale) continue;
    const ring = rings[0], points = [];
    let lon = 0, lat = 0;
    for (let i = 0; i < ring.length; i += 2) {
      lon += ring[i]; lat += ring[i + 1];
      points.push(projectPoint(map, lon / coast.scale, lat / coast.scale));
    }
    const visible = clipLand(points, map.width, map.height);
    if (visible.length >= 3) lines.push(path(visible) + 'Z');
  }
  return lines.join('');
}
export function baseLayers(map: SeaOperationRouteMapGeometry) {
  const { scale, polygons } = geography.land;
  const departments: string[] = [];
  if (Math.abs(map.projection!.centerLongitude) < 70 && map.viewport!.longitudeSpan > .5) {
    for (const { rings, bounds: [w, s, e, n] } of polygons) {
      const a = projectPoint(map, w / scale, n / scale), b = projectPoint(map, e / scale, s / scale);
      if (a.x > map.width || b.x < 0 || a.y > map.height || b.y < 0) continue;
      for (const ring of rings) {
        let lon = 0, lat = 0;
        const points = [];
        for (let i = 0; i < ring.length; i += 2) {
          lon += ring[i]; lat += ring[i + 1];
          points.push(projectPoint(map, lon / scale, lat / scale));
        }
        departments.push(path(points) + 'Z');
      }
    }
  }
  return {
    land: regionalLand(map),
    departments: departments.join(''),
    seine: Math.abs(map.projection!.centerLongitude) < 120 ? path(seine.map(([x, y]) => projectPoint(map, x, y))) : '',
  };
}

function overlaps(a: Box, b: Box) {
  return a.x < b.x + b.width + 4 && b.x < a.x + a.width + 4 && a.y < b.y + b.height + 4 && b.y < a.y + a.height + 4;
}

export function fleetLabels(map: SeaOperationRouteMapGeometry, points: Marker[]) {
  const { width, height } = map;
  const inside = (p: Box) => p.x > 4 && p.y > 4 && p.x + p.width < width - 4 && p.y + p.height < height - 4;
  const visible = points.map(ship => ({ ...ship, ...projectPoint(map, ship.longitude, ship.latitude) }))
    .filter(p => p.x >= 0 && p.x <= width && p.y >= 0 && p.y <= height);
  const reserved: Box[] = [{ x: 0, y: 0, width: 40, height: 50 }, { x: width - 145, y: height - 40, width: 145, height: 40 }];
  const pins = visible.map(p => ({ x: p.x - 7, y: p.y - 7, width: 14, height: 14 }));
  // Lay out the widest names first. Score nearby free spaces against the
  // true position. Moving the label never changes a reported coordinate.
  const layout = new Map<number, Box>();
  const others = [...visible].sort((a, b) => b.name.length - a.name.length);
  for (const ship of others) {
    // Leave room for “Navire à quai” after the signal source and last report date.
    const minWidth = !ship.signal ? 116 : ship.signal.fresh ? 144 : 230;
    const w = Math.min(width - 14, Math.max(minWidth, ship.name.length * 7.6 + 42));
    const h = 44;
    let box: Box | undefined;
    let best = Infinity;
    const clampX = (x: number) => Math.min(width - w - 7, Math.max(7, x));
    const xs = new Set([clampX(ship.x - w / 2), clampX(ship.x + 17), clampX(ship.x - w - 17), 7, width - w - 7]);
    const ys = new Set([ship.y - h - 17, ship.y + 17, ship.y - h / 2, 7, height - h - 7]);
    for (const item of reserved) {
      xs.add(clampX(item.x + item.width + 6)); xs.add(clampX(item.x - w - 6));
      ys.add(item.y + item.height + 6); ys.add(item.y - h - 6);
    }
    for (const x of xs) for (const y of ys) {
      const candidate = { x, y, width: w, height: h };
      if (!inside(candidate) || reserved.some(item => overlaps(item, candidate))) continue;
      const dx = x + w / 2 - ship.x, dy = y + h / 2 - ship.y;
      const distance = Math.hypot(dx, dy);
      const blocksPin = pins.some(item => overlaps(item, candidate));
      const crosses = reserved.some(item => {
        for (let n = 1; n < 10; n++) {
          const px = ship.x + dx * n / 10, py = ship.y + dy * n / 10;
          if (px > item.x && px < item.x + item.width && py > item.y && py < item.y + item.height) return true;
        }
        return false;
      });
      const score = distance + (blocksPin ? 2000 : 0) + (crosses ? 240 : 0);
      if (score < best) { box = candidate; best = score; }
    }
    if (!box) {
      // Last resort for an extremely narrow screen. Stack the complete
      // list rather than covering an earlier ship with the next one.
      const column = width >= 282 ? 2 : 1;
      visible.forEach((v, i) => {
        const cell = (width - 18) / column;
        layout.set(v.id, { x: 7 + (i % column) * cell, y: 7 + Math.floor(i / column) * 49, width: cell - 5, height: h });
      });
      break;
    }
    reserved.push(box);
    layout.set(ship.id, box);
  }
  const labels = visible.map(ship => ({ ship, box: layout.get(ship.id)! }));
  const cities = [];
  const anchors = [...reserved, ...pins];
  const france = map.viewport!.longitudeSpan > 14;
  for (const city of coast.places) {
    if (france && (city.x < -5.2 || city.x > 9.7 || city.y < 41.2 || city.y > 51.2)) continue;
    const p = projectPoint(map, city.x, city.y);
    const box = { x: p.x - 4, y: p.y - 11, width: city.name.length * 6.7 + 12, height: 22 };
    if (!inside(box) || anchors.some(b => overlaps(box, b))) continue;
    anchors.push(box);
    cities.push({ ...p, name: city.name });
    if (cities.length >= Math.max(6, Math.floor(width / 61))) break;
  }
  return { labels, cities };
}
