import { downloadBlob } from '../../lib/elementPng';

const tokens = [
  '--sp-surface', '--sp-surface-subtle', '--sp-canvas', '--sp-heading', '--sp-muted',
  '--sp-border', '--sp-border-strong', '--sp-primary', '--sp-primary-soft',
  '--sp-success', '--sp-warning', '--sp-category-marine', '--sp-font',
] as const;

export async function exportFleetCertificateTimelinePng(
  svg: SVGSVGElement,
  title: string,
  subtitle: string,
  filename: string,
) {
  const width = Number(svg.getAttribute('width'));
  const height = Number(svg.getAttribute('height'));
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error('Les dimensions de la frise sont indisponibles.');
  }

  const header = 57;
  const fullHeight = height + header;
  const scale = Math.min(2, 4096 / width, 4096 / fullHeight, Math.sqrt(8_000_000 / (width * fullHeight)));
  const styles = getComputedStyle(svg);
  const theme = (token: typeof tokens[number]) => styles.getPropertyValue(token).trim();
  const clone = svg.cloneNode(true) as SVGSVGElement;
  for (const token of tokens) {
    const value = theme(token);
    if (value) clone.style.setProperty(token, value);
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(width * scale));
  canvas.height = Math.max(1, Math.floor(fullHeight * scale));
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('Le rendu de la frise est indisponible.');

  const source = new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(source);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('La frise ne peut pas être convertie en image.'));
      image.src = url;
    });
    context.scale(scale, scale);
    context.fillStyle = theme('--sp-surface') || '#fff';
    context.fillRect(0, 0, width, fullHeight);
    const font = theme('--sp-font') || 'sans-serif';
    context.font = `bold 17px ${font}`;
    context.fillStyle = theme('--sp-heading') || '#111827';
    context.fillText(title, 12, 24, width - 24);
    context.font = `12px ${font}`;
    context.fillStyle = theme('--sp-muted') || '#536276';
    context.fillText(subtitle, 12, 43, width - 24);
    context.drawImage(image, 0, header, width, height);
    const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob(result => {
      if (result) resolve(result);
      else reject(new Error('Le PNG de la frise ne peut pas être généré.'));
    }, 'image/png'));
    downloadBlob(png, filename);
  } finally {
    URL.revokeObjectURL(url);
  }
}
