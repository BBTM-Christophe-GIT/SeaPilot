import { towedShape } from '../projects/towedSchematic';
import { previewFuelRpc, previewWaterSections } from '../home/vessels/fuel/previewFuel';
import { ACTION_PLAN_FLEET_PREVIEW, ACTION_PLAN_PREVIEW_VESSELS } from './actionPlanFleetPreview';
import { LIFTING_REGISTER_TITLE } from '../lifting/liftingSections';
import { ORG_HIERARCHY_DEMO } from '../organigramme/organigrammeFixtures';
import { ORG_CARD_COLORS, type OrgCardColor } from '../organigramme/organigrammeCardColors';
import { PRIMARY_ORG_CHART, type OrgChart, type OrgData, type OrgRank, type OrgSupport } from '../organigramme/organigrammeModel';
import type { SupabaseClient } from '@supabase/supabase-js';
import { PREVIEW_LINK_CATEGORIES, PREVIEW_USEFUL_LINKS } from '../usefulLinks/usefulLinksPreview';
import { createPlanningPreviewOverview } from '../planning/planningPreviewData';
import { addPlanningDays, isPlanningDate, todayPlanningDate } from '../planning/planningDates';
import { PLANNING_OUT_OF_PROJECT_SOURCE, planningOutOfProjectTitle } from '../planning/planningOutOfProject';
import { calculatePlanningSedentaryLeaveAccrued, getPlanningLeaveRightsRange, validatePlanningLeaveCounterPeriod, validatePlanningLeaveRightsPeriod, validatePlanningSedentaryLeavePeriod } from '../planning/planningAbsenceBalance';
import { QHSE_POLICY_ATTACHMENT_MIME_TYPES } from '../qhsePolicy/qhsePolicyAttachments';
import { isKpiOrganization, type KpiOrganization } from '../kpi/kpiOrganization';
import { completeMaturityTask, defaultKpiMaturity, isKpiMaturity, isKpiMaturityYear, newlyCompletedTask, type KpiMaturity } from '../kpi/kpiMaturity';
import { isQhsePolicyId, isQhsePolicyIndicatorId, todayQhsePolicyDate, type QhsePolicyAdditionalOwner, type QhsePolicyOwnerKind } from '../qhsePolicy/qhsePolicyModel';
import { normalizeQhsePolicyAxisIconKey, resolveQhsePolicyAxisIcon } from '../qhsePolicy/qhsePolicyIcons';
import { DEFAULT_PROCEDURE_TAGS } from '../procedures/procedureTagCatalogue';
import { isSeaOperationPreviewProject, seaOperationPreviewDocumentLocationVisible, seaOperationPreviewRpc } from '../seaOperations/seaOperationPreview';
import { GOURY_WEATHER_MATRIX, isVesselWeatherMatrix, cloneVesselWeatherMatrix } from '../fleet/vesselWeatherMatrix';
import { FLEET_CAPACITY_PLANS_BUCKET } from '../fleet/fleetCapacityPlanQueries';
import { emptyVesselGearForm, type VesselGearForm } from '../fleet/vesselGear';
import { FLEET_CERTIFICATE_CATEGORY_CATALOG } from '../fleetCertificates/fleetCertificateCategories';
import { parseProjectLocationPlan } from '../projects/projectLocation';
import { DEFAULT_PROJECT_DOCUMENT_CATEGORIES, validateProjectDocumentCategories } from '../projects/projectDocumentCategories';
import { fleetCatalogName } from '../fleet/fleetDisplay';
import { configurePerformancePreviewAssets, performancePreviewRpc, performancePreviewTable, previewDprReadings, previewHomeRegisterIds, resolvePerformancePreviewDashboardLinks } from './previewProcessPerformanceFixtures';
import { createEmploymentContractPreview } from './employmentContractPreview';
import { createQhseEventsPreview } from './qhseEventsPreview';
import { previewWorkingTimeRpc } from './workingTimePreview';
import { editWorkingTimePreview, workingTimePreviewTable } from './workingTimePreviewRows';
import { PREVIEW_DEMO_POLICY } from '../workingTime/preview/workingTimePreviewProjection';

const PREVIEW_WRITE_ERROR = {
  message: 'Les données de cette préversion sont démonstratives et ne peuvent pas être enregistrées.',
};
const previewCapacityPlans = new Map<string, string>();
const previewTowedDrawings = new Map<number, { path: string; profilePath?: string }>();
const previewTowedFiles = new Map<string, string>();
const previewVesselGear = new Map<number, VesselGearForm>();
const previewGearFiles = new Map<string, string>();

const previewCapacityPlanStorage = {
  async list(folder: string, { limit, offset }: { limit: number; offset: number }) {
    const prefix = `${folder}/`;
    return { data: [...previewCapacityPlans.keys()].filter(path => path.startsWith(prefix)).sort()
      .slice(offset, offset + limit).map(path => ({ id: path, name: path.slice(prefix.length) })), error: null };
  },
  async upload(path: string, file: Blob) {
    previewCapacityPlans.set(path, URL.createObjectURL(file));
    return { data: { path }, error: null };
  },
  async createSignedUrl(path: string) {
    const signedUrl = previewCapacityPlans.get(path);
    return signedUrl ? { data: { signedUrl }, error: null } : { data: null, error: PREVIEW_WRITE_ERROR };
  },
  async remove(paths: string[]) {
    const data = paths.flatMap(path => {
      const url = previewCapacityPlans.get(path);
      if (!url) return [];
      URL.revokeObjectURL(url);
      previewCapacityPlans.delete(path);
      return [{ name: path }];
    });
    return { data, error: null };
  },
};
const previewDeletedProjectDocuments = new Map<string, { projectId: number; expected: Record<string, unknown>; deletedAt: string }>();
const previewDocumentTables: Record<string, string> = { generated: 'project_generated_documents', project: 'project_documents', contract: 'contract_documents' };
function visiblePreviewRows(table: string): unknown[] {
  if (table === 'fleet_certificate_visits') {
    // Match the database join, including a change of vessel since the visit was scheduled.
    const certificates = new Map(previewRows('fleet_certificates').map(row => [row.id, row]));
    return previewRows(table).flatMap(visit => {
      const document = certificates.get(visit.certificate_id);
      if (!document || visit.status === 'cancelled') return [];
      const { vessel_id, vessel_name, category_label, document_title, is_active_fleet } = document;
      return [{ ...visit, certificate: { vessel_id, vessel_name, category_label, document_title, is_active_fleet } }];
    });
  }
  const kind = Object.entries(previewDocumentTables).find(([, name]) => name === table)?.[0];
  if (!kind) return PREVIEW_ROWS[table];
  const rows = PREVIEW_ROWS[table];
  const visible = rows.filter(row => !previewDeletedProjectDocuments.has(`${kind}:${(row as Record<string, unknown>).id}`));
  return visible.length === rows.length ? rows : visible;
}
const previewOrgData = structuredClone(ORG_HIERARCHY_DEMO);
const previewOrgCharts: OrgChart[] = [{ ...PRIMARY_ORG_CHART }];
const previewOrgChartData = new Map<number, OrgData>([[PRIMARY_ORG_CHART.id, previewOrgData]]);
const PREVIEW_FAVORITES_KEY = 'seapilot:preview:project-favorites:v1';
let previewFavoriteIds: number[] = [];
try {
  const saved: unknown = JSON.parse(localStorage.getItem(PREVIEW_FAVORITES_KEY) || '[]');
  if (Array.isArray(saved) && saved.every((id) => Number.isSafeInteger(id) && id > 0)) previewFavoriteIds = saved;
} catch { /* Preview preferences stay local to this browser. */ }
const PREVIEW_EMERGENCY_KEY = 'seapilot:preview:organigramme-emergency-default';
try {
  const saved: unknown = JSON.parse(localStorage.getItem(PREVIEW_EMERGENCY_KEY) || 'null');
  if (Array.isArray(saved) && saved.every((id) => Number.isSafeInteger(id) && id > 0)) previewOrgData.emergencyDefaultIds = saved;
} catch { /* Storage can be unavailable in a restricted browser. */ }

const PREVIEW_SIGNATURE_PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==';

function previewSignaturePng(): Blob {
  const bytes = Uint8Array.from(atob(PREVIEW_SIGNATURE_PNG_BASE64), (character) => character.charCodeAt(0));
  return new Blob([bytes], { type: 'image/png' });
}

function previewStorageAssetUrl(bucket: string, path: string): string {
  if (bucket === 'local-demo') {
    const projectFiles: Record<string, string> = {
      'project-documents/plan.pdf': '/demo/politique-qhse-demo.pdf',
      'project-documents/contract.pdf': '/templates/contrat-affretement-bbtm.pdf',
      'project-documents/operation.pdf': '/templates/attestation-embarquement.pdf',
      'project-documents/instructions.docx': '/templates/procedure.docx',
    };
    return projectFiles[path] || '';
  }
  if (bucket === 'project-files' && ['projects/99101/attachments/sea-operation-demo.pdf', 'projects/99102/attachments/sea-operation-demo.pdf'].includes(path)) return '/demo/politique-qhse-demo.pdf';
  if (bucket === 'project-files' && path === 'projects/99101/attachments/sea-operation-demo.webp') return '/demo/action-plan-closure-proof.webp';
  if (bucket === 'qhse-policy-attachments') return Array.from(previewQhseUploads.values()).find((upload) => upload.path === path)?.url || '';
  if (bucket === 'working-time-signatures') return `data:image/png;base64,${PREVIEW_SIGNATURE_PNG_BASE64}`;
  if (bucket === 'procedure-documents' && path === 'published/8102/pol-01-b.pdf') return '/demo/politique-qhse-demo.pdf';
  if (bucket === 'procedure-documents') return '/templates/attestation-embarquement.pdf';
  if (bucket === 'fleet-certificates') {
    return path.toLocaleLowerCase('fr').endsWith('.pdf')
      ? '/templates/attestation-embarquement.pdf'
      : '/demo/action-plan-closure-proof.webp';
  }
  if (bucket === 'project-catalog-media') return path.startsWith('clients/') ? '/bbtm-logo.png' : '/vessels/goury.jpg';
  return '';
}

type PreviewResult = { data: unknown; error: (typeof PREVIEW_WRITE_ERROR & { code?: string }) | null };

// This dataset lives only in the preview module instance. Reloading the page
// discards changes; these records are never sent to Supabase or localStorage.
const QHSE_DEMO_OBJECTIVES = [
  { name: 'Qualité', title: 'Améliorer le suivi documentaire', progress: 26, indicatorId: 'radar.procedures.reviews' },
  { name: 'Sécurité', title: 'Renforcer les exercices de sécurité', progress: 61, indicatorId: 'safety.exercises' },
  { name: 'Environnement', title: 'Sensibiliser au tri des déchets', progress: 100, indicatorId: 'environment.solid' },
  { name: 'Ressources humaines', title: 'Anticiper la revalidation des brevets', progress: 75, indicatorId: 'brevet.revalidation' },
].map((objective, index) => ({
  ...objective, processId: `6dbbe8e0-0000-4000-8000-00000000000${index + 1}`, objectiveId: `6dbbe8e1-0000-4000-8000-00000000000${index + 1}`,
}));
const previewQhsePolicy = {
  settings: { publication_id: 8202 as number | null, document_url: '', revision: 1, updated_at: '2026-09-30T09:00:00Z' },
  processes: QHSE_DEMO_OBJECTIVES.map(({ name, processId }, index) => ({
    id: processId, name, description: 'Axe stratégique de démonstration, sans donnée de production.', icon_key: resolveQhsePolicyAxisIcon({ name }),
    position: index, archived: false, revision: 1, updated_at: '2026-09-30T09:00:00Z',
  })),
  objectives: QHSE_DEMO_OBJECTIVES.map((objective) => ({
    id: objective.objectiveId, process_id: objective.processId, indicator_id: objective.indicatorId as string | null,
    indicator_ids: [objective.indicatorId],
    additional_owners: [] as QhsePolicyAdditionalOwner[],
    title: `${objective.title} — démonstration`, description: 'Objectif fictif réservé à la préversion interactive.',
    owner_label: 'Responsable Démonstration', owner_kind: null as QhsePolicyOwnerKind, owner_person_id: null as number | null, owner_vessel_id: null as number | null, due_on: '2026-12-31' as string | null,
    progress: objective.progress, archived: false, revision: 2,
    created_at: '2026-09-01T09:00:00Z', updated_at: '2026-09-30T09:00:00Z',
  })),
  updates: QHSE_DEMO_OBJECTIVES.flatMap(({ objectiveId, progress }, index) => [
    { id: `6dbbe8e2-0000-4000-8000-00000000000${index * 2 + 1}`, objective_id: objectiveId,
      kind: 'initial', progress: 0, occurred_on: '2026-09-01', note: 'État initial',
      actor_name: 'Administrateur Démonstration', owner_label: '', created_at: '2026-09-01T09:00:00Z' },
    { id: `6dbbe8e2-0000-4000-8000-00000000000${index * 2 + 2}`, objective_id: objectiveId,
      kind: 'progress', progress, occurred_on: '2026-09-30',
      note: 'Avancement fictif de démonstration, sans donnée de production.',
      actor_name: 'Administrateur Démonstration', owner_label: '', created_at: '2026-09-30T09:00:00Z' },
  ]),
  attachments: [] as Array<{ id: string; objective_id: string; update_id: string; file_name: string; mime_type: string; size_bytes: number; storage_bucket: string; storage_path: string; created_at: string }>,
};
const previewQhseUploads = new Map<string, { id: string; objectiveId: string; path: string; fileName: string; mimeType: string; sizeBytes: number; createdAt: number; finalized: boolean; blob?: Blob; url?: string }>();
const previewKpiOrganization: { config: KpiOrganization | null; revision: number } = { config: null, revision: 0 };
const previewMaturity = new Map<number, { config: KpiMaturity; revision: number }>([
  [2026, { revision: 1, config: {
    ...defaultKpiMaturity(),
    pilots: ['Équipe Démo', 'Atelier Démo'],
    tasks: [
      { id: 'demo-1', processId: 'quality', section: 'Scénario fictif', category: 'Documentation',
        objectiveId: previewQhsePolicy.objectives[0].id, task: previewQhsePolicy.objectives[0].title,
        pilot: previewQhsePolicy.objectives[0].owner_label, goals: ['level1', 'level2'], done: ['level1'] },
      { id: 'demo-2', processId: 'quality', section: 'Scénario fictif', category: 'Documentation',
        task: 'Organiser une relecture du guide fictif', pilot: 'Équipe Démo', goals: ['level1'], done: ['level1'] },
      { id: 'demo-3', processId: 'maintenance', section: 'Atelier fictif', category: 'Matériel',
        task: 'Étiqueter le matériel de démonstration', pilot: 'Atelier Démo', goals: ['level1'], done: [] },
    ],
  } }],
]);

const PREVIEW_STCW_SHORT_FILE_NAMES: Partial<Record<number, string>> = {
  15: 'CRO',
  16: 'CGO',
  25: 'CFBS',
  26: 'CSS',
  27: 'ASN',
  28: 'CAEERS',
  29: 'CQALI',
  30: 'EM I',
  31: 'EM II',
  32: 'EM III',
  33: 'ECDIS',
  37: 'Visite Médicale',
  55: 'Induction THOMSEA',
};

const PREVIEW_STCW_SOURCE_ROWS: Array<[number, string, string, string[], boolean]> = [
  [1, 'Capitaine polyvalent', 'Pont', ['II/2'], true],
  [2, 'Second Capitaine', 'Pont', ['II/2', 'III/2'], true],
  [3, 'Capitaine 200', 'Pont', ['II/3'], true],
  [4, 'Capitaine', 'Pont', ['II/2', 'III/2'], true],
  [5, 'Capitaine 3000', 'Pont', ['II/2'], true],
  [6, 'Capitaine 500', 'Pont', ['II/3'], true],
  [7, 'Chef Mécanicien', 'Machine', ['III/2'], true],
  [8, 'Chef Mécanicien 8000 kW', 'Machine', ['III/2'], true],
  [9, 'Chef Mécanicien 3000 kW', 'Machine', ['III/3'], true],
  [10, 'Chef Mécanicien 3000 kW limité à 200 milles des côtes', 'Machine', [], true],
  [11, 'Chef de Quart Machine', 'Machine', ['III/1'], true],
  [12, 'Officier Electrotechnicien', 'Machine', ['III/6'], true],
  [13, 'Mécanicien 750 kW', 'Machine', [], true],
  [14, 'Mécanicien 250 kW', 'Machine', [], true],
  [15, "CRO - Certificat Restreint d'Opérateur", 'Formation de Sécurité', ['IV'], true],
  [16, "CGO - Certificat Général d'Opérateur", 'Formation de Sécurité', ['IV'], true],
  [17, 'Matelot Pont', 'Pont', [], true],
  [18, 'Matelot de Quart Passerelle', 'Pont', ['II/4'], true],
  [19, 'Marin Qualifié Pont', 'Pont', ['II/5'], true],
  [20, 'Mécanicien', 'Machine', [], true],
  [21, 'Mécanicien de Quart Machine', 'Machine', ['III/4'], true],
  [22, 'Marin Qualifié Machine', 'Machine', ['III/5'], true],
  [23, 'Matelot Electrotechnicien', 'Machine', ['III/7'], true],
  [24, 'Sécurité', 'Formation de Sécurité', ['VI/1'], true],
  [25, 'CFBS - Certificat de Formation de Base à la Sécurité', 'Formation de Sécurité', [], true],
  [26, 'CSS - Certificat Sensibilisation Sûreté', 'Formation de Sécurité', ['VI/5'], true],
  [27, 'ASN - Agent de Sûreté du Navire', 'Formation de Sécurité', [], true],
  [28, "CAEERS - Certificat d'exploitation des embarcations et radeaux de sauvetage", 'Formation de Sécurité', ['VI/2§1'], true],
  [29, 'CQALI - Certificat de Qualification Avancée à la Lutte contre l’Incendie', 'Formation de Sécurité', ['VI/3'], true],
  [30, 'Enseignement Médical de niveau I', 'Formation de Sécurité', ['VI/4'], true],
  [31, 'Enseignement Médical de niveau II', 'Formation de Sécurité', ['VI/4'], true],
  [32, 'Enseignement Médical de niveau III', 'Formation de Sécurité', ['VI/4'], true],
  [33, 'ECDIS - Cartes électroniques', 'Formation de Sécurité', ['II/1', 'II/2', 'II/3'], true],
  [34, 'Chef de Quart 500', 'Pont', ['II/3'], true],
  [35, 'Mécanicien Quart Machine', 'Machine', [], true],
  [37, "Certificat Médical d'Aptitude à la Navigation Maritime", 'Visite Médicale', [], false],
  [38, 'Contrat', 'Ressources Humaines', [], false],
  [39, 'Informations Personnelles', 'Ressources Humaines', [], false],
  [40, "Contact d'Urgence", 'Ressources Humaines', [], false],
  [41, 'Coordonnées Bancaires', 'Ressources Humaines', [], false],
  [42, "Carte Nationale d'Identité", 'Ressources Humaines', [], false],
  [43, 'Permis de Conduire', 'Ressources Humaines', [], false],
  [44, 'Passeport', 'Ressources Humaines', [], false],
  [45, 'Arrêt de Travail', 'Ressources Humaines', [], false],
  [46, 'Arrêt Maladie', 'Ressources Humaines', [], false],
  [56, 'Dérogation', 'Ressources Humaines', [], false],
  [57, 'Attestation de droits', 'Ressources Humaines', [], false],
  [58, 'Carte Vitale', 'Ressources Humaines', [], false],
  [47, 'CACES', "Conduite d'Engin", [], true],
  [48, 'APAVE - Formation Conduite de Grue - LMG 130', 'Levage', [], true],
  [49, 'Autorisation de Conduite', "Conduite d'Engin", [], true],
  [50, 'Induction Grue', 'Levage', [], true],
  [51, 'APAVE - Vérificateur Appareils Accessoires de Levage', 'Levage', [], true],
  [52, 'LEMS - HSE Induction', 'Safety Induction', [], true],
  [53, 'Convocation Formation', 'Plan de Formation', [], false],
  [54, 'Formation', 'Plan de Formation', [], false],
  [55, 'BBTM - Induction THOMSEA', 'Safety Induction', [], true],
];

const PREVIEW_STCW_CERTIFICATES = PREVIEW_STCW_SOURCE_ROWS.map(
  ([sourceItemId, name, category, stcwRules, isCredential]) => ({
    id: sourceItemId,
    source_item_id: sourceItemId,
    name,
    category,
    file_name: PREVIEW_STCW_SHORT_FILE_NAMES[sourceItemId] || name,
    stcw_rules: stcwRules,
    is_credential: isCredential,
    active: true,
  }),
);

function sharedCertificateVessel(name: string, acronym: string) {
  const vessel = ACTION_PLAN_PREVIEW_VESSELS.find((row) => row.name === name)!;
  return { id: vessel.id, name, acronym, overall_length_m: vessel.length_overall, vessel_type: 'maritime' };
}

const PREVIEW_CERTIFICATE_VESSELS = [
  { id: 1, name: 'GOURY', acronym: 'GRY', overall_length_m: '30.62 m', vessel_type: 'maritime' },
  { id: 350, name: 'HIRONDELLE DE LA MANCHE', acronym: 'HIR', overall_length_m: null, vessel_type: 'maritime' },
  { id: 351, name: 'HOLENN EUSA', acronym: 'HE', overall_length_m: null, vessel_type: 'maritime' },
  sharedCertificateVessel('KROKDUR', 'KDR'),
  { id: 5, name: 'LANDEMER', acronym: 'LDM', overall_length_m: null, vessel_type: 'maritime' },
  sharedCertificateVessel('LE ROZEL', 'RZL'),
  sharedCertificateVessel('SUROIT', 'SUR'),
  { id: 349, name: "L'ILE DE FRANCE", acronym: 'IDF', overall_length_m: null, vessel_type: 'fluvial' },
].map((vessel) => ({ ...vessel, company_id: 1, asset_kind: 'vessel' }));

function previewCertificateVesselRelation(vessel: typeof PREVIEW_CERTIFICATE_VESSELS[number]) {
  const fluvial = vessel.vessel_type === 'fluvial';
  return {
    acronym: vessel.acronym,
    navigation_category: fluvial ? 'FLUVIAL' : null,
    type_label: fluvial ? 'Remorqueur Fluvial' : null,
  };
}

function createPreviewFleetCertificates() {
  const categories = [
    { key: '01-registre-international-francais', label: '01 - Registre International Français', titles: ['Acte de Francisation', "Permis d’Armement"] },
    { key: '02-centre-de-securite-des-navires', label: '02 - Centre de Sécurité des Navires', titles: ['Permis de Navigation', 'Certificat de Franc-Bord', 'Rapport de visite de sécurité', 'Certificat national de sécurité'] },
    { key: '03-societe-de-classification-dnv', label: '03 - Société de Classification - DNV', titles: ['Certificat de Classification', 'Certificat de jaugeage', 'Rapport annuel DNV'] },
    { key: '03-societe-de-classification-bv', label: '03 - Société de Classification - BV', titles: ['Certificat de Classification', 'Rapport annuel BV'] },
    { key: '04-assurance', label: '04 - Assurance', titles: ['Assurance Corps et Machine', 'Assurance P&I'] },
    { key: '05-safety-plan', label: '05 - Safety Plan', titles: ['Safety Plan'] },
    { key: '06-incendie', label: '06 - Incendie', titles: ['Visite Extinction Fixe et Portatif', 'Certificat extincteurs', 'Rapport installation incendie'] },
    { key: '07-lsa', label: '07 - LSA', titles: ['Certificat Radeau', 'Certificat brassières', 'Rapport moyens de sauvetage'] },
    { key: '08-levage', label: '08 - Levage', titles: [LIFTING_REGISTER_TITLE, 'Certificat grue', 'Certificat bossoir', 'Rapport palans', 'Rapport accessoires de levage'] },
    { key: '09-anfr', label: '09 - ANFR', titles: ['Licence Radio', 'Rapport Visite Radio'] },
    { key: '10-dotation-medicale', label: '10 - Dotation Médicale', titles: ['Dotation médicale'] },
    { key: '11-analyse-eau', label: '11 - Analyse Eau', titles: ['Analyse eau potable', 'Analyse légionelles', 'Rapport sanitaire'] },
    { key: '12-dossier-de-stabilite', label: '12 - Dossier de Stabilité', titles: ['Dossier de Stabilité'] },
    { key: '13-amiante', label: '13 - Amiante', titles: ['Dossier technique amiante'] },
    { key: '14-ecmid', label: '14 - eCMID', titles: ['Rapport eCMID', 'Questionnaire eCMID'] },
  ];
  const documentSets = [
    { vesselName: 'GOURY', counts: [2, 1, 3, 0, 2, 1, 3, 3, 5, 2, 1, 3, 1, 1, 1], dates: ['2026-04-12', '2026-04-20', '2026-09-15', '2026-11-28', '2026-12-10', '2026-12-28'] },
    { vesselName: 'HIRONDELLE DE LA MANCHE', counts: [2, 2, 0, 0, 1, 0, 2, 1, 0, 2, 1, 0, 0, 0, 1], dates: ['2026-12-12'] },
    { vesselName: 'HOLENN EUSA', counts: [2, 1, 0, 0, 1, 0, 2, 1, 1, 1, 0, 0, 0, 0, 0], dates: ['2026-10-10', '2026-11-22', '2026-12-18'] },
    { vesselName: 'KROKDUR', counts: [2, 4, 0, 0, 1, 1, 1, 2, 5, 2, 0, 0, 1, 1, 1], dates: ['2026-10-22', '2026-11-25', '2026-12-20'] },
    { vesselName: 'LANDEMER', counts: [0, 0, 0, 0, 0, 0, 0, 1, 0, 2, 0, 0, 0, 0, 0], dates: ['2026-06-14'] },
    { vesselName: 'LE ROZEL', counts: [2, 1, 0, 2, 2, 1, 2, 3, 4, 2, 0, 0, 1, 1, 1], dates: ['2026-11-20', '2026-12-08', '2026-12-22'] },
    { vesselName: 'SUROIT', counts: [2, 2, 0, 2, 2, 1, 1, 3, 5, 1, 0, 0, 0, 1, 2], dates: ['2026-01-18', '2026-02-14', '2026-03-21', '2026-04-16', '2026-05-20', '2026-06-24', '2026-07-16', '2026-12-16'] },
  ];
  let id = 5000;
  return documentSets.flatMap((documents) => documents.counts.flatMap((count, categoryIndex) => Array.from({ length: count }, (_, categoryDocumentIndex) => {
    const vessel = PREVIEW_CERTIFICATE_VESSELS.find((row) => row.name === documents.vesselName)!;
    const index = documents.counts.slice(0, categoryIndex).reduce((total, value) => total + value, 0) + categoryDocumentIndex;
    const expiresOn = documents.dates[index] || null;
    const expired = Boolean(expiresOn && expiresOn < '2026-08-11');
    const renewalDue = Boolean(expiresOn && expiresOn >= '2026-08-11' && expiresOn <= '2026-11-09');
    const category = categories[categoryIndex];
    const title = vessel.id === 1 && categoryIndex === 1
      ? 'Certificat de Franc-Bord'
      : category.titles[categoryDocumentIndex] || `${category.label.replace(/^\d+\s*-\s*/, '')} ${categoryDocumentIndex + 1}`;
    const currentId = id++;
    return {
      id: currentId,
      company_id: 1,
      vessel_id: vessel.id,
      vessel_name: vessel.name,
      vessel: previewCertificateVesselRelation(vessel),
      category_key: title === LIFTING_REGISTER_TITLE ? '08-3-accessoires-levage' : category.key,
      category_label: title === LIFTING_REGISTER_TITLE ? '08.3 - Accessoires de levage' : category.label,
      document_title: title,
      title,
      status: expired ? 'expired' : renewalDue ? 'renew_due' : 'valid',
      issued_on: expiresOn ? `${Number(expiresOn.slice(0, 4)) - 1}${expiresOn.slice(4)}` : null,
      expires_on: expiresOn,
      planned_on: !renewalDue && index < 4 ? `2026-${String(Math.min(12, index + 8)).padStart(2, '0')}-05` : null,
      alarm_on: null,
      provider_name: index < 3 ? 'Prestataire de démonstration' : null,
      visit_location: index < 3 ? 'Cherbourg' : null,
      workflow_status: renewalDue || expired ? 'due' : index < 4 ? 'planned' : 'not_started',
      renewal_notes: null,
      renaming_rule_key: 'vessel-title-issued-year',
      original_file_name: `${vessel.acronym} - ${title}.pdf`,
      file_name: `${vessel.acronym} - ${title}.pdf`,
      source_label: 'prévisualisation',
      file_url: null,
      storage_bucket: 'fleet-certificates',
      storage_path: `1/${vessel.acronym}/preview/${currentId}.pdf`,
      mime_type: 'application/pdf',
      file_size_bytes: 245000 + index * 2000,
      current_version_no: 1,
      is_active_fleet: true,
      notes: null,
      updated_at: '2026-08-11T11:42:00Z',
    };
  })));
}

const previewFleetCertificateRows = createPreviewFleetCertificates();
const previewMaritimeCertificateCategories = new Map(previewFleetCertificateRows.map((row) => [row.category_key, {
  category_key: row.category_key,
  category_label: row.category_label,
  parent_key: null as string | null,
}]));
for (const category of FLEET_CERTIFICATE_CATEGORY_CATALOG) {
  previewMaritimeCertificateCategories.set(category.key, {
    category_key: category.key,
    category_label: category.label,
    parent_key: category.parentKey ?? null,
  });
}
const PREVIEW_FLEET_CERTIFICATE_CATEGORIES = [
  ...Array.from(previewMaritimeCertificateCategories.values(), (category) => ({ ...category, vessel_type: 'maritime' })),
  ...[
    ['fluvial-certificats-navigation', 'Certificats de navigation'],
    ['fluvial-immatriculation', 'Immatriculation et documents de bord'],
    ['fluvial-assurances', 'Assurances'],
    ['fluvial-securite-incendie', 'Sécurité et incendie'],
    ['fluvial-controles-techniques', 'Contrôles techniques'],
    ['fluvial-environnement', 'Environnement'],
  ].map(([category_key, category_label]) => ({ category_key, category_label, parent_key: null, vessel_type: 'fluvial' })),
].map((category, index) => ({ ...category, id: index + 1, company_id: 1, is_active: true }));

function createPreviewFleetCertificateFindings(): unknown[] {
  return [
    { id: 8601, company_id: 1, certificate_id: 5002, reference: 'EC-2026-0012', finding_type: 'major_non_conformity', title: 'Corrosion du support bâbord', description: 'Corrosion perforante constatée sur le support bâbord. Décaper, contrôler l’épaisseur résiduelle puis remplacer la partie dégradée avant validation.', corrective_action: '<p><strong>Remplacer la partie dégradée</strong> puis appliquer le système anticorrosion.</p><ul><li>Contrôle d’épaisseur avant travaux</li><li>Contrôle visuel après peinture</li></ul>', detected_on: '2026-07-16', treatment_delay_days: 21, treatment_due_on: '2026-08-06', status: 'in_progress', progress: 60, responsible_person_id: 9303, responsible_name: 'Luc MARTIN', created_at: '2026-07-16T09:14:00Z', updated_at: '2026-08-10T15:20:00Z' },
    { id: 8602, company_id: 1, certificate_id: 5002, reference: 'EC-2026-0013', finding_type: 'minor_non_conformity', title: 'Marquage de sécurité incomplet', description: 'Compléter le marquage réglementaire sur la zone de travail arrière.', corrective_action: '<p>Commander puis poser les pictogrammes réglementaires manquants.</p>', detected_on: '2026-07-16', treatment_delay_days: 45, treatment_due_on: '2026-08-30', status: 'assigned', progress: 20, responsible_person_id: 9304, responsible_name: 'Hugo BERNARD', created_at: '2026-07-16T09:40:00Z', updated_at: '2026-08-09T10:00:00Z' },
    { id: 8603, company_id: 1, certificate_id: 5002, reference: 'EC-2026-0014', finding_type: 'class_condition', title: 'Essai de charge à fournir', description: 'Transmettre le procès-verbal de l’essai de charge de l’apparau concerné.', corrective_action: '', detected_on: '2026-07-17', treatment_delay_days: 60, treatment_due_on: '2026-09-15', status: 'assigned', progress: 35, responsible_person_id: 9301, responsible_name: 'Arthur DEMO', created_at: '2026-07-17T08:20:00Z', updated_at: '2026-08-08T14:10:00Z' },
    { id: 8604, company_id: 1, certificate_id: 5000, reference: 'EC-2026-0015', finding_type: 'prescription', title: 'Actualiser l’acte de francisation', description: 'Intégrer la dernière modification administrative et déposer le document signé.', corrective_action: '<p>Faire signer la version actualisée et l’archiver avec le certificat.</p>', detected_on: '2026-07-20', treatment_delay_days: 30, treatment_due_on: '2026-08-19', status: 'in_progress', progress: 70, responsible_person_id: 9302, responsible_name: 'Camille DURAND', created_at: '2026-07-20T08:20:00Z', updated_at: '2026-08-10T09:10:00Z' },
    { id: 8605, company_id: 1, certificate_id: 5002, reference: 'EC-2026-0016', finding_type: 'remark', title: 'Plan de maintenance à compléter', description: 'Préciser la périodicité du contrôle visuel dans le plan de maintenance.', corrective_action: '<p>Périodicité ajoutée au plan de maintenance et diffusée à l’équipage.</p>', detected_on: '2026-07-21', treatment_delay_days: 90, treatment_due_on: '2026-10-19', status: 'closed', progress: 100, responsible_person_id: 9303, responsible_name: 'Luc MARTIN', closed_at: '2026-08-07T11:30:00Z', created_at: '2026-07-21T08:20:00Z', updated_at: '2026-08-07T11:30:00Z' },
  ];
}

function createPreviewFleetFindingAttachments(): unknown[] {
  return [
    { id: 8701, company_id: 1, finding_id: 8601, attachment_kind: 'finding', original_file_name: 'corrosion-support-babord.jpg', storage_bucket: 'fleet-certificates', storage_path: 'demo/action-plan-closure-proof.webp', mime_type: 'image/jpeg', file_size_bytes: 422100, caption: 'Constat initial', created_at: '2026-07-16T09:18:00Z' },
    { id: 8702, company_id: 1, finding_id: 8601, attachment_kind: 'finding', original_file_name: 'rapport-visite-CSN.pdf', storage_bucket: 'fleet-certificates', storage_path: 'demo/rapport-visite-CSN.pdf', mime_type: 'application/pdf', file_size_bytes: 815000, caption: 'Rapport de visite', created_at: '2026-07-16T09:20:00Z' },
    { id: 8703, company_id: 1, finding_id: 8601, attachment_kind: 'treatment', original_file_name: 'reparation-support.jpg', storage_bucket: 'fleet-certificates', storage_path: 'demo/action-plan-closure-proof.webp', mime_type: 'image/jpeg', file_size_bytes: 385200, caption: 'Travaux réalisés', created_at: '2026-08-10T15:20:00Z' },
  ];
}

function createPreviewFleetFindingEvents(): unknown[] {
  return [
    { id: 8801, company_id: 1, finding_id: 8601, event_type: 'created', from_status: null, to_status: 'declared', note: 'Écart créé après visite CSN', author: { display_name: 'Arthur DEMO' }, created_at: '2026-07-16T09:14:00Z' },
    { id: 8802, company_id: 1, finding_id: 8601, event_type: 'assigned', from_status: 'declared', to_status: 'assigned', note: 'Responsable : Luc MARTIN', author: { display_name: 'Camille DURAND' }, created_at: '2026-07-17T07:30:00Z' },
    { id: 8803, company_id: 1, finding_id: 8601, event_type: 'progress_updated', from_status: 'in_progress', to_status: 'in_progress', note: 'Décapage réalisé et pièce de remplacement commandée', author: { display_name: 'Luc MARTIN' }, created_at: '2026-08-05T14:05:00Z' },
    { id: 8804, company_id: 1, finding_id: 8601, event_type: 'evidence_added', from_status: null, to_status: null, note: 'Preuve de traitement ajoutée : reparation-support.jpg', author: { display_name: 'Luc MARTIN' }, created_at: '2026-08-10T15:20:00Z' },
  ];
}

const PREVIEW_ROWS: Record<string, unknown[]> = {
  project_document_categories: [...DEFAULT_PROJECT_DOCUMENT_CATEGORIES,
    { active: true, displayOrder: 50, key: 'project_document', label: 'Documents du projet', parentKey: null },
  ].map((category, index) => ({ id: index + 1, company_id: 1, category_key: category.key, parent_key: category.parentKey,
    label: category.label, active: category.active, display_order: category.displayOrder })),
  project_favorites: previewFavoriteIds.map((project_id) => ({ project_id })),
  project_drive_files: [],
  project_change_log: [],
  project_billing_client_references: [
    { id: 1, project_id: 9001, company_id: 1, scope: 3, reference: 'COMMANDE-AFFRETEMENT-2026' },
    { id: 2, project_id: 9001, company_id: 1, scope: 4, reference: 'PRESTATIONS-BBTM-2026' },
  ],
  planning_generic_crew_rows: [],
  planning_crew_display_preferences: [],
  useful_links: PREVIEW_USEFUL_LINKS,
  useful_link_categories: PREVIEW_LINK_CATEGORIES,
  procedure_tag_catalogue: DEFAULT_PROCEDURE_TAGS.map(name => ({ name, active: true })),
  procedures: [
    {
      id: 8101, procedure_code: 'GEN 01-A', title: 'Manuel Qualité Santé Sécurité Environnement', status: 'published',
      revision_label: 'A', published_on: '2026-08-20', source_label: 'seapilot', file_url: null,
      notes: 'Document de démonstration', category_label: 'Manuel', diffusion_on: '2026-08-20',
      description: 'Référentiel général du système de management QHSE.', regulatory_requirement: 'Code ISM',
      ism_chapter: '01', vessel_name: '', project_name: 'BBTM', document_number: '01', restrictions: '',
      annual_review: true, theme: 'GEN', document_type: 'MAN',
      bridge_watch: false, version_label: 'A', source_storage_bucket: 'procedure-documents',
      source_storage_path: 'sources/demo/gen-01-a.docx', source_file_name: 'GEN 01-A Manuel QHSE.docx',
      source_mime_type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', source_size_bytes: 845000,
    },
    {
      id: 8102, procedure_code: 'POL 01-B', title: 'Politique Santé Sécurité Environnement', status: 'published',
      revision_label: 'B', published_on: '2026-08-22', source_label: 'seapilot', file_url: null,
      notes: '', category_label: 'Politique', diffusion_on: '2026-08-22', description: '', regulatory_requirement: 'Code ISM',
      ism_chapter: '02', vessel_name: '', project_name: 'BBTM', document_number: '01', restrictions: '', annual_review: true,
      theme: 'POL', document_type: 'GEN', bridge_watch: false, version_label: 'B',
      source_storage_bucket: 'procedure-documents', source_storage_path: 'sources/demo/pol-01-b.docx',
      source_file_name: 'POL 01-B Politique SSE.docx', source_mime_type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', source_size_bytes: 312000,
    },
    {
      id: 8103, procedure_code: 'RAC 01-A', title: 'Fiche de Poste - Président', status: 'review',
      revision_label: 'A', published_on: null, source_label: 'seapilot', file_url: null, notes: '', category_label: 'Responsabilités',
      diffusion_on: '', description: '', regulatory_requirement: '', ism_chapter: '03', vessel_name: '', project_name: 'BBTM',
      document_number: '01', restrictions: '', annual_review: false, theme: 'RAC',
      document_type: 'FOR', bridge_watch: false, version_label: 'A', source_storage_bucket: 'procedure-documents',
      source_storage_path: 'sources/demo/rac-01-a.docx', source_file_name: 'RAC 01-A Fiche de Poste Président.docx',
      source_mime_type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', source_size_bytes: 126000,
    },
    {
      id: 8104, procedure_code: 'RAC 03-A', title: 'Fiche de Poste - Directeur QHSE - RSE - DPA', status: 'published',
      revision_label: 'A', published_on: '2026-08-25', source_label: 'seapilot', file_url: null, notes: '', category_label: 'Responsabilités',
      diffusion_on: '2026-08-25', description: '', regulatory_requirement: '', ism_chapter: '03', vessel_name: '', project_name: 'BBTM',
      document_number: '03', restrictions: '', annual_review: false, theme: 'RAC',
      document_type: 'FOR', bridge_watch: false, version_label: 'A', source_storage_bucket: 'procedure-documents',
      source_storage_path: 'sources/demo/rac-03-a.docx', source_file_name: 'RAC 03-A Fiche Directeur QHSE.docx',
      source_mime_type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', source_size_bytes: 139000,
    },
    {
      id: 8105, procedure_code: 'URG 02-C', title: 'Réponse à une pollution accidentelle', status: 'published',
      revision_label: 'C', published_on: '2026-08-28', source_label: 'seapilot', file_url: null, notes: '', category_label: "Procédure d'urgence",
      diffusion_on: '2026-08-28', description: '', regulatory_requirement: 'MARPOL', ism_chapter: '08', vessel_name: 'GOURY', project_name: 'P144',
      document_number: '02', restrictions: '', annual_review: true, theme: 'URG',
      document_type: 'PRO', bridge_watch: true, version_label: 'C', source_storage_bucket: 'procedure-documents',
      source_storage_path: 'sources/demo/urg-02-c.docx', source_file_name: 'URG 02-C Pollution accidentelle.docx',
      source_mime_type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', source_size_bytes: 460000,
    },
  ],
  published_procedures: [
    {
      id: 8201, procedure_id: 8101, procedure_sharepoint_item_id: null, procedure_code: 'GEN 01-A',
      title: 'GEN 01-A Manuel Qualité Santé Sécurité Environnement.pdf', status: 'published', revision_label: 'A',
      published_on: '2026-08-20', source_label: 'seapilot', file_url: null, notes: '', category_label: 'Manuel',
      diffusion_on: '2026-08-20', description: '', regulatory_requirement: 'Code ISM', ism_chapter: '01', vessel_name: '',
      project_name: 'BBTM', document_number: 'GEN 01-A', restrictions: '', annual_review: true,
      theme: 'GEN', document_type: 'MAN', bridge_watch: false, version_label: 'A', storage_bucket: 'procedure-documents',
      storage_path: 'published/8101/gen-01-a.pdf', file_name: 'GEN 01-A Manuel QHSE.pdf', mime_type: 'application/pdf', size_bytes: 612000, published_by: 'preview-user',
    },
    {
      id: 8202, procedure_id: 8102, procedure_sharepoint_item_id: null, procedure_code: 'POL 01-B',
      title: 'POL 01-B Politique Santé Sécurité Environnement.pdf', status: 'published', revision_label: 'B',
      published_on: '2026-08-22', source_label: 'seapilot', file_url: null, notes: '', category_label: 'Politique',
      diffusion_on: '2026-08-22', description: '', regulatory_requirement: 'Code ISM', ism_chapter: '02', vessel_name: '',
      project_name: 'BBTM', document_number: 'POL 01-B', restrictions: '', annual_review: true,
      theme: 'POL', document_type: 'GEN', bridge_watch: false, version_label: 'B', storage_bucket: 'procedure-documents',
      storage_path: 'published/8102/pol-01-b.pdf', file_name: 'POL 01-B Politique SSE.pdf', mime_type: 'application/pdf', size_bytes: 244000, published_by: 'preview-user',
    },
    {
      id: 8204, procedure_id: 8104, procedure_sharepoint_item_id: null, procedure_code: 'RAC 03-A',
      title: 'RAC 03-A Fiche de Poste - Directeur QHSE - RSE - DPA.pdf', status: 'published', revision_label: 'A',
      published_on: '2026-08-25', source_label: 'seapilot', file_url: null, notes: '', category_label: 'Responsabilités',
      diffusion_on: '2026-08-25', description: '', regulatory_requirement: '', ism_chapter: '03', vessel_name: '',
      project_name: 'BBTM', document_number: 'RAC 03-A', restrictions: '', annual_review: false,
      theme: 'RAC', document_type: 'FOR', bridge_watch: false, version_label: 'A', storage_bucket: 'procedure-documents',
      storage_path: 'published/8104/rac-03-a.pdf', file_name: 'RAC 03-A Directeur QHSE.pdf', mime_type: 'application/pdf', size_bytes: 108000, published_by: 'preview-user',
    },
    {
      id: 8205, procedure_id: 8105, procedure_sharepoint_item_id: null, procedure_code: 'URG 02-C',
      title: 'URG 02-C Réponse à une pollution accidentelle.pdf', status: 'published', revision_label: 'C',
      published_on: '2026-08-28', source_label: 'seapilot', file_url: null, notes: '', category_label: "Procédure d'urgence",
      diffusion_on: '2026-08-28', description: '', regulatory_requirement: 'MARPOL', ism_chapter: '08', vessel_name: 'GOURY',
      project_name: 'P144', document_number: 'URG 02-C', restrictions: '', annual_review: true,
      theme: 'URG', document_type: 'PRO', bridge_watch: true, version_label: 'C', storage_bucket: 'procedure-documents',
      storage_path: 'published/8105/urg-02-c.pdf', file_name: 'URG 02-C Pollution accidentelle.pdf', mime_type: 'application/pdf', size_bytes: 382000, published_by: 'preview-user',
    },
  ],
  profiles: [{ id: 'preview-user', display_name: 'Administrateur Démonstration', email: 'admin@example.invalid', user_roles: [{ role_key: 'admin' }] }],
    role_module_permissions: [],
    lsa_items: [],
  sharepoint_sources: [{
    key: 'library-procedures-demo', title: 'Procédures — démonstration', source_type: 'library',
    module_key: 'procedures', target_table: 'procedures', import_priority: 10, confirmed: true,
  }],
  people: [
    {
      id: 9301,
      user_id: 'preview-user',
      first_name: 'Arthur',
      last_name: 'DEMO',
      email: 'arthur.demo@example.invalid',
      function_label: 'Capitaine',
      enim_function_code: 'AA01A',
      enim_category: 15,
      grade_label: 'Capitaine',
      role_label: 'Navigant',
      register_label: 'ENIM',
      sex: 'M',
      sailor_number: 'DEMO-001',
      employee_number: '00051',
      m365_account: null,
      phone: '+33 0 00 00 00 00',
      postal_address: 'Adresse de demonstration',
      birth_date: '1988-04-12',
      birth_place: 'Brest',
      identity_document_number: 'DEMO-ID-001',
      identity_document_type: "Carte d'identite",
      contract_type: 'CDI',
      hired_on: '2021-02-15',
      departed_on: null,
      departure_reason: null,
      emergency_contact_name: 'Contact Demo',
      emergency_contact_relationship: 'Proche',
      emergency_contact_phone: '+33 0 00 00 00 01',
      emergency_contact_address: 'Adresse de demonstration',
      waist_size: null,
      chest_size: null,
      full_height_size: null,
      inseam_size: null,
      hip_size: null,
      weight_kg: null,
      shoe_size: null,
      coverall_size: null,
      pants_size: null,
      jacket_size: null,
      deck_certificate_label: 'Capitaine 500',
      engine_certificate_label: null,
      crane_training_on: null,
      crane_induction_on: null,
      active: true,
    },
    { id: 9302, user_id: null, first_name: 'Camille', last_name: 'DURAND', function_label: 'Direction', enim_function_code: null, enim_category: null, grade_label: '', role_label: 'Sédentaire', hired_on: '2020-01-01', departed_on: null, active: true },
    { id: 9303, user_id: null, first_name: 'Luc', last_name: 'MARTIN', function_label: 'Chef mécanicien', enim_function_code: 'CB01A', enim_category: 15, grade_label: 'Chef mécanicien', role_label: 'Navigant', hired_on: '2022-05-01', departed_on: null, active: true },
    { id: 9304, user_id: null, first_name: 'Hugo', last_name: 'BERNARD', function_label: 'Matelot', grade_label: 'Matelot', role_label: 'Navigant', hired_on: '2024-03-01', departed_on: null, active: true },
    { id: 9398, user_id: null, first_name: 'Nicolas', last_name: 'BOUVILLE', function_label: 'Matelot polyvalent', enim_function_code: 'PA01A', enim_category: 5, grade_label: 'Matelot', role_label: 'Navigant', hired_on: '2019-03-01', departed_on: '2026-06-25', active: false },
    { id: 9399, user_id: null, first_name: 'Ancien', last_name: 'MARIN', function_label: 'Matelot', grade_label: 'Matelot', role_label: 'Navigant', hired_on: '2018-01-01', departed_on: '2025-12-31', active: false },
  ],
  vessel_visits: [],
  planning_assignments: [
    { id: 9351, vessel_id: 9201, captain_person_id: 9301, crew_person_id: 9301, starts_on: '2026-01-01', ends_on: '2030-12-31', watch_group: 'Bordée 1', confirmation_status: 'confirmed', vessels: { name: 'M/V Démonstration' } },
    { id: 9352, vessel_id: 9201, captain_person_id: 9301, crew_person_id: 9303, starts_on: '2026-01-01', ends_on: '2030-12-31', watch_group: 'Bordée 1', confirmation_status: 'confirmed', vessels: { name: 'M/V Démonstration' } },
    { id: 9353, vessel_id: 9201, captain_person_id: 9301, crew_person_id: 9304, starts_on: '2026-01-01', ends_on: '2030-12-31', watch_group: 'Bordée 1', confirmation_status: 'confirmed', vessels: { name: 'M/V Démonstration' } },
    { id: 9354, vessel_id: 9201, captain_person_id: 9302, crew_person_id: 9302, starts_on: '2026-01-01', ends_on: '2030-12-31', watch_group: 'Bordée 2', confirmation_status: 'confirmed', vessels: { name: 'M/V Démonstration' } },
    { id: 9355, vessel_id: 9202, captain_person_id: 9302, crew_person_id: 9302, starts_on: '2026-01-01', ends_on: '2030-12-31', watch_group: 'Bordée 1', confirmation_status: 'confirmed', vessels: { name: 'Support Démonstration' } },
  ],
  hr_documents: [
    {
      id: 9401,
      person_id: 9301,
      person_name: 'Arthur DEMO',
      person_sharepoint_item_id: null,
      category_key: 'deck',
      title: 'Arthur DEMO - Capitaine 500 - 2030.pdf',
      status: 'valid',
      issued_on: '2025-03-20',
      expires_on: '2030-03-20',
      requires_captain_validation: false,
      source_label: 'preview',
      notes: null,
      file_url: null,
      storage_bucket: 'hr-documents',
      storage_path: 'preview/arthur-demo-capitaine-500.pdf',
      file_size_bytes: 245760,
      mime_type: 'application/pdf',
    },
    {
      id: 9402,
      person_id: 9301,
      person_name: 'Arthur DEMO',
      person_sharepoint_item_id: null,
      category_key: 'safety_training',
      title: 'Arthur DEMO - CFBS - 2029.pdf',
      status: 'valid',
      issued_on: '2024-01-17',
      expires_on: '2029-01-17',
      requires_captain_validation: false,
      source_label: 'preview',
      notes: null,
      file_url: null,
      storage_bucket: 'hr-documents',
      storage_path: 'preview/arthur-demo-cfbs.pdf',
      file_size_bytes: 184320,
      mime_type: 'application/pdf',
    },
    {
      id: 9403,
      person_id: 9301,
      person_name: 'Arthur DEMO',
      person_sharepoint_item_id: null,
      category_key: 'safety_training',
      title: 'Arthur DEMO - CGO - 2030.pdf',
      status: 'valid',
      issued_on: '2025-04-17',
      expires_on: '2030-04-17',
      requires_captain_validation: false,
      source_label: 'preview',
      notes: null,
      file_url: null,
      storage_bucket: 'hr-documents',
      storage_path: 'preview/arthur-demo-cgo.pdf',
      file_size_bytes: 163840,
      mime_type: 'application/pdf',
    },
    {
      id: 9404,
      person_id: 9301,
      person_name: 'Arthur DEMO',
      person_sharepoint_item_id: null,
      category_key: 'medical_visit',
      title: 'Arthur DEMO - Visite Medicale - 2027.pdf',
      status: 'valid',
      issued_on: '2025-11-08',
      expires_on: '2027-11-08',
      requires_captain_validation: false,
      medical_restriction: null,
      medical_bridge_watch: true,
      medical_unfit: false,
      source_label: 'preview',
      notes: null,
      file_url: null,
      storage_bucket: 'hr-documents',
      storage_path: 'preview/arthur-demo-visite-medicale.pdf',
      file_size_bytes: 204800,
      mime_type: 'application/pdf',
    },
    {
      id: 9405,
      person_id: 9302,
      person_name: 'Camille DURAND',
      person_sharepoint_item_id: null,
      category_key: 'safety_training',
      title: 'LEMS - HSE Induction',
      status: 'renew_due',
      issued_on: '2025-09-08',
      expires_on: '2026-09-08',
      requires_captain_validation: false,
      medical_unfit: false,
      source_label: 'preview',
      notes: null,
      file_url: null,
      storage_bucket: 'hr-documents',
      storage_path: 'preview/camille-durand-lems-hse-induction.pdf',
      file_size_bytes: 174080,
      mime_type: 'application/pdf',
    },
    {
      id: 9406,
      person_id: 9399,
      person_name: 'Ancien MARIN',
      person_sharepoint_item_id: null,
      category_key: 'safety_training',
      title: 'LEMS - HSE Induction',
      status: 'renew_due',
      issued_on: '2025-09-08',
      expires_on: '2026-09-08',
      requires_captain_validation: false,
      medical_unfit: false,
      source_label: 'preview',
      notes: null,
      file_url: null,
      storage_bucket: 'hr-documents',
      storage_path: 'preview/ancien-marin-lems-hse-induction.pdf',
      file_size_bytes: 174080,
      mime_type: 'application/pdf',
    },
    {
      id: 9407,
      person_id: null,
      person_name: 'Nicolas BOUVILLE',
      person_sharepoint_item_id: null,
      category_key: 'medical_visit',
      title: 'Visite Médicale',
      status: 'renew_due',
      issued_on: '2025-08-31',
      expires_on: '2026-08-31',
      requires_captain_validation: false,
      medical_unfit: false,
      source_label: 'preview',
      notes: null,
      file_url: null,
      storage_bucket: 'hr-documents',
      storage_path: 'preview/nicolas-bouville-visite-medicale.pdf',
      file_size_bytes: 174080,
      mime_type: 'application/pdf',
    },
  ],
  hr_visibility_rules: [],
  projects: [
    {
      id: 144,
      title: 'EMDT - GOURY',
      project_code: 'P144',
      contract_type: 'BIMCO',
      client_id: 9101,
      client_name: 'EMDT',
      primary_vessel_id: 1,
      primary_vessel_name: 'GOURY',
      delivery_port: 'Cherbourg',
      redelivery_port: 'Cherbourg',
      operation_area: 'Manche — démonstration',
      description: 'Jeu de démonstration P144 pour la fiche projet. Les conditions ci-dessous ne sont pas celles du contrat réel.',
      updated_at: '2026-07-15T09:00:00Z',
      starts_on: '2026-01-01',
      ends_on: '2026-08-31',
      status: 'Contrat signé',
      archived_at: null,
    },
    {
      id: 280,
      title: 'BR71',
      project_code: 'P280',
      contract_type: 'Offre Commerciale',
      client_name: 'CONSTRUCTIONS MECANIQUES DE NORMANDIE',
      updated_at: '2026-07-15T09:30:00Z',
      primary_vessel_name: 'HIRONDELLE DE LA MANCHE',
      status: 'Non validé',
      is_rov_support: false,
      is_diving_support: false,
      archived_at: null,
    },
    {
      id: 9001,
      title: 'Campagne Atlantique — démonstration',
      project_code: 'P901',
      client_id: 9101,
      client_sharepoint_item_id: 'preview-client-1',
      client_name: 'Affréteur Démonstration',
      primary_vessel_id: 9201,
      primary_vessel_sharepoint_item_id: 'preview-vessel-1',
      primary_vessel_name: 'M/V Démonstration',
      secondary_vessel_id: null,
      secondary_vessel_sharepoint_item_id: null,
      secondary_vessel_name: null,
      starts_on: '2026-08-03',
      ends_on: '2026-08-21',
      delivery_at: '2026-08-03T08:00:00+02:00',
      redelivery_at: '2026-08-21T18:00:00+02:00',
      charter_starts_at: '2026-08-03T08:00:00+02:00',
      charter_ends_at: '2026-08-21T18:00:00+02:00',
      delivery_port: 'Brest',
      redelivery_port: 'Brest',
      contract_type: 'SUPPLYTIME 2017',
      operation_area: 'Atlantique Nord',
      is_rov_support: true,
      is_diving_support: false,
      status: 'Contrat signé',
      description: 'Données entièrement synthétiques pour la recette de préversion.',
      source_label: 'sharepoint',
      sharepoint_list_title: 'BBTM - Projets',
      sharepoint_item_id: 'preview-project-1',
      source_modified_at: '2026-07-15T10:00:00Z',
      archived_at: null,
      updated_at: '2026-07-15T10:00:00Z',
    },
    {
      id: 9002,
      title: 'Inspection côtière — démonstration',
      project_code: 'P902',
      client_id: 9102,
      client_sharepoint_item_id: null,
      client_name: 'Client BBTM Démonstration',
      primary_vessel_id: 9202,
      primary_vessel_sharepoint_item_id: null,
      primary_vessel_name: 'Support Démonstration',
      secondary_vessel_id: null,
      secondary_vessel_sharepoint_item_id: null,
      secondary_vessel_name: null,
      starts_on: '2026-09-07',
      ends_on: '2026-09-12',
      delivery_at: null,
      redelivery_at: null,
      charter_starts_at: null,
      charter_ends_at: null,
      delivery_port: 'Cherbourg',
      redelivery_port: 'Cherbourg',
      contract_type: 'Prestation',
      operation_area: 'Manche',
      is_rov_support: false,
      is_diving_support: true,
      status: 'Offre transmise',
      description: 'Projet synthétique créé dans BBTM pour tester les filtres.',
      source_label: 'seapilot',
      sharepoint_list_title: null,
      sharepoint_item_id: null,
      source_modified_at: null,
      archived_at: null,
      updated_at: '2026-07-15T11:00:00Z',
    },
  ],
  planning_projects: [
    {
      id: 9601,
      catalog_project_id: 9001,
      title: 'P901 - Campagne Atlantique — démonstration',
      starts_on: '2026-08-03',
      ends_on: '2026-08-08',
      description: 'Première rotation synthétique.',
      client_name: 'Affréteur Démonstration',
      primary_vessel_id: 9201,
      primary_vessel_name: 'M/V Démonstration',
      secondary_vessel_id: null,
      secondary_vessel_name: null,
      event_type: 'operation',
      responsible_name: null,
      status: 'Validé',
      charter_hire: 18000,
      hire_currency: 'EUR',
      hire_unit: 'jour',
      charter_hire_override: false,
      source_label: 'seapilot-projects',
      created_at: '2026-07-15T12:00:00Z',
    },
    {
      id: 9602,
      catalog_project_id: 9001,
      title: 'P901 - Campagne Atlantique — démonstration',
      starts_on: '2026-08-14',
      ends_on: '2026-08-21',
      description: 'Seconde rotation synthétique du même projet.',
      client_name: 'Affréteur Démonstration',
      primary_vessel_id: 9201,
      primary_vessel_name: 'M/V Démonstration',
      secondary_vessel_id: null,
      secondary_vessel_name: null,
      event_type: 'operation',
      responsible_name: null,
      status: 'A planifier',
      charter_hire: 19500,
      hire_currency: 'EUR',
      hire_unit: 'jour',
      charter_hire_override: true,
      source_label: 'seapilot-projects',
      created_at: '2026-07-15T12:05:00Z',
    },
    {
      id: 9603,
      catalog_project_id: 9002,
      title: 'P902 - Inspection côtière — démonstration',
      starts_on: '2026-09-07',
      ends_on: '2026-09-12',
      description: 'Occurrence synthétique.',
      client_name: 'Client BBTM Démonstration',
      primary_vessel_id: 9202,
      primary_vessel_name: 'Support Démonstration',
      secondary_vessel_id: null,
      secondary_vessel_name: null,
      event_type: 'operation',
      responsible_name: null,
      status: 'A planifier',
      charter_hire: null,
      hire_currency: null,
      hire_unit: null,
      charter_hire_override: false,
      source_label: 'seapilot-projects',
      created_at: '2026-07-15T12:10:00Z',
    },
  ],
  project_contracts: [
    {
      id: 93144,
      project_id: 144,
      owner_identity: 'BBTM — démonstration',
      vessel_assignment_limit: 'Assistance maritime et travaux en mer — démonstration',
      charter_hire: 4800,
      hire_currency: 'EUR',
      hire_unit: 'jour',
      supplytime_schema_version: 'supplytime-2017-v1',
      supplytime_data: {
        p144_box01_place_date: 'Cherbourg — données de démonstration',
        p144_box02_owners: 'BBTM — démonstration',
        p144_box03_charterers: 'EMDT — démonstration',
        p144_box04_vessel_imo: 'GOURY',
        p144_box09_hire_period: 'Du 1er janvier au 31 août 2026 — démonstration',
        p144_box20_charter_hire: 'En opération : 4 800 EUR / jour\nStand-by : 3 600 EUR / jour\nConditions illustratives uniquement.',
        p144_box22_invoicing: 'Facturation mensuelle sur relevés validés — démonstration.',
        p144_box23_payments: 'Règlement à 30 jours — démonstration.',
        p144_box33_dispute_resolution: 'Droit et juridiction à préciser — démonstration.',
        p144_box34_additional_clauses: 'Les interventions sont coordonnées avec le représentant du client.\nLes conditions météorologiques et les contraintes du chantier sont examinées avant chaque opération.\nTexte de démonstration, sans valeur contractuelle.',
        p144_signature_owners: 'Représentant BBTM — démonstration',
        p144_signature_charterers: 'Représentant EMDT — démonstration',
        p144_annexes: 'Annexe A : caractéristiques du navire\nAnnexe B : périmètre de la mission\nDocuments de démonstration.',
      },
      archived_at: null,
    },
    {
      id: 93280,
      project_id: 280,
      owner_identity: 'BBTM\n15, impasse du pou\n50340 Le Rozel',
      charter_hire: 2600,
      hire_currency: 'EUR',
      hire_unit: 'jour',
      supplytime_data: {},
      archived_at: null,
    },
    {
      id: 9301,
      project_id: 9001,
      owner_identity: 'Armateur Démonstration',
      vessel_assignment_limit: 'Navire de remplacement soumis à accord',
      extension_count: 1,
      extension_duration: 5,
      extension_unit: 'jours',
      auto_extension_period: null,
      max_extension_days: 5,
      mobilisation_fee: 15000,
      demobilisation_fee: 12500,
      fee_currency: 'EUR',
      charter_hire: 18000,
      extension_hire: 18000,
      hire_currency: 'EUR',
      hire_unit: 'jour',
      max_audit_period: '30 jours',
      supplytime_schema_version: 'supplytime-2017-v1',
      supplytime_data: {
        box05_cancelling_date: '3 août 2026 à 12:00',
        box22_invoice_remittance: 'Facturation mensuelle — démonstration',
        box33_dispute_resolution: 'Droit français — démonstration',
      },
      towed_asset_id: null,
      source_label: 'sharepoint',
      sharepoint_list_title: 'BBTM - Projets',
      sharepoint_item_id: 'preview-project-1',
      source_modified_at: '2026-07-15T10:00:00Z',
      archived_at: null,
    },
  ],
  project_towed_assets: [
    {
      id: 9351,
      name: 'DENVER',
      asset_type: 'AUTOMOTEUR FLUVIAL',
      length_overall_m: 82,
      breadth_overall_m: 8.2,
      max_draft_m: 1,
      light_displacement_t: 700,
      has_bow: null,
      has_spud: null,
      flag: 'FR',
      classification_society: null,
      registration_number: null,
      owner_name: null,
      hull_machinery_insurer: null,
      liability_insurer: null,
      photo_url: '/vessels/goury.jpg',
      photo_storage_path: null,
      active: true,
    },
  ],
  project_documents: [
    {
      id: 9401,
      project_id: 9001,
      project_sharepoint_item_id: 'preview-project-1',
      project_code: 'P901',
      project_title: 'Campagne Atlantique — démonstration',
      category_key: 'project_document',
      title: 'Plan de mobilisation — démonstration.pdf',
      source_label: 'sharepoint',
      source_sharepoint_id: 'preview-project-document-1',
      file_url: 'https://bbtm668.sharepoint.com/sites/QHSE/Documents%20Projets/Preview-Projet.pdf',
      notes: 'Document fictif servi depuis les fichiers de démonstration de SeaPilot.',
      sharepoint_list_id: 'preview-project-library',
      sharepoint_list_title: 'Documents Projets',
      sharepoint_item_id: 'preview-project-document-1',
      sharepoint_drive_id: 'preview-project-drive',
      sharepoint_drive_item_id: 'preview-project-drive-item-1',
      file_name: 'Preview-Projet.pdf',
      storage_bucket: 'local-demo',
      storage_path: 'project-documents/plan.pdf',
      folder_path: '/Documents Projets/Démonstration',
      mime_type: 'application/pdf',
      file_extension: 'pdf',
      file_size_bytes: 245760,
      source_modified_at: '2026-07-15T09:00:00Z',
      is_folder: false,
    },
  ],
  contract_documents: [
    {
      id: 9501,
      project_id: 9001,
      project_sharepoint_item_id: 'preview-project-1',
      project_code: 'P901',
      project_title: 'Campagne Atlantique — démonstration',
      category_key: 'contract_document',
      title: 'SUPPLYTIME signé — démonstration.pdf',
      source_label: 'sharepoint',
      source_sharepoint_id: 'preview-contract-document-1',
      file_url: 'https://bbtm668.sharepoint.com/sites/QHSE/Documents%20Contractuels/Preview-Contrat.pdf',
      notes: 'Référence synthétique de préversion.',
      sharepoint_list_id: 'preview-contract-library',
      sharepoint_list_title: 'Documents Contractuels',
      sharepoint_item_id: 'preview-contract-document-1',
      sharepoint_drive_id: 'preview-contract-drive',
      sharepoint_drive_item_id: 'preview-contract-drive-item-1',
      file_name: 'Preview-Contrat.pdf',
      storage_bucket: 'local-demo',
      storage_path: 'project-documents/contract.pdf',
      folder_path: '/Documents Contractuels/Démonstration',
      mime_type: 'application/pdf',
      file_extension: 'pdf',
      file_size_bytes: 368640,
      source_modified_at: '2026-07-15T09:30:00Z',
      is_folder: false,
    },
  ],
  clients: [
    {
      id: 9101,
      name: 'Affréteur Démonstration',
      represented_by: 'Camille MARTIN',
      code: 'DEMO-SP',
      email: '',
      phone: '',
      address: '',
      postal_code: '29200',
      city: 'Brest',
      country: 'France',
      website: 'https://example.com/',
      logo_url: 'https://example.com/favicon.ico',
      logo_storage_path: null,
      active: true,
      source_label: 'sharepoint',
      sharepoint_list_title: 'BBTM - Clients',
      sharepoint_item_id: 'preview-client-1',
      source_modified_at: '2026-07-15T08:00:00Z',
      archived_at: null,
      updated_at: '2026-07-15T08:00:00Z',
    },
    {
      id: 9102,
      name: 'Client BBTM Démonstration',
      represented_by: 'Alex MOREAU',
      code: 'DEMO-SPT',
      email: '',
      phone: '',
      address: '',
      postal_code: '50100',
      city: 'Cherbourg',
      country: 'France',
      website: '',
      logo_url: null,
      logo_storage_path: null,
      active: true,
      source_label: 'seapilot',
      sharepoint_list_title: null,
      sharepoint_item_id: null,
      source_modified_at: null,
      archived_at: null,
      updated_at: '2026-07-15T11:00:00Z',
    },
  ],
  vessels: [...ACTION_PLAN_PREVIEW_VESSELS.map((vessel) => ({
    ...vessel, draft_m: vessel.id === 9210 ? 1.4 : null, capacity_sections: previewWaterSections(vessel.name),
  })),
    {
      id: 1, company_id: 1, name: 'GOURY', acronym: 'GRY', asset_kind: 'vessel', active: true,
      capacity_sections: previewWaterSections('GOURY'),
      type_label: 'Navire de charge', unit_type_label: 'Navire', fleet_exit_on: null,
      registration_number: '934968', imo_number: '9213870', registration_port: 'MARSEILLE',
      call_sign: 'FLBU', mmsi: '361001000', gross_tonnage: '293', max_people: 12,
      crew_members: null, medical_dotation: 'Dotation médicale B - Médicaments (catégorie 2 - 200 miles)',
      length_overall: '30.62 m', flag_state: 'France',
      sharepoint_list_id: '543b9f00-aed2-489a-808a-7b64cc835a83', sharepoint_item_id: '1',
      source_modified_at: '2026-05-31T10:45:21Z', source_guid: '9c29663e-fe10-4560-b2cf-4bd228e38da5',
      source_etag: '33', source_active_label: 'GOURY', source_fleet_exit_at: null,
      photo_url: '/vessels/goury.jpg', photo_storage_bucket: null, photo_storage_path: null,
      brochure_subtitle: 'Offshore Guard Vessel',
      brochure_summary: 'Navire polyvalent conçu pour la surveillance, l’assistance offshore et le transfert de personnel.',
      brochure_operations: ['Standby & Guard Vessel', 'Transfert de personnel', 'Support plongée', 'Assistance offshore'],
      built_year: 2001, classification_label: 'DNV', navigation_category: 'Catégorie 2 — jusqu’à 200 milles des côtes',
      beam_overall_m: 8.5, draft_m: 2.1, lightship_tonnes: 400, deadweight_tonnes: 100, safe_manning: 4,
      main_engine: 'CATERPILLAR C3512 B', main_engine_power_kw: 750, bow_thruster_power_kw: 75,
      gensets: '2 × 230 KVA + 1 × 180 KVA', max_speed_knots: 12, bollard_pull_tonnes: 12,
      fuel_capacity_m3: 110, range_description: '4 semaines · 11 000 milles nautiques à 8 nœuds · Hs 5 m',
      deck_equipment: 'Treuil de remorquage, cabestan, grue de pont et zone de travail arrière.',
      electronics_communications: 'Équipements de navigation et de radiocommunication adaptés à la zone SMDSM.',
      accommodation: 'Capacité maximale de 12 personnes à bord.',
    },
    {
      id: 2, company_id: 1, name: 'Armement - Cherbourg', acronym: null, asset_kind: 'office', active: true,
      type_label: null, unit_type_label: 'Armement', fleet_exit_on: null, sharepoint_item_id: '15',
    },
    {
      id: 3, company_id: 1, name: 'YARD - Le Havre', acronym: null, asset_kind: 'quay', active: true,
      type_label: null, unit_type_label: 'Yard', fleet_exit_on: null, sharepoint_item_id: '8',
    },
    { id: 9201, name: 'M/V Démonstration', acronym: 'MVD', active: true, fleet_exit_on: null, sharepoint_item_id: 'preview-vessel-1' },
    { id: 9202, name: 'Support Démonstration', acronym: 'SD', active: true, fleet_exit_on: null, sharepoint_item_id: 'preview-vessel-2' },
  ],
  purchase_requests: [
    {
      id: 9951, request_number: '95', title: 'Moteur de commande régulation GE1', requested_on: '2026-07-29',
      requester_name: 'Julien LECOCQ', supplier_name: 'CATERPILLAR', vessel_id: 9201, vessel_name: 'M/V Démonstration',
      reference: '4W-7773', quantity: 1, unit_label: 'Unité', amount_ht: 0, currency: 'EUR', status: 'Approbation en attente',
      description: 'Remplacement du moteur de commande régulation GE1 défectueux. Indispensable pour garantir le bon fonctionnement de la régulation.',
      urgent: false, ordered_on: null, expected_delivery_on: null, received_on: null, delivery_location: 'Brest',
      delivery_details: 'Déposer à l’atelier machine.', category_label: 'Approvisionnement', approval_status: 'En attente',
      source_label: 'preview', created_at: '2026-07-29T17:39:00Z', updated_at: '2026-07-29T17:40:00Z',
    },
    {
      id: 9952, request_number: '86', title: 'Ampoule feu de navigation', requested_on: '2026-07-28',
      requester_name: 'Arthur DEMO', supplier_name: 'SERVAUX', vessel_id: 9201, vessel_name: 'M/V Démonstration',
      reference: 'NAV-24V', quantity: 4, unit_label: 'Unité', amount_ht: 152, currency: 'EUR', status: 'À traiter',
      description: 'Remplacement préventif avant appareillage.', urgent: true, urgency_reason: 'Sécurité navigation',
      ordered_on: null, expected_delivery_on: null, received_on: null, delivery_location: 'A bord', delivery_details: 'Passerelle',
      category_label: 'Approvisionnement', approval_status: 'En attente', source_label: 'preview', created_at: '2026-07-28T08:15:00Z', updated_at: '2026-07-28T08:15:00Z',
    },
    {
      id: 9953, request_number: '29', title: 'Visite grue et bossoir', requested_on: '2026-07-20', requester_name: 'Luc MARTIN',
      supplier_name: 'Marine Services', vessel_id: 9201, vessel_name: 'M/V Démonstration', quantity: 1, unit_label: 'Prestation',
      amount_ht: 2450, currency: 'EUR', status: 'Commande en cours', description: 'Visite annuelle réglementaire.', urgent: false,
      owner_name: 'Camille DURAND', ordered_on: '2026-07-24', expected_delivery_on: null, received_on: null, delivery_location: 'Cherbourg',
      category_label: 'Prestataire de Service', approval_status: 'Approuvée', source_label: 'preview', created_at: '2026-07-20T09:00:00Z', updated_at: '2026-07-24T10:30:00Z',
    },
    {
      id: 9954, request_number: '74', title: 'Douilles inox M12', requested_on: '2026-07-18', requester_name: 'Arthur DEMO',
      supplier_name: 'Marine Supplies', vessel_id: 9202, vessel_name: 'Support Démonstration', quantity: 24, unit_label: 'Unité',
      amount_ht: 438, currency: 'EUR', status: 'Réception', description: 'Lot de douilles inox pour maintenance pont.', urgent: false,
      owner_name: 'Camille DURAND', ordered_on: '2026-07-22', expected_delivery_on: '2026-08-10', received_on: null,
      delivery_location: 'A bord', category_label: 'Approvisionnement', approval_status: 'Approuvée', source_label: 'preview', created_at: '2026-07-18T11:00:00Z', updated_at: '2026-07-22T14:00:00Z',
    },
    {
      id: 9955, request_number: '53', title: 'Joint torique NBR 20x2', requested_on: '2026-07-12', requester_name: 'Luc MARTIN',
      supplier_name: 'Atlantic Joints', vessel_id: 9201, vessel_name: 'M/V Démonstration', quantity: 10, unit_label: 'Unité',
      amount_ht: 64, currency: 'EUR', status: 'Traitée', description: 'Stock machine.', urgent: true,
      urgency_reason: 'Ancienne urgence déjà soldée', owner_name: 'Camille DURAND',
      ordered_on: '2026-07-14', expected_delivery_on: '2026-07-20', received_on: '2026-07-20', delivery_location: 'A bord',
      category_label: 'Approvisionnement', approval_status: 'Approuvée', source_label: 'preview', created_at: '2026-07-12T10:00:00Z', updated_at: '2026-07-20T16:00:00Z',
    },
  ],
  project_contract_hire_periods: [
    {
      id: 9351,
      project_id: 9001,
      contract_id: 9301,
      starts_on: '2026-08-01',
      ends_on: '2026-08-12',
      charter_hire: 18000,
      hire_currency: 'EUR',
      hire_unit: 'jour',
    },
    {
      id: 9352,
      project_id: 9001,
      contract_id: 9301,
      starts_on: '2026-08-13',
      ends_on: null,
      charter_hire: 19500,
      hire_currency: 'EUR',
      hire_unit: 'jour',
    },
  ],
  purchase_request_attachments: [
    { id: 9961, purchase_request_id: 9951, title: 'photo-moteur-ge1.jpg', content_type: 'image/jpeg', file_size_bytes: 248000, source_kind: 'sharepoint', file_url: 'https://example.invalid/photo-moteur-ge1.jpg', storage_bucket: null, storage_path: null, created_at: '2026-07-29T17:39:00Z' },
  ],
  purchase_request_events: [
    { id: 9971, purchase_request_id: 9951, event_type: 'created', status_label: 'Demande créée', actor_name: 'Julien LECOCQ', comment: null, effective_on: '2026-07-29', created_at: '2026-07-29T17:39:00Z' },
    { id: 9972, purchase_request_id: 9951, event_type: 'information_requested', status_label: 'Envoyée pour approbation', actor_name: 'Julien LECOCQ', comment: null, effective_on: '2026-07-29', created_at: '2026-07-29T17:40:00Z' },
  ],
  dpr_reports: [
    ...[
      { id: 9911, dpr_number: 1063, report_date: '2026-09-10', project_id: null, unlisted_project_name: 'Navire à quai' },
      { id: 9912, dpr_number: 1064, report_date: '2026-09-11', project_id: null, unlisted_project_name: 'Navire en transit' },
      { id: 9913, dpr_number: 1065, report_date: '2026-09-12', project_id: 9001, unlisted_project_name: null },
    ].map((report) => ({ ...report, vessel_id: 1, status: 'validated', issuer_name_snapshot: 'Arthur DEMO', description: 'Activité de démonstration pour le portefeuille projet.', qhse_note: 'RAS', created_by: 'preview-user', updated_at: `${report.report_date}T18:00:00Z`, deleted_at: null })),
    {
      id: 9908, dpr_number: 1062, status: 'validated', report_date: '2026-08-01',
      project_id: 9002, unlisted_project_name: null, vessel_id: 9202,
      issuer_name_snapshot: 'Arthur DEMO', description: 'Inspection sous-marine et relevÃ©s cÃ´tiers.',
      qhse_note: 'RAS', created_by: 'preview-user', updated_at: '2026-08-01T18:00:00Z', deleted_at: null,
    },
    {
      id: 9907, dpr_number: 1061, status: 'submitted', report_date: '2026-08-01',
      project_id: 9001, unlisted_project_name: null, vessel_id: 9201,
      issuer_name_snapshot: 'Arthur DEMO', description: 'Mobilisation et essais des Ã©quipements.',
      qhse_note: 'Point de vigilance lors du levage.', created_by: 'preview-user', updated_at: '2026-08-01T17:30:00Z', deleted_at: null,
    },
    {
      id: 9906, dpr_number: 1060, status: 'draft', report_date: '2026-07-31',
      project_id: 9001, unlisted_project_name: null, vessel_id: 9201,
      issuer_name_snapshot: 'Arthur DEMO', description: 'PrÃ©paration du pont et contrÃ´les avant appareillage.',
      qhse_note: 'RAS', created_by: 'preview-user', updated_at: '2026-07-31T16:00:00Z', deleted_at: null,
    },
    {
      id: 9905, dpr_number: 1059, status: 'validated', report_date: '2026-07-30',
      project_id: 9002, unlisted_project_name: null, vessel_id: 9202,
      issuer_name_snapshot: 'Arthur DEMO', description: 'Transit vers la zone dâ€™inspection.',
      qhse_note: 'RAS', created_by: 'preview-user', updated_at: '2026-07-30T18:00:00Z', deleted_at: null,
    },
    {
      id: 9904, dpr_number: 1058, status: 'validated', report_date: '2026-07-29',
      project_id: 9001, unlisted_project_name: null, vessel_id: 9201,
      issuer_name_snapshot: 'Arthur DEMO', description: 'OpÃ©rations de positionnement et mesures.',
      qhse_note: 'RAS', created_by: 'preview-user', updated_at: '2026-07-29T18:00:00Z', deleted_at: null,
    },
    {
      id: 9903, dpr_number: 1057, status: 'submitted', report_date: '2026-07-28',
      project_id: 9001, unlisted_project_name: null, vessel_id: 9201,
      issuer_name_snapshot: 'Arthur DEMO', description: 'Maintenance prÃ©ventive et attente mÃ©tÃ©o.',
      qhse_note: 'Brief sÃ©curitÃ© rÃ©alisÃ©.', created_by: 'preview-user', updated_at: '2026-07-28T18:00:00Z', deleted_at: null,
    },
    {
      id: 9901, dpr_number: 1056, status: 'validated', report_date: '2026-07-21',
      project_id: 9001, unlisted_project_name: null, vessel_id: 9201,
      issuer_name_snapshot: 'Arthur DEMO', description: 'Transit et opérations de démonstration.',
      qhse_note: 'RAS', created_by: 'preview-user', updated_at: '2026-07-21T18:00:00Z', deleted_at: null,
    },
    {
      id: 9902, dpr_number: 1055, status: 'submitted', report_date: '2026-07-20',
      project_id: 9001, unlisted_project_name: null, vessel_id: 9201,
      issuer_name_snapshot: 'Arthur DEMO', description: 'Maintenance et attente météo.',
      qhse_note: 'Brief sécurité réalisé.', created_by: 'preview-user', updated_at: '2026-07-20T18:00:00Z', deleted_at: null,
    },
  ],
  project_generated_documents: [
    {
      id: 9451,
      project_id: 9001,
      planning_occurrence_id: 9601,
      document_type: 'operation_attachment',
      file_name: 'Ordre-de-mission-rotation-1.pdf',
      storage_bucket: 'local-demo',
      storage_path: 'project-documents/operation.pdf',
      mime_type: 'application/pdf',
      file_size_bytes: 184320,
      sharepoint_web_url: 'https://bbtm668.sharepoint.com/sites/QHSE/Documents%20Projets/Preview-Operation-1.pdf',
      created_at: '2026-07-16T09:00:00Z',
    },
    {
      id: 9452,
      project_id: 9001,
      planning_occurrence_id: 9602,
      document_type: 'operation_attachment',
      file_name: 'Instructions-portuaires.docx',
      storage_bucket: 'local-demo',
      storage_path: 'project-documents/instructions.docx',
      mime_type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      file_size_bytes: 96256,
      sharepoint_web_url: 'https://bbtm668.sharepoint.com/sites/QHSE/Documents%20Projets/Preview-Operation-2.docx',
      created_at: '2026-07-17T14:30:00Z',
    },
  ],
  dpr_daily_metrics: [
    { dpr_id: 9908, fuel_consumed_liters: 420, fuel_on_board_liters: 6400 },
    { dpr_id: 9907, fuel_consumed_liters: 780, fuel_on_board_liters: 7050 },
    { dpr_id: 9906, fuel_consumed_liters: 510, fuel_on_board_liters: 7730 },
    { dpr_id: 9905, fuel_consumed_liters: 390, fuel_on_board_liters: 6790 },
    { dpr_id: 9904, fuel_consumed_liters: 610, fuel_on_board_liters: 8240 },
    { dpr_id: 9903, fuel_consumed_liters: 540, fuel_on_board_liters: 8850 },
    { dpr_id: 9901, fuel_consumed_liters: 650, fuel_on_board_liters: 8200 },
    { dpr_id: 9902, fuel_consumed_liters: 800, fuel_on_board_liters: 7550 },
  ],
  dpr_files: [],
  emergency_exercise_types: [
    { key: 'fire-protection', label: "Protection contre l'incendie", display_order: 100, active: true },
    { key: 'sea-rescue', label: 'Sauvetage en mer', display_order: 110, active: true },
    { key: 'loss-of-propulsion', label: 'Perte de propulsion – manœuvrabilité', display_order: 140, active: true },
    { key: 'onboard-evacuation', label: 'Évacuation à bord', display_order: 160, active: true },
    { key: 'flooding-control', label: "Lutte contre l'envahissement", display_order: 170, active: true },
    { key: 'abandon-ship', label: 'Évacuation et abandon du navire', display_order: 180, active: true },
    { key: 'loss-of-power', label: "Perte d'énergie", display_order: 190, active: true },
    { key: 'injured-person', label: "Évacuation et prise en charge d'un blessé", display_order: 220, active: true },
    { key: 'anti-pollution', label: 'Exercice Antipollution', display_order: 230, active: true },
  ],
  port_call_reason_types: [
    { key: 'port-call-14h', label: '14h Port Call', display_order: 15, active: true },
    { key: 'port-call-24h', label: '24h Port Call', display_order: 16, active: true },
    { key: 'crew-change', label: 'Crew Change', display_order: 10, active: true },
    { key: 'weather-standby', label: 'Stand-by météo', display_order: 20, active: true },
    { key: 'breakdown', label: 'Avarie', display_order: 30, active: true },
    { key: 'standby', label: 'Stand-by', display_order: 40, active: true },
    { key: 'off-hire', label: 'Off-Hire', display_order: 50, active: true },
  ],
  dpr_crew_members: [], dpr_other_people: [],
  dpr_incidents: [
    { id: 9981, dpr_id: 9907, level: 'T1', title: 'Quasi-accident lors du levage', description: 'Zone balisÃ©e et briefing repris.' },
  ],
  dpr_hse_actions: [],
  dpr_emergency_exercises: [], dpr_port_calls: [], dpr_supplies: [], dpr_waste_records: [],
  planning_rotation_series: [],
  planning_rotation_occurrences: [],
  planning_templates: [],
  planning_absences: [],
  planning_leave_counter_people: [{ person_id: 111, request_balance_kind: 'leave_rtt' }, { person_id: 112, request_balance_kind: 'leave_rtt' }],
  planning_leave_counter_periods: [],
  planning_sedentary_leave_periods: [],
  planning_crew_balance_checkpoints: [],
  planning_conflict_cases: [],
  planning_conflict_case_history: [],
  planning_manning_matrices: [{
    id: 98001, vessel_id: 1, name: 'Situation 1', navigation_genre: 'CI-CABOTAGE INTERNATIONAL',
    activity_description: 'Navigation limitée à 200 milles des côtes / Zone radio SMDSM : A1-A2',
    effective_from: '2026-01-01', effective_to: null, status: 'active',
    notes: 'Prescriptions suivant le permis de navigation.', version: 1,
  }],
  planning_manning_requirements: [
    { id: 98101, matrix_id: 98001, function_label: 'Capitaine', minimum_count: 1, target_count: 1, required_certificates: ['Capitaine 500'], required_qualifications: [], required_authorizations: [], required_trainings: [], restrictions: [], display_order: 1 },
    { id: 98102, matrix_id: 98001, function_label: 'Matelot', minimum_count: 2, target_count: 3, required_certificates: ['CGO - Certificat Général d’Opérateur'], required_qualifications: [], required_authorizations: [], required_trainings: [], restrictions: [], display_order: 2 },
  ],
  planning_work_rest_policies: [{
    id: 9701,
    name: 'Politique de démonstration',
    scope: 'company',
    vessel_id: null,
    effective_from: '2026-01-01',
    effective_to: null,
    max_work_24h: 12,
    min_rest_24h: PREVIEW_DEMO_POLICY.minRest24Hours,
    max_work_7d: PREVIEW_DEMO_POLICY.maxWork7DaysHours,
    min_rest_7d: PREVIEW_DEMO_POLICY.minRest7DaysHours,
    max_amplitude_hours: PREVIEW_DEMO_POLICY.maxAmplitudeHours,
    max_interval_between_rests_hours: PREVIEW_DEMO_POLICY.maxIntervalBetweenRestsHours,
    min_consecutive_rest_hours: 6,
    max_rest_periods_24h: 2,
    night_starts_at: '20:00:00',
    night_ends_at: '06:00:00',
    max_night_work_24h: 8,
    include_handover: true,
    active: true,
    notes: 'Valeurs synthétiques réservées à la préversion BBTM.',
    updated_at: '2026-08-01T08:00:00Z',
  }],
  working_time_registers: [
    {
      id: 9801, company_id: 1, person_id: 9301, period_kind: 'monthly',
      period_start: '2026-08-01', period_end: '2026-08-31', status: 'draft',
      work_rest_policy_id: 9701,
      people: { first_name: 'Arthur', last_name: 'DEMO', function_label: 'Capitaine' },
    },
    {
      id: 9802, company_id: 1, person_id: 9304, period_kind: 'monthly',
      period_start: '2026-08-01', period_end: '2026-08-31', status: 'submitted',
      work_rest_policy_id: 9701,
      people: { first_name: 'Hugo', last_name: 'BERNARD', function_label: 'Matelot' },
    },
  ],
  working_time_intervals: [
    {
      id: 9811, register_id: 9801, company_id: 1, person_id: 9301,
      local_work_date: '2026-08-03', starts_at: '2026-08-03T06:00:00Z', ends_at: '2026-08-03T14:00:00Z',
      timezone_name: 'Europe/Paris', utc_offset_minutes: 120, vessel_id: 9201,
      watch_group: 'Bordée 1', comment: 'Quart passerelle', author_user_id: 'preview-user',
      author_person_id: 9301, source_type: 'manual', source_reference: null, source_record_key: null,
      voided_at: null,
    },
    {
      id: 9813, register_id: 9801, company_id: 1, person_id: 9301,
      local_work_date: '2026-08-17', starts_at: '2026-08-17T04:30:00Z', ends_at: '2026-08-17T10:00:00Z',
      timezone_name: 'Europe/Paris', utc_offset_minutes: 120, vessel_id: null,
      watch_group: null, comment: 'Données de démonstration du registre', author_user_id: 'preview-user',
      author_person_id: 9301, source_type: 'excel_import', source_reference: 'Arthur DEMO - 2026.xlsm', source_record_key: 'preview:3051:1',
      voided_at: null,
    },
    {
      id: 9814, register_id: 9801, company_id: 1, person_id: 9301,
      local_work_date: '2026-08-17', starts_at: '2026-08-17T10:30:00Z', ends_at: '2026-08-17T18:00:00Z',
      timezone_name: 'Europe/Paris', utc_offset_minutes: 120, vessel_id: null,
      watch_group: null, comment: 'Données de démonstration du registre', author_user_id: 'preview-user',
      author_person_id: 9301, source_type: 'excel_import', source_reference: 'Arthur DEMO - 2026.xlsm', source_record_key: 'preview:3051:2',
      voided_at: null,
    },
    {
      id: 9815, register_id: 9801, company_id: 1, person_id: 9301,
      local_work_date: '2026-08-18', starts_at: '2026-08-18T06:30:00Z', ends_at: '2026-08-18T12:00:00Z',
      timezone_name: 'Europe/Paris', utc_offset_minutes: 120, vessel_id: null,
      watch_group: null, comment: 'Données de démonstration du registre', author_user_id: 'preview-user',
      author_person_id: 9301, source_type: 'excel_import', source_reference: 'Arthur DEMO - 2026.xlsm', source_record_key: 'preview:3052:1',
      voided_at: null,
    },
    {
      id: 9816, register_id: 9801, company_id: 1, person_id: 9301,
      local_work_date: '2026-08-18', starts_at: '2026-08-18T13:30:00Z', ends_at: '2026-08-18T17:00:00Z',
      timezone_name: 'Europe/Paris', utc_offset_minutes: 120, vessel_id: null,
      watch_group: null, comment: 'Données de démonstration du registre', author_user_id: 'preview-user',
      author_person_id: 9301, source_type: 'excel_import', source_reference: 'Arthur DEMO - 2026.xlsm', source_record_key: 'preview:3052:2',
      voided_at: null,
    },
    {
      id: 9812, register_id: 9802, company_id: 1, person_id: 9304,
      local_work_date: '2026-08-03', starts_at: '2026-08-03T06:00:00Z', ends_at: '2026-08-03T18:00:00Z',
      timezone_name: 'Europe/Paris', utc_offset_minutes: 120, vessel_id: 9201,
      watch_group: 'Bordée 1', comment: 'Opération pont', author_user_id: 'preview-user',
      author_person_id: 9301, source_type: 'manual', source_reference: null, source_record_key: null,
      voided_at: null,
    },
  ],
  working_time_calculation_windows: [{
    id: 9821, company_id: 1, person_id: 9304, window_end: '2026-08-03T20:00:00Z',
    local_window_end_date: '2026-08-03', timezone_name: 'Europe/Paris', vessel_id: 9201,
    work_rest_policy_id: 9701, work_24h_seconds: 43200, rest_24h_seconds: 43200,
    longest_rest_24h_seconds: 18000, rest_period_count_24h: 1,
    work_7d_seconds: 43200, rest_7d_seconds: 561600, night_work_24h_seconds: 0,
    is_compliant: false, violation_codes: ['consecutive_rest'], calculation_version: 1,
    calculated_at: '2026-08-03T20:01:00Z',
  }, {
    id: 9822, company_id: 1, person_id: 9301, window_end: '2026-08-17T18:00:00Z',
    local_window_end_date: '2026-08-17', timezone_name: 'Europe/Paris', vessel_id: null,
    work_rest_policy_id: 9701, work_24h_seconds: 46800, rest_24h_seconds: 39600,
    longest_rest_24h_seconds: 37800, rest_period_count_24h: 2,
    work_7d_seconds: 46800, rest_7d_seconds: 558000, night_work_24h_seconds: 0,
    is_compliant: false, violation_codes: ['work_24h'], calculation_version: 1,
    calculated_at: '2026-08-17T18:00:01Z',
  }, {
    id: 9823, company_id: 1, person_id: 9301, window_end: '2026-08-18T04:30:00Z',
    local_window_end_date: '2026-08-18', timezone_name: 'Europe/Paris', vessel_id: null,
    work_rest_policy_id: 9701, work_24h_seconds: 46800, rest_24h_seconds: 39600,
    longest_rest_24h_seconds: 37800, rest_period_count_24h: 2,
    work_7d_seconds: 46800, rest_7d_seconds: 558000, night_work_24h_seconds: 0,
    is_compliant: false, violation_codes: ['work_24h'], calculation_version: 1,
    calculated_at: '2026-08-18T04:30:01Z',
  }, {
    id: 9824, company_id: 1, person_id: 9301, window_end: '2026-08-18T18:00:00Z',
    local_window_end_date: '2026-08-18', timezone_name: 'Europe/Paris', vessel_id: null,
    work_rest_policy_id: 9701, work_24h_seconds: 32400, rest_24h_seconds: 54000,
    longest_rest_24h_seconds: 45000, rest_period_count_24h: 3,
    work_7d_seconds: 79200, rest_7d_seconds: 525600, night_work_24h_seconds: 0,
    is_compliant: true, violation_codes: [], calculation_version: 1,
    calculated_at: '2026-08-18T18:00:01Z',
  }],
  working_time_day_comments: [{
    id: 9825, register_id: 9802, person_id: 9304, local_work_date: '2026-08-03',
    cause_category: 'unexpected_operation', operational_context: 'Prolongation d’une opération pont prioritaire.',
    immediate_action: 'Relève organisée et tâches non essentielles reportées.',
    compensatory_rest_plan: 'Repos compensateur de quatre heures prévu le 4 août.',
    comment: 'Écart maintenu NON CONFORME et suivi à la relève.',
    authored_by: 'preview-user', authored_by_person_id: 9301, updated_at: '2026-08-03T20:15:00Z',
  }],
  working_time_day_approvals: [],
  working_time_profile_signatures: [
    { id: 9831, person_id: 9301, version_number: 1, storage_bucket: 'working-time-signatures', storage_path: '1/9301/preview.png', mime_type: 'image/png', file_size_bytes: 12480, sha256: 'a'.repeat(64), valid_from: '2026-01-01T00:00:00Z', valid_to: null, created_at: '2026-01-01T00:00:00Z' },
    { id: 9832, person_id: 9304, version_number: 1, storage_bucket: 'working-time-signatures', storage_path: '1/9304/preview.png', mime_type: 'image/png', file_size_bytes: 10960, sha256: 'b'.repeat(64), valid_from: '2026-01-01T00:00:00Z', valid_to: null, created_at: '2026-01-01T00:00:00Z' },
  ],
  working_time_validations: [{
    id: 9841, register_id: 9802, event_type: 'sailor_signed', previous_status: 'awaiting_sailor_signature', new_status: 'submitted',
    actor_identity_snapshot: { first_name: 'Hugo', last_name: 'BERNARD', roles: ['marin'] },
    signature_snapshot: {
      signature_id: 9832, signer_person_id: 9304, signer_name: 'Hugo BERNARD', signer_roles: ['marin'],
      signed_at: '2026-08-03T20:10:00Z', version_number: 1, storage_bucket: 'working-time-signatures',
      storage_path: '1/9304/preview.png', mime_type: 'image/png', file_size_bytes: 10960, sha256: 'b'.repeat(64),
    },
    interval_snapshot: [], non_compliance_snapshot: [], comment: 'Signature explicite du marin.', occurred_at: '2026-08-03T20:10:00Z',
  }],
  hse_exposure_methodologies: [{
    id: 9851, name: 'Méthode HSE démo', version_label: '2026-08', effective_from: '2026-01-01',
    sedentary_day_hours: 8, offshore_actual_hour_factor: 1,
    ltifr_multiplier: 1000000, trir_multiplier: 1000000, far_multiplier: 100000000,
    fac_rate_multiplier: 1000000, mtc_rate_multiplier: 1000000, rwc_rate_multiplier: 1000000,
    sofr_multiplier: 200000, french_frequency_multiplier: 1000000, french_severity_multiplier: 1000,
  }],
  hse_exposure_hours: [
    { id: 1, exposure_date: '2026-01-12', exposure_seconds: 39_600, actual_work_seconds: 39_600, person_id: 9301, population: 'offshore', vessel_id: 1 },
    { id: 2, exposure_date: '2026-01-12', exposure_seconds: 39_600, actual_work_seconds: 39_600, person_id: 9302, population: 'offshore', vessel_id: 1 },
  ],
  qhse_annual_reference_metrics: [
    { report_year: 2023, vessel_id: null, worked_hours: 11454, person_days: 1091, source_label: 'Historique officiel validé par la Direction' },
    { report_year: 2024, vessel_id: null, worked_hours: 25883, person_days: 2394, source_label: 'Historique officiel validé par la Direction' },
    { report_year: 2025, vessel_id: null, worked_hours: 36230, person_days: 3448, source_label: 'Historique officiel validé par la Direction' },
  ],
  qhse_environment_parameters: [{
    fuel_density_tonnes_per_m3: 0.85, emission_factor_tco2_per_tonne: 3.206,
    direct_combustion_factor_tco2e_per_m3: 2.85, xbee_reduction_rate: 0.15,
    effective_from: '1900-01-01', effective_to: null,
  }],
  qhse_contract_targets: [{
    project_id: 144, vessel_id: 1, report_year: 2026, maintenance_days_limit: 5, port_call_24h_limit: 8, valid_until: '2026-08-31',
  }],
  hse_safety_events: [],
  action_type_catalog: [
    { type_key: 'action_progress', label: 'Action de Progrès - BBTM', family: 'action', hse_classification: null, tracks_exposure_rate: false, requires_deviation_type: false, sort_order: 10, active: true },
    { type_key: 'audit_client', label: 'Audit Client', family: 'audit', hse_classification: null, tracks_exposure_rate: false, requires_deviation_type: true, sort_order: 20, active: true },
    { type_key: 'audit_ecmid', label: 'Audit eCMID - IMCA', family: 'audit', hse_classification: null, tracks_exposure_rate: false, requires_deviation_type: true, sort_order: 30, active: true },
    { type_key: 'audit_internal', label: 'Audit Interne - BBTM', family: 'audit', hse_classification: null, tracks_exposure_rate: false, requires_deviation_type: true, sort_order: 40, active: true },
    { type_key: 'decarbonation_plan', label: 'Plan de décarbonation', family: 'action', hse_classification: null, tracks_exposure_rate: false, requires_deviation_type: false, sort_order: 50, active: true },
    { type_key: 'visit_davit', label: 'Visite Bossoir', family: 'visit', hse_classification: null, tracks_exposure_rate: false, requires_deviation_type: true, sort_order: 60, active: true },
    { type_key: 'visit_crane', label: 'Visite Grue', family: 'visit', hse_classification: null, tracks_exposure_rate: false, requires_deviation_type: true, sort_order: 70, active: true },
    { type_key: 'visit_hse', label: 'Visite HSE/Exploitation', family: 'visit', hse_classification: null, tracks_exposure_rate: false, requires_deviation_type: true, sort_order: 80, active: true },
    { type_key: 'visit_radio', label: 'Visite Radio', family: 'visit', hse_classification: null, tracks_exposure_rate: false, requires_deviation_type: true, sort_order: 90, active: true },
    { type_key: 'visit_classification', label: 'Visite Société de Classification', family: 'visit', hse_classification: null, tracks_exposure_rate: false, requires_deviation_type: true, sort_order: 100, active: true },
    { type_key: 'technical_stop', label: 'Arrêt Technique', family: 'action', hse_classification: null, tracks_exposure_rate: false, requires_deviation_type: false, sort_order: 110, active: true },
    { type_key: 'fatality', label: 'Décès (FAT)', family: 'event', hse_classification: 'FAT', tracks_exposure_rate: true, requires_deviation_type: false, sort_order: 200, active: true },
    { type_key: 'lost_time_injury', label: 'Accident avec Arrêt de Travail (LTI)', family: 'event', hse_classification: 'LWDC', tracks_exposure_rate: true, requires_deviation_type: false, sort_order: 210, active: true },
    { type_key: 'restricted_work_case', label: 'Blessure - Travail adapté (RWC)', family: 'event', hse_classification: 'RWC', tracks_exposure_rate: true, requires_deviation_type: false, sort_order: 220, active: true },
    { type_key: 'medical_treatment_case', label: 'Accident avec traitement médical (MTC)', family: 'event', hse_classification: 'MTC', tracks_exposure_rate: true, requires_deviation_type: false, sort_order: 230, active: true },
    { type_key: 'first_aid_case', label: 'Accident sans arrêt de travail (FAC)', family: 'event', hse_classification: 'FAC', tracks_exposure_rate: true, requires_deviation_type: false, sort_order: 240, active: true },
    { type_key: 'near_miss', label: 'Presqu’accident', family: 'event', hse_classification: 'NEAR_MISS', tracks_exposure_rate: true, requires_deviation_type: false, sort_order: 250, active: true },
    { type_key: 'safety_observation', label: 'Observation sécurité', family: 'event', hse_classification: 'SAFETY_OBSERVATION', tracks_exposure_rate: true, requires_deviation_type: false, sort_order: 260, active: true },
    { type_key: 'dangerous_situation', label: 'Situation dangereuse', family: 'event', hse_classification: null, tracks_exposure_rate: false, requires_deviation_type: false, sort_order: 270, active: true },
    { type_key: 'material_damage', label: 'Dommage / casse matérielle', family: 'event', hse_classification: null, tracks_exposure_rate: false, requires_deviation_type: false, sort_order: 280, active: true },
    { type_key: 'equipment_failure_t1', label: 'Avarie équipement T1', family: 'event', hse_classification: null, tracks_exposure_rate: false, requires_deviation_type: false, sort_order: 290, active: true },
    { type_key: 'equipment_failure_t2', label: 'Avarie équipement T2', family: 'event', hse_classification: null, tracks_exposure_rate: false, requires_deviation_type: false, sort_order: 300, active: true },
    { type_key: 'commuting_accident', label: 'Accident de trajet', family: 'event', hse_classification: null, tracks_exposure_rate: false, requires_deviation_type: false, sort_order: 310, active: true },
    { type_key: 'marine_report', label: 'Rapport de mer', family: 'event', hse_classification: null, tracks_exposure_rate: false, requires_deviation_type: false, sort_order: 320, active: true },
    { type_key: 'environmental_event', label: 'Événement environnemental', family: 'event', hse_classification: null, tracks_exposure_rate: false, requires_deviation_type: false, sort_order: 330, active: true },
    { type_key: 'discrimination_human_rights', label: 'Discrimination et atteintes aux droits humains', family: 'event', hse_classification: null, tracks_exposure_rate: false, requires_deviation_type: false, sort_order: 340, active: true },
  ],
  action_items: [...ACTION_PLAN_FLEET_PREVIEW,
    {
      id: 9861, company_id: 1, project_id: 9001, project_sharepoint_item_id: 'preview-project-1',
      project_code: 'P901', project_title: 'Campagne Atlantique — démonstration', vessel_id: 1,
      vessel_sharepoint_item_id: 'preview-vessel-1', vessel_name: 'GOURY', category_key: 'audit',
      action_type_key: 'audit_internal', action_type: 'Audit Interne - BBTM', audit_type: 'Audit interne',
      title: 'Contrôler la protection du poste de manœuvre', status: 'Non soldé', priority_label: 'Haute',
      deviation_type: 'Non Conformité Majeure', opened_on: '2026-07-28', due_on: '2026-08-14', closed_on: null,
      occurred_at: '2026-07-28T09:20:00+02:00', issuer_name: 'Arthur DEMO', issuer_person_id: 9301,
      issuer_signature_snapshot: { storage_bucket: 'working-time-signatures', storage_path: '1/9301/preview.png', mime_type: 'image/png' },
      owner_name: 'Luc MARTIN', auditor_name: 'Arthur DEMO', workflow_status: 'approved',
      vessel_maneuver: 'Navire à quai pendant une opération de manutention', weather_conditions: 'Vent 12 nœuds, mer belle',
      description: 'La protection latérale du poste de manœuvre doit être remise en conformité.',
      corrective_action: 'Remplacer le garde-corps et consigner le contrôle final.', realized_action: null,
      anomaly_cause: 'Usure constatée pendant la ronde pont.', comments: 'Action issue de la liste Audit SharePoint.',
      level_label: 'Majeur', location_detail: 'Pont arrière', photo_1_path: null, photo_2_path: null,
      closure_photo_path: null, victim_person_id: null, victim_sharepoint_item_id: null, lost_days: 0,
      safety_event_details: {}, source_label: 'sharepoint-list-audit', sharepoint_list_title: "Plan d'Action",
      sharepoint_item_id: 'preview-action-101', source_modified_at: '2026-08-08T08:30:00Z',
    },
    {
      id: 9862, company_id: 1, project_id: null, project_sharepoint_item_id: null, project_code: null,
      project_title: null, vessel_id: 3, vessel_sharepoint_item_id: '8', vessel_name: 'Yard - LE HAVRE',
      category_key: 'event', action_type_key: 'first_aid_case', action_type: 'Accident sans arrêt de travail (FAC)',
      audit_type: 'Indicateur QHSE', title: 'Coupure superficielle pendant une manutention', status: 'Soldé',
      priority_label: 'Normale', deviation_type: 'Remarque', opened_on: '2026-07-19', due_on: '2026-07-19',
      closed_on: '2026-07-19', occurred_at: '2026-07-19T11:35:00+02:00', issuer_name: 'Arthur DEMO', issuer_person_id: 9301,
      issuer_signature_snapshot: { storage_bucket: 'working-time-signatures', storage_path: '1/9301/preview.png', mime_type: 'image/png' },
      owner_name: 'Hugo BERNARD', auditor_name: null, workflow_status: 'closed', vessel_maneuver: 'Transit à vitesse réduite',
      weather_conditions: 'Couvert, vent faible',
      description: 'Premiers soins réalisés à bord sans arrêt de travail.', corrective_action: 'Rappel port des gants anticoupure.',
      realized_action: 'Brief sécurité réalisé à la relève.', anomaly_cause: 'Gants inadaptés à la tâche.', comments: null,
      level_label: 'Mineur', location_detail: 'Zone de manutention', photo_1_path: null, photo_2_path: null,
      closure_photo_path: 'demo/action-plan-closure-proof.webp', victim_person_id: 9304, victim_sharepoint_item_id: 'preview-person-4', lost_days: 0,
      safety_event_details: { treatment: 'Premiers soins' }, source_label: 'sharepoint-list-indicateurs-qhse',
      sharepoint_list_title: 'Indicateurs QHSE', sharepoint_item_id: 'preview-kpi-12', source_modified_at: '2026-08-07T09:15:00Z',
    },
    {
      id: 9863, company_id: 1, project_id: 9001, project_sharepoint_item_id: 'preview-project-1',
      project_code: 'P901', project_title: 'Campagne Atlantique — démonstration', vessel_id: 1,
      vessel_sharepoint_item_id: 'preview-vessel-1', vessel_name: 'GOURY', category_key: 'action',
      action_type_key: 'action_progress', action_type: 'Action de Progrès - BBTM', audit_type: 'Ronde QHSE',
      title: 'Mettre à jour le balisage de la zone grue', status: "En attente d'approbation", priority_label: 'Normale',
      deviation_type: null, opened_on: '2026-08-02', occurred_at: '2026-08-02T14:10:00+02:00', due_on: '2026-08-21', closed_on: null,
      issuer_name: 'Arthur DEMO', issuer_person_id: 9301,
      issuer_signature_snapshot: { storage_bucket: 'working-time-signatures', storage_path: '1/9301/preview.png', mime_type: 'image/png' },
      owner_name: null, auditor_name: null, workflow_status: 'pending_approval', approver_person_id: 9301,
      approval_requested_at: '2026-08-02T12:11:00Z', vessel_maneuver: 'Navire à quai', weather_conditions: 'Ensoleillé, vent 8 nœuds',
      description: 'Le balisage au sol est partiellement effacé.', corrective_action: 'Refaire le marquage et contrôler la signalétique.',
      realized_action: null, anomaly_cause: null, comments: null, level_label: 'Amélioration', location_detail: 'Pont de travail',
      photo_1_path: 'demo/action-plan-finding-lifting-zone.png',
      photo_2_path: 'demo/action-plan-finding-ppe.png', closure_photo_path: null, victim_person_id: null,
      victim_sharepoint_item_id: null, lost_days: 0, safety_event_details: {}, source_label: 'sharepoint-list-audit',
      sharepoint_list_title: "Plan d'Action", sharepoint_item_id: 'preview-action-102', source_modified_at: '2026-08-08T10:00:00Z',
    },
  ],
  action_item_assignees: [
    { id: 9881, company_id: 1, action_item_id: 9861, assignee_kind: 'person', person_id: 9303, vessel_id: null, created_at: '2026-07-28T08:30:00Z' },
    { id: 9882, company_id: 1, action_item_id: 9861, assignee_kind: 'vessel_crew', person_id: null, vessel_id: 9201, created_at: '2026-07-28T08:30:00Z' },
  ],
  action_item_treatment_events: [
    {
      id: 9890, company_id: 1, action_item_id: 9861, event_type: 'attachment_added',
      note: 'Le garde-corps de remplacement a été réceptionné à bord.',
      attachment_file_name: 'controle-reception-garde-corps.pdf', attachment_storage_bucket: 'action-plan-evidence',
      attachment_storage_path: 'demo/rapport-visite-CSN.pdf', attachment_mime_type: 'application/pdf',
      attachment_size_bytes: 815000, created_by_person_id: 9303, created_by_name: 'Luc MARTIN',
      signature_snapshot: { signature_id: 9832, storage_bucket: 'working-time-signatures', storage_path: '1/9303/preview.png', signed_at: '2026-08-10T15:20:00Z' },
      created_at: '2026-08-10T15:20:00Z',
    },
    {
      id: 9889, company_id: 1, action_item_id: 9861, event_type: 'commented',
      note: 'Commande validée auprès du fournisseur. Intervention prévue au prochain arrêt à quai.',
      attachment_file_name: null, attachment_storage_bucket: null, attachment_storage_path: null,
      attachment_mime_type: null, attachment_size_bytes: null, created_by_person_id: 9301,
      signature_snapshot: { signature_id: 9830, storage_bucket: 'working-time-signatures', storage_path: '1/9301/preview.png', signed_at: '2026-08-05T14:05:00Z' },
      created_by_name: 'Arthur DEMO', created_at: '2026-08-05T14:05:00Z',
    },
    {
      id: 9891, company_id: 1, action_item_id: 9862, event_type: 'closed',
      note: 'Brief sécurité réalisé et action contrôlée.', attachment_file_name: null,
      attachment_storage_bucket: null, attachment_storage_path: null, attachment_mime_type: null,
      attachment_size_bytes: null, created_by_person_id: 9302, created_by_name: 'Camille DURAND',
      signature_snapshot: { signature_id: 9831, storage_bucket: 'working-time-signatures', storage_path: '1/9302/preview.png', signed_at: '2026-07-19T13:15:00Z' },
      created_at: '2026-07-19T13:15:00Z',
    },
  ],
  planning_fleet_display_settings: [{ company_id: 1, function_order: [] }],
  working_time_edit_settings: [{ unrestricted_editing_enabled: true }],
  action_plan_settings: [{ company_id: 1, edit_button_enabled: true, updated_at: '2026-09-06T18:00:00Z' }],
  action_documents: [
    {
      id: 9871, action_item_id: 9861, action_sharepoint_item_id: 'preview-action-101',
      action_title: 'Contrôler la protection du poste de manœuvre', category_key: 'progress-sheet',
      title: 'FP protection poste de manœuvre.pdf', source_label: 'SharePoint · Fiche Progrès',
      source_sharepoint_id: 'preview-document-1', file_url: 'https://example.invalid/preview-action-plan.pdf',
      notes: 'Pièce de démonstration non téléchargeable.',
    },
  ],
  planning_notifications: [{
    id: 9891,
    company_id: 1,
    recipient_user_id: 'preview-user',
    notification_type: 'working_time_non_compliance',
    severity: 'critical',
    title: 'Temps de travail dépassé et repos insuffisant',
    body: 'Emilien LAFFAITEUR · GOURY · 06/08/2026 : travail 24 h 14 h / 12 h, repos 24 h 10 h / 11 h, travail 7 jours 78 h / 72 h et repos 7 jours 90 h / 96 h.',
    entity_kind: 'working_time_calculation_window',
    entity_id: 9821,
    person_id: 9304,
    vessel_id: 1,
    due_on: '2026-08-06',
    created_at: '2026-08-06T20:01:00Z',
    read_at: null,
  }],
  planning_dependencies: [],
  project_billing_periods: [{
    id: 9941,
    company_id: 1,
    project_id: 9001,
    period_month: '2026-08-01',
    client_reference: 'DEMO-AOUT-2026',
    invoice_number: null,
    invoice_issued_on: null,
    invoice_sent_on: null,
    payment_due_on: null,
    paid_on: null,
    amount_ht: 0,
    comments: 'Période synthétique pour vérifier la sélection des lignes du PDF.',
    include_operations_in_pdf: true,
    include_expenses_in_pdf: true,
    include_bbtm_in_pdf: true,
    include_raw_in_pdf: true,
    excluded_operation_keys: [],
    created_at: '2026-08-01T08:00:00Z',
    updated_at: '2026-08-01T08:00:00Z',
  }],
  project_billing_services: [{
    id: 9942,
    company_id: 1,
    project_id: 9001,
    billing_period_id: 9941,
    service_catalog_id: 9945,
    category: 'Spread Antipollution',
    description_html: '<p>Mise à disposition et préparation du matériel antipollution.</p>',
    unit_amount_ht: 1250,
    quantity: 3,
    include_in_pdf: true,
    created_at: '2026-08-01T08:05:00Z',
    updated_at: '2026-08-01T08:05:00Z',
  }],
  project_billing_raw_lines: [],
  project_service_catalog: [{
    id: 9945,
    company_id: 1,
    category: 'Spread Antipollution',
    unit_amount_ht: 1250,
    description_html: '<p>Mise à disposition et préparation du matériel antipollution.</p>',
    active: true,
    created_at: '2026-08-01T08:00:00Z',
    updated_at: '2026-08-01T08:00:00Z',
  }, {
    id: 9946,
    company_id: 1,
    category: 'Mobilisation matériel',
    unit_amount_ht: 450,
    description_html: '<p>Forfait de mobilisation et de préparation à quai.</p>',
    active: true,
    created_at: '2026-08-01T08:00:00Z',
    updated_at: '2026-08-01T08:00:00Z',
  }, {
    id: 9947,
    company_id: 1,
    category: 'Assistance technique',
    unit_amount_ht: 680,
    description_html: '<p>Assistance d’un technicien BBTM pendant l’opération.</p>',
    active: true,
    created_at: '2026-08-01T08:00:00Z',
    updated_at: '2026-08-01T08:00:00Z',
  }],
  project_chargeable_expenses: [{
    id: 9943,
    company_id: 1,
    project_id: 9001,
    billing_period_id: 9941,
    category: 'port',
    nature: null,
    supplier: 'Port de Brest — démonstration',
    invoice_date: '2026-08-05',
    invoice_number: 'DEMO-PORT-08',
    amount_ht: 850,
    amount_ttc: 1020,
    currency: 'EUR',
    quantity: 1,
    unit: 'forfait',
    comments: null,
    chargeable: true,
    included_in_client_invoice: false,
    dpr_report_id: null,
    include_in_pdf: true,
    created_at: '2026-08-05T12:00:00Z',
    updated_at: '2026-08-05T12:00:00Z',
  }],
  project_billing_documents: [],
  fleet_certificates: previewFleetCertificateRows,
  fleet_certificate_categories: PREVIEW_FLEET_CERTIFICATE_CATEGORIES,
  fleet_certificate_document_names: [
    { id: 9841, name: 'Certificat de Franc-Bord' },
    { id: 9842, name: 'Permis de Navigation' },
    { id: 9843, name: 'Certificat extincteurs' },
  ],
  fleet_certificate_versions: [],
  fleet_certificate_findings: createPreviewFleetCertificateFindings(),
  fleet_certificate_finding_attachments: createPreviewFleetFindingAttachments(),
  fleet_certificate_finding_events: createPreviewFleetFindingEvents(),
  service_providers: [{
    id: 9801,
    company_id: 1,
    name: 'SERVAUX',
    category: 'Prestataire de Service',
    service_type: 'Radeaux · Équipements incendie',
    activity: 'Maintenance et contrôle d’équipements de sécurité maritime',
    address: '5 Quai de Guinée',
    city: 'Le Havre',
    phone: '02 32 74 95 80',
    legal_form: 'SAS',
    accounting_email: null,
    company_email: 'contact@servaux.com',
    supplies: 'Radeaux de sauvetage, appareils respiratoires, équipements incendie',
    evaluation: '5',
    active: true,
    merged_into_provider_id: null,
    specialties: [
      { id: 9811, name: 'Visite Equipements Incendie', active: true },
      { id: 9812, name: 'Visite Radeaux', active: true },
    ],
    contacts: [
      { id: 9821, full_name: 'Yann DUVAL', role_label: 'Radeaux', email: 'y.duval@servaux.com', phone: '02 32 74 95 80', active: true },
      { id: 9822, full_name: 'Xavier LECOINTRE', role_label: 'Incendie', email: 'x.lecointre@servaux.com', phone: '06 00 00 00 01', active: true },
    ],
  }, {
    id: 9802,
    company_id: 1,
    name: 'DNV France SARL',
    category: 'Prestataire de Service',
    service_type: 'Classification · Paris',
    activity: 'Classification et certification maritime',
    address: '28-34 rue du Château des Rentiers',
    city: 'Paris',
    phone: '',
    legal_form: 'SARL',
    accounting_email: '',
    company_email: '',
    supplies: 'Visites de classification',
    evaluation: '',
    active: true,
    merged_into_provider_id: null,
    specialties: [{ id: 9813, name: 'Visite société de Classification', active: true }],
    contacts: [{ id: 9823, full_name: 'Mathieu BOKOBZA', role_label: 'Surveyor', email: 'mathieu.bokobza@dnv.com', phone: '06 59 67 88 32', active: true }],
  }, {
    id: 9803,
    company_id: 1,
    name: 'APAVE',
    category: 'Prestataire de Service',
    service_type: 'Visite Grue / Bossoir',
    activity: 'Contrôles réglementaires et formations',
    address: '2 rue de l’Industrie',
    city: 'Montivilliers',
    phone: '02 35 00 00 00',
    legal_form: 'SA',
    accounting_email: '',
    company_email: 'contact@apave.example',
    supplies: 'Contrôles des appareils de levage',
    evaluation: '4.5',
    active: true,
    merged_into_provider_id: null,
    specialties: [{ id: 9814, name: 'Visite Grue / Bossoir', active: true }],
    contacts: [{ id: 9824, full_name: 'Marc LEROY', role_label: 'Inspecteur', email: 'marc.leroy@apave.example', phone: '', active: true }],
  }, {
    id: 9804,
    company_id: 1,
    name: 'BUREAU VERITAS',
    category: 'Prestataire de Service',
    service_type: 'Société de classification',
    activity: 'Classification maritime',
    address: '',
    city: 'Nantes',
    phone: '',
    legal_form: 'SA',
    accounting_email: '',
    company_email: '',
    supplies: 'Visites statutaires',
    evaluation: '4',
    active: true,
    merged_into_provider_id: null,
    specialties: [{ id: 9815, name: 'Classification', active: true }],
    contacts: [
      { id: 9825, full_name: 'Claire MARTIN', role_label: 'Surveyor', email: 'claire.martin@bureauveritas.example', phone: '', active: true },
      { id: 9826, full_name: 'Paul MOREAU', role_label: 'Planification', email: '', phone: '02 40 00 00 00', active: true },
    ],
  }, {
    id: 9805,
    company_id: 1,
    name: 'ÉTABLISSEMENTS MARCHAND',
    category: 'Approvisionnement',
    service_type: 'Fuel · Dieppe',
    activity: 'Approvisionnement combustible',
    address: '',
    city: 'Dieppe',
    phone: '',
    legal_form: '',
    accounting_email: '',
    company_email: '',
    supplies: 'Gasoil marine',
    evaluation: '',
    active: true,
    merged_into_provider_id: null,
    specialties: [],
    contacts: [],
  }, {
    id: 9806,
    company_id: 1,
    name: 'Würth',
    category: 'Approvisionnement',
    service_type: 'Matériel et fournitures',
    activity: 'Fournitures industrielles',
    address: '',
    city: '',
    phone: '',
    legal_form: '',
    accounting_email: '',
    company_email: '',
    supplies: 'Outillage et consommables',
    evaluation: '',
    active: true,
    merged_into_provider_id: null,
    specialties: [],
    contacts: [],
  }],
  fleet_certificate_visits: [{
    id: 9831,
    company_id: 1,
    updated_at: '2026-09-10T12:00:00Z',
    certificate_id: 5002,
    scheduled_start: '2026-09-15T07:00:00Z',
    scheduled_end: '2026-09-15T10:00:00Z',
    location: 'Port de Cherbourg',
    purpose: 'Visite annuelle du certificat',
    notes: '',
    status: 'confirmed',
    assignments: [{
      provider_id: 9801,
      specialty_id: 9811,
      contact_id: 9822,
      scheduled_start: '2026-09-15T07:00:00Z',
      scheduled_end: '2026-09-15T10:00:00Z',
      provider: { id: 9801, name: 'SERVAUX', phone: '02 32 74 95 80', company_email: 'contact@servaux.com' },
      specialty: { id: 9811, name: 'Visite Equipements Incendie' },
      contact: { id: 9822, full_name: 'Xavier LECOINTRE', phone: '06 00 00 00 01', email: 'x.lecointre@servaux.com' },
    }],
  }],
  qhse_service_notes: [{
    id: 9001, company_id: 1, chronology_code: 'NS 08-26', subject: 'Consignes de sécurité avant appareillage',
    body: 'Bonjour,\n\nAvant chaque appareillage, le capitaine confirme la tenue du briefing sécurité, la fermeture des accès et la disponibilité des équipements d’urgence.\n\nMerci de lire les références jointes avant de signer cette note.\n\nBien cordialement,',
    scope: 'all_accounts', vessel_id: 1, vessel: { name: 'GOURY', acronym: 'GRY' }, status: 'published',
    author_person_id: 9301, author_identity_snapshot: { display_name: 'Arthur DEMO', first_name: 'Arthur', last_name: 'DEMO' },
    author_signature_snapshot: { signature_id: 9831, signer_person_id: 9301, signer_user_id: 'preview-user', signer_name: 'Arthur DEMO', signed_at: '2026-09-01T09:15:00Z', version_number: 1, storage_bucket: 'working-time-signatures', storage_path: '1/9301/preview.png', mime_type: 'image/png', sha256: 'a'.repeat(64) },
    authored_on: '2026-09-01', published_at: '2026-09-01T09:15:00Z', published_by: 'preview-user',
    source_kind: 'seapilot', source_file_name: null, source_web_url: null, source_modified_at: null,
    created_by: 'preview-user', created_at: '2026-09-01T08:30:00Z', updated_at: '2026-09-01T09:15:00Z',
  }, {
    id: 9002, company_id: 1, chronology_code: '', subject: 'Mise à jour du DUP de KROKDUR',
    body: 'Note de service historique importée depuis SharePoint.', scope: 'all_accounts', vessel_id: null, vessel: null,
    status: 'draft', author_person_id: null, author_identity_snapshot: { display_name: 'Import SharePoint' }, author_signature_snapshot: {},
    authored_on: '2026-09-01', published_at: null, published_by: null,
    source_kind: 'sharepoint', source_file_name: 'NS 07-26 - Mise à jour du DUP.docx',
    source_web_url: 'https://bbtm668.sharepoint.com/sites/QHSE/Notes%20de%20Service/NS%2007-26%20-%20Mise%20%C3%A0%20jour%20du%20DUP.docx?web=1',
    source_modified_at: '2026-09-01T14:35:28Z', created_by: 'preview-user', created_at: '2026-09-01T14:35:28Z', updated_at: '2026-09-01T14:35:28Z',
  }, {
    id: 9003, company_id: 1, chronology_code: '', subject: 'Organisation des exercices trimestriels',
    body: 'Bonjour,\n\nPrécisez ici les consignes de la prochaine note de service.\n\nBien cordialement,', scope: 'all_accounts',
    vessel_id: null, vessel: null, status: 'draft', author_person_id: 9301,
    author_identity_snapshot: { display_name: 'Arthur DEMO', first_name: 'Arthur', last_name: 'DEMO' }, author_signature_snapshot: {},
    authored_on: '2026-09-02', published_at: null, published_by: null, source_kind: 'seapilot', source_file_name: null,
    source_web_url: null, source_modified_at: null, created_by: 'preview-user', created_at: '2026-09-02T08:30:00Z', updated_at: '2026-09-02T10:05:00Z',
  }, {
    id: 9004, company_id: 1, chronology_code: '', subject: 'Politique d’accès aux zones techniques',
    body: 'Cette note a été rappelée. Elle reste consultable par Administration et Direction avant une éventuelle nouvelle diffusion.',
    scope: 'all_accounts', vessel_id: 1, vessel: { name: 'GOURY', acronym: 'GRY' }, status: 'recalled',
    author_person_id: 9301, author_identity_snapshot: { display_name: 'Arthur DEMO', first_name: 'Arthur', last_name: 'DEMO' },
    author_signature_snapshot: { signature_id: 9831, signer_person_id: 9301, signer_user_id: 'preview-user', signer_name: 'Arthur DEMO', signed_at: '2026-08-30T09:15:00Z', version_number: 1, storage_bucket: 'working-time-signatures', storage_path: '1/9301/preview.png', mime_type: 'image/png', sha256: 'c'.repeat(64) },
    authored_on: '2026-08-30', published_at: '2026-08-30T09:15:00Z', published_by: 'preview-user',
    last_recalled_at: '2026-09-02T13:30:00Z', last_recalled_by: 'preview-user', last_recalled_chronology_code: 'NS 07-26',
    source_kind: 'seapilot', source_file_name: null, source_web_url: null, source_modified_at: null,
    created_by: 'preview-user', created_at: '2026-08-30T08:30:00Z', updated_at: '2026-09-02T13:30:00Z',
  }],
  qhse_service_note_attachments: [{
    id: 9051, company_id: 1, note_id: 9001, attachment_kind: 'procedure',
    display_name: 'GEN 01-A - Manuel Qualité Santé Sécurité Environnement', storage_bucket: null, storage_path: null,
    external_url: '/modules/procedures?document=8201', linked_record_id: 8201, mime_type: null, file_size_bytes: null, sort_order: 0,
  }, {
    id: 9052, company_id: 1, note_id: 9001, attachment_kind: 'fleet_certificate',
    display_name: 'Permis de Navigation', storage_bucket: null, storage_path: null,
    external_url: '/modules/certificates?certificate=5001', linked_record_id: 5001, mime_type: null, file_size_bytes: null, sort_order: 1,
  }],
  qhse_service_note_recipients: [
    { id: 9062, company_id: 1, note_id: 9001, user_id: 'preview-direction', person_id: 9302, first_name_snapshot: 'Camille', last_name_snapshot: 'DURAND', function_snapshot: 'Direction' },
    { id: 9063, company_id: 1, note_id: 9001, user_id: 'preview-marin', person_id: 9303, first_name_snapshot: 'Luc', last_name_snapshot: 'MARTIN', function_snapshot: 'Marin' },
  ],
  qhse_service_note_target_vessels: [],
  qhse_service_note_target_people: [],
  qhse_service_note_signatures: [{
    id: 9071, company_id: 1, note_id: 9001, recipient_id: 9062, user_id: 'preview-direction', person_id: 9302,
    identity_snapshot: { first_name: 'Camille', last_name: 'DURAND', function_label: 'Direction' }, signature_version_id: 9831,
    signature_snapshot: { signature_id: 9831, signer_person_id: 9302, signer_user_id: 'preview-direction', signer_name: 'Camille DURAND', signed_at: '2026-09-01T10:02:00Z', version_number: 1, storage_bucket: 'working-time-signatures', storage_path: '1/9302/preview.png', mime_type: 'image/png', sha256: 'b'.repeat(64) },
    signed_at: '2026-09-01T10:02:00Z', read_confirmed: true, signature_kind: 'captured',
  }],
  stcw_certificates: PREVIEW_STCW_CERTIFICATES,
};

// Isolated fixture configuration, never an authenticated profile or a production write.
configurePerformancePreviewAssets(() => previewRows('vessels'));
for (const vessel of previewRows('vessels')) vessel.weather_matrix = Number(vessel.id) === 1 ? cloneVesselWeatherMatrix(GOURY_WEATHER_MATRIX) : null;

function createPreviewQuery(result: PreviewResult, readOnly = false, table?: string): object {
  const query: object = new Proxy({}, {
    get(_target, property) {
      if (table === 'dpr_reports' && property === 'select') {
        return (columns = '') => columns.includes('metrics:dpr_daily_metrics') ? previewDprReadings(previewRows) : query;
      }
      if (readOnly && ['insert', 'update', 'delete', 'upsert'].includes(String(property))) {
        return () => createPreviewQuery({ data: null, error: PREVIEW_WRITE_ERROR });
      }
      if (property === 'then') {
        return (resolve: (value: PreviewResult) => unknown, reject?: (reason: unknown) => unknown) =>
          Promise.resolve(result).then(resolve, reject);
      }

      if (property === 'range' && Array.isArray(result.data)) {
        const rows = result.data;
        return (start: number, end: number) => createPreviewQuery({ ...result, data: rows.slice(start, end + 1) }, readOnly);
      }

      if (property === 'maybeSingle') {
        return () => createPreviewQuery({
          data: Array.isArray(result.data) ? result.data[0] || null : result.data,
          error: result.error,
        });
      }

      return () => query;
    },
  });

  return query;
}

function previewRows(table: string): Array<Record<string, unknown>> {
  return (PREVIEW_ROWS[table] || []) as Array<Record<string, unknown>>;
}

// Preview-only preferences: no production request, storage location or ID alias.
const previewProjectDocumentSelections = new Map<number, ReadonlySet<string>>();
const previewProjectDocumentCategories = new Map([
  ...DEFAULT_PROJECT_DOCUMENT_CATEGORIES,
  { key: 'project_document', label: 'Documents du projet', parentKey: null },
].map(category => [category.key, category]));

function previewProjectDocumentCategoryCommercial(key: unknown): boolean {
  const compact = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr').replace(/[^a-z0-9]/g, '');
  const visited = new Set<string>();
  while (typeof key === 'string' && !visited.has(key)) {
    visited.add(key);
    if (['commercialoffer', 'commercialoffers', 'commercialcontract', 'commercialcontracts', 'commercialappendix', 'billing', 'offer', 'offers',
      'contractdocument', 'contractdocuments', 'contract', 'contracts', 'contrat', 'contrats'].includes(compact(key))) return true;
    const category = previewProjectDocumentCategories.get(key);
    if (!category) return false;
    if (['offrecommerciale', 'offrescommerciales', 'facturation', 'contrat', 'contrats', 'contract', 'contracts', 'commercialoffer', 'commercialoffers'].includes(compact(category.label))) return true;
    key = category.parentKey;
  }
  return false;
}

const previewDocumentCommercialOrigins = new Map<string, boolean>();
function previewDocumentOrigin(kind: 'generated' | 'project' | 'contract', document: Record<string, unknown>): boolean {
  const id = `${kind}:${document.id}`;
  if (!previewDocumentCommercialOrigins.has(id)) previewDocumentCommercialOrigins.set(id, kind === 'contract'
    || kind === 'generated' && !['operation_attachment', 'project_attachment'].includes(String(document.document_type))
    || previewProjectDocumentCategoryCommercial(document.category_key) || previewProjectDocumentCategoryCommercial(document.subcategory_key));
  return previewDocumentCommercialOrigins.get(id)!;
}
for (const [kind, table] of [['generated', 'project_generated_documents'], ['project', 'project_documents'], ['contract', 'contract_documents']] as const) {
  previewRows(table).forEach(document => previewDocumentOrigin(kind, document));
}

function previewProjectDocumentCategoryAllowed(key: unknown): boolean {
  const compact = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr').replace(/[^a-z0-9]/g, '');
  const visited = new Set<string>();
  let category = typeof key === 'string' ? previewProjectDocumentCategories.get(key) : undefined;
  while (category && !visited.has(category.key)) {
    visited.add(category.key);
    if (['commercialoffer', 'commercialoffers', 'commercialcontract', 'commercialcontracts', 'commercialappendix', 'billing', 'offer', 'offers',
      'contractdocument', 'contractdocuments', 'contract', 'contracts', 'contrat', 'contrats'].includes(compact(category.key))
      || ['offrecommerciale', 'offrescommerciales', 'facturation', 'contrat', 'contrats', 'contract', 'contracts', 'commercialoffer', 'commercialoffers'].includes(compact(category.label))) return false;
    if (category.parentKey === null) return true;
    category = previewProjectDocumentCategories.get(category.parentKey);
  }
  return false;
}

function previewProjectOperationalDocumentCandidates(projectId: number) {
  const generated = previewRows('project_generated_documents').filter(document => !previewDeletedProjectDocuments.has(`generated:${document.id}`) && Number(document.project_id) === projectId
    && !previewDocumentOrigin('generated', document)
    && ['operation_attachment', 'project_attachment'].includes(String(document.document_type))
    && (document.document_type === 'operation_attachment' && document.category_key == null || previewProjectDocumentCategoryAllowed(document.category_key))
    && (document.subcategory_key == null || previewProjectDocumentCategories.get(String(document.subcategory_key))?.parentKey === document.category_key
      && previewProjectDocumentCategoryAllowed(document.subcategory_key)))
    .map(document => ({
      id: `generated:${document.id}`, project_id: String(projectId), title: String(document.file_name), file_name: String(document.file_name),
      mime_type: String(document.mime_type || 'application/octet-stream'),
      category_label: previewProjectDocumentCategories.get(String(document.category_key))?.label || 'Opérations',
      subcategory_label: previewProjectDocumentCategories.get(String(document.subcategory_key))?.label || '',
      created_at: String(document.created_at), expires_on: document.expires_on ?? null,
    }));
  const imported = previewRows('project_documents').filter(document => !previewDeletedProjectDocuments.has(`project:${document.id}`) && Number(document.project_id) === projectId
    && document.is_folder === false && !previewDocumentOrigin('project', document) && previewProjectDocumentCategoryAllowed(document.category_key)
    && (document.subcategory_key == null || previewProjectDocumentCategories.get(String(document.subcategory_key))?.parentKey === document.category_key
      && previewProjectDocumentCategoryAllowed(document.subcategory_key)))
    .map(document => ({
      id: `project:${document.id}`, project_id: String(projectId),
      title: String(document.title || document.file_name || 'Document du projet'),
      file_name: String(document.file_name || document.title || 'Document du projet'),
      mime_type: String(document.mime_type || 'application/octet-stream'),
      category_label: previewProjectDocumentCategories.get(String(document.category_key))!.label,
      subcategory_label: previewProjectDocumentCategories.get(String(document.subcategory_key))?.label || '',
      created_at: String(document.created_at || document.source_modified_at), expires_on: null,
    }));
  return [...generated, ...imported].sort((first, second) => first.category_label.localeCompare(second.category_label, 'fr')
    || first.subcategory_label.localeCompare(second.subcategory_label, 'fr') || first.title.localeCompare(second.title, 'fr') || first.id.localeCompare(second.id));
}

function previewProjectDocumentSelectionRpc(functionName: string, args: Record<string, unknown>): PreviewResult {
  const key = typeof args.p_project_id === 'string' || typeof args.p_project_id === 'number' ? String(args.p_project_id) : '';
  const projectId = Number(key);
  if (!/^[1-9][0-9]*$/.test(key) || !Number.isSafeInteger(projectId)) {
    return { data: null, error: { code: '22023', message: 'Le projet sélectionné est invalide.' } };
  }
  const project = previewRows('projects').find(row => Number(row.id) === projectId);
  const singleDocument = functionName === 'set_project_sea_operation_document';
  const writing = singleDocument || functionName === 'set_project_sea_operation_documents';
  if (!project || writing && project.archived_at) {
    return { data: null, error: { code: '42501', message: 'La gestion des documents de ce projet est inaccessible.' } };
  }
  const documents = previewProjectOperationalDocumentCandidates(projectId);
  if (writing) {
    const ids = singleDocument ? [args.p_document_id] : args.p_document_ids;
    if (singleDocument && typeof args.p_selected !== 'boolean' || !Array.isArray(ids) || ids.length > 5000
      || ids.some(id => typeof id !== 'string' || !/^(generated|project):[1-9][0-9]{0,18}$/.test(id))) {
      return { data: null, error: { code: '22023', message: 'La sélection des documents est invalide.' } };
    }
    if (ids.some(id => !documents.some(document => document.id === id))) {
      return { data: null, error: { code: '42501', message: 'Un document sélectionné est inaccessible pour ce projet.' } };
    }
    const next = singleDocument ? new Set(previewProjectDocumentSelections.get(projectId)) : new Set<string>(ids);
    if (singleDocument) {
      if (args.p_selected) next.add(String(args.p_document_id));
      else next.delete(String(args.p_document_id));
    }
    previewProjectDocumentSelections.set(projectId, next);
  }
  const selected = previewProjectDocumentSelections.get(projectId);
  return { data: { configured: selected !== undefined, documents: documents.map(document => ({ ...document, selected: selected?.has(document.id) ?? false })) }, error: null };
}

/** Fleet edits are retained only in this demonstration module instance. */
function createPreviewVesselQuery(): object {
  const filters: Array<(row: Record<string, unknown>) => boolean> = [];
  let patch: Record<string, unknown> | null = null;
  let singleton = false;
  let cached: PreviewResult | null = null;
  const result = (): PreviewResult => {
    if (cached) return cached;
    const rows = previewRows('vessels').filter((row) => filters.every((matches) => matches(row)));
    if (patch) {
      const draft = patch.draft_m;
      const matrix = patch.weather_matrix;
      if (!filters.length || (draft != null && (typeof draft !== 'number' || !Number.isFinite(draft) || draft <= 0 || draft > 50))
        || (matrix != null && (!isVesselWeatherMatrix(matrix) || new TextEncoder().encode(JSON.stringify(matrix)).length > 32768))) {
        return cached = { data: null, error: { message: 'La modification du navire de démonstration est invalide.' } };
      }
      rows.forEach((row) => Object.assign(row, structuredClone(patch)));
    }
    if (singleton && rows.length !== 1) return cached = { data: null, error: { message: 'Navire de démonstration introuvable.' } };
    return cached = { data: structuredClone(singleton ? rows[0] : rows), error: null };
  };
  const query: object = new Proxy({}, {
    get(_target, property) {
      if (property === 'then') return (resolve: (value: PreviewResult) => unknown, reject?: (reason: unknown) => unknown) => Promise.resolve(result()).then(resolve, reject);
      if (property === 'update') return (values: Record<string, unknown>) => { patch = { ...values }; return query; };
      if (property === 'eq') return (key: string, value: unknown) => { filters.push((row) => row[key] === value); return query; };
      if (property === 'in') return (key: string, values: unknown[]) => { filters.push((row) => values.includes(row[key])); return query; };
      if (property === 'single' || property === 'maybeSingle') return () => { singleton = true; return query; };
      if (['insert', 'delete', 'upsert'].includes(String(property))) return () => createPreviewQuery({ data: null, error: PREVIEW_WRITE_ERROR });
      return () => query;
    },
  });
  return query;
}

function nextPreviewId(table: string, fallback: number): number {
  return Math.max(fallback, ...previewRows(table).map((row) => Number(row.id) || 0)) + 1;
}

function previewFleetCertificateCategoryTable(): object {
  const rows = previewRows('fleet_certificate_categories');
  return {
    select: () => createPreviewQuery({ data: structuredClone(rows), error: null }),
    insert: (values: Record<string, unknown>) => createPreviewQuery(
      savePreviewFleetCertificateCategory({ ...values, id: nextPreviewId('fleet_certificate_categories', 0) }),
    ),
    update: (values: Record<string, unknown>) => {
      const filters: Array<[string, unknown]> = [];
      const query = {
        eq: (key: string, value: unknown) => {
          filters.push([key, value]);
          return query;
        },
        select: () => {
          const row = rows.find((item) => filters.every(([key, value]) => item[key] === value));
          return createPreviewQuery(row
            ? savePreviewFleetCertificateCategory({ ...row, ...values }, row)
            : { data: null, error: { message: 'Catégorie introuvable.' } });
        },
      };
      return query;
    },
  };
}

function savePreviewFleetCertificateCategory(
  category: Record<string, unknown>,
  existing?: Record<string, unknown>,
): PreviewResult {
  const rows = previewRows('fleet_certificate_categories');
  const catalog = rows.filter((row) => row.company_id === category.company_id && row.vessel_type === category.vessel_type);
  const label = String(category.category_label ?? '').trim();
  if (!label || label.length > 160) return { data: null, error: { message: 'Renseignez un libellé de 160 caractères maximum.' } };
  if (catalog.some((row) => row !== existing && String(row.category_label).toLocaleLowerCase('fr') === label.toLocaleLowerCase('fr'))) {
    return { data: null, error: { code: '23505', message: 'Ce libellé existe déjà pour ce type de navire.' } };
  }
  if (category.parent_key != null && (category.parent_key === category.category_key || !catalog.some(
    (row) => row.category_key === category.parent_key && row.parent_key == null && (row.is_active || !category.is_active),
  ))) {
    return { data: null, error: { code: '23514', message: 'Sélectionnez une catégorie parente de premier niveau compatible.' } };
  }
  if (catalog.some((row) => row.parent_key === category.category_key && (category.parent_key != null || (!category.is_active && row.is_active)))) {
    return { data: null, error: { code: '23514', message: 'Déplacez ou archivez d’abord les sous-catégories associées.' } };
  }
  const savedRow = { ...category, category_label: label };
  if (existing) Object.assign(existing, savedRow);
  else rows.push(savedRow);
  return { data: savedRow, error: null };
}

function findPreviewFleetCertificateCategoryLabel(vessel: typeof PREVIEW_CERTIFICATE_VESSELS[number], key: string) {
  return previewRows('fleet_certificate_categories').find((category) => category.company_id === vessel.company_id
    && category.vessel_type === vessel.vessel_type && category.category_key === key && category.is_active)?.category_label;
}

function insertPreviewOutOfProject(values: Record<string, unknown>): PreviewResult {
  const row = {
    ...values,
    id: nextPreviewId('planning_projects', 9602),
    catalog_project_id: null,
    event_type: 'operation',
    source_label: PLANNING_OUT_OF_PROJECT_SOURCE,
  };
  previewRows('planning_projects').push(row);
  return { data: row, error: null };
}

function previewPlanningProjectsQuery(): object {
  const rows = previewRows('planning_projects');
  const query = createPreviewQuery({ data: rows, error: null });
  return new Proxy(query, {
    get(target, property, receiver) {
      if (property === 'insert') return (values: Record<string, unknown>) => values.source_label === PLANNING_OUT_OF_PROJECT_SOURCE
        ? createPreviewQuery(insertPreviewOutOfProject(values)) : query;
      if (property === 'update' || property === 'delete') return (values: Record<string, unknown>) => ({
        eq(field: string, id: number) {
          const index = rows.findIndex((row) => field === 'id' && row.id === id && row.source_label === PLANNING_OUT_OF_PROJECT_SOURCE);
          if (index < 0) return query;
          if (property === 'delete') {
            rows.splice(index, 1);
            return createPreviewQuery({ data: null, error: null });
          }
          return createPreviewQuery({ data: Object.assign(rows[index], values), error: null });
        },
      });
      return Reflect.get(target, property, receiver);
    },
  });
}

function previewPlanningOperationsQuery(): object {
  const excludedStatuses = new Set(['brouillon', 'draft', 'annulé', 'annule', 'annulée', 'annulee', 'cancelled', 'canceled']);
  const excludedProjectIds = new Set(previewRows('projects').filter((project) =>
    excludedStatuses.has(String(project.status ?? '').trim().toLowerCase()),
  ).map((project) => project.id));
  const data = previewRows('planning_projects').map((occurrence) => ({
    id: occurrence.id,
    catalog_project_id: occurrence.catalog_project_id,
    catalog_project_billing_excluded: excludedProjectIds.has(occurrence.catalog_project_id),
    title: occurrence.title,
    starts_on: occurrence.starts_on,
    ends_on: occurrence.ends_on,
    description: occurrence.description,
    client_name: occurrence.client_name,
    primary_vessel_id: occurrence.primary_vessel_id,
    primary_vessel_name: occurrence.primary_vessel_name,
    secondary_vessel_id: occurrence.secondary_vessel_id,
    secondary_vessel_name: occurrence.secondary_vessel_name,
    event_type: occurrence.event_type,
    responsible_name: occurrence.responsible_name,
    status: occurrence.status,
    cancelled_at: occurrence.cancelled_at,
    cancellation_reason: occurrence.cancellation_reason,
    source_label: occurrence.source_label,
    vessel_ids: [occurrence.primary_vessel_id, occurrence.secondary_vessel_id].filter(Boolean),
    vessel_names: [occurrence.primary_vessel_name, occurrence.secondary_vessel_name].filter(Boolean),
  }));
  return createPreviewQuery({ data, error: null }, true);
}

function savePreviewProjectWithLocation(args: Record<string, unknown>): PreviewResult {
  const projects = previewRows('projects');
  const contracts = previewRows('project_contracts');
  const existing = projects.find((row) => row.id === args.target_project_id);
  if (args.target_project_id != null && (!existing || existing.archived_at)) {
    return { data: null, error: { code: 'P0002', message: 'Projet de démonstration inaccessible.' } };
  }
  if (existing && args.target_expected_updated_at !== existing.updated_at) {
    return { data: null, error: { code: 'P0001', message: 'Le projet a été modifié par un autre utilisateur.' } };
  }
  const title = String(args.target_title ?? '').trim();
  if (!title) {
    return { data: null, error: { code: '22023', message: 'Le nom du projet est obligatoire.' } };
  }
  let plan;
  try { plan = parseProjectLocationPlan(args.target_location_plan); }
  catch { return { data: null, error: { code: '22023', message: 'La localisation du projet est invalide.' } }; }

  const id = Number(existing?.id) || nextPreviewId('projects', 9002);
  const client = previewRows('clients').find((row) => row.id === args.target_client_id);
  const primaryVessel = previewRows('vessels').find((row) => row.id === args.target_primary_vessel_id);
  const secondaryVessel = previewRows('vessels').find((row) => row.id === args.target_secondary_vessel_id);
  const existingContract = contracts.find((row) => row.project_id === id && !row.archived_at);
  const updatedAt = new Date(Math.max(Date.now(), (Date.parse(String(existing?.updated_at)) || 0) + 1)).toISOString();
  const project = {
    ...existing,
    id,
    project_code: existing?.project_code ?? `P${id - 8100}`,
    title,
    client_name: client?.name ?? null,
    primary_vessel_name: primaryVessel?.name ?? null,
    secondary_vessel_name: secondaryVessel?.name ?? null,
    source_label: existing?.source_label ?? 'seapilot-preview',
    archived_at: null,
    location_plan: plan,
    updated_at: updatedAt,
    ...Object.fromEntries([
      'client_id', 'primary_vessel_id', 'secondary_vessel_id', 'status', 'description',
      'starts_on', 'ends_on', 'delivery_at', 'redelivery_at', 'charter_starts_at',
      'charter_ends_at', 'delivery_port', 'redelivery_port', 'contract_type', 'operation_area',
      'is_rov_support', 'is_diving_support',
    ].map((field) => [field, args[`target_${field}`] ?? null])),
  };
  const contract = {
    ...existingContract,
    id: existingContract?.id ?? nextPreviewId('project_contracts', 0),
    project_id: id,
    supplytime_schema_version: 'supplytime-2017-v1',
    archived_at: null,
    ...Object.fromEntries([
      'owner_identity', 'vessel_assignment_limit', 'extension_count', 'extension_duration',
      'extension_unit', 'auto_extension_period', 'max_extension_days', 'mobilisation_fee',
      'demobilisation_fee', 'fee_currency', 'charter_hire', 'extension_hire', 'hire_currency',
      'hire_unit', 'max_audit_period',
    ].map((field) => [field, args[`target_${field}`] ?? null])),
    supplytime_data: structuredClone(args.target_supplytime_data ?? {}),
  };
  if (existing) Object.assign(existing, project);
  else projects.push(project);
  if (existingContract) Object.assign(existingContract, contract);
  else contracts.push(contract);

  return { data: project, error: null };
}

function previewVessel(vesselId: number): { id: number; name: string } {
  const stored = previewRows('vessels').find((row) => Number(row.id) === vesselId);
  if (stored) return { id: vesselId, name: String(stored.name || `Navire ${vesselId}`) };
  if (vesselId === 1) return { id: 1, name: 'GOURY' };
  return { id: vesselId, name: `Navire ${vesselId}` };
}

function schedulePreviewProject(args: Record<string, unknown>): PreviewResult {
  const project = previewRows('projects').find((row) => Number(row.id) === Number(args.target_project_id));
  if (!project) return { data: null, error: { message: 'Projet de démonstration introuvable.' } };
  const vessel = previewVessel(Number(args.target_primary_vessel_id));
  const startsOn = String(args.target_starts_on || '');
  const row = {
    id: nextPreviewId('planning_projects', 9602),
    catalog_project_id: Number(project.id),
    title: `${String(project.project_code || 'Projet')} - ${String(project.title || '')}`,
    starts_on: startsOn,
    ends_on: String(args.target_ends_on || startsOn),
    description: String(args.target_description || project.description || ''),
    client_name: String(project.client_name || ''),
    primary_vessel_id: vessel.id,
    primary_vessel_name: vessel.name,
    secondary_vessel_id: null,
    secondary_vessel_name: null,
    event_type: 'operation',
    responsible_name: null,
    status: String(args.target_status || 'A planifier'),
    charter_hire: args.target_charter_hire == null ? null : Number(args.target_charter_hire),
    hire_currency: String(args.target_hire_currency || '') || null,
    hire_unit: String(args.target_hire_unit || '') || null,
    source_label: 'seapilot-planning-preview',
    created_at: new Date().toISOString(),
  };
  PREVIEW_ROWS.planning_projects.push(row);
  return { data: [row], error: null };
}

function deletePreviewProjectOperation(args: Record<string, unknown>): PreviewResult {
  const occurrenceId = Number(args.target_occurrence_id);
  const projectId = Number(args.target_project_id);
  const occurrenceIndex = previewRows('planning_projects').findIndex(
    (row) => Number(row.id) === occurrenceId && Number(row.catalog_project_id) === projectId,
  );
  if (occurrenceIndex < 0) {
    return { data: null, error: { message: 'Opération de démonstration introuvable.' } };
  }

  PREVIEW_ROWS.planning_projects.splice(occurrenceIndex, 1);
  previewRows('project_generated_documents').forEach((document) => {
    if (Number(document.planning_occurrence_id) === occurrenceId) {
      document.planning_occurrence_id = null;
    }
  });
  return { data: [occurrenceId], error: null };
}

function qhsePreviewFailure(code: string, message: string): never {
  throw Object.assign(new Error(message), { code });
}

type PreviewObjective = typeof previewQhsePolicy.objectives[number];

function previewPolicyOwnerOptions() {
  const today = todayPlanningDate();
  return {
    people: previewRows('people').filter((row) => row.hired_on && String(row.hired_on) <= today && (!row.departed_on || String(row.departed_on) > today))
      .map((row) => ({ id: Number(row.id), label: `${row.first_name} ${row.last_name}` })),
    vessels: previewRows('vessels').filter((row) => row.active !== false && (!row.asset_kind || row.asset_kind === 'vessel'))
      .map((row) => ({ id: Number(row.id), label: String(row.name), length_overall: row.length_overall ?? null })),
  };
}

function previewOwners(objective: PreviewObjective): QhsePolicyAdditionalOwner[] {
  return [{ kind: objective.owner_kind ?? 'office', id: objective.owner_person_id ?? objective.owner_vessel_id,
    label: objective.owner_label }, ...objective.additional_owners];
}

const previewPilotLabel = (objective: PreviewObjective) => previewOwners(objective).map(({ label }) => label).filter(Boolean).join(' · ');
const ownerName = (value: string) => value.trim().toLocaleLowerCase('fr');
function samePilot(a: QhsePolicyAdditionalOwner, b: QhsePolicyAdditionalOwner) {
  return (a.id !== null && a.kind === b.kind && a.id === b.id) || ownerName(a.label) === ownerName(b.label);
}

function previewAdditionalOwners(value: unknown, objective: PreviewObjective, old?: PreviewObjective) {
  if (!Array.isArray(value)) qhsePreviewFailure('22023', 'Liste des pilotes invalide.');
  const [principal] = previewOwners(objective);
  const previous = old ? previewOwners(old) : [];
  const options = previewPolicyOwnerOptions();
  const owners: QhsePolicyAdditionalOwner[] = [];
  for (const item of value) {
    if (typeof item?.label !== 'string' || Object.keys(item).length !== 3 || !['person', 'vessel', 'office'].includes(item.kind)
      || (item.kind === 'office' ? item.id !== null : !Number.isSafeInteger(item.id) || item.id < 1)) {
      qhsePreviewFailure('22023', 'Pilote supplémentaire invalide.');
    }
    const { kind, id } = item;
    let label = item.label.trim();
    if (kind !== 'office') {
      const option = (kind === 'person' ? options.people : options.vessels).find((row) => row.id === id);
      const retained = previous.find((row) => row.kind === kind && row.id === id);
      label = option ? (kind === 'person' ? option.label : 'Équipages ' + option.label) : retained?.label ?? '';
    }
    const owner = { kind, id, label };
    if (!label || Array.from(label).length > 200 || samePilot(owner, principal) || owners.some((other) => samePilot(owner, other))) {
      qhsePreviewFailure('22023', 'Pilote supplémentaire inconnu ou en double.');
    }
    owners.push(owner);
  }
  return owners;
}

function previewQhsePolicyRpc(functionName: string, args: Record<string, unknown>, completeTask = false): PreviewResult | null {
  if (!functionName.startsWith('qhse_policy_')) return null;
  const text = (value: unknown, limit: number, required = false): string => {
    const result = String(value ?? '').trim();
    if ((required && !result) || result.length > limit) qhsePreviewFailure('22023', 'Saisie QHSE invalide.');
    return result;
  };
  const progress = (value: unknown): number => {
    const result = value === null || value === undefined || value === '' ? NaN : Number(value);
    if (!Number.isFinite(result) || result < 0 || result > 100
      || Math.abs(result * 100 - Math.round(result * 100)) > 1e-6) qhsePreviewFailure('22023', 'La progression doit être comprise entre 0 et 100, avec deux décimales au maximum.');
    // Validate the supplied value even when the last check completes this entry.
    return completeTask ? 100 : result;
  };
  const date = (value: unknown, optional = false): string | null => {
    if (optional && value == null) return null;
    const result = String(value ?? '');
    if (!isPlanningDate(result) || result < '1900-01-01' || result > '2100-12-31') qhsePreviewFailure('22023', 'Date QHSE invalide.');
    return result;
  };
  const expectedRevision = (revision: number): void => {
    if (args.p_expected_revision !== revision) qhsePreviewFailure('40001', 'Les données ont changé. Actualisez avant de réessayer.');
  };
  const process = (id: unknown) => {
    const result = previewQhsePolicy.processes.find((row) => row.id === id);
    if (!result) qhsePreviewFailure('42501', 'Axe stratégique de démonstration introuvable.');
    return result;
  };
  const objective = (id: unknown) => {
    const result = previewQhsePolicy.objectives.find((row) => row.id === id);
    if (!result) qhsePreviewFailure('42501', 'Objectif de démonstration introuvable.');
    return result;
  };
  const archiveFlag = (): boolean => {
    if (typeof args.p_archived !== 'boolean') qhsePreviewFailure('22023', 'État d’archivage invalide.');
    return args.p_archived;
  };
  const now = new Date().toISOString();
  try {
    if (functionName === 'qhse_policy_snapshot') {
      return { data: structuredClone({ ...previewQhsePolicy, processes: [...previewQhsePolicy.processes].sort((a, b) => a.position - b.position || a.name.localeCompare(b.name, 'fr') || a.id.localeCompare(b.id)), can_edit: true }), error: null };
    }
    if (functionName === 'qhse_policy_owner_options') {
      return { data: previewPolicyOwnerOptions(), error: null };
    }
    if (functionName === 'qhse_policy_prepare_attachments') {
      const existing = objective(args.p_objective_id);
      if (existing.archived || process(existing.process_id).archived) qhsePreviewFailure('22023', 'Objectif archivé.');
      if (!Array.isArray(args.p_files) || args.p_files.length < 1 || args.p_files.length > 10) qhsePreviewFailure('22023', 'Pièces jointes invalides.');
      const files = args.p_files.map((file: Record<string, unknown>) => {
        const fileName = text(file.file_name, 200, true);
        const mimeType = QHSE_POLICY_ATTACHMENT_MIME_TYPES[fileName.split('.').at(-1)?.toLowerCase() || ''];
        const sizeBytes = Number(file.size_bytes);
        if (!mimeType || mimeType !== file.mime_type || Array.from(fileName).some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127 || character === '/' || character === '\\') || !Number.isSafeInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > 26214400) qhsePreviewFailure('22023', 'Pièces jointes invalides.');
        const id = crypto.randomUUID();
        const path = `1/${existing.id}/${id}.${fileName.split('.').at(-1)!.toLowerCase()}`;
        return { id, objectiveId: existing.id, path, fileName, mimeType, sizeBytes, createdAt: Date.now(), finalized: false };
      });
      files.forEach((file) => previewQhseUploads.set(file.id, file));
      return { data: files.map((file) => ({ id: file.id, storage_path: file.path, file_name: file.fileName, mime_type: file.mimeType, size_bytes: file.sizeBytes })), error: null };
    }
    if (functionName === 'qhse_policy_save_process') {
      const existing = args.p_id == null ? null : process(args.p_id);
      if (existing) expectedRevision(existing.revision);
      else if (args.p_expected_revision != null) qhsePreviewFailure('40001', 'Les données ont changé. Actualisez avant de réessayer.');
      if (existing?.archived) qhsePreviewFailure('22023', 'Un axe stratégique archivé ne peut pas être modifié.');
      const name = text(args.p_name, 200, true);
      const description = text(args.p_description, 5000);
      const position = Number(args.p_position);
      if (args.p_position == null || !Number.isInteger(position) || position < 0 || position > 100000) qhsePreviewFailure('22023', 'Position de l’axe stratégique invalide.');
      const iconKey = args.p_icon_key == null ? existing?.icon_key ?? 'general' : normalizeQhsePolicyAxisIconKey(args.p_icon_key);
      if (args.p_icon_key != null && iconKey !== args.p_icon_key) qhsePreviewFailure('22023', 'Icône de l’axe stratégique invalide.');
      if (!existing?.archived && previewQhsePolicy.processes.some((row) => row.id !== existing?.id && !row.archived && row.name.toLocaleLowerCase('fr') === name.toLocaleLowerCase('fr'))) qhsePreviewFailure('23505', 'Un axe stratégique actif porte déjà ce nom.');
      if (existing) Object.assign(existing, { name, description, position, icon_key: iconKey, revision: existing.revision + 1, updated_at: now });
      else previewQhsePolicy.processes.push({ id: crypto.randomUUID(), name, description, position, icon_key: iconKey, archived: false, revision: 1, updated_at: now });
      return { data: existing?.id ?? previewQhsePolicy.processes.at(-1)!.id, error: null };
    }
    if (functionName === 'qhse_policy_reorder_processes') {
      if (!Array.isArray(args.p_processes) || args.p_processes.length > 100001) qhsePreviewFailure('22023', 'Liste complète des axes invalide.');
      const seen = new Set<string>();
      const requested = args.p_processes.map((item: unknown) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) qhsePreviewFailure('22023', 'Ordre des axes invalide.');
        const row = item as Record<string, unknown>;
        if (!isQhsePolicyId(row.id) || seen.has(row.id.toLowerCase()) || typeof row.revision !== 'number' || !Number.isSafeInteger(row.revision) || row.revision < 1 || row.revision > 2147483647) qhsePreviewFailure('22023', 'Ordre des axes invalide.');
        seen.add(row.id.toLowerCase());
        const existing = process(row.id);
        return { existing, revision: row.revision };
      });
      if (requested.length !== previewQhsePolicy.processes.length) qhsePreviewFailure('22023', 'Incluez tous les axes, y compris les archives.');
      if (requested.some((row) => row.revision !== row.existing.revision)) qhsePreviewFailure('40001', 'Les données ont changé. Actualisez avant de réessayer.');
      requested.forEach(({ existing }, position) => Object.assign(existing, { position, revision: existing.revision + 1, updated_at: now }));
      return { data: null, error: null };
    }
    if (functionName === 'qhse_policy_delete_process') {
      const source = process(args.p_id);
      expectedRevision(source.revision);
      const objectives = previewQhsePolicy.objectives.filter((row) => row.process_id === source.id);
      if ((objectives.length && args.p_transfer_to == null) || (args.p_transfer_to == null && args.p_transfer_expected_revision != null)
        || args.p_transfer_to === source.id) qhsePreviewFailure('22023', 'Transférez les objectifs vers un autre axe actif.');
      const destination = args.p_transfer_to == null ? null : process(args.p_transfer_to);
      if (destination && destination.revision !== args.p_transfer_expected_revision) qhsePreviewFailure('40001', 'Les données ont changé. Actualisez avant de réessayer.');
      if (destination?.archived) qhsePreviewFailure('22023', 'La destination doit être active.');
      if (objectives.length && destination) {
        objectives.forEach((row) => Object.assign(row, { process_id: destination.id, revision: row.revision + 1, updated_at: now }));
        Object.assign(destination, { revision: destination.revision + 1, updated_at: now });
      }
      previewQhsePolicy.processes = previewQhsePolicy.processes.filter((row) => row.id !== source.id);
      return { data: null, error: null };
    }
    if (functionName === 'qhse_policy_archive_process') {
      const existing = process(args.p_id);
      expectedRevision(existing.revision);
      const archived = archiveFlag();
      if (!archived && previewQhsePolicy.processes.some((row) => row.id !== existing.id && !row.archived && row.name.toLocaleLowerCase('fr') === existing.name.toLocaleLowerCase('fr'))) qhsePreviewFailure('23505', 'Un axe stratégique actif porte déjà ce nom.');
      Object.assign(existing, { archived, revision: existing.revision + 1, updated_at: now });
      return { data: null, error: null };
    }
    if (functionName === 'qhse_policy_save_objective' || functionName === 'qhse_policy_save_objective_indicator'
      || functionName === 'qhse_policy_save_objective_indicators') {
      const existing = args.p_id == null ? null : objective(args.p_id);
      let indicatorIds = existing?.indicator_ids ?? [];
      if (functionName === 'qhse_policy_save_objective_indicator') {
        const id = args.p_indicator_id;
        if (id !== null && !isQhsePolicyIndicatorId(id)) qhsePreviewFailure('23514', 'Indicateur invalide.');
        indicatorIds = id === null ? [] : [id];
      } else if (functionName === 'qhse_policy_save_objective_indicators') {
        const ids = args.p_indicator_ids;
        if (!Array.isArray(ids) || !ids.every(isQhsePolicyIndicatorId) || new Set(ids).size !== ids.length) {
          qhsePreviewFailure('22023', 'Liste d’indicateurs invalide.');
        }
        indicatorIds = [...ids];
      }
      const links = { indicator_id: indicatorIds[0] ?? null, indicator_ids: indicatorIds };
      if (existing) expectedRevision(existing.revision);
      else if (args.p_expected_revision != null) qhsePreviewFailure('40001', 'Les données ont changé. Actualisez avant de réessayer.');
      const selectedProcess = process(args.p_process_id);
      if (selectedProcess.archived || existing?.archived) qhsePreviewFailure('22023', 'Un axe stratégique ou objectif archivé ne peut pas être modifié.');
      if (existing && args.p_initial_progress != null) qhsePreviewFailure('22023', 'La progression se modifie uniquement dans l’historique.');
      const title = text(args.p_title, 250, true);
      const description = text(args.p_description, 10000);
      let ownerKind = (args.p_owner_kind ?? null) as QhsePolicyOwnerKind;
      let ownerPersonId = args.p_owner_person_id == null ? null : Number(args.p_owner_person_id);
      let ownerVesselId = args.p_owner_vessel_id == null ? null : Number(args.p_owner_vessel_id);
      let ownerLabel = text(args.p_owner_label, 200);
      if (ownerKind === null && existing && ownerPersonId === null && ownerVesselId === null) {
        ownerKind = existing.owner_kind; ownerPersonId = existing.owner_person_id; ownerVesselId = existing.owner_vessel_id; ownerLabel = existing.owner_label;
      } else if (existing && (ownerKind === 'person' || ownerKind === 'vessel') && ownerKind === existing.owner_kind && ownerPersonId === existing.owner_person_id && ownerVesselId === existing.owner_vessel_id) ownerLabel = existing.owner_label;
      else if (ownerKind === 'person' && ownerPersonId !== null && ownerVesselId === null) {
        const person = previewRows('people').find((row) => Number(row.id) === ownerPersonId && row.hired_on && String(row.hired_on) <= todayPlanningDate() && (!row.departed_on || String(row.departed_on) > todayPlanningDate()));
        if (!person) qhsePreviewFailure('22023', 'Personnel en poste invalide.');
        ownerLabel = `${person.first_name} ${person.last_name}`;
      } else if (ownerKind === 'vessel' && ownerPersonId === null && ownerVesselId !== null) {
        const vessel = previewRows('vessels').find((row) => Number(row.id) === ownerVesselId && row.active !== false && (!row.asset_kind || row.asset_kind === 'vessel'));
        if (!vessel) qhsePreviewFailure('22023', 'Navire invalide.');
        ownerLabel = `Équipages ${vessel.name}`;
      } else if (ownerKind === 'office' && ownerPersonId === null && ownerVesselId === null && ownerLabel) { /* validated bureau */ }
      else qhsePreviewFailure('22023', 'Responsable requis.');
      const dueOn = date(args.p_due_on, true);
      const initialProgress = existing ? existing.progress : progress(args.p_initial_progress);
      if (existing) {
        Object.assign(existing, { process_id: selectedProcess.id, title, description, ...links, owner_label: ownerLabel, owner_kind: ownerKind, owner_person_id: ownerPersonId, owner_vessel_id: ownerVesselId, due_on: dueOn, revision: existing.revision + 1, updated_at: now });
        const [principal] = previewOwners(existing);
        existing.additional_owners = existing.additional_owners.filter((owner) => !samePilot(owner, principal));
      } else {
        const id = crypto.randomUUID();
        previewQhsePolicy.objectives.push({ id, process_id: selectedProcess.id, title, description, ...links, owner_label: ownerLabel, owner_kind: ownerKind, owner_person_id: ownerPersonId, owner_vessel_id: ownerVesselId,
          additional_owners: [], due_on: dueOn, progress: initialProgress, archived: false, revision: 1, created_at: now, updated_at: now });
        previewQhsePolicy.updates.push({ id: crypto.randomUUID(), objective_id: id, kind: 'initial', progress: initialProgress,
          occurred_on: todayQhsePolicyDate(), note: 'État initial', actor_name: 'Administrateur Démonstration', owner_label: ownerLabel, created_at: now });
      }
      return { data: existing?.id ?? previewQhsePolicy.objectives.at(-1)!.id, error: null };
    }
    if (functionName === 'qhse_policy_archive_objective') {
      const existing = objective(args.p_id);
      expectedRevision(existing.revision);
      const archived = archiveFlag();
      Object.assign(existing, { archived, revision: existing.revision + 1, updated_at: now });
      return { data: null, error: null };
    }
    if (functionName === 'qhse_policy_add_objective_update' || functionName === 'qhse_policy_add_objective_update_with_attachments') {
      const existing = objective(args.p_objective_id);
      expectedRevision(existing.revision);
      if (existing.archived || process(existing.process_id).archived) qhsePreviewFailure('22023', 'Un processus ou objectif archivé ne peut pas être suivi.');
      const currentProgress = progress(args.p_progress);
      const occurredOn = date(args.p_occurred_on)!;
      const note = text(args.p_note, 10000, true);
      if (occurredOn > todayQhsePolicyDate()) qhsePreviewFailure('22023', 'La date de suivi ne peut pas être future.');
      const uploadIds = functionName.endsWith('_with_attachments') ? args.p_upload_ids : [];
      if (!Array.isArray(uploadIds) || uploadIds.length > 10 || new Set(uploadIds).size !== uploadIds.length) qhsePreviewFailure('22023', 'Pièces jointes invalides.');
      const uploads = uploadIds.map((id) => {
        const upload = previewQhseUploads.get(String(id));
        if (!upload || upload.finalized || upload.objectiveId !== existing.id || !upload.blob || upload.blob.size !== upload.sizeBytes || upload.createdAt <= Date.now() - 86400000) qhsePreviewFailure('22023', 'Transfert absent ou invalide.');
        return upload;
      });
      const id = crypto.randomUUID();
      previewQhsePolicy.updates.push({ id, objective_id: existing.id, kind: 'progress', progress: currentProgress,
        occurred_on: occurredOn, note, actor_name: 'Administrateur Démonstration', owner_label: previewPilotLabel(existing), created_at: now });
      uploads.forEach((upload) => {
        previewQhsePolicy.attachments.push({ id: upload.id, objective_id: existing.id, update_id: id, file_name: upload.fileName, mime_type: upload.mimeType, size_bytes: upload.sizeBytes, storage_bucket: 'qhse-policy-attachments', storage_path: upload.path, created_at: now });
        upload.finalized = true;
      });
      Object.assign(existing, { progress: currentProgress, revision: existing.revision + 1, updated_at: now });
      return { data: id, error: null };
    }
    if (functionName === 'qhse_policy_save_settings') {
      expectedRevision(previewQhsePolicy.settings.revision);
      const publicationId = args.p_publication_id == null ? null : Number(args.p_publication_id);
      const documentUrl = text(args.p_document_url, 500);
      if (documentUrl) qhsePreviewFailure('22023', 'Choisissez un PDF publié.');
      if (publicationId !== null && (documentUrl || !previewRows('published_procedures').some((row) => Number(row.id) === publicationId
        && row.status === 'published'
        && String(row.mime_type).toLowerCase() === 'application/pdf' && String(row.file_name).toLowerCase().endsWith('.pdf')
        && ((row.google_drive_path != null && row.drive_sha256 != null)
          || (row.storage_bucket === 'procedure-documents' && String(row.storage_path).startsWith('published/')))))) qhsePreviewFailure('22023', 'Choisissez une politique publiée du chapitre 02 ou un lien Google Drive.');
      Object.assign(previewQhsePolicy.settings, { publication_id: publicationId, document_url: documentUrl,
        revision: previewQhsePolicy.settings.revision + 1, updated_at: now });
      return { data: null, error: null };
    }
    return { data: null, error: PREVIEW_WRITE_ERROR };
  } catch (error) {
    const failure = error as Error & { code?: string };
    return { data: null, error: { code: failure.code ?? '22023', message: failure.message } };
  }
}

function completePreviewMaturity(config: KpiMaturity, objectiveId?: string): KpiMaturity {
  const activeAxes = new Set(previewQhsePolicy.processes.filter((axis) => !axis.archived).map((axis) => axis.id));
  const objectives = new Map(previewQhsePolicy.objectives
    .filter((row) => !row.archived && activeAxes.has(row.process_id) && (!objectiveId || row.id === objectiveId))
    .map((row) => [row.id, row.progress]));
  const tasks = config.tasks.map((task) => task.objectiveId
    ? completeMaturityTask(task, objectives.get(task.objectiveId.toLowerCase())) : task);
  return tasks.some((task, i) => task !== config.tasks[i]) ? { ...config, tasks } : config;
}

function previewMaturityObjectives(config: KpiMaturity, current: KpiMaturity | null, drafts: unknown, campaignDate: string | null): PreviewResult['error'] {
  if (!Array.isArray(drafts)) return { code: '22023', message: 'Liste d’objectifs invalide.' };
  const tasks = new Map(config.tasks.map((task) => [task.id, task]));
  const previous = new Map(current?.tasks.map((task) => [task.id, task]));
  const { objectives, updates, processes, attachments } = previewQhsePolicy;
  const completed = new Set<string>();
  const pending: PreviewObjective[] = [];
  for (const task of config.tasks) {
    const old = previous.get(task.id);
    if (campaignDate && newlyCompletedTask(task, old)) completed.add(task.id);
    if (!task.objectiveId) continue;
    const objective = objectives.find((row) => row.id === task.objectiveId?.toLowerCase());
    const axis = processes.find((row) => row.id === objective?.process_id);
    if (!objective || !axis || ((objective.archived || axis.archived)
      && (old?.objectiveId !== task.objectiveId || old.processId !== task.processId))) {
      return { code: '22023', message: 'Objectif inconnu ou archivé.' };
    }
    if (completed.has(task.id) && !objective.archived && !axis.archived) pending.push(objective);
  }
  if (!drafts.length && !pending.length) return null;
  const fields = new Set(['taskId', 'processId', 'title', 'description', 'ownerLabel', 'ownerKind', 'ownerPersonId',
    'ownerVesselId', 'dueOn', 'initialProgress', 'indicatorId', 'indicatorIds', 'id', 'expectedRevision', 'followup', 'additionalOwners']);
  const seen = new Set<string>();
  const before = { objectives: structuredClone(objectives), updates: updates.length, attachments: attachments.length };
  try {
    for (const draft of drafts) {
      if (typeof draft?.taskId !== 'string' || seen.has(draft.taskId) || typeof draft.title !== 'string'
        || !isQhsePolicyId(draft.processId) || Object.keys(draft).some((key) => !fields.has(key))
        || (draft.indicatorIds !== undefined && draft.indicatorId !== undefined)
        || ['ownerLabel', 'description', 'dueOn', 'indicatorId'].some((key) => draft[key] != null && typeof draft[key] !== 'string')
        || ['ownerPersonId', 'ownerVesselId'].some((key) => draft[key] != null && !Number.isSafeInteger(draft[key]))) {
        qhsePreviewFailure('22023', 'Objectif de maturité invalide.');
      }
      seen.add(draft.taskId);
      const task = tasks.get(draft.taskId);
      if (!task?.task.trim()) qhsePreviewFailure('22023', 'Tâche absente.');
      const old = previous.get(task.id);
      const editing = Object.hasOwn(draft, 'id');
      const priorObjective = editing ? before.objectives.find((row) => row.id === task.objectiveId?.toLowerCase()) : undefined;
      if (editing) {
        if (!isQhsePolicyId(draft.id) || draft.id !== task.objectiveId || !priorObjective || priorObjective.archived
          || processes.find((row) => row.id === priorObjective.process_id)?.archived
          || !Number.isSafeInteger(draft.expectedRevision) || draft.expectedRevision < 1 || draft.initialProgress !== null
          || (draft.ownerKind !== null && typeof draft.ownerKind !== 'string')) {
          qhsePreviewFailure('22023', 'Objectif de maturité à modifier invalide.');
        }
      } else if (task.objectiveId || old?.objectiveId || typeof draft.initialProgress !== 'number'
        || typeof draft.ownerKind !== 'string' || 'expectedRevision' in draft || 'followup' in draft) {
        qhsePreviewFailure('22023', 'Tâche déjà liée ou création invalide.');
      }
      // JSON serialization drops undefined. Legacy null and an empty list both clear the links.
      const ids = draft.indicatorIds !== undefined ? draft.indicatorIds
        : draft.indicatorId === undefined ? undefined : draft.indicatorId === null ? [] : [draft.indicatorId];
      const rpc = ids === undefined ? 'qhse_policy_save_objective' : 'qhse_policy_save_objective_indicators';
      const saved = previewQhsePolicyRpc(rpc, {
        p_id: editing ? draft.id.toLowerCase() : null, p_expected_revision: draft.expectedRevision,
        p_process_id: draft.processId.toLowerCase(), p_title: draft.title, p_description: draft.description,
        p_owner_label: draft.ownerLabel, p_owner_kind: draft.ownerKind, p_owner_person_id: draft.ownerPersonId,
        p_owner_vessel_id: draft.ownerVesselId, p_due_on: draft.dueOn, p_initial_progress: draft.initialProgress,
        p_indicator_ids: ids,
      }, completed.has(task.id));
      if (saved?.error) throw saved.error;
      const objective = objectives.find((row) => row.id === saved?.data);
      if (!objective) qhsePreviewFailure('22023', 'Enregistrement de l’objectif impossible.');
      if ('additionalOwners' in draft) {
        objective.additional_owners = previewAdditionalOwners(draft.additionalOwners, objective, priorObjective);
      }
      if ('followup' in draft) {
        const followup = draft.followup;
        if (typeof followup?.progress !== 'number' || typeof followup.occurredOn !== 'string' || typeof followup.note !== 'string'
          || !Array.isArray(followup.uploadIds) || !followup.uploadIds.every(isQhsePolicyId) || Object.keys(followup).length !== 4) {
          qhsePreviewFailure('22023', 'Suivi de maturité invalide.');
        }
        const update = previewQhsePolicyRpc('qhse_policy_add_objective_update_with_attachments', {
          p_objective_id: objective.id, p_expected_revision: objective.revision, p_progress: followup.progress,
          p_occurred_on: followup.occurredOn, p_note: followup.note, p_upload_ids: followup.uploadIds,
        }, completed.has(task.id));
        if (update?.error) throw update.error;
      }
      const original = old && Array.from(old.task).length > 250 ? old.task : task.task;
      task.task = Array.from(original).length > 250 ? original : objective.title;
      task.objectiveId = objective.id;
      task.pilot = previewPilotLabel(objective);
    }
    // Explicit follow-ups above have already updated the objective and its history.
    for (const objective of pending) {
      if (objective.progress === 100) continue;
      const update = previewQhsePolicyRpc('qhse_policy_add_objective_update', {
        p_objective_id: objective.id, p_expected_revision: objective.revision, p_progress: 100,
        p_occurred_on: campaignDate, p_note: 'Tous les niveaux visés de la tâche sont réalisés.',
      });
      if (update?.error) throw update.error;
    }
    return null;
  } catch (reason) {
    // The policy RPCs above are synchronous. Release only uploads finalized in
    // this transaction so a failed batch can be corrected and retried.
    for (const file of attachments.slice(before.attachments)) {
      const upload = previewQhseUploads.get(file.id);
      if (upload) upload.finalized = false;
    }
    attachments.length = before.attachments;
    previewQhsePolicy.objectives = before.objectives;
    updates.length = before.updates;
    const error = reason as Error & { code?: string };
    return { code: error.code ?? '22023', message: error.message };
  }
}

const previewVesselFixes = new Map<number, Record<string, unknown>>();

function previewRpc(functionName: string, args: Record<string, unknown> = {}): object {
  if (['get_vessel_gear', 'save_vessel_gear', 'read_vessel_gear_file'].includes(functionName)) {
    const id = Number(args.p_vessel_id);
    if (!previewRows('vessels').some(row => Number(row.id) === id && (!row.asset_kind || row.asset_kind === 'vessel'))) {
      return createPreviewQuery({ data: null, error: PREVIEW_WRITE_ERROR });
    }
    if (functionName === 'read_vessel_gear_file') {
      const path = String(args.p_path);
      return createPreviewQuery({ data: path.startsWith(id + '/') ? previewGearFiles.get(path) ?? null : null, error: null });
    }
    const current = previewVesselGear.get(id) ?? emptyVesselGearForm();
    if (functionName === 'get_vessel_gear') return createPreviewQuery({ data: structuredClone(current), error: null });
    const form = structuredClone(args.p_form as VesselGearForm);
    if (current.revision !== form.revision) {
      return createPreviewQuery({ data: null, error: { code: 'PT409', message: 'VESSEL_GEAR_CONFLICT' } });
    }
    const files = args.p_files as Partial<Record<'profile' | 'plan' | 'loadChart', string>> & { manuals?: Record<string, string> };
    for (const key of ['profile', 'plan', 'loadChart'] as const) {
      const file = files[key];
      if (!file) continue;
      const path = id + '/' + crypto.randomUUID() + (key === 'loadChart' ? '.pdf' : file.startsWith('/9j/') ? '.jpg' : '.png');
      previewGearFiles.set(path, file);
      form[`${key}Path`] = path;
    }
    for (const [key, file] of Object.entries(files.manuals ?? {})) {
      const path = id + '/' + crypto.randomUUID() + '.pdf';
      const entry = form.entries.find(item => item.id === key);
      if (key === 'davit') form.davitManualPath = path;
      else if (entry) entry.manualPath = path;
      else return createPreviewQuery({ data: null, error: PREVIEW_WRITE_ERROR });
      previewGearFiles.set(path, file);
    }
    form.revision++;
    previewVesselGear.set(id, form);
    return createPreviewQuery({ data: structuredClone(form), error: null });
  }
  if (['home_vessel_equipment', 'home_set_equipment_sfi', 'home_place_line', 'home_add_equipment_file', 'home_read_equipment_file'].includes(functionName)) {
    return import('../home/vessels/equipment/equipmentPreview').then(({ previewEquipmentRpc }) =>
      previewEquipmentRpc(previewSupabaseClient, functionName, args, previewVesselGear.get(Number(args.p_vessel_id))));
  }
  if (functionName === 'radar_safety_scores') {
    // The demonstration ledger has exposure on GOURY only and no lost-time injuries.
    const today = todayPlanningDate();
    const ids = Array.isArray(args.target_vessel_ids) ? args.target_vessel_ids : [];
    const data: Record<string, { tfScore: number; tgScore: number }> = {};
    for (const row of previewRows('hse_exposure_hours')) {
      const date = String(row.exposure_date);
      if (!date.startsWith(today.slice(0, 4)) || date > today || !(Number(row.exposure_seconds) > 0)) continue;
      data.scope = { tfScore: 100, tgScore: 100 };
      if (ids.includes(row.vessel_id)) data[String(row.vessel_id)] = data.scope;
    }
    return createPreviewQuery({ data, error: null });
  }
  if (functionName === 'working_time_coverage_alerts') {
    const data = previewRows('working_time_calculation_windows').filter(row =>
      !row.is_compliant && String(row.local_window_end_date) >= String(args.p_starts_on)
      && String(row.local_window_end_date) <= String(args.p_ends_on)
      && (!Array.isArray(args.p_person_ids) || args.p_person_ids.includes(row.person_id)));
    return createPreviewQuery({ data, error: null });
  }
  if (functionName === 'home_vessel_schedule') {
    const today = todayPlanningDate();
    const data = Array.isArray(args.p_vessel_ids) && args.p_vessel_ids.includes(1)
      ? Array.from({ length: 5 }, (_, i) => ({ day: addPlanningDays(today, i), vessel_id: 1, project_code: 'P144',
        project_name: 'Parc éolien de Dieppe – Le Tréport', latitude: 50.149727, longitude: 1.128467 })) : [];
    return createPreviewQuery({ data, error: null });
  }
  if (functionName === 'sea_operation_latest_route') {
    const data = args.p_vessel_id === 1 ? [{ vessel_id: 1, latitude: 50.06936, longitude: 1.11585, point_number: '2',
      eta: addPlanningDays(todayPlanningDate(), -1) + 'T09:30' }] : [];
    return createPreviewQuery({ data, error: null });
  }
  if (functionName === 'port_call_projects') {
    const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' }).format(new Date());
    return createPreviewQuery({ data: [{ id: 99, label: 'P144 - Parc éolien', starts_on: day, ends_on: day,
      vessels: [{ id: 1, name: 'GOURY', phone: '', email: '' }], departure_port: '', arrival_port: '' }], error: null });
  }
  if (functionName === 'sea_operation_vessel_positions_with_gps' || functionName === 'sea_operation_vessel_positions_with_ais'
    || functionName === 'sea_operation_vessel_positions') {
    const ids = [...PREVIEW_CERTIFICATE_VESSELS.map(row => row.id), 14];
    const sample = (id: number) => {
      if (functionName === 'sea_operation_vessel_positions_with_gps' && id === 351) {
        return { gps_latitude: 49.65, gps_longitude: -1.622, gps_observed_at: new Date(Date.now() - 70_000).toISOString() };
      }
      if (functionName === 'sea_operation_vessel_positions' || (id !== 1 && id !== 5)) return {};
      return { ais_mmsi: id === 1 ? '228467700' : '228505800', ais_provider: 'shiptrail',
        ais_latitude: id === 1 ? 50.135 : 49.49, ais_longitude: id === 1 ? 1.13 : 0.1,
        ais_observed_at: new Date(Date.now() - (id === 1 ? 6 : 9 * 24 * 60) * 60_000).toISOString() };
    };
    return createPreviewQuery({ data: ids.filter(id => Array.isArray(args.p_vessel_ids) && args.p_vessel_ids.includes(id))
      .map(id => ({ ...sample(id), ...(previewVesselFixes.get(id) ?? { vessel_id: id, latitude: null, longitude: null,
        changed_at: null, version: 0, can_edit: true }) })), error: null });
  }
  if (functionName === 'sea_operation_save_vessel_position') {
    const id = Number(args.p_vessel_id);
    const version = Number(previewVesselFixes.get(id)?.version ?? 0);
    if (version !== args.p_expected_version) return createPreviewQuery({ data: [], error: { code: '40001', message: 'Position modifiée.' } });
    const row = { vessel_id: id, version: version + 1, latitude: args.p_latitude, longitude: args.p_longitude,
      changed_at: new Date().toISOString(), can_edit: true };
    previewVesselFixes.set(id, row);
    return createPreviewQuery({ data: [row], error: null });
  }
  if (functionName === 'home_vessel_dpr_arrivals') {
    // Isolated demonstration of the dashboard RPC, using its own vessel IDs.
    const ports: Record<string, string> = {
      LANDEMER: 'Port du Havre', 'LE ROZEL': 'Port de Brest', SUROIT: 'Port de Cherbourg',
      'HIRONDELLE DE LA MANCHE': 'Port de Caen-Ouistreham',
    };
    const data = PREVIEW_CERTIFICATE_VESSELS.filter(row => ports[row.name] && Array.isArray(args.p_vessel_ids)
      && args.p_vessel_ids.includes(row.id)).map(row => ({
      vessel_id: row.id, port_name: ports[row.name], report_date: '2026-09-12',
    }));
    return createPreviewQuery({ data, error: null });
  }
  if (functionName === 'home_vessel_roster') {
    // Isolated four-person duty example for the GOURY scene.
    const duties = new Map([[9301, 'Capitaine'], [9302, '2nd Capitaine'], [9303, 'Chef mécanicien'], [9304, 'Matelot']]);
    const gouryCrew = previewRows('people').filter(p => p.active && duties.has(Number(p.id))).map(p => ({
      personId: p.id, name: [p.first_name, p.last_name].join(' '),
      functionLabel: duties.get(Number(p.id)), canOpenHours: true, canOpenHr: true,
    }));
    // Keep the vessel IDs used by the demo certificate, permit and QHSE records.
    // Tender 1 (fleet item 14) has no certificate fixture.
    const data = [...PREVIEW_CERTIFICATE_VESSELS, { id: 14, name: 'BBTM TENDER 1', overall_length_m: '4.20 m' }]
      .map(({ id, name, overall_length_m }) => ({ id, name, length_overall: overall_length_m, crew: id === 1 ? gouryCrew : [] }));
    return previewHomeRegisterIds().then(index => ({
      data: data.map(row => ({ ...row, demoRegisterIds: index.get(fleetCatalogName(row.name)) })), error: null,
    }));
  }
  if (functionName === 'vessel_radar_scores') {
    // The isolated demo has no SQL server. Project its fictional all-crew
    // fixtures through the same score-only contract, never a live client.
    return import('./previewVesselRadar').then(({ previewVesselRadar }) =>
      previewVesselRadar(previewSupabaseClient, args.target_vessel_ids));
  }
  const employmentResult = employmentContractPreview.rpc(functionName, args);
  if (employmentResult) return createPreviewQuery(employmentResult);
  const qhseResult = qhseEventsPreview.rpc(functionName, args);
  if (qhseResult) return createPreviewQuery(qhseResult);
  const performanceResult = performancePreviewRpc(functionName, args);
  if (performanceResult) return performanceResult;
  if (functionName === 'projects_document_deletion_snapshot' || functionName === 'projects_delete_document') {
    if (isSeaOperationPreviewProject(args.target_project_id)) return createPreviewQuery(seaOperationPreviewRpc(functionName, args));
    const failure = (code: string, message: string) => createPreviewQuery({ data: null, error: { code, message } });
    const projectId = Number(args.target_project_id);
    const project = previewRows('projects').find(row => Number(row.id) === projectId);
    const match = typeof args.target_document_id === 'string' ? /^(generated|project|contract):([1-9][0-9]{0,18})$/.exec(args.target_document_id) : null;
    if (!Number.isSafeInteger(projectId) || !project || project.archived_at || !match) return failure('42501', 'Le document du projet est inaccessible.');
    const documentId = String(args.target_document_id);
    const document = previewRows(previewDocumentTables[match[1]]).find(row => String(row.id) === match[2] && Number(row.project_id) === projectId && !row.is_folder);
    if (!document) return failure('42501', 'Le document du projet est inaccessible.');
    const text = (value: unknown) => typeof value === 'string' ? value.trim() || null : null;
    const expected = { file_name: text(document.file_name) || text(document.title) || 'Document sans nom', category_key: text(document.category_key),
      subcategory_key: text(document.subcategory_key), storage_bucket: text(document.storage_bucket), storage_path: text(document.storage_path),
      source_url: text(match[1] === 'generated' ? document.sharepoint_web_url : document.file_url),
      file_size_bytes: typeof document.file_size_bytes === 'number' ? document.file_size_bytes : null,
      modified_at: text(match[1] === 'generated' ? document.created_at : document.source_modified_at) };
    const tombstone = previewDeletedProjectDocuments.get(documentId);
    if (functionName === 'projects_document_deletion_snapshot') return tombstone ? failure('42501', 'Ce document a déjà été supprimé.')
      : createPreviewQuery({ data: { project_id: String(projectId), document_id: documentId, expected_document: expected }, error: null });
    const comparison = tombstone?.expected || expected;
    const requested = args.target_expected_document;
    if (!requested || typeof requested !== 'object' || Array.isArray(requested)
      || Object.keys(comparison).some(key => (requested as Record<string, unknown>)[key] !== comparison[key as keyof typeof comparison])) return failure('40001', 'Le document a changé. Actualisez la liste avant de le supprimer.');
    const deletedAt = tombstone?.deletedAt || new Date().toISOString();
    previewDeletedProjectDocuments.set(documentId, { projectId, expected: { ...comparison }, deletedAt });
    const selectedDocuments = previewProjectDocumentSelections.get(projectId);
    if (selectedDocuments) previewProjectDocumentSelections.set(projectId, new Set([...selectedDocuments].filter(id => id !== documentId)));
    return createPreviewQuery({ data: { project_id: String(projectId), document_id: documentId, deleted_at: deletedAt }, error: null });
  }
  if (functionName === 'projects_set_document_category') {
    const failure = (code: string, message: string) => createPreviewQuery({ data: null, error: { code, message } });
    const projectId = Number(args.target_project_id);
    const project = previewRows('projects').find(row => Number(row.id) === projectId);
    const match = typeof args.target_document_id === 'string' ? /^(generated|project|contract):([1-9][0-9]{0,18})$/.exec(args.target_document_id) : null;
    if (!Number.isSafeInteger(projectId) || !project || project.archived_at || !match) return failure('42501', 'Le document du projet est inaccessible.');
    const kind = match[1] as 'generated' | 'project' | 'contract';
    const table = { generated: 'project_generated_documents', project: 'project_documents', contract: 'contract_documents' }[kind];
    const document = previewRows(table).find(row => String(row.id) === match[2] && Number(row.project_id) === projectId && !row.is_folder);
    if (!document || previewDeletedProjectDocuments.has(String(args.target_document_id))) return failure('42501', 'Le document du projet est inaccessible.');
    const category = previewProjectDocumentCategories.get(String(args.target_category_key));
    const subcategory = args.target_subcategory_key == null ? null : previewProjectDocumentCategories.get(String(args.target_subcategory_key));
    const active = (key: string) => previewRows('project_document_categories').some(row => row.category_key === key && row.active !== false);
    if (!category || category.parentKey !== null || !active(category.key)
      || args.target_subcategory_key != null && (!subcategory || subcategory.parentKey !== category.key || !active(subcategory.key))) return failure('22023', 'La catégorie ou sous-catégorie est invalide.');
    const normalized = (value: unknown) => typeof value === 'string' ? value.trim() || null : null;
    const currentCategory = normalized(document.category_key), currentSubcategory = normalized(document.subcategory_key);
    const nextSubcategory = subcategory?.key ?? null;
    if ((currentCategory !== category.key || currentSubcategory !== nextSubcategory)
      && (currentCategory !== normalized(args.target_expected_category_key) || currentSubcategory !== normalized(args.target_expected_subcategory_key))) return failure('40001', 'Le classement du document a été modifié. Rechargez la liste.');
    previewDocumentOrigin(kind, document);
    if (currentCategory !== category.key || currentSubcategory !== nextSubcategory) {
      document.category_key = category.key; document.subcategory_key = nextSubcategory;
      const selected = previewProjectDocumentSelections.get(projectId);
      if (selected) previewProjectDocumentSelections.set(projectId, new Set([...selected].filter(id => id !== args.target_document_id)));
    }
    return createPreviewQuery({ data: { project_id: String(projectId), document_id: args.target_document_id,
      category_key: category.key, subcategory_key: nextSubcategory }, error: null });
  }
  if (functionName === 'projects_save_document_categories') {
    const rows = args.target_categories;
    if (!Array.isArray(rows) || !rows.every(row => row && typeof row === 'object' && !Array.isArray(row)
      && typeof row.active === 'boolean' && typeof row.display_order === 'number' && typeof row.category_key === 'string'
      && typeof row.label === 'string' && (row.parent_key === null || typeof row.parent_key === 'string'))) return createPreviewQuery({ data: null, error: { code: '22023', message: 'Catalogue documentaire invalide.' } });
    const categories = rows.map(row => ({ active: row.active, displayOrder: row.display_order, key: row.category_key,
      label: row.label, parentKey: row.parent_key }));
    const errors = validateProjectDocumentCategories(categories);
    if (errors.length) return createPreviewQuery({ data: null, error: { code: '22023', message: errors.join(' ') } });
    const omitted = previewRows('project_document_categories').filter(row => !categories.some(category => category.key === row.category_key));
    PREVIEW_ROWS.project_document_categories = [...omitted, ...rows.map((row, index) => ({ ...row, id: index + 1, company_id: 1 }))];
    categories.forEach(category => previewProjectDocumentCategories.set(category.key, category));
    return createPreviewQuery({ data: null, error: null });
  }
  if (functionName === 'project_sea_operation_documents' || functionName === 'set_project_sea_operation_documents' || functionName === 'set_project_sea_operation_document') {
    return createPreviewQuery(previewProjectDocumentSelectionRpc(functionName, args));
  }
  // The pharmacy editor owns its synthetic register; the shared home never reads real inventory.
  if (functionName === 'pharmacy_notifications' || functionName === 'pharmacy_inventory_notifications') return createPreviewQuery({ data: [], error: null });
  if (functionName === 'document_blob_lookup' || functionName === 'document_drive_lookup') return createPreviewQuery({ data: null, error: null });
  if (functionName === 'document_blob_lookup_batch') {
    const paths = Array.isArray(args.target_paths) ? args.target_paths : [];
    return createPreviewQuery({ data: paths.map((path) => ({ path, document: null, error: null })), error: null });
  }
  if (functionName === 'assigned_vessel_read_scope') {
    // Local fixture: the connected demonstration user has a current vessel and
    // another assignment inside the calendar-month reading window.
    return createPreviewQuery({ data: [9201, 9202], error: null });
  }
  if (functionName.startsWith('sea_operation') || functionName === 'home_vessel_tanks' || functionName === 'home_save_vessel_tank'
    || functionName === 'home_vessel_tank_history') {
    const fuel = previewFuelRpc(functionName, args, [...PREVIEW_CERTIFICATE_VESSELS, { id: 14, name: 'BBTM TENDER 1' }]);
    if (fuel) return createPreviewQuery(fuel);
    // Explicit aliases preserve the independent, fictional Planning IDs.
    const fleetIds: Record<number, number> = { 9901: 1, 9902: 9210 };
    const result = seaOperationPreviewRpc(functionName, args, (vesselId) => previewRows('vessels').find((row) => Number(row.id) === fleetIds[vesselId]));
    return createPreviewQuery(result);
  }
  if (functionName === 'purchase_request_own_submission_ids') {
    return createPreviewQuery({ data: [], error: null });
  }
  if (functionName === 'purchase_request_transition' && args.p_action === 'cancel') {
    const request = previewRows('purchase_requests').find((row) => Number(row.id) === Number(args.p_request_id));
    if (!request) return createPreviewQuery({ data: null, error: { code: 'P0002', message: 'Demande introuvable ou inaccessible.' } });
    if (request.status === 'Annulée') return createPreviewQuery({ data: null, error: { code: '55000', message: 'Cette demande a déjà été annulée.' } });
    const comment = String(args.p_comment || '').trim();
    if (comment.length > 4000) return createPreviewQuery({ data: null, error: { code: '22023', message: 'Le motif ne peut pas dépasser 4 000 caractères.' } });
    const now = new Date().toISOString();
    Object.assign(request, { status: 'Annulée', updated_at: now });
    previewRows('purchase_request_events').push({
      id: nextPreviewId('purchase_request_events', 0), purchase_request_id: request.id, event_type: 'cancelled',
      status_label: 'Annulée', actor_name: 'Administrateur Démonstration', comment: comment || null,
      effective_on: now.slice(0, 10), created_at: now,
    });
    return createPreviewQuery({ data: request, error: null });
  }
  if (functionName === 'purchase_request_add_comment') {
    const request = previewRows('purchase_requests').find((row) => Number(row.id) === Number(args.p_request_id));
    const comment = String(args.p_comment || '').trim();
    if (!request) return createPreviewQuery({ data: null, error: { code: 'P0002', message: 'Demande introuvable ou inaccessible.' } });
    if (!comment || comment.length > 4000) return createPreviewQuery({ data: null, error: { code: '22023', message: !comment ? 'Le commentaire est obligatoire.' : 'Le commentaire ne peut pas dépasser 4 000 caractères.' } });
    const events = previewRows('purchase_request_events');
    const addedEvent = {
      id: Math.max(0, ...events.map((event) => Number(event.id))) + 1,
      purchase_request_id: Number(request.id), event_type: 'comment_added',
      status_label: 'Commentaire de suivi', actor_name: 'Administrateur Démonstration',
      comment, effective_on: null, created_at: new Date().toISOString(),
    };
    events.push(addedEvent);
    return createPreviewQuery({ data: addedEvent, error: null });
  }
  if (functionName === 'save_planning_leave_rights_period' || functionName === 'save_planning_leave_counter_period') {
    const personId = Number(args.p_person_id);
    const personExists = createPlanningPreviewOverview(todayPlanningDate()).people.some((person) => person.id === personId)
      || previewRows('people').some((person) => Number(person.id) === personId);
    if (!personExists) return createPreviewQuery({ data: null, error: { code: '42501', message: 'Personne de démonstration introuvable.' } });
    const annual = functionName === 'save_planning_leave_rights_period';
    const startsOn = String(args.p_starts_on || '');
    const endsOn = String(args.p_ends_on || '');
    const enrollment = previewRows('planning_leave_counter_people').find((person) => Number(person.person_id) === personId);
    if (enrollment?.request_balance_kind !== 'leave_rtt') return createPreviewQuery({ data: null, error: { code: '42501', message: 'Les droits annuels sont réservés aux compteurs Congés et RTT dédiés.' } });
    const entitlement = (value: unknown) => value === null || value === undefined || value === '' ? NaN : Number(value);
    const drafts = annual ? [
      { personId, counterType: 'leave' as const, startsOn, endsOn, entitlement: entitlement(args.p_leave_entitlement) },
      { personId, counterType: 'rtt' as const, startsOn, endsOn, entitlement: entitlement(args.p_rtt_entitlement) },
    ] : [{ personId, counterType: args.p_counter_type as 'leave' | 'rtt', startsOn, endsOn, entitlement: entitlement(args.p_entitlement) }];
    try {
      if (annual) validatePlanningLeaveRightsPeriod({ personId, startsOn, endsOn, leaveEntitlement: drafts[0].entitlement, rttEntitlement: drafts[1].entitlement });
      else validatePlanningLeaveCounterPeriod(drafts[0]);
    } catch (error) {
      return createPreviewQuery({ data: null, error: { code: '22023', message: error instanceof Error ? error.message : 'Droits invalides.' } });
    }
    const periods = previewRows('planning_leave_counter_periods');
    if (drafts.some((draft) => periods.some((period) => Number(period.person_id) === personId && period.counter_type === draft.counterType
      && String(period.starts_on) <= endsOn && String(period.ends_on) >= startsOn
      && (period.starts_on !== startsOn || period.ends_on !== endsOn)))) {
      return createPreviewQuery({ data: null, error: { code: '23P01', message: 'Cette période chevauche des droits existants.' } });
    }
    let savedId = 0;
    drafts.forEach((draft) => {
      const existing = periods.find((period) => Number(period.person_id) === personId && period.counter_type === draft.counterType && period.starts_on === startsOn && period.ends_on === endsOn);
      savedId = Number(existing?.id) || nextPreviewId('planning_leave_counter_periods', 0);
      const row = { id: savedId, person_id: personId, counter_type: draft.counterType, starts_on: startsOn, ends_on: endsOn, entitlement: draft.entitlement, updated_at: new Date().toISOString() };
      if (existing) Object.assign(existing, row); else periods.push(row);
    });
    return createPreviewQuery({ data: annual ? null : savedId, error: null });
  }
  if (functionName === 'save_planning_sedentary_leave_period') {
    const personId = Number(args.p_person_id);
    const planningPerson = createPlanningPreviewOverview(todayPlanningDate()).people.find((person) => person.id === personId);
    const role = planningPerson?.roleLabel ?? previewRows('people').find((person) => Number(person.id) === personId)?.role_label;
    if (role !== 'Sédentaire') return createPreviewQuery({
      data: null, error: { code: '42501', message: 'Les droits en jours ouvrables sont réservés au personnel sédentaire.' },
    });
    const readNumber = (value: unknown) => typeof value === 'number' ? value : NaN;
    const startsOn = String(args.p_starts_on ?? '');
    const debitFrom = String(args.p_debit_from ?? '');
    const openingBalance = readNumber(args.p_opening_balance);
    const openingAccrued = readNumber(args.p_opening_accrued);
    const daysPerWeek = readNumber(args.p_days_per_week);
    const normalDays = readNumber(args.p_normal_days);
    const normalWeeks = readNumber(args.p_normal_weeks);
    const normalMonths = readNumber(args.p_normal_months);
    const illnessDays = readNumber(args.p_illness_days);
    const illnessWeeks = readNumber(args.p_illness_weeks);
    const illnessMonths = readNumber(args.p_illness_months);
    const workingWeekdays = Array.isArray(args.p_working_weekdays) ? args.p_working_weekdays.map(readNumber) : [];
    const workedHolidays = Array.isArray(args.p_worked_holidays) ? args.p_worked_holidays.map(String) : [];
    try {
      const draft = validatePlanningSedentaryLeavePeriod({
        personId, startsOn, debitFrom, openingBalance, openingAccrued, daysPerWeek, normalDays, normalWeeks,
        normalMonths, illnessDays, illnessWeeks, illnessMonths, workingWeekdays, workedHolidays,
      });
      const periods = previewRows('planning_sedentary_leave_periods');
      const existing = periods.find((period) => period.person_id === personId && period.starts_on === startsOn);
      const id = Number(existing?.id) || nextPreviewId('planning_sedentary_leave_periods', 0);
      const row = {
        id, person_id: personId, starts_on: startsOn, ends_on: getPlanningLeaveRightsRange(startsOn).end, debit_from: debitFrom,
        opening_balance: openingBalance, opening_accrued: openingAccrued, days_per_week: daysPerWeek,
        normal_days: normalDays, normal_weeks: normalWeeks, normal_months: normalMonths,
        illness_days: illnessDays, illness_weeks: illnessWeeks, illness_months: illnessMonths,
        working_weekdays: workingWeekdays, worked_holidays: workedHolidays, acquired_days: calculatePlanningSedentaryLeaveAccrued(draft),
      };
      if (existing) Object.assign(existing, row); else periods.push(row);
      return createPreviewQuery({ data: id, error: null });
    } catch (error) {
      return createPreviewQuery({ data: null, error: { code: '22023', message: error instanceof Error ? error.message : 'Droits invalides.' } });
    }
  }
  if (functionName === 'kpi_maturity_snapshot' || functionName === 'kpi_save_maturity' || functionName === 'kpi_save_maturity_objectives') {
    const year = args.p_year;
    if (!isKpiMaturityYear(year)) return createPreviewQuery({ data: null, error: { code: '22023', message: 'Année invalide.' } });
    const current = previewMaturity.get(year) ?? { config: null, revision: 0 };
    if (functionName === 'kpi_maturity_snapshot') {
      return createPreviewQuery({ data: { ...structuredClone(current), can_edit: true }, error: null });
    }
    if (args.p_expected_revision !== current.revision) {
      return createPreviewQuery({ data: null, error: { code: '40001', message: 'Révision obsolète.' } });
    }
    if (!isKpiMaturity(args.p_config)) return createPreviewQuery({ data: null, error: { code: '22023', message: 'Matrice invalide.' } });
    const config = structuredClone(args.p_config);
    const withObjectives = functionName === 'kpi_save_maturity_objectives';
    const today = todayQhsePolicyDate();
    const campaignDate = year === Number(today.slice(0, 4)) ? today : null;
    const error = previewMaturityObjectives(config, current.config, withObjectives ? args.p_objectives : [], campaignDate);
    if (error) return createPreviewQuery({ data: null, error });
    const snapshot = {
      config: campaignDate ? completePreviewMaturity(config) : config,
      revision: current.revision + 1,
    };
    previewMaturity.set(year, snapshot);
    return createPreviewQuery({ data: withObjectives ? structuredClone(snapshot) : snapshot.revision, error: null });
  }
  if (functionName === 'kpi_organization_snapshot') {
    return createPreviewQuery({ data: { ...structuredClone(previewKpiOrganization), can_edit: true }, error: null });
  }
  if (functionName === 'kpi_save_organization') {
    if (args.p_expected_revision !== previewKpiOrganization.revision) {
      return createPreviewQuery({ data: null, error: { code: '40001', message: 'Révision obsolète.' } });
    }
    const config = args.p_config;
    if (!isKpiOrganization(config) || Object.entries(config.objectiveProcesses).some(([id, processId]) => {
      if (previewKpiOrganization.config?.objectiveProcesses[id] === processId) return false;
      const objective = previewQhsePolicy.objectives.find((row) => row.id === id && !row.archived);
      return !objective || !previewQhsePolicy.processes.some((axis) => axis.id === objective.process_id && !axis.archived);
    })) {
      return createPreviewQuery({ data: null, error: { code: '22023', message: 'Organisation des KPI invalide.' } });
    }
    previewKpiOrganization.config = structuredClone(config);
    previewKpiOrganization.revision += 1;
    return createPreviewQuery({ data: previewKpiOrganization.revision, error: null });
  }
  const qhsePolicyResult = previewQhsePolicyRpc(functionName, args);
  // Only standalone follow-ups publish here. A combined save commits after all drafts pass.
  if (qhsePolicyResult && !qhsePolicyResult.error && (functionName === 'qhse_policy_add_objective_update'
    || functionName === 'qhse_policy_add_objective_update_with_attachments') && Number(args.p_progress) === 100) {
    const year = Number(todayQhsePolicyDate().slice(0, 4));
    const current = previewMaturity.get(year);
    if (current) {
      const config = completePreviewMaturity(current.config, String(args.p_objective_id));
      if (config !== current.config) previewMaturity.set(year, { config, revision: current.revision + 1 });
    }
  }
  if (qhsePolicyResult) return createPreviewQuery(qhsePolicyResult);
  if (functionName === 'get_planning_absence_balance_context') {
    const today = todayPlanningDate();
    const overview = createPlanningPreviewOverview(today);
    const planningPerson = overview.people.find((person) => person.id === Number(args.p_person_id));
    const person = planningPerson ? { id: planningPerson.id, first_name: planningPerson.firstName, last_name: planningPerson.lastName, hired_on: planningPerson.hiredOn, departed_on: planningPerson.departedOn, active: planningPerson.active, role_label: planningPerson.roleLabel } : previewRows('people').find((row) => Number(row.id) === Number(args.p_person_id));
    if (!person) return createPreviewQuery({ data: null, error: { message: 'Personne de démonstration introuvable.' } });
    const enrollment = previewRows('planning_leave_counter_people').find((row) => Number(row.person_id) === Number(person.id));
    const requestKind = enrollment?.request_balance_kind === 'leave_rtt' ? 'leave_rtt' : 'crew';
    const checkpoints = requestKind === 'crew' ? previewRows('planning_crew_balance_checkpoints').filter((row) => Number(row.person_id) === Number(person.id)) : [];
    const sourceFloor = checkpoints.map((row) => String(row.as_of)).filter((date) => date <= today).sort().at(-1);
    const assignments = !sourceFloor ? [] : overview.assignments.filter((row) => row.crewPersonId === Number(person.id) && row.endsOn >= sourceFloor && row.startsOn <= today)
      .map((row) => ({ id: row.id, vessel_id: row.vesselId, crew_person_id: row.crewPersonId, starts_on: row.startsOn, ends_on: row.endsOn, status_label: row.statusLabel, confirmation_status: row.confirmationStatus, updated_at: row.updatedAt }));
    const periods = !sourceFloor ? [] : overview.periods.filter((row) => row.personId === Number(person.id) && row.endsOn >= sourceFloor && row.startsOn <= today)
      .map((row) => ({ id: row.id, vessel_id: row.vesselId, person_id: row.personId, crew_name: row.crewName, starts_on: row.startsOn, ends_on: row.endsOn, sailor_status: row.sailorStatus }));
    const days = !sourceFloor ? [] : overview.days.filter((row) => row.personId === Number(person.id) && row.workDate >= sourceFloor && row.workDate <= today && row.sourceLabel !== 'seapilot-vessel-location')
      .map((row) => ({ id: row.id, vessel_id: row.vesselId, person_id: row.personId, crew_name: row.crewName, work_date: row.workDate, sailor_status: row.sailorStatus, day_status: row.dayStatus, source_label: row.sourceLabel, slot365: row.slot365 }));
    return createPreviewQuery({ data: {
      kind: enrollment ? 'leave_rtt' : 'crew', request_balance_kind: requestKind,
      person: { id: person.id, first_name: person.first_name, last_name: person.last_name, hired_on: person.hired_on, departed_on: person.departed_on, active: person.active },
      counter_periods: structuredClone(previewRows('planning_leave_counter_periods').filter((row) => Number(row.person_id) === Number(person.id))),
      sedentary_leave: person.role_label === 'Sédentaire'
        ? structuredClone(previewRows('planning_sedentary_leave_periods').filter((row) => Number(row.person_id) === Number(person.id)))
        : null,
      absences: structuredClone(previewRows('planning_absences').filter((row) => Number(row.person_id) === Number(person.id)).map(({ id, absence_type, starts_at, ends_at, status, updated_at }) => ({ id, absence_type, starts_at, ends_at, status, updated_at }))),
      crew_checkpoints: structuredClone(checkpoints.map(({ person_id, as_of, balance }) => ({ person_id, as_of, balance }))),
      crew_sources: { assignments, periods, days },
    }, error: null });
  }
  if (functionName === 'projects_set_favorite') {
    const projectId = Number(args.target_project);
    const next = previewRows('project_favorites').filter((row) => row.project_id !== projectId).map((row) => Number(row.project_id));
    if (args.favorite) next.push(projectId);
    try { localStorage.setItem(PREVIEW_FAVORITES_KEY, JSON.stringify(next)); }
    catch { return createPreviewQuery({ data: null, error: { message: 'Préférence de démonstration indisponible.' } }); }
    PREVIEW_ROWS.project_favorites = next.map((project_id) => ({ project_id }));
    return createPreviewQuery({ data: Boolean(args.favorite), error: null });
  }
  const orgChartId = Number(args.p_chart_id ?? PRIMARY_ORG_CHART.id);
  const orgChart = previewOrgChartData.get(orgChartId);
  if (['organigramme_snapshot_v4', 'organigramme_snapshot_v3', 'organigramme_snapshot_v2'].includes(functionName)) {
    if (!orgChart) return createPreviewQuery({ data: null, error: { message: 'Organigramme introuvable.' } });
    return createPreviewQuery({ data: { ...orgChart, asOf: args.p_as_of, charts: [...previewOrgCharts], emergencyDefaultIds: previewOrgData.emergencyDefaultIds }, error: null });
  }
  if (functionName === 'save_organigramme_card_setting') {
    const personId = Number(args.p_person_id);
    const value = String(args.p_value ?? '').trim();
    if (!orgChart?.people.some((person) => person.id === personId)) {
      return createPreviewQuery({ data: null, error: { message: 'Collaborateur indisponible.' } });
    }
    if (args.p_field === 'color' && (!value || Object.hasOwn(ORG_CARD_COLORS, value))) {
      const colors = { ...orgChart.cardColors };
      if (value) colors[personId] = value as OrgCardColor;
      else delete colors[personId];
      orgChart.cardColors = colors;
    } else if (args.p_field === 'temporary_function' && value.length <= 300) {
      const labels = { ...orgChart.temporaryFunctions };
      if (value) labels[personId] = value;
      else delete labels[personId];
      orgChart.temporaryFunctions = labels;
    } else {
      return createPreviewQuery({ data: null, error: { message: 'Réglage invalide.' } });
    }
    return createPreviewQuery({ data: null, error: null });
  }
  if (functionName === 'create_organigramme_chart' || functionName === 'rename_organigramme_chart' || functionName === 'duplicate_organigramme_chart') {
    const creating = functionName !== 'rename_organigramme_chart';
    const copying = functionName === 'duplicate_organigramme_chart';
    const name = String(args.p_name ?? '').trim();
    if (!name || name.length > 100) return createPreviewQuery({ data: null, error: { message: 'Nom d’organigramme invalide.' } });
    if (previewOrgCharts.some((chart) => (creating || chart.id !== orgChartId) && chart.name.toLowerCase() === name.toLowerCase())) {
      return createPreviewQuery({ data: null, error: { code: '23505', message: 'Nom d’organigramme déjà utilisé.' } });
    }
    if (!creating) {
      const chart = previewOrgCharts.find((entry) => entry.id === orgChartId);
      if (!chart) return createPreviewQuery({ data: null, error: { message: 'Organigramme introuvable.' } });
      chart.name = name;
      return createPreviewQuery({ data: null, error: null });
    }
    const id = Math.max(...previewOrgChartData.keys()) + 1;
    if (copying) {
      if (!orgChart) return createPreviewQuery({ data: null, error: { message: 'Organigramme introuvable.' } });
      const savedCharts = [...previewOrgChartData.values()];
      const lastWatchId = Math.max(0, ...savedCharts.flatMap((chart) => (chart.watches || []).map((watch) => watch.id)));
      const lastSupportId = Math.max(0, ...savedCharts.flatMap((chart) => chart.support.map((entry) => entry.id)));
      const lastLinkId = Math.max(0, ...savedCharts.flatMap((chart) => (chart.links || []).map((link) => link.id)));
      const supportIds = new Map(orgChart.support.map((entry, index) => [String(-entry.id), lastSupportId + index + 1]));
      const duplicate = structuredClone(orgChart);
      duplicate.chartId = id;
      duplicate.temporaryFunctions = {};
      duplicate.watches = (duplicate.watches || []).map((watch, index) => ({ ...watch, id: lastWatchId + index + 1, revision: 1 }));
      duplicate.support = duplicate.support.map((entry, index) => ({ ...entry, id: lastSupportId + index + 1 }));
      duplicate.links = (duplicate.links || []).flatMap((link, index) => {
        const copiedLink = { ...link, id: lastLinkId + index + 1 };
        if (link.targetKind !== 'person' || !link.targetKey.startsWith('-')) return [copiedLink];
        const supportId = supportIds.get(link.targetKey);
        return supportId === undefined ? [] : [{ ...copiedLink, targetKey: String(-supportId) }];
      });
      previewOrgCharts.push({ id, name });
      previewOrgChartData.set(id, duplicate);
      return createPreviewQuery({ data: id, error: null });
    }
    previewOrgCharts.push({ id, name });
    previewOrgChartData.set(id, {
      ...previewOrgData,
      chartId: id,
      watches: previewOrgData.vessels.flatMap((vessel, index) => ['Bordée 1', 'Bordée 2'].map((watchName, offset) => ({
        id: index * 2 + offset + 1, vesselId: vessel.id, name: watchName, revision: 1,
      }))),
      memberships: [], support: [], categoryLabels: {}, links: [], cardColors: {}, temporaryFunctions: {},
    });
    return createPreviewQuery({ data: id, error: null });
  }
  if (functionName === 'save_organigramme_emergency_default') {
    const ids = args.p_person_ids as number[];
    try { localStorage.setItem(PREVIEW_EMERGENCY_KEY, JSON.stringify(ids)); }
    catch { return createPreviewQuery({ data: null, error: { message: 'Le navigateur ne permet pas de mémoriser cette sélection de démonstration.' } }); }
    previewOrgData.emergencyDefaultIds = [...ids];
    return createPreviewQuery({ data: null, error: null });
  }
  if (functionName === 'save_organigramme_responsibility') {
    if (!orgChart) return createPreviewQuery({ data: null, error: { message: 'Organigramme introuvable.' } });
    const id = args.p_id ? Number(args.p_id) : Math.max(0, ...orgChart.support.map((item) => item.id)) + 1;
    const entry: OrgSupport = { id, personId: args.p_person_id ? Number(args.p_person_id) : null, name: String(args.p_name), functionLabel: String(args.p_function_label), category: args.p_category as OrgSupport['category'], position: Number(args.p_position), rank: args.p_rank as OrgRank };
    orgChart.support = [...orgChart.support.filter((item) => item.id !== id), entry];
    return createPreviewQuery({ data: id, error: null });
  }
  if (functionName === 'save_organigramme_watch') {
    if (!orgChart) return createPreviewQuery({ data: null, error: { message: 'Organigramme introuvable.' } });
    const id = args.p_id ? Number(args.p_id) : Math.max(0, ...(orgChart.watches || []).map((item) => item.id)) + 1;
    const vesselId = Number(args.p_vessel_id); const name = String(args.p_name).trim();
    const existing = orgChart.watches?.find((watch) => watch.id === id);
    if (args.p_revision != null && Number(args.p_revision) !== existing?.revision) return createPreviewQuery({ data: null, error: { code: '40001', message: 'Cette bordée a été modifiée.' } });
    if (orgChart.watches?.some((watch) => watch.id !== id && watch.vesselId === vesselId && watch.name.toLowerCase() === name.toLowerCase())) return createPreviewQuery({ data: null, error: { message: 'Nom de bordée déjà utilisé.' } });
    orgChart.watches = [...(orgChart.watches || []).filter((watch) => watch.id !== id), { id, vesselId, name, revision: (existing?.revision ?? 0) + 1 }];
    orgChart.memberships = [...orgChart.memberships.filter((row) => !(existing && row.vesselId === existing.vesselId && row.watchGroup === existing.name)), ...(args.p_members as Array<{ personId: number; functionLabel: string }>).map((member) => ({ personId: member.personId, vesselId, watchGroup: name, functionLabel: member.functionLabel || '', source: 'manual' as const }))];
    return createPreviewQuery({ data: id, error: null });
  }
  if (functionName === 'remove_organigramme_watch_member') {
    const personId = Number(args.p_person_id);
    const watch = orgChart?.watches?.find((item) => item.id === Number(args.p_watch_id));
    if (!orgChart || !watch || !orgChart.people.some((person) => person.id === personId)) {
      return createPreviewQuery({ data: null, error: { message: 'Bordée ou collaborateur indisponible.' } });
    }
    const memberships = orgChart.memberships.filter((row) => !(
      row.source === 'manual' && row.personId === personId &&
      row.vesselId === watch.vesselId && row.watchGroup === watch.name
    ));
    if (memberships.length !== orgChart.memberships.length) {
      orgChart.memberships = memberships;
      watch.revision = (watch.revision ?? 1) + 1;
    }
    return createPreviewQuery({ data: null, error: null });
  }
  if (functionName === 'move_organigramme_watch_member') {
    const watches = orgChart?.watches ?? [];
    const personId = Number(args.p_person_id);
    const vesselId = Number(args.p_to_vessel_id);
    const assigning = args.p_from_watch_id === null;
    const source = watches.find((watch) => watch.id === Number(args.p_from_watch_id));
    const person = orgChart?.people.find((item) => item.id === personId);
    if (!orgChart || !person || (assigning ? person.population === 'sedentary' : !source) ||
        !orgChart.vessels.some((vessel) => vessel.id === vesselId)) {
      return createPreviewQuery({ data: null, error: { message: 'Déplacement indisponible.' } });
    }
    const assignments = orgChart.memberships.filter((row) => row.source === 'manual' && row.personId === personId);
    const member = source && assignments.find((row) => row.vesselId === source.vesselId && row.watchGroup === source.name);
    const targetWatches = watches.filter((watch) => watch.vesselId === vesselId);
    const createWatch = args.p_to_watch_id === null && !targetWatches.length;
    const target = createWatch
      ? { id: Math.max(0, ...watches.map((watch) => watch.id)) + 1, vesselId, name: 'Bordée 1', revision: 1 }
      : targetWatches.find((watch) => args.p_to_watch_id === null ? watch.name === 'Bordée 1' : watch.id === Number(args.p_to_watch_id));
    const atTarget = target && assignments.find((row) => row.vesselId === vesselId && row.watchGroup === target.name);
    if (atTarget && (!member || atTarget === member)) return createPreviewQuery({ data: null, error: null });
    if (!target || atTarget || (args.p_to_watch_id === null && !createWatch) || (!member && (!assigning || assignments.length))) {
      return createPreviewQuery({ data: null, error: { message: 'Bordée de destination indisponible.' } });
    }
    orgChart.memberships = member
      ? orgChart.memberships.map((row) => row === member ? { ...row, vesselId, watchGroup: target.name } : row)
      : [...orgChart.memberships, { personId, vesselId, watchGroup: target.name, functionLabel: '', source: 'manual' }];
    orgChart.watches = (createWatch ? [...watches, target] : watches).map((watch) => watch.id === source?.id || watch.id === target.id
      ? { ...watch, revision: (watch.revision ?? 1) + 1 }
      : watch);
    return createPreviewQuery({ data: null, error: null });
  }
  if (functionName === 'planning_save_generic_crew_row') {
    const existing = previewRows('planning_generic_crew_rows').find((row) => row.id === args.p_row_id);
    const row = { id: args.p_row_id || Date.now(), vessel_id: args.p_vessel_id, watch_group: args.p_watch_group,
      function_label: args.p_function_label, periods: args.p_periods, revision: Number(existing?.revision || 0) + 1 };
    PREVIEW_ROWS.planning_generic_crew_rows = [...previewRows('planning_generic_crew_rows').filter((item) => item.id !== row.id), row];
    return createPreviewQuery({ data: row, error: null });
  }
  if (functionName === 'planning_resolve_generic_crew_row') {
    PREVIEW_ROWS.planning_generic_crew_rows = previewRows('planning_generic_crew_rows').filter((row) => row.id !== args.p_row_id);
    return createPreviewQuery({ data: args.p_person_id ? Date.now() : null, error: null });
  }
  if (functionName === 'planning_save_crew_display_preferences') {
    const row = { name_format: args.p_name_format, sort_order: args.p_sort_order };
    PREVIEW_ROWS.planning_crew_display_preferences = [row];
    return createPreviewQuery({ data: row, error: null });
  }
  if (functionName === 'useful_links_can_manage') return createPreviewQuery({ data: true, error: null });
  if (functionName === 'service_note_targeting_options') {
    const note = previewRows('qhse_service_notes').find((row) => Number(row.id) === Number(args.p_note_id));
    if (!note) return createPreviewQuery({ data: null, error: { message: 'Brouillon de démonstration introuvable.' } });
    return createPreviewQuery({
      data: {
        date: String(args.p_on_date || note.authored_on || ''),
        people: [
          { id: 9302, first_name: 'Camille', last_name: 'DURAND', function_label: 'Direction', hired_on: '2020-01-01', departed_on: null, vessel_ids: [2], has_account: true, is_author: false },
          { id: 9304, first_name: 'Hugo', last_name: 'BERNARD', function_label: 'Matelot', hired_on: '2024-03-01', departed_on: null, vessel_ids: [1], has_account: true, is_author: false },
          { id: 9303, first_name: 'Luc', last_name: 'MARTIN', function_label: 'Chef mécanicien', hired_on: '2022-05-01', departed_on: null, vessel_ids: [1], has_account: true, is_author: false },
          { id: 9307, first_name: 'Sophie', last_name: 'HAMEL', function_label: 'Directrice Administrative et Financière', hired_on: '2019-01-01', departed_on: null, vessel_ids: [], has_account: true, is_author: false },
        ],
        vessels: previewRows('vessels').filter((row) => row.active).map((row) => ({
          id: row.id,
          name: row.name,
          recipient_count: Number(row.id) === 1 ? 2 : Number(row.id) === 2 ? 1 : 0,
        })),
      },
      error: null,
    });
  }
  if (functionName === 'save_service_note_draft') {
    const note = previewRows('qhse_service_notes').find((row) => Number(row.id) === Number(args.p_note_id) && row.status === 'draft');
    if (!note) return createPreviewQuery({ data: null, error: { message: 'SERVICE_NOTE_DRAFT_FORBIDDEN.' } });
    note.subject = String(args.p_subject || '');
    note.body = String(args.p_body || '');
    note.authored_on = String(args.p_authored_on || note.authored_on || '');
    note.scope = String(args.p_scope || 'all_accounts');
    note.chronology_code = '';
    note.updated_at = new Date().toISOString();
    const vessels = previewRows('qhse_service_note_target_vessels');
    const people = previewRows('qhse_service_note_target_people');
    for (let index = vessels.length - 1; index >= 0; index -= 1) if (Number(vessels[index].note_id) === Number(note.id)) vessels.splice(index, 1);
    for (let index = people.length - 1; index >= 0; index -= 1) if (Number(people[index].note_id) === Number(note.id)) people.splice(index, 1);
    if (note.scope === 'vessels') (Array.isArray(args.p_vessel_ids) ? args.p_vessel_ids : []).forEach((id) => vessels.push({ note_id: note.id, vessel_id: Number(id), vessel: previewVessel(Number(id)) }));
    if (note.scope === 'vessels' || note.scope === 'people') (Array.isArray(args.p_person_ids) ? args.p_person_ids : []).forEach((id) => people.push({ note_id: note.id, person_id: Number(id) }));
    return createPreviewQuery({ data: note.id, error: null });
  }
  if (functionName === 'update_service_note_information' || functionName === 'update_recalled_service_note_information') {
    const note = previewRows('qhse_service_notes').find((row) => Number(row.id) === Number(args.p_note_id));
    if (!note) return createPreviewQuery({ data: null, error: { message: 'SERVICE_NOTE_INFORMATION_UPDATE_FORBIDDEN.' } });
    if (functionName === 'update_recalled_service_note_information') {
      if (note.status !== 'recalled') return createPreviewQuery({ data: null, error: { message: 'SERVICE_NOTE_UPDATE_RECALLED_ONLY.' } });
      if (note.updated_at !== args.p_expected_updated_at) return createPreviewQuery({ data: null, error: { message: 'SERVICE_NOTE_UPDATE_STALE.' } });
    }
    note.subject = String(args.p_subject || '');
    note.body = String(args.p_body || '');
    note.authored_on = String(args.p_authored_on || note.authored_on || '');
    note.author_identity_snapshot = {
      ...(note.author_identity_snapshot as Record<string, unknown> || {}),
      display_name: String(args.p_author_display_name || ''),
    };
    note.updated_at = new Date().toISOString();
    return createPreviewQuery({ data: note.id, error: null });
  }
  if (functionName === 'recall_service_note') {
    const note = previewRows('qhse_service_notes').find((row) => Number(row.id) === Number(args.p_note_id));
    const latest = previewRows('qhse_service_notes')
      .filter((row) => row.status === 'published')
      .sort((left, right) => new Date(String(right.published_at)).getTime() - new Date(String(left.published_at)).getTime())[0];
    if (!note || note.status !== 'published' || note.id !== latest?.id) {
      return createPreviewQuery({ data: null, error: { message: 'SERVICE_NOTE_RECALL_LATEST_ONLY.' } });
    }
    note.last_recalled_chronology_code = note.chronology_code;
    note.chronology_code = '';
    note.status = 'recalled';
    note.last_recalled_at = new Date().toISOString();
    note.last_recalled_by = 'preview-user';
    note.updated_at = new Date().toISOString();
    return createPreviewQuery({ data: note.id, error: null });
  }
  if (functionName === 'publish_service_note') {
    const note = previewRows('qhse_service_notes').find((row) => Number(row.id) === Number(args.p_note_id));
    if (!note || !['draft', 'recalled'].includes(String(note.status))) {
      return createPreviewQuery({ data: null, error: { message: 'SERVICE_NOTE_PUBLISH_FORBIDDEN.' } });
    }
    const year = new Date().getFullYear().toString().slice(-2);
    const sequence = Math.max(0, ...previewRows('qhse_service_notes').filter((row) => row.id !== note.id).map((row) => {
      const match = String(row.chronology_code || '').match(new RegExp(`^NS (\\d+)-${year}`));
      return match ? Number(match[1]) : 0;
    })) + 1;
    note.chronology_code = `NS ${String(sequence).padStart(2, '0')}-${year}`;
    note.status = 'published';
    note.published_at = new Date().toISOString();
    note.published_by = 'preview-user';
    note.source_kind = 'seapilot';
    note.updated_at = new Date().toISOString();
    return createPreviewQuery({ data: note.id, error: null });
  }
  if (functionName === 'delete_service_note_draft') {
    const notes = previewRows('qhse_service_notes');
    const noteIndex = notes.findIndex((row) => Number(row.id) === Number(args.p_note_id) && row.status === 'draft');
    if (noteIndex < 0) return createPreviewQuery({ data: null, error: { message: 'SERVICE_NOTE_DELETE_DRAFT_FORBIDDEN.' } });
    const [deleted] = notes.splice(noteIndex, 1);
    const attachments = previewRows('qhse_service_note_attachments');
    for (let index = attachments.length - 1; index >= 0; index -= 1) {
      if (Number(attachments[index].note_id) === Number(deleted.id)) attachments.splice(index, 1);
    }
    return createPreviewQuery({ data: deleted.id, error: null });
  }
  if (functionName === 'action_type_catalog_admin_save') {
    const types = previewRows('action_type_catalog');
    const requestedKey = String(args.p_type_key || '').trim();
    let type = requestedKey ? types.find((row) => row.type_key === requestedKey) : undefined;
    if (!type) {
      type = {
        type_key: requestedKey || `custom_preview_${Date.now()}`,
        label: String(args.p_label || ''),
        family: String(args.p_family || 'event'),
        hse_classification: null,
        tracks_exposure_rate: false,
        requires_deviation_type: Boolean(args.p_requires_deviation_type),
        active: args.p_active !== false,
        sort_order: Number(args.p_sort_order || 0),
      };
      types.push(type);
    } else {
      type.label = String(args.p_label || type.label);
      type.family = String(args.p_family || type.family);
      type.requires_deviation_type = Boolean(args.p_requires_deviation_type);
      type.active = args.p_active !== false;
      type.sort_order = Number(args.p_sort_order || 0);
    }
    return createPreviewQuery({ data: type, error: null });
  }
  if (functionName === 'action_plan_followup_action_ids') {
    return createPreviewQuery({ data: previewRows('action_items')
      .filter((action) => !action.closed_on && action.workflow_status !== 'closed')
      .map((action) => Number(action.id)), error: null });
  }
  if (functionName === 'action_plan_save_settings') {
    const settings = previewRows('action_plan_settings')[0] || { company_id: 1 };
    settings.edit_button_enabled = args.p_edit_button_enabled !== false;
    settings.updated_at = new Date().toISOString();
    if (!previewRows('action_plan_settings').length) PREVIEW_ROWS.action_plan_settings.push(settings);
    return createPreviewQuery({ data: settings, error: null });
  }
  if (functionName === 'save_planning_fleet_display_settings') {
    const settings = previewRows('planning_fleet_display_settings')[0];
    settings.function_order = Array.isArray(args.p_function_order) ? [...args.p_function_order] : [];
    return createPreviewQuery({ data: settings, error: null });
  }
  if (functionName === 'action_item_admin_update') {
    const action = previewRows('action_items').find((row) => Number(row.id) === Number(args.p_action_id));
    const vessel = previewRows('vessels').find((row) => Number(row.id) === Number(args.p_vessel_id));
    const type = previewRows('action_type_catalog').find((row) => row.type_key === args.p_action_type_key);
    if (!action || !vessel || !type) return createPreviewQuery({ data: null, error: { message: 'Rapport introuvable ou inaccessible.' } });
    action.title = String(args.p_title || action.title);
    action.vessel_id = vessel.id;
    action.vessel_name = vessel.name;
    action.category_key = type.family;
    action.action_type_key = type.type_key;
    action.action_type = type.label;
    action.deviation_type = args.p_deviation_type || null;
    action.occurred_at = args.p_occurred_at || action.occurred_at;
    action.opened_on = String(args.p_occurred_at || action.opened_on).slice(0, 10);
    action.due_on = args.p_due_on || action.due_on;
    action.vessel_maneuver = args.p_vessel_maneuver || null;
    action.weather_conditions = args.p_weather_conditions || null;
    action.description = args.p_description || null;
    action.corrective_action = args.p_corrective_action || null;
    action.lost_days = Number(args.p_lost_days || 0);
    action.updated_at = new Date().toISOString();
    return createPreviewQuery({ data: action, error: null });
  }
  if (functionName === 'action_item_create') {
    const vessel = previewRows('vessels').find((row) => Number(row.id) === Number(args.p_vessel_id));
    const type = previewRows('action_type_catalog').find((row) => row.type_key === args.p_action_type_key);
    const actionId = nextPreviewId('action_items', 9900);
    const action = {
      id: actionId,
      company_id: 1,
      project_id: null,
      project_sharepoint_item_id: null,
      project_code: null,
      project_title: null,
      vessel_id: vessel?.id || null,
      vessel_sharepoint_item_id: null,
      vessel_name: vessel?.name || '',
      category_key: type?.family || 'event',
      action_type_key: type?.type_key || String(args.p_action_type_key || ''),
      action_type: type?.label || '',
      audit_type: null,
      title: String(args.p_title || ''),
      status: "En attente d'approbation",
      priority_label: 'Normale',
      deviation_type: args.p_deviation_type || null,
      opened_on: String(args.p_occurred_at || '').slice(0, 10),
      occurred_at: args.p_occurred_at || new Date().toISOString(),
      due_on: args.p_due_on || null,
      closed_on: null,
      issuer_name: 'Arthur DEMO',
      issuer_person_id: 9301,
      issuer_signature_snapshot: { storage_bucket: 'working-time-signatures', storage_path: '1/9301/preview.png', mime_type: 'image/png' },
      owner_name: null,
      auditor_name: null,
      workflow_status: 'pending_approval',
      approver_person_id: 9301,
      approval_requested_at: new Date().toISOString(),
      vessel_maneuver: args.p_vessel_maneuver || null,
      weather_conditions: args.p_weather_conditions || null,
      description: args.p_description || null,
      corrective_action: args.p_corrective_action || null,
      realized_action: null,
      anomaly_cause: null,
      comments: null,
      level_label: null,
      location_detail: null,
      photo_1_path: null,
      photo_2_path: null,
      closure_photo_path: null,
      victim_person_id: null,
      victim_sharepoint_item_id: null,
      lost_days: Number(args.p_lost_days || 0),
      safety_event_details: {},
      source_label: 'seapilot',
      sharepoint_list_title: null,
      sharepoint_item_id: null,
      source_modified_at: new Date().toISOString(),
    };
    PREVIEW_ROWS.action_items.unshift(action);
    return createPreviewQuery({ data: action, error: null });
  }
  if (functionName === 'action_item_attach_finding_photos') {
    const action = previewRows('action_items').find((row) => Number(row.id) === Number(args.p_action_id));
    if (!action) return createPreviewQuery({ data: null, error: { message: 'Rapport introuvable.' } });
    action.photo_1_path = args.p_photo_1_path || null;
    action.photo_2_path = args.p_photo_2_path || null;
    return createPreviewQuery({ data: action, error: null });
  }
  if (functionName === 'action_item_approve') {
    const action = previewRows('action_items').find((row) => Number(row.id) === Number(args.p_action_id));
    if (!action) return createPreviewQuery({ data: null, error: { message: 'Rapport introuvable.' } });
    const personIds = Array.isArray(args.p_person_ids) ? args.p_person_ids.map(Number) : [];
    const vesselIds = Array.isArray(args.p_vessel_ids) ? args.p_vessel_ids.map(Number) : [];
    const personNames = previewRows('people').filter((person) => personIds.includes(Number(person.id)))
      .map((person) => `${person.first_name} ${person.last_name}`.trim());
    const vesselNames = previewRows('vessels').filter((vesselRow) => vesselIds.includes(Number(vesselRow.id)))
      .map((vesselRow) => `Équipage — ${vesselRow.name}`);
    action.anomaly_cause = args.p_anomaly_cause || null;
    action.owner_name = [...personNames, ...vesselNames].join(', ');
    action.workflow_status = 'approved';
    action.status = 'Ecart Non Soldé';
    action.approved_by_person_id = 9301;
    action.approved_at = new Date().toISOString();
    personIds.forEach((personId) => PREVIEW_ROWS.action_item_assignees.push({
      id: nextPreviewId('action_item_assignees', 9950), company_id: 1, action_item_id: action.id,
      assignee_kind: 'person', person_id: personId, vessel_id: null, created_at: new Date().toISOString(),
    }));
    vesselIds.forEach((vesselId) => PREVIEW_ROWS.action_item_assignees.push({
      id: nextPreviewId('action_item_assignees', 9950), company_id: 1, action_item_id: action.id,
      assignee_kind: 'vessel_crew', person_id: null, vessel_id: vesselId, created_at: new Date().toISOString(),
    }));
    return createPreviewQuery({ data: action, error: null });
  }
  if (functionName === 'action_item_treat') {
    const action = previewRows('action_items').find((row) => Number(row.id) === Number(args.p_action_id));
    if (!action) return createPreviewQuery({ data: null, error: { message: 'Action introuvable.' } });
    action.comments = args.p_comments || null;
    action.realized_action = args.p_realized_action || null;
    action.closure_photo_path = args.p_closure_photo_path || action.closure_photo_path || null;
    if (args.p_close_action) {
      action.status = 'Ecart Soldé';
      action.workflow_status = 'closed';
      action.closed_on = new Date().toISOString().slice(0, 10);
    }
    return createPreviewQuery({ data: action, error: null });
  }
  if (functionName === 'action_item_add_treatment_followup') {
    const action = previewRows('action_items').find((row) => Number(row.id) === Number(args.p_action_id));
    if (!action) return createPreviewQuery({ data: null, error: { message: 'Action introuvable.' } });
    const event = {
      id: nextPreviewId('action_item_treatment_events', 9900), company_id: action.company_id,
      action_item_id: action.id,
      event_type: args.p_close_action ? 'closed' : args.p_attachment_storage_path ? 'attachment_added' : 'commented',
      note: args.p_note || (args.p_close_action ? 'Action clôturée.' : null),
      attachment_file_name: args.p_attachment_file_name || null,
      attachment_storage_bucket: args.p_attachment_storage_path ? 'action-plan-evidence' : null,
      attachment_storage_path: args.p_attachment_storage_path || null,
      attachment_mime_type: args.p_attachment_mime_type || null,
      attachment_size_bytes: args.p_attachment_size_bytes || null,
      created_by_person_id: 9301, created_by_name: 'Arthur DEMO', created_at: new Date().toISOString(),
      signature_snapshot: { signature_id: 9830, storage_bucket: 'working-time-signatures', storage_path: '1/9301/preview.png', signed_at: new Date().toISOString() },
    };
    PREVIEW_ROWS.action_item_treatment_events.unshift(event);
    if (args.p_close_action) {
      action.closure_review_status = 'pending';
      action.closure_requested_by_person_id = 9301;
      action.closure_requested_by_name = 'Arthur DEMO';
      action.closure_requested_at = new Date().toISOString();
      event.event_type = 'closure_requested';
    }
    return createPreviewQuery({ data: event, error: null });
  }
  if (functionName === 'action_item_review_closure') {
    const action = previewRows('action_items').find((row) => Number(row.id) === Number(args.p_action_id));
    if (!action) return createPreviewQuery({ data: null, error: { message: 'Action introuvable.' } });
    const approved = args.p_approve === true;
    const event = {
      id: nextPreviewId('action_item_treatment_events', 9900), company_id: action.company_id,
      action_item_id: action.id, event_type: approved ? 'closure_approved' : 'closure_rejected',
      note: args.p_comment || (approved ? 'Clôture validée.' : 'Clôture refusée.'),
      attachment_file_name: null, attachment_storage_bucket: null, attachment_storage_path: null,
      attachment_mime_type: null, attachment_size_bytes: null,
      created_by_person_id: 9301, created_by_name: 'Arthur DEMO', created_at: new Date().toISOString(),
      signature_snapshot: { signature_id: 9830, storage_bucket: 'working-time-signatures', storage_path: '1/9301/preview.png', signed_at: new Date().toISOString() },
    };
    PREVIEW_ROWS.action_item_treatment_events.unshift(event);
    action.closure_review_status = 'none';
    action.closure_requested_by_person_id = null;
    action.closure_requested_by_name = null;
    action.closure_requested_at = null;
    if (approved) {
      action.status = 'Ecart Soldé'; action.workflow_status = 'closed'; action.closed_on = new Date().toISOString().slice(0, 10);
    }
    return createPreviewQuery({ data: event, error: null });
  }
  if (functionName === 'mark_planning_notification_read') {
    const notification = previewRows('planning_notifications').find((row) => Number(row.id) === Number(args.p_notification_id));
    if (notification) notification.read_at = args.p_read === false ? null : new Date().toISOString();
    return createPreviewQuery({ data: Boolean(notification), error: null });
  }
  if (functionName === 'list_fleet_certificate_vessels') {
    return createPreviewQuery({ data: PREVIEW_CERTIFICATE_VESSELS, error: null });
  }
  if (functionName === 'create_fleet_certificate_line') {
    const vesselSource = PREVIEW_CERTIFICATE_VESSELS.find((vessel) => vessel.id === Number(args.p_vessel_id));
    const categoryKey = String(args.p_category_key || '').trim();
    const categoryLabel = String(args.p_category_label || '').trim();
    const documentTitle = String(args.p_document_title || '').trim();
    const issuedOn = args.p_issued_on ? String(args.p_issued_on) : null;
    const expiresOn = args.p_expires_on ? String(args.p_expires_on) : null;
    if (!vesselSource || !categoryKey || !categoryLabel || !documentTitle) {
      return createPreviewQuery({ data: null, error: { message: 'Les informations de la ligne sont incomplètes.' } });
    }
    const selectedLabel = findPreviewFleetCertificateCategoryLabel(vesselSource, categoryKey);
    if (!selectedLabel) {
      return createPreviewQuery({ data: null, error: { message: 'Sélectionnez une catégorie active correspondant au type du navire.' } });
    }
    if (issuedOn && expiresOn && expiresOn < issuedOn) {
      return createPreviewQuery({ data: null, error: { message: 'La date d’échéance ne peut pas être antérieure à la date d’émission.' } });
    }
    const certificateId = nextPreviewId('fleet_certificates', 5200);
    const alarmOn = expiresOn ? new Date(`${expiresOn}T00:00:00Z`) : null;
    alarmOn?.setUTCDate(alarmOn.getUTCDate() - 90);
    PREVIEW_ROWS.fleet_certificates.push({
      id: certificateId,
      company_id: vesselSource.company_id,
      vessel_id: vesselSource.id,
      vessel_name: vesselSource.name,
      vessel: previewCertificateVesselRelation(vesselSource),
      category_key: categoryKey,
      category_label: selectedLabel,
      document_title: documentTitle,
      title: documentTitle,
      status: 'missing',
      issued_on: issuedOn,
      expires_on: expiresOn,
      planned_on: null,
      alarm_on: alarmOn?.toISOString().slice(0, 10) || null,
      provider_name: null,
      visit_location: null,
      workflow_status: 'not_started',
      renewal_notes: null,
      renaming_rule_key: 'vessel-title-issued-year',
      original_file_name: null,
      file_name: null,
      source_label: 'manual',
      file_url: null,
      storage_bucket: null,
      storage_path: null,
      mime_type: null,
      file_size_bytes: null,
      current_version_no: 0,
      is_active_fleet: true,
      notes: null,
      updated_at: new Date().toISOString(),
    });
    return createPreviewQuery({ data: certificateId, error: null });
  }
  if (functionName === 'update_fleet_certificate_document_metadata') {
    const certificate = previewRows('fleet_certificates').find((row) => Number(row.id) === Number(args.p_certificate_id));
    const vesselSource = PREVIEW_CERTIFICATE_VESSELS.find((vessel) => vessel.id === Number(args.p_vessel_id));
    const categoryKey = String(args.p_category_key || '').trim();
    const categoryLabel = String(args.p_category_label || '').trim();
    const documentTitle = String(args.p_document_title || '').trim();
    const issuedOn = args.p_issued_on ? String(args.p_issued_on) : null;
    const expiresOn = args.p_expires_on ? String(args.p_expires_on) : null;
    if (!certificate || !vesselSource || !categoryKey || !categoryLabel || !documentTitle) {
      return createPreviewQuery({ data: null, error: { message: 'Les informations du document sont incomplètes.' } });
    }
    const preferredProviderId = args.p_preferred_provider_id;
    if (preferredProviderId != null && !previewRows('service_providers').some(provider =>
      provider.id === preferredProviderId && provider.company_id === certificate.company_id
      && provider.active && provider.merged_into_provider_id == null)) {
      return createPreviewQuery({ data: null, error: { message: 'Prestataire introuvable ou inactif pour cette société.' } });
    }
    const selectedLabel = findPreviewFleetCertificateCategoryLabel(vesselSource, categoryKey)
      ?? (certificate.vessel_id === vesselSource.id && certificate.category_key === categoryKey ? certificate.category_label : null);
    if (!selectedLabel) {
      return createPreviewQuery({ data: null, error: { message: 'Sélectionnez une catégorie active correspondant au type du navire.' } });
    }
    if (issuedOn && expiresOn && expiresOn < issuedOn) {
      return createPreviewQuery({ data: null, error: { message: 'La date d’échéance ne peut pas être antérieure à la date d’émission.' } });
    }
    const today = new Date().toISOString().slice(0, 10);
    const renewalLimit = new Date(`${today}T00:00:00Z`);
    renewalLimit.setUTCDate(renewalLimit.getUTCDate() + 90);
    if (preferredProviderId !== undefined) certificate.preferred_provider_id = preferredProviderId;
    certificate.vessel_id = vesselSource.id;
    certificate.vessel_name = vesselSource.name;
    certificate.vessel = previewCertificateVesselRelation(vesselSource);
    certificate.category_key = categoryKey;
    certificate.category_label = selectedLabel;
    certificate.document_title = documentTitle;
    certificate.title = documentTitle;
    certificate.issued_on = issuedOn;
    certificate.expires_on = expiresOn;
    if (certificate.status !== 'missing') {
      certificate.status = !expiresOn ? 'valid' : expiresOn < today ? 'expired' : expiresOn <= renewalLimit.toISOString().slice(0, 10) ? 'renew_due' : 'valid';
    }
    if (expiresOn) {
      const alarmOn = new Date(`${expiresOn}T00:00:00Z`);
      alarmOn.setUTCDate(alarmOn.getUTCDate() - 90);
      certificate.alarm_on = alarmOn.toISOString().slice(0, 10);
    } else {
      certificate.alarm_on = null;
    }
    certificate.updated_at = new Date().toISOString();
    return createPreviewQuery({ data: certificate.id, error: null });
  }
  if (functionName === 'cancel_fleet_certificate_visit') {
    const visit = previewRows('fleet_certificate_visits').find(row => row.id === args.p_visit_id);
    if (!visit || visit.company_id !== 1) {
      return createPreviewQuery({ data: null, error: { message: 'FLEET_CERTIFICATE_VISIT_PERMISSION_DENIED' } });
    }
    if (!['planned', 'confirmed'].includes(String(visit.status))) {
      return createPreviewQuery({ data: null, error: { message: 'FLEET_CERTIFICATE_VISIT_NOT_EDITABLE' } });
    }
    if (!args.p_expected_updated_at || visit.updated_at !== args.p_expected_updated_at) {
      return createPreviewQuery({ data: null, error: { message: 'FLEET_CERTIFICATE_VISIT_CONFLICT' } });
    }
    visit.status = 'cancelled';
    visit.updated_at = new Date(Math.max(Date.now(), Date.parse(String(visit.updated_at)) + 1)).toISOString();
    return createPreviewQuery({ data: visit.id, error: null });
  }
  if (functionName === 'save_fleet_certificate_visit' || functionName === 'update_fleet_certificate_visit') {
    const certificate = previewRows('fleet_certificates').find((row) => Number(row.id) === Number(args.p_certificate_id));
    const assignments = (Array.isArray(args.p_assignments) ? args.p_assignments : []) as Array<Record<string, unknown>>;
    if (!certificate || !assignments.length) return createPreviewQuery({ data: null, error: { message: 'Visite de démonstration invalide.' } });
    const editing = functionName === 'update_fleet_certificate_visit';
    const previous = editing ? previewRows('fleet_certificate_visits').find(row => row.id === args.p_visit_id) : null;
    if (editing && (!previous || previous.certificate_id !== certificate.id || previous.company_id !== certificate.company_id)) {
      return createPreviewQuery({ data: null, error: { message: 'FLEET_CERTIFICATE_VISIT_PERMISSION_DENIED' } });
    }
    if (previous && !['planned', 'confirmed'].includes(String(previous.status))) {
      return createPreviewQuery({ data: null, error: { message: 'FLEET_CERTIFICATE_VISIT_NOT_EDITABLE' } });
    }
    if (previous && previous.updated_at !== args.p_expected_updated_at) {
      return createPreviewQuery({ data: null, error: { message: 'FLEET_CERTIFICATE_VISIT_CONFLICT' } });
    }
    const visitId = previous?.id ?? nextPreviewId('fleet_certificate_visits', 9831);
    const updatedAt = Math.max(Date.now(), previous ? Date.parse(String(previous.updated_at)) + 1 : 0);
    const visit = {
      id: visitId,
      company_id: certificate.company_id,
      updated_at: new Date(updatedAt).toISOString(),
      certificate_id: certificate.id,
      scheduled_start: args.p_scheduled_start,
      scheduled_end: args.p_scheduled_end,
      location: args.p_location,
      purpose: args.p_purpose,
      notes: args.p_notes,
      status: previous?.status ?? 'planned',
      assignments: assignments.map((assignment) => {
        const provider = previewRows('service_providers').find((row) => Number(row.id) === Number(assignment.providerId));
        const specialties = (provider?.specialties || []) as Array<Record<string, unknown>>;
        const contacts = (provider?.contacts || []) as Array<Record<string, unknown>>;
        const specialty = specialties.find((row) => Number(row.id) === Number(assignment.specialtyId));
        const contact = contacts.find((row) => Number(row.id) === Number(assignment.contactId));
        return {
          provider_id: provider?.id,
          specialty_id: specialty?.id,
          contact_id: contact?.id || null,
          scheduled_start: assignment.scheduledStart,
          scheduled_end: assignment.scheduledEnd,
          provider: { id: provider?.id, name: provider?.name, phone: provider?.phone, company_email: provider?.company_email },
          specialty: { id: specialty?.id, name: specialty?.name },
          contact: contact ? { id: contact.id, full_name: contact.full_name, phone: contact.phone, email: contact.email } : null,
        };
      }),
    };
    if (previous) Object.assign(previous, visit);
    else PREVIEW_ROWS.fleet_certificate_visits.push(visit);
    return createPreviewQuery({ data: visitId, error: null });
  }
  if (functionName === 'refresh_planning_notifications' || functionName === 'refresh_working_time_notifications') {
    return createPreviewQuery({ data: 0, error: null });
  }
  if (functionName === 'working_time_get_edit_settings' || functionName === 'working_time_save_edit_settings') {
    const settings = previewRows('working_time_edit_settings')[0];
    if (functionName === 'working_time_save_edit_settings') settings.unrestricted_editing_enabled = args.p_unrestricted_editing_enabled === true;
    const enabled = settings.unrestricted_editing_enabled === true;
    return createPreviewQuery({ data: { unrestricted_editing_enabled: enabled, can_use_unrestricted_editing: enabled }, error: null });
  }
  if (functionName.includes('working_time')) {
    const data = previewWorkingTimeRpc(functionName, args, previewRows);
    if (data !== undefined) return createPreviewQuery({ data, error: null });
    const edit = editWorkingTimePreview(functionName, args, PREVIEW_ROWS);
    if (edit) return createPreviewQuery(edit);
  }
  if (functionName === 'working_time_interval_recommendation' || functionName === 'working_time_phases_recommendation') {
    const phases = Array.isArray(args.p_phases) ? args.p_phases as Array<{ starts_at: string; ends_at: string }> : [{ starts_at: String(args.p_proposed_start || ''), ends_at: String(args.p_proposed_end || '') }];
    const endsAt = new Date(phases.at(-1)?.ends_at || '');
    const proposedSeconds = phases.reduce((sum, phase) => sum + Math.max(0, (new Date(phase.ends_at).getTime() - new Date(phase.starts_at).getTime()) / 1000), 0);
    const existingSeconds = 4 * 3600;
    const work24hSeconds = existingSeconds + proposedSeconds;
    const available24hSeconds = Math.max(0, 12 * 3600 - work24hSeconds);
    const status = available24hSeconds === 0 ? 'alerte' : 'conforme';
    return createPreviewQuery({
      data: {
        status,
        policy_id: 9701,
        policy_name: 'Politique démo datée',
        already_non_compliant: false,
        available_24h_seconds: available24hSeconds,
        available_7d_seconds: Math.max(0, PREVIEW_DEMO_POLICY.maxWork7DaysHours * 3600 - (28 * 3600 + proposedSeconds)),
        work_24h_seconds: work24hSeconds,
        work_7d_seconds: 28 * 3600 + proposedSeconds,
        rest_24h_seconds: 24 * 3600 - work24hSeconds,
        longest_rest_24h_seconds: 8 * 3600,
        rest_impact_seconds: -proposedSeconds,
        consecutive_rest_impact_seconds: 0,
        max_additional_seconds: available24hSeconds,
        latest_end_at: new Date(endsAt.getTime() + available24hSeconds * 1000).toISOString(),
        next_resume_at: new Date(endsAt.getTime() + 8 * 3600 * 1000).toISOString(),
        violation_codes: [],
        phase_count: phases.length,
      },
      error: null,
    });
  }
  if (functionName === 'working_time_import_upload_context') {
    return createPreviewQuery({
      data: { batch_id: 9901, storage_bucket: 'working-time-imports', storage_path: `1/preview-user/9901/${String(args.p_file_name || 'registre.xlsm')}` },
      error: null,
    });
  }
  if (functionName === 'preview_working_time_import') {
    const rows = (Array.isArray(args.p_rows) ? args.p_rows : []) as Array<Record<string, unknown>>;
    const previewRows = rows.map((row, index) => {
      const phases = (Array.isArray(row.phases) ? row.phases : []) as Array<Record<string, unknown>>;
      const effectiveSeconds = phases.reduce((total, phase) => total + Math.max(0, Number(phase.end_minute || 0) - Number(phase.start_minute || 0)) * 60, 0);
      const reportedSeconds = row.reported_work_seconds === null || row.reported_work_seconds === undefined ? null : Number(row.reported_work_seconds);
      const hasTotalMismatch = reportedSeconds !== null && reportedSeconds !== effectiveSeconds;
      return {
        id: 9910 + index,
        local_work_date: row.date,
        effective_work_seconds: effectiveSeconds,
        vessel_name: row.vessel_name || 'Navire Test',
        watch_group: index % 2 === 0 ? 'Bordée 1' : 'Bordée 2',
        status: row.excluded ? 'excluded' : hasTotalMismatch ? 'inconsistent' : 'ready',
        issue_codes: hasTotalMismatch ? ['total_mismatch'] : [],
      };
    });
    const readyRows = previewRows.filter((row) => row.status === 'ready');
    const excludedRows = previewRows.filter((row) => row.status === 'excluded');
    const inconsistentRows = previewRows.filter((row) => row.status === 'inconsistent');
    return createPreviewQuery({
      data: {
        batch_id: Number(args.p_batch_id || 9901), status: 'preview_ready', rows: previewRows,
        summary: {
          total_rows: previewRows.length, ready_rows: readyRows.length,
          excluded_rows: excludedRows.length, duplicate_rows: 0,
          inconsistent_rows: inconsistentRows.length, blocked_rows: 0,
          reported_work_seconds: rows.reduce((total, row) => total + Number(row.reported_work_seconds || 0), 0),
          effective_work_seconds: readyRows.reduce((total, row) => total + row.effective_work_seconds, 0),
        },
      },
      error: null,
    });
  }
  if (functionName === 'commit_working_time_import') {
    return createPreviewQuery({ data: { batch_id: Number(args.p_batch_id || 9901), status: 'imported', summary: { ready_rows: 2 } }, error: null });
  }
  if (functionName === 'refresh_hse_exposure_hours') {
    return createPreviewQuery({ data: { actual_days: 156, planning_days: 0, methodology_id: 9851 }, error: null });
  }
  if (functionName === 'hse_kpi_summary') {
    const endDate = new Date(`${String(args.p_ends_on || '2026-08-09')}T00:00:00Z`);
    const month = Math.max(1, Math.min(12, endDate.getUTCMonth() + 1));
    const exposureHours = 1560 * month;
    const lwdc = month >= 4 ? 1 : 0;
    const rwc = month >= 5 ? 1 : 0;
    const mtc = month >= 6 ? 2 : month >= 3 ? 1 : 0;
    const fac = month >= 7 ? 3 : month >= 5 ? 2 : month >= 2 ? 1 : 0;
    const nearMiss = Math.min(8, month);
    const observations = month * 5;
    const lostDays = lwdc ? 12 : 0;
    return createPreviewQuery({ data: {
      methodology_id: 9851, methodology_version: '2026-08', exposure_hours: exposureHours,
      FAT: 0, LWDC: lwdc, RWC: rwc, MTC: mtc, FAC: fac, near_miss: nearMiss, safety_observation: observations,
      lost_days: lostDays, LTI: lwdc,
      LTIFR: lwdc * 1000000 / exposureHours,
      TRIR: (lwdc + rwc + mtc) * 1000000 / exposureHours,
      FAR: 0,
      FAC_rate: fac * 1000000 / exposureHours,
      MTC_rate: mtc * 1000000 / exposureHours,
      RWC_rate: rwc * 1000000 / exposureHours,
      SOFR: observations * 200000 / exposureHours,
      french_frequency_rate: lwdc * 1000000 / exposureHours,
      french_severity_rate: lostDays * 1000 / exposureHours,
      configuration_complete: true,
    }, error: null });
  }
  if (functionName === 'dpr_report_projects') {
    return Promise.resolve({ data: previewRows('projects').map(({ id, project_code, title, archived_at }) => ({ id, project_code, title, archived_at: archived_at ?? null })), error: null });
  }
  if (functionName === 'dpr_entry_context') {
    const reportDate = String(args.target_date || '2026-08-01');
    const requestedVesselId = args.target_vessel_id === null || args.target_vessel_id === undefined ? 9201 : Number(args.target_vessel_id);
    const isGoury = requestedVesselId === 1;
    const selectedProject = previewRows('projects').find((project) => Number(project.id) === (isGoury ? 144 : 9001) && !project.archived_at);
    const people = previewRows('people')
      .filter((person) => person.active && (!person.hired_on || String(person.hired_on) <= reportDate) && (!person.departed_on || String(person.departed_on) >= reportDate))
      .map((person) => ({
        id: person.id,
        firstName: person.first_name,
        lastName: person.last_name,
        functionLabel: person.function_label,
        gradeLabel: person.grade_label,
        roleLabel: person.role_label,
      }));
    return createPreviewQuery({
      data: {
        issuerPersonId: 9301,
        issuerName: 'Arthur DEMO',
        vesselId: requestedVesselId,
        projectId: selectedProject?.id ?? null,
        project: selectedProject ? { id: selectedProject.id, code: selectedProject.project_code, title: selectedProject.title, archivedAt: null } : null,
        watchGroup: 'Bordée 1',
        people,
        crewPersonIds: [9301, 9303, 9304],
      },
      error: null,
    });
  }
  if (functionName === 'dpr_validator_context') {
    const captain = previewRows('people').find((person) => person.id === 9301);
    return createPreviewQuery({
      data: {
        defaultValidatorPersonId: 9301,
        people: captain ? [{
          id: captain.id,
          firstName: captain.first_name,
          lastName: captain.last_name,
          functionLabel: captain.function_label,
          gradeLabel: captain.grade_label,
          roleLabel: captain.role_label,
          isDprValidator: true,
        }] : [],
      },
      error: null,
    });
  }
  if (functionName === 'planning_project_catalog') {
    return createPreviewQuery({
      data: previewRows('projects').filter((project) => !project.archived_at).map((project) => ({
        id: project.id,
        project_code: project.project_code,
        title: project.title,
        client_name: project.client_name,
        status: project.status,
        description: project.description,
        starts_on: project.starts_on,
        ends_on: project.ends_on,
      })),
      error: null,
    });
  }
  if (functionName === 'projects_contracts') {
    return createPreviewQuery({ data: previewRows('project_contracts'), error: null });
  }
  if (functionName === 'projects_set_location') {
    const projectId = Number(args.target_project_id);
    const project = previewRows('projects').find(row => Number(row.id) === projectId);
    if (!Number.isSafeInteger(projectId) || !project || project.archived_at) {
      return createPreviewQuery({ data: null, error: { code: 'P0002', message: 'Projet de démonstration inaccessible.' } });
    }
    if (!args.target_expected_updated_at || args.target_expected_updated_at !== project.updated_at) {
      return createPreviewQuery({ data: null, error: { code: 'P0001', message: 'Le projet a été modifié par un autre utilisateur.' } });
    }
    let plan;
    try { plan = parseProjectLocationPlan(args.target_location_plan); }
    catch { return createPreviewQuery({ data: null, error: { code: '22023', message: 'La localisation du projet est invalide.' } }); }
    project.location_plan = plan;
    project.updated_at = new Date(Math.max(Date.now(), (Date.parse(String(project.updated_at)) || 0) + 1)).toISOString();
    return createPreviewQuery({ data: { ...project }, error: null });
  }
  if (functionName === 'projects_towed_assets') {
    return createPreviewQuery({ data: previewRows('project_towed_assets'), error: null });
  }
  if (functionName === 'projects_towed_drawings' || functionName === 'projects_towed_drawing_sources') {
    const data = previewRows('project_towed_assets').flatMap(row => {
      const drawing = previewTowedDrawings.get(Number(row.id));
      const automatic = functionName === 'projects_towed_drawing_sources' && (!drawing?.path || !drawing.profilePath)
        ? towedShape({
          lengthOverallM: Number(row.length_overall_m), breadthOverallM: Number(row.breadth_overall_m),
          maxDraftM: Number(row.max_draft_m), hasBow: typeof row.has_bow === 'boolean' ? row.has_bow : null,
          hasSpud: typeof row.has_spud === 'boolean' ? row.has_spud : null,
        }) : undefined;
      return row.active && (drawing || automatic) ? [{ id: Number(row.id), name: row.name, path: '', ...drawing,
        ...(automatic ? { automatic } : {}),
        ...(Number(row.length_overall_m) > 0 ? { lengthOverallM: Number(row.length_overall_m) } : {}) }] : [];
    });
    return createPreviewQuery({ data, error: null });
  }
  if (functionName === 'projects_save_towed_drawing' || functionName === 'projects_save_towed_drawings') {
    const id = Number(args.p_asset_id);
    if (!previewRows('project_towed_assets').some(row => Number(row.id) === id && row.active)) {
      return createPreviewQuery({ data: null, error: PREVIEW_WRITE_ERROR });
    }
    const single = functionName === 'projects_save_towed_drawing';
    const drawing = { path: '', ...previewTowedDrawings.get(id) };
    for (const [view, image] of [['path', single ? args.p_image : args.p_plan], ['profilePath', args.p_profile]] as const) {
      if (typeof image !== 'string' || !image) continue;
      const path = id + '/' + crypto.randomUUID() + (image.startsWith('/9j/') ? '.jpg' : '.png');
      previewTowedFiles.set(path, image);
      drawing[view] = path;
    }
    previewTowedDrawings.set(id, drawing);
    return createPreviewQuery({ data: single ? drawing.path : drawing, error: null });
  }
  if (functionName === 'projects_read_towed_drawing') {
    return createPreviewQuery({ data: previewTowedFiles.get(String(args.p_path)) ?? null, error: null });
  }
  if (functionName === 'projects_save_towed_asset') {
    const requestedId = Number(args.target_towed_asset_id || 0);
    let asset = previewRows('project_towed_assets').find((row) => Number(row.id) === requestedId);
    if (!asset) {
      asset = { id: nextPreviewId('project_towed_assets', 9351), active: true };
      PREVIEW_ROWS.project_towed_assets.push(asset);
    }
    Object.assign(asset, {
      name: String(args.target_name || ''),
      asset_type: args.target_asset_type || null,
      length_overall_m: args.target_length_overall_m ?? null,
      breadth_overall_m: args.target_breadth_overall_m ?? null,
      max_draft_m: args.target_max_draft_m ?? null,
      light_displacement_t: args.target_light_displacement_t ?? null,
      has_bow: 'target_has_bow' in args ? args.target_has_bow : asset.has_bow ?? null,
      has_spud: 'target_has_spud' in args ? args.target_has_spud : asset.has_spud ?? null,
      flag: args.target_flag || null,
      classification_society: args.target_classification_society || null,
      registration_number: args.target_registration_number || null,
      owner_name: args.target_owner_name || null,
      hull_machinery_insurer: args.target_hull_machinery_insurer || null,
      liability_insurer: args.target_liability_insurer || null,
      photo_url: args.target_photo_url || null,
      photo_storage_path: args.target_photo_storage_path || null,
    });
    return createPreviewQuery({ data: asset.id, error: null });
  }
  if (functionName === 'projects_archive_towed_asset') {
    const asset = previewRows('project_towed_assets').find(
      (row) => Number(row.id) === Number(args.target_towed_asset_id),
    );
    if (asset) asset.active = false;
    return createPreviewQuery({ data: null, error: null });
  }
  if (functionName === 'projects_planning_occurrences') {
    return createPreviewQuery({
      data: previewRows('planning_projects').map((occurrence) => ({
        ...occurrence,
        vessel_ids: [occurrence.primary_vessel_id, occurrence.secondary_vessel_id].filter(Boolean),
        vessel_names: [occurrence.primary_vessel_name, occurrence.secondary_vessel_name].filter(Boolean),
      })),
      error: null,
    });
  }
  if (functionName === 'planning_project_clients') {
    return createPreviewQuery({
      data: previewRows('clients').map((client) => ({ id: client.id, name: client.name, active: client.active })),
      error: null,
    });
  }
  if (functionName === 'clients_save') {
    const requestedId = Number(args.target_client_id || 0);
    let client = previewRows('clients').find((row) => Number(row.id) === requestedId);
    if (!client) {
      client = {
        id: nextPreviewId('clients', 9102),
        archived_at: null,
        sharepoint_item_id: null,
        sharepoint_list_title: null,
        source_label: 'seapilot-preview',
        source_modified_at: null,
      };
      PREVIEW_ROWS.clients.push(client);
    }
    Object.assign(client, {
      name: String(args.target_name || ''),
      represented_by: args.target_represented_by || null,
      code: args.target_code || null,
      email: args.target_email || null,
      phone: args.target_phone || null,
      address: args.target_address || null,
      postal_code: args.target_postal_code || null,
      city: args.target_city || null,
      country: args.target_country || null,
      website: args.target_website || null,
      logo_url: args.target_logo_url || null,
      logo_storage_path: args.target_logo_storage_path || null,
      active: args.target_active !== false,
      updated_at: new Date().toISOString(),
    });
    return createPreviewQuery({ data: client, error: null });
  }
  if (functionName === 'clients_archive') {
    const client = previewRows('clients').find((row) => Number(row.id) === Number(args.target_client_id));
    if (client) {
      client.active = false;
      client.archived_at = new Date().toISOString();
    }
    return createPreviewQuery({ data: null, error: null });
  }
  if (functionName === 'planning_schedule_catalog_project') {
    return createPreviewQuery(schedulePreviewProject(args));
  }
  if (functionName === 'planning_create_out_of_project') {
    const vessel = previewVessel(Number(args.target_primary_vessel_id));
    return createPreviewQuery(insertPreviewOutOfProject({
      title: planningOutOfProjectTitle(String(args.target_title || '')),
      starts_on: args.target_starts_on,
      ends_on: args.target_starts_on,
      primary_vessel_id: vessel.id,
      primary_vessel_name: vessel.name,
      status: 'Brouillon',
    }));
  }
  if (functionName === 'planning_create_and_schedule_project' || functionName === 'planning_create_quick_project') {
    if (functionName === 'planning_create_quick_project') args = { ...args, target_status: 'Brouillon' };
    const vessel = previewVessel(Number(args.target_primary_vessel_id));
    const client = previewRows('clients').find((row) => Number(row.id) === Number(args.target_client_id));
    const projectId = nextPreviewId('projects', 9002);
    const project = {
      id: projectId,
      project_code: `P${projectId - 8100}`,
      title: String(args.target_title || ''),
      client_id: client?.id || null,
      client_name: String(client?.name || ''),
      primary_vessel_id: vessel.id,
      primary_vessel_name: vessel.name,
      starts_on: String(args.target_starts_on || ''),
      ends_on: String(args.target_starts_on || ''),
      status: String(args.target_status || 'A planifier'),
      description: String(args.target_description || ''),
      source_label: 'seapilot-planning-preview',
      archived_at: null,
      updated_at: new Date().toISOString(),
    };
    PREVIEW_ROWS.projects.push(project);
    return createPreviewQuery(schedulePreviewProject({
      ...args,
      target_project_id: projectId,
      target_ends_on: args.target_starts_on,
    }));
  }
  if (functionName === 'planning_create_project_client') {
    const client = {
      id: nextPreviewId('clients', 9102),
      name: String(args.target_name || ''),
      code: String(args.target_code || ''),
      email: String(args.target_email || ''),
      phone: String(args.target_phone || ''),
      city: String(args.target_city || ''),
      country: String(args.target_country || ''),
      active: true,
      source_label: 'seapilot-planning-preview',
      archived_at: null,
      updated_at: new Date().toISOString(),
    };
    PREVIEW_ROWS.clients.push(client);
    return createPreviewQuery({ data: [client], error: null });
  }
  if (functionName === 'projects_delete_planning_occurrence') {
    return createPreviewQuery(deletePreviewProjectOperation(args));
  }
  return createPreviewQuery({ data: null, error: PREVIEW_WRITE_ERROR });
}

const employmentContractPreview = createEmploymentContractPreview({ people: () => PREVIEW_ROWS.people, signaturePng: previewSignaturePng });
const qhseEventsPreview = createQhseEventsPreview(previewRows, PREVIEW_CERTIFICATE_VESSELS);

let previewFleetLayout: unknown = null;
function previewFleetLayoutTable() {
  return {
    select: () => createPreviewQuery({ data: previewFleetLayout, error: null }),
    upsert: ({ layout }: { layout: unknown }) => {
      previewFleetLayout = { layout };
      return createPreviewQuery({ data: previewFleetLayout, error: null });
    },
  };
}

export const previewSupabaseClient = {
  workingTimeDemo: true,
  resolveProcessPerformanceTaskLinks: resolvePerformancePreviewDashboardLinks,
  from: (table: string) => workingTimePreviewTable(table, PREVIEW_ROWS) || employmentContractPreview.from(table) || qhseEventsPreview.from(table) || performancePreviewTable(table) || (table === 'admin_people_directory'
    ? createPreviewQuery({ data: visiblePreviewRows('people'), error: null })
    : table === 'planning_boarding_certificate_aliases' ? createPreviewQuery({ data: [], error: null }, true)
    : table === 'fleet_vessel_layouts' ? previewFleetLayoutTable()
    : table === 'fleet_certificate_categories' ? previewFleetCertificateCategoryTable()
    : table === 'planning_operations_view' ? previewPlanningOperationsQuery()
    : table === 'vessels' ? createPreviewVesselQuery() : table === 'planning_projects' ? previewPlanningProjectsQuery() : table in PREVIEW_ROWS
    ? createPreviewQuery({ data: visiblePreviewRows(table), error: null }, table === 'useful_links' || table === 'useful_link_categories', table)
    : createPreviewQuery({ data: null, error: PREVIEW_WRITE_ERROR })),
  rpc: (functionName: string, args?: Record<string, unknown>) => previewRpc(functionName, args),
  auth: {
    getUser: () => Promise.resolve({ data: { user: { id: 'preview-user', email: 'preview@bbtm.local' } }, error: null }),
  },
  functions: {
    invoke: (functionName: string, options?: { body?: Record<string, unknown> }) => {
      if (functionName === 'admin-invite-user') {
        const email = String(options?.body?.email || '').toLowerCase();
        return Promise.resolve({
          data: email === 'quota-demo@bbtm.fr'
            ? {
                invitation: { invitationId: 9901 },
                delivery: 'manual_link',
                activationLink: 'https://preview.supabase.invalid/auth/v1/verify?token=preview-only',
              }
            : { invitation: { invitationId: 9901 }, delivery: 'email', activationLink: null },
          error: null,
        });
      }

      return Promise.resolve({ data: null, error: PREVIEW_WRITE_ERROR });
    },
  },
  storage: {
    from: (bucket: string) => bucket === FLEET_CAPACITY_PLANS_BUCKET ? previewCapacityPlanStorage
      : bucket === 'qhse-event-files' ? qhseEventsPreview.storage
      : employmentContractPreview.storage(bucket) || ({
      createSignedUrl: (path: string) => Promise.resolve(!seaOperationPreviewDocumentLocationVisible(bucket, path)
        ? { data: null, error: { code: '42501', message: 'Document de démonstration supprimé.' } } : {
        data: {
          signedUrl: previewStorageAssetUrl(bucket, path),
        },
        error: null,
      }),
      createSignedUrls: (paths: string[]) => Promise.resolve({
        data: paths.map((path) => ({ path, signedUrl: path.startsWith('demo/') ? `/${path}` : '' })), error: null,
      }),
      download: async (path: string) => {
        const employmentResult = employmentContractPreview.download(bucket, path);
        if (employmentResult) return employmentResult;
        if (!seaOperationPreviewDocumentLocationVisible(bucket, path)) return { data: null, error: { code: '42501', message: 'Document de démonstration supprimé.' } };
        if (bucket === 'qhse-policy-attachments') {
          const upload = Array.from(previewQhseUploads.values()).find((file) => file.path === path);
          return upload?.blob ? { data: upload.blob, error: null } : { data: null, error: PREVIEW_WRITE_ERROR };
        }
        const assetUrl = previewStorageAssetUrl(bucket, path);
        if (!assetUrl) return { data: previewSignaturePng(), error: null };
        const response = await fetch(assetUrl);
        return response.ok
          ? { data: await response.blob(), error: null }
          : { data: null, error: PREVIEW_WRITE_ERROR };
      },
      upload: (_path: string, _file: Blob, options?: { contentType?: string }) => {
        if (bucket === 'qhse-policy-attachments') {
          const upload = Array.from(previewQhseUploads.values()).find((file) => file.path === _path);
          if (!upload || upload.finalized || upload.blob || upload.mimeType !== options?.contentType || upload.sizeBytes !== _file.size) return Promise.resolve({ data: null, error: PREVIEW_WRITE_ERROR });
          upload.blob = _file;
          upload.url = typeof URL.createObjectURL === 'function' ? URL.createObjectURL(_file) : '';
          return Promise.resolve({ data: { path: _path }, error: null });
        }
        return (
        bucket === 'project-catalog-media'
        || bucket === 'action-plan-evidence'
        || (bucket === 'working-time-imports' && options?.contentType === 'application/vnd.ms-excel.sheet.macroEnabled.12')
      )
        ? Promise.resolve({ data: { path: _path }, error: null })
        : Promise.resolve({ data: null, error: PREVIEW_WRITE_ERROR });
      },
      remove: (paths: string[]) => {
        if (bucket === 'qhse-policy-attachments') {
          const uploads = Array.from(previewQhseUploads.values()).filter((file) => paths.includes(file.path));
          if (uploads.some((file) => file.finalized)) return Promise.resolve({ data: null, error: PREVIEW_WRITE_ERROR });
          uploads.forEach((file) => { if (file.url) URL.revokeObjectURL(file.url); previewQhseUploads.delete(file.id); });
          return Promise.resolve({ data: uploads.map((file) => ({ name: file.path })), error: null });
        }
        return bucket === 'project-catalog-media' || bucket === 'service-note-files'
        ? Promise.resolve({ data: [], error: null })
        : Promise.resolve({ data: null, error: PREVIEW_WRITE_ERROR });
      },
    }),
  },
} as unknown as SupabaseClient;

export const previewQuoteSupabaseClient = {
  ...previewSupabaseClient,
  rpc: (functionName: string, args: Record<string, unknown> = {}) => {
    if (functionName === 'projects_peek_next_code') {
      return createPreviewQuery({ data: `P${nextPreviewId('projects', 9002) - 8100}`, error: null });
    }
    if (functionName === 'projects_save_with_location') {
      return createPreviewQuery(savePreviewProjectWithLocation(args));
    }
    return previewRpc(functionName, args);
  },
} as unknown as SupabaseClient;
