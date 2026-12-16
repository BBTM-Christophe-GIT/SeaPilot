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
  const mid = 112;
  const x = 237, width = 157;
  let winchX = x + width * .48;
  if (drawing) {
    const props = doc.getImageProperties(drawing);
    const k = Math.min(width / props.width, 79 / props.height);
    const w = props.width * k, h = props.height * k;
    const left = x + (width - w) / 2;
    doc.addImage(drawing, props.fileType, left, mid - h / 2, w, h, undefined, 'FAST');
    winchX = left + w * (plan.vessel === 'SUROIT' ? .37 : plan.vessel === 'LANDEMER' ? .32 : .485);
  } else {
    box(x, mid - 24, width, 48, .3);
    text(plan.vessel, x + width / 2, mid - 9, 17, true, detail, 'center');
    text('Vue de pont à fournir', x + width / 2, mid + 12, 12, false, detail, 'center');
  }
  doc.setLineDashPattern([3, 1, .6, 1], 0);
  line(15, mid, 234, mid, .18);
  doc.setLineDashPattern([], 0);
  for (const sign of [-1, 1]) {
    const y = mid + sign * 36;
    doc.setLineWidth(1).setDrawColor(sea).ellipse(33, y, 7, 4.3);
    line(40, y, 46, y, 1, sea);
    doc.setLineDashPattern([3, 1.15], 0);
    line(46, y, 91, mid, 1.05, sea);
    doc.setLineDashPattern([], 0);
  }
  const points = [64];
  const sequence = plan.markers.slice(1, -1);
  const weight = (row: Marker) => row.symbol === 'shackle' ? (sequence.length > 4 ? .9 : .38) : row.symbol === 'wire' ? 1.65 : 1;
  const scale = 145 / Math.max(1, sequence.reduce((sum, row) => sum + weight(row), 0));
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
    const tagX = index === 0 ? 52 : index === points.length - 1 ? winchX : 90 + index * 149 / (points.length - 1);
    const targetY = index === 0 ? mid - 21.6 : mid;
    const endY = targetY - (plan.markers[index].symbol === 'shackle' ? 4.7 : 2);
    line(tagX, 65, tagX, 72, .35, blue);
    line(tagX, 72, point, endY, .35, blue);
    doc.setFillColor(blue).circle(point, endY, .84, 'F');
    badge(index + 1, tagX, 59, 5.7, true);
  });
  text('TRAIN DE REMORQUE', 24, 164, 9.5, true, detail);
  line(67, 163, 226, 163);
  text(plan.vessel + '   /   VUE DE PONT', 238, 164, 9.5, true, detail);
  line(307, 163, 397, 163);
}

function schedule(doc: jsPDF, rows: Marker[]) {
  const { text, line, fill, box, badge } = tools(doc);
  const top = 178, height = 107, x = 145;
  const rowH = (height - 12) / rows.length;
  fill(x, top, 262, 12, ink);
  const cols = [145, 163, 192, 335, 371, 407];
  ['REP.', 'N° REGISTRE', 'DÉSIGNATION', 'CMU / SWL', 'CRM / MBL'].forEach((label, index) =>
    text(label, index === 2 ? 196 : (cols[index] + cols[index + 1]) / 2, top + 7.6, 9.7, true, paper, index === 2 ? 'left' : 'center'));
  rows.forEach((row, i) => {
    const y = top + 12 + i * rowH, center = y + rowH / 2;
    if (i % 2) fill(x, y, 262, rowH, '#F1F6F9');
    line(x, y, 407, y);
    badge(i + 1, 154, center, Math.min(4.5, rowH * .39));
    const ref = row.items.map(item => item.reference).join(' / ');
    const label = markerDetails(row);
    text(ref || (row.symbol === 'winch' ? 'Fixe' : '-'), 177.5, center + 1.35, 11, true, blue, 'center', 25);
    text(row.name || '-', 196, center + (label ? -.65 : 1.35), 11.6, true, ink, 'left', 135);
    if (label) {
      doc.setFont('helvetica', 'normal').setFontSize(9.8);
      const lines: string[] = doc.splitTextToSize(clean(label), 135);
      if (lines.length > 1 && rowH > 14) {
        text(lines[0], 196, center + 2.65, 9.5, false, detail);
        text(lines.slice(1).join(' '), 196, center + 6, 9.5, false, detail, 'left', 135);
      } else text(label, 196, center + 3.4, 9.8, false, detail, 'left', 135);
    }
    text(markerCapacity(row) || '-', 353, center + 1.35, 11.4, false, ink, 'center', 32);
    text(row.breaking || '-', 389, center + 1.35, 11.4, false, ink, 'center', 32);
  });
  for (const xx of cols.slice(1, -1)) line(xx, top + 12, xx, 285);
  box(x, top, 262, height, .34, ink);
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
  box(13, 178, 126, 107, .34, ink);
  fill(13, 178, 126, 12, ink);
  text('IDENTIFICATION DU PLAN', 18, 185.6, 9.7, true, paper);
  if (logo) {
    const img = doc.getImageProperties(logo);
    const k = Math.min(28 / img.width, 26 / img.height);
    doc.addImage(logo, img.fileType, 30 - img.width * k / 2, 208 - img.height * k / 2, img.width * k, img.height * k);
  } else text('BBTM', 30, 210, 16, true, ink, 'center');
  line(47, 190, 47, 226);
  text('REMORQUEUR', 52, 198, 9.3, true, detail);
  text(plan.vessel, 52, 212, 21, true);
  text('BENJAMIN BON TRAVAUX MARITIMES', 52, 220, 9.3, true, detail);
  line(13, 226, 139, 226);
  const date = plan.date.split('-').reverse().join('/');
  for (const [pos, head, val] of [[18, 'CRÉATION', date], [71, 'VERSION', String(plan.version).padStart(2, '0')], [109, 'FORMAT', 'A3']] as const) {
    text(head, pos, 233, 9.1, true, detail);
    text(val, pos, 241, 12.5, true);
  }
  line(13, 246, 139, 246);
  text('OBSERVATIONS', 18, 253, 9.3, true, detail);
  doc.setFont('helvetica', 'normal').setFontSize(9.8);
  const notes: string[] = doc.splitTextToSize(clean(plan.notes || 'Les repères du schéma correspondent aux pièces numérotées en annexe.'), 115);
  notes.slice(0, 4).forEach((note, i) => text(i === 3 ? notes.slice(3).join(' ') : note, 18, 259 + 4.1 * i, 9.8, false, ink, 'left', 115));
  fill(13.3, 274.3, 125.4, 10.4, '#EBF2F7');
  text('PRÉVERSION   /   POUR VÉRIFICATION', 18, 281, 9.4, true, blue);
  schedule(doc, plan.markers);
  return new Uint8Array(doc.output('arraybuffer'));
}
