import { useEffect, useRef, useState } from 'react';
import { AlignVerticalJustifyCenter, Anchor, Cable, Crosshair, Minus, Move, Plus, RotateCcw, ScanSearch, Ship } from 'lucide-react';
import type { DrawingSources } from './towingDrawingSources';
import { bridleAngle, bridleLimitExceeded, towedViewLabel, towedViews, type LineLayout, type PlanLayout, type Point, type TowingDraft } from './towingPlanModel';
import {
  clamp, decimal, drawingRatios, imagePoint, insetPoint, legGeometry, lengths, profileBridleAnchor, profileInset,
  projectionPoint, rail, sheetLayout, towAnchor, type Ratios,
} from './towingLayout';
import { TowingLayoutPaper } from './TowingLayoutPaper';
import './towingLayout.css';

interface Props {
  plan: TowingDraft;
  assets: DrawingSources;
  tugLength?: number;
  disabled: boolean;
  onChange: (layout: PlanLayout) => void;
}
interface Handle {
  name: string;
  profile?: boolean;
  inset?: boolean;
  point: Point;
  move: (p: Point) => void;
}
const modes = [
  { title: 'Connexions', icon: Anchor }, { title: 'Train de remorque', icon: Cable }, { title: 'Navires', icon: Ship },
];
const degrees = (value: number) => value.toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + '°';

function Dimension({ value, angle, change }: {
  value?: number; angle?: boolean; change: (n?: number) => void;
}) {
  // Keep the text being edited separate from the last valid diagram value.
  const [typed, setTyped] = useState<string>();
  const min = angle ? 1 : .001, max = angle ? 179 : 10000;
  return <input type="number" step="any" min={min} max={max} inputMode="decimal" required={angle}
    aria-label={angle ? 'Angle graphique en degrés' : undefined} value={typed ?? value ?? ''}
    onChange={event => {
      const { value: text, valueAsNumber: number } = event.currentTarget;
      setTyped(text);
      if (number >= min && number <= max) change(number);
      else if (!text && !angle) change(undefined);
    }} onBlur={() => setTyped(undefined)}/>;
}

function Board({ plan, assets, handles, selected, select }: {
  plan: TowingDraft; assets: DrawingSources; handles: Handle[]; selected: number; select: (i: number) => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; origin: Point } | null>(null);
  const [zoom, setZoom] = useState(1);
  const active = handles[selected] ?? handles[0];
  const profile = handles.findIndex(handle => handle.inset);
  useEffect(() => {
    const node = panel.current, viewport = node?.parentElement;
    const pin = node?.querySelector<HTMLButtonElement>('[aria-pressed=true]');
    if (!viewport || !pin || drag.current) return;
    viewport.scrollLeft = active?.inset && zoom === 3 ? viewport.scrollWidth : pin.offsetLeft - viewport.clientWidth / 2;
    viewport.scrollTop = pin.offsetTop - viewport.clientHeight / 2;
  }, [selected, zoom, active?.name, active?.inset]);
  return <section className="tp-layout-board">
    <div className="tp-layout-tools">
      {active && <label>Élément à déplacer
        <select value={handles.indexOf(active)} onChange={e => select(Number(e.target.value))}>
          {handles.map(({ name }, i) => <option key={name} value={i}>{name}</option>)}
        </select>
      </label>}
      <div className="tp-zoom">
        {profile !== -1 && <button type="button" className="sp-button sp-button--secondary"
          title="Agrandir le profil" aria-label="Agrandir le profil" onClick={() => {
            if (!active?.inset) select(profile);
            // Pressing Profil again after panning should bring the inset back.
            const viewport = panel.current?.parentElement;
            if (zoom === 3 && viewport) {
              viewport.scrollLeft = viewport.scrollWidth;
              viewport.scrollTop = 0;
            }
            setZoom(3);
          }}><ScanSearch size={16}/>Profil</button>}
        <button type="button" className="sp-button sp-button--secondary" aria-label="Réduire le schéma" disabled={zoom <= 1}
          onClick={() => setZoom(zoom - .5)}><Minus size={16}/></button>
        <button type="button" className="sp-button sp-button--secondary" aria-label="Ajuster le schéma" onClick={() => setZoom(1)}>{zoom * 100} %</button>
        <button type="button" className="sp-button sp-button--secondary" aria-label="Agrandir le schéma" disabled={zoom >= 4}
          onClick={() => setZoom(zoom + .5)}><Plus size={16}/></button>
      </div>
    </div>
    <div className="tp-layout-scroll">
      <div className="tp-layout-sheet" ref={panel} style={{ width: zoom * 100 + '%' }}>
        <TowingLayoutPaper plan={plan} assets={assets}/>
        {active && <button type="button" aria-label={'Placer · ' + active.name} tabIndex={-1} className="tp-placement-area"
          onClick={event => {
            const rect = event.currentTarget.getBoundingClientRect();
            if (event.detail && rect.width) active.move({
              x: 10 + (event.clientX - rect.left) * 400 / rect.width,
              y: 47 + (event.clientY - rect.top) * 160 / rect.height,
            });
          }}/>}
        {handles.map(({ point, name, move, inset }, i) => <button key={name} type="button" aria-label={'Déplacer · ' + name}
          title={name} aria-pressed={i === selected} className="tp-layout-pin" data-inset={inset}
          style={{ left: (point.x - 10) / 4 + '%', top: (point.y - 47) / 1.6 + '%' }}
          onFocus={() => select(i)}
          onPointerDown={event => {
            if (event.button !== 0 || !event.isPrimary) return;
            select(i);
            drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, origin: point };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={event => {
            const d = drag.current, rect = panel.current?.getBoundingClientRect();
            if (d?.id !== event.pointerId || !rect?.width) return;
            move({ x: d.origin.x + (event.clientX - d.x) * 400 / rect.width,
              y: d.origin.y + (event.clientY - d.y) * 160 / rect.height });
          }}
          onLostPointerCapture={() => { drag.current = null; }}
          onKeyDown={event => {
            const dx = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
            const dy = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
            if (!dx && !dy) return;
            event.preventDefault();
            const step = (event.shiftKey ? 2 : .25) * (inset ? profileInset.scale : 1);
            move({ x: point.x + dx * step, y: point.y + dy * step });
          }}>{i === selected ? <Crosshair size={19}/> : <span/>}</button>)}
      </div>
    </div>
    {active && <div className="tp-layout-hint"><Move aria-hidden="true" size={16}/>
      Glissez un point ou cliquez pour le placer. Utilisez les flèches pour affiner et Maj pour accélérer.
    </div>}
  </section>;
}

export function TowingLayoutEditor({ plan, assets, tugLength, disabled, onChange }: Props) {
  const [mode, setMode] = useState(0);
  const [requestedLine, setLine] = useState(0);
  const [selected, setSelected] = useState(0);
  const layout = plan.layout ?? {};
  const [ratios, setRatios] = useState<Ratios>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    void import('jspdf').then(({ jsPDF }) => {
      if (current) setRatios(drawingRatios(new jsPDF(), assets));
    }).catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [assets]);

  const sheet = sheetLayout(plan, ratios ?? {});
  const line = Math.min(requestedLine, sheet.lanes.length - 1);
  const lane = sheet.lanes[line];
  const { tow, tug } = sheet;
  const { target } = plan;
  const buoy = target?.kind === 'buoy';
  const views = target?.kind === 'towed' && towedViews(target);
  const dimensions = lengths(plan);
  const calculated = bridleAngle(lane.rows[0]);
  const exceeded = bridleLimitExceeded(lane.rows[0]);
  function update(patch: Partial<PlanLayout>) {
    if (!disabled) onChange({ ...layout, ...patch });
  }
  function adjust(patch: Partial<LineLayout>) {
    const lines = sheet.lanes.map((l, i) => i === line ? { ...l.settings, ...patch } : l.settings);
    update({ lines });
  }
  const points: Handle[] = [];
  if (mode === 0) {
    for (const view of [sheet.main, sheet.upper]) {
      if (!view) continue;
      const { tug, tow } = view;
      const projected = view.lanes[line];
      const prefix = !sheet.upper ? '' : view === sheet.upper ? 'Vue de profil · ' : 'Vue en plan · ';
      const name = prefix + (buoy ? 'Bouée' : 'Remorqué');
      if (tow && view.side && projected.parts) {
        points.push({
          name: name + ' · Patte d’oie',
          profile: true,
          point: profileBridleAnchor(tow, projected.settings, projected.y, buoy, view.center, view.span),
          move: p => {
            const point = imagePoint(tow, p);
            adjust({ portSide: point, starboardSide: point });
          },
        });
      } else if (tow) {
        const leg = legGeometry(projected, sheet.left);
        const keys = projected.parts ? ['port', 'starboard'] as const : ['single'] as const;
        for (const key of keys) {
          const material = projected.parts?.bridle.legSymbols?.[key === 'port' ? 0 : 1];
          const inset = material === 'chain' ? .45 : .95;
          const y = projected.y + (key === 'single' ? 0 : (leg.rise + 2.82 - inset * leg.sin) * (key === 'port' ? -1 : 1));
          points.push({
            name: name + (key === 'single' ? '' : key === 'port' ? ' · Bâbord' : ' · Tribord'),
            profile: view.side,
            point: towAnchor(tow, projected.settings, key, view.side, y, buoy, view.center, view.span),
            move: p => adjust({ [view.side ? key + 'Side' : key]: imagePoint(tow, p) }),
          });
        }
      }
      if (tug) points.push({ name: prefix + 'Remorqueur · ' + plan.vessel, point: projected.winch, profile: view.profile,
        move: p => adjust({ [view.profile ? 'tugSide' : 'tug']: imagePoint(tug, p) }) });
    }
  } else if (mode === 1) {
    const vertical = (p: Point) => layout.centered ? lane.settings.rise : decimal(clamp(p.y - lane.rowY, -lane.dy, lane.dy));
    if (lane.parts) points.push({
      name: 'Plaque triangulaire', point: { x: lane.start - 5, y: lane.y },
      move: p => adjust({ plateOffset: decimal(clamp(p.x + 5 - lane.base, -420, 420)), rise: vertical(p) }),
    });
    else if (!layout.centered) points.push({
      name: 'Hauteur de la ligne', point: { x: lane.start, y: lane.y }, move: p => adjust({ rise: vertical(p) }),
    });
    const { boundaries, min, offset } = rail(lane, sheet.railEnd, line === 0);
    const first = sheet.lanes.slice(0, line).reduce((n, l) => n + l.rows.length, 0) + offset + Number(!!lane.parts?.outlet);
    boundaries.slice(1, -1).forEach((x, i) => points.push({
      name: 'Jonction ' + String(first + i + 1).padStart(2, '0') + ' / ' + String(first + i + 2).padStart(2, '0'),
      point: { x, y: lane.y },
      move: p => {
        const next = clamp(p.x, boundaries[i] + min, boundaries[i + 2] - min);
        const length = sheet.railEnd - boundaries[0];
        adjust({ divisions: boundaries.slice(1, -1).map((current, j) => ((i === j ? next : current) - boundaries[0]) / length) });
      },
    }));
  } else {
    const moveShip = (p: Point, key: 'targetCenter' | 'tugCenter', current: Point, freeY: number) => {
      const horizontal = layout.centered || current === sheet.upper?.tug || current === sheet.upper?.tow;
      if (horizontal && decimal(p.x) === decimal(current.x)) return;
      update({ [key]: { x: decimal(clamp(p.x, 10, 410)), y: horizontal ? freeY : decimal(clamp(p.y, 47, 207)) } });
    };
    if (tow) points.push({ name: target!.name, point: tow, profile: sheet.side, move: p => moveShip(p, 'targetCenter', tow, sheet.freeY.tow) });
    points.push({ name: plan.vessel, point: tug, profile: sheet.profile, move: p => moveShip(p, 'tugCenter', tug, sheet.freeY.tug) });
  }
  // Pointer positions are sheet coordinates. Only the profile is transformed,
  // so switching views never changes the anchors stored on the original image.
  const handles = points.map((handle): Handle => sheet.upper && handle.profile ? {
    ...handle, inset: true, point: insetPoint(handle.point), move: p => handle.move(projectionPoint(p)),
  } : handle);
  const manual = lane.settings.angle;
  const angle = manual ?? clamp(decimal(lane.autoAngle), 1, 179);
  const active = handles[selected] ?? handles[0];
  return <fieldset className="tp-fields tp-arrange" aria-label="Disposition du schéma" disabled={disabled}>
      <div className="tp-layout-tools">
        <div className="tp-modes" role="group" aria-label="Disposition">
          {modes.map(({ title, icon: Icon }, i) => <button type="button" className="sp-button sp-button--secondary"
            key={title} aria-pressed={mode === i} onClick={() => { setSelected(0); setMode(i); }}><Icon size={16}/>{title}</button>)}
        </div>
        {sheet.lanes.length > 1 && <label>Ligne à régler
          <select value={line} onChange={e => { setSelected(0); setLine(Number(e.target.value)); }}>
            {sheet.lanes.map((_, i) => <option key={i} value={i}>{i ? 'Ligne ' + (i + 1) : 'Ligne principale'}</option>)}
          </select>
        </label>}
        <button type="button" className="sp-button sp-button--secondary" aria-pressed={!!layout.centered}
          onClick={() => { setSelected(0); update({ centered: !layout.centered }); }}>
          <AlignVerticalJustifyCenter size={16}/>Centrer sur le même axe
        </button>
        <button type="button" className="sp-button sp-button--secondary" title="Réinitialiser la disposition"
          aria-label="Réinitialiser la disposition" onClick={() => {
          onChange({ tugLengthM: tugLength ?? layout.tugLengthM });
          setSelected(0);
        }}><RotateCcw size={15}/>Réinitialiser</button>
      </div>
      {layout.centered && <div className="tp-layout-hint" role="status">
        {sheet.lanes.length > 1 ? 'Les lignes sont réparties autour de l’axe des navires.' : 'Le train et les navires sont alignés dans chaque vue.'}
        {' '}Les connexions restent réglables. Désactivez le centrage pour retrouver les hauteurs manuelles.
      </div>}
      <div className="tp-layout-main">
        {failed ? <p role="alert">Impossible de charger les dessins.</p> : ratios
          ? <Board plan={plan} assets={assets} handles={handles} selected={handles[selected] ? selected : 0} select={setSelected}/>
          : <p role="status">Chargement du schéma…</p>}
        <aside className="tp-layout-controls">
          <section>
            <h3>{active?.name ?? 'Ligne centrée'}</h3>
            {active && <p className="tp-layout-coords">X {decimal(active.point.x).toLocaleString('fr-FR')} mm · Y {decimal(active.point.y).toLocaleString('fr-FR')} mm</p>}
            {mode === 0 && !tow && <small>Ajoutez un remorqué ou une bouée pour placer les points de connexion à gauche.</small>}
            {mode === 0 && sheet.upper && <small>Le bouton Profil agrandit l’encadré en haut à droite. Chaque vue conserve ses connexions.</small>}
            {mode === 0 && lane.parts && (sheet.upper?.tow || (sheet.main.side && sheet.main.tow)) &&
              <small>En profil, un seul brin représente la patte d’oie. Si les matériaux diffèrent, le brin bâbord est affiché.</small>}
            {layout.centered && mode === 2 && <small>Déplacez les navires horizontalement le long de l’axe.</small>}
            {mode === 1 && active && <small>Déplacez les jonctions pour répartir les éléments le long de la ligne.</small>}
            {mode !== 2 && active && <button type="button" className="sp-button sp-button--secondary" onClick={() => {
              if (mode === 1) adjust({ divisions: undefined, rise: undefined, plateOffset: undefined });
              else {
                const resetTug = (sheet.upper ? active.profile : sheet.profile) ? { tugSide: undefined } : { tug: undefined };
                const resetTow = (sheet.upper ? active.profile : sheet.side)
                  ? { portSide: undefined, starboardSide: undefined, singleSide: undefined }
                  : { port: undefined, starboard: undefined, single: undefined };
                adjust({ ...resetTug, ...resetTow });
              }
            }}>{mode === 0 && sheet.upper ? 'Rétablir les connexions de cette vue' : 'Rétablir les positions de la ligne'}</button>}
          </section>
          {lane.parts && <section>
            <h3>Patte d’oie</h3>
            <label>Ouverture du dessin · {degrees(angle)}
              <input aria-label="Ouverture du dessin" type="range" min="1" max="179" step="any" value={angle}
                onChange={e => adjust({ angle: decimal(e.target.valueAsNumber) })}/>
            </label>
            <div className="tp-angle-controls">
              <button type="button" className="sp-button sp-button--secondary" aria-label="Diminuer de 1°"
                onClick={() => adjust({ angle: Math.max(1, decimal(angle - 1)) })}><Minus size={15}/></button>
              <Dimension key={line} angle value={angle} change={value => adjust({ angle: value })}/>
              <button type="button" className="sp-button sp-button--secondary" aria-label="Augmenter de 1°"
                onClick={() => adjust({ angle: Math.min(179, decimal(angle + 1)) })}><Plus size={15}/></button>
            </div>
            <strong className={exceeded ? 'tp-caution' : ''}>Angle calculé · {calculated == null ? 'Non renseigné' : degrees(calculated)}
              {exceeded && ' · Limite dépassée'}</strong>
            <small>{calculated === null ? 'Renseignez les deux longueurs et l’écartement sur le repère de la patte d’oie.' :
              'Le réglage du dessin conserve les dimensions et le calcul des deux brins.'}</small>
            <button type="button" className="sp-button sp-button--secondary" disabled={manual === undefined}
              onClick={() => adjust({ angle: undefined })}>Ouverture automatique</button>
          </section>}
          {target?.kind === 'towed' && <section>
            <h3>Échelle des navires {sheet.scale ? '· 1:' + sheet.scale : ''}</h3>
            {views && views.plan && views.profile && <label>Vue du remorqué
              <select value={layout.targetView ?? 'auto'} onChange={e => { setSelected(0);
                update({ targetView: e.target.value === 'auto' ? undefined : e.target.value as PlanLayout['targetView'] });
              }}>
                <option value="auto">Suivre le remorqueur</option>
                <option value="plan">Vue en plan</option>
                <option value="profile">Vue de profil</option>
                <option value="both">Profil et vue en plan</option>
              </select>
            </label>}
            {target.automatic && <small>{towedViewLabel(target)}</small>}
            <label>Longueur du remorqueur (m)
              <Dimension value={dimensions.tug} change={value => update({ tugLengthM: value })}/>
            </label>
            <label>Longueur du remorqué (m)
              <Dimension value={dimensions.target} change={value => update({ targetLengthM: value })}/>
            </label>
            {!sheet.scale && <strong className="tp-caution">Hors échelle · Vérifiez les longueurs et les dessins.</strong>}
            <small>Longueurs hors tout, propres à ce plan. Utilisez des vues recadrées au ras de la coque. Le train reste schématique.</small>
          </section>}
        </aside>
      </div>
  </fieldset>;
}
