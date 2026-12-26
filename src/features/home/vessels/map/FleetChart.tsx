import { LocateFixed, Minus, Plus, Ship } from 'lucide-react';
import { lazy, Suspense, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { SeaOperationDetailedBasemap, DETAILED_BASEMAP_ATTRIBUTION as credit } from '../../../seaOperations/SeaOperationDetailedBasemap';
import type { SeaPosition } from '../../../seaOperations/seaOperationNavigation';
import { moveRouteMapViewport, routeMapPositionAt, zoomRouteMapViewport } from '../../../seaOperations/seaOperationMapProjection';
import { baseLayers, fleetGeometry, fleetLabels, projectPoint, type Frame, type Marker } from './fleetMapModel';
import { seineCredit, seineSource } from './seine';
// Share the small week view with the chart chunk. Its forecast hook only runs on selection.
export { default as FleetWeek } from './FleetWeek';

const WorldLand = lazy(() => import('./WorldLand'));

interface Props {
  markers: Marker[];
  project: (id: number) => string;
  selected?: number;
  onSelect: (id: number) => void;
  frame: Frame;
  aisOnly?: boolean;
  onToggleAis?: () => void;
  onFrame: (frame: Frame) => void;
  draft: SeaPosition | null;
  onPlace?: (point: SeaPosition) => void;
}

export default function FleetChart({ markers, project, selected, onSelect, frame, onFrame, draft, onPlace, aisOnly, onToggleAis }: Props) {
  const panel = useRef<HTMLDivElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const dragging = useRef<{ id: number; x: number; y: number } | null>(null);
  const [size, setSize] = useState({ width: 900, height: 440 });
  useLayoutEffect(() => {
    const node = panel.current!;
    if (!window.ResizeObserver) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) setSize({ width, height });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const { width, height } = size;
  const map = useMemo(() => fleetGeometry(width, height, frame, markers), [width, height, frame, markers]);
  const layers = useMemo(() => baseLayers(map), [map]);
  const { labels, cities } = useMemo(() => fleetLabels(map, markers), [map, markers]);
  const viewport = map.viewport!;
  const scale = map.scale!;
  const detailed = viewport.longitudeSpan < .55;
  const target = draft && projectPoint(map, draft.longitude, draft.latitude);
  const selectedShip = markers.find(s => s.id === selected);
  const zoom = (factor: number) => onFrame(zoomRouteMapViewport(viewport, factor));
  const move = (east: number, north: number) => onFrame(moveRouteMapViewport(viewport, east, north, width, height));

  function release(event: PointerEvent<HTMLDivElement>) {
    const start = dragging.current;
    if (!start || start.id !== event.pointerId) return;
    dragging.current = null;
    scene.current!.style.transform = '';
    if (event.type !== 'pointerup') return;
    const dx = event.clientX - start.x, dy = event.clientY - start.y;
    if (Math.hypot(dx, dy) > 5) return move(-dx / width, dy / height);
    if (!onPlace) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const point = routeMapPositionAt(map, (event.clientX - rect.x) * width / rect.width, (event.clientY - rect.y) * height / rect.height);
    if (point) onPlace(point);
  }

  return <div className="hv-chart">
    <div className="hv-map-tools">
      <div role="group" aria-label="Cadrage">
        <button type="button" aria-pressed={frame === 'fleet'} onClick={() => onFrame('fleet')}><LocateFixed size={15}/>Flotte</button>
        <button type="button" aria-pressed={frame === 'france'} onClick={() => onFrame('france')}>France</button>
      </div>
      <button type="button" aria-pressed={!!aisOnly} className="hv-ais-toggle" disabled={!onToggleAis}
        aria-label="Derniers signaux AIS" title="Derniers signaux AIS des 7 derniers jours" onClick={onToggleAis}>AIS</button>
      {selectedShip && <button type="button" aria-label={'Centrer sur ' + selectedShip.name} title={'Centrer sur ' + selectedShip.name}
        onClick={() => onFrame({ centerLatitude: selectedShip.latitude, centerLongitude: selectedShip.longitude, longitudeSpan: .25 })}>
        <Ship size={16} /><span>Centrer</span>
      </button>}
      <div role="group" aria-label="Zoom">
        <button type="button" aria-label="Zoom arrière" onClick={() => zoom(.5)} disabled={viewport.longitudeSpan >= 360}><Minus size={17} /></button>
        <button type="button" aria-label="Zoom avant" onClick={() => zoom(2)} disabled={viewport.longitudeSpan <= .02}><Plus size={17} /></button>
      </div>
    </div>
    <div ref={panel} className="hv-map-plane" tabIndex={0} role="group"
      style={{ minHeight: 'max(' + (markers.length * 49 + 14) + 'px, clamp(370px, 42cqw, 510px))' }}
      aria-label="Carte de la flotte. Flèches pour déplacer, plus et moins pour zoomer."
      data-placing={!!onPlace}
      onKeyDown={event => {
        if (event.target !== event.currentTarget) return;
        switch (event.key) {
          case 'ArrowRight': move(.2, 0); break;
          case 'ArrowLeft': move(-.2, 0); break;
          case 'ArrowUp': move(0, .2); break;
          case 'ArrowDown': move(0, -.2); break;
          case '+': zoom(2); break;
          case '-': zoom(.5); break;
          default: return;
        }
        event.preventDefault();
      }}
      onPointerDown={event => {
        if (event.button !== 0 || !event.isPrimary || (event.target as Element).closest('button')) return;
        dragging.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        const start = dragging.current;
        if (start?.id === event.pointerId) scene.current!.style.transform =
          'translate(' + (event.clientX - start.x) + 'px,' + (event.clientY - start.y) + 'px)';
      }}
      onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}>
      <div ref={scene} className="hv-map-scene">
        <svg width="100%" height="100%" viewBox={'0 0 ' + width + ' ' + height} aria-hidden="true">
          {layers.land === null
            ? <Suspense fallback={null}><WorldLand map={map} /></Suspense>
            : <path className="hv-map-land" d={layers.land} />}
          <path className="hv-map-france" d={layers.departments} fillRule="evenodd" />
          {detailed && <SeaOperationDetailedBasemap geometry={map} />}
          <path className="hv-map-seine" d={layers.seine} />
          <g className="hv-map-cities">
            {cities.map(c => <g key={c.name + c.x}>
              <circle cx={c.x} cy={c.y} r={1.8} /><text x={c.x + 5} y={c.y + 4}>{c.name}</text>
            </g>)}
          </g>
          <g className="hv-map-scale">
            <text x={20} y={21}>N</text><path d="M20 24 L26 41 20 37 14 41 Z" />
            <text x={(scale.from.x + scale.to.x) / 2} y={scale.to.y - 5}>{scale.label}</text>
            <path d={'M' + scale.from.x + ' ' + scale.from.y + ' v4 H' + scale.to.x + ' v-4'} fill="none" stroke="currentColor" />
          </g>
          {labels.map(({ ship, box }) => <g key={ship.id} className="hv-map-pin" data-selected={selected === ship.id}>
            <line x1={ship.x} y1={ship.y} x2={box.x + box.width / 2} y2={box.y + box.height / 2} />
            <circle cx={ship.x} cy={ship.y} r={6} />
          </g>)}
          {target && <g className="hv-map-target" transform={'translate(' + target.x + ',' + target.y + ')'}>
            <circle r={9} /><path d="M-15 0H15M0 -15V15" />
          </g>}
        </svg>
        {labels.map(({ ship, box }) => <button type="button" className="hv-map-label" key={ship.id}
          aria-label={ship.name + ' · ' + project(ship.id)} aria-pressed={ship.id === selected}
          aria-description={ship.signal && (ship.signal.fresh ? 'Signal AIS' : 'Ancien signal AIS') + ' du ' + ship.signal.label}
          data-older={ship.signal && !ship.signal.fresh}
          data-vessel={ship.id} disabled={!!onPlace}
          style={{ left: box.x, top: box.y, width: box.width, height: box.height }}
          onClick={() => onSelect(ship.id)}>
          <Ship size={17} /><span><strong>{ship.name}</strong><small>
            {ship.signal && (ship.signal.fresh ? 'AIS · ' : 'Ancien · ' + ship.signal.date + ' · ')}{project(ship.id)}
          </small></span>
        </button>)}
        {!onPlace && labels.map(({ ship }) => <button key={ship.id} type="button" tabIndex={-1}
          aria-label={'Afficher la bordée de ' + ship.name} className="hv-pin-hit" style={{ left: ship.x, top: ship.y }}
          onClick={() => onSelect(ship.id)} />)}
      </div>
    </div>
    <div className="hv-map-credit"><span>Seine</span>
      <a href={seineSource} target="_blank" rel="noreferrer">{seineCredit}</a>
      <span>Natural Earth · IGN ADMIN EXPRESS</span>
      {detailed && <><a href={credit.providerUrl} target="_blank" rel="noreferrer">{credit.provider}</a>
        <a href={credit.schemaUrl} target="_blank" rel="noreferrer">{credit.schema}</a>
        <a href={credit.dataUrl} target="_blank" rel="noreferrer">© {credit.data}</a></>}
    </div>
    {(aisOnly || markers.some(m => m.signal)) && <div className="hv-map-credit hv-ais-credit">
      {aisOnly ? 'AIS sur 7 jours · Les signaux de plus de 30 min sont anciens.' : 'AIS de moins de 30 min.'}
      {markers.some(m => m.signal?.provider === 'Shiptrail') && <a href="https://shiptrail.io/" target="_blank" rel="noreferrer">Shiptrail</a>}
      {markers.some(m => m.signal?.provider === 'VesselFinder') && <a href="https://www.vesselfinder.com/" target="_blank" rel="noreferrer">VesselFinder</a>}
      <span>Ne pas utiliser pour naviguer ou prendre une décision de sécurité.</span>
    </div>}
  </div>;
}
