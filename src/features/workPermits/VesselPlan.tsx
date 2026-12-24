import { useEffect, useRef, useState } from 'react';
import { Crosshair, Minus, Plus, RotateCcw } from 'lucide-react';
import { fleetCatalogName } from '../fleet/fleetDisplay';
import type { ExclusionZone, PlanPoint } from './workPermitQueries';
import { isValidPolygon, MAX_POLYGON_VERTICES } from './workPermitGeometry';
import { shipLoader, type ShipHit, type PlanSelection, type ShipPin, type Deck } from './vesselPlans';
import type { createShipScene } from './shipScene';
import './vesselPlan.css';

interface Props {
  name: string;
  pins: ShipPin[];
  zones: ExclusionZone[];
  onSelect?: (id: string) => void;
  selection?: PlanSelection;
  onPrepare?: (selection: PlanSelection) => void;
  onUnavailable?: () => void;
  onPoint?: (point: ShipHit) => void;
  lockedKey?: string;
  onZones?: (zones: ExclusionZone[]) => void;
}

export function VesselPlan({ name, pins, zones, onSelect, selection, onPrepare, onUnavailable, onPoint, onZones, lockedKey }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const elements = useRef(new Map<string, HTMLElement>());
  const [scene, setScene] = useState<ReturnType<typeof createShipScene>>();
  const [levels, setLevels] = useState<Deck[]>([]);
  const [coverVisible, setCoverVisible] = useState(true);
  const [failed, setFailed] = useState(false);
  const [cursor, setCursor] = useState<PlanPoint>();
  const [initialPin] = useState(() => pins.find((pin) => pin.selected));
  const [chosenLevel, setLevel] = useState<string>();
  const initialDeck = levels.find((item) => '3d-' + item.key === initialPin?.key);
  // Un point pris au-dessus de la coupe (mât, toit) se consulte sur la maquette entière.
  const level = chosenLevel ?? (initialDeck
    ? (initialPin?.height ?? initialDeck.y) > initialDeck.cut ? '' : initialDeck.key
    : lockedKey?.startsWith('3d-') ? lockedKey.slice(3) : selection?.level ?? '');
  const hit = onPrepare && selection?.hit;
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
        if (point.key !== key) setError('Placez tous les sommets sur le pont choisi.');
        else if (draft.length < MAX_POLYGON_VERTICES) setDraft([...draft, point.point]);
        else setError('La zone peut avoir 40 sommets au maximum.');
        return;
      }
      if (!onPoint && !onPrepare) return;
      if (lockedKey && point.key !== lockedKey) {
        setError('Repère modifiable uniquement sur le pont signé.');
        return;
      }
      const next = level ? point.key.slice(3) : '';
      if (next !== level) setLevel(next);
      onPoint?.(point);
      onPrepare?.({ level: next, hit: point });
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
        () => setError('Cliquez sur une surface de la maquette.'));
      setLevels(model.levels);
      setScene(viewer);
    }).catch(() => { if (!disposed) setFailed(true); });
    return () => { disposed = true; viewer?.dispose(); };
  }, [name]);

  useEffect(() => { if (failed) onUnavailable?.(); }, [failed, onUnavailable]);
  useEffect(() => { scene?.setLevel(level); }, [scene, level]);
  useEffect(() => { scene?.setCoverVisible(coverVisible); }, [scene, coverVisible]);
  useEffect(() => { scene?.update(visible, elements.current, zones, draft ?? []); }, [scene, visible, zones, draft]);

  function clearSelection(nextLevel = level) {
    onPrepare?.({ level: nextLevel });
    setError('');
  }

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
  if (failed) return <p role="status">Vue 3D indisponible sur cet appareil. Utilisez le champ de lieu dans la fiche.</p>;
  return <div className="qhse-ship" aria-label={'Maquette 3D de ' + name}>
    <div className="work-permits-actions">
      {levels.length !== 1 && <label>Pont
        <select value={level} disabled={!scene || !!draft} onChange={(event) => {
          setLevel(event.target.value);
          clearSelection(event.target.value);
        }}>
          <option value="">Navire complet</option>
          {levels.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
        </select>
      </label>}
      {level && levels.length > 1 && <span className="work-permits-map-legend">Coupe 3D · {deckLabel(key)}</span>}
      {onZones && !draft && <button type="button" disabled={!scene || zones.length >= 30} onClick={() => {
        if (!level) setLevel('main');
        setError('');
        setDraft([]);
      }}>Tracer une zone d’exclusion</button>}
      {draft && <>
        <button type="button" disabled={!draft.length} onClick={() => setDraft(draft.slice(0, -1))}>Retirer le dernier sommet</button>
        <button type="button" onClick={() => { setDraft(undefined); setError(''); }}>Annuler le tracé</button>
        <button type="button" className="work-permits-primary" disabled={draft.length < 3} onClick={finish}>Fermer la zone ({draft.length})</button>
      </>}
    </div>
    <div className="qhse-ship-stage" data-drawing={!!draft}>
      <canvas ref={canvas} aria-label={'Plan 3D interactif de ' + name} tabIndex={0}
        onBlur={() => setCursor(undefined)}
        onPointerDown={() => setCursor(undefined)}
        onKeyDown={(event) => {
          const { x, y } = cursor ?? { x: .5, y: .5 };
          const step = event.shiftKey ? .005 : .025;
          const clamp = (n: number) => Math.min(1, Math.max(0, n));
          switch (event.key) {
            case 'ArrowUp': setCursor({ x, y: clamp(y - step) }); break;
            case 'ArrowDown': setCursor({ x, y: clamp(y + step) }); break;
            case 'ArrowLeft': setCursor({ x: clamp(x - step), y }); break;
            case 'ArrowRight': setCursor({ x: clamp(x + step), y }); break;
            case 'Enter': case ' ': scene?.pickAt(x, y); break;
            default: return;
          }
          event.preventDefault();
        }} />
      <Crosshair className="qhse-ship-cursor" aria-hidden="true" size={22}
        style={{ left: (cursor?.x ?? .5) * 100 + '%', top: (cursor?.y ?? .5) * 100 + '%' }} />
      {!scene && <span role="status">Chargement de la maquette…</span>}
      {visible.map((pin) => <button key={pin.id} ref={(element) => {
        if (element) elements.current.set(pin.id, element);
        else elements.current.delete(pin.id);
      }} type="button" className="qhse-ship-pin" data-incident={pin.incident} aria-label={pin.label || 'Repère'}
        title={pin.label + ' · ' + deckLabel(pin.key)} aria-pressed={!!pin.selected}
        onClick={() => {
          clearSelection();
          if (pin.id !== 'selection') onSelect?.(pin.id);
        }}><span>{pin.label || 'Repère'}</span></button>)}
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
        {onPrepare ? hit ? 'Choisissez un type d’évènement ou « Nouveau permis » dans le ruban.'
          : 'Cliquez sur la maquette pour localiser un évènement ou des travaux.'
          : onPoint && (lockedKey && key !== lockedKey ? 'Repère modifiable uniquement sur le pont signé.'
            : 'Cliquez sur la maquette pour placer ou déplacer le repère.')}
        {' '}Faites glisser pour pivoter. Utilisez la molette ou pincez pour zoomer.
      </>}
    </div>
    {scene && <p className="work-permits-map-legend">
      {levels.length === 1 ? 'Quai schématique. Vérifiez les emplacements sur site.'
        : 'Repères indicatifs. Le plan de sécurité en vigueur à bord fait foi.'}
      {fleetCatalogName(name) === 'SUROIT' && <>
        {' '}La visite du 23/09/2026 recense 8 extincteurs. Seuls 6 sont localisés sur le plan.
        Dans l’atelier, la position d’un appareil à poudre de 6 kg et d’un CO₂ de 2 kg reste à confirmer.
        Le manuel et les plans divergent sur le pont des radeaux et de la bouée arrière.
      </>}
    </p>}
    {visible.some((pin) => pin.approximate) && <p className="work-permits-map-legend">
      Les positions reprises des anciens plans du Goury sont approximatives.
    </p>}
    {scene?.coveredPart && level !== 'below' && <div className="work-permits-actions">
      <button type="button" onClick={() => { setCoverVisible(!coverVisible); clearSelection(); }}>
        {coverVisible ? 'Masquer le conteneur' : 'Afficher le conteneur'}
      </button>
      <span className="work-permits-map-legend">{scene.coveredPart} · {coverVisible ? 'sous le conteneur sur la maquette' : 'conteneur masqué sur la maquette'}</span>
    </div>}
    {error && <p role="alert">{error}</p>}
    {zones.map((zone, index) => zone.planKey.startsWith('3d-') && <div className="work-permits-actions" key={index}>
      <button type="button" disabled={!!draft} onClick={() => { clearSelection(zone.planKey.slice(3)); setLevel(zone.planKey.slice(3)); }}>Zone d’exclusion {index + 1} · {deckLabel(zone.planKey)}</button>
      {onZones && <button type="button" disabled={!!draft} onClick={() => onZones(zones.filter((_, i) => i !== index))}>Retirer la zone {index + 1}</button>}
    </div>)}
  </div>;
}
