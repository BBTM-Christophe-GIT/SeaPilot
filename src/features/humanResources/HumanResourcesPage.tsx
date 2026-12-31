import { PersonAvatar } from './PersonAvatar';
import { PersonPhotoField, type PersonPhotoChanged } from './PersonPhotoField';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  AlertTriangle,
  BarChart3,
  BriefcaseBusiness,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  ContactRound,
  Euro,
  ClipboardList,
  FileDown,
  FilePlus2,
  FileSignature,
  FileText,
  Download,
  HeartPulse,
  IdCard,
  MapPin,
  MoreHorizontal,
  Pencil,
  Ruler,
  SlidersHorizontal,
  Table2,
  Trash2,
  Upload,
  Search,
  TrendingUp,
  UserPlus,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FocusEvent, FormEvent, ReactNode } from 'react';
import { useLocation, useOutletContext } from 'react-router-dom';
import { AppContextMenu, AppContextMenuItem, type AppContextMenuPosition } from '../../components/AppContextMenu';
import { AppDialog } from '../../components/AppDialog';
import { ModuleRibbon, ModuleRibbonCommand, ModuleRibbonGroup } from '../../components/ModuleRibbon';
import { supabase } from '../../lib/supabaseClient';
import type { AppShellOutletContext } from '../shell/AppShell';
import type { RoleKey } from '../permissions/roles';
import { getParisDateKey, notifyHrDocumentsChanged } from './hrDocumentNotifications';
import { canManageEmploymentContracts, loadEmploymentContractDetails, saveEmploymentContractDetails } from './employmentContractQueries';
import { createEmploymentContractDraft, parseEmploymentContractSalary, type EmploymentContractDetails } from './employmentContractModel';
import { EmploymentContractsSection } from './EmploymentContractsSection';
import { EmploymentContractCreationDialog } from './EmploymentContractCreationDialog';
import { EmploymentContractDurationFields } from './EmploymentContractDurationFields';
import { EmploymentContractVesselSelect } from './EmploymentContractVesselSelect';
import { loadHrSalaryGrid, type HrSalaryGrid } from './salaryGridQueries';
import { salaryGridConventionLabel } from './salaryGridModel';
import { calculateEmploymentSalary, calculateEmploymentSeniority } from './employmentSeniority';
import { SalaryGridDialog } from './SalaryGridDialog';
import './hrDocumentActions.css';
import './hrDashboard.css';
import { EmploymentPeriodsPanel } from './EmploymentPeriodsPanel';
import { HrActionPlanningPanel } from './HrActionPlanningPanel';
import { HrAgePyramid } from './HrAgePyramid';
import { HrKpiExportButton, saveHrBlob } from './HrKpiExportButton';
import { HrKpiReportDialog } from './HrKpiReportDialog';
import {
  buildHrKpiReportSections,
  formatHrMetric as formatMetric,
  getHrCountBreakdowns,
  getHrFunctionDistribution,
  HR_KPI_REPORT_CHOICES,
} from './hrKpiReportData';
import {
  buildStaffEvolution,
  buildMonthlyStaffEvolution,
  buildWorkforceTurnover,
  buildHumanResourcesDashboard,
  buildHrRoster,
  buildHumanResourcesRosterGroups,
  buildGeneratedHrDocumentFileName,
  buildGeneratedHrDocumentFileNameFromType,
  buildPermanentWorkforceTurnover,
  buildWorkforceExitBreakdown,
  compareHrFunctionLabels,
  createHrDocument,
  deleteHrDocument,
  createPerson,
  deletePerson,
  createHrDocumentSignedUrl,
  downloadHrDocumentBlob,
  fetchHumanResourcesData,
  formatPersonName,
  getFileExtension,
  getHrDocumentAsOf,
  getHrDocumentDisplayName,
  getHrDocumentCategoryLabel,
  getHrEnimClassification,
  getHrFunctionVisibilityKey,
  getHrRosterReturnOn,
  getPersonEmploymentPeriods,
  HR_PRIMARY_FUNCTIONS,
  hrRosterFunction,
  HR_DOCUMENT_CATEGORY_LABELS,
  isHrDocumentRenewalDue,
  isPersonEmployedOn,
  isPersonFormerOn,
  normalizeHrFunctionLabel,
  renewHrDocument,
  updateHrDocumentMedicalDetails,
  updateHrDocumentDetails,
  updatePersonDetails,
  validateEmploymentPeriods,
  type HrDocumentRecord,
  type HrDocumentTypeOption,
  type HrVisibilityRule,
  type HrVisibilityScope,
  type PersonDashboardRecord,
  type HumanResourcesRosterGroup,
  type PersonRecord,
  type UpdateHrDocumentMedicalInput,
  type UpdateHrDocumentInput,
  type UpdatePersonDetailsInput,
  type WorkforceTurnoverMetric,
  type WorkforceExitBreakdown,
} from './peopleQueries';
import { personCreationError, personCreationIssues, type CreationIssue } from './personCreation';
import { buildTrainingPlanReport, openTrainingPlanReport } from './trainingPlanReport';
import { loadTrainingCosts } from './trainingCosts';
import { TrainingCostsDialog } from './TrainingCostsDialog';
import { buildQualificationsMatrix, QUALIFICATIONS_MATRIX_CATEGORIES } from './qualificationsMatrixModel';
import { openQualificationsMatrix } from './qualificationsMatrixExport';
import { CollaboratorSheetDialog } from './CollaboratorSheetDialog';
import { ProfileSignaturePanel } from '../workingTime/ProfileSignaturePanel';
import { updateAnnualReviewDueDate } from '../annualReviews/annualReviewQueries';

interface HumanResourcesPageProps {
  client?: SupabaseClient;
  currentPersonId?: number | null;
  roles?: RoleKey[];
  initialPersonId?: number | null;
  initialDocumentId?: number | null;
  initialActions?: boolean;
  initialSectionKey?: HrDetailsSectionKey;
  onProfileClose?: () => void;
}

type PersonFormState = UpdatePersonDetailsInput;

interface HrFilterState {
  collaboratorId: string;
  functionKey: string;
  categoryKey: string;
  status: string;
  dueState: string;
}

type HrRosterPopulation = 'current' | 'former' | 'all';
type StaffEvolutionYearFilter = 'all' | `${number}`;

interface StaffEvolutionChartPoint {
  key: string;
  label: string;
  count: number;
}

const EMPTY_FORM: PersonFormState = {
  firstName: '',
  lastName: '',
  email: '',
  functionLabel: '',
  gradeLabel: '',
  roleLabel: '',
  registerLabel: '',
  sex: '',
  sailorNumber: '',
  employeeNumber: '',
  phone: '',
  postalAddress: '',
  birthDate: '',
  birthPlace: '',
  identityDocumentNumber: '',
  identityDocumentType: '',
  contractType: '',
  hiredOn: '',
  departedOn: '',
  departureReason: '',
  emergencyContactName: '',
  emergencyContactRelationship: '',
  emergencyContactPhone: '',
  emergencyContactAddress: '',
  waistSize: '',
  chestSize: '',
  fullHeightSize: '',
  inseamSize: '',
  hipSize: '',
  weightKg: '',
  shoeSize: '',
  coverallSize: '',
  pantsSize: '',
  jacketSize: '',
  deckCertificateLabel: '',
  engineCertificateLabel: '',
  craneTrainingOn: '',
  craneInductionOn: '',
};

const EMPTY_FILTERS: HrFilterState = {
  collaboratorId: '',
  functionKey: '',
  categoryKey: '',
  status: '',
  dueState: '',
};

const HR_ROSTER_POPULATION_LABELS: Record<HrRosterPopulation, string> = {
  current: 'En poste',
  former: 'Anciens',
  all: 'Tous',
};

const HR_REPORT_POPULATION_LABELS: Record<HrRosterPopulation, string> = {
  current: 'Collaborateurs en poste',
  former: 'Anciens collaborateurs',
  all: 'Tous les collaborateurs',
};

const DEPARTURE_REASON_OPTIONS = [
  'Autres',
  'Décès',
  'Démission',
  'Fin de contrat',
  "Fin Période d'essai",
  'Licenciement économique',
  'Licenciement individuel',
  'Retraite',
  'Rupture conventionnelle',
];

const DOCUMENT_STATUS_LABELS: Record<HrDocumentRecord['status'], string> = {
  valid: 'A jour',
  renew_due: 'A renouveler',
  expired: 'Echu',
  missing: 'Manquant',
  pending_validation: 'Validation',
};

const DOCUMENT_STATUS_OPTIONS: Array<{ label: string; value: string }> = [
  { label: 'Tous', value: '' },
  { label: 'A jour', value: 'valid' },
  { label: 'A renouveler', value: 'renew_due' },
  { label: 'Echu', value: 'expired' },
  { label: 'Manquant', value: 'missing' },
  { label: 'Validation', value: 'pending_validation' },
];

const DOCUMENT_DUE_OPTIONS: Array<{ label: string; value: string }> = [
  { label: 'Toutes', value: '' },
  { label: 'À renouveler', value: 'renewal_due' },
  { label: 'Urgent', value: 'urgent' },
  { label: 'Documents échus', value: 'expired' },
  { label: 'Documents manquants', value: 'missing' },
];

const HR_CATEGORY_ORDER = [
  'annual_review',
  'deck',
  'engine',
  'safety_training',
  'medical_visit',
  'lifting',
  'safety_induction',
  'certificate',
  'administrative',
];

const HR_PROFILE_SECTIONS = [
  { key: 'identity', label: 'Identité et poste' },
  { key: 'actions', label: 'Actions et rendez-vous' },
  { key: 'contract', label: 'Données contractuelles' },
  { key: 'contact', label: 'Coordonnées' },
  { key: 'emergency', label: 'Contact urgence' },
  { key: 'administrative', label: 'Documents administratifs' },
  { key: 'health', label: 'Santé et habilitations' },
  { key: 'clothing', label: 'Tenues et mensurations' },
  { key: 'signature', label: 'Signature' },
  { key: 'annualReviews', label: 'Entretien Annuel' },
  { key: 'documents', label: 'Documents' },
] as const;

// Appointments can only be scheduled once a person exists.
const HR_DETAILS_SECTIONS = HR_PROFILE_SECTIONS.filter(section => section.key !== 'actions');
type HrDetailsSectionKey = (typeof HR_PROFILE_SECTIONS)[number]['key'];

function isVisibilityItemAllowed(
  rules: HrVisibilityRule[],
  scope: HrVisibilityScope,
  itemKey: string,
  roles: RoleKey[],
): boolean {
  if (roles.includes('admin')) {
    return true;
  }

  const rule = rules.find((candidate) => candidate.scope === scope && candidate.itemKey === itemKey);
  return !rule || roles.some((role) => rule.visibleToRoles.includes(role));
}

function canManagePersonnel(roles: RoleKey[]): boolean {
  return roles.some((role) => role === 'admin' || role === 'direction' || role === 'armement');
}

function revealHrRibbonCommand(event: FocusEvent<HTMLButtonElement>) {
  event.currentTarget.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
}

function sortPeople(people: PersonRecord[]): PersonRecord[] {
  return [...people].sort((left, right) =>
    left.lastName.localeCompare(right.lastName, 'fr') ||
    left.firstName.localeCompare(right.firstName, 'fr'),
  );
}

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function personMatchesSearch(person: PersonRecord, query: string): boolean {
  if (!query) {
    return true;
  }

  const haystack = normalizeSearch(
    [
      person.firstName,
      person.lastName,
      person.email,
      person.functionLabel,
      person.enimFunctionCode,
      person.enimCategory,
      person.gradeLabel,
      person.roleLabel,
      person.registerLabel,
      person.sailorNumber,
      person.employeeNumber,
      person.contractType,
      person.emergencyContactName,
      person.deckCertificateLabel,
      person.engineCertificateLabel,
    ].join(' '),
  );

  return haystack.includes(query);
}

function documentMatchesSearch(document: HrDocumentRecord, query: string): boolean {
  if (!query) {
    return true;
  }

  const haystack = normalizeSearch(
    [
      document.title,
      document.personName,
      document.personSharePointItemId,
      document.sourceLabel,
      document.notes,
      getHrDocumentCategoryLabel(document.categoryKey),
    ].join(' '),
  );

  return haystack.includes(query);
}

function documentMatchesDueState(document: HrDocumentRecord, dueState: string): boolean {
  if (!dueState) {
    return true;
  }

  if (dueState === 'renewal_due') {
    return isHrDocumentRenewalDue(document);
  }

  if (dueState === 'urgent') {
    return document.status === 'expired' || document.status === 'missing';
  }

  return document.status === dueState;
}

function documentMatchesFilters(document: HrDocumentRecord, filters: HrFilterState): boolean {
  return (
    (!filters.categoryKey || document.categoryKey === filters.categoryKey) &&
    (!filters.status || document.status === filters.status) &&
    documentMatchesDueState(document, filters.dueState)
  );
}

function hasDocumentFilter(filters: HrFilterState): boolean {
  return Boolean(filters.categoryKey || filters.status || filters.dueState);
}

function uniqueSorted(values: string[]): string[] {
  return Array.from(new Set(values.filter(Boolean))).sort((left, right) => left.localeCompare(right, 'fr'));
}

function compareHrCategories(leftKey: string, rightKey: string): number {
  const leftIndex = HR_CATEGORY_ORDER.indexOf(leftKey);
  const rightIndex = HR_CATEGORY_ORDER.indexOf(rightKey);

  if (leftIndex !== -1 || rightIndex !== -1) {
    return (leftIndex === -1 ? Number.MAX_SAFE_INTEGER : leftIndex) - (rightIndex === -1 ? Number.MAX_SAFE_INTEGER : rightIndex);
  }

  return getHrDocumentCategoryLabel(leftKey).localeCompare(getHrDocumentCategoryLabel(rightKey), 'fr');
}

function sortDocumentsForTree(documents: HrDocumentRecord[]): HrDocumentRecord[] {
  return [...documents].sort((left, right) => {
    if (left.status !== right.status) {
      const statusPriority: Record<HrDocumentRecord['status'], number> = {
        expired: 0,
        missing: 1,
        renew_due: 2,
        pending_validation: 3,
        valid: 4,
      };

      return statusPriority[left.status] - statusPriority[right.status];
    }

    return left.title.localeCompare(right.title, 'fr');
  });
}

function formatDateForDisplay(value: string): string {
  const dateParts = value.match(/^(\d{4})-(\d{2})-(\d{2})/);

  if (!dateParts) {
    return value;
  }

  return `${dateParts[3]}/${dateParts[2]}/${dateParts[1]}`;
}



function ProfileTabIcon({ tabKey }: { tabKey: HrDetailsSectionKey }) {
  switch (tabKey) {
    case 'actions':
      return <CalendarClock aria-hidden="true" size={18} />;
    case 'identity':
      return <UserRound aria-hidden="true" size={18} />;
    case 'contract':
      return <BriefcaseBusiness aria-hidden="true" size={18} />;
    case 'contact':
      return <MapPin aria-hidden="true" size={18} />;
    case 'emergency':
      return <ContactRound aria-hidden="true" size={18} />;
    case 'administrative':
      return <IdCard aria-hidden="true" size={18} />;
    case 'health':
      return <HeartPulse aria-hidden="true" size={18} />;
    case 'clothing':
      return <Ruler aria-hidden="true" size={18} />;
    case 'signature':
      return <FileSignature aria-hidden="true" size={18} />;
    case 'annualReviews':
      return <FileText aria-hidden="true" size={18} />;
    default:
      return <FileText aria-hidden="true" size={18} />;
  }
}

function getProfileSectionLabel(tabKey: HrDetailsSectionKey): string {
  const labels: Record<HrDetailsSectionKey, string> = {
    identity: 'Identité & poste',
    contract: 'Données contractuelles',
    contact: 'Coordonnées',
    emergency: 'Contact urgence',
    administrative: 'Administratif',
    health: 'Santé & habilitations',
    clothing: 'Tenues',
    signature: 'Signature',
    annualReviews: 'Entretien Annuel',
    documents: 'Documents',
    actions: 'Actions et rendez-vous',
  };

  return labels[tabKey];
}

interface MedicalFitnessNote {
  lines: string[];
  tone: 'danger' | 'neutral';
}

type MedicalCondition = 'bridgeWatch' | 'withoutBridgeWatch' | '';

interface MedicalDetailsForm {
  condition: MedicalCondition;
  restriction: string;
  unfit: boolean;
}

interface MedicalDocumentUpdate extends UpdateHrDocumentMedicalInput {
  documentId: number;
}

function buildMedicalDetailsForm(document: HrDocumentRecord): MedicalDetailsForm {
  let condition: MedicalCondition = '';

  if (!document.medicalUnfit) {
    condition = document.medicalBridgeWatch === true ? 'bridgeWatch' : document.medicalBridgeWatch === false ? 'withoutBridgeWatch' : '';
  }

  return {
    condition,
    restriction: document.medicalRestriction,
    unfit: document.medicalUnfit,
  };
}

function buildMedicalDetailsForms(documents: HrDocumentRecord[]): Record<number, MedicalDetailsForm> {
  return Object.fromEntries(
    documents
      .filter((document) => document.categoryKey === 'medical_visit')
      .map((document) => [document.id, buildMedicalDetailsForm(document)]),
  );
}

function medicalDetailsInput(form: MedicalDetailsForm): UpdateHrDocumentMedicalInput {
  return {
    medicalBridgeWatch: form.unfit ? null : form.condition ? form.condition === 'bridgeWatch' : null,
    medicalRestriction: form.restriction,
    medicalUnfit: form.unfit,
  };
}

function medicalDetailsHaveChanged(document: HrDocumentRecord, form: MedicalDetailsForm): boolean {
  const input = medicalDetailsInput(form);

  return (
    input.medicalBridgeWatch !== document.medicalBridgeWatch ||
    input.medicalRestriction.trim() !== document.medicalRestriction.trim() ||
    input.medicalUnfit !== document.medicalUnfit
  );
}

function buildMedicalFitnessNote(document: HrDocumentRecord): MedicalFitnessNote | null {
  if (document.categoryKey !== 'medical_visit') {
    return null;
  }

  const restriction = document.medicalRestriction.trim();
  const hasRestriction = restriction.length > 0;
  const allFunctionsWithBridgeWatch =
    'Remplit les conditions médicales requises pour toutes les fonctions à bord y compris la veille à la passerelle';
  const allFunctionsWithoutBridgeWatch =
    "Remplit les conditions médicales requises pour toutes les fonctions à bord n'impliquant pas la veille à la passerelle";
  const restrictionLine = `Est apte avec les restrictions suivantes : ${restriction}`;

  if (document.medicalUnfit) {
    return {
      lines: ['Inapte à la navigation'],
      tone: 'danger',
    };
  }

  if (document.medicalBridgeWatch === true && !hasRestriction) {
    return {
      lines: [allFunctionsWithBridgeWatch],
      tone: 'neutral',
    };
  }

  if (document.medicalBridgeWatch === true && hasRestriction) {
    return {
      lines: [restrictionLine],
      tone: 'danger',
    };
  }

  if (hasRestriction) {
    return {
      lines: [allFunctionsWithoutBridgeWatch, restrictionLine],
      tone: 'danger',
    };
  }

  return {
    lines: [allFunctionsWithoutBridgeWatch],
    tone: 'danger',
  };
}

function documentDownloadFileName(document: HrDocumentRecord): string {
  const sourcePath = (document.drivePath || document.storagePath || document.fileUrl).split(/[?#]/)[0];
  const extension = /\.[a-z0-9]+$/i.test(document.title)
    ? ''
    : getFileExtension(sourcePath) || (document.mimeType === 'application/pdf' ? '.pdf' : '');
  return `${document.title}${extension}`;
}

function getLocalDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function matchesRosterPopulation(
  person: PersonRecord,
  population: HrRosterPopulation,
  todayKey: string,
  scheduledReturns: ReadonlyMap<number, string>,
): boolean {
  if (population === 'all') {
    return true;
  }

  if (scheduledReturns.has(person.id)) return population === 'current';
  return population === 'former'
    ? isPersonFormerOn(person, todayKey)
    : isPersonEmployedOn(person, todayKey);
}

function getRosterFilterSummary(population: HrRosterPopulation, filters: HrFilterState): string {
  const labels = [HR_ROSTER_POPULATION_LABELS[population]];
  const dueLabel = DOCUMENT_DUE_OPTIONS.find((option) => option.value === filters.dueState)?.label;

  if (filters.dueState && dueLabel) labels.push(dueLabel);
  if (filters.functionKey) labels.push('Fonction filtrée');
  if (filters.collaboratorId) labels.push('Collaborateur filtré');
  if (filters.categoryKey) labels.push('Catégorie filtrée');
  if (filters.status) labels.push('Statut filtré');

  const visibleLabels = labels.slice(0, 2);
  if (labels.length > visibleLabels.length) {
    visibleLabels.push(`+${labels.length - visibleLabels.length}`);
  }

  return visibleLabels.join(' · ');
}

function uniqueFileName(fileName: string, usedNames: Map<string, number>): string {
  const count = usedNames.get(fileName) || 0;
  usedNames.set(fileName, count + 1);

  if (count === 0) {
    return fileName;
  }

  const extensionMatch = fileName.match(/(\.[^./\\]+)$/);
  const extension = extensionMatch?.[1] || '';
  const baseName = extension ? fileName.slice(0, -extension.length) : fileName;

  return `${baseName} (${count + 1})${extension}`;
}

function FieldValue({ label, value }: { label: string; value: string }) {
  return (
    <div className="hr-field-value">
      <dt>{label}</dt>
      <dd>{value || '-'}</dd>
    </div>
  );
}

function ReadonlyField({ label, value }: { label: string; value: string }) {
  return (
    <label className="hr-edit-field">
      {label}
      <input readOnly value={value} />
    </label>
  );
}

function DetailsGrid({ children, isEditing }: { children: ReactNode; isEditing: boolean }) {
  const Component = isEditing ? 'div' : 'dl';

  return <Component className="hr-field-grid">{children}</Component>;
}

function EditableField({
  emptyOptionLabel = 'Sélectionner',
  field,
  form,
  invalid,
  label,
  multiline = false,
  onUpdate,
  options,
  required = false,
  type = 'text',
}: {
  emptyOptionLabel?: string;
  field: keyof UpdatePersonDetailsInput;
  form: UpdatePersonDetailsInput;
  invalid?: boolean;
  label: string;
  multiline?: boolean;
  onUpdate: (key: keyof UpdatePersonDetailsInput, value: string) => void;
  options?: string[];
  required?: boolean;
  type?: string;
}) {
  const selectOptions = options && form[field] && !options.includes(form[field]) ? [form[field], ...options] : options;

  return (
    <label className="hr-edit-field">
      {required ? <span className="hr-required-label">{label}</span> : label}
      {multiline ? (
        <textarea onChange={(event) => onUpdate(field, event.target.value)} required={required} rows={3} value={form[field]} />
      ) : selectOptions ? (
        <select onChange={(event) => onUpdate(field, event.target.value)} required={required} value={form[field]}>
          <option value="">{emptyOptionLabel}</option>
          {selectOptions.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      ) : (
        <input name={field} aria-invalid={invalid || undefined} onChange={(event) => onUpdate(field, event.target.value)}
          required={required} type={type} value={form[field]} />
      )}
    </label>
  );
}

function buildPersonDetailsForm(person: PersonRecord): UpdatePersonDetailsInput {
  return {
    firstName: person.firstName,
    lastName: person.lastName,
    email: person.email,
    functionLabel: normalizeHrFunctionLabel(person.functionLabel),
    gradeLabel: person.gradeLabel,
    roleLabel: person.roleLabel,
    registerLabel: person.registerLabel,
    sex: person.sex,
    sailorNumber: person.sailorNumber,
    employeeNumber: person.employeeNumber,
    phone: person.phone,
    postalAddress: person.postalAddress,
    birthDate: person.birthDate,
    birthPlace: person.birthPlace,
    identityDocumentNumber: person.identityDocumentNumber,
    identityDocumentType: person.identityDocumentType,
    contractType: person.contractType,
    hiredOn: person.hiredOn,
    departedOn: person.departedOn,
    departureReason: person.departureReason,
    emergencyContactName: person.emergencyContactName,
    emergencyContactRelationship: person.emergencyContactRelationship,
    emergencyContactPhone: person.emergencyContactPhone,
    emergencyContactAddress: person.emergencyContactAddress,
    waistSize: person.waistSize,
    chestSize: person.chestSize,
    fullHeightSize: person.fullHeightSize,
    inseamSize: person.inseamSize,
    hipSize: person.hipSize,
    weightKg: person.weightKg,
    shoeSize: person.shoeSize,
    coverallSize: person.coverallSize,
    pantsSize: person.pantsSize,
    jacketSize: person.jacketSize,
    deckCertificateLabel: person.deckCertificateLabel,
    engineCertificateLabel: person.engineCertificateLabel,
    craneTrainingOn: person.craneTrainingOn,
    craneInductionOn: person.craneInductionOn,
  };
}

export function HumanResourcesRoute(props: HumanResourcesPageProps) {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const person = params.get('person');
  const documentId = Number(params.get('document')) || null;
  const personId = person === null ? undefined : /^\d+$/.test(person) && Number(person) > 0 ? Number(person) : null;
  const section = params.get('section') === 'actions' ? 'actions' : documentId ? 'documents' : params.get('section') === 'contract' ? 'contract'
    : params.get('section') === 'signature' ? 'signature' : undefined;
  // A fresh navigation, including a click on the active RH link, starts on oneself.
  return <HumanResourcesPage key={location.key} {...props} initialPersonId={personId} initialDocumentId={documentId} initialSectionKey={section} initialActions={params.get('actions') === '1'} />;
}

export function HumanResourcesPage({ client, currentPersonId, roles, initialPersonId, initialDocumentId, initialSectionKey, initialActions, onProfileClose }: HumanResourcesPageProps) {
  const outletContext = useOutletContext<AppShellOutletContext | undefined>();
  const effectiveClient = client || outletContext?.client || supabase;
  const effectiveRoles = roles || outletContext?.roles || [];
  const isManager = canManagePersonnel(effectiveRoles);
  const canEditAnnualReviewDueDate = effectiveRoles.some((role) => role === 'admin' || role === 'direction');
  const canDeletePerson = effectiveRoles.includes('admin');
  const isMarinView = effectiveRoles.includes('marin')
    && !effectiveRoles.some((role) => role === 'admin' || role === 'direction' || role === 'armement' || role === 'capitaine');
  const isCaptainView = effectiveRoles.includes('capitaine')
    && !effectiveRoles.some((role) => role === 'admin' || role === 'direction' || role === 'armement');
  const isRestrictedHrView = isMarinView || isCaptainView;
  const ownPersonId = currentPersonId === undefined ? outletContext?.currentPerson?.id : currentPersonId;
  const profileOnly = Boolean(onProfileClose);
  const requestedPersonId = isMarinView ? ownPersonId : profileOnly ? initialPersonId ?? null : undefined;
  const [people, setPeople] = useState<PersonRecord[]>([]);
  const [documents, setDocuments] = useState<HrDocumentRecord[]>([]);
  const [documentTypes, setDocumentTypes] = useState<HrDocumentTypeOption[]>([]);
  const [visibilityRules, setVisibilityRules] = useState<HrVisibilityRule[]>([]);
  const [rosterPopulation, setRosterPopulation] = useState<HrRosterPopulation>(initialPersonId ? 'all' : 'current');
  const [staffEvolutionYear, setStaffEvolutionYear] = useState<StaffEvolutionYearFilter>('all');
  const [isRosterFiltersOpen, setIsRosterFiltersOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filters, setFilters] = useState<HrFilterState>(EMPTY_FILTERS);
  const [form, setForm] = useState<PersonFormState>(EMPTY_FORM);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const profileWorkspace = useRef<HTMLDivElement>(null);
  const openingCreatedProfile = useRef(false);
  const [isContractCreationOpen, setIsContractCreationOpen] = useState(false);
  const [isSalaryGridOpen, setIsSalaryGridOpen] = useState(false);
  const [isTrainingCostsOpen, setIsTrainingCostsOpen] = useState(false);
  const [salaryGridRefresh, setSalaryGridRefresh] = useState(0);
  const [profileSectionRequest, setProfileSectionRequest] = useState<{ personId: number; section: HrDetailsSectionKey; revision: number } | null>(null);
  const [isBulkSheetOpen, setIsBulkSheetOpen] = useState(false);
  const [isKpiReportOpen, setIsKpiReportOpen] = useState(false);
  // undefined follows the connected person's default; null is an explicit close.
  const [selectedPersonId, setSelectedPersonId] = useState<number | null | undefined>(initialPersonId);
  const [documentCreationPersonId, setDocumentCreationPersonId] = useState<number | null>(null);
  const [selectedDocumentIds, setSelectedDocumentIds] = useState<Set<number>>(() => new Set());
  const openedInitialDocumentId = useRef<number | null>(null);
  const [renewalDocumentId, setRenewalDocumentId] = useState<number | null>(null);
  const [documentAction, setDocumentAction] = useState<{ document: HrDocumentRecord; mode: 'edit' | 'delete' } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [hasLoadedHrData, setHasLoadedHrData] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isCreatingDocument, setIsCreatingDocument] = useState(false);
  const documentCreationPending = useRef(false);
  const isBusy = isSaving || isCreatingDocument;
  const [isDownloading, setIsDownloading] = useState(false);
  const [isGeneratingTrainingPlan, setIsGeneratingTrainingPlan] = useState(false);
  const [isGeneratingQualificationsMatrix, setIsGeneratingQualificationsMatrix] = useState(false);
  const qualificationsMatrixBusy = useRef(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    setIsLoading(true);
    setHasLoadedHrData(false);
    setErrorMessage(null);

    fetchHumanResourcesData(effectiveClient, { personId: requestedPersonId, directory: isManager })
      .then((loadedData) => {
        if (isMounted) {
          const sortedPeople = sortPeople(loadedData.people);
          setPeople(sortedPeople);
          setDocuments(loadedData.documents);
          setDocumentTypes(loadedData.documentTypes);
          setVisibilityRules(loadedData.visibilityRules);
          setHasLoadedHrData(true);
        }
      })
      .catch(() => {
        if (isMounted) {
          setErrorMessage('Impossible de charger le personnel RH.');
        }
      })
      .finally(() => {
        if (isMounted) {
          setIsLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [effectiveClient, isManager, isMarinView, ownPersonId, requestedPersonId]);

  const normalizedSearchQuery = normalizeSearch(searchQuery.trim());
  const roleVisiblePeople = useMemo(
    () =>
      people.filter((person) => {
        const functionLabel = normalizeHrFunctionLabel(person.functionLabel);
        if (!functionLabel && !isManager) return false;
        return isVisibilityItemAllowed(visibilityRules, 'function', getHrFunctionVisibilityKey(hrRosterFunction(functionLabel)), effectiveRoles);
      }),
    [effectiveRoles, isManager, people, visibilityRules],
  );
  const analyticsToday = getLocalDateKey();
  const roleVisibleDocuments = useMemo(() => {
    const byId = new Map(roleVisiblePeople.map(person => [person.id, person]));
    return documents
      .filter(document => isVisibilityItemAllowed(visibilityRules, 'document_type', document.categoryKey, effectiveRoles))
      .map(document => getHrDocumentAsOf(document, analyticsToday,
        document.personId === null ? undefined : byId.get(document.personId)));
  }, [analyticsToday, documents, effectiveRoles, roleVisiblePeople, visibilityRules]);
  const documentsByPersonId = useMemo(
    () =>
      roleVisibleDocuments.reduce<Map<number, HrDocumentRecord[]>>((result, document) => {
        if (document.personId === null) {
          return result;
        }

        result.set(document.personId, (result.get(document.personId) || []).concat(document));
        return result;
      }, new Map<number, HrDocumentRecord[]>()),
    [roleVisibleDocuments],
  );
  const canSeeReturnDates = canManageEmploymentContracts(effectiveRoles)
    && isVisibilityItemAllowed(visibilityRules, 'section', 'contract', effectiveRoles);
  const scheduledReturns = useMemo(() => {
    const returns = new Map<number, string>();
    for (const person of roleVisiblePeople) {
      const returnOn = getHrRosterReturnOn(person, analyticsToday);
      if (returnOn) returns.set(person.id, canSeeReturnDates ? `Retour prévu le ${formatDateForDisplay(returnOn)}` : 'Retour prévu');
    }
    return returns;
  }, [analyticsToday, canSeeReturnDates, roleVisiblePeople]);
  const populationVisiblePeople = useMemo(
    () => roleVisiblePeople.filter((person) => matchesRosterPopulation(person, rosterPopulation, analyticsToday, scheduledReturns)),
    [analyticsToday, roleVisiblePeople, rosterPopulation, scheduledReturns],
  );
  const visiblePeople = useMemo(
    () =>
      populationVisiblePeople
        .filter((person) => !filters.collaboratorId || String(person.id) === filters.collaboratorId)
        .filter(
          (person) =>
            !filters.functionKey || getHrFunctionVisibilityKey(hrRosterFunction(person.functionLabel)) === filters.functionKey,
        )
        .filter((person) => {
          const personDocuments = documentsByPersonId.get(person.id) || [];
          const personTextMatches = personMatchesSearch(person, normalizedSearchQuery);
          const documentTextMatches = personDocuments.some((document) => documentMatchesSearch(document, normalizedSearchQuery));
          const documentFilterMatches = personDocuments.some(
            (document) => documentMatchesFilters(document, filters) && documentMatchesSearch(document, normalizedSearchQuery),
          );

          if (hasDocumentFilter(filters)) {
            return documentFilterMatches;
          }

          return personTextMatches || documentTextMatches;
        }),
    [documentsByPersonId, filters, normalizedSearchQuery, populationVisiblePeople],
  );
  const collaboratorOptions = useMemo(
    () =>
      sortPeople(populationVisiblePeople).map((person) => ({
        label: `${formatPersonName(person)} - ${hrRosterFunction(person.functionLabel)}`,
        value: String(person.id),
      })),
    [populationVisiblePeople],
  );
  const categoryOptions = useMemo(
    () =>
      uniqueSorted(roleVisibleDocuments.map((document) => document.categoryKey)).sort((left, right) => compareHrCategories(left, right)),
    [roleVisibleDocuments],
  );
  const functionOptions = useMemo(
    () =>
      uniqueSorted(roleVisiblePeople.map((person) => hrRosterFunction(person.functionLabel))).sort(
        compareHrFunctionLabels,
      ),
    [roleVisiblePeople],
  );
  const visiblePersonIds = useMemo(() => new Set(visiblePeople.map((person) => person.id)), [visiblePeople]);
  const visiblePeopleSearchMatches = useMemo(
    () =>
      visiblePeople.reduce<Map<number, boolean>>((result, person) => {
        result.set(person.id, personMatchesSearch(person, normalizedSearchQuery));
        return result;
      }, new Map<number, boolean>()),
    [normalizedSearchQuery, visiblePeople],
  );
  const visibleDocuments = useMemo(
    () =>
      roleVisibleDocuments.filter((document) => {
        const belongsToVisiblePerson = document.personId !== null && visiblePersonIds.has(document.personId);
        const isVisibleUnassigned = isManager && document.personId === null && rosterPopulation !== 'former'
          && !filters.collaboratorId && !filters.functionKey;

        if (!belongsToVisiblePerson && !isVisibleUnassigned) {
          return false;
        }

        if (!documentMatchesFilters(document, filters)) {
          return false;
        }

        if (!normalizedSearchQuery) {
          return true;
        }

        if (document.personId !== null && visiblePeopleSearchMatches.get(document.personId)) {
          return true;
        }

        return documentMatchesSearch(document, normalizedSearchQuery);
      }),
    [filters, isManager, normalizedSearchQuery, roleVisibleDocuments, rosterPopulation, visiblePeopleSearchMatches, visiblePersonIds],
  );
  const dashboard = useMemo(
    () => buildHumanResourcesDashboard(visiblePeople, visibleDocuments, analyticsToday, roleVisibleDocuments),
    [analyticsToday, roleVisibleDocuments, visibleDocuments, visiblePeople],
  );
  const countBreakdowns = getHrCountBreakdowns(dashboard.metrics);
  const functionDistribution = getHrFunctionDistribution(dashboard.activePeople);
  const agePyramidPeople = isRestrictedHrView ? [] : dashboard.activePeople;
  const rosterGroups = useMemo(() => {
    if (!scheduledReturns.size || rosterPopulation === 'former') return buildHumanResourcesRosterGroups(dashboard.groups);
    const { groups } = buildHrRoster(visiblePeople, visibleDocuments, scheduledReturns);
    return buildHumanResourcesRosterGroups(groups);
  }, [dashboard.groups, rosterPopulation, scheduledReturns, visibleDocuments, visiblePeople]);
  const rosterFilterCount = 1 + Object.values(filters).filter(Boolean).length;
  const rosterFilterSummary = getRosterFilterSummary(rosterPopulation, filters);
  const analyticsCurrentYear = Number(analyticsToday.slice(0, 4));
  const staffEvolutionYears = useMemo(
    () => Array.from({ length: Math.max(1, analyticsCurrentYear - 2020 + 1) }, (_, index) => 2020 + index),
    [analyticsCurrentYear],
  );
  const selectedStaffEvolutionYear =
    staffEvolutionYear !== 'all' && staffEvolutionYears.includes(Number(staffEvolutionYear))
      ? Number(staffEvolutionYear)
      : null;
  const staffEvolution = useMemo<StaffEvolutionChartPoint[]>(
    () =>
      selectedStaffEvolutionYear === null
        ? buildStaffEvolution(roleVisiblePeople, staffEvolutionYears, analyticsToday).map((point) => ({
            key: String(point.year),
            label: String(point.year),
            count: point.count,
          }))
        : buildMonthlyStaffEvolution(roleVisiblePeople, selectedStaffEvolutionYear, analyticsToday).map((point) => ({
            key: `${point.year}-${String(point.month).padStart(2, '0')}`,
            label: point.label,
            count: point.count,
          })),
    [analyticsToday, roleVisiblePeople, selectedStaffEvolutionYear, staffEvolutionYears],
  );
  const staffEvolutionPeriod = selectedStaffEvolutionYear === null
    ? `${staffEvolutionYears[0]} – ${staffEvolutionYears[staffEvolutionYears.length - 1]}`
    : `Janvier – ${staffEvolution.at(-1)?.label || 'Décembre'} ${selectedStaffEvolutionYear}`;
  const trailingWorkforceMetrics = useMemo(
    () => ({
      exitBreakdown: buildWorkforceExitBreakdown(roleVisiblePeople, analyticsToday),
      exitRate: buildWorkforceTurnover(roleVisiblePeople, analyticsToday),
      permanentTurnover: buildPermanentWorkforceTurnover(roleVisiblePeople, analyticsToday),
    }),
    [analyticsToday, roleVisiblePeople],
  );
  const workforcePeriodMetrics = useMemo(() => {
    if (selectedStaffEvolutionYear === null) {
      return trailingWorkforceMetrics;
    }

    const endsOn =
      selectedStaffEvolutionYear === analyticsCurrentYear
        ? analyticsToday
        : `${selectedStaffEvolutionYear}-12-31`;
    const startsOn = `${selectedStaffEvolutionYear - 1}-12-31`;

    return {
      exitBreakdown: buildWorkforceExitBreakdown(roleVisiblePeople, endsOn, startsOn),
      exitRate: buildWorkforceTurnover(roleVisiblePeople, endsOn, startsOn),
      permanentTurnover: buildPermanentWorkforceTurnover(roleVisiblePeople, endsOn, startsOn),
    };
  }, [
    analyticsCurrentYear,
    analyticsToday,
    roleVisiblePeople,
    selectedStaffEvolutionYear,
    trailingWorkforceMetrics,
  ]);
  const selectedPerson = useMemo(
    () => selectedPersonId === undefined
      ? visiblePeople.find((person) => person.id === ownPersonId)
        || visiblePeople.find((person) => person.id === rosterGroups[0]?.people[0]?.id) || null
      : visiblePeople.find((person) => person.id === selectedPersonId) || null,
    [rosterGroups, ownPersonId, selectedPersonId, visiblePeople],
  );
  const selectedPersonDocuments = useMemo(
    () => (selectedPerson ? roleVisibleDocuments.filter((document) => document.personId === selectedPerson.id) : []),
    [roleVisibleDocuments, selectedPerson],
  );
  const selectedDocuments = useMemo(
    () => documents.filter((document) => selectedDocumentIds.has(document.id)),
    [documents, selectedDocumentIds],
  );
  const renewalDocument = useMemo(
    () => documents.find((document) => document.id === renewalDocumentId) || null,
    [documents, renewalDocumentId],
  );
  const renewalPerson = useMemo(
    () => (renewalDocument?.personId ? people.find((person) => person.id === renewalDocument.personId) || null : null),
    [people, renewalDocument],
  );
  const documentCreationPerson = useMemo(
    () => people.find((person) => person.id === documentCreationPersonId) || null,
    [documentCreationPersonId, people],
  );
  const visibleSectionKeys = useMemo(
    () =>
      new Set(
        HR_PROFILE_SECTIONS.filter((section) =>
          (section.key !== 'contract' || canManageEmploymentContracts(effectiveRoles)) &&
          isVisibilityItemAllowed(visibilityRules, 'section', section.key === 'actions' ? 'documents' : section.key, effectiveRoles),
        ).map((section) => section.key),
      ),
    [effectiveRoles, visibilityRules],
  );
  useEffect(() => {
    if (!isLoading && selectedPersonId != null && !visiblePeople.some((person) => person.id === selectedPersonId)) {
      setSelectedPersonId(selectedPersonId === initialPersonId ? null : visiblePeople[0]?.id ?? null);
    }
  }, [initialPersonId, isLoading, selectedPersonId, visiblePeople]);

  useEffect(() => {
    if (!initialDocumentId || isLoading || openedInitialDocumentId.current === initialDocumentId) return;
    const document = roleVisibleDocuments.find((record) => record.id === initialDocumentId);
    if (!document) return;
    if (document.personId === null && isManager) {
      setDocumentAction({ document, mode: 'edit' });
    } else if (selectedPersonDocuments.some((record) => record.id === initialDocumentId)) {
      setSelectedDocumentIds(new Set([initialDocumentId]));
    } else return;
    openedInitialDocumentId.current = initialDocumentId;
  }, [initialDocumentId, isLoading, isManager, roleVisibleDocuments, selectedPersonDocuments]);

  useEffect(() => {
    if (isLoading || !selectedPerson || selectedPerson.id !== initialPersonId) return;
    if (initialDocumentId && !initialActions && initialSectionKey !== 'actions') {
      document.getElementById(`hr-document-${initialDocumentId}`)?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    }
  }, [initialActions, initialSectionKey, initialDocumentId, initialPersonId, isLoading, selectedPerson]);

  function updateFormValue(key: keyof PersonFormState, value: string) {
    setForm((currentForm) => ({
      ...currentForm,
      [key]: value,
    }));
  }

  function updateFilterValue(key: keyof HrFilterState, value: string) {
    setFilters((currentFilters) => ({
      ...currentFilters,
      [key]: value,
    }));
  }

  function showPersonFromCreation(person: PersonRecord) {
    openingCreatedProfile.current = true;
    setSearchQuery('');
    setFilters(EMPTY_FILTERS);
    setRosterPopulation(isPersonEmployedOn(person, analyticsToday) ? 'current' : 'all');
    setSelectedPersonId(person.id);
    setForm(EMPTY_FORM);
    setIsCreateOpen(false);
  }

  useEffect(() => {
    if (isCreateOpen || !openingCreatedProfile.current) return;
    openingCreatedProfile.current = false;
    // On mobile the profile follows the entire dashboard and roster.
    const profile = profileWorkspace.current;
    profile?.focus({ preventScroll: true });
    profile?.scrollIntoView?.({ block: 'start' });
  }, [isCreateOpen]);

  async function handleCreatePerson() {
    setStatusMessage(null);
    setErrorMessage(null);
    setIsSaving(true);

    try {
      const createdPerson = await createPerson(effectiveClient, form);
      setPeople((currentPeople) => sortPeople([...currentPeople, createdPerson]));
      showPersonFromCreation(createdPerson);
      setStatusMessage('Collaborateur ajouté.');
    } finally {
      setIsSaving(false);
    }
  }

  function toggleDocumentSelection(documentId: number) {
    setSelectedDocumentIds((currentIds) => {
      const nextIds = new Set(currentIds);

      if (nextIds.has(documentId)) {
        nextIds.delete(documentId);
      } else {
        nextIds.add(documentId);
      }

      return nextIds;
    });
  }

  async function handleOpenDocument(document: HrDocumentRecord) {
    setErrorMessage(null);
    const popup = window.open('', '_blank');
    if (!popup) { setErrorMessage('Autorisez les fenêtres contextuelles pour ouvrir le document.'); return; }
    popup.opener = null;
    try {
      const url = await createHrDocumentSignedUrl(effectiveClient, document);
      popup.location.replace(url);
      if (url.startsWith('blob:')) window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      popup.close();
      setErrorMessage(error instanceof Error ? error.message : "Impossible d'ouvrir ce document.");
    }
  }

  async function handleDownloadSelectedDocuments() {
    if (selectedDocuments.length === 0) {
      return;
    }

    setErrorMessage(null);
    setIsDownloading(true);

    try {
      if (selectedDocuments.length === 1) {
        const documentToDownload = selectedDocuments[0];
        const blob = await downloadHrDocumentBlob(effectiveClient, documentToDownload);
        saveHrBlob(blob, documentDownloadFileName(documentToDownload));
      } else {
        const { default: JSZip } = await import('jszip');
        const zip = new JSZip();
        const usedNames = new Map<string, number>();

        for (const documentToDownload of selectedDocuments) {
          const blob = await downloadHrDocumentBlob(effectiveClient, documentToDownload);
          zip.file(uniqueFileName(documentDownloadFileName(documentToDownload), usedNames), await blob.arrayBuffer());
        }

        const zipBlob = await zip.generateAsync({ type: 'blob' });
        saveHrBlob(zipBlob, `Documents RH - ${new Date().toISOString().slice(0, 10)}.zip`);
      }

      setSelectedDocumentIds(new Set());
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Impossible de télécharger les fichiers sélectionnés.');
    } finally {
      setIsDownloading(false);
    }
  }

  function openContractProfile(personId: number, section: 'contract' | 'documents') {
    // The contract selector also includes people hidden by the current roster filters.
    if (!visiblePersonIds.has(personId)) {
      if (!populationVisiblePeople.some(person => person.id === personId)) setRosterPopulation('all');
      setSearchQuery('');
      setFilters(EMPTY_FILTERS);
    }
    setSelectedPersonId(personId);
    setProfileSectionRequest(current => ({ personId, section, revision: (current?.revision || 0) + 1 }));
    setIsContractCreationOpen(false);
  }

  function updateRosterPopulation(value: HrRosterPopulation) {
    const nextPopulationPeople = roleVisiblePeople.filter((person) => matchesRosterPopulation(person, value, analyticsToday, scheduledReturns));
    setRosterPopulation(value);
    setFilters((currentFilters) => ({ ...currentFilters, collaboratorId: '' }));
    setSelectedPersonId((currentPersonId) =>
      currentPersonId === undefined || (currentPersonId !== null && nextPopulationPeople.some((person) => person.id === currentPersonId))
        ? currentPersonId
        : nextPopulationPeople[0]?.id ?? null,
    );
  }

  function toggleFormerPeople() {
    updateRosterPopulation(rosterPopulation === 'current' ? 'former' : 'current');
  }

  async function handleCreateDocument(input: {
    documentType: HrDocumentTypeOption;
    dueDate: string;
    file: File;
    medicalBridgeWatch: boolean | null;
    medicalRestriction: string;
    medicalUnfit: boolean;
    person: PersonRecord;
  }) {
    if (!isManager && !(isCaptainView && people.some((person) => person.id === input.person.id))) {
      throw new Error("L'ajout de documents est réservé aux profils autorisés pour ce collaborateur.");
    }
    if (documentCreationPending.current) return;
    documentCreationPending.current = true;
    setStatusMessage(null);
    setErrorMessage(null);
    setIsCreatingDocument(true);

    try {
      const createdDocument = await createHrDocument(effectiveClient, input);
      setDocuments((currentDocuments) => [...currentDocuments, createdDocument]);
      notifyHrDocumentsChanged();
      setDocumentCreationPersonId(null);
      setStatusMessage('Document ajoute.');
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Impossible d'ajouter le document.");
      throw new Error('hr-document-creation-failed');
    } finally {
      documentCreationPending.current = false;
      setIsCreatingDocument(false);
    }
  }

  async function handleRenewDocument(input: {
    document: HrDocumentRecord;
    dueDate: string;
    file: File;
    medicalBridgeWatch: boolean | null;
    medicalRestriction: string;
    medicalUnfit: boolean;
    person: PersonRecord;
  }) {
    setStatusMessage(null);
    setErrorMessage(null);
    setIsSaving(true);

    try {
      const updatedDocument = await renewHrDocument(effectiveClient, input);
      setDocuments((currentDocuments) =>
        currentDocuments.map((currentDocument) => (currentDocument.id === updatedDocument.id ? updatedDocument : currentDocument)),
      );
      notifyHrDocumentsChanged();
      setRenewalDocumentId(null);
      setSelectedDocumentIds((currentIds) => {
        const nextIds = new Set(currentIds);
        nextIds.delete(updatedDocument.id);
        return nextIds;
      });
      setStatusMessage('Document renouvele.');
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Impossible de renouveler le document.');
      throw new Error('hr-document-renewal-failed');
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDocumentAction(input?: UpdateHrDocumentInput) {
    if (!isManager || !documentAction) return;
    setStatusMessage(null);
    setErrorMessage(null);
    setIsSaving(true);
    try {
      const document = documentAction.document;
      if (documentAction.mode === 'edit' && input) {
        const updated = await updateHrDocumentDetails(effectiveClient, document, input);
        setDocuments((current) => current.map((item) => item.id === updated.id ? updated : item));
        setStatusMessage('Informations du document mises à jour.');
      } else if (documentAction.mode === 'delete') {
        await deleteHrDocument(effectiveClient, document.id);
        setDocuments((current) => current.filter((item) => item.id !== document.id));
        setSelectedDocumentIds((current) => {
          const next = new Set(current);
          next.delete(document.id);
          return next;
        });
        setStatusMessage('Document supprimé.');
      }
      notifyHrDocumentsChanged();
      setDocumentAction(null);
    } finally {
      setIsSaving(false);
    }
  }

  async function handleAnnualReviewDueDate(document: HrDocumentRecord, dueOn: string) {
    setStatusMessage(null); setErrorMessage(null); setIsSaving(true);
    try {
      await updateAnnualReviewDueDate(effectiveClient, document.id, dueOn);
      const today = new Date().toISOString().slice(0, 10);
      const renewalThreshold = new Date(); renewalThreshold.setDate(renewalThreshold.getDate() + 90);
      const status: HrDocumentRecord['status'] = dueOn < today ? 'expired' : dueOn <= renewalThreshold.toISOString().slice(0, 10) ? 'renew_due' : 'valid';
      setDocuments((current) => current.map((item) => item.id === document.id ? { ...item, expiresOn: dueOn, status } : item));
      notifyHrDocumentsChanged();
      setStatusMessage("Date d'échéance de l'entretien mise à jour.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Impossible de modifier l'échéance.");
      throw error;
    } finally { setIsSaving(false); }
  }

  async function handleSavePersonDetails(
    personId: number,
    input: UpdatePersonDetailsInput,
    medicalUpdates: MedicalDocumentUpdate[],
  ) {
    setStatusMessage(null);
    setErrorMessage(null);
    setIsSaving(true);

    try {
      const isSelfServiceEdit = !isManager
        && isRestrictedHrView
        && ownPersonId !== undefined
        && ownPersonId !== null
        && personId === ownPersonId;
      if (!isManager && !isSelfServiceEdit) {
        throw new Error('person-details-update-forbidden');
      }
      const [updatedPerson, updatedMedicalDocuments] = await Promise.all([
        updatePersonDetails(effectiveClient, personId, input, { selfService: isSelfServiceEdit }),
        isManager ? Promise.all(
          medicalUpdates.map(({ documentId, ...medicalInput }) =>
            updateHrDocumentMedicalDetails(effectiveClient, documentId, medicalInput),
          ),
        ) : Promise.resolve([]),
      ]);
      setPeople((currentPeople) =>
        sortPeople(currentPeople.map((currentPerson) => (currentPerson.id === personId ? updatedPerson : currentPerson))),
      );
      if (updatedMedicalDocuments.length > 0) {
        const documentsById = new Map(updatedMedicalDocuments.map((document) => [document.id, document]));
        setDocuments((currentDocuments) =>
          currentDocuments.map((document) => documentsById.get(document.id) || document),
        );
      }
      setStatusMessage('Fiche collaborateur mise a jour.');
    } catch {
      setErrorMessage('Impossible de mettre a jour la fiche collaborateur.');
      throw new Error('person-details-update-failed');
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDeletePerson(person: PersonRecord) {
    if (!canDeletePerson) {
      setErrorMessage('Seul un profil Administrateur peut supprimer une personne.');
      return;
    }
    if (!window.confirm(`Supprimer définitivement ${formatPersonName(person)} ? Cette action est irréversible.`)) return;

    setStatusMessage(null);
    setErrorMessage(null);
    setIsSaving(true);
    try {
      await deletePerson(effectiveClient, person.id);
      const removedDocumentIds = new Set(
        documents.filter((document) => document.personId === person.id).map((document) => document.id),
      );
      setPeople((currentPeople) => currentPeople.filter((currentPerson) => currentPerson.id !== person.id));
      setDocuments((currentDocuments) => currentDocuments.filter((document) => document.personId !== person.id));
      notifyHrDocumentsChanged();
      setSelectedDocumentIds((currentIds) => new Set(
        [...currentIds].filter((documentId) => !removedDocumentIds.has(documentId)),
      ));
      setSelectedPersonId(null);
      setStatusMessage(`${formatPersonName(person)} a été supprimé(e).`);
    } catch (reason) {
      const code = typeof reason === 'object' && reason !== null && 'code' in reason ? String(reason.code) : '';
      setErrorMessage(code === '23503'
        ? 'Cette personne ne peut pas être supprimée car des données opérationnelles lui sont encore rattachées.'
        : 'Impossible de supprimer cette personne.');
    } finally {
      setIsSaving(false);
    }
  }

  async function handleQualificationsMatrix() {
    if (!isManager || isBusy || qualificationsMatrixBusy.current) return;
    qualificationsMatrixBusy.current = true;
    setIsGeneratingQualificationsMatrix(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const matrix = buildQualificationsMatrix({
        people: roleVisiblePeople,
        documents: roleVisibleDocuments,
        documentTypes,
        population: 'current',
        includeTrainees: false,
        visibleCategoryKeys: new Set(QUALIFICATIONS_MATRIX_CATEGORIES.filter(({ key }) =>
          isVisibilityItemAllowed(visibilityRules, 'document_type', key, effectiveRoles)).map(({ key }) => key)),
      });
      if (!matrix.peopleCount) {
        setErrorMessage('Aucun marin en poste, hors stagiaires, n’est accessible pour générer la matrice des qualifications.');
        return;
      }
      if (!matrix.categories.length) {
        setErrorMessage('Aucune des catégories de qualifications n’est accessible avec vos droits.');
        return;
      }
      if (await openQualificationsMatrix(matrix)) {
        setStatusMessage(`Matrice des Qualifications ouverte au format PDF : ${matrix.peopleCount} marin${matrix.peopleCount > 1 ? 's' : ''} en poste, hors stagiaires.`);
      } else {
        setErrorMessage('Le navigateur a bloqué l’ouverture du PDF. Autorisez les fenêtres contextuelles puis réessayez.');
      }
    } catch (cause) {
      setErrorMessage(cause instanceof Error ? cause.message : 'Impossible de générer la matrice des qualifications.');
    } finally {
      qualificationsMatrixBusy.current = false;
      setIsGeneratingQualificationsMatrix(false);
    }
  }

  async function handleTrainingPlanReport() {
    if (!isManager || !hasLoadedHrData || isGeneratingTrainingPlan) return;
    setErrorMessage(null);
    setIsGeneratingTrainingPlan(true);
    let pricesLoaded = false;
    try {
      const report = await openTrainingPlanReport(async () => {
        const { costs } = await loadTrainingCosts(effectiveClient);
        pricesLoaded = true;
        return buildTrainingPlanReport({
          costs, documents: roleVisibleDocuments, indicatorYear: selectedStaffEvolutionYear, people: roleVisiblePeople,
        });
      });
      if (report) {
        setStatusMessage(`Plan de Formation ${report.targetYear} ouvert au format PDF.`);
      } else {
        setStatusMessage(null);
        setErrorMessage("Le navigateur a bloqué l'ouverture du PDF. Autorisez les fenêtres contextuelles puis réessayez.");
      }
    } catch {
      setStatusMessage(null);
      setErrorMessage(pricesLoaded ? 'Impossible de générer le rapport PDF. Réessayez dans quelques instants.'
        : 'Impossible de charger les coûts des formations. Le plan n’a pas été généré. Réessayez.');
    } finally {
      setIsGeneratingTrainingPlan(false);
    }
  }

  async function handleKpiReport(selectedIds: string[]) {
    if (!isManager || !hasLoadedHrData) throw new Error('Rapport KPI indisponible.');

    const sections = buildHrKpiReportSections({
      selectedIds,
      metrics: dashboard.metrics,
      breakdowns: countBreakdowns,
      asOf: analyticsToday,
      agePeople: agePyramidPeople,
      distribution: functionDistribution,
      evolution: staffEvolution,
      evolutionPeriod: staffEvolutionPeriod,
      selectedYear: selectedStaffEvolutionYear,
      trailingTurnover: trailingWorkforceMetrics.permanentTurnover,
      periodTurnover: workforcePeriodMetrics.permanentTurnover,
    });
    const scope: string[] = [];
    if (selectedIds.some((id) => id !== 'turnover' && id !== 'evolution')) {
      const functionLabel = functionOptions.find((label) => getHrFunctionVisibilityKey(label) === filters.functionKey);
      const statusLabel = DOCUMENT_STATUS_OPTIONS.find((option) => option.value === filters.status)?.label;
      const dueLabel = DOCUMENT_DUE_OPTIONS.find((option) => option.value === filters.dueState)?.label;
      scope.push(HR_REPORT_POPULATION_LABELS[rosterPopulation]);
      if (functionLabel) scope.push(functionLabel);
      if (filters.categoryKey) scope.push(getHrDocumentCategoryLabel(filters.categoryKey));
      if (filters.status && statusLabel) scope.push(statusLabel);
      if (filters.dueState && dueLabel) scope.push(dueLabel);
      if (filters.collaboratorId) scope.push('Filtre collaborateur actif');
      if (normalizedSearchQuery) scope.push('Recherche RH active');
    }

    const { buildHrKpiReportPdf } = await import('./hrKpiReportPdf');
    const pdf = await buildHrKpiReportPdf({ asOf: analyticsToday, scope, sections });
    saveHrBlob(pdf, `Rapport-KPI-RH-BBTM-${analyticsToday}.pdf`);
    setStatusMessage('Rapport KPI téléchargé au format PDF.');
  }

  const selectionBar = selectedDocuments.length > 0 ? (
    <section aria-label="Selection documentaire RH" className="hr-selection-bar">
      <span>{selectedDocuments.length} document(s) selectionne(s)</span>
      <div className="hr-selection-actions">
        <button disabled={isDownloading} onClick={() => setSelectedDocumentIds(new Set())} type="button">
          Annuler la selection
        </button>
        <button disabled={isDownloading} onClick={handleDownloadSelectedDocuments} type="button">
          <Download aria-hidden="true" size={16} />
          {isDownloading ? 'Telechargement...' : 'Telecharger'}
        </button>
      </div>
    </section>
  ) : null;

  const content = isLoading ? <div className="admin-state">Chargement du personnel RH...</div>
    : profileOnly && !selectedPerson ? <p role="alert">{errorMessage || statusMessage || 'Fiche RH inaccessible.'}</p> : (
    <section className="hr-page">
      {!profileOnly && <>
      <header className="hr-command-header sp-module-header">
        <div>
          <h1>Ressources humaines</h1>
          <p>{isMarinView ? 'Mon dossier RH' : isCaptainView ? 'Ma bordée' : 'Pilotage RH analytique'} · {visibleDocuments.length} documents suivis</p>
        </div>
      </header>

      {isManager ? <ModuleRibbon ariaLabel="Commandes du module Ressources humaines" singleRow>
        {canManageEmploymentContracts(effectiveRoles) ? <ModuleRibbonGroup label="Contrats">
          <ModuleRibbonCommand icon={<FileSignature aria-hidden="true" size={22} />} label="Générer le contrat" disabled={!roleVisiblePeople.length || isBusy}
            onFocus={revealHrRibbonCommand}
            onClick={() => setIsContractCreationOpen(true)} />
          <ModuleRibbonCommand icon={<Table2 aria-hidden="true" size={22} />} label="Grille de salaire" disabled={isBusy}
            onFocus={revealHrRibbonCommand}
            onClick={() => setIsSalaryGridOpen(true)} />
        </ModuleRibbonGroup> : null}
        <ModuleRibbonGroup label="Collaborateurs">
          <ModuleRibbonCommand icon={<ClipboardList aria-hidden="true" size={22} />} label="Matrice des Qualifications"
            onFocus={revealHrRibbonCommand}
            disabled={isBusy || isGeneratingQualificationsMatrix || !roleVisiblePeople.length}
            aria-busy={isGeneratingQualificationsMatrix || undefined} onClick={() => void handleQualificationsMatrix()} />
          <ModuleRibbonCommand icon={<FileDown aria-hidden="true" size={22} />} label="Plan de formation" disabled={!hasLoadedHrData || isGeneratingTrainingPlan}
            onFocus={revealHrRibbonCommand}
            aria-busy={isGeneratingTrainingPlan || undefined} onClick={handleTrainingPlanReport} />
          <ModuleRibbonCommand icon={<Euro aria-hidden="true" size={22} />} label="Coûts des formations"
            disabled={isBusy || isGeneratingTrainingPlan} onFocus={revealHrRibbonCommand}
            onClick={() => setIsTrainingCostsOpen(true)} />
          <ModuleRibbonCommand icon={<UserPlus aria-hidden="true" size={22} />} label="Ajouter un collaborateur" disabled={isBusy || !hasLoadedHrData}
            onFocus={revealHrRibbonCommand}
            onClick={() => setIsCreateOpen(true)} />
        </ModuleRibbonGroup>
        <ModuleRibbonGroup label="Indicateurs">
          <ModuleRibbonCommand icon={<FileText aria-hidden="true" size={22} />} label="Rapport KPI" disabled={!hasLoadedHrData}
            onFocus={revealHrRibbonCommand} onClick={() => setIsKpiReportOpen(true)} />
        </ModuleRibbonGroup>
      </ModuleRibbon> : null}

      {!isRestrictedHrView ? <div className="hr-kpi-band" aria-label="Indicateurs RH">
        <MetricCluster
          fileName="effectif-rh"
          icon={<Users aria-hidden="true" size={18} />}
          label="Effectif RH"
          visualization="population"
          value={dashboard.metrics.activePeople}
          items={countBreakdowns.population}
        />
        <MetricCluster
          fileName="a-revalider"
          icon={<TrendingUp aria-hidden="true" size={18} />}
          label="À revalider"
          tone="warning"
          value={dashboard.metrics.renewalDue}
          items={countBreakdowns.renewal}
        />
        <MetricCluster
          fileName="urgent"
          icon={<AlertTriangle aria-hidden="true" size={18} />}
          label="Urgent"
          tone="danger"
          value={dashboard.metrics.urgent}
          items={countBreakdowns.urgent}
        />
        <section aria-label="Indicateurs de suivi" className="hr-strategic-stack" data-hr-kpi-card>
          <div className="hr-strategic-header">
            <span className="hr-kpi-cluster-label">Indicateurs de suivi</span>
            <HrKpiExportButton fileName="indicateurs-de-suivi" label="Indicateurs de suivi" />
          </div>
          <StrategicMetric icon={<TrendingUp aria-hidden="true" size={17} />} label="Turnover CDI 12 mois" suffix="%" value={trailingWorkforceMetrics.permanentTurnover.rate} />
          <StrategicMetric icon={<BriefcaseBusiness aria-hidden="true" size={17} />} label="Ancienneté moyenne" suffix=" ans" value={dashboard.metrics.averageTenureYears} />
          <StrategicMetric label="Conformité médicale" suffix="%" tone="success" value={dashboard.metrics.medicalComplianceRate} />
        </section>
      </div> : null}

      {!isRestrictedHrView ? <div className="hr-analytics-grid">
        <StaffEvolutionChart
          onYearChange={setStaffEvolutionYear}
          periodLabel={staffEvolutionPeriod}
          points={staffEvolution}
          selectedYear={selectedStaffEvolutionYear}
          exitBreakdown={workforcePeriodMetrics.exitBreakdown}
          exitRate={workforcePeriodMetrics.exitRate}
          permanentTurnover={workforcePeriodMetrics.permanentTurnover}
          yearFilter={staffEvolutionYear}
          years={staffEvolutionYears}
        />
        <FunctionDistribution groups={functionDistribution} />
        <HrAgePyramid asOf={analyticsToday} people={agePyramidPeople} />
      </div> : null}
      </>}

      {statusMessage || errorMessage ? (
        <div className="admin-notices" aria-live="polite">
          {statusMessage ? <p className="admin-success">{statusMessage}</p> : null}
          {errorMessage ? <p className="form-error">{errorMessage}</p> : null}
        </div>
      ) : null}

      <div className={`hr-master-detail-layout${isMarinView || profileOnly ? ' is-self-service' : ''}`}>
        {!isMarinView && !profileOnly ? <section className="hr-roster-panel">
        <div className="hr-roster-heading">
          <div>
            <h2>Marins par fonction</h2>
            <p>Les fonctions sont classées selon l’ordre métier défini.</p>
          </div>
          <span className={isManager || isCaptainView ? 'hr-mode-write' : 'hr-mode-read'}>{isManager ? 'Modification' : isCaptainView ? 'Ajout de documents' : 'Lecture seule'}</span>
        </div>
        <div className="sp-toolbar">
          <button className="sp-button sp-button--secondary" disabled={!visiblePeople.length} onClick={() => setIsBulkSheetOpen(true)} type="button">
            <FileDown aria-hidden="true" size={18} /> Exporter les fiches
          </button>
        </div>
        <div className="hr-filter-panel">
          <label className="hr-search-field">
            <span className="hr-visually-hidden">Recherche</span>
            <Search aria-hidden="true" size={17} />
            <input
              aria-label="Recherche RH"
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Rechercher un collaborateur, un fichier, un document..."
              value={searchQuery}
            />
          </label>

          <div className="hr-filter-summary-row">
            <button
              aria-controls="hr-roster-filter-fields"
              aria-expanded={isRosterFiltersOpen}
              aria-label={isRosterFiltersOpen ? 'Masquer les filtres' : 'Afficher les filtres'}
              className="hr-filter-disclosure"
              onClick={() => setIsRosterFiltersOpen((isOpen) => !isOpen)}
              type="button"
            >
              <SlidersHorizontal aria-hidden="true" size={19} />
              <strong>Filtres</strong>
              <span className="hr-filter-count">{rosterFilterCount}</span>
              <span className="hr-filter-summary">{rosterFilterSummary}</span>
            </button>
            <button className="hr-population-shortcut" onClick={toggleFormerPeople} type="button">
              {rosterPopulation === 'current' ? 'Voir les anciens' : 'Voir les personnes en poste'}
            </button>
            <button
              aria-controls="hr-roster-filter-fields"
              aria-expanded={isRosterFiltersOpen}
              aria-label={isRosterFiltersOpen ? 'Replier les filtres' : 'Déplier les filtres'}
              className="hr-filter-chevron"
              onClick={() => setIsRosterFiltersOpen((isOpen) => !isOpen)}
              type="button"
            >
              <ChevronDown aria-hidden="true" className={isRosterFiltersOpen ? 'is-open' : ''} size={19} />
            </button>
          </div>

          {isRosterFiltersOpen ? (
            <div className="hr-filter-fields" id="hr-roster-filter-fields">
              <label className="hr-filter-field">
                Population
                <select
                  aria-label="Population"
                  onChange={(event) => updateRosterPopulation(event.target.value as HrRosterPopulation)}
                  value={rosterPopulation}
                >
                  <option value="current">En poste</option>
                  <option value="former">Anciens</option>
                  <option value="all">Tous</option>
                </select>
              </label>
              <label className="hr-filter-field hr-filter-collaborator">
                Collaborateur
                <select onChange={(event) => updateFilterValue('collaboratorId', event.target.value)} value={filters.collaboratorId}>
                  <option value="">Tous</option>
                  {collaboratorOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="hr-filter-field">
                Fonction
                <select onChange={(event) => updateFilterValue('functionKey', event.target.value)} value={filters.functionKey}>
                  <option value="">Toutes</option>
                  {functionOptions.map((functionLabel) => (
                    <option key={functionLabel} value={getHrFunctionVisibilityKey(functionLabel)}>
                      {functionLabel}
                    </option>
                  ))}
                </select>
              </label>
              <label className="hr-filter-field">
                Catégories
                <select onChange={(event) => updateFilterValue('categoryKey', event.target.value)} value={filters.categoryKey}>
                  <option value="">Toutes</option>
                  {categoryOptions.map((categoryKey) => (
                    <option key={categoryKey} value={categoryKey}>
                      {getHrDocumentCategoryLabel(categoryKey)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="hr-filter-field">
                Statut
                <select onChange={(event) => updateFilterValue('status', event.target.value)} value={filters.status}>
                  {DOCUMENT_STATUS_OPTIONS.map((option) => (
                    <option key={option.value || 'all-status'} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="hr-filter-field hr-filter-due">
                Échéances
                <select onChange={(event) => updateFilterValue('dueState', event.target.value)} value={filters.dueState}>
                  {DOCUMENT_DUE_OPTIONS.map((option) => (
                    <option key={option.value || 'all-due'} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ) : null}
        </div>

        {selectionBar}

        {rosterGroups.length === 0 ? (
          <div className="admin-state">
            Aucun collaborateur à afficher.
            {isManager && normalizedSearchQuery && rosterPopulation !== 'all'
              && roleVisiblePeople.some(person => personMatchesSearch(person, normalizedSearchQuery)) ? (
              <button className="sp-button sp-button--secondary" type="button" onClick={() => {
                setFilters(EMPTY_FILTERS);
                updateRosterPopulation('all');
              }}>Rechercher dans tous les collaborateurs</button>
            ) : null}
          </div>
        ) : (
          <div className="hr-group-list">
            {rosterGroups.map((group) => (
              <PersonnelGroup
                group={group}
                key={group.label}
                onPersonSelect={setSelectedPersonId}
                selectedPersonId={selectedPerson?.id ?? null}
              />
            ))}
          </div>
        )}
        </section> : null}

        <div className="hr-profile-workspace" ref={profileWorkspace} tabIndex={-1}>
        {profileOnly && selectionBar}
        <PersonProfileCard
          key={`${selectedPerson?.id || 'empty'}-${selectedPerson?.id === profileSectionRequest?.personId ? profileSectionRequest?.revision : 0}`}
          canManageContracts={canManageEmploymentContracts(effectiveRoles)}
          salaryGridRefresh={salaryGridRefresh}
          initialSectionKey={profileSectionRequest && selectedPerson?.id === profileSectionRequest.personId ? profileSectionRequest.section
            : selectedPerson?.id === initialPersonId ? initialActions ? 'actions' : initialSectionKey : undefined}
          canCreateDocument={isManager || isCaptainView}
          canDelete={canDeletePerson}
          canEdit={Boolean(
            isManager
            || (isRestrictedHrView && selectedPerson && selectedPerson.id === ownPersonId)
          )}
          onPhotoChanged={(id, photo, document) => {
            setPeople((previous) => previous.map((person) => person.id === id ? { ...person, ...photo, photoUnavailable: false } : person));
            if (document) setDocuments((previous) => [...previous, document]);
          }}
          canManageSignature={Boolean(selectedPerson && (
            selectedPerson.id === ownPersonId
            || effectiveRoles.includes('admin')
            || effectiveRoles.includes('armement')
          ))}
          canEditAnnualReviewDueDate={canEditAnnualReviewDueDate}
          canClose={!isMarinView && !profileOnly}
          client={effectiveClient}
          documents={selectedPersonDocuments}
          documentTypes={documentTypes}
          isManager={isManager}
          isSaving={isBusy}
          onClose={() => setSelectedPersonId(null)}
          onDocumentCreate={(person) => {
            if (!documentCreationPending.current) setDocumentCreationPersonId(person.id);
          }}
          onDocumentOpen={handleOpenDocument}
          onDocumentRenew={(document) => setRenewalDocumentId(document.id)}
          onDocumentEdit={(document) => setDocumentAction({ document, mode: 'edit' })}
          onDocumentDelete={(document) => setDocumentAction({ document, mode: 'delete' })}
          onAnnualReviewDueDate={handleAnnualReviewDueDate}
          onDocumentSelect={toggleDocumentSelection}
          onDelete={handleDeletePerson}
          onSave={handleSavePersonDetails}
          onEmploymentSaved={(updatedPerson) => setPeople((currentPeople) => sortPeople(currentPeople.map((person) => person.id === updatedPerson.id ? updatedPerson : person)))}
          person={selectedPerson}
          selectedDocumentIds={selectedDocumentIds}
          visibleSectionKeys={visibleSectionKeys}
        />
        </div>
      </div>

      {isContractCreationOpen && canManageEmploymentContracts(effectiveRoles) ? <EmploymentContractCreationDialog client={effectiveClient}
        people={roleVisiblePeople} initialPersonId={selectedPerson?.id} onClose={() => setIsContractCreationOpen(false)}
        onOpenProfile={(personId) => openContractProfile(personId, 'contract')}
        onGenerated={(personId) => openContractProfile(personId, 'documents')} /> : null}
      {isSalaryGridOpen && canManageEmploymentContracts(effectiveRoles) ? <SalaryGridDialog client={effectiveClient}
        onClose={() => setIsSalaryGridOpen(false)} onSaved={() => setSalaryGridRefresh(value => value + 1)} /> : null}
      {isTrainingCostsOpen && isManager ? <TrainingCostsDialog client={effectiveClient}
        onClose={() => setIsTrainingCostsOpen(false)}
        onSaved={() => {
          setErrorMessage(null);
          setStatusMessage('Coûts des formations enregistrés. Le prochain plan utilisera ces tarifs.');
        }} /> : null}

      {isBulkSheetOpen && !isMarinView && visiblePeople.length ? (
        <CollaboratorSheetDialog
          documents={roleVisibleDocuments}
          documentTypes={documentTypes}
          onClose={() => setIsBulkSheetOpen(false)}
          people={visiblePeople}
          person={visiblePeople[0]}
          visibleSectionKeys={visibleSectionKeys}
        />
      ) : null}

      {isKpiReportOpen && isManager && hasLoadedHrData ? (
        <HrKpiReportDialog cards={HR_KPI_REPORT_CHOICES}
          onClose={() => setIsKpiReportOpen(false)} onGenerate={handleKpiReport} />
      ) : null}

      {isCreateOpen ? (
        <CreatePersonDialog
          canManageContracts={canManageEmploymentContracts(effectiveRoles)}
          people={roleVisiblePeople}
          onOpenPerson={showPersonFromCreation}
          form={form}
          isSaving={isBusy}
          onClose={() => setIsCreateOpen(false)}
          onSubmit={handleCreatePerson}
          onUpdate={updateFormValue}
        />
      ) : null}

      {documentAction && isManager ? (
        <DocumentDetailsDialog
          document={documentAction.document}
          isSaving={isBusy}
          mode={documentAction.mode}
          onClose={() => setDocumentAction(null)}
          onSubmit={handleDocumentAction}
        />
      ) : null}

      {renewalDocument && renewalPerson ? (
        <DocumentRenewalDialog
          document={renewalDocument}
          isSaving={isBusy}
          onClose={() => setRenewalDocumentId(null)}
          onSubmit={handleRenewDocument}
          person={renewalPerson}
        />
      ) : null}

      {documentCreationPerson ? (
        <DocumentCreationDialog
          documentTypes={documentTypes}
          isSaving={isCreatingDocument}
          onClose={() => {
            if (!documentCreationPending.current) setDocumentCreationPersonId(null);
          }}
          onSubmit={handleCreateDocument}
          person={documentCreationPerson}
        />
      ) : null}
    </section>
  );

  if (!onProfileClose) return content;
  function closeProfile() {
    if (documentAction) setDocumentAction(null);
    else if (renewalDocument) setRenewalDocumentId(null);
    else if (documentCreationPerson) setDocumentCreationPersonId(null);
    else onProfileClose?.();
  }
  return (
    <AppDialog size="xl" title="Fiche RH" icon={<IdCard size={20} aria-hidden="true" />} isBusy={isBusy} onClose={closeProfile}>
      <div onKeyDown={event => { if (event.defaultPrevented) event.stopPropagation(); }}>
        {content}
      </div>
    </AppDialog>
  );
}

function StaffEvolutionChart({
  exitBreakdown,
  exitRate,
  onYearChange,
  periodLabel,
  permanentTurnover,
  points,
  selectedYear,
  yearFilter,
  years,
}: {
  exitBreakdown: WorkforceExitBreakdown;
  exitRate: WorkforceTurnoverMetric;
  onYearChange: (year: StaffEvolutionYearFilter) => void;
  periodLabel: string;
  permanentTurnover: WorkforceTurnoverMetric;
  points: StaffEvolutionChartPoint[];
  selectedYear: number | null;
  yearFilter: StaffEvolutionYearFilter;
  years: number[];
}) {
  const gradientId = useId().replace(/:/g, '');
  const maxCount = Math.max(1, ...points.map((point) => point.count));
  const chartPoints = points.map((point, index) => {
    const x = points.length <= 1 ? 56 : 56 + (index * 568) / (points.length - 1);
    const y = 202 - (point.count / maxCount) * 150;

    return { ...point, x, y };
  });
  const polylinePoints = chartPoints.map((point) => `${point.x},${point.y}`).join(' ');
  const areaPath = chartPoints.length ? `M ${chartPoints[0].x},202 L ${chartPoints.map((point) => `${point.x},${point.y}`).join(' L ')} L ${chartPoints[chartPoints.length - 1].x},202 Z` : '';
  const latestCount = points[points.length - 1]?.count || 0;
  const difference = latestCount - (points[0]?.count || 0);
  const permanentTurnoverLabel = selectedYear === null ? 'Turnover CDI 12 mois' : `Turnover CDI ${selectedYear}`;
  const exitRateLabel = selectedYear === null ? 'Sorties tous contrats 12 mois' : `Sorties tous contrats ${selectedYear}`;

  return (
    <section aria-label="Evolution des effectifs" className="hr-evolution-card" data-hr-kpi-card>
      <div className="hr-analytics-title">
        <span>
          <BarChart3 aria-hidden="true" size={18} />
          Évolution des effectifs
        </span>
        <div className="hr-evolution-controls">
          <label data-html2canvas-ignore="true">
            <span className="hr-visually-hidden">Période du graphe des effectifs</span>
            <select
              aria-label="Période du graphe des effectifs"
              onChange={(event) => onYearChange(event.target.value as StaffEvolutionYearFilter)}
              value={yearFilter}
            >
              <option value="all">Toutes les années</option>
              {years.map((year) => <option key={year} value={year}>{year}</option>)}
            </select>
          </label>
          <small>{periodLabel}</small>
        </div>
        <HrKpiExportButton fileName="evolution-des-effectifs" label="Évolution des effectifs" />
      </div>
      <div className="hr-evolution-content">
        <div className="hr-evolution-plot">
        <div className="hr-evolution-summary"><div><strong>{latestCount}</strong><span>collaborateurs en fin de période</span></div><span className={difference < 0 ? 'is-negative' : 'is-positive'}><TrendingUp size={15} aria-hidden="true" />{difference >= 0 ? '+' : ''}{difference} sur la période</span></div>
        <svg aria-hidden="true" className="hr-evolution-chart" preserveAspectRatio="xMidYMid meet" viewBox="0 0 680 246">
          <defs><linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#2184f4" stopOpacity=".23" /><stop offset="100%" stopColor="#2184f4" stopOpacity=".015" /></linearGradient></defs>
          {[0, 0.25, 0.5, 0.75, 1].map((ratio) => <g key={ratio}><line className="hr-evolution-gridline" x1="56" x2="624" y1={202 - ratio * 150} y2={202 - ratio * 150} /><text className="hr-evolution-scale" x="38" y={206 - ratio * 150}>{Math.round(maxCount * ratio)}</text></g>)}
          <path d={areaPath} fill={`url(#${gradientId})`} />
          <polyline className="hr-evolution-line" points={polylinePoints} />
          {chartPoints.map((point) => (
            <g key={point.key}>
              <title>{point.label} : {point.count} collaborateurs</title>
              <circle className="hr-evolution-dot-halo" cx={point.x} cy={point.y} r="8" />
              <circle className="hr-evolution-dot" cx={point.x} cy={point.y} r="4.5" />
              <text className="hr-evolution-value" x={point.x} y={Math.max(15, point.y - 16)}>
                {point.count}
              </text>
              <text className="hr-evolution-year" x={point.x} y="232">
                {point.label}
              </text>
            </g>
          ))}
        </svg>
        <ul className="hr-visually-hidden" aria-label="Valeurs de l’évolution des effectifs">{points.map((point) => <li key={point.key}>{point.label} : {point.count} collaborateurs</li>)}</ul>
        <p className="hr-evolution-footnote">Effectif présent à chaque fin de période · interruptions et réembauches incluses</p>
        </div>
        <aside className="hr-turnover-panel" aria-label="Indicateurs de sorties">
          <div className="hr-turnover-stat">
            <small>{permanentTurnoverLabel}</small>
            <strong>{formatMetric(permanentTurnover.rate)} %</strong>
            <span>
              {permanentTurnover.departures} départ{permanentTurnover.departures > 1 ? 's' : ''} CDI · effectif moyen{' '}
              {formatMetric(permanentTurnover.averageHeadcount, 2)}
            </span>
          </div>
          <div className="hr-turnover-stat hr-turnover-stat-secondary">
            <small>{exitRateLabel}</small>
            <strong>{formatMetric(exitRate.rate)} %</strong>
            <span>
              {exitRate.departures} sortie{exitRate.departures > 1 ? 's' : ''} · effectif moyen{' '}
              {formatMetric(exitRate.averageHeadcount, 2)}
            </span>
          </div>
          <details className="hr-turnover-details">
            <summary>Voir le détail</summary>
            <div className="hr-turnover-breakdown">
              <TurnoverBreakdownList items={exitBreakdown.byContract} title="Par contrat" />
              <TurnoverBreakdownList items={exitBreakdown.byReason} title="Par cause" />
              {exitBreakdown.missingContractPeople > 0 ? (
                <p>
                  {exitBreakdown.missingContractPeople} fiche{exitBreakdown.missingContractPeople > 1 ? 's' : ''} sans type de contrat
                  sur {exitBreakdown.populationSize}.
                </p>
              ) : null}
            </div>
          </details>
        </aside>
      </div>
    </section>
  );
}

function TurnoverBreakdownList({
  items,
  title,
}: {
  items: WorkforceExitBreakdown['byContract'];
  title: string;
}) {
  return (
    <section>
      <h4>{title}</h4>
      {items.length > 0 ? (
        <ul>
          {items.map((item) => (
            <li key={item.label}>
              <span>{item.label}</span>
              <strong>{item.count}</strong>
            </li>
          ))}
        </ul>
      ) : (
        <p>Aucune sortie sur la période.</p>
      )}
    </section>
  );
}

function StrategicMetric({
  icon,
  label,
  suffix,
  tone = 'neutral',
  value,
}: {
  icon?: ReactNode;
  label: string;
  suffix: string;
  tone?: 'neutral' | 'success';
  value: number;
}) {
  return (
    <section aria-label={label} className={`hr-strategic-metric hr-strategic-metric-${tone}${tone === 'success' ? ` hr-medical-compliance--${value >= 95 ? 'high' : value >= 80 ? 'intermediate' : 'low'}` : ''}`}>
      {tone === 'success' ? <span aria-hidden="true" className="hr-medical-progress">
        <svg viewBox="0 0 36 36"><circle className="hr-medical-progress-track" cx="18" cy="18" r="14" pathLength="100" /><circle className="hr-medical-progress-value" cx="18" cy="18" r="14" pathLength="100" strokeDasharray={`${Math.min(100, Math.max(0, value))} 100`} /></svg>
        <HeartPulse size={13} />
      </span> : <span aria-hidden="true" className="hr-strategic-icon">{icon}</span>}
      <div className="hr-strategic-copy"><small>{label}</small>
        <span>{tone === 'success' ? 'Dossiers à jour' : label === 'Ancienneté moyenne' ? 'Périodes travaillées cumulées' : 'Indicateur sur 12 mois'}</span>
      </div>
      <strong>
        {formatMetric(value)}
        {suffix}
      </strong>
    </section>
  );
}

function FunctionDistribution({ groups }: { groups: ReturnType<typeof getHrFunctionDistribution> }) {
  const maxCount = Math.max(1, ...groups.map(({ count }) => count));

  return (
    <section aria-label="Effectifs par fonction" className="hr-function-distribution" data-hr-kpi-card>
      <div className="hr-analytics-title">
        <span>
          <Users aria-hidden="true" size={18} />
          Effectifs par fonction
        </span>
        <div className="hr-kpi-header-actions">
          <small>{groups.reduce((total, group) => total + group.count, 0)} personnes</small>
          <HrKpiExportButton fileName="effectifs-par-fonction" label="Effectifs par fonction" />
        </div>
      </div>
      <div className="hr-function-bars">
        {groups.map((group) => (
          <div className="hr-function-bar-row" key={group.label}>
            <span>{group.label}</span>
            <div aria-hidden="true" className="hr-function-bar-track">
              <i style={{ width: `${Math.max(8, (group.count / maxCount) * 100)}%` }} />
            </div>
            <strong>{group.count}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}

function MetricCluster({
  fileName,
  icon,
  items,
  label,
  tone = 'neutral',
  value,
  visualization = 'status',
}: {
  fileName: string;
  icon?: ReactNode;
  items: Array<{ ariaLabel?: string; label: string; value: number }>;
  label: string;
  tone?: 'neutral' | 'warning' | 'danger';
  value: number;
  visualization?: 'population' | 'status';
}) {
  const partsTotal = items.reduce((total, item) => total + item.value, 0);
  let cumulative = 0;
  const parts = items.map((item) => {
    const offset = cumulative;
    cumulative += item.value;
    return { ...item, share: partsTotal > 0 ? (item.value / partsTotal) * 100 : 0, offset: partsTotal > 0 ? (offset / partsTotal) * 100 : 0 };
  });
  return (
    <section aria-label={label} className={`hr-kpi-cluster hr-kpi-cluster-${tone} hr-kpi-cluster--${visualization}`} data-hr-kpi-card>
      <div className="hr-kpi-cluster-total">
        <span className="hr-kpi-cluster-label">
          {icon}
          {label}
        </span>
        <div className="hr-kpi-header-actions">
          {visualization === 'status' ? <strong>{value}</strong> : null}
          <HrKpiExportButton fileName={fileName} label={label} />
        </div>
      </div>
      <div className="hr-kpi-cluster-body">
      {visualization === 'population' ? <div className="hr-population-donut">
        <svg aria-hidden="true" viewBox="0 0 88 88"><circle className="hr-population-track" cx="44" cy="44" r="35" />
          {parts.map((item, index) => item.value > 0 ? <circle className={`hr-population-segment hr-population-part-${index}`} key={item.label} cx="44" cy="44" r="35" pathLength="100" strokeDasharray={`${item.share} ${100 - item.share}`} strokeDashoffset={-item.offset} /> : null)}
        </svg><div><strong>{value}</strong><small>personnes</small></div>
      </div> : <div aria-hidden="true" className={`hr-kpi-segments${partsTotal === 0 ? ' is-empty' : ''}`}>{parts.map((item, index) => <i className={`hr-kpi-segment-${index}`} key={item.label} style={{ flexGrow: item.value }} />)}</div>}
      <div className="hr-kpi-cluster-items">
        {items.map((item, index) => (
          <span aria-label={item.ariaLabel || item.label} className="hr-kpi-submetric" key={item.ariaLabel || item.label}>
            <i aria-hidden="true" className={`hr-kpi-legend-${index}`} />
            <strong>{item.value}</strong>
            <small>{item.label}</small>
          </span>
        ))}
      </div>
      </div>
    </section>
  );
}

function PersonnelGroup({
  group,
  onPersonSelect,
  selectedPersonId,
}: {
  group: HumanResourcesRosterGroup;
  onPersonSelect: (personId: number) => void;
  selectedPersonId: number | null;
}) {
  const [isExpanded, setIsExpanded] = useState(true);

  return (
    <section className="hr-person-group">
      <button
        aria-expanded={isExpanded}
        aria-label={`${group.label}, ${group.people.length} collaborateur(s)`}
        className="hr-group-heading"
        onClick={() => setIsExpanded((currentValue) => !currentValue)}
        type="button"
      >
        <span>
          {isExpanded ? <ChevronDown aria-hidden="true" size={16} /> : <ChevronRight aria-hidden="true" size={16} />}
          <strong>{group.label}</strong>
        </span>
        <b>{group.people.length}</b>
      </button>
      {isExpanded ? (
        group.children ? (
          <div className="hr-sedentary-tree">
            {group.children.map((child) => (
              <PersonnelSubgroup
                group={child}
                key={child.label}
                onPersonSelect={onPersonSelect}
                selectedPersonId={selectedPersonId}
              />
            ))}
          </div>
        ) : (
          <PersonnelRows people={group.people} onPersonSelect={onPersonSelect} selectedPersonId={selectedPersonId} />
        )
      ) : null}
    </section>
  );
}

function PersonnelSubgroup({
  group,
  onPersonSelect,
  selectedPersonId,
}: {
  group: { label: string; people: PersonDashboardRecord[] };
  onPersonSelect: (personId: number) => void;
  selectedPersonId: number | null;
}) {
  const [isExpanded, setIsExpanded] = useState(true);

  return (
    <section className="hr-person-subgroup">
      <button
        aria-expanded={isExpanded}
        aria-label={`${group.label}, niveau 2, ${group.people.length} collaborateur(s)`}
        className="hr-subgroup-heading"
        onClick={() => setIsExpanded((currentValue) => !currentValue)}
        type="button"
      >
        <span>
          {isExpanded ? <ChevronDown aria-hidden="true" size={14} /> : <ChevronRight aria-hidden="true" size={14} />}
          {group.label}
        </span>
        <b>{group.people.length}</b>
      </button>
      {isExpanded ? (
        <PersonnelRows people={group.people} onPersonSelect={onPersonSelect} selectedPersonId={selectedPersonId} />
      ) : null}
    </section>
  );
}

function PersonnelRows({
  onPersonSelect,
  people,
  selectedPersonId,
}: {
  onPersonSelect: (personId: number) => void;
  people: PersonDashboardRecord[];
  selectedPersonId: number | null;
}) {
  return (
    <div className="hr-person-list">
      {people.map((person) => (
        <PersonRow
          isSelected={selectedPersonId === person.id}
          key={person.id}
          onSelect={() => onPersonSelect(person.id)}
          person={person}
        />
      ))}
    </div>
  );
}

function PersonRow({ isSelected, onSelect, person }: { isSelected: boolean; onSelect: () => void; person: PersonDashboardRecord }) {
  const renewalCount = person.documents.filter(isHrDocumentRenewalDue).length;

  return (
    <button
      aria-label={`Afficher la fiche de ${formatPersonName(person)}`}
      aria-description={person.returnLabel}
      aria-pressed={isSelected}
      className={`hr-person-compact-row ${isSelected ? 'is-selected' : ''}`}
      onClick={onSelect}
      type="button"
    >
      <PersonAvatar className="hr-person-mini-avatar" person={person} />
      <span className="hr-person-compact-name">
        <strong>{formatPersonName(person)}</strong>
        {person.returnLabel && <small>{person.returnLabel}</small>}
      </span>
      <span className="hr-person-compact-metric" title="Documents">
        <strong>{person.documents.length}</strong>
        <small>Docs</small>
      </span>
      <span className={`hr-person-compact-metric ${renewalCount > 0 ? 'is-warning' : ''}`} title="À renouveler">
        <strong>{renewalCount}</strong>
        <small>À renouveler</small>
      </span>
      <ChevronRight aria-hidden="true" size={16} />
    </button>
  );
}


function PersonProfileCard({
  canManageContracts,
  salaryGridRefresh,
  initialSectionKey,
  canDelete,
  canEdit,
  canCreateDocument,
  canManageSignature,
  onPhotoChanged,
  canEditAnnualReviewDueDate,
  canClose = true,
  client,
  documents,
  documentTypes,
  isManager,
  isSaving,
  onClose,
  onDocumentCreate,
  onDocumentOpen,
  onDocumentRenew,
  onDocumentEdit,
  onDocumentDelete,
  onAnnualReviewDueDate,
  onDocumentSelect,
  onDelete,
  onSave,
  onEmploymentSaved,
  person,
  selectedDocumentIds,
  visibleSectionKeys,
}: {
  canManageContracts: boolean;
  salaryGridRefresh: number;
  initialSectionKey?: HrDetailsSectionKey;
  canDelete: boolean;
  canEdit: boolean;
  canCreateDocument: boolean;
  canManageSignature: boolean;
  onPhotoChanged: PersonPhotoChanged;
  canEditAnnualReviewDueDate: boolean;
  canClose?: boolean;
  client: SupabaseClient;
  documents: HrDocumentRecord[];
  documentTypes: HrDocumentTypeOption[];
  isManager: boolean;
  isSaving: boolean;
  onClose: () => void;
  onDocumentCreate: (person: PersonRecord) => void;
  onDocumentOpen: (document: HrDocumentRecord) => void;
  onDocumentRenew: (document: HrDocumentRecord) => void;
  onDocumentEdit: (document: HrDocumentRecord) => void;
  onDocumentDelete: (document: HrDocumentRecord) => void;
  onAnnualReviewDueDate: (document: HrDocumentRecord, dueOn: string) => Promise<void>;
  onDocumentSelect: (documentId: number) => void;
  onDelete: (person: PersonRecord) => Promise<void>;
  onSave: (
    personId: number,
    input: UpdatePersonDetailsInput,
    medicalUpdates: MedicalDocumentUpdate[],
  ) => Promise<void>;
  onEmploymentSaved: (person: PersonRecord) => void;
  person: PersonRecord | null;
  selectedDocumentIds: Set<number>;
  visibleSectionKeys: Set<HrDetailsSectionKey>;
}) {
  if (!person) {
    return (
      <aside aria-label="Fiche RH" className="hr-profile-card hr-profile-card-empty">
        <div className="hr-profile-empty-icon">
          <Users aria-hidden="true" size={24} />
        </div>
        <h2>Fiche RH</h2>
        <p>Sélectionnez un collaborateur pour afficher ses informations et ses documents.</p>
      </aside>
    );
  }

  const renewalCount = documents.filter(isHrDocumentRenewalDue).length;
  const urgentCount = documents.filter((document) => document.status === 'expired').length;
  const missingCount = documents.filter((document) => document.status === 'missing').length;

  return (
    <aside aria-label={`Fiche RH de ${formatPersonName(person)}`} className="hr-profile-card">
      <PersonDetailsPanel
        salaryGridRefresh={salaryGridRefresh}
        key={person.id}
        canManageContracts={canManageContracts}
        initialSectionKey={initialSectionKey}
        canClose={canClose}
        canDelete={canDelete}
        canEdit={canEdit}
        onPhotoChanged={onPhotoChanged}
        canCreateDocument={canCreateDocument}
        canManageSignature={canManageSignature}
        canEditAnnualReviewDueDate={canEditAnnualReviewDueDate}
        client={client}
        documents={documents}
        documentTypes={documentTypes}
        isManager={isManager}
        isSaving={isSaving}
        missingCount={missingCount}
        onClose={onClose}
        onDocumentCreate={() => onDocumentCreate(person)}
        onDocumentOpen={onDocumentOpen}
        onDocumentRenew={onDocumentRenew}
        onDocumentEdit={onDocumentEdit}
        onDocumentDelete={onDocumentDelete}
        onAnnualReviewDueDate={onAnnualReviewDueDate}
        onDocumentSelect={onDocumentSelect}
        onDelete={() => onDelete(person)}
        onSave={onSave}
        onEmploymentSaved={onEmploymentSaved}
        person={person}
        renewalCount={renewalCount}
        selectedDocumentIds={selectedDocumentIds}
        urgentCount={urgentCount}
        visibleSectionKeys={visibleSectionKeys}
      />
    </aside>
  );
}

function MedicalOptionsFields({
  disabled,
  idPrefix,
  onChange,
  value,
}: {
  disabled: boolean;
  idPrefix: string;
  onChange: (value: MedicalDetailsForm) => void;
  value: MedicalDetailsForm;
}) {
  return (
    <fieldset className="hr-medical-options">
      <legend>Informations médicales</legend>
      <label>
        <input
          checked={value.condition === 'bridgeWatch'}
          disabled={disabled || value.unfit}
          id={`${idPrefix}-bridge-watch`}
          onChange={(event) =>
            onChange({
              ...value,
              condition: event.currentTarget.checked ? 'bridgeWatch' : '',
              unfit: false,
            })
          }
          type="checkbox"
        />
        Remplit les conditions médicales requises pour toutes les fonctions à bord y compris la veille à la passerelle
      </label>
      <label>
        <input
          checked={value.condition === 'withoutBridgeWatch'}
          disabled={disabled || value.unfit}
          id={`${idPrefix}-without-bridge-watch`}
          onChange={(event) =>
            onChange({
              ...value,
              condition: event.currentTarget.checked ? 'withoutBridgeWatch' : '',
              unfit: false,
            })
          }
          type="checkbox"
        />
        Remplit les conditions médicales requises pour toutes les fonctions à bord n'impliquant pas la veille à la passerelle
      </label>
      <label className="hr-edit-field">
        Est apte avec les restrictions suivantes
        <textarea
          disabled={disabled}
          id={`${idPrefix}-restriction`}
          onChange={(event) => onChange({ ...value, restriction: event.target.value })}
          rows={2}
          value={value.restriction}
        />
      </label>
      <label>
        <input
          checked={value.unfit}
          disabled={disabled}
          id={`${idPrefix}-unfit`}
          onChange={(event) =>
            onChange({
              ...value,
              condition: event.currentTarget.checked ? '' : value.condition,
              unfit: event.currentTarget.checked,
            })
          }
          type="checkbox"
        />
        Inapte à la navigation
      </label>
    </fieldset>
  );
}

function groupHrDocumentTypeOptions(documentTypes: HrDocumentTypeOption[]) {
  return Array.from(
    documentTypes.reduce<Map<string, HrDocumentTypeOption[]>>((groups, documentType) => {
      groups.set(documentType.categoryLabel, (groups.get(documentType.categoryLabel) || []).concat(documentType));
      return groups;
    }, new Map<string, HrDocumentTypeOption[]>()),
  ).map(([label, options]) => ({ label, options }));
}

function DocumentExpiryFields({ disabled, label, noExpiry, onNoExpiryChange, onChange, value }: {
  disabled: boolean;
  label: string;
  noExpiry: boolean;
  onNoExpiryChange: (value: boolean) => void;
  onChange: (value: string) => void;
  value: string;
}) {
  return (
    <div className="hr-document-expiry-fields">
      <label className="hr-edit-field">
        {label}
        <input disabled={disabled || noExpiry} onChange={(event) => onChange(event.target.value)}
          required={!noExpiry} type="date" value={value} />
      </label>
      <label className="hr-document-no-expiry">
        <input checked={noExpiry} disabled={disabled} onChange={(event) => onNoExpiryChange(event.target.checked)} type="checkbox" />
        Sans date de péremption
      </label>
    </div>
  );
}

function DocumentDetailsDialog({ document, isSaving, mode, onClose, onSubmit }: {
  document: HrDocumentRecord;
  isSaving: boolean;
  mode: 'edit' | 'delete';
  onClose: () => void;
  onSubmit: (input?: UpdateHrDocumentInput) => Promise<void>;
}) {
  const [form, setForm] = useState(() => ({
    title: document.title,
    categoryKey: document.categoryKey,
    issuedOn: document.issuedOn,
    expiresOn: document.expiresOn,
    notes: document.notes,
  }));
  const [noExpiry, setNoExpiry] = useState(!document.expiresOn);
  const [medicalForm, setMedicalForm] = useState(() => buildMedicalDetailsForm(document));
  const [formError, setFormError] = useState('');
  const isDeleting = mode === 'delete';
  const categories = Object.entries(HR_DOCUMENT_CATEGORY_LABELS).filter(([key]) => key !== 'annual_review');
  if (!HR_DOCUMENT_CATEGORY_LABELS[document.categoryKey]) categories.push([document.categoryKey, document.categoryKey]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSaving) return;
    setFormError('');
    try {
      await onSubmit(isDeleting ? undefined : { ...form, ...medicalDetailsInput(medicalForm) });
    } catch (error) {
      setFormError(error && typeof error === 'object' && 'message' in error
        ? String(error.message)
        : 'Impossible d’enregistrer les changements. Réessayez.');
    }
  }

  return (
    <div aria-label={`${isDeleting ? 'Supprimer' : 'Modifier'} ${getHrDocumentDisplayName(document)}`}
      aria-modal="true" className="hr-dialog-backdrop" role="dialog">
      <form className="hr-dialog hr-renewal-dialog" onSubmit={handleSubmit}>
        <div className="hr-dialog-header">
          <div>
            <p>Documents</p>
            <h2>{isDeleting ? 'Supprimer le document' : 'Modifier les informations'}</h2>
            <span>{getHrDocumentDisplayName(document)}</span>
          </div>
          <button aria-label="Fermer" className="hr-icon-button" disabled={isSaving} onClick={onClose} type="button">
            <X aria-hidden="true" size={18} />
          </button>
        </div>
        <div className="hr-renewal-body">
          {isDeleting ? (
            <div className="hr-document-delete-explanation">
              <p>Le document « {getHrDocumentDisplayName(document)} » sera retiré du dossier de {document.personName || 'ce collaborateur'}.</p>
              <p>{!document.drivePath && document.storageBucket === 'hr-documents' && document.storagePath
                ? 'Le fichier sera également supprimé. Cette action est définitive.'
                : 'Seul le lien dans BBTM sera supprimé. Le fichier d’origine restera sur son espace de stockage.'}</p>
            </div>
          ) : (
            <>
              <label className="hr-edit-field">Nom du document
                <input disabled={isSaving} onChange={(event) => setForm({ ...form, title: event.target.value })} required value={form.title} />
              </label>
              <label className="hr-edit-field">Catégorie
                <select disabled={isSaving} onChange={(event) => setForm({ ...form, categoryKey: event.target.value })} value={form.categoryKey}>
                  {categories.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
              <label className="hr-edit-field">Date de délivrance
                <input disabled={isSaving} onChange={(event) => setForm({ ...form, issuedOn: event.target.value })} type="date" value={form.issuedOn} />
              </label>
              <DocumentExpiryFields disabled={isSaving} label="Date de péremption" noExpiry={noExpiry}
                onNoExpiryChange={(value) => { setNoExpiry(value); if (value) setForm({ ...form, expiresOn: '' }); }}
                onChange={(value) => setForm({ ...form, expiresOn: value })} value={form.expiresOn} />
              <label className="hr-edit-field">Notes
                <textarea disabled={isSaving} onChange={(event) => setForm({ ...form, notes: event.target.value })} rows={3} value={form.notes} />
              </label>
              {form.categoryKey === 'medical_visit' ? (
                <MedicalOptionsFields disabled={isSaving} idPrefix={`edit-document-${document.id}`} onChange={setMedicalForm} value={medicalForm} />
              ) : null}
            </>
          )}
          {formError ? <p className="form-error" role="alert">{formError}</p> : null}
        </div>
        <footer className="hr-dialog-footer">
          <button disabled={isSaving} onClick={onClose} type="button">Annuler</button>
          <button className={isDeleting ? 'hr-document-delete-confirm' : undefined} disabled={isSaving} type="submit">
            {isSaving ? 'Enregistrement…' : isDeleting ? 'Supprimer le document' : 'Enregistrer'}
          </button>
        </footer>
      </form>
    </div>
  );
}

function DocumentCreationDialog({
  documentTypes,
  isSaving,
  onClose,
  onSubmit,
  person,
}: {
  documentTypes: HrDocumentTypeOption[];
  isSaving: boolean;
  onClose: () => void;
  onSubmit: (input: {
    documentType: HrDocumentTypeOption;
    dueDate: string;
    file: File;
    medicalBridgeWatch: boolean | null;
    medicalRestriction: string;
    medicalUnfit: boolean;
    person: PersonRecord;
  }) => Promise<void>;
  person: PersonRecord;
}) {
  const [selectedDocumentTypeId, setSelectedDocumentTypeId] = useState(() => String(documentTypes[0]?.id || ''));
  const [dueDate, setDueDate] = useState('');
  const [noExpiry, setNoExpiry] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [formError, setFormError] = useState('');
  const [medicalForm, setMedicalForm] = useState<MedicalDetailsForm>({ condition: '', restriction: '', unfit: false });
  const documentTypeGroups = groupHrDocumentTypeOptions(documentTypes);
  const selectedDocumentType = documentTypes.find((documentType) => String(documentType.id) === selectedDocumentTypeId);
  const generatedFileName =
    file && selectedDocumentType
      ? buildGeneratedHrDocumentFileNameFromType(
          person,
          selectedDocumentType.fileName || selectedDocumentType.name,
          dueDate,
          file.name,
        )
      : '';
  const isMedicalVisit = selectedDocumentType?.categoryKey === 'medical_visit';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSaving) return;
    setFormError('');

    if (!selectedDocumentType || !file || (!dueDate && !noExpiry) || !generatedFileName) {
      setFormError('Choisissez un document, un fichier et une échéance, ou cochez « Sans date de péremption ».');
      return;
    }

    if (file.size > 50 * 1024 * 1024) {
      setFormError('Le fichier depasse la limite de 50 Mo du stockage Supabase.');
      return;
    }

    try {
      await onSubmit({
        documentType: selectedDocumentType,
        dueDate,
        file,
        ...medicalDetailsInput(medicalForm),
        person,
      });
    } catch {
      setFormError("Impossible d'ajouter le document.");
    }
  }

  return (
    <div aria-label={`Ajouter un document pour ${formatPersonName(person)}`} aria-modal="true" className="hr-dialog-backdrop" role="dialog">
      <form className="hr-dialog hr-renewal-dialog" onSubmit={handleSubmit}>
        <div className="hr-dialog-header">
          <div>
            <p>Creation documentaire</p>
            <h2>Nouveau document</h2>
            <span>{formatPersonName(person)}</span>
          </div>
          <button aria-label="Fermer" className="hr-icon-button" disabled={isSaving} onClick={onClose} type="button">
            <X aria-hidden="true" size={18} />
          </button>
        </div>

        <div className="hr-renewal-body">
          <label className="hr-edit-field">
            Brevet / document
            <select
              disabled={isSaving || documentTypes.length === 0}
              onChange={(event) => setSelectedDocumentTypeId(event.target.value)}
              value={selectedDocumentTypeId}
            >
              <option value="">Selectionner</option>
              {documentTypeGroups.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.options.map((documentType) => (
                    <option key={documentType.id} value={documentType.id}>
                      {documentType.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <DocumentExpiryFields disabled={isSaving} label="Date d'echeance" noExpiry={noExpiry}
            onNoExpiryChange={(value) => { setNoExpiry(value); if (value) setDueDate(''); }}
            onChange={setDueDate} value={dueDate} />
          <label className="hr-edit-field">
            Fichier
            <input
              accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.txt"
              disabled={isSaving}
              onChange={(event) => setFile(event.currentTarget.files?.[0] || null)}
              required
              type="file"
            />
          </label>
          <label className="hr-edit-field">
            Nom genere
            <input readOnly value={generatedFileName} />
          </label>

          {isMedicalVisit ? (
            <MedicalOptionsFields
              disabled={isSaving}
              idPrefix="create-medical"
              onChange={setMedicalForm}
              value={medicalForm}
            />
          ) : null}

          {documentTypes.length === 0 ? (
            <p className="form-error">Le catalogue des brevets et documents est indisponible.</p>
          ) : null}
        </div>

        {formError ? <p className="form-error">{formError}</p> : null}

        <footer className="hr-dialog-footer">
          <button disabled={isSaving} onClick={onClose} type="button">
            Annuler
          </button>
          <button disabled={isSaving || !selectedDocumentType || !file || (!dueDate && !noExpiry)} type="submit">
            <Upload aria-hidden="true" size={16} />
            {isSaving ? 'Chargement...' : 'Creer le document'}
          </button>
        </footer>
      </form>
    </div>
  );
}

function DocumentRenewalDialog({
  document,
  isSaving,
  onClose,
  onSubmit,
  person,
}: {
  document: HrDocumentRecord;
  isSaving: boolean;
  onClose: () => void;
  onSubmit: (input: {
    document: HrDocumentRecord;
    dueDate: string;
    file: File;
    medicalBridgeWatch: boolean | null;
    medicalRestriction: string;
    medicalUnfit: boolean;
    person: PersonRecord;
  }) => Promise<void>;
  person: PersonRecord;
}) {
  const [dueDate, setDueDate] = useState('');
  const [noExpiry, setNoExpiry] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [formError, setFormError] = useState('');
  const [medicalForm, setMedicalForm] = useState<MedicalDetailsForm>(() => buildMedicalDetailsForm(document));
  const generatedFileName = file ? buildGeneratedHrDocumentFileName(person, document, dueDate, file.name) : '';
  const isMedicalVisit = document.categoryKey === 'medical_visit';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError('');

    if (!file || (!dueDate && !noExpiry) || !generatedFileName) {
      setFormError('Ajoutez le nouveau fichier et une échéance, ou cochez « Sans date de péremption ».');
      return;
    }

    if (file.size > 50 * 1024 * 1024) {
      setFormError('Le fichier depasse la limite de 50 Mo du stockage gratuit Supabase.');
      return;
    }

    try {
      await onSubmit({
        document,
        dueDate,
        file,
        ...medicalDetailsInput(medicalForm),
        person,
      });
    } catch {
      setFormError('Impossible de renouveler le document.');
    }
  }

  return (
    <div aria-label={`Renouveler ${getHrDocumentDisplayName(document)}`} aria-modal="true" className="hr-dialog-backdrop" role="dialog">
      <form className="hr-dialog hr-renewal-dialog" onSubmit={handleSubmit}>
        <div className="hr-dialog-header">
          <div>
            <p>Renouvellement documentaire</p>
            <h2>Renouveler le document</h2>
            <span>{`${formatPersonName(person)} - ${getHrDocumentDisplayName(document)}`}</span>
          </div>
          <button aria-label="Fermer" className="hr-icon-button" disabled={isSaving} onClick={onClose} type="button">
            <X aria-hidden="true" size={18} />
          </button>
        </div>

        <div className="hr-renewal-body">
          <label className="hr-edit-field">
            Nouveau document
            <input
              accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.txt"
              disabled={isSaving}
              onChange={(event) => setFile(event.currentTarget.files?.[0] || null)}
              type="file"
            />
          </label>
          <DocumentExpiryFields disabled={isSaving} label="Nouvelle date d'echeance" noExpiry={noExpiry}
            onNoExpiryChange={(value) => { setNoExpiry(value); if (value) setDueDate(''); }}
            onChange={setDueDate} value={dueDate} />
          <label className="hr-edit-field">
            Nom genere
            <input readOnly value={generatedFileName} />
          </label>

          {isMedicalVisit ? (
            <MedicalOptionsFields
              disabled={isSaving}
              idPrefix={`renew-medical-${document.id}`}
              onChange={setMedicalForm}
              value={medicalForm}
            />
          ) : null}
        </div>

        {formError ? <p className="form-error">{formError}</p> : null}

        <footer className="hr-dialog-footer">
          <button disabled={isSaving} onClick={onClose} type="button">
            Annuler
          </button>
          <button disabled={isSaving} type="submit">
            <Upload aria-hidden="true" size={16} />
            {isSaving ? 'Chargement...' : 'Renouveler'}
          </button>
        </footer>
      </form>
    </div>
  );
}

function CreatePersonDialog({
  canManageContracts,
  form,
  isSaving,
  onClose,
  onOpenPerson,
  onSubmit,
  onUpdate: updateValue,
  people,
}: {
  canManageContracts: boolean;
  form: PersonFormState;
  isSaving: boolean;
  onClose: () => void;
  onOpenPerson: (person: PersonRecord) => void;
  onSubmit: () => Promise<void>;
  onUpdate: (key: keyof PersonFormState, value: string) => void;
  people: PersonRecord[];
}) {
  const [activeSectionKey, setActiveSectionKey] = useState<HrDetailsSectionKey>('identity');
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [submitted, setSubmitted] = useState(false);
  const [saveError, setSaveError] = useState<CreationIssue | null>(null);
  const [matches, setMatches] = useState<PersonRecord[]>([]);
  const feedbackRef = useRef<HTMLDivElement>(null);
  const [focusRequest, setFocusRequest] = useState<{ field?: keyof PersonFormState }>({ field: 'firstName' });
  const enimClassification = getHrEnimClassification(form.functionLabel);
  const issues = saveError ? [saveError] : submitted ? personCreationIssues(form) : [];
  const invalid = (field: keyof PersonFormState) => issues.some(issue => issue.field === field);

  useEffect(() => {
    const target = focusRequest.field
      ? formRef.current?.elements.namedItem(focusRequest.field)
      : feedbackRef.current;
    if (target instanceof HTMLElement) target.focus();
  }, [focusRequest]);

  function showIssue(issue: CreationIssue) {
    if (issue.field) {
      setActiveSectionKey(issue.field === 'hiredOn' || issue.field === 'departedOn' ? 'contract' : 'identity');
    }
    setFocusRequest(issue);
  }

  function onUpdate(key: keyof PersonFormState, value: string) {
    setMatches([]);
    setSaveError(null);
    updateValue(key, value);
  }

  async function save(confirmNamesake = false) {
    if (isSaving) return;
    setSubmitted(true);
    setSaveError(null);
    const [firstIssue] = personCreationIssues(form);
    if (firstIssue) {
      showIssue(firstIssue);
      return;
    }

    if (!confirmNamesake) {
      const nameKey = (name: string) => normalizeSearch(name.trim()).replace(/\s+/g, ' ');
      const existing = people.filter(person => nameKey(person.firstName) === nameKey(form.firstName)
        && nameKey(person.lastName) === nameKey(form.lastName));
      if (existing.length) {
        setMatches(existing);
        setFocusRequest({});
        return;
      }
    }
    setMatches([]);
    try {
      await onSubmit();
    } catch (error) {
      const issue = personCreationError(error);
      setSaveError(issue);
      showIssue(issue);
    }
  }

  function renderActiveSection() {
    switch (activeSectionKey) {
      case 'identity':
        return (
          <section>
            <h3>Identité et poste</h3>
            <DetailsGrid isEditing>
              <EditableField field="firstName" form={form} label="Prénom" invalid={invalid('firstName')} onUpdate={onUpdate} required />
              <EditableField field="lastName" form={form} label="Nom" invalid={invalid('lastName')} onUpdate={onUpdate} required />
              <EditableField field="birthDate" form={form} label="Date naissance" onUpdate={onUpdate} type="date" />
              <EditableField field="birthPlace" form={form} label="Lieu naissance" onUpdate={onUpdate} />
              <label className="hr-edit-field">
                Fonction
                <input
                  list="hr-create-function-options"
                  onChange={(event) => onUpdate('functionLabel', event.target.value)}
                  value={form.functionLabel}
                />
                <datalist id="hr-create-function-options">
                  {HR_PRIMARY_FUNCTIONS.map((option) => (
                    <option key={option} value={option} />
                  ))}
                </datalist>
              </label>
              <EditableField field="gradeLabel" form={form} label="Grade" onUpdate={onUpdate} />
              <EditableField
                field="roleLabel"
                form={form}
                label="Rôle"
                onUpdate={onUpdate}
                options={['Navigant', 'Sédentaire', 'Stagiaire']}
              />
              <EditableField field="registerLabel" form={form} label="Registre" onUpdate={onUpdate} options={['RIF', 'ENIM']} />
              <EditableField field="sex" form={form} label="Sexe" onUpdate={onUpdate} options={['Femme', 'Homme', 'Autre']} />
              <EditableField field="sailorNumber" form={form} label="Numéro de marin" invalid={invalid('sailorNumber')} onUpdate={onUpdate} />
              <EditableField field="employeeNumber" form={form} label="Matricule" invalid={invalid('employeeNumber')} onUpdate={onUpdate} />
              <EditableField field="email" form={form} label="Email" invalid={invalid('email')} onUpdate={onUpdate} type="email" />
            </DetailsGrid>
          </section>
        );
      case 'contract':
        if (!canManageContracts) return null;
        return (
          <section>
            <h3>Données contractuelles</h3>
            <DetailsGrid isEditing>
              <ReadonlyField label="Code Fonction ENIM" value={enimClassification.functionCode} />
              <ReadonlyField label="Catégorie" value={enimClassification.category?.toString() || ''} />
              <EditableField
                field="contractType"
                form={form}
                label="Type de contrat"
                onUpdate={onUpdate}
                options={['CDI', 'CDD', 'Intérim', 'Alternance', 'Stage', 'Prestataire']}
              />
              <EditableField field="hiredOn" form={form} label="Date embauche" invalid={invalid('hiredOn')} onUpdate={onUpdate} type="date" />
              <EditableField field="departedOn" form={form} label="Date départ" invalid={invalid('departedOn')} onUpdate={onUpdate} type="date" />
              <EditableField
                emptyOptionLabel="Non renseigné"
                field="departureReason"
                form={form}
                label="Cause départ"
                onUpdate={onUpdate}
                options={DEPARTURE_REASON_OPTIONS}
              />
            </DetailsGrid>
          </section>
        );
      case 'contact':
        return (
          <section>
            <h3>Coordonnées</h3>
            <DetailsGrid isEditing>
              <EditableField field="postalAddress" form={form} label="Adresse postale" multiline onUpdate={onUpdate} />
              <EditableField field="phone" form={form} label="Téléphone" onUpdate={onUpdate} />
            </DetailsGrid>
          </section>
        );
      case 'emergency':
        return (
          <section>
            <h3>Contact urgence</h3>
            <DetailsGrid isEditing>
              <EditableField field="emergencyContactName" form={form} label="Contact" onUpdate={onUpdate} />
              <EditableField field="emergencyContactRelationship" form={form} label="Lien parenté" onUpdate={onUpdate} />
              <EditableField field="emergencyContactPhone" form={form} label="Téléphone urgence" onUpdate={onUpdate} />
              <EditableField field="emergencyContactAddress" form={form} label="Adresse urgence" multiline onUpdate={onUpdate} />
            </DetailsGrid>
          </section>
        );
      case 'administrative':
        return (
          <section>
            <h3>Documents administratifs</h3>
            <DetailsGrid isEditing>
              <EditableField
                field="identityDocumentType"
                form={form}
                label="Type document identité"
                onUpdate={onUpdate}
                options={['Carte nationale d’identité', 'Passeport', 'Titre de séjour', 'Livret maritime']}
              />
              <EditableField field="identityDocumentNumber" form={form} label="Numéro document identité" onUpdate={onUpdate} />
            </DetailsGrid>
          </section>
        );
      case 'health':
        return (
          <section>
            <h3>Santé et habilitations</h3>
            <DetailsGrid isEditing>
              <EditableField field="deckCertificateLabel" form={form} label="Brevet Pont" onUpdate={onUpdate} />
              <EditableField field="engineCertificateLabel" form={form} label="Brevet Machine" onUpdate={onUpdate} />
              <EditableField field="craneInductionOn" form={form} label="Induction grutage" onUpdate={onUpdate} type="date" />
              <EditableField field="craneTrainingOn" form={form} label="Formation grutage" onUpdate={onUpdate} type="date" />
            </DetailsGrid>
          </section>
        );
      case 'clothing':
        return (
          <section>
            <h3>Tenues et mensurations</h3>
            <DetailsGrid isEditing>
              <EditableField field="coverallSize" form={form} label="Combinaison" onUpdate={onUpdate} />
              <EditableField field="pantsSize" form={form} label="Pantalon" onUpdate={onUpdate} />
              <EditableField field="jacketSize" form={form} label="Veste" onUpdate={onUpdate} />
              <EditableField field="shoeSize" form={form} label="Pointure" onUpdate={onUpdate} />
              <EditableField field="weightKg" form={form} label="Poids" onUpdate={onUpdate} />
              <EditableField field="waistSize" form={form} label="Tour de taille" onUpdate={onUpdate} />
              <EditableField field="chestSize" form={form} label="Poitrine" onUpdate={onUpdate} />
              <EditableField field="fullHeightSize" form={form} label="Taille totale" onUpdate={onUpdate} />
              <EditableField field="inseamSize" form={form} label="Entrejambe" onUpdate={onUpdate} />
              <EditableField field="hipSize" form={form} label="Tour de hanche" onUpdate={onUpdate} />
            </DetailsGrid>
          </section>
        );
      case 'signature':
        return (
          <section>
            <h3>Signature numérisée</h3>
            <div className="hr-create-documents-note">
              <FileSignature aria-hidden="true" size={22} />
              <div>
                <strong>Signature à ajouter après création</strong>
                <p>Enregistrez d’abord le collaborateur, puis importez ou dessinez sa signature PNG depuis sa fiche RH.</p>
              </div>
            </div>
          </section>
        );
      case 'annualReviews':
        return (
          <section>
            <h3>Entretien Annuel</h3>
            <div className="hr-create-documents-note">
              <FileText aria-hidden="true" size={22} />
              <div>
                <strong>Rapports ajoutés après signature</strong>
                <p>Les rapports d’entretien signés seront automatiquement classés ici avec leur année.</p>
              </div>
            </div>
          </section>
        );
      case 'documents':
        return (
          <section>
            <h3>Documents</h3>
            <div className="hr-create-documents-note">
              <FileText aria-hidden="true" size={22} />
              <div>
                <strong>Documents à rattacher après création</strong>
                <p>
                  Enregistrez d’abord le collaborateur. Les fichiers pourront ensuite être ajoutés dans sa fiche RH et seront
                  stockés dans Supabase avec son identifiant.
                </p>
              </div>
            </div>
          </section>
        );
      default:
        return null;
    }
  }

  return (
    <AppDialog title="Nouveau collaborateur" eyebrow="Fiche RH" size="xl" isBusy={isSaving}
      icon={<UserPlus size={20} aria-hidden="true" />} onClose={onClose}
      description={issues.length > 0
        ? <div role="alert" ref={feedbackRef} tabIndex={-1} className="hr-create-feedback">
            <AlertTriangle size={18} aria-hidden="true" />
            <span>{issues.map(issue => issue.message).join(' ')}</span>
          </div>
        : <>Seuls le <strong>prénom</strong> et le <strong>nom</strong> sont obligatoires.
            {' '}Sans date d’embauche, la fiche reste accessible dans «&nbsp;Tous&nbsp;».</>}
      footer={<div className="app-dialog__actions">
        <button className="sp-button sp-button--secondary" disabled={isSaving} onClick={onClose} type="button">Annuler</button>
        <button className="sp-button sp-button--primary" disabled={isSaving} form={formId} type="submit">
          {isSaving ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      </div>}
    >
      <form className="hr-create-dialog" id={formId} ref={formRef} noValidate
        onSubmit={event => { event.preventDefault(); void save(); }}>
        <nav aria-label="Sections nouvelle fiche RH" className="hr-profile-tabs hr-create-section-tabs">
          {HR_DETAILS_SECTIONS.filter((section) => section.key !== 'contract' || canManageContracts).map((section) => (
            <button
              aria-current={activeSectionKey === section.key ? 'page' : undefined}
              aria-label={section.label}
              className={activeSectionKey === section.key ? 'is-active' : ''}
              key={section.key}
              onClick={() => setActiveSectionKey(section.key)}
              type="button"
            >
              <ProfileTabIcon tabKey={section.key} />
              <span>{getProfileSectionLabel(section.key)}</span>
            </button>
          ))}
        </nav>
        {matches.length > 0 && <div role="alert" ref={feedbackRef} tabIndex={-1} className="hr-create-matches">
          <strong>Une fiche porte déjà ce prénom et ce nom.</strong>
          {matches.map(person => <button key={person.id} type="button" className="sp-button sp-button--secondary"
            onClick={() => onOpenPerson(person)}>
            Ouvrir la fiche de {formatPersonName(person)}{matches.length > 1 ? ` · n° ${person.id}` : ''}
          </button>)}
          <button type="button" className="sp-button sp-button--secondary" onClick={() => void save(true)}>
            Créer un homonyme
          </button>
        </div>}
        <fieldset className="hr-create-dialog-content" disabled={isSaving}>{renderActiveSection()}</fieldset>
      </form>
    </AppDialog>
  );
}

const PRIVATE_CONTRACT_FIELDS = ['socialSecurityNumber', 'grossMonthlySalary', 'vesselNames', 'collectiveAgreement', 'salaryGridRowId', 'annualGrossSalary', 'salaryGridRevision', 'endDate'] as const;

function formatHrSalaryAmount(value?: string): string {
  if (!value) return '';
  const amount = parseEmploymentContractSalary(value);
  return Number.isFinite(amount) ? new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(amount) : value;
}

function profileContractDetails(person: PersonRecord, input: Record<string, unknown> | null = null): Partial<EmploymentContractDetails> {
  const draft = createEmploymentContractDraft(person);
  return {
    socialSecurityNumber: '', grossMonthlySalary: '', vesselNames: '', collectiveAgreement: draft.collectiveAgreement,
    salaryGridRowId: '', annualGrossSalary: '', salaryGridRevision: '', endDate: '',
    ...Object.fromEntries(Object.entries(input || {}).filter(([, value]) => typeof value === 'string')),
  };
}

function personWithContractDateDraft(person: PersonRecord, form: UpdatePersonDetailsInput): PersonRecord {
  const periods = getPersonEmploymentPeriods(person);
  const latest = periods.at(-1);
  const drafted = { ...(latest || { contractType: person.contractType, departureReason: person.departureReason }),
    hiredOn: form.hiredOn, departedOn: form.departedOn };
  return { ...person, hiredOn: form.hiredOn, departedOn: form.departedOn,
    employmentPeriods: [...periods.slice(0, -1), drafted] };
}

function PersonDetailsPanel({
  canManageContracts,
  salaryGridRefresh,
  initialSectionKey,
  canClose,
  canDelete,
  canEdit,
  canCreateDocument,
  canManageSignature,
  onPhotoChanged,
  canEditAnnualReviewDueDate,
  client,
  documents,
  documentTypes,
  isManager,
  isSaving,
  missingCount,
  onClose,
  onDocumentCreate,
  onDocumentOpen,
  onDocumentRenew,
  onDocumentEdit,
  onDocumentDelete,
  onAnnualReviewDueDate,
  onDocumentSelect,
  onDelete,
  onSave,
  onEmploymentSaved,
  person,
  renewalCount,
  selectedDocumentIds,
  urgentCount,
  visibleSectionKeys,
}: {
  canManageContracts: boolean;
  salaryGridRefresh: number;
  initialSectionKey?: HrDetailsSectionKey;
  canClose: boolean;
  canDelete: boolean;
  canEdit: boolean;
  canCreateDocument: boolean;
  canManageSignature: boolean;
  onPhotoChanged: PersonPhotoChanged;
  canEditAnnualReviewDueDate: boolean;
  client: SupabaseClient;
  documents: HrDocumentRecord[];
  documentTypes: HrDocumentTypeOption[];
  isManager: boolean;
  isSaving: boolean;
  missingCount: number;
  onClose: () => void;
  onDocumentCreate: () => void;
  onDocumentOpen: (document: HrDocumentRecord) => void;
  onDocumentRenew: (document: HrDocumentRecord) => void;
  onDocumentEdit: (document: HrDocumentRecord) => void;
  onDocumentDelete: (document: HrDocumentRecord) => void;
  onAnnualReviewDueDate: (document: HrDocumentRecord, dueOn: string) => Promise<void>;
  onDocumentSelect: (documentId: number) => void;
  onDelete: () => Promise<void>;
  onSave: (
    personId: number,
    input: UpdatePersonDetailsInput,
    medicalUpdates: MedicalDocumentUpdate[],
  ) => Promise<void>;
  onEmploymentSaved: (person: PersonRecord) => void;
  person: PersonRecord;
  renewalCount: number;
  selectedDocumentIds: Set<number>;
  urgentCount: number;
  visibleSectionKeys: Set<HrDetailsSectionKey>;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [isActionsOpen, setIsActionsOpen] = useState(false);
  const [actionsPosition, setActionsPosition] = useState<AppContextMenuPosition>({ x: 0, y: 0 });
  const actionsButtonRef = useRef<HTMLButtonElement>(null);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const closeActions = useCallback(() => {
    setIsActionsOpen(false);
    actionsButtonRef.current?.focus();
  }, []);
  const [form, setForm] = useState<UpdatePersonDetailsInput>(() => buildPersonDetailsForm(person));
  const [contractDetails, setContractDetails] = useState<Partial<EmploymentContractDetails>>(() => profileContractDetails(person));
  const [contractDetailsDraft, setContractDetailsDraft] = useState<Partial<EmploymentContractDetails>>(() => profileContractDetails(person));
  const [contractDetailsLoading, setContractDetailsLoading] = useState(canManageContracts);
  const [contractDetailsError, setContractDetailsError] = useState('');
  const [contractDetailsUnavailable, setContractDetailsUnavailable] = useState(false);
  const [contractDetailsRevision, setContractDetailsRevision] = useState(0);
  const [isPrivateSaving, setIsPrivateSaving] = useState(false);
  // A successful public-profile save can rerender before its private patch.
  // Keep this submission's draft until both writes succeed or it is cancelled.
  const preservedContractDraft = useRef<{ personId: number; saved: boolean } | null>(null);
  const [salaryGrid, setSalaryGrid] = useState<HrSalaryGrid | null>(null);
  const [salaryGridError, setSalaryGridError] = useState('');
  const [salaryGridRevision, setSalaryGridRevision] = useState(0);
  const isProfileSaving = isSaving || isPrivateSaving;
  const [medicalForms, setMedicalForms] = useState<Record<number, MedicalDetailsForm>>(() =>
    buildMedicalDetailsForms(documents),
  );
  const formEnimClassification = getHrEnimClassification(form.functionLabel);
  const storedEnimClassification = {
    functionCode: person.enimFunctionCode || getHrEnimClassification(person.functionLabel).functionCode,
    category: person.enimCategory ?? getHrEnimClassification(person.functionLabel).category,
  };
  const availableSections = HR_PROFILE_SECTIONS.filter((section) => visibleSectionKeys.has(section.key));
  const profileMain = useRef<HTMLElement>(null);
  const sectionNav = useRef<HTMLElement>(null);
  const profileFormId = useId();
  const [activeSectionKey, setActiveSectionKey] = useState<HrDetailsSectionKey>(() =>
    initialSectionKey && visibleSectionKeys.has(initialSectionKey) ? initialSectionKey : availableSections[0]?.key || 'identity');

  useEffect(() => {
    const nav = sectionNav.current;
    const tab = nav?.querySelector<HTMLButtonElement>('[aria-current="page"]');
    if (!nav || !tab) return;
    // Reveal the selection within the navigation without moving the whole employee file.
    const reveal = () => {
      const bounds = nav.getBoundingClientRect();
      const item = tab.getBoundingClientRect();
      if (item.left < bounds.left) nav.scrollLeft += item.left - bounds.left;
      else if (item.right > bounds.right) nav.scrollLeft += item.right - bounds.right;
      if (item.top < bounds.top) nav.scrollTop += item.top - bounds.top;
      else if (item.bottom > bounds.bottom) nav.scrollTop += item.bottom - bounds.bottom;
    };
    reveal();
    if (activeSectionKey === 'actions') {
      profileMain.current?.querySelector('.hr-actions__heading')?.scrollIntoView?.({ block: 'center' });
    }
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(reveal);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [activeSectionKey]);

  useEffect(() => {
    if (preservedContractDraft.current?.personId === person.id) return;
    preservedContractDraft.current = null;
    setForm(buildPersonDetailsForm(person));
    setActiveSectionKey(initialSectionKey && visibleSectionKeys.has(initialSectionKey) ? initialSectionKey : availableSections[0]?.key || 'identity');
    setIsEditing(false);
    setIsActionsOpen(false);
    setIsSheetOpen(false);
  }, [person, initialSectionKey]);

  useEffect(() => {
    if (!visibleSectionKeys.has(activeSectionKey) && availableSections[0]) {
      setActiveSectionKey(availableSections[0].key);
    }
  }, [activeSectionKey, availableSections, visibleSectionKeys]);

  useEffect(() => {
    setMedicalForms(buildMedicalDetailsForms(documents));
  }, [documents]);

  useEffect(() => {
    if (preservedContractDraft.current?.personId === person.id) {
      if (!preservedContractDraft.current.saved) return;
      preservedContractDraft.current = null;
    }
    let active = true;
    const empty = profileContractDetails(person);
    setContractDetails(empty); setContractDetailsDraft(empty); setContractDetailsError(''); setContractDetailsUnavailable(false);
    if (!canManageContracts) { setContractDetailsLoading(false); return; }
    setContractDetailsLoading(true);
    loadEmploymentContractDetails(client, person.id)
      .then((input) => { if (active) {
        const loaded = profileContractDetails(person, input);
        setContractDetails(loaded); setContractDetailsDraft(loaded);
      } })
      .catch(() => { if (active) { setContractDetailsUnavailable(true); setContractDetailsError('Impossible de charger les données confidentielles de la fiche RH.'); } })
      .finally(() => { if (active) setContractDetailsLoading(false); });
    return () => { active = false; };
  }, [client, person, canManageContracts, contractDetailsRevision]);

  useEffect(() => {
    let active = true;
    setSalaryGrid(null); setSalaryGridError('');
    if (!canManageContracts || activeSectionKey !== 'contract') return;
    loadHrSalaryGrid(client).then((grid) => { if (active) setSalaryGrid(grid); })
      .catch(() => { if (active) setSalaryGridError('Impossible de charger la grille de salaires.'); });
    return () => { active = false; };
  }, [client, canManageContracts, salaryGridRevision, activeSectionKey, salaryGridRefresh]);

  function selectSalaryPosition(rowId: string) {
    const row = salaryGrid?.rows.find((item) => item.id === rowId && item.active);
    if (!row || !salaryGrid) return;
    const salary = calculateEmploymentSalary(personWithContractDateDraft(person, form), row, getParisDateKey());
    setContractDetailsDraft((values) => ({ ...values, salaryGridRowId: row.id,
      grossMonthlySalary: salary.grossMonthlySalary, annualGrossSalary: salary.annualGrossSalary,
      salaryGridRevision: String(salaryGrid.revision), collectiveAgreement: salaryGridConventionLabel(row) }));
  }

  function withCurrentSalaryGrid(values: Partial<EmploymentContractDetails>, salaryPerson = person): Partial<EmploymentContractDetails> {
    const row = salaryGrid?.rows.find((item) => item.id === values.salaryGridRowId && item.active);
    if (!row || !salaryGrid) return values;
    const salary = calculateEmploymentSalary(salaryPerson, row, getParisDateKey());
    return { ...values, grossMonthlySalary: salary.grossMonthlySalary,
      annualGrossSalary: salary.annualGrossSalary, salaryGridRevision: String(salaryGrid.revision) };
  }
  const currentContractDetails = withCurrentSalaryGrid(contractDetails);
  const contractDateDraftPerson = personWithContractDateDraft(person, form);
  const currentContractDetailsDraft = withCurrentSalaryGrid(contractDetailsDraft, contractDateDraftPerson);
  const contractSalaryReady = Boolean(salaryGrid?.rows.some((row) => row.id === contractDetails.salaryGridRowId && row.active));
  const displayedContractDetails = isEditing ? contractDetailsDraft : contractDetails;
  const displayedSalaryPerson = isEditing ? contractDateDraftPerson : person;
  const displayedSalaryRow = salaryGrid?.rows.find((row) => row.id === displayedContractDetails.salaryGridRowId && row.active);
  const displayedSalary = displayedSalaryRow ? calculateEmploymentSalary(displayedSalaryPerson, displayedSalaryRow, getParisDateKey()) : null;
  const displayedSeniority = calculateEmploymentSeniority(getPersonEmploymentPeriods(displayedSalaryPerson), getParisDateKey());
  const seniorityRateLabel = `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(displayedSeniority.seniorityRatePercent)} %`;
  function currentSalaryLabel(value?: string): string {
    if (contractDetailsUnavailable || salaryGridError) return 'Indisponible';
    if (contractDetailsLoading || !salaryGrid) return 'Chargement…';
    if (!displayedSalaryRow) return 'Indisponible';
    return formatHrSalaryAmount(value) || 'Indisponible';
  }

  function privateContractField(key: typeof PRIVATE_CONTRACT_FIELDS[number], label: string, multiline = false) {
    if (!canManageContracts) return null;
    if (key === 'vesselNames' && isEditing) return <EmploymentContractVesselSelect client={client}
      value={contractDetailsDraft.vesselNames || ''} disabled={contractDetailsLoading || contractDetailsUnavailable || isProfileSaving}
      onChange={(value) => setContractDetailsDraft((values) => ({ ...values, vesselNames: value }))} />;
    return isEditing ? <label className="hr-edit-field">
      {label}
      {multiline ? <textarea value={contractDetailsDraft[key] || ''} maxLength={1200} rows={2}
        disabled={contractDetailsLoading || contractDetailsUnavailable || isProfileSaving}
        onChange={(event) => setContractDetailsDraft((values) => ({ ...values, [key]: event.target.value }))} />
        : <input type="text" inputMode={key === 'grossMonthlySalary' ? 'decimal' : undefined} autoComplete="off"
          maxLength={key === 'socialSecurityNumber' ? 30 : 240} value={contractDetailsDraft[key] || ''}
          disabled={contractDetailsLoading || contractDetailsUnavailable || isProfileSaving}
          onChange={(event) => setContractDetailsDraft((values) => ({ ...values, [key]: event.target.value }))} />}
    </label> : <FieldValue label={label} value={contractDetailsLoading ? 'Chargement…' : contractDetailsError ? 'Indisponible' : contractDetails[key] || ''} />;
  }

  function updateFormValue(key: keyof UpdatePersonDetailsInput, value: string) {
    setForm((currentForm) => ({
      ...currentForm,
      [key]: value,
    }));
  }

  function updateMedicalForm(documentId: number, value: MedicalDetailsForm) {
    setMedicalForms((currentForms) => ({
      ...currentForms,
      [documentId]: value,
    }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isEditing || isProfileSaving) return;

    const medicalUpdates = documents.flatMap((document) => {
      const medicalForm = medicalForms[document.id];

      if (!medicalForm || !medicalDetailsHaveChanged(document, medicalForm)) {
        return [];
      }

      return [{ documentId: document.id, ...medicalDetailsInput(medicalForm) }];
    });

    const patch = Object.fromEntries(PRIVATE_CONTRACT_FIELDS.flatMap((key) =>
      currentContractDetailsDraft[key] !== contractDetails[key] ? [[key, (currentContractDetailsDraft[key] || '').trim()]] : []));
    const hasPrivatePatch = canManageContracts && Object.keys(patch).length > 0;
    if (canManageContracts && (form.hiredOn !== person.hiredOn || form.departedOn !== person.departedOn)) {
      const periodsError = validateEmploymentPeriods(contractDateDraftPerson.employmentPeriods || []);
      if (periodsError) {
        setContractDetailsError(periodsError);
        setActiveSectionKey('contract');
        return;
      }
    }
    const salary = patch.grossMonthlySalary;
    if (hasPrivatePatch && salary && (!Number.isFinite(parseEmploymentContractSalary(salary)) || parseEmploymentContractSalary(salary) <= 0)) {
      setContractDetailsError('Le salaire brut doit être un montant positif avec deux décimales au maximum.');
      return;
    }

    let personSaved = false;
    try {
      if (hasPrivatePatch) {
        preservedContractDraft.current = { personId: person.id, saved: false };
        setIsPrivateSaving(true);
      }
      await onSave(person.id, form, medicalUpdates);
      personSaved = true;
      if (hasPrivatePatch) {
        await saveEmploymentContractDetails(client, person.id, patch);
        setContractDetails((values) => ({ ...values, ...patch }));
        setContractDetailsDraft((values) => ({ ...values, ...patch }));
        preservedContractDraft.current = { personId: person.id, saved: true };
        setContractDetailsRevision((value) => value + 1);
      }
      setContractDetailsError('');
      setIsEditing(false);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Impossible d’enregistrer les données de la fiche RH.';
      setContractDetailsError(personSaved ? `La fiche est enregistrée, mais les données contractuelles restent à enregistrer : ${message}` : message);
      // The page-level notice already tells the user why the save failed.
    } finally {
      setIsPrivateSaving(false);
    }
  }

  function renderActiveSection() {
    switch (activeSectionKey) {
      case 'identity':
        return (
          <section className="hr-profile-identity-section">
            {isManager && <PersonPhotoField key={person.id} client={client} person={person} onChanged={onPhotoChanged} />}
            <div className="hr-profile-field-group is-card">
              <h4>Identification interne</h4>
              <DetailsGrid isEditing={isEditing}>
                {isEditing ? (
                  <>
                    <EditableField field="employeeNumber" form={form} label="Matricule" onUpdate={updateFormValue} />
                    <EditableField field="sailorNumber" form={form} label="Numéro de marin" onUpdate={updateFormValue} />
                    <EditableField field="firstName" form={form} label="Prénom" onUpdate={updateFormValue} />
                    <EditableField field="lastName" form={form} label="Nom" onUpdate={updateFormValue} />
                    <EditableField field="birthDate" form={form} label="Date naissance" onUpdate={updateFormValue} type="date" />
                    <EditableField field="birthPlace" form={form} label="Lieu naissance" onUpdate={updateFormValue} />
                  </>
                ) : (
                  <>
                    <FieldValue label="Matricule" value={person.employeeNumber} />
                    <FieldValue label="Numéro de marin" value={person.sailorNumber} />
                    <FieldValue label="Prénom" value={person.firstName} />
                    <FieldValue label="Nom" value={person.lastName} />
                    <FieldValue label="Date naissance" value={person.birthDate} />
                    <FieldValue label="Lieu naissance" value={person.birthPlace} />
                  </>
                )}
                {privateContractField('socialSecurityNumber', 'Numéro de sécurité sociale')}
              </DetailsGrid>
            </div>

            <div className="hr-profile-field-group">
              <h4>Poste & classification</h4>
              <DetailsGrid isEditing={isEditing}>
                {isEditing ? (
                  <>
                    <EditableField
                      field="functionLabel"
                      form={form}
                      label="Fonction"
                      onUpdate={updateFormValue}
                      options={[...HR_PRIMARY_FUNCTIONS]}
                    />
                    <EditableField field="gradeLabel" form={form} label="Grade" onUpdate={updateFormValue} />
                    <EditableField
                      field="roleLabel"
                      form={form}
                      label="Rôle"
                      onUpdate={updateFormValue}
                      options={['Navigant', 'Sédentaire', 'Stagiaire']}
                    />
                    <EditableField
                      field="registerLabel"
                      form={form}
                      label="Registre"
                      onUpdate={updateFormValue}
                      options={['RIF', 'ENIM']}
                    />
                    <EditableField
                      field="sex"
                      form={form}
                      label="Sexe"
                      onUpdate={updateFormValue}
                      options={['Femme', 'Homme', 'Autre']}
                    />
                    <EditableField field="email" form={form} label="Email" onUpdate={updateFormValue} type="email" />
                  </>
                ) : (
                  <>
                    <FieldValue label="Fonction" value={normalizeHrFunctionLabel(person.functionLabel)} />
                    <FieldValue label="Grade" value={person.gradeLabel} />
                    <FieldValue label="Rôle" value={person.roleLabel} />
                    <FieldValue label="Registre" value={person.registerLabel} />
                    <FieldValue label="Sexe" value={person.sex} />
                    <FieldValue label="Email" value={person.email} />
                  </>
                )}
              </DetailsGrid>
            </div>

            <aside className="hr-profile-format-note">
              <strong>Matricule au format texte</strong>
              <p>La valeur est affichée et éditée sans conversion numérique afin de conserver tous les zéros initiaux.</p>
            </aside>
          </section>
        );
      case 'contract':
        if (!canManageContracts) return null;
        return (
          <section>
            <h3>Données contractuelles</h3>
            <DetailsGrid isEditing={isEditing}>
              {isEditing ? (
                <>
                  <ReadonlyField label="Code Fonction ENIM" value={formEnimClassification.functionCode} />
                  <ReadonlyField label="Catégorie" value={formEnimClassification.category?.toString() || ''} />
                  <EditableField
                    field="contractType"
                    form={form}
                    label="Type de contrat"
                    onUpdate={updateFormValue}
                    options={['CDI', 'CDD', 'Intérim', 'Alternance', 'Stage', 'Prestataire']}
                  />
                  <EditableField field="hiredOn" form={form} label="Date embauche" onUpdate={updateFormValue} type="date" />
                  <EditableField field="departedOn" form={form} label="Date depart" onUpdate={updateFormValue} type="date" />
                  <EditableField
                    emptyOptionLabel="Non renseigné"
                    field="departureReason"
                    form={form}
                    label="Cause depart"
                    onUpdate={updateFormValue}
                    options={DEPARTURE_REASON_OPTIONS}
                  />
                </>
              ) : (
                <>
                  <FieldValue label="Code Fonction ENIM" value={storedEnimClassification.functionCode} />
                  <FieldValue label="Catégorie" value={storedEnimClassification.category?.toString() || ''} />
                  <FieldValue label="Type de contrat" value={person.contractType} />
                  <FieldValue label="Date embauche" value={person.hiredOn} />
                  <FieldValue label="Date depart" value={person.departedOn} />
                  <FieldValue label="Cause depart" value={person.departureReason} />
                </>
              )}
              {isEditing ? <label className="hr-edit-field">Poste de la grille de salaires
                <select value={contractDetailsDraft.salaryGridRowId || ''} disabled={!salaryGrid || isProfileSaving || contractDetailsLoading || contractDetailsUnavailable}
                  onChange={(event) => selectSalaryPosition(event.target.value)}>
                  <option value="">Choisir un poste</option>
                  {contractDetailsDraft.salaryGridRowId && !salaryGrid?.rows.some((row) => row.id === contractDetailsDraft.salaryGridRowId && row.active)
                    ? <option value={contractDetailsDraft.salaryGridRowId}>Poste enregistré, retiré de la grille</option> : null}
                  {salaryGrid?.rows.filter((row) => row.active).map((row) => <option key={row.id} value={row.id}>{row.positionLabel}</option>)}
                </select>
              </label> : <FieldValue label="Poste de la grille de salaires"
                value={salaryGrid?.rows.find((row) => row.id === contractDetails.salaryGridRowId)?.positionLabel || ''} />}
              <FieldValue label="Annuel brut de la grille (€)" value={currentSalaryLabel(displayedSalary?.annualBaseSalary)} />
              <FieldValue label="Taux d’ancienneté applicable" value={seniorityRateLabel} />
              <FieldValue label="Salaire annuel brut avec ancienneté (€)" value={currentSalaryLabel(displayedSalary?.annualGrossSalary)} />
              <FieldValue label="Salaire brut (€ / mois)" value={currentSalaryLabel(displayedSalary?.grossMonthlySalary)} />
              {privateContractField('vesselNames', 'Navire(s) d’affectation', true)}
              {privateContractField('collectiveAgreement', 'Convention collective applicable', true)}
            </DetailsGrid>
            <p className="hr-contract-help">L’annuel brut de la grille est majoré selon les périodes travaillées cumulées. Le salaire mensuel correspond à cet annuel ÷ 12, arrondi à l’euro supérieur.</p>
            {salaryGridError ? <div><p className="form-error" role="alert">{salaryGridError}</p><button className="sp-button sp-button--secondary"
              type="button" onClick={() => setSalaryGridRevision((value) => value + 1)}>Recharger la grille</button></div> : null}
            {!salaryGrid && !salaryGridError ? <p className="hr-contract-help" role="status">Chargement de la grille de salaires…</p> : null}
            {salaryGrid && !contractSalaryReady && !isEditing ? <p className="hr-contract-help">Choisissez un poste actif dans la grille de salaires en modifiant la fiche, puis enregistrez-la avant de générer le contrat.</p> : null}
            <EmploymentPeriodsPanel key={`${person.id}-${isEditing}`} client={client} person={person} canEdit={isManager && !isEditing} onSaved={onEmploymentSaved} />
            {(isEditing ? form.contractType : person.contractType).toUpperCase() === 'CDD' ? isEditing
              ? <EmploymentContractDurationFields key={`${person.id}-${form.hiredOn}-${contractDetailsLoading}`} startDate={form.hiredOn} endDate={contractDetailsDraft.endDate || ''}
                disabled={isProfileSaving || contractDetailsLoading || contractDetailsUnavailable} onChange={(endDate) => setContractDetailsDraft(values => ({ ...values, endDate }))} />
              : <FieldValue label="Date de fin du CDD" value={currentContractDetails.endDate || ''} /> : null}
            <p className="hr-contract-help">La création du PDF se fait depuis « Générer le contrat » dans la barre de commandes.</p>
          </section>
        );
      case 'contact':
        return (
          <section>
            <h3>Coordonnees</h3>
            <DetailsGrid isEditing={isEditing}>
              {isEditing ? (
                <>
                  <EditableField
                    field="postalAddress"
                    form={form}
                    label="Adresse postale"
                    multiline
                    onUpdate={updateFormValue}
                  />
                  <EditableField field="phone" form={form} label="Telephone" onUpdate={updateFormValue} />
                </>
              ) : (
                <>
                  <FieldValue label="Adresse postale" value={person.postalAddress} />
                  <FieldValue label="Telephone" value={person.phone} />
                </>
              )}
            </DetailsGrid>
          </section>
        );
      case 'emergency':
        return (
          <section>
            <h3>Contact urgence</h3>
            <DetailsGrid isEditing={isEditing}>
              {isEditing ? (
                <>
                  <EditableField field="emergencyContactName" form={form} label="Contact" onUpdate={updateFormValue} />
                  <EditableField
                    field="emergencyContactRelationship"
                    form={form}
                    label="Lien parente"
                    onUpdate={updateFormValue}
                  />
                  <EditableField
                    field="emergencyContactPhone"
                    form={form}
                    label="Telephone urgence"
                    onUpdate={updateFormValue}
                  />
                  <EditableField
                    field="emergencyContactAddress"
                    form={form}
                    label="Adresse urgence"
                    multiline
                    onUpdate={updateFormValue}
                  />
                </>
              ) : (
                <>
                  <FieldValue label="Contact" value={person.emergencyContactName} />
                  <FieldValue label="Lien parente" value={person.emergencyContactRelationship} />
                  <FieldValue label="Telephone urgence" value={person.emergencyContactPhone} />
                  <FieldValue label="Adresse urgence" value={person.emergencyContactAddress} />
                </>
              )}
            </DetailsGrid>
          </section>
        );
      case 'administrative':
        return (
          <section>
            <h3>Documents administratifs</h3>
            <DetailsGrid isEditing={isEditing}>
              {isEditing ? (
                <>
                  <EditableField
                    field="identityDocumentType"
                    form={form}
                    label="Type document identite"
                    onUpdate={updateFormValue}
                    options={['Carte nationale d’identité', 'Passeport', 'Titre de séjour', 'Livret maritime']}
                  />
                  <EditableField
                    field="identityDocumentNumber"
                    form={form}
                    label="Numero document identite"
                    onUpdate={updateFormValue}
                  />
                </>
              ) : (
                <>
                  <FieldValue label="Type document identite" value={person.identityDocumentType} />
                  <FieldValue label="Numero document identite" value={person.identityDocumentNumber} />
                </>
              )}
            </DetailsGrid>
          </section>
        );
      case 'health':
        return (
          <section>
            <h3>Sante et habilitations</h3>
            <DetailsGrid isEditing={isEditing}>
              {isEditing ? (
                <>
                  <EditableField field="deckCertificateLabel" form={form} label="Brevet Pont" onUpdate={updateFormValue} />
                  <EditableField field="engineCertificateLabel" form={form} label="Brevet Machine" onUpdate={updateFormValue} />
                  <EditableField
                    field="craneInductionOn"
                    form={form}
                    label="Induction grutage"
                    onUpdate={updateFormValue}
                    type="date"
                  />
                  <EditableField
                    field="craneTrainingOn"
                    form={form}
                    label="Formation grutage"
                    onUpdate={updateFormValue}
                    type="date"
                  />
                </>
              ) : (
                <>
                  <FieldValue label="Brevet Pont" value={person.deckCertificateLabel} />
                  <FieldValue label="Brevet Machine" value={person.engineCertificateLabel} />
                  <FieldValue label="Induction grutage" value={person.craneInductionOn} />
                  <FieldValue label="Formation grutage" value={person.craneTrainingOn} />
                </>
              )}
            </DetailsGrid>
            <MedicalDetailsList
              documents={documents.filter((document) => document.categoryKey === 'medical_visit')}
              isEditing={isEditing && isManager}
              medicalForms={medicalForms}
              onMedicalFormUpdate={updateMedicalForm}
            />
          </section>
        );
      case 'clothing':
        return (
          <section>
            <h3>Tenues et mensurations</h3>
            <DetailsGrid isEditing={isEditing}>
              {isEditing ? (
                <>
                  <EditableField field="coverallSize" form={form} label="Combinaison" onUpdate={updateFormValue} />
                  <EditableField field="pantsSize" form={form} label="Pantalon" onUpdate={updateFormValue} />
                  <EditableField field="jacketSize" form={form} label="Veste" onUpdate={updateFormValue} />
                  <EditableField field="shoeSize" form={form} label="Pointure" onUpdate={updateFormValue} />
                  <EditableField field="weightKg" form={form} label="Poids" onUpdate={updateFormValue} />
                  <EditableField field="waistSize" form={form} label="Tour de taille" onUpdate={updateFormValue} />
                  <EditableField field="chestSize" form={form} label="Poitrine" onUpdate={updateFormValue} />
                  <EditableField field="fullHeightSize" form={form} label="Taille totale" onUpdate={updateFormValue} />
                  <EditableField field="inseamSize" form={form} label="Entrejambe" onUpdate={updateFormValue} />
                  <EditableField field="hipSize" form={form} label="Tour de hanche" onUpdate={updateFormValue} />
                </>
              ) : (
                <>
                  <FieldValue label="Combinaison" value={person.coverallSize} />
                  <FieldValue label="Pantalon" value={person.pantsSize} />
                  <FieldValue label="Veste" value={person.jacketSize} />
                  <FieldValue label="Pointure" value={person.shoeSize} />
                  <FieldValue label="Poids" value={person.weightKg} />
                  <FieldValue label="Tour de taille" value={person.waistSize} />
                  <FieldValue label="Poitrine" value={person.chestSize} />
                  <FieldValue label="Taille totale" value={person.fullHeightSize} />
                  <FieldValue label="Entrejambe" value={person.inseamSize} />
                  <FieldValue label="Tour de hanche" value={person.hipSize} />
                </>
              )}
            </DetailsGrid>
          </section>
        );
      case 'signature':
        return <ProfileSignaturePanel canManage={canManageSignature} client={client} person={person} />;
      case 'annualReviews':
        return (
          <ProfileDocumentsSection
            documents={documents.filter((document) => document.categoryKey === 'annual_review')}
            isManager={false}
            isSaving={isSaving}
            canEditDueDate={canEditAnnualReviewDueDate}
            onDocumentCreate={onDocumentCreate}
            onDocumentOpen={onDocumentOpen}
            onDocumentRenew={onDocumentRenew}
            onDocumentEdit={onDocumentEdit}
            onDocumentDelete={onDocumentDelete}
            onDueDateChange={onAnnualReviewDueDate}
            onDocumentSelect={onDocumentSelect}
            selectedDocumentIds={selectedDocumentIds}
            title="Entretien Annuel"
          />
        );
      case 'documents':
        return (
          <>
          {canManageContracts ? <EmploymentContractsSection key={person.id} client={client} person={person} /> : null}
          <ProfileDocumentsSection
            documents={documents.filter((document) => document.categoryKey !== 'annual_review')}
            isManager={isManager}
            canCreateDocument={canCreateDocument}
            isSaving={isSaving}
            onDocumentCreate={onDocumentCreate}
            onDocumentOpen={onDocumentOpen}
            onDocumentRenew={onDocumentRenew}
            onDocumentEdit={onDocumentEdit}
            onDocumentDelete={onDocumentDelete}
            onDocumentSelect={onDocumentSelect}
            selectedDocumentIds={selectedDocumentIds}
          />
          </>
        );
      default:
        return null;
    }
  }

  return (
    <div className="hr-profile-editor">
      <header className="hr-profile-header">
        <PersonAvatar className="hr-profile-avatar" person={person} />
        <div className="hr-profile-identity">
          <div className="hr-profile-name-row">
            <h2>{formatPersonName(person)}</h2>
          </div>
          <p>
            {normalizeHrFunctionLabel(person.functionLabel) || person.gradeLabel || 'Fonction non renseignée'}
            {person.roleLabel ? ` · ${person.roleLabel}` : ''}
          </p>
          <div className="hr-profile-identity-meta">
            <span><strong>Matricule</strong> {person.employeeNumber || '-'}</span>
            <span><strong>N° marin</strong> {person.sailorNumber || '-'}</span>
          </div>
        </div>
        <div className="hr-profile-header-actions">
          {isEditing ? (
            <>
              <button
                className="hr-secondary-button"
                disabled={isProfileSaving}
                onClick={() => {
                  preservedContractDraft.current = null;
                  setForm(buildPersonDetailsForm(person));
                  setMedicalForms(buildMedicalDetailsForms(documents));
                  setContractDetailsDraft(contractDetails);
                  if (!contractDetailsUnavailable) setContractDetailsError('');
                  setIsEditing(false);
                }}
                type="button"
              >
                Annuler
              </button>
              <button className="hr-primary-button" disabled={isProfileSaving} type="submit" form={profileFormId}>
                {isProfileSaving ? 'Enregistrement...' : 'Enregistrer la fiche'}
              </button>
            </>
          ) : (
            <>
              {canEdit && activeSectionKey !== 'actions' ? (
                <button
                  aria-label="Modifier la fiche RH"
                  className="hr-profile-edit-button"
                  onClick={() => setIsEditing(true)}
                  type="button"
                >
                  <Pencil aria-hidden="true" size={15} />
                  Modifier
                </button>
              ) : null}
                <div className="hr-profile-actions-menu">
                  <button
                    aria-expanded={isActionsOpen}
                    aria-haspopup="menu"
                    aria-label="Autres actions"
                    className="hr-profile-icon-button"
                    onClick={(event) => {
                      const rect = event.currentTarget.getBoundingClientRect();
                      setActionsPosition({ x: rect.right, y: rect.bottom + 6 });
                      setIsActionsOpen((isOpen) => !isOpen);
                    }}
                    ref={actionsButtonRef}
                    type="button"
                  >
                    <MoreHorizontal aria-hidden="true" size={19} />
                  </button>
                  {isActionsOpen ? (
                    <AppContextMenu label="Actions du collaborateur" onClose={closeActions} position={actionsPosition}>
                      <AppContextMenuItem disabled={isSaving} onSelect={() => {
                        closeActions();
                        setIsSheetOpen(true);
                      }}>
                        <FileDown aria-hidden="true" size={15} />
                        Fiche Collaborateur
                      </AppContextMenuItem>
                      {canDelete ? <AppContextMenuItem
                        danger
                        disabled={isSaving}
                        onSelect={() => {
                          closeActions();
                          void onDelete();
                        }}
                      >
                        <Trash2 aria-hidden="true" size={15} />
                        Supprimer la personne
                      </AppContextMenuItem> : null}
                    </AppContextMenu>
                  ) : null}
                </div>
            </>
          )}
          {canClose ? (
            <button aria-label="Fermer la fiche RH" className="hr-profile-close" onClick={onClose} type="button">
              <X aria-hidden="true" size={19} />
            </button>
          ) : null}
        </div>
      </header>

      <div aria-label="Indicateurs du collaborateur" className="hr-profile-status-strip">
        <span className="is-documents"><FileText aria-hidden="true" size={16} /><strong>{documents.length}</strong> documents</span>
        <span className="is-warning"><i aria-hidden="true" /><strong>{renewalCount}</strong> à renouveler</span>
        <span className="is-danger"><i aria-hidden="true" /><strong>{urgentCount}</strong> urgent</span>
        <span className="is-missing">{missingCount} document{missingCount === 1 ? '' : 's'} manquant{missingCount === 1 ? '' : 's'}</span>
      </div>

      {canManageContracts && contractDetailsError ? <div className="hr-contract-notice">
        <p className="form-error" role="alert">{contractDetailsError}</p>
        {contractDetailsUnavailable ? <button className="sp-button sp-button--secondary" type="button"
          onClick={() => setContractDetailsRevision((value) => value + 1)}>Réessayer le chargement</button> : null}
      </div> : null}
      <div className="hr-profile-body">
        <nav aria-label="Sections Fiche RH" className="hr-profile-section-nav" ref={sectionNav}>
          <p>Dossier collaborateur</p>
          {availableSections.map((section) => (
            <button
              aria-current={activeSectionKey === section.key ? 'page' : undefined}
              aria-label={section.label}
              className={`${section.key === 'actions' ? 'hr-profile-actions-tab' : ''} ${activeSectionKey === section.key ? 'is-active' : ''}`.trim()}
              key={section.key}
              onClick={() => {
                if (profileMain.current) profileMain.current.scrollTop = 0;
                setActiveSectionKey(section.key);
              }}
              type="button"
            >
              <ProfileTabIcon tabKey={section.key} />
              <span>{getProfileSectionLabel(section.key)}</span>
              {section.key === 'health' && urgentCount > 0 ? <small className="is-danger">{urgentCount}</small> : null}
              {section.key === 'documents' ? <small>{documents.filter((document) => document.categoryKey !== 'annual_review').length}</small> : null}
              {section.key === 'annualReviews' ? <small>{documents.filter((document) => document.categoryKey === 'annual_review').length}</small> : null}
            </button>
          ))}
        </nav>
        <main className="hr-profile-main" ref={profileMain}>
          {activeSectionKey !== 'actions' && <div className="hr-profile-content-heading">
            <div>
              <p>{getProfileSectionLabel(activeSectionKey)}</p>
              <h3>{activeSectionKey === 'identity' ? 'Informations principales' : getProfileSectionLabel(activeSectionKey)}</h3>
            </div>
            <span>{isEditing ? 'Modification en cours' : canEdit ? 'Informations à jour' : 'Lecture seule'}</span>
          </div>}
          <form id={profileFormId} className="hr-profile-editor-content" onSubmit={handleSubmit} hidden={activeSectionKey === 'actions'}>
            {renderActiveSection()}
          </form>
          {visibleSectionKeys.has('actions') && (
            <div id="hr-action-planning" className="hr-action-planning-anchor" hidden={activeSectionKey !== 'actions'}>
              <HrActionPlanningPanel key={person.id} client={client} personId={person.id}
                personName={formatPersonName(person)} documents={documents} canEdit={isManager} />
            </div>
          )}
        </main>
      </div>
      {isSheetOpen ? <CollaboratorSheetDialog
        documents={documents}
        documentTypes={documentTypes}
        key={person.id}
        onClose={() => setIsSheetOpen(false)}
        person={person}
        visibleSectionKeys={visibleSectionKeys}
      /> : null}
    </div>
  );
}

function ProfileDocumentsSection({
  documents,
  isManager,
  canCreateDocument = isManager,
  canEditDueDate = false,
  isSaving,
  onDocumentCreate,
  onDocumentOpen,
  onDocumentRenew,
  onDocumentEdit,
  onDocumentDelete,
  onDueDateChange,
  onDocumentSelect,
  selectedDocumentIds,
  title = 'Documents',
}: {
  documents: HrDocumentRecord[];
  isManager: boolean;
  canCreateDocument?: boolean;
  canEditDueDate?: boolean;
  isSaving: boolean;
  onDocumentCreate: () => void;
  onDocumentOpen: (document: HrDocumentRecord) => void;
  onDocumentRenew: (document: HrDocumentRecord) => void;
  onDocumentEdit: (document: HrDocumentRecord) => void;
  onDocumentDelete: (document: HrDocumentRecord) => void;
  onDueDateChange?: (document: HrDocumentRecord, dueOn: string) => Promise<void>;
  onDocumentSelect: (documentId: number) => void;
  selectedDocumentIds: Set<number>;
  title?: string;
}) {
  const [collapsedCategoryKeys, setCollapsedCategoryKeys] = useState<Set<string>>(() => new Set());
  const [dueDateDrafts, setDueDateDrafts] = useState<Record<number, string>>({});
  const documentGroups = Array.from(
    documents.reduce<Map<string, HrDocumentRecord[]>>((result, document) => {
      result.set(document.categoryKey, (result.get(document.categoryKey) || []).concat(document));
      return result;
    }, new Map<string, HrDocumentRecord[]>()),
  )
    .map(([key, groupDocuments]) => ({
      documents: sortDocumentsForTree(groupDocuments),
      key,
      label: getHrDocumentCategoryLabel(key),
    }))
    .sort((left, right) => compareHrCategories(left.key, right.key));

  function toggleCategory(categoryKey: string) {
    setCollapsedCategoryKeys((currentKeys) => {
      const nextKeys = new Set(currentKeys);
      if (nextKeys.has(categoryKey)) {
        nextKeys.delete(categoryKey);
      } else {
        nextKeys.add(categoryKey);
      }
      return nextKeys;
    });
  }

  return (
    <section>
      <div className="hr-profile-section-title">
        <h3>{title}</h3>
        <span>{documents.length}</span>
        {canCreateDocument ? (
          <button aria-haspopup="dialog" className="hr-profile-add-document sp-button sp-button--primary" onClick={onDocumentCreate} type="button">
            <FilePlus2 aria-hidden="true" size={15} />
            Ajouter un document
          </button>
        ) : null}
      </div>
      {documentGroups.length === 0 ? (
        <p className="hr-profile-empty-state">Aucun document lié à ce collaborateur.</p>
      ) : (
        documentGroups.map((group) => {
          const isExpanded = !collapsedCategoryKeys.has(group.key);
          return (
            <section className="hr-profile-document-group" key={group.key}>
              <button
                aria-label={`${group.label} ${group.documents.length}`}
                aria-expanded={isExpanded}
                className="hr-profile-document-group-heading"
                onClick={() => toggleCategory(group.key)}
                type="button"
              >
                <span>
                  {isExpanded ? <ChevronDown aria-hidden="true" size={15} /> : <ChevronRight aria-hidden="true" size={15} />}
                  {group.label}
                </span>
                <b>{group.documents.length}</b>
              </button>
              {isExpanded ? (
                <div className="hr-profile-document-list">
                  {group.documents.map((document) => (
                    <article className={`hr-profile-document-row ${selectedDocumentIds.has(document.id) ? 'is-focused' : ''}`} id={`hr-document-${document.id}`} key={document.id}>
                      <label className="hr-profile-document-select">
                        <input
                          aria-label={`Sélectionner ${document.title}`}
                          checked={selectedDocumentIds.has(document.id)}
                          onChange={() => onDocumentSelect(document.id)}
                          type="checkbox"
                        />
                      </label>
                      <FileText aria-hidden="true" size={18} />
                      <button className="hr-profile-document-main" onClick={() => onDocumentOpen(document)} type="button">
                        <strong>{getHrDocumentDisplayName(document)}</strong>
                        <small>{document.expiresOn ? `Expire le ${formatDateForDisplay(document.expiresOn)}` : 'Sans échéance'}</small>
                      </button>
                      {canEditDueDate && document.categoryKey === 'annual_review' ? <div className="hr-profile-document-due-editor"><label>Échéance<input aria-label={`Échéance de ${document.title}`} onChange={(event) => setDueDateDrafts((current) => ({ ...current, [document.id]: event.target.value }))} type="date" value={dueDateDrafts[document.id] ?? document.expiresOn} /></label><button disabled={isSaving || !dueDateDrafts[document.id] || dueDateDrafts[document.id] === document.expiresOn} onClick={() => void onDueDateChange?.(document, dueDateDrafts[document.id])} type="button">Enregistrer</button></div> : null}
                      <div className="hr-profile-document-state">
                        <span className={`hr-document-status hr-document-${document.status}`}>
                          {DOCUMENT_STATUS_LABELS[document.status]}
                        </span>
                        {isManager && isHrDocumentRenewalDue(document) ? (
                          <button disabled={isSaving} onClick={() => onDocumentRenew(document)} type="button">
                            Renouveler
                          </button>
                        ) : null}
                      </div>
                      {isManager ? (
                        <div className="hr-document-management-actions">
                          <button aria-label={`Modifier ${getHrDocumentDisplayName(document)}`} disabled={isSaving}
                            onClick={() => onDocumentEdit(document)} title="Modifier les informations" type="button">
                            <Pencil aria-hidden="true" size={15} />
                            <span>Modifier</span>
                          </button>
                          <button aria-label={`Supprimer ${getHrDocumentDisplayName(document)}`} disabled={isSaving}
                            onClick={() => onDocumentDelete(document)} title="Supprimer le document" type="button">
                            <Trash2 aria-hidden="true" size={15} />
                          </button>
                        </div>
                      ) : null}
                    </article>
                  ))}
                </div>
              ) : null}
            </section>
          );
        })
      )}
    </section>
  );
}

function MedicalDetailsList({
  documents,
  isEditing = false,
  medicalForms = {},
  onMedicalFormUpdate,
}: {
  documents: HrDocumentRecord[];
  isEditing?: boolean;
  medicalForms?: Record<number, MedicalDetailsForm>;
  onMedicalFormUpdate?: (documentId: number, value: MedicalDetailsForm) => void;
}) {
  if (documents.length === 0) {
    return <p className="hr-muted">Aucune visite médicale liée.</p>;
  }

  return (
    <div className="hr-medical-visit-list">
      {documents.map((document) => {
        const medicalFitnessNote = buildMedicalFitnessNote(document);
        const medicalForm = medicalForms[document.id];

        return (
          <section className="hr-medical-visit-card" key={document.id}>
            <header>
              <strong>{document.title}</strong>
              <small>{document.expiresOn ? `Expire le ${formatDateForDisplay(document.expiresOn)}` : 'Sans échéance'}</small>
            </header>
            {isEditing && medicalForm && onMedicalFormUpdate ? (
              <MedicalOptionsFields
                disabled={false}
                idPrefix={`profile-medical-${document.id}`}
                onChange={(value) => onMedicalFormUpdate(document.id, value)}
                value={medicalForm}
              />
            ) : medicalFitnessNote ? (
              <span className={`hr-medical-note hr-medical-note-${medicalFitnessNote.tone}`}>
                {medicalFitnessNote.lines.map((line) => (
                  <small key={line}>{line}</small>
                ))}
              </span>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
