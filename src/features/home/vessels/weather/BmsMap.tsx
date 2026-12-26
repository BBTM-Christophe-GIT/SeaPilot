import { useMemo } from 'react';
import { formatSeaPosition } from '../../../seaOperations/seaOperationCoordinates';
import { BMS_ZONES } from './bmsCatalog';
import { bmsMap } from './bmsMapModel';
import './bmsMap.css';

interface Props {
  zoneId: string;
  latitude: number;
  longitude: number;
  vesselName: string;
  label: string;
}

export default function BmsMap({ zoneId, latitude, longitude, vesselName, label }: Props) {
  const map = useMemo(() => bmsMap(zoneId, latitude, longitude), [zoneId, latitude, longitude]);
  const zone = BMS_ZONES.find(item => item.id === zoneId);
  if (!map || !zone) return <small>Carte du secteur indisponible.</small>;
  const coordinates = formatSeaPosition({ latitude, longitude });
  return <figure className="hv-bms-map">
    <svg viewBox={`0 0 ${map.width} ${map.height}`} role="img"
      aria-label={`Zone BMS ${zone.name} · ${vesselName} · ${label} · ${coordinates}`}>
      <path className="hv-bms-land" d={map.land} />
      <path className="hv-bms-sector" fillRule="evenodd" d={map.sector} />
      <g className="hv-bms-cities">
        {map.labels.map(({ name, x, y, direction }) => <g key={name}>
          <circle cx={x} cy={y} r={2} />
          <text x={x + direction * 5} y={y + 3.8} textAnchor={direction === 1 ? 'start' : 'end'}>{name}</text>
        </g>)}
      </g>
      <g className="hv-bms-orientation">
        <text x={17} y={16} textAnchor="middle">N</text>
        <path d="M17 19 L23 35 17 31 11 35 Z" />
        <path d={`M${map.width - 11} ${map.height - 14} v4 h-${map.scalePixels} v-4`} fill="none" stroke="currentColor" />
        <text x={map.width - 16 - map.scalePixels} y={map.height - 7} textAnchor="end">{map.miles} NM</text>
      </g>
      <g className="hv-bms-position">
        <circle cx={map.point.x} cy={map.point.y} r={11} opacity={.22} />
        <circle cx={map.point.x} cy={map.point.y} r={6} stroke="var(--sp-surface)" strokeWidth={2} />
      </g>
    </svg>
    <figcaption>
      <span><strong>{vesselName}</strong> · {label}</span>
      <span>Zone du BMS</span>
      <small>{coordinates}</small>
    </figcaption>
  </figure>;
}
