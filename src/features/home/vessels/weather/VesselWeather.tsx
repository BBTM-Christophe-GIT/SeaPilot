import type { SupabaseClient } from '@supabase/supabase-js';
import { ChevronUp, RefreshCw, Waves, Wind } from 'lucide-react';
import { createContext, useContext, useRef, type ReactNode } from 'react';
import { formatSeaPosition } from '../../../seaOperations/seaOperationCoordinates';
import { forecastSourceLinks } from '../../../seaOperations/seaOperationWeatherPresentation';
import type { ManagerHomeViewer } from '../../managerHomeData';
import type { HomeVessel } from '../crew/roster';
import { useVesselWeather, type VesselWeather as Reading } from './useVesselWeather';
import type { FleetLocation } from '../map/useFleetPositions';
import { MarineBackdrop, skyCondition } from './MarineBackdrop';
import { BmsCoverage, BmsProvider } from './Bms';
import { LocalWarning, LocalWarningDetails, useLocalVigilance } from './Vigilance';
import './vesselWeather.css';

const time = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' });
const display = (iso: string) => time.format(new Date(iso));
const hour = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', timeStyle: 'short' });
const knots = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const height = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const directions = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
// Lower bounds in whole knots, https://weather.metoffice.gov.uk/guides/coast-and-sea/beaufort-scale
function beaufort(speed: number) {
  return [1, 4, 7, 11, 17, 22, 28, 34, 41, 48, 56, 64].filter(min => Math.round(speed) >= min).length;
}

export function MarineWeather({ status, position, forecast, refresh, tileId }: Reading & { tileId?: string }) {
  const info = useRef<HTMLDetailsElement>(null);
  const local = useLocalVigilance(status === 'hidden' || tileId ? undefined : position);
  if (status === 'hidden') return null;
  const ready = status === 'ready' && !!forecast;
  const hs = forecast?.seaState?.heightMeters;
  const swell = forecast?.waves?.heightMeters;
  const speed = forecast?.wind?.speedKnots;
  const direction = speed === 0 ? null : forecast?.wind?.directionDegrees;
  const origin = direction == null ? '' : directions[Math.round(direction / 22.5) % 16] + ' ' + Math.round(direction) + '°';
  const force = speed == null ? undefined : beaufort(speed);
  const validAt = forecast?.model?.validTime ?? forecast?.wind?.time ?? forecast?.seaState?.time ?? forecast?.waves?.time ?? forecast?.etaUtc;
  const shown = hs ?? swell;
  const sky = skyCondition(forecast?.sky?.symbol);
  const windy = force != null && force >= 5;
  const place = position?.source === 'dpr'
    ? position.label + ' · DPR du ' + position.reportDate.split('-').reverse().join('/') : position?.label;
  const message = status === 'no-position' ? 'Aucun port d’arrivée DPR localisable'
    : status === 'loading' ? 'Lecture de la météo…' : 'Météo indisponible';
  const backdrop = ready && <MarineBackdrop kind={sky?.kind} night={sky?.night} windy={windy} />;
  const values = <>
    <span className="hv-tile-height"><Waves size={16} />{hs == null && swell != null ? 'Hs houle' : 'Hs'} <b>{shown == null ? '—' : height.format(shown) + ' m'}</b></span>
    <span><Wind size={16} /><b>{speed == null ? 'Vent —' : knots.format(speed) + ' nd'}</b>{force != null && ' · ' + force + ' Bft'}</span>
    {direction != null && <span aria-label={'Vent venant de ' + origin}>{origin}</span>}
  </>;
  const description = ready && validAt && <>{sky?.label || 'Prévision'}{windy && ' · Venteux'} · {hour.format(new Date(validAt))}
    {place && ' · ' + place}</>;
  if (tileId) return <>
    {backdrop}
    <span className="hv-tile-weather" id={tileId} data-state={status}
      title={ready ? [sky?.label, windy && 'Venteux', validAt && display(validAt), place].filter(Boolean).join(' · ') : message}>
      {ready ? <><span className="hv-weather-description">{description}</span>
        {sky && <span className="hv-tile-sky" aria-hidden="true">{sky.label}</span>}{values}</>
        : status === 'no-position' ? 'Sans port DPR' : message}
    </span>
  </>;
  return <>
    {backdrop}
    <div className="hv-weather">
      <details ref={info} onKeyDown={event => {
        if (event.key === 'Escape' && info.current?.open) {
          event.stopPropagation();
          info.current.open = false;
          info.current.querySelector('summary')?.focus();
        }
      }}>
        <summary title="Météo du jour et position de référence">
          {ready ? values : <span><Wind size={16} />{message}</span>}
          <ChevronUp size={14} />
          <LocalWarning local={local} />
          {description && <small>{description}</small>}
        </summary>
        <div className="hv-weather-meta">
          <LocalWarningDetails local={local} />
          <BmsCoverage />
          <strong>Météo marine · heure de Paris</strong>
          {position && <>
            {position.source === 'manual' ? <span>{position.label} · Opération en mer</span> : position.source === 'dpr' ? <>
              <span>{place}</span>
              <small>Dernier port d’arrivée renseigné dans un DPR validé. La position actuelle peut différer.</small>
            </> : <>
              <span>P144 · Parc éolien de Dieppe – Le Tréport</span>
              <small>{position.source === 'project' ? 'Centre de la zone de travaux du projet' : 'Centre de référence de la zone de travaux'}</small>
            </>}
            <span>{formatSeaPosition(position)}</span>
          </>}
          {forecast && <>
            {validAt && <span>Prévision du {display(validAt)}</span>}
            <span>Hs mer totale · {hs == null ? 'indisponible' : height.format(hs) + ' m'}</span>
            {swell != null && <span>Hs houle · {height.format(swell)} m</span>}
            <span>Vent à 10 m · {speed == null ? 'vitesse indisponible' : knots.format(speed) + ' nd · force ' + force}
              {origin ? ' · de ' + origin : speed === 0 ? '' : ' · direction indisponible'}</span>
            {forecast.model && <small>{forecast.model.name} · calcul du {display(forecast.model.referenceTime)}</small>}
            {sky && forecast.sky ? <small>Ciel à {hour.format(new Date(forecast.sky.time))} · Illustration SeaPilot d’après{' '}
              <a href="https://api.met.no/weatherapi/locationforecast/2.0/documentation" rel="noreferrer" target="_blank">MET Norway</a>
              {' · '}<a href="https://creativecommons.org/licenses/by/4.0/deed.fr" rel="noreferrer" target="_blank">CC BY 4.0</a>
            </small> : <small>État du ciel indisponible.</small>}
            {forecastSourceLinks(forecast).map(source => <a key={source.url} href={source.url} rel="noreferrer" target="_blank">{source.label}</a>)}
          </>}
          {!ready && <span>{message}</span>}
          {status !== 'loading' && <button type="button" className="hv-text" onClick={refresh}><RefreshCw size={14} />Actualiser</button>}
        </div>
      </details>
    </div>
  </>;
}

// The dialog is a React portal of its tile. Both surfaces share a single
// authorized forecast, timer and manual refresh for this vessel.
const WeatherContext = createContext<Reading | null>(null);

export function VesselWeatherProvider({ client, viewer, vessel, location, preview, children }: {
  client: SupabaseClient; viewer: ManagerHomeViewer; vessel: HomeVessel; location: FleetLocation; preview: boolean; children: ReactNode;
}) {
  const reading = useVesselWeather(client, vessel, viewer, preview, location);
  return <WeatherContext.Provider value={reading}>
    <BmsProvider position={reading.status === 'hidden' ? undefined : reading.position} loading={reading.status === 'loading'}>
      {children}
    </BmsProvider>
  </WeatherContext.Provider>;
}

export function VesselWeather({ tileId }: { tileId?: string }) {
  const reading = useContext(WeatherContext);
  return reading && <MarineWeather {...reading} tileId={tileId} />;
}

export function VesselVigilance({ name }: { name: string }) {
  const reading = useContext(WeatherContext);
  const local = useLocalVigilance(reading?.status === 'hidden' ? undefined : reading?.position);
  return <LocalWarning local={local} name={name} />;
}
