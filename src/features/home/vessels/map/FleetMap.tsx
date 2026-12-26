import type { SupabaseClient } from '@supabase/supabase-js';
import { LocateFixed, Map as MapIcon, MapPin, RotateCcw, Users, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { fleetCatalogName } from '../../../fleet/fleetDisplay';
import { formatSeaPosition } from '../../../seaOperations/seaOperationCoordinates';
import { seaWaypointPosition, type SeaPosition } from '../../../seaOperations/seaOperationNavigation';
import { PositionConflict, type VesselFix } from '../../../seaOperations/seaOperationVesselPositions';
import type { HomeVessel } from '../crew/roster';
import { fetchFleetProjects } from './fleetProjects';
import type { Frame } from './fleetMapModel';
import type { FleetPoint, FleetPositions } from './useFleetPositions';
import './fleetMap.css';

const FleetChart = lazy(() => import('./FleetChart'));

interface Props {
  positions: FleetPositions;
  client: SupabaseClient;
  day: string;
}

function referenceLabel(point: FleetPoint) {
  if (point.source === 'dpr') return point.label + ' · DPR du ' + point.reportDate.split('-').reverse().join('/');
  return point.source === 'manual' ? point.label : 'P144 · ' + point.label;
}

function Watch({ ship }: { ship: HomeVessel }) {
  return <section className="hv-watch">
    <h3><Users size={16}/>Bordée · {ship.crew.length}</h3>
    {ship.crew.length ? <ul>{ship.crew.map(member => <li key={member.personId}>
      <strong>{member.name}</strong><small>{member.functionLabel}</small>
    </li>)}</ul> : <p>Aucun marin affecté aujourd’hui.</p>}
  </section>;
}

type Edit = { fix: VesselFix; latitude: string; longitude: string; reset?: boolean };

export default function FleetMap({ positions, client, day }: Props) {
  const { fleet, locate, errors, pending } = positions;
  const ids = fleet.map(vessel => vessel.id).join(',');
  const [projects, setProjects] = useState<Map<number, string> | null>();
  const [retry, setRetry] = useState(0);
  const [frame, setFrame] = useState<Frame>('fleet');
  const [selected, select] = useState<number>();
  const [edit, setEdit] = useState<Edit>();
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const container = useRef<HTMLElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [loadChart, setLoadChart] = useState(false);
  const ship = fleet.find(v => v.id === selected);
  const location = ship && locate(ship);
  const point = location?.point;
  const fix = location?.fix;
  const automatic = ship && fleetCatalogName(ship.name) === 'GOURY' ? 'P144' : 'la position DPR';
  const draft = edit && !edit.reset ? seaWaypointPosition(edit) : null;
  const markers = useMemo(() => fleet.flatMap(v => {
    const p = locate(v).point;
    return p ? [{ id: v.id, name: v.name, latitude: p.latitude, longitude: p.longitude }] : [];
  }), [fleet, locate]);
  const missing = fleet.filter(v => !locate(v).point);

  useEffect(() => {
    if (!window.IntersectionObserver) return setLoadChart(true);
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setLoadChart(true); observer.disconnect(); }
    }, { rootMargin: '200px' });
    observer.observe(container.current!);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let active = true;
    if (!loadChart) return;
    void fetchFleetProjects(client, ids.split(',').map(Number), day).then(
      result => { if (active) setProjects(result); }, () => { if (active) setProjects(null); });
    return () => { active = false; };
  }, [client, day, ids, retry, loadChart]);

  const project = (id: number) => projects === null ? 'Indisponible' : projects?.get(id) ?? (projects ? 'Sans projet' : 'Projet…');
  useEffect(() => {
    if (selected) closeButton.current?.focus();
  }, [selected]);

  function choose(id: number) {
    if (saving || edit) return;
    select(id);
    setMessage('');
  }
  function dismiss(close = false) {
    if (saving) return;
    setEdit(undefined);
    setMessage('');
    if (edit && !close) return;
    select(undefined);
    container.current?.querySelector<HTMLButtonElement>('[data-vessel="' + selected + '"]')?.focus();
  }
  function place(p: SeaPosition) {
    if (!edit || saving) return;
    setEdit({ fix: edit.fix, latitude: p.latitude.toFixed(6), longitude: p.longitude.toFixed(6) });
    setMessage('');
  }
  async function submit() {
    if (!edit || saving || (!edit.reset && !draft)) return;
    setSaving(true);
    setMessage('');
    try {
      await positions.save(edit.fix, draft);
      setEdit(undefined);
      setFrame('fleet');
      setMessage(edit.reset ? 'Position automatique rétablie.' : 'Position enregistrée. Actualisation de la météo lancée.');
    } catch (error) {
      if (error instanceof PositionConflict) setEdit(undefined);
      setMessage(error instanceof Error ? error.message : 'Enregistrement impossible.');
    } finally { setSaving(false); }
  }

  return <section ref={container} className="hv-card hv-map" aria-label="Carte de la flotte" onKeyDown={event => {
    if (event.key === 'Escape' && ship) { event.preventDefault(); dismiss(); }
  }}>
    <header>
      <h2><MapIcon size={20} />Position de la flotte</h2>
      <small>{pending ? 'Lecture des positions…' : markers.length + ' / ' + fleet.length + ' localisés'}</small>
    </header>
    <div className="hv-map-layout">
      <Suspense fallback={<p role="status">Ouverture de la carte…</p>}>
        {loadChart ? <FleetChart markers={markers} selected={selected} project={project} frame={frame} onFrame={setFrame}
          draft={draft} onSelect={choose} onPlace={edit && !edit.reset ? place : undefined} /> : <div />}
      </Suspense>
      {ship && <aside className="hv-map-panel" aria-label={'Bordée de ' + ship.name}>
        <div className="hv-map-title">
          <div><strong>{ship.name}</strong><small>{project(ship.id)}</small></div>
          <button type="button" ref={closeButton} aria-label="Fermer la bordée" disabled={saving}
            onClick={() => dismiss(true)}><X size={17} /></button>
        </div>
        {!edit && <Watch ship={ship} />}
        {!edit && <div className="hv-map-point">
          {point ? <><span>{referenceLabel(point)}</span><small>{formatSeaPosition(point)}</small></>
            : <span>Aucune position connue.</span>}
          {fix?.can_edit && <button type="button" className="sp-button sp-button--secondary"
            onClick={() => { setMessage(''); setEdit({ fix, latitude: '', longitude: '' }); }}>
            <MapPin size={16} />{point ? 'Repositionner' : 'Placer sur la carte'}
          </button>}
          {fix?.can_edit && point?.source === 'manual' && <button type="button" className="hv-text"
            onClick={() => { setMessage(''); setEdit({ fix, latitude: '', longitude: '', reset: true }); }}>
            <RotateCcw size={14} />Revenir à {automatic}
          </button>}
        </div>}
        {edit && <form className="hv-map-edit" onSubmit={event => { event.preventDefault(); void submit(); }}>
          {edit.reset ? <p>Revenir à {automatic} pour la carte et la météo de {ship.name} ?</p> : <>
            <p>Choisissez un point sur la carte ou saisissez les coordonnées.</p>
            {(['latitude', 'longitude'] as const).map(axis => <label key={axis}>{axis === 'latitude' ? 'Latitude' : 'Longitude'}
              <input value={edit[axis]} placeholder={axis === 'latitude' ? '49,42 ou 49° 25,2′ N' : '0,12 ou 000° 07,2′ E'}
                onChange={event => { setEdit({ ...edit, [axis]: event.target.value }); setMessage(''); }} disabled={saving} />
            </label>)}
            {draft ? <button type="button" className="hv-text" onClick={() => setFrame({
              centerLatitude: draft.latitude, centerLongitude: draft.longitude, longitudeSpan: .25,
            })}><LocateFixed size={14} />Voir le point</button>
              : edit.latitude && edit.longitude && <small role="alert">Coordonnées invalides.</small>}
          </>}
          <div>
            <button type="button" className="sp-button sp-button--secondary" disabled={saving} onClick={() => dismiss()}>Annuler</button>
            <button type="submit" className="sp-button sp-button--primary" disabled={saving || (!draft && !edit.reset)}>
              {saving ? 'En cours…' : 'Enregistrer'}
            </button>
          </div>
        </form>}
        {message && <p role="status">{message}</p>}
      </aside>}
    </div>
    {!pending && missing.length > 0 && <div className="hv-map-missing">
      <span>Sans position</span>
      {missing.map(v => <button key={v.id} type="button" data-vessel={v.id}
        aria-pressed={selected === v.id} disabled={!!edit} onClick={() => choose(v.id)}>
        {v.name}{projects?.has(v.id) && ' · ' + project(v.id)}
      </button>)}
    </div>}
    {(errors.length > 0 || projects === null) && <div className="hv-notice" role="status">
      Lecture incomplète · {[...errors, ...(projects === null ? ['projets'] : [])].join(', ')}
      <button type="button" className="hv-text" onClick={() => { positions.refresh(); setRetry(n => n + 1); }}>Réessayer</button>
    </div>}
  </section>;
}
