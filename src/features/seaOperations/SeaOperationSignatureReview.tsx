import { useMemo } from 'react';
import { AppDialog } from '../../components/AppDialog';
import type { SeaOperationPayload, SeaOperationWaypoint } from './seaOperationModel';
import type { SeaOperationRecord } from './seaOperationQueries';
import { passagePlanCellData } from './seaOperationPassagePlan';
import { seaOperationInstant } from './seaOperationRouteSchedule';
import { hasSeaOperationForecast, missingSeaForecast } from './seaOperationWeatherModel';
import { observationTime } from './seaOperationWeatherHistory';
import { captureSeaOperationUkcThresholds } from './seaOperationWaypointSnapshots';
import { seaWaypointPosition } from './seaOperationNavigation';
import './seaOperationSignatureReview.css';

export interface SignatureReview {
  previous: SeaOperationPayload;
  saved: SeaOperationRecord;
  weatherErrors: ReadonlyMap<string, string>;
  ukcErrors: ReadonlyMap<string, string>;
}

function reviewValues(payload: SeaOperationPayload, point: SeaOperationWaypoint) {
  const { forecast, weather, weatherFootnote, ukc, ukcPresentation, ukcFootnote } =
    passagePlanCellData(point, { payload, weatherMatrix: payload.vessel.weatherMatrix });
  const capture = ukcPresentation.capture;
  const gust = forecast?.wind?.gustKnots;
  const eta = point.eta.replace(/^(\d{4})-(\d{2})-(\d{2})T/, '$3/$2/$1 à ');
  return {
    eta: eta ? eta + (/(?:Z|[+-]\d\d:\d\d)$/.test(eta) ? '' : ' (Paris)') : 'Non renseignée',
    weather: {
      text: weather.replaceAll('\n\n', '\n') + (gust == null ? '' : '\nRafales à ' + gust.toLocaleString('fr-FR') + ' nd'),
      source: forecast ? forecast.attribution + ' · ' + observationTime(forecast.fetchedAt) : '',
      details: weatherFootnote, fetchedAt: forecast?.fetchedAt,
    },
    ukc: {
      text: [ukcPresentation.automatic ? ukc : 'Saisie manuelle · ' + ukc, ukcPresentation.caption].filter(Boolean).join('\n'),
      source: capture ? [capture.source && 'Copernicus Marine · ' + capture.source.model, observationTime(capture.fetchedAt)].filter(Boolean).join(' · ') : '',
      details: ukcFootnote, fetchedAt: capture?.fetchedAt,
    },
    forecast, ukcPresentation,
  };
}

type ReviewValue = ReturnType<typeof reviewValues>['weather'];

function ReviewField({ title, before, after, warning, negative }: {
  title: string; before?: ReviewValue; after: ReviewValue; warning?: string; negative?: boolean;
}) {
  const changed = before && (before.text !== after.text || before.source !== after.source || before.details !== after.details);
  return <section className="so-review-field">
    <strong>{title}{changed ? ' · modification' : ''}</strong>
    {warning && <p className="so-review-warning">{warning}</p>}
    {changed && <div className="so-review-before"><strong>Avant</strong><p>{before.text}</p><small>{before.source}</small>
      {before.details && <details><summary>Sources et horaires précédents</summary><p>{before.details}</p></details>}</div>}
    <div>{changed && <strong>À signer</strong>}{negative && <p className="so-review-warning">UKC négative</p>}<p>{after.text}</p><small>{after.source}</small></div>
    {after.details && <details><summary>Sources et horaires</summary><p>{after.details}</p></details>}
  </section>;
}

function reviewRows({ previous, saved, weatherErrors, ukcErrors }: SignatureReview) {
  // The editable UKC field shows today's requirement even on a legacy draft.
  const initial = new Map(captureSeaOperationUkcThresholds(previous).waypoints.map(point => [point.id, point]));
  const payload = saved.draft;
  return payload.waypoints.map(point => {
    const prior = initial.get(point.id);
    const before = prior && reviewValues(previous, prior);
    const after = reviewValues(payload, point);
    const { forecast, ukcPresentation } = after;
    const instant = seaOperationInstant(point.eta);
    const skipped = !seaWaypointPosition(point) ? 'Coordonnées absentes ou invalides.'
      : instant === null ? 'Date ou heure non vérifiable.' : instant <= Date.now() ? 'ETA passée.' : '';
    const missing = missingSeaForecast(forecast);
    const weatherWarning = weatherErrors.get(point.id)
      || (!hasSeaOperationForecast(forecast) ? 'Pas de prévision disponible. ' + skipped
        : before?.weather.fetchedAt === after.weather.fetchedAt ? 'Prévision non actualisée. ' + skipped
          : missing.length ? 'Prévision incomplète. Il manque ' + missing.join(', ') + '.' : '');
    const retained = ukcPresentation.automatic && ukcPresentation.approximate && before?.ukc.fetchedAt === after.ukc.fetchedAt;
    const ukcWarning = [ukcErrors.get(point.id), retained && 'Estimation non actualisée. ' + skipped].filter(Boolean).join(' ');
    return { point, before, after, weatherWarning, ukcWarning };
  });
}

export function SeaOperationSignatureReview({ review, canConfirm, onCancel, onConfirm }: {
  review: SignatureReview; canConfirm: boolean; onCancel: () => void; onConfirm: () => void;
}) {
  const rows = useMemo(() => reviewRows(review), [review]);
  const { saved, previous } = review;
  const { vessel, signature, decision, risks, project } = saved.draft;
  const draft = (meters?: number | null) => meters == null ? 'non renseigné' : meters.toLocaleString('fr-FR') + ' m';
  return <div className="so-record-confirm"><AppDialog size="lg" eyebrow={'Brouillon enregistré · version ' + saved.version}
    title={'Vérifier la décision ' + (decision === 'GO' ? 'GO' : 'NO GO')} onClose={onCancel}
    description="Vérifiez les données retenues. La confirmation fige cette version sans nouvelle actualisation."
    footer={<div className="app-dialog__actions">
      <button type="button" className="sp-button sp-button--secondary" onClick={onCancel}>Revenir au brouillon</button>
      <button type="button" className="sp-button sp-button--primary" disabled={!canConfirm} onClick={onConfirm}>Confirmer et signer</button>
    </div>}>
    <div className="so-signature-review">
      <div><strong>{project} · {vessel.name}</strong>
        <p>{signature.captainName} · {signature.place} · {signature.date.split('-').reverse().join('/')}</p>
        <p>Tirant d’eau du navire · {previous.vessel.draftMeters !== vessel.draftMeters && <>{draft(previous.vessel.draftMeters)} → </>}{draft(vessel.draftMeters)}</p>
        {risks && <p>Risques et observations · {risks}</p>}
        {!canConfirm && <p role="alert">La signature de cette version n’est plus disponible. Revenez au brouillon.</p>}
      </div>
      {rows.map(({ point, before, after, weatherWarning, ukcWarning }, index) => <article key={point.id}>
        <h3>Point {point.number || index + 1} · {point.descriptionVhf}</h3>
        <p>{point.latitude} · {point.longitude} · ETA {before && before.eta !== after.eta && <>{before.eta} → </>}{after.eta}</p>
        <div className="so-review-values">
          <ReviewField title="Météo" before={before?.weather} after={after.weather} warning={weatherWarning} />
          <ReviewField title="UKC" before={before?.ukc} after={after.ukc} warning={ukcWarning} negative={after.ukcPresentation.negative} />
        </div>
      </article>)}
    </div>
  </AppDialog></div>;
}
