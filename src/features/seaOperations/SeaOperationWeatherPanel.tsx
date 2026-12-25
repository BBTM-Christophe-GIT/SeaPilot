import type { SupabaseClient } from '@supabase/supabase-js';
import { CloudSun, RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { SeaOperationWaypoint } from './seaOperationModel';
import { seaWaypointPosition } from './seaOperationNavigation';
import { collectSeaWeather } from './seaOperationWeatherBatches';
import { hasSeaOperationForecast, isSeaOperationTransitRequestContext, missingSeaForecast, seaOperationEtaUtc, type SeaOperationTransitRequestContext, type SeaOperationWaypointWeather } from './seaOperationWeatherModel';
import { preservedWaypointWeather, waypointWeatherSnapshot, type SeaOperationWeatherCaptureContext } from './seaOperationWaypointSnapshots';
import type { ObservationResult } from './seaOperationWeatherObservationsModel';
import { SeaOperationWeatherObservationCard } from './SeaOperationWeatherObservationCard';
import { weatherRequestKey, type WeatherRequestStatus } from './seaOperationWeatherStatus';
import { forecastModelDetails, forecastSourceLinks, forecastTotalSeaText, waypointWeatherAtValidation, weatherPeriod } from './seaOperationWeatherPresentation';
import { weatherUncertaintyLabel } from './seaOperationWeatherHistory';
import { formatSeaPosition } from './seaOperationCoordinates';
import './seaOperationNavigation.css';

interface Props {
  client: SupabaseClient; projectId: string; waypoints: readonly SeaOperationWaypoint[]; preview?: boolean; active?: boolean;
  transit?: SeaOperationTransitRequestContext;
  readOnly?: boolean; validatedAt?: string | null;
  compact?: boolean;
  observations?: readonly ObservationResult[];
  onStatusChange?: (statuses: Record<string, WeatherRequestStatus>, sourceClient: SupabaseClient) => void;
  onWeatherLoaded?: (weather: SeaOperationWaypointWeather, context: SeaOperationWeatherCaptureContext, sourceClient: SupabaseClient) => void;
}
type PointResult = { weather?: SeaOperationWaypointWeather; error?: string; loading?: boolean; retry?: boolean };
const number = (value: number | null, digits = 1) => value === null ? 'Indisponible' : new Intl.NumberFormat('fr-FR', { maximumFractionDigits: digits }).format(value);
const utc = (value: string) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(value));
const collectionHelp = 'La matrice du navire évalue le confort sur houle selon sa hauteur et sa période moyenne. La mer totale inclut aussi les vagues dues au vent. En Météo-France, une maille marine voisine peut être utilisée à la même échéance dans un rayon de 10 km. Les dates hors horizon ou sans donnée proche restent indisponibles. Les prévisions disponibles sont conservées à l’enregistrement du brouillon et à la validation du Capitaine.';

/** Forecasts are contextual assistance, never an automatic safety answer or a signed-form mutation. */
export function SeaOperationWeatherPanel({ client, projectId, transit, waypoints, preview = false, active = true, readOnly = false, compact = false, validatedAt, observations, onWeatherLoaded, onStatusChange }: Props) {
  const [refresh, setRefresh] = useState(0);
  const [state, setState] = useState<{ key: string; client: SupabaseClient; results: Record<string, PointResult>; loading: boolean } | null>(null);
  const currentClient = useRef(client);
  const currentWaypoints = useRef(waypoints);
  const capture = useRef(onWeatherLoaded);
  const statusChange = useRef(onStatusChange);
  const lastRefresh = useRef(0);
  const retryFrom = useRef<typeof state>(null);
  currentClient.current = client;
  currentWaypoints.current = waypoints;
  capture.current = onWeatherLoaded;
  statusChange.current = onStatusChange;
  const hasContext = Boolean(projectId || isSeaOperationTransitRequestContext(transit));
  const inputKey = JSON.stringify({ projectId, ...(transit ? { transit } : {}), preview, readOnly, points: waypoints.map(({ id, latitude, longitude, eta }) => ({ id, latitude, longitude, eta })) });
  const current = state?.key === inputKey && state.client === client ? state : null;
  const retryCount = Object.values(current?.results ?? {}).filter(result => result.retry).length;

  useEffect(() => {
    if (readOnly || !active || !hasContext) return;
    const input = JSON.parse(inputKey) as { projectId: string; transit?: SeaOperationTransitRequestContext; preview: boolean; points: Pick<SeaOperationWaypoint, 'id' | 'latitude' | 'longitude' | 'eta'>[] };
    const reference = { projectId: input.projectId, ...(input.transit ? { transit: input.transit } : {}) };
    const controller = new AbortController();
    let cancelled = false;
    const refreshing = lastRefresh.current !== refresh;
    lastRefresh.current = refresh;
    const previous = refreshing && retryFrom.current?.key === inputKey && retryFrom.current.client === client
      ? retryFrom.current.results : undefined;
    retryFrom.current = null;
    const results: Record<string, PointResult> = {};
    const pending = input.points.map((point, index) => {
      const position = seaWaypointPosition(point);
      const key = `${index}:${point.id}`;
      if (previous?.[key] && !previous[key].retry) { results[key] = previous[key]; return null; }
      if (!position) { results[key] = { error: 'Renseignez la latitude et la longitude.' }; return null; }
      try { seaOperationEtaUtc(point.eta); } catch (error) { results[key] = { error: (error as Error).message }; return null; }
      const stored = currentWaypoints.current[index];
      const weather = stored?.id === point.id ? waypointWeatherSnapshot(stored) : undefined;
      if (weather) { results[key] = { weather }; if (!refreshing && !missingSeaForecast(weather).length) return null; }
      results[key] = { ...results[key], loading: true };
      return { key, input: { ...reference, pointId: point.id, ...position, eta: point.eta }, context: { ...reference, pointId: point.id, latitude: point.latitude, longitude: point.longitude, eta: point.eta } };
    }).filter((entry) => entry !== null);
    const publish = (loading: boolean) => {
      if (!cancelled && currentClient.current === client) {
        setState({ key: inputKey, client, results: { ...results }, loading });
        statusChange.current?.(Object.fromEntries(input.points.map((point, index) => {
          const result = results[`${index}:${point.id}`];
          return [weatherRequestKey(reference, point), { loading: result?.loading === true, ...(result?.error ? { error: result.error } : {}) }];
        })), client);
      }
    };
    const timer = window.setTimeout(() => {
      publish(pending.length > 0);
      void collectSeaWeather(client, pending, {
        preview: input.preview, signal: controller.signal, timeoutMs: 120_000,
        onWeather(entry, weather) {
          if (cancelled || currentClient.current !== client) return;
          const point = currentWaypoints.current.find((point) => point.id === entry.context.pointId
            && point.latitude === entry.context.latitude && point.longitude === entry.context.longitude && point.eta === entry.context.eta);
          const retained = point && preservedWaypointWeather(point, weather);
          if (retained) {
            const previousOnly = retained !== weather && hasSeaOperationForecast(retained);
            results[entry.key] = { weather: retained, loading: false, retry: previousOnly || missingSeaForecast(weather).length > 0,
              ...(previousOnly ? { error: 'Aucune nouvelle prévision exploitable.' } : {}) };
            capture.current?.(retained, entry.context, client);
          } else results[entry.key] = { loading: false, retry: true, error: 'La prévision reçue ne correspond pas à ce waypoint. Actualisez la météo.' };
        },
        onError(entry, error) { results[entry.key] = { ...results[entry.key], loading: false, error, retry: true }; },
        onProgress: () => publish(true),
      }).catch(() => {
        if (!cancelled) for (const entry of pending) if (results[entry.key].loading)
          results[entry.key] = { loading: false, retry: true, error: 'Chargement météo interrompu. Réessayez.' };
      }).finally(() => publish(false));
    }, 700);
    return () => { cancelled = true; window.clearTimeout(timer); controller.abort(); };
  }, [active, client, inputKey, hasContext, readOnly, refresh]);

  return <section className="so-weather-panel" aria-label="Prévisions météo du Passage Plan">
    <div className="so-weather-heading"><h3><CloudSun size={17} aria-hidden="true" />Prévisions aux points de passage</h3>{!readOnly && <button type="button" className="sp-button sp-button--secondary" disabled={!hasContext || !waypoints.length || current?.loading} onClick={() => setRefresh((value) => value + 1)}><RefreshCw size={14} aria-hidden="true" />Actualiser la météo</button>}</div>
    {!readOnly && current && !current.loading && retryCount > 0 && <div className="so-weather-heading">
      <span role="status">{retryCount === 1 ? '1 point sans nouvelle prévision complète.' : `${retryCount} points sans nouvelle prévision complète.`}</span>
      <button type="button" className="sp-button sp-button--secondary" onClick={() => { retryFrom.current = current; setRefresh(value => value + 1); }}>
        Réessayer {retryCount === 1 ? 'ce point' : 'ces points'}
      </button>
    </div>}
    <p className="so-help">ETA saisies à l’heure de Paris. Prévisions horaires : l’heure du modèle est affichée en UTC, au plus près de l’ETA (30 min maximum). {readOnly ? 'Les prévisions enregistrées sont conservées avec la décision signée.' : 'Les conditions météo restent à valider par le Capitaine.'}</p>
    {readOnly && validatedAt && Number.isFinite(Date.parse(validatedAt)) && <p className="so-help">Décision du Capitaine validée le {utc(validatedAt)} UTC.</p>}
    {!hasContext ? <p>Sélectionnez une mission du Planning ou indiquez le navire et la date du Transit pour consulter la météo.</p> : !waypoints.length ? <p>Ajoutez un point avec ses coordonnées et sa date / heure d’arrivée.</p> : !compact && <ul className="so-weather-points">{waypoints.map((point, index) => {
      const result = current?.results[`${index}:${point.id}`] ?? { weather: waypointWeatherAtValidation(point, validatedAt) };
      const weather = result?.weather;
      return <li className="so-weather-point" key={`${index}:${point.id}`}>
        <h4>Point {point.number || index + 1}</h4>
        {result?.error && <p role="status">{result.error}</p>}
        {!weather ? !result?.error && <p role="status">{readOnly ? 'Prévisions météo non enregistrées pour cette position et cette ETA lors de la validation.' : 'Préparation de la prévision…'}</p> : <>
          <p className="so-help">ETA : {utc(weather.etaUtc)} UTC · {formatSeaPosition(point)}</p>
          <div className="so-weather-cards"><div className="so-weather-card"><strong>Vent moyen à 10 m</strong>{weather.wind ? <><span>{number(weather.wind.speedKnots)} nd · de {number(weather.wind.directionDegrees, 0)}°</span><small>Heure modèle : {utc(weather.wind.time)} UTC</small></> : <span>{weather.windMessage || 'Prévision de vent indisponible à cette ETA.'}</span>}</div>
            <div className="so-weather-card"><strong>Houle significative (Hs)</strong>{weather.waves ? <><span>Hs {number(weather.waves.heightMeters, 2)} m · {weatherPeriod(weather.waves.periodKind ?? 'mean').label} {number(weather.waves.periodSeconds)} s</span><span>Provenance : {number(weather.waves.directionDegrees, 0)}°</span><small>Heure modèle : {utc(weather.waves.time)} UTC</small></> : <span>{weather.wavesMessage || 'Prévision de houle indisponible à cette ETA.'}</span>}</div>
            {weather.seaState && <div className="so-weather-card">{forecastTotalSeaText(weather).map(detail => <span key={detail}>{detail}</span>)}<small>Heure modèle : {utc(weather.seaState.time)} UTC</small></div>}
          </div>
          {forecastSourceLinks(weather).map(source => <small key={source.url} className="so-weather-retrieved"><a href={source.url} target="_blank" rel="noopener noreferrer">{source.label}</a></small>)}
          <small className="so-weather-retrieved">Consultée le {utc(weather.fetchedAt)} UTC</small>
          {forecastModelDetails(weather).map(detail => <small className="so-weather-retrieved" key={detail}>{detail}</small>)}
          {hasSeaOperationForecast(weather) && <small className="so-weather-retrieved">{weatherUncertaintyLabel}</small>}
        </>}
        {readOnly && <SeaOperationWeatherObservationCard point={point} observations={observations} />}
      </li>;
    })}</ul>}
    {compact ? <details className="so-weather-methods"><summary>Sources et règles météo</summary><p className="so-help">{collectionHelp}</p></details> : <p className="so-help">{collectionHelp}</p>}
  </section>;
}
