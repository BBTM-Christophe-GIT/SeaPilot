import type { SupabaseClient } from '@supabase/supabase-js';
import { BookOpen, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { RenderTask } from 'pdfjs-dist';
import { AppDialog } from '../../components/AppDialog';
import type { FleetFuelTank } from './seaOperationFleetFuelQuery';
import { fetchTankStabilityPage } from './seaOperationTankStability';
import './seaOperationTankStabilityDialog.css';

type StabilityPreview = { url: string; label: string; sourceName: string };
type PreviewResult = { preview: StabilityPreview | null } | { error: string };

async function renderSourcePage(bytes: ArrayBuffer, signal: AbortSignal): Promise<Blob> {
  const pdfjs = await import('pdfjs-dist');
  signal.throwIfAborted();
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
  const loading = pdfjs.getDocument({ data: new Uint8Array(bytes) });
  const canvas = document.createElement('canvas');
  let task: RenderTask | undefined;
  let destroyed: Promise<void> | undefined;
  const destroy = () => { destroyed ??= loading.destroy().catch(() => undefined); return destroyed; };
  const cancel = () => { task?.cancel(); void destroy(); };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    const pdf = await loading.promise;
    signal.throwIfAborted();
    if (pdf.numPages !== 1) throw new Error('L’extrait du dossier de stabilité doit contenir une seule page.');
    const page = await pdf.getPage(1);
    signal.throwIfAborted();
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(1400 / base.width, 2000 / base.height) });
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    task = page.render({ canvas, viewport, background: '#ffffff' });
    await task.promise;
    signal.throwIfAborted();
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error('La page du dossier de stabilité ne peut pas être affichée.'));
    }, 'image/png'));
  } finally {
    signal.removeEventListener('abort', cancel);
    await destroy();
    canvas.width = 0;
    canvas.height = 0;
  }
}

export function SeaOperationTankStabilityDialog({ client, vesselId, vesselName, tank, onClose }: {
  client: SupabaseClient; vesselId: number; vesselName: string; tank: FleetFuelTank; onClose: () => void;
}) {
  const [result, setResult] = useState<PreviewResult>();
  const [retry, setRetry] = useState(0);
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let url: string | undefined;
    void (async () => {
      const source = await fetchTankStabilityPage(client, vesselId, tank, signal);
      if (!source) {
        if (!signal.aborted) setResult({ preview: null });
        return;
      }
      const image = await renderSourcePage(source.bytes, signal);
      if (signal.aborted) return;
      url = URL.createObjectURL(image);
      setResult({ preview: { url, label: source.label, sourceName: source.sourceName } });
    })().catch((error: unknown) => {
      if (!signal.aborted) setResult({ error: error instanceof Error ? error.message : 'Le dossier de stabilité est indisponible.' });
    });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [client, vesselId, tank, retry]);

  const preview = result && 'preview' in result ? result.preview : null;
  return <AppDialog title={`${vesselName} · ${tank.name}`} eyebrow="Dossier de stabilité" icon={<BookOpen size={20} aria-hidden="true" />} size="xl" onClose={onClose}>
    {!result && <p role="status">Chargement du tableau et du diagramme…</p>}
    {result && 'error' in result && <div className="so-stability-error">
      <p role="alert">{result.error}</p>
      <button type="button" className="sp-button sp-button--secondary" onClick={() => { setResult(undefined); setRetry(value => value + 1); }}>Réessayer</button>
    </div>}
    {result && 'preview' in result && !preview && <p>Aucune table de stabilité n’est associée à cette cuve parmi les dossiers accessibles.</p>}
    {preview && <figure className="so-stability-figure">
      <figcaption className="so-stability-toolbar">
        <span>{preview.sourceName} · Page {preview.label}</span>
        <button type="button" className="sp-button sp-button--secondary" aria-pressed={zoomed} onClick={() => setZoomed(value => !value)}>
          {zoomed ? <ZoomOut size={16} aria-hidden="true" /> : <ZoomIn size={16} aria-hidden="true" />} Agrandir
        </button>
      </figcaption>
      <div className="so-stability-page" data-zoomed={zoomed} tabIndex={zoomed ? 0 : undefined}>
        <img src={preview.url} alt={`Tableau et diagramme de la cuve ${tank.name}, page ${preview.label} du dossier de stabilité`} />
      </div>
    </figure>}
  </AppDialog>;
}
