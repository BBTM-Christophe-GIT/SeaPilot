import type { PersonRecord } from './peopleQueries';

const ageBands = [
  { label: 'Moins de 25 ans', maxAge: 24 },
  { label: '25–34 ans', maxAge: 34 },
  { label: '35–44 ans', maxAge: 44 },
  { label: '45–54 ans', maxAge: 54 },
  { label: '55 ans et plus', maxAge: Infinity },
] as const;

const femaleValues = new Set(['f', 'femme', 'feminin', 'female']);
const maleValues = new Set(['h', 'm', 'homme', 'masculin', 'male']);

function normalizedSex(value: string): 'men' | 'women' | 'unknownSex' {
  const key = value.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  if (femaleValues.has(key)) return 'women';
  if (maleValues.has(key)) return 'men';
  return 'unknownSex';
}

function parseDateKey(value: string): Date | null {
  const key = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
  const date = new Date(key + 'T00:00:00.000Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === key ? date : null;
}

function ageInYears(birthDate: string, reference: Date | null): number | null {
  const birth = parseDateKey(birthDate);
  if (!birth || !reference || birth > reference) return null;

  const birthdayPassed = reference.getUTCMonth() > birth.getUTCMonth()
    || (reference.getUTCMonth() === birth.getUTCMonth() && reference.getUTCDate() >= birth.getUTCDate());
  return reference.getUTCFullYear() - birth.getUTCFullYear() - (birthdayPassed ? 0 : 1);
}

export function buildHrAgePyramid(people: ReadonlyArray<Pick<PersonRecord, 'birthDate' | 'sex'>>, asOf: string) {
  const totals = { men: 0, women: 0, unknownSex: 0 };
  const bands = ageBands.map((band) => ({ ...band, men: 0, women: 0 }));
  const reference = parseDateKey(asOf);
  let unknownAge = 0;
  let unknownSexWithAge = 0;

  for (const person of people) {
    const sex = normalizedSex(person.sex);
    totals[sex] += 1;
    const age = ageInYears(person.birthDate, reference);

    if (age === null) {
      unknownAge += 1;
    } else if (sex === 'unknownSex') {
      unknownSexWithAge += 1;
    } else {
      const band = bands.find((candidate) => age <= candidate.maxAge);
      if (band) band[sex] += 1;
    }
  }

  return {
    bands: bands.reverse(),
    totals,
    unknownAge,
    unknownSexWithAge,
    population: people.length,
    maxCount: Math.max(0, ...bands.flatMap(({ men, women }) => [men, women])),
  };
}
