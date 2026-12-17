import type { jsPDF } from 'jspdf';
import wire from './steelWire.png?inline';
import braid from './dyneema.png?inline';
import eye from './dyneemaEye.png?inline';
import hawser from './hawser.png?inline';

// Nominal diameter on the A3 sheet, independent of the actual equipment size.
// Measure the opaque strands, excluding the small transparent image margins.
// The eye's 52 px neck is the same diameter as the straight braid.
export const ropeDiameter = 1.9;
export const ropeTextures = {
  line: { src: hawser, width: 70, height: 46, strand: 40 },
  wire: { src: wire, width: 404, height: 63, strand: 60 },
  dyneema: { src: braid, width: 448, height: 61, strand: 58 },
  dyneema_eye: { src: eye, width: 744, height: 226, strand: 52 },
};

export function drawRope(doc: jsPDF, kind: 'dyneema' | 'wire' | 'line', x: number, y: number, length: number,
  custom?: { image: string; symbol: string }) {
  if (length <= 0) return;
  const texture = ropeTextures[kind];
  const src = custom?.image ?? texture.src;
  const props = custom && doc.getImageProperties(src);
  const ratio = props ? Math.max(.5, props.width / props.height) : texture.width / texture.height;
  const diameter = custom ? ropeDiameter : ropeDiameter * texture.height / texture.strand;
  const pitch = ratio * diameter;
  const top = y - diameter / 2;
  doc.saveGraphicsState().rect(x, top, length, diameter, null).clip().discardPath();
  for (let offset = 0; offset < length; offset += pitch) {
    doc.addImage(src, props?.fileType ?? 'PNG', x + offset, top, pitch, diameter, custom ? 'symbol-' + custom.symbol : kind, 'FAST');
  }
  doc.restoreGraphicsState();
}

// Align the full splice on the rope axis. Only the length is compressed on
// very short spans. The width of the neck still matches the connecting line.
export function drawEye(doc: jsPDF, x: number, y: number, span: number) {
  const { src, width, height, strand } = ropeTextures.dyneema_eye;
  const length = Math.min(span, ropeDiameter * width / strand);
  const h = ropeDiameter * height / strand;
  const start = x + span - length;
  if (start > x) drawRope(doc, 'dyneema', x, y, start - x + .12);
  doc.addImage(src, 'PNG', start, y - h / 2, length, h, 'dyneema_eye', 'FAST');
}
