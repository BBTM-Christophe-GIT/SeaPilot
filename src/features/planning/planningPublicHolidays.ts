import { addPlanningDays } from './planningDates';

function supportedYear(year: number): boolean {
  return Number.isInteger(year) && year >= 1900 && year <= 2100;
}

// Gregorian Easter, shared by the leave counters and the visible calendar.
function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = (h + l - 7 * m + 114) % 31 + 1;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** National holidays in mainland France, excluding local exceptions.
 * Reference: https://www.service-public.gouv.fr/particuliers/vosdroits/F2405 (cas général).
 */
export function planningPublicHolidaysForYear(year: number): ReadonlyMap<string, string> {
  if (!supportedYear(year)) throw new Error('Année de compteur invalide.');
  const easter = easterSunday(year);
  const holidays = new Map([
    [`${year}-01-01`, 'Jour de l’An'],
    [`${year}-05-01`, 'Fête du Travail'],
    [`${year}-05-08`, 'Victoire de 1945'],
    [`${year}-07-14`, 'Fête nationale'],
    [`${year}-08-15`, 'Assomption'],
    [`${year}-11-01`, 'Toussaint'],
    [`${year}-11-11`, 'Armistice de 1918'],
    [`${year}-12-25`, 'Noël'],
    [addPlanningDays(easter, 1), 'Lundi de Pâques'],
  ]);
  // Ascension can coincide with 1 or 8 May. Keep both names on a single date.
  const ascension = addPlanningDays(easter, 39);
  const sameDay = holidays.get(ascension);
  holidays.set(ascension, sameDay ? `${sameDay} · Ascension` : 'Ascension');
  holidays.set(addPlanningDays(easter, 50), 'Lundi de Pentecôte');
  return holidays;
}

/** Restrict the national calendar to the dates supplied by the grid, including weekends. */
export function planningPublicHolidays(days: readonly { date: string }[]): Map<string, string> {
  const years = new Map<number, ReadonlyMap<string, string>>();
  const visible = new Map<string, string>();
  for (const { date } of days) {
    const year = Number(date.slice(0, 4));
    if (!supportedYear(year)) continue;
    if (!years.has(year)) years.set(year, planningPublicHolidaysForYear(year));
    const label = years.get(year)?.get(date);
    if (label) visible.set(date, label);
  }
  return visible;
}
