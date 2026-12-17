import { ProjectPortfolioInsights } from './ProjectPortfolioInsights';
import { localCalendarDate } from './projectPortfolioMetrics';
import { useProjectFavorites } from './useProjectFavorites';
import { ProjectHistory } from './ProjectHistory';
import { ProjectDetailMap } from './ProjectDetailMap';
import { towedFeatureLabel } from './ProjectTowedFeatures';
import { ProjectFuelPriceControl } from './ProjectFuelPriceControl';
import { applyProjectFuelPrice, projectFuelPriceForVessel, type ProjectFuelPrice, type ProjectFuelReference } from './projectFuelEstimate';
import { saveProjectFuelPrice } from './projectFuelQueries';
import './ProjectWorkspace.css';
import './ProjectDesign.css';
import './ProjectsProductionWorkspace.css';
import './ProjectStatusMenu.css';
import type { SupabaseClient } from '@supabase/supabase-js';
import { compareFleetNames } from '../fleet/fleetDisplay';
import {
  CalendarDays,
  CalendarPlus,
  Archive,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  FilePlus2,
  FileText,
  Files,
  Download,
  Filter,
  Info,
  Map,
  Pencil,
  PackageCheck,
  Plus,
  RefreshCw,
  RotateCcw,
  Star,
  ReceiptText,
  Share2,
  Ship,
  Trash2,
  Users,
} from 'lucide-react';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { AppDialog } from '../../components/AppDialog';
import { AppContextMenu, AppContextMenuItem, type AppContextMenuPosition } from '../../components/AppContextMenu';
import { ModuleRibbon, ModuleRibbonCommand, ModuleRibbonGroup } from '../../components/ModuleRibbon';
import { supabase } from '../../lib/supabaseClient';
import type { RoleKey } from '../permissions/roles';
import type { AppShellOutletContext } from '../shell/AppShell';
import { ProjectEditor, ProjectPlanningEditor } from './ProjectEditors';
import { ProjectStoredDocumentLink } from './ProjectStoredDocumentLink';
import { ProjectDocumentLibrary } from './ProjectDocumentLibrary';
import { ProjectDocumentChips } from './ProjectDocumentChips';
import type { ProjectDocumentClassification } from './projectDocumentClassification';
import type { ProjectDocumentDeletionResult } from './projectDocumentDeletion';
import type { StoredProjectDocument } from './projectDocumentStorage';
import { ClientCatalogDialog, ServiceCatalogDialog, TowedAssetCatalogDialog } from './ProjectCatalogDialogs';
import { ProjectBillingPanel } from './ProjectBillingPanel';
import type { ProjectServiceCatalogEntry } from './projectBilling';
import {
  BAREBOAT_CONTRACT_TYPE,
  BIMCO_CONTRACT_TYPE,
  charterContractLabel,
  isCharterContractType,
  normalizeProjectContractType,
  PROJECT_CONTRACT_TYPES,
  TOWAGE_CONTRACT_TYPE,
  TIME_CHARTER_CONTRACT_TYPE,
} from './projectContractOptions';
import { PROJECT_DOCUMENT_TYPES, type ProjectGeneratedDocumentKind } from './projectDocumentTypes';
import type { ProjectDocumentLanguage } from './projectDocumentGeneration';
import { archiveProject, deleteProjectPlanningOccurrence, reactivateProject, saveProjectLocation, setProjectStatus, type ProjectMutationResult } from './projectMutations';
import { parseProjectLocationPlan, type ProjectLocationPlan } from './projectLocation';
import { PROJECT_STATUSES } from './projectStatus';
import { deduplicateProjectDocuments } from './projectDocuments';
import { fetchProjectDocumentEmitter } from './projectCommercialOffer';
import {
  buildProjectMetrics,
  fetchProjectVesselCertificates,
  fetchProjectsData,
  type ClientRecord,
  type ProjectContractRecord,
  type ProjectDocumentRecord,
  type ProjectOperationDocumentRecord,
  type ProjectPlanningOccurrenceRecord,
  type ProjectRecord,
  type ProjectTowedAssetRecord,
  type ProjectsData,
  type ProjectsDataSource,
} from './projectQueries';
import { BIMCO_PROJECT_SECTIONS, type BimcoProjectSectionId } from './projectContractModels';
import { buildProjectBimcoSections } from './projectBimcoSections';
import './ProjectSheet.css';
import {
  documentBelongsToProject,
  EMPTY_PROJECT_FILTERS,
  filterDocumentsForProjects,
  getProjectVesselNames,
  isCurrentProject,
  projectMatchesFilters,
  resolveSelectedProject,
  sortProjects,
  uniqueSorted,
  type ProjectFilterState,
} from './projectReadModel';

interface ProjectsPageProps {
  client?: SupabaseClient;
  onCloseQuote?: () => void;
  onOpenQuote?: () => void;
  roles?: RoleKey[];
}

const EMPTY_PROJECTS_DATA: ProjectsData = {
  clients: [],
  contractDocuments: [],
  operationDocuments: [],
  projectContracts: [],
  contractHirePeriods: [],
  projectDocuments: [],
  planningOccurrences: [],
  projects: [],
  towedAssets: [],
  warnings: [],
  vessels: [],
};

const PROJECTS_PER_PAGE = 40;

type ProjectDocumentDownloadMode = 'document' | 'bundle';
type ProjectLocationExportMode = 'omit' | 'none' | 'navigation' | 'full';

function projectLocationExportMode(plan: ProjectLocationPlan): ProjectLocationExportMode {
  if (!plan.includeInPdf) return 'omit';
  if (plan.includeVoyageEstimateInPdf === undefined) return 'navigation';
  return plan.includeVoyageEstimateInPdf ? 'full' : 'none';
}

function projectLocationForExport(plan: ProjectLocationPlan, mode: ProjectLocationExportMode): ProjectLocationPlan {
  const location = { ...plan, includeInPdf: mode !== 'omit' };
  if (mode === 'navigation' || mode === 'omit') delete location.includeVoyageEstimateInPdf;
  else location.includeVoyageEstimateInPdf = mode === 'full';
  return location;
}

interface ProjectDocumentEmissionRequest {
  contractType?: string;
  kind: ProjectGeneratedDocumentKind;
  planningOccurrenceId: number | null;
  locationMode?: ProjectLocationExportMode;
}

function generatedDocumentKindForContract(contractType?: string | null): ProjectGeneratedDocumentKind {
  const normalized = normalizeProjectContractType(contractType);
  if (normalized === BIMCO_CONTRACT_TYPE) return 'bimco_supplytime';
  if (normalized === TOWAGE_CONTRACT_TYPE) return 'towage_contract';
  if (isCharterContractType(normalized)) return 'bareboat_charter';
  return 'offer';
}

function displayText(value: string | number | null | undefined): string {
  return value === '' || value === null || value === undefined ? 'Non renseigné' : String(value);
}

function ProjectStatusPill({ project, canManage, busy, onChange, menuOpen = false, inDossier = false }: { project: ProjectRecord; canManage: boolean; busy: boolean; onChange: (event: React.MouseEvent<HTMLButtonElement>) => void; menuOpen?: boolean; inDossier?: boolean }) {
  const label = project.archivedAt ? 'Clôturé' : displayText(project.status);
  return canManage ? <button className="project-status-chip project-status-button" disabled={busy} aria-label={`${inDossier ? 'Modifier le statut du dossier' : 'Modifier le statut de'} ${project.projectCode || project.title}`} aria-haspopup="menu" aria-expanded={menuOpen} onClick={onChange} onMouseDown={(event) => { if (menuOpen) event.stopPropagation(); }} onKeyDown={(event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); event.currentTarget.click(); }
  }} type="button">{label}<ChevronDown aria-hidden="true" size={13} /></button>
    : <span className="project-status-chip">{label}</span>;
}

function formatDate(value: string): string {
  if (!value) {
    return 'Non renseignée';
  }

  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const date = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    : new Date(value);

  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('fr-FR', {
        dateStyle: 'medium',
        ...(dateOnly ? {} : { timeStyle: 'short' as const }),
      }).format(date);
}

function formatPeriod(start: string, end: string): string {
  if (start && end) {
    return `${formatDate(start)} au ${formatDate(end)}`;
  }

  return start ? `À partir du ${formatDate(start)}` : end ? `Jusqu’au ${formatDate(end)}` : 'Non renseignée';
}

function formatMoney(value: number | null, currency: string, unit = ''): string {
  if (value === null) {
    return 'Non renseigné';
  }

  const formatted = new Intl.NumberFormat('fr-FR', {
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  }).format(value);
  return [formatted, currency, unit ? `/ ${unit}` : ''].filter(Boolean).join(' ');
}

function planningOperationUrl(occurrenceId: number): string {
  const parameters = new URLSearchParams({ planningOccurrenceId: String(occurrenceId) });
  if (new URLSearchParams(window.location.search).get('preview') === '1') {
    parameters.set('preview', '1');
  }
  return `/modules/planning?${parameters.toString()}`;
}

function billingElementsUrl(): string {
  return new URLSearchParams(window.location.search).get('preview') === '1'
    ? '/modules/billingElements?preview=1'
    : '/modules/billingElements';
}

function sortDocuments(documents: ProjectDocumentRecord[]): ProjectDocumentRecord[] {
  return [...documents].sort(
    (left, right) =>
      right.sourceModifiedAt.localeCompare(left.sourceModifiedAt) || left.title.localeCompare(right.title, 'fr'),
  );
}

function sortClients(clients: ClientRecord[]): ClientRecord[] {
  return [...clients].sort((left, right) => left.name.localeCompare(right.name, 'fr'));
}

function sortPlanningOccurrences(occurrences: ProjectPlanningOccurrenceRecord[]): ProjectPlanningOccurrenceRecord[] {
  return [...occurrences].sort(
    (left, right) => left.startsOn.localeCompare(right.startsOn) || left.id - right.id,
  );
}

function technicalErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) {
    return `Impossible de charger les projets depuis Supabase. ${error.message}`;
  }

  return 'Impossible de charger les projets depuis Supabase. Réessayez ou contactez un administrateur.';
}

function warningIsPresent(data: ProjectsData, source: ProjectsDataSource): boolean {
  return data.warnings.some((warning) => warning.source === source);
}

function canManageProjects(roles: RoleKey[]): boolean {
  return roles.includes('admin') || roles.includes('direction');
}

function ProjectRibbonButton({
  icon,
  label,
  ...buttonProps
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { icon: React.ReactNode; label: string }) {
  return (
    <ModuleRibbonCommand icon={icon} label={label} {...buttonProps} />
  );
}

function ProjectRibbonLink({ icon, label, to }: { icon: React.ReactNode; label: string; to: string }) {
  return (
    <a className="planning-ribbon-command" href={to}>
      <span className="planning-ribbon-command-icon">{icon}</span>
      <span className="planning-ribbon-command-label">{label}</span>
    </a>
  );
}

type ProjectContractVariant = 'towage' | 'bareboat' | 'time-charter' | 'bimco';
type ProjectDetailTab =
  | 'operations'
  | 'map'
  | 'billing'
  | 'offer-contract'
  | 'history'
  | 'documents'
  | 'towage-parties'
  | 'towage-route'
  | 'towage-terms'
  | 'towage-signatures'
  | 'bareboat-vessel'
  | 'bareboat-duration'
  | 'bareboat-terms'
  | 'bareboat-signatures'
  | BimcoProjectSectionId;

interface ProjectDetailTabDefinition {
  description?: string;
  group?: string;
  icon: typeof FileText;
  id: ProjectDetailTab;
  label: string;
}

const PROJECT_CONTRACT_VARIANTS: ReadonlyArray<{
  contractType: string;
  documentKind: ProjectGeneratedDocumentKind;
  id: ProjectContractVariant;
  label: string;
}> = [
  { contractType: TOWAGE_CONTRACT_TYPE, documentKind: 'towage_contract', id: 'towage', label: 'Contrat de remorquage' },
  { contractType: TIME_CHARTER_CONTRACT_TYPE, documentKind: 'bareboat_charter', id: 'time-charter', label: TIME_CHARTER_CONTRACT_TYPE },
  { contractType: BAREBOAT_CONTRACT_TYPE, documentKind: 'bareboat_charter', id: 'bareboat', label: BAREBOAT_CONTRACT_TYPE },
  { contractType: BIMCO_CONTRACT_TYPE, documentKind: 'bimco_supplytime', id: 'bimco', label: 'BIMCO' },
];

const PROJECT_BASE_TABS: ProjectDetailTabDefinition[] = [
  { icon: CalendarDays, id: 'operations', label: 'Opérations' },
  { icon: ReceiptText, id: 'billing', label: 'Facturation' },
  { icon: FileText, id: 'offer-contract', label: 'Offre & contrat' },
  { icon: Map, id: 'map', label: 'Carte' },
];

const PROJECT_CONTRACT_TABS: Record<ProjectContractVariant, ProjectDetailTabDefinition[]> = {
  towage: [
    { group: 'Contrat de remorquage', icon: Ship, id: 'towage-parties', label: 'Parties & convoi' },
    { group: 'Contrat de remorquage', icon: CalendarDays, id: 'towage-route', label: 'Itinéraire & délais' },
    { group: 'Contrat de remorquage', icon: ReceiptText, id: 'towage-terms', label: 'Tarifs & conditions' },
    { group: 'Contrat de remorquage', icon: PackageCheck, id: 'towage-signatures', label: 'Signatures' },
  ],
  bareboat: [
    { group: 'Affrètement coque nue', icon: Ship, id: 'bareboat-vessel', label: 'Navire & livraison' },
    { group: 'Affrètement coque nue', icon: CalendarDays, id: 'bareboat-duration', label: 'Durée & loyers' },
    { group: 'Affrètement coque nue', icon: Info, id: 'bareboat-terms', label: 'Assurance & droit' },
    { group: 'Affrètement coque nue', icon: PackageCheck, id: 'bareboat-signatures', label: 'Signatures' },
  ],
  'time-charter': [
    { group: 'Affrètement à temps', icon: Ship, id: 'bareboat-vessel', label: 'Navire & livraison' },
    { group: 'Affrètement à temps', icon: CalendarDays, id: 'bareboat-duration', label: 'Durée & loyers' },
    { group: 'Affrètement à temps', icon: Info, id: 'bareboat-terms', label: 'Assurance & droit' },
    { group: 'Affrètement à temps', icon: PackageCheck, id: 'bareboat-signatures', label: 'Signatures' },
  ],
  bimco: BIMCO_PROJECT_SECTIONS.map((section) => ({
    group: 'BIMCO', icon: section.id === 'bimco-pricing' ? ReceiptText : section.id === 'bimco-operations' ? Ship : FileText,
    id: section.id, label: section.label,
  })),
};

function projectContractVariant(contractType?: string | null): ProjectContractVariant | null {
  const type = normalizeProjectContractType(contractType);
  if (type === TOWAGE_CONTRACT_TYPE) return 'towage';
  if (type === TIME_CHARTER_CONTRACT_TYPE) return 'time-charter';
  if (type === BAREBOAT_CONTRACT_TYPE) return 'bareboat';
  if (type === BIMCO_CONTRACT_TYPE) return 'bimco';
  return null;
}

function projectDetailTabs(variant: ProjectContractVariant | null): ProjectDetailTabDefinition[] {
  return [
    ...PROJECT_BASE_TABS,
    ...(variant ? PROJECT_CONTRACT_TABS[variant] : []),
    { icon: Files, id: 'documents', label: 'Documents' },
    { icon: ClipboardList, id: 'history', label: 'Historique' },
  ];
}

function ProjectDetailTabs({
  activeTab,
  onChange,
  tabs,
  counts,
  disabled = false,
}: {
  counts: Record<string, number>;
  activeTab: ProjectDetailTab;
  onChange: (tab: ProjectDetailTab) => void | boolean;
  tabs: ProjectDetailTabDefinition[];
  disabled?: boolean;
}) {
  function moveFocus(currentTab: ProjectDetailTab, direction: -1 | 1) {
    const currentIndex = tabs.findIndex((tab) => tab.id === currentTab);
    const nextIndex = (currentIndex + direction + tabs.length) % tabs.length;
    const nextTab = tabs[nextIndex];
    if (onChange(nextTab.id) === false) return;
    window.requestAnimationFrame(() => document.getElementById(`project-tab-${nextTab.id}`)?.focus());
  }

  return (
    <div aria-label="Sections du projet" className="project-detail-tabs" role="tablist">
      {tabs.map((tab, index) => {
        const Icon = tab.icon;
        const startsGroup = Boolean(tab.group && tab.group !== tabs[index - 1]?.group);
        return (
          <div className="project-detail-tab-item" key={tab.id}>
            {startsGroup ? <span className="project-detail-tab-group">{tab.group}</span> : null}
            <button
              aria-label={tab.label}
              aria-controls="project-detail-panel"
              aria-selected={activeTab === tab.id}
              disabled={disabled}
              id={`project-tab-${tab.id}`}
              onClick={() => onChange(tab.id)}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
                  event.preventDefault();
                  moveFocus(tab.id, 1);
                } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
                  event.preventDefault();
                  moveFocus(tab.id, -1);
                } else if (event.key === 'Home' || event.key === 'End') {
                  event.preventDefault();
                  const target = event.key === 'Home' ? tabs[0] : tabs.at(-1)!;
                  if (onChange(target.id) === false) return;
                  window.requestAnimationFrame(() => document.getElementById(`project-tab-${target.id}`)?.focus());
                }
              }}
              role="tab"
              tabIndex={activeTab === tab.id ? 0 : -1}
              type="button"
            >
              <Icon aria-hidden="true" size={19} />
              <span>{tab.label}</span>
              {counts[tab.id] !== undefined ? <small aria-hidden="true" className="project-sheet-tab-count">{counts[tab.id]}</small> : null}
            </button>
          </div>
        );
      })}
    </div>
  );
}

function DetailField({ label, value, wide = false }: { label: string; value: React.ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? 'project-detail-field is-wide' : 'project-detail-field'}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

interface ProjectInformationField {
  label: string;
  value: string | number | null | undefined;
  wide?: boolean;
}

function ProjectContractInformation({
  description,
  fields,
  title,
}: {
  description: string;
  fields: ProjectInformationField[];
  title: string;
}) {
  return (
    <section aria-label={title} className="project-detail-section project-contract-information">
      <div className="project-context-heading">
        <div>
          <span>Informations enregistrées</span>
          <h3>{title}</h3>
          <p>{description}</p>
        </div>
      </div>
      <dl className="project-detail-grid">
        {fields.map((field) => (
          <DetailField key={field.label} label={field.label} value={displayText(field.value)} wide={field.wide} />
        ))}
      </dl>
    </section>
  );
}

function ProjectDocumentEmissionDialog({
  attachmentCount,
  definition,
  isBusy,
  language,
  locationMode,
  mode,
  onClose,
  onConfirm,
  onLanguageChange,
  onLocationModeChange,
  onModeChange,
}: {
  attachmentCount: number;
  definition: (typeof PROJECT_DOCUMENT_TYPES)[number];
  isBusy: boolean;
  language: ProjectDocumentLanguage;
  locationMode?: ProjectLocationExportMode;
  mode: ProjectDocumentDownloadMode;
  onClose: () => void;
  onConfirm: () => void;
  onLanguageChange: (language: ProjectDocumentLanguage) => void;
  onLocationModeChange: (mode: ProjectLocationExportMode) => void;
  onModeChange: (mode: ProjectDocumentDownloadMode) => void;
}) {
  return (
    <AppDialog
      description={`Le document « ${definition.label} » sera généré depuis les informations enregistrées et classé dans l’espace privé BBTM.`}
      eyebrow="Projet · Émission documentaire"
      footer={(
        <div className="app-dialog__actions">
          <button className="is-secondary" disabled={isBusy} onClick={onClose} type="button">Annuler</button>
          <button className="is-primary" disabled={isBusy} onClick={onConfirm} type="button">
            <Download aria-hidden="true" size={16} />
            {isBusy ? 'Émission en cours…' : 'Émettre et télécharger'}
          </button>
        </div>
      )}
      icon={<FileText aria-hidden="true" size={20} />}
      isBusy={isBusy}
      onClose={onClose}
      size="sm"
      title={`Émettre : ${definition.label}`}
    >
      {definition.kind === 'offer' ? (
        <div aria-label="Langue de l’offre commerciale" className="project-document-language-options" role="radiogroup">
          <strong>Langue du document</strong>
          <div>
            <label className={language === 'fr' ? 'is-selected' : undefined}>
              <input
                checked={language === 'fr'}
                disabled={isBusy}
                name="project-document-language"
                onChange={() => onLanguageChange('fr')}
                type="radio"
                value="fr"
              />
              <span><strong>Français</strong><small>Libellés et dates en français.</small></span>
            </label>
            <label className={language === 'en' ? 'is-selected' : undefined}>
              <input
                checked={language === 'en'}
                disabled={isBusy}
                name="project-document-language"
                onChange={() => onLanguageChange('en')}
                type="radio"
                value="en"
              />
              <span><strong>English</strong><small>Traduction anglaise des libellés standards. Les textes libres restent modifiables tels que saisis.</small></span>
            </label>
          </div>
        </div>
      ) : null}
      {locationMode !== undefined && <div className="project-location-settings">
        <label>Annexe de localisation du PDF
          <select value={locationMode} disabled={isBusy}
            onChange={event => onLocationModeChange(event.target.value as ProjectLocationExportMode)}>
            <option value="omit">Sans annexe de localisation</option>
            <option value="none">Carte et tableaux, sans récapitulatif</option>
            <option value="navigation">Carte et tableaux, distances et durées</option>
            <option value="full">Carte et tableaux, distances, durées, carburant, coût HT et CO₂</option>
          </select>
        </label>
      </div>}
      <div aria-label="Contenu du téléchargement" className="project-document-delivery-options" role="radiogroup">
        <label className={mode === 'document' ? 'is-selected' : undefined}>
          <input
            checked={mode === 'document'}
            disabled={isBusy}
            name="project-document-download-mode"
            onChange={() => onModeChange('document')}
            type="radio"
            value="document"
          />
          <FileText aria-hidden="true" size={22} />
          <span>
            <strong>Document seul</strong>
            <small>Télécharger uniquement le document généré au format {definition.extension.toUpperCase()}.</small>
          </span>
        </label>
        <label className={mode === 'bundle' ? 'is-selected' : undefined}>
          <input
            checked={mode === 'bundle'}
            disabled={isBusy || attachmentCount === 0}
            name="project-document-download-mode"
            onChange={() => onModeChange('bundle')}
            type="radio"
            value="bundle"
          />
          <Files aria-hidden="true" size={22} />
          <span>
            <strong>Document + pièces jointes</strong>
            <small>
              {attachmentCount > 0
                ? `Télécharger une archive ZIP avec ${attachmentCount} pièce${attachmentCount > 1 ? 's' : ''} jointe${attachmentCount > 1 ? 's' : ''}.`
                : 'Aucune pièce jointe privée n’est classée sur ce projet.'}
            </small>
          </span>
        </label>
      </div>
    </AppDialog>
  );
}

function ProjectDetail({
  documentAccessKey,
  onDocumentClassified,
  onDocumentDeleted,
  onDocumentStored,
  project,
  contract,
  client,
  supabaseClient,
  projectDocuments,
  contractDocuments,
  contractUnavailable,
  contractDocumentsUnavailable,
  generatingDocument,
  isManager,
  deletingOccurrenceId,
  onDeleteOccurrence,
  onEditOccurrence,
  onNewOperation,
  onGenerateDocument,
  onChangeStatus,
  statusMenuOpen,
  changingProjectState,
  onOpenPlanning,
  onSaveMap,
  onMapDirtyChange,
  onBeforeLeaveMap,
  mapSaving,
  mapSessionKey,
  fuelReference,
  onSaveFuelPrice,
  operationDocuments,
  planningOccurrences,
  ribbonServiceCatalog,
  towedAsset,
  vessels,
}: {
  documentAccessKey: string;
  onDocumentClassified: (classification: ProjectDocumentClassification) => void;
  onDocumentDeleted: (result: ProjectDocumentDeletionResult) => void;
  onDocumentStored: (document: ProjectOperationDocumentRecord) => void;
  project: ProjectRecord;
  contract?: ProjectContractRecord;
  client?: ClientRecord;
  supabaseClient: SupabaseClient;
  projectDocuments: ProjectDocumentRecord[];
  contractDocuments: ProjectDocumentRecord[];
  contractUnavailable: boolean;
  contractDocumentsUnavailable: boolean;
  generatingDocument: ProjectGeneratedDocumentKind | null;
  isManager: boolean;
  deletingOccurrenceId: number | null;
  onDeleteOccurrence: (occurrence: ProjectPlanningOccurrenceRecord) => void;
  onEditOccurrence: (occurrence: ProjectPlanningOccurrenceRecord) => void;
  onNewOperation: () => void;
  onGenerateDocument: (kind: ProjectGeneratedDocumentKind, planningOccurrenceId: number | null, contractType?: string) => void;
  onChangeStatus: (event: React.MouseEvent<HTMLButtonElement>) => void;
  statusMenuOpen: boolean;
  changingProjectState: boolean;
  onOpenPlanning: (occurrence: ProjectPlanningOccurrenceRecord) => void;
  onSaveMap: (plan: ProjectLocationPlan, source: ProjectRecord) => Promise<void>;
  onMapDirtyChange: (dirty: boolean) => void;
  onBeforeLeaveMap: () => boolean;
  mapSaving: boolean;
  mapSessionKey: string;
  fuelReference?: ProjectFuelReference;
  onSaveFuelPrice: (price: ProjectFuelPrice, vesselId?: number | null) => Promise<void>;
  operationDocuments: ProjectOperationDocumentRecord[];
  planningOccurrences: ProjectPlanningOccurrenceRecord[];
  ribbonServiceCatalog?: ProjectServiceCatalogEntry[];
  towedAsset?: ProjectTowedAssetRecord;
  vessels: ProjectsData['vessels'];
}) {
  const [activeTab, setActiveTab] = useState<ProjectDetailTab>('operations');
  const savedContractVariant = projectContractVariant(project.contractType);
  const [selectedContractVariant, setSelectedContractVariant] = useState<ProjectContractVariant | null>(savedContractVariant);
  const [selectedOccurrenceId, setSelectedOccurrenceId] = useState<number | null>(planningOccurrences[0]?.id ?? null);
  const detailTabs = useMemo(() => projectDetailTabs(selectedContractVariant), [selectedContractVariant]);
  const projectAttachments = useMemo(
    () => operationDocuments.filter((document) => (
      document.documentType === 'project_attachment' && document.planningOccurrenceId === null
    )),
    [operationDocuments],
  );
  useEffect(() => {
    setSelectedOccurrenceId(planningOccurrences[0]?.id ?? null);
  }, [planningOccurrences, project.id]);
  useEffect(() => {
    setSelectedContractVariant(savedContractVariant);
    setActiveTab('operations');
  }, [project.id, savedContractVariant]);
  useEffect(() => {
    if (!detailTabs.some((tab) => tab.id === activeTab)) {
      setActiveTab('offer-contract');
    }
  }, [activeTab, detailTabs]);
  const projectStart = project.deliveryAt || project.charterStartsAt || project.startsOn;
  const projectEnd = project.redeliveryAt || project.charterEndsAt || project.endsOn;
  const selectedContractDefinition = PROJECT_CONTRACT_VARIANTS.find((definition) => definition.id === selectedContractVariant);
  const selectedContractKind = selectedContractDefinition?.documentKind;
  const supplytime = contract?.supplytimeData || {};
  const bimcoSections = useMemo(() => buildProjectBimcoSections(project, contract), [project, contract]);
  const activeBimcoSection = bimcoSections.find((section) => section.id === activeTab);
  const contractTabs = selectedContractVariant ? PROJECT_CONTRACT_TABS[selectedContractVariant] : [];
  const isContractSection = contractTabs.some((tab) => tab.id === activeTab);
  const primaryTab = isContractSection ? 'offer-contract' : activeTab;
  const documentCount = contractDocuments.length + projectDocuments.length + operationDocuments.length;
  function openContractSection(tab: ProjectDetailTab) {
    if (mapSaving || activeTab === 'map' && tab !== 'map' && !onBeforeLeaveMap()) return false;
    setActiveTab(tab);
    window.requestAnimationFrame(() => document.getElementById('project-detail-panel')?.focus({ preventScroll: true }));
    return true;
  }
  const contractNavigation = (
    <nav aria-label="Rubriques du contrat" className="project-sheet-contract-links">
      {contractTabs.map((tab) => {
        const Icon = tab.icon;
        return <button aria-current={activeTab === tab.id ? 'page' : undefined} key={tab.id} onClick={() => openContractSection(tab.id)} type="button">
          <Icon aria-hidden="true" size={19} /><span>{tab.label}</span><ChevronRight aria-hidden="true" size={17} />
        </button>;
      })}
    </nav>
  );
  return (
    <article className="project-detail project-contract-sheet project-dossier" aria-label={`Détails du contrat ${project.projectCode || project.title}`}>
      <div className="project-sheet-main">
      <header aria-label="Informations du projet" className="project-sheet-header">
        <div className="project-sheet-title-row">
          <div>
            <span className="project-sheet-eyebrow">{project.projectCode || 'Projet'}</span>
            <h2>{project.title}</h2>
            <p className="project-sheet-context">{project.clientName || 'Client à renseigner'}<span>·</span>{getProjectVesselNames(project).join(' · ') || 'Navire à renseigner'}</p>
          </div>
        </div>
        <dl className="project-sheet-summary">
          <DetailField label="Période" value={formatPeriod(projectStart, projectEnd)} />
          <div className="project-detail-field"><dt>Statut</dt><dd><ProjectStatusPill project={project} canManage={isManager} busy={changingProjectState} onChange={onChangeStatus} menuOpen={statusMenuOpen} inDossier /></dd></div>
          <DetailField label="Type de contrat" value={displayText(isCharterContractType(project.contractType) ? normalizeProjectContractType(project.contractType) : project.contractType)} />
          <DetailField label="Loyer du contrat" value={formatMoney(contract?.charterHire ?? null, contract?.hireCurrency || '', contract?.hireUnit)} />
        </dl>
      </header>
      <ProjectDetailTabs activeTab={primaryTab} counts={{ operations: planningOccurrences.length, documents: documentCount }} disabled={mapSaving} onChange={openContractSection} tabs={projectDetailTabs(null)} />
      {contractUnavailable ? (
        <p className="project-partial-state" role="status">
          Les informations contractuelles et BIMCO sont temporairement indisponibles. Les autres sections restent consultables.
        </p>
      ) : !contract ? (
        <p className="project-partial-state" role="status">
          Aucune fiche contractuelle structurée n’est associée à ce projet.
        </p>
      ) : null}

      <div className="project-detail-tabs-shell">
        <div
          aria-labelledby={`project-tab-${primaryTab}`}
          className="project-detail-tab-panel"
          id="project-detail-panel"
          role="tabpanel"
          tabIndex={0}
        >

      {isContractSection ? (
        <div className="project-sheet-contract-navigation">
          <button className="project-sheet-back" onClick={() => openContractSection('offer-contract')} type="button"><ChevronLeft aria-hidden="true" size={16} /> Offre & contrat</button>
          {contractNavigation}
        </div>
      ) : null}
      {activeTab === 'map' ? <ProjectDetailMap key={mapSessionKey} project={project} canManage={isManager && !project.archivedAt}
        disabled={mapSaving || changingProjectState} onSave={onSaveMap} onDirtyChange={onMapDirtyChange}
        maxSpeedKnots={vessels.find(vessel => vessel.id === project.primaryVesselId)?.maxSpeedKnots} fuelReference={fuelReference}
        fuelPriceControl={isManager && fuelReference ? <ProjectFuelPriceControl price={projectFuelPriceForVessel(fuelReference, project.primaryVesselId)}
          vesselName={project.primaryVesselId ? project.primaryVesselName || 'Navire du projet' : undefined}
          disabled={mapSaving || changingProjectState} onSave={price => onSaveFuelPrice(price, project.primaryVesselId)} /> : undefined} /> : null}
      {activeTab === 'offer-contract' ? (
      <section aria-label="Offre et contrat" className="project-detail-section project-offer-contract-panel">
        <div className="project-context-heading">
          <div>
            <span>Parcours documentaire</span>
            <h3>Offre & contrat</h3>
            <p>L’offre commerciale est facultative. Le contrat peut être préparé directement et un seul type de contrat est retenu pour le projet.</p>
          </div>
        </div>

        <div className="project-offer-document-row">
          <span className="project-offer-document-icon"><FileText aria-hidden="true" size={22} /></span>
          <div>
            <strong>Offre commerciale</strong>
            <span>Document facultatif, indépendant du contrat sélectionné.</span>
            <small>Les offres déjà émises restent accessibles dans Documents.</small>
          </div>
          {isManager ? (
            <button
              disabled={generatingDocument !== null}
              onClick={() => onGenerateDocument('offer', selectedOccurrenceId)}
              type="button"
            >
              <Download aria-hidden="true" size={15} />
              {generatingDocument === 'offer' ? 'Émission et classement…' : 'Émettre le document'}
            </button>
          ) : null}
        </div>

        <fieldset className="project-contract-selector">
          <legend>Choisir le contrat</legend>
          <p>Sélectionnez exactement un type de contrat. Les rubriques de consultation s’adaptent immédiatement au choix.</p>
          <div role="radiogroup" aria-label="Type de contrat à préparer">
            {PROJECT_CONTRACT_VARIANTS.map((definition) => {
              const Icon = definition.id === 'bimco'
                ? ClipboardList
                : definition.id === 'time-charter'
                  ? CalendarDays
                  : Ship;
              return (
                <label className={selectedContractVariant === definition.id ? 'is-selected' : undefined} key={definition.id}>
                  <input
                    checked={selectedContractVariant === definition.id}
                    disabled={!isManager}
                    name={`project-contract-${project.id}`}
                    onChange={() => setSelectedContractVariant(definition.id)}
                    type="radio"
                    value={definition.id}
                  />
                  <Icon aria-hidden="true" size={22} />
                  <span>{definition.label}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="project-contract-next-step">
          <div>
            <Info aria-hidden="true" size={20} />
            <span>
              <strong>{selectedContractDefinition ? selectedContractDefinition.label : 'Aucun contrat sélectionné'}</strong>
              <small>Consultez les informations saisies dans les rubriques ci-dessous.</small>
            </span>
          </div>
          {isManager ? (
            <button
              disabled={!selectedContractKind || generatingDocument !== null}
              onClick={() => selectedContractKind && onGenerateDocument(selectedContractKind, selectedOccurrenceId, selectedContractDefinition?.contractType)}
              type="button"
            >
              <Download aria-hidden="true" size={15} />
              {selectedContractKind && generatingDocument === selectedContractKind ? 'Émission et classement…' : 'Émettre le contrat'}
            </button>
          ) : null}
        </div>
        {contractTabs.length > 0 ? <section className="project-sheet-contract-index" aria-label="Informations du contrat">
          <h4>Informations du contrat</h4>
          {contractNavigation}
        </section> : null}
      </section>
      ) : null}

      {activeTab === 'documents' ? (
      <section aria-label="Génération documentaire" className="project-detail-section">
        <ProjectDocumentLibrary
          accessKey={documentAccessKey}
          archived={Boolean(project.archivedAt)}
          attachments={projectAttachments}
          canManage={isManager}
          client={supabaseClient}
          contractDocuments={contractDocuments}
          onStored={onDocumentStored}
          onClassified={onDocumentClassified}
          onDeleted={onDocumentDeleted}
          otherDocuments={operationDocuments.filter((document) => !projectAttachments.includes(document))}
          projectDocuments={projectDocuments}
          projectId={project.id}
          renderDocuments={(documents, labels, categories) => <ProjectDocumentChips
            key={`${documentAccessKey}:${project.id}:${isManager}`}
            accessKey={`${documentAccessKey}:${project.id}:${isManager}`}
            client={supabaseClient}
            documents={documents}
            categories={categories}
            categoryLabels={labels}
            canManage={isManager}
            contractDocumentsUnavailable={contractDocumentsUnavailable}
          />}
        />
      </section>
      ) : null}

      {activeTab === 'operations' ? (
      <section aria-label="Opérations" className="project-detail-section project-operations-section">
        <div className="project-section-heading">
          <div>
            <strong>Calendrier des opérations</strong>
            <span>Un contrat peut regrouper plusieurs opérations indépendantes dans le Planning.</span>
          </div>
          <button className="sp-button sp-button--secondary" onClick={() => setActiveTab('documents')} type="button"><Files aria-hidden="true" size={15} /> Documents Projets</button>
        </div>
        {planningOccurrences.length > 0 ? (
          <div className="project-operations-table-scroll">
            <table className="project-operations-table">
              <thead>
                <tr>
                  <th>Mission / opération</th>
                  <th>Début</th>
                  <th>Fin</th>
                  <th>Navires</th>
                  {isManager ? <th>Loyer d’affrètement</th> : null}
                  <th>Documents</th>
                  <th>Statut Planning</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {planningOccurrences.map((occurrence) => {
                  const documents = operationDocuments.filter(
                    (document) => document.planningOccurrenceId === occurrence.id,
                  );
                  return (
                    <tr key={occurrence.id}>
                      <td>
                        <strong>{occurrence.description || `${project.projectCode || 'Projet'} · Opération ${occurrence.id}`}</strong>
                        <small>Occurrence #{occurrence.id}</small>
                      </td>
                      <td>{formatDate(occurrence.startsOn)}</td>
                      <td>{formatDate(occurrence.endsOn)}</td>
                      <td>{displayText((occurrence.vesselNames || [occurrence.primaryVesselName]).filter(Boolean).join(' / '))}</td>
                      {isManager ? (
                        <td>
                          <strong>{formatMoney(occurrence.charterHire, occurrence.hireCurrency, occurrence.hireUnit)}</strong>
                          <small>{occurrence.charterHireOverride ? 'Tarif personnalisé' : 'Barème contractuel'}</small>
                        </td>
                      ) : null}
                      <td>
                        {documents.length > 0 ? (
                          <div className="project-operation-document-links">
                            {documents.map((document) => (
                              <ProjectStoredDocumentLink client={supabaseClient} document={document} includeIcon key={document.id} />
                            ))}
                          </div>
                        ) : <span className="project-operation-no-document">0 fichier</span>}
                      </td>
                      <td><span className="project-status-chip">{displayText(occurrence.status)}</span></td>
                      <td>
                        <div className="project-operation-actions">
                          {isManager ? (
                            <>
                              <button
                                disabled={deletingOccurrenceId === occurrence.id}
                                onClick={() => onEditOccurrence(occurrence)}
                                type="button"
                              >
                                <Pencil aria-hidden="true" size={14} /> Modifier
                              </button>
                              <button
                                aria-label={`Supprimer l’opération ${occurrence.description || `#${occurrence.id}`}`}
                                className="is-danger"
                                disabled={deletingOccurrenceId !== null}
                                onClick={() => onDeleteOccurrence(occurrence)}
                                type="button"
                              >
                                <Trash2 aria-hidden="true" size={14} />
                                {deletingOccurrenceId === occurrence.id ? 'Suppression…' : 'Supprimer'}
                              </button>
                            </>
                          ) : null}
                          <button onClick={() => onOpenPlanning(occurrence)} type="button">
                            <CalendarDays aria-hidden="true" size={14} /> Ouvrir dans le planning
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="project-section-empty">Aucune opération Planning n’est encore associée à ce contrat.</p>
        )}
        <div className="sp-toolbar project-operations-footer">
          <button className="sp-button sp-button--primary" disabled={!isManager || Boolean(project.archivedAt)} onClick={onNewOperation} type="button">
            <CalendarPlus aria-hidden="true" size={18} /> Nouvelle opération
          </button>
        </div>
      </section>
      ) : null}

      {activeTab === 'history' ? <ProjectHistory client={supabaseClient} projectId={project.id} /> : null}
      {activeTab === 'billing' ? (
        <ProjectBillingPanel
          workspace
          client={supabaseClient}
          contract={contract}
          isManager={isManager}
          operations={planningOccurrences}
          project={project}
          ribbonServiceCatalog={ribbonServiceCatalog}
          vessels={vessels}
        />
      ) : null}

      {activeTab === 'towage-parties' ? (
        <ProjectContractInformation
          description="Les parties au contrat et les caractéristiques enregistrées pour le convoi remorqué."
          fields={[
            { label: 'Armateur', value: contract?.ownerIdentity, wide: true },
            { label: 'Affréteur / client', value: project.clientName },
            { label: 'Remorqueur', value: project.primaryVesselName },
            { label: 'Remorqué', value: towedAsset?.name },
            { label: 'Type de remorqué', value: towedAsset?.assetType },
            { label: 'Dimensions', value: towedAsset ? `${towedAsset.lengthOverallM ?? '—'} m × ${towedAsset.breadthOverallM ?? '—'} m` : '' },
            { label: 'Étrave', value: towedAsset ? towedFeatureLabel(towedAsset.hasBow) : '' },
            { label: 'Spud', value: towedAsset ? towedFeatureLabel(towedAsset.hasSpud) : '' },
            { label: 'Conditions du remorqué', value: supplytime.towed_conditions, wide: true },
          ]}
          title="Parties & convoi"
        />
      ) : null}

      {activeTab === 'towage-route' ? (
        <ProjectContractInformation
          description="Le voyage prévu, les créneaux et les temps d’opérations associés au remorquage."
          fields={[
            { label: 'Prise en charge', value: project.deliveryPort },
            { label: 'Créneau de départ', value: supplytime.departure_window || formatDate(projectStart) },
            { label: 'Destination', value: project.redeliveryPort },
            { label: 'Créneau d’arrivée', value: supplytime.arrival_window || formatDate(projectEnd) },
            { label: 'Temps de connexion', value: supplytime.connection_time },
            { label: 'Temps de déconnexion', value: supplytime.disconnection_time },
          ]}
          title="Itinéraire & délais"
        />
      ) : null}

      {activeTab === 'towage-terms' ? (
        <ProjectContractInformation
          description="Les éléments financiers et les conditions particulières conservés avec le contrat de remorquage."
          fields={[
            { label: 'Tarif forfaitaire HT', value: formatMoney(contract?.charterHire ?? null, contract?.hireCurrency || 'EUR') },
            { label: 'Coûts additionnels facultatifs', value: supplytime.optional_costs, wide: true },
            { label: 'Conditions de paiement', value: supplytime.box23_payment, wide: true },
            { label: 'Frais additionnels', value: supplytime.additional_charges, wide: true },
            { label: 'Conditions particulières', value: supplytime.special_conditions, wide: true },
          ]}
          title="Tarifs & conditions"
        />
      ) : null}

      {activeTab === 'towage-signatures' ? (
        <ProjectContractInformation
          description="Les signataires prévus pour l’affréteur et l’armateur."
          fields={[
            { label: 'Signataire de l’affréteur', value: supplytime.charterer_signatory || client?.representedBy },
            { label: 'Signataire de l’armateur', value: supplytime.owner_signatory },
          ]}
          title="Signatures"
        />
      ) : null}

      {activeTab === 'bareboat-vessel' ? (
        <ProjectContractInformation
          description="Le navire affrété et les modalités de livraison et de restitution enregistrées."
          fields={[
            { label: 'Navire affrété', value: project.primaryVesselName },
            { label: 'Livraison', value: `${formatDate(project.deliveryAt)} · ${project.deliveryPort}` },
            { label: 'Livraison sur camion', value: supplytime.bareboat_delivery_by_truck === 'true' ? 'Oui' : 'Non' },
            { label: 'Restitution', value: `${formatDate(project.redeliveryAt)} · ${project.redeliveryPort}` },
            { label: 'Refit / année de construction', value: supplytime.bareboat_refit_details },
            { label: 'Limites d’exploitation', value: supplytime.bareboat_operating_limits, wide: true },
          ]}
          title="Navire & livraison"
        />
      ) : null}

      {activeTab === 'bareboat-duration' ? (
        <ProjectContractInformation
          description="Les dates, la durée et les montants contractuels de l’affrètement."
          fields={[
            { label: 'Lieu de signature', value: supplytime.bareboat_contract_place },
            { label: 'Date de signature', value: supplytime.bareboat_contract_date },
            { label: 'Durée minimale', value: supplytime.bareboat_minimum_duration },
            { label: 'Options de prolongation', value: supplytime.bareboat_extension_options, wide: true },
            { label: 'Indemnité de fin anticipée', value: supplytime.bareboat_early_termination_indemnity, wide: true },
            { label: 'Loyer journalier', value: formatMoney(contract?.charterHire ?? null, contract?.hireCurrency || 'EUR', contract?.hireUnit || 'jour') },
            { label: 'Frais de mobilisation', value: formatMoney(contract?.mobilisationFee ?? null, contract?.feeCurrency || 'EUR') },
            { label: 'Frais de démobilisation', value: formatMoney(contract?.demobilisationFee ?? null, contract?.feeCurrency || 'EUR') },
          ]}
          title="Durée & loyers"
        />
      ) : null}

      {activeTab === 'bareboat-terms' ? (
        <ProjectContractInformation
          description="Les responsabilités d’assurance et le cadre juridique saisis pour le contrat."
          fields={[
            { label: 'Identité du propriétaire', value: contract?.ownerIdentity, wide: true },
            { label: 'Identité de l’affréteur', value: supplytime.bareboat_charterer_identity, wide: true },
            { label: 'Valeur à assurer', value: supplytime.bareboat_insured_value },
            { label: 'Assurance à la charge de', value: supplytime.bareboat_insurance_payer },
            { label: 'Loi applicable', value: supplytime.bareboat_applicable_law },
            { label: 'Juridiction compétente', value: supplytime.bareboat_jurisdiction },
          ]}
          title="Assurance & droit"
        />
      ) : null}

      {activeTab === 'bareboat-signatures' ? (
        <ProjectContractInformation
          description="Les représentants qui signeront le contrat d’affrètement."
          fields={[
            { label: 'Signataire de l’affréteur', value: supplytime.bareboat_charterer_signatory || client?.representedBy },
            { label: 'Signataire du propriétaire', value: supplytime.bareboat_owner_signatory },
            { label: 'Fonction du signataire propriétaire', value: supplytime.bareboat_owner_signatory_function },
          ]}
          title="Signatures"
        />
      ) : null}

      {activeBimcoSection ? (
        <ProjectContractInformation
          description="Les informations du contrat sont regroupées par sujet. Les valeurs enregistrées et les références du document sont conservées."
          fields={activeBimcoSection.fields.map((field) => ({ label: field.label, value: field.value, wide: true }))}
          title={activeBimcoSection.label}
        />
      ) : null}
        </div>
      </div>
      </div>
    </article>
  );
}

export function ProjectsPage({ client, onCloseQuote, onOpenQuote, roles }: ProjectsPageProps) {
  const outletContext = useOutletContext<AppShellOutletContext | undefined>();
  const effectiveClient = client || outletContext?.client || supabase;
  const effectiveRoles = roles || outletContext?.roles || [];
  const isManager = canManageProjects(effectiveRoles);
  const isQuoteRoute = Boolean(onCloseQuote);
  const effectiveUserId = outletContext?.userId || '';
  const mapAccount = useRef({ client: effectiveClient, userId: effectiveUserId, generation: 0 });
  if (mapAccount.current.client !== effectiveClient || mapAccount.current.userId !== effectiveUserId) {
    mapAccount.current = { client: effectiveClient, userId: effectiveUserId, generation: mapAccount.current.generation + 1 };
  }
  const creationQueryHandled = useRef(false);
  const creationRequest = useMemo(() => {
    const parameters = new URLSearchParams(window.location.search);
    const vesselId = Number(parameters.get('vesselId'));
    const operationDate = parameters.get('operationDate') || '';
    return {
      open: parameters.get('newProject') === '1',
      operation: operationDate && Number.isInteger(vesselId) && vesselId > 0
        ? { endsOn: operationDate, startsOn: operationDate, vesselIds: [vesselId] }
        : undefined,
    };
  }, []);
  const [projectsData, setProjectsData] = useState<ProjectsData>(EMPTY_PROJECTS_DATA);
  const [filters, setFilters] = useState<ProjectFilterState>(EMPTY_PROJECT_FILTERS);
  const [dossierOpen, setDossierOpen] = useState(false);
  const [projectScope, setProjectScope] = useState<'current' | 'all' | 'favorites'>('current');
  const favorites = useProjectFavorites(effectiveClient);
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);
  const [currentPage, setCurrentPage] = useState(0);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [projectEditorOpen, setProjectEditorOpen] = useState(false);
  const [clientCatalogOpen, setClientCatalogOpen] = useState(false);
  const [towedAssetCatalogOpen, setTowedAssetCatalogOpen] = useState(false);
  const [serviceCatalogOpen, setServiceCatalogOpen] = useState(false);
  const [ribbonCatalog, setRibbonCatalog] = useState<{
    client: SupabaseClient;
    userId: typeof effectiveUserId;
    entries: ProjectServiceCatalogEntry[];
  }>();
  const [planningEditorOpen, setPlanningEditorOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [showClosedProjects, setShowClosedProjects] = useState(false);
  const [closingProject, setClosingProject] = useState<ProjectRecord | null>(null);
  const [statusMenu, setStatusMenu] = useState<{ project: ProjectRecord; position: AppContextMenuPosition; trigger: HTMLButtonElement; inDossier: boolean } | null>(null);
  const [changingProjectState, setChangingProjectState] = useState(false);
  const [editingProject, setEditingProject] = useState<ProjectRecord | undefined>();
  const editorProject = isQuoteRoute ? undefined : editingProject;
  const [editingOccurrence, setEditingOccurrence] = useState<ProjectPlanningOccurrenceRecord | undefined>();
  const [mutationMessage, setMutationMessage] = useState('');
  const [mutationError, setMutationError] = useState('');
  const [lastStoredDocument, setLastStoredDocument] = useState<StoredProjectDocument | null>(null);
  const [deletingOccurrenceId, setDeletingOccurrenceId] = useState<number | null>(null);
  const [generatingDocument, setGeneratingDocument] = useState<ProjectGeneratedDocumentKind | null>(null);
  const [documentEmissionRequest, setDocumentEmissionRequest] = useState<ProjectDocumentEmissionRequest | null>(null);
  const [documentDownloadMode, setDocumentDownloadMode] = useState<ProjectDocumentDownloadMode>('document');
  const [documentLanguage, setDocumentLanguage] = useState<ProjectDocumentLanguage>('fr');
  const [mapDirty, setMapDirty] = useState(false);
  const [mapSaving, setMapSaving] = useState(false);
  const [mapReset, setMapReset] = useState(0);
  const [mapDataContext, setMapDataContext] = useState<{ client: SupabaseClient; userId: string } | null>(null);
  const mapDirtyRef = useRef(false);
  const mapMutationRunning = useRef(false);
  const mapRequest = useRef(0);
  const onMapDirtyChange = useCallback((value: boolean) => {
    if (value && currentMapContext.current.project) setSelectedProjectId(currentMapContext.current.project.id);
    mapDirtyRef.current = value; setMapDirty(value);
  }, []);
  const allowMapLeave = useCallback(() => {
    if (mapMutationRunning.current) return false;
    if (mapDirtyRef.current && !window.confirm('Quitter la carte sans enregistrer les modifications ?')) return false;
    if (mapDirtyRef.current) { onMapDirtyChange(false); setMapReset(value => value + 1); }
    return true;
  }, [onMapDirtyChange]);
  const deferredSearch = useDeferredValue(filters.search);

  useEffect(() => {
    ++mapRequest.current; mapMutationRunning.current = false;
    onMapDirtyChange(false); setMapSaving(false); setMapReset(value => value + 1);
  }, [effectiveClient, effectiveUserId, onMapDirtyChange]);
  useEffect(() => () => { ++mapRequest.current; mapMutationRunning.current = false; }, []);
  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => { if (mapDirtyRef.current || mapMutationRunning.current) { event.preventDefault(); event.returnValue = ''; } };
    const beforeNavigation = (event: MouseEvent) => {
      if (!(mapDirtyRef.current || mapMutationRunning.current) || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
      if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) return;
      const target = new URL(anchor.href, window.location.href);
      if (target.origin === location.origin && target.pathname === location.pathname && target.search === location.search) return;
      if (!allowMapLeave()) { event.preventDefault(); event.stopPropagation(); }
    };
    window.addEventListener('beforeunload', beforeUnload); document.addEventListener('click', beforeNavigation, true);
    return () => { window.removeEventListener('beforeunload', beforeUnload); document.removeEventListener('click', beforeNavigation, true); };
  }, [mapDirty, mapSaving, allowMapLeave]);

  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);
    setMapDataContext(null);
    setErrorMessage(null);

    fetchProjectsData(effectiveClient)
      .then((loadedData) => {
        if (isMounted) {
          setProjectsData({
            ...loadedData,
            clients: sortClients(loadedData.clients),
            contractDocuments: sortDocuments(loadedData.contractDocuments),
            operationDocuments: [...loadedData.operationDocuments].sort(
              (left, right) => right.createdAt.localeCompare(left.createdAt) || left.fileName.localeCompare(right.fileName, 'fr'),
            ),
            planningOccurrences: sortPlanningOccurrences(loadedData.planningOccurrences),
            projectDocuments: sortDocuments(loadedData.projectDocuments),
            projects: sortProjects(loadedData.projects),
          });
          setMapDataContext({ client: effectiveClient, userId: effectiveUserId });
        }
      })
      .catch((error: unknown) => {
        if (isMounted) {
          setErrorMessage(technicalErrorMessage(error));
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
  }, [effectiveClient, effectiveUserId, loadAttempt]);

  useEffect(() => {
    if (isLoading || !isManager || isQuoteRoute || !creationRequest.open || creationQueryHandled.current) return;
    creationQueryHandled.current = true;
    openProjectEditor();
  }, [creationRequest.open, isLoading, isManager, isQuoteRoute]);

  const fuelReference = mapDataContext?.client === effectiveClient && mapDataContext.userId === effectiveUserId
    ? projectsData.fuelReference : undefined;

  async function updateFuelPrice(price: ProjectFuelPrice, vesselId?: number | null) {
    const account = mapAccount.current;
    if (!isManager || !fuelReference || account.client !== effectiveClient) throw new Error('Le tarif ne peut pas être modifié.');
    const saved = await saveProjectFuelPrice(effectiveClient, price, vesselId);
    if (mapAccount.current !== account) return;
    setProjectsData(current => {
      const reference = current.fuelReference;
      return reference ? { ...current, fuelReference: applyProjectFuelPrice(reference, saved, vesselId) } : current;
    });
  }

  const effectiveFilters = useMemo(() => ({ ...filters, search: deferredSearch }), [deferredSearch, filters]);
  const projectDocumentSet = useMemo(
    () => deduplicateProjectDocuments(projectsData.projectDocuments),
    [projectsData.projectDocuments],
  );
  const contractDocumentSet = useMemo(
    () => deduplicateProjectDocuments(projectsData.contractDocuments),
    [projectsData.contractDocuments],
  );
  const currentMonthStart = `${localCalendarDate().slice(0, 7)}-01`;
  const currentProjects = useMemo(
    () => projectsData.projects.filter((project) => isCurrentProject(project, projectsData.planningOccurrences, currentMonthStart)),
    [projectsData.projects, projectsData.planningOccurrences, currentMonthStart],
  );
  const availableProjects = useMemo(
    () => projectsData.projects.filter((project) => showClosedProjects || !project.archivedAt),
    [projectsData.projects, showClosedProjects],
  );
  const currentAvailableProjects = useMemo(
    () => currentProjects.filter((project) => showClosedProjects || !project.archivedAt),
    [currentProjects, showClosedProjects],
  );
  const filteredProjects = useMemo(
    () => (projectScope === 'current' ? currentAvailableProjects : availableProjects).filter((project) =>
      (projectScope !== 'favorites' || favorites.ids.has(project.id))
      && projectMatchesFilters(project.archivedAt ? { ...project, status: 'Clôturé' } : project, effectiveFilters)),
    [effectiveFilters, availableProjects, currentAvailableProjects, projectScope, favorites.ids],
  );
  const filteredProjectDocuments = useMemo(
    () => filterDocumentsForProjects(projectDocumentSet.documents, filteredProjects),
    [filteredProjects, projectDocumentSet.documents],
  );
  const filteredContractDocuments = useMemo(
    () => filterDocumentsForProjects(contractDocumentSet.documents, filteredProjects),
    [contractDocumentSet.documents, filteredProjects],
  );
  const filteredClients = useMemo(
    () =>
      projectsData.clients.filter((clientRecord) =>
        filteredProjects.some(
          (project) => project.clientId === clientRecord.id || project.clientName === clientRecord.name,
        ),
      ),
    [filteredProjects, projectsData.clients],
  );
  const metrics = useMemo(
    () =>
      buildProjectMetrics({
        ...projectsData,
        clients: filteredClients,
        contractDocuments: filteredContractDocuments,
        projectDocuments: filteredProjectDocuments,
        projects: filteredProjects,
      }),
    [filteredClients, filteredContractDocuments, filteredProjectDocuments, filteredProjects, projectsData],
  );
  const statusOptions = useMemo(
    () => uniqueSorted([...projectsData.projects.map((project) => project.status), 'Clôturé']),
    [projectsData.projects],
  );
  const clientOptions = useMemo(
    () =>
      uniqueSorted([
        ...projectsData.projects.map((project) => project.clientName),
        ...projectsData.clients.map((clientRecord) => clientRecord.name),
      ]),
    [projectsData.clients, projectsData.projects],
  );
  const vesselOptions = useMemo(
    () => uniqueSorted(projectsData.projects.flatMap((project) => getProjectVesselNames(project))).sort(compareFleetNames),
    [projectsData.projects],
  );
  const selectedProject = projectsData.projects.find((project) => project.id === selectedProjectId)
    || resolveSelectedProject(filteredProjects, selectedProjectId);
  const currentMapContext = useRef({ client: effectiveClient, userId: effectiveUserId, generation: mapAccount.current.generation,
    project: selectedProject, isManager, dossierOpen, ready: false });
  currentMapContext.current = { client: effectiveClient, userId: effectiveUserId, generation: mapAccount.current.generation,
    project: selectedProject, isManager, dossierOpen,
    ready: mapDataContext?.client === effectiveClient && mapDataContext.userId === effectiveUserId && !isLoading && !changingProjectState
      && !projectEditorOpen && !planningEditorOpen && !statusMenu && !documentEmissionRequest && !closingProject && !generatingDocument
      && !clientCatalogOpen && !towedAssetCatalogOpen && !serviceCatalogOpen };
  const selectedContract = selectedProject
    ? projectsData.projectContracts.find((contract) => contract.projectId === selectedProject.id && !contract.archivedAt)
    : undefined;
  const selectedTowedAsset = selectedContract?.towedAssetId
    ? projectsData.towedAssets.find((asset) => asset.id === selectedContract.towedAssetId)
    : undefined;
  const selectedClient = selectedProject
    ? projectsData.clients.find(
        (clientRecord) => clientRecord.id === selectedProject.clientId || clientRecord.name === selectedProject.clientName,
      )
    : undefined;
  const selectedProjectDocuments = selectedProject
    ? projectDocumentSet.documents.filter((document) => documentBelongsToProject(document, selectedProject))
    : [];
  const selectedContractDocuments = selectedProject
    ? contractDocumentSet.documents.filter((document) => documentBelongsToProject(document, selectedProject))
    : [];
  const selectedPlanningOccurrences = selectedProject
    ? projectsData.planningOccurrences.filter((occurrence) => occurrence.projectId === selectedProject.id)
    : [];
  const selectedOperationDocuments = selectedProject
    ? projectsData.operationDocuments.filter((document) => document.projectId === selectedProject.id)
    : [];
  const selectedProjectAttachments = selectedOperationDocuments.filter((document) => (
    document.documentType === 'project_attachment' && document.planningOccurrenceId === null
  ));
  const selectedGeneratedDocumentKind = generatedDocumentKindForContract(selectedProject?.contractType);
  const documentEmissionDefinition = documentEmissionRequest
    ? PROJECT_DOCUMENT_TYPES.find((definition) => definition.kind === documentEmissionRequest.kind)
    : undefined;
  const namedDocumentEmissionDefinition = documentEmissionDefinition?.kind === 'bareboat_charter'
    ? { ...documentEmissionDefinition, label: charterContractLabel(documentEmissionRequest?.contractType || selectedProject?.contractType) }
    : documentEmissionDefinition;
  const unresolvedDocumentCount = [...projectDocumentSet.documents, ...contractDocumentSet.documents].filter(
    (document) => document.projectId === null,
  ).length;
  const duplicateDocumentCount = projectDocumentSet.duplicateCount + contractDocumentSet.duplicateCount;
  const pageCount = Math.max(1, Math.ceil(filteredProjects.length / PROJECTS_PER_PAGE));
  const safePage = Math.min(currentPage, pageCount - 1);
  const visibleProjects = filteredProjects.slice(safePage * PROJECTS_PER_PAGE, (safePage + 1) * PROJECTS_PER_PAGE);
  const hasActiveFilters = showClosedProjects || Object.values(filters).some(Boolean);
  const contractTypeOptions = useMemo(
    () => uniqueSorted([
      ...PROJECT_CONTRACT_TYPES,
      ...projectsData.projects.map((project) => normalizeProjectContractType(project.contractType)),
    ]),
    [projectsData.projects],
  );

  function updateFilterValue(key: keyof ProjectFilterState, value: string) {
    setCurrentPage(0);
    setFilters((currentFilters) => ({ ...currentFilters, [key]: value }));
    if (key === 'status' && value === 'Clôturé') { setShowClosedProjects(true); setProjectScope('all'); }
  }

  function resetFilters() {
    setCurrentPage(0);
    setFilters(EMPTY_PROJECT_FILTERS);
    setShowClosedProjects(false);
  }

  function selectProject(id: number, openDossier = true) {
    if (!allowMapLeave()) return;
    setSelectedProjectId(id);
    if (openDossier) setDossierOpen(true);
  }

  function openProjectEditor(project?: ProjectRecord) {
    if (!isManager || changingProjectState || project?.archivedAt || !allowMapLeave()) return;
    setMutationError('');
    if (project && selectedProject) setSelectedProjectId((current) => current ?? selectedProject.id);
    setEditingProject(project);
    setProjectEditorOpen(true);
  }

  function closeProjectEditor(result?: ProjectMutationResult) {
    if (result) {
      if (!editorProject) {
        setSelectedProjectId(result.id);
        setDossierOpen(true);
      }
      setMutationMessage(`${result.projectCode || result.title} enregistré dans Supabase.`);
      setLoadAttempt((attempt) => attempt + 1);
    }
    setProjectEditorOpen(false);
    onCloseQuote?.();
  }

  const closeProjectStatusMenu = useCallback(() => {
    statusMenu?.trigger.focus({ preventScroll: true });
    setStatusMenu(null);
  }, [statusMenu]);

  useEffect(() => {
    if (!statusMenu) return;
    function closeOnViewportChange(event: Event) {
      if (event.type === 'scroll' && event.target instanceof Element && event.target.closest('.project-status-dropdown')) return;
      closeProjectStatusMenu();
    }
    window.addEventListener('scroll', closeOnViewportChange, true);
    window.addEventListener('resize', closeOnViewportChange);
    return () => {
      window.removeEventListener('scroll', closeOnViewportChange, true);
      window.removeEventListener('resize', closeOnViewportChange);
    };
  }, [statusMenu, closeProjectStatusMenu]);

  function openProjectStatus(project: ProjectRecord, event: React.MouseEvent<HTMLButtonElement>, inDossier = false) {
    if (!isManager || changingProjectState || !allowMapLeave()) return;
    if (statusMenu?.trigger === event.currentTarget) { closeProjectStatusMenu(); return; }
    setMutationError('');
    const bounds = event.currentTarget.getBoundingClientRect();
    setStatusMenu({ project, position: { x: bounds.left, y: bounds.bottom + 4 }, trigger: event.currentTarget, inDossier });
  }

  async function changeProjectState(project: ProjectRecord, action: 'close' | 'reactivate' | 'status', status?: string) {
    if (!isManager || changingProjectState || (action !== 'reactivate' && project.archivedAt) || !allowMapLeave()) return;
    setChangingProjectState(true);
    setMutationError('');
    setMutationMessage('');
    try {
      if (action === 'close') await archiveProject(effectiveClient, project.id);
      else if (action === 'reactivate') await reactivateProject(effectiveClient, project.id);
      else await setProjectStatus(effectiveClient, project.id, status ?? '');
      setClosingProject(null);
      setMutationMessage(`${project.projectCode || project.title} ${action === 'close' ? 'clôturé. Ses opérations et documents restent conservés.' : action === 'reactivate' ? 'réactivé.' : `mis à jour : ${status}.`}`);
      setLoadAttempt((attempt) => attempt + 1);
    } catch (error) {
      setMutationError(error instanceof Error ? error.message : 'Impossible de modifier le projet.');
    } finally {
      setChangingProjectState(false);
    }
  }

  function openPlanningEditor(occurrence?: ProjectPlanningOccurrenceRecord) {
    if (!allowMapLeave()) return;
    setMutationError('');
    setEditingOccurrence(occurrence);
    setPlanningEditorOpen(true);
  }

  function openProjectDocumentEmission(kind: ProjectGeneratedDocumentKind, planningOccurrenceId: number | null, contractType?: string) {
    if (!allowMapLeave()) return;
    setMutationError('');
    setDocumentDownloadMode('document');
    setDocumentLanguage('fr');
    const locationMode = selectedProject?.locationPlan && kind !== 'intellectual_service'
      ? projectLocationExportMode(selectedProject.locationPlan) : undefined;
    setDocumentEmissionRequest({ kind, planningOccurrenceId, contractType, locationMode });
  }

  async function saveMap(plan: ProjectLocationPlan, source: ProjectRecord) {
    const context = currentMapContext.current;
    if (mapMutationRunning.current || !context.ready || !context.isManager || !context.project || context.project.archivedAt
      || context.project.id !== source.id || context.project.updatedAt !== source.updatedAt || context.client !== effectiveClient
      || context.userId !== effectiveUserId || context.generation !== mapAccount.current.generation) {
      throw new Error('Rechargez le projet avant de modifier sa carte.');
    }
    const canonical = parseProjectLocationPlan(plan)!;
    const request = ++mapRequest.current;
    mapMutationRunning.current = true; setMapSaving(true); setMutationMessage('');
    const isCurrent = () => request === mapRequest.current && currentMapContext.current.client === context.client
      && currentMapContext.current.userId === context.userId && currentMapContext.current.generation === context.generation
      && currentMapContext.current.project?.id === source.id && currentMapContext.current.project.updatedAt === source.updatedAt
      && currentMapContext.current.isManager && currentMapContext.current.dossierOpen === context.dossierOpen && !currentMapContext.current.project.archivedAt;
    try {
      const saved = await saveProjectLocation(context.client, source.id, canonical, source.updatedAt);
      if (!isCurrent()) throw new Error('Le projet ou votre accès a changé. Rechargez sa carte.');
      setProjectsData(current => ({ ...current, projects: current.projects.map(project => project.id === source.id && project.updatedAt === source.updatedAt
        ? { ...project, locationPlan: canonical, updatedAt: saved.updatedAt } : project) }));
      onMapDirtyChange(false); setMutationMessage('La carte du projet a été enregistrée.');
    } finally {
      if (request === mapRequest.current && currentMapContext.current.client === context.client && currentMapContext.current.userId === context.userId
        && currentMapContext.current.generation === context.generation) { mapMutationRunning.current = false; setMapSaving(false); }
    }
  }

  async function deletePlanningOccurrence(occurrence: ProjectPlanningOccurrenceRecord) {
    if (!selectedProject) return;
    const operationLabel = occurrence.description || `Occurrence #${occurrence.id}`;
    const confirmed = window.confirm(
      `Supprimer définitivement l’opération « ${operationLabel} » du Planning ?\n\n`
      + 'Les documents déjà classés resteront conservés dans BBTM au niveau du projet.',
    );
    if (!confirmed) return;

    setMutationError('');
    setMutationMessage('');
    setDeletingOccurrenceId(occurrence.id);
    try {
      await deleteProjectPlanningOccurrence(effectiveClient, {
        occurrenceId: occurrence.id,
        projectId: selectedProject.id,
      });
      setProjectsData((currentData) => ({
        ...currentData,
        operationDocuments: currentData.operationDocuments.filter(
          (document) => document.planningOccurrenceId !== occurrence.id,
        ),
        planningOccurrences: currentData.planningOccurrences.filter((item) => item.id !== occurrence.id),
      }));
      if (editingOccurrence?.id === occurrence.id) {
        setPlanningEditorOpen(false);
        setEditingOccurrence(undefined);
      }
      setMutationMessage(
        'Opération supprimée du Planning. Ses documents restent conservés dans BBTM.',
      );
    } catch (error) {
      setMutationError(error instanceof Error ? error.message : "Impossible de supprimer l’opération.");
    } finally {
      setDeletingOccurrenceId(null);
    }
  }

  async function generateSelectedProjectDocument(
    kind: ProjectGeneratedDocumentKind,
    planningOccurrenceId: number | null,
    downloadMode: ProjectDocumentDownloadMode,
    language: ProjectDocumentLanguage,
    contractType?: string,
    locationMode?: ProjectLocationExportMode,
  ) {
    if (!selectedProject) return;
    setMutationError('');
    setMutationMessage('');
    setLastStoredDocument(null);
    setGeneratingDocument(kind);
    try {
      const { downloadGeneratedProjectDocument, generateProjectDocument } = await import('./projectDocumentGeneration');
      const occurrence = planningOccurrenceId
        ? selectedPlanningOccurrences.find((item) => item.id === planningOccurrenceId)
        : undefined;
      const emitter = kind === 'offer' || kind === 'towage_contract' || kind === 'bareboat_charter'
        ? await fetchProjectDocumentEmitter(effectiveClient).catch(() => undefined)
        : undefined;
      const vesselCertificates = kind === 'bareboat_charter'
        ? selectedProject.primaryVesselId
          ? await fetchProjectVesselCertificates(effectiveClient, selectedProject.primaryVesselId)
          : []
        : undefined;
      const documentProject = contractType ? { ...selectedProject, contractType } : selectedProject;
      const documentLocation = locationMode && selectedProject.locationPlan
        ? projectLocationForExport(selectedProject.locationPlan, locationMode) : selectedProject.locationPlan;
      const generated = await generateProjectDocument(kind, {
        client: selectedClient,
        contract: selectedContract,
        emitter,
        occurrence,
        project: { ...documentProject, locationPlan: documentLocation },
        language,
        fuelReference,
        towedAsset: projectsData.towedAssets.find((asset) => asset.id === selectedContract?.towedAssetId),
        vessel: projectsData.vessels.find((vessel) => vessel.id === selectedProject.primaryVesselId),
        vesselCertificates,
      });
      let storedDocument: StoredProjectDocument | null = null;
      const warnings: string[] = [];
      try {
        const { storeGeneratedProjectDocument } = await import('./projectDocumentStorage');
        storedDocument = await storeGeneratedProjectDocument(effectiveClient, {
          document: generated,
          documentType: kind,
          planningOccurrenceId,
          projectId: selectedProject.id,
          revision: 1,
        });
        setLastStoredDocument(storedDocument);
        setLoadAttempt((attempt) => attempt + 1);
      } catch (storageError) {
        warnings.push(storageError instanceof Error ? storageError.message : 'Le classement BBTM a échoué.');
      }

      let bundled = false;
      if (downloadMode === 'bundle') {
        try {
          const { createProjectDocumentBundle } = await import('./projectDocumentStorage');
          const bundle = await createProjectDocumentBundle(effectiveClient, {
            attachments: selectedProjectAttachments,
            document: generated,
          });
          downloadGeneratedProjectDocument(bundle);
          bundled = true;
        } catch (bundleError) {
          downloadGeneratedProjectDocument(generated);
          warnings.push(
            `${bundleError instanceof Error ? bundleError.message : 'La préparation des pièces jointes a échoué.'} Le document seul a été téléchargé.`,
          );
        }
      } else {
        downloadGeneratedProjectDocument(generated);
      }

      const storageLabel = storedDocument
        ? 'généré et classé dans l’espace privé BBTM'
        : 'généré';
      const downloadLabel = bundled
        ? `téléchargé avec ${selectedProjectAttachments.length} pièce${selectedProjectAttachments.length > 1 ? 's' : ''} jointe${selectedProjectAttachments.length > 1 ? 's' : ''}`
        : 'téléchargé';
      setMutationMessage(`${generated.fileName} ${storageLabel}, puis ${downloadLabel}.`);
      setMutationError(warnings.join(' '));
    } catch (error) {
      setMutationError(error instanceof Error ? error.message : 'Impossible de générer le document.');
    } finally {
      setGeneratingDocument(null);
      setDocumentEmissionRequest(null);
    }
  }

  if (isLoading) {
    return (
      <div className="admin-state" role="status">
        Chargement des projets depuis Supabase…
      </div>
    );
  }

  if (errorMessage) {
    return (
      <section className="projects-page">
        <div className="admin-header">
          <div>
            <p className="module-family">Opérations</p>
            <h1>Projets</h1>
          </div>
        </div>
        <div className="project-error-state" role="alert">
          <Info aria-hidden="true" size={22} />
          <div>
            <strong>Erreur de chargement</strong>
            <p>{errorMessage}</p>
            <button onClick={() => setLoadAttempt((attempt) => attempt + 1)} type="button">
              <RefreshCw aria-hidden="true" size={16} />
              Réessayer
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className={`projects-page project-design project-production ${dossierOpen ? 'is-dossier' : 'is-portfolio'}`}>
      <header className="project-module-header">
        <div>
          <p className="module-family">MODULE</p>
          <h1>Projets</h1>
          <p className="projects-header-subtitle">Contrats, opérations, loyers et documents associés.</p>
        </div>
        <div className="project-compact-metrics" aria-label="Indicateurs des contrats">
          <span><strong>{metrics.activeProjects}</strong> actifs</span>
          <span><strong>{metrics.totalProjects}</strong> contrats</span>
          <span><strong>{projectsData.planningOccurrences.length}</strong> opérations</span>
          <span><strong>{metrics.projectDocumentCount + projectsData.operationDocuments.length}</strong> documents projets</span>
        </div>
      </header>

      <ModuleRibbon ariaLabel="Commandes du module Projets" className="project-production-ribbon" singleRow>
        <ModuleRibbonGroup label="Projet">
          <ProjectRibbonButton disabled={!isManager || changingProjectState || mapSaving} icon={<Plus size={22} />} label="Nouveau projet" onClick={() => openProjectEditor()} />
          {isManager && onOpenQuote ? (
            <ProjectRibbonButton
              disabled={changingProjectState || mapSaving}
              icon={<FilePlus2 size={22} />}
              label="Devis"
              onClick={() => { if (allowMapLeave()) onOpenQuote(); }}
            />
          ) : null}
          <ProjectRibbonButton disabled={!isManager || !selectedProject || Boolean(selectedProject.archivedAt) || changingProjectState || mapSaving} icon={<Archive size={22} />} label="Archiver le projet" onClick={() => { if (selectedProject && allowMapLeave()) { setMutationError(''); setClosingProject(selectedProject); } }} />
        </ModuleRibbonGroup>
        <ModuleRibbonGroup label="Catalogue">
          <ProjectRibbonButton disabled={!isManager || mapSaving} icon={<Users size={22} />} label="Clients" onClick={() => { if (allowMapLeave()) setClientCatalogOpen(true); }} />
          <ProjectRibbonButton disabled={!isManager || mapSaving} icon={<Ship size={22} />} label="Remorqués" onClick={() => { if (allowMapLeave()) setTowedAssetCatalogOpen(true); }} />
          <ProjectRibbonButton disabled={!isManager || mapSaving} icon={<PackageCheck size={22} />} label="Prestations" aria-label="Catalogue de prestations" onClick={() => { if (allowMapLeave()) setServiceCatalogOpen(true); }} />
        </ModuleRibbonGroup>
        <ModuleRibbonGroup label="Documents">
          <ProjectRibbonButton disabled={!isManager || !selectedProject || generatingDocument !== null || mapSaving} icon={<FileText size={22} />} label="Émettre le document" onClick={() => openProjectDocumentEmission(selectedGeneratedDocumentKind, selectedGeneratedDocumentKind === 'offer' ? null : selectedPlanningOccurrences[0]?.id ?? null)} />
          <ProjectRibbonButton icon={<Share2 size={22} />} label="Dossiers Google Drive" onClick={() => window.open('https://drive.google.com/drive/folders/1H5kB4ppiKQAm4hqhYjMHcP4pRZaTncj_', '_blank', 'noopener,noreferrer')} />
          <ProjectRibbonLink icon={<ReceiptText size={22} />} label="Éléments de facturation" to={billingElementsUrl()} />
        </ModuleRibbonGroup>
      </ModuleRibbon>
      <ProjectPortfolioInsights client={effectiveClient} data={projectsData} />
      {dossierOpen ? <nav className="project-workspace-actions project-dossier-actions" aria-label="Actions du dossier">
        <button type="button" disabled={mapSaving} onClick={() => { if (allowMapLeave()) setDossierOpen(false); }}><ChevronLeft size={16} /> Liste des projets</button>
        <label className="project-dossier-switcher">Projet<select aria-label="Changer de projet" disabled={changingProjectState || mapSaving} value={selectedProject?.id || ''} onChange={(event) => selectProject(Number(event.target.value))}>{projectsData.projects.filter((project) => !project.archivedAt || project.id === selectedProject?.id).map((project) => <option key={project.id} value={project.id} disabled={Boolean(project.archivedAt)}>{project.projectCode} – {project.title}{project.archivedAt ? ' (Clôturé)' : ''}</option>)}</select></label>
      </nav> : null}
      {favorites.error ? <p role="alert" className="project-favorites-error">{favorites.error} <button type="button" onClick={favorites.retry}>Réessayer les favoris</button></p> : null}

      {projectsData.warnings.length > 0 ? (
        <div className="project-partial-state" role="status">
          <strong>Consultation partielle.</strong>{' '}
          {`Le chargement de ${projectsData.warnings.map((warning) => warning.label).join(', ')} a échoué.`}
        </div>
      ) : null}

      {unresolvedDocumentCount > 0 || duplicateDocumentCount > 0 ? (
        <aside className="project-document-state" role="status">
          <Info aria-hidden="true" size={18} />
          <div>
            <strong>Métadonnées documentaires à contrôler</strong>
            {unresolvedDocumentCount > 0 ? (
              <span>{`${unresolvedDocumentCount} document(s) sans rattachement Supabase résolu.`}</span>
            ) : null}
            {duplicateDocumentCount > 0 ? (
              <span>{`${duplicateDocumentCount} doublon(s) de métadonnées masqué(s) dans la consultation.`}</span>
            ) : null}
          </div>
        </aside>
      ) : null}

      {mutationMessage ? <p className="project-mutation-success" role="status">{mutationMessage}</p> : null}
      {lastStoredDocument ? (
        <span className="project-stored-document-link">
          <ProjectStoredDocumentLink client={effectiveClient} document={{
            fileName: lastStoredDocument.fileName,
            storageBucket: lastStoredDocument.storageBucket,
            storagePath: lastStoredDocument.storagePath,
          }} includeIcon />
        </span>
      ) : null}
      {mutationError && !closingProject ? <p className="form-error" role="alert">{mutationError}</p> : null}

      {projectsData.projects.length === 0 ? (
        <div className="admin-state">Aucun projet n’est disponible dans Supabase.</div>
      ) : (
        <div className={`projects-read-layout project-contract-workspace project-workspace-v2 ${dossierOpen ? 'is-dossier' : 'is-portfolio'}`}>
          <section className="projects-panel project-list-panel" aria-labelledby="projects-list-title">
            <div className="project-contract-list-heading">
              <div>
                <h2 id="projects-list-title">Portefeuille projet</h2>
                <span>{filteredProjects.length} projet(s)</span>
              </div>
              <label>
                <span className="sr-only">Rechercher un contrat</span>
                <input
                  onChange={(event) => updateFilterValue('search', event.target.value)}
                  placeholder="Pxxx – Nom du projet…"
                  type="search"
                  value={filters.search}
                />
              </label>
            </div>
            <div className="project-portfolio-toolbar">
              <button type="button" className="sp-button sp-button--secondary" aria-expanded={filtersOpen} aria-controls="projects-portfolio-filters" onClick={() => setFiltersOpen((open) => !open)}><Filter aria-hidden="true" size={16} />Filtres</button>
              <button type="button" className="sp-button sp-button--secondary" aria-label="Réinitialiser les filtres" disabled={!hasActiveFilters} onClick={resetFilters}><RotateCcw aria-hidden="true" size={16} /></button>
            </div>
            <div className="project-portfolio-scopes" aria-label="Classement des projets">
              {([['current', 'Projets actuels'], ['all', 'Tous les projets']] as const).map(([value, label]) => <button key={value} type="button" aria-pressed={projectScope === value} onClick={() => { setProjectScope(value); setCurrentPage(0); }}>{label} <b>{value === 'current' ? currentAvailableProjects.length : availableProjects.length}</b></button>)}
              <button type="button" aria-pressed={projectScope === 'favorites'} onClick={() => { setProjectScope('favorites'); setCurrentPage(0); }}><Star size={14} aria-hidden="true" /> Mes favoris <b>{favorites.loading ? '…' : availableProjects.filter((project) => favorites.ids.has(project.id)).length}</b></button>
              <p>{projectScope === 'favorites' ? 'Vos projets favoris, personnels et accessibles depuis votre compte.' : projectScope === 'current' ? 'Projets et opérations du mois en cours ou à venir.' : `Tous les projets passés et sans date${showClosedProjects ? ', y compris les projets clôturés' : ''}.`}</p>
            </div>
      {filtersOpen ? <div id="projects-portfolio-filters" className="planning-filter-panel projects-filter-panel" aria-label="Filtres contrats">
              <label>
                Recherche projets
                <input
                  onChange={(event) => updateFilterValue('search', event.target.value)}
                  placeholder="Projet, client, navire, zone…"
                  type="search"
                  value={filters.search}
                />
              </label>
              <label>
                Filtre statut projet
                <select onChange={(event) => updateFilterValue('status', event.target.value)} value={filters.status}>
                  <option value="">Tous les statuts</option>
                  {statusOptions.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Filtre client projet
                <select onChange={(event) => updateFilterValue('clientName', event.target.value)} value={filters.clientName}>
                  <option value="">Tous les clients</option>
                  {clientOptions.map((clientName) => (
                    <option key={clientName} value={clientName}>
                      {clientName}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Filtre navire projet
                <select onChange={(event) => updateFilterValue('vesselName', event.target.value)} value={filters.vesselName}>
                  <option value="">Tous les navires</option>
                  {vesselOptions.map((vesselName) => (
                    <option key={vesselName} value={vesselName}>
                      {vesselName}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Projet depuis
                <input onChange={(event) => updateFilterValue('dateFrom', event.target.value)} type="date" value={filters.dateFrom} />
              </label>
              <label>
                Projet jusqu’au
                <input onChange={(event) => updateFilterValue('dateTo', event.target.value)} type="date" value={filters.dateTo} />
              </label>
              <label className="project-closed-filter"><input type="checkbox" checked={showClosedProjects} onChange={(event) => {
                setShowClosedProjects(event.target.checked); setCurrentPage(0);
                if (event.target.checked) setProjectScope('all');
                else if (filters.status === 'Clôturé') setFilters((current) => ({ ...current, status: '' }));
              }} />Afficher les projets clôturés</label>
              <button disabled={!hasActiveFilters} onClick={resetFilters} type="button">
                Réinitialiser
              </button>
            </div> : null}
      {filteredProjects.length === 0 ? (<div className="admin-state">
                <div>
                  <strong>{projectScope === 'favorites' && !favorites.ids.size ? (favorites.loading ? 'Chargement de vos favoris…' : 'Aucun projet favori. Utilisez l’étoile à côté d’un projet pour le retrouver ici.') : 'Aucun projet ne correspond aux filtres.'}</strong>
                  <button className="project-inline-action" onClick={() => { resetFilters(); if (projectScope === 'favorites') setProjectScope('all'); }} type="button">
                    {projectScope === 'favorites' ? 'Afficher tous les projets' : 'Réinitialiser les filtres'}
                  </button>
                </div>
              </div>) : null}
            <ul className="project-catalog-list">
              {visibleProjects.map((project) => {
                const isSelected = selectedProject?.id === project.id;
                const occurrences = projectsData.planningOccurrences.filter((occurrence) => occurrence.projectId === project.id);
                return (
                  <li className={`project-portfolio-row${isSelected ? ' is-selected' : ''}`} key={project.id}>
                    <button type="button" className="project-favorite-button" aria-pressed={favorites.ids.has(project.id)}
                      aria-label={`${favorites.ids.has(project.id) ? 'Retirer des favoris' : 'Ajouter aux favoris'} : ${project.projectCode || project.title}`}
                      title={favorites.ids.has(project.id) ? 'Retirer de mes favoris' : 'Ajouter à mes favoris'}
                      disabled={favorites.loading || favorites.pending.has(project.id) || Boolean(favorites.error)} onClick={() => void favorites.toggle(project.id)}>
                      <Star aria-hidden="true" size={19} fill={favorites.ids.has(project.id) ? 'currentColor' : 'none'} />
                    </button>
                    <button
                      aria-label={`${project.projectCode || ''} ${project.title}`}
                      aria-pressed={isSelected}
                      className="project-select-button project-contract-list-row"
                      disabled={mapSaving}
                      onClick={() => selectProject(project.id)}
                      type="button"
                    >
                      <span className="project-contract-list-title">
                        <strong>{project.projectCode ? `${project.projectCode} – ` : ''}{project.title}</strong>
                      </span>
                      <span className="project-contract-list-meta">
                        <span>{displayText(project.clientName)}</span>
                        <small>{occurrences.length} opération(s)</small>
                      </span>
                    </button>
                    <div className="project-portfolio-row-actions">
                      <ProjectStatusPill project={project} canManage={isManager} busy={changingProjectState || mapSaving} menuOpen={statusMenu?.project.id === project.id && !statusMenu.inDossier} onChange={(event) => openProjectStatus(project, event)} />
                      {isManager ? <button type="button" className="project-card-modify" disabled={Boolean(project.archivedAt) || changingProjectState || mapSaving} aria-label={`Modifier ${project.projectCode || project.title}`} onClick={() => openProjectEditor(project)}><Pencil aria-hidden="true" size={14} />Modifier</button> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
            {pageCount > 1 ? (
              <nav className="project-pagination" aria-label="Pagination des projets">
                <button disabled={safePage === 0} onClick={() => setCurrentPage(safePage - 1)} type="button">
                  <ChevronLeft aria-hidden="true" size={16} />
                  Précédent
                </button>
                <span>{`Page ${safePage + 1} sur ${pageCount}`}</span>
                <button disabled={safePage === pageCount - 1} onClick={() => setCurrentPage(safePage + 1)} type="button">
                  Suivant
                  <ChevronRight aria-hidden="true" size={16} />
                </button>
              </nav>
            ) : null}
          </section>

          {selectedProject ? (
            <ProjectDetail
              key={mapAccount.current.generation}
              documentAccessKey={outletContext?.userId || ''}
              onDocumentStored={(document) => setProjectsData((current) => ({
                ...current,
                operationDocuments: [document, ...current.operationDocuments.filter((existing) => existing.id !== document.id)],
              }))}
              onDocumentClassified={(classification) => setProjectsData(current => {
                const [source, id] = classification.documentId.split(':');
                const update = <T extends { id: number; projectId: number | null }>(items: T[]) => items.map(document => document.id === Number(id) && document.projectId === classification.projectId
                  ? { ...document, categoryKey: classification.categoryKey, subcategoryKey: classification.subcategoryKey || '' } : document);
                return { ...current, operationDocuments: source === 'generated' ? update(current.operationDocuments) : current.operationDocuments,
                  projectDocuments: source === 'project' ? update(current.projectDocuments) : current.projectDocuments,
                  contractDocuments: source === 'contract' ? update(current.contractDocuments) : current.contractDocuments };
              })}
              onDocumentDeleted={(result) => setProjectsData(current => {
                const [source, id] = result.documentId.split(':');
                const remove = <T extends { id: number; projectId: number | null }>(items: T[]) => items.filter(document => document.id !== Number(id) || document.projectId !== result.projectId);
                return { ...current, operationDocuments: source === 'generated' ? remove(current.operationDocuments) : current.operationDocuments,
                  projectDocuments: source === 'project' ? remove(current.projectDocuments) : current.projectDocuments,
                  contractDocuments: source === 'contract' ? remove(current.contractDocuments) : current.contractDocuments };
              })}
              client={selectedClient}
              supabaseClient={effectiveClient}
              contract={selectedContract}
              contractDocuments={selectedContractDocuments}
              contractDocumentsUnavailable={warningIsPresent(projectsData, 'contractDocuments')}
              contractUnavailable={warningIsPresent(projectsData, 'projectContracts')}
              deletingOccurrenceId={deletingOccurrenceId}
              generatingDocument={generatingDocument}
              isManager={isManager}
              onDeleteOccurrence={(occurrence) => void deletePlanningOccurrence(occurrence)}
              onEditOccurrence={openPlanningEditor}
              onNewOperation={() => openPlanningEditor()}
              onGenerateDocument={openProjectDocumentEmission}
              onChangeStatus={(event) => openProjectStatus(selectedProject, event, true)}
              statusMenuOpen={statusMenu?.project.id === selectedProject.id && statusMenu.inDossier}
              changingProjectState={changingProjectState || mapSaving}
              onOpenPlanning={(occurrence) => { if (allowMapLeave()) window.location.assign(planningOperationUrl(occurrence.id)); }}
              onSaveMap={saveMap}
              onMapDirtyChange={onMapDirtyChange}
              onBeforeLeaveMap={allowMapLeave}
              mapSaving={mapSaving || projectEditorOpen || planningEditorOpen || clientCatalogOpen || towedAssetCatalogOpen || serviceCatalogOpen || Boolean(statusMenu) || Boolean(documentEmissionRequest) || Boolean(closingProject)}
              mapSessionKey={`${mapAccount.current.generation}:${selectedProject.id}:${mapReset}`}
              fuelReference={fuelReference}
              onSaveFuelPrice={updateFuelPrice}
              operationDocuments={selectedOperationDocuments}
              planningOccurrences={selectedPlanningOccurrences}
              project={selectedProject}
              projectDocuments={selectedProjectDocuments}
              ribbonServiceCatalog={ribbonCatalog?.client === effectiveClient && ribbonCatalog.userId === effectiveUserId ? ribbonCatalog.entries : undefined}
              towedAsset={selectedTowedAsset}
              vessels={projectsData.vessels}
            />
          ) : <section className="projects-panel project-dossier-empty" aria-label="Dossier du projet"><h2>Sélectionnez un projet</h2><p>Choisissez un projet dans le portefeuille pour consulter son dossier.</p></section>}
        </div>
      )}

      {documentEmissionRequest && namedDocumentEmissionDefinition ? (
        <ProjectDocumentEmissionDialog
          attachmentCount={selectedProjectAttachments.length}
          definition={namedDocumentEmissionDefinition}
          isBusy={generatingDocument !== null}
          language={documentLanguage}
          locationMode={documentEmissionRequest.locationMode}
          mode={documentDownloadMode}
          onClose={() => setDocumentEmissionRequest(null)}
          onConfirm={() => void generateSelectedProjectDocument(
            documentEmissionRequest.kind,
            documentEmissionRequest.planningOccurrenceId,
            documentDownloadMode,
            documentLanguage,
            documentEmissionRequest.contractType,
            documentEmissionRequest.locationMode,
          )}
          onLanguageChange={setDocumentLanguage}
          onLocationModeChange={locationMode => setDocumentEmissionRequest(current => current ? { ...current, locationMode } : null)}
          onModeChange={setDocumentDownloadMode}
        />
      ) : null}

      {statusMenu ? <div className="project-status-dropdown" onKeyDown={(event) => { if (event.key === 'Tab') closeProjectStatusMenu(); }}><AppContextMenu label={`Statut de ${statusMenu.project.projectCode || statusMenu.project.title}`} position={statusMenu.position} onClose={closeProjectStatusMenu}>
        {statusMenu.project.archivedAt ? <AppContextMenuItem disabled={changingProjectState} onSelect={() => { const project = statusMenu.project; closeProjectStatusMenu(); void changeProjectState(project, 'reactivate'); }}><RotateCcw aria-hidden="true" size={17} />Réactiver le projet</AppContextMenuItem> : <>
          {PROJECT_STATUSES.map((status) => <AppContextMenuItem key={status} disabled={changingProjectState} onSelect={() => { const project = statusMenu.project; closeProjectStatusMenu(); if (project.status !== status) void changeProjectState(project, 'status', status); }}><span>{status}</span>{statusMenu.project.status === status ? <><Check aria-hidden="true" className="project-status-current-check" size={16} /><span className="sr-only">, statut actuel</span></> : null}</AppContextMenuItem>)}
          <div className="app-context-menu__separator" role="separator" />
          <AppContextMenuItem disabled={changingProjectState} onSelect={() => { const project = statusMenu.project; closeProjectStatusMenu(); setClosingProject(project); }}><Archive aria-hidden="true" size={17} />Clôturer</AppContextMenuItem>
        </>}
      </AppContextMenu></div> : null}
      {closingProject ? <AppDialog title="Clôturer le projet" size="sm" isBusy={changingProjectState} onClose={() => setClosingProject(null)} description={`Clôturer ${closingProject.projectCode || closingProject.title} ? Le projet sera archivé. Ses opérations restent visibles dans le calendrier et son historique est conservé.`} footer={<div className="app-dialog__actions"><button type="button" className="is-secondary" disabled={changingProjectState} onClick={() => setClosingProject(null)}>Annuler</button><button type="button" className="is-primary" disabled={changingProjectState} onClick={() => void changeProjectState(closingProject, 'close')}>{changingProjectState ? 'Traitement…' : 'Clôturer'}</button></div>}>
        {mutationError ? <p className="form-error" role="alert">{mutationError}</p> : null}
      </AppDialog> : null}

      {isManager && (isQuoteRoute || projectEditorOpen) ? (
        <ProjectEditor
          key={isQuoteRoute ? 'quote' : 'project'}
          client={effectiveClient}
          clients={projectsData.clients}
          contract={editorProject ? projectsData.projectContracts.find((item) => item.projectId === editorProject.id && !item.archivedAt) : undefined}
          contractTypes={contractTypeOptions}
          fuelReference={fuelReference}
          initialOperation={isQuoteRoute || editorProject ? undefined : creationRequest.operation}
          onClose={closeProjectEditor}
          onSaved={closeProjectEditor}
          project={editorProject}
          projectAttachments={editorProject
            ? projectsData.operationDocuments.filter((document) => document.projectId === editorProject.id && document.documentType === 'project_attachment')
            : []}
          statuses={[...PROJECT_STATUSES]}
          towedAssets={projectsData.towedAssets}
          variant={isQuoteRoute ? 'quote' : undefined}
          vessels={projectsData.vessels}
        />
      ) : null}
      {clientCatalogOpen ? (
        <ClientCatalogDialog
          canManage={isManager}
          client={effectiveClient}
          clients={projectsData.clients}
          onChanged={() => setLoadAttempt((attempt) => attempt + 1)}
          onClose={() => setClientCatalogOpen(false)}
        />
      ) : null}
      {towedAssetCatalogOpen ? (
        <TowedAssetCatalogDialog
          canManage={isManager}
          client={effectiveClient}
          onChanged={() => setLoadAttempt((attempt) => attempt + 1)}
          onClose={() => setTowedAssetCatalogOpen(false)}
          towedAssets={projectsData.towedAssets}
        />
      ) : null}
      {serviceCatalogOpen ? (
        <ServiceCatalogDialog
          canManage={isManager}
          client={effectiveClient}
          vessels={projectsData.vessels}
          onChanged={(entries) => setRibbonCatalog({ client: effectiveClient, userId: effectiveUserId, entries })}
          onClose={() => setServiceCatalogOpen(false)}
        />
      ) : null}
      {planningEditorOpen && selectedProject ? (
        <ProjectPlanningEditor
          canViewCharterHire={isManager}
          client={effectiveClient}
          contract={selectedContract}
          occurrence={editingOccurrence}
          onClose={() => {
            setPlanningEditorOpen(false);
            setEditingOccurrence(undefined);
          }}
          onSaved={(_occurrenceId, uploads) => {
            setPlanningEditorOpen(false);
            setEditingOccurrence(undefined);
            setMutationMessage(
              editingOccurrence
                ? 'Opération mise à jour dans le Planning.'
                : 'Opération ajoutée au Planning.',
            );
            if (uploads.stored.length > 0) {
              setMutationMessage((message) => `${message} ${uploads.stored.length} document(s) classé(s) dans BBTM.`);
            }
            if (uploads.failed.length > 0) {
              setMutationError(`${uploads.failed.length} document(s) n’ont pas pu être classés dans BBTM.`);
            }
            setLoadAttempt((attempt) => attempt + 1);
          }}
          operationDocuments={editingOccurrence
            ? selectedOperationDocuments.filter((document) => document.planningOccurrenceId === editingOccurrence.id)
            : []}
          project={selectedProject}
          vessels={projectsData.vessels}
        />
      ) : null}
    </section>
  );
}
