import type { SupabaseClient } from '@supabase/supabase-js';
import { AlertTriangle, ChevronLeft, ChevronRight, ClipboardCheck, Expand, ListFilter, Ship, Users, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AppDialog } from '../../../components/AppDialog';
import type { ManagerHomeItem, ManagerHomeViewer } from '../managerHomeData';
import type { MaintenanceNotice } from '../homeMaintenance';
import type { ProcessPerformance } from '../processPerformance';
import { fetchProcessPerformance } from '../processPerformanceQueries';
import { fetchHomeVessels, type HomeVessel } from './crew/roster';
import { loadOpenIncidents, type Incident } from './incidents/incidentQueries';
import { activities, allowed, fetchOpenPermits, illustration, layers, visibleLayers, type Layer, type OpenPermit } from './vesselActivity';
import './vessels.css';

const VesselWorkspace = lazy(() => import('./VesselWorkspace'));
interface Props extends ManagerHomeViewer {
  client: SupabaseClient;
  items: ManagerHomeItem[];
  loading: boolean;
  incomplete: boolean;
  maintenance: MaintenanceNotice[];
}
interface Snapshot {
  pending?: boolean;
  fleet: HomeVessel[];
  permits: OpenPermit[];
  incidents: Incident[];
  processes: ProcessPerformance[];
  missing: string[];
}

export interface Filters {
  available: Layer[];
  selected: Layer[];
  onSelect: (layers: Layer[]) => void;
}

export function ModuleFilters({ available, selected, onSelect }: Filters) {
  const [open, setOpen] = useState(false);
  return <div className="hv-filter">
    <button className="sp-button sp-button--secondary" type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
      <ListFilter size={17} />Modules{selected.length ? ' (' + selected.length + ')' : ''}
    </button>
    {selected.length > 0 && <button className="hv-text" onClick={() => onSelect([])} type="button"><X size={14} />Effacer</button>}
    {open && <div role="group" aria-label="Localiser les modules" className="hv-choices">
      {available.map(layer => <button key={layer} aria-pressed={selected.includes(layer)} type="button"
        onClick={() => onSelect(selected.includes(layer) ? selected.filter(value => value !== layer) : [...selected, layer])}>
        {layers[layer]}
      </button>)}
    </div>}
  </div>;
}

export function VesselCard({ client, roles, personId, moduleKeys, items, loading, incomplete, maintenance }: Props) {
  // The parent keys this component on account, roles and grants, including a change to an empty list.
  const [viewer] = useState(() => ({ roles, personId, moduleKeys }));
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [retry, setRetry] = useState(0);
  const [selection, select] = useState<Layer[]>([]);
  const [vesselId, open] = useState<number>();
  const grid = useRef<HTMLDivElement>(null);
  const [scrollable, setScrollable] = useState(false);
  useEffect(() => {
    let active = true;
    const run = async () => {
      const processes = fetchProcessPerformance(client, viewer.roles, undefined, viewer.personId, viewer.moduleKeys).catch(() => null);
      const fleet = await fetchHomeVessels(client, viewer);
      if (!active) return;
      setSnapshot({ fleet, permits: [], incidents: [], processes: [], missing: [], pending: true });
      const ids = fleet.map(vessel => vessel.id);
      const qhse = allowed(viewer, 'workPermits') && ids.length > 0;
      const [permits, incidents, radar] = await Promise.all([
        qhse ? fetchOpenPermits(client, ids).catch(() => null) : [],
        qhse ? loadOpenIncidents(client, ids).catch(() => null) : [], processes,
      ]);
      if (!active) return;
      const missing = [!permits && 'permis', !incidents && 'évènements', !radar && 'registres',
        ...(radar || []).filter(process => process.unavailableSources.length).map(process => process.shortLabel)];
      setSnapshot({ fleet, permits: permits || [], incidents: incidents || [], processes: radar || [], missing: missing.filter(Boolean) as string[] });
    };
    void run().catch(() => {
      if (active) setSnapshot({ fleet: [], permits: [], incidents: [], processes: [], missing: ['navires et équipages'] });
    });
    return () => { active = false; };
  }, [client, viewer, retry]);

  const fleet = snapshot?.fleet;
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
      incidents: previous.incidents.map(item => item.id === incident.id ? incident : item) }));
  }
  const filters = { available: visibleLayers(viewer), selected: selection, onSelect: select };
  const pending = loading || !!snapshot?.pending;
  const overview = useMemo(() => snapshot?.fleet.map(vessel => ({
    vessel, all: activities(vessel, viewer, { ...snapshot, items, maintenance }),
  })) ?? [], [snapshot, items, maintenance, viewer]);
  const views = overview.map(({ vessel, all }) => ({
    vessel, visible: selection.length ? all.filter(item => selection.includes(item.layer)) : all,
  }));
  const selected = views.find(view => view.vessel.id === vesselId);
  const title = roles.some(role => ['admin', 'armement', 'direction'].includes(role)) ? 'Flotte en 3D' : 'À bord';
  const columns = views.length <= 4 ? views.length : Math.ceil(views.length / 2);
  return <section className="hv-card" aria-label={title}>
    <header>
      <h2><Ship size={20} />{title}</h2>
      {scrollable && <div className="hv-scroll">{[-1, 1].map(side => <button type="button" key={side}
        aria-label={side < 0 ? 'Navires précédents' : 'Navires suivants'}
        onClick={() => grid.current?.scrollBy({ left: side * Math.max(160, grid.current.clientWidth - 60) })}>
        {side < 0 ? <ChevronLeft size={17} /> : <ChevronRight size={17} />}</button>)}</div>}
      <ModuleFilters {...filters} />
    </header>
    {!snapshot ? <p role="status">Lecture des navires…</p> : !views.length && !snapshot.missing.length ?
      <p>Aucune affectation active aujourd’hui.</p> : null}
    {!!views.length && <div className="hv-fleet" ref={grid} style={{ gridTemplateColumns: 'repeat(' + columns + ', minmax(156px, 1fr))' }}>
      {views.map(({ vessel, visible }) => {
        const image = illustration(vessel.name);
        const alarms = visible.filter(item => item.tone !== 'info');
        const permits = selection.includes('permits') ? visible.length - alarms.length : 0;
        return <button key={vessel.id} type="button" className="hv-vessel" onClick={() => open(vessel.id)}
          aria-label={'Ouvrir ' + vessel.name + ' en plein écran, ' + alarms.length + ' alertes' + (permits ? ', ' + permits + ' permis' : '')}>
          <span className="hv-visual">
            {image ? <img src={image} alt="" /> : <Ship size={48} />}
            <Expand className="hv-expand" size={16} aria-hidden="true" />
            <span className="hv-badges">
              {!!alarms.length && <span className={'hv-count is-' + alarms[0].tone}><AlertTriangle size={13} />{alarms.length}</span>}
              {permits > 0 && <span className="hv-count is-info"><ClipboardCheck size={13} />{permits}</span>}
            </span>
          </span>
          <strong>{vessel.name}</strong>
          <small><Users size={13} />{vessel.crew.length} à bord</small>
        </button>;
      })}
    </div>}
    {(!!snapshot?.missing.length || incomplete || pending) && <div className="hv-notice" role="status">
      {pending ? 'Lecture des alertes…' : [incomplete && 'Certaines échéances sont indisponibles.',
        snapshot?.missing.length && 'Lecture incomplète · ' + snapshot.missing.join(', ')].filter(Boolean).join(' ')}
      {!!snapshot?.missing.length && <button type="button" className="hv-text" onClick={() => setRetry(n => n + 1)}>Réessayer</button>}
    </div>}
    {selected && createPortal(<AppDialog size="fullscreen" title={selected.vessel.name} icon={<Ship size={21} />} onClose={() => open(undefined)}>
      <Suspense fallback={<p role="status">Ouverture du navire…</p>}>
        <VesselWorkspace client={client} viewer={viewer} vessel={selected.vessel} items={items} activity={selected.visible}
          filters={filters} onChange={updateIncident} permits={snapshot!.permits.filter(item => item.vessel_id === vesselId)}
          incomplete={incomplete || !!snapshot?.missing.length || pending} />
      </Suspense>
    </AppDialog>, document.body)}
  </section>;
}
