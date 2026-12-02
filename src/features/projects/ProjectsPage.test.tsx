import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProjectsPage } from './ProjectsPage';
import { emptyProjectLocationPlan, type ProjectLocationPlan } from './projectLocation';
import { emptySeaOperationWaypoint } from '../seaOperations/seaOperationModel';
import { DEFAULT_PROJECT_DOCUMENT_CATEGORIES } from './projectDocumentCategories';
import type { ComponentProps } from 'react';
import type { ProjectLocationEditor } from './ProjectLocationEditor';

const documentGenerationMocks = vi.hoisted(() => ({
  downloadGeneratedProjectDocument: vi.fn(),
  generateProjectDocument: vi.fn(),
}));
const operationSelectionMocks = vi.hoisted(() => ({ fetch: vi.fn(), save: vi.fn() }));
vi.mock('./projectSeaOperationDocumentsQueries', () => ({ fetchProjectSeaOperationDocuments: operationSelectionMocks.fetch, saveProjectSeaOperationDocument: operationSelectionMocks.save }));
const documentDeletionMocks = vi.hoisted(() => ({ snapshot: vi.fn(), remove: vi.fn() }));
vi.mock('./projectDocumentDeletion', () => ({ fetchProjectDocumentDeletionSnapshot: documentDeletionMocks.snapshot, deleteProjectDocument: documentDeletionMocks.remove }));

const documentStorageMocks = vi.hoisted(() => ({
  createProjectDocumentBundle: vi.fn(),
  storeGeneratedProjectDocument: vi.fn(),
  storeOperationDocuments: vi.fn(),
  storeProjectAttachment: vi.fn(),
}));

vi.mock('./projectDocumentGeneration', () => documentGenerationMocks);
// Raster previews have their own byte-loading/rendering tests; avoid private reads on mount here.
vi.mock('./ProjectDocumentThumbnail', () => ({ ProjectDocumentThumbnail: () => <span className="project-document-thumbnail" aria-hidden="true">Aperçu de test</span> }));
// Geometry gestures are exercised by ProjectDetailMap/ProjectLocationEditor tests;
// this suite keeps the edit surface small while testing the real page and scoped RPC.
vi.mock('./ProjectLocationEditor', () => ({ ProjectLocationEditor: ({ value, onChange, disabled }: ComponentProps<typeof ProjectLocationEditor>) => {
  const plan = value ?? emptyProjectLocationPlan();
  return <fieldset disabled={disabled} aria-label="Éditeur de localisation de test">
    <input aria-label="ETD de la localisation" value={plan.etd} onChange={event => onChange({ ...plan, etd: event.target.value })} />
    {plan.waypoints.map((point, index) => <input key={point.id} aria-label={`Description · Waypoint ${index + 1}`} value={point.descriptionVhf} onChange={event => onChange({ ...plan, waypoints: plan.waypoints.map(item => item.id === point.id ? { ...item, descriptionVhf: event.target.value } : item) })} />)}
    {plan.points.map((point, index) => <input key={point.id} aria-label={`Description · Point isolé ${index + 1}`} value={point.descriptionVhf} onChange={event => onChange({ ...plan, points: plan.points.map(item => item.id === point.id ? { ...item, descriptionVhf: event.target.value } : item) })} />)}
    {plan.zones.map((zone, index) => <input key={zone.id} aria-label={`Nom · zone ${index + 1}`} value={zone.name} onChange={event => onChange({ ...plan, zones: plan.zones.map(item => item.id === zone.id ? { ...item, name: event.target.value } : item) })} />)}
  </fieldset>;
} }));
vi.mock('./projectDocumentStorage', async (importOriginal) => ({
  ...await importOriginal<typeof import('./projectDocumentStorage')>(),
  ...documentStorageMocks,
}));

const atlantiqueProjectRow = {
  archived_at: null,
  charter_ends_at: '2026-07-15T18:00:00+02:00',
  charter_starts_at: '2026-07-01T08:00:00+02:00',
  client_id: 50,
  client_name: 'Ifremer',
  client_sharepoint_item_id: '50',
  contract_type: 'SUPPLYTIME 2017',
  delivery_at: '2026-07-01T08:00:00+02:00',
  delivery_port: 'Brest',
  description: 'Campagne bathymétrie',
  ends_on: '2026-07-15',
  id: 880,
  is_diving_support: false,
  is_rov_support: true,
  operation_area: 'Atlantique Nord',
  primary_vessel_id: 12,
  primary_vessel_name: 'COTENTIN',
  primary_vessel_sharepoint_item_id: '12',
  project_code: 'P1086',
  redelivery_at: '2026-07-15T18:00:00+02:00',
  redelivery_port: 'Saint-Nazaire',
  secondary_vessel_id: null,
  secondary_vessel_name: null,
  secondary_vessel_sharepoint_item_id: null,
  sharepoint_item_id: '880',
  sharepoint_list_title: 'BBTM - Projets',
  source_label: 'SharePoint',
  source_modified_at: '2026-07-14T12:00:00Z',
  starts_on: '2026-07-01',
  status: 'Contrat signé',
  title: 'Campagne Atlantique 2026',
  updated_at: '2026-07-15T10:00:00Z',
};

const mancheProjectRow = {
  ...atlantiqueProjectRow,
  charter_ends_at: '2026-08-12T18:00:00+02:00',
  charter_starts_at: '2026-08-01T08:00:00+02:00',
  client_id: 51,
  client_name: 'Cerema',
  client_sharepoint_item_id: '51',
  delivery_at: '2026-08-01T08:00:00+02:00',
  delivery_port: 'Cherbourg',
  description: 'Préparation dragage',
  ends_on: '2026-08-12',
  id: 881,
  is_rov_support: false,
  operation_area: 'Manche',
  primary_vessel_id: 13,
  primary_vessel_name: 'SUROIT',
  primary_vessel_sharepoint_item_id: '13',
  project_code: 'P1087',
  redelivery_at: '2026-08-12T18:00:00+02:00',
  redelivery_port: 'Le Havre',
  sharepoint_item_id: '881',
  starts_on: '2026-08-01',
  status: 'Offre transmise',
  title: 'Campagne Manche 2026',
};

const atlantiqueContractRow = {
  archived_at: null,
  auto_extension_period: 'Voyage',
  charter_hire: 12000,
  demobilisation_fee: 1000,
  extension_count: 1,
  extension_duration: 5,
  extension_hire: 13000,
  extension_unit: 'jours',
  fee_currency: 'EUR',
  hire_currency: 'EUR',
  hire_unit: 'jour',
  id: 10,
  max_audit_period: '30 jours',
  max_extension_days: 10,
  mobilisation_fee: 2000,
  owner_identity: 'Armateur BBTM, Brest',
  project_id: 880,
  sharepoint_item_id: '880',
  sharepoint_list_title: 'BBTM - Projets',
  source_label: 'SharePoint',
  source_modified_at: '2026-07-14T12:00:00Z',
  supplytime_data: {
    box05_cancelling_date: '30 juin 2026 à 18 h',
    box20_charter_hire: '12 000 EUR par jour',
    box34_additional_clauses: 'Clauses particulières Atlantique',
  },
  supplytime_schema_version: 'supplytime-2017-v1',
  vessel_assignment_limit: 'Europe occidentale',
};

const atlantiqueHirePeriodRow = {
  id: 101,
  project_id: 880,
  contract_id: 10,
  starts_on: '2026-07-01',
  ends_on: null,
  charter_hire: 12000,
  hire_currency: 'EUR',
  hire_unit: 'jour',
};

const atlantiqueProjectDocumentRow = {
  category_key: 'planning',
  file_extension: 'pdf',
  file_name: 'Plan projet Atlantique.pdf',
  file_size_bytes: 2048,
  file_url: 'https://bbtm668.sharepoint.com/sites/QHSE/Documents%20Projets/P1086/plan-atlantique.pdf',
  folder_path: '/sites/QHSE/Documents Projets/P1086',
  id: 882,
  is_folder: false,
  mime_type: 'application/pdf',
  notes: '',
  project_code: 'P1086',
  project_id: 880,
  project_sharepoint_item_id: '880',
  project_title: 'Campagne Atlantique 2026',
  sharepoint_item_id: '882',
  sharepoint_drive_id: 'drive-projects',
  sharepoint_drive_item_id: 'item-882',
  sharepoint_list_id: 'list-projects',
  sharepoint_list_title: 'Documents Projets',
  source_label: 'SharePoint',
  source_modified_at: '2026-07-14T12:00:00Z',
  source_sharepoint_id: '882',
  title: 'Plan projet Atlantique.pdf',
};

const mancheProjectDocumentRow = {
  ...atlantiqueProjectDocumentRow,
  file_name: 'Plan projet Manche.pdf',
  file_url: 'https://bbtm668.sharepoint.com/sites/QHSE/Documents%20Projets/P1087/plan-manche.pdf',
  id: 883,
  project_code: 'P1087',
  project_id: 881,
  project_sharepoint_item_id: '881',
  project_title: 'Campagne Manche 2026',
  sharepoint_drive_item_id: 'item-883',
  sharepoint_item_id: '883',
  title: 'Plan projet Manche.pdf',
};

const atlantiqueContractDocumentRow = {
  ...atlantiqueProjectDocumentRow,
  category_key: 'contract',
  file_name: 'Contrat Atlantique signé.pdf',
  file_url: 'https://bbtm668.sharepoint.com/sites/QHSE/Documents%20Contractuels/P1086/contrat-atlantique.pdf',
  folder_path: '/sites/QHSE/Documents Contractuels/P1086',
  id: 884,
  sharepoint_item_id: '884',
  sharepoint_drive_id: 'drive-contracts',
  sharepoint_drive_item_id: 'item-884',
  sharepoint_list_id: 'list-contracts',
  sharepoint_list_title: 'Documents Contractuels',
  storage_bucket: 'project-files',
  storage_migrated_at: '2026-08-29T06:45:00Z',
  storage_path: 'projects/880/contract-documents/884-Contrat-Atlantique-signe.pdf',
  storage_sha256: 'a'.repeat(64),
  title: 'Contrat Atlantique signé.pdf',
};

const ifremerClientRow = {
  active: true,
  address: '',
  archived_at: null,
  city: 'Brest',
  code: 'IFR',
  country: 'France',
  email: 'contact@ifremer.test',
  id: 50,
  name: 'Ifremer',
  phone: '',
  postal_code: '29200',
  sharepoint_item_id: '50',
  sharepoint_list_title: 'BBTM - Clients',
  source_label: 'SharePoint',
  source_modified_at: '2026-07-14T12:00:00Z',
  updated_at: '2026-07-15T10:00:00Z',
};

const ceremaClientRow = { ...ifremerClientRow, city: 'Rouen', code: 'CER', email: '', id: 51, name: 'Cerema' };

const atlantiquePlanningOccurrenceRows = [
  {
    catalog_project_id: 880,
    created_at: '2026-06-01T08:00:00Z',
    description: 'Rotation 1',
    charter_hire: 12000,
    hire_currency: 'EUR',
    hire_unit: 'jour',
    ends_on: '2026-07-03',
    id: 1201,
    primary_vessel_id: 12,
    primary_vessel_name: 'COTENTIN',
    source_label: 'BBTM',
    starts_on: '2026-07-01',
    status: 'Planifié',
  },
  {
    catalog_project_id: 880,
    created_at: '2026-06-05T08:00:00Z',
    description: 'Rotation 2',
    charter_hire: 13500,
    hire_currency: 'EUR',
    hire_unit: 'jour',
    ends_on: '2026-07-10',
    id: 1202,
    primary_vessel_id: 12,
    primary_vessel_name: 'COTENTIN',
    source_label: 'BBTM',
    starts_on: '2026-07-08',
    status: 'À planifier',
  },
];

interface MockSource {
  data: unknown[] | null;
  error: unknown;
}

function createClient(
  overrides: Partial<Record<string, MockSource>> = {},
  rpcResult: { data: unknown; error: unknown } = {
    data: { id: 990, project_code: 'P1196', title: 'Projet BBTM', updated_at: '2026-07-16T08:00:00Z' },
    error: null,
  },
) {
  const sources: Record<string, MockSource> = {
    clients: { data: [ifremerClientRow, ceremaClientRow], error: null },
    contract_documents: { data: [atlantiqueContractDocumentRow], error: null },
    planning_projects: { data: atlantiquePlanningOccurrenceRows, error: null },
    project_contracts: { data: [atlantiqueContractRow], error: null },
    project_contract_hire_periods: { data: [atlantiqueHirePeriodRow], error: null },
    project_documents: { data: [atlantiqueProjectDocumentRow, mancheProjectDocumentRow], error: null },
    project_document_categories: { data: DEFAULT_PROJECT_DOCUMENT_CATEGORIES.map((category) => ({ active: category.active, category_key: category.key, display_order: category.displayOrder, label: category.label, parent_key: category.parentKey })), error: null },
    project_generated_documents: { data: [], error: null },
    projects: { data: [atlantiqueProjectRow, mancheProjectRow], error: null },
    vessels: {
      data: [
        { id: 12, name: 'COTENTIN', acronym: 'COT', active: true, fleet_exit_on: null, sharepoint_item_id: '12' },
        { id: 13, name: 'SUROIT', acronym: 'SUR', active: true, fleet_exit_on: null, sharepoint_item_id: '13' },
      ],
      error: null,
    },
    ...overrides,
  };
  const from = vi.fn((table: string) => {
    const result = sources[table] || { data: [], error: null };
    const promise = Promise.resolve(result);
    const query: Record<string, unknown> = {
      then: promise.then.bind(promise),
      catch: promise.catch.bind(promise),
    };
    query.select = vi.fn(() => query);
    query.eq = vi.fn(() => query);
    query.is = vi.fn(() => query);
    query.gte = vi.fn(() => query);
    query.in = vi.fn(() => query);
    query.range = vi.fn(() => query);
    query.lte = vi.fn(() => query);
    query.or = vi.fn(() => query);
    query.order = vi.fn(() => query);
    query.gt = vi.fn(() => query);
    query.limit = vi.fn(() => query);
    query.maybeSingle = vi.fn(() => Promise.resolve({
      data: Array.isArray(result.data) ? result.data[0] || null : result.data,
      error: result.error,
    }));
    return query;
  });

  const rpc = vi.fn().mockImplementation((functionName: string) => (
    ['document_drive_lookup', 'document_blob_lookup'].includes(functionName)
      ? Promise.resolve({ data: null, error: null })
      : functionName === 'projects_planning_occurrences'
      ? Promise.resolve({ data: atlantiquePlanningOccurrenceRows, error: null })
      : functionName === 'projects_contracts'
        ? Promise.resolve(sources.project_contracts)
      : Promise.resolve(rpcResult)
  ));
  const createSignedUrl = vi.fn().mockResolvedValue({
    data: { signedUrl: 'https://storage.example/project-attachment-signed' },
    error: null,
  });
  const storage = { from: vi.fn(() => ({ createSignedUrl })) };
  return { client: { from, rpc, storage }, createSignedUrl, from, rpc };
}

function editableMapPlan(): ProjectLocationPlan {
  return { ...emptyProjectLocationPlan(), etd: '2026-07-15T08:00', charts: '7000 - 7001', includeInPdf: true,
    waypoints: [{ ...emptySeaOperationWaypoint('route-1'), number: '1', descriptionVhf: 'Départ', latitude: '49.6', longitude: '-1.5', eta: '2026-07-15T08:00', etaMode: 'manual' }],
    points: [{ ...emptySeaOperationWaypoint('isolated-1'), number: 'OSS', latitude: '49.7', longitude: '-1.4', isolatedPointIcon: 'platform' }],
    zones: [{ id: 'works', name: 'Zone de travaux', vertices: [{ latitude: '49.6', longitude: '-1.5' }, { latitude: '49.7', longitude: '-1.5' }, { latitude: '49.7', longitude: '-1.4' }] }] };
}
async function openEditableMap() {
  fireEvent.click(await screen.findByRole('button', { name: 'P1086 Campagne Atlantique 2026' }));
  fireEvent.click(screen.getByRole('tab', { name: 'Carte' }));
  fireEvent.click(screen.getByRole('button', { name: 'Modifier la carte' }));
}
const changeMapDescription = () => fireEvent.change(screen.getByLabelText('Description · Waypoint 1'), { target: { value: 'Départ modifié' } });
function mapPromise<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(accept => { resolve = accept; }); return { promise, resolve }; }

describe('ProjectsPage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-07-15T12:00:00Z'));
    vi.clearAllMocks();
    operationSelectionMocks.fetch.mockResolvedValue({ configured: false, documents: [] });
    documentGenerationMocks.generateProjectDocument.mockResolvedValue({
      blob: new Blob(['pdf'], { type: 'application/pdf' }),
      fileName: 'P1086 - Offre - R1.pdf',
      mimeType: 'application/pdf',
    });
    documentStorageMocks.storeGeneratedProjectDocument.mockResolvedValue({
      fileName: 'P1086 - Offre - R1.pdf',
      folderPath: 'projects/880/generated/bimco_supplytime/r1',
      id: 1,
      storageBucket: 'project-files',
      storagePath: 'projects/880/generated/bimco_supplytime/r1/P1086-BIMCO-R1.pdf',
      webUrl: '',
    });
    documentStorageMocks.createProjectDocumentBundle.mockResolvedValue({
      blob: new Blob(['zip'], { type: 'application/zip' }),
      fileName: 'P1086 - BIMCO - R1 - avec pièces jointes.zip',
      mimeType: 'application/zip',
    });
    documentStorageMocks.storeOperationDocuments.mockResolvedValue({ failed: [], stored: [] });
    documentDeletionMocks.snapshot.mockReset();
    documentDeletionMocks.remove.mockReset();
    documentStorageMocks.storeProjectAttachment.mockResolvedValue({ fileName: 'Rapport HSE.pdf', folderPath: 'projects/880/attachments/hse', id: 9901, storageBucket: 'project-files', storagePath: 'projects/880/attachments/hse/report.pdf', webUrl: '' });
  });

  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it.each(['generated', 'project', 'contract'])('reclassifies the %s document without changing another source with the same numeric ID', async source => {
    const generated = { id: 91, project_id: 880, category_key: 'hse', subcategory_key: null, expires_on: null, document_type: 'project_attachment',
      planning_occurrence_id: null, mime_type: 'application/pdf', file_size_bytes: 512, sharepoint_web_url: null, sharepoint_folder_path: null,
      storage_bucket: 'project-files', storage_path: 'projects/880/attachments/rapport.pdf', created_at: '2026-07-15T10:00:00Z', file_name: 'Rapport HSE.pdf' };
    const projectDocument = { ...atlantiqueProjectDocumentRow, id: 91, category_key: 'hse', subcategory_key: null };
    const contractDocument = { ...atlantiqueContractDocumentRow, id: 91, category_key: 'billing', subcategory_key: null };
    const files = { generated: generated.file_name, project: projectDocument.file_name, contract: contractDocument.file_name };
    const { client, from, rpc } = createClient({ project_generated_documents: { data: [generated], error: null },
      project_documents: { data: [projectDocument], error: null }, contract_documents: { data: [contractDocument], error: null } });
    render(<ProjectsPage client={client as never} roles={['admin']} />);
    fireEvent.click(await screen.findByRole('button', { name: /P1086 Campagne Atlantique 2026/ }));
    fireEvent.click(screen.getByRole('tab', { name: 'Documents' }));
    const fileName = files[source as keyof typeof files];
    const action = screen.getByRole('button', { name: `Modifier la catégorie de ${fileName}` });
    await waitFor(() => expect(action).toBeEnabled());
    fireEvent.click(action);
    const dialog = screen.getByRole('dialog', { name: 'Modifier la catégorie' });
    expect(within(dialog).getByLabelText('Catégorie')).toHaveValue(source === 'contract' ? 'billing' : 'hse');
    fireEvent.change(within(dialog).getByLabelText('Catégorie'), { target: { value: 'toilette_de_mer' } });
    const readsBeforeSave = from.mock.calls.length;
    rpc.mockResolvedValueOnce({ data: { project_id: '880', document_id: `${source}:91`, category_key: 'toilette_de_mer', subcategory_key: null }, error: null });
    fireEvent.submit(dialog);
    await screen.findByText(`La catégorie du document « ${fileName} » a été enregistrée.`);
    expect(rpc).toHaveBeenCalledWith('projects_set_document_category', {
      target_project_id: '880', target_document_id: `${source}:91`, target_category_key: 'toilette_de_mer', target_subcategory_key: null,
      target_expected_category_key: source === 'contract' ? 'billing' : 'hse', target_expected_subcategory_key: null,
    });
    expect(screen.getByRole('tab', { name: 'Documents' })).toHaveAttribute('aria-selected', 'true');
    expect(from.mock.calls).toHaveLength(readsBeforeSave);
    for (const [otherSource, otherFile] of Object.entries(files)) {
      const category = otherSource === source ? 'Toilette de Mer' : otherSource === 'contract' ? 'Facturation' : 'HSE';
      expect(within(screen.getByRole('list', { name: `Documents · ${category}` })).getByText(otherFile, { exact: true })).toBeVisible();
    }
    fireEvent.click(screen.getByRole('tab', { name: 'Opérations' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Documents' }));
    await waitFor(() => expect(within(screen.getByRole('list', { name: 'Documents · Toilette de Mer' })).getByText(fileName, { exact: true })).toBeVisible());
  });

  it('adds a classified document directly from Documents and immediately exposes its fresh private reader', async () => {
    const user = userEvent.setup(); const { client, from, createSignedUrl } = createClient();
    render(<ProjectsPage client={client as never} roles={['admin']} />);
    await user.click(await screen.findByRole('button', { name: /P1086 Campagne Atlantique 2026/ }));
    await user.click(screen.getByRole('button', { name: 'Documents Projets' }));
    expect(screen.getByRole('tab', { name: 'Documents' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('link', { name: 'Ouvrir SharePoint' })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Ajouter un document' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Ajouter un document' }));
    await user.upload(dialog.getByLabelText('Fichier'), new File(['%PDF'], 'Rapport HSE.pdf', { type: 'application/pdf' }));
    await user.selectOptions(dialog.getByLabelText('Catégorie'), 'hse');
    await user.selectOptions(dialog.getByLabelText('Sous-catégorie'), 'hse_audits');
    const readsBeforeUpload = from.mock.calls.length;
    expect((dialog.getByLabelText('Fichier') as HTMLInputElement).files).toHaveLength(1);
    expect(dialog.getByLabelText('Catégorie')).toBeValid();
    expect(dialog.getByRole('button', { name: 'Ajouter au projet' })).toBeEnabled();
    // jsdom's required-file validation ignores the synthetic FileList supplied by userEvent.upload.
    fireEvent.submit(screen.getByRole('dialog', { name: 'Ajouter un document' }));
    expect(documentStorageMocks.storeProjectAttachment).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Rapport HSE.pdf')).toBeVisible();
    expect(screen.getByText('Le document « Rapport HSE.pdf » a été ajouté au projet.')).toBeVisible();
    expect(from.mock.calls).toHaveLength(readsBeforeUpload);
    expect(documentStorageMocks.storeProjectAttachment).toHaveBeenCalledWith(client, { projectId: 880, draft: expect.objectContaining({ categoryKey: 'hse', subcategoryKey: 'hse_audits', expiresOn: '', file: expect.any(File) }) });
    await user.click(screen.getByRole('button', { name: /Ouvrir le document.*Rapport HSE.pdf/ }));
    await waitFor(() => expect(createSignedUrl).toHaveBeenCalledWith('projects/880/attachments/hse/report.pdf', 300));
    await user.selectOptions(screen.getByLabelText('Catégorie'), 'billing');
    expect(screen.queryByText('Rapport HSE.pdf')).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Catégorie'), 'hse');
    expect(screen.getByText('Rapport HSE.pdf')).toBeVisible();
  });

  it.each(['marin', 'capitaine'] as const)('keeps Documents readable without catalogue or upload writes for %s fixtures', async (role) => {
    const user = userEvent.setup(); const { client } = createClient();
    render(<ProjectsPage client={client as never} roles={[role]} />);
    await user.click(await screen.findByRole('button', { name: /P1086 Campagne Atlantique 2026/ }));
    await user.click(screen.getByRole('tab', { name: 'Documents' }));
    expect(screen.getByRole('button', { name: /Ouvrir le document.*Plan projet Atlantique.pdf/ })).toBeVisible();
    expect(screen.getByLabelText('Catégorie')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Ajouter un document' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Gérer les catégories' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Supprimer Plan projet Atlantique.pdf' })).not.toBeInTheDocument();
  });

  it('lists project-level emitted files and operation attachments together in Documents', async () => {
    const user = userEvent.setup();
    const base = { project_id: 880, category_key: null, subcategory_key: null, expires_on: null, mime_type: 'application/pdf', file_size_bytes: 512, sharepoint_web_url: null, sharepoint_folder_path: null, storage_bucket: 'project-files', created_at: '2026-07-15T10:00:00Z' };
    const { client } = createClient({ project_generated_documents: { data: [
      { ...base, id: 91, document_type: 'offer', planning_occurrence_id: null, file_name: 'Offre émise.pdf', storage_path: 'projects/880/generated/offer.pdf' },
      { ...base, id: 92, document_type: 'operation_attachment', planning_occurrence_id: 1201, file_name: 'Ordre de mission.pdf', storage_path: 'projects/880/operations/order.pdf' },
    ], error: null } });
    render(<ProjectsPage client={client as never} roles={['admin']} />);
    await user.click(await screen.findByRole('button', { name: /P1086 Campagne Atlantique 2026/ }));
    await user.click(screen.getByRole('tab', { name: 'Documents' }));
    expect(screen.queryByRole('heading', { name: 'Documents émis et des opérations' })).not.toBeInTheDocument();
    expect(screen.getAllByText('Offre émise.pdf')).toHaveLength(1);
    expect(screen.getAllByText('Ordre de mission.pdf')).toHaveLength(1);
    expect(screen.getByRole('button', { name: /Ouvrir le document.*Offre émise.pdf/ })).toBeVisible();
  });

  it('keeps each document icon, full name and actions together and only offers eligible sea checkboxes', async () => {
    const user = userEvent.setup();
    const metadata = { projectId: '880', mimeType: 'application/pdf', categoryLabel: 'Opérations', subcategoryLabel: '', createdAt: '2026-07-15T10:00:00Z', expiresOn: null, selected: false };
    const catalog = { configured: false, documents: [
      { ...metadata, id: 'generated:91', title: 'Offre émise.pdf', fileName: 'Offre émise.pdf' },
      { ...metadata, id: 'generated:92', title: 'Ordre de mission.pdf', fileName: 'Ordre de mission.pdf' },
    ] };
    operationSelectionMocks.fetch.mockResolvedValue(catalog);
    operationSelectionMocks.save.mockResolvedValue({ ...catalog, configured: true, documents: catalog.documents.map(document => ({ ...document, selected: document.id === 'generated:92' })) });
    const base = { project_id: 880, category_key: null, subcategory_key: null, expires_on: null, mime_type: 'application/pdf', file_size_bytes: 512, sharepoint_web_url: null, sharepoint_folder_path: null, storage_bucket: 'project-files', created_at: '2026-07-15T10:00:00Z' };
    const { client } = createClient({ project_generated_documents: { data: [
      { ...base, id: 91, document_type: 'offer', planning_occurrence_id: null, file_name: 'Offre émise.pdf', storage_path: 'projects/880/generated/offer.pdf' },
      { ...base, id: 92, document_type: 'operation_attachment', planning_occurrence_id: 1201, file_name: 'Ordre de mission.pdf', storage_path: 'projects/880/operations/order.pdf' },
    ], error: null } });
    render(<ProjectsPage client={client as never} roles={['admin']} />);
    await user.click(await screen.findByRole('button', { name: /P1086 Campagne Atlantique 2026/ }));
    await user.click(screen.getByRole('tab', { name: 'Documents' }));
    expect(screen.queryByRole('table', { name: 'Documents du projet' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Documents pour Opération en Mer' })).not.toBeInTheDocument();
    const order = screen.getByText('Ordre de mission.pdf').closest('li')!;
    const checkbox = await within(order).findByRole('checkbox', { name: 'Afficher Ordre de mission.pdf dans Opération en Mer' });
    expect(checkbox).not.toBeChecked();
    expect(within(order).getByRole('button', { name: /Ouvrir le document/ })).toHaveTextContent('Ordre de mission.pdf');
    expect(within(order).getByRole('button', { name: /Ouvrir le document/ }).querySelector('.project-document-thumbnail')).toBeInTheDocument();
    expect(within(order).queryByText(/^Ouvrir$/)).not.toBeInTheDocument();
    expect(within(order).queryByText(/^Détails$/)).not.toBeInTheDocument();
    expect(within(order).getByRole('button', { name: 'Modifier la catégorie de Ordre de mission.pdf' })).toBeVisible();
    expect(order.querySelector('.project-document-thumbnail')).toBeInTheDocument();
    expect(within(order).getByText('Afficher dans « Opération en Mer »')).toBeVisible();
    expect(within(screen.getByText('Offre émise.pdf').closest('li')!).queryByRole('checkbox', { name: /Afficher .* dans Opération en Mer/ })).not.toBeInTheDocument();
    await user.click(checkbox);
    await waitFor(() => expect(checkbox).toBeChecked());
    expect(operationSelectionMocks.save).toHaveBeenCalledWith(client, 880, 'generated:92', true);
  });

  it.each(['generated', 'project', 'contract'] as const)('removes only the confirmed %s document and clears its download selection without reloading the project', async source => {
    const user = userEvent.setup();
    const files = { generated: 'Pièce classée.pdf', project: 'Plan historique.pdf', contract: 'Contrat signé.pdf' };
    const generated = { id: 91, project_id: 880, planning_occurrence_id: null, document_type: 'project_attachment',
      category_key: 'hse', subcategory_key: null, expires_on: null, file_name: files.generated,
      mime_type: 'application/pdf', file_size_bytes: 512, storage_bucket: 'project-files', storage_path: 'projects/880/attachments/piece.pdf',
      sharepoint_web_url: null, sharepoint_folder_path: null, created_at: '2026-10-30T10:00:00Z' };
    const { client, from } = createClient({
      project_generated_documents: { data: [generated], error: null },
      project_documents: { data: [{ ...atlantiqueProjectDocumentRow, id: 91, file_name: files.project, category_key: 'hse' }], error: null },
      contract_documents: { data: [{ ...atlantiqueContractDocumentRow, id: 91, file_name: files.contract, category_key: 'billing' }], error: null },
    });
    const snapshot = { projectId: 880, documentId: `${source}:91`, expected: { fileName: files[source],
      categoryKey: source === 'contract' ? 'billing' : 'hse', subcategoryKey: null,
      storageBucket: source === 'project' ? null : 'project-files',
      storagePath: source === 'generated' ? generated.storage_path : source === 'contract' ? atlantiqueContractDocumentRow.storage_path : null,
      sourceUrl: source === 'generated' ? null : source === 'project' ? atlantiqueProjectDocumentRow.file_url : atlantiqueContractDocumentRow.file_url,
      fileSizeBytes: source === 'generated' ? 512 : 2048, modifiedAt: '2026-10-30T10:00:00Z' } };
    documentDeletionMocks.snapshot.mockResolvedValue(snapshot);
    documentDeletionMocks.remove.mockResolvedValue({ projectId: 880, documentId: `${source}:91`, deletedAt: '2026-10-30T10:01:00Z' });
    render(<ProjectsPage client={client as never} roles={['admin']} />);
    await user.click(await screen.findByRole('button', { name: /P1086 Campagne Atlantique 2026/ }));
    await user.click(screen.getByRole('tab', { name: 'Documents' }));
    await user.click(screen.getByRole('checkbox', { name: `Sélectionner ${files[source]} pour le téléchargement` }));
    await user.click(screen.getByRole('button', { name: `Supprimer ${files[source]}` }));
    const dialog = screen.getByRole('dialog', { name: 'Supprimer le document ?' });
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Supprimer le document' })).toBeEnabled());
    expect(documentDeletionMocks.remove).not.toHaveBeenCalled();
    const readsBeforeDelete = from.mock.calls.length;
    await user.click(within(dialog).getByRole('button', { name: 'Supprimer le document' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: `Ouvrir le document : ${files[source]}` })).not.toBeInTheDocument());
    expect(documentDeletionMocks.snapshot).toHaveBeenCalledExactlyOnceWith(client, { projectId: 880, documentId: `${source}:91` });
    expect(documentDeletionMocks.remove).toHaveBeenCalledExactlyOnceWith(client, snapshot);
    for (const [otherSource, fileName] of Object.entries(files)) {
      if (otherSource !== source) expect(screen.getByRole('button', { name: `Ouvrir le document : ${fileName}` })).toBeVisible();
    }
    expect(screen.queryByRole('button', { name: 'Télécharger la sélection (1)' })).not.toBeInTheDocument();
    expect(from.mock.calls).toHaveLength(readsBeforeDelete);
    await user.click(screen.getByRole('tab', { name: 'Opérations' }));
    await user.click(screen.getByRole('tab', { name: 'Documents' }));
    expect(screen.queryByRole('button', { name: `Ouvrir le document : ${files[source]}` })).not.toBeInTheDocument();
    for (const [otherSource, fileName] of Object.entries(files)) {
      if (otherSource !== source) expect(screen.getByRole('button', { name: `Ouvrir le document : ${fileName}` })).toBeVisible();
    }
  });

  it('preserves a selected document when its deletion is rejected by the server', async () => {
    const user = userEvent.setup(); const { client } = createClient();
    const fileName = atlantiqueProjectDocumentRow.file_name;
    documentDeletionMocks.snapshot.mockResolvedValue({ projectId: 880, documentId: 'project:882', expected: {
      fileName, categoryKey: 'planning', subcategoryKey: null, storageBucket: null, storagePath: null,
      sourceUrl: atlantiqueProjectDocumentRow.file_url, fileSizeBytes: 2048, modifiedAt: atlantiqueProjectDocumentRow.source_modified_at,
    } });
    documentDeletionMocks.remove.mockRejectedValue(new Error('Ce document a été modifié. Rechargez la liste.'));
    render(<ProjectsPage client={client as never} roles={['admin']} />);
    await user.click(await screen.findByRole('button', { name: /P1086 Campagne Atlantique 2026/ }));
    await user.click(screen.getByRole('tab', { name: 'Documents' }));
    await user.click(screen.getByRole('checkbox', { name: `Sélectionner ${fileName} pour le téléchargement` }));
    await user.click(screen.getByRole('button', { name: `Supprimer ${fileName}` }));
    const dialog = screen.getByRole('dialog', { name: 'Supprimer le document ?' });
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Supprimer le document' })).toBeEnabled());
    await user.click(within(dialog).getByRole('button', { name: 'Supprimer le document' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Ce document a été modifié');
    expect(screen.getByRole('button', { name: `Ouvrir le document : ${fileName}` })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: `Sélectionner ${fileName} pour le téléchargement` })).toBeChecked();
  });

  it('starts with a compact fleet summary and expands only the eligible vessels', async () => {
    const user = userEvent.setup();
    const { client } = createClient({ vessels: { data: ['COTENTIN', 'BBTM 2710', 'TAMARIS', 'ECREHOUEL'].map((name, index) => ({ id: index + 12, name, active: true, asset_kind: 'vessel' })), error: null } });
    render(<ProjectsPage client={client as never} roles={['direction']} />);
    const insights = within(await screen.findByRole('region', { name: 'Activité de la flotte' }));
    await waitFor(() => expect(insights.getByText('1 navire suivi')).toBeInTheDocument());
    expect(insights.getByRole('button', { name: 'Voir les détails' })).toHaveAttribute('aria-expanded', 'false');
    expect(insights.queryByRole('heading', { name: 'Utilisation par navire' })).not.toBeInTheDocument();
    await user.click(insights.getByRole('button', { name: 'Voir les détails' }));
    expect(insights.getByRole('heading', { name: 'Utilisation par navire' })).toBeVisible();
    expect(insights.getByText('COTENTIN')).toBeVisible();
    for (const name of ['BBTM 2710', 'TAMARIS', 'ECREHOUEL']) expect(insights.queryByText(name)).not.toBeInTheDocument();
    fireEvent.change(insights.getByLabelText('Période'), { target: { value: '2024-02' } });
    expect(insights.getAllByText('Année 2024')).toHaveLength(2);
    expect(insights.queryByText('BBTM 2710')).not.toBeInTheDocument();
    await user.click(insights.getByRole('button', { name: 'Réduire' }));
    expect(insights.queryByRole('heading', { name: 'Utilisation par navire' })).not.toBeInTheDocument();
    expect(insights.getByLabelText('Période')).toHaveValue('2024-02');
  });

  it('keeps Hors Projet out of the planned and realized fleet KPIs', async () => {
    const legacyProject = { ...atlantiqueProjectRow, id: 882, project_code: 'SP-52', title: 'Hors Projet' };
    const hpProject = { ...atlantiqueProjectRow, id: 883, project_code: 'HP', title: 'Essais techniques' };
    const { client, rpc } = createClient({
      projects: { data: [atlantiqueProjectRow, mancheProjectRow, legacyProject, hpProject], error: null },
      dpr_reports: { data: [
        { id: 1, report_date: '2026-07-01', vessel_id: 12, project_id: null, unlisted_project_name: 'Navire à quai' },
        { id: 2, report_date: '2026-07-02', vessel_id: 12, project_id: null, unlisted_project_name: 'Navire en transit' },
        { id: 3, report_date: '2026-07-03', vessel_id: 12, project_id: 880, unlisted_project_name: null },
        { id: 4, report_date: '2026-07-04', vessel_id: 12, project_id: 880, unlisted_project_name: null },
        { id: 5, report_date: '2026-07-04', vessel_id: 12, project_id: hpProject.id, unlisted_project_name: null },
        { id: 6, report_date: '2026-07-05', vessel_id: 12, project_id: legacyProject.id, unlisted_project_name: null },
        { id: 7, report_date: '2026-07-06', vessel_id: 12, project_id: null, unlisted_project_name: 'HP - Essais techniques' },
        { id: 8, report_date: '2026-07-07', vessel_id: 12, project_id: null, unlisted_project_name: 'Hors Projet' },
      ], error: null },
    });
    const planned = atlantiquePlanningOccurrenceRows[0];
    const previousRpc = rpc.getMockImplementation()!;
    rpc.mockImplementation((name: string) => name === 'projects_planning_occurrences' ? Promise.resolve({ data: [
      ...atlantiquePlanningOccurrenceRows,
      { ...planned, id: 1203, catalog_project_id: legacyProject.id, starts_on: '2026-07-11', ends_on: '2026-07-13' },
      { ...planned, id: 1204, catalog_project_id: hpProject.id, starts_on: '2026-07-14', ends_on: '2026-07-16' },
      { ...planned, id: 1205, catalog_project_id: null, source_label: 'seapilot-hors-projet', starts_on: '2026-07-17', ends_on: '2026-07-19' },
    ], error: null }) : previousRpc(name));

    render(<ProjectsPage client={client as never} roles={['direction']} />);
    const insights = within(await screen.findByRole('region', { name: 'Activité de la flotte' }));
    fireEvent.click(insights.getByRole('button', { name: 'Voir les détails' }));
    expect(await insights.findByText('4 DPR soumis ou validés sur le mois')).toBeVisible();
    expect(insights.getByText('Navire à quai')).toBeVisible();
    expect(insights.getByText('Navire en transit')).toBeVisible();
    expect(insights.getByLabelText('COTENTIN, 2026-07 : prévu 19 %, réalisé 6 %')).toBeVisible();
    expect(insights.getByLabelText('COTENTIN, 2026 : prévu 2 %, réalisé 1 %')).toBeVisible();
    expect(insights.getByText('Opérations du mois').parentElement).toHaveTextContent('2 planifiées');
    expect(insights.queryByText('Autres opérations')).not.toBeInTheDocument();
    fireEvent.click(insights.getByRole('button', { name: 'Prévu · planning' }));
    expect(insights.getByText('2 opération(s) planifiée(s) sur le mois')).toBeVisible();
    expect(insights.getByText('Affrètement à temps')).toHaveTextContent(/Affrètement à temps\s*2$/);
    expect(insights.queryByText('Navire à quai')).not.toBeInTheDocument();
  });

  it('adds and removes a personal favorite without changing the selected dossier, and restores it on reload', async () => {
    const stored: { project_id: number }[] = [];
    const { client, rpc } = createClient({ project_favorites: { data: stored, error: null } });
    rpc.mockImplementation(async (_name: string, args?: { target_project: number; favorite: boolean }) => {
      if (_name === 'projects_set_favorite' && args) {
        if (args.favorite) stored.push({ project_id: args.target_project }); else stored.splice(0);
      }
      return { data: true, error: null };
    });
    const view = render(<ProjectsPage client={client as never} roles={['direction']} />);
    const star = await screen.findByRole('button', { name: 'Ajouter aux favoris : P1086' });
    await waitFor(() => expect(star).toBeEnabled());
    const initialDossierTitle = within(screen.getByRole('article', { name: /Détails du contrat/ })).getByRole('heading', { level: 2 }).textContent!;
    fireEvent.click(star);
    await screen.findByRole('button', { name: 'Retirer des favoris : P1086' });
    expect(screen.getByRole('heading', { name: 'Portefeuille projet' })).toBeVisible();
    expect(screen.getByRole('heading', { name: initialDossierTitle })).toBeVisible();
    expect(rpc).toHaveBeenCalledWith('projects_set_favorite', { target_project: 880, favorite: true });
    view.unmount();
    render(<ProjectsPage client={client as never} roles={['direction']} />);
    await screen.findByRole('button', { name: 'Retirer des favoris : P1086' });
    fireEvent.click(screen.getByRole('button', { name: /Mes favoris 1/ }));
    expect(screen.getByRole('button', { name: 'P1086 Campagne Atlantique 2026' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'P1087 Campagne Manche 2026' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retirer des favoris : P1086' }));
    expect(await screen.findByText(/Aucun projet favori/)).toBeVisible();
    expect(stored).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Afficher tous les projets' }));
    expect(screen.getByRole('button', { name: 'P1087 Campagne Manche 2026' })).toBeVisible();
  });

  it('keeps the existing favorite when saving is rejected', async () => {
    const { client, rpc } = createClient({ project_favorites: { data: [{ project_id: 880 }], error: null } });
    rpc.mockResolvedValue({ data: null, error: { message: 'denied' } });
    render(<ProjectsPage client={client as never} roles={['direction']} />);
    const star = await screen.findByRole('button', { name: 'Retirer des favoris : P1086' });
    fireEvent.click(star);
    expect(await screen.findByText(/Le favori n’a pas pu être enregistré/)).toBeVisible();
    expect(star).toHaveAttribute('aria-pressed', 'true');
  });

  it('switches between current-month/future projects and the complete history independently of the KPI period', async () => {
    vi.setSystemTime(new Date('2026-09-28T12:00:00Z'));
    const dated = (id: number, start: string, end: string) => ({ ...atlantiqueProjectRow, id, project_code: `P${id}`, title: `Projet ${id}`, delivery_at: null, redelivery_at: null, charter_starts_at: null, charter_ends_at: null, starts_on: start || null, ends_on: end || null });
    const { client } = createClient({ projects: { data: [dated(1, '2026-08-01', '2026-08-31'), dated(2, '2026-08-30', '2026-09-01'), { ...dated(3, '2027-01-01', '2027-01-15'), archived_at: '2026-09-01' }, dated(4, '', '')], error: null } });
    const user = userEvent.setup();
    render(<ProjectsPage client={client as never} roles={['direction']} />);
    expect(await screen.findByRole('button', { name: /P2 Projet 2/ })).toBeVisible();
    expect(screen.getByRole('button', { name: /Projets actuels 1/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('button', { name: /P3 Projet 3/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /P1 Projet 1/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Archives/ })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Période'), { target: { value: '2026-08' } });
    expect(screen.queryByRole('button', { name: /P1 Projet 1/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Tous les projets 3/ }));
    expect(screen.getByRole('button', { name: /P1 Projet 1/ })).toBeVisible();
    expect(screen.getByRole('button', { name: /P4 Projet 4/ })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Filtres' }));
    await user.click(screen.getByLabelText('Afficher les projets clôturés'));
    expect(screen.getByRole('button', { name: /Tous les projets 4/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /P3 Projet 3/ })).toBeVisible();
    await user.click(screen.getByRole('button', { name: /P3 Projet 3/ }));
    await user.click(screen.getByRole('button', { name: 'Liste des projets' }));
    expect(screen.getByRole('button', { name: /Tous les projets 4/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('edits the exact portfolio card while preserving the displayed dossier', async () => {
    const user = userEvent.setup();
    const { client, rpc } = createClient({}, { data: { id: 881, project_code: 'P1087', title: 'Manche modifiée', updated_at: '2026-07-16T08:00:00Z' }, error: null });
    const page = render(<ProjectsPage client={client as never} roles={['direction']} />);
    await user.click(await screen.findByRole('button', { name: 'P1086 Campagne Atlantique 2026' }));
    await user.click(screen.getByRole('button', { name: 'Liste des projets' }));
    expect(screen.getByRole('button', { name: 'P1086 Campagne Atlantique 2026' })).toHaveAttribute('aria-pressed', 'true');
    expect(page.container.querySelector('button button')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Modifier P1087' }));
    const editor = within(screen.getByRole('dialog', { name: 'Modifier le projet' }));
    expect(editor.getByLabelText('Nom du projet *')).toHaveValue('Campagne Manche 2026');
    await user.clear(editor.getByLabelText('Nom du projet *'));
    await user.type(editor.getByLabelText('Nom du projet *'), 'Manche modifiée');
    await user.click(editor.getByRole('button', { name: 'Enregistrer le projet' }));
    expect(await screen.findByText('P1087 enregistré dans Supabase.')).toBeVisible();
    expect(rpc).toHaveBeenCalledWith('projects_save_with_location', expect.objectContaining({ target_project_id: 881, target_title: 'Manche modifiée', target_primary_vessel_id: 13, target_client_id: 51, target_location_plan: null }));
    expect(screen.getByRole('heading', { name: 'Portefeuille projet' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'P1086 Campagne Atlantique 2026' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('heading', { name: 'Campagne Atlantique 2026' })).toBeVisible();
  });

  it.each(['marin', 'capitaine', 'armement'] as const)('keeps project lifecycle actions read-only for the real %s role fixture', async (role) => {
    const user = userEvent.setup();
    const { client, rpc } = createClient();
    const onOpenQuote = vi.fn();
    const page = render(<ProjectsPage client={client as never} onOpenQuote={onOpenQuote} roles={[role]} />);
    await screen.findByRole('button', { name: 'P1086 Campagne Atlantique 2026' });
    expect(screen.queryByRole('button', { name: 'Modifier P1086' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Modifier le statut de P1086' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Modifier le statut du dossier P1086' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nouveau projet' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Devis' })).not.toBeInTheDocument();
    expect(onOpenQuote).not.toHaveBeenCalled();
    expect(page.container.querySelector('button button')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'P1086 Campagne Atlantique 2026' }));
    expect(screen.queryByRole('button', { name: 'Modifier le statut de P1086' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Modifier' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Opérations' })).getByRole('button', { name: 'Nouvelle opération' })).toBeDisabled();
    await user.click(screen.getByRole('tab', { name: 'Carte' }));
    expect(screen.getByRole('region', { name: 'Carte du projet' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Afficher la carte en plein écran' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Modifier la carte' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Placer les waypoints' })).not.toBeInTheDocument();
    expect(rpc.mock.calls.map(([name]) => name)).not.toContain('projects_archive');
    expect(rpc.mock.calls.map(([name]) => name)).not.toContain('projects_reactivate');
    expect(rpc.mock.calls.map(([name]) => name)).not.toContain('projects_set_status');
    expect(rpc.mock.calls.map(([name]) => name)).not.toContain('projects_set_location');
    expect(rpc.mock.calls.map(([name]) => name)).not.toContain('projects_save');
    expect(rpc.mock.calls.map(([name]) => name)).not.toContain('projects_save_with_location');
  });

  it('hides closed favorites and reactivates a filtered historical project through its status pill', async () => {
    const user = userEvent.setup();
    const rows = [{ ...atlantiqueProjectRow, archived_at: '2026-07-15T10:00:00Z' as string | null }, mancheProjectRow];
    const { client, rpc } = createClient({ projects: { data: rows, error: null }, project_favorites: { data: [{ project_id: 880 }, { project_id: 881 }], error: null } });
    const previousRpc = rpc.getMockImplementation()!;
    rpc.mockImplementation((name: string) => {
      if (name === 'projects_reactivate') { rows[0].archived_at = null; return Promise.resolve({ data: null, error: null }); }
      return previousRpc(name);
    });
    render(<ProjectsPage client={client as never} roles={['direction']} />);
    await screen.findByRole('button', { name: 'P1087 Campagne Manche 2026' });
    await waitFor(() => expect(screen.getByRole('button', { name: /Mes favoris 1/ })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: /Mes favoris 1/ }));
    expect(screen.queryByRole('button', { name: 'P1086 Campagne Atlantique 2026' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Tous les projets 1/ }));
    expect(screen.queryByRole('button', { name: 'P1086 Campagne Atlantique 2026' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Filtres' }));
    await user.click(screen.getByLabelText('Afficher les projets clôturés'));
    const row = screen.getByRole('button', { name: 'P1086 Campagne Atlantique 2026' }).closest('li')!;
    expect(within(row).getByRole('button', { name: 'Modifier P1086' })).toBeDisabled();
    expect(within(row).getByRole('button', { name: 'Modifier le statut de P1086' })).toHaveTextContent('Clôturé');
    await user.click(screen.getByRole('button', { name: 'P1086 Campagne Atlantique 2026' }));
    expect(within(screen.getByLabelText('Changer de projet')).getByRole('option', { name: /P1086.*Clôturé/ })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Modifier le statut de P1086' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Réactiver le projet' }));
    expect(await screen.findByText('P1086 réactivé.')).toBeVisible();
    expect(rpc).toHaveBeenCalledWith('projects_reactivate', { target_project_id: 880 });
    expect(screen.getByRole('button', { name: 'Modifier le statut de P1086' })).not.toHaveTextContent('Clôturé');
    await user.click(screen.getByRole('tab', { name: /Opérations/ }));
    expect(screen.getByText('Rotation 1')).toBeVisible();
    expect(screen.getByText('Rotation 2')).toBeVisible();
  });

  it('opens an anchored status menu on both pills and closes it with keyboard or an outside click', async () => {
    const user = userEvent.setup();
    const { client, rpc } = createClient({ projects: { data: [{ ...atlantiqueProjectRow, status: 'Validé' }], error: null } });
    render(<ProjectsPage client={client as never} roles={['direction']} />);
    const cardPill = await screen.findByRole('button', { name: 'Modifier le statut de P1086' });
    expect(cardPill).toHaveAttribute('aria-haspopup', 'menu');
    expect(cardPill).toHaveAttribute('aria-expanded', 'false');
    await user.click(cardPill);
    const menu = within(await screen.findByRole('menu'));
    expect(cardPill).toHaveAttribute('aria-expanded', 'true');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(menu.getByRole('menuitem', { name: /^Validé\s*, statut actuel$/ })).toBeInTheDocument();
    await waitFor(() => expect(menu.getByRole('menuitem', { name: 'Brouillon' })).toHaveFocus());
    await user.keyboard('{ArrowDown}');
    expect(menu.getByRole('menuitem', { name: 'Non validé' })).toHaveFocus();
    await user.keyboard('{End}');
    expect(menu.getByRole('menuitem', { name: 'Clôturer' })).toHaveFocus();
    await user.keyboard('{Home}');
    expect(menu.getByRole('menuitem', { name: 'Brouillon' })).toHaveFocus();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(cardPill).toHaveFocus());
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(cardPill).toHaveAttribute('aria-expanded', 'false');

    const dossierPill = screen.getByRole('button', { name: 'Modifier le statut du dossier P1086' });
    await user.click(dossierPill);
    expect(dossierPill).toHaveAttribute('aria-expanded', 'true');
    expect(cardPill).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(screen.getByRole('heading', { name: 'Campagne Atlantique 2026' }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(dossierPill).toHaveAttribute('aria-expanded', 'false');

    await user.click(dossierPill);
    fireEvent.scroll(window);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    await user.click(cardPill);
    fireEvent.resize(window);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    await user.click(dossierPill);
    await user.click(screen.getByRole('menuitem', { name: /^Validé\s*, statut actuel$/ }));
    expect(rpc.mock.calls.map(([name]) => name)).not.toContain('projects_set_status');
    expect(rpc.mock.calls.map(([name]) => name)).not.toContain('projects_archive');
    expect(rpc.mock.calls.map(([name]) => name)).not.toContain('projects_reactivate');
  });

  it('keeps the saved status on both pills when a dossier menu update fails', async () => {
    const user = userEvent.setup();
    const row = { ...atlantiqueProjectRow, status: 'Validé' };
    const { client, rpc } = createClient({ projects: { data: [row], error: null } });
    const previousRpc = rpc.getMockImplementation()!;
    rpc.mockImplementation((name: string) => name === 'projects_set_status'
      ? Promise.resolve({ data: null, error: { message: 'Statut refusé' } })
      : previousRpc(name));
    render(<ProjectsPage client={client as never} roles={['direction']} />);
    const dossierPill = await screen.findByRole('button', { name: 'Modifier le statut du dossier P1086' });
    await user.click(dossierPill);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Stand-by météo' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Statut refusé');
    expect(rpc).toHaveBeenCalledWith('projects_set_status', { target_project_id: 880, target_status: 'Stand-by météo' });
    expect(screen.getByRole('button', { name: 'Modifier le statut de P1086' })).toHaveTextContent('Validé');
    expect(dossierPill).toHaveTextContent('Validé');
    expect(row.status).toBe('Validé');
    expect(row.archived_at).toBeNull();
    expect(rpc.mock.calls.map(([name]) => name)).not.toContain('projects_save');
    expect(rpc.mock.calls.map(([name]) => name)).not.toContain('projects_save_with_location');
  });

  it('updates only the status and keeps a failed closure visible with its data unchanged', async () => {
    const user = userEvent.setup();
    const rows = [{ ...atlantiqueProjectRow }, mancheProjectRow];
    const { client, rpc } = createClient({ projects: { data: rows, error: null } });
    const previousRpc = rpc.getMockImplementation()!;
    rpc.mockImplementation((name: string, args?: { target_status?: string }) => {
      if (name === 'projects_set_status') { rows[0].status = args!.target_status!; return Promise.resolve({ data: null, error: null }); }
      if (name === 'projects_archive') return Promise.resolve({ data: null, error: { message: 'Clôture refusée' } });
      return previousRpc(name);
    });
    render(<ProjectsPage client={client as never} roles={['direction']} />);
    await screen.findByRole('button', { name: 'Modifier le statut de P1086' });
    await user.click(screen.getByRole('button', { name: 'Modifier le statut de P1086' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Stand-by météo' }));
    expect(await screen.findByText('P1086 mis à jour : Stand-by météo.')).toBeVisible();
    expect(rpc).toHaveBeenCalledWith('projects_set_status', { target_project_id: 880, target_status: 'Stand-by météo' });
    expect(screen.getByRole('button', { name: 'Modifier le statut de P1086' })).toHaveTextContent('Stand-by météo');
    await user.click(screen.getByRole('button', { name: 'Modifier le statut de P1086' }));
    await user.click(screen.getByRole('menuitem', { name: 'Clôturer' }));
    await user.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(rpc).not.toHaveBeenCalledWith('projects_archive', expect.anything());
    await user.click(screen.getByRole('button', { name: 'Modifier le statut de P1086' }));
    await user.click(screen.getByRole('menuitem', { name: 'Clôturer' }));
    const confirmation = within(screen.getByRole('dialog', { name: 'Clôturer le projet' }));
    await user.click(confirmation.getByRole('button', { name: 'Clôturer' }));
    expect(await confirmation.findByRole('alert')).toHaveTextContent('Clôture refusée');
    expect(screen.getByRole('button', { name: 'Modifier le statut de P1086' })).toHaveTextContent('Stand-by météo');
    expect(rows[0].archived_at).toBeNull();
    expect(rpc).toHaveBeenCalledWith('projects_archive', { target_project_id: 880 });
  });

  it('keeps the dossier history when its last active project is closed and removes it from selection lists', async () => {
    const user = userEvent.setup();
    const row = { ...atlantiqueProjectRow, archived_at: null as string | null };
    const { client, rpc } = createClient({ projects: { data: [row], error: null } });
    const previousRpc = rpc.getMockImplementation()!;
    rpc.mockImplementation((name: string) => {
      if (name === 'projects_archive') { row.archived_at = '2026-07-15T12:00:00Z'; return Promise.resolve({ data: null, error: null }); }
      return previousRpc(name);
    });
    render(<ProjectsPage client={client as never} roles={['direction']} />);
    await user.click(await screen.findByRole('button', { name: 'P1086 Campagne Atlantique 2026' }));
    await user.click(screen.getByRole('button', { name: 'Modifier le statut de P1086' }));
    await user.click(screen.getByRole('menuitem', { name: 'Clôturer' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Clôturer le projet' })).getByRole('button', { name: 'Clôturer' }));
    expect(await screen.findByRole('heading', { name: 'Campagne Atlantique 2026' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Modifier le statut du dossier P1086' })).toHaveTextContent('Clôturé');
    expect(within(screen.getByRole('region', { name: 'Opérations' })).getByRole('button', { name: 'Nouvelle opération' })).toBeDisabled();
    expect(within(screen.getByLabelText('Changer de projet')).getByRole('option', { name: /Clôturé/ })).toBeDisabled();
    await user.click(screen.getByRole('tab', { name: /Opérations/ }));
    expect(screen.getByText('Rotation 1')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Liste des projets' }));
    expect(screen.queryByRole('button', { name: 'P1086 Campagne Atlantique 2026' })).not.toBeInTheDocument();
    expect(screen.getByText('Aucun projet ne correspond aux filtres.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Filtres' }));
    await user.click(screen.getByLabelText('Afficher les projets clôturés'));
    expect(screen.getByRole('button', { name: 'P1086 Campagne Atlantique 2026' })).toBeVisible();
  });

  it('filters projects and associated indicators by status, client, vessel, period and search', async () => {
    const user = userEvent.setup();
    const { client } = createClient();

    render(<ProjectsPage client={client as never} roles={['direction']} />);

    expect(await screen.findByRole('heading', { name: 'Projets' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Filtres' }));
    await user.selectOptions(screen.getByLabelText('Filtre statut projet'), 'Non validé');
    await user.selectOptions(screen.getByLabelText('Filtre client projet'), 'Ifremer');
    await user.selectOptions(screen.getByLabelText('Filtre navire projet'), 'COTENTIN');
    fireEvent.change(screen.getByLabelText('Projet depuis'), { target: { value: '2026-07-01' } });
    fireEvent.change(screen.getByLabelText('Projet jusqu’au'), { target: { value: '2026-07-31' } });
    await user.type(screen.getByLabelText('Rechercher un contrat'), 'bathymetrie');

    await waitFor(() => expect(screen.queryByText('Préparation dragage')).not.toBeInTheDocument());
    expect(screen.getByLabelText('Indicateurs des contrats')).toHaveTextContent('1 actifs');
    expect(screen.getByLabelText('Indicateurs des contrats')).toHaveTextContent('1 contrats');
  });

  it('exposes the searchable project catalogues from the command ribbon', async () => {
    const user = userEvent.setup();
    const { client } = createClient();

    render(<ProjectsPage client={client as never} roles={['direction']} />);

    await screen.findByRole('heading', { name: 'Projets' });
    const ribbon = within(screen.getByRole('navigation', { name: 'Commandes du module Projets' }));
    expect(ribbon.getAllByRole('group').map((group) => group.getAttribute('aria-label'))).toEqual(['Projet', 'Catalogue', 'Documents']);
    expect(within(ribbon.getByRole('group', { name: 'Projet' })).getByRole('button', { name: 'Nouveau projet' })).toBeEnabled();
    expect(within(ribbon.getByRole('group', { name: 'Catalogue' })).getByRole('button', { name: 'Clients' })).toBeEnabled();
    expect(ribbon.queryByRole('button', { name: 'Nouvelle opération' })).not.toBeInTheDocument();
    expect(ribbon.queryByRole('button', { name: 'Navires' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Portefeuille projet' })).toBeVisible();
    expect(screen.getByRole('article', { name: /Détails du contrat/ })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Éléments de facturation' }))
      .toHaveAttribute('href', '/modules/billingElements');
    expect(screen.getByRole('button', { name: 'Catalogue de prestations' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Actualiser' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nouveau client' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Modifier le client' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clients' }));
    expect(screen.getByRole('dialog', { name: 'Liste des clients' })).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Rechercher un client' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(screen.getByRole('button', { name: 'Remorqués' })).toBeInTheDocument();
  });

  it.each(['admin', 'direction'] as const)('opens Devis from the Projets command ribbon for %s', async (role) => {
    const user = userEvent.setup();
    const { client } = createClient();
    const onOpenQuote = vi.fn();
    render(<ProjectsPage client={client as never} onOpenQuote={onOpenQuote} roles={[role]} />);

    const ribbon = within(await screen.findByRole('navigation', { name: 'Commandes du module Projets' }));
    const projectCommands = within(ribbon.getByRole('group', { name: 'Projet' }));
    const quoteAction = projectCommands.getByRole('button', { name: 'Devis' });
    expect(quoteAction).toBeEnabled();
    await user.click(quoteAction);
    expect(onOpenQuote).toHaveBeenCalledTimes(1);
  });

  it('shows only the contractual hire alongside period, status and contract type in the permanent project banner', async () => {
    const user = userEvent.setup();
    const { client } = createClient();
    render(<ProjectsPage client={client as never} roles={['direction']} />);
    await user.click(await screen.findByRole('button', { name: 'P1086 Campagne Atlantique 2026' }));
    const bannerElement = screen.getByLabelText('Informations du projet');
    const banner = within(bannerElement);
    expect(Array.from(bannerElement.querySelectorAll('dt')).map((field) => field.textContent)).toEqual([
      'Période', 'Statut', 'Type de contrat', 'Loyer du contrat',
    ]);
    expect(banner.getByRole('heading', { name: 'Campagne Atlantique 2026' })).toBeVisible();
    expect(banner.getByText('SUPPLYTIME 2017')).toBeVisible();
    expect(banner.getByText(/12.000 EUR \/ jour/)).toBeVisible();
    expect(bannerElement).toHaveTextContent('Ifremer');
    expect(bannerElement).toHaveTextContent('COTENTIN');
    expect(bannerElement).toHaveTextContent('juil. 2026');
    expect(banner.queryByText('Armateur BBTM, Brest')).not.toBeInTheDocument();
    expect(banner.queryByText(/contact@ifremer/)).not.toBeInTheDocument();
    expect(banner.queryByText('Europe occidentale')).not.toBeInTheDocument();
    expect(banner.queryByText('Support ROV')).not.toBeInTheDocument();
    expect(banner.queryByText('Support plongée')).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Identité' })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Opérations' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Rotation 1')).toBeVisible();
    await user.click(screen.getByRole('tab', { name: 'Documents' }));
    expect(banner.getByText(/12.000 EUR \/ jour/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'P1087 Campagne Manche 2026' }));
    expect(screen.getByRole('tab', { name: 'Opérations' })).toHaveAttribute('aria-selected', 'true');
    const otherBanner = within(screen.getByLabelText('Informations du projet'));
    expect(otherBanner.getByRole('heading', { name: 'Campagne Manche 2026' })).toBeVisible();
    expect(otherBanner.getByText('Loyer du contrat').closest('div')).toHaveTextContent('Non renseigné');
  });

  it('shows the selected project layers in the Carte tab independently of the PDF appendix', async () => {
    const plan = { ...emptyProjectLocationPlan(), waypoints: [{ ...emptySeaOperationWaypoint('route'), number: '1', latitude: '50', longitude: '1', descriptionVhf: 'Waypoint essai' }],
      points: [{ ...emptySeaOperationWaypoint('isolated'), number: 'OSS', latitude: '50.1', longitude: '1.1' }],
      zones: [{ id: 'works', name: 'Zone de travaux', vertices: [{ latitude: '50', longitude: '1' }, { latitude: '50.2', longitude: '1' }, { latitude: '50.2', longitude: '1.2' }] }] };
    const original = structuredClone(plan);
    const { client, rpc } = createClient({ projects: { data: [{ ...atlantiqueProjectRow, location_plan: plan }, { ...mancheProjectRow, contract_type: 'Offre Commerciale' }], error: null } });
    const user = userEvent.setup();
    render(<ProjectsPage client={client as never} roles={['admin']} />);
    await user.click(await screen.findByRole('button', { name: 'P1086 Campagne Atlantique 2026' }));
    await user.click(screen.getByRole('tab', { name: 'Carte' }));
    const mapRegion = within(screen.getByRole('region', { name: 'Carte du projet' }));
    expect(mapRegion.getByText('OSS')).toBeVisible();
    expect(mapRegion.getAllByText(/Zone de travaux/).length).toBeGreaterThan(0);
    expect(mapRegion.getByRole('button', { name: 'Afficher la carte en plein écran' })).toBeEnabled();
    expect(mapRegion.queryByRole('button', { name: 'Placer les waypoints' })).not.toBeInTheDocument();
    await user.click(mapRegion.getByRole('button', { name: 'Zoomer sur la carte' }));
    expect(plan).toEqual(original);
    expect(rpc.mock.calls.map(([name]) => name)).not.toContain('projects_save_with_location');
    await user.click(screen.getByRole('button', { name: 'P1087 Campagne Manche 2026' }));
    await user.click(screen.getByRole('tab', { name: 'Carte' }));
    expect(screen.getByText('Aucun waypoint, point isolé ou zone enregistré pour ce projet.')).toBeVisible();
    expect(screen.queryByText('OSS')).not.toBeInTheDocument();
  });

  it('saves all map geometry through the scoped RPC and remains in Carte without rewriting contract fields', async () => {
    const plan = editableMapPlan(), original = structuredClone(plan);
    const { client, rpc } = createClient({ projects: { data: [{ ...atlantiqueProjectRow, location_plan: plan }, mancheProjectRow], error: null } },
      { data: { id: 880, project_code: 'P1086', title: atlantiqueProjectRow.title, updated_at: '2026-07-15T14:00:00Z' }, error: null });
    render(<ProjectsPage client={client as never} roles={['direction']} />); await openEditableMap();
    changeMapDescription();
    fireEvent.change(screen.getByLabelText('Description · Point isolé 1'), { target: { value: 'Plateforme modifiée' } });
    fireEvent.change(screen.getByLabelText('Nom · zone 1'), { target: { value: 'Travaux modifiés' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la carte' }));
    await screen.findByText('La carte du projet a été enregistrée.');
    expect(rpc).toHaveBeenCalledWith('projects_set_location', { target_project_id: 880, target_expected_updated_at: atlantiqueProjectRow.updated_at,
      target_location_plan: expect.objectContaining({ etd: plan.etd, charts: plan.charts, includeInPdf: true,
        waypoints: [expect.objectContaining({ descriptionVhf: 'Départ modifié' })], points: [expect.objectContaining({ descriptionVhf: 'Plateforme modifiée' })], zones: [expect.objectContaining({ name: 'Travaux modifiés' })] }) });
    expect(rpc.mock.calls.map(([name]) => name)).not.toContain('projects_save'); expect(rpc.mock.calls.map(([name]) => name)).not.toContain('projects_save_with_location');
    expect(screen.getByRole('tab', { name: 'Carte' })).toHaveAttribute('aria-selected', 'true'); expect(screen.getByRole('heading', { name: atlantiqueProjectRow.title })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Modifier la carte' }));
    expect(screen.getByLabelText('Description · Waypoint 1')).toHaveValue('Départ modifié'); expect(screen.getByLabelText('ETD de la localisation')).toHaveValue(plan.etd);
    expect(plan).toEqual(original);
  });

  it('saves the automatically selected portfolio map without requiring the full dossier to be opened', async () => {
    const plan = editableMapPlan(), original = structuredClone(plan);
    const { client, rpc } = createClient({ projects: { data: [{ ...atlantiqueProjectRow, location_plan: plan }], error: null } },
      { data: { id: 880, project_code: 'P1086', title: atlantiqueProjectRow.title, updated_at: '2026-07-15T14:00:00.123456Z' }, error: null });
    render(<ProjectsPage client={client as never} roles={['admin']} />);
    // The portfolio exposes this automatically selected map before any project-card click.
    fireEvent.click(await screen.findByRole('tab', { name: 'Carte' }));
    expect(screen.queryByLabelText('Changer de projet')).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier la carte' }));
    fireEvent.change(screen.getByLabelText('Description · Waypoint 1'), { target: { value: 'Port de Cherbourg' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la carte' }));
    expect(await screen.findByText('La carte du projet a été enregistrée.')).toBeVisible();
    expect(rpc).toHaveBeenCalledWith('projects_set_location', expect.objectContaining({ target_project_id: 880, target_expected_updated_at: atlantiqueProjectRow.updated_at,
      target_location_plan: expect.objectContaining({ waypoints: [expect.objectContaining({ id: 'route-1', descriptionVhf: 'Port de Cherbourg' })] }) }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument(); expect(screen.queryByLabelText('Changer de projet')).not.toBeInTheDocument();
    expect(plan).toEqual(original);
  });

  it('keeps an edited automatic portfolio selection pinned when searching hides its project card', async () => {
    const plan = editableMapPlan();
    const { client, rpc } = createClient({ projects: { data: [{ ...mancheProjectRow, location_plan: plan }, atlantiqueProjectRow], error: null } },
      { data: { id: 881, project_code: 'P1087', title: mancheProjectRow.title, updated_at: '2026-07-15T14:00:00.123456Z' }, error: null });
    render(<ProjectsPage client={client as never} roles={['admin']} />);
    fireEvent.click(await screen.findByRole('button', { name: /^Tous les projets/ }));
    await screen.findByRole('heading', { name: mancheProjectRow.title });
    fireEvent.click(screen.getByRole('tab', { name: 'Carte' }));
    fireEvent.click(screen.getByRole('button', { name: 'Modifier la carte' })); changeMapDescription();
    expect(screen.queryByLabelText('Changer de projet')).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Rechercher un contrat' }), { target: { value: 'Atlantique' } });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'P1087 Campagne Manche 2026' })).not.toBeInTheDocument());
    expect(screen.getByRole('heading', { name: mancheProjectRow.title })).toBeVisible();
    expect(screen.getByRole('tab', { name: 'Carte' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByLabelText('Description · Waypoint 1')).toHaveValue('Départ modifié');
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la carte' }));
    expect(await screen.findByText('La carte du projet a été enregistrée.')).toBeVisible();
    expect(rpc).toHaveBeenCalledWith('projects_set_location', expect.objectContaining({ target_project_id: 881,
      target_expected_updated_at: mancheProjectRow.updated_at,
      target_location_plan: expect.objectContaining({ waypoints: [expect.objectContaining({ descriptionVhf: 'Départ modifié' })] }) }));
    expect(screen.queryByLabelText('Changer de projet')).not.toBeInTheDocument();
  });

  it('retains map edits and expected version when the server rejects a concurrent update', async () => {
    const { client, rpc } = createClient({ projects: { data: [{ ...atlantiqueProjectRow, location_plan: editableMapPlan() }], error: null } },
      { data: null, error: { code: '40001', message: 'Le projet a été modifié. Rechargez sa carte.' } });
    render(<ProjectsPage client={client as never} roles={['admin']} />); await openEditableMap(); changeMapDescription();
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la carte' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Le projet a été modifié');
    expect(screen.getByLabelText('Description · Waypoint 1')).toHaveValue('Départ modifié'); expect(screen.getByRole('button', { name: 'Enregistrer la carte' })).toBeEnabled();
    expect(rpc).toHaveBeenCalledWith('projects_set_location', expect.objectContaining({ target_expected_updated_at: atlantiqueProjectRow.updated_at }));
  });

  it.each(['tab', 'project', 'list'] as const)('protects map edits before leaving by %s, and discards only after confirmation', async action => {
    const { client, rpc } = createClient({ projects: { data: [{ ...atlantiqueProjectRow, location_plan: editableMapPlan() }, mancheProjectRow], error: null } });
    render(<ProjectsPage client={client as never} roles={['admin']} />); await openEditableMap(); changeMapDescription();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const leave = () => action === 'tab' ? fireEvent.click(screen.getByRole('tab', { name: 'Documents' }))
      : action === 'project' ? fireEvent.change(screen.getByLabelText('Changer de projet'), { target: { value: '881' } })
      : fireEvent.click(screen.getByRole('button', { name: 'Liste des projets' }));
    leave(); expect(confirm).toHaveBeenCalledOnce(); expect(screen.getByLabelText('Description · Waypoint 1')).toHaveValue('Départ modifié');
    const unload = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(unload); expect(unload.defaultPrevented).toBe(true);
    confirm.mockReturnValue(true); leave();
    expect(screen.queryByLabelText('Description · Waypoint 1')).not.toBeInTheDocument();
    if (action === 'tab') expect(screen.getByRole('tab', { name: 'Documents' })).toHaveAttribute('aria-selected', 'true');
    if (action === 'project') expect(within(screen.getByLabelText('Informations du projet')).getByRole('heading', { name: mancheProjectRow.title })).toBeVisible();
    expect(rpc.mock.calls.map(([name]) => name)).not.toContain('projects_set_location'); confirm.mockRestore();
  });

  it('protects dirty map edits before opening full project, status, document and catalogue actions', async () => {
    const { client } = createClient({ projects: { data: [{ ...atlantiqueProjectRow, location_plan: editableMapPlan() }], error: null } });
    render(<ProjectsPage client={client as never} roles={['admin']} />); await openEditableMap(); changeMapDescription();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    fireEvent.click(screen.getByRole('button', { name: 'Nouveau projet' }));
    fireEvent.click(screen.getByRole('button', { name: 'Modifier le statut du dossier P1086' }));
    fireEvent.click(screen.getByRole('button', { name: 'Émettre le document' }));
    fireEvent.click(screen.getByRole('button', { name: 'Clients' }));
    expect(confirm).toHaveBeenCalledTimes(4); expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Description · Waypoint 1')).toHaveValue('Départ modifié');
    expect(fireEvent.click(screen.getByRole('link', { name: 'Éléments de facturation' }))).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(5); confirm.mockRestore();
  });

  it('locks record navigation during map persistence and ignores duplicate clicks', async () => {
    const pending = mapPromise<{ data: unknown; error: unknown }>(), plan = editableMapPlan();
    const { client, rpc } = createClient({ projects: { data: [{ ...atlantiqueProjectRow, location_plan: plan }, mancheProjectRow], error: null } });
    const originalRpc = rpc.getMockImplementation()!;
    rpc.mockImplementation((name: string, args: unknown) => name === 'projects_set_location' ? pending.promise : originalRpc(name, args));
    render(<ProjectsPage client={client as never} roles={['admin']} />); await openEditableMap(); changeMapDescription();
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la carte' }));
    expect(screen.getByLabelText('Changer de projet')).toBeDisabled(); expect(screen.getByRole('button', { name: 'Liste des projets' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Nouveau projet' })).toBeDisabled(); expect(screen.getByRole('tab', { name: 'Documents' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrement…' }));
    expect(rpc.mock.calls.filter(([name]) => name === 'projects_set_location')).toHaveLength(1);
    await act(async () => pending.resolve({ data: { id: 880, updated_at: '2026-07-15T14:00:00Z' }, error: null }));
    expect(screen.getByRole('tab', { name: 'Carte' })).toHaveAttribute('aria-selected', 'true'); expect(screen.getByLabelText('Changer de projet')).toBeEnabled();
  });

  it('blocks persistence when edit permission is revoked and ignores an in-flight success after an account/client switch', async () => {
    const pending = mapPromise<{ data: unknown; error: unknown }>();
    const { client, rpc } = createClient({ projects: { data: [{ ...atlantiqueProjectRow, location_plan: editableMapPlan() }], error: null } });
    const originalRpc = rpc.getMockImplementation()!; rpc.mockImplementation((name: string, args: unknown) => name === 'projects_set_location' ? pending.promise : originalRpc(name, args));
    const view = render(<ProjectsPage client={client as never} roles={['admin']} />); await openEditableMap(); changeMapDescription();
    view.rerender(<ProjectsPage client={client as never} roles={['marin']} />);
    expect(screen.getByRole('button', { name: 'Enregistrer la carte' })).toBeDisabled(); expect(rpc.mock.calls.map(([name]) => name)).not.toContain('projects_set_location');
    view.rerender(<ProjectsPage client={client as never} roles={['admin']} />);
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la carte' }));
    const other = createClient({ projects: { data: [{ ...atlantiqueProjectRow, title: 'Projet autre compte', location_plan: null }], error: null } });
    view.rerender(<ProjectsPage client={other.client as never} roles={['marin']} />);
    await screen.findByRole('heading', { name: 'Projet autre compte' });
    await act(async () => pending.resolve({ data: { id: 880, updated_at: '2026-07-15T14:00:00Z' }, error: null }));
    expect(screen.queryByText('La carte du projet a été enregistrée.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Carte' })); expect(screen.getByText('Aucun waypoint, point isolé ou zone enregistré pour ce projet.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Modifier la carte' })).not.toBeInTheDocument(); expect(other.rpc.mock.calls.map(([name]) => name)).not.toContain('projects_set_location');
  });

  it('selects a project and exposes contract-aware read-only sections as accessible tabs', async () => {
    const user = userEvent.setup();
    const { client, createSignedUrl, from } = createClient({
      project_generated_documents: {
        data: [{
          id: 73,
          project_id: 880,
          planning_occurrence_id: null,
          document_type: 'project_attachment',
          category_key: 'toilette_de_mer',
          subcategory_key: 'toilette_de_mer_attestation_expert_bv',
          expires_on: null,
          file_name: 'Attestation Expert BV.pdf',
          mime_type: 'application/pdf',
          file_size_bytes: 512,
          sharepoint_web_url: null,
          sharepoint_folder_path: null,
          storage_bucket: 'project-files',
          storage_path: 'projects/880/attachments/toilette_de_mer/attestation.pdf',
          created_at: '2026-08-29T06:00:00Z',
        }],
        error: null,
      },
    });

    render(<ProjectsPage client={client as never} roles={['admin']} />);

    await screen.findByRole('heading', { name: 'Projets' });
    const projectButton = screen.getByRole('button', { name: /P1086 Campagne Atlantique 2026/ });
    await user.click(projectButton);

    expect(projectButton).toBeVisible();
    expect(projectButton).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('tablist', { name: 'Sections du projet' })).toBeInTheDocument();
    expect(screen.getAllByRole('tab').map((tab) => tab.getAttribute('aria-label'))).toEqual([
      'Opérations',
      'Facturation',
      'Offre & contrat',
      'Carte',
      'Documents',
      'Historique',
    ]);
    expect(screen.queryByRole('tab', { name: 'Document contractuel' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Identité' })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Opérations' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Rotation 1')).toBeInTheDocument();
    expect(screen.getAllByText(/12.000 EUR \/ jour/).length).toBeGreaterThan(0);

    await user.click(screen.getByRole('tab', { name: 'Offre & contrat' }));
    await user.click(screen.getByRole('button', { name: 'Clauses & responsabilités' }));
    expect(screen.getByText('Clauses particulières Atlantique')).toBeInTheDocument();
    expect(screen.queryByText('Données structurées consultées dans Supabase')).not.toBeInTheDocument();
    expect(screen.queryByText('Source structurée · Supabase')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nouvelle opération' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Opérations' }));
    expect(within(screen.getByRole('region', { name: 'Opérations' })).getByRole('button', { name: 'Nouvelle opération' })).toBeVisible();
    expect(within(screen.getByLabelText('Informations du projet')).getByText(/12.000 EUR \/ jour/)).toBeVisible();
    expect(screen.queryByText('Clauses particulières Atlantique')).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Documents' }));
    expect(screen.getByText('Attestation Expert BV.pdf')).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Documents · Toilette de Mer' })).getByText('Attestation Expert/BV')).toBeVisible();
    await user.click(screen.getByRole('button', { name: /Ouvrir le document.*Attestation Expert BV.pdf/ }));
    await waitFor(() => expect(createSignedUrl).toHaveBeenCalledWith('projects/880/attachments/toilette_de_mer/attestation.pdf', 300));
    expect(screen.getByRole('button', { name: /Ouvrir le document.*Plan projet Atlantique.pdf/ })).toBeInTheDocument();
    screen.getByRole('tab', { name: 'Opérations' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Facturation' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByLabelText('Inclure les frais et leurs pièces dans l’export')).toBeInTheDocument();
    expect(screen.getByLabelText('Inclure les prestations BBTM')).toBeInTheDocument();
    expect(within(screen.getByRole('button', { name: /^Prestations BBTM/ }).closest('article')!).queryAllByRole('checkbox')).toHaveLength(0);
    expect(within(screen.getByRole('group', { name: 'Contenu du PDF' })).getAllByRole('checkbox')).toHaveLength(4);
    expect(screen.getByLabelText('Inclure la saisie brute')).toBeInTheDocument();
    expect(screen.queryByLabelText('Inclure cette prestation dans le PDF')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Inclure les loyers')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Affich.*PDF/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ajouter projet/i })).not.toBeInTheDocument();
    await waitFor(() => {
      expect(from.mock.calls.map(([table]) => table)).toEqual(
        expect.arrayContaining([
          'projects',
          'project_contract_hire_periods',
          'project_documents',
          'contract_documents',
          'project_generated_documents',
          'clients',
          'project_billing_periods',
          'project_billing_services',
          'project_billing_raw_lines',
          'project_service_catalog',
          'project_chargeable_expenses',
          'project_billing_documents',
          'service_providers',
        ]),
      );
    });
  });

  it('preserves billing drafts when independently folding sections and keeps export options together', async () => {
    const user = userEvent.setup();
    const { client } = createClient({
      project_billing_periods: { data: [{ id: 501, project_id: 880, period_month: '2026-07-01', invoice_number: 'F-2026-07', include_operations_in_pdf: true, include_expenses_in_pdf: true, include_bbtm_in_pdf: true }], error: null },
      project_billing_services: { data: [{ id: 601, project_id: 880, billing_period_id: 501, category: 'Assistance', unit_amount_ht: 250, quantity: 3 }], error: null },
    });
    render(<ProjectsPage client={client as never} roles={['direction']} />);
    await user.click(await screen.findByRole('button', { name: /P1086 Campagne Atlantique 2026/ }));
    await user.click(screen.getByRole('tab', { name: 'Facturation' }));
    expect(screen.getByRole('button', { name: /^Loyers d’affrètement/ })).toHaveAttribute('aria-expanded', 'true');
    const expenseSection = within(screen.getByRole('button', { name: /^Services refacturables/ }).closest('article')!);
    expect(expenseSection.getByRole('button', { name: 'Ajouter' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Suivi de la facture et pièces/ })).toHaveAttribute('aria-expanded', 'true');
    await waitFor(() => expect(screen.getByLabelText('Numéro de facture')).toHaveValue('F-2026-07'));
    await user.clear(screen.getByLabelText('Numéro de facture'));
    await user.type(screen.getByLabelText('Numéro de facture'), 'F-2026-07-CORR');
    expect(screen.getByRole('button', { name: /^Prestations BBTM/ })).toHaveAttribute('aria-expanded', 'true');
    const quantity = screen.getByLabelText('Nombre d’unités');
    fireEvent.change(quantity, { target: { value: '7' } });
    expect(quantity).toHaveValue(7);
    expect(screen.getByLabelText('Totaux sélectionnés pour l’export')).toHaveTextContent(/1\s?750,00/);
    const exportPanel = screen.getByRole('article', { name: 'Export du relevé mensuel' });
    expect(within(exportPanel).getAllByRole('checkbox')).toHaveLength(4);
    await user.clear(within(exportPanel).getByLabelText('Référence client'));
    await user.type(within(exportPanel).getByLabelText('Référence client'), 'COMMANDE-007');
    await user.selectOptions(within(exportPanel).getByLabelText('Fichier'), 'zip');
    await user.click(screen.getByRole('button', { name: /^Prestations BBTM/ }));
    expect(screen.getByRole('button', { name: /^Prestations BBTM/ })).toHaveAttribute('aria-expanded', 'false');
    await user.click(screen.getByRole('button', { name: /^Services refacturables/ }));
    expect(expenseSection.getByRole('button', { name: 'Ajouter' })).toBeEnabled();
    expect(screen.getByRole('button', { name: /^Suivi de la facture et pièces/ })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText('Numéro de facture')).toHaveValue('F-2026-07-CORR');
    await user.click(screen.getByRole('button', { name: /^Suivi de la facture et pièces/ }));
    await user.click(screen.getByRole('button', { name: /^Suivi de la facture et pièces/ }));
    expect(screen.getByLabelText('Numéro de facture')).toHaveValue('F-2026-07-CORR');
    await user.click(screen.getByRole('button', { name: /^Prestations BBTM/ }));
    expect(screen.getByLabelText('Nombre d’unités')).toHaveValue(7);
    expect(within(exportPanel).getByLabelText('Référence client')).toHaveValue('COMMANDE-007');
    expect(within(exportPanel).getByLabelText('Fichier')).toHaveValue('zip');
  });

  it('updates mounted billing after assigning a default from the project ribbon while retaining billing drafts', async () => {
    const user = userEvent.setup();
    const catalogEntry = { id: 92, company_id: 1, category: 'Mobilisation', unit_amount_ht: 100, quantity_mode: 'manual', active: true };
    const { client, rpc } = createClient({
      project_billing_periods: { data: [{ id: 501, project_id: 880, period_month: '2026-07-01' }], error: null },
      project_billing_services: { data: [{ id: 601, project_id: 880, billing_period_id: 501, category: 'Assistance', unit_amount_ht: 250, quantity: 3 }], error: null },
      project_service_catalog: { data: [catalogEntry], error: null },
    }, { data: { ...catalogEntry, default_projects: [{ project_id: 880 }] }, error: null });
    render(<ProjectsPage client={client as never} roles={['direction']} />);
    await user.click(await screen.findByRole('button', { name: /P1086 Campagne Atlantique 2026/ }));
    await user.click(screen.getByRole('tab', { name: 'Facturation' }));
    const draftQuantity = screen.findByLabelText('Nombre d’unités');
    fireEvent.change(await draftQuantity, { target: { value: '7' } });

    await user.click(screen.getByRole('button', { name: 'Catalogue de prestations' }));
    const catalog = within(await screen.findByRole('dialog', { name: 'Liste des prestations' }));
    await user.click(await catalog.findByRole('button', { name: 'Modifier' }));
    await user.click(await catalog.findByRole('checkbox', { name: 'P1086 — Campagne Atlantique 2026' }));
    await user.click(catalog.getByRole('button', { name: 'Enregistrer' }));
    await catalog.findByText('Prestation enregistrée dans le catalogue.');
    expect(rpc).toHaveBeenCalledWith('save_project_service_catalog_entry', expect.objectContaining({
      p_catalog_id: 92, p_default_project_ids: [880],
    }));
    await user.keyboard('{Escape}');

    expect(await screen.findByRole('group', { name: 'Prestation 2 : Mobilisation' })).toBeVisible();
    const savedService = within(screen.getByRole('group', { name: 'Prestation 1 : Assistance' }));
    expect(savedService.getByLabelText('Nombre d’unités')).toHaveValue(7);
  });

  it('opens a different project without losing the portfolio search', async () => {
    const user = userEvent.setup();
    const { client } = createClient();
    render(<ProjectsPage client={client as never} roles={['direction']} />);
    await screen.findByRole('button', { name: /P1086 Campagne Atlantique 2026/ });
    await user.type(screen.getByRole('searchbox', { name: 'Rechercher un contrat' }), 'Atlantique');
    await user.click(screen.getByRole('button', { name: /P1086 Campagne Atlantique 2026/ }));
    await user.selectOptions(screen.getByLabelText('Changer de projet'), '881');
    expect(screen.getByRole('heading', { name: 'Campagne Manche 2026' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Documents' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Liste des projets' }));
    expect(screen.getByRole('searchbox', { name: 'Rechercher un contrat' })).toHaveValue('Atlantique');
    expect(screen.queryByRole('button', { name: /P1087 Campagne Manche/ })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Campagne Manche 2026' })).toBeVisible();
  });

  it('searches suppliers by specialty and opens the Supabase company dialog', async () => {
    const user = userEvent.setup();
    const { client } = createClient({
      project_billing_periods: {
        data: [{
          id: 501,
          company_id: 1,
          project_id: 880,
          period_month: '2026-07-01',
          amount_ht: 0,
          include_operations_in_pdf: true,
          include_expenses_in_pdf: true,
          include_bbtm_in_pdf: true,
          excluded_operation_keys: [],
        }],
        error: null,
      },
      service_providers: {
        data: [{
          id: 701,
          company_id: 1,
          name: 'Würth',
          category: 'Approvisionnement',
          service_type: 'Matériel et fournitures',
          active: true,
          merged_into_provider_id: null,
          specialties: [],
          contacts: [],
        }, {
          id: 702,
          company_id: 1,
          name: 'SERVAUX',
          category: 'Prestataire de Service',
          service_type: 'Radeaux',
          active: true,
          merged_into_provider_id: null,
          specialties: [],
          contacts: [],
        }],
        error: null,
      },
    });

    render(<ProjectsPage client={client as never} roles={['direction']} />);
    await user.click(await screen.findByRole('button', { name: /P1086 Campagne Atlantique 2026/ }));
    await user.click(screen.getByRole('tab', { name: 'Facturation' }));
    await user.click(screen.getByRole('button', { name: /^Services refacturables/ }));
    const expenseSection = within(screen.getByRole('button', { name: /^Services refacturables/ }).closest('article')!);
    const addExpenseButton = expenseSection.getByRole('button', { name: 'Ajouter' });
    await waitFor(() => expect(addExpenseButton).toBeEnabled());
    await user.click(addExpenseButton);

    const expenseDialog = screen.getByRole('dialog', { name: 'Ajouter un frais imputable' });
    const supplier = within(expenseDialog).getByLabelText('Fournisseur');
    await user.click(supplier);
    expect(within(expenseDialog).getByRole('group', { name: 'Matériel et fournitures' })).toHaveTextContent('Würth');
    expect(within(expenseDialog).getByRole('group', { name: 'Radeaux' })).toHaveTextContent('SERVAUX');
    await user.type(supplier, 'radeaux');
    await user.click(within(expenseDialog).getByRole('option', { name: /SERVAUX/ }));
    expect(within(expenseDialog).getByLabelText('Spécialités')).toHaveValue('Radeaux');
    expect(within(expenseDialog).queryByLabelText('Catégorie')).not.toBeInTheDocument();
    expect(within(expenseDialog).queryByText(/Saisir une nouvelle société/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Refacturable au client')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Inclus à la facture client')).not.toBeInTheDocument();

    const amount = screen.getByLabelText('Montant HT');
    await user.click(amount);
    await user.type(amount, '125.50');
    expect(amount).toHaveValue(125.5);
    expect(screen.getByLabelText('Unité')).toHaveAttribute('list', 'project-billing-units');
    expect(document.querySelectorAll('#project-billing-units option')).toHaveLength(4);

    await user.click(within(expenseDialog).getByRole('button', { name: 'Ajouter' }));
    const companyDialog = await screen.findByRole('dialog', { name: 'Ajouter une société' });
    expect(within(companyDialog).getByLabelText('Nom de la société *')).toBeInTheDocument();
    expect(within(companyDialog).getByText(/référentiel Supabase/)).toBeInTheDocument();
    const serviceType = within(companyDialog).getByLabelText('Type de service');
    const serviceTypeList = document.getElementById(serviceType.getAttribute('list') || '');
    expect(Array.from(serviceTypeList?.querySelectorAll('option') || []).map((option) => option.value)).toEqual([
      'Matériel et fournitures',
      'Radeaux',
    ]);
  });

  it('shows an explicit technical error and retry action when the projects query fails', async () => {
    const { client } = createClient({ projects: { data: null, error: new Error('connexion refusée') } });

    render(<ProjectsPage client={client as never} />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Impossible de charger les projets depuis Supabase. connexion refusée');
    expect(within(alert).getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
    expect(screen.queryByText('Aucun projet n’est disponible dans Supabase.')).not.toBeInTheDocument();
  });

  it('keeps the portfolio visible and identifies partial contract data', async () => {
    const { client } = createClient({
      project_contracts: { data: null, error: new Error('contrats indisponibles') },
    });

    render(<ProjectsPage client={client as never} />);

    expect(await screen.findByText(/Consultation partielle/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /P1086 Campagne Atlantique 2026/ }));
    expect(screen.getByRole('tab', { name: 'Opérations' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('tab', { name: 'Identité' })).not.toBeInTheDocument();
    expect(screen.getByText(/informations contractuelles et BIMCO sont temporairement indisponibles/)).toBeInTheDocument();
  });

  it('blocks invalid links and explains missing links and Microsoft 365 authentication', async () => {
    const user = userEvent.setup();
    const { client } = createClient({
      contract_documents: {
        data: [{
          ...atlantiqueContractDocumentRow,
          file_url: '',
          storage_bucket: null,
          storage_migrated_at: null,
          storage_path: null,
          storage_sha256: null,
        }],
        error: null,
      },
      project_documents: {
        data: [{ ...atlantiqueProjectDocumentRow, file_url: 'https://evil.example/public/plan.pdf' }],
        error: null,
      },
    });

    render(<ProjectsPage client={client as never} />);

    await user.click(await screen.findByRole('button', { name: /P1086 Campagne Atlantique 2026/ }));
    await user.click(screen.getByRole('tab', { name: 'Documents' }));
    expect(await screen.findByText('URL SharePoint invalide ou non autorisée')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Plan projet Atlantique.pdf/ })).not.toBeInTheDocument();

    expect(screen.getByText('URL SharePoint absente')).toBeInTheDocument();
    expect(screen.getAllByText(/versions historiques sont conservées/).length).toBeGreaterThan(0);
  });

  it('changes the contextual navigation when another contract family is selected', async () => {
    const user = userEvent.setup();
    const { client } = createClient();

    render(<ProjectsPage client={client as never} roles={['admin']} />);

    await user.click(await screen.findByRole('button', { name: /P1086 Campagne Atlantique 2026/ }));
    await user.click(screen.getByRole('tab', { name: 'Offre & contrat' }));
    await user.click(screen.getByRole('radio', { name: 'Contrat de remorquage' }));

    expect(screen.getByRole('button', { name: 'Parties & convoi' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Itinéraire & délais' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Cases 1–12' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Parties & convoi' }));
    expect(screen.getByRole('heading', { name: 'Parties & convoi' })).toBeInTheDocument();
    expect(screen.getAllByText('Armateur BBTM, Brest').length).toBeGreaterThan(0);
  });

  it('keeps every explicit P144 field accessible through business sections', async () => {
    const user = userEvent.setup();
    const { client } = createClient({
      projects: { data: [{ ...atlantiqueProjectRow, id: 144, project_code: 'P144', title: 'EMDT - GOURY', contract_type: 'BIMCO' }], error: null },
      project_contracts: { data: [{ ...atlantiqueContractRow, project_id: 144, supplytime_data: {
        p144_box02_owners: 'Armateur P144 enregistré',
        p144_box14_termination_notice: 'Préavis P144 de 21 jours',
        p144_box18_specialist_operations: 'Intervention ROV P144',
        p144_box20_charter_hire: 'Tarifs P144 par période\nStand-by spécifique',
        p144_box34_additional_clauses: 'Clause P144 conservée',
        p144_signature_owners: 'Signataire P144',
        p144_annexes: 'Annexe P144 conservée',
      } }], error: null },
    });
    render(<ProjectsPage client={client as never} roles={['direction']} />);
    await user.click(await screen.findByRole('button', { name: 'P144 EMDT - GOURY' }));
    await screen.findByRole('heading', { name: 'EMDT - GOURY' });
    expect(screen.getByRole('article', { name: 'Détails du contrat P144' })).toBeInTheDocument();
    expect(within(screen.getByLabelText('Informations du projet')).getByText('Loyer du contrat')).toBeVisible();
    expect(screen.getByRole('tab', { name: 'Opérations' })).toHaveAttribute('aria-selected', 'true');
    await user.click(screen.getByRole('tab', { name: 'Offre & contrat' }));
    expect(screen.queryByText(/Cases \d/)).not.toBeInTheDocument();
    for (const [section, value] of [
      ['Parties & navire', 'Armateur P144 enregistré'],
      ['Période & livraison', 'Préavis P144 de 21 jours'],
      ['Exploitation', 'Intervention ROV P144'],
      ['Tarifs & paiement', /Tarifs P144 par période/],
      ['Clauses & responsabilités', 'Clause P144 conservée'],
      ['Signatures & annexes', 'Annexe P144 conservée'],
    ] as const) {
      await user.click(screen.getByRole('button', { name: section }));
      expect(screen.getByRole('heading', { name: section })).toBeInTheDocument();
      expect(screen.getByText(value)).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'Offre & contrat' })).toHaveAttribute('aria-selected', 'true');
    }
    await user.click(screen.getByRole('tab', { name: 'Opérations' }));
    expect(screen.queryByText('Annexe P144 conservée')).not.toBeInTheDocument();
  });

  it('opens a migrated contractual document from private Supabase Storage', async () => {
    const user = userEvent.setup();
    const { client, createSignedUrl } = createClient();

    render(<ProjectsPage client={client as never} />);

    await user.click(await screen.findByRole('button', { name: /P1086 Campagne Atlantique 2026/ }));
    await user.click(screen.getByRole('tab', { name: 'Documents' }));
    const link = await screen.findByRole('button', { name: 'Ouvrir le document : Contrat Atlantique signé.pdf' });
    await user.click(link);
    await waitFor(() => expect(createSignedUrl).toHaveBeenCalled());

    expect(link).toBeEnabled();
    expect(link).toHaveTextContent('Contrat Atlantique signé.pdf');
    expect(link).toHaveAttribute('title', expect.stringContaining('Document contractuel'));
    expect(screen.getByRole('button', { name: 'Ouvrir le document : Plan projet Atlantique.pdf' })).toHaveAttribute('title', expect.stringContaining('Document du projet'));
    expect(createSignedUrl).toHaveBeenCalledWith(
      'projects/880/contract-documents/884-Contrat-Atlantique-signe.pdf',
      300,
    );
  });

  it('reports unresolved relations and hides duplicate metadata without hiding the document', async () => {
    const user = userEvent.setup();
    const duplicate = {
      ...atlantiqueProjectDocumentRow,
      id: 999,
      source_modified_at: '2026-07-13T12:00:00Z',
    };
    const unresolved = {
      ...mancheProjectDocumentRow,
      id: 998,
      project_id: null,
      project_sharepoint_item_id: null,
      project_code: '',
      project_title: '',
      sharepoint_drive_item_id: 'item-unresolved',
      sharepoint_item_id: '998',
      source_sharepoint_id: '998',
    };
    const { client } = createClient({
      project_documents: { data: [atlantiqueProjectDocumentRow, duplicate, unresolved], error: null },
    });

    render(<ProjectsPage client={client as never} />);

    expect(await screen.findByText('Métadonnées documentaires à contrôler')).toBeInTheDocument();
    expect(screen.getByText('1 document(s) sans rattachement Supabase résolu.')).toBeInTheDocument();
    expect(screen.getByText('1 doublon(s) de métadonnées masqué(s) dans la consultation.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /P1086 Campagne Atlantique 2026/ }));
    await user.click(screen.getByRole('tab', { name: 'Documents' }));
    expect(screen.getAllByText('Plan projet Atlantique.pdf')).toHaveLength(1);
  });

  it('distinguishes a valid empty Supabase result from a loading or error state', async () => {
    const { client } = createClient({ projects: { data: [], error: null } });

    render(<ProjectsPage client={client as never} />);

    expect(await screen.findByText('Aucun projet n’est disponible dans Supabase.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('creates a project through the atomic Supabase RPC and displays the server number', async () => {
    const user = userEvent.setup();
    const { client, rpc } = createClient();
    render(<ProjectsPage client={client as never} roles={['admin']} />);

    await screen.findByRole('heading', { name: 'Projets' });
    await user.click(screen.getByRole('button', { name: 'Nouveau projet' }));
    expect(screen.getByRole('group', { name: /Identification/ })).toBeVisible();
    expect(screen.getByLabelText('Début du projet')).not.toBeVisible();
    await user.type(screen.getByLabelText('Nom du projet *'), 'Projet BBTM');
    await user.selectOptions(screen.getByLabelText('Client / affréteur'), '50');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Navire principal *' }), '12');
    await user.click(screen.getByRole('button', { name: /Opérations/ }));
    fireEvent.input(screen.getByLabelText('Début du projet'), { target: { value: '2026-09-04' } });
    fireEvent.input(screen.getByLabelText('Fin du projet'), { target: { value: '2026-09-11' } });
    const deliveryPort = screen.getByLabelText('Port de livraison');
    await user.click(deliveryPort);
    expect(screen.getByRole('group', { name: 'Finistère' })).toHaveTextContent('Brest');
    expect(screen.getByRole('group', { name: 'Charente-Maritime (17)' })).toHaveTextContent(
      "Port de Boyardville",
    );
    await user.type(deliveryPort, 'Brest');
    await user.click(screen.getByRole('option', { name: /^Port de BrestBrest – FR BES$/ }));

    const redeliveryPort = screen.getByLabelText('Port de restitution');
    await user.click(redeliveryPort);
    expect(screen.getByRole('group', { name: 'Bouches-du-Rhône (13)' }))
      .toHaveTextContent('Port des Goudes');
    await user.type(redeliveryPort, 'Cherbourg');
    await user.click(screen.getByRole('option', { name: /^Port de CherbourgCherbourg-en-Cotentin – FR CER$/ }));
    await user.click(screen.getByRole('button', { name: 'Créer le projet' }));

    expect(await screen.findByText('P1196 enregistré dans Supabase.')).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith('projects_save_with_location', expect.objectContaining({
      target_location_plan: null,
      target_delivery_port: 'Port de Brest',
      target_project_id: null,
      target_title: 'Projet BBTM',
      target_client_id: 50,
      target_primary_vessel_id: 12,
      target_redelivery_port: 'Port de Cherbourg',
    }));
    expect(rpc).toHaveBeenCalledWith('projects_save_contract_details', expect.objectContaining({
      target_project_id: 990,
      target_towed_asset_id: null,
    }));
    expect(rpc).toHaveBeenCalledWith('projects_save_planning_occurrence', expect.objectContaining({
      target_ends_on: '2026-09-11',
      target_project_id: 990,
      target_starts_on: '2026-09-04',
      target_status: 'Non validé',
      target_vessel_ids: [12],
    }));
  });

  it('creates a client from the project identification step and selects it immediately', async () => {
    const user = userEvent.setup();
    const { client, rpc } = createClient();
    rpc.mockImplementation(async (functionName: string) => {
      if (functionName === 'clients_save') return { data: { id: 77 }, error: null };
      if (functionName === 'projects_peek_next_code') return { data: 'P1196', error: null };
      return {
        data: { id: 990, project_code: 'P1196', title: 'Projet BBTM', updated_at: '2026-07-16T08:00:00Z' },
        error: null,
      };
    });

    render(<ProjectsPage client={client as never} roles={['admin']} />);

    await screen.findByRole('heading', { name: 'Projets' });
    await user.click(screen.getByRole('button', { name: 'Nouveau projet' }));
    await user.click(screen.getByRole('button', { name: 'Ajouter un client ou affréteur' }));
    await user.type(screen.getByLabelText('Nom du client *'), 'Nouveau Affréteur');
    await user.click(screen.getByRole('button', { name: 'Enregistrer dans Supabase' }));

    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Créer un client' })).not.toBeInTheDocument());
    expect(screen.getByLabelText('Client / affréteur')).toHaveValue('77');
    expect(screen.getByRole('option', { name: 'Nouveau Affréteur' })).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith('clients_save', expect.objectContaining({
      target_client_id: null,
      target_name: 'Nouveau Affréteur',
    }));
  });

  it('keeps the project form open and exposes a Supabase network error', async () => {
    const user = userEvent.setup();
    const { client } = createClient({}, { data: null, error: { message: 'Failed to fetch' } });
    render(<ProjectsPage client={client as never} roles={['direction']} />);

    await screen.findByRole('heading', { name: 'Projets' });
    await user.click(screen.getByRole('button', { name: 'Nouveau projet' }));
    await user.type(screen.getByLabelText('Nom du projet *'), 'Projet hors ligne');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Navire principal *' }), '12');
    await user.click(screen.getByRole('button', { name: /Opérations/ }));
    fireEvent.input(screen.getByLabelText('Début du projet'), { target: { value: '2026-09-04' } });
    fireEvent.input(screen.getByLabelText('Fin du projet'), { target: { value: '2026-09-11' } });
    await user.click(screen.getByRole('button', { name: 'Créer le projet' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to fetch');
    expect(screen.getByRole('dialog', { name: 'Créer un projet' })).toBeInTheDocument();
  });

  it.each([false, true])('adds independent planning occurrences from below the operations table through the secure RPC (empty table: %s)', async (emptyTable) => {
    const user = userEvent.setup();
    const { client, rpc } = createClient(emptyTable ? { planning_projects: { data: [], error: null } } : {}, { data: [{ id: 1301 }], error: null });
    if (emptyTable) {
      const previousRpc = rpc.getMockImplementation()!;
      rpc.mockImplementation((functionName: string) => functionName === 'projects_planning_occurrences'
        ? Promise.resolve({ data: [], error: null })
        : previousRpc(functionName));
    }
    render(<ProjectsPage client={client as never} roles={['direction']} />);

    await user.click(await screen.findByRole('button', { name: /P1086 Campagne Atlantique 2026/ }));
    const operations = within(screen.getByRole('region', { name: 'Opérations' }));
    const newOperation = operations.getByRole('button', { name: 'Nouvelle opération' });
    expect(newOperation).toBeEnabled();
    if (emptyTable) {
      expect(operations.queryByRole('table')).not.toBeInTheDocument();
      expect(operations.getByText('Aucune opération Planning n’est encore associée à ce contrat.')).toBeVisible();
    } else {
      expect(operations.getByRole('table').compareDocumentPosition(newOperation) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    }
    await user.click(newOperation);
    fireEvent.change(screen.getByLabelText('Début *'), { target: { value: '2026-09-01' } });
    fireEvent.change(screen.getByLabelText('Fin *'), { target: { value: '2026-09-05' } });
    await user.clear(screen.getByLabelText('Description / mission'));
    await user.type(screen.getByLabelText('Description / mission'), 'Rotation septembre');
    await user.click(screen.getByRole('button', { name: 'Ajouter au planning' }));

    expect(rpc).toHaveBeenCalledWith('projects_save_planning_occurrence', {
      target_occurrence_id: null,
      target_charter_hire: 12000,
      target_description: 'Rotation septembre',
      target_ends_on: '2026-09-05',
      target_hire_currency: 'EUR',
      target_hire_unit: 'jour',
      target_vessel_ids: [12],
      target_project_id: 880,
      target_starts_on: '2026-09-01',
      target_status: 'Non validé',
    });
    expect(await screen.findByText('Opération ajoutée au Planning.')).toBeInTheDocument();
  });

  it('confirms and removes a planning operation while preserving its BBTM documents', async () => {
    const user = userEvent.setup();
    const { client, rpc } = createClient();
    rpc.mockImplementation(async (functionName: string) => {
      if (functionName === 'projects_planning_occurrences') {
        return { data: atlantiquePlanningOccurrenceRows, error: null };
      }
      if (functionName === 'projects_delete_planning_occurrence') {
        return { data: 1201, error: null };
      }
      return { data: null, error: null };
    });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);

    render(<ProjectsPage client={client as never} roles={['direction']} />);

    await user.click(await screen.findByRole('button', { name: /P1086 Campagne Atlantique 2026/ }));
    await user.click(screen.getByRole('tab', { name: 'Opérations' }));
    const operationRow = screen.getByText('Rotation 1').closest('tr');
    await user.click(within(operationRow as HTMLElement).getByRole('button', { name: /Supprimer l’opération Rotation 1/ }));

    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Les documents déjà classés resteront conservés dans BBTM'));
    expect(rpc).toHaveBeenCalledWith('projects_delete_planning_occurrence', {
      target_occurrence_id: 1201,
      target_project_id: 880,
    });
    expect(await screen.findByText(/Opération supprimée du Planning/)).toBeInTheDocument();
    expect(screen.queryByText('Rotation 1')).not.toBeInTheDocument();
    confirm.mockRestore();
  });

  it('offers the document-only download for the contract type and stores the issued file in BBTM', async () => {
    const user = userEvent.setup();
    const { client, from, rpc } = createClient();
    render(<ProjectsPage client={client as never} roles={['admin']} />);

    await user.click(await screen.findByRole('button', { name: /P1086 Campagne Atlantique 2026/ }));
    await user.click(screen.getByRole('tab', { name: 'Offre & contrat' }));
    expect(screen.getByRole('radio', { name: 'BIMCO' })).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Émettre le contrat' }));
    expect(screen.getByRole('dialog', { name: 'Émettre : BIMCO' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Document seul/ })).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Émettre et télécharger' }));

    await waitFor(() => expect(documentGenerationMocks.generateProjectDocument).toHaveBeenCalledWith(
      'bimco_supplytime',
      expect.objectContaining({ contract: expect.objectContaining({ projectId: 880 }) }),
    ));
    expect(documentStorageMocks.storeGeneratedProjectDocument).toHaveBeenCalledTimes(1);
    expect(documentGenerationMocks.downloadGeneratedProjectDocument).toHaveBeenCalledWith(
      expect.objectContaining({ fileName: 'P1086 - Offre - R1.pdf' }),
    );
    expect(from.mock.calls.map(([table]) => table)).not.toContain('storage');
    expect(rpc.mock.calls.map(([functionName]) => functionName)).toEqual(
      expect.not.arrayContaining(['projects_save_planning_occurrence', 'projects_delete_planning_occurrence']),
    );
  });

  it('lets the issuer choose the offer language and override the location appendix for one PDF', async () => {
    const user = userEvent.setup();
    const { client, rpc } = createClient({
      projects: {
        data: [{ ...atlantiqueProjectRow, contract_type: 'Offre Commerciale', location_plan: { ...editableMapPlan(), includeInPdf: false } }],
        error: null,
      },
    });
    render(<ProjectsPage client={client as never} roles={['admin']} />);

    await user.click(await screen.findByRole('button', { name: /P1086 Campagne Atlantique 2026/ }));
    await user.click(screen.getByRole('tab', { name: 'Offre & contrat' }));
    await user.click(within(screen.getByRole('region', { name: 'Offre et contrat' })).getByRole('button', { name: 'Émettre le document' }));
    expect(screen.getByRole('radio', { name: /Français/ })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: /English/ }));
    const appendix = screen.getByRole('combobox', { name: 'Annexe de localisation du PDF' });
    expect(appendix).toHaveValue('omit');
    await user.selectOptions(appendix, 'full');
    await user.click(screen.getByRole('button', { name: 'Émettre et télécharger' }));

    await waitFor(() => expect(documentGenerationMocks.generateProjectDocument).toHaveBeenCalledWith(
      'offer',
      expect.objectContaining({ language: 'en', project: expect.objectContaining({
        locationPlan: expect.objectContaining({ includeInPdf: true, includeVoyageEstimateInPdf: true }),
      }) }),
    ));
    expect(rpc.mock.calls.map(([name]) => name)).not.toContain('projects_set_location');
  });

  it.each([
    ["Contrat d'Affrètement", "Contrat d'Affrètement à Temps"],
    ["Contrat d'Affrètement à Temps", "Contrat d'Affrètement à Temps"],
    ["Contrat d'Affrètement Coque Nue", "Contrat d'Affrètement Coque Nue"],
  ])('emits %s with the shared charter model and its own title', async (contractType, expectedLabel) => {
    const user = userEvent.setup();
    const { client } = createClient({
      projects: {
        data: [{ ...atlantiqueProjectRow, contract_type: contractType }],
        error: null,
      },
      fleet_certificates: {
        data: [{
          id: 127,
          vessel_id: 12,
          document_title: 'Certificat de Classification',
          title: 'Certificat de Classification',
          status: 'valid',
          issued_on: '2026-08-12',
          expires_on: '2028-08-16',
          updated_at: '2026-08-18T14:59:43Z',
        }],
        error: null,
      },
    });
    render(<ProjectsPage client={client as never} roles={['admin']} />);

    await user.click(await screen.findByRole('button', { name: /P1086 Campagne Atlantique 2026/ }));
    await user.click(screen.getByRole('tab', { name: 'Offre & contrat' }));
    expect(screen.getByRole('radio', { name: expectedLabel })).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Émettre le contrat' }));
    expect(screen.getByRole('heading', { name: `Émettre : ${expectedLabel}` })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Émettre et télécharger' }));

    await waitFor(() => expect(documentGenerationMocks.generateProjectDocument).toHaveBeenCalledWith(
      'bareboat_charter',
      expect.objectContaining({
        contract: expect.objectContaining({ projectId: 880 }),
        project: expect.objectContaining({ contractType: expectedLabel }),
        vesselCertificates: [expect.objectContaining({
          documentTitle: 'Certificat de Classification',
          issuedOn: '2026-08-12',
        })],
      }),
    ));
    expect(documentStorageMocks.storeGeneratedProjectDocument).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ documentType: 'bareboat_charter', projectId: 880 }),
    );
  });

  it('downloads the issued document with the saved project attachments when requested', async () => {
    const user = userEvent.setup();
    const attachmentRow = {
      id: 73,
      project_id: 880,
      planning_occurrence_id: null,
      document_type: 'project_attachment',
      category_key: 'toilette_de_mer',
      subcategory_key: 'toilette_de_mer_attestation_expert_bv',
      expires_on: null,
      file_name: 'Attestation Expert BV.pdf',
      mime_type: 'application/pdf',
      file_size_bytes: 512,
      sharepoint_web_url: null,
      sharepoint_folder_path: null,
      storage_bucket: 'project-files',
      storage_path: 'projects/880/attachments/toilette_de_mer/attestation.pdf',
      created_at: '2026-08-29T06:00:00Z',
    };
    const { client } = createClient({
      project_generated_documents: { data: [attachmentRow], error: null },
    });
    render(<ProjectsPage client={client as never} roles={['admin']} />);

    await user.click(await screen.findByRole('button', { name: /P1086 Campagne Atlantique 2026/ }));
    await user.click(screen.getByRole('tab', { name: 'Offre & contrat' }));
    await user.click(screen.getByRole('button', { name: 'Émettre le contrat' }));
    await user.click(screen.getByRole('radio', { name: /Document \+ pièces jointes/ }));
    await user.click(screen.getByRole('button', { name: 'Émettre et télécharger' }));

    await waitFor(() => expect(documentStorageMocks.createProjectDocumentBundle).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        attachments: [expect.objectContaining({
          fileName: 'Attestation Expert BV.pdf',
          storagePath: 'projects/880/attachments/toilette_de_mer/attestation.pdf',
        })],
      }),
    ));
    expect(documentGenerationMocks.downloadGeneratedProjectDocument).toHaveBeenCalledWith(
      expect.objectContaining({ mimeType: 'application/zip' }),
    );
  });
});
