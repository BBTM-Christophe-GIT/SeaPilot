import { useEffect, useState } from 'react';
import { addPlanningDays, planningLocalDateTimeToUtc } from '../../planning/planningDates';
import { performanceToday } from '../processPerformance';

/** Keep both the duty roster and the exercise year on the Paris calendar. */
export function useVesselDay() {
  const [day, setDay] = useState(() => performanceToday());
  useEffect(() => {
    let timer: number;
    function check() {
      window.clearTimeout(timer);
      const current = performanceToday();
      setDay(current);
      const next = planningLocalDateTimeToUtc(addPlanningDays(current, 1) + 'T00:00');
      timer = window.setTimeout(check, Math.max(1, Date.parse(next) - Date.now()));
    }
    check();
    window.addEventListener('focus', check);
    window.addEventListener('pageshow', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', check);
      window.removeEventListener('pageshow', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  return day;
}
