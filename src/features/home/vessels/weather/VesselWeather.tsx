import type { SupabaseClient } from '@supabase/supabase-js';
import { ArrowDown, ChevronUp, RefreshCw, Waves, Wind } from 'lucide-react';
import { memo, useRef } from 'react';
import { formatSeaPosition } from '../../../seaOperations/seaOperationCoordinates';
import { forecastSourceLinks } from '../../../seaOperations/seaOperationWeatherPresentation';
import type { ManagerHomeViewer } from '../../managerHomeData';
import type { HomeVessel } from '../crew/roster';
import { useVesselWeather, type VesselWeather as Reading } from './useVesselWeather';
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

// A static illustration of the marine forecast. No second WebGL context or animation loop.
const MarineBackdrop = memo(function MarineBackdrop({ hs, force, direction }: {
  hs?: number | null; force?: number; direction?: number | null;
}) {
  const swell = Math.min(1, (hs ?? 0) / 4);
  const breeze = (force ?? 0) / 12;
  const sea = hs == null ? [] : Array.from({ length: 19 }, (_, row) => {
    const depth = row / 18;
    const y = 302 + depth ** 1.65 * 318;
    const lift = (.4 + depth) * (.6 + 13 * swell);
    const scale = 12 + depth * 44;
    let path = 'M-10 ' + y.toFixed(1);
    for (let x = -10; x < 1040; x += scale * 2) {
      const amplitude = lift * (1 + .55 * Math.sin(row * 7 + x));
      path += ' q' + scale.toFixed(1) + ' ' + (-amplitude).toFixed(1) + ' ' + (scale * 2).toFixed(1) + ' 0';
    }
    return <path key={row} d={path} fill="none" stroke="var(--sp-surface)" strokeWidth={.9 + depth * 1.7}
      opacity={.45 + .22 * swell} strokeDasharray={row % 3 ? '32 9 10 5 54 21' : '6 3 21 9'} strokeDashoffset={row * 47} />;
  });
  return <div className="hv-marine" aria-hidden="true" data-sea={hs != null}>
    <svg viewBox="0 0 1000 600" preserveAspectRatio="none">
      {sea}
      {direction != null && !!force && <g stroke="var(--sp-surface)" fill="none" opacity={.52 + .26 * breeze} strokeLinecap="round">
        {Array.from({ length: 4 + force }, (_, index) => {
          const x = 70 + (index * 277) % 876, y = 70 + (index * 73) % 173;
          const length = Math.round(14 + breeze * 75 + (index % 4) * 5);
          return <path key={index} transform={'translate(' + x + ' ' + y + ') rotate(' + direction + ')'}
            d={'M0 ' + -length + ' Q-5 -12 0 0 l-4 -5 M0 0 l3 -5'} strokeWidth={1 + breeze * 1.4} />;
        })}
      </g>}
    </svg>
  </div>;
});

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
  const message = status === 'no-position' ? 'Aucun point de route GO disponible'
    : status === 'loading' ? 'Lecture de la météo…' : 'Météo indisponible';
  return <>
    {ready && <MarineBackdrop hs={shown} force={force} direction={direction} />}
    <div className="hv-weather">
      <details ref={info} onKeyDown={event => {
        if (event.key === 'Escape' && info.current?.open) {
          event.stopPropagation();
          info.current.open = false;
          info.current.querySelector('summary')?.focus();
        }
      }}>
        <summary title="Prévision marine et point de route">
          {ready ? <>
            <span><Waves size={16} />{hs == null && swell != null ? 'Hs houle' : 'Hs'} <b>{shown == null ? '—' : height.format(shown) + ' m'}</b></span>
            <span><Wind size={16} /><b>{speed == null ? 'Vent —' : knots.format(speed) + ' nd'}</b>{force != null && ' · ' + force + ' Bft'}</span>
            {direction != null && <span aria-label={'Vent venant de ' + origin}>
              <ArrowDown size={16} style={{ transform: 'rotate(' + direction + 'deg)' }} />{origin}
            </span>}
          </> : <span><Wind size={16} />{message}</span>}
          <ChevronUp size={14} />
          {ready && validAt && <small>Prévision {hour.format(new Date(validAt))}
            {position && ' · Point GO prévu le ' + display(position.at)}</small>}
        </summary>
        <div className="hv-weather-meta">
          <strong>Météo marine · heure de Paris</strong>
          {position && <>
            <span>Point prévu · GO/NO GO · {position.label} · {display(position.at)}</span>
            <span>{formatSeaPosition(position)}</span>
            <small>Position prévue sur la route validée. La position réelle peut différer.</small>
          </>}
          {forecast && <>
            {validAt && <span>Prévision du {display(validAt)}</span>}
            <span>Hs mer totale · {hs == null ? 'indisponible' : height.format(hs) + ' m'}</span>
            {swell != null && <span>Hs houle · {height.format(swell)} m</span>}
            <span>Vent à 10 m · {speed == null ? 'vitesse indisponible' : knots.format(speed) + ' nd · force ' + force}
              {origin ? ' · de ' + origin : speed === 0 ? '' : ' · direction indisponible'}</span>
            {forecast.model && <small>{forecast.model.name} · calcul du {display(forecast.model.referenceTime)}</small>}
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
