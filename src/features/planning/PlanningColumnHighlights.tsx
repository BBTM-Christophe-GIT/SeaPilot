import { useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { PlanningHolidayContext } from './usePlanningHolidays';
import { AppDialog } from '../../components/AppDialog';
import type { PlanningCollectiveBand } from './planningCollectiveStatus';
import { formatPlanningDate } from './planningDates';
import { dateGridPlacement, type PlanningTimelineDay } from './planningModel';
import './planningColumnHighlights.css';
import './planningCollectiveBands.css';

const WEEKDAY_LABELS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

function bandDates(band: PlanningCollectiveBand) {
  return band.startsOn === band.endsOn
    ? formatPlanningDate(band.startsOn)
    : `Du ${formatPlanningDate(band.startsOn)} au ${formatPlanningDate(band.endsOn)} inclus`;
}

export function PlanningColumnHighlights({ days, today, label, children, collectiveBands = [], onEditCollectiveBand }: {
  days: PlanningTimelineDay[];
  today: string;
  label: string;
  children: ReactNode;
  collectiveBands?: PlanningCollectiveBand[];
  onEditCollectiveBand?: (band: PlanningCollectiveBand) => void;
}) {
  const [detail, setDetail] = useState<PlanningCollectiveBand | null>(null);
  const [previewId, setPreviewId] = useState<number | null>(null);
  const [selectedDates, setSelectedDates] = useState<ReadonlySet<string>>(() => new Set());
  const drag = useRef<{ start: number; selected: boolean } | null>(null);
  const suppressClick = useRef(false);
  const holidays = useContext(PlanningHolidayContext)?.dates ?? [];
  const holidayDates = new Set(holidays.map(({ date }) => date));

  useEffect(() => {
    const finish = () => { drag.current = null; };
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
    window.addEventListener('blur', finish);
    return () => {
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      window.removeEventListener('blur', finish);
    };
  }, []);

  function toggle(date: string) {
    setSelectedDates((previous) => {
      const next = new Set(previous);
      if (next.has(date)) next.delete(date);
      else next.add(date);
      return next;
    });
  }

  const highlights = days.flatMap((day, index) => selectedDates.has(day.date) ? [
    `linear-gradient(to right, transparent calc(${index} * var(--planning-day-width)), rgb(65 145 240 / 18%) calc(${index} * var(--planning-day-width)), rgb(65 145 240 / 18%) calc(${index + 1} * var(--planning-day-width)), transparent calc(${index + 1} * var(--planning-day-width)))`,
  ] : []);

  const bands = collectiveBands.flatMap(band => {
    const placement = dateGridPlacement(band.startsOn, band.endsOn, days);
    return placement ? [{ band, ...placement }] : [];
  }).sort((left, right) => left.start - right.start);
  const hasLabels = bands.length > 0 || holidays.length > 0;
  // Keep the title centred on its day. Reserve the same space on both sides
  // and wrap before the next holiday, collective period or calendar edge.
  const holidayLabels = holidays.map(holiday => {
    const { column } = holiday;
    let side = Math.min(2, column - 2, days.length + 1 - column);
    let sharedBand: number | undefined;
    for (const { band, start, span } of bands) {
      if (column <= start) side = Math.min(side, start - column);
      else if (column > start + span) side = Math.min(side, column - start - span - 1);
      else sharedBand = band.id;
    }
    for (const other of holidays) {
      if (other !== holiday) side = Math.min(side, Math.floor((Math.abs(other.column - column) - 1) / 2));
    }
    return { ...holiday, side, sharedBand };
  });
  // One shared background across the rows, placed below the operational bars.
  const fills = bands.map(({ start, span }) => {
    const left = `calc(${start - 1} * var(--planning-day-width))`;
    const right = `calc(${start - 1 + span} * var(--planning-day-width))`;
    return `linear-gradient(to right, transparent ${left}, var(--planning-band-background) ${left} ${right}, transparent ${right})`;
  });

  return <div className={`planning-column-highlights${hasLabels ? ' has-band-heading' : ''}${bands.length ? ' has-collective-bands' : ''}`} style={{
    '--planning-column-highlight': highlights.join(', ') || 'none',
    '--planning-band-fill': fills.join(', ') || 'none',
  } as CSSProperties}>
    <div className="planning-calendar-grid planning-calendar-days">
      <div className="planning-calendar-corner planning-calendar-label-heading">{label}</div>
      {days.map((day, index) => <button
        aria-label={`Surligner la colonne du ${formatPlanningDate(day.date)}`}
        aria-pressed={selectedDates.has(day.date)}
        className={`planning-day-heading${holidayDates.has(day.date) ? ' is-holiday' : ''}${day.isWeekend ? ' is-weekend' : ''}${day.date === today ? ' is-today' : ''}${selectedDates.has(day.date) ? ' is-highlighted' : ''}`}
        key={day.date}
        onClick={(event) => {
          if (event.detail === 0 || !suppressClick.current) toggle(day.date);
          suppressClick.current = false;
        }}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.stopPropagation();
          suppressClick.current = false;
          drag.current = { start: index, selected: !selectedDates.has(day.date) };
        }}
        onPointerEnter={(event) => {
          const gesture = drag.current;
          if (!gesture || event.buttons !== 1 || index === gesture.start) return;
          suppressClick.current = true;
          setSelectedDates((previous) => {
            const next = new Set(previous);
            for (let cursor = Math.min(gesture.start, index); cursor <= Math.max(gesture.start, index); cursor += 1) {
              if (gesture.selected) next.add(days[cursor].date);
              else next.delete(days[cursor].date);
            }
            return next;
          });
        }}
        title="Cliquer pour surligner ou retirer la surbrillance. Glisser pour sélectionner plusieurs jours."
        type="button"
      ><span>{WEEKDAY_LABELS[day.weekday]}</span><strong>{day.day}</strong></button>)}
      {hasLabels && <>
        <div className="planning-calendar-corner planning-band-heading" data-preview={bands.find(({ band }) => band.id === previewId)?.band.label}>Statut collectif</div>
        {holidayLabels.map(({ date, title, column, side, sharedBand }) => {
          const label = `Jour férié · ${title} · ${formatPlanningDate(date)}`;
          return <span key={date} role="img" aria-label={label} title={label}
            className={`planning-holiday-label${sharedBand !== undefined ? ' is-shared' : ''}`}
            style={{ gridColumn: column, '--planning-label-days': 1 + side * 2 } as CSSProperties}
          ><span>{title}</span></span>;
        })}
        {bands.map(({ band, start, span }, index) => {
          const shared = holidayLabels.some(holiday => holiday.sharedBand === band.id);
          const nextHoliday = holidayLabels.find(holiday => holiday.column > start + span);
          const labelDays = Math.min(5, (bands[index + 1]?.start ?? days.length + 1) - start,
            nextHoliday ? nextHoliday.column - nextHoliday.side - (start + 1) : 5);
          return <button
            aria-haspopup="dialog"
            aria-label={`${onEditCollectiveBand ? 'Modifier' : 'Consulter'} le statut collectif · ${band.label} · ${bandDates(band)}`}
            className={`planning-band-label${span === 1 && labelDays > 1 ? ' is-single-day' : ''}${shared ? ' has-holiday' : ''}`}
            key={band.id}
            onBlur={() => setPreviewId(null)}
            onFocus={() => setPreviewId(band.id)}
            onKeyDown={event => { if (event.key === 'Escape') setPreviewId(null); }}
            onClick={() => {
              setPreviewId(null);
              if (onEditCollectiveBand) onEditCollectiveBand(band);
              else setDetail(band);
            }}
            onPointerDown={event => event.stopPropagation()}
            onPointerEnter={event => { if (event.pointerType === 'mouse') setPreviewId(band.id); }}
            onPointerLeave={() => setPreviewId(null)}
            style={{ gridColumn: `${start + 1} / span ${span}` }}
            title={`${band.label} · ${bandDates(band)}`}
            type="button"
          ><span style={span === 1 ? { '--planning-label-days': labelDays } as CSSProperties : undefined}>{band.label}</span></button>;
        })}
      </>}
    </div>
    <div className="planning-calendar-body">{children}</div>
    {detail && <AppDialog title="Statut collectif" size="sm" onClose={() => setDetail(null)}>
      <strong className="planning-band-detail">{detail.label}</strong>
      <p>{bandDates(detail)}</p>
    </AppDialog>}
  </div>;
}
