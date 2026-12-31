import { loadPeoplePortraits } from './portraitMedia';
import { fetchPersonAliases, hrDirectoryPeople } from './peopleDirectory';
import { calculateEmploymentSeniority } from './employmentSeniority';
import { addIsoDateDays } from './hrDocumentNotifications';
import type { SupabaseClient } from '@supabase/supabase-js';
import { readHrDriveFile, writeHrDriveFile } from './hrDocumentDrive';
import { hasDocumentDriveFile } from '../documents/documentDriveStorage';
import { hasDocumentBlobFile } from '../documents/documentBlobStorage';
import type { RoleKey } from '../permissions/roles';

const PEOPLE_SELECT = [
  'id',
  'user_id',
  'photo_document_id',
  'photo_storage_path',
  'first_name',
  'last_name',
  'email',
  'function_label',
  'enim_function_code',
  'enim_category',
  'grade_label',
  'role_label',
  'register_label',
  'sex',
  'sailor_number',
  'employee_number',
  'phone',
  'postal_address',
  'birth_date',
  'birth_place',
  'identity_document_number',
  'identity_document_type',
  'contract_type',
  'hired_on',
  'departed_on',
  'departure_reason',
  'employment_periods',
  'emergency_contact_name',
  'emergency_contact_relationship',
  'emergency_contact_phone',
  'emergency_contact_address',
  'waist_size',
  'chest_size',
  'full_height_size',
  'inseam_size',
  'hip_size',
  'weight_kg',
  'shoe_size',
  'coverall_size',
  'pants_size',
  'jacket_size',
  'deck_certificate_label',
  'engine_certificate_label',
  'crane_training_on',
  'crane_induction_on',
  'active',
].join(', ');

const HR_DOCUMENT_SELECT = [
  'id',
  'person_id',
  'person_name',
  'person_sharepoint_item_id',
  'category_key',
  'title',
  'status',
  'issued_on',
  'expires_on',
  'requires_captain_validation',
  'medical_restriction',
  'medical_bridge_watch',
  'medical_unfit',
  'source_label',
  'notes',
  'file_url',
  'drive_path',
  'drive_sha256',
  'drive_file_id',
  'storage_bucket',
  'storage_path',
  'file_size_bytes',
  'mime_type',
].join(', ');

const HR_DOCUMENT_TYPE_SELECT = 'id, source_item_id, name, category, file_name';

export const HR_DOCUMENT_CATEGORY_LABELS: Record<string, string> = {
  annual_review: 'Entretien Annuel',
  administrative: 'Documents administratifs',
  certificate: 'Certificats',
  deck: 'Pont',
  engine: 'Machine',
  lifting: 'Levage',
  medical_visit: 'Visite Médicale',
  safety_training: 'Formation de Sécurité',
  safety_induction: 'Safety Induction',
};

export const HR_PRIMARY_FUNCTIONS = [
  'Capitaine',
  'Chef Mécanicien',
  '2nd Capitaine',
  '2nd Mécanicien',
  "Maître d'Equipage",
  'Matelot polyvalent',
  'Matelot Qualifié',
  'Stagiaire',
] as const;

export const HR_SEDENTARY_FUNCTIONS = [
  'Directeur QHSE / Chef de Projet',
  'Directrice Administrative et Financière',
  'Fleet Technical Manager',
  'Président',
  'Yard Manager - Le Havre',
] as const;

const HR_FUNCTION_ALIASES = new Map<string, string>([
  ['capitaine', 'Capitaine'],
  ['chef mecanicien', 'Chef Mécanicien'],
  ['2nd capitaine', '2nd Capitaine'],
  ['second capitaine', '2nd Capitaine'],
  ['2nd mecanicien', '2nd Mécanicien'],
  ['second mecanicien', '2nd Mécanicien'],
  ["maitre d'equipage", "Maître d'Equipage"],
  ['maitre equipage', "Maître d'Equipage"],
  ['matelot polyvalent', 'Matelot polyvalent'],
  ['matelot qualifie', 'Matelot Qualifié'],
  ['stagiaire', 'Stagiaire'],
]);

export type HrVisibilityScope = 'function' | 'document_type' | 'section';

interface HrVisibilityRuleRow {
  scope: HrVisibilityScope;
  item_key: string;
  item_label: string;
  visible_to_roles: string[] | null;
}

type HrDocumentStatus = 'valid' | 'renew_due' | 'expired' | 'missing' | 'pending_validation';

interface PersonRow {
  photo_document_id?: number | null;
  photo_storage_path?: string | null;
  id: number;
  user_id: string | null;
  first_name: string;
  last_name: string;
  email: string | null;
  function_label: string | null;
  enim_function_code: string | null;
  enim_category: number | string | null;
  grade_label: string | null;
  role_label: string | null;
  register_label: string | null;
  sex: string | null;
  sailor_number: string | null;
  employee_number: string | null;
  phone: string | null;
  postal_address: string | null;
  birth_date: string | null;
  birth_place: string | null;
  identity_document_number: string | null;
  identity_document_type: string | null;
  contract_type: string | null;
  hired_on: string | null;
  departed_on: string | null;
  departure_reason: string | null;
  employment_periods?: EmploymentPeriod[] | null;
  emergency_contact_name: string | null;
  emergency_contact_relationship: string | null;
  emergency_contact_phone: string | null;
  emergency_contact_address: string | null;
  waist_size: number | string | null;
  chest_size: number | string | null;
  full_height_size: number | string | null;
  inseam_size: number | string | null;
  hip_size: number | string | null;
  weight_kg: number | string | null;
  shoe_size: number | string | null;
  coverall_size: string | null;
  pants_size: string | null;
  jacket_size: string | null;
  deck_certificate_label: string | null;
  engine_certificate_label: string | null;
  crane_training_on: string | null;
  crane_induction_on: string | null;
  active: boolean;
}

interface HrDocumentRow {
  id: number;
  person_id: number | null;
  person_name: string | null;
  person_sharepoint_item_id: string | null;
  category_key: string | null;
  title: string;
  status: string | null;
  issued_on: string | null;
  expires_on: string | null;
  requires_captain_validation: boolean | null;
  medical_restriction?: string | null;
  medical_bridge_watch?: boolean | null;
  medical_unfit?: boolean | null;
  source_label: string | null;
  notes: string | null;
  file_url: string | null;
  drive_path?: string | null;
  drive_sha256?: string | null;
  drive_file_id?: string | null;
  storage_bucket?: string | null;
  storage_path?: string | null;
  file_size_bytes?: number | string | null;
  mime_type?: string | null;
}

interface HrDocumentTypeRow {
  id: number;
  source_item_id: number;
  name: string;
  category: string | null;
  file_name?: string | null;
}

export interface EmploymentPeriod {
  hiredOn: string;
  departedOn: string;
  contractType: string;
  departureReason: string;
}

export interface PersonRecord {
  photoDocumentId?: number | null;
  photoPath?: string;
  photoUrl?: string;
  photoUnavailable?: boolean;
  id: number;
  userId: string | null;
  firstName: string;
  lastName: string;
  email: string;
  functionLabel: string;
  enimFunctionCode: string;
  enimCategory: number | null;
  gradeLabel: string;
  roleLabel: string;
  registerLabel: string;
  sex: string;
  sailorNumber: string;
  employeeNumber: string;
  phone: string;
  postalAddress: string;
  birthDate: string;
  birthPlace: string;
  identityDocumentNumber: string;
  identityDocumentType: string;
  contractType: string;
  hiredOn: string;
  departedOn: string;
  departureReason: string;
  employmentPeriods?: EmploymentPeriod[];
  emergencyContactName: string;
  emergencyContactRelationship: string;
  emergencyContactPhone: string;
  emergencyContactAddress: string;
  waistSize: string;
  chestSize: string;
  fullHeightSize: string;
  inseamSize: string;
  hipSize: string;
  weightKg: string;
  shoeSize: string;
  coverallSize: string;
  pantsSize: string;
  jacketSize: string;
  deckCertificateLabel: string;
  engineCertificateLabel: string;
  craneTrainingOn: string;
  craneInductionOn: string;
  active: boolean;
}

export interface HrDocumentRecord {
  id: number;
  personId: number | null;
  personName: string;
  personSharePointItemId: string;
  categoryKey: string;
  title: string;
  status: HrDocumentStatus;
  issuedOn: string;
  expiresOn: string;
  requiresCaptainValidation: boolean;
  medicalRestriction: string;
  medicalBridgeWatch: boolean | null;
  medicalUnfit: boolean;
  sourceLabel: string;
  notes: string;
  fileUrl: string;
  drivePath?: string;
  driveSha256?: string;
  driveFileId?: string;
  storageBucket: string;
  storagePath: string;
  fileSizeBytes: number | null;
  mimeType: string;
}

export interface HrDocumentTypeOption {
  id: number;
  sourceItemId: number;
  name: string;
  fileName: string;
  categoryKey: string;
  categoryLabel: string;
}

export interface PersonCategorySummary {
  key: string;
  label: string;
  count: number;
  urgentCount: number;
  renewalDueCount: number;
}

export interface PersonDashboardRecord extends PersonRecord {
  documents: HrDocumentRecord[];
  categorySummaries: PersonCategorySummary[];
  returnLabel?: string;
}

export interface HumanResourcesDashboardGroup {
  label: string;
  people: PersonDashboardRecord[];
}

export interface HumanResourcesRosterGroup extends HumanResourcesDashboardGroup {
  children?: HumanResourcesDashboardGroup[];
}

export interface HumanResourcesDashboardMetrics {
  activePeople: number;
  sedentaryPeople: number;
  seafarerPeople: number;
  trainees: number;
  documents: number;
  renewalDue: number;
  urgent: number;
  missing: number;
  expiredDocuments: number;
  certificateRenewals: number;
  medicalVisitRenewals: number;
  otherRenewals: number;
  unassignedDocuments: number;
  contractsReady: number;
  emergencyContactsReady: number;
  habilitationsReady: number;
  turnoverRate: number;
  averageTenureYears: number;
  medicalComplianceRate: number;
}

export interface HumanResourcesDashboard {
  activePeople: PersonRecord[];
  metrics: HumanResourcesDashboardMetrics;
  groups: HumanResourcesDashboardGroup[];
}

export interface HumanResourcesData {
  people: PersonRecord[];
  documents: HrDocumentRecord[];
  documentTypes: HrDocumentTypeOption[];
  visibilityRules: HrVisibilityRule[];
}

export interface HrVisibilityRule {
  scope: HrVisibilityScope;
  itemKey: string;
  itemLabel: string;
  visibleToRoles: RoleKey[];
}

export interface StaffEvolutionPoint {
  year: number;
  count: number;
}

export interface MonthlyStaffEvolutionPoint {
  year: number;
  month: number;
  label: string;
  count: number;
}

export interface WorkforceTurnoverMetric {
  rate: number;
  departures: number;
  averageHeadcount: number;
  headcountStart: number;
  headcountEnd: number;
  startsOn: string;
  endsOn: string;
}

export interface WorkforceExitBreakdownItem {
  label: string;
  count: number;
}

export interface WorkforceExitBreakdown {
  departures: number;
  byContract: WorkforceExitBreakdownItem[];
  byReason: WorkforceExitBreakdownItem[];
  missingContractPeople: number;
  populationSize: number;
}

export interface UpdatePersonDetailsInput {
  firstName: string;
  lastName: string;
  email: string;
  functionLabel: string;
  gradeLabel: string;
  roleLabel: string;
  registerLabel: string;
  sex: string;
  sailorNumber: string;
  employeeNumber: string;
  phone: string;
  postalAddress: string;
  birthDate: string;
  birthPlace: string;
  identityDocumentNumber: string;
  identityDocumentType: string;
  contractType: string;
  hiredOn: string;
  departedOn: string;
  departureReason: string;
  emergencyContactName: string;
  emergencyContactRelationship: string;
  emergencyContactPhone: string;
  emergencyContactAddress: string;
  waistSize: string;
  chestSize: string;
  fullHeightSize: string;
  inseamSize: string;
  hipSize: string;
  weightKg: string;
  shoeSize: string;
  coverallSize: string;
  pantsSize: string;
  jacketSize: string;
  deckCertificateLabel: string;
  engineCertificateLabel: string;
  craneTrainingOn: string;
  craneInductionOn: string;
}

export interface UpdatePersonDetailsOptions {
  selfService?: boolean;
}

type CreatePersonRequiredField = 'firstName' | 'lastName';

export type CreatePersonInput = Pick<UpdatePersonDetailsInput, CreatePersonRequiredField> &
  Partial<Omit<UpdatePersonDetailsInput, CreatePersonRequiredField>>;

export interface RenewHrDocumentInput {
  document: HrDocumentRecord;
  dueDate: string;
  file: File;
  medicalBridgeWatch?: boolean | null;
  medicalRestriction?: string;
  medicalUnfit?: boolean;
  person: PersonRecord;
}

export interface CreateHrDocumentInput {
  documentType: HrDocumentTypeOption;
  dueDate: string;
  file: File;
  medicalBridgeWatch?: boolean | null;
  medicalRestriction?: string;
  medicalUnfit?: boolean;
  person: PersonRecord;
}

export interface UpdateHrDocumentMedicalInput {
  medicalBridgeWatch: boolean | null;
  medicalRestriction: string;
  medicalUnfit: boolean;
}

export interface UpdateHrDocumentInput extends UpdateHrDocumentMedicalInput {
  title: string;
  categoryKey: string;
  issuedOn: string;
  expiresOn: string;
  notes: string;
}

const HR_DOCUMENT_STORAGE_BUCKET = 'hr-documents';

function nullableText(value: string | number | null | undefined): string {
  return value === null || value === undefined ? '' : String(value);
}

function nullableNumber(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function optionalText(value: string | undefined): string | null {
  const trimmed = value?.trim() || '';
  return trimmed || null;
}

function optionalNumber(value: string | undefined): number | null {
  const normalized = value?.trim().replace(',', '.') || '';

  if (!normalized) {
    return null;
  }

  const parsed = Number(normalized);

  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeStatus(status: string | null): HrDocumentStatus {
  if (
    status === 'valid' ||
    status === 'renew_due' ||
    status === 'expired' ||
    status === 'missing' ||
    status === 'pending_validation'
  ) {
    return status;
  }

  return 'valid';
}

function statusFromDueDate(value: string, asOf = getLocalIsoDate()): HrDocumentStatus {
  if (!value) return 'valid';
  if (value < asOf) return 'expired';
  return value <= addIsoDateDays(asOf, 90) ? 'renew_due' : 'valid';
}

/** Re-evaluate the stored status without losing a valid certificate before the end of a contract. */
export function getHrDocumentAsOf(document: HrDocumentRecord, asOf: string, person?: PersonRecord): HrDocumentRecord {
  if (!document.expiresOn || (document.status !== 'valid' && document.status !== 'renew_due')) return document;
  const expiry = normalizeIsoDateKey(document.expiresOn);
  if (!expiry) return document;
  let status = statusFromDueDate(expiry, asOf);
  if (status === 'renew_due' && person && !isPersonEmployedOn(person, expiry)) status = 'valid';
  return status === document.status ? document : { ...document, status };
}

function normalizeSearchValue(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function normalizeHrFunctionLabel(value: string): string {
  const withoutOrderPrefix = (value || '').replace(/^\s*\d+\s*[-–—.)]\s*/, '').replace(/\s+/g, ' ').trim();

  if (!withoutOrderPrefix) {
    return '';
  }

  return HR_FUNCTION_ALIASES.get(normalizeSearchValue(withoutOrderPrefix)) || withoutOrderPrefix;
}

export interface HrEnimClassification {
  functionCode: string;
  category: number | null;
}

const HR_ENIM_CLASSIFICATIONS = new Map<string, HrEnimClassification>([
  ['Capitaine', { functionCode: 'AA01A', category: 15 }],
  ['2nd Capitaine', { functionCode: 'CA01A', category: 12 }],
  ['Chef Mécanicien', { functionCode: 'CB01A', category: 15 }],
  ['2nd Mécanicien', { functionCode: 'EB01A', category: 12 }],
  ["Maître d'Equipage", { functionCode: 'MA01A', category: 7 }],
  ['Matelot Qualifié', { functionCode: 'PA01A', category: 5 }],
  ['Matelot polyvalent', { functionCode: 'PA01A', category: 5 }],
]);

export function getHrEnimClassification(functionLabel: string): HrEnimClassification {
  return HR_ENIM_CLASSIFICATIONS.get(normalizeHrFunctionLabel(functionLabel)) || { functionCode: '', category: null };
}

export function hrRosterFunction(value: string): string {
  return normalizeHrFunctionLabel(value) || 'Fonction non renseignée';
}

export function getHrFunctionVisibilityKey(value: string): string {
  return normalizeSearchValue(normalizeHrFunctionLabel(value)).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function compareHrFunctionLabels(left: string, right: string): number {
  const normalizedLeft = normalizeHrFunctionLabel(left);
  const normalizedRight = normalizeHrFunctionLabel(right);
  const leftIndex = HR_PRIMARY_FUNCTIONS.indexOf(normalizedLeft as (typeof HR_PRIMARY_FUNCTIONS)[number]);
  const rightIndex = HR_PRIMARY_FUNCTIONS.indexOf(normalizedRight as (typeof HR_PRIMARY_FUNCTIONS)[number]);
  const leftRank = leftIndex === -1 ? HR_PRIMARY_FUNCTIONS.length : leftIndex;
  const rightRank = rightIndex === -1 ? HR_PRIMARY_FUNCTIONS.length : rightIndex;

  return leftRank - rightRank || normalizedLeft.localeCompare(normalizedRight, 'fr');
}

export function buildHumanResourcesRosterGroups(
  groups: HumanResourcesDashboardGroup[],
): HumanResourcesRosterGroup[] {
  const sedentaryOrder = new Map(
    HR_SEDENTARY_FUNCTIONS.map((label, index) => [normalizeSearchValue(label), index]),
  );
  const sedentaryGroups = groups
    .filter((group) => sedentaryOrder.has(normalizeSearchValue(group.label)))
    .sort(
      (left, right) =>
        (sedentaryOrder.get(normalizeSearchValue(left.label)) ?? Number.MAX_SAFE_INTEGER) -
        (sedentaryOrder.get(normalizeSearchValue(right.label)) ?? Number.MAX_SAFE_INTEGER),
    );
  const regularGroups = groups.filter((group) => !sedentaryOrder.has(normalizeSearchValue(group.label)));
  const primaryLabels = new Set<string>(HR_PRIMARY_FUNCTIONS);
  const primaryGroups = regularGroups.filter((group) => primaryLabels.has(group.label));
  const otherGroups = regularGroups.filter((group) => !primaryLabels.has(group.label));

  if (sedentaryGroups.length === 0) {
    return regularGroups;
  }

  return [
    ...primaryGroups,
    {
      label: 'Sédentaire',
      people: sedentaryGroups.flatMap((group) => group.people),
      children: sedentaryGroups,
    },
    ...otherGroups,
  ];
}

export function getHrDocumentCategoryLabel(categoryKey: string): string {
  return HR_DOCUMENT_CATEGORY_LABELS[categoryKey] || categoryKey;
}

export function isHrDocumentUrgent(document: HrDocumentRecord): boolean {
  return document.status === 'expired' || document.status === 'missing';
}

export function isHrDocumentRenewalDue(document: HrDocumentRecord): boolean {
  return document.status === 'expired' || document.status === 'renew_due';
}

function isCertificateLikeDocument(document: HrDocumentRecord): boolean {
  return document.categoryKey !== 'medical_visit' && document.categoryKey !== 'administrative';
}

export function formatPersonName(person: PersonRecord): string {
  return [person.firstName, person.lastName].filter(Boolean).join(' ');
}

export function getFileExtension(fileName: string): string {
  const match = /(\.[^./\\]+)$/.exec(fileName || '');
  return match ? match[1] : '';
}

export function stripFileExtension(fileName: string): string {
  return (fileName || '').replace(/\.[^./\\]+$/, '');
}

function removeYearFromDocumentName(value: string): string {
  const cleanedValue = (value || '')
    .replace(/(?:\s*[-–—]\s*)?\b(?:19|20|21)\d{2}\b(?:\s*[-–—]\s*)?/g, ' ')
    .replace(/^\s*[-–—]\s*/g, '')
    .replace(/\s*[-–—]\s*$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return cleanedValue || value.trim();
}

export function getHrDocumentDisplayName(document: Pick<HrDocumentRecord, 'title'> & Partial<Pick<HrDocumentRecord, 'personName'>>): string {
  const nameWithoutExtension = stripFileExtension(document.title);
  const separatorIndex = nameWithoutExtension.indexOf(' - ');
  const hasPersonPrefix = !document.personName
    || normalizeSearchValue(nameWithoutExtension.slice(0, separatorIndex).trim()) === normalizeSearchValue(document.personName.trim());
  const displayName =
    separatorIndex >= 0 && hasPersonPrefix
      ? nameWithoutExtension.substring(separatorIndex + 3).trim() || nameWithoutExtension
      : nameWithoutExtension;

  return removeYearFromDocumentName(displayName);
}

function sanitizeFileNamePart(value: string): string {
  return (value || '')
    .replace(/[~"#%&*:<>?/\\{|}]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\.+$/g, '')
    .trim();
}

function yearFromInputDate(value: string): string {
  const match = /^(\d{4})-\d{2}-\d{2}$/.exec(value);
  return match ? match[1] : '';
}

export function buildGeneratedHrDocumentFileName(
  person: PersonRecord,
  document: HrDocumentRecord,
  dueDate: string,
  originalFileName: string,
): string {
  return buildGeneratedHrDocumentFileNameFromType(
    person,
    getHrDocumentDisplayName(document),
    dueDate,
    originalFileName,
  );
}

export function buildGeneratedHrDocumentFileNameFromType(
  person: PersonRecord,
  documentTypeName: string,
  dueDate: string,
  originalFileName: string,
): string {
  const parts = [
    sanitizeFileNamePart(formatPersonName(person)),
    sanitizeFileNamePart(stripFileExtension(documentTypeName)),
    sanitizeFileNamePart(yearFromInputDate(dueDate)),
  ].filter(Boolean);
  const extension = getFileExtension(originalFileName);

  return parts.length >= 2 ? `${parts.join(' - ')}${extension}` : '';
}

const HR_DOCUMENT_FILE_NAME_ALIASES = new Map<string, string>([
  ['asn agent de surete du navire', 'ASN'],
  ['caeers certificat d exploitation des embarcations et radeaux de sauvetage', 'CAEERS'],
  ['cfbs certificat de formation de base a la securite', 'CFBS'],
  ['cgo certificat general d operateur', 'CGO'],
  ['cqali certificat de qualification avancee a la lutte contre l incendie', 'CQALI'],
  ['cro certificat restreint d operateur', 'CRO'],
  ['css certificat sensibilisation surete', 'CSS'],
  ['ecdis cartes electroniques', 'ECDIS'],
  ['enseignement medical de niveau i', 'EM I'],
  ['enseignement medical de niveau ii', 'EM II'],
  ['enseignement medical de niveau iii', 'EM III'],
  ['formation de base a la securite', 'CFBS'],
  ['certificat medical d aptitude a la navigation maritime', 'Visite Médicale'],
]);

function normalizeDocumentTypeName(value: string): string {
  return normalizeSearchValue(value)
    .replace(/[’']/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function resolveHrDocumentFileName(name: string): string {
  return HR_DOCUMENT_FILE_NAME_ALIASES.get(normalizeDocumentTypeName(name)) || name.trim();
}

function resolveHrDocumentCategoryKey(categoryLabel: string): string {
  const category = normalizeDocumentTypeName(categoryLabel);

  if (category === 'pont') return 'deck';
  if (category === 'machine') return 'engine';
  if (category === 'formation de securite' || category === 'plan de formation') return 'safety_training';
  if (category === 'visite medicale') return 'medical_visit';
  if (category === 'ressources humaines') return 'administrative';
  if (category === 'levage' || category === 'conduite d engin') return 'lifting';
  if (category === 'safety induction') return 'safety_induction';

  return 'certificate';
}

export function mapHrDocumentTypeRows(rows: HrDocumentTypeRow[]): HrDocumentTypeOption[] {
  return rows
    .map((row) => {
      const categoryKey = resolveHrDocumentCategoryKey(nullableText(row.category));
      return {
        id: row.id,
        sourceItemId: row.source_item_id,
        name: row.name.trim(),
        fileName: nullableText(row.file_name).trim() || resolveHrDocumentFileName(row.name),
        categoryKey,
        categoryLabel: getHrDocumentCategoryLabel(categoryKey),
      };
    })
    .filter((option) => Boolean(option.name))
    .sort(
      (left, right) =>
        left.categoryLabel.localeCompare(right.categoryLabel, 'fr') || left.name.localeCompare(right.name, 'fr'),
    );
}

function buildDocumentTypeFallback(documents: HrDocumentRecord[]): HrDocumentTypeOption[] {
  const options = new Map<string, HrDocumentTypeOption>();

  documents.forEach((document) => {
    const name = getHrDocumentDisplayName(document);
    const key = `${document.categoryKey}:${normalizeDocumentTypeName(name)}`;

    if (!name || options.has(key)) {
      return;
    }

    options.set(key, {
      id: -(options.size + 1),
      sourceItemId: 0,
      name,
      fileName: resolveHrDocumentFileName(name),
      categoryKey: document.categoryKey,
      categoryLabel: getHrDocumentCategoryLabel(document.categoryKey),
    });
  });

  return Array.from(options.values()).sort(
    (left, right) =>
      left.categoryLabel.localeCompare(right.categoryLabel, 'fr') || left.name.localeCompare(right.name, 'fr'),
  );
}

export function mapPersonRows(rows: PersonRow[]): PersonRecord[] {
  return rows.map((row) => ({
    id: row.id,
    userId: row.user_id,
    photoDocumentId: row.photo_document_id ?? null,
    photoPath: row.photo_storage_path || undefined,
    firstName: row.first_name,
    lastName: row.last_name,
    email: nullableText(row.email),
    functionLabel: nullableText(row.function_label),
    enimFunctionCode: nullableText(row.enim_function_code),
    enimCategory: nullableNumber(row.enim_category),
    gradeLabel: nullableText(row.grade_label),
    roleLabel: nullableText(row.role_label),
    registerLabel: nullableText(row.register_label),
    sex: nullableText(row.sex),
    sailorNumber: nullableText(row.sailor_number),
    employeeNumber: nullableText(row.employee_number),
    phone: nullableText(row.phone),
    postalAddress: nullableText(row.postal_address),
    birthDate: nullableText(row.birth_date),
    birthPlace: nullableText(row.birth_place),
    identityDocumentNumber: nullableText(row.identity_document_number),
    identityDocumentType: nullableText(row.identity_document_type),
    contractType: nullableText(row.contract_type),
    hiredOn: nullableText(row.hired_on),
    departedOn: nullableText(row.departed_on),
    departureReason: nullableText(row.departure_reason),
    ...(row.employment_periods?.length ? { employmentPeriods: row.employment_periods } : {}),
    emergencyContactName: nullableText(row.emergency_contact_name),
    emergencyContactRelationship: nullableText(row.emergency_contact_relationship),
    emergencyContactPhone: nullableText(row.emergency_contact_phone),
    emergencyContactAddress: nullableText(row.emergency_contact_address),
    waistSize: nullableText(row.waist_size),
    chestSize: nullableText(row.chest_size),
    fullHeightSize: nullableText(row.full_height_size),
    inseamSize: nullableText(row.inseam_size),
    hipSize: nullableText(row.hip_size),
    weightKg: nullableText(row.weight_kg),
    shoeSize: nullableText(row.shoe_size),
    coverallSize: nullableText(row.coverall_size),
    pantsSize: nullableText(row.pants_size),
    jacketSize: nullableText(row.jacket_size),
    deckCertificateLabel: nullableText(row.deck_certificate_label),
    engineCertificateLabel: nullableText(row.engine_certificate_label),
    craneTrainingOn: nullableText(row.crane_training_on),
    craneInductionOn: nullableText(row.crane_induction_on),
    active: row.active,
  }));
}

export function mapHrDocumentRows(rows: HrDocumentRow[]): HrDocumentRecord[] {
  return rows.map((row) => ({
    id: row.id,
    personId: row.person_id,
    personName: nullableText(row.person_name),
    personSharePointItemId: nullableText(row.person_sharepoint_item_id),
    categoryKey: row.category_key || 'administrative',
    title: row.title,
    status: normalizeStatus(row.status),
    issuedOn: nullableText(row.issued_on),
    expiresOn: nullableText(row.expires_on),
    requiresCaptainValidation: row.requires_captain_validation === true,
    medicalRestriction: nullableText(row.medical_restriction),
    medicalBridgeWatch:
      row.medical_bridge_watch === null || row.medical_bridge_watch === undefined ? null : row.medical_bridge_watch === true,
    medicalUnfit: row.medical_unfit === true,
    sourceLabel: nullableText(row.source_label),
    notes: nullableText(row.notes),
    fileUrl: nullableText(row.file_url),
    drivePath: nullableText(row.drive_path),
    driveSha256: nullableText(row.drive_sha256),
    driveFileId: nullableText(row.drive_file_id),
    storageBucket: nullableText(row.storage_bucket),
    storagePath: nullableText(row.storage_path),
    fileSizeBytes: nullableNumber(row.file_size_bytes),
    mimeType: nullableText(row.mime_type),
  }));
}

function isSedentary(person: PersonRecord): boolean {
  const searchable = normalizeSearchValue(`${person.gradeLabel} ${person.roleLabel} ${person.functionLabel}`);
  const functionLabel = normalizeSearchValue(normalizeHrFunctionLabel(person.functionLabel));
  return searchable.includes('sedentaire') || searchable.includes('direction') || searchable.includes('yard manager')
    || HR_SEDENTARY_FUNCTIONS.some(label => normalizeSearchValue(label) === functionLabel);
}

function isTrainee(person: PersonRecord): boolean {
  return normalizeSearchValue(person.contractType || '') === 'stage'
    || normalizeSearchValue(`${person.roleLabel} ${person.functionLabel} ${person.gradeLabel}`).includes('stagiaire');
}

export function getHrPopulationCategory(person: PersonRecord) {
  if (isTrainee(person)) return 'trainee';
  return isSedentary(person) ? 'sedentary' : 'seafarer';
}

export function isPersonMedicalVisitRequired(person: PersonRecord): boolean {
  return getHrPopulationCategory(person) === 'seafarer';
}

function hasContractReady(person: PersonRecord): boolean {
  return Boolean(person.contractType);
}

function hasEmergencyContactReady(person: PersonRecord): boolean {
  return Boolean(person.emergencyContactName && person.emergencyContactPhone);
}

function hasHabilitationReady(person: PersonRecord): boolean {
  return Boolean(
    person.deckCertificateLabel || person.engineCertificateLabel || person.craneTrainingOn || person.craneInductionOn,
  );
}

function parseIsoDate(value: string): Date | null {
  const date = value ? new Date(`${value.slice(0, 10)}T00:00:00`) : null;
  return date && Number.isFinite(date.getTime()) ? date : null;
}

function getLocalIsoDate(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function normalizeIsoDateKey(value: string): string {
  const key = value.trim().slice(0, 10);
  const date = parseIsoDate(key);
  return /^\d{4}-\d{2}-\d{2}$/.test(key) && date && getLocalIsoDate(date) === key ? key : '';
}

function coversDate(period: EmploymentPeriod, dateKey: string): boolean {
  return period.hiredOn <= dateKey && (!period.departedOn || period.departedOn > dateKey);
}

export function isPersonEmployedOn(person: PersonRecord, dateKey: string): boolean {
  return getPersonEmploymentPeriods(person).some(period => coversDate(period, dateKey));
}

export function isPersonFormerOn(person: PersonRecord, dateKey: string): boolean {
  return !isPersonEmployedOn(person, dateKey) && getPersonEmploymentPeriods(person).some(({ departedOn }) =>
    Boolean(departedOn && departedOn <= dateKey),
  );
}

/** Only the RH roster anticipates a return. Employment and headcount still follow the actual dates. */
export function getHrRosterReturnOn(person: PersonRecord, dateKey: string): string | null {
  if (!person.active || !person.employmentPeriods || person.employmentPeriods.length < 2) return null;
  if (!isPersonFormerOn(person, dateKey)) return null;
  return getPersonEmploymentPeriods(person).find(({ hiredOn, departedOn }) =>
    hiredOn > dateKey && (!departedOn || departedOn > hiredOn),
  )?.hiredOn ?? null;
}

/** Each interval includes the hire day and excludes the departure day. */
export function getPersonEmploymentPeriods(person: PersonRecord): EmploymentPeriod[] {
  const periods = person.employmentPeriods?.length ? person.employmentPeriods : [{
    hiredOn: person.hiredOn, departedOn: person.departedOn,
    contractType: person.contractType, departureReason: person.departureReason,
  }];
  return periods.map((period) => ({ ...period,
    hiredOn: normalizeIsoDateKey(period.hiredOn), departedOn: normalizeIsoDateKey(period.departedOn),
  })).filter((period) => Boolean(period.hiredOn)).sort((a, b) => a.hiredOn.localeCompare(b.hiredOn));
}

export function validateEmploymentPeriods(periods: EmploymentPeriod[]): string | null {
  if (!periods.length) return 'Ajoutez au moins une période.';
  const sorted = [...periods].sort((a, b) => a.hiredOn.localeCompare(b.hiredOn));
  for (const [index, period] of sorted.entries()) {
    if (!normalizeIsoDateKey(period.hiredOn)) return 'Chaque période doit avoir une date d’embauche valide.';
    if (period.departedOn && (!normalizeIsoDateKey(period.departedOn) || period.departedOn < period.hiredOn)) {
      return 'La date de départ ne peut pas précéder la date d’embauche.';
    }
    const previous = sorted[index - 1];
    if (previous && (!previous.departedOn || previous.departedOn > period.hiredOn)) {
      return 'Les périodes ne doivent pas se chevaucher. Clôturez la période précédente avant une réembauche.';
    }
  }
  return null;
}

function countPeopleEmployedOn(people: PersonRecord[], dateKey: string): number {
  return people.filter((person) => isPersonEmployedOn(person, dateKey)).length;
}

function personExitsDuring(person: PersonRecord, startsOn: string, endsOn: string): EmploymentPeriod[] {
  return getPersonEmploymentPeriods(person).filter(({ hiredOn, departedOn }) =>
    departedOn && departedOn >= hiredOn && departedOn > startsOn && departedOn <= endsOn,
  );
}

function getIsoDateKeys(startsOn: string, endsOn: string): string[] {
  const startDate = parseIsoDate(startsOn);
  const endDate = parseIsoDate(endsOn);

  if (!startDate || !endDate || startDate > endDate) {
    return [];
  }

  const dateKeys: string[] = [];
  const cursor = new Date(startDate);

  while (cursor <= endDate) {
    dateKeys.push(getLocalIsoDate(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }

  return dateKeys;
}

function shiftIsoYear(dateKey: string, years: number): string {
  const date = parseIsoDate(dateKey);
  if (!date) return dateKey;
  date.setFullYear(date.getFullYear() + years);
  return getLocalIsoDate(date);
}

function roundMetric(value: number, digits = 1): number {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}

export function buildWorkforceTenure(people: PersonRecord[], asOf: string) {
  const present = people.filter((person) => isPersonEmployedOn(person, asOf));
  const workedDays = present.reduce((sum, person) =>
    sum + calculateEmploymentSeniority(getPersonEmploymentPeriods(person), asOf).workedDays, 0);
  return {
    averageTenureYears: present.length ? roundMetric(workedDays / 365.25 / present.length) : 0,
    peopleWithTenure: present.length,
  };
}

function buildStrategicMetrics(
  people: PersonRecord[],
  activePeople: PersonRecord[],
  complianceDocuments: HrDocumentRecord[],
  asOf: string,
) {
  const turnover = buildWorkforceTurnover(people, asOf);
  const { averageTenureYears } = buildWorkforceTenure(activePeople, asOf);
  const peopleRequiringMedicalVisit = activePeople.filter(isPersonMedicalVisitRequired);
  const compliantIds = new Set(complianceDocuments
    .filter(doc => doc.categoryKey === 'medical_visit' && !doc.medicalUnfit && (!doc.issuedOn || doc.issuedOn <= asOf))
    .map(doc => getHrDocumentAsOf(doc, asOf))
    .filter(doc => doc.status === 'valid' || doc.status === 'renew_due')
    .map(doc => doc.personId));
  const medicallyCompliant = peopleRequiringMedicalVisit.filter(person => compliantIds.has(person.id)).length;

  return {
    turnoverRate: turnover.rate,
    averageTenureYears,
    medicalComplianceRate:
      peopleRequiringMedicalVisit.length > 0
        ? Math.round((medicallyCompliant / peopleRequiringMedicalVisit.length) * 100)
        : 0,
  };
}

function buildCategorySummaries(documents: HrDocumentRecord[]): PersonCategorySummary[] {
  const summaries = documents.reduce<Map<string, PersonCategorySummary>>((result, document) => {
    const current = result.get(document.categoryKey) || {
      key: document.categoryKey,
      label: getHrDocumentCategoryLabel(document.categoryKey),
      count: 0,
      urgentCount: 0,
      renewalDueCount: 0,
    };

    current.count += 1;
    current.urgentCount += isHrDocumentUrgent(document) ? 1 : 0;
    current.renewalDueCount += isHrDocumentRenewalDue(document) ? 1 : 0;
    result.set(document.categoryKey, current);

    return result;
  }, new Map<string, PersonCategorySummary>());

  return [...summaries.values()].sort((left, right) => left.label.localeCompare(right.label, 'fr'));
}

export function buildHrRoster(
  people: PersonRecord[],
  documents: HrDocumentRecord[],
  scheduledReturns?: ReadonlyMap<number, string>,
) {
  const documentsByPersonId = documents.reduce<Map<number, HrDocumentRecord[]>>((result, document) => {
    if (document.personId === null) {
      return result;
    }

    result.set(document.personId, (result.get(document.personId) || []).concat(document));
    return result;
  }, new Map<number, HrDocumentRecord[]>());

  const dashboardPeople = people.map<PersonDashboardRecord>((person) => {
    const personDocuments = documentsByPersonId.get(person.id) || [];

    return {
      ...person,
      returnLabel: scheduledReturns?.get(person.id),
      documents: personDocuments,
      categorySummaries: buildCategorySummaries(personDocuments),
    };
  });

  const groupMap = dashboardPeople.reduce<Map<string, PersonDashboardRecord[]>>((result, person) => {
    const groupLabel = hrRosterFunction(person.functionLabel);

    result.set(groupLabel, (result.get(groupLabel) || []).concat(person));
    return result;
  }, new Map<string, PersonDashboardRecord[]>());
  const groups = [...groupMap.entries()]
    .map(([label, peopleInGroup]) => ({
      label,
      people: peopleInGroup.sort((left, right) => formatPersonName(left).localeCompare(formatPersonName(right), 'fr')),
    }))
    .sort((left, right) => compareHrFunctionLabels(left.label, right.label));
  return { groups, dashboardPeople, documentsByPersonId };
}

export function buildHumanResourcesDashboard(
  people: PersonRecord[],
  visibleDocuments: HrDocumentRecord[],
  asOf = getLocalIsoDate(),
  complianceDocuments: HrDocumentRecord[] = visibleDocuments,
): HumanResourcesDashboard {
  const byId = new Map(people.map(person => [person.id, person]));
  const asOfDocument = (doc: HrDocumentRecord) =>
    getHrDocumentAsOf(doc, asOf, doc.personId === null ? undefined : byId.get(doc.personId));
  const records = visibleDocuments.map(asOfDocument);
  const { groups } = buildHrRoster(people, records);
  const activePeople = people.flatMap(person => {
    const current = getPersonEmploymentPeriods(person).find(period => coversDate(period, asOf));
    return current ? [{ ...person, contractType: current.contractType }] : [];
  });
  const activeIds = new Set(activePeople.map(person => person.id));
  const categories = activePeople.map(getHrPopulationCategory);
  // Keep unattached imports in the register, outside employee alerts until reconciled.
  const documents = records.filter(doc => doc.personId !== null && activeIds.has(doc.personId));
  // A filter on a different document type must not hide a person's medical evidence.
  const strategicMetrics = buildStrategicMetrics(people, activePeople, complianceDocuments, asOf);

  return {
    activePeople,
    metrics: {
      activePeople: activePeople.length,
      sedentaryPeople: categories.filter(category => category === 'sedentary').length,
      seafarerPeople: categories.filter(category => category === 'seafarer').length,
      trainees: categories.filter(category => category === 'trainee').length,
      documents: documents.length,
      renewalDue: documents.filter(isHrDocumentRenewalDue).length,
      urgent: documents.filter(isHrDocumentUrgent).length,
      missing: documents.filter((document) => document.status === 'missing').length,
      expiredDocuments: documents.filter((document) => document.status === 'expired').length,
      certificateRenewals: documents.filter(
        (document) => isCertificateLikeDocument(document) && isHrDocumentRenewalDue(document),
      ).length,
      medicalVisitRenewals: documents.filter(
        (document) => document.categoryKey === 'medical_visit' && isHrDocumentRenewalDue(document),
      ).length,
      otherRenewals: documents.filter(
        (document) => document.categoryKey === 'administrative' && isHrDocumentRenewalDue(document),
      ).length,
      unassignedDocuments: records.filter((document) => document.personId === null).length,
      contractsReady: activePeople.filter(hasContractReady).length,
      emergencyContactsReady: activePeople.filter(hasEmergencyContactReady).length,
      habilitationsReady: activePeople.filter(hasHabilitationReady).length,
      ...strategicMetrics,
    },
    groups,
  };
}

export function buildStaffEvolution(
  people: PersonRecord[],
  years: number[] = [2020, 2021, 2022, 2023, 2024, 2025, 2026],
  asOf = getLocalIsoDate(),
): StaffEvolutionPoint[] {
  const sortedYears = [...years].sort((left, right) => left - right);
  const asOfYear = Number(asOf.slice(0, 4));

  return sortedYears.map((year) => ({
    year,
    count: countPeopleEmployedOn(people, year === asOfYear ? asOf : `${year}-12-31`),
  }));
}

const STAFF_MONTH_LABELS = ['Jan', 'Fév', 'Mars', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sept', 'Oct', 'Nov', 'Déc'];

export function buildMonthlyStaffEvolution(
  people: PersonRecord[],
  year: number,
  asOf = getLocalIsoDate(),
): MonthlyStaffEvolutionPoint[] {
  const asOfYear = Number(asOf.slice(0, 4));
  const asOfMonth = Number(asOf.slice(5, 7));
  const lastMonth = year === asOfYear ? asOfMonth : 12;

  return Array.from({ length: lastMonth }, (_, index) => {
    const month = index + 1;
    const monthEnd = new Date(year, month, 0);
    const monthEndKey = year === asOfYear && month === asOfMonth ? asOf : getLocalIsoDate(monthEnd);

    return {
      year,
      month,
      label: STAFF_MONTH_LABELS[index],
      count: countPeopleEmployedOn(people, monthEndKey),
    };
  });
}

export function buildWorkforceTurnover(
  people: PersonRecord[],
  endsOn = getLocalIsoDate(),
  startsOn = shiftIsoYear(endsOn, -1),
): WorkforceTurnoverMetric {
  const dateKeys = getIsoDateKeys(startsOn, endsOn);
  // Normalize histories once per window, not once for every calendar day of every chart year.
  const histories = people.map(getPersonEmploymentPeriods);
  const countOn = (date: string) => histories.filter(periods => periods.some(period => coversDate(period, date))).length;
  const departures = people.reduce((count, person) => count + personExitsDuring(person, startsOn, endsOn).length, 0);
  const headcountStart = countOn(startsOn);
  const headcountEnd = countOn(endsOn);
  const averageHeadcount =
    dateKeys.length > 0
      ? dateKeys.reduce((total, dateKey) => total + countOn(dateKey), 0) / dateKeys.length
      : 0;

  return {
    rate: averageHeadcount > 0 ? roundMetric((departures / averageHeadcount) * 100) : 0,
    departures,
    averageHeadcount: roundMetric(averageHeadcount, 2),
    headcountStart,
    headcountEnd,
    startsOn,
    endsOn,
  };
}

export function buildPermanentWorkforceTurnover(
  people: PersonRecord[],
  endsOn = getLocalIsoDate(),
  startsOn = shiftIsoYear(endsOn, -1),
): WorkforceTurnoverMetric {
  return buildWorkforceTurnover(
    people.map((person) => ({
      ...person,
      employmentPeriods: getPersonEmploymentPeriods(person).filter((period) => normalizeSearchValue(period.contractType) === 'cdi'),
      hiredOn: '', departedOn: '',
    })),
    endsOn,
    startsOn,
  );
}

const WORKFORCE_CONTRACT_ORDER = ['CDI', 'CDD', 'Stage', 'Prestataire', 'Non renseigné'];
const WORKFORCE_DEPARTURE_REASON_ORDER = [
  'Fin de contrat',
  'Démission',
  'Rupture conventionnelle',
  'Licenciement individuel',
  'Licenciement économique',
  "Fin Période d'essai",
  'Retraite',
  'Décès',
  'Autres',
  'Non renseigné',
];

function normalizeWorkforceDepartureReason(value: string): string {
  const normalized = normalizeSearchValue(value);

  if (!normalized) {
    return 'Non renseigné';
  }

  if (normalized === 'demission' || normalized === 'demissions') {
    return 'Démission';
  }

  return value.trim();
}

function buildBreakdownItems(
  values: string[],
  preferredOrder: string[],
): WorkforceExitBreakdownItem[] {
  const counts = values.reduce<Map<string, number>>((result, value) => {
    result.set(value, (result.get(value) || 0) + 1);
    return result;
  }, new Map<string, number>());
  const order = new Map(preferredOrder.map((label, index) => [label, index]));

  return [...counts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort(
      (left, right) =>
        (order.get(left.label) ?? Number.MAX_SAFE_INTEGER) -
          (order.get(right.label) ?? Number.MAX_SAFE_INTEGER) ||
        left.label.localeCompare(right.label, 'fr'),
    );
}

export function buildWorkforceExitBreakdown(
  people: PersonRecord[],
  endsOn = getLocalIsoDate(),
  startsOn = shiftIsoYear(endsOn, -1),
): WorkforceExitBreakdown {
  const departures = people.flatMap((person) => personExitsDuring(person, startsOn, endsOn));

  return {
    departures: departures.length,
    byContract: buildBreakdownItems(
      departures.map((person) => person.contractType.trim() || 'Non renseigné'),
      WORKFORCE_CONTRACT_ORDER,
    ),
    byReason: buildBreakdownItems(
      departures.map((person) => normalizeWorkforceDepartureReason(person.departureReason)),
      WORKFORCE_DEPARTURE_REASON_ORDER,
    ),
    missingContractPeople: people.filter((person) => !person.contractType.trim()).length,
    populationSize: people.length,
  };
}

export async function fetchPeople(client: SupabaseClient, personId?: number | null): Promise<PersonRecord[]> {
  const rows: PersonRow[] = [];
  for (let offset = 0; ; offset += 500) {
    let query = client
      .from('people')
      .select(PEOPLE_SELECT)
      .order('last_name', { ascending: true })
      .order('first_name', { ascending: true });
    if (personId !== undefined) query = query.eq('id', personId ?? -1);
    if (typeof query.order === 'function') query = query.order('id', { ascending: true });
    const paginated = typeof query.range === 'function';
    if (paginated) query = query.range(offset, offset + 499);
    const { data, error } = await query;

    if (error) throw error;

    rows.push(...((data || []) as unknown as PersonRow[]));
    if (!paginated || (data || []).length < 500) break;
  }
  return loadPeoplePortraits(client, mapPersonRows(rows));
}

export const fetchAllPeople = fetchPeople;

export async function fetchHrDocuments(client: SupabaseClient, personId?: number | null): Promise<HrDocumentRecord[]> {
  const rows: HrDocumentRow[] = [];
  for (let offset = 0; ; offset += 500) {
    let query = client.from('hr_documents').select(HR_DOCUMENT_SELECT).order('expires_on', {
      ascending: true,
      nullsFirst: false,
    });
    if (personId !== undefined) query = query.eq('person_id', personId ?? -1);
    if (typeof query.order === 'function') query = query.order('id', { ascending: true });
    const paginated = typeof query.range === 'function';
    if (paginated) query = query.range(offset, offset + 499);
    const { data, error } = await query;

    if (error) throw error;

    rows.push(...((data || []) as unknown as HrDocumentRow[]));
    if (!paginated || (data || []).length < 500) break;
  }
  return mapHrDocumentRows(rows);
}

export const fetchAllHrDocuments = fetchHrDocuments;

export async function savePersonEmploymentPeriods(
  client: SupabaseClient, personId: number, periods: EmploymentPeriod[],
): Promise<PersonRecord> {
  const issue = validateEmploymentPeriods(periods);
  if (issue) throw new Error(issue);
  const sortedPeriods = [...periods].sort((a, b) => a.hiredOn.localeCompare(b.hiredOn));
  const { data, error } = await client.from('people').update({
    employment_periods: sortedPeriods,
    ...(!sortedPeriods[sortedPeriods.length - 1].departedOn ? { active: true } : {}),
  }).eq('id', personId).select(PEOPLE_SELECT).single();
  if (error) throw error;
  return (await loadPeoplePortraits(client, mapPersonRows([data as unknown as PersonRow])))[0];
}

export async function fetchHrDocumentTypes(client: SupabaseClient): Promise<HrDocumentTypeOption[]> {
  const { data, error } = await client
    .from('stcw_certificates')
    .select(HR_DOCUMENT_TYPE_SELECT)
    .eq('active', true)
    .order('category', { ascending: true })
    .order('name', { ascending: true });

  if (error) {
    throw error;
  }

  return mapHrDocumentTypeRows((data || []) as unknown as HrDocumentTypeRow[]);
}

function mapHrVisibilityRules(rows: HrVisibilityRuleRow[]): HrVisibilityRule[] {
  return rows.map((row) => ({
    scope: row.scope,
    itemKey: row.item_key,
    itemLabel: row.item_label,
    visibleToRoles: (row.visible_to_roles || []).filter(
      (role): role is RoleKey =>
        role === 'admin' || role === 'direction' || role === 'armement' || role === 'capitaine' || role === 'marin',
    ),
  }));
}

export async function fetchHrVisibilityRules(client: SupabaseClient): Promise<HrVisibilityRule[]> {
  const { data, error } = await client
    .from('hr_visibility_rules')
    .select('scope, item_key, item_label, visible_to_roles')
    .order('scope', { ascending: true })
    .order('item_label', { ascending: true });

  if (error) {
    throw error;
  }

  return mapHrVisibilityRules((data || []) as unknown as HrVisibilityRuleRow[]);
}

export async function saveHrVisibilityRules(
  client: SupabaseClient,
  rules: HrVisibilityRule[],
): Promise<HrVisibilityRule[]> {
  const payload = rules.map((rule) => ({
    scope: rule.scope,
    item_key: rule.itemKey,
    item_label: rule.itemLabel,
    visible_to_roles: Array.from(new Set(['admin', ...rule.visibleToRoles])),
    updated_at: new Date().toISOString(),
  }));
  const { data, error } = await client
    .from('hr_visibility_rules')
    .upsert(payload, { onConflict: 'scope,item_key' })
    .select('scope, item_key, item_label, visible_to_roles');

  if (error) {
    throw error;
  }

  return mapHrVisibilityRules((data || []) as unknown as HrVisibilityRuleRow[]);
}

export async function fetchHumanResourcesData(
  client: SupabaseClient,
  options: { personId?: number | null; directory?: boolean } = {},
): Promise<HumanResourcesData> {
  const [people, documents, documentTypes, visibilityRules, aliases] = await Promise.all([
    fetchPeople(client, options.personId),
    fetchHrDocuments(client, options.personId),
    fetchHrDocumentTypes(client).catch(() => []),
    fetchHrVisibilityRules(client).catch(() => []),
    options.directory && options.personId === undefined ? fetchPersonAliases(client).catch(() => []) : [],
  ]);

  return {
    people: aliases.length ? hrDirectoryPeople(people, documents, aliases) : people,
    documents,
    documentTypes: documentTypes.length > 0 ? documentTypes : buildDocumentTypeFallback(documents),
    visibilityRules,
  };
}

export async function createPerson(client: SupabaseClient, input: CreatePersonInput): Promise<PersonRecord> {
  const payload = buildPersonDetailsPayload(input);
  const { data, error } = await client.from('people').insert(payload).select(PEOPLE_SELECT).single();

  if (error) {
    throw error;
  }

  return (await loadPeoplePortraits(client, mapPersonRows([data as unknown as PersonRow])))[0];
}

export async function deletePerson(client: SupabaseClient, personId: number): Promise<void> {
  const { error } = await client.from('people').delete().eq('id', personId).select('id').single();

  if (error) {
    throw error;
  }
}

export async function updatePersonActive(
  client: SupabaseClient,
  personId: number,
  active: boolean,
): Promise<PersonRecord> {
  const { data, error } = await client.from('people').update({ active }).eq('id', personId).select(PEOPLE_SELECT).single();

  if (error) {
    throw error;
  }

  return (await loadPeoplePortraits(client, mapPersonRows([data as unknown as PersonRow])))[0];
}

export async function createHrDocument(
  client: SupabaseClient,
  input: CreateHrDocumentInput,
): Promise<HrDocumentRecord> {
  const documentTypeName = input.documentType.fileName || input.documentType.name;
  const fileName = buildGeneratedHrDocumentFileNameFromType(
    input.person,
    documentTypeName,
    input.dueDate,
    input.file.name,
  );

  if (!fileName) {
    throw new Error('Le nom du nouveau document ne peut pas etre genere.');
  }

  const drive = await writeHrDriveFile(client, input.person.id, fileName, input.file);

  const isMedicalVisit = input.documentType.categoryKey === 'medical_visit';
  const payload = {
    person_id: input.person.id,
    person_name: formatPersonName(input.person),
    category_key: input.documentType.categoryKey,
    title: stripFileExtension(fileName),
    status: statusFromDueDate(input.dueDate),
    expires_on: optionalText(input.dueDate),
    requires_captain_validation: false,
    source_label: 'seapilot_blob',
    ...drive,
    drive_file_id: null,
    notes: null,
    file_url: null,
    file_size_bytes: input.file.size,
    mime_type: input.file.type || null,
    medical_restriction: isMedicalVisit ? optionalText(input.medicalRestriction) : null,
    medical_bridge_watch: isMedicalVisit && !input.medicalUnfit ? input.medicalBridgeWatch ?? null : null,
    medical_unfit: isMedicalVisit && input.medicalUnfit === true,
  };
  const { data, error } = await client.from('hr_documents').insert(payload).select(HR_DOCUMENT_SELECT).single();

  if (error) {
    throw new Error('Le fichier a été enregistré dans SeaPilot, mais sa fiche RH n’a pas pu être enregistrée. Réessayez après avoir vérifié la connexion.');
  }

  return mapHrDocumentRows([data as unknown as HrDocumentRow])[0];
}

export async function renewHrDocument(client: SupabaseClient, input: RenewHrDocumentInput): Promise<HrDocumentRecord> {
  const fileName = buildGeneratedHrDocumentFileName(input.person, input.document, input.dueDate, input.file.name);

  if (!fileName) {
    throw new Error('Le nom du document renouvele ne peut pas etre genere.');
  }

  const drive = await writeHrDriveFile(client, input.person.id, fileName, input.file);

  const payload = {
    title: stripFileExtension(fileName),
    status: statusFromDueDate(input.dueDate),
    expires_on: optionalText(input.dueDate),
    source_label: 'seapilot_blob',
    ...drive,
    drive_file_id: null,
    file_url: null,
    file_size_bytes: input.file.size,
    mime_type: input.file.type || null,
    renewed_at: new Date().toISOString(),
    medical_restriction:
      input.document.categoryKey === 'medical_visit' ? optionalText(input.medicalRestriction) : input.document.medicalRestriction || null,
    medical_bridge_watch:
      input.document.categoryKey === 'medical_visit'
        ? input.medicalUnfit
          ? null
          : input.medicalBridgeWatch ?? null
        : input.document.medicalBridgeWatch,
    medical_unfit:
      input.document.categoryKey === 'medical_visit' ? input.medicalUnfit === true : input.document.medicalUnfit,
  };
  const { data, error } = await client.from('hr_documents').update(payload).eq('id', input.document.id).select(HR_DOCUMENT_SELECT).single();

  if (error) {
    throw new Error('Le fichier a été enregistré dans SeaPilot, mais sa fiche RH n’a pas pu être enregistrée. Réessayez après avoir vérifié la connexion.');
  }

  return mapHrDocumentRows([data as unknown as HrDocumentRow])[0];
}

export async function updateHrDocumentDetails(
  client: SupabaseClient,
  document: HrDocumentRecord,
  input: UpdateHrDocumentInput,
): Promise<HrDocumentRecord> {
  if (!input.title.trim()) throw new Error('Renseignez le nom du document.');
  if (document.categoryKey === 'annual_review' || input.categoryKey === 'annual_review') {
    throw new Error('Les entretiens annuels se modifient dans leur rubrique dédiée.');
  }
  if (!HR_DOCUMENT_CATEGORY_LABELS[input.categoryKey] && input.categoryKey !== document.categoryKey) {
    throw new Error('Sélectionnez une catégorie de document.');
  }
  if (input.issuedOn && input.expiresOn && input.expiresOn < input.issuedOn) {
    throw new Error('La date de péremption doit être postérieure ou égale à la date de délivrance.');
  }

  const isMedical = input.categoryKey === 'medical_visit';
  const payload = {
    title: input.title.trim(),
    category_key: input.categoryKey,
    issued_on: optionalText(input.issuedOn),
    expires_on: optionalText(input.expiresOn),
    notes: optionalText(input.notes),
    status: document.status === 'missing' || document.status === 'pending_validation'
      ? document.status
      : statusFromDueDate(input.expiresOn),
    medical_restriction: isMedical ? optionalText(input.medicalRestriction) : null,
    medical_bridge_watch: isMedical && !input.medicalUnfit ? input.medicalBridgeWatch : null,
    medical_unfit: isMedical && input.medicalUnfit,
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await client.from('hr_documents').update(payload)
    .eq('id', document.id).select(HR_DOCUMENT_SELECT).single();
  if (error) throw error;
  return mapHrDocumentRows([data as unknown as HrDocumentRow])[0];
}

export async function deleteHrDocument(client: SupabaseClient, documentId: number): Promise<void> {
  // Read the current storage reference, rather than trusting a possibly stale UI row.
  const { data, error } = await client.from('hr_documents').select(HR_DOCUMENT_SELECT).eq('id', documentId).single();
  if (error) throw error;
  const document = mapHrDocumentRows([data as unknown as HrDocumentRow])[0];
  if (document.categoryKey === 'annual_review') {
    throw new Error('Les entretiens annuels se gèrent dans leur rubrique dédiée.');
  }

  const hasStoredFile = !document.drivePath && document.storageBucket === HR_DOCUMENT_STORAGE_BUCKET && Boolean(document.storagePath);
  if (hasStoredFile) {
    // Storage SELECT authorization depends on this row: remove the file before its metadata.
    // Removing an already absent object is safe, so a failed metadata deletion can be retried.
    const { error: storageError } = await client.storage.from(HR_DOCUMENT_STORAGE_BUCKET).remove([document.storagePath]);
    if (storageError) throw new Error(storageError.message || 'Impossible de supprimer le fichier.');
  }

  const { error: deleteError } = await client.from('hr_documents').delete().eq('id', documentId).select('id').single();
  if (deleteError) {
    if (deleteError.code === '23503' && deleteError.message.includes('people_photo_document_id')) {
      throw new Error('Retirez d’abord cette photo du profil du collaborateur, puis supprimez son document.');
    }
    throw new Error(hasStoredFile
      ? 'Le fichier a été supprimé, mais sa fiche reste présente. Réessayez la suppression pour la terminer.'
      : deleteError.message || 'Impossible de supprimer le document.');
  }
}

export async function updateHrDocumentMedicalDetails(
  client: SupabaseClient,
  documentId: number,
  input: UpdateHrDocumentMedicalInput,
): Promise<HrDocumentRecord> {
  const payload = {
    medical_restriction: optionalText(input.medicalRestriction),
    medical_bridge_watch: input.medicalUnfit ? null : input.medicalBridgeWatch,
    medical_unfit: input.medicalUnfit,
  };
  const { data, error } = await client.from('hr_documents').update(payload).eq('id', documentId).select(HR_DOCUMENT_SELECT).single();

  if (error) {
    throw error;
  }

  return mapHrDocumentRows([data as unknown as HrDocumentRow])[0];
}

async function hrBlobAddress(client: SupabaseClient, document: HrDocumentRecord) {
  // A retained desktop reference remains the current version until renewal
  // clears it. Its canonical storage address may still describe an older backup.
  if (document.drivePath && await hasDocumentBlobFile(client, 'hr-drive', String(document.id))) return { bucket: 'hr-drive', path: String(document.id) };
  if (document.storageBucket && document.storagePath && await hasDocumentBlobFile(client, document.storageBucket, document.storagePath)) {
    return { bucket: document.storageBucket, path: document.storagePath };
  }
  return null;
}
export async function createHrDocumentSignedUrl(client: SupabaseClient, document: HrDocumentRecord): Promise<string> {
  const cloud = await hrBlobAddress(client, document);
  if (cloud) {
    const { data, error } = await client.storage.from(cloud.bucket).createSignedUrl(cloud.path, 120);
    if (error || !data?.signedUrl) throw error || new Error('Le document RH est indisponible.');
    return data.signedUrl;
  }
  if (document.drivePath && !await hasDocumentBlobFile(client, document.storageBucket, document.storagePath)
    && !await hasDocumentDriveFile(client, document.storageBucket, document.storagePath)) {
    return URL.createObjectURL(await readHrDriveFile(client, document));
  }
  if (document.storageBucket && document.storagePath) {
    const { data, error } = await client.storage.from(document.storageBucket).createSignedUrl(document.storagePath, 60);

    if (error) {
      throw error;
    }

    return data.signedUrl;
  }

  if (document.fileUrl) {
    return document.fileUrl;
  }

  throw new Error(`Le document "${document.title}" n a pas de fichier associe.`);
}

export async function downloadHrDocumentBlob(client: SupabaseClient, document: HrDocumentRecord): Promise<Blob> {
  const cloud = await hrBlobAddress(client, document);
  if (cloud) {
    const { data, error } = await client.storage.from(cloud.bucket).download(cloud.path);
    if (error || !data) throw error || new Error('Le document RH est indisponible.');
    return data;
  }
  if (document.drivePath && !await hasDocumentBlobFile(client, document.storageBucket, document.storagePath)
    && !await hasDocumentDriveFile(client, document.storageBucket, document.storagePath)) {
    return readHrDriveFile(client, document);
  }
  if (document.storageBucket && document.storagePath) {
    const { data, error } = await client.storage.from(document.storageBucket).download(document.storagePath);

    if (error) {
      throw error;
    }

    return data;
  }

  const url = await createHrDocumentSignedUrl(client, document);
  let response: Response;
  try { response = await fetch(url, { credentials: 'include' }); }
  catch { throw new Error(`Le fichier « ${document.title} » est encore sur SharePoint et n’est pas accessible depuis SeaPilot. Sa copie dans SeaPilot reste à terminer.`); }

  if (!response.ok) {
    throw new Error(`Impossible de telecharger "${document.title}".`);
  }

  if (response.headers.get('content-type')?.includes('text/html')) throw new Error(`Le lien de « ${document.title} » renvoie une page de connexion, pas le fichier.`);
  return response.blob();
}

export async function updatePersonDetails(
  client: SupabaseClient,
  personId: number,
  input: UpdatePersonDetailsInput,
  options: UpdatePersonDetailsOptions = {},
): Promise<PersonRecord> {
  const payload = buildPersonDetailsPayload(input);

  if (options.selfService) {
    const { data, error } = await client.rpc('update_own_hr_profile', {
      p_person_id: personId,
      p_details: payload,
    });

    if (error) {
      throw error;
    }

    const row = Array.isArray(data) ? data[0] : data;
    return (await loadPeoplePortraits(client, mapPersonRows([row as unknown as PersonRow])))[0];
  }

  const { data, error } = await client.from('people').update(payload).eq('id', personId).select(PEOPLE_SELECT).single();

  if (error) {
    throw error;
  }

  return (await loadPeoplePortraits(client, mapPersonRows([data as unknown as PersonRow])))[0];
}

function buildPersonDetailsPayload(input: CreatePersonInput | UpdatePersonDetailsInput) {
  return {
    first_name: input.firstName.trim(),
    last_name: input.lastName.trim(),
    email: optionalText(input.email),
    function_label: optionalText(input.functionLabel),
    grade_label: optionalText(input.gradeLabel),
    role_label: optionalText(input.roleLabel),
    register_label: optionalText(input.registerLabel),
    sex: optionalText(input.sex),
    sailor_number: optionalText(input.sailorNumber),
    employee_number: optionalText(input.employeeNumber),
    phone: optionalText(input.phone),
    postal_address: optionalText(input.postalAddress),
    birth_date: optionalText(input.birthDate),
    birth_place: optionalText(input.birthPlace),
    identity_document_number: optionalText(input.identityDocumentNumber),
    identity_document_type: optionalText(input.identityDocumentType),
    contract_type: optionalText(input.contractType),
    hired_on: optionalText(input.hiredOn),
    departed_on: optionalText(input.departedOn),
    departure_reason: optionalText(input.departureReason),
    emergency_contact_name: optionalText(input.emergencyContactName),
    emergency_contact_relationship: optionalText(input.emergencyContactRelationship),
    emergency_contact_phone: optionalText(input.emergencyContactPhone),
    emergency_contact_address: optionalText(input.emergencyContactAddress),
    waist_size: optionalNumber(input.waistSize),
    chest_size: optionalNumber(input.chestSize),
    full_height_size: optionalNumber(input.fullHeightSize),
    inseam_size: optionalNumber(input.inseamSize),
    hip_size: optionalNumber(input.hipSize),
    weight_kg: optionalNumber(input.weightKg),
    shoe_size: optionalNumber(input.shoeSize),
    coverall_size: optionalText(input.coverallSize),
    pants_size: optionalText(input.pantsSize),
    jacket_size: optionalText(input.jacketSize),
    deck_certificate_label: optionalText(input.deckCertificateLabel),
    engine_certificate_label: optionalText(input.engineCertificateLabel),
    crane_training_on: optionalText(input.craneTrainingOn),
    crane_induction_on: optionalText(input.craneInductionOn),
  };
}
