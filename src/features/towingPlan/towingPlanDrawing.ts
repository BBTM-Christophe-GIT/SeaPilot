import type { jsPDF } from 'jspdf';
import { formatWorkingTonnes } from '../lifting/liftingModel';
import {
  bridleRotation, connectionAnchor, layoutRatios, legGeometry, profileBridleAnchor, profileInset, rail, sheetLayout, towAnchor, targetView,
  type Frame, type Lane, type Projection, type SheetLayout,
} from './towingLayout';
import { harbourTug } from './towingHarbourTug';
import { planBreaking } from './towingStrength';
import { componentLoad, swlTonnes } from './towingLoads';
import { strengthLabels } from './towingStrengthLabels';
import { drawQuay } from './towingQuay';
import { drawEye, drawRope, ropeDiameter } from './towingRopes';
import { markerLabel, symbolLabel, type SymbolDesigns } from './towingSymbolCatalog';
import { bowCurves, bowReach, bowStart } from './towingShackle';
import { bridleDescription, junctionParts, type Junction } from './towingJunction';
import {
  allMarkers, bridleAngle, bridleLimitExceeded, markerCapacity, markerDetails, planLines,
  ropeSymbols, type GearMarker, type Marker, type Point, type RopeSymbol, type SymbolKind, type TowingDraft, type TowTarget,
} from './towingPlanModel';

const ink = '#10293F';
const blue = '#005A94';
const sea = '#006F72';
const detail = '#496277';
const light = '#B8C9D3';
const paper = '#FFFFFF';
const warning = '#A82D1B';
const degrees = (value: number) => value.toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + '°';

function clean(value: string) {
  return value.replace(/[\u00a0\u202f]/g, ' ').replace(/[\u2010-\u2014]/g, '-').replace(/≈/g, 'est. ')
    .replace(/[’‘]/g, "'").replace(/[^\x20-\xff]/g, ' ').replace(/\s+/g, ' ').trim();
}

function tools(doc: jsPDF) {
  function text(value: string, x: number, y: number, size: number, bold = false, color = ink, align: 'left' | 'center' | 'right' = 'left', max = 0) {
    doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size).setTextColor(color);
    let label = clean(value);
    if (max && doc.getTextWidth(label) > max) {
      doc.setFontSize(Math.max(6, size * max / doc.getTextWidth(label)));
      if (doc.getTextWidth(label) > max + .01) {
        label = doc.splitTextToSize(label, max - 2)[0] + '...';
      }
    }
    doc.text(label, x, y, { align });
  }
  function line(x: number, y: number, x2: number, y2: number, width = .25, color = light) {
    doc.setDrawColor(color).setLineWidth(width).line(x, y, x2, y2);
  }
  function fill(x: number, y: number, w: number, h: number, color: string) {
    doc.setFillColor(color).rect(x, y, w, h, 'F');
  }
  function box(x: number, y: number, w: number, h: number, width = .25, color = light) {
    doc.setLineWidth(width).setDrawColor(color).rect(x, y, w, h);
  }
  function badge(n: number, x: number, y: number, r: number, solid = false) {
    doc.setFillColor(solid ? blue : paper).setDrawColor(blue).setLineWidth(.48).circle(x, y, r, 'FD');
    text(String(n).padStart(2, '0'), x, y + r * .27, r * 2.12, true, solid ? paper : blue, 'center');
  }
  return { text, line, fill, box, badge };
}

// The attachment points are also the centres of the three bores.
function plateGeometry(cx: number, y: number, k: number, angle = 0) {
  const outputX = cx + 2.4 * k;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const point = (px: number, py: number): [number, number] => [
    outputX + (px - outputX) * cos - (py - y) * sin,
    y + (px - outputX) * sin + (py - y) * cos,
  ];
  return { cx, y, k, inputX: cx - 3.1 * k, offset: 2.35 * k, outputX, point, cos, sin };
}

function symbolImage(doc: jsPDF, kind: SymbolKind, image: string, cx: number, y: number, width: number, height: number) {
  const props = doc.getImageProperties(image);
  const scale = Math.min(width / props.width, height / props.height);
  const w = props.width * scale, h = props.height * scale;
  doc.setFillColor(paper).rect(cx - w / 2, y - h / 2, w, h, 'F');
  doc.addImage(image, props.fileType, cx - w / 2, y - h / 2, w, h, 'symbol-' + kind, 'FAST');
}

function drawPlate(doc: jsPDF, plate: ReturnType<typeof plateGeometry>, image?: string, profile = false) {
  const { cx, y, k, inputX, offset, outputX, point, cos, sin } = plate;
  if (profile) {
    doc.setFillColor('#DEF0F3').setDrawColor(ink).setLineWidth(.48)
      .roundedRect(cx - 5 * k, y - 1.65 * k, 11 * k, 3.3 * k, .65, .65, 'FD');
  } else if (image) doc.advancedAPI(pdf => {
    pdf.setCurrentTransformationMatrix(pdf.Matrix(cos, sin, -sin, cos, outputX, y));
    symbolImage(pdf, 'plate', image, cx + .5 * k - outputX, 0, 11 * k, 10 * k);
  });
  else doc.setFillColor('#DEF0F3').setDrawColor(ink).setLineJoin('round').setLineWidth(.6 * k)
    .triangle(...point(cx - 5 * k, y - 5 * k), ...point(cx - 5 * k, y + 5 * k), ...point(cx + 6 * k, y), 'FD').setLineJoin('miter');
  doc.setDrawColor(ink).setFillColor(paper).setLineWidth(.4 * k);
  for (const sign of profile ? [0] : [-1, 1]) doc.circle(...point(inputX, y + sign * offset), .94 * k, 'FD');
  doc.circle(outputX, y, .94 * k, 'FD');
}

const legReach = bowReach;
const outletReach = 10.4;

// The pin is centred on the bore. Its pierced head faces away from the other leg.
function shackle(doc: jsPDF, x: number, y: number, dx: number, dy: number, reach: number,
  position: 'port' | 'starboard' | 'outlet' | 'inline', image?: string) {
  const scale = reach / bowReach;
  const point = (along: number, across: number): [number, number] =>
    [x + scale * (along * dx - across * dy), y + scale * (along * dy + across * dx)];
  if (image) {
    doc.advancedAPI(pdf => {
      pdf.setCurrentTransformationMatrix(pdf.Matrix(-dx, -dy, dy, -dx, x, y));
      symbolImage(pdf, 'shackle', image, -reach / 2, 0, reach, 4.9 * scale);
    });
    doc.setDrawColor(ink).setLineWidth(.66 * scale).line(...point(0, -2.58), ...point(0, 2.58));
    return;
  }
  doc.setFillColor(paper).setDrawColor(blue).setLineWidth(.94 * scale).moveTo(...point(...bowStart));
  for (const [a, b, c, d, e, f] of bowCurves) doc.curveTo(...point(a, b), ...point(c, d), ...point(e, f));
  // Keep the plate visible through the bow.
  if (position === 'inline') doc.fillStroke();
  else doc.stroke();
  doc.setDrawColor(ink).setLineWidth(.66 * scale).line(...point(0, -2.58), ...point(0, 2.58));
  doc.setDrawColor(blue).setLineCap('round').setLineWidth(1.06 * scale);
  for (const side of [-1.84, 1.84]) doc.line(...point(-.57, side), ...point(.57, side));
  const head = position === 'port' || position === 'inline' ? 2.99 : -2.99;
  doc.setLineCap('butt').setLineWidth(.46 * scale).circle(...point(0, head), .55 * scale, 'FD');
}

// Return clearance above each item for the dot at the end of its leader.
function fitting(doc: jsPDF, symbol: SymbolKind, x: number, y: number, w: number, designs: SymbolDesigns) {
  const { line, fill } = tools(doc);
  const cx = x + w / 2;
  const k = Math.min(1, w / 13);
  const image = symbol !== 'winch' && designs[symbol]?.image;
  if (image) {
    const rope = symbol === 'wire' || symbol === 'dyneema' || symbol === 'line' || symbol === 'chain';
    if (rope) drawRope(doc, symbol === 'chain' ? 'line' : symbol, x, y, w, { image, symbol });
    else if (symbol === 'dyneema_eye') {
      const { width, height } = doc.getImageProperties(image);
      const length = Math.min(w, 7.6 * width / height);
      if (w > length) drawRope(doc, 'dyneema', x, y, w - length,
        designs.dyneema?.image ? { image: designs.dyneema.image, symbol: 'dyneema' } : undefined);
      symbolImage(doc, symbol, image, x + w - length / 2, y, length, 7.6);
    } else symbolImage(doc, symbol, image, cx, y, w, 7.6);
    return rope ? 3.4 : 5.3;
  }
  switch (symbol) {
    case 'shackle': {
      const reach = Math.min(outletReach, w * .78);
      shackle(doc, cx + reach / 2, y, -1, 0, reach, 'inline');
      return 5.2;
    }
    case 'plate':
      drawPlate(doc, plateGeometry(cx, y, k));
      return 4.6;
    case 'hook':
      fill(cx - 5.3 * k, y - .6, 9.5 * k, 1.2, paper);
      doc.setLineWidth(1.45 * k).setDrawColor(ink).setLineCap('round')
        .moveTo(cx + 3.9 * k, y).curveTo(cx + 1.6 * k, y, cx + .5 * k, y + 3.6 * k, cx - 2.1 * k, y + 3.6 * k)
        .curveTo(cx - 6.9 * k, y + 3.6 * k, cx - 6.7 * k, y - 3.7 * k, cx - 2.5 * k, y - 3.7 * k)
        .lineTo(cx - 1.5 * k, y - 3.7 * k).stroke().setLineCap('butt');
      line(cx - 1.5 * k, y - 3.7 * k, cx + 2.5 * k, y + .4 * k, .48, blue);
      doc.setFillColor(paper).setLineWidth(.85 * k).circle(cx + 4.6 * k, y, 1.6 * k, 'FD');
      return 5.4;
    case 'chain': {
      const count = Math.max(1, Math.round(w / 6));
      const step = w / count;
      for (let i = 0; i < count; i++) {
        const a = x + i * step;
        doc.setFillColor(paper).setDrawColor(ink).setLineWidth(.56)
          .roundedRect(a, y - 1.25, step, 2.5, Math.min(step / 2, 1.2), 1.2, 'FD');
        if (i) line(a - step * .29, y, a + step * .29, y, .83, detail);
      }
      return 3;
    }
    case 'line':
    case 'wire':
    case 'dyneema':
      drawRope(doc, symbol, x, y, w);
      if (symbol === 'line') {
        // Keep the pale hawser legible on white paper at whole-page zoom.
        const stroke = .13;
        const edge = (ropeDiameter - stroke) / 2;
        for (const dy of [-edge, edge]) line(x, y + dy, x + w, y + dy, stroke, detail);
      }
      return 3.4;
    case 'dyneema_eye': {
      fill(x, y - .55, w, 1.1, paper);
      drawEye(doc, x, y, w);
      return 5.3;
    }
    case 'bridle':
    case 'winch':
      return 2;
  }
}

function legend(doc: jsPDF, plan: TowingDraft, strip: boolean, designs: SymbolDesigns, profileOnly: boolean) {
  const rows = allMarkers(plan);
  const bridles = planLines(plan).filter(line => line[0].symbol === 'bridle');
  const shackleOnly = bridles.every(line => junctionParts(line).plate?.junction === 'shackle');
  const { text, box, fill, line } = tools(doc);
  const used = new Set(rows.map(row => row.symbol));
  // The bridle pictogram includes the connector.
  if (used.has('bridle')) used.delete('plate');
  for (const row of rows) {
    if (row.symbol !== 'bridle') continue;
    row.legSymbols?.slice(0, profileOnly ? 1 : 2).forEach(kind => used.add(kind));
  }
  const order: SymbolKind[] = ['bridle', 'shackle', 'plate', 'hook', 'line', 'dyneema', 'dyneema_eye', 'wire', 'chain'];
  const kinds = order.filter(kind => used.has(kind));
  if (!kinds.length) return;
  const twoColumns = kinds.length > 3;
  const leftCount = twoColumns ? Math.min(4, Math.ceil(kinds.length / 2)) : kinds.length;
  // When the line estimates are enabled, share the strip above the tables.
  const stacked = strip && plan.showStrength === true;
  const legendWidth = plan.secondTrain ? 209 : 258;
  const step = stacked ? legendWidth / kinds.length : Math.min(66, 394 / kinds.length);
  if (!strip) {
    fill(144, 231.5, 127, 6, ink);
    text('LÉGENDE DES SYMBOLES', 147, 235.3, 6.1, true, paper);
    box(144, 231.5, 127, 53.5, .26, ink);
    if (twoColumns) line(207.5, 237.5, 207.5, 285, .15);
  }
  kinds.forEach((kind, i) => {
    const right = i >= leftCount;
    const count = right ? kinds.length - leftCount : leftCount;
    const columnX = twoColumns ? 149 + (right ? 63.5 : 0) : 181;
    const x = stacked ? 13 + (i + .5) * step - 10.5 : strip ? 187 + (i - (kinds.length - 1) / 2) * step : columnX;
    const y = stacked ? 219 : strip ? 222 : 237.5 + ((right ? i - leftCount : i) + .5) * 47.5 / count;
    const image = kind !== 'winch' && designs[kind]?.image;
    if (image) {
      symbolImage(doc, kind, image, x + 10.5, y, 21, 8);
    } else if (kind === 'bridle') {
      const plate = plateGeometry(x + 15.8, y, .75);
      for (const s of profileOnly ? [0] : [-1, 1]) {
        doc.setDrawColor(sea).setLineWidth(.5).ellipse(x + 2, y + s * 3.7, 2, 1.1);
        line(x + 4, y + s * 3.7, plate.inputX, y + s * plate.offset, .56, sea);
      }
      line(plate.outputX, y, x + 21, y, .78, ink);
      if (shackleOnly) shackle(doc, plate.outputX, y, -1, 0, profileOnly ? 4.125 : 6.3, 'outlet', designs.shackle?.image);
      else drawPlate(doc, plate, undefined, profileOnly);
    } else {
      fitting(doc, kind, x, y, 21, designs);
    }
    if (stacked) text(symbolLabel(kind, designs), x + 10.5, 226.3, 7, true, ink, 'center', step - 2);
    else text(symbolLabel(kind, designs), x + (strip ? 23.5 : 26), y + .9, strip ? 7 : 8, true, ink, 'left', strip ? Math.min(23, step - 24) : 33);
  });
}

function buoyProfile(doc: jsPDF, { x, y, w }: Frame) {
  const { line } = tools(doc);
  const eye = x + w / 2;
  doc.setDrawColor(ink).setLineWidth(.62).setFillColor('#DEF0F3')
    .roundedRect(x - 2.4, y - 10.1, 4.8, 21, .6, .6, 'FD');
  doc.setFillColor(paper).setLineWidth(.9).circle(x, y - 12, 2.3, 'FD');
  // The float straddles the waterline. The connection eye stays at the
  // right-hand midpoint of the same frame used by the layout editor.
  doc.setDrawColor(sea).setLineWidth(.78).setLineJoin('round').setFillColor('#DEF0F3')
    .moveTo(x - 9, y - 6).lineTo(x + 9, y - 6).lineTo(x + 12.5, y - 3)
    .lineTo(x + 12.5, y + 3).lineTo(x + 8.5, y + 8).lineTo(x - 8.5, y + 8)
    .lineTo(x - 12.5, y + 3).lineTo(x - 12.5, y - 3).close().fillStroke().setLineJoin('miter');
  doc.setFillColor('#ACD4DE')
    .moveTo(x - 12, y + 3).lineTo(x + 12, y + 3).lineTo(x + 8.3, y + 7.6).lineTo(x - 8.3, y + 7.6).close().fill();
  for (const sign of [-1, 1]) {
    line(x + sign * 7, y - 6, x + sign * 7, y + 8, .36, sea);
    line(x + sign * 12.5, y - 2, x + sign * 7, y - 2, .36, sea);
  }
  line(x - 4.2, y - 6, x + 4.2, y - 6, 1.1, ink);
  line(x + 12.5, y, eye, y, 1.7, ink);
  doc.setDrawColor(ink).setFillColor(paper).setLineWidth(.65).circle(eye, y, 1.65, 'FD');
  doc.setLineDashPattern([4, 1.2, .7, 1.2], 0);
  line(x - 19, y + 3, x + 19, y + 3, .46, blue);
  doc.setLineDashPattern([], 0);
}

function clipHull(doc: jsPDF, { x, y, w, h, margin }: Frame) {
  if (!margin) return;
  const { top, bottom, left = 0, right = 0 } = margin;
  doc.saveGraphicsState().rect(x - w / 2 + left * w, y - h / 2 + top * h, w * (1 - left - right), h * (1 - top - bottom), null)
    .clip().discardPath();
}

// x and y always describe the centre after rotation, in A3 millimetres.
function drawTarget(doc: jsPDF, target: TowTarget, frame: Frame, profile: boolean, image?: Uint8Array) {
  const { line } = tools(doc);
  const { x, y, rotation } = frame;
  const radians = rotation * Math.PI / 180;
  const cos = Math.cos(radians), sin = Math.sin(radians);
  const point = (dx: number, dy: number): [number, number] => [x + dx * cos + dy * sin, y - dx * sin + dy * cos];
  const portrait = rotation === 90 || rotation === 270;
  const rx = 15;
  if (target.kind === 'buoy') {
    if (profile) return buoyProfile(doc, frame);
    doc.setDrawColor(sea).setLineWidth(.85).setFillColor('#DEF0F3').circle(x, y, rx, 'FD');
    doc.setFillColor(paper).setLineWidth(.45).circle(x, y, 11, 'FD').circle(x, y, 4.5, 'FD');
    for (const sign of [-1, 1]) {
      line(x + sign * 4.5, y, x + sign * 11, y, .4, sea);
      line(x, y + sign * 4.5, x, y + sign * 11, .4, sea);
      doc.circle(...point(0, sign * 13), .88, 'FD');
    }
    doc.setDrawColor(ink).setLineWidth(1).ellipse(...point(0, 0), portrait ? 1.65 : 3, portrait ? 3 : 1.65);
  } else if (image) {
    const props = doc.getImageProperties(image);
    const { w, h } = frame;
    // jsPDF rotates around the bottom left, not around the image centre.
    const [left, bottom] = point(-w / 2, h / 2);
    clipHull(doc, frame);
    doc.addImage(image, props.fileType, left, bottom - h, w, h, undefined, 'FAST', rotation);
    if (frame.margin) doc.restoreGraphicsState();
  } else {
    doc.setFillColor('#F1F6F9').setDrawColor(ink).setLineWidth(.7)
      .moveTo(...point(-24, -9)).lineTo(...point(10, -9))
      .curveTo(...point(16, -9), ...point(23, -5), ...point(24, 0))
      .curveTo(...point(23, 5), ...point(16, 9), ...point(10, 9))
      .lineTo(...point(-24, 9)).close().fillStroke();
    for (const s of [-1, 1]) {
      line(...point(-21, s * 6), ...point(10, s * 6), .4, detail);
      doc.circle(...point(13, s * 4), 1.1);
    }
    line(...point(-19, -6), ...point(-19, 6), .4, detail);
    line(...point(8, -6), ...point(8, 6), .4, detail);
  }
}

type Connector = (endY: number, key: 'single' | 'port' | 'starboard') => Point;

function material(kind?: SymbolKind): RopeSymbol | undefined {
  return ropeSymbols.find(symbol => kind === symbol);
}

// Draw a connection in its own coordinate system. Rotate the texture together
// with the segment, keeping its diameter and a single eye at the termination.
function connection(doc: jsPDF, from: Point, to: Point, symbol: RopeSymbol | undefined, designs: SymbolDesigns) {
  const dx = to.x - from.x, dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length < .01) return;
  if (!symbol) {
    // No material was specified. Continue the provisional bridle convention.
    doc.setLineDashPattern([3, 1.15], 0);
    tools(doc).line(from.x, from.y, to.x, to.y, ropeDiameter, sea);
    doc.setLineDashPattern([], 0);
    return;
  }
  doc.advancedAPI(pdf => {
    pdf.setCurrentTransformationMatrix(pdf.Matrix(dx / length, dy / length, -dy / length, dx / length, from.x, from.y));
    fitting(pdf, symbol, 0, 0, length, designs);
  });
}

function connectionPoint(doc: jsPDF, point: Point) {
  doc.setDrawColor(sea).setFillColor(paper).setLineWidth(.5).circle(point.x, point.y, 1, 'FD');
}

// A rigid fitting rarely fills its allocation. Give the unused space on
// each side to the adjacent rope, up to the actual crown and pin.
function contactEdges(doc: jsPDF, kind: SymbolKind, x: number, width: number, designs: SymbolDesigns) {
  const cx = x + width / 2;
  const image = kind !== 'winch' && designs[kind]?.image;
  if (image && !material(kind)) {
    const shape = doc.getImageProperties(image);
    const half = Math.min(width, 7.6 * shape.width / shape.height) / 2;
    return { left: cx - half, right: cx + half };
  }
  if (kind === 'shackle') {
    const half = Math.min(outletReach, width * .78) / 2;
    return { left: cx - half, right: cx + half };
  }
  const k = Math.min(1, width / 13);
  if (kind === 'plate') return { left: cx - 5 * k, right: cx + 6 * k };
  if (kind === 'hook') return { left: cx - 5.6 * k, right: cx + 6.2 * k };
  return { left: x, right: x + width };
}

function drawBridle(doc: jsPDF, parts: Junction, left: number, plate: ReturnType<typeof plateGeometry>, lane: Lane,
  designs: SymbolDesigns, connect: Connector | undefined, showAngle: boolean, profile: boolean) {
  const { text, line } = tools(doc);
  const { bridle, portPin, starboardPin } = parts;
  const { inputX, offset, y, outputX } = plate;
  const calculated = bridleAngle(bridle);
  const angle = profile ? null : lane.settings.angle ?? calculated;
  const half = lane.angle * Math.PI / 360;
  const { length, cos, sin, x: fromX, rise } = profile
    ? { length: inputX - left, cos: 1, sin: 0, x: left, rise: 0 } : legGeometry(lane, left);
  const ry = profile ? 4.2 : Math.min(4.2, (rise + offset) * .75);
  const pinReach = Math.min(legReach, length * .56);
  const pins: Array<{ hole: Point; axis: Point; sign: number }> = [];
  const legs = (profile ? [0] : [-1, 1]).map(sign => {
    const symbol = bridle.legSymbols?.[sign > 0 ? 1 : 0];
    const inset = symbol === 'chain' ? .45 : ropeDiameter / 2;
    const anchor = connect?.(y + sign * (offset + rise - inset * sin), sign > 0 ? 'starboard' : 'port');
    return { sign, symbol, inset, anchor };
  });
  const a = legs[0].anchor, b = legs[1]?.anchor;
  const rotation = a && b ? bridleRotation({ x: outputX, y }, a, b) : 0;
  const rotated = plateGeometry(plate.cx, y, plate.k, rotation);
  const { point } = rotated;
  let bridleStart = fromX, bridleTop = y - (profile ? 0 : offset) - rise - ry;
  for (const { sign, anchor, symbol, inset } of legs) {
    const pin = profile ? portPin ?? starboardPin : sign < 0 ? portPin : starboardPin;
    const color = symbol === 'line' ? detail : symbol === 'wire' || symbol === 'chain' ? ink : sea;
    const [hx, hy] = point(inputX, y + sign * offset);
    const distance = anchor ? Math.hypot(anchor.x - hx, anchor.y - hy) : 0;
    const direct = distance > 0 && angle == null;
    const axis = direct && anchor ? { x: (anchor.x - hx) / distance, y: (anchor.y - hy) / distance }
      : { x: -cos * rotated.cos - sign * sin * rotated.sin, y: -cos * rotated.sin + sign * sin * rotated.cos };
    if (pin) pins.push({ hole: { x: hx, y: hy }, axis, sign });
    const reach = pin ? pinReach : 0;
    const start = { x: hx + reach * axis.x, y: hy + reach * axis.y };
    if (anchor) {
      bridleStart = Math.min(bridleStart, anchor.x);
      bridleTop = Math.min(bridleTop, anchor.y - ry);
      if (direct) connection(doc, start, anchor, symbol, designs);
      else {
        const height = (anchor.y - hy) * rotated.cos - (anchor.x - hx) * rotated.sin;
        const run = Math.min(length, Math.max(15, height * sign / Math.max(.001, sin)));
        const join = { x: hx + run * axis.x, y: hy + run * axis.y };
        connection(doc, start, join, symbol === 'dyneema_eye' ? 'dyneema' : symbol, designs);
        connection(doc, join, anchor, symbol, designs);
      }
      connectionPoint(doc, anchor);
      continue;
    }
    const span = length - reach;
    doc.advancedAPI(pdf => {
      // Draw outwards from the shackle to the remorqué, with the eye at +X.
      pdf.setCurrentTransformationMatrix(pdf.Matrix(axis.x, axis.y, -axis.y, axis.x, start.x, start.y));
      if (symbol === 'dyneema_eye') {
        fitting(pdf, symbol, 0, 0, span, designs);
        return;
      }
      const thickness = inset * 2;
      const rx = Math.min(6, span * .22);
      const tail = span - 2 * rx - thickness / 2;
      if (symbol) {
        fitting(pdf, symbol, 0, 0, tail, designs);
      } else {
        pdf.setLineDashPattern([3, 1.15], 0);
        line(0, 0, tail, 0, thickness, sea);
        pdf.setLineDashPattern([], 0);
        line(tail - 1.15, 0, tail, 0, thickness, sea);
      }
      pdf.setLineWidth(thickness).setDrawColor(color)
        .ellipse(tail + rx, 0, rx, Math.min(ry - thickness / 2, rx * .7), 'S');
    });
  }
  if (parts.plate?.junction === 'shackle') {
    // The leg ends touch opposite sides of the bow. Pivot the shackle about
    // the pin on the outgoing line, keeping the same anchor as the plate.
    shackle(doc, outputX, y, -rotated.cos, -rotated.sin, profile ? outputX - inputX : 10.1, 'outlet', designs.shackle?.image);
  } else drawPlate(doc, rotated, designs.plate?.image, profile);
  for (const pin of pins) {
    shackle(doc, pin.hole.x, pin.hole.y, pin.axis.x, pin.axis.y, pinReach,
      pin.sign < 0 ? 'port' : 'starboard', designs.shackle?.image);
  }
  if (parts.outlet) shackle(doc, plate.outputX, y, 1, 0, outletReach, 'outlet', designs.shackle?.image);
  if (showAngle && angle !== null && sin > 0) {
    // The lines meet at a virtual apex beyond the bores. Span their actual
    // gap while keeping the arc centred on that apex, even for narrow angles.
    const color = bridleLimitExceeded(bridle) ? warning : blue;
    const ray = Math.min(13, length * .82);
    const arcX = inputX - ray * cos, arcY = offset + ray * sin;
    const radius = arcY / sin;
    doc.setDrawColor(color).setLineWidth(.48).moveTo(...point(arcX, y - arcY));
    for (let i = 1; i <= 32; i++) {
      const t = half * (i / 16 - 1);
      doc.lineTo(...point(arcX + radius * (cos - Math.cos(t)), y + radius * Math.sin(t)));
    }
    doc.stroke();
    const [labelX, labelY] = point(arcX + radius * (cos - 1) - 7, arcY < 4 ? y + offset + rise + ry + 4 : y + 1);
    if (lane.maxRise > 40 && !connect) doc.setFillColor(paper).rect(labelX - 6, labelY - 3.2, 12, 4.1, 'F');
    text(degrees(angle), labelX, labelY, 9.5, true, color, 'center', 12);
    if (lane.settings.angle != null) {
      text('Dessin ' + degrees(angle) + '  /  Calcul ' + (calculated === null ? 'indisponible' : degrees(calculated)),
        lane.start + 2, y + 7, 7.5, true, color, 'left', 62);
    }
  }
  function pinLeader(side: number) {
    const pin = pins.find(p => p.sign === side || profile);
    return pin ? { x: pin.hole.x + pin.axis.x * pinReach / 2 + side * pin.axis.y * 4.4,
      y: pin.hole.y + pin.axis.y * pinReach / 2 - side * pin.axis.x * 4.4 } : { x: inputX, y };
  }
  const [plateX, plateY] = point(plate.cx - .4, y - (parts.outlet ? 6.4 : 4.2));
  return {
    bridleStart, upperEnd: a, bridleEnd: point(inputX - (portPin || starboardPin ? pinReach * cos : 0), y)[0],
    bridleTop, port: pinLeader(-1), starboard: pinLeader(1), plateX, plateY,
  };
}

function bridleBrace(doc: jsPDF, left: number, right: number, top: number, depth: number, slope = 0) {
  const centre = (left + right) / 2;
  const h = depth / 2;
  const base = top + h;
  const start = base - slope / 2, end = base + slope / 2;
  doc.setDrawColor(blue).setLineWidth(.48).setLineJoin('round')
    .moveTo(left, start + h)
    .curveTo(left, start, left + h, start, left + 2 * h, start)
    .lineTo(centre - 2 * h, base)
    .curveTo(centre - h, base, centre - .4 * h, base, centre, top)
    .curveTo(centre + .4 * h, base, centre + h, base, centre + 2 * h, base)
    .lineTo(right - 2 * h, end)
    .curveTo(right - h, end, right, end, right, end + h)
    .stroke().setLineJoin('miter');
}

function drawTrains(doc: jsPDF, plan: TowingDraft, sheet: SheetLayout, designs: SymbolDesigns, view: Projection) {
  const { text, line, badge } = tools(doc);
  const { left, end, lanes } = view;
  const annotated = view === sheet.main;
  const detailOnly = annotated && !!(sheet.alongside || sheet.formation?.push);
  const tow = detailOnly ? undefined : view.tow;
  const paired = !!sheet.upper;
  const single = lanes.length === 1;
  let number = 1;
  lanes.forEach((lane, index) => {
    const { parts, start, y } = lane;
    const { x: winchX, y: winchY } = detailOnly ? { x: end, y } : lane.winch;
    const main = index === 0 || lane.second;
    const buoy = plan.target?.kind === 'buoy';
    const connect: Connector | undefined = tow && ((endY, key) => view.side && parts
      ? profileBridleAnchor(tow, lane.settings, y, buoy, view.center, view.span)
      : towAnchor(tow, lane.settings, key, view.side, endY, buoy, view.center, view.span));
    const hasQuay = sheet.quayFace !== undefined && !detailOnly && view.deck == null;
    const minY = hasQuay && sheet.quayAbove ? (paired ? 101 : 67) : 0;
    const compact = lanes.length === 4;
    const tagY = Math.max(minY, paired ? (single ? 105 : lane.rowY - (lanes.length === 2 ? 25 : compact ? 13 : 17))
      : y - (single ? 71 : lanes.length === 2 ? 39 : compact ? 19 : 27));
    const elbow = tagY + (paired ? 7 : single ? 14 : 9);
    const classic = !detailOnly && !paired && single && !!parts && !connect;
    if (classic) {
      doc.setLineDashPattern([3, 1, .6, 1], 0);
      line(15, y, end - 2, y, .18);
      doc.setLineDashPattern([], 0);
    }
    function leader(tagX: number, px: number, py: number, position: 'top' | 'bottom' | 'gap' | 'port' = 'top') {
      const betweenViews = position === 'gap';
      const radius = !paired && single && !detailOnly && !connect && !betweenViews ? 5.7 : compact ? 3.3 : 4.3;
      const bottom = position === 'bottom';
      const below = paired ? lane.rowY + (single ? 43 : lanes.length === 2 ? 19 : 11)
        : y + (single ? 56 : lanes.length === 2 ? 26 : 15.5);
      const top = bottom ? Math.min(below, hasQuay ? 189 : 204) : betweenViews ? 105 : tagY;
      const bend = betweenViews ? 115 : position === 'port' ? top + radius + 2.5 : elbow;
      if (bottom) line(tagX, top - radius - .3, px, py, .35, blue);
      else {
        const bendX = position === 'port' ? px : tagX;
        line(tagX, top + radius + .3, bendX, bend, .35, blue);
        line(bendX, bend, px, py, .35, blue);
      }
      doc.setFillColor(blue).circle(px, py, .84, 'F');
      badge(number++, tagX, top, radius, true);
    }
    const plate = plateGeometry(start - 5, y, 1.2);
    const lineStart = parts?.outlet ? plate.outputX + outletReach : parts?.plate?.junction ? plate.outputX : parts ? plate.cx + 7.2 : start;
    if (annotated && !single) {
      const vessel = lane.second ? plan.secondTug?.name : plan.vessel;
      const label = 'LIGNE ' + String(index + 1).padStart(2, '0') + (plan.secondTrain ? ' · ' + vessel : '');
      text(label, end - 2, y + (compact ? 6 : 9), 8, true, lane.second ? sea : detail, 'right', (end - start) * .5);
    }
    // Only selected hardware receives a number.
    const p = parts && drawBridle(doc, parts, left, plate, lane, designs, connect, annotated, view.side);
    if (annotated && parts && p) {
      // Span both legs from the eyes to the junction, before the hardware callouts.
      const radius = classic ? 5.7 : compact ? 3.3 : plan.secondTrain ? 3.8 : 4.3;
      // Keep the brace readable even for near-vertical legs.
      const braceStart = Math.max(sheet.formation?.push ? left : 14, Math.min(p.bridleStart, p.bridleEnd - (classic ? 44 : 33)));
      // When two bridles leave the same hull, follow the lower one's
      // incoming leg. A horizontal badge would otherwise cover the eye.
      const slanted = !!plan.secondTrain && lane.order > 0 && p.upperEnd && p.upperEnd.y < y - 15;
      const startX = slanted ? Math.min(p.bridleEnd - 24, p.upperEnd!.x + 3) : braceStart;
      const centre = (startX + p.bridleEnd) / 2;
      const depth = single ? 5.2 : 2.8;
      const slope = slanted ? Math.min(y - 15 - p.upperEnd!.y, (p.bridleEnd - startX) * .55) : 0;
      const limitY = slanted ? p.upperEnd!.y + slope / 2 - 7 : p.bridleTop - depth - 2;
      const badgeY = plan.secondTrain ? Math.max(54, Math.min(tagY, limitY - radius - 1)) : tagY;
      const top = Math.max(badgeY + radius + 1, slanted ? limitY : p.bridleTop - depth - 4.5);
      if (top > badgeY + radius + 2) line(centre, badgeY + radius + .3, centre, top, .35, blue);
      bridleBrace(doc, startX, p.bridleEnd, top, depth, slope);
      badge(number++, centre, badgeY, radius, true);
      // The reference image sits by the number. Preserve the measured angle and selectable hardware.
      if (designs.bridle?.image) symbolImage(doc, 'bridle', designs.bridle.image, centre - radius - 6, badgeY, 10, 7);
      // Rotate the leader tips with the hardware, leaving the numbered
      // badges in their own slots so the plate cannot overlap the outlet.
      if (parts.portPin) leader(plate.cx - (classic ? 16 : 12), p.port.x, p.port.y, 'port');
      if (parts.starboardPin) leader(p.starboard.x, p.starboard.x, p.starboard.y, 'bottom');
      if (parts.plate) leader(plate.cx, p.plateX, p.plateY);
      const limit = parts.bridle.bridle?.limit;
      if (limit != null && bridleAngle(parts.bridle) !== null) {
        const exceeded = bridleLimitExceeded(parts.bridle);
        text((exceeded ? 'Limite dépassée' : 'Limite') + ' · ' + degrees(limit), start + 2, y + 11,
          8.5, true, exceeded ? warning : detail);
      }
    }
    const { sequence, boundaries } = rail(lane, end, main);
    const free = parts?.outlet ? sequence.slice(1) : sequence;
    const edges = free.map(({ symbol }, i) => contactEdges(doc, symbol, boundaries[i], boundaries[i + 1] - boundaries[i], designs));
    const materials = free.map(row => material(row.symbol)).filter(Boolean);
    const first = materials[0], last = materials.at(-1);
    const anchor = !parts && connect?.(y, 'single');
    if (anchor) {
      connection(doc, anchor, { x: edges[0]?.left ?? start, y }, first === 'dyneema_eye' ? 'dyneema' : first, designs);
      connectionPoint(doc, anchor);
    }
    const aligned = Math.abs(winchY - y) < .001;
    const terminal = aligned ? winchX : end;
    let cursor = lineStart;
    for (const [i, edge] of edges.entries()) {
      if (material(free[i].symbol)) {
        edge.left = cursor;
        edge.right = edges[i + 1]?.left ?? terminal;
      } else if (cursor < edge.left && (i || parts)) {
        connection(doc, { x: cursor, y }, { x: edge.left, y }, undefined, designs);
      }
      cursor = edge.right;
    }
    if (cursor < terminal) connection(doc, { x: cursor, y }, { x: terminal, y }, last === 'dyneema_eye' ? 'dyneema' : last, designs);
    const terminalMaterial = last === 'dyneema_eye' && free.at(-1)?.symbol !== last ? 'dyneema' : last;
    if (!aligned) connection(doc, { x: end, y }, lane.winch, terminalMaterial, designs);
    sequence.forEach((row, i) => {
      const outlet = i === 0 && !!parts?.outlet;
      const tagX = classic ? start + (i + 1) * (end - start) / (sequence.length + 1)
        : outlet ? start + (parts.plate ? 7.6 : 6) : start + (i + .5) * (end - start) / sequence.length;
      if (outlet) {
        if (annotated) leader(tagX, plate.outputX + outletReach / 2, y - 5.2);
        return;
      }
      const slot = i - Number(!!parts?.outlet);
      const rope = material(row.symbol);
      const pos = rope ? edges[slot].left : boundaries[slot];
      const width = (rope ? edges[slot].right : boundaries[slot + 1]) - pos;
      const continuation = !aligned && slot === free.length - 1 && rope === 'dyneema_eye';
      const clearance = fitting(doc, continuation ? 'dyneema' : row.symbol, pos, y, width, designs);
      if (annotated) leader(tagX, (boundaries[slot] + boundaries[slot + 1]) / 2, y - clearance);
    });
    if (main && annotated) {
      const underHull = hasQuay && sheet.quayAbove && !!view.tug;
      if (plan.secondTrain) leader(detailOnly ? end - 1 : end + 6, winchX, winchY, underHull && lane.order === lanes.length - 1 ? 'bottom' : 'top');
      else leader(winchX, winchX, winchY, underHull ? 'bottom' : paired ? 'gap' : 'top');
    }
    else if (view.tug) doc.setFillColor(blue).circle(winchX, winchY, .84, 'F');
  });
}

const letter = (index: number) => String.fromCharCode(65 + index);

function vesselView(doc: jsPDF, plan: TowingDraft, frame: Frame, winchX: number, profile: boolean, image?: Uint8Array) {
  const { text, box, line } = tools(doc);
  const both = plan.view === 'both';
  const { x, y: center, w, h, rotation } = frame;
  const reverse = rotation === 180;
  const props = image && doc.getImageProperties(image);
  const left = x - w / 2, top = center - h / 2;
  if (image && props) {
    // A half-turn in jsPDF uses the bottom left corner as pivot.
    clipHull(doc, frame);
    doc.addImage(image, props.fileType, reverse ? left + w : left, reverse ? top - h : top,
      w, h, undefined, 'FAST', reverse ? 180 : 0);
    if (frame.margin) doc.restoreGraphicsState();
  } else {
    doc.setLineDashPattern([2, 1], 0);
    box(left, top, w, h, .3);
    doc.setLineDashPattern([], 0);
    const status = profile ? 'Vue de profil indisponible' : 'Vue de pont indisponible';
    if (plan.gear?.length) {
      // Keep the frame clear for equipment callouts until the drawing is available.
      text(status, both ? (profile ? 237 : 173) : 210, 41, 9.5, true, detail, 'center');
    } else text(status, x, center, 12, true, detail, 'center', w);
  }

  const positions = (plan.gear ?? []).map((gear, index) => {
    const x = profile ? gear.profileX : gear.x, y = profile ? gear.profileY : gear.y;
    return { label: letter(index), px: left + (reverse ? 100 - x : x) * w / 100,
      py: top + (reverse ? 100 - y : y) * h / 100 };
  }).sort((a, b) => a.px - b.px);

  // Place letters outside the vessel. Reserve free space for the winch leader.
  for (const above of [true, false]) {
    const row = positions.filter(p => (p.py < center) === above);
    const y = above ? top - 6 : top + h + 6;
    const reserveWinch = above && !(profile && both);
    const slots = Array.from({ length: 20 }, (_, i) => (plan.layout?.push ? 22 : 225) + i * 9)
      .filter(x => !reserveWinch || Math.abs(x - winchX) >= 8);
    row.forEach(({ px, py, label }, index) => {
      const remaining = row.length - index - 1;
      while (slots.length > remaining + 1 && Math.abs(slots[1] - px) < Math.abs(slots[0] - px)) slots.shift();
      const x = slots.shift()!;
      line(x, y, px, py, .32, sea);
      doc.setFillColor(sea).setLineWidth(.3).setDrawColor(paper).circle(px, py, 1.15, 'FD');
      doc.setFillColor(paper).setLineWidth(.55).setDrawColor(sea).roundedRect(x - 3, y - 3, 6, 6, .9, .9, 'FD');
      text(label, x, y + 1, 8.5, true, sea, 'center');
    });
  }
}

function inset(doc: jsPDF, scale: number | undefined, draw: () => void) {
  const { box, fill, line, text } = tools(doc);
  const { x, y, w, h, dx, dy, scale: reduction } = profileInset;
  const header = 6.5;
  fill(x, y, w, header, '#F1F6F9');
  box(x, y, w, h, .28);
  line(x, y + header, x + w, y + header, .18);
  text('Vue de profil', x + 3, y + 4.35, 8.5, true, blue);
  const caption = scale ? 'Vue réduite · Navires env. 1:' + Math.round(scale / reduction) + ' · Train hors échelle' : 'Réduction indicative';
  text(caption, x + w - 3, y + 4.35, 7.5, false, detail, 'right', w - 34);

  // jsPDF uses millimetres from the top left. The outer PDF transform uses
  // points from the bottom left, including for nested image and rope frames.
  const { scaleFactor, pageSize } = doc.internal;
  doc.saveGraphicsState();
  try {
    doc.setCurrentTransformationMatrix(doc.Matrix(reduction, 0, 0, reduction,
      dx * scaleFactor, (pageSize.getHeight() * (1 - reduction) - dy) * scaleFactor));
    draw();
  } finally {
    doc.restoreGraphicsState();
  }
}

// At berth the space between hulls is too narrow for numbered fittings.
// Project the connections on the hulls and dimension the assembly separately.
function alongsideLinks(doc: jsPDF, view: Projection, designs: SymbolDesigns, secondOnly: boolean) {
  const tow = view.tow;
  if (!tow) return;
  for (const lane of view.lanes) {
    if (secondOnly && !lane.second) continue;
    const { winch, parts } = lane;
    const anchor = (key: 'port' | 'starboard' | 'single') => connectionAnchor(tow, view, lane, key, false);
    const rope = lane.rows.map(row => material(row.symbol)).find(Boolean);
    let outlet = anchor('single');
    let axis = 0;
    if (parts && view.side) {
      const point = profileBridleAnchor(tow, lane.settings, lane.y, false, view.center, view.span);
      outlet = { x: (winch.x + point.x) / 2, y: (winch.y + point.y) / 2 };
      axis = Math.atan2(winch.y - point.y, winch.x - point.x);
      connection(doc, outlet, point, parts.bridle.legSymbols?.[0], designs);
      connectionPoint(doc, point);
    } else if (parts) {
      const a = anchor('port'), b = anchor('starboard');
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      // Keep the plate on the perpendicular bisector as the user drags
      // either anchor. The separate detail carries the exact included angle.
      const distance = Math.hypot(b.x - a.x, b.y - a.y);
      if (distance > .01) {
        const nx = (a.y - b.y) / distance, ny = (b.x - a.x) / distance;
        const gap = (winch.x - mid.x) * nx + (winch.y - mid.y) * ny;
        const rise = distance / (2 * Math.tan(lane.angle * Math.PI / 360));
        const height = Math.sign(gap) * Math.min(rise, Math.abs(gap) * .75);
        outlet = { x: mid.x + height * nx, y: mid.y + height * ny };
      } else outlet = mid;
      axis = Math.atan2(outlet.y - mid.y, outlet.x - mid.x);
      connection(doc, outlet, a, parts.bridle.legSymbols?.[0], designs);
      connection(doc, outlet, b, parts.bridle.legSymbols?.[1], designs);
      connectionPoint(doc, a);
      connectionPoint(doc, b);
    }
    connection(doc, outlet, winch, rope, designs);
    if (parts) {
      const dx = Math.cos(axis), dy = Math.sin(axis);
      const x = outlet.x - dx, y = outlet.y - dy;
      if (parts.plate?.junction === 'shackle') {
        shackle(doc, outlet.x + 2 * dx, outlet.y + 2 * dy, -dx, -dy, 4.5, 'inline', designs.shackle?.image);
      } else if (view.side) doc.setFillColor(paper).setDrawColor(ink).setLineWidth(.38)
        .roundedRect(outlet.x - 2, outlet.y - .9, 4, 1.8, .35, .35, 'FD');
      else doc.setFillColor(paper).setDrawColor(ink).setLineWidth(.38)
        .triangle(x - 1.8 * dy, y + 1.8 * dx, x + 1.8 * dy, y - 1.8 * dx, x + 3.3 * dx, y + 3.3 * dy, 'FD');
    } else connectionPoint(doc, outlet);
    connectionPoint(doc, winch);
  }
}

function diagram(doc: jsPDF, plan: TowingDraft, sheet: SheetLayout, designs: SymbolDesigns, drawing?: Uint8Array,
  targetImage?: Uint8Array, profileImage?: Uint8Array, targetProfileImage?: Uint8Array,
  secondDrawing?: Uint8Array, secondProfileImage?: Uint8Array) {
  const { text, line } = tools(doc);
  const { tug, tow, towSide, side, left, right, main, upper } = sheet;
  function projection(view: Projection) {
    drawQuay(doc, plan, sheet, view);
    if (view.tug) vesselView(doc, plan, view.tug, view.lanes[0].winch.x, view.profile, view.profile ? profileImage : drawing);
    if (plan.target && view.tow) drawTarget(doc, plan.target, view.tow, view.side, view.side ? targetProfileImage : targetImage);
    if (view.second && plan.secondTug) {
      const secondImage = view.profile ? secondProfileImage : secondDrawing;
      const frame = view.second;
      if (secondImage) {
        const { x, y, w, h, rotation } = frame;
        const reverse = rotation === 180;
        clipHull(doc, frame);
        doc.addImage(secondImage, doc.getImageProperties(secondImage).fileType,
          x + (reverse ? w : -w) / 2, y - (reverse ? 1.5 : .5) * h, w, h, undefined, 'FAST', rotation);
        if (frame.margin) doc.restoreGraphicsState();
      } else harbourTug(doc, frame, view.profile);
      const label = plan.secondTug.name;
      doc.setFont('helvetica', 'bold').setFontSize(8);
      const width = Math.min(doc.getTextWidth(label) + 4, frame.w * .94);
      const anchor = plan.secondTrain && view.lanes.at(-1)?.winch;
      const pos = anchor ? frame.y + (anchor.y > frame.y ? -.27 : .27) * frame.h + 1 : frame.y + Math.min(3, frame.h * .24);
      if (width > 5 && frame.h > 4 && (!plan.secondTrain || !view.profile)) {
        doc.setFillColor(paper).rect(frame.x - width / 2, pos - 2.8, width, 3.5, 'F');
        text(label, frame.x, pos, 8, true, blue, 'center', width - 2);
      }
    }
    if (!sheet.formation?.push || view === main) drawTrains(doc, plan, sheet, designs, view);
    if (sheet.alongside && view === main) alongsideLinks(doc, view, designs, false);
    if (sheet.formation?.push && plan.secondTrain) alongsideLinks(doc, view, designs, true);
  }
  if (upper) inset(doc, sheet.scale, () => projection(upper));
  projection(main);
  function caption(label: string, center: number, start: number, end: number) {
    text(label, center, 212, 9.5, true, detail, 'center');
    const gap = doc.getTextWidth(label) / 2 + 5;
    if (center - gap > start) line(start, 211, center - gap, 211);
    if (center + gap < end) line(center + gap, 211, end, 211);
  }
  if (sheet.formation?.push && plan.target && tow) {
    line(241, 51, 241, 203, .25);
    caption('DÉTAIL DU TRAIN DE REMORQUE', 324, 247, 405);
    const { contact, gapM } = sheet.formation.push;
    const clearance = contact ? 'AU CONTACT' : 'ÉCART ' + gapM.toLocaleString('fr-FR') + ' m';
    text(plan.vessel + ' EN POUSSEUR  /  ' + clearance + '  /  ' + plan.target.name, 125, 212, 9.5, true, ink, 'center', 218);
    return;
  }
  if (sheet.alongside && plan.target && tow) {
    line(186, 51, 186, 203, .25);
    caption('DÉTAIL DU TRAIN DE REMORQUE', 98, 15, 179);
    const sideLabel = sheet.alongside.side === 'port' ? 'BÂBORD' : 'TRIBORD';
    text(plan.vessel + ' À COUPLE À ' + sideLabel + ' DE ' + plan.target.name, 300, 212, 9.5, true, ink, 'center', 205);
    return;
  }
  if (plan.target && tow) {
    const { name, kind } = plan.target;
    const differentViews = kind === 'towed' && targetView(plan) !== (plan.view ?? 'plan');
    const label = differentViews ? name + (towSide ? ' · PROFIL ET PLAN' : side ? ' · PROFIL' : ' · VUE EN PLAN') : name;
    text(label, tow.x, 212, 9.5, true, ink, 'center', Math.max(12, 2 * Math.min(tow.x - 12, left - tow.x + 7)));
  }
  caption('TRAIN DE REMORQUE', (left + right) / 2, plan.target ? left : 16, right - 10);
  if (plan.secondTrain && plan.secondTug && main.second) {
    const names = [plan.vessel, plan.secondTug.name];
    if (main.second.y < tug.y) names.reverse();
    text(names.join('  /  '), (right + 405) / 2, 212, 9.5, true, detail, 'center', 403 - right);
  } else caption(plan.vessel, tug.x, right + 2, 403);
}

function lineEstimates(doc: jsPDF, plan: TowingDraft) {
  const { text, fill, line } = tools(doc);
  const results = strengthLabels(plan);
  const dual = !!plan.secondTrain;
  const x = dual ? 227 : 276;
  const width = 407 - x;
  const columns = dual ? 2 : 1;
  const bottom = dual ? 226.8 : 230;
  const rowH = (bottom - 219.8) / Math.ceil(results.length / columns);
  const cellW = width / columns;
  fill(x, 215.2, width, bottom - 215.2, '#F1F6F9');
  line(x, 215.2, 407, 215.2, .35, blue);
  text('RUPTURE ESTIMÉE · TRACTION STATIQUE ÉQUILIBRÉE', x + 1.5, 218.5, 7.3, true, blue, 'left', 67);
  text('Hors poussée, treuil et points fixes · Valeur non certifiée', 405.5, 218.5, 6.5, false, detail, 'right', width - 73);
  if (dual) line(x + cellW, 219.8, x + cellW, bottom - .5, .15);
  results.forEach(({ line: label, value, note }, i) => {
    const left = x + (i % columns) * cellW;
    const y = 219.8 + (Math.floor(i / columns) + .5) * rowH + .8;
    text(label + ' · ' + value, left + 1.5, y, 7.5, true, ink, 'left', 33);
    text(note, left + 36, y, 7, false, detail, 'left', cellW - 37.5);
  });
}

function printedCapacity(row: Marker) {
  const label = markerCapacity(row);
  if (!label.startsWith('≈ ') || row.symbol === 'winch') return label;
  const { estimatedCapacity } = componentLoad(row, row.capacity ? undefined : row.items[0]);
  return label.replace(/^≈ /, estimatedCapacity ? 'est. ' : 'arr. ');
}

function schedule(doc: jsPDF, trains: Marker[][], designs: SymbolDesigns,
  x = 276, width = 131, offset = 0, vessel?: string) {
  const { text, line, fill, box } = tools(doc);
  // Keep the bridle of each individual line, including additional lines.
  const rows = trains.flatMap(train => train.map(row => ({ row, bridle: train[0].symbol === 'bridle' ? train[0] : undefined })));
  const height = 53.5, right = x + width, bottom = 285;
  const top = bottom - height, header = 6;
  if (vessel) text('TRAIN DE REMORQUE  /  ' + vessel, x, top - 1.4, 7.7, true, offset ? sea : blue, 'left', width);
  const rowH = (height - header) / rows.length;
  const cols = [x, x + 9, x + 25, right - 54, right - 38, right - 18, right];
  const centerX = (n: number) => (cols[n] + cols[n + 1]) / 2;
  const labelX = cols[2] + 1.5;
  const labelWidth = cols[3] - labelX - 1.5;
  fill(x, top, width, header, offset ? sea : ink);
  ['REP.', 'N° REGISTRE', 'DÉSIGNATION', 'CMU / SWL', 'CMR / MBL', 'LONGUEUR'].forEach((label, index) =>
    text(label, index === 2 ? labelX : centerX(index), top + 3.8, 6.1, true, paper, index === 2 ? 'left' : 'center'));
  let estimates = false;
  rows.forEach(({ row, bridle: lineBridle }, i) => {
    const y = top + header + i * rowH, center = y + rowH / 2;
    if (i % 2) fill(x, y, width, rowH, '#F1F6F9');
    line(x, y, right, y, .15);
    const size = rowH < 6 ? 6.2 : 7.4;
    // Keep references and working loads in the same order, one item per line.
    function cell(column: number, values: string[]) {
      const ref = column === 1;
      values.forEach((value, j) => {
        const offset = values.length > 1 ? (j ? 1.85 : -.4) : .8;
        text(value || '-', centerX(column), center + offset, size, ref, ref ? blue : ink, 'center', cols[column + 1] - cols[column] - 1.5);
      });
    }
    const label = row.symbol === 'bridle' ? bridleDescription(row, designs) : markerDetails(row);
    text(String(offset + i + 1).padStart(2, '0'), centerX(0), center + .8, size, true, blue, 'center');
    cell(1, row.items.length ? row.items.map(item => item.reference) : [row.symbol === 'winch' ? 'Fixe' : '-']);
    doc.setFont('helvetica', 'normal').setFontSize(6.1);
    const lines: string[] = label ? doc.splitTextToSize(clean(label), labelWidth) : [];
    const wrap = lines.length > 1 && rowH > 7.5;
    text(markerLabel(row, designs) || '-', labelX, center + (wrap ? -1.6 : label ? -.4 : .8), size, true, ink, 'left', labelWidth);
    if (wrap) {
      text(lines[0], labelX, center + .8, 6.1, false, detail);
      text(lines.slice(1).join(' '), labelX, center + 3.05, 6.1, false, detail, 'left', labelWidth);
    } else if (label) text(label, labelX, center + 1.85, 6.1, false, detail, 'left', labelWidth);
    const capacities = row.items.length === 2 && !row.capacity
      ? row.items.map(item => printedCapacity({ ...row, items: [item] })) : [printedCapacity(row)];
    cell(3, capacities);
    // The projected bridle load belongs to the assembly. A winch brake setting
    // is not a breaking load, even if it is written in the same units.
    const breaking = row.symbol === 'winch' ? ['-'] : row.items.length === 2 && !row.breaking && row.symbol !== 'bridle'
      ? row.items.map(item => planBreaking({ ...row, items: [item] }, lineBridle)) : [planBreaking(row, lineBridle)];
    if ([...capacities, ...breaking].some(value => /^(est\.|arr\.|≈|<)/i.test(value))) estimates = true;
    cell(4, breaking);
    const metres = (n?: number) => n ? n.toLocaleString('fr-FR', { maximumFractionDigits: 4 }) + ' m' : '';
    const bridle = row.symbol === 'bridle' ? row.bridle : undefined;
    if (bridle?.port && bridle.starboard) {
      cell(5, bridle.port === bridle.starboard ? ['2 × ' + metres(bridle.port)] : [metres(bridle.port), metres(bridle.starboard)]);
    } else cell(5, [metres(row.lengthM)]);
  });
  for (const xx of cols.slice(1, -1)) line(xx, top + header, xx, bottom, .15);
  box(x, top, width, height, .26, ink);
  return estimates;
}

function gearSchedule(doc: jsPDF, gear: GearMarker[], compact: boolean) {
  const { text, box, fill, line } = tools(doc);
  const x = compact ? 109 : 144;
  const width = compact ? 79 : 127;
  const divider = x + (compact ? 39 : 55);
  const right = x + width;
  const rowH = 47.5 / gear.length;
  const size = rowH < 6 ? 6.2 : 7.4;
  fill(x, 231.5, width, 6, sea);
  text('REP.', x + 5, 235.3, 6.1, true, paper, 'center');
  text(compact ? 'ÉQUIPEMENTS FIXES' : 'ÉQUIPEMENTS FIXES DU NAVIRE', x + 12, 235.3, 6.1, true, paper, 'left', divider - x - 13);
  text(compact ? 'DÉTAILS' : 'CARACTÉRISTIQUES', divider + 2, 235.3, 6.1, true, paper);
  text('CMU', right - 10, 235.3, 6.1, true, paper, 'center');
  let rounded = false;
  gear.forEach(({ name, details, swl }, index) => {
    const top = 237.5 + index * rowH, y = top + rowH / 2 + .8;
    if (index % 2) fill(x, top, width, rowH, '#F1F6F9');
    line(x, top, right, top, .15);
    text(letter(index), x + 5, y, size, true, sea, 'center');
    text(name, x + 12, y, size, true, ink, 'left', divider - x - 14);
    text(details || '-', divider + 2, y, size, false, detail, 'left', right - divider - 23);
    // Vessel equipment is free text. Only a value with an explicit tonne unit can be rounded.
    const tonnes = /t\s*$/.test(swl) ? swlTonnes(swl) : undefined;
    const displayed = formatWorkingTonnes(tonnes, false);
    rounded ||= /^[≈<]/.test(displayed);
    text(displayed.replace(/^≈ /, 'arr. ') || swl || '-', right - 10, y, size, false, ink, 'center', 17);
  });
  for (const xx of [x + 10, divider, right - 20]) line(xx, 237.5, xx, 285, .15);
  box(x, 231.5, width, 53.5, .26, sea);
  return rounded;
}

export async function makeTowingDrawing(plan: TowingDraft, drawing?: Uint8Array, logo?: Uint8Array,
  targetImage?: Uint8Array, profileImage?: Uint8Array, designs: SymbolDesigns = {}, targetProfileImage?: Uint8Array,
  secondDrawing?: Uint8Array, secondProfileImage?: Uint8Array) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ format: 'a3', orientation: 'landscape', unit: 'mm', compress: true, putOnlyUsedFonts: true });
  doc.setProperties({ title: plan.vessel + ' - ' + plan.title, creator: 'SeaPilot', subject: 'Plan de remorquage' });
  const { text, line, box, fill } = tools(doc);
  box(8, 8, 404, 281, .4, ink);
  fill(8, 8, 2.1, 24, blue);
  text(plan.title, 16, 23.2, 25, true, ink, 'left', 248);
  text(plan.vessel, 400, plan.secondTug ? 20 : 23.2, plan.secondTug ? 20 : 24, true, blue, 'right', 120);
  if (plan.secondTug) {
    const schematic = plan.secondTug.kind === 'generic' || (plan.view !== 'profile' && !secondDrawing)
      || (plan.view && plan.view !== 'plan' && !secondProfileImage);
    text('2e REMORQUEUR  /  ' + plan.secondTug.name + (schematic ? ' · SCHÉMA' : ''), 400, 27, 10, true, detail, 'right', 120);
  }
  line(8, 32, 412, 32, .42, ink);
  text('01    /    DISPOSITION GÉNÉRALE', 16, 41, 10.2, true, blue);
  const target = plan.target;
  if (target?.kind === 'towed' && target.automatic) {
    const projection = targetView(plan);
    const deck = projection !== 'profile' && !target.path;
    const side = projection !== 'plan' && !target.profilePath;
    if (deck || side) {
      const { length, breadth, draft, bow, spud } = target.automatic;
      const metres = (m: number) => m.toLocaleString('fr-FR') + ' m';
      const views = deck && side ? 'PLAN ET PROFIL' : deck ? 'PLAN' : 'PROFIL';
      const dimensions = 'L ' + metres(length) + ' · B ' + metres(breadth)
        + (side ? ' · TE ' + (draft ? metres(draft) : 'inconnu') : '');
      const notes = [side ? 'Coque et franc-bord indicatifs' : 'Coque indicative',
        bow === null && 'Étrave non renseignée', spud === null ? 'Spuds non renseignés' : spud && 'Spuds symboliques',
        plan.layout?.targetLengthM && plan.layout.targetLengthM !== length && 'Longueur ajustée dans le plan'];
      text('REMORQUÉ · SCHÉMA AUTOMATIQUE (' + views + ') · ' + dimensions, 194, 39, 8.5, true, sea, 'center', 159);
      text(notes.filter(Boolean).join(' · '), 194, 43, 8, false, detail, 'center', 159);
    }
  }
  const docked = !!(plan.secondTug || plan.layout?.push || plan.layout?.alongside || (plan.layout?.quay && !plan.layout.quay.hidden));
  const ratios = await layoutRatios(doc, { drawing, profileImage, targetImage, targetProfileImage, secondDrawing, secondProfileImage }, docked);
  const sheet = sheetLayout(plan, ratios);
  const view = !sheet.upper && plan.view === 'profile'
    ? plan.layout?.alongside ? 'PROFILS JUXTAPOSÉS' : 'VUE DE PROFIL'
    : 'VUE EN PLAN';
  const scale = sheet.scale ? 'NAVIRES 1:' + sheet.scale + '  /  TRAIN HORS ÉCHELLE' : 'HORS ÉCHELLE';
  text(view + '     /     ' + scale, 403, 41, 9.5, true, detail, 'right');
  diagram(doc, plan, sheet, designs, drawing, targetImage, profileImage, targetProfileImage, secondDrawing, secondProfileImage);
  const compact = !!(plan.secondTrain && plan.gear?.length);
  const titleRight = compact ? 104 : 139;
  const dateDivider = (13 + titleRight) / 2;
  box(13, 231.5, titleRight - 13, 53.5, .26, ink);
  if (logo) {
    const img = doc.getImageProperties(logo);
    const k = Math.min(28 / img.width, 26 / img.height);
    doc.addImage(logo, img.fileType, 30 - img.width * k / 2, 249 - img.height * k / 2, img.width * k, img.height * k);
  } else text('BBTM', 30, 251, 16, true, ink, 'center');
  line(47, 231.5, 47, 266);
  text('REMORQUEUR', 52, 239.5, 9.3, true, detail);
  text(plan.vessel, 52, 252, 21, true, ink, 'left', titleRight - 56);
  text('BENJAMIN BON TRAVAUX MARITIMES', 52, 260, 9.3, true, detail, 'left', titleRight - 56);
  line(13, 266, titleRight, 266);
  line(dateDivider, 266, dateDivider, 285);
  const date = plan.date.split('-').reverse().join('/');
  for (const [pos, head, val] of [[18, 'CRÉATION', date], [dateDivider + 5, 'VERSION', String(plan.version).padStart(2, '0')]] as const) {
    text(head, pos, 273, 9.1, true, detail);
    text(val, pos, 280.5, 12.5, true);
  }
  legend(doc, plan, !!(plan.gear?.length || plan.secondTrain), designs, sheet.main.side);
  const roundedGear = plan.gear?.length && gearSchedule(doc, plan.gear, !!plan.secondTrain);
  if (plan.showStrength === true) lineEstimates(doc, plan);
  let hasEstimates: boolean;
  if (plan.secondTrain && plan.secondTug) {
    const first = [plan.markers, ...plan.extraLines ?? []];
    const x = plan.gear?.length ? 192 : 144;
    const width = (407 - x - 4) / 2;
    const primary = schedule(doc, first, designs, x, width, 0, plan.vessel);
    const second = schedule(doc, [plan.secondTrain], designs, x + width + 4, width, first.flat().length, plan.secondTug.name);
    hasEstimates = primary || second;
  } else hasEstimates = schedule(doc, planLines(plan), designs);
  if (hasEstimates || roundedGear) text('CMU en tonnes entières · Arr. = valeur saisie arrondie · Est. = calcul indicatif · Vérifier les données du fabricant et le montage', 407, 287.8, 6.5, true, detail, 'right');
  return new Uint8Array(doc.output('arraybuffer'));
}
