import { compareFleetAssets, fleetAssetKind, normalizeFleetName } from '../fleet/fleetDisplay';
import type { FleetCertificateTimelineGlyphKind } from './FleetCertificateTimelineGlyph';
import type { FleetCertificateVessel } from './fleetCertificateCategoryQueries';
import type { FleetCertificateRecord } from './fleetCertificateQueries';

const equipmentKinds: [RegExp, FleetCertificateTimelineGlyphKind][] = [
  [/\bextinctions? fixes?\b|\binstallations? fixes? d extinction\b/, 'extinction-fixe'],
  [/\bextincteurs?\b/, 'extincteur'],
  [/\bradeaux?\b/, 'radeau'],
  [/\bv ?f ?i\b|\bvetements? de flottaison individuels?\b|\bgilets? de sauvetage\b/, 'vfi'],
  [/\bappareils? respiratoires? isolants?\b|\ba ?r ?i\b/, 'ari'],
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

type TimelineEntry = { certificate: FleetCertificateRecord; time: number; x: number; y: number };

function layoutTimelineRow(
  certificates: readonly FleetCertificateRecord[],
  position: (time: number) => number,
  start: number,
  end: number,
  top: number,
  name: string | null,
) {
  const lastPositions: number[] = [];
  const entries = certificates.flatMap(certificate => {
    const time = dateTimestamp(certificate.expiresOn);
    return time >= start && time < end ? [{ certificate, time }] : [];
  }).sort((left, right) => left.time - right.time || left.certificate.documentTitle.localeCompare(right.certificate.documentTitle, 'fr'));
  const markers: TimelineEntry[] = entries.map(({ certificate, time }) => {
    const x = position(time);
    const availableLevel = lastPositions.findIndex(previous => x - previous >= 23);
    const level = availableLevel < 0 ? lastPositions.length : availableLevel;
    lastPositions[level] = x;
    return { certificate, time, x, y: top + 14 + level * 22 };
  });
  return { name, top, height: Math.max(32, lastPositions.length * 22 + 7), markers };
}

export type FleetCertificateTimelineRow = ReturnType<typeof layoutTimelineRow>;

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
  certificates, fleetCertificates, vessels, today, width, expanded,
}: {
  certificates: readonly FleetCertificateRecord[];
  fleetCertificates: readonly FleetCertificateRecord[];
  vessels: readonly FleetCertificateVessel[];
  today: string;
  width: number;
  expanded: boolean;
}) {
  const currentDate = dateTimestamp(today);
  const year = new Date(currentDate).getUTCFullYear();
  const start = Date.UTC(year, 0, 1);
  const end = Date.UTC(year + 2, 0, 1);
  const left = expanded ? Math.min(163, Math.round(width * .29)) : 13;
  const right = width - 14;
  const position = (time: number) => Math.round(left + (time - start) / (end - start) * (right - left));
  const months = Array.from({ length: 24 }, (_, index) => ({
    x: position(Date.UTC(year, index, 1)),
    yearLabel: index % 12 === 0 ? String(year + index / 12) : null,
    quarterLabel: width > 620 && index % 3 === 0 ? shortMonths[(index % 12) / 3] : null,
  }));
  let top = width > 620 ? 27 : 17;
  const groups = [{ name: null, certificates }, ...(expanded ? vesselRows(fleetCertificates, vessels) : [])];
  const rows = groups.map(group => {
    const row = layoutTimelineRow(group.certificates, position, start, end, top, group.name);
    top += row.height + 4;
    return row;
  });
  return { year, months, left, right, todayX: position(currentDate), currentDate, rows, height: top };
}
