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

export function downloadBlob(blob: Blob, fileName: string): void {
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

function preparePngClone(cloneDocument: Document, card: HTMLElement): void {
  const view = cloneDocument.defaultView;
  if (!view) return;
  // The renderer can draw a closed disclosure's hidden content and marker.
  for (const element of card.querySelectorAll('details:not([open]), details > summary')) element.remove();

  // Resolve modern CSS colors for the version of html2canvas used by SeaPilot.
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
    // Copy computed styles to SVGs rendered as standalone images.
    if (element.namespaceURI === 'http://www.w3.org/2000/svg') {
      for (const property of svgProperties) {
        const value = computed.getPropertyValue(property);
        if (value && !value.startsWith('url(')) element.style.setProperty(property, value.replace(modernColorPattern, toRgba));
      }
    }
  }
}

export async function renderElementPng(element: HTMLElement, prepare?: (clone: HTMLElement) => void): Promise<Blob> {
  const { default: html2canvas } = await import('html2canvas');
  const canvas = await html2canvas(element, {
    backgroundColor: '#fff',
    logging: false,
    scale: 2,
    onclone: (document, clone) => {
      if (!document.defaultView) return;
      prepare?.(clone);
      preparePngClone(document, clone);
    },
  });
  return new Promise<Blob>((resolve, reject) => canvas.toBlob((result) => {
    if (result) resolve(result);
    else reject(new Error('Le PNG n’a pas pu être généré.'));
  }, 'image/png'));
}
