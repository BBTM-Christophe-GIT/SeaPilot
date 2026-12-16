import type { jsPDF } from 'jspdf';
import { markerCapacity, markerDetails, type Marker, type TowingDraft } from './towingPlanModel';

const ink = '#10293F';
const blue = '#005A94';
const sea = '#006F72';
const detail = '#496277';
const light = '#B8C9D3';
const paper = '#FFFFFF';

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

function diagram(doc: jsPDF, plan: TowingDraft, drawing?: Uint8Array) {
  const { text, line, fill, box, badge } = tools(doc);
  const mid = 134;
  const x = 221, width = 179;
  let winchX = x + width * .48;
  if (drawing) {
    const props = doc.getImageProperties(drawing);
    const k = Math.min(width / props.width, 105 / props.height);
    const w = props.width * k, h = props.height * k;
    const left = x + (width - w) / 2;
    // jsPDF rotates around the bottom left of the image. Move that corner
    // to the opposite one so the half-turn keeps the same drawing bounds.
    const reverse = plan.vessel === 'SUROIT' && plan.orientation === 180;
    const top = mid - h / 2;
    doc.addImage(drawing, props.fileType, reverse ? left + w : left, reverse ? top - h : top,
      w, h, undefined, 'FAST', reverse ? 180 : 0);
    const winch = plan.vessel === 'SUROIT' ? .37 : plan.vessel === 'LANDEMER' ? .385 : .485;
    winchX = left + w * (reverse ? 1 - winch : winch);
  } else {
    box(x, mid - 24, width, 48, .3);
    text(plan.vessel, x + width / 2, mid - 9, 17, true, detail, 'center');
    text('Vue de pont indisponible', x + width / 2, mid + 12, 12, false, detail, 'center');
  }
  doc.setLineDashPattern([3, 1, .6, 1], 0);
  line(15, mid, 218, mid, .18);
  doc.setLineDashPattern([], 0);
  for (const sign of [-1, 1]) {
    const y = mid + sign * 49;
    doc.setLineWidth(1).setDrawColor(sea).ellipse(33, y, 7, 4.3);
    line(40, y, 46, y, 1, sea);
    doc.setLineDashPattern([3, 1.15], 0);
    line(46, y, 91, mid, 1.05, sea);
    doc.setLineDashPattern([], 0);
  }
  const points = [64];
  const sequence = plan.markers.slice(1, -1);
  const weight = (row: Marker) => row.symbol === 'shackle' ? (sequence.length > 4 ? .9 : .38) : row.symbol === 'wire' ? 1.65 : 1;
  const scale = 129 / Math.max(1, sequence.reduce((sum, row) => sum + weight(row), 0));
  let pos = 91;
  line(pos, mid, winchX, mid, .78, ink);
  sequence.forEach(row => {
    const w = scale * weight(row);
    const anchor = pos + w / 2;
    points.push(anchor);
    if (row.symbol === 'shackle') {
      doc.setFillColor(paper).setDrawColor(blue).setLineWidth(.9).roundedRect(anchor - 4.2, mid - 2.8, 8.4, 5.6, 2.7, 2.7, 'FD');
      line(anchor + 1.8, mid - 3.5, anchor + 1.8, mid + 3.5, .8, blue);
    } else {
      const rope = row.symbol === 'line';
      line(pos, mid, pos + w, mid, rope ? 1.6 : 1, rope ? sea : ink);
      if (rope) {
        doc.setLineDashPattern([1.2, 1.3], 0);
        line(pos, mid, pos + w, mid, .31, paper);
        doc.setLineDashPattern([], 0);
      } else if (w >= 25) {
        const cut = pos + w * .74;
        fill(cut - 2, mid - 3, 4, 6, paper);
        for (const delta of [-1, 1]) line(cut + delta - 2.2, mid + 4, cut + delta + 2.2, mid - 4, .58, ink);
      }
    }
    pos += w;
  });
  points.push(winchX);
  points.forEach((point, index) => {
    const last = index === points.length - 1;
    const tagX = index === 0 ? 52 : last ? winchX : 90 + index * 130 / (points.length - 1);
    const targetY = index === 0 ? mid - 29.4 : mid;
    const endY = last && plan.vessel === 'LANDEMER'
      ? mid
      : targetY - (plan.markers[index].symbol === 'shackle' ? 4.7 : 2);
    line(tagX, 69, tagX, 77, .35, blue);
    line(tagX, 77, point, endY, .35, blue);
    doc.setFillColor(blue).circle(point, endY, .84, 'F');
    badge(index + 1, tagX, 63, 5.7, true);
  });
  function caption(label: string, center: number, start: number, end: number) {
    text(label, center, 212, 9.5, true, detail, 'center');
    const gap = doc.getTextWidth(label) / 2 + 5;
    line(start, 211, center - gap, 211);
    line(center + gap, 211, end, 211);
  }
  // From the outer edge of the two eyes to the end of the cable, then the ship.
  caption('TRAIN DE REMORQUE', (26 + 220) / 2, 16, 210);
  caption(plan.vessel, x + width / 2, 222, 403);
}

function schedule(doc: jsPDF, rows: Marker[]) {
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
    const ref = row.items.map(item => item.reference).join(' / ');
    const label = markerDetails(row);
    const size = rowH < 6 ? 6.2 : 7.4;
    text(String(i + 1).padStart(2, '0'), centerX(0), center + .8, size, true, blue, 'center');
    text(ref || (row.symbol === 'winch' ? 'Fixe' : '-'), centerX(1), center + .8, size, true, blue, 'center', 14);
    doc.setFont('helvetica', 'normal').setFontSize(6.1);
    const lines: string[] = label ? doc.splitTextToSize(clean(label), 67) : [];
    const wrap = lines.length > 1 && rowH > 7.5;
    text(row.name || '-', labelX, center + (wrap ? -1.6 : label ? -.4 : .8), size, true, ink, 'left', 67);
    if (wrap) {
      text(lines[0], labelX, center + .8, 6.1, false, detail);
      text(lines.slice(1).join(' '), labelX, center + 3.05, 6.1, false, detail, 'left', 67);
    } else if (label) text(label, labelX, center + 1.85, 6.1, false, detail, 'left', 67);
    text(markerCapacity(row) || '-', centerX(3), center + .8, size, false, ink, 'center', 16);
    text(row.breaking || '-', centerX(4), center + .8, size, false, ink, 'center', 16);
  });
  for (const xx of cols.slice(1, -1)) line(xx, top + header, xx, bottom, .15);
  box(x, top, width, height, .26, ink);
}

export async function makeTowingDrawing(plan: TowingDraft, drawing?: Uint8Array, logo?: Uint8Array) {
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
  text('VUE EN PLAN     /     HORS ÉCHELLE', 403, 41, 9.5, true, detail, 'right');
  diagram(doc, plan, drawing);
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
  schedule(doc, plan.markers);
  return new Uint8Array(doc.output('arraybuffer'));
}
