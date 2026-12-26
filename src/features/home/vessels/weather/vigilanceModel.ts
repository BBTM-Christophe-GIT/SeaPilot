export interface VigilanceMap {
  issuedAt: string;
  periods: {
    zone: string;
    phenomenon: string;
    color: 'yellow' | 'orange' | 'red';
    start: string;
    end: string;
  }[];
}

export type VigilancePeriod = VigilanceMap['periods'][number];
export const VIGILANCE_MAX_AGE = 16 * 60 * 60_000;
export const VIGILANCE_URL = 'https://vigilance.meteofrance.fr/fr';
export const vigilanceColors = { yellow: 'Jaune', orange: 'Orange', red: 'Rouge' };
const priority = { yellow: 1, orange: 2, red: 3 };

export function validVigilanceMap(map: VigilanceMap, now: number) {
  const age = now - Date.parse(map?.issuedAt);
  return age >= 0 && age < VIGILANCE_MAX_AGE && Array.isArray(map.periods)
    && map.periods.every(item => item && typeof item.zone === 'string' && typeof item.phenomenon === 'string'
      && item.phenomenon.length > 0 && Object.hasOwn(vigilanceColors, item.color)
      && Date.parse(item.end) > Date.parse(item.start));
}

// An ongoing period comes first. A later escalation keeps its own time and colour.
export function vigilancePeriods(map: VigilanceMap, now: number) {
  return map.periods.filter(period => Date.parse(period.end) > now).sort((a, b) => {
    const startA = Date.parse(a.start), startB = Date.parse(b.start);
    return Number(startA > now) - Number(startB > now) || priority[b.color] - priority[a.color]
      || startA - startB || a.phenomenon.localeCompare(b.phenomenon, 'fr');
  });
}
