import type { jsPDF } from 'jspdf';
import type { TowingDraft } from './towingPlanModel';
import type { Projection, SheetLayout } from './towingLayout';

export function quayGeometry(plan: TowingDraft, sheet: SheetLayout, view: Projection) {
  const quay = plan.layout?.quay;
  if (!quay || sheet.quayFace === undefined) return undefined;
  const profile = view.deck !== undefined;
  const alongside = !!sheet.alongside && !profile;
  const left = alongside ? 194 : 15;
  const pushing = sheet.formation?.push && view === sheet.main;
  const right = pushing ? 235 : 405;
  const up = sheet.quayAbove;
  const face = view.deck ?? sheet.quayFace;
  const height = profile ? 12 : 9;
  const top = profile || !up ? face : face - height;
  const length = plan.layout?.tugLengthM;
  const mmPerM = sheet.scale ? 1000 / sheet.scale : length ? (view.tug ?? sheet.tug).w / length : undefined;
  const pitch = mmPerM && quay.spacingM * mmPerM;
  // Anchor the pitch to a central bollard. Never round the metre interval or
  // substitute a fictitious spacing when the drawing cannot resolve it.
  const positions: number[] = [];
  if (pitch && pitch >= 1) {
    const center = (left + right) / 2;
    const count = Math.floor(((right - left) / 2 - 3) / pitch);
    for (let i = -count; i <= count; i++) positions.push(center + i * pitch);
  }
  return { left, right, face, height, top, up, profile, positions, pitch };
}

// In elevation the quay is behind the vessels. Its coping intersects each
// profile at the freeboard deck, regardless of image margins or superstructure.
export function drawQuay(doc: jsPDF, plan: TowingDraft, sheet: SheetLayout, view: Projection) {
  const g = quayGeometry(plan, sheet, view);
  const quay = plan.layout?.quay;
  if (!g || !quay) return;
  const { top, height, left, right, face, profile, up, positions, pitch } = g;
  doc.saveGraphicsState();
  doc.setFillColor('#F0F3F6').setDrawColor('#B4C4CF').setLineWidth(.25)
    .rect(left, top, right - left, height, 'FD');
  for (let x = left; x <= right - height; x += 5) doc.line(x, top + height, x + height, top);
  doc.setDrawColor('#405F76').setLineWidth(.68).line(left, face, right, face);
  const k = Math.min(1, (pitch ?? 0) / 5);
  for (const x of positions) {
    doc.setFillColor('#233E52').setDrawColor('#233E52').setLineWidth(.36 * k);
    if (profile) {
      doc.rect(x - .76 * k, face - 3.2 * k, 1.52 * k, 3.2 * k, 'F');
      doc.roundedRect(x - 1.85 * k, face - 4.1 * k, 3.7 * k, 1.15 * k, .4 * k, .4 * k, 'F');
      doc.rect(x - 2.1 * k, face - .55 * k, 4.2 * k, .55 * k, 'F');
    } else {
      const y = face + (up ? -1 : 1) * 2.5;
      doc.setFillColor('#FFFFFF').roundedRect(x - 2.1 * k, y - 1.55 * k, 4.2 * k, 3.1 * k, .6 * k, .6 * k, 'FD');
      doc.setFillColor('#233E52').circle(x, y, 1.05 * k, 'F');
    }
  }
  const status = !pitch ? 'Longueur requise' : pitch < 1 ? 'Espacement trop faible pour cette échelle'
    : 'Bollards · ' + quay.spacingM.toLocaleString('fr-FR') + ' m';
  const label = (quay.side === 'port' ? 'QUAI BÂBORD' : 'QUAI TRIBORD') + '   /   ' + status;
  const y = profile ? top + 8.5 : up ? top + 3.3 : top + 7.6;
  doc.setFont('helvetica', 'bold').setFontSize(8.5).setTextColor('#405F76');
  // Keep the label between the profile images, even for opaque drawings.
  const width = doc.getTextWidth(label) + 3;
  const x = profile && !sheet.formation?.push ? (view.left + view.end - width) / 2 : left + 1;
  doc.setFillColor('#F0F3F6').rect(x, y - 2.9, width, 3.6, 'F');
  doc.text(label, x + 1.5, y);
  doc.restoreGraphicsState();
}
