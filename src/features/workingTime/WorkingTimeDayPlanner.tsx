import { CalendarClock } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AppDialog } from '../../components/AppDialog';
import { formatPlanningDate, formatPlanningDateTime, planningLocalDateTimeToUtc, utcToPlanningLocalDateTime } from '../planning/planningDates';
import { suggestDayPlan } from './workingTimeDayPlan';
import type { WorkingTimePolicyThresholds } from './workingTimeQueries';
import './WorkingTimeDayPlanner.css';

interface WorkingTimeDayPlannerProps {
  date: string;
  personName: string;
  kind: 'sea' | 'shore' | null;
  intervals: { startsAt: string; endsAt: string }[];
  policy: WorkingTimePolicyThresholds | null;
  demo: boolean;
  blockedReason?: string;
}

type Plan = ReturnType<typeof suggestDayPlan>;
type Period = Plan['existing'][number];

const resultTitles: Record<Plan['status'], string> = {
  ready: 'Horaires proposés',
  partial: 'Durée proposée partielle',
  blocked: 'Aucun créneau proposé',
  unconfirmed: 'Vérifications nécessaires',
};

function clockTime(minutes: number) {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

function duration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  if (!hours) return `${remaining} min`;
  return remaining ? `${hours} h ${String(remaining).padStart(2, '0')}` : `${hours} h`;
}

function inputMinutes(time: string) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

function earliestQuarter(now: Date) {
  const minute = inputMinutes(utcToPlanningLocalDateTime(now.toISOString()).slice(11));
  const withinMinute = (now.getUTCSeconds() * 1000 + now.getUTCMilliseconds()) / 60_000;
  return Math.ceil((minute + withinMinute) / 15) * 15;
}

function periodLabel(period: Period) {
  return `${clockTime(period.start)}–${clockTime(period.end)}`;
}

function DayPlanTimeline({ plan, demo }: { plan?: Plan; demo: boolean }) {
  const groups = [
    { type: 'existing', label: demo ? 'Travail fictif' : 'Travail enregistré', periods: plan?.existing ?? [] },
    { type: 'proposed', label: 'Travail proposé', periods: plan?.proposed ?? [] },
  ];
  return (
    <figure aria-label="Frise de la journée" className="working-time-day-planner__timeline sp-panel">
      <figcaption>Journée de 00:00 à 24:00</figcaption>
      <div aria-hidden="true" className="working-time-day-planner__axis">
        <span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span>
      </div>
      <div aria-hidden="true" className="working-time-day-planner__track">
        {groups.flatMap(({ type, periods }) => periods.map((period) => (
          <span
            className={`working-time-day-planner__period is-${type}`}
            key={`${type}:${period.start}:${period.end}`}
            style={{ insetInlineStart: `${period.start / 14.4}%`, width: `${(period.end - period.start) / 14.4}%` }}
          />
        )))}
      </div>
      <dl className="working-time-day-planner__legend">
        {groups.map(({ label, type, periods }) => (
          <div key={type}>
            <dt><i aria-hidden="true" className={`is-${type}`} />{label}</dt>
            <dd>{periods.length ? periods.map(periodLabel).join(' · ') : '—'}</dd>
          </div>
        ))}
      </dl>
    </figure>
  );
}

function DayPlanForm({ date, kind, intervals, policy, demo }: Omit<WorkingTimeDayPlannerProps, 'personName' | 'blockedReason'>) {
  const modeName = useId();
  const earliestId = useId();
  const earliestHelp = useId();
  const durationId = useId();
  const durationHelp = useId();
  const resultTitle = useId();
  const [chosenKind, setChosenKind] = useState<'sea' | 'shore' | null>(demo ? 'sea' : null);
  const [earliestInput, setEarliestInput] = useState('');
  const [requestedHours, setRequestedHours] = useState('4');
  const [historyConfirmed, setHistoryConfirmed] = useState(demo);
  const [weeklyRestConfirmed, setWeeklyRestConfirmed] = useState(demo);
  const [clock, setClock] = useState(() => new Date());

  useEffect(() => {
    if (demo) return;
    const intervalId = window.setInterval(() => setClock(new Date()), 60_000);
    return () => window.clearInterval(intervalId);
  }, [demo]);

  const selectedKind = demo ? chosenKind : kind ?? chosenKind;
  const defaultEarliest = demo ? 13 * 60 : earliestQuarter(clock);
  const earliestMinute = earliestInput ? inputMinutes(earliestInput) : defaultEarliest;
  const enteredHours = Number(requestedHours);
  const requestedMinutes = Math.round(enteredHours * 60);
  const validDuration = enteredHours >= 1 / 60 && enteredHours <= 24;
  const plan = useMemo(() => {
    if (!selectedKind || !validDuration) return undefined;
    if (demo) {
      return suggestDayPlan({
        date, kind: selectedKind, policy, earliestMinute, requestedMinutes, historyConfirmed, weeklyRestConfirmed,
        now: new Date(planningLocalDateTimeToUtc(`${date}T12:00`)),
        intervals: [{
          startsAt: planningLocalDateTimeToUtc(`${date}T07:00`),
          endsAt: planningLocalDateTimeToUtc(`${date}T12:00`),
        }],
      });
    }
    return suggestDayPlan({
      date, kind: selectedKind, intervals, policy, now: clock, earliestMinute, requestedMinutes, historyConfirmed, weeklyRestConfirmed,
    });
  }, [clock, date, demo, earliestMinute, historyConfirmed, intervals, policy, requestedMinutes, selectedKind, validDuration, weeklyRestConfirmed]);

  return (
    <div className="working-time-day-planner">
      {(kind && !demo) ? (
        <p className="working-time-day-planner__regime"><strong>Régime {kind === 'sea' ? 'en mer' : 'à terre'}</strong> · Statut du Planning</p>
      ) : (
        <fieldset className="working-time-day-planner__regime">
          <legend>Régime de travail</legend>
          <div>
            <label><input checked={selectedKind === 'sea'} name={modeName} onChange={() => setChosenKind('sea')} type="radio" value="sea" /> En mer</label>
            <label><input checked={selectedKind === 'shore'} name={modeName} onChange={() => setChosenKind('shore')} type="radio" value="shore" /> À terre</label>
          </div>
        </fieldset>
      )}
      <p className="working-time-day-planner__reference">Repère journalier BBTM · 11 h en mer · 8 h à terre</p>
      <div className="working-time-day-planner__fields">
        <div>
          <label htmlFor={earliestId}>Heure au plus tôt</label>
          <input
            aria-describedby={earliestHelp}
            id={earliestId}
            onChange={(event) => setEarliestInput(event.target.value)}
            type="time"
            value={earliestInput || (defaultEarliest < 1440 ? clockTime(defaultEarliest) : '')}
          />
          <small id={earliestHelp}>{demo ? 'Heure de départ fictive' : 'Heure de Paris'}</small>
        </div>
        <div>
          <label htmlFor={durationId}>Travail à ajouter (en heures)</label>
          <input
            aria-describedby={durationHelp}
            aria-invalid={!validDuration || undefined}
            id={durationId}
            max={24}
            min={1 / 60}
            onChange={(event) => setRequestedHours(event.target.value)}
            step="any"
            type="number"
            value={requestedHours}
          />
          <small id={durationHelp}>Ex. 1,5 pour 1 h 30</small>
        </div>
      </div>
      <fieldset className="working-time-day-planner__assumptions">
        <legend>Hypothèses de la simulation</legend>
        <label>
          <input checked={historyConfirmed} onChange={(event) => setHistoryConfirmed(event.target.checked)} type="checkbox" />
          <span>Les 7 derniers jours sont complets et les périodes libres sont du repos effectif.</span>
        </label>
        <label>
          <input checked={weeklyRestConfirmed} onChange={(event) => setWeeklyRestConfirmed(event.target.checked)} type="checkbox" />
          <span>Le repos hebdomadaire est assuré et la reprise suivante est compatible.</span>
        </label>
      </fieldset>
      <DayPlanTimeline demo={demo} plan={plan} />
      <section aria-labelledby={resultTitle} className="working-time-day-planner__result">
        <h3 id={resultTitle}>Résultat de la simulation</h3>
        <div aria-live="polite">
          {plan ? (
            <>
              <p className={`working-time-day-planner__result-title is-${plan.status}`}><strong>{resultTitles[plan.status]}</strong></p>
              <p>{plan.reason}</p>
              {plan.proposed.length ? (
                <>
                  <dl className="working-time-day-planner__totals">
                    <div><dt>Travail ajouté</dt><dd>{duration(plan.addedMinutes)}</dd></div>
                    <div><dt>Travail dans la journée</dt><dd>{duration(plan.todayMinutes)}</dd></div>
                    <div><dt>Travail sur 7 jours</dt><dd>{duration(plan.totalWeekMinutes)}</dd></div>
                    <div><dt>Amplitude de la journée</dt><dd>{duration(plan.amplitudeMinutes)}</dd></div>
                  </dl>
                  {plan.restUntil ? <p><strong>Repos prévu jusqu’au {formatPlanningDateTime(plan.restUntil)}</strong></p> : null}
                </>
              ) : null}
              {plan.notes.length ? <ul>{plan.notes.map((note) => <li key={note}>{note}</li>)}</ul> : null}
            </>
          ) : <p>{validDuration ? 'Choisissez le régime de travail pour calculer un scénario.' : 'Saisissez une durée de travail comprise entre 1 minute et 24 heures.'}</p>}
        </div>
      </section>
      <p className="working-time-day-planner__notice">
        Couverture de l’affectation et repos effectif à confirmer. Vérifiez le régime applicable, les règles de nuit et les autres contrôles spécifiques à l’affectation.
      </p>
    </div>
  );
}

export function WorkingTimeDayPlanner({ date, personName, kind, intervals, policy, demo, blockedReason }: WorkingTimeDayPlannerProps) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <button aria-haspopup="dialog" className="working-time-day-planner-trigger" onClick={() => setOpen(true)} type="button">
        <CalendarClock aria-hidden="true" size={21} /><small>Organiser aujourd’hui</small>
      </button>
      {open ? createPortal(
        <AppDialog
          description={<><strong>{demo ? 'Exemple fictif' : personName} · {formatPlanningDate(date)}</strong><br />Tout calcul reste dans cette simulation. Aucun horaire enregistré.</>}
          eyebrow="Simulation"
          footer={<button className="sp-button sp-button--secondary" onClick={close} type="button">Terminer la simulation</button>}
          icon={<CalendarClock aria-hidden="true" size={20} />}
          onClose={close}
          size="lg"
          title="Organiser aujourd’hui"
        >
          {blockedReason ? <p className="working-time-day-planner__notice" role="status">{blockedReason}</p> : (
            <DayPlanForm date={date} demo={demo} intervals={intervals} key={`${date}:${personName}:${kind}:${demo}`} kind={kind} policy={policy} />
          )}
        </AppDialog>,
        document.body,
      ) : null}
    </>
  );
}
