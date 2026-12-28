import type { SupabaseClient } from '@supabase/supabase-js';
import { AlertTriangle, Check, ChevronLeft, ChevronRight, ClipboardCheck, Expand, ListFilter, Ship, Users, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { AppDialog } from '../../../components/AppDialog';
import { fetchManagerHomeDashboard, type ManagerHomeItem, type ManagerHomeViewer } from '../managerHomeData';
import { useHomeMaintenance, type MaintenanceNotice } from '../homeMaintenance';
import type { ProcessPerformance } from '../processPerformance';
import { fetchVesselProcesses } from '../processPerformanceQueries';
import { AlertBadges, alertCount } from './ActivityCategories';
import { CrewName } from './crew/CrewName';
import { fetchHomeVessels, type HomeVessel } from './crew/roster';
import { useCrewActions } from './crew/useCrewActions';
import { useVesselFuel } from './fuel/useVesselFuel';
import { useVesselTanks } from './fuel/useVesselTanks';
import { StockButton } from './FuelButton';
import { loadOpenIncidents, type Incident } from './incidents/incidentQueries';
import { useFleetPositions } from './map/useFleetPositions';
import FleetMap from './map/FleetMap';
import { useVesselDay } from './useVesselDay';
import { fetchVesselAuditAlerts, type VesselAuditAlert } from './vesselAuditAlerts';
import { BmsButtons } from './weather/Bms';
import { canViewVesselWeather } from './weather/useVesselWeather';
import { NationalVigilance, VigilanceProvider } from './weather/Vigilance';
import { VesselVigilance, VesselWeather, VesselWeatherProvider } from './weather/VesselWeather';
import { activities, allowed, fetchOpenPermits, illustration, layers, moduleAlertCounts, tankActivities,
  visibleActivities, visibleLayers, withTankAlerts, type Activity, type Layer, type OpenPermit } from './vesselActivity';
import './vessels.css';

const VesselWorkspace = lazy(() => import('./VesselWorkspace'));
interface Props extends ManagerHomeViewer {
  client: SupabaseClient;
  allowLiveMarad: boolean;
  preview?: boolean;
}
interface Snapshot {
  items: ManagerHomeItem[];
  pending?: boolean;
  fleet: HomeVessel[];
  permits: OpenPermit[];
  incidents: Incident[];
  processes: ProcessPerformance[];
  auditAlerts?: VesselAuditAlert[];
  missing: string[];
}

export interface Filters {
  available: Layer[];
  selected: Layer[];
  byVessel: Activity[][];
  onSelect: (layers: Layer[]) => void;
}

const filterGroups: { name: string; layers: Layer[] }[] = [
  { name: 'Ressources Humaines', layers: ['crew'] },
  { name: 'Sécurité', layers: ['permits', 'accident', 'near_miss', 'hazard', 'lsa', 'pharmacy', 'medicalLogbook', 'emergencyExercises', 'chemicals'] },
  { name: 'Maintenance', layers: ['machinery', 'marad', 'tanks', 'purchaseRequests', 'winch'] },
  { name: 'Documents', layers: ['certificates', 'procedures', 'internalAudits', 'ecmid', 'ovid'] },
];

export function ModuleFilters({ available, selected, byVessel, onSelect }: Filters) {
  const [open, setOpen] = useState(false);
  const showWorkingTime = selected.includes('crew');
  const counts = useMemo(() => open ? moduleAlertCounts(byVessel, showWorkingTime) : undefined,
    [open, byVessel, showWorkingTime]);
  const choicesId = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  function closeOnEscape(event: KeyboardEvent) {
    if (!open || event.key !== 'Escape') return;
    event.stopPropagation();
    setOpen(false);
    toggle.current?.focus();
  }
  return <>
    <div className="hv-filter" onKeyDown={closeOnEscape}>
      <button ref={toggle} className="sp-button sp-button--secondary" type="button" aria-expanded={open}
        aria-controls={open ? choicesId : undefined} onClick={() => setOpen(!open)}>
        <ListFilter size={17} />Filtre{selected.length ? ' (' + selected.length + ')' : ''}
      </button>
      {selected.length > 0 && <button className="hv-text" type="button" onClick={() => {
        onSelect([]);
        toggle.current?.focus();
      }}><X size={14} />Effacer</button>}
    </div>
    {open && <div id={choicesId} role="group" aria-label="Filtres par catégorie" className="hv-choices" onKeyDown={closeOnEscape}>
      {filterGroups.map(group => {
        const permitted = group.layers.filter(layer => available.includes(layer));
        if (!permitted.length) return null;
        return <div key={group.name} role="group" aria-label={group.name}>
          <strong>{group.name}</strong>
          {permitted.map(layer => {
            const total = counts?.get(layer);
            const description = total && [
              total.danger && alertCount(total.danger, 'danger'), total.warning && alertCount(total.warning, 'warning'),
            ].filter(Boolean).join(' · ');
            return <button key={layer} aria-pressed={selected.includes(layer)} type="button" aria-description={description}
              onClick={() => onSelect(selected.includes(layer) ? selected.filter(value => value !== layer) : [...selected, layer])}>
              <Check size={16} strokeWidth={3} aria-hidden="true" />
              <span className="hv-choice-label">{layer === 'certificates' ? 'Certificats / Prescription' : layers[layer]}</span>
              {total && <AlertBadges {...total} />}
            </button>;
          })}
        </div>;
      })}
    </div>}
  </>;
}

export function VesselCard({ client, roles, personId, moduleKeys, allowLiveMarad, preview }: Props) {
  // The parent keys this component on account, roles and grants, including a change to an empty list.
  const [viewer] = useState(() => ({ roles, personId, moduleKeys }));
  const crewActions = useCrewActions(viewer);
  const day = useVesselDay();
  const exerciseYear = day.slice(0, 4);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [maintenance, setMaintenance] = useState<MaintenanceNotice[]>([]);
  const [retry, setRetry] = useState(0);
  const [selection, select] = useState<Layer[]>([]);
  const [opened, open] = useState<{ id: number; exercise?: string; fuel?: boolean; bms?: string }>();
  const vesselId = opened?.id;
  const grid = useRef<HTMLDivElement>(null);
  const [scrollable, setScrollable] = useState(false);
  useEffect(() => {
    let active = true;
    const run = async () => {
      const fleet = await fetchHomeVessels(client, viewer);
      if (!active) return;
      const ids = fleet.map(vessel => vessel.id);
      setSnapshot(previous => previous && ids.length ? { ...previous, fleet, pending: true }
        : { fleet, items: [], permits: [], incidents: [], processes: [], missing: [], pending: !!ids.length });
      if (!ids.length) return;
      const qhse = allowed(viewer, 'workPermits');
      // Prioritize the roster and let each independent source populate the
      // mounted vessels without waiting for the slowest register.
      const missing: string[] = [];
      function publish(part: Partial<Snapshot>) {
        if (active) setSnapshot(previous => previous && { ...previous, ...part });
      }
      await Promise.all([
        qhse && fetchOpenPermits(client, ids).then(permits => publish({ permits }), () => missing.push('permis')),
        qhse && loadOpenIncidents(client, ids).then(incidents => publish({ incidents }), () => missing.push('évènements')),
        fetchVesselAuditAlerts(client, viewer, fleet, day, preview).then(result => {
          missing.push(...result.missing);
          publish({ auditAlerts: result.auditAlerts });
        }, () => missing.push('audits et prescriptions')),
        fetchManagerHomeDashboard(client, new Date(), viewer, { forceRefresh: retry > 0 }).then(dashboard => {
          if (dashboard.unavailableSources.length) missing.push('échéances');
          publish({ items: dashboard.items });
        }, () => missing.push('échéances')),
        fetchVesselProcesses(client, viewer.roles, day, viewer.personId, viewer.moduleKeys).then(processes => {
          missing.push(...processes.filter(process => process.unavailableSources.length).map(process => process.shortLabel));
          publish({ processes });
        }, () => missing.push('registres')),
      ]);
      publish({ missing, pending: false });
    };
    void run().catch(() => {
      if (active) setSnapshot({ fleet: [], items: [], permits: [], incidents: [], processes: [], missing: ['navires et équipages'] });
    });
    return () => { active = false; };
  }, [client, viewer, retry, day, preview]);

  const fleet = snapshot?.fleet;
  const positions = useFleetPositions(client, fleet, viewer, !!preview, day);
  const fuel = useVesselFuel(client, viewer, day, fleet);
  const tankFleet = useVesselTanks(client, viewer, day, fleet);
  const vesselIds = fleet?.map(vessel => vessel.id) ?? [];
  const marad = useHomeMaintenance(allowLiveMarad && allowed(viewer, 'marad') ? client : undefined, vesselIds, vesselIds, setMaintenance);
  useEffect(() => {
    const node = grid.current;
    if (!node || !window.ResizeObserver) return;
    const observer = new ResizeObserver(() => setScrollable(node.scrollWidth > node.clientWidth + 1));
    observer.observe(node);
    return () => observer.disconnect();
  }, [fleet]);
  useEffect(() => {
    if (!vesselId) return;
    const initial = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = initial; };
  }, [vesselId]);

  function updateIncident(incident: Incident) {
    setSnapshot(previous => previous && ({ ...previous,
      incidents: [incident, ...previous.incidents.filter(item => item.id !== incident.id)] }));
  }
  const filters = { available: visibleLayers(viewer), selected: selection, onSelect: select };
  const pending = !!snapshot?.pending;
  const incomplete = !!snapshot?.missing.length;
  const overview = useMemo(() => snapshot?.fleet.map(vessel => ({
    vessel, all: activities(vessel, viewer, { ...snapshot, maintenance }, exerciseYear),
  })) ?? [], [snapshot, maintenance, viewer, exerciseYear]);
  const views = overview.map(({ vessel, all }) => {
    const stock = tankFleet.forVessel(vessel, fuel.forVessel(vessel));
    const combined = withTankAlerts(all, tankActivities(vessel, stock?.tanks), selection.includes('tanks'));
    return { vessel, stock, combined, visible: visibleActivities(combined, selection) };
  });
  const title = roles.some(role => ['admin', 'armement', 'direction'].includes(role)) ? 'Flotte en 3D' : 'À bord';
  const columns = views.length <= 4 ? views.length : Math.ceil(views.length / 2);
  return <VigilanceProvider enabled={!!fleet?.some(vessel => canViewVesselWeather(vessel, viewer))}>
  <section className="hv-card" aria-label={title}>
    <header>
      <h2><Ship size={20} />{title}</h2>
      {scrollable && <div className="hv-scroll">{[-1, 1].map(side => <button type="button" key={side}
        aria-label={side < 0 ? 'Navires précédents' : 'Navires suivants'}
        onClick={() => grid.current?.scrollBy({ left: side * Math.max(160, grid.current.clientWidth - 60) })}>
        {side < 0 ? <ChevronLeft size={17} /> : <ChevronRight size={17} />}</button>)}</div>}
      <NationalVigilance />
      <ModuleFilters {...filters} byVessel={views.map(view => view.combined)} />
    </header>
    {!snapshot ? <p role="status">Lecture des navires…</p> : !views.length && !snapshot.missing.length ?
      <p>Aucune affectation active aujourd’hui.</p> : null}
    {!!views.length && <div className="hv-fleet" ref={grid} style={{ gridTemplateColumns: 'repeat(' + columns + ', minmax(156px, 1fr))' }}>
      {views.map(({ vessel, visible, combined, stock }) => {
        const image = illustration(vessel.name);
        const showRoster = vessel.crew.length > 0;
        const alarms = visible.filter(item => item.tone !== 'info' && item.layer !== 'emergencyExercises');
        const permits = selection.includes('permits') ? visible.filter(item => item.layer === 'permits').length : 0;
        const weatherId = 'hv-weather-' + vessel.id;
        return <VesselWeatherProvider key={vessel.id} client={client} viewer={viewer} vessel={vessel} location={positions.locate(vessel)} preview={!!preview}>
          <div className="hv-tile">
            <button type="button" className="hv-vessel" onClick={() => open({ id: vessel.id })}
              aria-describedby={weatherId}
              aria-label={'Ouvrir ' + vessel.name + ' en plein écran, ' + alarms.length + ' alertes' + (permits ? ', ' + permits + ' permis' : '')}>
              <span className="hv-visual">
                <VesselWeather tileId={weatherId} />
                {image ? <img src={image} alt="" /> : <Ship size={48} />}
                <Expand className="hv-expand" size={16} aria-hidden="true" />
                <span className="hv-badges">
                  {!!alarms.length && <span className={'hv-count is-' + alarms[0].tone}><AlertTriangle size={13} />{alarms.length}</span>}
                  {permits > 0 && <span className="hv-count is-info"><ClipboardCheck size={13} />{permits}</span>}
                </span>
              </span>
              <strong>{vessel.name}</strong>
            </button>
            {stock && <StockButton fuel={stock} vessel={vessel} onClick={() => open({ id: vessel.id, fuel: true })} />}
            <VesselVigilance name={vessel.name} />
            <BmsButtons name={vessel.name} onOpen={bms => open({ id: vessel.id, bms })} />
            {!showRoster && <small className="hv-empty-crew"><Users size={13} />0 à bord</small>}
            {showRoster && <div className="hv-roster" role="group" aria-label={'Équipage de ' + vessel.name}>
              {vessel.crew.map(member => {
                const exercises = visible.filter(item => item.layer === 'emergencyExercises' && item.personId === member.personId);
                return <div key={member.personId} className="hv-duty">
                  <CrewName member={member} viewer={viewer} crewActions={crewActions} />
                  {exercises.length > 0 && <button type="button" className={'hv-count is-' + exercises[0].tone}
                    aria-label={exercises.length + (exercises.length === 1 ? ' alerte' : ' alertes') + ' d’exercices'}
                    title={'Exercices de ' + member.name} onClick={() => open({ id: vessel.id, exercise: exercises[0].id })}>
                    <AlertTriangle size={12} />{exercises.length}
                  </button>}
                </div>;
              })}
            </div>}
          </div>
          {vesselId === vessel.id && createPortal(<AppDialog size="fullscreen" title={vessel.name} icon={<Ship size={21} />} onClose={() => open(undefined)}>
            <Suspense fallback={<p role="status">Ouverture du navire…</p>}>
              <VesselWorkspace client={client} viewer={viewer} vessel={vessel} items={snapshot!.items} activity={visible}
                filters={{ ...filters, byVessel: [combined] }} crewActions={crewActions} onChange={updateIncident}
                permits={snapshot!.permits.filter(item => item.vessel_id === vesselId)}
                fuel={stock} initialFuel={opened?.fuel} initialExercise={opened?.exercise} initialBms={opened?.bms}
                incomplete={incomplete || pending} />
            </Suspense>
          </AppDialog>, document.body)}
        </VesselWeatherProvider>;
      })}
    </div>}
    {(incomplete || pending) && <div className="hv-notice" role="status">
      {pending ? 'Lecture des alertes…' : 'Lecture incomplète · ' + snapshot?.missing.join(', ')}
      {!!snapshot?.missing.length && <button type="button" className="hv-text" onClick={() => setRetry(n => n + 1)}>Réessayer</button>}
    </div>}
    {tankFleet.failed && <div className="hv-notice" role="status">Alertes de soutes indisponibles.
      <button className="hv-text" type="button" onClick={tankFleet.refresh}>Réessayer</button>
    </div>}
    {marad.needsResume && <div className="hv-notice" role="status">
      {marad.process.summary}
      <button className="hv-text" type="button" disabled={marad.disabled} onClick={() => void marad.load()}>{marad.label}</button>
    </div>}
    {crewActions.overlay}
  </section>
  {positions.fleet.length > 0 && <FleetMap key={day} positions={positions} client={client} day={day}
    viewer={viewer} crewActions={crewActions} preview={!!preview} />}
  </VigilanceProvider>;
}
