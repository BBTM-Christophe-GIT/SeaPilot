import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { AlignVerticalJustifyCenter, Anchor, Cable, Crosshair, Minus, Move, Plus, RotateCcw, ScanSearch, Ship } from 'lucide-react';
import type { DrawingSources } from './towingDrawingSources';
import type { Bridle, LineLayout, PlanLayout, Point, TowingDraft } from './towingPlanModel';
import { TowingBridleCard } from './TowingBridleCard';
import {
  clamp, decimal, layoutRatios, imagePoint, insetPoint, connectionAnchor, sheetPoint, profileBridleAnchor, profileInset,
  projectionPoint, rail, sheetLayout, type Ratios,
} from './towingLayout';
import { TowingLayoutPaper } from './TowingLayoutPaper';
import './towingLayout.css';

export type Connections = { place: (line: number) => void };

interface Props {
  ref?: Ref<Connections>;
  plan: TowingDraft;
  assets: DrawingSources;
  tugLength?: number;
  disabled: boolean;
  onChange: (patch: Partial<TowingDraft>) => void;
  activeGear?: string;
  onSelectGear: (id?: string) => void;
  onValidityChange: (valid: boolean) => void;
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

export function TowingLayoutEditor({ ref, plan, assets, tugLength, disabled, onChange, activeGear, onSelectGear, onValidityChange }: Props) {
  const [selectedMode, setMode] = useState(0);
  const gearIndex = plan.gear?.findIndex(g => g.id === activeGear) ?? -1;
  const gear = plan.gear?.[gearIndex];
  const pushing = !!plan.layout?.push;
  const [requestedLine, setLine] = useState<number | 'second'>(0);
  const [selected, setSelected] = useState(0);
  const layout = plan.layout ?? {};
  const [ratios, setRatios] = useState<Ratios>();
  const [failed, setFailed] = useState(false);
  const docked = !!(plan.secondTug || layout.push || layout.alongside || (layout.quay && !layout.quay.hidden));
  useEffect(() => {
    let current = true;
    void import('jspdf').then(({ jsPDF }) => layoutRatios(new jsPDF(), assets, docked)).then(next => {
      if (current) setRatios(next);
    }).catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [assets, docked]);

  const sheet = sheetLayout(plan, ratios ?? {});
  const last = sheet.lanes.length - 1;
  const line = requestedLine === 'second' ? (plan.secondTrain ? last : 0)
    : Math.min(requestedLine, last - Number(!!plan.secondTrain));
  const lane = sheet.lanes[line];
  const connectionButton = useRef<HTMLButtonElement>(null);
  useImperativeHandle(ref, () => ({
    place(index) {
      setLine(sheet.lanes[index].second ? 'second' : index);
      setSelected(0);
      onSelectGear(undefined);
      setMode(0);
      connectionButton.current?.focus();
      connectionButton.current?.scrollIntoView?.({ block: 'center' });
    },
  }));
  const mode = gear ? 3 : pushing && !lane.second && selectedMode === 0 ? 2 : selectedMode;
  const { tow, tug } = sheet;
  const { target } = plan;
  const buoy = target?.kind === 'buoy';
  function update(patch: Partial<PlanLayout>) {
    if (!disabled) onChange({ layout: { ...layout, ...patch } });
  }
  function adjust(patch: Partial<LineLayout>) {
    const lines = sheet.lanes.map((l, i) => i === line ? { ...l.settings, ...patch } : l.settings);
    update({ lines });
  }
  function changeBridle(bridle: Bridle) {
    const rows = [...lane.rows];
    rows[0] = { ...rows[0], bridle };
    const lines = sheet.lanes.map((l, i) => i === line ? { ...l.settings, angle: undefined } : l.settings);
    const train = lane.second ? { secondTrain: rows } : line === 0 ? { markers: rows }
      : { extraLines: plan.extraLines?.map((row, i) => i + 1 === line ? rows : row) };
    onChange({ ...train, layout: { ...layout, lines } });
  }
  const points: Handle[] = [];
  if (mode === 0) {
    for (const view of [sheet.main, sheet.upper]) {
      if (!view) continue;
      const { tow } = view;
      const tug = lane.second ? view.second : view.tug;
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
        const keys = projected.parts ? ['port', 'starboard'] as const : ['single'] as const;
        for (const key of keys) {
          points.push({
            name: name + (key === 'single' ? '' : key === 'port' ? ' · Bâbord' : ' · Tribord'),
            profile: view.side,
            point: connectionAnchor(tow, view, projected, key, buoy),
            move: p => adjust({ [view.side ? key + 'Side' : key]: imagePoint(tow, p) }),
          });
        }
      }
      if (tug) points.push({ name: prefix + 'Remorqueur · ' + (lane.second ? plan.secondTug?.name : plan.vessel),
        point: projected.winch, profile: view.profile,
        move: p => adjust({ [view.profile ? 'tugSide' : 'tug']: imagePoint(tug, p) }) });
    }
  } else if (mode === 1) {
    const vertical = (p: Point) => layout.centered ? lane.settings.rise : decimal(clamp(p.y - lane.rowY, -lane.dy, lane.dy));
    if (lane.parts) points.push({
      name: lane.parts.plate?.junction === 'shackle' ? 'Manille de jonction' : 'Plaque triangulaire',
      point: { x: lane.start - 5, y: lane.y },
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
  } else if (gear) {
    for (const view of [sheet.main, sheet.upper]) {
      if (!view?.tug) continue;
      const frame = view.tug;
      const side = view.profile;
      const letter = String.fromCharCode(65 + gearIndex);
      points.push({
        name: (side ? 'Vue de profil' : 'Vue en plan') + ' · ' + letter + ' · ' + gear.name,
        profile: side,
        point: sheetPoint(frame, side ? { x: gear.profileX, y: gear.profileY } : gear),
        move: p => {
          const { x, y } = imagePoint(frame, p);
          onChange({ gear: plan.gear?.map(item => item.id !== gear.id ? item :
            { ...item, ...(side ? { profileX: x, profileY: y } : { x, y }) }) });
        },
      });
    }
  } else {
    const moveShip = (p: Point, key: 'targetCenter' | 'tugCenter', current: Point, freeY: number) => {
      if (layout.push && sheet.scale) {
        const shift = (p.x - current.x) * (key === 'tugCenter' ? -1 : 1);
        update({ push: { contact: false, gapM: decimal(clamp(layout.push.gapM + 2 * shift * sheet.scale / 1000, .1, 1000)) } });
        return;
      }
      if (sheet.alongside) {
        const shift = (p.x - current.x) * (key === 'tugCenter' ? 1 : -1);
        update({ alongsideOffset: decimal(clamp((layout.alongsideOffset ?? 0) + shift * 100 / sheet.alongside.travel, -100, 100)) });
        return;
      }
      const horizontal = sheet.quayFace !== undefined || layout.centered || current === sheet.upper?.tug || current === sheet.upper?.tow;
      if (horizontal && decimal(p.x) === decimal(current.x)) return;
      update({ [key]: { x: decimal(clamp(p.x, 10, 410)), y: horizontal ? freeY : decimal(clamp(p.y, 47, 207)) } });
    };
    const assist = sheet.main.second, travel = sheet.formation?.travel, secondTug = plan.secondTug;
    if (secondTug && assist && travel && !sheet.main.profile) {
      points.push({ name: 'Deuxième remorqueur · ' + secondTug.name, point: assist, move: p => {
        onChange({ secondTug: { ...secondTug, offset: Math.round(clamp(secondTug.offset + (p.x - assist.x) * 100 / travel, -100, 100)) } });
      } });
    }
    const movable = !sheet.formation || sheet.alongside || (layout.push && !layout.push.contact && sheet.scale);
    if (movable) {
      if (tow) points.push({ name: target!.name, point: tow, profile: sheet.side, move: p => moveShip(p, 'targetCenter', tow, sheet.freeY.tow) });
      points.push({ name: plan.vessel, point: tug, profile: sheet.profile, move: p => moveShip(p, 'tugCenter', tug, sheet.freeY.tug) });
    }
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
            key={title} ref={i === 0 ? connectionButton : undefined} disabled={pushing && !plan.secondTrain && i === 0} aria-pressed={mode === i} onClick={() => {
              if (pushing && i === 0) setLine('second');
              setSelected(0);
              onSelectGear(undefined);
              setMode(i);
            }}><Icon size={16}/>{title}</button>)}
          {!!plan.gear?.length && <button type="button" className="sp-button sp-button--secondary" aria-pressed={mode === 3}
            onClick={() => { setSelected(0); onSelectGear(gear?.id ?? plan.gear?.[0].id); }}>Apparaux</button>}
        </div>
        {sheet.lanes.length > 1 && <label>Ligne à régler
          <select value={line} onChange={e => {
            const index = Number(e.target.value);
            setSelected(0);
            setLine(sheet.lanes[index].second ? 'second' : index);
          }}>
            {sheet.lanes.map(({ second }, i) => <option key={i} value={i}>
              {i ? 'Ligne ' + (i + 1) : 'Ligne principale'}
              {plan.secondTrain && ' · ' + (second ? plan.secondTug?.name : plan.vessel)}
            </option>)}
          </select>
        </label>}
        <button type="button" className="sp-button sp-button--secondary" disabled={pushing || !!layout.alongside || sheet.quayFace !== undefined} aria-pressed={!!layout.centered && sheet.quayFace === undefined}
          onClick={() => { setSelected(0); update({ centered: !layout.centered }); }}>
          <AlignVerticalJustifyCenter size={16}/>Centrer sur le même axe
        </button>
        <button type="button" className="sp-button sp-button--secondary" title="Réinitialiser la disposition"
          aria-label="Réinitialiser la disposition" onClick={() => {
          onChange({ layout: { tugLengthM: tugLength ?? layout.tugLengthM, quay: layout.quay, alongside: layout.alongside, push: layout.push } });
          setSelected(0);
        }}><RotateCcw size={15}/>Réinitialiser</button>
      </div>
      {pushing && <div className="tp-layout-hint">
        {plan.secondTrain ? 'En pousseur, les connexions concernent le deuxième remorqueur. '
          : 'En pousseur, le train est présenté séparément. '}Réglez le contact ou la distance dans Remorqué.
      </div>}
      {gear && <div className="tp-layout-hint" role="status">Positionnez {String.fromCharCode(65 + gearIndex)} · {gear.name} sur le remorqueur. Les vues se règlent séparément.</div>}
      {sheet.quayFace !== undefined && <div className="tp-layout-hint" role="status">
        Le quai maintient les navires à son contact. Masquez-le dans Outils de conception pour retrouver les positions libres.
      </div>}
      {layout.centered && sheet.quayFace === undefined && <div className="tp-layout-hint" role="status">
        {sheet.lanes.length > 1 ? 'Les lignes sont réparties autour de l’axe des navires.' : 'Le train et les navires sont alignés dans chaque vue.'}
        {' '}Les connexions restent réglables. Désactivez le centrage pour retrouver les hauteurs manuelles.
      </div>}
      <div className="tp-layout-main">
        {failed ? <p role="alert">Impossible de charger les dessins.</p> : ratios
          ? <Board plan={plan} assets={assets} handles={handles} selected={handles[selected] ? selected : 0} select={setSelected}/>
          : <p role="status">Chargement du schéma…</p>}
        <div className="tp-line-actions">
          {mode < 2 && <button type="button" className="sp-button sp-button--secondary" onClick={() => {
              if (mode === 1) adjust({ divisions: undefined, rise: undefined, plateOffset: undefined });
              else {
                const resetTug = (sheet.upper ? active?.profile : sheet.profile) ? { tugSide: undefined } : { tug: undefined };
                const resetTow = (sheet.upper ? active?.profile : sheet.side)
                  ? { portSide: undefined, starboardSide: undefined, singleSide: undefined }
                  : { port: undefined, starboard: undefined, single: undefined };
                adjust({ ...resetTug, ...resetTow });
              }
            }}>{mode === 0 && sheet.upper ? 'Rétablir les connexions de cette vue' : 'Rétablir les positions de la ligne'}</button>}
          {target?.kind === 'towed' && <strong className={sheet.scale ? '' : 'tp-caution'}>
            {sheet.scale ? 'Échelle des navires · 1:' + sheet.scale : 'Hors échelle · Vérifiez les longueurs et les dessins.'}
          </strong>}
        </div>
        {lane.parts && <aside className="tp-layout-controls">
          <TowingBridleCard key={lane.second ? 'second' : line} rows={lane.rows} angle={angle} manual={manual} onValidityChange={onValidityChange}
            onAngle={value => adjust({ angle: value })} onBridle={changeBridle}/>
        </aside>}
      </div>
  </fieldset>;
}
