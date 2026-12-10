import { compareFleetAssets, fleetAssetKind, normalizeFleetName } from '../fleet/fleetDisplay';
import type { FleetCertificateTimelineGlyphKind } from './FleetCertificateTimelineGlyph';
import type { FleetCertificateVessel } from './fleetCertificateCategoryQueries';
import { normalizeFleetCertificateDocumentName, type FleetCertificateRecord } from './fleetCertificateQueries';

const equipmentKinds: [RegExp, FleetCertificateTimelineGlyphKind][] = [
  [/\bextinctions? fixes?\b|\binstallations? fixes? d extinction\b/, 'extinction-fixe'],
  [/\bextincteurs?\b/, 'extincteur'],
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
const todayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' });
const shortMonths = ['Janv.', 'Avr.', 'Juil.', 'Oct.'];

export const fleetCertificateTimelineToday = () => todayFormat.format(new Date());
export const formatFleetCertificateTimelineDate = (time: number) => dateFormat.format(time);

function dateTimestamp(value: string) {
  return /^\d{4}-\d{2}-\d{2}/.test(value) ? Date.parse(value.slice(0, 10)) : NaN;
}

type TimelineOccurrence = { certificate: FleetCertificateRecord; time: number };
interface TimelineGroup extends TimelineOccurrence {
  key: string;
  title: string;
  kind: FleetCertificateTimelineGlyphKind;
  occurrences: TimelineOccurrence[];
}
type TimelineEntry = TimelineGroup & { x: number; displayX: number; y: number };
export interface FleetCertificateTimelineRow {
  name: string | null;
  top: number;
  height: number;
  isSummary: boolean;
  markers: TimelineEntry[];
}

function timelineOccurrences(certificates: readonly FleetCertificateRecord[], start: number, end: number) {
  return certificates.flatMap(certificate => {
    const time = dateTimestamp(certificate.expiresOn);
    return time >= start && time < end ? [{ certificate, time }] : [];
  }).sort((left, right) => left.time - right.time
    || (left.certificate.documentTitle || left.certificate.title || '')
      .localeCompare(right.certificate.documentTitle || right.certificate.title || '', 'fr')
    || left.certificate.vesselName.localeCompare(right.certificate.vesselName, 'fr')
    || left.certificate.id - right.certificate.id);
}

function documentCategory(certificate: FleetCertificateRecord) {
  return `${certificate.categoryLabel} ${certificate.categoryKey}`;
}

function summaryGroups(entries: TimelineOccurrence[], today: number): TimelineGroup[] {
  const groups = new Map<string, { title: string; kind: FleetCertificateTimelineGlyphKind; occurrences: TimelineOccurrence[] }>();
  for (const entry of entries) {
    const { certificate } = entry;
    const title = normalizeFleetCertificateDocumentName(certificate.documentTitle || certificate.title || '', [
      certificate.vesselName, certificate.vesselAcronym ?? '',
    ]);
    const kind = getFleetCertificateTimelineKind(documentCategory(certificate), title);
    const category = certificate.categoryKey && certificate.categoryKey !== 'certificate'
      ? certificate.categoryKey : certificate.categoryLabel;
    const key = JSON.stringify([timelineWords(title) || certificate.id, timelineWords(category ?? ''), kind]);
    const group = groups.get(key) ?? { title: title || 'Document', kind, occurrences: [] };
    group.occurrences.push(entry);
    groups.set(key, group);
  }
  return Array.from(groups, ([key, group]) => {
    const anchor = group.occurrences.find(entry => entry.time >= today) ?? group.occurrences[group.occurrences.length - 1];
    return { key, ...group, ...anchor };
  }).sort((left, right) => left.time - right.time || left.title.localeCompare(right.title, 'fr'));
}

export function fleetCertificateTimelineCountWidth(count: number) {
  return Math.max(14, String(count).length * 6 + 6);
}

const summaryIconInset = 10;
const summaryCountOffset = 12;
const summaryGap = 4;
const summaryRightExtent = (group: TimelineGroup) => summaryCountOffset + fleetCertificateTimelineCountWidth(group.occurrences.length);

function canKeepOneSummaryBand(groups: TimelineGroup[], position: (time: number) => number, width: number) {
  if (summaryBandWidth(groups) > width) return false;
  let minimum = -Infinity;
  for (const group of groups) {
    const x = position(group.time);
    if (x - summaryIconInset < minimum) return false;
    minimum = x + summaryRightExtent(group) + summaryGap;
  }
  return true;
}

function summaryBandWidth(groups: TimelineGroup[]) {
  return groups.reduce((width, group, index) => width + summaryIconInset + summaryRightExtent(group)
    + (index ? summaryGap : 0), 0);
}

function layoutSummaryRow(bands: TimelineGroup[][], position: (time: number) => number, left: number, right: number, top: number): FleetCertificateTimelineRow {
  const markers = bands.flatMap((band, level) => {
    let minimum = left;
    const row = band.map((group) => {
      const x = position(group.time);
      const displayX = Math.max(x, minimum + summaryIconInset);
      minimum = displayX + summaryRightExtent(group) + summaryGap;
      return { ...group, x, displayX, y: top + 14 + level * 22 };
    });
    let maximum = right;
    for (let index = row.length - 1; index >= 0; index -= 1) {
      const marker = row[index];
      marker.displayX = Math.min(marker.displayX, maximum - summaryRightExtent(marker));
      maximum = marker.displayX - summaryIconInset - summaryGap;
    }
    return row;
  }).sort((leftMarker, rightMarker) => leftMarker.time - rightMarker.time
    || leftMarker.title.localeCompare(rightMarker.title, 'fr'));
  return { name: null, top, height: Math.max(32, bands.length * 22 + 7), isSummary: true, markers };
}

function layoutTimelineRow(
  entries: TimelineOccurrence[],
  position: (time: number) => number,
  top: number,
  name: string | null,
): FleetCertificateTimelineRow {
  const lastPositions: number[] = [];
  const markers = entries.map((entry) => {
    const { certificate, time } = entry;
    const title = certificate.documentTitle || certificate.title;
    const x = position(time);
    const availableLevel = lastPositions.findIndex(previous => x - previous >= 23);
    const level = availableLevel < 0 ? lastPositions.length : availableLevel;
    lastPositions[level] = x;
    return {
      ...entry, key: String(certificate.id), title, kind: getFleetCertificateTimelineKind(documentCategory(certificate), title),
      occurrences: [entry], x, displayX: x, y: top + 14 + level * 22,
    };
  });
  return { name, top, height: Math.max(32, lastPositions.length * 22 + 7), isSummary: false, markers };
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
  certificates, fleetCertificates, vessels, today, width: availableWidth, expanded, selectedVesselName = '',
}: {
  certificates: readonly FleetCertificateRecord[];
  fleetCertificates: readonly FleetCertificateRecord[];
  vessels: readonly FleetCertificateVessel[];
  today: string;
  width: number;
  expanded: boolean;
  selectedVesselName?: string;
}) {
  const currentDate = dateTimestamp(today);
  const year = new Date(currentDate).getUTCFullYear();
  const start = Date.UTC(year, 0, 1);
  const end = Date.UTC(year + 2, 0, 1);
  const trackLeft = (width: number) => expanded ? Math.min(163, Math.round(width * .29)) : 13;
  const positionAt = (width: number, time: number) => {
    const left = trackLeft(width);
    return Math.round(left + (time - start) / (end - start) * (width - 14 - left));
  };
  const entries = timelineOccurrences(certificates, start, end);
  const isSummary = !selectedVesselName;
  const rollup = isSummary ? summaryGroups(entries, currentDate) : [];
  const capacity = availableWidth - 14 - trackLeft(availableWidth);
  const bands = rollup.length > 1 && !canKeepOneSummaryBand(rollup, time => positionAt(availableWidth, time), capacity)
    ? [rollup.filter((_, index) => index % 2 === 0), rollup.filter((_, index) => index % 2 === 1)]
    : [rollup];
  const required = Math.max(...bands.map(summaryBandWidth));
  const width = required > capacity
    ? required + 14 + (expanded ? 163 : 13) : availableWidth;
  const left = trackLeft(width);
  const right = width - 14;
  const position = (time: number) => positionAt(width, time);
  const months = Array.from({ length: 24 }, (_, index) => ({
    x: position(Date.UTC(year, index, 1)),
    yearLabel: index % 12 === 0 ? String(year + index / 12) : null,
    quarterLabel: width > 620 && index % 3 === 0 ? shortMonths[(index % 12) / 3] : null,
  }));
  const headerHeight = width > 620 ? 27 : 17;
  const firstRow = isSummary
    ? layoutSummaryRow(bands, position, left, right, headerHeight)
    : layoutTimelineRow(entries, position, headerHeight, null);
  let top = firstRow.top + firstRow.height + 4;
  const rows = [firstRow];
  for (const group of expanded ? vesselRows(fleetCertificates, vessels) : []) {
    const row = layoutTimelineRow(timelineOccurrences(group.certificates, start, end), position, top, group.name);
    rows.push(row);
    top += row.height + 4;
  }
  return { year, months, width, left, right, todayX: position(currentDate), currentDate, rows, height: top };
}
