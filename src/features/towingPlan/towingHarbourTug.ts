import type { jsPDF } from 'jspdf';
import type { Frame } from './towingLayout';

// Original, dimensionless harbour tug schematic. A generic outline is never
// presented as a builder's drawing of a particular fleet vessel.
export function harbourTug(doc: jsPDF, frame: Frame, profile: boolean) {
  const { x, y, w, h } = frame;
  const direction = frame.rotation === 180 ? -1 : 1;
  doc.advancedAPI(pdf => {
    const k = w / 100;
    pdf.setCurrentTransformationMatrix(pdf.Matrix(direction * k, 0, 0, direction * h / 39, x, y));
    pdf.setDrawColor('#163550').setFillColor('#F7FAFC').setLineWidth(.48).setLineJoin('round');
    if (!profile) {
      // Continuous rubbing strake, broad stern and rounded push bow.
      pdf.moveTo(-50, -9).curveTo(-50, -16, -45, -19.5, -34, -19.5)
        .lineTo(21, -19.5).curveTo(37, -19.5, 50, -13, 50, -4).lineTo(50, 4)
        .curveTo(50, 13, 37, 19.5, 21, 19.5).lineTo(-34, 19.5)
        .curveTo(-45, 19.5, -50, 16, -50, 9).close().fillStroke();
      pdf.setLineWidth(1.9).moveTo(-48, -9).curveTo(-48, -15, -44, -17.5, -34, -17.5)
        .lineTo(21, -17.5).curveTo(36, -17.5, 48, -12, 48, -4).lineTo(48, 4)
        .curveTo(48, 12, 36, 17.5, 21, 17.5).lineTo(-34, 17.5)
        .curveTo(-44, 17.5, -48, 15, -48, 9).close().stroke();
      pdf.setLineWidth(.5).setFillColor('#DCE7F0').roundedRect(-17, -11.8, 39, 23.6, 3, 3, 'FD');
      pdf.setFillColor('#FFFFFF').roundedRect(-9, -10.5, 26, 21, 5, 5, 'FD');
      pdf.setFillColor('#326887').roundedRect(-5, -8, 19, 16, 3, 3, 'FD');
      pdf.setFillColor('#FFFFFF').roundedRect(-4, -6.5, 16, 13, 2, 2, 'FD');
      pdf.circle(2, 0, 2.4, 'FD').line(2, -6.5, 2, 6.5);
      for (const sign of [-1, 1]) {
        pdf.setFillColor('#47697D').circle(-13, sign * 7.5, 2.6, 'FD');
        for (const pos of [-37, 30]) {
          pdf.roundedRect(pos - 3, sign * 12 - 1.3, 6, 2.6, .7, .7, 'FD');
          pdf.setFillColor('#FFFFFF').circle(pos - 1.5, sign * 12, .8, 'FD').circle(pos + 1.5, sign * 12, .8, 'FD');
        }
      }
      for (const pos of [-28, 29]) {
        pdf.setFillColor('#DEE9EF').rect(pos - 4, -6, 8, 12, 'FD');
        for (const v of [-5, -2, 2, 5]) pdf.line(pos - 5, v, pos + 5, v);
      }
      pdf.setLineWidth(2.4).line(48, -6, 48, 6);
    } else {
      pdf.setFillColor('#DCE7F0').moveTo(-50, 6).lineTo(29, 6).lineTo(50, 4)
        .lineTo(44, 15).lineTo(38, 19).lineTo(-33, 19).lineTo(-49, 13).close().fillStroke();
      pdf.setLineWidth(1.6).line(-49, 7, 29, 7).line(29, 7, 49, 5);
      pdf.setLineWidth(.5).setFillColor('#FFFFFF').rect(-18, -2, 40, 8, 'FD');
      pdf.rect(-15, -6, 5, 8, 'FD').rect(-7, -9, 24, 7, 'FD');
      pdf.setFillColor('#326887');
      for (let i = 0; i < 5; i++) pdf.rect(-6 + i * 4.5, -8, 3.6, 4, 'F');
      pdf.line(-9, -9, 19, -9).line(3, -9, 3, -19.5).line(-3, -16, 9, -16).line(-2, -13, 8, -13);
      for (const pos of [-28, 29]) pdf.circle(pos, 3, 3, 'FD');
      pdf.setDrawColor('#007C89').line(-46, 14.5, 44, 14.5);
    }
  });
}
