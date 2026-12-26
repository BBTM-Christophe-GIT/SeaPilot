import type { SupabaseClient } from '@supabase/supabase-js';
import { ChevronUp, RefreshCw, Waves, Wind } from 'lucide-react';
import { useRef } from 'react';
import { formatSeaPosition } from '../../../seaOperations/seaOperationCoordinates';
import { forecastSourceLinks } from '../../../seaOperations/seaOperationWeatherPresentation';
import type { ManagerHomeViewer } from '../../managerHomeData';
import type { HomeVessel } from '../crew/roster';
import { useVesselWeather, type VesselWeather as Reading } from './useVesselWeather';
import { MarineBackdrop, skyCondition } from './MarineBackdrop';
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

export function MarineWeather({ status, position, forecast, refresh }: Reading) {
  const info = useRef<HTMLDetailsElement>(null);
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
  const place = position && ('at' in position ? 'Point GO prévu le ' + display(position.at) : position.label);
  const message = status === 'no-position' ? 'Aucun point de route GO disponible'
    : status === 'loading' ? 'Lecture de la météo…' : 'Météo indisponible';
  return <>
    {ready && <MarineBackdrop kind={sky?.kind} night={sky?.night} windy={windy} />}
    <div className="hv-weather">
      <details ref={info} onKeyDown={event => {
        if (event.key === 'Escape' && info.current?.open) {
          event.stopPropagation();
          info.current.open = false;
          info.current.querySelector('summary')?.focus();
        }
      }}>
        <summary title="Météo du jour et position de référence">
          {ready ? <>
            <span><Waves size={16} />{hs == null && swell != null ? 'Hs houle' : 'Hs'} <b>{shown == null ? '—' : height.format(shown) + ' m'}</b></span>
            <span><Wind size={16} /><b>{speed == null ? 'Vent —' : knots.format(speed) + ' nd'}</b>{force != null && ' · ' + force + ' Bft'}</span>
            {direction != null && <span aria-label={'Vent venant de ' + origin}>
              {origin}
            </span>}
          </> : <span><Wind size={16} />{message}</span>}
          <ChevronUp size={14} />
          {ready && validAt && <small>{sky?.label || 'Prévision'}{windy && ' · Venteux'} · {hour.format(new Date(validAt))}
            {place && ' · ' + place}</small>}
        </summary>
        <div className="hv-weather-meta">
          <strong>Météo marine · heure de Paris</strong>
          {position && <>
            {'at' in position ? <>
              <span>Point prévu · GO/NO GO · {position.label} · {display(position.at)}</span>
              <small>Position prévue sur la route validée. La position réelle peut différer.</small>
            </> : <>
              <span>Parc éolien de Dieppe – Le Tréport</span>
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

export function VesselWeather({ client, viewer, vessel, preview }: {
  client: SupabaseClient; viewer: ManagerHomeViewer; vessel: HomeVessel; preview: boolean;
}) {
  const reading = useVesselWeather(client, vessel, viewer, preview);
  return <MarineWeather {...reading} />;
}
