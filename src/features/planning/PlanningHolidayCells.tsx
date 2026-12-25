import { useContext } from 'react';
import { PlanningHolidayContext } from './usePlanningHolidays';
import './planningHolidayCells.css';

export function PlanningHolidayCells() {
  const holidays = useContext(PlanningHolidayContext);
  if (!holidays) return null;

  return holidays.dates.map(({ date, column }) => (
    <span key={date} className="planning-holiday-cell" data-holiday-date={date}
      aria-hidden="true" style={{ gridColumn: `${column} / span 1` }} />
  ));
}
