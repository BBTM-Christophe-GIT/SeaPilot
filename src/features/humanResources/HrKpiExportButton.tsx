import { Download } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import './hrKpiExport.css';

const colorProperties = [
  'color', 'background-color', 'background-image', 'box-shadow', 'text-shadow',
  'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
];
const svgProperties = [
  'fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-dashoffset',
  'stroke-linecap', 'stroke-linejoin', 'stroke-opacity', 'font-family', 'font-size', 'font-weight',
  'text-anchor', 'dominant-baseline',
];
const modernColorPattern = /\b(?:color|hwb|lab|lch|oklab|oklch)\([^()]+\)/gu;

export function saveHrBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.hidden = true;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    URL.revokeObjectURL(url);
  }
}

function prepareCardClone(cloneDocument: Document, card: HTMLElement): void {
  const view = cloneDocument.defaultView;
  if (!view) return;
  card.dataset.hrKpiExporting = '';
  // The renderer can draw a closed disclosure's hidden content and marker.
  for (const element of card.querySelectorAll('details:not([open]), details > summary')) element.remove();

  // The browser resolves color-mix() to color(srgb ...), which html2canvas
  // 1.4 cannot parse. Convert those computed colors without changing the UI.
  const swatch = cloneDocument.createElement('canvas');
  swatch.width = swatch.height = 1;
  const context = swatch.getContext('2d', { willReadFrequently: true });
  const knownColors = new Map<string, string>();
  function toRgba(color: string): string {
    const known = knownColors.get(color);
    if (known) return known;
    if (!context) throw new Error('Conversion des couleurs PNG indisponible.');
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = color;
    context.fillRect(0, 0, 1, 1);
    const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data;
    const normalized = `rgba(${red}, ${green}, ${blue}, ${alpha / 255})`;
    knownColors.set(color, normalized);
    return normalized;
  }

  for (const element of [card, ...card.querySelectorAll<HTMLElement | SVGElement>('*')]) {
    const computed = view.getComputedStyle(element);
    for (const property of colorProperties) {
      const value = computed.getPropertyValue(property);
      const normalized = value.replace(modernColorPattern, toRgba);
      if (normalized !== value) element.style.setProperty(property, normalized);
    }

    // SVGs are rasterized as standalone images. Copy strokes and type styles
    // that would otherwise be lost when the drawing leaves this document.
    if (element.namespaceURI === 'http://www.w3.org/2000/svg') {
      for (const property of svgProperties) {
        const value = computed.getPropertyValue(property);
        if (value && !value.startsWith('url(')) element.style.setProperty(property, value.replace(modernColorPattern, toRgba));
      }
    }
  }
}

export function HrKpiExportButton({ label, fileName }: { label: string; fileName: string }) {
  const errorId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const pending = useRef(false);
  const [state, setState] = useState<'idle' | 'exporting' | 'error'>('idle');
  const accessibleLabel = `Exporter ${label} en PNG`;

  async function exportCard() {
    if (pending.current) return;
    const card = button.current?.closest<HTMLElement>('[data-hr-kpi-card]');
    if (!card) {
      setState('error');
      return;
    }

    pending.current = true;
    setState('exporting');
    try {
      const { default: html2canvas } = await import('html2canvas');
      const canvas = await html2canvas(card, {
        backgroundColor: '#fff',
        logging: false,
        scale: 2,
        onclone: prepareCardClone,
      });
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((result) => {
        if (result) resolve(result);
        else reject(new Error('Le PNG n’a pas pu être généré.'));
      }, 'image/png'));

      if (card.isConnected) saveHrBlob(blob, `${fileName}.png`);
      setState('idle');
    } catch {
      setState('error');
    } finally {
      pending.current = false;
    }
  }

  return (
    <span className="hr-kpi-export" data-html2canvas-ignore="true">
      <button
        aria-busy={state === 'exporting' || undefined}
        aria-describedby={state === 'error' ? errorId : undefined}
        aria-label={accessibleLabel}
        className="hr-kpi-export-button"
        disabled={state === 'exporting'}
        onClick={exportCard}
        ref={button}
        title={accessibleLabel}
        type="button"
      >
        <Download aria-hidden="true" size={15} />
      </button>
      {state === 'error' ? <span className="hr-kpi-export-error" id={errorId} role="alert">Export PNG impossible. Réessayez.</span> : null}
    </span>
  );
}
