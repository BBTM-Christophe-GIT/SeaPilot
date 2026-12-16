import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';

interface Props {
  url: string;
  title: string;
}

// Render one page at a time. CSS fits the whole canvas to the available space,
// including when the timeline expands or the phone changes orientation.
export function FleetCertificatePdfPreview({ url, title }: Props) {
  const [document, setDocument] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [rendered, setRendered] = useState<number | null>(null);
  const [error, setError] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let active = true;
    let loading: PDFDocumentLoadingTask | undefined;
    async function openDocument() {
      // Keep PDF cancellation outside Vite's import error handler, which reloads the app.
      const pdfjs = await import('pdfjs-dist');
      if (!active) return;
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
      loading = pdfjs.getDocument({ url });
      const pdf = await loading.promise;
      if (active) setDocument(pdf);
    }
    void openDocument().catch(() => { if (active) setError(true); });
    return () => {
      active = false;
      void loading?.destroy().catch(() => undefined);
    };
  }, [url]);

  useEffect(() => {
    if (!document) return;
    let active = true;
    let task: RenderTask | undefined;
    void document.getPage(page).then(async sheet => {
      const target = canvas.current;
      if (!active || !target) return;
      const base = sheet.getViewport({ scale: 1 });
      const scale = Math.min(2048 / base.width, 2048 / base.height);
      const viewport = sheet.getViewport({ scale });
      target.width = Math.ceil(viewport.width);
      target.height = Math.ceil(viewport.height);
      task = sheet.render({ canvas: target, viewport });
      await task.promise;
      if (active) setRendered(page);
    }).catch(() => { if (active) setError(true); });
    return () => {
      active = false;
      task?.cancel();
    };
  }, [document, page]);

  const pages = document?.numPages ?? 0;
  const busy = !error && rendered !== page;
  function showPage(next: number) {
    setError(false);
    setRendered(null);
    setPage(next);
  }
  return <div className="fcx-pdf-preview" aria-busy={busy}>
    <div className="fcx-pdf-sheet">
      {busy && <span className="fcx-preview-status" role="status">Chargement de la page…</span>}
      {error && <span className="fcx-preview-status is-error" role="alert">Impossible d’afficher cette page. Ouvrez le fichier dans un nouvel onglet.</span>}
      <canvas key={page} ref={canvas} hidden={busy || error} role="img" aria-label={`${title} · Page ${page} sur ${pages}`} />
    </div>
    {pages > 1 && <div className="fcx-pdf-controls" role="group" aria-label="Pages du document">
      <button className="sp-button sp-button--secondary" type="button" aria-label="Page précédente" disabled={page === 1} onClick={() => showPage(page - 1)}><ChevronLeft size={16} /></button>
      <span aria-live="polite">Page {page} / {pages}</span>
      <button className="sp-button sp-button--secondary" type="button" aria-label="Page suivante" disabled={page === pages} onClick={() => showPage(page + 1)}><ChevronRight size={16} /></button>
    </div>}
  </div>;
}
