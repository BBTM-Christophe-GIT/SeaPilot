import { useEffect, useRef, useState } from 'react';
import { Crosshair, Minus, Plus, RotateCcw } from 'lucide-react';
import type { ExclusionZone, PlanPoint } from './workPermitQueries';
import { isValidPolygon, MAX_POLYGON_VERTICES } from './workPermitGeometry';
import { shipLoader, type ShipHit, type ShipPin, type Deck } from './vesselPlans';
import type { createShipScene } from './shipScene';
import './vesselPlan.css';

interface Props {
  name: string;
  pins: ShipPin[];
  zones: ExclusionZone[];
  onSelect?: (id: string) => void;
  onPoint?: (point: ShipHit) => void;
  lockedKey?: string;
  onZones?: (zones: ExclusionZone[]) => void;
}

export function VesselPlan({ name, pins, zones, onSelect, onPoint, onZones, lockedKey }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const elements = useRef(new Map<string, HTMLElement>());
  const [scene, setScene] = useState<ReturnType<typeof createShipScene>>();
  const [levels, setLevels] = useState<Deck[]>([]);
  const [coverVisible, setCoverVisible] = useState(true);
  const [failed, setFailed] = useState(false);
  const [level, setLevel] = useState(() => (lockedKey ?? pins.find((pin) => pin.selected)?.key ?? '').slice(3));
  const [hit, setHit] = useState<ShipHit>();
  const [draft, setDraft] = useState<PlanPoint[]>();
  const [error, setError] = useState('');
  const key = '3d-' + level;
  const visible = pins.filter((pin) => !level || pin.key === key);
  if (hit && !onPoint && !draft) visible.push({ ...hit, id: 'selection', label: hit.name, selected: true });
  const pick = useRef<(point: ShipHit) => void>(() => {});
  useEffect(() => {
    pick.current = (point) => {
      setError('');
      if (draft) {
        if (draft.length < MAX_POLYGON_VERTICES) setDraft([...draft, point.point]);
        else setError('La zone peut avoir 40 sommets au maximum.');
      } else {
        setHit(point);
        if (!lockedKey || point.key === lockedKey) onPoint?.(point);
      }
    };
  });

  useEffect(() => {
    let disposed = false;
    let viewer: ReturnType<typeof createShipScene> | undefined;
    const loader = shipLoader(name);
    if (!loader || !window.WebGLRenderingContext) {
      setFailed(true);
      return;
    }
    void Promise.all([loader(), import('./shipScene')]).then(([model, module]) => {
      if (disposed || !canvas.current) return;
      viewer = module.createShipScene(canvas.current, model, (point) => pick.current(point),
        () => setError('Sélectionnez un point sur le navire.'));
      setLevels(model.levels);
      setScene(viewer);
    }).catch(() => { if (!disposed) setFailed(true); });
    return () => { disposed = true; viewer?.dispose(); };
  }, [name]);

  useEffect(() => { scene?.setLevel(level); }, [scene, level]);
  useEffect(() => { scene?.setCoverVisible(coverVisible); }, [scene, coverVisible]);
  useEffect(() => { scene?.update(visible, elements.current, zones, draft ?? []); }, [scene, visible, zones, draft]);

  function finish() {
    if (!draft || !onZones) return;
    if (!isValidPolygon(draft)) {
      setError('Tracez au moins trois sommets distincts, sans croiser les côtés.');
      return;
    }
    onZones([...zones, { planKey: key, points: draft }]);
    setDraft(undefined);
    setError('');
  }

  function deckLabel(plan: string) {
    return levels.find((item) => '3d-' + item.key === plan)?.label ?? plan;
  }
  if (failed) return <p role="status">Vue 3D indisponible sur cet appareil. Le lieu reste indiqué dans la fiche.</p>;
  return <div className="qhse-ship" aria-label={'Maquette 3D de ' + name}>
    <div className="work-permits-actions">
      <label>Pont
        <select value={level} disabled={!scene || !!draft} onChange={(event) => {
          setLevel(event.target.value);
          setHit(undefined);
          setError('');
        }}>
          <option value="">Navire complet</option>
          {levels.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
        </select>
      </label>
      <label>Équipement
        <select disabled={!scene} value="" onChange={(event) => {
          if (scene && event.target.value) pick.current(scene.items[Number(event.target.value)]);
        }}>
          <option value="">Choisir sur le plan ou dans la liste</option>
          {scene?.items.map((item, index) => (!level || item.key === key)
            && <option key={index} value={index}>{item.name} · {deckLabel(item.key)}</option>)}
        </select>
      </label>
      {onZones && !draft && <button type="button" disabled={!scene || zones.length >= 30} onClick={() => {
        if (!level) setLevel('main');
        setError('');
        setDraft([]);
        setHit(undefined);
      }}>Tracer une zone d’exclusion</button>}
      {draft && <>
        <button type="button" disabled={!draft.length} onClick={() => setDraft(draft.slice(0, -1))}>Retirer le dernier sommet</button>
        <button type="button" onClick={() => { setDraft(undefined); setError(''); }}>Annuler le tracé</button>
        <button type="button" className="work-permits-primary" disabled={draft.length < 3} onClick={finish}>Fermer la zone ({draft.length})</button>
      </>}
    </div>
    <div className="qhse-ship-stage" data-drawing={!!draft}>
      <canvas ref={canvas} aria-label={'Plan 3D interactif de ' + name} />
      {!scene && <span role="status">Chargement de la maquette…</span>}
      {visible.map((pin) => <button key={pin.id} ref={(element) => {
        if (element) elements.current.set(pin.id, element);
        else elements.current.delete(pin.id);
      }} type="button" className="qhse-ship-pin" data-incident={pin.incident} aria-label={pin.label}
        title={pin.label + ' · ' + deckLabel(pin.key)} aria-pressed={!!pin.selected}
        onClick={() => pin.id === 'selection' ? setHit(undefined) : onSelect?.(pin.id)}>{pin.label || 'Repère'}</button>)}
      <div className="qhse-ship-tools">
        <button type="button" title="Zoom avant" aria-label="Zoom avant" onClick={() => scene?.zoom(.8)}><Plus size={18}/></button>
        <button type="button" title="Zoom arrière" aria-label="Zoom arrière" onClick={() => scene?.zoom(1.25)}><Minus size={18}/></button>
        <button type="button" title="Vue de dessus" aria-label="Vue de dessus" onClick={() => scene?.view(true)}><Crosshair size={18}/></button>
        <button type="button" title="Vue en perspective" aria-label="Vue en perspective" onClick={() => scene?.view(false)}><RotateCcw size={18}/></button>
      </div>
    </div>
    <div className="work-permits-map-legend" aria-live="polite">
      {draft ? 'Cliquez sur le pont pour placer les sommets de la zone.' : <>
        {hit && <strong>{hit.name}{hit.name !== deckLabel(hit.key) && ' · ' + deckLabel(hit.key)}. </strong>}
        {lockedKey && key !== lockedKey ? 'Repère modifiable uniquement sur le pont signé.' :
          onPoint ? 'Sélectionnez un point ou un équipement pour placer le repère.' : 'Sélectionnez un équipement pour l’identifier.'}
        {' '}Faites glisser pour pivoter. Utilisez la molette ou pincez pour zoomer.
      </>}
    </div>
    {scene?.coveredPart && level !== 'below' && <div className="work-permits-actions">
      <button type="button" onClick={() => { setCoverVisible(!coverVisible); setHit(undefined); }}>
        {coverVisible ? 'Masquer le conteneur' : 'Afficher le conteneur'}
      </button>
      <span className="work-permits-map-legend">{scene.coveredPart} · {coverVisible ? 'sous le conteneur sur la maquette' : 'conteneur masqué sur la maquette'}</span>
    </div>}
    {error && <p role="alert">{error}</p>}
    {zones.map((zone, index) => zone.planKey.startsWith('3d-') && <div className="work-permits-actions" key={index}>
      <button type="button" disabled={!!draft} onClick={() => setLevel(zone.planKey.slice(3))}>Zone d’exclusion {index + 1} · {deckLabel(zone.planKey)}</button>
      {onZones && <button type="button" disabled={!!draft} onClick={() => onZones(zones.filter((_, i) => i !== index))}>Retirer la zone {index + 1}</button>}
    </div>)}
  </div>;
}
