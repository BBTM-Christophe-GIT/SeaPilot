import { BriefcaseBusiness, CalendarClock, CalendarDays, CheckCircle2, CircleAlert, ClockPlus, Info, LandPlot, Moon, Ship } from 'lucide-react';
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

function DayPlanTimeline({ plan, demo, now }: { plan?: Plan; demo: boolean; now: number }) {
  const end = plan?.proposed.at(-1)?.end;
  const groups = [
    { type: 'existing', label: demo ? 'Travail fictif' : 'Travail enregistré', periods: plan?.existing ?? [], icon: BriefcaseBusiness },
    { type: 'proposed', label: 'Travail proposé', periods: plan?.proposed ?? [], icon: ClockPlus },
    ...(end && plan?.restUntil ? [{ type: 'rest', label: 'Repos prévu', periods: [{ start: end, end: 1440 }], icon: Moon }] : []),
  ];
  return (
    <figure aria-label="Frise de la journée" className="working-time-day-planner__timeline">
      <figcaption>Journée de 00:00 à 24:00 <span>{demo ? 'Simulation' : 'Paris'} · {clockTime(now)}</span></figcaption>
      <div aria-hidden="true" className="working-time-day-planner__axis">
        <span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span>
      </div>
      <div aria-hidden="true" className="working-time-day-planner__track">
        {groups.flatMap(({ type, periods, icon: Icon }) => periods.map((period) => (
          <span
            className={`working-time-day-planner__period is-${type}`}
            key={`${type}:${period.start}:${period.end}`}
            title={periodLabel(period)}
            style={{ insetInlineStart: `${period.start / 14.4}%`, width: `${(period.end - period.start) / 14.4}%` }}
          >
            {period.end - period.start >= 120 ? <Icon size={17} /> : null}
            {type !== 'rest' && period.end - period.start >= 210 ? <b>{duration(period.end - period.start)}</b> : null}
          </span>
        )))}
        <i className="working-time-day-planner__now" style={{ insetInlineStart: `${now / 14.4}%` }} />
      </div>
      <dl className="working-time-day-planner__legend">
        {groups.map(({ label, type, periods }) => (
          <div key={type}>
            <dt><i aria-hidden="true" className={`is-${type}`} />{label}</dt>
            <dd>{type === 'rest' && plan?.restUntil
              ? `${clockTime(periods[0].start)}–${utcToPlanningLocalDateTime(plan.restUntil).slice(11)} (+1 j)`
              : periods.length ? periods.map(periodLabel).join(' · ') : '—'}</dd>
          </div>
        ))}
      </dl>
    </figure>
  );
}

function PlanMeter({ label, value, limit, reference = false, ordinary = false }: {
  label: string; value: number; limit: number; reference?: boolean; ordinary?: boolean;
}) {
  const percentage = Math.min(100, 100 * value / limit);
  const caption = reference ? 'Repère' : 'Limite';
  const bound = ordinary ? Math.min(72 * 60, limit) : limit;
  const difference = value > bound ? `+${duration(value - bound)}` : value === bound ? 'Seuil atteint' : `Reste ${duration(bound - value)}`;
  return (
    <div className={`working-time-day-planner__meter${value >= bound ? ' is-full' : ''}`}>
      <span>{label}</span>
      <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={limit} aria-valuenow={Math.min(value, limit)}
        aria-valuetext={`${duration(value)} sur ${duration(limit)}`}>
        <svg aria-hidden="true" viewBox="0 0 96 96">
          <circle cx="48" cy="48" r="41" />
          <circle cx="48" cy="48" r="41" pathLength="100" strokeDasharray={`${percentage} 100`} />
        </svg>
        <strong>{duration(value)}</strong>
      </div>
      <small>{caption} · {duration(limit)}</small>
      <b>{difference}{bound < limit ? ' sur 72 h' : ''}</b>
    </div>
  );
}

function DayPlanMeters({ plan, sea, weeks }: {
  plan: Plan; sea: boolean; weeks: number;
}) {
  const amplitude = plan.limits?.amplitude ?? (sea ? 14 : 10) * 60;
  const cycleBudget = weeks * 72 * 60;
  return (
    <div className="working-time-day-planner__meters">
      <PlanMeter label="Travail du jour" value={plan.todayMinutes} limit={plan.limits?.day ?? (sea ? 11 : 8) * 60} reference />
      <PlanMeter label="Amplitude" value={plan.amplitudeMinutes} limit={amplitude} />
      <PlanMeter label="7 jours glissants" value={plan.totalWeekMinutes} limit={plan.limits?.week ?? 84 * 60} ordinary={plan.cycleMinutesLeft === undefined} />
      {plan.cycleMinutesLeft !== undefined ? (
        <PlanMeter label="Cycle" value={cycleBudget - plan.cycleMinutesLeft} limit={cycleBudget} />
      ) : null}
    </div>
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

  const nowMinute = demo ? 12 * 60 : inputMinutes(utcToPlanningLocalDateTime(clock.toISOString()).slice(11));
  const hasProposal = Boolean(plan?.proposed.length);
  const StatusIcon = plan?.status === 'ready' ? CheckCircle2 : CircleAlert;
  const ModeIcon = selectedKind === 'sea' ? Ship : LandPlot;
  return (
    <div className={`working-time-day-planner${demo ? ' is-demo' : ''}`}>
      <div className="working-time-day-planner__controls">
        {(kind && !demo) ? (
          <p className="working-time-day-planner__regime"><ModeIcon aria-hidden="true" size={20} /><strong>Régime {kind === 'sea' ? 'en mer' : 'à terre'}</strong> · Planning</p>
        ) : (
          <fieldset className="working-time-day-planner__regime">
            <legend>Régime de travail</legend>
            <div>
              <label><input checked={selectedKind === 'sea'} name={modeName} onChange={() => setChosenKind('sea')} type="radio" value="sea" /><Ship aria-hidden="true" size={17} /> En mer</label>
              <label><input checked={selectedKind === 'shore'} name={modeName} onChange={() => setChosenKind('shore')} type="radio" value="shore" /><LandPlot aria-hidden="true" size={17} /> À terre</label>
            </div>
          </fieldset>
        )}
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
            <label htmlFor={durationId}>Travail à ajouter <span className="sr-only">(en heures)</span></label>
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
            <small id={durationHelp}>En heures · 1,5 = 1 h 30</small>
          </div>
        </div>
        <div className="working-time-day-planner__slider">
          <input aria-label="Durée à ajouter" aria-valuetext={validDuration ? duration(requestedMinutes) : undefined} type="range" min="0.25" max={enteredHours > 12 ? 24 : 12} step="0.25"
            value={validDuration ? enteredHours : 0.25}
            onChange={event => setRequestedHours(event.target.value)} />
          <div aria-hidden="true"><span>15 min</span><strong>{validDuration ? duration(requestedMinutes) : '—'}</strong><span>{enteredHours > 12 ? 24 : 12} h</span></div>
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
          <span>Le repos hebdomadaire est assuré et la reprise suivante est compatible.{!demo ? ' Je confirme aussi mon affectation du jour.' : ''}</span>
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

      <section aria-labelledby={resultTitle} className="working-time-day-planner__result">
        <h3 id={resultTitle} className="sr-only">Résultat de la simulation</h3>
        <div className={`working-time-day-planner__summary is-${plan?.status ?? 'unconfirmed'}`} aria-live="polite">
          <div>
            <strong><StatusIcon aria-hidden="true" size={17} />{plan ? resultTitles[plan.status] : 'Vérifications nécessaires'}</strong>
            {plan && hasProposal ? (
              <div className="working-time-day-planner__hours">
                {plan.proposed.map(period => <b key={period.start}>{periodLabel(period)}</b>)}
                <span>+ {duration(plan.addedMinutes)}</span>
              </div>
            ) : null}
            <p>{plan?.reason ?? (validDuration ? 'Choisissez le régime de travail pour calculer un scénario.' : 'Saisissez une durée de travail comprise entre 1 minute et 24 heures.')}</p>
          </div>
          {plan?.restUntil ? <div className="working-time-day-planner__rest">
            <Moon aria-hidden="true" size={19} />
            <span>Repos prévu jusqu’au</span>
            <b>{formatPlanningDateTime(plan.restUntil)}</b>
          </div> : null}
        </div>
        <DayPlanTimeline demo={demo} plan={plan} now={nowMinute} />
        {plan && hasProposal ? <DayPlanMeters plan={plan} sea={selectedKind === 'sea'} weeks={Number(cycleWeeks)} /> : null}
        <p className="working-time-day-planner__limits">
          <CalendarDays aria-hidden="true" size={17} />
          <span>Repères BBTM · 11 h en mer · 8 h à terre<br />
            Plafond de 84 h sur 7 jours glissants · Moyenne de 72 h par semaine sur le cycle.<br />
            Sans cycle confirmé, la simulation applique 72 h sur 7 jours.</span>
        </p>
        <div className="working-time-day-planner__notice">
          <Info aria-hidden="true" size={17} />
          <div>
            <p>Confirmer le repos effectif, la couverture de l’affectation et les règles de nuit avant la relève.</p>
            {plan?.notes.length ? <details>
              <summary>Pauses et hypothèses de calcul</summary>
              <ul>{plan.notes.map(note => <li key={note}>{note}</li>)}</ul>
            </details> : null}
          </div>
        </div>
      </section>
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
          description={<><strong>{demo ? demoRegister ? `${personName} · Démo à midi` : 'Exemple fictif' : personName} · {formatPlanningDate(date)}</strong> · Aucun horaire enregistré.</>}
          eyebrow="Simulation"
          footer={<button className="sp-button sp-button--secondary" onClick={close} type="button">Terminer la simulation</button>}
          icon={<CalendarClock aria-hidden="true" size={20} />}
          onClose={close}
          size={blockedReason ? 'lg' : 'xl'}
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
