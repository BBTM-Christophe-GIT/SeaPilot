import { compareFleetAssets, fleetAssetKind, normalizeFleetName } from '../fleet/fleetDisplay';
import type { FleetCertificateTimelineGlyphKind } from './FleetCertificateTimelineGlyph';
import type { FleetCertificateVessel } from './fleetCertificateCategoryQueries';
import { getEffectiveFleetCertificateStatus, type FleetCertificateRecord } from './fleetCertificateQueries';
import type { FleetCertificateVisit } from './fleetCertificateVisits';

const equipmentKinds: [RegExp, FleetCertificateTimelineGlyphKind][] = [
  [/\bextinctions? fixes?\b|\binstallations? fixes? d extinction\b/, 'extinction-fixe'],
  [/\bextincteurs?\b|\bextinctions? portati(?:f|fs|ve|ves)\b/, 'extincteur'],
  [/\bradeaux?\b/, 'radeau'],
  [/\bv ?f ?i\b|\bvetements? de flottaison individuels?\b|\bgilets? de sauvetage\b/, 'vfi'],
  [/\bappareils? respiratoires? (?:individuels?|isolants?)\b|\ba ?r ?is?\b/, 'casque-pompier'],
  [/\bcombinaisons? (?:de survie|d immersion)\b/, 'combinaison'],
  [/\bdefibrill?ateurs?\b/, 'defibrillateur'],
];

const categoryKinds: [RegExp, FleetCertificateTimelineGlyphKind][] = [
  [/\b(?:pharmacies?|dotations? medicales?)\b/, 'pharmacie'],
  [/\b(?:levage|grues?|bossoirs?|treuils?|remorques?)\b/, 'levage'],
  [/\b(?:pavillons?|centres? de securite (?:des|du) navires?|societes? de classification)\b/, 'pavillon'],
  [/\be ?cmid\b/, 'ecmid'],
  [/\banalyses? (?:(?:d|de|des|de l) )?eaux?\b/, 'eau'],
  [/\ba ?n ?f ?r\b/, 'anfr'],
  [/\bassurances?\b/, 'assurance'],
];

function timelineWords(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function getFleetCertificateTimelineKind(category: string, title: string): FleetCertificateTimelineGlyphKind {
  const titleWords = timelineWords(title);
  const categoryWords = timelineWords(category);
  return equipmentKinds.find(([pattern]) => pattern.test(titleWords))?.[1]
    ?? categoryKinds.find(([pattern]) => pattern.test(categoryWords))?.[1]
    ?? 'document';
}

const dateFormat = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
const monthFormat = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', month: 'long', year: 'numeric' });
const todayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' });
const shortMonths = ['Janv.', 'Févr.', 'Mars', 'Avr.', 'Mai', 'Juin', 'Juil.', 'Août', 'Sept.', 'Oct.', 'Nov.', 'Déc.'];

export const fleetCertificateTimelineToday = () => todayFormat.format(new Date());
export const formatFleetCertificateTimelineDate = (time: number) => dateFormat.format(time);

function dateTimestamp(value: string) {
  return /^\d{4}-\d{2}-\d{2}/.test(value) ? Date.parse(value.slice(0, 10)) : NaN;
}

// Appointments annotate the expiry marker. They never move it or replace the deadline.
function nextVisitDates(visits: readonly FleetCertificateVisit[], today: string) {
  const dates = new Map<number, string>();
  for (const visit of visits) {
    if (visit.status !== 'planned' && visit.status !== 'confirmed') continue;
    const start = Date.parse(visit.scheduledStart);
    const end = Date.parse(visit.scheduledEnd || visit.scheduledStart);
    if (!Number.isFinite(start) || !Number.isFinite(end) || todayFormat.format(end) < today) continue;
    const day = todayFormat.format(start);
    const previous = dates.get(visit.certificateId);
    if (!previous || day < previous) dates.set(visit.certificateId, day);
  }
  return dates;
}

type TimelineOccurrence = {
  certificate: FleetCertificateRecord;
  time: number;
  status: FleetCertificateRecord['status'];
  visitTime: number | null;
};
interface TimelineEntry extends TimelineOccurrence {
  key: string;
  title: string;
  kind: FleetCertificateTimelineGlyphKind;
  x: number;
  y: number;
}
export interface FleetCertificateTimelineRow {
  name: string | null;
  top: number;
  height: number;
  isSummary: boolean;
  markers: TimelineEntry[];
}

function timelineOccurrences(
  certificates: readonly FleetCertificateRecord[], start: number, end: number,
  today: string, visitDates: ReadonlyMap<number, string>,
) {
  const referenceDate = new Date(`${today.slice(0, 10)}T12:00:00`);
  return certificates.flatMap(certificate => {
    const time = dateTimestamp(certificate.expiresOn);
    if (!(time >= start && time < end)) return [];
    const status = getEffectiveFleetCertificateStatus(certificate, referenceDate);
    const legacy = certificate.workflowStatus === 'planned' && certificate.plannedOn >= today ? certificate.plannedOn : '';
    const visit = dateTimestamp(visitDates.get(certificate.id) ?? legacy);
    return [{ certificate, time, status, visitTime: Number.isFinite(visit) ? visit : null }];
  }).sort((left, right) => left.time - right.time
    || (left.certificate.documentTitle || left.certificate.title || '')
      .localeCompare(right.certificate.documentTitle || right.certificate.title || '', 'fr')
    || left.certificate.vesselName.localeCompare(right.certificate.vesselName, 'fr')
    || left.certificate.id - right.certificate.id);
}

function documentCategory(certificate: FleetCertificateRecord) {
  return `${certificate.categoryLabel} ${certificate.categoryKey}`;
}

const summaryGap = 4;
const summaryBadgeHeight = 28;
const summaryPadding = 6;

// Bounds measured from the expiry position, including the halo and right-hand badges.
export const timelineMarkerBounds = { left: 18, right: 20, halfHeight: 17 };

function monthMidpoint(year: number, index: number) {
  return (Date.UTC(year, index, 1) + Date.UTC(year, index + 1, 1)) / 2;
}

function expiredMonthCounts(certificates: readonly FleetCertificateRecord[], today: string, year: number) {
  const counts = Array<number>(24).fill(0);
  const referenceDate = new Date(`${today.slice(0, 10)}T12:00:00`);
  const start = Date.UTC(year, 0, 1);
  const end = Date.UTC(year + 2, 0, 1);
  for (const certificate of certificates) {
    const time = dateTimestamp(certificate.expiresOn);
    if (!(time >= start && time < end)) continue;
    if (getEffectiveFleetCertificateStatus(certificate, referenceDate) !== 'expired') continue;
    const expiresOn = new Date(time);
    const index = (expiresOn.getUTCFullYear() - year) * 12 + expiresOn.getUTCMonth();
    counts[index]++;
  }
  return counts.flatMap((count, index) => {
    if (!count) return [];
    const date = Date.UTC(year, index, 1);
    return [{
      label: monthFormat.format(date), count,
      // Two 6px insets, a 12px flag and a 4px gap before the digits.
      width: 28 + String(count).length * 8,
      time: monthMidpoint(year, index),
    }];
  });
}

function requiredCounterAxisWidth(months: ReturnType<typeof expiredMonthCounts>, distance: number, period: number) {
  let required = 0;
  for (let index = distance; index < months.length; index++) {
    const previous = months[index - distance];
    const current = months[index];
    const spacing = (previous.width + current.width) / 2 + summaryGap + 1;
    required = Math.max(required, Math.ceil(period * spacing / (current.time - previous.time)));
  }
  return required;
}

function layoutTimelineRow(
  entries: TimelineOccurrence[],
  position: (time: number) => number,
  top: number,
  name: string | null,
): FleetCertificateTimelineRow {
  const { left, right, halfHeight } = timelineMarkerBounds;
  const lastPositions: number[] = [];
  const markers = entries.map((entry) => {
    const { certificate, time } = entry;
    const title = certificate.documentTitle || certificate.title;
    const x = position(time);
    const availableLevel = lastPositions.findIndex(previous => x - previous >= left + right);
    const level = availableLevel < 0 ? lastPositions.length : availableLevel;
    lastPositions[level] = x;
    return {
      ...entry, key: String(certificate.id), title, kind: getFleetCertificateTimelineKind(documentCategory(certificate), title),
      x, y: top + halfHeight + level * 2 * halfHeight,
    };
  });
  return { name, top, height: Math.max(1, lastPositions.length) * 2 * halfHeight, isSummary: false, markers };
}

function vesselRows(certificates: readonly FleetCertificateRecord[], vessels: readonly FleetCertificateVessel[]) {
  const assetKinds = new Map(vessels.map(vessel => [vessel.id, vessel.assetKind]));
  const scopedNames = new Map<number, string>();
  for (const certificate of certificates) {
    if (certificate.vesselId != null) scopedNames.set(certificate.vesselId, certificate.vesselName);
  }
  const registered = new Map(
    vessels.filter(vessel => vessel.assetKind === 'vessel')
      .map(vessel => [normalizeFleetName(scopedNames.get(vessel.id) ?? vessel.name), vessel] as const),
  );
  const byName = new Map<string, { name: string; certificates: FleetCertificateRecord[] }>();
  for (const [key, vessel] of registered) {
    byName.set(key, { name: scopedNames.get(vessel.id) ?? vessel.name, certificates: [] });
  }
  for (const certificate of certificates) {
    const name = certificate.vesselName;
    const key = normalizeFleetName(name);
    const assetKind = certificate.vesselId != null ? assetKinds.get(certificate.vesselId) : undefined;
    if (!key || key === 'NAVIRE NON RENSEIGNE' || (assetKind ?? registered.get(key)?.assetKind ?? fleetAssetKind({ name })) !== 'vessel') continue;
    const group = byName.get(key) ?? { name, certificates: [] };
    group.certificates.push(certificate);
    byName.set(key, group);
  }
  return [...byName.entries()].sort(([leftKey, left], [rightKey, right]) =>
    compareFleetAssets(registered.get(leftKey) ?? left, registered.get(rightKey) ?? right),
  ).map(([, group]) => group);
}

export function buildFleetCertificateTimeline({
  certificates, fleetCertificates, vessels, visits = [], today, width: availableWidth, expanded, selectedVesselName = '',
}: {
  certificates: readonly FleetCertificateRecord[];
  fleetCertificates: readonly FleetCertificateRecord[];
  vessels: readonly FleetCertificateVessel[];
  visits?: readonly FleetCertificateVisit[];
  today: string;
  width: number;
  expanded: boolean;
  selectedVesselName?: string;
}) {
  const currentDate = dateTimestamp(today);
  const year = new Date(currentDate).getUTCFullYear();
  const start = Date.UTC(year, 0, 1);
  const end = Date.UTC(year + 2, 0, 1);
  const isSummary = !selectedVesselName && !expanded;
  const counts = isSummary ? expiredMonthCounts(certificates, today, year) : [];
  const expiredTotal = counts.reduce((total, { count }) => total + count, 0);
  const labelWidth = expanded ? Math.min(163, Math.round(availableWidth * .29)) : 0;
  const left = isSummary ? Math.max(13, (counts[0]?.width ?? 0) / 2) : labelWidth + timelineMarkerBounds.left;
  const rightMargin = isSummary ? 14 : timelineMarkerBounds.right + 2;
  const margins = left + rightMargin;
  const twoBands = requiredCounterAxisWidth(counts, 1, end - start) > availableWidth - margins;
  const width = twoBands ? Math.max(availableWidth, requiredCounterAxisWidth(counts, 2, end - start) + margins) : availableWidth;
  const right = width - rightMargin;
  const position = (time: number) => Math.round(left + (time - start) / (end - start) * (right - left));
  const months = Array.from({ length: 24 }, (_, index) => {
    const startOfMonth = Date.UTC(year, index, 1);
    const label = shortMonths[index % 12];
    return {
      x: position(startOfMonth),
      yearLabel: index % 12 === 0 ? String(year + index / 12) : null,
      labelX: position(isSummary ? monthMidpoint(year, index) : startOfMonth),
      monthLabel: isSummary
        ? (width >= 860 ? label : label[0])
        : (width > 620 && index % 3 === 0 ? label : null),
    };
  });
  const headerHeight = isSummary || width > 620 ? 27 : 17;
  const expiredMonths = counts.map((month, index) => ({
    ...month,
    x: position(month.time),
    y: headerHeight + summaryPadding + (twoBands ? index % 2 * (summaryBadgeHeight + summaryGap) : 0),
    height: summaryBadgeHeight,
  }));
  const rows: FleetCertificateTimelineRow[] = [];
  let top = headerHeight;
  if (isSummary) {
    const height = 2 * summaryPadding + summaryBadgeHeight + (twoBands ? summaryBadgeHeight + summaryGap : 0);
    rows.push({ name: null, isSummary: true, markers: [], top, height });
    top += height + 4;
  } else {
    const visitDates = nextVisitDates(visits, today);
    const groups = selectedVesselName
      ? [{ name: expanded ? selectedVesselName : null, certificates }]
      : vesselRows(fleetCertificates, vessels);
    for (const group of groups) {
      const entries = timelineOccurrences(group.certificates, start, end, today, visitDates);
      const row = layoutTimelineRow(entries, position, top, group.name);
      rows.push(row);
      top += row.height + 4;
    }
  }
  if (!rows.length) {
    const row = layoutTimelineRow([], position, top, null);
    rows.push(row);
    top += row.height + 4;
  }
  return { year, months, width, labelWidth, left, right, todayX: position(currentDate), currentDate, rows, height: top, isSummary, expiredMonths, expiredTotal };
}
