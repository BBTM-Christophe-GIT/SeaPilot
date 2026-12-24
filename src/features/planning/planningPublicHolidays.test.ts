import { describe, expect, it } from 'vitest';
import { addPlanningDays } from './planningDates';
import { planningPublicHolidays } from './planningPublicHolidays';

function daysOfYear(year: number) {
  const days = [];
  for (let date = `${year}-01-01`; date <= `${year}-12-31`; date = addPlanningDays(date, 1)) days.push({ date });
  return days;
}

describe('Metropolitan French public holidays in Planning', () => {
  // Official date fixtures: https://calendrier.api.gouv.fr/jours-feries/metropole/2026.json
  it('labels exactly the national calendar, including weekends and excluding local holidays', () => {
    expect(Object.fromEntries(planningPublicHolidays(daysOfYear(2026)))).toEqual({
      '2026-01-01': 'Jour de l’An',
      '2026-04-06': 'Lundi de Pâques',
      '2026-05-01': 'Fête du Travail',
      '2026-05-08': 'Victoire de 1945',
      '2026-05-14': 'Ascension',
      '2026-05-25': 'Lundi de Pentecôte',
      '2026-07-14': 'Fête nationale',
      '2026-08-15': 'Assomption',
      '2026-11-01': 'Toussaint',
      '2026-11-11': 'Armistice de 1918',
      '2026-12-25': 'Noël',
    });
  });

  it('uses the year of each visible date and excludes dates outside the supplied window', () => {
    const dates = ['2026-12-25', '2026-12-26', '2027-01-01', '2027-03-26', '2027-03-29', '2027-05-06', '2027-05-17'];
    expect([...planningPublicHolidays(dates.map(date => ({ date })))]).toEqual([
      ['2026-12-25', 'Noël'],
      ['2027-01-01', 'Jour de l’An'],
      ['2027-03-29', 'Lundi de Pâques'],
      ['2027-05-06', 'Ascension'],
      ['2027-05-17', 'Lundi de Pentecôte'],
    ]);
  });

  it('keeps both holidays on a single date when Ascension coincides with 1 May', () => {
    const calendar = planningPublicHolidays(daysOfYear(2008));
    expect(calendar.size).toBe(10);
    expect(calendar.get('2008-05-01')).toBe('Fête du Travail · Ascension');
  });

  it('handles empty windows, duplicate days and years beyond the planning calendar', () => {
    expect(planningPublicHolidays([]).size).toBe(0);
    expect([...planningPublicHolidays([
      { date: '1899-12-25' }, { date: '2026-05-14' }, { date: '2026-05-14' }, { date: '2101-01-01' },
    ])]).toEqual([['2026-05-14', 'Ascension']]);
  });
});
