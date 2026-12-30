import type { SupabaseClient } from '@supabase/supabase-js';
import { isPlanningDate } from './planningDates';
import { formatPlanningPerson, normalizePlanningText } from './planningModel';
import type { PlanningEmploymentPeriod, PlanningHrDocumentRecord, PlanningPerson } from './planningQueries';

export interface CertificateAlias {
  alias_person_id: number;
  canonical_person_id: number;
}

export interface CertificatePerson {
  id: number;
  label: string;
  searchText: string;
  aliasPersonIds: number[];
  contracts: PlanningEmploymentPeriod[];
}

export function boardingWatchDocuments(documents: PlanningHrDocumentRecord[], person: CertificatePerson) {
  const ids = new Set([person.id, ...person.aliasPersonIds]);
  const choices = new Map<string, { id: number; title: string; issuedOn: string }>();
  for (const { id, personId, title, issuedOn } of documents) {
    if (personId === null || !ids.has(personId) || !/quart/i.test(title) || !isPlanningDate(issuedOn)) continue;
    const key = issuedOn + '|' + normalizePlanningText(title);
    if (!choices.has(key)) choices.set(key, { id, title: title.trim(), issuedOn });
  }
  return [...choices.values()].sort((a, b) => b.issuedOn.localeCompare(a.issuedOn) || a.title.localeCompare(b.title, 'fr'));
}

export async function fetchCertificateAliases(client: SupabaseClient): Promise<CertificateAlias[]> {
  const { data, error } = await client.from('planning_boarding_certificate_aliases')
    .select('alias_person_id, canonical_person_id');
  if (error) throw error;
  return data ?? [];
}

// Some former contracts were entered as a separate inactive "NOM ANCIEN"
// record. Never infer a link from a name alone, or choose between namesakes.
function archivedMatch(person: PlanningPerson, people: PlanningPerson[]) {
  const surname = person.lastName.trim();
  if (person.active || !/\s+ancien$/i.test(surname) || !isPlanningDate(person.birthDate)) return;
  const normalizedSurname = normalizePlanningText(surname.replace(/\s+ancien$/i, ''));
  const matches = people.filter(other => other.id !== person.id && other.birthDate === person.birthDate
    && normalizePlanningText(other.firstName) === normalizePlanningText(person.firstName)
    && normalizePlanningText(other.lastName) === normalizedSurname
    && (!person.sailorNumber || !other.sailorNumber
      || normalizePlanningText(other.sailorNumber) === normalizePlanningText(person.sailorNumber)));
  return matches.length === 1 ? matches[0].id : undefined;
}

export function boardingCertificatePeople(people: PlanningPerson[], aliases: CertificateAlias[]): CertificatePerson[] {
  const byId = new Map(people.map(person => [person.id, person]));
  const references = new Map(aliases.map(row => [row.alias_person_id, row.canonical_person_id]));
  const groups = new Map<number, PlanningPerson[]>();
  for (const person of byId.values()) {
    const reference = references.get(person.id) ?? archivedMatch(person, people);
    const id = reference !== undefined && byId.has(reference) ? reference : person.id;
    const group = groups.get(id) ?? [];
    if (person.id !== id) group.push(person);
    groups.set(id, group);
  }

  const counts = new Map<string, number>();
  for (const id of groups.keys()) {
    const key = normalizePlanningText(formatPlanningPerson(byId.get(id)!));
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Array.from(groups, ([id, legacy]) => {
    const person = byId.get(id)!;
    const name = formatPlanningPerson(person).trim();
    const namesake = counts.get(normalizePlanningText(name))! > 1;
    const records = [person, ...legacy];
    const contracts = new Map<string, PlanningEmploymentPeriod>();
    for (const record of records) {
      // RH / Brevets stores the full history in employment_periods. The
      // top-level fields are a fallback for records with just a hire date.
      for (const period of record.employmentPeriods?.length ? record.employmentPeriods : [record]) {
        if (isPlanningDate(period.hiredOn) && !contracts.has(period.hiredOn)) {
          contracts.set(period.hiredOn, period);
        }
      }
    }
    return {
      id,
      label: namesake ? name + ' · ' + (person.sailorNumber || 'Fiche ' + id) : name,
      aliasPersonIds: legacy.map(record => record.id),
      searchText: records.flatMap(record => [
        normalizePlanningText(formatPlanningPerson(record)), normalizePlanningText(record.sailorNumber || ''),
      ]).join(' '),
      contracts: [...contracts.values()].sort((a, b) => b.hiredOn.localeCompare(a.hiredOn)),
    };
  }).sort((a, b) => a.label.localeCompare(b.label, 'fr'));
}
