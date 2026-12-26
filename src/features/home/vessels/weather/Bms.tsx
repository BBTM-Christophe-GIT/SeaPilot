import { ExternalLink, Wind } from 'lucide-react';
import { createContext, lazy, Suspense, useContext, useEffect, useRef, type ReactNode } from 'react';
import { useBms } from './useBms';
import type { VesselWeather } from './useVesselWeather';
import './bms.css';

const BmsMap = lazy(() => import('./BmsMap'));
type State = ReturnType<typeof useBms> & { loading: boolean; position: VesselWeather['position'] };
const Context = createContext<State | null>(null);
const paris = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' });
const display = (iso: string) => paris.format(new Date(iso));
const kind = (id: string) => id.startsWith('BMSCOTE') ? 'Côte' : 'Large';

export function BmsProvider({ position, loading = false, children }: {
  position: VesselWeather['position']; loading?: boolean; children: ReactNode;
}) {
  const state = useBms(position);
  return <Context.Provider value={position || loading ? { ...state, position, loading: loading && !position } : null}>{children}</Context.Provider>;
}

export function BmsButtons({ name, selected, onOpen }: { name: string; selected?: string; onOpen: (id: string) => void }) {
  const readings = useContext(Context)?.readings;
  const alerts = readings?.filter(item => item.report?.bulletin || item.report === null);
  if (!alerts?.length) return null;
  return <div className="hv-bms-buttons" role="group" aria-label={'Bulletins météo spéciaux de ' + name}>
    {alerts.map(({ zone, report }) => {
      const label = 'BMS ' + kind(zone.id);
      const short = alerts.some(other => other.zone !== zone && kind(other.zone.id) === kind(zone.id));
      const info = label + (report?.bulletin ? ' n° ' + report.bulletin.number : ' indisponible') + ' · ' + zone.name;
      return <button type="button" className="hv-bms" key={zone.id} title={info} aria-label={info + ' · ' + name}
        data-warning={!!report} aria-pressed={selected === zone.id} onClick={() => onOpen(zone.id)}>
        <Wind size={14} aria-hidden="true" />{label}{short && ' · ' + zone.name}{!report && ' indisponible'}
      </button>;
    })}
  </div>;
}

export function BmsCoverage() {
  const state = useContext(Context);
  if (!state || state.loading) return null;
  if (!state.zones.length) return <small>Position hors des zones BMS couvertes.</small>;
  return <small>BMS Météo-France · {state.zones.map(zone => zone.name).join(' · ')}<br />
    {!state.readings || state.readings.some(item => item.report === undefined) ? 'Vérification en cours…' : state.readings.some(item => !item.report)
      ? 'Vérification incomplète.' : !state.readings.some(item => item.report?.bulletin) && 'Aucun BMS annoncé.'}
  </small>;
}

export function BmsPanel({ id, vesselName }: { id: string; vesselName: string }) {
  const state = useContext(Context);
  const position = state?.position;
  const zone = state?.zones.find(item => item.id === id);
  const report = state?.readings?.find(item => item.zone.id === id)?.report;
  const bulletin = report?.bulletin;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [id]);
  return <article className="hv-bms-panel" aria-live="polite">
    <small>{bulletin ? <strong>BMS n° {bulletin.number}</strong> : 'Bulletin météo spécial'} · Météo-France</small>
    <h3 ref={heading} tabIndex={-1}>{kind(id)}{zone && ' · ' + zone.name}</h3>
    {bulletin && <span>{bulletin.startsAt ? 'Du ' + display(bulletin.startsAt) + ' au ' : 'Jusqu’au '}{display(bulletin.expiresAt)} · Paris</span>}
    {bulletin && position && zone && <>
      <Suspense fallback={<small>Chargement de la carte…</small>}>
        <BmsMap zoneId={id} latitude={position.latitude} longitude={position.longitude} vesselName={vesselName}
          label={position.source === 'dpr'
            ? position.label + ' · DPR du ' + position.reportDate.split('-').reverse().join('/')
            : position.source === 'manual' ? position.label : 'P144 · Centre du parc de Dieppe – Le Tréport'} />
      </Suspense>
      {zone.nearby && <small>Secteur maritime voisin du port. Le repère indique la position du port.</small>}
    </>}
    {state?.loading || (zone && report === undefined) ? <p>Vérification des bulletins…</p>
      : !state ? <p>Position météo indisponible.</p>
      : !zone ? <p>Ce secteur ne correspond plus à la position météo du navire.</p>
      : !report ? <p>Bulletin indisponible. Vérifiez les avis directement auprès de Météo-France.</p>
      : !bulletin ? <p>Aucun BMS annoncé pour ce secteur.</p>
      : <div className="hv-bms-text">{bulletin.text}</div>}
    {report && <small>Vérifié le {display(report.checkedAt)} · Paris</small>}
    {zone && <a className="hv-text" href={'https://meteofrance.com' + zone.path} target="_blank" rel="noreferrer">
      Consulter Météo-France <ExternalLink size={15} />
    </a>}
  </article>;
}
