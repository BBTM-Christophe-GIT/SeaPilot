import type { SupabaseClient } from '@supabase/supabase-js';
import type { RoleKey } from '../permissions/roles';
import type { ModuleKey } from '../permissions/moduleAccess';
import { pharmacyNotificationHref, type PharmacyNotification } from '../pharmacy/pharmacyModel';
import { fetchPharmacyNotifications } from '../pharmacy/pharmacyQueries';
import { getAnnualReviewAlert } from '../procedures/procedureReview';
import { derivePurchaseRequestStage, isPurchaseRequestRejected } from '../purchaseRequests/purchaseRequestQueries';
import { buildManagerHomeVessels, normalizeHomeVesselName, type ManagerHomeVessel, type ManagerHomeVesselIndex } from './managerHomeVessels';
import { assertHomeReadRevision, cachedHomeRead, discardHomeRead, homeReadContext, homeReadRevision, invalidateHomeReadCache } from './homeReadCache';

export type ManagerHomeGroupKey = 'purchases' | 'workingTime' | 'procedures' | 'fleetDocuments' | 'humanResources';
export type ManagerHomeTone = 'danger' | 'warning' | 'success';
export type ManagerHomeFilter = 'all' | 'urgent' | 'week' | 'purchases' | 'documents' | 'procedures' | 'fleet' | 'workingTime' | 'humanResources';

export interface ManagerHomeItem {
  id: string;
  personId?: number;
  group: ManagerHomeGroupKey;
  tags: ManagerHomeFilter[];
  title: string;
  context: string;
  deadline: string;
  action: string;
  to: string;
  dueDate: string;
  visibleDates: string[];
  queueVisibleDates: string[];
  tone: ManagerHomeTone;
  queueTone: ManagerHomeTone;
  urgent: boolean;
  thisWeek: boolean;
  vessels: ManagerHomeVessel[];
}

export interface ManagerHomeDashboardResult {
  items: ManagerHomeItem[];
  unavailableSources: string[];
  scopeLabel: string | null;
  vessels: ManagerHomeVessel[];
}

interface PurchaseRequestRow {
  id: number;
  request_number: string | number | null;
  title: string | null;
  requested_on: string | null;
  requester_name: string | null;
  project_code: string | null;
  vessel_id?: number | null;
  vessel_name: string | null;
  status: string | null;
  urgent: boolean | null;
  approval_status: string | null;
  ordered_on: string | null;
  expected_delivery_on: string | null;
  received_on: string | null;
}

interface FleetCertificateRow {
  register?: 'lsa';
  id: number;
  vessel_id?: number | null;
  vessel_name: string | null;
  document_title: string | null;
  title: string | null;
  status: string | null;
  expires_on: string | null;
  planned_on: string | null;
  workflow_status: string | null;
  is_active_fleet: boolean | null;
}

interface ProcedureReviewRow {
  library?: 'published';
  id: number;
  procedure_code: string | null;
  title: string;
  diffusion_on: string | null;
  annual_review: boolean | null;
  vessel_name: string | null;
  project_name: string | null;
  status: string | null;
}

interface PersonRow {
  id: number;
  first_name: string | null;
  last_name: string | null;
  function_label: string | null;
  departed_on: string | null;
  active: boolean | null;
}

interface HrDocumentRow {
  id: number;
  person_id: number | null;
  person_name: string | null;
  category_key: string | null;
  title: string | null;
  status: string | null;
  expires_on: string | null;
  medical_unfit: boolean | null;
}

interface WorkingTimeCalculationRow {
  id: number;
  person_id: number;
  local_window_end_date: string;
  rest_24h_seconds: number | string | null;
  longest_rest_24h_seconds: number | string | null;
  is_compliant: boolean | null;
  violation_codes: string[] | null;
  calculated_at: string | null;
  coverage_starts_at?: string | null;
  coverage_ends_at?: string | null;
}

export interface ManagerHomeAssignmentRow {
  vessel_id: number;
  crew_person_id: number;
  captain_person_id: number | null;
  watch_group: string | null;
  vessels: { name?: string | null } | Array<{ name?: string | null }> | null;
}

export interface ManagerHomeAssignmentScope {
  assignments: ManagerHomeAssignmentRow[];
  vesselIds: number[];
  vesselNames: string[];
  personIds: number[];
  watchGroups: string[];
}

export interface ManagerHomeSourceRows {
  assignments?: ManagerHomeAssignmentRow[];
  pharmacyNotifications?: PharmacyNotification[];
  purchases: PurchaseRequestRow[];
  procedures: ProcedureReviewRow[];
  fleetCertificates: FleetCertificateRow[];
  people: PersonRow[];
  hrDocuments: HrDocumentRow[];
  workingTimeCalculations: WorkingTimeCalculationRow[];
}

const DAY_MS = 86_400_000;
const UPCOMING_HORIZON_DAYS = 90;

function normalize(value: string | null | undefined): string {
  return (value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export function toLocalIsoDate(date: Date): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

function parseIsoDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
  return Number.isFinite(date.getTime()) ? date : null;
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setHours(12, 0, 0, 0);
  result.setDate(result.getDate() + days);
  return result;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
}

function daysFromToday(dateKey: string, today: Date): number {
  const parsed = parseIsoDate(dateKey);
  if (!parsed) return 0;
  return Math.round((parsed.getTime() - startOfDay(today).getTime()) / DAY_MS);
}

function formatShortDate(dateKey: string): string {
  const date = parseIsoDate(dateKey);
  if (!date) return 'Date à confirmer';
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(date).replace('.', '');
}

function toneForDueDate(dateKey: string, today: Date, forceDanger = false): ManagerHomeTone {
  if (forceDanger) return 'danger';
  const remainingDays = daysFromToday(dateKey, today);
  if (remainingDays <= 3) return 'danger';
  if (remainingDays <= 30) return 'warning';
  return 'success';
}

function queueToneForDueDate(dateKey: string, today: Date, forceDanger = false): ManagerHomeTone {
  if (forceDanger) return 'danger';
  const remainingDays = daysFromToday(dateKey, today);
  if (remainingDays < 0) return 'danger';
  if (remainingDays <= UPCOMING_HORIZON_DAYS) return 'warning';
  return 'success';
}

function deadlineForDate(dateKey: string, today: Date, prefix = 'Échéance'): string {
  const remainingDays = daysFromToday(dateKey, today);
  if (remainingDays < 0) return `Expiré depuis ${Math.abs(remainingDays)} j`;
  if (remainingDays === 0) return "Aujourd'hui";
  if (remainingDays === 1) return 'Demain';
  return `${prefix} le ${formatShortDate(dateKey)} · J-${remainingDays}`;
}

function visibleDatesFor(dueDate: string, today: Date, urgent: boolean): string[] {
  const todayKey = toLocalIsoDate(today);
  const remainingDays = daysFromToday(dueDate, today);
  const dates = new Set([dueDate]);
  if (urgent || remainingDays < 0 || remainingDays <= 7) dates.add(todayKey);
  return [...dates];
}

function queueVisibleDatesFor(dueDate: string, alarmDate: string, today: Date, queueTone: ManagerHomeTone): string[] {
  const dates = new Set([dueDate]);
  const remainingDays = daysFromToday(alarmDate, today);
  if (queueTone === 'danger' || remainingDays <= UPCOMING_HORIZON_DAYS) dates.add(toLocalIsoDate(today));
  return [...dates];
}

function personName(person: PersonRow | undefined, fallback = 'Personne non renseignée'): string {
  if (!person) return fallback;
  return `${person.first_name || ''} ${person.last_name || ''}`.trim() || fallback;
}

function normalizedPersonLabel(value: string | null | undefined): string {
  return normalize(value).replace(/[^a-z0-9]+/g, ' ').trim();
}

function personAliases(person: PersonRow): string[] {
  const firstName = person.first_name?.trim() || '';
  const lastName = person.last_name?.trim() || '';
  return [
    normalizedPersonLabel(`${firstName} ${lastName}`),
    normalizedPersonLabel(`${lastName} ${firstName}`),
  ].filter((alias, index, aliases) => Boolean(alias) && aliases.indexOf(alias) === index);
}

function buildPeopleByUniqueAlias(people: PersonRow[]): Map<string, PersonRow> {
  const uniquePeople = new Map<string, PersonRow>();
  const ambiguousAliases = new Set<string>();

  people.forEach((person) => {
    personAliases(person).forEach((alias) => {
      const existing = uniquePeople.get(alias);
      if (existing && existing.id !== person.id) {
        uniquePeople.delete(alias);
        ambiguousAliases.add(alias);
      } else if (!ambiguousAliases.has(alias)) {
        uniquePeople.set(alias, person);
      }
    });
  });

  return uniquePeople;
}

function assignmentVesselName(assignment: ManagerHomeAssignmentRow): string {
  const relation = Array.isArray(assignment.vessels) ? assignment.vessels[0] : assignment.vessels;
  return relation?.name?.trim() || '';
}

function assignmentWatchKey(assignment: ManagerHomeAssignmentRow): string {
  return `${assignment.vessel_id}:${normalize(assignment.watch_group).trim()}`;
}

export function buildManagerHomeAssignmentScope(
  assignments: ManagerHomeAssignmentRow[],
  personId: number,
): ManagerHomeAssignmentScope {
  const actorAssignments = assignments.filter((assignment) =>
    assignment.crew_person_id === personId || assignment.captain_person_id === personId,
  );
  const vesselIds = [...new Set(actorAssignments.map((assignment) => assignment.vessel_id))];
  const actorWatchKeys = new Set(actorAssignments
    .filter((assignment) => normalize(assignment.watch_group).trim())
    .map(assignmentWatchKey));
  const vesselsWithoutWatch = new Set(actorAssignments
    .filter((assignment) => !normalize(assignment.watch_group).trim())
    .map((assignment) => assignment.vessel_id));
  const scopedAssignments = assignments.filter((assignment) =>
    vesselIds.includes(assignment.vessel_id)
    && (vesselsWithoutWatch.has(assignment.vessel_id) || actorWatchKeys.has(assignmentWatchKey(assignment))),
  );

  return {
    assignments: scopedAssignments,
    vesselIds,
    vesselNames: [...new Set(actorAssignments.map(assignmentVesselName).filter(Boolean))],
    personIds: [...new Set([
      personId,
      ...scopedAssignments.flatMap((assignment) => [assignment.crew_person_id, assignment.captain_person_id || 0]),
    ].filter((id) => id > 0))],
    watchGroups: [...new Set(actorAssignments.map((assignment) => assignment.watch_group?.trim() || '').filter(Boolean))],
  };
}

function rowMatchesVesselScope(
  vesselId: number | null | undefined,
  vesselName: string | null,
  scope: ManagerHomeAssignmentScope,
): boolean {
  if (vesselId != null) return scope.vesselIds.includes(vesselId);
  const normalizedName = normalizeHomeVesselName(vesselName);
  return Boolean(normalizedName) && scope.vesselNames.some((name) => normalizeHomeVesselName(name) === normalizedName);
}

export function filterManagerHomeSourcesForScope(
  sources: ManagerHomeSourceRows,
  scope: ManagerHomeAssignmentScope,
): ManagerHomeSourceRows {
  const personIds = new Set(scope.personIds);
  const scopedPeople = sources.people.filter((person) => personIds.has(person.id));
  const scopedPeopleByAlias = buildPeopleByUniqueAlias(scopedPeople);

  return {
    assignments: scope.assignments,
    purchases: sources.purchases.filter((row) => rowMatchesVesselScope(row.vessel_id, row.vessel_name, scope)),
    procedures: sources.procedures.filter((row) => rowMatchesVesselScope(null, row.vessel_name, scope)),
    fleetCertificates: sources.fleetCertificates.filter((row) => rowMatchesVesselScope(row.vessel_id, row.vessel_name, scope)),
    pharmacyNotifications: (sources.pharmacyNotifications || []).filter((row) => scope.vesselIds.includes(row.vessel_id)),
    people: scopedPeople,
    hrDocuments: sources.hrDocuments.filter((row) => {
      if (row.person_id !== null) return personIds.has(row.person_id);
      const personNameAlias = normalizedPersonLabel(row.person_name);
      if (personNameAlias && scopedPeopleByAlias.has(personNameAlias)) return true;
      const titleAlias = normalizedPersonLabel(row.title);
      return Boolean(titleAlias) && [...scopedPeopleByAlias.keys()].some((alias) =>
        titleAlias === alias || titleAlias.startsWith(`${alias} `),
      );
    }),
    workingTimeCalculations: sources.workingTimeCalculations.filter((row) => personIds.has(row.person_id)),
  };
}

function resolveHrDocumentPerson(
  row: HrDocumentRow,
  peopleById: Map<number, PersonRow>,
  peopleByUniqueAlias: Map<string, PersonRow>,
): PersonRow | undefined {
  const linkedPerson = row.person_id ? peopleById.get(row.person_id) : undefined;
  if (linkedPerson) return linkedPerson;

  const importedName = normalizedPersonLabel(row.person_name);
  if (importedName) {
    const namedPerson = peopleByUniqueAlias.get(importedName);
    if (namedPerson) return namedPerson;
  }

  const normalizedTitle = normalizedPersonLabel(row.title);
  if (!normalizedTitle) return undefined;
  return [...peopleByUniqueAlias.entries()]
    .sort(([left], [right]) => right.length - left.length)
    .find(([alias]) => normalizedTitle === alias || normalizedTitle.startsWith(`${alias} `))?.[1];
}

function personDepartedBeforeToday(person: PersonRow | undefined, today: Date): boolean {
  const departedOn = person?.departed_on?.slice(0, 10) || '';
  return Boolean(departedOn) && daysFromToday(departedOn, today) < 0;
}

function documentTitleWithPerson(name: string, documentTitle: string): string {
  const cleanTitle = documentTitle.trim() || 'Document RH';
  const normalizedName = normalize(name);
  const normalizedTitle = normalize(cleanTitle);
  if (normalizedTitle === normalizedName || normalizedTitle.startsWith(`${normalizedName} -`)) return cleanTitle;
  return `${name} - ${cleanTitle}`;
}

function formatRequestNumber(row: PurchaseRequestRow): string {
  const raw = String(row.request_number || row.id).trim();
  if (/^DA-/i.test(raw)) return raw.toUpperCase();
  const year = (row.requested_on || '').slice(0, 4) || new Date().getFullYear();
  return `DA-${year}-${raw.padStart(3, '0')}`;
}

function purchaseItems(rows: PurchaseRequestRow[], today: Date, vessels: ManagerHomeVesselIndex): ManagerHomeItem[] {
  const todayKey = toLocalIsoDate(today);
  return rows.flatMap((row) => {
    const stage = derivePurchaseRequestStage({
      status: row.status || '',
      orderedOn: row.ordered_on || '',
      expectedDeliveryOn: row.expected_delivery_on || '',
      receivedOn: row.received_on || '',
    });
    if (stage !== 'to_process' || isPurchaseRequestRejected({ approvalStatus: row.approval_status || '' })) return [];

    const dueDate = todayKey;
    const requestAge = row.requested_on ? Math.max(0, -daysFromToday(row.requested_on.slice(0, 10), today)) : 0;
    const explicitlyUrgent = Boolean(row.urgent) || requestAge >= 2;
    const tone = explicitlyUrgent ? 'danger' : toneForDueDate(dueDate, today);
    const queueTone = queueToneForDueDate(dueDate, today, explicitlyUrgent);
    const urgent = queueTone === 'danger';
    const action = 'Valider la demande';
    const deadline = requestAge > 0 ? `En attente depuis ${requestAge} j` : "Aujourd'hui";
    const contextEntity = row.vessel_name || row.project_code || row.requester_name || 'Demande interne';

    return [{
      id: `purchase-${row.id}`,
      vessels: vessels.forRow(row.vessel_id, row.vessel_name),
      group: 'purchases',
      tags: ['purchases'],
      title: `${formatRequestNumber(row)} · ${row.title || 'Demande d’achat'}`,
      context: `Achats · ${contextEntity}`,
      deadline,
      action,
      to: `/modules/purchaseRequests?requestId=${row.id}`,
      dueDate,
      visibleDates: visibleDatesFor(dueDate, today, urgent),
      queueVisibleDates: queueVisibleDatesFor(dueDate, dueDate, today, queueTone),
      tone,
      queueTone,
      urgent,
      thisWeek: daysFromToday(dueDate, today) >= 0 && daysFromToday(dueDate, today) <= 7,
    } satisfies ManagerHomeItem];
  });
}

function effectiveFleetStatus(row: FleetCertificateRow, today: Date): string {
  const status = normalize(row.status);
  const expiryOnly = row.register === 'lsa' || status === 'pending_validation' || status === 'a valider';
  if (!expiryOnly && /missing|manquant/.test(status)) return 'missing';
  const expiry = row.expires_on?.slice(0, 10) || '';
  if (!expiry) return expiryOnly ? 'valid' : status || 'valid';
  const remainingDays = daysFromToday(expiry, today);
  if (remainingDays < 0) return 'expired';
  return remainingDays <= UPCOMING_HORIZON_DAYS ? 'renew_due' : 'valid';
}

function fleetCertificateItems(rows: FleetCertificateRow[], today: Date, vessels: ManagerHomeVesselIndex): ManagerHomeItem[] {
  const todayKey = toLocalIsoDate(today);
  return rows.flatMap((row) => {
    if (row.is_active_fleet === false) return [];
    const expiry = row.expires_on?.slice(0, 10) || '';
    // Imported missing/expired statuses must not turn a distant expiry
    // into an immediate alarm on the home dashboard.
    if (expiry && daysFromToday(expiry, today) > UPCOMING_HORIZON_DAYS) return [];
    const status = effectiveFleetStatus(row, today);
    if (status === 'valid' || status === 'valide') return [];

    const planned = row.register === 'lsa' ? '' : row.planned_on?.slice(0, 10) || '';
    const plannedIsUpcoming = planned && daysFromToday(planned, today) >= 0;
    const expiryIsUpcoming = expiry && daysFromToday(expiry, today) >= 0;
    const dueDate = plannedIsUpcoming ? planned : expiryIsUpcoming ? expiry : todayKey;
    const forceDanger = status.includes('expired') || status === 'missing';
    const alarmDate = expiry || dueDate;
    const tone = toneForDueDate(alarmDate, today, forceDanger);
    const queueTone = queueToneForDueDate(alarmDate, today, forceDanger);
    const urgent = queueTone === 'danger';
    const action = status === 'missing' ? 'Planifier la régularisation' : 'Ouvrir le certificat';
    const deadline = plannedIsUpcoming
      ? `Visite le ${formatShortDate(planned)}`
      : expiry ? deadlineForDate(expiry, today, 'Expire') : 'Document manquant';

    return [{
      id: `${row.register === 'lsa' ? 'lsa' : 'fleet'}-${row.id}`,
      vessels: vessels.forRow(row.vessel_id, row.vessel_name),
      group: 'fleetDocuments',
      tags: ['documents', 'fleet'],
      title: row.document_title || row.title || 'Document flotte',
      context: `${row.register === 'lsa' ? 'LSA' : 'Flotte'} · ${row.vessel_name || 'Navire non renseigné'}`,
      deadline,
      action: row.register === 'lsa' ? 'Ouvrir le registre LSA' : action,
      to: row.register === 'lsa' ? `/modules/lsa?${row.vessel_id ? `vessel=${row.vessel_id}&` : ''}item=${row.id}` : `/modules/certificates?certificate=${row.id}`,
      dueDate,
      visibleDates: visibleDatesFor(dueDate, today, urgent),
      queueVisibleDates: queueVisibleDatesFor(dueDate, alarmDate, today, queueTone),
      tone,
      queueTone,
      urgent,
      thisWeek: daysFromToday(dueDate, today) >= 0 && daysFromToday(dueDate, today) <= 7,
    } satisfies ManagerHomeItem];
  });
}

function procedureReviewItems(rows: ProcedureReviewRow[], today: Date, vessels: ManagerHomeVesselIndex): ManagerHomeItem[] {
  const todayKey = toLocalIsoDate(today);
  return rows.flatMap((row) => {
    if (normalize(row.status).includes('archive')) return [];
    const alert = getAnnualReviewAlert(Boolean(row.annual_review), row.diffusion_on || '', today);
    if (!alert) return [];
    const scope = row.vessel_name || row.project_name || 'Portée générale';
    const queueTone = queueToneForDueDate(alert.dueDate, today);
    return [{
      id: `procedure-review-${row.id}`,
      vessels: vessels.forRow(null, row.vessel_name),
      group: 'procedures',
      tags: ['documents', 'procedures'],
      title: `${row.procedure_code ? `${row.procedure_code} · ` : ''}${row.title}`,
      context: `Procédures QHSE · ${scope}`,
      deadline: alert.daysUntilDue < 0
        ? `Revue échue depuis ${Math.abs(alert.daysUntilDue)} j`
        : `Revue le ${formatShortDate(alert.dueDate)} · J-${alert.daysUntilDue}`,
      action: 'Ouvrir la fiche information',
      to: `/modules/procedures?${row.library === 'published' ? 'document' : 'procedure'}=${row.id}`,
      dueDate: alert.dueDate,
      visibleDates: [...new Set([todayKey, alert.dueDate])],
      queueVisibleDates: [...new Set([todayKey, alert.dueDate])],
      tone: alert.tone,
      queueTone,
      urgent: queueTone === 'danger',
      thisWeek: alert.daysUntilDue >= 0 && alert.daysUntilDue <= 7,
    } satisfies ManagerHomeItem];
  });
}

function hrDocumentItems(rows: HrDocumentRow[], people: PersonRow[], today: Date, vessels: ManagerHomeVesselIndex): ManagerHomeItem[] {
  const peopleById = new Map(people.map((person) => [person.id, person]));
  const peopleByUniqueAlias = buildPeopleByUniqueAlias(people);
  const todayKey = toLocalIsoDate(today);
  return rows.flatMap((row) => {
    const person = resolveHrDocumentPerson(row, peopleById, peopleByUniqueAlias);
    if (personDepartedBeforeToday(person, today)) return [];

    const status = normalize(row.status);
    const expiry = row.expires_on?.slice(0, 10) || '';
    const remainingDays = expiry ? daysFromToday(expiry, today) : null;
    // Declared medical unfitness is an immediate alert, independent of expiry.
    if (!row.medical_unfit && remainingDays !== null && remainingDays > UPCOMING_HORIZON_DAYS) return [];
    const actionableStatus = ['expired', 'expire', 'renew_due', 'renouvel', 'missing', 'manquant', 'pending'].some((value) => status.includes(value));
    if (!row.medical_unfit && !actionableStatus && remainingDays === null) return [];

    const dueDate = expiry && remainingDays !== null && remainingDays >= 0 ? expiry : todayKey;
    const forceDanger = Boolean(row.medical_unfit) || remainingDays === null || (remainingDays !== null && remainingDays < 0) || status.includes('missing') || status.includes('manquant');
    const alarmDate = expiry || dueDate;
    const tone = toneForDueDate(alarmDate, today, forceDanger);
    const queueTone = queueToneForDueDate(alarmDate, today, forceDanger);
    const urgent = queueTone === 'danger';
    const name = person ? personName(person) : (row.person_name || personName(undefined));
    const medical = normalize(row.category_key).includes('medical') || normalize(row.title).includes('medical');
    const documentTitle = row.title || (medical ? 'Visite médicale' : 'Document RH');
    const targetPersonId = person?.id ?? row.person_id;
    const title = documentTitleWithPerson(name, documentTitle);
    const deadline = row.medical_unfit ? 'Inaptitude déclarée' : expiry ? deadlineForDate(expiry, today, medical ? 'Visite' : 'Expire') : 'Document manquant';

    return [{
      id: `hr-document-${row.id}`,
      personId: targetPersonId ?? undefined,
      vessels: vessels.forPerson(person?.id ?? row.person_id),
      group: 'humanResources',
      tags: ['documents', 'humanResources'],
      title,
      context: `Ressources humaines${person?.function_label ? ` · ${person.function_label}` : ''}`,
      deadline,
      action: 'Voir le dossier',
      to: `/modules/humanResources?${targetPersonId ? `person=${targetPersonId}&` : ''}document=${row.id}`,
      dueDate,
      visibleDates: visibleDatesFor(dueDate, today, urgent),
      queueVisibleDates: queueVisibleDatesFor(dueDate, alarmDate, today, queueTone),
      tone,
      queueTone,
      urgent,
      thisWeek: daysFromToday(dueDate, today) >= 0 && daysFromToday(dueDate, today) <= 7,
    } satisfies ManagerHomeItem];
  });
}

function contractItems(rows: PersonRow[], today: Date, vessels: ManagerHomeVesselIndex): ManagerHomeItem[] {
  return rows.flatMap((person) => {
    const departedOn = person.departed_on?.slice(0, 10) || '';
    if (!departedOn || person.active === false) return [];
    const remainingDays = daysFromToday(departedOn, today);
    if (remainingDays < 0 || remainingDays > UPCOMING_HORIZON_DAYS) return [];
    const tone: ManagerHomeTone = remainingDays <= 7 ? 'warning' : 'success';
    const queueTone = queueToneForDueDate(departedOn, today);
    const name = personName(person);

    return [{
      id: `contract-${person.id}`,
      personId: person.id,
      vessels: vessels.forPerson(person.id),
      group: 'humanResources',
      tags: ['humanResources'],
      title: `Contrat ${name}`,
      context: `Ressources humaines${person.function_label ? ` · ${person.function_label}` : ''}`,
      deadline: remainingDays === 0 ? "Fin aujourd'hui" : `Fin le ${formatShortDate(departedOn)}`,
      action: 'Préparer le renouvellement',
      to: `/modules/humanResources?person=${person.id}&section=contract`,
      dueDate: departedOn,
      visibleDates: visibleDatesFor(departedOn, today, false),
      queueVisibleDates: queueVisibleDatesFor(departedOn, departedOn, today, queueTone),
      tone,
      queueTone,
      urgent: false,
      thisWeek: remainingDays <= 7,
    } satisfies ManagerHomeItem];
  });
}

function workingTimeTitle(codes: string[]): string {
  if (codes.includes('assignment_coverage')) return 'Couverture de l’affectation interrompue';
  if (codes.includes('consecutive_rest')) return 'Repos consécutif insuffisant';
  if (codes.includes('rest_24h') || codes.includes('rest_7d')) return 'Repos insuffisant détecté';
  if (codes.includes('work_24h') || codes.includes('work_7d')) return 'Dépassement du temps de travail';
  if (codes.includes('night_work')) return 'Dépassement du travail de nuit';
  return 'Non-conformité du temps de travail';
}

function workingTimeItems(rows: WorkingTimeCalculationRow[], people: PersonRow[], today: Date, vessels: ManagerHomeVesselIndex): ManagerHomeItem[] {
  const peopleById = new Map(people.map((person) => [person.id, person]));
  const latestByPerson = new Map<number, WorkingTimeCalculationRow>();
  [...rows]
    .filter((row) => row.is_compliant === false || row.violation_codes?.includes('assignment_coverage'))
    .sort((left, right) => String(right.calculated_at || '').localeCompare(String(left.calculated_at || '')))
    .forEach((row) => {
      if (!latestByPerson.has(row.person_id)) latestByPerson.set(row.person_id, row);
    });

  return [...latestByPerson.values()].flatMap((row) => {
    const gapDate = row.coverage_starts_at ? new Date(row.coverage_starts_at) : null;
    const dueDate = gapDate && Number.isFinite(gapDate.getTime())
      ? toLocalIsoDate(gapDate) : row.local_window_end_date.slice(0, 10);
    const person = peopleById.get(row.person_id);
    if (personDepartedBeforeToday(person, today)) return [];

    const name = personName(person, `Personne ${row.person_id}`);
    const restHours = Number(row.longest_rest_24h_seconds || row.rest_24h_seconds || 0) / 3600;
    const deadline = row.violation_codes?.includes('assignment_coverage')
      ? 'Aucun enchaînement complet de fenêtres de 24 h'
      : restHours > 0 ? `Repos continu limité à ${restHours.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} h` : 'Non-conformité détectée';

    return [{
      id: `working-time-${row.id}`,
      personId: row.person_id,
      vessels: vessels.forPerson(row.person_id),
      group: 'workingTime',
      tags: ['workingTime'],
      title: workingTimeTitle(row.violation_codes || []),
      context: `Temps de travail · ${name}`,
      deadline,
      action: "Examiner l'alerte",
      to: `/modules/workingTime?person=${row.person_id}&date=${dueDate}`,
      dueDate,
      visibleDates: visibleDatesFor(dueDate, today, true),
      queueVisibleDates: queueVisibleDatesFor(dueDate, dueDate, today, 'danger'),
      tone: 'danger',
      queueTone: 'danger',
      urgent: true,
      thisWeek: daysFromToday(dueDate, today) >= -7 && daysFromToday(dueDate, today) <= 7,
    } satisfies ManagerHomeItem];
  });
}

const GROUP_ORDER: ManagerHomeGroupKey[] = ['purchases', 'workingTime', 'procedures', 'fleetDocuments', 'humanResources'];
const TONE_ORDER: ManagerHomeTone[] = ['danger', 'warning', 'success'];

function pharmacyItems(rows: PharmacyNotification[], vessels: ManagerHomeVesselIndex): ManagerHomeItem[] {
  return rows.flatMap((row) => {
    // The RPC owns the J-30 window and the Europe/Paris date calculation.
    const remainingDays = row.days_until_expiry;
    if (row.expires_on === null || remainingDays === null) return [];
    const referenceDate = new Date(`${row.expires_on}T12:00:00Z`);
    referenceDate.setUTCDate(referenceDate.getUTCDate() - remainingDays);
    const todayKey = referenceDate.toISOString().slice(0, 10);
    const tone: ManagerHomeTone = remainingDays < 0 ? 'danger' : 'warning';
    const deadline = remainingDays < 0 ? `Expiré depuis ${Math.abs(remainingDays)} j`
      : remainingDays === 0 ? "Aujourd'hui"
      : remainingDays === 1 ? 'Demain'
      : `Échéance le ${formatShortDate(row.expires_on)} · J-${remainingDays}`;
    const dates = [...new Set([row.expires_on, todayKey])];
    return {
      id: `pharmacy-${row.id}`,
      group: 'fleetDocuments',
      tags: ['documents', 'fleet'],
      title: row.title,
      context: `${row.kind === 'control' ? 'Contrôle pharmacie' : 'Inventaire pharmacie'} · ${row.vessel_name}`,
      deadline,
      action: row.kind === 'control' ? 'Ouvrir le contrôle pharmacie' : 'Ouvrir l’inventaire pharmacie',
      to: pharmacyNotificationHref(row),
      dueDate: row.expires_on,
      visibleDates: dates,
      queueVisibleDates: dates,
      tone,
      queueTone: tone,
      urgent: remainingDays <= 0,
      thisWeek: remainingDays >= 0 && remainingDays <= 7,
      vessels: vessels.forRow(row.vessel_id, row.vessel_name),
    } satisfies ManagerHomeItem;
  });
}

export function buildManagerHomeItems(sources: ManagerHomeSourceRows, today = new Date()): ManagerHomeItem[] {
  const vessels = buildManagerHomeVessels(sources);
  return [
    ...purchaseItems(sources.purchases, today, vessels),
    ...workingTimeItems(sources.workingTimeCalculations, sources.people, today, vessels),
    ...procedureReviewItems(sources.procedures, today, vessels),
    ...fleetCertificateItems(sources.fleetCertificates, today, vessels),
    ...pharmacyItems(sources.pharmacyNotifications || [], vessels),
    ...hrDocumentItems(sources.hrDocuments, sources.people, today, vessels),
    ...contractItems(sources.people, today, vessels),
  ].sort((left, right) =>
    GROUP_ORDER.indexOf(left.group) - GROUP_ORDER.indexOf(right.group)
    || TONE_ORDER.indexOf(left.queueTone) - TONE_ORDER.indexOf(right.queueTone)
    || left.dueDate.localeCompare(right.dueDate)
    || left.title.localeCompare(right.title, 'fr'),
  );
}

async function loadRows<T>(label: string, loader: () => Promise<{ data: unknown[] | null; error: { message?: string } | null }>): Promise<{ label: string; rows: T[]; error: boolean }> {
  try {
    const result = await loader();
    if (result.error) throw new Error(result.error.message || `Impossible de charger ${label}.`);
    return { label, rows: (result.data || []) as T[], error: false };
  } catch {
    return { label, rows: [], error: true };
  }
}

// Request each page with a fresh builder, preserving scope filters and a unique
// final sort key. A failed page invalidates the source, not the other queues.
function loadPages<T>(label: string, page: (start: number, end: number) => PromiseLike<{
  data: unknown[] | null; error: { message?: string } | null;
}>) {
  return loadRows<T>(label, async () => {
    const data: unknown[] = [];
    const pageSize = 1000;
    for (let start = 0; ; start += pageSize) {
      const result = await page(start, start + pageSize - 1);
      if (result.error) throw result.error;
      const rows = result.data ?? [];
      data.push(...rows);
      if (rows.length < pageSize) return { data, error: null };
    }
  });
}

export interface ManagerHomeViewer {
  roles: RoleKey[];
  personId: number | null;
  moduleKeys?: ModuleKey[];
}

function isAssignmentScopedViewer(roles: RoleKey[]): boolean {
  const hasOfficeRole = roles.some((role) => ['admin', 'direction', 'armement'].includes(role));
  return !hasOfficeRole && roles.some((role) => role === 'capitaine' || role === 'marin');
}

function assignmentScopeLabel(scope: ManagerHomeAssignmentScope): string {
  const vesselLabels = scope.vesselNames.length
    ? scope.vesselNames
    : scope.vesselIds.map((vesselId) => `Navire #${vesselId}`);
  return [...scope.watchGroups, ...vesselLabels].join(' · ') || 'Aucune affectation active';
}

async function loadManagerHomeDashboard(
  client: SupabaseClient,
  today = new Date(),
  viewer: ManagerHomeViewer = { roles: [], personId: null },
): Promise<ManagerHomeDashboardResult> {
  const todayKey = toLocalIsoDate(today);
  const windowStart = toLocalIsoDate(addDays(today, -31));
  const windowEnd = toLocalIsoDate(addDays(today, UPCOMING_HORIZON_DAYS));
  const assignmentScoped = isAssignmentScopedViewer(viewer.roles);
  let scope: ManagerHomeAssignmentScope | null = null;

  if (assignmentScoped && !viewer.personId) {
    return { items: [], vessels: [], unavailableSources: [], scopeLabel: 'Aucune fiche RH liée au profil' };
  }

  const assignmentsPromise = loadPages<ManagerHomeAssignmentRow>('les affectations Planning', (start, end) => client
    .from('planning_assignments')
    .select('vessel_id,crew_person_id,captain_person_id,watch_group,vessels(name)')
    .lte('starts_on', todayKey)
    .gte('ends_on', todayKey)
    .neq('confirmation_status', 'cancelled')
    .order('id').range(start, end));
  if (assignmentScoped) {
    const assignments = await assignmentsPromise;
    if (assignments.error) {
      return { items: [], vessels: [], unavailableSources: [assignments.label], scopeLabel: 'Affectation indisponible' };
    }

    scope = buildManagerHomeAssignmentScope(assignments.rows, viewer.personId!);
    if (!scope.vesselIds.length) {
      return { items: [], vessels: [], unavailableSources: [], scopeLabel: 'Aucune affectation active' };
    }
    // The database also enforces this personal scope for real Marin accounts.
    if (!viewer.roles.includes('capitaine')) scope.personIds = [viewer.personId!];
  }

  const assignmentScope = scope;
  const procedureTable = viewer.roles.some((role) => role === 'admin' || role === 'direction')
    ? 'procedures'
    : 'published_procedures';

  // Office queues need assignments for associations, never as a prerequisite for independent reads.
  const [assignments, purchases, procedures, fleetCertificates, lsaItems, pharmacyNotifications, people, hrDocuments, workingTimeCalculations] = await Promise.all([
    assignmentsPromise,
    loadPages<PurchaseRequestRow>('les achats', (start, end) => {
      let query = client.from('purchase_requests')
        .select('id,request_number,title,requested_on,requester_name,project_code,vessel_id,vessel_name,status,urgent,approval_status,ordered_on,expected_delivery_on,received_on')
        .or('approval_status.is.null,approval_status.not.ilike.*refus*')
        .order('requested_on', { ascending: false });
      if (assignmentScope) query = query.in('vessel_id', assignmentScope.vesselIds);
      return query.order('id').range(start, end);
    }),
    loadPages<ProcedureReviewRow>('les revues annuelles QHSE', async (start, end) => {
      if (assignmentScope && !assignmentScope.vesselNames.length) return { data: [], error: null };
      let query = client.from(procedureTable)
        .select('id,procedure_code,title,diffusion_on,annual_review,vessel_name,project_name,status')
        .eq('annual_review', true)
        // Keep 29 February publications whose next anniversary is 28 February.
        .lte('diffusion_on', toLocalIsoDate(addDays(today, UPCOMING_HORIZON_DAYS - 365)))
        .order('diffusion_on', { ascending: true, nullsFirst: false });
      if (assignmentScope) query = query.in('vessel_name', assignmentScope.vesselNames);
      return query.order('id').range(start, end);
    }),
    loadPages<FleetCertificateRow>('les documents flotte', (start, end) => {
      let query = client.from('fleet_certificates')
        .select('id,vessel_id,vessel_name,document_title,title,status,expires_on,planned_on,workflow_status,is_active_fleet')
        .or(`expires_on.is.null,expires_on.lte.${windowEnd}`)
        .order('expires_on', { ascending: true, nullsFirst: false });
      if (assignmentScope) query = query.in('vessel_id', assignmentScope.vesselIds);
      return query.order('id').range(start, end);
    }),
    loadPages<FleetCertificateRow>('le registre LSA', (start, end) => {
      let query = client.from('lsa_items')
        .select('id,vessel_id,vessel_name,document_title,title,status,expires_on,planned_on,workflow_status,is_active_fleet')
        .lte('expires_on', windowEnd)
        .order('expires_on', { ascending: true, nullsFirst: false });
      if (assignmentScope) query = query.in('vessel_id', assignmentScope.vesselIds);
      return query.order('id').range(start, end);
    }),
    loadRows<PharmacyNotification>('les échéances pharmacie', async () => ({
      data: await fetchPharmacyNotifications(client, false), error: null,
    })),
    loadPages<PersonRow>('les ressources humaines', (start, end) => {
      let query = client.from('people')
        .select('id,first_name,last_name,function_label,departed_on,active')
        .order('last_name', { ascending: true });
      if (assignmentScope) query = query.in('id', assignmentScope.personIds);
      return query.order('id').range(start, end);
    }),
    loadPages<HrDocumentRow>('les documents RH', (start, end) => {
      let query = client.from('hr_documents')
        .select('id,person_id,person_name,category_key,title,status,expires_on,medical_unfit')
        .or(`expires_on.is.null,expires_on.lte.${windowEnd},medical_unfit.is.true`)
        .order('expires_on', { ascending: true, nullsFirst: false });
      if (assignmentScope) query = query.in('person_id', assignmentScope.personIds);
      return query.order('id').range(start, end);
    }),
    loadRows<WorkingTimeCalculationRow>('les alertes de temps de travail', async () => {
      return client.rpc('working_time_coverage_alerts', {
        p_starts_on: windowStart,
        p_ends_on: windowEnd,
        p_person_ids: assignmentScope?.personIds ?? null,
      });
    }),
  ]);

  const results = [assignments, purchases, procedures, fleetCertificates, lsaItems, pharmacyNotifications, people, hrDocuments, workingTimeCalculations];
  const sources: ManagerHomeSourceRows = {
    assignments: assignments.rows,
    purchases: purchases.rows,
    procedures: procedures.rows.map((row) => procedureTable === 'published_procedures' ? { ...row, library: 'published' as const } : row),
    fleetCertificates: [...fleetCertificates.rows, ...lsaItems.rows.map((row) => ({ ...row, register: 'lsa' as const }))],
    pharmacyNotifications: pharmacyNotifications.rows,
    people: people.rows,
    hrDocuments: hrDocuments.rows,
    workingTimeCalculations: workingTimeCalculations.rows,
  };
  const filteredSources = assignmentScope ? filterManagerHomeSourcesForScope(sources, assignmentScope) : sources;
  const items = buildManagerHomeItems(filteredSources, parseIsoDate(todayKey) || today);

  return {
    items,
    vessels: buildManagerHomeVessels(filteredSources).vessels,
    unavailableSources: results.filter((result) => result.error).map((result) => result.label),
    scopeLabel: assignmentScope ? assignmentScopeLabel(assignmentScope) : null,
  };
}

/** Deduplicate remounts/in-flight effects, without retaining an account's queue beyond the short home cache. */
export async function fetchManagerHomeDashboard(
  client: SupabaseClient,
  today = new Date(),
  viewer: ManagerHomeViewer = { roles: [], personId: null },
  options: { forceRefresh?: boolean } = {},
): Promise<ManagerHomeDashboardResult> {
  if (options.forceRefresh) invalidateHomeReadCache(client);
  const key = homeReadContext('manager-home', viewer.roles, viewer.personId, viewer.moduleKeys, toLocalIsoDate(today));
  const pending = cachedHomeRead(client, key, () => {
    const revision = homeReadRevision(client);
    return loadManagerHomeDashboard(client, today, viewer).then((result) => {
      assertHomeReadRevision(client, revision);
      return result;
    });
  });
  void pending.then((result) => { if (result.unavailableSources.length) discardHomeRead(client, key, pending); }, () => discardHomeRead(client, key, pending));
  return pending;
}
