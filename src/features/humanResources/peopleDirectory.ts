import type { SupabaseClient } from '@supabase/supabase-js';
import type { HrDocumentRecord, PersonRecord } from './peopleQueries';

export interface PersonAlias {
  alias_person_id: number;
  canonical_person_id: number;
}

// This company-scoped view exposes only verified pairs to office roles.
export async function fetchPersonAliases(client: SupabaseClient): Promise<PersonAlias[]> {
  const { data, error } = await client.from('planning_boarding_certificate_aliases')
    .select('alias_person_id, canonical_person_id');
  if (error) throw error;
  return data ?? [];
}

export function hrDirectoryPeople(people: PersonRecord[], documents: HrDocumentRecord[], aliases: PersonAlias[]) {
  const byId = new Map(people.map(person => [person.id, person]));
  const documented = new Set(documents.map(document => document.personId));
  const historical = new Set<number>();
  for (const { alias_person_id: id, canonical_person_id: reference } of aliases) {
    const alias = byId.get(id);
    // Keep an independently documented record reachable. Never rewrite a
    // document owner or discard an identity based on spelling alone.
    if (alias && byId.has(reference) && !alias.userId && !documented.has(id)
      && !alias.deckCertificateLabel && !alias.engineCertificateLabel) historical.add(id);
  }
  return people.filter(person => !historical.has(person.id));
}
