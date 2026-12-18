import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentLoadingTask, RenderTask } from 'pdfjs-dist';
import type { DrawingSources } from './towingDrawingSources';
import { makeTowingDrawing } from './towingPlanDrawing';
import type { TowingDraft } from './towingPlanModel';

// The editor overlays the 400 × 160 mm drawing area, measured from the top left of the A3 sheet.
const pixelsPerMm = 8;
const width = 400 * pixelsPerMm;
const height = 160 * pixelsPerMm;

export function TowingLayoutPaper({ plan, assets }: { plan: TowingDraft; assets: DrawingSources }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<'pending' | 'ready' | 'error'>('pending');
  const { drawing, logo, targetImage, profileImage, targetProfileImage, secondDrawing, secondProfileImage, catalog } = assets;

  useEffect(() => {
    let active = true;
    let loading: PDFDocumentLoadingTask | undefined;
    let task: RenderTask | undefined;
    setStatus('pending');

    function release() {
      const current = loading;
      loading = undefined;
      void current?.destroy().catch(() => undefined);
    }

    async function paint() {
      const [pdfjs, data] = await Promise.all([
        import('pdfjs-dist'),
        makeTowingDrawing(plan, drawing, logo, targetImage, profileImage, catalog?.designs, targetProfileImage, secondDrawing, secondProfileImage),
      ]);
      if (!active) return;
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
      loading = pdfjs.getDocument({ data });
      const pdf = await loading.promise;
      if (!active) return;
      const page = await pdf.getPage(1);
      if (!active) return;
      const viewport = page.getViewport({
        scale: pixelsPerMm * 25.4 / 72,
        offsetX: -10 * pixelsPerMm,
        offsetY: -47 * pixelsPerMm,
      });

      // Keep the previous frame visible until the replacement finishes. A cancelled
      // PDF.js render never writes to the editor's canvas.
      const buffer = document.createElement('canvas');
      buffer.width = width;
      buffer.height = height;
      task = page.render({ canvas: buffer, viewport });
      await task.promise;
      if (!active) return;
      const context = canvas.current?.getContext('2d');
      if (!context) throw new Error('Canvas indisponible');
      context.drawImage(buffer, 0, 0);
      setStatus('ready');
    }

    const timer = window.setTimeout(() => {
      void paint().catch(() => { if (active) setStatus('error'); }).finally(release);
    }, 120);
    return () => {
      active = false;
      window.clearTimeout(timer);
      task?.cancel();
      release();
    };
  }, [plan, drawing, logo, targetImage, profileImage, catalog, targetProfileImage, secondDrawing, secondProfileImage]);

  return <>
    <canvas className="tp-layout-paper" ref={canvas} width={width} height={height}
      role="img" aria-label="Schéma du plan de remorquage" aria-busy={status === 'pending'}/>
    {status === 'error' && <p className="tp-layout-paper-error" role="alert">Impossible d’actualiser le schéma. Vérifiez les dessins des navires.</p>}
  </>;
}
