import { AlertTriangle, CloudLightning, ExternalLink } from 'lucide-react';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AppDialog } from '../../../../components/AppDialog';
import type { SeaPosition } from '../../../seaOperations/seaOperationNavigation';
import { validVigilanceMap, vigilanceColors, vigilancePeriods, VIGILANCE_MAX_AGE, VIGILANCE_URL, type VigilanceMap, type VigilancePeriod } from './vigilanceModel';
import './vigilance.css';

type Geography = typeof import('./vigilanceZones');
type Coverage = { map: VigilanceMap; geography: Geography };
type Bulletin = Coverage & { now: number; periods: VigilancePeriod[] };
type State = { status: 'loading' | 'failed' } | { status: 'ready'; bulletin: Bulletin };
const Context = createContext<State | null>(null);
const paris = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' });
const clock = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', timeStyle: 'short' });
const day = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris' });
const display = (iso: string) => paris.format(new Date(iso));
const refreshMs = 5 * 60_000;

async function loadCoverage(signal: AbortSignal): Promise<Coverage> {
  const [response, geography] = await Promise.all([
    fetch('/api/vigilance', { signal, credentials: 'omit', cache: 'no-cache' }),
    import('./vigilanceZones'),
  ]);
  if (!response.ok) throw new Error('Vigilance indisponible');
  const map: VigilanceMap = await response.json();
  if (!validVigilanceMap(map, Date.now())) throw new Error('Carte de vigilance invalide');
  return { map, geography };
}

// One national map per fleet, including when a ship is opened in a portal.
// Change the display at the exact start/end of a warning without polling each ship.
export function VigilanceProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const [state, setState] = useState<State>({ status: 'loading' });
  useEffect(() => {
    if (!enabled) return;
    let coverage: Coverage | undefined;
    let refreshAt = 0;
    let timer: number;
    let pending = false;
    const controller = new AbortController();
    async function update() {
      if (controller.signal.aborted || pending) return;
      window.clearTimeout(timer);
      if (document.hidden) return;
      if (Date.now() >= refreshAt) {
        pending = true;
        try {
          coverage = await loadCoverage(AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)]));
        } catch { coverage = undefined; }
        pending = false;
        if (controller.signal.aborted) return;
        refreshAt = Date.now() + (coverage ? refreshMs : 60_000);
      }
      const now = Date.now();
      let next = refreshAt;
      if (coverage && validVigilanceMap(coverage.map, now)) {
        next = Math.min(next, Date.parse(coverage.map.issuedAt) + VIGILANCE_MAX_AGE);
        const periods = vigilancePeriods(coverage.map, now);
        for (const period of periods) {
          const start = Date.parse(period.start);
          next = Math.min(next, start > now ? start : Date.parse(period.end));
        }
        setState({ status: 'ready', bulletin: { ...coverage, periods, now } });
      } else setState({ status: 'failed' });
      timer = window.setTimeout(update, Math.max(1, next - now));
    }
    void update();
    document.addEventListener('visibilitychange', update);
    window.addEventListener('pageshow', update);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('pageshow', update);
    };
  }, [enabled]);
  return <Context.Provider value={enabled ? state : null}>{children}</Context.Provider>;
}

function area(period: VigilancePeriod, geography: Geography) {
  const name = geography.departmentName(period.zone.slice(0, 2)) ?? period.zone;
  return period.zone.length === 4 ? 'Littoral · ' + name : name;
}

function WarningList({ bulletin, periods }: { bulletin: Bulletin; periods: VigilancePeriod[] }) {
  return <div className="hv-vigilance-list">
    <small>Carte Météo-France du {display(bulletin.map.issuedAt)} · Heure de Paris</small>
    {periods.length === 0 && <span>Aucune vigilance annoncée dans cette zone.</span>}
    {periods.map(item => {
      const current = Date.parse(item.start) <= bulletin.now;
      return <div className="hv-vigilance-line" key={[item.zone, item.phenomenon, item.color, item.start].join(':')}>
        <strong className="hv-vigilance-tone" data-color={item.color}>
          {vigilanceColors[item.color]} · {item.phenomenon}
        </strong>
        <span>{area(item, bulletin.geography)}</span>
        <small>{current ? 'En cours' : 'À venir'} · {display(item.start)} au {display(item.end)}</small>
      </div>;
    })}
  </div>;
}

function Source() {
  return <a className="hv-vigilance-source" href={VIGILANCE_URL} target="_blank" rel="noreferrer">
    Carte officielle et consignes <ExternalLink size={14} aria-hidden="true" />
  </a>;
}

function BulletinDialog({ state, periods, scope, close }: {
  state: State; periods?: VigilancePeriod[]; scope: string; close: () => void;
}) {
  return createPortal(<AppDialog title="Vigilance Météo-France" size="sm" description={scope} onClose={close}
    icon={<CloudLightning size={20} />} footer={<Source />}>
    {state.status === 'ready' ? <WarningList bulletin={state.bulletin} periods={periods ?? state.bulletin.periods} />
      : <p role="status">{state.status === 'loading' ? 'Lecture de la carte…' : 'Carte indisponible. Consultez le site de Météo-France.'}</p>}
  </AppDialog>, document.body);
}

export function NationalVigilance() {
  const state = useContext(Context);
  const [open, setOpen] = useState(false);
  if (!state) return null;
  return <>
    <button className="sp-button sp-button--secondary hv-vigilance-national" type="button" aria-haspopup="dialog"
      onClick={() => setOpen(true)}>
      <CloudLightning size={17} aria-hidden="true" />Vigilance Météo-France{state.status === 'failed' && ' indisponible'}
    </button>
    {open && <BulletinDialog scope="France métropolitaine · Départements et littoraux" state={state} close={() => setOpen(false)} />}
  </>;
}

export function useLocalVigilance(position?: SeaPosition) {
  const state = useContext(Context);
  const geography = state?.status === 'ready' ? state.bulletin.geography : undefined;
  const zone = useMemo(() => position && geography?.vigilanceZones(position), [geography, position]);
  if (!state || !position) return;
  if (state.status !== 'ready') return { message: state.status === 'loading' ? 'Lecture de la vigilance…' : 'Vigilance Météo-France indisponible' };
  if (!zone) return { message: 'Point hors des zones de vigilance métropolitaines' };
  const periods = state.bulletin.periods.filter(item => item.zone === zone.department
    || zone.coastal && item.zone === zone.department + '10');
  return { state, zone, periods, first: periods[0] };
}

type Local = ReturnType<typeof useLocalVigilance>;

export function LocalWarning({ local, name }: { local: Local; name?: string }) {
  const [open, setOpen] = useState(false);
  if (!local?.zone) return null;
  const { first, state, zone, periods } = local;
  const upcoming = first && Date.parse(first.start) > state.bulletin.now;
  const starts = upcoming && (day.format(new Date(first.start)) === day.format(state.bulletin.now)
    ? 'dès ' + clock.format(new Date(first.start)) : 'demain ' + clock.format(new Date(first.start)));
  const label = first && ['Vigilance Météo-France', name, area(first, state.bulletin.geography),
    vigilanceColors[first.color], first.phenomenon, starts || 'en cours', 'jusqu’au ' + display(first.end),
    periods.length > 1 && '+' + (periods.length - 1)].filter(Boolean).join(' · ');
  const badge = first && <span className="hv-vigilance-tone" data-color={first.color} title={label}>
    <AlertTriangle size={13} aria-hidden="true" />{first.phenomenon}{starts && ' · ' + starts}
    {periods.length > 1 && ' +' + (periods.length - 1)}
  </span>;
  if (!name) return badge;
  return <>
    {first && <button className="hv-vigilance-tile" type="button" aria-haspopup="dialog" aria-label={label}
      onClick={() => setOpen(true)}>{badge}</button>}
    {open && <BulletinDialog state={state} periods={periods} close={() => setOpen(false)}
      scope={name + ' · ' + zone.name + (zone.coastal ? ' et littoral' : '')} />}
  </>;
}

export function LocalWarningDetails({ local }: { local: Local }) {
  if (!local) return null;
  return <div className="hv-vigilance-detail">
    {local.zone ? <>
      <strong>Vigilance · {local.zone.name}{local.zone.coastal && ' et littoral'}</strong>
      <WarningList bulletin={local.state.bulletin} periods={local.periods} />
    </> : <span>{local.message}</span>}
    <Source />
  </div>;
}
