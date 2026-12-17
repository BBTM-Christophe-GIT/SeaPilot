import { CalendarDays, CreditCard, FileText, FileUp, FolderOpen, Map as MapIcon, Plus, ReceiptText, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  EMPTY_PROJECT_WRITE_INPUT,
  saveProjectContractDetails,
  saveProjectContractHirePeriods,
  saveProjectPlanningOccurrence,
  saveClient,
  saveProject,
  saveProjectTowedAsset,
  type ClientWriteInput,
  type ProjectContractHirePeriodWriteInput,
  type ProjectMutationResult,
  type ProjectPlanningOccurrenceWriteInput,
  type ProjectTowedAssetWriteInput,
  type ProjectWriteInput,
} from './projectMutations';
import {
  storeOperationDocuments,
  storeProjectAttachments,
  type OperationDocumentUploadResult,
  type ProjectAttachmentDraft,
} from './projectDocumentStorage';
import {
  fetchProjectVesselCertificates,
  type ClientRecord,
  type ProjectContractRecord,
  type ProjectOperationDocumentRecord,
  type ProjectPlanningOccurrenceRecord,
  type ProjectRecord,
  type ProjectTowedAssetRecord,
  type ProjectVesselCertificateRecord,
  type VesselRecord,
} from './projectQueries';
import { ProjectPortCombobox } from './ProjectPortCombobox';
import { ProjectTowedFeatures } from './ProjectTowedFeatures';
import { compareTowedAssets } from './towedAssetOrder';
import { ProjectContractPreview } from './ProjectContractPreview';
import { ProjectStoredDocumentLink } from './ProjectStoredDocumentLink';
import { ClientLocationFields } from './ClientLocationFields';
import { resolveClientCountry } from './clientLocation';
import { normalizeProjectStatus, PROJECT_STATUSES } from './projectStatus';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AppDialog } from '../../components/AppDialog';
import { ClientContactDetails } from '../../components/ClientContactDetails';
import { ServiceNoteRichTextEditor } from '../serviceNotes/ServiceNoteRichTextEditor';
import { compareFleetAssets, fleetAssetKind } from '../fleet/fleetDisplay';
import {
  projectDescriptionToPlainText,
  sanitizeProjectDescriptionHtml,
} from './projectDescription';
import {
  cloneDefaultProjectDocumentCategories,
  fetchProjectDocumentCategories,
  newProjectDocumentCategoryKey,
  projectDocumentCategorySnapshot,
  saveProjectDocumentCategories,
  type ProjectDocumentCategory,
} from './projectDocumentCategories';
import {
  isCharterContractType,
  COMMERCIAL_OFFER_CONTRACT_TYPE,
  BIMCO_CONTRACT_TYPE,
  DEFAULT_BAREBOAT_OWNER_IDENTITY,
  DEFAULT_PROJECT_FUEL_TERMS,
  DEFAULT_PROJECT_OWNER_IDENTITY,
  DEFAULT_TOWAGE_CONDITIONS,
  normalizeProjectContractType,
  PROJECT_CONTRACT_TYPES,
  PROJECT_CURRENCIES,
  TOWAGE_CONTRACT_TYPE,
  withBareboatContractDefaults,
  withTowageContractDefaults,
} from './projectContractOptions';
import { BIMCO_P144_BUSINESS_GROUPS } from './projectContractModels';
import {
  COMMERCIAL_CHARTER_HIRE_DESCRIPTION_KEY,
  COMMERCIAL_CONDITIONS_DESCRIPTION_KEY,
  COMMERCIAL_CONDITIONS_MODE_KEY,
  COMMERCIAL_DEMOBILISATION_DESCRIPTION_KEY,
  COMMERCIAL_MOBILISATION_DESCRIPTION_KEY,
  COMMERCIAL_QUOTE_DURATION_DAYS_KEY,
  COMMERCIAL_RESERVE_AVAILABILITY,
  COMMERCIAL_RESERVE_AVAILABILITY_KEY,
  COMMERCIAL_RESERVE_OTHER_KEY,
  COMMERCIAL_RESERVE_WEATHER,
  COMMERCIAL_RESERVE_WEATHER_KEY,
  fetchProjectDocumentEmitter,
  getCommercialConditionsMode,
  readCommercialQuoteDurationDays,
  type ProjectDocumentEmitter,
} from './projectCommercialOffer';
import {
  BAREBOAT_DELIVERY_TRUCK_LABEL,
  deriveBareboatCertificateFields,
} from './projectBareboatContract';
import { cloneProjectLocationPlan, emptyProjectLocationPlan, type ProjectLocationPlan } from './projectLocation';
import { ProjectLocationEditor } from './ProjectLocationEditor';
import { projectLocationRouteEtas } from './projectLocationRouteEtas';
import { ProjectQuoteEmission } from './ProjectQuoteEmission';
import { QUOTE_FUEL_EXCLUDED, QUOTE_FUEL_INCLUDED } from './projectQuoteTerms';
import type { ProjectFuelReference } from './projectFuelEstimate';

interface ProjectEditorProps {
  client: SupabaseClient;
  clients: ClientRecord[];
  contract?: ProjectContractRecord;
  contractTypes: string[];
  initialOperation?: {
    endsOn: string;
    startsOn: string;
    vesselIds: number[];
  };
  onClose: (result?: ProjectMutationResult) => void;
  onSaved: (result: ProjectMutationResult) => void;
  project?: ProjectRecord;
  projectAttachments?: ProjectOperationDocumentRecord[];
  fuelReference?: ProjectFuelReference;
  statuses: string[];
  towedAssets: ProjectTowedAssetRecord[];
  variant?: 'quote';
  vessels: VesselRecord[];
}

interface ClientEditorProps {
  client: SupabaseClient;
  clientRecord?: ClientRecord;
  onClose: () => void;
  onSaved: (clientId: number, savedClient: ClientWriteInput) => void;
}

export interface ProjectPlanningEditorProject {
  charterEndsAt?: string;
  charterStartsAt?: string;
  deliveryAt?: string;
  description?: string;
  endsOn?: string;
  id: number;
  primaryVesselId?: number | null;
  projectCode: string;
  redeliveryAt?: string;
  secondaryVesselId?: number | null;
  startsOn?: string;
  title: string;
}

interface ProjectPlanningEditorProps {
  canViewCharterHire?: boolean;
  client: SupabaseClient;
  contract?: ProjectContractRecord;
  initialEndsOn?: string;
  initialStartsOn?: string;
  initialVesselIds?: number[];
  onClose: () => void;
  onSaved: (occurrenceId: number, uploads: OperationDocumentUploadResult) => void;
  occurrence?: ProjectPlanningOccurrenceRecord;
  operationDocuments?: ProjectOperationDocumentRecord[];
  project: ProjectPlanningEditorProject;
  vessels: VesselRecord[];
}

function toLocalDateTime(value: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 16);
  const shifted = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return shifted.toISOString().slice(0, 16);
}

function projectDateTime(value: string, time: string): string {
  return value ? `${value}T${time}` : '';
}

function projectStartDateFields(value: string) {
  return {
    startsOn: value,
    deliveryAt: projectDateTime(value, '10:00'),
    charterStartsAt: projectDateTime(value, '10:00'),
  };
}

function projectEndDateFields(value: string) {
  return {
    endsOn: value,
    redeliveryAt: projectDateTime(value, '18:00'),
    charterEndsAt: projectDateTime(value, '18:00'),
  };
}

function formatRepresentativeFirstName(value: string): string {
  return value
    .toLocaleLowerCase('fr-FR')
    .replace(/(^|[\s'’-])(\p{L})/gu, (_match, separator: string, letter: string) => (
      `${separator}${letter.toLocaleUpperCase('fr-FR')}`
    ));
}

function formatRepresentativeLastName(value: string): string {
  return value.toLocaleUpperCase('fr-FR');
}

function combineRepresentativeName(firstName: string, lastName: string): string {
  return [firstName.trim(), lastName.trim()].filter(Boolean).join(' ');
}

function splitRepresentativeName(value: string): { firstName: string; lastName: string } {
  const parts = value.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: '', lastName: '' };

  let lastNameStart = parts.length;
  while (lastNameStart > 0) {
    const part = parts[lastNameStart - 1];
    const letters = part.replace(/[^\p{L}]/gu, '');
    if (!letters || letters !== letters.toLocaleUpperCase('fr-FR')) break;
    lastNameStart -= 1;
  }

  if (lastNameStart === parts.length) lastNameStart = Math.max(0, parts.length - 1);
  return {
    firstName: parts.slice(0, lastNameStart).join(' '),
    lastName: parts.slice(lastNameStart).join(' '),
  };
}

function optionalNumber(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function projectToWriteInput(
  project?: ProjectRecord,
  contract?: ProjectContractRecord,
): ProjectWriteInput {
  if (!project) {
    return {
      ...EMPTY_PROJECT_WRITE_INPUT,
      supplytimeData: { ...EMPTY_PROJECT_WRITE_INPUT.supplytimeData },
    };
  }
  const contractType = normalizeProjectContractType(project.contractType);
  const savedContractData = {
    ...(contract?.supplytimeData || {}),
    box19_special_fuel: contract?.supplytimeData?.box19_special_fuel || DEFAULT_PROJECT_FUEL_TERMS,
  };
  return {
    ...EMPTY_PROJECT_WRITE_INPUT,
    projectId: project.id,
    title: project.title,
    clientId: project.clientId,
    primaryVesselId: project.primaryVesselId,
    secondaryVesselId: project.secondaryVesselId,
    status: normalizeProjectStatus(project.status),
    description: sanitizeProjectDescriptionHtml(project.description),
    startsOn: project.startsOn,
    endsOn: project.endsOn,
    deliveryAt: toLocalDateTime(project.deliveryAt),
    redeliveryAt: toLocalDateTime(project.redeliveryAt),
    charterStartsAt: toLocalDateTime(project.charterStartsAt),
    charterEndsAt: toLocalDateTime(project.charterEndsAt),
    deliveryPort: project.deliveryPort,
    redeliveryPort: project.redeliveryPort,
    contractType,
    operationArea: project.operationArea,
    locationPlan: project.locationPlan === undefined ? undefined : cloneProjectLocationPlan(project.locationPlan),
    isRovSupport: project.isRovSupport,
    isDivingSupport: project.isDivingSupport,
    ownerIdentity: contract?.ownerIdentity
      || (isCharterContractType(contractType) ? DEFAULT_BAREBOAT_OWNER_IDENTITY : DEFAULT_PROJECT_OWNER_IDENTITY),
    vesselAssignmentLimit: contract?.vesselAssignmentLimit || '',
    extensionCount: contract?.extensionCount ?? null,
    extensionDuration: contract?.extensionDuration ?? null,
    extensionUnit: contract?.extensionUnit || '',
    autoExtensionPeriod: contract?.autoExtensionPeriod || 'Voyage',
    maxExtensionDays: contract?.maxExtensionDays ?? null,
    mobilisationFee: contract?.mobilisationFee ?? null,
    demobilisationFee: contract?.demobilisationFee ?? null,
    feeCurrency: contract?.feeCurrency || 'EUR',
    charterHire: contract?.charterHire ?? null,
    extensionHire: contract?.extensionHire ?? null,
    hireCurrency: contract?.hireCurrency || '',
    hireUnit: contract?.hireUnit || '',
    maxAuditPeriod: contract?.maxAuditPeriod || '',
    supplytimeData: contractType === TOWAGE_CONTRACT_TYPE
      ? withTowageContractDefaults(savedContractData)
      : isCharterContractType(contractType)
        ? withBareboatContractDefaults(savedContractData)
        : savedContractData,
    expectedUpdatedAt: project.updatedAt,
  };
}

function projectContractHirePeriodsToWriteInput(
  project?: ProjectRecord,
  contract?: ProjectContractRecord,
): ProjectContractHirePeriodWriteInput[] {
  if (contract?.hirePeriods?.length) {
    return contract.hirePeriods.map((period) => ({
      startsOn: period.startsOn,
      endsOn: period.endsOn,
      charterHire: period.charterHire,
      standbyHire: period.standbyHire ?? period.charterHire,
      weatherStandbyHire: period.weatherStandbyHire ?? period.charterHire,
      hireCurrency: period.hireCurrency,
      hireUnit: period.hireUnit,
    }));
  }
  if (contract?.charterHire !== null && contract?.charterHire !== undefined) {
    return [{
      startsOn: project?.startsOn || new Date().toISOString().slice(0, 10),
      endsOn: '',
      charterHire: contract.charterHire,
      standbyHire: contract.charterHire,
      weatherStandbyHire: contract.charterHire,
      hireCurrency: contract.hireCurrency || 'EUR',
      hireUnit: contract.hireUnit || 'jour',
    }];
  }
  return [];
}

function projectCoreSnapshot(input: ProjectWriteInput): string {
  return JSON.stringify({
    projectId: input.projectId,
    title: input.title,
    clientId: input.clientId,
    primaryVesselId: input.primaryVesselId,
    secondaryVesselId: input.secondaryVesselId,
    status: input.status,
    description: input.description,
    startsOn: input.startsOn,
    endsOn: input.endsOn,
    deliveryAt: input.deliveryAt,
    redeliveryAt: input.redeliveryAt,
    charterStartsAt: input.charterStartsAt,
    charterEndsAt: input.charterEndsAt,
    deliveryPort: input.deliveryPort,
    redeliveryPort: input.redeliveryPort,
    contractType: input.contractType,
    operationArea: input.operationArea,
    locationPlan: input.locationPlan,
    isRovSupport: input.isRovSupport,
    isDivingSupport: input.isDivingSupport,
    expectedUpdatedAt: input.expectedUpdatedAt,
  });
}

function projectContractSnapshot(input: ProjectWriteInput): string {
  return JSON.stringify({
    ownerIdentity: input.ownerIdentity,
    vesselAssignmentLimit: input.vesselAssignmentLimit,
    extensionCount: input.extensionCount,
    extensionDuration: input.extensionDuration,
    extensionUnit: input.extensionUnit,
    autoExtensionPeriod: input.autoExtensionPeriod,
    maxExtensionDays: input.maxExtensionDays,
    mobilisationFee: input.mobilisationFee,
    demobilisationFee: input.demobilisationFee,
    feeCurrency: input.feeCurrency,
    charterHire: input.charterHire,
    hireCurrency: input.hireCurrency,
    hireUnit: input.hireUnit,
    extensionHire: input.extensionHire,
    maxAuditPeriod: input.maxAuditPeriod,
    supplytimeData: input.supplytimeData,
  });
}

const EMPTY_TOWED_ASSET: ProjectTowedAssetWriteInput = {
  id: null,
  name: '',
  assetType: '',
  lengthOverallM: null,
  breadthOverallM: null,
  maxDraftM: null,
  lightDisplacementT: null,
  hasBow: null,
  hasSpud: null,
  flag: '',
  classificationSociety: '',
  registrationNumber: '',
  ownerName: '',
  hullMachineryInsurer: '',
  liabilityInsurer: '',
  photoUrl: '',
  photoStoragePath: '',
};

function towedAssetToWriteInput(asset?: ProjectTowedAssetRecord): ProjectTowedAssetWriteInput | null {
  if (!asset) return null;
  return {
    id: asset.id,
    name: asset.name,
    assetType: asset.assetType,
    lengthOverallM: asset.lengthOverallM,
    breadthOverallM: asset.breadthOverallM,
    maxDraftM: asset.maxDraftM,
    lightDisplacementT: asset.lightDisplacementT,
    hasBow: asset.hasBow,
    hasSpud: asset.hasSpud,
    flag: asset.flag,
    classificationSociety: asset.classificationSociety,
    registrationNumber: asset.registrationNumber,
    ownerName: asset.ownerName,
    hullMachineryInsurer: asset.hullMachineryInsurer,
    liabilityInsurer: asset.liabilityInsurer,
    photoUrl: asset.photoUrl,
    photoStoragePath: asset.photoStoragePath,
  };
}

function towedAssetSnapshot(asset: ProjectTowedAssetWriteInput | null): string {
  return JSON.stringify(asset);
}

function hirePeriodsSnapshot(periods: ProjectContractHirePeriodWriteInput[]): string {
  return JSON.stringify(periods);
}

function Field({ label, children, wide = false }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <label className={wide ? 'is-wide' : undefined}>
      <span>{label}</span>
      {children}
    </label>
  );
}

type ProjectAssistantStep = 'identification' | 'planning' | 'offer' | 'billing' | 'bimco' | 'documents' | 'location' | 'emission';

interface ProjectAssistantStepDefinition {
  description: string;
  icon: typeof FolderOpen;
  id: ProjectAssistantStep;
  label: string;
}

function RichField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="project-editor-rich-field is-wide">
      <span>{label}</span>
      {children}
    </div>
  );
}

function PortSelect({
  label,
  onChange,
  value,
}: {
  label: string;
  onChange: (value: string) => void;
  value: string;
}) {
  return (
    <Field label={label}>
      <ProjectPortCombobox onChange={onChange} value={value} />
    </Field>
  );
}

export function ProjectEditor({
  client,
  clients,
  contract,
  initialOperation,
  onClose,
  onSaved,
  project,
  projectAttachments = [],
  fuelReference,
  towedAssets,
  variant,
  vessels,
}: ProjectEditorProps) {
  const isQuote = variant === 'quote';
  const baseInitialForm = projectToWriteInput(project, contract);
  const initialForm = isQuote ? {
    ...baseInitialForm,
    contractType: COMMERCIAL_OFFER_CONTRACT_TYPE,
    supplytimeData: {
      ...baseInitialForm.supplytimeData,
      box19_special_fuel: baseInitialForm.supplytimeData.box19_special_fuel === QUOTE_FUEL_INCLUDED
        ? QUOTE_FUEL_INCLUDED
        : QUOTE_FUEL_EXCLUDED,
    },
  } : !project && initialOperation ? {
    ...baseInitialForm,
    ...projectStartDateFields(initialOperation.startsOn),
    ...projectEndDateFields(initialOperation.endsOn),
    primaryVesselId: initialOperation.vesselIds[0] ?? null,
    secondaryVesselId: initialOperation.vesselIds[1] ?? null,
  } : baseInitialForm;
  const initialHirePeriods = projectContractHirePeriodsToWriteInput(project, contract);
  const availableTowedAssets = useMemo(
    () => towedAssets.filter((asset) => asset.active || asset.id === contract?.towedAssetId).sort(compareTowedAssets),
    [towedAssets, contract?.towedAssetId],
  );
  const initialTowedAsset = towedAssetToWriteInput(
    towedAssets.find((asset) => asset.id === contract?.towedAssetId),
  );
  const [form, setForm] = useState(() => initialForm);
  const [hirePeriods, setHirePeriods] = useState<ProjectContractHirePeriodWriteInput[]>(() => initialHirePeriods);
  const [towedAsset, setTowedAsset] = useState<ProjectTowedAssetWriteInput | null>(() => initialTowedAsset);
  const [activeStep, setActiveStep] = useState<ProjectAssistantStep>('identification');
  const [availableClients, setAvailableClients] = useState(() => clients);
  const selectedClientContact = availableClients.find(item => item.id === form.clientId);
  const [clientEditorOpen, setClientEditorOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isQuoteExporting, setIsQuoteExporting] = useState(false);
  const formElement = useRef<HTMLFormElement>(null);
  const titleInput = useRef<HTMLInputElement>(null);
  const primaryVesselInput = useRef<HTMLSelectElement>(null);
  const charterDurationInput = useRef<HTMLInputElement>(null);
  const saveInProgress = useRef(false);
  const quoteExportInProgress = useRef(false);
  const savedQuote = useRef<ProjectMutationResult | null>(null);
  const [savedQuoteAnnexDrafts, setSavedQuoteAnnexDrafts] = useState<ProjectAttachmentDraft[]>([]);
  const editorBusy = isSaving || isQuoteExporting;
  const [errorMessage, setErrorMessage] = useState('');
  const [initialOperationFiles, setInitialOperationFiles] = useState<File[]>([]);
  const [documentCategories, setDocumentCategories] = useState<ProjectDocumentCategory[]>(
    cloneDefaultProjectDocumentCategories,
  );
  const [initialDocumentCategories, setInitialDocumentCategories] = useState<ProjectDocumentCategory[]>(
    cloneDefaultProjectDocumentCategories,
  );
  const [documentCategoriesEditing, setDocumentCategoriesEditing] = useState(false);
  const [projectAttachmentDrafts, setProjectAttachmentDrafts] = useState<ProjectAttachmentDraft[]>([]);
  const [documentEmitter, setDocumentEmitter] = useState<ProjectDocumentEmitter>();
  const [vesselCertificates, setVesselCertificates] = useState<ProjectVesselCertificateRecord[]>();
  const [certificateLoadError, setCertificateLoadError] = useState('');
  const [initialOperationForm, setInitialOperationForm] = useState<ProjectPlanningOccurrenceWriteInput | null>(() => (
    !project && !isQuote ? {
      charterHire: null,
      charterHireOverride: false,
      description: '',
      endsOn: initialOperation?.endsOn || '',
      hireCurrency: '',
      hireUnit: '',
      occurrenceId: null,
      projectId: 0,
      startsOn: initialOperation?.startsOn || '',
      status: 'Non validé',
      vesselIds: initialOperation?.vesselIds || [],
    } : null
  ));
  const [nextProjectCode, setNextProjectCode] = useState(project?.projectCode || 'P…');
  const eligibleVessels = vessels.filter(
    (vessel) => (!isQuote || fleetAssetKind(vessel) === 'vessel')
      && (vessel.active || vessel.id === project?.primaryVesselId || vessel.id === project?.secondaryVesselId),
  );
  const selectedVessel = vessels.find((vessel) => vessel.id === form.primaryVesselId);
  const normalizedContractType = normalizeProjectContractType(form.contractType);
  const isCommercialOffer = normalizedContractType === COMMERCIAL_OFFER_CONTRACT_TYPE;
  const isProjectCommercialOffer = isCommercialOffer && !isQuote;
  if (isQuote || isProjectCommercialOffer) eligibleVessels.sort(compareFleetAssets);
  const isTowage = normalizedContractType === TOWAGE_CONTRACT_TYPE;
  const isCharter = isCharterContractType(normalizedContractType);
  const isBimco = normalizedContractType === BIMCO_CONTRACT_TYPE;
  const commercialConditionsMode = getCommercialConditionsMode(form.supplytimeData);
  const commercialConditionAttachmentDrafts = projectAttachmentDrafts.filter((draft) => (
    draft.categoryKey === 'commercial_offer' && draft.subcategoryKey === 'commercial_appendix'
  ));
  const commercialConditionAttachments = projectAttachments.filter((document) => (
    document.categoryKey === 'commercial_offer' && document.subcategoryKey === 'commercial_appendix'
  ));
  const contractStep: ProjectAssistantStep = isBimco ? 'bimco' : 'offer';
  const assistantSteps: ProjectAssistantStepDefinition[] = isQuote ? [
    { description: 'Projet et client', icon: FolderOpen, id: 'identification', label: 'Identification' },
    { description: 'Route, points et zones · facultatif', icon: MapIcon, id: 'location', label: 'Localisation' },
    { description: 'Navire, tarifs et affrètement', icon: ReceiptText, id: 'offer', label: 'Offre Commerciale' },
    { description: 'Offre, localisation et brochures PDF', icon: FileText, id: 'emission', label: 'Émission du document' },
  ] : [
    { description: 'Projet, client et contrat', icon: FolderOpen, id: 'identification', label: 'Identification' },
    { description: isBimco ? 'Cases du formulaire P144' : 'Champs du document', icon: ReceiptText, id: contractStep, label: normalizedContractType },
    { description: 'Dates, ports et première mission', icon: CalendarDays, id: 'planning', label: 'Opérations' },
    { description: 'Navires et conditions tarifaires', icon: CreditCard, id: 'billing', label: 'Facturation' },
    ...(isBimco ? [
      { description: 'Route, points et zones · facultatif', icon: MapIcon, id: 'location' as const, label: 'Localisation' },
      { description: 'Pièces classées dans BBTM', icon: FileText, id: 'documents' as const, label: 'Documents' },
    ] : [
      { description: 'Pièces classées dans BBTM', icon: FileText, id: 'documents' as const, label: 'Documents' },
      { description: 'Route, points et zones · facultatif', icon: MapIcon, id: 'location' as const, label: 'Localisation' },
    ]),
  ];
  const bareboatCertificateFields = useMemo(
    () => vesselCertificates ? deriveBareboatCertificateFields(vesselCertificates) : undefined,
    [vesselCertificates],
  );
  const { activeDocumentCategories, documentCategoryByKey, rootDocumentCategories } = useMemo(() => {
    const activeCategories = documentCategories
      .filter((category) => category.active)
      .sort((left, right) => left.displayOrder - right.displayOrder || left.label.localeCompare(right.label, 'fr'));
    return {
      activeDocumentCategories: activeCategories,
      documentCategoryByKey: new Map(documentCategories.map((category) => [category.key, category])),
      rootDocumentCategories: activeCategories.filter((category) => category.parentKey === null),
    };
  }, [documentCategories]);

  useEffect(() => {
    if (project?.projectCode) {
      setNextProjectCode(project.projectCode);
      return;
    }
    let active = true;
    client.rpc('projects_peek_next_code', { target_prefix: 'P' }).then(({ data }) => {
      if (active && typeof data === 'string' && data) setNextProjectCode(data);
    });
    return () => {
      active = false;
    };
  }, [client, project?.projectCode]);

  useEffect(() => {
    setAvailableClients((current) => {
      const localClients = current.filter((item) => !clients.some((clientRecord) => clientRecord.id === item.id));
      return [...clients, ...localClients];
    });
  }, [clients]);

  useEffect(() => {
    if (typeof client.from !== 'function') return;
    let active = true;
    void fetchProjectDocumentCategories(client).then((categories) => {
      if (!active) return;
      setDocumentCategories(categories);
      setInitialDocumentCategories(categories.map((category) => ({ ...category })));
    }).catch(() => undefined);
    return () => { active = false; };
  }, [client]);

  useEffect(() => {
    let active = true;
    void fetchProjectDocumentEmitter(client).then((emitter) => {
      if (active) setDocumentEmitter(emitter);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [client]);

  useEffect(() => {
    if (!isCharter) {
      setVesselCertificates(undefined);
      setCertificateLoadError('');
      return;
    }
    if (!form.primaryVesselId) {
      setVesselCertificates([]);
      setCertificateLoadError('');
      return;
    }
    if (typeof client.from !== 'function') {
      setVesselCertificates(undefined);
      setCertificateLoadError('Titres administratifs indisponibles.');
      return;
    }
    let active = true;
    setVesselCertificates(undefined);
    setCertificateLoadError('');
    void fetchProjectVesselCertificates(client, form.primaryVesselId)
      .then((certificates) => {
        if (active) setVesselCertificates(certificates);
      })
      .catch(() => {
        if (active) setCertificateLoadError('Impossible de charger les titres administratifs du navire.');
      });
    return () => { active = false; };
  }, [client, form.primaryVesselId, isCharter]);

  useEffect(() => {
    setActiveStep((current) => (
      current === 'offer' || current === 'bimco' || (!isBimco && current === 'billing')
        ? contractStep
        : current
    ));
  }, [contractStep, isBimco]);

  function update<K extends keyof ProjectWriteInput>(key: K, value: ProjectWriteInput[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function updateQuoteLocationOptions(options: Pick<Partial<ProjectLocationPlan>, 'includeInPdf' | 'includeVoyageEstimateInPdf'>) {
    setForm((current) => {
      const locationPlan = {
        ...(current.locationPlan ?? { ...emptyProjectLocationPlan(), includeVoyageEstimateInPdf: false }),
        etd: current.charterStartsAt,
        ...options,
      };
      if (locationPlan.includeVoyageEstimateInPdf === undefined) delete locationPlan.includeVoyageEstimateInPdf;
      return { ...current, locationPlan };
    });
  }

  function updateTowedAsset<K extends keyof ProjectTowedAssetWriteInput>(
    key: K,
    value: ProjectTowedAssetWriteInput[K],
  ) {
    setTowedAsset((current) => ({ ...(current || EMPTY_TOWED_ASSET), [key]: value }));
  }

  function updateDocumentCategory(key: string, label: string) {
    setDocumentCategories((categories) => categories.map((category) => (
      category.key === key ? { ...category, label } : category
    )));
  }

  function addDocumentCategory() {
    const displayOrder = Math.max(0, ...documentCategories.map((category) => category.displayOrder)) + 10;
    setDocumentCategories((categories) => [...categories, {
      active: true,
      displayOrder,
      key: newProjectDocumentCategoryKey('category'),
      label: 'Nouvelle catégorie',
      parentKey: null,
    }]);
  }

  function addDocumentSubcategory(parentKey: string) {
    const siblings = documentCategories.filter((category) => category.parentKey === parentKey);
    const parent = documentCategories.find((category) => category.key === parentKey);
    const displayOrder = Math.max(parent?.displayOrder || 0, ...siblings.map((category) => category.displayOrder)) + 1;
    setDocumentCategories((categories) => [...categories, {
      active: true,
      displayOrder,
      key: newProjectDocumentCategoryKey('subcategory'),
      label: 'Nouvelle sous-catégorie',
      parentKey,
    }]);
  }

  function removeDocumentCategory(key: string) {
    const removedKeys = new Set([
      key,
      ...documentCategories.filter((category) => category.parentKey === key).map((category) => category.key),
    ]);
    setDocumentCategories((categories) => categories.map((category) => (
      removedKeys.has(category.key) ? { ...category, active: false } : category
    )));
    setProjectAttachmentDrafts((drafts) => drafts.filter((draft) => (
      !removedKeys.has(draft.categoryKey) && !removedKeys.has(draft.subcategoryKey || '')
    )));
  }

  function addProjectAttachmentFiles(categoryKey: string, subcategoryKey: string | null, files: FileList | null) {
    const selectedFiles = Array.from(files || []);
    if (selectedFiles.length === 0) return;
    setProjectAttachmentDrafts((drafts) => [...drafts, ...selectedFiles.map((file) => ({
      categoryKey,
      expiresOn: '',
      file,
      id: crypto.randomUUID(),
      subcategoryKey,
    }))]);
  }

  function reportQuoteRequiredField(step: 'identification' | 'offer') {
    setActiveStep(step);
    setErrorMessage(step === 'identification' ? 'Le nom du projet est obligatoire.' : 'Sélectionnez le navire principal du devis.');
    const field = step === 'identification' ? titleInput : primaryVesselInput;
    requestAnimationFrame(() => field.current?.focus());
  }

  async function saveProjectForm(saveAsDraft: boolean): Promise<ProjectMutationResult | null> {
    if (saveInProgress.current) return null;
    setErrorMessage('');
    if (isQuote) {
      if (!form.title.trim()) {
        reportQuoteRequiredField('identification');
        return null;
      }
      if (!form.primaryVesselId) {
        reportQuoteRequiredField('offer');
        return null;
      }
      const invalidDuration = form.supplytimeData[COMMERCIAL_QUOTE_DURATION_DAYS_KEY]
        && readCommercialQuoteDurationDays(form.supplytimeData) === null;
      const invalidNumber = invalidDuration
        ? charterDurationInput.current
        : formElement.current?.querySelector<HTMLInputElement>('input[type="number"]:invalid');
      if (invalidNumber) {
        setActiveStep('offer');
        setErrorMessage(invalidNumber.name === COMMERCIAL_QUOTE_DURATION_DAYS_KEY
          ? 'Saisissez une durée d’affrètement en jours entiers, supérieure à zéro.'
          : 'Saisissez des montants positifs ou nuls, avec deux décimales au maximum.');
        requestAnimationFrame(() => invalidNumber.focus());
        return null;
      }
    }
    if (isTowage && !towedAsset?.name.trim()) {
      setActiveStep('offer');
      setErrorMessage('Sélectionnez un remorqué ou ajoutez-en un nouveau.');
      return null;
    }
    if (isProjectCommercialOffer && towedAsset && !towedAsset.name.trim()) {
      setActiveStep('identification');
      setErrorMessage('Renseignez le nom du remorqué ou choisissez « Sans remorqué ».');
      return null;
    }
    const submittedForm = saveAsDraft
      ? { ...form, status: 'Non validé' }
      : form;
    const operationVesselIds = [form.primaryVesselId, form.secondaryVesselId]
      .filter((vesselId): vesselId is number => vesselId !== null);
    const canScheduleOperation = Boolean(form.primaryVesselId && form.deliveryAt && form.redeliveryAt);
    if (!project && !canScheduleOperation && (initialOperationFiles.length > 0 || initialOperationForm?.description.trim())) {
      setActiveStep('planning');
      setErrorMessage('Pour conserver la mission ou les documents de l’opération, renseignez le navire, la livraison et la restitution. Pour un projet sans dates, reportez la mission dans Identification et les pièces jointes dans Documents, puis retirez-les de la première opération.');
      return null;
    }
    const automaticOperation = !project && initialOperationForm && canScheduleOperation ? {
      ...initialOperationForm,
      description: initialOperationForm.description.trim() || projectDescriptionToPlainText(form.description),
      endsOn: dateOnly(form.redeliveryAt),
      startsOn: dateOnly(form.deliveryAt),
      status: 'Non validé',
      vesselIds: operationVesselIds,
    } : null;
    saveInProgress.current = true;
    setIsSaving(true);
    let savedProject: ProjectMutationResult | null = null;
    try {
      const usesDirectHire = isCommercialOffer || isTowage || isCharter;
      const effectiveHirePeriods = usesDirectHire ? [] : hirePeriods;
      const firstHirePeriod = [...effectiveHirePeriods].sort((left, right) => left.startsOn.localeCompare(right.startsOn))[0];
      const projectCoreChanged = !project
        || projectCoreSnapshot(submittedForm) !== projectCoreSnapshot(initialForm);
      const projectContractChanged = !project
        || !contract
        || projectContractSnapshot(form) !== projectContractSnapshot(initialForm);
      const hirePeriodsChanged = !project
        || hirePeriodsSnapshot(effectiveHirePeriods) !== hirePeriodsSnapshot(initialHirePeriods);
      const formWithEffectiveHire = firstHirePeriod ? {
        ...submittedForm,
        charterHire: firstHirePeriod.charterHire,
        hireCurrency: firstHirePeriod.hireCurrency,
        hireUnit: firstHirePeriod.hireUnit,
      } : usesDirectHire ? {
        ...submittedForm,
        hireCurrency: 'EUR',
        hireUnit: isCommercialOffer || isCharter ? 'jour' : '',
      } : submittedForm;
      const result = projectCoreChanged
        ? await saveProject(client, formWithEffectiveHire)
        : {
          id: project.id,
          projectCode: project.projectCode,
          title: project.title,
          updatedAt: project.updatedAt,
        };
      if (projectCoreChanged) savedProject = result;
      if (isQuote) {
        savedQuote.current = result;
        setForm((current) => ({
          ...current,
          expectedUpdatedAt: result.updatedAt,
          projectId: result.id,
        }));
        setNextProjectCode(result.projectCode);
      }

      let effectiveTowedAssetId: number | null = null;
      if ((isTowage || isProjectCommercialOffer) && towedAsset) {
        const catalogAsset = towedAssetToWriteInput(towedAssets.find((asset) => asset.id === towedAsset.id));
        const towedAssetChanged = towedAssetSnapshot(towedAsset) !== towedAssetSnapshot(catalogAsset);
        effectiveTowedAssetId = towedAssetChanged || towedAsset.id === null
          ? await saveProjectTowedAsset(client, towedAsset)
          : towedAsset.id;
        if (effectiveTowedAssetId !== towedAsset.id) {
          setTowedAsset((current) => current ? { ...current, id: effectiveTowedAssetId } : current);
        }
      }

      const towedAssetLinkChanged = effectiveTowedAssetId !== (contract?.towedAssetId ?? null);
      const shouldSaveContractDetails = (!projectCoreChanged && projectContractChanged) || towedAssetLinkChanged;
      if (!isQuote && usesDirectHire && hirePeriodsChanged) {
        await saveProjectContractHirePeriods(client, result.id, []);
        await saveProjectContractDetails(client, result.id, formWithEffectiveHire, effectiveTowedAssetId);
      } else if (!isQuote && shouldSaveContractDetails) {
        await saveProjectContractDetails(client, result.id, formWithEffectiveHire, effectiveTowedAssetId);
      }
      if (!usesDirectHire && hirePeriodsChanged) {
        await saveProjectContractHirePeriods(client, result.id, effectiveHirePeriods);
      }
      if (
        projectDocumentCategorySnapshot(documentCategories)
        !== projectDocumentCategorySnapshot(initialDocumentCategories)
      ) {
        await saveProjectDocumentCategories(client, documentCategories);
        setInitialDocumentCategories(documentCategories.map((category) => ({ ...category })));
      }
      if (automaticOperation) {
        const occurrenceId = await saveProjectPlanningOccurrence(client, {
          ...automaticOperation,
          projectId: result.id,
        });
        setInitialOperationForm((current) => current ? {
          ...current,
          ...automaticOperation,
          occurrenceId,
          projectId: result.id,
        } : null);
        if (initialOperationFiles.length > 0) {
          const uploads = await storeOperationDocuments(client, {
            files: initialOperationFiles,
            planningOccurrenceId: occurrenceId,
            projectId: result.id,
          });
          if (uploads.failed.length > 0) {
            throw new Error(`${uploads.failed.length} document(s) n’ont pas pu être enregistrés dans BBTM.`);
          }
        }
      }
      if (projectAttachmentDrafts.length > 0) {
        const uploads = await storeProjectAttachments(client, {
          drafts: projectAttachmentDrafts,
          projectId: result.id,
        });
        const storedIds = new Set(uploads.stored.map((document) => document.draftId));
        if (isQuote) {
          setSavedQuoteAnnexDrafts((drafts) => [
            ...drafts,
            ...commercialConditionAttachmentDrafts.filter((draft) => storedIds.has(draft.id)),
          ]);
        }
        setProjectAttachmentDrafts((drafts) => drafts.filter((draft) => !storedIds.has(draft.id)));
        if (uploads.failed.length > 0) {
          throw new Error(
            `${uploads.failed.length} pièce(s) jointe(s) n’ont pas pu être enregistrées dans Supabase. ${uploads.failed[0].message}`,
          );
        }
      }
      return result;
    } catch (error) {
      if (!isQuote && savedProject && form.projectId === null) {
        setForm((current) => ({
          ...current,
          expectedUpdatedAt: savedProject?.updatedAt || current.expectedUpdatedAt,
          projectId: savedProject?.id || current.projectId,
        }));
        setNextProjectCode(savedProject.projectCode);
      }
      setErrorMessage(error instanceof Error ? error.message : "Impossible d’enregistrer le projet.");
      return null;
    } finally {
      saveInProgress.current = false;
      setIsSaving(false);
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (quoteExportInProgress.current) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const result = await saveProjectForm(submitter instanceof HTMLButtonElement && submitter.value === 'draft');
    if (result) onSaved(result);
  }

  function closeEditor() {
    if (saveInProgress.current || quoteExportInProgress.current) return;
    if (savedQuote.current) onClose(savedQuote.current);
    else onClose();
  }

  function handleQuoteExportingChange(exporting: boolean) {
    quoteExportInProgress.current = exporting;
    setIsQuoteExporting(exporting);
  }

  function handleClientSaved(clientId: number, savedClient: ClientWriteInput) {
    setAvailableClients((current) => [
      ...current.filter((item) => item.id !== clientId),
      {
        ...savedClient,
        id: clientId,
        name: savedClient.name.trim(),
        archivedAt: '',
        sharePointItemId: '',
        sharePointListTitle: '',
        sourceLabel: '',
        sourceModifiedAt: '',
        updatedAt: '',
      },
    ]);
    update('clientId', clientId);
    setClientEditorOpen(false);
  }

  const primaryVesselSelect = (
    <select
      id="project-primary-vessel"
      onChange={(event) => update('primaryVesselId', optionalNumber(event.target.value))}
      ref={primaryVesselInput}
      required={isQuote}
      value={form.primaryVesselId ?? ''}
    >
      <option value="">Non renseigné</option>
      {eligibleVessels.map((vessel) => <option key={vessel.id} value={vessel.id}>{vessel.name}{vessel.acronym ? ` (${vessel.acronym})` : ''}</option>)}
    </select>
  );
  const towedAssetFields = (
    <section aria-label="Remorqué" className="project-towed-asset is-wide">
      <div className="project-towed-asset-heading">
        <div>
          <strong>{isTowage ? '4. Remorqué' : 'Remorqué'}</strong>
          <small>Sélectionnez un engin déjà remorqué ou créez une nouvelle fiche.</small>
        </div>
        <button onClick={() => setTowedAsset({ ...EMPTY_TOWED_ASSET })} type="button">
          <Plus aria-hidden="true" size={17} /> Ajouter un remorqué
        </button>
      </div>
      <label>
        <span>Nom du remorqué</span>
        <select
          onChange={(event) => {
            if (event.target.value === 'new') return;
            const selected = towedAssets.find((asset) => asset.id === Number(event.target.value));
            setTowedAsset(towedAssetToWriteInput(selected));
          }}
          value={towedAsset?.id ?? (isProjectCommercialOffer && towedAsset ? 'new' : '')}
        >
          <option value="">{isProjectCommercialOffer ? 'Sans remorqué' : towedAsset?.id === null ? 'Nouveau remorqué' : 'Sélectionner…'}</option>
          {isProjectCommercialOffer && towedAsset?.id === null ? (
            <option value="new">Nouveau remorqué</option>
          ) : null}
          {towedAsset?.id != null && !towedAssets.some((asset) => asset.id === towedAsset.id) ? (
            <option value={towedAsset.id}>{towedAsset.name}</option>
          ) : null}
          {availableTowedAssets.map((asset) => (
            <option key={asset.id} value={asset.id}>{asset.name}</option>
          ))}
        </select>
      </label>
      {towedAsset ? (
        <div className="project-towed-asset-grid">
          <Field label="Nom"><input onChange={(event) => updateTowedAsset('name', event.target.value)} value={towedAsset.name} /></Field>
          <Field label="Type d’engin, de navire ou de colis"><input onChange={(event) => updateTowedAsset('assetType', event.target.value)} value={towedAsset.assetType} /></Field>
          <Field label="Longueur hors tout (m)"><input min="0" onChange={(event) => updateTowedAsset('lengthOverallM', optionalNumber(event.target.value))} step="0.01" type="number" value={towedAsset.lengthOverallM ?? ''} /></Field>
          <Field label="Largeur hors tout (m)"><input min="0" onChange={(event) => updateTowedAsset('breadthOverallM', optionalNumber(event.target.value))} step="0.01" type="number" value={towedAsset.breadthOverallM ?? ''} /></Field>
          <Field label="Tirant d’eau max (m)"><input min="0" onChange={(event) => updateTowedAsset('maxDraftM', optionalNumber(event.target.value))} step="0.01" type="number" value={towedAsset.maxDraftM ?? ''} /></Field>
          <Field label="Déplacement léger (T)"><input min="0" onChange={(event) => updateTowedAsset('lightDisplacementT', optionalNumber(event.target.value))} step="0.01" type="number" value={towedAsset.lightDisplacementT ?? ''} /></Field>
          <ProjectTowedFeatures asset={towedAsset} onChange={updateTowedAsset} />
          <Field label="Pavillon"><input maxLength={2} onChange={(event) => updateTowedAsset('flag', event.target.value.toUpperCase())} placeholder="FR" value={towedAsset.flag} /></Field>
          <Field label="Société de classification"><input onChange={(event) => updateTowedAsset('classificationSociety', event.target.value)} value={towedAsset.classificationSociety} /></Field>
          <Field label="N° d’enregistrement"><input onChange={(event) => updateTowedAsset('registrationNumber', event.target.value)} value={towedAsset.registrationNumber} /></Field>
          <Field label="Propriétaire (si différent de l’affréteur)"><input onChange={(event) => updateTowedAsset('ownerName', event.target.value)} value={towedAsset.ownerName} /></Field>
          <Field label="Assureur corps et machine"><input onChange={(event) => updateTowedAsset('hullMachineryInsurer', event.target.value)} value={towedAsset.hullMachineryInsurer} /></Field>
          <Field label="Assureur RC"><input onChange={(event) => updateTowedAsset('liabilityInsurer', event.target.value)} value={towedAsset.liabilityInsurer} /></Field>
        </div>
      ) : null}
    </section>
  );
  const vesselFields = (
    <>
      <Field label={isCharter ? '4. Navire affrété *' : 'Navire principal *'} wide={isCharter || isProjectCommercialOffer}>
        {primaryVesselSelect}
      </Field>
      {isProjectCommercialOffer ? towedAssetFields : null}
      {!isQuote && !isTowage && !isCharter ? (
        <Field label="Navire secondaire">
          <select onChange={(event) => update('secondaryVesselId', optionalNumber(event.target.value))} value={form.secondaryVesselId ?? ''}>
            <option value="">Non renseigné</option>
            {eligibleVessels.map((vessel) => <option key={vessel.id} value={vessel.id}>{vessel.name}{vessel.acronym ? ` (${vessel.acronym})` : ''}</option>)}
          </select>
        </Field>
      ) : null}
    </>
  );
  const operationSupportFields = (
    <>
      <Field label="Zone d’opération" wide><textarea onChange={(event) => update('operationArea', event.target.value)} value={form.operationArea} /></Field>
      <label className="project-editor-check"><input checked={form.isRovSupport} onChange={(event) => update('isRovSupport', event.target.checked)} type="checkbox" /> Support ROV</label>
      <label className="project-editor-check"><input checked={form.isDivingSupport} onChange={(event) => update('isDivingSupport', event.target.checked)} type="checkbox" /> Support plongée</label>
    </>
  );
  const mobilisationFeeField = (
    <Field label={isCharter ? '8. Forfait de mobilisation · Frais de mobilisation' : 'Frais de mobilisation'} wide={isCommercialOffer}>
      <input min="0" onChange={(event) => update('mobilisationFee', optionalNumber(event.target.value))} step="0.01" type="number" value={form.mobilisationFee ?? ''} />
    </Field>
  );
  const demobilisationFeeField = (
    <Field label={isCharter ? '10. Forfait de démobilisation · Frais de démobilisation' : 'Frais de démobilisation'} wide={isCommercialOffer}>
      <input min="0" onChange={(event) => update('demobilisationFee', optionalNumber(event.target.value))} step="0.01" type="number" value={form.demobilisationFee ?? ''} />
    </Field>
  );
  const editorTitle = isQuote ? 'Nouveau devis' : project ? 'Modifier le projet' : 'Nouveau projet';

  return (
    <div className="project-editor-backdrop">
      <section aria-label={isQuote ? 'Créer un devis' : project ? 'Modifier le projet' : 'Créer un projet'} aria-modal="true" className="project-editor is-project-assistant" role="dialog">
        <header>
          <div>
            <span>{project ? 'MODIFICATION' : 'CRÉATION'}</span>
            <h2 id="project-editor-title">{editorTitle}</h2>
            <small>{nextProjectCode} · {normalizedContractType}</small>
          </div>
          <button aria-label={isQuote ? 'Fermer le formulaire de devis' : 'Fermer le formulaire projet'} disabled={editorBusy} onClick={closeEditor} type="button">
            <X aria-hidden="true" size={20} />
          </button>
        </header>
        <form noValidate={isQuote} onSubmit={submit} ref={formElement}>
          <div className={`project-assistant-layout${activeStep === 'location' ? ' is-location' : ''}`}>
            <aside aria-label={isQuote ? 'Étapes de création du devis' : 'Étapes de création du projet'}>
              <span>{isQuote ? 'PARCOURS DEVIS' : 'PARCOURS PROJET'}</span>
              <strong>{nextProjectCode}</strong>
              {!isQuote ? <label className="project-assistant-contract-type">
                <span>Type de contrat</span>
                <select
                  aria-label="Type de contrat"
                  onChange={(event) => {
                    const contractType = event.target.value;
                    setForm((current) => ({
                      ...current,
                      contractType,
                      ownerIdentity: isCharterContractType(contractType)
                        && (!current.ownerIdentity || current.ownerIdentity === DEFAULT_PROJECT_OWNER_IDENTITY)
                        ? DEFAULT_BAREBOAT_OWNER_IDENTITY
                        : current.ownerIdentity,
                      supplytimeData: normalizeProjectContractType(contractType) === TOWAGE_CONTRACT_TYPE
                        ? withTowageContractDefaults(current.supplytimeData)
                        : isCharterContractType(contractType)
                          ? withBareboatContractDefaults(current.supplytimeData)
                          : current.supplytimeData,
                    }));
                  }}
                  value={normalizedContractType}
                >
                  {PROJECT_CONTRACT_TYPES.map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </label> : null}
              {assistantSteps.filter((step) => isBimco || step.id !== 'billing').map((step, index) => {
                const Icon = step.icon;
                const isActive = activeStep === step.id;
                return (
                  <button
                    aria-controls={`project-step-${step.id}`}
                    aria-current={isActive ? 'step' : undefined}
                    className={isActive ? 'is-active' : undefined}
                    disabled={isQuote && editorBusy}
                    key={step.id}
                    onClick={() => setActiveStep(step.id)}
                    type="button"
                  >
                    <b>{index + 1}</b>
                    <Icon aria-hidden="true" size={20} />
                    <span>{step.label}<small>{step.description}</small></span>
                  </button>
                );
              })}
            </aside>
            <main>
          <section className="project-assistant-summary" aria-label="Résumé du projet">
            <p><strong>{form.title || 'Projet sans titre'}</strong><span>{availableClients.find((item) => item.id === form.clientId)?.name || 'Client à renseigner'}</span></p>
          </section>
          <fieldset disabled={isQuote && editorBusy} hidden={activeStep !== 'identification'} id="project-step-identification">
            <legend><span>1</span> Identification</legend>
            <p className="project-code-preview">Nom final : <strong>{nextProjectCode} - {form.title || '…'}</strong><small>Le numéro affiché est un aperçu ; Supabase l’attribue atomiquement à l’enregistrement.</small></p>
            <div className="project-editor-grid">
              <Field label="Code projet"><input disabled value={nextProjectCode} /></Field>
              <Field label="Nom du projet *" wide>
                <input
                  autoFocus
                  onChange={(event) => update('title', event.target.value)}
                  ref={titleInput}
                  required
                  value={form.title}
                />
              </Field>
              <div className="project-editor-client-field">
                <div className="project-editor-field-label">
                  <span>{isTowage || isCharter ? '2. Client / affréteur' : 'Client / affréteur'}</span>
                  <button aria-label="Ajouter un client ou affréteur" onClick={() => setClientEditorOpen(true)} type="button">
                    <Plus aria-hidden="true" size={15} />
                    Ajouter
                  </button>
                </div>
                <select aria-label="Client / affréteur" onChange={(event) => update('clientId', optionalNumber(event.target.value))} value={form.clientId ?? ''}>
                  <option value="">Non renseigné</option>
                  {availableClients.filter((item) => item.active || item.id === project?.clientId).map((item) => (
                    <option key={item.id} value={item.id}>{item.name}</option>
                  ))}
                </select>
              </div>
              {isCharter && selectedClientContact && <ClientContactDetails contact={selectedClientContact} />}
              {!isCharter ? (
                <>
                  {!isQuote ? <Field label="Statut">
                    <select onChange={(event) => update('status', event.target.value)} value={form.status}>
                      {PROJECT_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
                    </select>
                  </Field> : null}
                  {selectedClientContact && <ClientContactDetails contact={selectedClientContact} />}
                  <RichField label="Description">
                    <div className="project-service-rich-field project-description-rich-field">
                      <ServiceNoteRichTextEditor
                        ariaLabel="Description"
                        onChange={(value) => update('description', sanitizeProjectDescriptionHtml(value))}
                        placeholder="Décrivez la prestation et le dispositif opérationnel proposé…"
                        toolbarLabel="Mise en forme de la description"
                        value={form.description}
                      />
                    </div>
                  </RichField>
                </>
              ) : null}
              {isProjectCommercialOffer ? vesselFields : null}
              {isTowage ? (
                <Field label="6. Conditions du remorqué" wide>
                  <textarea
                    onChange={(event) => update('supplytimeData', {
                      ...form.supplytimeData,
                      towed_conditions: event.target.value,
                    })}
                    placeholder={DEFAULT_TOWAGE_CONDITIONS}
                    rows={3}
                    value={form.supplytimeData.towed_conditions || ''}
                  />
                </Field>
              ) : null}
            </div>
          </fieldset>

          {!isQuote ? <fieldset hidden={activeStep !== 'planning'} id="project-step-planning">
            <legend><span>3</span> Opérations</legend>
            {!project ? <p>Les dates sont facultatives. Une opération sera ajoutée au planning à la création uniquement si le navire principal, la livraison et la restitution sont renseignés.</p> : null}
            <div className="project-editor-grid">
              {initialOperation && initialOperationForm && !isCharter ? (
                <section className="project-initial-operation is-wide" aria-label="Première opération">
                  <div className="project-initial-operation-heading">
                    <strong>Première opération</strong>
                    <small>Les dates et navires seront repris depuis les informations du projet.</small>
                  </div>
                  <div className="project-editor-grid">
                    <Field label="Description / mission" wide>
                      <textarea
                        onChange={(event) => setInitialOperationForm((current) => current ? { ...current, description: event.target.value } : null)}
                        value={initialOperationForm.description}
                      />
                    </Field>
                    <label className="project-operation-files is-wide">
                      <span>Documents de l’opération</span>
                      <span className="project-operation-file-picker">
                        <FileUp aria-hidden="true" size={18} />
                        <input multiple onChange={(event) => setInitialOperationFiles(Array.from(event.target.files || []))} type="file" />
                        <strong>{initialOperationFiles.length > 0 ? `${initialOperationFiles.length} fichier(s) sélectionné(s)` : 'Ajouter un ou plusieurs documents'}</strong>
                      </span>
                    </label>
                  </div>
                </section>
              ) : null}
              {!isCharter ? (
                <>
                  <Field label="Début du projet"><input onInput={(event) => {
                    const value = event.currentTarget.value;
                    setForm((current) => ({ ...current, ...projectStartDateFields(value) }));
                  }} type="date" value={form.startsOn} /></Field>
                  <Field label="Fin du projet"><input onInput={(event) => {
                    const value = event.currentTarget.value;
                    setForm((current) => ({ ...current, ...projectEndDateFields(value) }));
                  }} type="date" value={form.endsOn} /></Field>
                </>
              ) : null}
              <Field label={isCharter ? '7. Date de livraison' : 'Livraison'}><input onChange={(event) => update('deliveryAt', event.target.value)} type="datetime-local" value={form.deliveryAt} /></Field>
              <Field label={isCharter ? '9. Date de restitution' : 'Restitution'}><input onChange={(event) => update('redeliveryAt', event.target.value)} type="datetime-local" value={form.redeliveryAt} /></Field>
              {!isTowage && !isCharter ? (
                <>
                  <Field label="Début d’affrètement"><input onChange={(event) => update('charterStartsAt', event.target.value)} type="datetime-local" value={form.charterStartsAt} /></Field>
                  <Field label="Fin d’affrètement"><input onChange={(event) => update('charterEndsAt', event.target.value)} type="datetime-local" value={form.charterEndsAt} /></Field>
                </>
              ) : null}
              <PortSelect label={isTowage ? '7. Lieu de prise en charge · Port de livraison' : isCharter ? '7. Port de livraison' : 'Port de livraison'} onChange={(value) => update('deliveryPort', value)} value={form.deliveryPort} />
              <PortSelect label={isTowage ? '9. Lieu de destination · Port de restitution' : isCharter ? '9. Port de restitution' : 'Port de restitution'} onChange={(value) => update('redeliveryPort', value)} value={form.redeliveryPort} />
              {isCharter ? (
                <label className="project-editor-check is-wide">
                  <input
                    checked={form.supplytimeData.bareboat_delivery_by_truck === 'true'}
                    onChange={(event) => update('supplytimeData', {
                      ...form.supplytimeData,
                      bareboat_delivery_by_truck: String(event.target.checked),
                    })}
                    type="checkbox"
                  />
                  {BAREBOAT_DELIVERY_TRUCK_LABEL}
                </label>
              ) : null}
              {isTowage ? (
                <>
                  <Field label="8. Créneau de départ" wide>
                    <input
                      onChange={(event) => update('supplytimeData', { ...form.supplytimeData, departure_window: event.target.value })}
                      value={form.supplytimeData.departure_window || ''}
                    />
                  </Field>
                  <Field label="10. Temps prévu pour la connexion et autres opérations connexes">
                    <input
                      onChange={(event) => update('supplytimeData', { ...form.supplytimeData, connection_time: event.target.value })}
                      value={form.supplytimeData.connection_time || ''}
                    />
                  </Field>
                  <Field label="11. Temps prévu pour la déconnexion et autres opérations connexes">
                    <input
                      onChange={(event) => update('supplytimeData', { ...form.supplytimeData, disconnection_time: event.target.value })}
                      value={form.supplytimeData.disconnection_time || ''}
                    />
                  </Field>
                </>
              ) : null}
              {isCommercialOffer ? (
                <section className="project-commercial-reserves is-wide" aria-label="Réserves commerciales">
                  <div>
                    <strong>RÉSERVES COMMERCIALES</strong>
                    <small>Seules les réserves sélectionnées ou saisies apparaîtront sur l’offre.</small>
                  </div>
                  <label>
                    <input
                      checked={form.supplytimeData[COMMERCIAL_RESERVE_AVAILABILITY_KEY] === 'true'}
                      onChange={(event) => update('supplytimeData', {
                        ...form.supplytimeData,
                        [COMMERCIAL_RESERVE_AVAILABILITY_KEY]: String(event.target.checked),
                      })}
                      type="checkbox"
                    />
                    <span>{COMMERCIAL_RESERVE_AVAILABILITY}</span>
                  </label>
                  <label>
                    <input
                      checked={form.supplytimeData[COMMERCIAL_RESERVE_WEATHER_KEY] === 'true'}
                      onChange={(event) => update('supplytimeData', {
                        ...form.supplytimeData,
                        [COMMERCIAL_RESERVE_WEATHER_KEY]: String(event.target.checked),
                      })}
                      type="checkbox"
                    />
                    <span>{COMMERCIAL_RESERVE_WEATHER}</span>
                  </label>
                  <label className="project-commercial-reserves-other">
                    <span>Autre réserve</span>
                    <textarea
                      onChange={(event) => update('supplytimeData', {
                        ...form.supplytimeData,
                        [COMMERCIAL_RESERVE_OTHER_KEY]: event.target.value,
                      })}
                      rows={2}
                      value={form.supplytimeData[COMMERCIAL_RESERVE_OTHER_KEY] || ''}
                    />
                  </label>
                </section>
              ) : null}
            </div>
          </fieldset> : null}

          <fieldset disabled={isQuote && editorBusy} hidden={activeStep !== 'offer' && !(isBimco && activeStep === 'billing')} id="project-step-offer">
            <legend><span>{isQuote ? 3 : isBimco ? 4 : 2}</span> {isBimco ? 'Conditions tarifaires' : normalizedContractType}</legend>
            <div className="project-editor-grid">
              {!isQuote ? <label className="project-owner-identity is-wide">
                <span>{isTowage ? '3. Armateur · Identité armateur' : isCharter ? '3. Propriétaire · Identité contractuelle' : 'Identité armateur'}</span>
                <textarea onChange={(event) => update('ownerIdentity', event.target.value)} rows={3} value={form.ownerIdentity} />
              </label> : vesselFields}
              {isTowage ? towedAssetFields : null}
              {isTowage ? (
                <section className="project-contract-form-section is-wide" aria-label="Remorqueur">
                  <h3><label htmlFor="project-primary-vessel">5. Remorqueur · Navire principal *</label></h3>
                  {primaryVesselSelect}
                </section>
              ) : null}
              {isTowage ? (
                <section className="project-contract-form-section is-wide" aria-label="Conditions du contrat de remorquage">
                  <h3>Conditions financières et particulières</h3>
                  <div className="project-editor-grid">
                    {[
                      ['optional_costs', '13. Coûts additionnels facultatifs'],
                      ['box23_payment', '15. Conditions de paie'],
                      ['special_conditions', '17. Autres conditions particulières'],
                    ].map(([key, label]) => (
                      <Field key={key} label={label} wide>
                        <textarea
                          onChange={(event) => update('supplytimeData', { ...form.supplytimeData, [key]: event.target.value })}
                          rows={key === 'box23_payment' ? 4 : 3}
                          value={form.supplytimeData[key] || ''}
                        />
                      </Field>
                    ))}
                  </div>
                </section>
              ) : null}
              {isCharter ? (
                <section className="project-contract-form-sections is-wide" aria-label="Cases du contrat d'affrètement">
                  <section className="project-contract-form-section">
                    <h3>Parties et lieu de signature</h3>
                    <div className="project-editor-grid">
                      <Field label="1. Lieu de signature">
                        <input onChange={(event) => update('supplytimeData', { ...form.supplytimeData, bareboat_contract_place: event.target.value })} value={form.supplytimeData.bareboat_contract_place || ''} />
                      </Field>
                      <Field label="1. Date de signature">
                        <input onChange={(event) => update('supplytimeData', { ...form.supplytimeData, bareboat_contract_date: event.target.value })} type="date" value={form.supplytimeData.bareboat_contract_date || ''} />
                      </Field>
                      <Field label="2. Affréteur · Identité contractuelle (facultatif)" wide>
                        <textarea
                          onChange={(event) => update('supplytimeData', { ...form.supplytimeData, bareboat_charterer_identity: event.target.value })}
                          placeholder="Reprise automatique de la fiche client"
                          rows={4}
                          value={form.supplytimeData.bareboat_charterer_identity || ''}
                        />
                      </Field>
                    </div>
                  </section>
                  <section className="project-contract-form-section">
                    <h3>Navire et titres de navigation</h3>
                    <div className="project-editor-grid">
                      {vesselFields}
                      <Field label="4. Refit / complément à l’année de construction">
                        <input onChange={(event) => update('supplytimeData', { ...form.supplytimeData, bareboat_refit_details: event.target.value })} placeholder="Ex. Refit 2023" value={form.supplytimeData.bareboat_refit_details || ''} />
                      </Field>
                      <Field label="4. Limites d’exploitation">
                        <input onChange={(event) => update('supplytimeData', { ...form.supplytimeData, bareboat_operating_limits: event.target.value })} placeholder="Reprise automatique de la fiche navire" value={form.supplytimeData.bareboat_operating_limits || ''} />
                      </Field>
                      <Field label="5. Dernière visite administrative">
                        <input readOnly type="date" value={bareboatCertificateFields?.lastAdminVisitIso || ''} />
                      </Field>
                      <Field label="6. Permis de navigation">
                        <input readOnly value={bareboatCertificateFields?.navigationPermitLabel || ''} />
                      </Field>
                      <Field label="6. Permis d’armement">
                        <input readOnly value={bareboatCertificateFields?.manningPermitLabel || ''} />
                      </Field>
                      {certificateLoadError ? <p className="form-error is-wide" role="status">{certificateLoadError}</p> : null}
                    </div>
                  </section>
                  <section className="project-contract-form-section">
                    <h3>Durée et prolongations</h3>
                    <div className="project-editor-grid">
                      <Field label="11. Durée minimale (facultatif)">
                        <input onChange={(event) => update('supplytimeData', { ...form.supplytimeData, bareboat_minimum_duration: event.target.value })} placeholder="Calculée depuis les dates si vide" value={form.supplytimeData.bareboat_minimum_duration || ''} />
                      </Field>
                      <Field label="12. Options de prolongation" wide>
                        <input onChange={(event) => update('supplytimeData', { ...form.supplytimeData, bareboat_extension_options: event.target.value })} value={form.supplytimeData.bareboat_extension_options || ''} />
                      </Field>
                      <Field label="14. Indemnité de fin de contrat anticipé" wide>
                        <input onChange={(event) => update('supplytimeData', { ...form.supplytimeData, bareboat_early_termination_indemnity: event.target.value })} value={form.supplytimeData.bareboat_early_termination_indemnity || ''} />
                      </Field>
                    </div>
                  </section>
                  <section className="project-contract-form-section">
                    <h3>Assurance et droit applicable</h3>
                    <div className="project-editor-grid">
                      <Field label="15. Valeur à assurer (Si applicable)">
                        <input onChange={(event) => update('supplytimeData', { ...form.supplytimeData, bareboat_insured_value: event.target.value })} placeholder="Ex. 40 000 € HT" value={form.supplytimeData.bareboat_insured_value || ''} />
                      </Field>
                      <Field label="16. Assurance à la charge de">
                        <input onChange={(event) => update('supplytimeData', { ...form.supplytimeData, bareboat_insurance_payer: event.target.value })} value={form.supplytimeData.bareboat_insurance_payer || ''} />
                      </Field>
                      <Field label="17. Loi applicable">
                        <input onChange={(event) => update('supplytimeData', { ...form.supplytimeData, bareboat_applicable_law: event.target.value })} value={form.supplytimeData.bareboat_applicable_law || ''} />
                      </Field>
                      <Field label="18. Juridiction compétente">
                        <input onChange={(event) => update('supplytimeData', { ...form.supplytimeData, bareboat_jurisdiction: event.target.value })} value={form.supplytimeData.bareboat_jurisdiction || ''} />
                      </Field>
                    </div>
                  </section>
                  <section className="project-contract-form-section">
                    <h3>Signataires du contrat</h3>
                    <div className="project-editor-grid">
                      <Field label="19. Signataire de l’affréteur">
                        <input onChange={(event) => update('supplytimeData', { ...form.supplytimeData, bareboat_charterer_signatory: event.target.value })} placeholder="Représentant du client" value={form.supplytimeData.bareboat_charterer_signatory || ''} />
                      </Field>
                      <Field label="20. Signataire du propriétaire">
                        <input onChange={(event) => update('supplytimeData', { ...form.supplytimeData, bareboat_owner_signatory: event.target.value })} placeholder="Émetteur connecté" value={form.supplytimeData.bareboat_owner_signatory || ''} />
                      </Field>
                      <Field label="20. Fonction du signataire propriétaire">
                        <input onChange={(event) => update('supplytimeData', { ...form.supplytimeData, bareboat_owner_signatory_function: event.target.value })} placeholder="Fonction de l’émetteur" value={form.supplytimeData.bareboat_owner_signatory_function || ''} />
                      </Field>
                    </div>
                  </section>
                </section>
              ) : null}
              {isCommercialOffer ? (
                <section aria-label="Présentation des conditions commerciales" className="project-commercial-conditions-mode is-wide">
                  <div>
                    <strong>Présentation des conditions commerciales</strong>
                    <small>Choisissez la saisie tarifaire détaillée ou une description libre avec annexes. Le contenu masqué reste conservé.</small>
                  </div>
                  <div role="radiogroup" aria-label="Format des conditions commerciales">
                    <label className={commercialConditionsMode === 'structured' ? 'is-selected' : undefined}>
                      <input
                        checked={commercialConditionsMode === 'structured'}
                        name="commercial-conditions-mode"
                        onChange={() => update('supplytimeData', {
                          ...form.supplytimeData,
                          [COMMERCIAL_CONDITIONS_MODE_KEY]: 'structured',
                        })}
                        type="radio"
                        value="structured"
                      />
                      <span><strong>Conditions détaillées</strong><small>{isQuote ? 'Loyer et description de la prestation, mobilisation et démobilisation.' : 'Loyer, mobilisation, démobilisation et descriptions associées.'}</small></span>
                    </label>
                    <label className={commercialConditionsMode === 'free_text' ? 'is-selected' : undefined}>
                      <input
                        checked={commercialConditionsMode === 'free_text'}
                        name="commercial-conditions-mode"
                        onChange={() => update('supplytimeData', {
                          ...form.supplytimeData,
                          [COMMERCIAL_CONDITIONS_MODE_KEY]: 'free_text',
                        })}
                        type="radio"
                        value="free_text"
                      />
                      <span><strong>Description libre et annexes</strong><small>Un texte complet, mis en forme en Aptos, complété par vos pièces jointes.</small></span>
                    </label>
                  </div>
                </section>
              ) : null}
              {isCommercialOffer && commercialConditionsMode === 'free_text' ? (
                <section aria-label="Conditions commerciales libres" className="project-commercial-conditions-free is-wide">
                  <RichField label="Description des conditions">
                    <div className="project-service-rich-field is-large">
                      <ServiceNoteRichTextEditor
                        ariaLabel="Description des conditions"
                        onChange={(value) => update('supplytimeData', {
                          ...form.supplytimeData,
                          [COMMERCIAL_CONDITIONS_DESCRIPTION_KEY]: value,
                        })}
                        placeholder="Décrivez les conditions commerciales, le périmètre inclus, les exclusions et les modalités particulières…"
                        toolbarLabel="Mise en forme de la description des conditions"
                        value={form.supplytimeData[COMMERCIAL_CONDITIONS_DESCRIPTION_KEY] || ''}
                      />
                    </div>
                  </RichField>
                  <div className="project-commercial-condition-attachments">
                    <div>
                      <strong>Pièces jointes aux conditions</strong>
                      <small>Elles seront classées dans Offre Commerciale · Prestation annexe et pourront accompagner le PDF.</small>
                    </div>
                    <label className="project-document-upload-target">
                      <span>Annexes commerciales</span>
                      <span><FileUp aria-hidden="true" size={17} /><strong>Ajouter des fichiers</strong></span>
                      <input
                        aria-label="Ajouter des pièces jointes aux conditions"
                        multiple
                        onChange={(event) => {
                          addProjectAttachmentFiles('commercial_offer', 'commercial_appendix', event.target.files);
                          event.currentTarget.value = '';
                        }}
                        type="file"
                      />
                    </label>
                    {commercialConditionAttachmentDrafts.map((draft) => (
                      <div className="project-commercial-condition-attachment" key={draft.id}>
                        <FileText aria-hidden="true" size={16} />
                        <span><strong>{draft.file.name}</strong><small>À enregistrer avec le projet</small></span>
                        <button aria-label={`Retirer ${draft.file.name}`} onClick={() => setProjectAttachmentDrafts((drafts) => drafts.filter((item) => item.id !== draft.id))} type="button">
                          <X aria-hidden="true" size={15} />
                        </button>
                      </div>
                    ))}
                    {savedQuoteAnnexDrafts.map((draft) => (
                      <div className="project-commercial-condition-attachment" key={draft.id}>
                        <FileText aria-hidden="true" size={16} />
                        <span><strong>{draft.file.name}</strong><small>Classée dans le projet</small></span>
                        <div>
                          <button
                            aria-label={`Retirer ${draft.file.name} de l’export`}
                            className="sp-button sp-button--secondary"
                            onClick={() => setSavedQuoteAnnexDrafts((drafts) => drafts.filter((item) => item.id !== draft.id))}
                            type="button"
                          >
                            Retirer de l’export
                          </button>
                        </div>
                      </div>
                    ))}
                    {commercialConditionAttachments.map((document) => (
                      <div className="project-commercial-condition-attachment" key={document.id}>
                        <FileText aria-hidden="true" size={16} />
                        <span><strong>{document.fileName}</strong><small>Déjà classé dans BBTM</small></span>
                        <ProjectStoredDocumentLink client={client} document={document} />
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}
              {isQuote && commercialConditionsMode === 'structured' ? <>{mobilisationFeeField}{demobilisationFeeField}</> : null}
              {(isCommercialOffer && commercialConditionsMode === 'structured') || isTowage || isCharter ? (
                <Field label={isTowage ? '12. Tarif forfaitaire HT · Loyer d’affrètement' : isCharter ? '13. Loyer journalier' : 'Loyer d’affrètement'} wide>
                  <span className="project-commercial-hire-input">
                    <input
                      min="0"
                      onChange={(event) => setForm((current) => ({
                        ...current,
                        charterHire: optionalNumber(event.target.value),
                        hireCurrency: 'EUR',
                        hireUnit: isTowage ? '' : 'jour',
                      }))}
                      step="0.01"
                      type="number"
                      value={form.charterHire ?? ''}
                    />
                    <strong>{isTowage ? '€ HT' : isCharter ? '€ HT / jour' : '€ / jour'}</strong>
                  </span>
                </Field>
              ) : null}
              {isQuote ? (
                <>
                  <Field label="Début d’affrètement">
                    <input
                      onChange={(event) => {
                        const charterStartsAt = event.target.value;
                        setForm((current) => ({
                          ...current,
                          charterStartsAt,
                          locationPlan: current.locationPlan
                            ? projectLocationRouteEtas({ ...current.locationPlan, etd: charterStartsAt }, selectedVessel?.maxSpeedKnots)
                            : current.locationPlan,
                        }));
                      }}
                      type="datetime-local"
                      value={form.charterStartsAt}
                    />
                  </Field>
                  <Field label="Durée de l’affrètement en jours">
                    <input
                      min="1"
                      name={COMMERCIAL_QUOTE_DURATION_DAYS_KEY}
                      onChange={(event) => update('supplytimeData', {
                        ...form.supplytimeData,
                        [COMMERCIAL_QUOTE_DURATION_DAYS_KEY]: event.target.value,
                      })}
                      ref={charterDurationInput}
                      step="1"
                      type="number"
                      value={form.supplytimeData[COMMERCIAL_QUOTE_DURATION_DAYS_KEY] ?? ''}
                    />
                  </Field>
                </>
              ) : null}
              {isCommercialOffer && commercialConditionsMode === 'structured' ? (
                <RichField label="Description de la prestation incluse dans le loyer d’affrètement">
                  <div className="project-service-rich-field">
                    <ServiceNoteRichTextEditor
                    ariaLabel="Description de la prestation incluse dans le loyer d’affrètement"
                    onChange={(value) => update('supplytimeData', {
                      ...form.supplytimeData,
                      [COMMERCIAL_CHARTER_HIRE_DESCRIPTION_KEY]: value,
                    })}
                    placeholder="Précisez la prestation comprise dans le loyer…"
                    toolbarLabel="Mise en forme de la prestation incluse dans le loyer"
                    value={form.supplytimeData[COMMERCIAL_CHARTER_HIRE_DESCRIPTION_KEY] || ''}
                  />
                  </div>
                </RichField>
              ) : null}
              {!isTowage ? (
              <>
              {!isQuote && (!isCommercialOffer || commercialConditionsMode === 'structured') ? mobilisationFeeField : null}
              {!isQuote && isCommercialOffer && commercialConditionsMode === 'structured' ? (
                <RichField label="Description de la prestation incluse dans les frais de mobilisation">
                  <div className="project-service-rich-field">
                    <ServiceNoteRichTextEditor
                    ariaLabel="Description de la prestation incluse dans les frais de mobilisation"
                    onChange={(value) => update('supplytimeData', {
                      ...form.supplytimeData,
                      [COMMERCIAL_MOBILISATION_DESCRIPTION_KEY]: value,
                    })}
                    placeholder="Précisez la prestation comprise dans les frais de mobilisation…"
                    toolbarLabel="Mise en forme de la prestation incluse dans la mobilisation"
                    value={form.supplytimeData[COMMERCIAL_MOBILISATION_DESCRIPTION_KEY] || ''}
                  />
                  </div>
                </RichField>
              ) : null}
              {!isQuote && (!isCommercialOffer || commercialConditionsMode === 'structured') ? demobilisationFeeField : null}
              {!isQuote && isCommercialOffer && commercialConditionsMode === 'structured' ? (
                <RichField label="Description de la prestation incluse dans les frais de démobilisation">
                  <div className="project-service-rich-field">
                    <ServiceNoteRichTextEditor
                    ariaLabel="Description de la prestation incluse dans les frais de démobilisation"
                    onChange={(value) => update('supplytimeData', {
                      ...form.supplytimeData,
                      [COMMERCIAL_DEMOBILISATION_DESCRIPTION_KEY]: value,
                    })}
                    placeholder="Précisez la prestation comprise dans les frais de démobilisation…"
                    toolbarLabel="Mise en forme de la prestation incluse dans la démobilisation"
                    value={form.supplytimeData[COMMERCIAL_DEMOBILISATION_DESCRIPTION_KEY] || ''}
                  />
                  </div>
                </RichField>
              ) : null}
              {!isQuote && (!isCommercialOffer || commercialConditionsMode === 'structured') ? (
                <Field label="Devise des frais" wide={isCommercialOffer}>
                  <select onChange={(event) => update('feeCurrency', event.target.value)} value={form.feeCurrency || 'EUR'}>
                    {form.feeCurrency && !PROJECT_CURRENCIES.some((currency) => currency.code === form.feeCurrency)
                      ? <option value={form.feeCurrency}>{form.feeCurrency}</option>
                      : null}
                    {PROJECT_CURRENCIES.map((currency) => <option key={currency.code} value={currency.code}>{currency.label}</option>)}
                  </select>
                </Field>
              ) : null}
              {!isCommercialOffer && !isCharter ? (
                <Field label="Loyer en prolongation"><input min="0" onChange={(event) => update('extensionHire', optionalNumber(event.target.value))} step="0.01" type="number" value={form.extensionHire ?? ''} /></Field>
              ) : null}
              {isQuote ? (
                <Field label="Fuel" wide>
                  <select
                    onChange={(event) => update('supplytimeData', { ...form.supplytimeData, box19_special_fuel: event.target.value })}
                    value={form.supplytimeData.box19_special_fuel}
                  >
                    <option value={QUOTE_FUEL_EXCLUDED}>{QUOTE_FUEL_EXCLUDED}</option>
                    <option value={QUOTE_FUEL_INCLUDED}>{QUOTE_FUEL_INCLUDED}</option>
                  </select>
                </Field>
              ) : !isCharter ? (
              <Field label="Fuel" wide>
                <input
                  onChange={(event) => update('supplytimeData', { ...form.supplytimeData, box19_special_fuel: event.target.value })}
                  type="text"
                  value={form.supplytimeData.box19_special_fuel || ''}
                />
              </Field>
              ) : null}
              {!isCommercialOffer && !isCharter ? (
              <section className="project-hire-periods is-wide" aria-label="Barème des loyers d’affrètement">
                <div className="project-hire-periods-heading">
                  <div><strong>Barème des loyers d’affrètement</strong><small>Le tarif applicable est déterminé automatiquement pour chaque date d’opération.</small></div>
                  <button
                    onClick={() => setHirePeriods((periods) => [...periods, {
                      startsOn: periods.at(-1)?.endsOn ? nextDate(periods.at(-1)?.endsOn || '') : form.startsOn || new Date().toISOString().slice(0, 10),
                      endsOn: '',
                      charterHire: periods.at(-1)?.charterHire ?? null,
                      standbyHire: periods.at(-1)?.standbyHire ?? periods.at(-1)?.charterHire ?? null,
                      weatherStandbyHire: periods.at(-1)?.weatherStandbyHire ?? periods.at(-1)?.charterHire ?? null,
                      hireCurrency: periods.at(-1)?.hireCurrency || 'EUR',
                      hireUnit: periods.at(-1)?.hireUnit || 'jour',
                    }])}
                    type="button"
                  ><Plus aria-hidden="true" size={15} /> Ajouter une période</button>
                </div>
                {hirePeriods.map((period, index) => (
                  <div className="project-hire-period-row" key={index}>
                    <label>Début *<input onChange={(event) => setHirePeriods((periods) => periods.map((item, itemIndex) => itemIndex === index ? { ...item, startsOn: event.target.value } : item))} required type="date" value={period.startsOn} /></label>
                    <label>Fin<input onChange={(event) => setHirePeriods((periods) => periods.map((item, itemIndex) => itemIndex === index ? { ...item, endsOn: event.target.value } : item))} type="date" value={period.endsOn} /></label>
                    <label>En Opération *<input min="0" onChange={(event) => setHirePeriods((periods) => periods.map((item, itemIndex) => itemIndex === index ? { ...item, charterHire: optionalNumber(event.target.value) } : item))} required step="0.01" type="number" value={period.charterHire ?? ''} /></label>
                    <label>Stand-by *<input min="0" onChange={(event) => setHirePeriods((periods) => periods.map((item, itemIndex) => itemIndex === index ? { ...item, standbyHire: optionalNumber(event.target.value) } : item))} required step="0.01" type="number" value={period.standbyHire ?? ''} /></label>
                    <label>Weather Stand-by *<input min="0" onChange={(event) => setHirePeriods((periods) => periods.map((item, itemIndex) => itemIndex === index ? { ...item, weatherStandbyHire: optionalNumber(event.target.value) } : item))} required step="0.01" type="number" value={period.weatherStandbyHire ?? ''} /></label>
                    <label>Devise *<input maxLength={3} onChange={(event) => setHirePeriods((periods) => periods.map((item, itemIndex) => itemIndex === index ? { ...item, hireCurrency: event.target.value.toUpperCase() } : item))} required value={period.hireCurrency} /></label>
                    <label>Unité *<input onChange={(event) => setHirePeriods((periods) => periods.map((item, itemIndex) => itemIndex === index ? { ...item, hireUnit: event.target.value } : item))} required value={period.hireUnit} /></label>
                    <button aria-label={`Supprimer la période tarifaire ${index + 1}`} onClick={() => setHirePeriods((periods) => periods.filter((_, itemIndex) => itemIndex !== index))} type="button"><X aria-hidden="true" size={16} /></button>
                  </div>
                ))}
                {!hirePeriods.length ? <p>Aucune période tarifaire. Ajoutez-en une pour alimenter automatiquement les opérations.</p> : null}
              </section>
              ) : null}
              </>
              ) : null}
            </div>
          </fieldset>

          {isBimco ? (
            <fieldset hidden={activeStep !== 'billing'} id="project-step-billing">
              <legend><span>4</span> Facturation</legend>
              <div className="project-editor-grid">
                {vesselFields}
                {operationSupportFields}
              </div>
            </fieldset>
          ) : null}

          {!isQuote ? <fieldset hidden={activeStep !== 'bimco'} id="project-step-bimco">
            <legend><span>2</span> BIMCO</legend>
            <div className="project-editor-grid">
              <Field label="Limite d’affectation navire"><input onChange={(event) => update('vesselAssignmentLimit', event.target.value)} value={form.vesselAssignmentLimit} /></Field>
              <Field label="Nombre de prolongations"><input min="1" onChange={(event) => update('extensionCount', optionalNumber(event.target.value))} step="1" type="number" value={form.extensionCount ?? ''} /></Field>
              <Field label="Durée de prolongation"><input min="0.01" onChange={(event) => update('extensionDuration', optionalNumber(event.target.value))} step="0.01" type="number" value={form.extensionDuration ?? ''} /></Field>
              <Field label="Unité de prolongation"><input onChange={(event) => update('extensionUnit', event.target.value)} value={form.extensionUnit} /></Field>
              <Field label="Période de reconduction"><input onChange={(event) => update('autoExtensionPeriod', event.target.value)} value={form.autoExtensionPeriod} /></Field>
              <Field label="Maximum de jours"><input min="0" onChange={(event) => update('maxExtensionDays', optionalNumber(event.target.value))} step="1" type="number" value={form.maxExtensionDays ?? ''} /></Field>
              <Field label="Période maximale d’audit"><input onChange={(event) => update('maxAuditPeriod', event.target.value)} value={form.maxAuditPeriod} /></Field>
            </div>
            <div className="project-supplytime-editor">
              {BIMCO_P144_BUSINESS_GROUPS.map((group) => (
                <section key={group.id}>
                  <h3>{group.label}</h3>
                  {group.fields.map((field) => (
                    <Field key={field.key} label={field.label} wide>
                      <textarea
                        onChange={(event) => update('supplytimeData', { ...form.supplytimeData, [field.key]: event.target.value })}
                        value={form.supplytimeData[field.key] || ''}
                      />
                    </Field>
                  ))}
                </section>
              ))}
            </div>
          </fieldset> : null}

          <fieldset disabled={isQuote && editorBusy} hidden={activeStep !== 'location'} id="project-step-location">
            <legend><span>{isQuote ? 2 : 5}</span> Localisation</legend>
            {isQuote ? (
              <div className="project-editor-grid">
                <PortSelect label="Port de livraison" onChange={(value) => update('deliveryPort', value)} value={form.deliveryPort} />
                <PortSelect label="Port de restitution" onChange={(value) => update('redeliveryPort', value)} value={form.redeliveryPort} />
              </div>
            ) : null}
            {activeStep === 'location' && (
              <ProjectLocationEditor
                arrivalPort={form.redeliveryPort}
                departurePort={form.deliveryPort}
                disabled={editorBusy}
                fixedEtd={isQuote ? form.charterStartsAt : undefined}
                fuelReference={fuelReference}
                key={form.projectId || 'new'}
                onChange={(value) => setForm((current) => ({
                  ...current,
                  locationPlan: isQuote && !current.locationPlan
                    ? { ...value, includeVoyageEstimateInPdf: false }
                    : value,
                }))}
                projectId={form.projectId ? String(form.projectId) : undefined}
                towing={isTowage}
                value={form.locationPlan}
                vessel={selectedVessel}
              />
            )}
          </fieldset>
          {isQuote ? (
            <fieldset hidden={activeStep !== 'emission'} id="project-step-emission">
              <legend><span>4</span> Émission du document</legend>
              <ProjectQuoteEmission
                annexDocuments={commercialConditionAttachments}
                annexFiles={[...savedQuoteAnnexDrafts, ...commercialConditionAttachmentDrafts].map((draft) => draft.file)}
                brochureVessels={eligibleVessels}
                client={client}
                emitter={documentEmitter}
                form={form}
                fuelReference={fuelReference}
                isSaving={isSaving}
                onExportingChange={handleQuoteExportingChange}
                onIncludeLocationChange={(includeInPdf) => updateQuoteLocationOptions({ includeInPdf })}
                onVoyageRecapChange={(includeVoyageEstimateInPdf) => updateQuoteLocationOptions({ includeVoyageEstimateInPdf })}
                prepareExport={() => saveProjectForm(true)}
                projectClient={selectedClientContact}
                vessel={selectedVessel}
              />
            </fieldset>
          ) : <fieldset hidden={activeStep !== 'documents'} id="project-step-documents">
            <legend><span>{isBimco ? 6 : 4}</span> Documents</legend>
            <section className="project-document-library" aria-label="Pièces jointes du projet">
              <div className="project-document-library-heading">
                <div>
                  <strong>Pièces jointes classées</strong>
                  <small>Ajoutez plusieurs documents par catégorie, avec ou sans date d’échéance.</small>
                </div>
                <button onClick={() => setDocumentCategoriesEditing((editing) => !editing)} type="button">
                  {documentCategoriesEditing ? 'Terminer' : 'Modifier les catégories'}
                </button>
              </div>

              {documentCategoriesEditing ? (
                <div className="project-document-category-editor">
                  {rootDocumentCategories.map((category) => {
                    const subcategories = activeDocumentCategories.filter((item) => item.parentKey === category.key);
                    return <section key={category.key}>
                      <div>
                        <input
                          aria-label={`Nom de la catégorie ${category.label}`}
                          onChange={(event) => updateDocumentCategory(category.key, event.target.value)}
                          value={category.label}
                        />
                        <button aria-label={`Supprimer la catégorie ${category.label}`} onClick={() => removeDocumentCategory(category.key)} type="button">
                          <X aria-hidden="true" size={15} />
                        </button>
                      </div>
                      {subcategories.map((subcategory) => <div className="project-document-subcategory-editor" key={subcategory.key}>
                        <input
                          aria-label={`Nom de la sous-catégorie ${subcategory.label}`}
                          onChange={(event) => updateDocumentCategory(subcategory.key, event.target.value)}
                          value={subcategory.label}
                        />
                        <button aria-label={`Supprimer la sous-catégorie ${subcategory.label}`} onClick={() => removeDocumentCategory(subcategory.key)} type="button">
                          <X aria-hidden="true" size={15} />
                        </button>
                      </div>)}
                      <button className="project-document-add-subcategory" onClick={() => addDocumentSubcategory(category.key)} type="button">
                        <Plus aria-hidden="true" size={14} /> Ajouter une sous-catégorie
                      </button>
                    </section>;
                  })}
                  <button className="project-document-add-category" onClick={addDocumentCategory} type="button">
                    <Plus aria-hidden="true" size={15} /> Ajouter une catégorie
                  </button>
                </div>
              ) : (
                <div className="project-document-category-list">
                  {rootDocumentCategories.map((category) => {
                    const subcategories = activeDocumentCategories.filter((item) => item.parentKey === category.key);
                    const uploadTargets = subcategories.length > 0 ? subcategories : [category];
                    return <section key={category.key}>
                      <h3>{category.label}</h3>
                      <div>
                        {uploadTargets.map((target) => <label className="project-document-upload-target" key={target.key}>
                          <span>{target.parentKey ? target.label : 'Documents'}</span>
                          <span>
                            <FileUp aria-hidden="true" size={17} />
                            <strong>Ajouter des fichiers</strong>
                          </span>
                          <input
                            aria-label={`Ajouter des documents · ${category.label}${target.parentKey ? ` · ${target.label}` : ''}`}
                            multiple
                            onChange={(event) => {
                              addProjectAttachmentFiles(category.key, target.parentKey ? target.key : null, event.target.files);
                              event.currentTarget.value = '';
                            }}
                            type="file"
                          />
                        </label>)}
                      </div>
                    </section>;
                  })}
                </div>
              )}

              {projectAttachmentDrafts.length > 0 ? (
                <div className="project-document-pending">
                  <h3>Documents à enregistrer</h3>
                  {projectAttachmentDrafts.map((draft) => {
                    const category = documentCategoryByKey.get(draft.categoryKey);
                    const subcategory = draft.subcategoryKey ? documentCategoryByKey.get(draft.subcategoryKey) : undefined;
                    return <div key={draft.id}>
                      <FileText aria-hidden="true" size={16} />
                      <span><strong>{draft.file.name}</strong><small>{[category?.label, subcategory?.label].filter(Boolean).join(' · ')}</small></span>
                      <label>
                        <span>Échéance facultative</span>
                        <input
                          aria-label={`Date d’échéance de ${draft.file.name}`}
                          onChange={(event) => setProjectAttachmentDrafts((drafts) => drafts.map((item) => (
                            item.id === draft.id ? { ...item, expiresOn: event.target.value } : item
                          )))}
                          type="date"
                          value={draft.expiresOn}
                        />
                      </label>
                      <button aria-label={`Retirer ${draft.file.name}`} onClick={() => setProjectAttachmentDrafts((drafts) => drafts.filter((item) => item.id !== draft.id))} type="button">
                        <X aria-hidden="true" size={15} />
                      </button>
                    </div>;
                  })}
                </div>
              ) : null}

              {projectAttachments.length > 0 ? (
                <div className="project-document-existing">
                  <h3>Documents déjà classés</h3>
                  {projectAttachments.map((document) => {
                    const category = document.categoryKey ? documentCategoryByKey.get(document.categoryKey) : undefined;
                    const subcategory = document.subcategoryKey ? documentCategoryByKey.get(document.subcategoryKey) : undefined;
                    const expired = Boolean(document.expiresOn && document.expiresOn < new Date().toISOString().slice(0, 10));
                    return <div className="project-document-existing-row" key={document.id}>
                      <FileText aria-hidden="true" size={16} />
                      <span>
                        <strong>{document.fileName}</strong>
                        <small>{[category?.label, subcategory?.label].filter(Boolean).join(' · ') || 'Document projet'}</small>
                      </span>
                      <em className={expired ? 'is-expired' : undefined}>
                        {document.expiresOn ? `${expired ? 'Échu' : 'Valide'} · ${document.expiresOn}` : 'Sans échéance'}
                      </em>
                      <ProjectStoredDocumentLink client={client} document={document} includeIcon />
                    </div>;
                  })}
                </div>
              ) : null}
            </section>
          </fieldset>}

            </main>
            <ProjectContractPreview
              client={selectedClientContact}
              emitter={documentEmitter}
              form={form}
              fuelReference={fuelReference}
              projectCode={nextProjectCode}
              towedAsset={towedAsset}
              variant={variant}
              vessel={selectedVessel}
              vesselCertificates={vesselCertificates}
            />
          </div>

          {errorMessage ? <p className="form-error" role="alert">{errorMessage}</p> : null}
          <footer>
            <button disabled={editorBusy} onClick={closeEditor} type="button">{isQuote && form.projectId ? 'Fermer' : 'Annuler'}</button>
            <button disabled={editorBusy} name="saveMode" type="submit" value="draft">Enregistrer le brouillon</button>
            <button className="is-primary" disabled={editorBusy} type="submit">
              {isSaving ? 'Enregistrement…' : isQuote ? (form.projectId ? 'Enregistrer le devis' : 'Créer le devis') : project ? 'Enregistrer le projet' : 'Créer le projet'}
            </button>
          </footer>
        </form>
      </section>
      {clientEditorOpen ? (
        <ClientEditor
          client={client}
          onClose={() => setClientEditorOpen(false)}
          onSaved={handleClientSaved}
        />
      ) : null}
    </div>
  );
}

export function ClientEditor({ client, clientRecord, onClose, onSaved }: ClientEditorProps) {
  const representative = splitRepresentativeName(clientRecord?.representedBy || '');
  const [form, setForm] = useState<ClientWriteInput>({
    clientId: clientRecord?.id ?? null,
    name: clientRecord?.name || '',
    representedBy: clientRecord?.representedBy || '',
    code: clientRecord?.code || '',
    email: clientRecord?.email || '',
    phone: clientRecord?.phone || '',
    address: clientRecord?.address || '',
    postalCode: clientRecord?.postalCode || '',
    city: clientRecord?.city || '',
    country: clientRecord?.country || '',
    website: clientRecord?.website || '',
    logoUrl: clientRecord?.logoUrl || '',
    logoStoragePath: clientRecord?.logoStoragePath || '',
    active: clientRecord?.active ?? true,
    expectedUpdatedAt: clientRecord?.updatedAt || '',
  });
  const [representativeFirstName, setRepresentativeFirstName] = useState(
    formatRepresentativeFirstName(representative.firstName),
  );
  const [representativeLastName, setRepresentativeLastName] = useState(
    formatRepresentativeLastName(representative.lastName),
  );
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  function update<K extends keyof ClientWriteInput>(key: K, value: ClientWriteInput[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage('');
    setIsSaving(true);
    try {
      const savedForm = {
        ...form,
        country: await resolveClientCountry(form),
        representedBy: combineRepresentativeName(representativeFirstName, representativeLastName),
      };
      onSaved(await saveClient(client, savedForm), savedForm);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Impossible d’enregistrer le client.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="project-editor-backdrop">
      <section aria-labelledby="client-editor-title" aria-modal="true" className="project-editor is-client" role="dialog">
        <header>
          <h2 id="client-editor-title">{clientRecord ? 'Modifier le client' : 'Créer un client'}</h2>
          <button aria-label="Fermer le formulaire client" disabled={isSaving} onClick={onClose} type="button"><X aria-hidden="true" size={20} /></button>
        </header>
        <form onSubmit={submit}>
          <div className="project-editor-grid">
            <Field label="Nom du client *" wide><input autoFocus onChange={(event) => update('name', event.target.value)} required value={form.name} /></Field>
            <section aria-labelledby="client-representative-title" className="project-client-representative">
              <strong id="client-representative-title">Représenté par :</strong>
              <div>
                <Field label="Prénom">
                  <input
                    onChange={(event) => setRepresentativeFirstName(formatRepresentativeFirstName(event.target.value))}
                    value={representativeFirstName}
                  />
                </Field>
                <Field label="NOM">
                  <input
                    onChange={(event) => setRepresentativeLastName(formatRepresentativeLastName(event.target.value))}
                    value={representativeLastName}
                  />
                </Field>
              </div>
            </section>
            <Field label="Code"><input onChange={(event) => update('code', event.target.value)} value={form.code} /></Field>
            <Field label="Courriel"><input onChange={(event) => update('email', event.target.value)} type="email" value={form.email} /></Field>
            <Field label="Téléphone"><input onChange={(event) => update('phone', event.target.value)} type="tel" value={form.phone} /></Field>
            <Field label="Adresse" wide><textarea onChange={(event) => update('address', event.target.value)} value={form.address} /></Field>
            <ClientLocationFields
              onChange={(patch) => setForm((current) => ({ ...current, ...patch }))}
              value={form}
            />
            <label className="project-editor-check"><input checked={form.active} onChange={(event) => update('active', event.target.checked)} type="checkbox" /> Client actif</label>
          </div>
          {errorMessage ? <p className="form-error" role="alert">{errorMessage}</p> : null}
          <footer>
            <button disabled={isSaving} onClick={onClose} type="button">Annuler</button>
            <button disabled={isSaving} type="submit">{isSaving ? 'Enregistrement…' : 'Enregistrer dans Supabase'}</button>
          </footer>
        </form>
      </section>
    </div>
  );
}

function dateOnly(value?: string): string {
  return value ? value.slice(0, 10) : '';
}

export function ProjectPlanningEditor({
  canViewCharterHire = true,
  client,
  contract,
  initialEndsOn,
  initialStartsOn,
  initialVesselIds,
  onClose,
  onSaved,
  occurrence,
  operationDocuments = [],
  project,
  vessels,
}: ProjectPlanningEditorProps) {
  const defaultVesselIds = initialVesselIds?.length
    ? initialVesselIds
    : occurrence?.vesselIds?.length
      ? occurrence.vesselIds
      : [occurrence?.primaryVesselId ?? project.primaryVesselId].filter((id): id is number => Boolean(id));
  const operationStartsOn = dateOnly(initialStartsOn || occurrence?.startsOn || project.deliveryAt || project.charterStartsAt || project.startsOn);
  const defaultContractHire = contractHireAtDate(contract, operationStartsOn);
  const [form, setForm] = useState<ProjectPlanningOccurrenceWriteInput>({
    occurrenceId: occurrence?.id ?? null,
    projectId: project.id,
    startsOn: operationStartsOn,
    endsOn: dateOnly(initialEndsOn || occurrence?.endsOn || project.redeliveryAt || project.charterEndsAt || project.endsOn),
    vesselIds: defaultVesselIds.length > 0 ? defaultVesselIds : [0],
    status: normalizeProjectStatus(occurrence?.status),
    description: occurrence?.description || projectDescriptionToPlainText(project.description),
    charterHire: canViewCharterHire ? occurrence?.charterHire ?? defaultContractHire?.charterHire ?? null : null,
    hireCurrency: canViewCharterHire ? occurrence?.hireCurrency || defaultContractHire?.hireCurrency || 'EUR' : '',
    hireUnit: canViewCharterHire ? occurrence?.hireUnit || defaultContractHire?.hireUnit || 'jour' : '',
    charterHireOverride: canViewCharterHire ? occurrence?.charterHireOverride ?? false : undefined,
  });
  const [files, setFiles] = useState<File[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const eligibleVessels = vessels.filter((vessel) => (
    vessel.active
    || defaultVesselIds.includes(vessel.id)
    || vessel.id === project.primaryVesselId
    || vessel.id === project.secondaryVesselId
  ));

  useEffect(() => {
    if (!canViewCharterHire || contract || !form.startsOn || form.charterHireOverride || typeof client.from !== 'function') return;
    let active = true;
    void client
      .from('project_contract_hire_periods')
      .select('charter_hire,hire_currency,hire_unit')
      .eq('project_id', project.id)
      .lte('starts_on', form.startsOn)
      .or(`ends_on.is.null,ends_on.gte.${form.startsOn}`)
      .order('starts_on', { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        if (!active || !data) return;
        setForm((current) => current.charterHireOverride ? current : {
          ...current,
          charterHire: optionalNumber(String(data.charter_hire ?? '')),
          hireCurrency: String(data.hire_currency || 'EUR'),
          hireUnit: String(data.hire_unit || 'jour'),
        });
      });
    return () => { active = false; };
  }, [canViewCharterHire, client, contract, form.charterHireOverride, form.startsOn, project.id]);

  function updateVessel(index: number, vesselId: number) {
    update('vesselIds', form.vesselIds.map((currentId, currentIndex) => currentIndex === index ? vesselId : currentId));
  }

  function removeVessel(index: number) {
    update('vesselIds', form.vesselIds.filter((_, currentIndex) => currentIndex !== index));
  }

  function addVessel() {
    const nextVessel = eligibleVessels.find((vessel) => !form.vesselIds.includes(vessel.id));
    update('vesselIds', [...form.vesselIds, nextVessel?.id ?? 0]);
  }

  function update<K extends keyof ProjectPlanningOccurrenceWriteInput>(
    key: K,
    value: ProjectPlanningOccurrenceWriteInput[K],
  ) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function updateStartsOn(startsOn: string) {
    setForm((current) => {
      if (current.charterHireOverride) return { ...current, startsOn };
      const rate = contractHireAtDate(contract, startsOn);
      return {
        ...current,
        startsOn,
        charterHire: rate?.charterHire ?? null,
        hireCurrency: rate?.hireCurrency || 'EUR',
        hireUnit: rate?.hireUnit || 'jour',
      };
    });
  }

  function resetContractHire() {
    const rate = contractHireAtDate(contract, form.startsOn);
    setForm((current) => ({
      ...current,
      charterHireOverride: false,
      charterHire: rate?.charterHire ?? null,
      hireCurrency: rate?.hireCurrency || 'EUR',
      hireUnit: rate?.hireUnit || 'jour',
    }));
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage('');
    setIsSaving(true);
    try {
      const occurrenceId = await saveProjectPlanningOccurrence(client, form);
      const uploads = files.length > 0
        ? await storeOperationDocuments(client, {
            files,
            planningOccurrenceId: occurrenceId,
            projectId: project.id,
          })
        : { failed: [], stored: [] };
      onSaved(occurrenceId, uploads);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Impossible d'ajouter cette op\u00e9ration au planning.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <AppDialog
      eyebrow={project.projectCode || 'Projet catalogue'}
      footer={(
        <div className="app-dialog__actions">
          <button className="is-secondary" disabled={isSaving} onClick={onClose} type="button">Annuler</button>
          <button disabled={isSaving} type="submit">
            {isSaving ? 'Enregistrement…' : occurrence ? 'Enregistrer les modifications' : 'Ajouter au planning'}
          </button>
        </div>
      )}
      icon={<CalendarDays aria-hidden="true" size={20} />}
      isBusy={isSaving}
      onClose={onClose}
      onSubmit={submit}
      size="lg"
      title={occurrence ? 'Modifier l’opération' : 'Nouvelle opération'}
    >
      <div className="project-editor is-planning is-shared-dialog">
          <div className="project-editor-grid">
            <Field label="Projet" wide><input disabled value={`${project.projectCode || ''} - ${project.title}`.replace(/^ - /, '')} /></Field>
            <Field label="Début *"><input autoFocus onChange={(event) => updateStartsOn(event.target.value)} required type="date" value={form.startsOn} /></Field>
            <Field label="Fin *"><input onChange={(event) => update('endsOn', event.target.value)} required type="date" value={form.endsOn} /></Field>
            <div className="project-operation-vessels is-wide">
              <span>Navires *</span>
              {form.vesselIds.map((vesselId, index) => (
                <div className="project-operation-vessel-row" key={`${index}-${vesselId}`}>
                  <select
                    aria-label={`Navire ${index + 1}`}
                    onChange={(event) => updateVessel(index, Number(event.target.value))}
                    required
                    value={vesselId || ''}
                  >
                    <option value="">Choisir un navire</option>
                    {eligibleVessels.map((vessel) => (
                      <option
                        disabled={form.vesselIds.some((selectedId, selectedIndex) => selectedIndex !== index && selectedId === vessel.id)}
                        key={vessel.id}
                        value={vessel.id}
                      >
                        {vessel.name}{vessel.acronym ? ` (${vessel.acronym})` : ''}
                      </option>
                    ))}
                  </select>
                  {form.vesselIds.length > 1 ? (
                    <button aria-label={`Retirer le navire ${index + 1}`} onClick={() => removeVessel(index)} type="button">
                      <X aria-hidden="true" size={16} />
                    </button>
                  ) : null}
                </div>
              ))}
              <button className="project-operation-add-vessel" onClick={addVessel} type="button">
                <Plus aria-hidden="true" size={15} /> Ajouter un navire
              </button>
            </div>
            <Field label="Statut"><select onChange={(event) => update('status', event.target.value)} value={form.status}>{PROJECT_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}</select></Field>
            <Field label="Description / mission" wide><textarea onChange={(event) => update('description', event.target.value)} value={form.description} /></Field>
            {canViewCharterHire ? (
              <>
                <Field label="Loyer d’affrètement">
                  <input min="0" onChange={(event) => setForm((current) => ({ ...current, charterHire: optionalNumber(event.target.value), charterHireOverride: true }))} step="0.01" type="number" value={form.charterHire ?? ''} />
                </Field>
                <Field label="Devise">
                  <input maxLength={3} onChange={(event) => setForm((current) => ({ ...current, hireCurrency: event.target.value.toUpperCase(), charterHireOverride: true }))} value={form.hireCurrency} />
                </Field>
                <Field label="Unité">
                  <input onChange={(event) => setForm((current) => ({ ...current, hireUnit: event.target.value, charterHireOverride: true }))} placeholder="jour" value={form.hireUnit} />
                </Field>
                <div className="project-operation-hire-source is-wide">
                  <span>{form.charterHireOverride ? 'Tarif personnalisé pour cette opération' : 'Tarif contractuel applicable à la date de début'}</span>
                  {form.charterHireOverride ? <button onClick={resetContractHire} type="button">Revenir au tarif contractuel</button> : null}
                </div>
              </>
            ) : null}
            <label className="project-operation-files is-wide">
              <span>Documents de l’opération</span>
              <span className="project-operation-file-picker">
                <FileUp aria-hidden="true" size={18} />
                <input
                  multiple
                  onChange={(event) => setFiles(Array.from(event.target.files || []))}
                  type="file"
                />
                <strong>{files.length > 0 ? `${files.length} fichier(s) sélectionné(s)` : 'Ajouter un ou plusieurs documents'}</strong>
              </span>
            </label>
          </div>
          {operationDocuments.length > 0 ? (
            <ul className="project-operation-existing-documents" aria-label="Documents déjà rattachés à l’opération">
              {operationDocuments.map((document) => (
                <li key={document.id}>
                  <FileText aria-hidden="true" size={16} />
                  <ProjectStoredDocumentLink client={client} document={document} />
                </li>
              ))}
            </ul>
          ) : null}
          <p className="project-editor-note">
            {canViewCharterHire ? 'Le barème contractuel suit automatiquement la date de début, sauf lorsqu’un tarif personnalisé est activé. ' : ''}
            Les documents sont classés dans l’espace privé BBTM du projet.
          </p>
          {errorMessage ? <p className="form-error" role="alert">{errorMessage}</p> : null}
      </div>
    </AppDialog>
  );
}

function contractHireAtDate(contract: ProjectContractRecord | undefined, date: string) {
  const period = [...(contract?.hirePeriods || [])]
    .filter((candidate) => candidate.startsOn <= date && (!candidate.endsOn || candidate.endsOn >= date))
    .sort((left, right) => right.startsOn.localeCompare(left.startsOn))[0];
  return period || (contract ? {
    charterHire: contract.charterHire,
    hireCurrency: contract.hireCurrency,
    hireUnit: contract.hireUnit,
  } : undefined);
}

function nextDate(value: string): string {
  const date = new Date(`${value}T12:00:00`);
  date.setDate(date.getDate() + 1);
  return date.toISOString().slice(0, 10);
}
