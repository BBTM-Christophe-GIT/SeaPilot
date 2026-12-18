import { capacityLabel, forceLabel, loadLabel, planForce, validAdjustment, type LoadAdjustment } from './towingLoads';
import { isSecondTug, type SecondTug } from './towingSecondTugModel';
import type { TowingPlanItem } from './towingPlanQueries';
import { isTowedDrawing, type TowedDrawing } from '../projects/projectTowedDrawings';

export const symbols = {
  bridle: 'Patte d’oie', shackle: 'Manille', line: 'Cordage', wire: 'Câble acier', winch: 'Treuil',
  dyneema: 'Dyneema', dyneema_eye: 'Dyneema avec boucle', hook: 'Croc', chain: 'Chaîne', plate: 'Plaque triangulaire',
} as const;
export type SymbolKind = keyof typeof symbols;
export const ropeSymbols = ['dyneema', 'dyneema_eye', 'wire', 'line', 'chain'] as const;
export type RopeSymbol = typeof ropeSymbols[number];
export type Leg = 'port' | 'starboard';
export interface Equipment {
  id: number;
  reference: string;
  kind: TowingPlanItem['kind'];
  service: number;
  assignment: number;
  description: string;
  swl: string;
  mbl?: string;
  factor?: number;
  lengthM?: number;
  adjustment?: LoadAdjustment;
  // Resultant load documented for the two-leg configuration, in tf.
  bridleMbl?: number;
  bridleMblAngle?: number;
  bridleSide?: Leg;
}

export interface Bridle {
  port?: number;
  starboard?: number;
  spacing?: number;
  limit?: number;
}

export type TowTarget = {
  x: number;
  y: number;
  rotation: 0 | 90 | 180 | 270;
} & ({ kind: 'buoy'; name: string } | ({ kind: 'towed' } & TowedDrawing));

// Project files are immutable. Generated views also depend on the exact
// geometry saved with each plan, regardless of JSON property order.
export function towedDrawingKey({ id, path, profilePath, automatic: shape }: TowedDrawing) {
  return JSON.stringify([id, path, profilePath, shape && [
    shape.v, shape.length, shape.breadth, shape.draft, shape.bow, shape.spud,
  ]]);
}

export function towedViews({ path, profilePath, automatic }: TowedDrawing) {
  return { plan: !!(path || automatic), profile: !!(profilePath || automatic) };
}

export function towedViewLabel({ path, profilePath, automatic }: TowedDrawing) {
  if (!automatic) return path ? (profilePath ? 'Vue en plan et vue de profil' : 'Vue en plan') : 'Vue de profil';
  if (path) return 'Vue en plan fournie · Vue de profil automatique';
  if (profilePath) return 'Vue en plan automatique · Vue de profil fournie';
  return 'Vues en plan et de profil automatiques';
}

export interface Marker {
  symbol: SymbolKind;
  name: string;
  items: Equipment[];
  details: string;
  capacity: string;
  breaking: string;
  factor?: number;
  lengthM?: number;
  bridle?: Bridle;
  manualSymbol?: boolean;
  leg?: Leg;
  // Only the central shackle is tagged. A legacy shackle after the bridle
  // is the outlet of an implicit triangular plate.
  junction?: 'shackle';
  legSymbols?: [RopeSymbol, RopeSymbol];
}

export interface GearMarker {
  id: string;
  name: string;
  details: string;
  swl: string;
  x: number;
  y: number;
  profileX: number;
  profileY: number;
}

export interface Point { x: number; y: number }
export const attachmentKeys = ['tug', 'tugSide', 'single', 'port', 'starboard', 'singleSide', 'portSide', 'starboardSide'] as const;
export type AttachmentKey = typeof attachmentKeys[number];
export interface LineLayout extends Partial<Record<AttachmentKey, Point>> {
  angle?: number;
  plateOffset?: number;
  rise?: number;
  divisions?: number[];
}
export interface Quay {
  hidden?: boolean;
  side: Leg;
  spacingM: number;
  // Freeboard deck height measured from the top of each profile image.
  tugDeck?: number;
  towDeck?: number;
}
export interface PlanLayout {
  push?: { contact: boolean; gapM: number };
  alongside?: Leg;
  alongsideOffset?: number;
  quay?: Quay;
  centered?: boolean;
  tugLengthM?: number;
  targetLengthM?: number;
  targetView?: 'plan' | 'profile' | 'both';
  tugCenter?: Point;
  targetCenter?: Point;
  lines?: LineLayout[];
}

export interface TowingDraft {
  title: string;
  date: string;
  vessel: string;
  orientation: 0 | 180;
  version: number;
  markers: Marker[];
  extraLines?: Marker[][];
  symbolRevision?: number;
  layout?: PlanLayout;
  secondTug?: SecondTug;
  secondTrain?: Marker[];
  showStrength?: boolean;
  target?: TowTarget;
  view?: 'plan' | 'profile' | 'both';
  gear?: GearMarker[];
  profilePath?: string;
  planPath?: string;
}

export const MAX_MARKERS = 10;
export const MAX_EXTRA_LINES = 2;
export const targetBounds = { x: [40, 56], y: [93, 165] } as const;

// All consumers use the same order, independent of how the hulls are displayed.
// The optional second train is always last and has its own fixed point.
export function planLines(plan: TowingDraft): Marker[][] {
  const lines = [plan.markers, ...plan.extraLines ?? []];
  if (plan.secondTrain) lines.push(plan.secondTrain);
  return lines;
}

export function allMarkers(plan: TowingDraft) {
  return planLines(plan).flat();
}

// True included angle of the triangle of taut, straight legs, not the
// apparent angle on the unscaled drawing. Reject flat/impossible triangles.
export function bridleAngle(row: Marker): number | null {
  if (row.symbol !== 'bridle' || !row.bridle) return null;
  const { port: a, starboard: b, spacing: d } = row.bridle;
  if (!a || !b || !d || ![a, b, d].every(n => Number.isFinite(n) && n > 0)
    || d <= Math.abs(a - b) || d >= a + b) return null;
  const cosine = (a * a + b * b - d * d) / (2 * a * b);
  return Math.acos(Math.min(1, Math.max(-1, cosine))) * 180 / Math.PI;
}

export function bridleLimitExceeded(row: Marker) {
  const angle = bridleAngle(row);
  return angle !== null && row.bridle?.limit != null && angle > row.bridle.limit + 1e-8;
}

export function bridleError(row: Marker) {
  if (!row.bridle) return '';
  const { limit, port, starboard, spacing } = row.bridle;
  if (limit != null && (!Number.isFinite(limit) || limit <= 0 || limit >= 180)) return 'La limite doit être comprise entre 0° et 180° exclus.';
  if ([port, starboard, spacing].every(value => value == null)) return '';
  if ([port, starboard, spacing].some(value => value == null)) return 'Indiquez la longueur des brins et l’écartement pour calculer l’angle.';
  return bridleAngle(row) === null ? 'Les trois dimensions doivent former un triangle non aplati.' : '';
}

export function marker(symbol: SymbolKind, name: string = symbols[symbol]): Marker {
  return { symbol, name, items: [], details: '', capacity: '', breaking: '' };
}

export function todayInParis() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' }).format(new Date());
}

export function newTowingPlan(vessel: string): TowingDraft {
  return {
    title: 'Plan de remorquage type', date: todayInParis(), vessel, orientation: vessel === 'SUROIT' ? 180 : 0, version: 1,
    markers: [marker('bridle'), marker('shackle', 'Manille lyre'), marker('line', 'Fusible'),
      marker('shackle', 'Manille lyre'), marker('wire', 'Remorque principale'),
      vessel === 'LANDEMER' ? { ...marker('winch', 'Point de remorquage'), details: 'Position à confirmer' } : marker('winch', 'Treuil de remorquage')],
  };
}

export function equipmentSnapshot(item: TowingPlanItem): Equipment {
  return {
    id: item.id, reference: item.reference, kind: item.kind, service: item.service_version ?? 1,
    assignment: item.assignment_version ?? 1, description: item.description || item.material_type,
    swl: forceLabel(item.swl_tonnes, 't'), mbl: forceLabel(item.mbl_tonnes, 'tf'),
    factor: item.mbl_factor ?? 5, lengthM: item.length_m ?? undefined,
    ...(item.kind === 'lifting' && item.bridle_mbl_tonnes != null && {
      bridleMbl: item.bridle_mbl_tonnes, bridleMblAngle: item.bridle_mbl_angle_deg ?? undefined,
    }),
  };
}

export function matchEquipment(items: TowingPlanItem[], snapshot: Equipment) {
  return items.find(item => item.id === snapshot.id && item.active && item.kind === snapshot.kind
    && (item.service_version ?? 1) === snapshot.service && (item.assignment_version ?? 1) === snapshot.assignment);
}

export function sharedLength(items: Equipment[]) {
  const values = new Set(items.map(item => item.lengthM).filter(n => n !== undefined));
  return values.size === 1 ? [...values][0] : undefined;
}

export function selectEquipment(row: Marker, items: Equipment[]): Marker {
  return { ...row, items, details: '', capacity: '', breaking: '', factor: undefined,
    lengthM: row.symbol === 'bridle' ? undefined : sharedLength(items) };
}

export function markerCapacity(row: Marker) {
  if (row.symbol === 'winch') return row.capacity;
  return row.capacity || !row.items.length ? capacityLabel(row) : pieceValues(row, 'swl');
}

export function sameBridleRating(a: Equipment, b: Equipment) {
  return a.bridleMbl === b.bridleMbl && a.bridleMblAngle === b.bridleMblAngle;
}

export function bridleRatingLabel(item?: Equipment) {
  if (item?.kind !== 'lifting' || item.bridleMbl == null) return '';
  const limit = item.bridleMblAngle;
  return forceLabel(item.bridleMbl, 'tf') + (limit == null ? '' : ' jusqu’à ' + limit.toLocaleString('fr-FR', { maximumSignificantDigits: 17 }) + '°');
}

export function markerBreaking(row: Marker) {
  if (row.symbol === 'winch') return row.breaking;
  if (row.breaking) return planForce(row.breaking, 'tf');
  return row.items.length ? pieceValues(row, 'mbl') : loadLabel(row);
}

function pieceValues(row: Marker, field: 'swl' | 'mbl') {
  const values = row.items.map(item => (field === 'swl' ? capacityLabel(row, item) : loadLabel(row, item)) || '-');
  if (values.every(value => value === '-')) return '';
  return values.length === 2 && values[0] === values[1] ? values[0] + ' / pièce' : values.join(' / ');
}

export function markerDetails(row: Marker) {
  return row.details || [...new Set(row.items.map(item => item.description))].join(' / ');
}

const within = (value: number, min: number, max: number) => Number.isFinite(value) && value >= min && value <= max;
const validLength = (n?: number) => n === undefined || (Number.isFinite(n) && n > 0 && n <= 10000);

function validLayout(layout: PlanLayout, withSecond: boolean) {
  const record = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v);
  return record(layout) && validLength(layout.tugLengthM) && validLength(layout.targetLengthM)
    && (layout.push === undefined || (record(layout.push) && typeof layout.push.contact === 'boolean'
      && within(layout.push.gapM, .1, 1000) && !layout.alongside))
    && (layout.alongside === undefined || layout.alongside === 'port' || layout.alongside === 'starboard')
    && (layout.alongsideOffset === undefined || within(layout.alongsideOffset, -100, 100))
    && (layout.quay === undefined || (record(layout.quay)
      && (layout.quay.hidden === undefined || typeof layout.quay.hidden === 'boolean')
      && (layout.quay.side === 'port' || layout.quay.side === 'starboard') && within(layout.quay.spacingM, .1, 1000)
      && [layout.quay.tugDeck, layout.quay.towDeck].every(n => n === undefined || within(n, 0, 100))))
    && (layout.centered === undefined || typeof layout.centered === 'boolean')
    && (layout.targetView === undefined || ['plan', 'profile', 'both'].includes(layout.targetView))
    && [layout.targetCenter, layout.tugCenter].every(p => p === undefined || (p && within(p.x, 0, 420) && within(p.y, 0, 297)))
    && (layout.lines === undefined || (Array.isArray(layout.lines) && layout.lines.length <= 1 + MAX_EXTRA_LINES + Number(withSecond)
      && layout.lines.every(line => record(line) && (line.angle === undefined || within(line.angle, 1, 179))
        && (line.plateOffset === undefined || within(line.plateOffset, -420, 420))
        && (line.rise === undefined || within(line.rise, -160, 160))
        && (line.divisions === undefined || (Array.isArray(line.divisions) && line.divisions.length < MAX_MARKERS
          && line.divisions.every((value, i, a) => within(value, 0, 1) && (!i || value > a[i - 1]))))
        && attachmentKeys.every(key => {
          const point = line[key];
          return point === undefined || (point && within(point.x, 0, 100) && within(point.y, 0, 100));
        }))));
}

function validTarget(target: TowTarget) {
  return target && typeof target.name === 'string' && target.name.trim()
    && [0, 90, 180, 270].includes(target.rotation)
    && (['x', 'y'] as const).every(k => Number.isFinite(target[k])
      && target[k] >= targetBounds[k][0] && target[k] <= targetBounds[k][1])
    && (target.kind === 'buoy' || (target.kind === 'towed' && isTowedDrawing(target) && validLength(target.lengthOverallM)));
}

function validRow(row: Marker, index: number) {
  return row && Object.hasOwn(symbols, row.symbol) && Array.isArray(row.items)
    && row.items.length <= 2 && [row.name, row.details, row.capacity, row.breaking].every(field => typeof field === 'string')
    && (row.factor === undefined || (Number.isFinite(row.factor) && row.factor >= 1))
    && (row.lengthM === undefined || (row.symbol !== 'winch' && row.symbol !== 'bridle'
      && Number.isFinite(row.lengthM) && row.lengthM > 0 && row.lengthM <= 100000))
    && (row.symbol !== 'bridle' || index === 0)
    && (row.leg === undefined || (row.symbol === 'shackle' && ['port', 'starboard'].includes(row.leg)))
    && (row.junction === undefined || (row.junction === 'shackle' && row.symbol === 'shackle' && !row.leg && row.items.length <= 1))
    && (row.legSymbols === undefined || (row.symbol === 'bridle' && Array.isArray(row.legSymbols)
      && row.legSymbols.length === 2 && row.legSymbols.every(s => ropeSymbols.includes(s))))
    && (row.bridle === undefined || (row.symbol === 'bridle' && !!row.bridle
      && typeof row.bridle === 'object' && !Array.isArray(row.bridle) && !bridleError(row)))
    && row.items.every((item: Equipment) => item && Number.isSafeInteger(item.id)
      && (item.mbl === undefined || typeof item.mbl === 'string')
      && (item.factor === undefined || (Number.isFinite(item.factor) && item.factor >= 1))
      && (item.lengthM === undefined || (Number.isFinite(item.lengthM) && item.lengthM > 0 && item.lengthM <= 100000))
      && validAdjustment(item.adjustment)
      && (item.bridleMbl === undefined || (item.kind === 'lifting' && Number.isFinite(item.bridleMbl) && item.bridleMbl > 0))
      && (item.bridleMblAngle === undefined || (item.bridleMbl !== undefined && Number.isFinite(item.bridleMblAngle)
        && item.bridleMblAngle > 0 && item.bridleMblAngle < 180))
      && [item.swl, item.description, item.reference].every(field => typeof field === 'string'));
}

function validLine(rows: Marker[]) {
  if (!Array.isArray(rows) || !rows.length || !rows.every(validRow)) return false;
  if (rows.some((row, i) => row.junction && (rows[0].symbol !== 'bridle'
    || i !== rows.findIndex((part, index) => index > 0 && !part.leg)))) return false;
  return rows.every((row, i) => !row.leg || (rows[0].symbol === 'bridle'
    && (i === 1 || (i === 2 && rows[1].leg === 'port' && row.leg === 'starboard'))));
}

function validTrain(rows: Marker[]) {
  return validLine(rows) && rows.length >= 2 && rows.length <= MAX_MARKERS
    && rows.at(-1)?.symbol === 'winch' && !rows.slice(0, -1).some(row => row.symbol === 'winch');
}

function validGear(item: GearMarker) {
  return item && [item.id, item.name, item.details, item.swl].every(field => typeof field === 'string')
    && [item.x, item.y, item.profileX, item.profileY].every(value => Number.isFinite(value) && value >= 0 && value <= 100);
}

export function readTowingPlan(payload: unknown, vessel: string) {
  const draft = payload as TowingDraft;
  if (!draft || draft.vessel !== vessel || typeof draft.title !== 'string'
    || (draft.layout !== undefined && !validLayout(draft.layout, !!draft.secondTrain))
    || (draft.layout?.push && draft.target?.kind !== 'towed')
    || (draft.showStrength !== undefined && typeof draft.showStrength !== 'boolean')
    || (draft.secondTug !== undefined && !isSecondTug(draft.secondTug))
    || (draft.symbolRevision !== undefined && (!Number.isSafeInteger(draft.symbolRevision) || draft.symbolRevision < 1))
    || (draft.orientation !== undefined && draft.orientation !== 0 && draft.orientation !== 180)
    || (draft.target !== undefined && !validTarget(draft.target))
    || (draft.view !== undefined && !['plan', 'profile', 'both'].includes(draft.view))
    || (draft.planPath !== undefined && typeof draft.planPath !== 'string')
    || (draft.profilePath !== undefined && typeof draft.profilePath !== 'string')
    || ((draft.view === 'profile' || draft.view === 'both') && !draft.profilePath)
    || (draft.gear !== undefined && (!Array.isArray(draft.gear) || draft.gear.length > 10 || !draft.gear.every(validGear)))
    || !validTrain(draft.markers)
    || (draft.secondTrain !== undefined && (!draft.secondTug || !validTrain(draft.secondTrain)
      || (draft.secondTug.kind === 'generic' && draft.secondTrain.some(row => row.items.length))))
    || (draft.extraLines !== undefined && (!Array.isArray(draft.extraLines) || draft.extraLines.length > MAX_EXTRA_LINES
      || draft.extraLines.some(line => !validLine(line)
        || line.some(row => row.symbol === 'winch'))))
    || draft.markers.length + (draft.extraLines ?? []).flat().length > MAX_MARKERS) {
    throw new Error('Cette version ne correspond pas au navire ou au format du plan.');
  }
  // Snapshots created before the orientation selector used the source image as supplied.
  return { ...draft, orientation: vessel === 'SUROIT' ? draft.orientation ?? 0 : 0 } as TowingDraft;
}
