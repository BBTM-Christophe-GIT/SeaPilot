import { downloadBlob } from '../../lib/elementPng';
import type { FleetCertificateRecord } from './fleetCertificateQueries';
import { timelineMarkerBounds, type FleetCertificateTimelineRow } from './fleetCertificateTimelineModel';

const svgNamespace = 'http://www.w3.org/2000/svg';
const documentExtension = /\.(?:tar\.(?:gz|bz2|xz)|pdf|doc[xm]?|dot[xm]?|xls[xmb]?|xlt[xm]?|ppt[xm]?|pps[xm]?|od[fgpst]|rtf|txt|md|csv|tsv|jpe?g|jfif|png|gif|webp|tiff?|bmp|heic|heif|avif|svg|zip|7z|rar|tar|gz|bz2|xz|eml|msg|ics|kml|kmz|gpx|geojson|xml|json|html?|dwg|dxf)$/i;
const fileSuffix = /\.[a-z][a-z0-9]*$/i;
const maxSide = 8192;
const maxPixels = 24_000_000;
const headerHeight = 57;
const inset = 12;
const titleWidth = 220;
const lineHeight = 15;
const verticalPadding = 5;
const markerGap = 7;

export function fleetCertificatePngDocumentTitle(certificate: Pick<FleetCertificateRecord, 'documentTitle' | 'title' | 'originalFileName' | 'fileName'>) {
  const fileNames = [certificate.originalFileName, certificate.fileName].map(name => name?.trim()).filter(Boolean);
  for (const candidate of [certificate.documentTitle, certificate.title, ...fileNames]) {
    const title = candidate?.trim();
    if (!title) continue;
    const isFileName = fileNames.some(fileName => fileName?.toLowerCase() === title.toLowerCase());
    const name = title.replace(documentExtension, '');
    const clean = (isFileName && name === title ? name.replace(fileSuffix, '') : name).trimEnd();
    if (clean) return clean;
  }
  return 'Document';
}

export function wrapFleetCertificatePngLine(text: string, width: number, measure: (line: string) => number) {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (measure(next) <= width) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    for (const character of word) {
      if (line && measure(line + character) > width) {
        lines.push(line);
        line = '';
      }
      line += character;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function exportScale(width: number, height: number) {
  return Math.min(2, maxSide / width, maxSide / height, Math.sqrt(maxPixels / (width * height)));
}

type MeasuredMarker = {
  sourceX: number;
  time: number;
  title: string;
  lines: string[];
  labelOffset: number;
  rightExtent: number;
  height: number;
};
type PositionedMarker = MeasuredMarker & { x: number; y: number };

function measureRows(rows: readonly FleetCertificateTimelineRow[], measure: (text: string) => number) {
  return rows.map(row => row.markers.map(marker => {
    const title = fleetCertificatePngDocumentTitle(marker.certificate);
    const lines = wrapFleetCertificatePngLine(title, titleWidth, measure);
    const labelOffset = timelineMarkerBounds.right + 4;
    return {
      sourceX: marker.x, time: marker.time, title, lines, labelOffset,
      rightExtent: labelOffset + Math.max(0, ...lines.map(measure)),
      height: Math.max(2 * timelineMarkerBounds.halfHeight, lines.length * lineHeight),
    };
  }));
}

function placeMarkers(
  markers: MeasuredMarker[],
  position: (marker: MeasuredMarker) => number,
  top: number,
) {
  const lanes: { right: number; height: number; top: number }[] = [];
  const placements = markers.map(marker => {
    const x = position(marker);
    let lane = lanes.find(item => x - timelineMarkerBounds.left >= item.right + markerGap);
    if (!lane) {
      lane = { right: 0, height: 0, top: 0 };
      lanes.push(lane);
    }
    lane.right = x + marker.rightExtent;
    lane.height = Math.max(lane.height, marker.height);
    return { marker, x, lane };
  });
  let nextTop = top + verticalPadding;
  for (const lane of lanes) {
    lane.top = nextTop;
    nextTop += lane.height + verticalPadding;
  }
  const positioned: PositionedMarker[] = placements.map(({ marker, x, lane }) => ({ ...marker, x, y: lane.top + lane.height / 2 }));
  return {
    height: Math.max(32, nextTop - top),
    right: Math.max(0, ...lanes.map(lane => lane.right)),
    markers: positioned,
  };
}

function layoutTracks(
  rows: MeasuredMarker[][],
  firstTop: number,
  left: number,
  sourceRight: number,
  axisWidth: number,
  periodStart: number,
  periodEnd: number,
) {
  const mapX = (old: number) => left + (old - left) * axisWidth / (sourceRight - left);
  const position = (marker: MeasuredMarker) => periodEnd > periodStart
    ? left + (marker.time - periodStart) * axisWidth / (periodEnd - periodStart)
    : mapX(marker.sourceX);
  let top = firstTop;
  let right = left + axisWidth;
  const tracks = rows.map(markers => {
    const track = { top, ...placeMarkers(markers, position, top) };
    top += track.height + 4;
    right = Math.max(right, track.right);
    return track;
  });
  return { mapX, tracks, width: Math.ceil(right + inset), height: Math.ceil(top) };
}

function layoutExport(
  svg: SVGSVGElement,
  rows: readonly FleetCertificateTimelineRow[],
  measure: (text: string) => number,
) {
  const width = Number(svg.getAttribute('width'));
  const left = Number(svg.dataset.axisLeft ?? 13);
  const sourceRight = Number(svg.dataset.axisRight ?? width - 14);
  if (!Number.isFinite(width) || !Number.isFinite(left) || !Number.isFinite(sourceRight) || sourceRight <= left) {
    throw new Error('Les dimensions du calendrier sont indisponibles.');
  }
  const measuredRows = measureRows(rows, measure);
  const maxExtent = measuredRows.reduce((longest, markers) =>
    Math.max(longest, ...markers.map(marker => marker.rightExtent)), inset);
  const axisLimit = maxSide - left - maxExtent - inset;
  const baseAxis = Math.min(axisLimit, Math.max(360, sourceRight - left));
  const candidates = new Set([baseAxis, Math.min(axisLimit, baseAxis * 1.5), Math.min(axisLimit, baseAxis * 2.25), axisLimit]);
  let best: ReturnType<typeof layoutTracks> | undefined;
  let bestScale = 0;
  for (const axisWidth of candidates) {
    const layout = layoutTracks(measuredRows, rows[0]?.top ?? 17, left, sourceRight, axisWidth,
      Number(svg.dataset.axisStart), Number(svg.dataset.axisEnd));
    const scale = exportScale(layout.width, headerHeight + layout.height);
    if (scale >= 1) return { ...layout, left };
    if (scale > bestScale) {
      best = layout;
      bestScale = scale;
    }
  }
  if (!best) throw new Error('Le calendrier ne peut pas être mis en page.');
  return { ...best, left };
}

function setSvgNumber(element: Element, attribute: string, value: number) {
  element.setAttribute(attribute, String(Math.round(value * 10) / 10));
}

function addMarkerTitle(marker: SVGGElement, positioned: PositionedMarker) {
  marker.setAttribute('transform', `translate(${positioned.x.toFixed(1)} ${positioned.y.toFixed(1)})`);
  const title = marker.ownerDocument.createElementNS(svgNamespace, 'text');
  title.setAttribute('data-export-document-title', positioned.title);
  title.setAttribute('fill', 'var(--sp-heading, #111827)');
  title.setAttribute('font-size', '12');
  const firstLineY = 4 - (positioned.lines.length - 1) * lineHeight / 2;
  positioned.lines.forEach((value, index) => {
    const line = marker.ownerDocument.createElementNS(svgNamespace, 'tspan');
    setSvgNumber(line, 'x', positioned.labelOffset);
    setSvgNumber(line, 'y', firstLineY + index * lineHeight);
    line.textContent = value;
    title.append(line);
  });
  marker.append(title);
}

export function createFleetCertificateTimelineExportSvg(
  svg: SVGSVGElement,
  rows: readonly FleetCertificateTimelineRow[],
  measure: (text: string) => number,
): SVGSVGElement {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.removeAttribute('style');
  for (const token of Array.from(svg.style)) {
    if (token.startsWith('--sp-')) clone.style.setProperty(token, svg.style.getPropertyValue(token));
  }
  // Monthly counts already have their final positions. Only individual documents need label layout.
  if (svg.dataset.expiredSummary === 'true') return clone;
  const layout = layoutExport(svg, rows, measure);
  setSvgNumber(clone, 'width', layout.width);
  setSvgNumber(clone, 'height', layout.height);
  clone.setAttribute('viewBox', `0 0 ${layout.width} ${layout.height}`);

  for (const label of clone.querySelectorAll('[data-axis-label]')) {
    setSvgNumber(label, 'x', layout.mapX(Number(label.getAttribute('x'))));
  }
  for (const background of clone.querySelectorAll('[data-timeline-background]')) {
    setSvgNumber(background, 'width', layout.width);
    setSvgNumber(background, 'height', layout.height);
  }

  const tracks = clone.querySelectorAll<SVGGElement>('g[data-timeline-track]');
  if (tracks.length !== layout.tracks.length) throw new Error('Impossible d’associer les pistes aux documents.');
  tracks.forEach((track, rowIndex) => {
    const position = layout.tracks[rowIndex];
    const end = position.top + position.height;
    for (const background of track.querySelectorAll('[data-track-background]')) {
      setSvgNumber(background, 'y', position.top);
      setSvgNumber(background, 'width', layout.width - layout.left - 4);
      setSvgNumber(background, 'height', position.height);
    }
    for (const line of track.querySelectorAll('[data-track-line]')) {
      for (const key of ['x1', 'x2']) setSvgNumber(line, key, layout.mapX(Number(line.getAttribute(key))));
      setSvgNumber(line, 'y1', position.top);
      setSvgNumber(line, 'y2', end);
    }
    for (const period of track.querySelectorAll('[data-track-period]')) {
      const firstX = position.markers[0]?.x;
      const lastX = position.markers.at(-1)?.x;
      if (firstX == null || lastX == null) continue;
      setSvgNumber(period, 'x', firstX);
      setSvgNumber(period, 'y', position.markers[0].y - 4);
      setSvgNumber(period, 'width', Math.max(3, lastX - firstX));
    }
    for (const frame of track.querySelectorAll('[data-track-label-frame]')) {
      setSvgNumber(frame, 'y', position.top + 2);
      setSvgNumber(frame, 'height', position.height - 4);
    }
    for (const label of track.querySelectorAll('[data-track-label]')) {
      setSvgNumber(label, 'y', position.top + verticalPadding + timelineMarkerBounds.halfHeight + 4);
    }
    const markers = track.querySelectorAll<SVGGElement>('g[data-icon]');
    if (markers.length !== position.markers.length) throw new Error('Impossible d’associer les repères aux documents.');
    markers.forEach((marker, index) => addMarkerTitle(marker, position.markers[index]));
  });
  return clone;
}

export async function exportFleetCertificateTimelinePng(
  svg: SVGSVGElement,
  title: string,
  subtitle: string,
  filename: string,
  rows: readonly FleetCertificateTimelineRow[],
) {
  const styles = getComputedStyle(svg);
  const theme = (token: string) => styles.getPropertyValue(token).trim() || svg.style.getPropertyValue(token).trim();
  const font = theme('--sp-font') || 'sans-serif';
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('Le rendu du calendrier est indisponible.');
  context.font = `12px ${font}`;
  const clone = createFleetCertificateTimelineExportSvg(svg, rows, value => context.measureText(value).width);
  const width = Number(clone.getAttribute('width'));
  const height = Number(clone.getAttribute('height'));
  const fullHeight = headerHeight + height;
  const scale = exportScale(width, fullHeight);
  canvas.width = Math.max(1, Math.floor(width * scale));
  canvas.height = Math.max(1, Math.floor(fullHeight * scale));

  const source = new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(source);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Le calendrier ne peut pas être converti en image.'));
      image.src = url;
    });
    context.scale(scale, scale);
    context.fillStyle = theme('--sp-surface') || '#fff';
    context.fillRect(0, 0, width, fullHeight);
    context.font = `bold 17px ${font}`;
    context.fillStyle = theme('--sp-heading') || '#111827';
    context.fillText(title, inset, 24, width - 2 * inset);
    context.font = `12px ${font}`;
    context.fillStyle = theme('--sp-muted') || '#536276';
    context.fillText(subtitle, inset, 43, width - 2 * inset);
    context.drawImage(image, 0, headerHeight, width, height);
    const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob(result => {
      if (result) resolve(result);
      else reject(new Error('Le PNG du calendrier ne peut pas être généré.'));
    }, 'image/png'));
    downloadBlob(png, filename);
  } finally {
    URL.revokeObjectURL(url);
  }
}
