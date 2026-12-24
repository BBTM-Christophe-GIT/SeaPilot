import { useContext } from 'react';
import type { PlanningCrewEvent } from './planningModel';
import { PlanningOfficeHolidayContext } from './usePlanningOfficeHolidays';
import './planningOfficeHolidayCells.css';

export function PlanningOfficeHolidayCells({
  vesselId, vessel, events, contexts, gridRow,
}: {
  vesselId: number | null;
  vessel: string;
  events?: readonly PlanningCrewEvent[];
  contexts?: ReadonlyMap<string, PlanningCrewEvent> | null;
  gridRow?: string | number;
}) {
  const holidays = useContext(PlanningOfficeHolidayContext);
  if (!holidays) return null;
  const { isOffice, dates } = holidays;
  if (!contexts && !isOffice(vesselId, vessel)) return null;

  return dates.map(({ date, column }) => {
    // In the crew view a person can move between an office and a ship.
    // Use the same assignment context as the empty cell only on unassigned days.
    if (contexts) {
      const current = events?.filter(event => event.kind !== 'annualReview' && event.startsOn <= date && date <= event.endsOn);
      const context = contexts.get(date);
      const office = current?.length
        ? current.every(event => isOffice(event.vesselId, event.vessel))
        : isOffice(context?.vesselId ?? vesselId, context?.vessel || vessel);
      if (!office) return null;
    }
    return (
      <span key={date} className="planning-office-holiday" data-holiday-date={date}
        aria-hidden="true" style={{ gridColumn: column, gridRow }} />
    );
  });
}
