// Only these public files may be fetched by the server. An edited reference
// must never silently show the original PDF based on its ID, title or order.
export const MARITIME_PDFS = {
  160: 'https://www.mer.gouv.fr/sites/default/files/2026-08/d160-20-06-26.pdf',
  213: 'https://www.mer.gouv.fr/sites/default/files/2023-04/d213%20%2828.03.2023%29.pdf',
  214: 'https://www.mer.gouv.fr/sites/default/files/2025-07/d214-09-07-24.pdf',
  222: 'https://www.mer.gouv.fr/sites/default/files/2025-05/d222-11-04-25.pdf',
} as const;

export function regulatoryPdfSource(url: string): string {
  const [file] = url.split('#');
  const match = Object.entries(MARITIME_PDFS).find(([, source]) => source === file);
  return match ? `/api/regulatory-pdf?division=${match[0]}` : url;
}
