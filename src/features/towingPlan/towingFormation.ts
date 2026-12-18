import type { Frame, Ratios } from './towingLayout';
import type { HullMargin } from './towingHull';
import type { TowingDraft } from './towingPlanModel';

interface Row {
  tug?: Frame;
  tow?: Frame;
  profile: boolean;
  side: boolean;
  deck?: number;
  top: number;
  bottom: number;
  upper: boolean;
}

const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x));

function margins(frame: Frame, m?: HullMargin) {
  if (!m || frame.rotation % 180) return;
  return frame.rotation === 180
    ? { top: m.bottom, bottom: m.top, left: m.right, right: m.left } : m;
}

function visible(frame: Frame) {
  const { top = 0, bottom = 0, left = 0, right = 0 } = frame.margin ?? {};
  const upright = frame.rotation % 180;
  const w = upright ? frame.h : frame.w, h = upright ? frame.w : frame.h;
  return { w: w * (1 - left - right), h: h * (1 - top - bottom),
    dx: w * (right - left) / 2, dy: h * (bottom - top) / 2 };
}

function lengthFraction(m?: HullMargin) {
  return 1 - (m?.left ?? 0) - (m?.right ?? 0);
}

// A single conversion for all ships and both projections. The close-up of
// the train remains independent of the positions and the pusher clearance.
export function arrangeFormation(plan: TowingDraft, ratios: Ratios, main: Row, upper: Row | undefined,
  quayAbove: boolean, alongside: boolean, deckFractions: [number, number]) {
  const { layout, secondTug: assist } = plan;
  const push = plan.target?.kind === 'towed' ? layout?.push : undefined;
  if (!push && !assist) return;
  const towable = plan.target?.kind === 'towed';
  const quay = layout?.quay && !layout.quay.hidden;
  const tugM = layout?.tugLengthM;
  const towM = layout?.targetLengthM ?? (plan.target?.kind === 'towed' ? plan.target.lengthOverallM : undefined);
  const a = tugM ?? 25, b = towable ? towM ?? 45 : 0, c = assist?.lengthM ?? 0;
  const gap = push && !push.contact ? push.gapM : 0;
  const direction = assist?.side === 'starboard' ? 1 : -1;
  const sideSign = main.tow?.rotation === 180 ? -1 : 1;
  const sign = direction * sideSign;
  const independent = !!(assist && plan.secondTrain && !push);
  const parallel = independent && !alongside;
  const beamRatio = assist ? ratios.second ?? assist.beamM / assist.lengthM : 0;
  const sideRatio = ratios.secondSide ?? .39;
  const rawHeight = (frame?: Frame, margin?: HullMargin) => frame
    ? (frame.rotation % 180 ? frame.w : frame.h) / Math.max(frame.w * lengthFraction(margins(frame, margin)), frame.h) : 0;
  const ta = a * rawHeight(main.tug, main.profile ? ratios.tugSideMargin : ratios.tugMargin);
  const tb = b * rawHeight(main.tow, main.side ? ratios.towSideMargin : ratios.towMargin);
  const elevation = main.deck != null || (main.profile && (main.side || !towable));
  const verticalM = (alongside ? ta + tb : Math.max(ta, tb)) + (elevation ? 0 : c * beamRatio / lengthFraction(ratios.secondMargin));
  const totalM = a + b + c + gap;
  let fit = Math.min((main.bottom - main.top) / verticalM,
    push ? 207 / (a + b + gap + (elevation ? c : 0)) : alongside ? 171 / Math.max(a, b, c)
      : 113 / Math.max(a, b, c),
    push || alongside ? 165 / Math.max(c, .01) : Infinity);
  // Two independent trains run from the tow on the left to the tugs on
  // the right. Reserve travel on both sides of the assistant's position.
  if (parallel) fit = Math.min(fit, (main.bottom - main.top - 3) / verticalM,
    211 / (b + Math.max(a, c) + .4 * c));
  function profileFit(row: Row) {
    const t = a * rawHeight(row.tug, ratios.tugSideMargin), r = b * rawHeight(row.tow, ratios.towSideMargin);
    const assistantHeight = c * sideRatio / lengthFraction(ratios.secondSideMargin);
    const above = Math.max(t * deckFractions[0], r * deckFractions[1], assistantHeight * .65);
    const below = Math.max(t * (1 - deckFractions[0]), r * (1 - deckFractions[1]), assistantHeight * .35);
    if (independent && !quay) {
      return Math.min((row.bottom - row.top - 3) / Math.max(r, t + assistantHeight),
        211 / (b + Math.max(a, c) + .4 * c));
    }
    return Math.min((row.bottom - row.top) / (above + below),
      push ? (row.upper ? 360 : 207) / totalM : 211 / totalM);
  }
  if (upper) fit = Math.min(fit, profileFit(upper));
  if (elevation) fit = Math.min(fit, profileFit(main));
  const denominator = Math.max(1, Math.ceil(1000 / fit));
  const k = 1000 / denominator;
  const scale = tugM && (!towable || towM) ? denominator : undefined;
  const extra = assist ? Math.min(42, (parallel ? .2 * c : .38 * (b || a)) * k) : 0;
  function place(row: Row) {
    const { tug, tow } = row;
    const profile = row.upper || elevation;
    const left = !row.upper && alongside ? 195 : 15;
    const right = push && !row.upper ? 235 : 405;
    const cx = (left + right) / 2;
    const cy = (row.top + row.bottom) / 2;
    const second: Frame | undefined = assist && {
      x: cx, y: cy, rotation: profile ? 0 : assist.orientation ?? 0,
      w: c * k, h: c * k * (profile ? sideRatio : beamRatio),
    };
    if (second) {
      second.margin = margins(second, profile ? ratios.secondSideMargin : ratios.secondMargin);
      second.w /= lengthFraction(second.margin);
      second.h /= lengthFraction(second.margin);
    }
    function size(frame: Frame, length: number, margin?: HullMargin) {
      frame.margin = margins(frame, margin);
      const multiplier = length * k / Math.max(frame.w * lengthFraction(frame.margin), frame.h);
      frame.h *= multiplier;
      frame.w *= multiplier;
    }
    if (tug) size(tug, a, row.profile ? ratios.tugSideMargin : ratios.tugMargin);
    if (tow && towable) size(tow, b, row.side ? ratios.towSideMargin : ratios.towMargin);
    const t = tug && visible(tug), r = tow && visible(tow), s = second && visible(second);
    const tw = t?.w ?? 0, rw = r?.w ?? 0, sw = s?.w ?? 0;
    const th = t?.h ?? 0, rh = r?.h ?? 0, sh = s?.h ?? 0;
    const frameCenter = (f: Frame, x: number, y: number) => {
      const { dx, dy } = visible(f);
      f.x = x + dx;
      f.y = y + dy;
    };
    const inline = independent && (!alongside || profile);
    const stacked = inline && !(profile && quay);
    if (stacked && second && assist) {
      const travel = parallel ? extra : 0;
      const x = right - 3 - travel - Math.max(tw, sw) / 2;
      const firstHeight = sign < 0 ? sh : th, lastHeight = sign < 0 ? th : sh;
      const height = row.bottom - row.top;
      const first = clamp(quay && quayAbove ? row.top : cy - height / 4,
        row.top + firstHeight / 2, row.bottom - lastHeight - 3 - firstHeight / 2);
      const last = clamp(quay && !quayAbove ? row.bottom : cy + height / 4,
        first + firstHeight / 2 + 3 + lastHeight / 2, row.bottom - lastHeight / 2);
      if (tug) frameCenter(tug, x, sign < 0 ? last : first);
      frameCenter(second, x + travel * assist.offset / 100, sign < 0 ? first : last);
      if (tow) frameCenter(tow, left + rw / 2 + 3,
        !quay ? cy : quayAbove ? row.top + rh / 2 : row.bottom - rh / 2);
    } else if (inline && second) {
      // On a quay the three decks must remain at the same elevation.
      if (tow) frameCenter(tow, left + rw / 2 + 3, cy);
      if (tug) frameCenter(tug, right - tw / 2 - 3, cy);
      frameCenter(second, right - tw - sw / 2 - 8, cy);
    } else if (push) {
      const start = cx - (tw + gap * k + rw + (profile && second ? sw + 6 : 0)) / 2;
      if (tug) frameCenter(tug, start + tw / 2, cy);
      if (tow) frameCenter(tow, start + tw + gap * k + rw / 2, cy);
      if (second && profile) frameCenter(second, start + tw + gap * k + rw + 6 + sw / 2, cy);
    } else if (alongside && !profile && tug && tow) {
      const shift = (layout?.alongsideOffset ?? 0) * Math.min(.44 * Math.max(tw, rw), 201 - (tw + rw) / 2) / 100;
      const lo = Math.min(-rw / 2, shift - tw / 2), hi = Math.max(rw / 2, shift + tw / 2);
      const base = cx - (hi + lo) / 2;
      frameCenter(tug, base + shift, cy);
      frameCenter(tow, base, cy);
    } else {
      if (tug) frameCenter(tug, right - tw / 2 - 3, cy);
      if (tow) frameCenter(tow, left + rw / 2 + (second && profile ? sw + 9 : 3), cy);
      if (second && profile) frameCenter(second, left + sw / 2 + 2, cy);
    }
    let face: number | undefined;
    if (stacked) {
      if (quay) face = quayAbove ? row.top : row.bottom;
    } else if (profile) {
      const frames = [[tug, deckFractions[0]], [towable ? tow : undefined, deckFractions[1]], [second, .65]] as const;
      const above = Math.max(...frames.map(([f, p]) => (f?.h ?? 0) * p));
      const below = Math.max(...frames.map(([f, p]) => (f?.h ?? 0) * (1 - p)));
      const level = clamp(cy, row.top + above, row.bottom - below);
      for (const [f, p] of frames) if (f) f.y = level + (.5 - p) * f.h;
      if (quay) face = level;
    } else {
      const baseHeight = alongside ? th + rh : Math.max(th, rh);
      const base = cy - sign * sh / 2;
      const boundary = base + (quayAbove ? -.5 : .5) * baseHeight;
      if (tow && tug && alongside) {
        const d = tow.facing ?? -1;
        tow.y = base - d * th / 2 + r!.dy;
        tug.y = base + d * rh / 2 + t!.dy;
      } else {
        for (const f of [tug, towable ? tow : undefined]) {
          if (!f) continue;
          const { h, dy } = visible(f);
          f.y = base + dy + (quay ? (quayAbove ? -1 : 1) * (baseHeight - h) / 2 : 0);
        }
      }
      if (second && assist) {
        const ref = towable && tow ? tow : tug;
        const x = (ref?.x ?? cx) + extra * assist.offset / 100;
        const location = clamp(x, left + sw / 2, right - sw / 2);
        // Berth against the reference hull. A wider pusher can share that
        // contact edge only when the two horizontal spans actually overlap.
        const edges = [tug, towable ? tow : undefined].flatMap(f => {
          if (!f) return [];
          const { w, h, dx, dy } = visible(f);
          return Math.abs(f.x - dx - location) < (w + sw) / 2 ? [(f.y - dy) * sign + h / 2] : [];
        });
        const edge = edges.length ? Math.max(...edges) : base * sign + baseHeight / 2;
        frameCenter(second, location, sign * (edge + sh / 2));
      }
      if (quay) {
        face = boundary;
        if (second && s) {
          const secondEdge = second.y - s.dy + (quayAbove ? -sh : sh) / 2;
          face = quayAbove ? Math.min(face, secondEdge) : Math.max(face, secondEdge);
        }
      }
    }
    const railLeft = tow && r ? tow.x - r.dx + r.w / 2 + 9
      : second && s && profile && !inline ? second.x - s.dx + s.w / 2 + 9 : 26;
    const railEnd = Math.min(tug && t ? tug.x - t.dx - t.w / 2 - 4 : 380,
      inline && second && s ? second.x - s.dx - s.w / 2 - 4 : Infinity);
    return { second, face, railLeft, railEnd, left, right };
  }
  const mainRow = place(main);
  return { main: mainRow, upper: upper && place(upper), push, scale, travel: extra, assistAbove: sign < 0 };
}
