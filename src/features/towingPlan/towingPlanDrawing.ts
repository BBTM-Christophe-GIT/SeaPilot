import type { jsPDF } from 'jspdf';
import { drawEye, drawRope, ropeDiameter } from './towingRopes';
import { markerLabel, symbolLabel, type SymbolDesigns } from './towingSymbolCatalog';
import { bowCurves, bowReach, bowStart } from './towingShackle';
import { bridleDescription, junctionParts, type Junction } from './towingJunction';
import {
  allMarkers, bridleAngle, bridleLimitExceeded, markerBreaking, markerCapacity, markerDetails,
  type GearMarker, type Marker, type SymbolKind, type TowingDraft, type TowTarget,
} from './towingPlanModel';

const ink = '#10293F';
const blue = '#005A94';
const sea = '#006F72';
const detail = '#496277';
const light = '#B8C9D3';
const paper = '#FFFFFF';
const warning = '#A82D1B';
const mid = 134;
const trainEnd = 220;
const degrees = (value: number) => value.toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + '°';

function clean(value: string) {
  return value.replace(/[\u00a0\u202f]/g, ' ').replace(/[\u2010-\u2014]/g, '-')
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
function plateGeometry(cx: number, y: number, k: number) {
  return { cx, y, k, inputX: cx - 3.1 * k, offset: 2.35 * k, outputX: cx + 2.4 * k };
}

function symbolImage(doc: jsPDF, kind: SymbolKind, image: string, cx: number, y: number, width: number, height: number) {
  const props = doc.getImageProperties(image);
  const scale = Math.min(width / props.width, height / props.height);
  const w = props.width * scale, h = props.height * scale;
  doc.setFillColor(paper).rect(cx - w / 2, y - h / 2, w, h, 'F');
  doc.addImage(image, props.fileType, cx - w / 2, y - h / 2, w, h, 'symbol-' + kind, 'FAST');
}

function drawPlate(doc: jsPDF, { cx, y, k, inputX, offset, outputX }: ReturnType<typeof plateGeometry>, image?: string) {
  if (image) symbolImage(doc, 'plate', image, cx + .5 * k, y, 11 * k, 10 * k);
  else doc.setFillColor('#DEF0F3').setDrawColor(ink).setLineJoin('round').setLineWidth(.6 * k)
    .triangle(cx - 5 * k, y - 5 * k, cx - 5 * k, y + 5 * k, cx + 6 * k, y, 'FD').setLineJoin('miter');
  doc.setDrawColor(ink).setFillColor(paper).setLineWidth(.4 * k);
  for (const [x, dy] of [[inputX, -offset], [inputX, offset], [outputX, 0]]) doc.circle(x, y + dy, .94 * k, 'FD');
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
  // Hide the through-line only on standalone shackles. Keep the plate visible.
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
      if (w > length) drawRope(doc, 'dyneema', x, y, w - length);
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
      const count = Math.max(2, Math.round(w / 6));
      const step = w / count;
      for (let i = 0; i < count; i++) {
        const a = x + i * step;
        doc.setFillColor(paper).setDrawColor(ink).setLineWidth(.56)
          .roundedRect(a + step * .1, y - 1.25, step * .8, 2.5, 1.2, 1.2, 'FD');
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

function legend(doc: jsPDF, rows: Marker[], strip: boolean, designs: SymbolDesigns) {
  const { text, box, fill, line } = tools(doc);
  const used = new Set(rows.map(row => row.symbol));
  for (const row of rows) {
    if (row.symbol !== 'bridle') continue;
    used.add('plate'); // Also drawn when the plate has no inventory number.
    row.legSymbols?.forEach(kind => used.add(kind));
  }
  const order: SymbolKind[] = ['bridle', 'shackle', 'plate', 'hook', 'line', 'dyneema', 'dyneema_eye', 'wire', 'chain'];
  const kinds = order.filter(kind => used.has(kind));
  if (!kinds.length) return;
  const twoColumns = kinds.length > 3;
  const leftCount = twoColumns ? Math.min(4, Math.ceil(kinds.length / 2)) : kinds.length;
  const step = Math.min(66, 394 / kinds.length);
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
    const x = strip ? 187 + (i - (kinds.length - 1) / 2) * step : columnX;
    const y = strip ? 222 : 237.5 + ((right ? i - leftCount : i) + .5) * 47.5 / count;
    const image = kind !== 'winch' && designs[kind]?.image;
    if (image) {
      symbolImage(doc, kind, image, x + 10.5, y, 21, 8);
    } else if (kind === 'bridle') {
      const plate = plateGeometry(x + 15.8, y, .75);
      for (const s of [-1, 1]) {
        doc.setDrawColor(sea).setLineWidth(.5).ellipse(x + 2, y + s * 3.7, 2, 1.1);
        line(x + 4, y + s * 3.7, plate.inputX, y + s * plate.offset, .56, sea);
      }
      line(plate.outputX, y, x + 21, y, .78, ink);
      drawPlate(doc, plate);
    } else {
      line(x, y, x + 21, y, .78, ink);
      fitting(doc, kind, x, y, 21, designs);
    }
    text(symbolLabel(kind, designs), x + (strip ? 23.5 : 26), y + .9, strip ? 7 : 8, true, ink, 'left', strip ? Math.min(23, step - 24) : 33);
  });
}

// x and y always describe the centre after rotation, in A3 millimetres.
function drawTarget(doc: jsPDF, target: TowTarget, image?: Uint8Array) {
  const { line } = tools(doc);
  const { x, y, rotation } = target;
  const radians = rotation * Math.PI / 180;
  const cos = Math.cos(radians), sin = Math.sin(radians);
  const point = (dx: number, dy: number): [number, number] => [x + dx * cos + dy * sin, y - dx * sin + dy * cos];
  const portrait = rotation === 90 || rotation === 270;
  let rx = 15, ry = 15;
  if (target.kind === 'buoy') {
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
    const scale = Math.min((portrait ? 58 : 50) / props.width, (portrait ? 50 : 58) / props.height);
    const w = props.width * scale, h = props.height * scale;
    rx = (portrait ? h : w) / 2;
    ry = (portrait ? w : h) / 2;
    // jsPDF rotates around the bottom left, not around the image centre.
    const [left, bottom] = point(-w / 2, h / 2);
    doc.addImage(image, props.fileType, left, bottom - h, w, h, undefined, 'FAST', rotation);
  } else {
    rx = portrait ? 9 : 24;
    ry = portrait ? 11 : 9;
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
  // Distribute the eyes in the same order as the trains to avoid crossing leaders.
  return (endX: number, endY: number) => {
    const dy = (endY - mid) / 72 * ry;
    const dx = target.kind === 'buoy' ? Math.sqrt(rx * rx - dy * dy)
      : !image && rotation === 0 ? rx - 12 * (dy / ry) ** 2 : rx;
    line(x + dx, y + dy, endX, endY, .72, ink);
    doc.setFillColor(paper).setLineWidth(.5).circle(x + dx, y + dy, 1, 'FD');
  };
}

function drawBridle(doc: jsPDF, parts: Junction, left: number, plate: ReturnType<typeof plateGeometry>, laneCount: number,
  designs: SymbolDesigns, connect?: ReturnType<typeof drawTarget>) {
  const { text, line } = tools(doc);
  const { bridle, portPin, starboardPin } = parts;
  const { inputX, offset, y } = plate;
  const angle = bridleAngle(bridle);
  const maxRise = (laneCount === 1 ? 49 : laneCount === 2 ? 25 : 15) - offset;
  const maxRun = inputX - left;
  // Measure from each bore all the way to the end of the eye. Both the
  // splice and its extension share the same local axis, even at large angles.
  const half = angle === null ? Math.atan2(maxRise, maxRun) : angle * Math.PI / 360;
  const cos = Math.cos(half), sin = Math.sin(half);
  const length = Math.min(maxRun / cos, maxRise / sin);
  const rise = length * sin;
  const fromX = inputX - length * cos;
  const ry = Math.min(4.2, (rise + offset) * .75);
  for (const sign of [-1, 1]) {
    const eyeY = y + sign * (offset + rise);
    const pin = sign < 0 ? portPin : starboardPin;
    const symbol = bridle.legSymbols?.[sign < 0 ? 0 : 1];
    const color = symbol === 'line' ? detail : symbol === 'wire' || symbol === 'chain' ? ink : sea;
    const span = pin ? length - legReach : length;
    const inset = symbol === 'chain' ? .45 : ropeDiameter / 2;
    connect?.(fromX + inset * cos, eyeY - sign * inset * sin);
    doc.advancedAPI(pdf => {
      // Draw outwards from the shackle to the remorqué, with the eye at +X.
      pdf.setCurrentTransformationMatrix(pdf.Matrix(-cos, sign * sin, -sign * sin, -cos,
        fromX + span * cos, eyeY - sign * span * sin));
      if (symbol === 'dyneema_eye') {
        fitting(pdf, symbol, 0, 0, span, designs);
        return;
      }
      const thickness = inset * 2;
      const rx = Math.min(connect ? 4.5 : 6, span * .22);
      const tail = span - 2 * rx - thickness / 2;
      if (symbol) {
        if (symbol === 'chain') line(0, 0, tail, 0, .78, color);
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
  drawPlate(doc, plate, designs.plate?.image);
  for (const sign of [-1, 1]) {
    const holeY = y + sign * offset;
    if (sign < 0 ? portPin : starboardPin) {
      shackle(doc, inputX, holeY, -cos, sign * sin, legReach, sign < 0 ? 'port' : 'starboard', designs.shackle?.image);
    } else {
      line(inputX - 2.8 * cos, holeY + sign * 2.8 * sin, inputX - 1.15 * cos, holeY + sign * 1.15 * sin, .65, ink);
    }
  }
  if (parts.outlet) shackle(doc, plate.outputX, y, 1, 0, outletReach, 'outlet', designs.shackle?.image);
  else line(plate.outputX + 1.15, y, plate.cx + 7.2, y, .65, ink);
  if (angle !== null && sin > 0) {
    // The lines meet at a virtual apex beyond the bores. Span their actual
    // gap while keeping the arc centred on that apex, even for narrow angles.
    const color = bridleLimitExceeded(bridle) ? warning : blue;
    const ray = Math.min(13, length * .82);
    const arcX = inputX - ray * cos, arcY = offset + ray * sin;
    const radius = arcY / sin;
    doc.setDrawColor(color).setLineWidth(.48).moveTo(arcX, y - arcY);
    for (let i = 1; i <= 32; i++) {
      const t = half * (i / 16 - 1);
      doc.lineTo(arcX + radius * (cos - Math.cos(t)), y + radius * Math.sin(t));
    }
    doc.stroke();
    const labelX = arcX + radius * (cos - 1) - 7;
    const labelY = arcY < 4 ? y + offset + rise + ry + 4 : y + 1;
    if (laneCount === 1 && !connect) doc.setFillColor(paper).rect(labelX - 6, labelY - 3.2, 12, 4.1, 'F');
    text(degrees(angle), labelX, labelY, 9.5, true, color, 'center', 12);
  }
  return {
    bridleStart: fromX, bridleEnd: inputX - (portPin || starboardPin ? legReach * cos : 0),
    bridleTop: y - offset - rise - ry,
    pinX: inputX - legReach / 2 * cos + 4.4 * sin, pinOffset: offset + legReach / 2 * sin + 4.4 * cos,
    plateX: plate.cx + 1.8, plateY: y - (parts.outlet ? 6.4 : 4.2),
  };
}

function bridleBrace(doc: jsPDF, left: number, right: number, top: number, depth: number) {
  const centre = (left + right) / 2;
  const h = depth / 2;
  const base = top + h;
  doc.setDrawColor(blue).setLineWidth(.48).setLineJoin('round')
    .moveTo(left, base + h)
    .curveTo(left, base, left + h, base, left + 2 * h, base)
    .lineTo(centre - 2 * h, base)
    .curveTo(centre - h, base, centre - .4 * h, base, centre, top)
    .curveTo(centre + .4 * h, base, centre + h, base, centre + 2 * h, base)
    .lineTo(right - 2 * h, base)
    .curveTo(right - h, base, right, base, right, base + h)
    .stroke().setLineJoin('miter');
}

function drawTrains(doc: jsPDF, plan: TowingDraft, winchX: number, winchY: number, designs: SymbolDesigns, targetImage?: Uint8Array) {
  const { text, line, badge } = tools(doc);
  const connect = plan.target && drawTarget(doc, plan.target, targetImage);
  const rows = [plan.markers, ...plan.extraLines ?? []];
  const single = rows.length === 1;
  const end = plan.view === 'both' && !single ? 209 : trainEnd;
  let number = 1;
  rows.forEach((markers, index) => {
    const main = index === 0;
    const y = mid + (index - (rows.length - 1) / 2) * (rows.length === 2 ? 76 : 52);
    const tagY = y - (single ? 71 : rows.length === 2 ? 39 : 27);
    const elbow = tagY + (single ? 14 : 9);
    const parts = markers[0].symbol === 'bridle' ? junctionParts(markers) : undefined;
    const classic = single && !!parts && !connect;
    const left = connect ? 86 : 26;
    const start = parts ? (connect ? 135 : 91) : left;
    if (classic) {
      doc.setLineDashPattern([3, 1, .6, 1], 0);
      line(15, y, 218, y, .18);
      doc.setLineDashPattern([], 0);
    }
    function leader(tagX: number, px: number, py: number, position: 'top' | 'bottom' | 'gap' | 'port' = 'top') {
      const betweenViews = position === 'gap';
      const radius = single && !connect && !betweenViews ? 5.7 : 4.3;
      const bottom = position === 'bottom';
      const top = bottom ? y + (single ? 56 : rows.length === 2 ? 26 : 15.5) : betweenViews ? 105 : tagY;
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
    const lineStart = parts?.outlet ? plate.outputX + outletReach : start;
    if (single && winchY === mid) line(lineStart, y, winchX, winchY, .78, ink);
    else {
      line(lineStart, y, end, y, .78, ink);
      // Route the upper line through the gap to the left of the profile.
      if (end < trainEnd && main) {
        line(end, y, trainEnd, 119, .78, ink);
        line(trainEnd, 119, winchX, winchY, .78, ink);
      } else line(end, y, winchX, winchY, .78, ink);
      if (!single) text('LIGNE ' + String(index + 1).padStart(2, '0'), end - 2, y + 11, 8, true, detail, 'right');
    }
    // Only selected hardware receives a number. The plate is always drawn.
    const first = number;
    if (parts) {
      const p = drawBridle(doc, parts, left, plate, rows.length, designs, connect);
      // Span both legs from the eyes to the junction, before the hardware callouts.
      const radius = classic ? 5.7 : 4.3;
      const centre = (p.bridleStart + p.bridleEnd) / 2;
      const depth = single ? 5.2 : 2.8;
      const top = Math.max(tagY + radius + 1.4, p.bridleTop - depth - 4.5);
      if (top > tagY + radius + 2) line(centre, tagY + radius + .3, centre, top, .35, blue);
      bridleBrace(doc, p.bridleStart, p.bridleEnd, top, depth);
      badge(number++, centre, tagY, radius, true);
      // The reference image sits by the number. Preserve the measured angle and selectable hardware.
      if (designs.bridle?.image) symbolImage(doc, 'bridle', designs.bridle.image, centre - radius - 6, tagY, 10, 7);
      if (parts.portPin) leader(p.plateX - (classic ? 16 : 12), p.pinX, y - p.pinOffset, 'port');
      if (parts.starboardPin) leader(p.pinX, p.pinX, y + p.pinOffset, 'bottom');
      if (parts.plate) leader(p.plateX, p.plateX, p.plateY);
      const limit = parts.bridle.bridle?.limit;
      if (limit != null && bridleAngle(parts.bridle) !== null) {
        const exceeded = bridleLimitExceeded(parts.bridle);
        text((exceeded ? 'Limite dépassée' : 'Limite') + ' · ' + degrees(limit), start + 2, y + 11,
          8.5, true, exceeded ? warning : detail);
      }
    } else connect?.(start, y);
    const sequence = markers.slice(number - first, main ? -1 : undefined);
    const weight = (row: Marker) => row.symbol === 'shackle' ? (sequence.length > 4 ? .9 : .38) : row.symbol === 'wire' ? 1.65 : 1;
    // The outlet shackle mates with the right bore, independent of the lengths
    // of the lines that follow. Distribute only the remaining span by weight.
    const free = parts?.outlet ? sequence.slice(1) : sequence;
    const total = free.reduce((sum, row) => sum + weight(row), 0);
    const freeStart = start + (parts?.outlet ? 11 : parts ? 2.2 : 0);
    // Reserve room for every individual fitting in the shorter layouts.
    const minSpan = classic ? 0 : 10;
    const scale = (end - freeStart - minSpan * free.length) / Math.max(1, total);
    let pos = freeStart;
    sequence.forEach((row, i) => {
      const outlet = i === 0 && !!parts?.outlet;
      const tagX = classic ? 90 + (i + 1) * 130 / (sequence.length + 1)
        : outlet ? start + (parts.plate ? 7.6 : 6) : start + (i + .5) * (end - start) / sequence.length;
      if (outlet) {
        leader(tagX, plate.outputX + outletReach / 2, y - 5.2);
        return;
      }
      const width = minSpan + scale * weight(row);
      const clearance = fitting(doc, row.symbol, pos, y, width, designs);
      leader(tagX, pos + width / 2, y - clearance);
      pos += width;
    });
    if (main) leader(winchX, winchX, plan.vessel === 'LANDEMER' ? winchY : winchY - 2, plan.view === 'both' ? 'gap' : 'top');
  });
}

const letter = (index: number) => String.fromCharCode(65 + index);

function vesselView(doc: jsPDF, plan: TowingDraft, profile: boolean, image?: Uint8Array) {
  const { text, box, line } = tools(doc);
  const both = plan.view === 'both';
  const center = both ? (profile ? 72 : 157) : mid;
  const maxHeight = both ? (profile ? 36 : 79) : 105;
  const reverse = !!image && !profile && plan.vessel === 'SUROIT' && plan.orientation === 180;
  const props = image && doc.getImageProperties(image);
  const scale = props ? Math.min(179 / props.width, maxHeight / props.height) : 1;
  const w = props ? props.width * scale : 179, h = props ? props.height * scale : Math.min(48, maxHeight);
  const left = 310.5 - w / 2, top = center - h / 2;
  if (image && props) {
    // A half-turn in jsPDF uses the bottom left corner as pivot.
    doc.addImage(image, props.fileType, reverse ? left + w : left, reverse ? top - h : top,
      w, h, undefined, 'FAST', reverse ? 180 : 0);
  } else {
    doc.setLineDashPattern([2, 1], 0);
    box(left, top, w, h, .3);
    doc.setLineDashPattern([], 0);
    const status = profile ? 'Vue de profil indisponible' : 'Vue de pont indisponible';
    if (plan.gear?.length) {
      // Keep the frame clear for equipment callouts until the drawing is available.
      text(status, both ? (profile ? 237 : 173) : 210, 41, 9.5, true, detail, 'center');
    } else text(status, 350, center, 12, true, detail, 'center');
  }

  const winch = !image ? .48 : plan.vessel === 'SUROIT' ? .37 : plan.vessel === 'LANDEMER' ? .385 : .485;
  const winchX = left + w * (reverse ? 1 - winch : winch);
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
    const slots = Array.from({ length: 20 }, (_, i) => 225 + i * 9)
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
  return { winchX, center };
}

function diagram(doc: jsPDF, plan: TowingDraft, designs: SymbolDesigns, drawing?: Uint8Array, targetImage?: Uint8Array, profileImage?: Uint8Array) {
  const { text, line } = tools(doc);
  if (plan.view === 'both') vesselView(doc, plan, true, profileImage);
  const profile = plan.view === 'profile';
  const { winchX, center } = vesselView(doc, plan, profile, profile ? profileImage : drawing);
  drawTrains(doc, plan, winchX, center, designs, targetImage);
  function caption(label: string, center: number, start: number, end: number) {
    text(label, center, 212, 9.5, true, detail, 'center');
    const gap = doc.getTextWidth(label) / 2 + 5;
    line(start, 211, center - gap, 211);
    line(center + gap, 211, end, 211);
  }
  if (plan.target) {
    const { name, kind, x } = plan.target;
    text(name || (kind === 'buoy' ? 'BOUÉE' : 'REMORQUÉ'), x, 212, 9.5, true, ink, 'center', 48);
  }
  const start = plan.target ? 86 : 26;
  caption('TRAIN DE REMORQUE', (start + trainEnd) / 2, plan.target ? start : 16, 210);
  caption(plan.vessel, 310.5, 222, 403);
}

function schedule(doc: jsPDF, rows: Marker[], designs: SymbolDesigns) {
  const { text, line, fill, box } = tools(doc);
  // Half the original 262 × 107 mm, anchored to the same lower right corner.
  const width = 131, height = 53.5, right = 407, bottom = 285;
  const x = right - width, top = bottom - height, header = 6;
  const rowH = (height - header) / rows.length;
  const cols = [x, x + 9, x + 25, x + 95, x + 113, right];
  const centerX = (n: number) => (cols[n] + cols[n + 1]) / 2;
  const labelX = cols[2] + 1.5;
  fill(x, top, width, header, ink);
  ['REP.', 'N° REGISTRE', 'DÉSIGNATION', 'CMU / SWL', 'CRM / MBL'].forEach((label, index) =>
    text(label, index === 2 ? labelX : centerX(index), top + 3.8, 6.1, true, paper, index === 2 ? 'left' : 'center'));
  rows.forEach((row, i) => {
    const y = top + header + i * rowH, center = y + rowH / 2;
    if (i % 2) fill(x, y, width, rowH, '#F1F6F9');
    line(x, y, right, y, .15);
    const size = rowH < 6 ? 6.2 : 7.4;
    // Keep references and both force ratings in the same order, one item per line.
    function cell(column: number, values: string[]) {
      const ref = column === 1;
      values.forEach((value, j) => {
        const offset = values.length > 1 ? (j ? 1.85 : -.4) : .8;
        text(value || '-', centerX(column), center + offset, size, ref, ref ? blue : ink, 'center', ref ? 14 : 16);
      });
    }
    const label = row.symbol === 'bridle' ? bridleDescription(row, designs) : markerDetails(row);
    text(String(i + 1).padStart(2, '0'), centerX(0), center + .8, size, true, blue, 'center');
    cell(1, row.items.length ? row.items.map(item => item.reference) : [row.symbol === 'winch' ? 'Fixe' : '-']);
    doc.setFont('helvetica', 'normal').setFontSize(6.1);
    const lines: string[] = label ? doc.splitTextToSize(clean(label), 67) : [];
    const wrap = lines.length > 1 && rowH > 7.5;
    text(markerLabel(row, designs) || '-', labelX, center + (wrap ? -1.6 : label ? -.4 : .8), size, true, ink, 'left', 67);
    if (wrap) {
      text(lines[0], labelX, center + .8, 6.1, false, detail);
      text(lines.slice(1).join(' '), labelX, center + 3.05, 6.1, false, detail, 'left', 67);
    } else if (label) text(label, labelX, center + 1.85, 6.1, false, detail, 'left', 67);
    cell(3, row.items.length === 2 && !row.capacity ? row.items.map(item => item.swl) : [markerCapacity(row)]);
    cell(4, row.items.length === 2 && !row.breaking ? row.items.map(item => item.mbl || '') : [markerBreaking(row)]);
  });
  for (const xx of cols.slice(1, -1)) line(xx, top + header, xx, bottom, .15);
  box(x, top, width, height, .26, ink);
}

function gearSchedule(doc: jsPDF, gear: GearMarker[]) {
  const { text, box, fill, line } = tools(doc);
  const rowH = 47.5 / gear.length;
  const size = rowH < 6 ? 6.2 : 7.4;
  fill(144, 231.5, 127, 6, sea);
  text('REP.', 149, 235.3, 6.1, true, paper, 'center');
  text('ÉQUIPEMENTS FIXES DU NAVIRE', 156, 235.3, 6.1, true, paper);
  text('CARACTÉRISTIQUES', 201, 235.3, 6.1, true, paper);
  text('CMU', 261, 235.3, 6.1, true, paper, 'center');
  gear.forEach(({ name, details, swl }, index) => {
    const top = 237.5 + index * rowH, y = top + rowH / 2 + .8;
    if (index % 2) fill(144, top, 127, rowH, '#F1F6F9');
    line(144, top, 271, top, .15);
    text(letter(index), 149, y, size, true, sea, 'center');
    text(name, 156, y, size, true, ink, 'left', 41);
    text(details || '-', 201, y, size, false, detail, 'left', 48);
    text(swl || '-', 261, y, size, false, ink, 'center', 17);
  });
  for (const x of [154, 199, 251]) line(x, 237.5, x, 285, .15);
  box(144, 231.5, 127, 53.5, .26, sea);
}

export async function makeTowingDrawing(plan: TowingDraft, drawing?: Uint8Array, logo?: Uint8Array,
  targetImage?: Uint8Array, profileImage?: Uint8Array, designs: SymbolDesigns = {}) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ format: 'a3', orientation: 'landscape', unit: 'mm', compress: true, putOnlyUsedFonts: true });
  doc.setProperties({ title: plan.vessel + ' - ' + plan.title, creator: 'SeaPilot', subject: 'Plan de remorquage' });
  const { text, line, box, fill } = tools(doc);
  box(8, 8, 404, 281, .4, ink);
  fill(8, 8, 2.1, 24, blue);
  text(plan.title, 16, 23.2, 25, true, ink, 'left', 248);
  text(plan.vessel, 400, 23.2, 24, true, blue, 'right', 120);
  line(8, 32, 412, 32, .42, ink);
  text('01    /    DISPOSITION GÉNÉRALE', 16, 41, 10.2, true, blue);
  const view = plan.view === 'both' ? 'PROFIL ET VUE EN PLAN' : plan.view === 'profile' ? 'VUE DE PROFIL' : 'VUE EN PLAN';
  text(view + '     /     HORS ÉCHELLE', 403, 41, 9.5, true, detail, 'right');
  diagram(doc, plan, designs, drawing, targetImage, profileImage);
  box(13, 231.5, 126, 53.5, .26, ink);
  if (logo) {
    const img = doc.getImageProperties(logo);
    const k = Math.min(28 / img.width, 26 / img.height);
    doc.addImage(logo, img.fileType, 30 - img.width * k / 2, 249 - img.height * k / 2, img.width * k, img.height * k);
  } else text('BBTM', 30, 251, 16, true, ink, 'center');
  line(47, 231.5, 47, 266);
  text('REMORQUEUR', 52, 239.5, 9.3, true, detail);
  text(plan.vessel, 52, 252, 21, true);
  text('BENJAMIN BON TRAVAUX MARITIMES', 52, 260, 9.3, true, detail);
  line(13, 266, 139, 266);
  line(76, 266, 76, 285);
  const date = plan.date.split('-').reverse().join('/');
  for (const [pos, head, val] of [[18, 'CRÉATION', date], [81, 'VERSION', String(plan.version).padStart(2, '0')]] as const) {
    text(head, pos, 273, 9.1, true, detail);
    text(val, pos, 280.5, 12.5, true);
  }
  const rows = allMarkers(plan);
  legend(doc, rows, !!plan.gear?.length, designs);
  if (plan.gear?.length) gearSchedule(doc, plan.gear);
  schedule(doc, rows, designs);
  return new Uint8Array(doc.output('arraybuffer'));
}
