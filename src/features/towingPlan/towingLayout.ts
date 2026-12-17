import type { jsPDF } from 'jspdf';
import { schematicAnchor, type TowedShape } from '../projects/towedSchematic';
import type { DrawingSources } from './towingDrawingSources';
import { junctionParts } from './towingJunction';
import { bridleAngle, towedViews, type LineLayout, type Point, type TowingDraft } from './towingPlanModel';

export interface Frame extends Point { w: number; h: number; rotation: number; automatic?: TowedShape }
export interface Ratios { tug?: number; side?: number; target?: number; targetSide?: number }
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const decimal = (n: number) => Math.round(n * 100) / 100;
export const mid = 134;
const profileY = 72;
const deckY = 155;

// Keep saved anchors in their original projection. Only the displayed profile
// is reduced, in a frame spanning 30% of the 400 mm drawing area.
const profileScale = .29;
export const profileInset = {
  x: 286, y: 49, w: 400 * .30, h: 30, scale: profileScale,
  dx: 346 - 210 * profileScale, dy: 67 - profileY * profileScale,
};

export function insetPoint(point: Point): Point {
  const { dx, dy, scale } = profileInset;
  return { x: dx + point.x * scale, y: dy + point.y * scale };
}

export function projectionPoint(point: Point): Point {
  const { dx, dy, scale } = profileInset;
  return { x: (point.x - dx) / scale, y: (point.y - dy) / scale };
}

export function drawingRatios(doc: jsPDF, assets: DrawingSources): Ratios {
  const ratio = (bytes?: Uint8Array) => {
    if (!bytes) return;
    const { width, height } = doc.getImageProperties(bytes);
    return height / width;
  };
  return { tug: ratio(assets.drawing), side: ratio(assets.profileImage),
    target: ratio(assets.targetImage), targetSide: ratio(assets.targetProfileImage) };
}

export function targetView(plan: TowingDraft) {
  const target = plan.target;
  if (target?.kind !== 'towed') return 'plan';
  const views = towedViews(target);
  if (!views.profile) return 'plan';
  if (!views.plan) return 'profile';
  return plan.layout?.targetView ?? plan.view ?? 'plan';
}

export function sheetPoint(frame: Frame, p: Point): Point {
  const u = (p.x / 100 - .5) * frame.w, v = (p.y / 100 - .5) * frame.h;
  const a = frame.rotation * Math.PI / 180;
  return { x: frame.x + Math.cos(a) * u + Math.sin(a) * v, y: frame.y - Math.sin(a) * u + Math.cos(a) * v };
}

// Store anchor locations in the original image, before translation, rotation or scaling.
export function imagePoint(frame: Frame, p: Point): Point {
  const dx = p.x - frame.x, dy = p.y - frame.y;
  const a = frame.rotation * Math.PI / 180;
  return { x: decimal(clamp(50 + 100 * (dx * Math.cos(a) - dy * Math.sin(a)) / frame.w, 0, 100)),
    y: decimal(clamp(50 + 100 * (dx * Math.sin(a) + dy * Math.cos(a)) / frame.h, 0, 100)) };
}

export function extent(frame: Frame) {
  return frame.rotation % 180 ? { width: frame.h, height: frame.w } : { width: frame.w, height: frame.h };
}

export function lengths(plan: TowingDraft) {
  return { tug: plan.layout?.tugLengthM, target: plan.layout?.targetLengthM ??
    (plan.target?.kind === 'towed' ? plan.target.lengthOverallM : undefined) };
}

// Ship dimensions use a single mm/metre ratio. Keep space between the hulls
// for the schematic train even when the tow is much longer than the tug.
export function sheetLayout(plan: TowingDraft, ratios: Ratios) {
  const { target, layout } = plan;
  const actual = lengths(plan);
  const both = plan.view === 'both', profile = plan.view === 'profile';
  const towView = targetView(plan), side = towView === 'profile' || (profile && target?.kind !== 'towed'), dual = towView === 'both';
  const paired = both || dual;
  const upperTugOnly = paired && profile;
  const upperTowOnly = paired && side;
  const tugRatio = profile ? ratios.side : ratios.tug;
  const targetRatio = side ? ratios.targetSide : ratios.target;
  const rotation = !side && target?.kind === 'towed' ? target.rotation : 0;
  const upright = !!(rotation % 180);
  const tugMaxH = upperTugOnly ? 36 : paired ? 79 : 105;
  const towMaxH = upperTowOnly ? 36 : paired ? 79 : 115;
  const shape = targetRatio ?? .375;
  const tw = (upright ? shape : 1) / Math.max(1, shape);
  const th = (upright ? 1 : shape) / Math.max(1, shape);
  const targetSpan = Math.max(tw, dual ? 1 : 0);
  let scale: number | undefined;
  if (target?.kind === 'towed' && actual.tug && actual.target && tugRatio && targetRatio &&
    (!dual || ratios.targetSide) && (!both || ratios.side)) {
    const fit = Math.min(212 / (actual.tug + actual.target * targetSpan),
      179 / actual.tug, 190 / (actual.target * targetSpan), tugMaxH / (actual.tug * tugRatio),
      towMaxH / (actual.target * th), both ? 36 / (actual.tug * ratios.side!) : Infinity,
      dual ? 36 / (actual.target * ratios.targetSide!) : Infinity);
    // Round up the scale denominator, so both vessels always fit on an A3 sheet.
    scale = Math.ceil(1000 / fit);
  }
  const factor = scale ? 1000 / scale : 0;
  const tugWidth = factor * (actual.tug ?? 0) || Math.min(179, tugMaxH / (tugRatio ?? .26));
  const tugHeight = tugRatio ? tugRatio * tugWidth : Math.min(48, tugMaxH);
  const sideWidth = factor * (actual.tug ?? 0) || Math.min(179, 36 / (ratios.side ?? .2));
  const towLength = factor * (actual.target ?? 0);
  const targetWidth = towLength ? towLength / Math.max(1, shape)
    : Math.min(upright ? 58 : 50, (upperTowOnly ? 36 : upright ? 50 : 58) / shape);
  const targetSideWidth = towLength || Math.min(50, 36 / (ratios.targetSide ?? .25));
  const towW = target?.kind === 'buoy' ? 30 : Math.max(targetWidth * (upright ? shape : 1), dual ? targetSideWidth : 0);
  const towH = target?.kind === 'buoy' ? 30 : targetWidth * (upright ? 1 : shape);
  const tugW = both ? Math.max(tugWidth, sideWidth) : tugWidth;
  const free = 386 - tugW - towW - 142;
  const margin = Math.max(0, free / 2);
  // The paired plan can contain a 79 mm hull between 117 and 197 mm.
  // Keep the free heights so horizontal edits never erase a manual placement.
  const vesselAxis = paired ? 157 : mid;
  const center = layout?.centered ? vesselAxis : paired ? deckY : mid;
  const freeY = {
    tug: layout?.tugCenter?.y ?? vesselAxis,
    tow: layout?.targetCenter?.y ?? vesselAxis + ((target?.y ?? mid) - mid),
  };
  const tugX = !scale && !layout?.tugCenter ? 310.5 : clamp(layout?.tugCenter?.x ?? (402 - tugW / 2),
    target ? 403 - tugW / 2 - margin : 174 + tugW / 2, 403 - tugW / 2);
  const tugY = upperTugOnly ? profileY : clamp(layout?.centered ? center : freeY.tug,
    (paired ? 117 : 61) + tugHeight / 2, 197 - tugHeight / 2);
  const tug: Frame = { x: tugX, y: tugY, w: tugWidth, h: tugHeight,
    rotation: !profile && ratios.tug && plan.vessel === 'SUROIT' ? plan.orientation : 0 };
  const tugSide = both ? { x: tugX, y: profileY, w: sideWidth, h: ratios.side ? sideWidth * ratios.side : 36, rotation: 0 } : undefined;
  const tx = !scale && !layout?.targetCenter ? target?.x ?? 45 : clamp(layout?.targetCenter?.x ?? (17 + towW / 2 + (target?.x ?? 45) - 45),
    15 + towW / 2, 17 + towW / 2 + margin);
  const ty = upperTowOnly ? profileY : clamp(layout?.centered ? center : freeY.tow,
    (paired ? 117 : 53) + towH / 2, 202 - towH / 2);
  const tow: Frame | undefined = target && { x: tx, y: ty, rotation, w: target.kind === 'buoy' ? 30 : targetWidth,
    h: target.kind === 'buoy' ? 30 : targetWidth * shape };
  const towSide: Frame | undefined = dual ? { x: tx, y: profileY, w: targetSideWidth, h: targetSideWidth * (ratios.targetSide ?? .25), rotation: 0 }
    : paired && tow && target?.kind === 'buoy' ? { ...tow, y: profileY } : undefined;
  if (target?.kind === 'towed' && target.automatic) {
    if (tow && !(side ? target.profilePath : target.path)) tow.automatic = target.automatic;
    if (towSide && !target.profilePath) towSide.automatic = target.automatic;
  }
  const left = !target ? 26 : scale || layout?.targetCenter ? tx + towW / 2 + 9 : 86;
  const right = scale || layout?.tugCenter ? tugX - tugW / 2 - 4 : 220;
  const railEnd = right;
  const defaultX = !tugRatio ? 48 : plan.vessel === 'SUROIT' ? 37 : plan.vessel === 'LANDEMER' ? 38.5 : 48.5;
  const lanes = [plan.markers, ...plan.extraLines ?? []].map((rows, i, all) => {
    const settings = layout?.lines?.[i] ?? {};
    const count = all.length;
    const spacing = paired ? (count === 2 ? 50 : 33) : (count === 2 ? 76 : 52);
    const rowY = center + (i - (count - 1) / 2) * spacing;
    const dy = paired ? (count === 1 ? 6 : count === 2 ? 3 : 1) : (count === 1 ? 10 : count === 2 ? 5 : 2);
    const y = layout?.centered ? rowY : rowY + clamp(settings.rise ?? 0, -dy, dy);
    const parts = rows[0].symbol === 'bridle' ? junctionParts(rows) : undefined;
    const base = left + (target ? 49 : 65);
    const free = parts ? parts.rest.length + Number(!!parts.tow) - Number(i === 0) : rows.length;
    const start = parts ? clamp(base + (settings.plateOffset ?? 0), left + 31,
      railEnd - (parts.outlet ? 12 : 3) - Math.max(9, free * 9)) : left;
    const winch = upperTugOnly ? { x: right + 5, y }
      : sheetPoint(tug, (profile ? settings.tugSide : settings.tug) ?? { x: defaultX, y: 50 });
    const maxRise = paired ? (count === 1 ? 31 : count === 2 ? 14 : 10)
      : (count === 1 ? 49 : count === 2 ? 25 : 15) - 2.82;
    const autoAngle = bridleAngle(rows[0]) ?? Math.atan2(maxRise, start - 8.72 - left) * 360 / Math.PI;
    return { settings, rows, parts, y, rowY, dy, start, base, winch, angle: settings.angle ?? autoAngle, autoAngle, maxRise };
  });
  // Both projections share the same equipment, chain order and longitudinal
  // positions. A single supplied view stays on its own row, without a diagonal
  // connection to the other projection.
  const main = { lanes, tug: upperTugOnly ? undefined : tug, tow: upperTowOnly ? undefined : tow,
    profile, side, center, span: paired ? 46 : 72 };
  const profileTug = upperTugOnly ? tug : tugSide;
  const profileTow = upperTowOnly ? tow : towSide;
  const upper = paired ? {
    tug: profileTug, tow: profileTow, profile: true, side: true, center: profileY, span: 22,
    lanes: lanes.map((lane, i) => {
      const count = lanes.length;
      const y = profileY + (i - (count - 1) / 2) * (count === 2 ? 23 : 16);
      const winch = profileTug ? sheetPoint(profileTug, lane.settings.tugSide ?? { x: defaultX, y: 50 }) : { x: right, y };
      return { ...lane, y, winch };
    }),
  } : undefined;
  return { tug, tugSide, tow, towSide, profile, side, scale, left, right, railEnd, lanes, main, upper, freeY };
}

export type SheetLayout = ReturnType<typeof sheetLayout>;
export type Lane = SheetLayout['lanes'][number];
export type Projection = SheetLayout['main'];

export function towAnchor(frame: Frame, line: LineLayout, key: 'port' | 'starboard' | 'single',
  profile: boolean, endY: number, buoy: boolean, center = mid, span = 72) {
  const saved = profile ? line[`${key}Side` as const] : line[key];
  if (saved) return sheetPoint(frame, saved);
  if (buoy && profile) return { x: frame.x + frame.w / 2, y: frame.y };
  const { width, height } = extent(frame);
  const f = clamp((endY - center) / span, -.95, .95);
  if (frame.automatic && frame.rotation === 0) {
    return sheetPoint(frame, schematicAnchor(frame.automatic, profile ? 'profile' : 'plan', f));
  }
  if (frame.automatic?.bow && frame.rotation % 180) {
    return { x: frame.x + width / 2, y: frame.y + clamp(f, -.6, .6) * height / 2 };
  }
  return { x: frame.x + width / 2 * (buoy ? Math.sqrt(1 - f * f) : 1), y: frame.y + f * height / 2 };
}

// The outlet stays fixed. The sum of the two unit vectors gives the angular
// bisector without weighting the longer bridle leg more heavily.
export function bridleRotation(outlet: Point, port: Point, starboard: Point) {
  const directions = [port, starboard].map(p => {
    const dx = outlet.x - p.x, dy = outlet.y - p.y;
    const d = Math.hypot(dx, dy) || 1;
    return { x: dx / d, y: dy / d };
  });
  const x = directions[0].x + directions[1].x, y = directions[0].y + directions[1].y;
  return Math.hypot(x, y) < 1e-8 ? 0 : Math.atan2(y, x);
}

export function profileBridleAnchor(frame: Frame, settings: LineLayout, endY: number, buoy: boolean, center: number, span: number) {
  // Keep old placements intact on load, including an independently moved starboard end.
  const saved = settings.portSide ?? settings.starboardSide;
  return saved ? sheetPoint(frame, saved) : towAnchor(frame, settings, 'port', true, endY, buoy, center, span);
}

export function legGeometry(lane: Lane, left: number) {
  const a = lane.angle * Math.PI / 360, cos = Math.cos(a), sin = Math.sin(a);
  const inputX = lane.start - 8.72;
  const length = Math.min((inputX - left) / cos, lane.maxRise / sin);
  return { length, cos, sin, x: inputX - length * cos, rise: length * sin };
}

// A divider moves the boundary shared by adjacent fittings. Each interval
// retains its minimum space, even after resizing the ships or adding a line.
export function rail(lane: Lane, end: number, main: boolean) {
  const { rows, parts, settings, start } = lane;
  const offset = parts ? 1 + Number(!!parts.portPin) + Number(!!parts.starboardPin) + Number(!!parts.plate) : 0;
  const sequence = rows.slice(offset, main ? -1 : undefined);
  const free = parts?.outlet ? sequence.slice(1) : sequence;
  const from = start + (parts?.outlet ? 11 : parts ? 2.2 : 0);
  const weights = free.map(row => row.symbol === 'shackle' ? (sequence.length > 4 ? .9 : .38) : row.symbol === 'wire' ? 1.65 : 1);
  const total = weights.reduce((sum, w) => sum + w, 0);
  const min = Math.min(9, (end - from) / Math.max(free.length, 1));
  const room = end - from - min * free.length;
  const boundaries = [from];
  let sum = 0;
  for (let i = 1; i < free.length; i++) {
    sum += weights[i - 1];
    const value = settings.divisions?.length === free.length - 1 ? settings.divisions[i - 1] * (end - from)
      : min * i + room * sum / total;
    boundaries.push(clamp(from + value, boundaries[i - 1] + min, end - (free.length - i) * min));
  }
  boundaries.push(end);
  return { boundaries, min, sequence, offset };
}
