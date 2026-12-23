import { REGULATORY_REFERENCE_TEXTS, RegulatoryDeletionConflictError, type RegulatoryText } from './regulatoryModel';
import type { RegulatoryLibraryData } from './regulatoryQueries';

// Keep demo changes across library and administration routes until the tab reloads.
let preview: RegulatoryLibraryData = { texts: REGULATORY_REFERENCE_TEXTS, reviews: [] };
export const previewRegulatoryFavorites = new Set<string>();

export function readRegulatoryPreview(): RegulatoryLibraryData {
  return preview;
}

export function writeRegulatoryPreview(data: RegulatoryLibraryData): void {
  preview = data;
}

export function deleteRegulatoryPreviewText(text: RegulatoryText): void {
  const current = preview.texts.find((item) => item.id === text.id);
  if (!current || current.category !== text.category || current.title !== text.title || current.url !== text.url) {
    throw new RegulatoryDeletionConflictError();
  }
  preview = { ...preview, texts: preview.texts.filter((item) => item.id !== text.id) };
  previewRegulatoryFavorites.delete(text.id);
}
