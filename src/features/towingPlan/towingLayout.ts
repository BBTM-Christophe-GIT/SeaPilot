import type { jsPDF } from 'jspdf';
import { schematicAnchor, type TowedShape } from '../projects/towedSchematic';
import type { DrawingSources } from './towingDrawingSources';
import { arrangeFormation } from './towingFormation';
import { hullMargin, type HullMargin } from './towingHull';
import { junctionParts } from './towingJunction';
import { bridleAngle, planLines, towedViews, type LineLayout, type Point, type TowingDraft } from './towingPlanModel';

export interface Frame extends Point { w: number; h: number; rotation: number; automatic?: TowedShape; facing?: number; margin?: HullMargin }
export interface Ratios {
  tug?: number; side?: number; target?: number; targetSide?: number; second?: number; secondSide?: number;
  tugMargin?: HullMargin; towMargin?: HullMargin; secondMargin?: HullMargin;
  tugSideMargin?: HullMargin; towSideMargin?: HullMargin; secondSideMargin?: HullMargin;
}
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const decimal = (n: number) => Math.round(n * 100) / 100;
export const mid = 134;
const profileY = 72;
const deckY = 155;
// Provisional image ordinates for imported drawings. Neither is a freeboard measurement.
export const tugDeckDefault = 65;
export const towDeckDefault = 50;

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
    target: ratio(assets.targetImage), targetSide: ratio(assets.targetProfileImage),
    second: ratio(assets.secondDrawing), secondSide: ratio(assets.secondProfileImage) };
}

export async function layoutRatios(doc: jsPDF, assets: DrawingSources, docked: boolean) {
  const ratios = drawingRatios(doc, assets);
  if (docked) {
    [ratios.tugMargin, ratios.towMargin, ratios.secondMargin, ratios.tugSideMargin, ratios.towSideMargin, ratios.secondSideMargin] =
      await Promise.all([assets.drawing, assets.targetImage, assets.secondDrawing, assets.profileImage,
        assets.targetProfileImage, assets.secondProfileImage].map(hullMargin));
  }
  return ratios;
}

function contactHeight(frame: Frame, margin?: HullMargin) {
  if (frame.rotation % 180 || !margin) return extent(frame).height;
  frame.margin = frame.rotation === 180 ? { top: margin.bottom, bottom: margin.top } : margin;
  return frame.h * (1 - margin.top - margin.bottom);
}

function contactCenter(frame: Frame, center: number) {
  const extra = frame.margin;
  return center + (extra ? (extra.bottom - extra.top) * frame.h / 2 : 0);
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

function defaultWinchX(vessel: string) {
  return vessel === 'SUROIT' ? 37 : vessel === 'LANDEMER' ? 38.5 : 48.5;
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
  const alongsideSide = target?.kind === 'towed' && !profile && !side ? layout?.alongside : undefined;
  const quay = layout?.quay?.hidden ? undefined : layout?.quay;
  const rotation = !side && target?.kind === 'towed' && (!alongsideSide || target.rotation % 180 === 0) ? target.rotation : 0;
  const upright = !!(rotation % 180);
  const tugMaxH = upperTugOnly ? 36 : paired ? 79 : 105;
  const towMaxH = upperTowOnly ? 36 : paired ? 79 : 115;
  const shape = targetRatio ?? .375;
  const tw = (upright ? shape : 1) / Math.max(1, shape);
  const th = (upright ? 1 : shape) / Math.max(1, shape);
  const targetSpan = Math.max(tw, dual ? 1 : 0);
  // Keep the train detail to the left when the vessels are side by side.
  // Reserve the same common scale for both hulls, including the profile inset.
  // Alongside, both side selectors refer to the tow, including when it faces left.
  const quayAbove = (quay?.side === 'port') !== (!!alongsideSide && rotation === 180);
  const berthTop = (paired ? 84 : 49) + (quay && quayAbove ? 13 : 0) + 10;
  const berthBottom = 195 - (quay && !quayAbove ? 13 : 0);
  const berthHeight = berthBottom - berthTop;
  // Aligned decks may put one whole profile above the quay and the other below.
  // Reserve that combined height before choosing the common scale for all views.
  const gap = paired ? 30 : 63;
  const tRatio = (quay?.tugDeck ?? tugDeckDefault) / 100;
  const automatic = target?.kind === 'towed' && !target.profilePath && target.automatic;
  const rRatio = (automatic ? schematicAnchor(automatic, 'profile', 0).y : quay?.towDeck ?? towDeckDefault) / 100;
  function profileSpace(t: number, r: number) {
    const above = Math.max(t * tRatio, r * rRatio);
    const below = Math.max(t * (1 - tRatio), r * (1 - rRatio));
    return { above, below, fit: 2 * gap / (above + below) };
  }
  let scale: number | undefined;
  if (target?.kind === 'towed' && actual.tug && actual.target && tugRatio && targetRatio &&
    (!dual || ratios.targetSide) && (!both || ratios.side)) {
    const deckFit = quay && (profile || both) && (side || dual)
      ? profileSpace(actual.tug * ratios.side!, actual.target * (side ? th : ratios.targetSide!)).fit : Infinity;
    const fit = Math.min(deckFit, alongsideSide && !paired ? Infinity : 212 / (actual.tug + actual.target * targetSpan),
      alongsideSide ? berthHeight / (actual.tug * tugRatio + actual.target * th) : Infinity,
      179 / actual.tug, 190 / (actual.target * targetSpan), tugMaxH / (actual.tug * tugRatio),
      towMaxH / (actual.target * th), both ? 36 / (actual.tug * ratios.side!) : Infinity,
      dual ? 36 / (actual.target * ratios.targetSide!) : Infinity);
    // Round up the scale denominator, so both vessels always fit on an A3 sheet.
    scale = Math.ceil(1000 / fit);
  }
  const factor = scale ? 1000 / scale : 0;
  const tugFit = alongsideSide ? Math.min(tugMaxH, berthHeight / 2) : tugMaxH;
  const tugWidth = factor * (actual.tug ?? 0) || Math.min(179, tugFit / (tugRatio ?? .26));
  const tugHeight = tugRatio ? tugRatio * tugWidth : Math.min(48, tugFit);
  const sideWidth = factor * (actual.tug ?? 0) || Math.min(179, 36 / (ratios.side ?? .2));
  const towLength = factor * (actual.target ?? 0);
  const targetWidth = towLength ? towLength / Math.max(1, shape)
    : alongsideSide ? Math.min(185, berthHeight / 2 / shape)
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
  // Align the freeboard decks, not the top edges of the source images.
  // Use the generated hull's own deck ordinate even when it has tall spuds.
  function alignDeck(t: Frame | undefined, r: Frame | undefined, axis: number) {
    if (!quay) return undefined;
    const { above, below, fit } = profileSpace(t?.h ?? 0, r?.h ?? 0);
    // Without both lengths, constrain the unscaled fallback images together.
    const k = scale ? 1 : Math.min(1, fit);
    if (k < 1) {
      for (const frame of [t, r]) {
        if (!frame) continue;
        frame.w *= k;
        frame.h *= k;
      }
    }
    const deck = clamp(axis, axis - gap + above * k, axis + gap - below * k);
    if (t) t.y = deck + (.5 - tRatio) * t.h;
    if (r) r.y = deck + (.5 - rRatio) * r.h;
    return deck;
  }
  const mainDeck = !paired && (profile || side) ? alignDeck(profile ? tug : undefined,
    side && target?.kind === 'towed' ? tow : undefined, mid) : undefined;
  const upperDeck = paired ? alignDeck(upperTugOnly ? tug : tugSide,
    target?.kind === 'towed' ? upperTowOnly ? tow : towSide : undefined, profileY) : undefined;
  const alongside = alongsideSide && tow ? { side: alongsideSide,
    travel: Math.min(95, Math.max(12, Math.max(tugWidth, towW) * .44)) } : undefined;
  let quayFace = quay ? quayAbove ? paired ? 93 : 59 : 195 : undefined;
  if (alongside && tow) {
    const dir = (alongside.side === 'port' ? -1 : 1) * (rotation === 180 ? -1 : 1);
    const separation = (layout?.alongsideOffset ?? 0) * alongside.travel / 100;
    // Keep both extents within the same 204 mm drawing window even at full travel.
    const minX = Math.min(-towW / 2, separation - tugWidth / 2);
    const maxX = Math.max(towW / 2, separation + tugWidth / 2);
    const safeOffset = Math.sign(separation) * Math.min(Math.abs(separation), 204 - (tugWidth + towW) / 2);
    const middle = maxX - minX <= 204 ? 300 - (minX + maxX) / 2 : 300 - Math.sign(separation) * (102 - towW / 2);
    tug.x = middle + safeOffset;
    tow.x = middle;
    const centre = (berthTop + berthBottom) / 2;
    // The common edge between the hulls stays fixed when sliding fore and aft.
    const tugHull = contactHeight(tug, ratios.tugMargin);
    const towHull = contactHeight(tow, ratios.towMargin);
    tug.y = contactCenter(tug, centre + dir * towHull / 2);
    tow.y = contactCenter(tow, centre - dir * tugHull / 2);
    tow.facing = dir;
    if (quay) quayFace = centre + (quayAbove ? -1 : 1) * (tugHull + towHull) / 2;
  } else if (quayFace !== undefined && mainDeck === undefined) {
    // All plan views on this row berth at the same quay edge. Do not move
    // the profile inset or overwrite free positions saved in the draft.
    const edge = quayFace;
    const berth = (frame: Frame, margin?: HullMargin) => {
      const height = contactHeight(frame, margin);
      frame.y = contactCenter(frame, edge + (quayAbove ? 1 : -1) * height / 2);
    };
    if (!upperTugOnly) berth(tug, ratios.tugMargin);
    if (!upperTowOnly && target?.kind === 'towed' && tow) berth(tow, ratios.towMargin);
  }
  const profileTug = upperTugOnly ? tug : tugSide;
  const profileTow = upperTowOnly ? tow : towSide;
  // When the primary tug has only a profile but the tow has both views,
  // keep the assistant's deck anchors on the sheet and its profile in the inset.
  const mainProfile = profile && !(plan.secondTrain && upperTugOnly);
  const mainSide = side && !(plan.secondTrain && upperTowOnly);
  const formation = arrangeFormation(plan, ratios, {
    tug: upperTugOnly ? undefined : tug, tow: upperTowOnly ? undefined : tow, profile: mainProfile, side: mainSide,
    top: berthTop, bottom: berthBottom, upper: false, deck: mainDeck,
  }, paired ? { tug: profileTug, tow: profileTow, side: true, profile: true, deck: upperDeck,
    top: profileY - 26, bottom: profileY + 23, upper: true } : undefined,
  quayAbove, !!alongside, [tRatio, rRatio]);
  if (formation) {
    scale = formation.scale;
    quayFace = formation.main.face;
  }
  const inlineLeft = formation?.main.railLeft ?? (!target ? 26 : scale || layout?.targetCenter ? tx + towW / 2 + 9 : 86);
  const inlineRight = formation?.main.railEnd ?? (scale || layout?.tugCenter ? tugX - tugW / 2 - 4 : 220);
  const left = formation?.push ? 248 : alongside ? 18 : inlineLeft;
  const right = formation?.push ? 401 : alongside ? 178 : inlineRight;
  const railEnd = right;
  const defaultX = !tugRatio ? 48 : defaultWinchX(plan.vessel);
  const secondX = plan.secondTug?.kind === 'fleet' ? defaultWinchX(plan.secondTug.name) : 48.5;
  const assistantSide = formation?.assistAbove ? -1 : 1;
  const lines = planLines(plan), count = lines.length;
  // Spacing and free vertical travel in mm for one to four trains.
  const spacing = (paired ? [0, 50, 33, 25] : [0, 76, 52, 38])[count - 1];
  const insetSpacing = [0, 23, 16, 12][count - 1];
  const dy = (paired ? [6, 3, 1, 1] : [10, 5, 2, 2])[count - 1];
  const maxRise = paired ? [31, 14, 10, 7][count - 1] : [49, 25, 15, 12][count - 1] - 2.82;
  const lanes = lines.map((rows, i) => {
    const settings = layout?.lines?.[i] ?? {};
    const second = !!plan.secondTrain && i === count - 1;
    // Keep indexes stable for the table, certificates and saved anchors.
    // Change only the physical order to avoid crossing the towing lines.
    const order = plan.secondTrain && formation?.assistAbove ? (second ? 0 : i + 1) : i;
    const rowY = center + (order - (count - 1) / 2) * spacing;
    const y = layout?.centered ? rowY : rowY + clamp(settings.rise ?? 0, -dy, dy);
    const parts = rows[0].symbol === 'bridle' ? junctionParts(rows) : undefined;
    const base = left + (target ? 49 : 65);
    const free = parts ? parts.rest.length + Number(!!parts.tow) - Number(i === 0 || second) : rows.length;
    const start = parts ? clamp(base + (settings.plateOffset ?? 0), left + 31,
      railEnd - (parts.outlet ? 12 : 3) - Math.max(9, free * 9)) : left;
    const frame = second ? formation?.main.second : upperTugOnly ? undefined : tug;
    const contact = second && !mainSide && !!(formation?.push || alongside) ? assistantSide : undefined;
    const facing = contact ?? tow?.facing;
    const winch = !frame ? { x: right + 5, y }
      : sheetPoint(frame, (mainProfile ? settings.tugSide : settings.tug) ?? { x: second ? secondX : defaultX,
        y: facing ? 50 - facing * (frame.rotation === 180 ? -15 : 15) : 50 });
    const autoAngle = bridleAngle(rows[0]) ?? Math.atan2(maxRise, start - 8.72 - left) * 360 / Math.PI;
    return { settings, rows, parts, y, rowY, dy, start, base, winch, angle: settings.angle ?? autoAngle, autoAngle, maxRise,
      second, order, contact };
  });
  // Both projections share the same equipment, chain order and longitudinal
  // positions. A single supplied view stays on its own row, without a diagonal
  // connection to the other projection.
  const main = { lanes, tug: upperTugOnly ? undefined : tug, tow: upperTowOnly ? undefined : tow,
    profile: mainProfile, side: mainSide, center, span: paired ? 46 : 72, deck: formation && mainDeck != null ? formation.main.face : mainDeck, left, end: right,
    second: formation?.main.second };
  const upperLeft = formation?.upper?.railLeft ?? inlineLeft;
  const upperRight = formation?.upper?.railEnd ?? inlineRight;
  const upper = paired ? {
    tug: profileTug, tow: profileTow, profile: true, side: true, center: profileY, span: 22, deck: formation?.upper?.face ?? upperDeck, left: upperLeft, end: upperRight, second: formation?.upper?.second,
    lanes: lanes.map(lane => {
      const y = profileY + (lane.order - (count - 1) / 2) * insetSpacing;
      const frame = lane.second ? formation?.upper?.second : profileTug;
      const winch = frame ? sheetPoint(frame, lane.settings.tugSide ?? { x: lane.second ? secondX : defaultX, y: 50 }) : { x: upperRight, y };
      const start = alongside || formation ? upperLeft + (lane.start - left) * (upperRight - upperLeft) / (right - left) : lane.start;
      return { ...lane, y, winch, start, contact: undefined };
    }),
  } : undefined;
  return { tug, tugSide, tow, towSide, profile, side, scale, left, right, railEnd, lanes, main, upper, freeY, alongside, quayAbove, quayFace, formation };
}

export type SheetLayout = ReturnType<typeof sheetLayout>;
export type Lane = SheetLayout['lanes'][number];
export type Projection = SheetLayout['main'];

export function towAnchor(frame: Frame, line: LineLayout, key: 'port' | 'starboard' | 'single',
  profile: boolean, endY: number, buoy: boolean, center = mid, span = 72) {
  const saved = profile ? line[`${key}Side` as const] : line[key];
  if (saved) return sheetPoint(frame, saved);
  if (frame.facing && !profile) {
    const shift = key === 'port' ? -.2 : key === 'starboard' ? .2 : 0;
    return { x: frame.x + (shift + clamp((endY - center) / span, -1, 1) * .1) * frame.w,
      y: frame.y + frame.facing * frame.h * .36 };
  }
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

// The handles and the projected connections must use the same end of the eye.
export function connectionAnchor(frame: Frame, view: Projection, lane: Lane, key: 'port' | 'starboard' | 'single', buoy: boolean) {
  if (lane.contact) frame = { ...frame, facing: lane.contact };
  const leg = legGeometry(lane, view.left);
  const material = lane.parts?.bridle.legSymbols?.[key === 'port' ? 0 : 1];
  const inset = material === 'chain' ? .45 : .95;
  const y = lane.y + (key === 'single' ? 0 : (leg.rise + 2.82 - inset * leg.sin) * (key === 'port' ? -1 : 1));
  const anchor = towAnchor(frame, lane.settings, key, view.side, y, buoy, view.center, view.span);
  if (!frame.facing || key === 'single' || lane.settings[key]) return anchor;
  const gap = Math.abs(lane.winch.y - anchor.y);
  const spread = Math.min(frame.w * .28, gap * .64 * Math.tan(lane.angle * Math.PI / 360));
  const travel = frame.w * .42 - spread;
  const axis = frame.x + clamp(lane.winch.x - frame.x, -travel, travel);
  return { x: axis + (key === 'port' ? -spread : spread), y: anchor.y };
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
  const sequence = rows.slice(offset, main || lane.second ? -1 : undefined);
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
