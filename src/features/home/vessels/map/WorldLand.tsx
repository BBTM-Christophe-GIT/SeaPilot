import { useMemo } from 'react';
import { buildSeaOperationRouteMap, type SeaOperationRouteMapGeometry } from '../../../seaOperations/seaOperationRouteMapGeometry';
import { path } from './fleetMapModel';

// Load the full navigation dataset only when the viewport exceeds the regional map.
export default function WorldLand({ map }: { map: SeaOperationRouteMapGeometry }) {
  const land = useMemo(() => buildSeaOperationRouteMap([], map.width, map.height, map.viewport!)
    .land.map(points => path(points) + 'Z').join(''), [map]);
  return <path className="hv-map-land" d={land} />;
}
