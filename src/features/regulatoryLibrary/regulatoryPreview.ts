import { REGULATORY_REFERENCE_TEXTS, RegulatoryDeletionConflictError, type RegulatoryText } from './regulatoryModel';
import type { RegulatoryLibraryData } from './regulatoryQueries';

// Keep demo changes across library and administration routes until the tab reloads.
let preview: RegulatoryLibraryData = { texts: REGULATORY_REFERENCE_TEXTS, reviews: [] };
export const previewRegulatoryFavorites = new Set<string>();
export const previewRegulatoryAttachments = new Map<string, File>();

export function readRegulatoryPreview(): RegulatoryLibraryData {
  return preview;
}

export function writeRegulatoryPreview(data: RegulatoryLibraryData): void {
  for (const path of previewRegulatoryAttachments.keys()) {
    if (!data.texts.some(text => text.attachment_path === path)
      && !data.reviews.some(review => review.attachment_path_snapshot === path)) previewRegulatoryAttachments.delete(path);
  }
  preview = data;
}

export function savePreviewReference(draft: import('./regulatoryModel').RegulatoryTextDraft, previous?: RegulatoryText): RegulatoryText {
  const { attachment, ...fields } = draft;
  const saved = { ...previous, ...fields, id: previous?.id ?? crypto.randomUUID(), is_primary: fields.is_primary ?? false, sort_order: fields.sort_order ?? 1000 };
  if (attachment === null) return { ...saved, attachment_name: null, attachment_path: null };
  if (!attachment) return saved;
  const path = crypto.randomUUID();
  previewRegulatoryAttachments.set(path, attachment);
  return { ...saved, attachment_path: path, attachment_name: attachment.name.trim() };
}

export function deleteRegulatoryPreviewText(text: RegulatoryText): void {
  const current = preview.texts.find((item) => item.id === text.id);
  if (!current || current.category !== text.category || current.title !== text.title || current.url !== text.url
    || current.attachment_path !== text.attachment_path) {
    throw new RegulatoryDeletionConflictError();
  }
  writeRegulatoryPreview({ texts: preview.texts.filter((item) => item.id !== text.id), reviews: preview.reviews.filter(item => item.text_id !== text.id) });
  previewRegulatoryFavorites.delete(text.id);
}
