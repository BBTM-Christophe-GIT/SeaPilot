import { CalendarClock } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AppDialog } from '../../components/AppDialog';
import { addPlanningDays, formatPlanningDate, formatPlanningDateTime, planningLocalDateTimeToUtc, utcToPlanningLocalDateTime } from '../planning/planningDates';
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
  demoRegister?: boolean;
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

function examplePeriods(date: string, busy: boolean) {
  const range = (day: string, from: string, until: string) => ({
    startsAt: planningLocalDateTimeToUtc(day + 'T' + from),
    endsAt: planningLocalDateTimeToUtc(day + 'T' + until),
  });
  const days = busy ? Array.from({ length: 6 }, (_, index) => addPlanningDays(date, index - 6)) : [];
  return [...days.flatMap(day => [range(day, '07:00', '12:30'), range(day, '13:30', '19:00')]), range(date, '07:00', '12:00')];
}

function DayPlanForm({ date, kind, intervals, policy, demo, demoRegister }: Omit<WorkingTimeDayPlannerProps, 'personName' | 'blockedReason'>) {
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
  const [busyDemo, setBusyDemo] = useState(false);
  const [useCycle, setUseCycle] = useState(false);
  const [cycleStart, setCycleStart] = useState(demo ? addPlanningDays(date, -6) : '');
  const [cycleWeeks, setCycleWeeks] = useState(demo ? '2' : '');
  const [cycleHours, setCycleHours] = useState(demo && !demoRegister ? '5' : '');
  const [cycleConfirmed, setCycleConfirmed] = useState(false);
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
    return suggestDayPlan({
      date, kind: selectedKind, policy, earliestMinute, requestedMinutes, historyConfirmed, weeklyRestConfirmed,
      now: demo ? new Date(planningLocalDateTimeToUtc(date + 'T12:00')) : clock,
      intervals: demo && (!demoRegister || busyDemo) ? examplePeriods(date, busyDemo) : intervals,
      cycle: useCycle ? {
        startsOn: cycleStart, weeks: Number(cycleWeeks), confirmed: cycleConfirmed,
        totalMinutes: cycleHours === '' ? NaN : Math.ceil(Number(cycleHours) * 60),
      } : undefined,
    });
  }, [busyDemo, clock, cycleConfirmed, cycleHours, cycleStart, cycleWeeks, date, demo, demoRegister, earliestMinute,
    historyConfirmed, intervals, policy, requestedMinutes, selectedKind, useCycle, validDuration, weeklyRestConfirmed]);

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
      <p><strong>Plafond BBTM de 84 h sur 7 jours glissants</strong> · 72 h par semaine en moyenne sur le cycle.</p>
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
        {demo ? (
          <label>
            <input checked={busyDemo} onChange={(event) => {
              setBusyDemo(event.target.checked);
              setCycleHours(event.target.checked ? '71' : demoRegister ? '' : '5');
              setCycleConfirmed(false);
            }} type="checkbox" />
            <span>Simuler 66 h sur les six jours précédents, soit 71 h à midi.{demoRegister ? ' Cet exemple remplace temporairement les heures du registre.' : ''}</span>
          </label>
        ) : null}
        <label>
          <input checked={historyConfirmed} onChange={(event) => setHistoryConfirmed(event.target.checked)} type="checkbox" />
          <span>Les 7 derniers jours sont complets et les périodes libres sont du repos effectif.</span>
        </label>
        <label>
          <input checked={weeklyRestConfirmed} onChange={(event) => setWeeklyRestConfirmed(event.target.checked)} type="checkbox" />
          <span>Le repos hebdomadaire est assuré et la reprise suivante est compatible.</span>
        </label>
        <label>
          <input checked={useCycle} onChange={(event) => {
            setUseCycle(event.target.checked);
            setCycleConfirmed(false);
          }} type="checkbox" />
          <span>Vérifier la moyenne du cycle pour simuler au-delà de 72 h.</span>
        </label>
        {useCycle ? (
          <>
            <div className="working-time-day-planner__fields">
              <div><label>Début du cycle
                <input type="date" max={date} value={cycleStart} onChange={(event) => {
                  setCycleStart(event.target.value);
                  setCycleConfirmed(false);
                }} />
              </label></div>
              <div><label>Durée en semaines
                <input type="number" min={1} max={6} step={1} value={cycleWeeks} onChange={(event) => {
                  setCycleWeeks(event.target.value);
                  setCycleConfirmed(false);
                }} />
              </label></div>
              <div><label>Total du cycle en heures
                <input type="number" min={0} step="any" value={cycleHours} onChange={(event) => {
                  setCycleHours(event.target.value);
                  setCycleConfirmed(false);
                }} />
              </label></div>
            </div>
            <p className="working-time-day-planner__reference">Inclure toutes les heures réalisées et prévues sur le cycle, hors ajout simulé.</p>
            <label>
              <input checked={cycleConfirmed} onChange={(event) => setCycleConfirmed(event.target.checked)} type="checkbox" />
              <span>{demo ? 'Supposer un cycle autorisé avec total vérifié, repos et compensations prévus.'
                : 'L’armement a confirmé le cycle autorisé, le total des heures, les repos et les compensations.'}</span>
            </label>
          </>
        ) : null}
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
                  <p>Marge sous le plafond de 84 h à la fin de la plage proposée <strong>· {duration(84 * 60 - plan.totalWeekMinutes)}</strong></p>
                  {plan.cycleMinutesLeft !== undefined ? <p>Marge restante sur le cycle à 72 h par semaine en moyenne <strong>· {duration(plan.cycleMinutesLeft)}</strong></p> : null}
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

export function WorkingTimeDayPlanner({ date, personName, kind, intervals, policy, demo, demoRegister, blockedReason }: WorkingTimeDayPlannerProps) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <button aria-haspopup="dialog" className="working-time-day-planner-trigger" onClick={() => setOpen(true)} type="button">
        <CalendarClock aria-hidden="true" size={21} /><small>Organiser aujourd’hui</small>
      </button>
      {open ? createPortal(
        <AppDialog
          description={<><strong>{demo ? demoRegister ? `${personName} · Démo à midi` : 'Exemple fictif' : personName} · {formatPlanningDate(date)}</strong><br />Tout calcul reste dans cette simulation. Aucun horaire enregistré.</>}
          eyebrow="Simulation"
          footer={<button className="sp-button sp-button--secondary" onClick={close} type="button">Terminer la simulation</button>}
          icon={<CalendarClock aria-hidden="true" size={20} />}
          onClose={close}
          size="lg"
          title="Organiser aujourd’hui"
        >
          {blockedReason ? <p className="working-time-day-planner__notice" role="status">{blockedReason}</p> : (
            <DayPlanForm date={date} demo={demo} demoRegister={demoRegister} intervals={intervals} key={`${date}:${personName}:${kind}:${demo}`} kind={kind} policy={policy} />
          )}
        </AppDialog>,
        document.body,
      ) : null}
    </>
  );
}
