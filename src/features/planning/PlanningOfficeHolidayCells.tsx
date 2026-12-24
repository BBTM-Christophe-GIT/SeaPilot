import { Fragment, useContext } from 'react';
import { formatPlanningDate } from './planningDates';
import type { PlanningCrewEvent } from './planningModel';
import { PlanningOfficeHolidayContext } from './usePlanningOfficeHolidays';
import './planningOfficeHolidayCells.css';

type Period = { startsOn: string; endsOn: string };

export function PlanningOfficeHolidayCells({
  vesselId, vessel, events, contexts, periods, gridRow,
}: {
  vesselId: number | null;
  vessel: string;
  events?: readonly PlanningCrewEvent[];
  contexts?: ReadonlyMap<string, PlanningCrewEvent> | null;
  periods?: readonly (readonly Period[] | undefined)[];
  gridRow?: string | number;
}) {
  const holidays = useContext(PlanningOfficeHolidayContext);
  if (!holidays) return null;
  const { isOffice, dates } = holidays;
  if (!contexts && !isOffice(vesselId, vessel)) return null;

  return dates.map(({ date, title, column }) => {
    const covers = (item: Period) => item.startsOn <= date && date <= item.endsOn;
    // In the crew view a person can move between an office and a ship.
    // Use the same assignment context as the empty cell only on unassigned days.
    if (contexts) {
      const current = events?.filter(event => event.kind !== 'annualReview' && covers(event));
      const context = contexts.get(date);
      const office = current?.length
        ? current.every(event => isOffice(event.vesselId, event.vessel))
        : isOffice(context?.vesselId ?? vesselId, context?.vessel || vessel);
      if (!office) return null;
    }
    const busy = events?.some(covers) || periods?.some(items => items?.some(covers));
    const label = `Jour férié · ${title} · ${formatPlanningDate(date)}`;
    return (
      <Fragment key={date}>
        {busy && <span className="planning-office-holiday" aria-hidden="true" style={{ gridColumn: column, gridRow }} />}
        <span
          role="img" aria-label={label} title={label} data-holiday-date={date}
          className={`planning-office-holiday${busy ? ' is-caption' : ''}`}
          style={{ gridColumn: column, gridRow: busy ? 'span 1 / 1' : gridRow }}
        ><span className={title.length > 5 ? 'is-long' : undefined}>{title}</span></span>
      </Fragment>
    );
  });
}
