import type { SupabaseClient } from '@supabase/supabase-js';
import type { RegulatoryReview, RegulatoryReviewDraft, RegulatoryText, RegulatoryTextDraft } from './regulatoryModel';
import { normalizeRegulatoryUrl, RegulatoryDeletionConflictError, RegulatorySourceChangedError, validateRegulatoryReviewDraft, validateRegulatoryTextDraft } from './regulatoryModel';

export type { RegulatoryCategory, RegulatoryReview, RegulatoryReviewDraft, RegulatoryText, RegulatoryTextDraft } from './regulatoryModel';
export { RegulatorySourceChangedError } from './regulatoryModel';

export interface RegulatoryLibraryData {
  texts: RegulatoryText[];
  reviews: RegulatoryReview[];
}

const TEXT_SELECT = 'id,category,title,url,is_primary,sort_order';
const REVIEW_SELECT = 'id,text_id,reviewed_at,reviewer_name,has_updates,updates,title_snapshot,url_snapshot';
const PAGE_SIZE = 500;

function assertResult(error: { message?: string; code?: string } | null, fallback: string): void {
  if (!error) return;
  if (error.code === '42501') throw new Error('Votre profil ne permet pas cette action dans cette rubrique.');
  throw new Error(error.message || fallback);
}

async function fetchPages<T>(client: SupabaseClient, table: string, columns: string, sort: string, ascending: boolean, uniqueKey = 'id'): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const query = client.from(table).select(columns).order(sort, { ascending });
    if (sort !== uniqueKey) query.order(uniqueKey, { ascending: true });
    const { data, error } = await query.range(offset, offset + PAGE_SIZE - 1);
    assertResult(error, 'Impossible de charger la bibliothèque réglementaire.');
    const page = (data || []) as T[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

export function fetchRegulatoryTexts(client: SupabaseClient): Promise<RegulatoryText[]> {
  return fetchPages<RegulatoryText>(client, 'regulatory_texts', TEXT_SELECT, 'sort_order', true);
}

export async function fetchRegulatoryFavorites(client: SupabaseClient): Promise<Set<string>> {
  const rows = await fetchPages<{ text_id: string }>(client, 'regulatory_favorites', 'text_id', 'text_id', true, 'text_id');
  return new Set(rows.map((row) => row.text_id));
}

export async function setRegulatoryFavorite(client: SupabaseClient, textId: string, favorite: boolean): Promise<void> {
  const { data, error } = await client.rpc('set_regulatory_favorite', { p_text_id: textId, p_favorite: favorite });
  if (error || data !== favorite) throw new Error('Impossible de modifier ce favori. Réessayez.');
}

export async function fetchRegulatoryLibrary(client: SupabaseClient): Promise<RegulatoryLibraryData> {
  const [texts, reviews] = await Promise.all([
    fetchRegulatoryTexts(client),
    fetchPages<RegulatoryReview>(client, 'regulatory_reviews', REVIEW_SELECT, 'reviewed_at', false),
  ]);
  return { texts, reviews };
}

export async function deleteRegulatoryText(client: SupabaseClient, text: RegulatoryText): Promise<void> {
  const { data, error } = await client.rpc('delete_regulatory_text', {
    p_text_id: text.id, p_category: text.category, p_title: text.title, p_url: text.url,
  });
  assertResult(error, 'Impossible de supprimer ce lien.');
  if (data !== true) throw new RegulatoryDeletionConflictError();
}

export async function saveRegulatoryText(client: SupabaseClient, draft: RegulatoryTextDraft, id?: string): Promise<RegulatoryText> {
  const payload = validateRegulatoryTextDraft(draft);
  const query = id
    ? client.from('regulatory_texts').update(payload).eq('id', id)
    : client.from('regulatory_texts').insert(payload);
  const { data, error } = await query.select(TEXT_SELECT).single();
  assertResult(error, 'Impossible d’enregistrer ce lien.');
  if (!data) throw new Error('Le lien n’a pas été enregistré.');
  return data as RegulatoryText;
}

export async function recordRegulatoryReview(client: SupabaseClient, textId: string, draft: RegulatoryReviewDraft, expectedUrl: string): Promise<RegulatoryReview> {
  const payload = validateRegulatoryReviewDraft(draft);
  if (typeof expectedUrl !== 'string' || !expectedUrl) throw new RegulatorySourceChangedError();
  normalizeRegulatoryUrl(expectedUrl);
  // Preserve the exact displayed URL as a concurrency token. The database verifies it
  // while locking the source, then fills the timestamp, identity and source snapshots.
  const { data, error } = await client.from('regulatory_reviews')
    .insert({ text_id: textId, ...payload, url_snapshot: expectedUrl }).select(REVIEW_SELECT).single();
  if (error?.code === '40001') throw new RegulatorySourceChangedError();
  assertResult(error, 'Impossible d’enregistrer cette revue.');
  if (!data) throw new Error('La revue n’a pas été enregistrée.');
  return data as RegulatoryReview;
}
