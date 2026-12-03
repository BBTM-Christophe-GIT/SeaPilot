import type { SupabaseClient } from '@supabase/supabase-js';
import { compareFleetAssets } from '../fleet/fleetDisplay';
import {
  fetchFleetCertificates, getEffectiveFleetCertificateStatus, prepareFleetCertificateDownload, type FleetCertificateRecord,
} from '../fleetCertificates/fleetCertificateQueries';
import {
  buildPlanningCrewList, generatePlanningCrewList, planningCrewListWatchDetails, type PlanningCrewListDocument,
} from '../planning/planningCrewList';
import { isPlanningDate } from '../planning/planningDates';
import { downloadPlanningDocumentSignature } from '../planning/planningDocumentSignature';
import { fetchPlanningCrewListRecords, fetchPlanningPeople, fetchVessels } from '../planning/planningQueries';
import type { ProjectTowedAssetRecord } from '../projects/projectQueries';

export interface PortCallVessel {
  id: number;
  name: string;
  phone: string;
  email: string;
}

export interface PortCallVesselCharacteristics {
  lengthOverall: string;
  beamOverallM: number | null;
  draftMeters: number | null;
  registrationNumber: string;
  imoNumber: string;
}

export type PortCallTowedCharacteristics = Pick<ProjectTowedAssetRecord,
  'name' | 'assetType' | 'lengthOverallM' | 'breadthOverallM' | 'maxDraftM' | 'lightDisplacementT'
  | 'flag' | 'classificationSociety' | 'registrationNumber'>;

export interface PortCallProject {
  id: number;
  label: string;
  startsOn: string;
  endsOn: string;
  departurePort: string;
  arrivalPort: string;
  arrivalQuay: string;
  vessels: PortCallVessel[];
}

interface PortCallProjectRow {
  id: number;
  label: string;
  starts_on: string;
  ends_on: string;
  departure_port: string;
  arrival_port: string;
  vessels: Array<PortCallVessel & { lengthOverall: string | null }>;
}

export interface PortCallWatch {
  name: string;
  captainName: string;
  incompleteProfiles: string[];
}

export interface PortCallCrew {
  watches: PortCallWatch[];
  issuerWatch: string;
  documents: ReadonlyMap<string, PlanningCrewListDocument>;
}

export interface PortCallAttachment {
  filename: string;
  blob: Blob;
}

export interface PortCallCaptainContact {
  phone: string;
  email: string;
}

export interface PortCallCertificate {
  id: number;
  name: string;
  kind: 'insurance' | 'registration';
  available: boolean;
  status: ReturnType<typeof getEffectiveFleetCertificateStatus>;
  record: FleetCertificateRecord;
}

function splitArrival(raw: string): { arrivalPort: string; arrivalQuay: string } {
  const match = /^(.*?)\s*([,;:/–—-]\s*|\(\s*|\s+)(quai\b.*)$/is.exec(raw.trim());
  if (!match || !match[1].trim()) return { arrivalPort: raw.trim(), arrivalQuay: '' };
  const arrivalQuay = match[2].startsWith('(') ? match[3].replace(/\)\s*$/, '').trim() : match[3].trim();
  return { arrivalPort: match[1].trim(), arrivalQuay };
}

export async function fetchPortCallProjects(client: SupabaseClient): Promise<PortCallProject[]> {
  const { data, error } = await client.rpc('port_call_projects');
  if (error) throw new Error(error.message || 'Impossible de charger les projets du planning.');
  return ((data ?? []) as PortCallProjectRow[]).map((row) => ({
    id: row.id,
    label: row.label,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    departurePort: row.departure_port.trim(),
    ...splitArrival(row.arrival_port),
    vessels: row.vessels.sort(compareFleetAssets).map(({ id, name, phone, email }) => ({
      id, name, phone: phone.trim(), email: email.trim(),
    })),
  }));
}

export async function fetchPortCallHarbourEmail(client: SupabaseClient, portKey: string): Promise<string> {
  const { data, error } = await client.rpc('port_call_harbour_email', { p_port_key: portKey });
  if (error) throw new Error('Impossible de charger l’adresse de la capitainerie.');
  return typeof data === 'string' ? data : '';
}

export async function savePortCallHarbourEmail(client: SupabaseClient, portKey: string, email: string): Promise<void> {
  const { error } = await client.rpc('save_port_call_harbour_email', { p_port_key: portKey, p_email: email });
  if (error) throw new Error('Impossible d’enregistrer l’adresse de la capitainerie.');
}

function positiveDimension(value: number | string | null): number | null {
  const dimension = Number(typeof value === 'string' ? value.trim().replace(',', '.') : value);
  return Number.isFinite(dimension) && dimension > 0 ? dimension : null;
}

export async function fetchPortCallVesselCharacteristics(
  client: SupabaseClient, vesselId: number,
): Promise<PortCallVesselCharacteristics | null> {
  const { data, error } = await client.from('vessels')
    .select('length_overall, beam_overall_m, draft_m, registration_number, imo_number')
    .eq('id', vesselId)
    .eq('asset_kind', 'vessel')
    .eq('active', true)
    .maybeSingle();
  if (error) throw new Error(error.message || 'Impossible de charger les caractéristiques du navire.');
  if (!data) return null;
  return {
    lengthOverall: data.length_overall?.trim() || '',
    beamOverallM: positiveDimension(data.beam_overall_m),
    draftMeters: positiveDimension(data.draft_m),
    registrationNumber: data.registration_number?.trim() || '',
    imoNumber: data.imo_number?.trim() || '',
  };
}

interface PortCallTowedRow {
  name: string;
  asset_type: string | null;
  length_overall_m: number | string | null;
  breadth_overall_m: number | string | null;
  max_draft_m: number | string | null;
  light_displacement_t: number | string | null;
  flag: string | null;
  classification_society: string | null;
  registration_number: string | null;
}

export async function fetchPortCallTowedCharacteristics(client: SupabaseClient, {
  projectId, vesselId,
}: {
  projectId: number;
  vesselId: number;
}): Promise<PortCallTowedCharacteristics[]> {
  const { data, error } = await client.rpc('port_call_towed_characteristics', {
    p_project_id: projectId,
    p_vessel_id: vesselId,
  });
  if (error) throw new Error(error.message || 'Impossible de charger les caractéristiques des objets remorqués.');
  return ((data ?? []) as PortCallTowedRow[]).map((row) => ({
    name: row.name.trim(),
    assetType: row.asset_type?.trim() || '',
    lengthOverallM: positiveDimension(row.length_overall_m),
    breadthOverallM: positiveDimension(row.breadth_overall_m),
    maxDraftM: positiveDimension(row.max_draft_m),
    lightDisplacementT: positiveDimension(row.light_displacement_t),
    flag: row.flag?.trim() || '',
    classificationSociety: row.classification_society?.trim() || '',
    registrationNumber: row.registration_number?.trim() || '',
  }));
}

export async function fetchPortCallCrew(
  client: SupabaseClient,
  { vesselId, date, issuerPersonId, publishedOnly = false }: { vesselId: number; date: string; issuerPersonId: number | null; publishedOnly?: boolean },
): Promise<PortCallCrew> {
  if (!isPlanningDate(date)) throw new Error('Sélectionnez une date d’arrivée valide.');
  const [vessels, records] = await Promise.all([
    fetchVessels(client, vesselId),
    fetchPlanningCrewListRecords(client, vesselId, date, publishedOnly),
  ]);
  const personIds = [...new Set([...records.assignments.map(({ crewPersonId }) => crewPersonId), ...records.periods.map(({ personId }) => personId)])]
    .filter((personId): personId is number => personId !== null);
  const people = await fetchPlanningPeople(client, personIds);
  const overview = { vessels, ...records, people };
  const details = planningCrewListWatchDetails(overview, vesselId, date, issuerPersonId);
  const issuerWatches = details.filter(({ includesIssuer }) => includesIssuer);
  const issuerWatch = issuerWatches.length === 1 ? issuerWatches[0].name : '';
  const selectableWatches = issuerWatches.length ? issuerWatches : details;
  const documents = new Map<string, PlanningCrewListDocument>();
  const watches = selectableWatches.map(({ name, captainName }) => {
    const document = buildPlanningCrewList(overview, { vesselId, date, watchGroup: name });
    documents.set(name, document);
    return { name, captainName, incompleteProfiles: document.incompleteProfiles };
  });
  return { watches, issuerWatch, documents };
}

export async function fetchPortCallCaptainContact(client: SupabaseClient, {
  projectId, vesselId, date, watchGroup,
}: {
  projectId: number;
  vesselId: number;
  date: string;
  watchGroup: string;
}): Promise<PortCallCaptainContact | null> {
  if (!isPlanningDate(date) || !watchGroup.trim()) return null;
  const { data, error } = await client.rpc('port_call_captain_contact', {
    p_project_id: projectId,
    p_vessel_id: vesselId,
    p_date: date,
    p_watch_group: watchGroup,
  });
  if (error) throw new Error(error.message || 'Impossible de charger les coordonnées du capitaine.');
  const contact = (data as Array<{ phone: string | null; email: string | null }> | null)?.[0];
  const phone = contact?.phone?.trim() || '';
  const email = contact?.email?.trim() || '';
  return phone || email ? { phone, email } : null;
}

export async function generatePortCallCrewAttachment(
  client: SupabaseClient, crew: PortCallCrew, watchGroup: string,
): Promise<PortCallAttachment> {
  const document = crew.documents.get(watchGroup);
  if (!document || (crew.issuerWatch && watchGroup !== crew.issuerWatch)) {
    throw new Error('Sélectionnez la bordée de la crew list.');
  }
  const signature = await downloadPlanningDocumentSignature(client);
  const { fileName, blob } = await generatePlanningCrewList(document, 'xlsx', signature);
  return { filename: fileName, blob };
}

function normalizedText(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function registrationPriority(record: FleetCertificateRecord): number {
  const titles = [record.documentTitle, record.title].map(normalizedText);
  if (titles.some((title) => /\bcertificat d enregistrement\b/.test(title))) return 3;
  if (titles.some((title) => /\bcertificat d immatriculation\b/.test(title))) return 2;
  if (titles.some((title) => /\bacte (?:de )?francisation\b/.test(title))) return 1;
  return 0;
}

function certificateKind(record: FleetCertificateRecord): PortCallCertificate['kind'] | null {
  if (registrationPriority(record)) return 'registration';
  const insurance = /^(?:\d+ )?assurances?$/;
  if ([record.categoryKey, record.categoryLabel].some((value) => insurance.test(normalizedText(value)))) return 'insurance';
  return null;
}

export async function fetchPortCallCertificates(
  client: SupabaseClient, vesselId: number,
): Promise<PortCallCertificate[]> {
  const certificates = (await fetchFleetCertificates(client, vesselId)).flatMap((record) => {
    const kind = certificateKind(record);
    return kind ? [{
      id: record.id,
      name: record.documentTitle,
      kind,
      available: Boolean(record.storageBucket && record.storagePath),
      status: getEffectiveFleetCertificateStatus(record),
      record,
    }] : [];
  });
  const registration = certificates.filter(({ kind }) => kind === 'registration').sort((left, right) =>
    Number(right.available) - Number(left.available)
    || Number(left.status === 'expired') - Number(right.status === 'expired')
    || registrationPriority(right.record) - registrationPriority(left.record)
    || right.record.issuedOn.localeCompare(left.record.issuedOn)
    || right.record.updatedAt.localeCompare(left.record.updatedAt))[0];
  const insurance = certificates.filter(({ kind }) => kind === 'insurance');
  return registration ? [registration, ...insurance] : insurance;
}

export async function downloadPortCallCertificate(
  client: SupabaseClient, certificate: PortCallCertificate,
): Promise<PortCallAttachment> {
  const { fileName, blob } = await prepareFleetCertificateDownload(client, [certificate.record]);
  return { filename: fileName, blob };
}
