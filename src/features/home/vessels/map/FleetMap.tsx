import type { SupabaseClient } from '@supabase/supabase-js';
import { LocateFixed, Map as MapIcon, MapPin, RotateCcw, Users, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fleetCatalogName } from '../../../fleet/fleetDisplay';
import { vesselMmsi } from '../../../fleet/vesselMmsi';
import { fetchLatestVesselOperation, type LatestVesselOperation } from '../../../seaOperations/latestVesselOperation';
import { formatSeaPosition } from '../../../seaOperations/seaOperationCoordinates';
import { seaWaypointPosition, type SeaPosition } from '../../../seaOperations/seaOperationNavigation';
import { PositionConflict, type VesselFix } from '../../../seaOperations/seaOperationVesselPositions';
import { CrewName, type CrewMenuProps } from '../crew/CrewName';
import type { HomeVessel } from '../crew/roster';
import { DOCKED_LABEL, fetchFleetSchedule, type FleetDay } from './fleetProjects';
import { marineTrafficUrl, shiptrailUrl, useFleetSignals } from './fleetSignals';
import OnboardGpsSetup from './OnboardGpsSetup';
import type { Frame } from './fleetMapModel';
import type { FleetPoint, FleetPositions } from './useFleetPositions';
import './fleetMap.css';

interface Props extends CrewMenuProps {
  positions: FleetPositions;
  client: SupabaseClient;
  day: string;
  preview: boolean;
}

function referenceLabel(point: FleetPoint) {
  if (point.source === 'dpr') return point.label + ' · DPR du ' + point.reportDate.split('-').reverse().join('/');
  return point.source === 'manual' ? point.label : 'P144 · ' + point.label;
}

function Watch({ ship, viewer, crewActions }: CrewMenuProps & { ship: HomeVessel }) {
  return <section className="hv-watch">
    <h3><Users size={16}/>Bordée · {ship.crew.length}</h3>
    {ship.crew.length ? <ul>{ship.crew.map(member => <li key={member.personId}>
      <CrewName member={member} viewer={viewer} crewActions={crewActions} /><small>{member.functionLabel}</small>
    </li>)}</ul> : <p>Aucun marin affecté aujourd’hui.</p>}
  </section>;
}

type Edit = {
  fix: VesselFix; latitude: string; longitude: string; reset?: boolean;
  lookup?: number; operation?: LatestVesselOperation | null | 'error'; touched?: boolean;
};

const coordinates = (point: SeaPosition) => ({ latitude: point.latitude.toFixed(6), longitude: point.longitude.toFixed(6) });

export default function FleetMap({ positions, client, day, preview, viewer, crewActions }: Props) {
  const { fleet, locate, errors, pending } = positions;
  const ids = fleet.map(vessel => vessel.id).join(',');
  const [schedule, setSchedule] = useState<Map<number, FleetDay[]> | null>();
  const [retry, setRetry] = useState(0);
  const [frame, setFrame] = useState<Frame>('fleet');
  const signals = useFleetSignals(fleet, locate);
  const [manualView, setManualView] = useState<{ id: number; at: string }>();
  const [selected, select] = useState<number>();
  const [edit, setEdit] = useState<Edit>();
  const nextLookup = useRef(0);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const container = useRef<HTMLElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [loadChart, setLoadChart] = useState(false);
  const [chart, setChart] = useState<typeof import('./FleetChart') | null>();
  const FleetChart = chart?.default;
  const FleetWeek = chart?.FleetWeek;
  const ship = fleet.find(v => v.id === selected);
  const location = ship && locate(ship);
  const point = location?.point;
  const signal = ship && signals.get(ship.id);
  const fix = location?.fix;
  const mmsi = vesselMmsi(fix?.ais_mmsi);
  const automatic = ship && fleetCatalogName(ship.name) === 'GOURY' ? 'P144' : 'la position DPR';
  const draft = edit && !edit.reset ? seaWaypointPosition(edit) : null;
  // The last GPS or radio report locates the ship independently of the weather and voyage references.
  // A just-saved manual fix may be inspected until the panel closes or a new signal arrives.
  const markers = useMemo(() => fleet.flatMap(v => {
    const reference = locate(v).point;
    const reading = signals.get(v.id);
    const manual = reference?.source === 'manual' && manualView?.id === v.id && manualView.at === reading?.at;
    const display = manual ? undefined : reading;
    const p = display ?? reference;
    return p ? [{ id: v.id, name: v.name, latitude: p.latitude, longitude: p.longitude, signal: display }] : [];
  }), [fleet, locate, signals, manualView]);
  const missing = fleet.filter(v => !markers.some(m => m.id === v.id));
  const showingSignal = !!markers.find(m => m.id === selected)?.signal;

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
    // Load the regional map and schedule concurrently. Publish the module as soon as it
    // is ready, without waiting for a second suspense boundary when opening a watch.
    void import('./FleetChart').then(module => { if (active) setChart(module); }, () => { if (active) setChart(null); });
    void fetchFleetSchedule(client, ids.split(',').map(Number), day).then(
      result => { if (active) setSchedule(result); }, () => { if (active) setSchedule(null); });
    return () => { active = false; };
  }, [client, day, ids, retry, loadChart]);

  const projectToday = (id: number) => schedule?.get(id)?.[0]?.projects[0];
  const project = (id: number) => {
    const current = projectToday(id);
    if (current) return current.code || current.name;
    return schedule === null ? 'Indisponible' : schedule ? DOCKED_LABEL : 'Projet…';
  };
  useEffect(() => {
    if (selected) closeButton.current?.focus();
  }, [selected]);

  function choose(id: number) {
    if (saving || edit) return;
    if (selected !== id) setManualView(undefined);
    select(id);
    setMessage('');
  }
  function dismiss(close = false) {
    if (saving) return;
    setEdit(undefined);
    setMessage('');
    if (edit && !close) return;
    setManualView(undefined);
    select(undefined);
    container.current?.querySelector<HTMLButtonElement>('[data-vessel="' + selected + '"]')?.focus();
  }
  function beginPlacement(current: VesselFix) {
    const lookup = ++nextLookup.current;
    setMessage('');
    setEdit({ fix: current, latitude: '', longitude: '', lookup });
    void fetchLatestVesselOperation(client, current.vessel_id).catch(() => 'error' as const).then(operation => {
      // Never replace a hand-placed point, or a more recent edit, when an RPC is slow.
      setEdit(previous => previous?.lookup === lookup ? {
        ...previous, operation,
        ...(operation && operation !== 'error' && !previous.touched ? coordinates(operation) : {}),
      } : previous);
    });
  }
  function place(p: SeaPosition) {
    if (!edit || saving) return;
    setEdit({ ...edit, touched: true, ...coordinates(p) });
    setMessage('');
  }
  async function submit() {
    if (!edit || saving || (!edit.reset && !draft)) return;
    setSaving(true);
    setMessage('');
    try {
      await positions.save(edit.fix, draft);
      setManualView(draft && signal ? { id: edit.fix.vessel_id, at: signal.at } : undefined);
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
      {FleetChart ? <FleetChart markers={markers} selected={selected} project={project} frame={frame} onFrame={setFrame}
        draft={draft} onSelect={choose} onPlace={edit && !edit.reset ? place : undefined} /> :
        <div className="hv-chart" role="status">{chart === null ? 'Carte indisponible.' : 'Ouverture de la carte…'}</div>}
      {ship && <aside className="hv-map-panel" aria-label={'Bordée de ' + ship.name}>
        <div className="hv-map-title">
          <div><strong>{ship.name}</strong><small>{project(ship.id)}</small></div>
          <button type="button" ref={closeButton} aria-label="Fermer la bordée" disabled={saving}
            onClick={() => dismiss(true)}><X size={17} /></button>
        </div>
        {!edit && <>
          <Watch ship={ship} viewer={viewer} crewActions={crewActions} />
          {schedule === null || chart === null ? <p>Planning indisponible.</p> :
            !schedule || !FleetWeek ? <p role="status">Lecture du planning…</p> :
              <FleetWeek key={ship.id} client={client} vesselId={ship.id} preview={preview} days={schedule.get(ship.id) ?? []}
                point={point} />}
        </>}
        {!edit && <div className="hv-map-point">
          {signal || mmsi ? <div className="hv-signal" data-recent={!!signal?.fresh}>
            {signal ? <>
              <strong>{signal.fresh ? 'Signal ' : 'Ancien signal '}{signal.kind === 'GPS' ? 'GPS du bord' : 'AIS'} · {signal.label} (Paris)</strong>
              <small>{formatSeaPosition(signal)}{signal.kind === 'AIS' &&
                <> · {signal.url ? <a href={signal.url} target="_blank" rel="noreferrer">{signal.provider}</a> : signal.provider}</>}</small>
              {signal.kind === 'GPS' && signal.aisLabel && <small>Dernier AIS · {signal.aisLabel} (Paris)</small>}
              {!showingSignal && <small>La carte affiche temporairement le relevé manuel.</small>}
            </> : <small>Aucun signal AIS enregistré.</small>}
            {mmsi && <small>MMSI {mmsi}
              {signal?.provider !== 'Shiptrail' && <> · <a href={shiptrailUrl(mmsi)} target="_blank" rel="noreferrer">Shiptrail</a></>}
              {signal?.provider !== 'MarineTraffic' &&
                <> · <a href={marineTrafficUrl(mmsi)} target="_blank" rel="noreferrer">Voir sur MarineTraffic</a></>}</small>}
          </div> : <small>{fix ? 'MMSI à vérifier dans Navires.' : 'Lecture AIS indisponible.'}</small>}
          {point ? <><span>{showingSignal && 'Météo · '}{referenceLabel(point)}</span><small>{formatSeaPosition(point)}</small></>
            : signal ? <small>Aucune position de référence pour la météo.</small>
            : <span>Aucune position connue.</span>}
          {signal && point?.source === 'manual' && <button type="button" className="hv-text"
            onClick={() => { setManualView(showingSignal ? { id: ship.id, at: signal.at } : undefined); setFrame('fleet'); }}>
            {showingSignal ? 'Voir le relevé manuel sur la carte' : 'Revenir au dernier signal ' + signal.kind}
          </button>}
          {fix?.can_edit && <button type="button" className="sp-button sp-button--secondary"
            onClick={() => beginPlacement(fix)}>
            <MapPin size={16} />{point || signal ? 'Repositionner' : 'Placer sur la carte'}
          </button>}
          {fix?.can_edit && point?.source === 'manual' && <button type="button" className="hv-text"
            onClick={() => { setMessage(''); setEdit({ fix, latitude: '', longitude: '', reset: true }); }}>
            <RotateCcw size={14} />Revenir à {automatic}{signal && ' pour la météo'}
          </button>}
          {!preview && viewer.roles.includes('admin') && fix?.can_edit && typeof fix.gps_paired === 'boolean' &&
            <OnboardGpsSetup key={ship.id} client={client} vesselId={ship.id} vesselName={ship.name}
              paired={fix.gps_paired} onRefresh={positions.refresh} />}
        </div>}
        {edit && <form className="hv-map-edit" onSubmit={event => { event.preventDefault(); void submit(); }}>
          {edit.reset ? <p>Réactiver le positionnement automatique de {ship.name} et revenir à {automatic} pour la météo ?</p> : <>
            <div className="hv-last-operation" role="status">
              <strong>Dernière opération en mer</strong>
              {edit.operation === undefined ? <small>Recherche du dernier GO signé…</small>
                : edit.operation === 'error' ? <small>Lecture de l’opération indisponible.</small>
                : !edit.operation ? <small>Aucun point de passage disponible.</small>
                : <><small>{edit.operation.label} · {edit.operation.date.split('-').reverse().join('/')} à {edit.operation.eta.slice(11)} (Paris)</small>
                  {edit.touched ? <button className="hv-text" type="button" disabled={saving} onClick={() => {
                    if (edit.operation && edit.operation !== 'error') setEdit({ ...edit, touched: false, ...coordinates(edit.operation) });
                  }}>Reprendre le point prévu</button> : <small>Vérifiez la position avant de la confirmer.</small>}</>}
            </div>
            <p>Choisissez un point sur la carte ou saisissez les coordonnées.</p>
            {(['latitude', 'longitude'] as const).map(axis => <label key={axis}>{axis === 'latitude' ? 'Latitude' : 'Longitude'}
              <input value={edit[axis]} placeholder={axis === 'latitude' ? '49,42 ou 49° 25,2′ N' : '0,12 ou 000° 07,2′ E'}
                onChange={event => { setEdit({ ...edit, touched: true, [axis]: event.target.value }); setMessage(''); }} disabled={saving} />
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
        {v.name}{projectToday(v.id) && ' · ' + project(v.id)}
      </button>)}
    </div>}
    {(errors.length > 0 || schedule === null || chart === null) && <div className="hv-notice" role="status">
      Lecture incomplète · {[...errors, ...(schedule === null ? ['projets'] : []), ...(chart === null ? ['carte'] : [])].join(', ')}
      <button type="button" className="hv-text" onClick={() => { positions.refresh(); setRetry(n => n + 1); }}>Réessayer</button>
    </div>}
  </section>;
}
