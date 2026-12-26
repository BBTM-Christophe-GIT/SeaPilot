import worldLandJson from './mapData/world-land.json?raw';
import europeLandJson from './mapData/europe-land.json?raw';
import type { SeaOperationWaypoint } from './seaOperationModel';
import { seaWaypointPosition, type SeaPosition } from './seaOperationNavigation';
import { formatSeaLatitude, formatSeaLongitude } from './seaOperationCoordinates';

import { clipLand, dimensions, niceStep, rounded, routeMapFrame, wrapLongitude,
  type RouteMapPosition, type RouteMapSegment, type RouteMapViewport, type SeaOperationRouteMapGeometry } from './seaOperationMapProjection';

export { DEFAULT_ROUTE_MAP_VIEWPORT, moveRouteMapViewport, routeMapPositionAt, routeMapViewportContainingPositions, zoomRouteMapViewport,
  type RouteMapPosition, type RouteMapProjection, type RouteMapSegment, type RouteMapViewport, type SeaOperationRouteMapGeometry } from './seaOperationMapProjection';

// Owned, simplified Natural Earth data; see mapData/README.md for provenance.
const prepareLand = (json: string) => (JSON.parse(json) as number[][][]).map((ring) => ({
  ring,
  west: Math.min(...ring.map(([longitude]) => longitude)),
  east: Math.max(...ring.map(([longitude]) => longitude)),
  south: Math.min(...ring.map(([, latitude]) => latitude)),
  north: Math.max(...ring.map(([, latitude]) => latitude)),
}));
const worldLand = prepareLand(worldLandJson);
const europeLand = prepareLand(europeLandJson);

function clipSegment(from: RouteMapPosition, to: RouteMapPosition, width: number, height: number): RouteMapSegment | null {
  const dx = to.x - from.x, dy = to.y - from.y;
  let start = 0, end = 1;
  for (const [p, q] of [[-dx, from.x], [dx, width - from.x], [-dy, from.y], [dy, height - from.y]]) {
    if (p === 0) { if (q < 0) return null; continue; }
    const fraction = q / p;
    if (p < 0) start = Math.max(start, fraction);
    else end = Math.min(end, fraction);
    if (start > end) return null;
  }
  return { from: { x: rounded(from.x + start * dx), y: rounded(from.y + start * dy) }, to: { x: rounded(from.x + end * dx), y: rounded(from.y + end * dy) } };
}

/**
 * North-up local equirectangular situation map, not a chart or route planner.
 * Uses only recorded WGS84 coordinates; an invalid row breaks its adjacent legs.
 * The shortest longitude envelope keeps antimeridian routes local.
 * An optional right inset reserves panel space only during automatic framing.
 */
export function buildSeaOperationRouteMap(
  waypoints: readonly Pick<SeaOperationWaypoint, 'latitude' | 'longitude' | 'number' | 'descriptionVhf'>[],
  width = 900,
  height = 320,
  viewport?: RouteMapViewport,
  extraPositions: readonly SeaPosition[] = [],
  fitRightInset = 0,
): SeaOperationRouteMapGeometry {
  ({ width, height } = dimensions(width, height));
  const positions = waypoints.map(seaWaypointPosition);
  const routePositions = positions.filter((point) => point !== null);
  const validPositions = [...routePositions, ...extraPositions.filter(point => Number.isFinite(point.latitude) && Number.isFinite(point.longitude) && Math.abs(point.latitude) <= 90 && Math.abs(point.longitude) <= 180)];
  const { result, view } = routeMapFrame(width, height, viewport, validPositions, fitRightInset);
  result.invalidCount = waypoints.length - routePositions.length;
  if (!view) return result;
  const { centerLon, project, longitudeFor, west, east, south, north } = view;
  const longitudeShift = 360 * Math.round(centerLon / 360);
  const detailed = west - longitudeShift >= -15 && east - longitudeShift <= 12 && south >= 40 && north <= 58;

  for (const { ring, west: ringWest, east: ringEast, north: ringNorth, south: ringSouth } of detailed ? europeLand : worldLand) {
    if (ringSouth > north || ringNorth < south) continue;
    const centralShift = 360 * Math.round((centerLon - (ringWest + ringEast) / 2) / 360);
    for (const shift of [centralShift - 360, centralShift, centralShift + 360]) {
      if (ringEast + shift < west || ringWest + shift > east) continue;
      const clipped = clipLand(ring.map(([longitude, latitude]) => project(longitude + shift, latitude)), width, height);
      if (clipped.length >= 3) result.land.push(clipped);
    }
  }

  const formatCoordinate = (value: number, latitude: boolean) => {
    const number = latitude ? value : wrapLongitude(value);
    return (latitude ? formatSeaLatitude(number) : formatSeaLongitude(number))
      .replace(/^0+(?=\d)/, '').replace('° ', '°').replace(/\.000′/, '′').replace(/(\.\d*?[1-9])0+′/, '$1′');
  };
  const lonStep = niceStep((east - west) / 5), latStep = niceStep((north - south) / 3);
  for (let lon = Math.ceil(west / lonStep) * lonStep; lon <= east; lon += lonStep) {
    const from = project(lon, north), to = project(lon, south);
    const label = formatCoordinate(lon, false);
    result.grid.push({ from, to, label, labelAt: { x: Math.max(7, Math.min(width - Math.ceil(label.length * 5.5) - 7, to.x)), y: height - 7 } });
  }
  for (let lat = Math.ceil(Math.max(-90, south) / latStep) * latStep; lat <= Math.min(90, north); lat += latStep) {
    const from = project(west, lat), to = project(east, lat);
    result.grid.push({ from, to, label: formatCoordinate(lat, true), labelAt: { x: 7, y: Math.max(12, Math.min(height - 25, from.y - 4)) } });
  }

  positions.forEach((position, index) => {
    if (!position) return;
    const longitude = longitudeFor(position.longitude);
    result.points.push({ ...project(longitude, position.latitude), index: index + 1, label: waypoints[index].number.trim() || String(index + 1), description: waypoints[index].descriptionVhf });
    const previous = positions[index - 1];
    if (!previous) return;
    const previousLongitude = longitudeFor(previous.longitude);
    const shortDelta = wrapLongitude(longitude - previousLongitude);
    for (const shift of [-360, 0, 360]) {
      const segment = clipSegment(project(previousLongitude + shift, previous.latitude), project(previousLongitude + shortDelta + shift, position.latitude), width, height);
      if (segment && (segment.from.x !== segment.to.x || segment.from.y !== segment.to.y)) result.segments.push(segment);
    }
  });

  return result;
}
