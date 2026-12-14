import { AlertTriangle, CheckCircle2, Clock3 } from 'lucide-react';
import { entryBounds, entryDuration } from './workingTimeEntryAnalysis';
import type { rollingWorkEvidence } from './workingTimeDayPlan';
import { workingTimeRangeTouchesDate } from './workingTimeCoverage';
import type { WorkingTimeAssignmentCoverage, WorkingTimePolicyThresholds } from './workingTimeQueries';

const BBTM_WEEKLY_CAP = 84;

export function WorkingTimeEntryCompliance({ policy, coverages, availableSlots, selectedDay, timezone, evidence = [], loading = false, error, canManagePolicy, onOpenPolicy }: {
  evidence?: ReturnType<typeof rollingWorkEvidence>;
  selectedDay?: string;
  timezone?: string;
  policy: WorkingTimePolicyThresholds | null;
  coverages?: WorkingTimeAssignmentCoverage[];
  availableSlots?: { startsAt: string; endsAt: string }[];
  loading?: boolean;
  error?: string | null;
  canManagePolicy: boolean;
  onOpenPolicy?: () => void;
}) {
  const known = Boolean(coverages?.length && !loading && !error);
  const touchesDay = (range: { startsAt: string; endsAt: string }) =>
    !selectedDay || !timezone || workingTimeRangeTouchesDate(range, selectedDay, timezone);
  const uncovered = coverages?.some(scope => scope.status === 'uncovered' && scope.uncoveredRanges.some(touchesDay));
  const elsewhere = coverages?.some(scope => scope.status === 'uncovered' && scope.uncoveredRanges.some(gap => !touchesDay(gap)));
  const uncertain = coverages?.some(scope => scope.status === 'unknown' || scope.status === 'projected'
    || (scope.status === 'uncovered' && !scope.uncoveredRanges.length));
  const daySlots = availableSlots?.filter(touchesDay);
  const weeklyCapExceeded = evidence.some(item => item.limit === BBTM_WEEKLY_CAP && item.hours > BBTM_WEEKLY_CAP);
  const status = weeklyCapExceeded || (known && uncovered) ? 'deviation'
    : known && !uncertain && !elsewhere && !evidence.length ? 'ok' : 'unknown';
  const Icon = status === 'deviation' ? AlertTriangle : status === 'ok' ? CheckCircle2 : Clock3;
  const rules = policy ? [
    { label: 'Travail maximal sur 24 h', limit: policy.maxWork24h, maximum: true },
    { label: 'Repos total sur 24 h', limit: policy.minRest24h, maximum: false },
    { label: 'Repos consécutif', limit: policy.minConsecutiveRestHours, maximum: false },
    { label: 'Travail sur 7 jours', limit: policy.maxWork7d, maximum: true },
    { label: 'Repos sur 7 jours', limit: policy.minRest7d, maximum: false },
    { label: 'Périodes de repos sur 24 h', limit: policy.maxRestPeriods24h, maximum: true, periods: true },
    { label: 'Intervalle entre repos', limit: policy.maxIntervalBetweenRestsHours, maximum: true },
    { label: 'Amplitude', limit: policy.maxAmplitudeHours, maximum: true },
    { label: 'Travail de nuit sur 24 h', limit: policy.maxNightWork24h, maximum: true },
  ] : [];
  return <section className="working-time-live-compliance" aria-label="Couverture des affectations">
    <p className={`working-time-live-status is-${status}`} role="status">
      <Icon aria-hidden="true" size={17} />
      {weeklyCapExceeded ? 'Dépassement du plafond BBTM de 84 h sur 7 jours'
        : error ? 'Analyse indisponible'
          : loading ? 'Recherche des combinaisons compatibles…'
            : known && uncovered ? 'Affectation non couverte intégralement'
              : known && uncertain ? 'Couverture à confirmer'
                : evidence.length ? 'Cumul glissant à vérifier'
                : known && elsewhere ? 'Écart sur une autre journée de l’affectation'
                : known ? 'Affectation couverte sans interruption'
                  : policy ? 'Affectation à analyser' : 'Politique requise'}
    </p>
    {weeklyCapExceeded && error ? <small>Analyse de la couverture indisponible.</small> : null}
    {weeklyCapExceeded && loading ? <small>Recherche des combinaisons compatibles…</small> : null}
    {evidence.map(item => {
      const daily = item.limit === 14;
      const aboveWeeklyCap = item.limit === BBTM_WEEKLY_CAP && item.hours > BBTM_WEEKLY_CAP;
      const duration = entryDuration(item.hours);
      return <article className={`working-time-message ${aboveWeeklyCap ? 'is-error' : 'is-warning'}`} key={item.limit}>
        <strong>Travail enregistré · {aboveWeeklyCap && duration === entryDuration(BBTM_WEEKLY_CAP) ? 'plus de 84 h' : duration} sur {daily ? '24 h' : '7 jours'}</strong>
        <p>{entryBounds(item)}</p>
        <small>{daily ? 'Limite ordinaire de 14 h. Vérifiez le régime applicable et les éventuelles dérogations avec l’armement.'
          : aboveWeeklyCap ? 'Le cumul dépasse le plafond BBTM. Vérifiez les heures enregistrées avec l’armement.'
            : item.hours === BBTM_WEEKLY_CAP ? 'Plafond BBTM de 84 h atteint. Vérifiez le cycle de travail au regard du repère de 72 h en moyenne.'
              : 'Le cumul dépasse le repère de 72 h en moyenne. Vérifiez le cycle de travail. Le plafond BBTM est de 84 h sur 7 jours.'}</small>
      </article>;
    })}
    {known ? coverages?.map((coverage) => <div className={`working-time-compatible-window${coverage.status === 'uncovered' && coverage.uncoveredRanges.some(touchesDay) ? ' is-uncovered' : ''}`} key={`${coverage.assignmentId}:${coverage.scopeStartsAt}:${coverage.scopeEndsAt}`}>
      <strong>{entryBounds({ startsAt: coverage.scopeStartsAt, endsAt: coverage.scopeEndsAt })}</strong>
      {coverage.windows.length ? <details><summary>{coverage.windows.length} fenêtre{coverage.windows.length > 1 ? 's' : ''} de 24 h compatible{coverage.windows.length > 1 ? 's' : ''}</summary>
        <ol>{coverage.windows.map((window) => <li key={`${window.startsAt}:${window.endsAt}`}>{entryBounds(window)}</li>)}</ol>
      </details> : null}
      {coverage.status === 'uncovered' && coverage.uncoveredRanges.some(touchesDay) ? <><span>Intervalle sans couverture compatible :</span>
        <ul>{coverage.uncoveredRanges.filter(touchesDay).map((range) => <li key={`${range.startsAt}:${range.endsAt}`}>{entryBounds(range)}</li>)}</ul>
      </> : null}
      {coverage.status === 'uncovered' && coverage.uncoveredRanges.some(gap => !touchesDay(gap)) ? <details>
        <summary>Écarts des autres jours</summary>
        <ul>{coverage.uncoveredRanges.filter(gap => !touchesDay(gap)).map(range => <li key={range.startsAt}>{entryBounds(range)}</li>)}</ul>
      </details> : null}
      {coverage.status === 'projected' || coverage.status === 'unknown' ? <small>Les périodes futures ou l’historique doivent encore être confirmés.</small> : null}
    </div>) : null}
    {known && daySlots?.length ? <details className="working-time-compatible-window"><summary>Créneaux indicatifs de couverture</summary>
      <ul>{daySlots.map((slot) => <li key={`${slot.startsAt}:${slot.endsAt}`}>{entryBounds(slot)}</li>)}</ul>
      <small>Ces créneaux sont testés séparément. Vérifiez le cumul de travail et les repos avant de les associer.</small>
    </details> : null}
    <div className="working-time-live-policy"><strong>{policy?.name || 'Seuils de conformité'}</strong>
      {onOpenPolicy ? <button type="button" className="sp-button sp-button--secondary" onClick={onOpenPolicy}>{canManagePolicy ? 'Modifier les seuils' : 'Consulter les seuils'}</button> : null}
    </div>
    {rules.map((rule) => <article key={rule.label} className="working-time-live-rule is-threshold">
      <div><h5>{rule.label}</h5><strong>{rule.limit == null ? 'Non paramétré' : `${rule.limit}${rule.periods ? ' périodes' : ' h'}`}</strong>
        <small>{rule.maximum ? 'maximum' : 'minimum'}</small>
      </div>
    </article>)}
    <small>La couverture regroupe des fenêtres compatibles. Elle ne garantit pas le respect de chaque période glissante de 24 h et de 7 jours.</small>
  </section>;
}
