import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Link, MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import OnboardHr from '../home/vessels/crew/OnboardHr';
import { HumanResourcesPage, HumanResourcesRoute } from './HumanResourcesPage';
import { connectHrDrive, readHrDriveFile, writeHrDriveFile } from './hrDocumentDrive';
vi.mock('../documents/documentBlobStorage', async original => ({ ...await original<typeof import('../documents/documentBlobStorage')>(), hasDocumentBlobFile: vi.fn().mockResolvedValue(false) }));
vi.mock('./hrDocumentDrive', () => ({ connectHrDrive: vi.fn(), writeHrDriveFile: vi.fn(async (_client, id, name) => ({ storage_bucket: 'hr-documents', storage_path: `people/${id}/fixture-${name}`, drive_path: null, drive_sha256: null })), readHrDriveFile: vi.fn() }));
import { openTrainingPlanReport } from './trainingPlanReport';
import { DEFAULT_TRAINING_COSTS } from './trainingCosts';
import { openQualificationsMatrix } from './qualificationsMatrixExport';
import { buildCollaboratorSheetPdf, buildCollaboratorSheetsExport } from './collaboratorSheet';
import { buildHrKpiReportPdf } from './hrKpiReportPdf';

vi.mock('./hrKpiReportPdf', () => ({ buildHrKpiReportPdf: vi.fn() }));

vi.mock('./collaboratorSheet', async () => {
  const actual = await vi.importActual<typeof import('./collaboratorSheet')>('./collaboratorSheet');
  return {
    ...actual,
    buildCollaboratorSheetPdf: vi.fn().mockResolvedValue({ blob: new Blob(['pdf']), fileName: 'Fiche-Collaborateur.pdf' }),
    buildCollaboratorSheetsExport: vi.fn().mockResolvedValue({ blob: new Blob(['zip']), fileName: 'Fiches-Collaborateurs.zip' }),
  };
});

vi.mock('./trainingPlanReport', async () => {
  const actual = await vi.importActual<typeof import('./trainingPlanReport')>('./trainingPlanReport');
  return {
    ...actual,
    openTrainingPlanReport: vi.fn((load: Parameters<typeof actual.openTrainingPlanReport>[0]) => load()),
  };
});
vi.mock('./qualificationsMatrixExport', () => ({ openQualificationsMatrix: vi.fn().mockResolvedValue(true) }));

const activePerson = {
  id: 1,
  user_id: 'user-1',
  first_name: 'Jean',
  last_name: 'MARTIN',
  email: 'jean@example.test',
  function_label: 'Capitaine',
  enim_function_code: 'AA01A',
  enim_category: 15,
  grade_label: 'Capitaine 200',
  role_label: 'Navigant',
  register_label: 'RIF',
  sex: 'Homme',
  sailor_number: '2009574',
  employee_number: '00051',
  phone: '+33 1 02 03 04 05',
  postal_address: '1 quai des pilotes, 76000 Rouen',
  birth_date: '1985-04-12',
  birth_place: 'Rouen',
  identity_document_number: 'ID-12345',
  identity_document_type: 'Passeport',
  contract_type: 'CDI',
  hired_on: '2024-01-01',
  departed_on: null,
  departure_reason: null,
  emergency_contact_name: 'Marie MARTIN',
  emergency_contact_relationship: 'Conjointe',
  emergency_contact_phone: '+33 6 00 00 00 00',
  emergency_contact_address: '2 rue du Port, 76000 Rouen',
  waist_size: 84,
  chest_size: 102,
  full_height_size: 178,
  inseam_size: 82,
  hip_size: 96,
  weight_kg: 78,
  shoe_size: 43,
  coverall_size: 'L',
  pants_size: '42',
  jacket_size: 'L',
  deck_certificate_label: 'Capitaine 200',
  engine_certificate_label: 'Mecanicien 250 kW',
  crane_training_on: '2025-03-10',
  crane_induction_on: '2025-03-12',
  active: true,
};

const formerPerson = {
  ...activePerson,
  id: 2,
  user_id: null,
  first_name: 'Paul',
  last_name: 'DURAND',
  email: 'paul@example.test',
  function_label: 'Matelot Polyvalent',
  grade_label: 'Matelot',
  sailor_number: '2011111',
  hired_on: '1999-01-01',
  departed_on: '2000-01-01',
  active: true,
};

const futureDeparturePerson = {
  ...activePerson,
  id: 4,
  user_id: null,
  first_name: 'Luc',
  last_name: 'AVENIR',
  email: 'luc@example.test',
  departed_on: '2999-12-31',
  active: false,
};

const yardManagerPerson = {
  ...activePerson,
  id: 3,
  user_id: null,
  first_name: 'Lea',
  last_name: 'BUREAU',
  email: 'lea@example.test',
  function_label: 'Yard Manager - Le Havre',
  grade_label: 'Officier',
  role_label: 'Sedentaire',
  register_label: 'ENIM',
  sailor_number: '',
  contract_type: 'CDD',
};

interface HrDocumentFixture {
  id: number;
  person_id: number | null;
  person_name: string;
  person_sharepoint_item_id: string;
  category_key: string;
  title: string;
  status: string;
  issued_on: string;
  expires_on: string;
  requires_captain_validation: boolean;
  medical_restriction?: string | null;
  medical_bridge_watch?: boolean | null;
  medical_unfit?: boolean | null;
  source_label: string;
  notes: string | null;
  file_url: string | null;
  storage_bucket?: string | null;
  storage_path?: string | null;
  drive_path?: string;
  drive_sha256?: string;
  file_size_bytes?: number | null;
  mime_type?: string | null;
}

const documents: HrDocumentFixture[] = [
  {
    id: 10,
    person_id: 1,
    person_name: 'Jean MARTIN',
    person_sharepoint_item_id: '1',
    category_key: 'medical_visit',
    title: 'Visite medicale',
    status: 'renew_due',
    issued_on: '2025-01-15',
    expires_on: '2026-08-15',
    requires_captain_validation: false,
    medical_restriction: '2ème Catégorie',
    medical_bridge_watch: false,
    medical_unfit: false,
    source_label: 'SharePoint',
    notes: null,
    file_url: 'https://sharepoint.test/visite-medicale.pdf',
  },
  {
    id: 11,
    person_id: 1,
    person_name: 'Jean MARTIN',
    person_sharepoint_item_id: '1',
    category_key: 'deck',
    title: 'Capitaine 200',
    status: 'expired',
    issued_on: '2024-01-15',
    expires_on: '2026-01-15',
    requires_captain_validation: false,
    source_label: 'SharePoint',
    notes: null,
    file_url: 'sites/QHSE/Brevets et Visites Mdicales/Jean/capitaine-200.pdf',
  },
];

const unassignedDocument: HrDocumentFixture = {
  ...documents[0],
  id: 12,
  person_id: null,
  person_name: 'Julien LECOCQ',
  person_sharepoint_item_id: '42',
  title: 'Brevet pont a rattacher',
  file_url: 'https://sharepoint.test/brevet-pont.pdf',
};

function createOrderedSelect(data: unknown[]) {
  const result = Object.assign(Promise.resolve({ data, error: null }), {
    eq: vi.fn(),
  });
  result.eq.mockReturnValue(result);
  return {
    select: vi.fn().mockReturnValue({
      order: vi.fn().mockReturnValue({
        order: vi.fn().mockReturnValue(result),
      }),
    }),
  };
}

function createDocumentsSelect(data: HrDocumentFixture[] = documents) {
  const result = Object.assign(Promise.resolve({ data, error: null }), {
    eq: vi.fn(),
  });
  result.eq.mockReturnValue(result);
  return {
    select: vi.fn().mockReturnValue({
      order: vi.fn().mockReturnValue(result),
    }),
  };
}

interface HrVisibilityRuleFixture {
  scope: 'function' | 'document_type' | 'section';
  item_key: string;
  item_label: string;
  visible_to_roles: string[];
}

function createClient(
  people: Array<Record<string, unknown>> = [activePerson, formerPerson],
  hrDocuments: HrDocumentFixture[] = documents,
  visibilityRules: HrVisibilityRuleFixture[] = [],
  documentTypes?: Array<Record<string, unknown>>,
  aliases: { alias_person_id: number; canonical_person_id: number }[] = [],
) {
  return {
    from: vi.fn().mockImplementation((table: string) => {
      if (table === 'people') {
        return createOrderedSelect(people);
      }

      if (table === 'planning_boarding_certificate_aliases') {
        return { select: vi.fn().mockResolvedValue({ data: aliases, error: null }) };
      }

      if (table === 'hr_documents') {
        return createDocumentsSelect(hrDocuments);
      }

      if (table === 'hr_visibility_rules') {
        return createOrderedSelect(visibilityRules);
      }

      if (table === 'stcw_certificates' && documentTypes) {
        const orderByName = vi.fn().mockResolvedValue({ data: documentTypes, error: null });
        const orderByCategory = vi.fn().mockReturnValue({ order: orderByName });
        return { select: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ order: orderByCategory }) }) };
      }

      throw new Error(`Unexpected table ${table}`);
    }),
  };
}

async function withoutBrowserDownload(test: () => Promise<void>) {
  const originalCreateObjectURL = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
  const originalRevokeObjectURL = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  const originalSetTimeout = window.setTimeout.bind(window) as typeof window.setTimeout;
  const revokeTimers: ReturnType<typeof window.setTimeout>[] = [];
  const timer = vi.spyOn(window, 'setTimeout').mockImplementation((handler, timeout, ...args) => {
    const handle = originalSetTimeout(handler, timeout, ...args) as unknown as ReturnType<typeof window.setTimeout>;
    if (timeout === 30_000) revokeTimers.push(handle);
    return handle;
  });
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: () => 'blob:collaborator-sheets' });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
  try {
    await test();
  } finally {
    click.mockRestore();
    revokeTimers.forEach((handle) => window.clearTimeout(handle));
    timer.mockRestore();
    if (originalCreateObjectURL) Object.defineProperty(URL, 'createObjectURL', originalCreateObjectURL);
    else Reflect.deleteProperty(URL, 'createObjectURL');
    if (originalRevokeObjectURL) Object.defineProperty(URL, 'revokeObjectURL', originalRevokeObjectURL);
    else Reflect.deleteProperty(URL, 'revokeObjectURL');
  }
}

describe('HumanResourcesPage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-07-24T12:00:00Z'));
  });
  afterEach(() => { vi.useRealTimers(); });

  it.each([
    { role: 'marin', ownId: 1, editable: true },
    { role: 'capitaine', ownId: 3, editable: false },
    { role: 'admin', ownId: 3, editable: true },
  ])('opens just the authorized onboard profile and document for $role', async ({ role, ownId, editable }) => {
    const user = userEvent.setup();
    const client = createClient([activePerson], documents);
    const onClose = vi.fn();
    const context = { roles: [role], currentPerson: { id: ownId }, client };
    render(<MemoryRouter initialEntries={['/seapilot-beta']}><Routes>
      <Route element={<Outlet context={context} />}>
        <Route path="/seapilot-beta" element={<OnboardHr personId={1} documentId={11} onClose={onClose} />} />
      </Route>
    </Routes></MemoryRouter>);
    const dialog = within(screen.getByRole('dialog', { name: 'Fiche RH' }));
    const profile = await dialog.findByRole('complementary', { name: 'Fiche RH de Jean MARTIN' });
    expect(dialog.queryByText('Marins par fonction')).toBeNull();
    expect(dialog.queryByText('Ressources humaines')).toBeNull();
    expect(dialog.queryByRole('button', { name: 'Fermer la fiche RH' })).toBeNull();
    expect(Boolean(dialog.queryByRole('button', { name: 'Modifier la fiche RH' }))).toBe(editable);
    await waitFor(() => expect(within(profile).getByRole('checkbox', { name: /Capitaine 200/ })).toBeChecked());
    const table = (name: string) => client.from.mock.results[client.from.mock.calls.findIndex(([key]) => key === name)].value;
    expect(table('people').select().order().order().eq).toHaveBeenCalledWith('id', 1);
    expect(table('hr_documents').select().order().eq).toHaveBeenCalledWith('person_id', 1);
    await user.click(dialog.getByRole('button', { name: 'Identité et poste' }));
    expect(dialog.getByText('Informations principales')).toBeVisible();
    await user.click(dialog.getByRole('button', { name: 'Autres actions' }));
    fireEvent.keyDown(dialog.getByRole('menu'), { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(dialog.getByRole('button', { name: 'Fermer' }), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it.each([
    { role: 'marin', blocked: true },
    { role: 'capitaine', blocked: false },
    { role: 'armement', blocked: true },
  ])('does not fall back to another profile when onboard access is denied for $role', async ({ role, blocked }) => {
    const client = createClient([], []);
    const context = { roles: [role], currentPerson: { id: 1 }, client, visibleModules: role === 'armement' ? [] : undefined };
    render(<MemoryRouter><Routes><Route element={<Outlet context={context} />}>
      <Route index element={<OnboardHr personId={99} onClose={vi.fn()} />} />
    </Route></Routes></MemoryRouter>);
    expect(await screen.findByRole('alert')).toHaveTextContent('Fiche RH inaccessible.');
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    if (blocked) expect(client.from).not.toHaveBeenCalled();
    else expect(client.from).toHaveBeenCalledWith('people');
  });

  it('opens a fresh document URL on each click with a popup created before signing', async () => {
    const user = userEvent.setup();
    const navigate = vi.fn();
    const popup = { opener: {}, location: { replace: navigate }, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
    const createSignedUrl = vi.fn().mockResolvedValueOnce({ data: { signedUrl: 'https://example/fresh-1' }, error: null })
      .mockResolvedValueOnce({ data: { signedUrl: 'https://example/fresh-2' }, error: null });
    const client = { ...createClient([activePerson], [{ ...documents[1], storage_bucket: 'hr-documents', storage_path: 'people/1/document.pdf' }]),
      rpc: vi.fn().mockResolvedValue({ data: null, error: null }), storage: { from: () => ({ createSignedUrl }) } };
    try {
      render(<HumanResourcesPage client={client as never} currentPersonId={1} roles={['marin']} />);
      const profile = await screen.findByRole('complementary', { name: 'Fiche RH de Jean MARTIN' });
      await user.click(within(profile).getByRole('button', { name: 'Documents' }));
      const documentButton = await within(profile).findByRole('button', { name: /^Capitaine 200/ });
      fireEvent.click(documentButton);
      expect(open).toHaveBeenCalledWith('', '_blank');
      expect(popup.opener).toBeNull();
      await waitFor(() => expect(navigate).toHaveBeenLastCalledWith('https://example/fresh-1'));
      fireEvent.click(documentButton);
      await waitFor(() => expect(navigate).toHaveBeenLastCalledWith('https://example/fresh-2'));
      expect(createSignedUrl).toHaveBeenCalledTimes(2);
    } finally { open.mockRestore(); }
  });
  it('closes the document popup on an access refusal and never uses a cached URL', async () => {
    const user = userEvent.setup();
    const popup = { opener: {}, location: { replace: vi.fn() }, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
    const createSignedUrl = vi.fn().mockResolvedValue({ data: null, error: new Error('Document inaccessible') });
    const client = { ...createClient([activePerson], [{ ...documents[1], storage_bucket: 'hr-documents', storage_path: 'people/1/document.pdf' }]),
      rpc: vi.fn().mockResolvedValue({ data: null, error: null }), storage: { from: () => ({ createSignedUrl }) } };
    try {
      render(<HumanResourcesPage client={client as never} currentPersonId={1} roles={['marin']} />);
      const profile = await screen.findByRole('complementary', { name: 'Fiche RH de Jean MARTIN' });
      await user.click(within(profile).getByRole('button', { name: 'Documents' }));
      fireEvent.click(await within(profile).findByRole('button', { name: /^Capitaine 200/ }));
      await screen.findByText('Document inaccessible');
      expect(popup.close).toHaveBeenCalledOnce();
      expect(popup.location.replace).not.toHaveBeenCalled();
    } finally { open.mockRestore(); }
  });
  it('opens an accessible unassigned document chip for a manager', async () => {
    render(<MemoryRouter initialEntries={['/modules/humanResources?document=12']}><Routes><Route path="/modules/humanResources" element={<HumanResourcesRoute client={createClient([activePerson], [unassignedDocument]) as never} currentPersonId={1} roles={['admin']} />} /></Routes></MemoryRouter>);
    expect(await screen.findByRole('dialog', { name: 'Modifier Brevet pont a rattacher' }, { timeout: 5000 })).toBeInTheDocument();
  });

  it('opens the linked person and document section instead of the connected record', async () => {
    render(<MemoryRouter initialEntries={['/modules/humanResources?person=1&document=11']}><Routes><Route path="/modules/humanResources" element={<HumanResourcesRoute client={createClient([activePerson, yardManagerPerson]) as never} currentPersonId={3} roles={['admin']} />} /></Routes></MemoryRouter>);
    const profile = await screen.findByRole('complementary', { name: 'Fiche RH de Jean MARTIN' });
    await waitFor(() => expect(within(profile).getByRole('button', { name: 'Documents' })).toHaveAttribute('aria-current', 'page'));
    expect(within(profile).getByText('Capitaine 200')).toBeInTheDocument();
    await waitFor(() => expect(within(profile).getByRole('checkbox', { name: /Capitaine 200/ })).toBeChecked());
  });

  it('opens a contract chip on the linked person’s contract section', async () => {
    render(<MemoryRouter initialEntries={['/modules/humanResources?person=1&section=contract']}><Routes><Route path="/modules/humanResources" element={<HumanResourcesRoute client={createClient() as never} currentPersonId={3} roles={['admin']} />} /></Routes></MemoryRouter>);
    const profile = await screen.findByRole('complementary', { name: 'Fiche RH de Jean MARTIN' });
    await waitFor(() => expect(within(profile).getByRole('button', { name: 'Données contractuelles' })).toHaveAttribute('aria-current', 'page'));
  });

  it('opens the personal signature section from the medical register link', async () => {
    render(<MemoryRouter initialEntries={['/modules/humanResources?person=1&section=signature']}><Routes><Route path="/modules/humanResources" element={<HumanResourcesRoute client={createClient() as never} currentPersonId={1} roles={['admin']} />} /></Routes></MemoryRouter>);
    const profile = await screen.findByRole('complementary', { name: 'Fiche RH de Jean MARTIN' });
    await waitFor(() => expect(within(profile).getByRole('button', { name: 'Signature' })).toHaveAttribute('aria-current', 'page'));
    expect(within(profile).getByRole('button', { name: 'Importer un PNG' })).toBeInTheDocument();
  });

  it.each(['capitaine', 'marin'] as const)('keeps an inaccessible linked RH person hidden for a real %s fixture', async (role) => {
    render(<MemoryRouter initialEntries={['/modules/humanResources?person=999&document=11']}><Routes><Route path="/modules/humanResources" element={<HumanResourcesRoute client={createClient([activePerson], []) as never} currentPersonId={1} roles={[role]} />} /></Routes></MemoryRouter>);
    await waitFor(() => expect(screen.queryByText('Chargement du personnel RH…')).not.toBeInTheDocument());
    expect(screen.queryByRole('complementary', { name: 'Fiche RH de Jean MARTIN' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ajouter un document' })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: /^Ajouter un document pour/ })).not.toBeInTheDocument();
  });

  it('finds an incomplete record from the default search without counting it as employed', async () => {
    const incomplete = { id: 8, first_name: 'Marie', last_name: 'LEGRAND', active: true, function_label: null, hired_on: null };
    const client = createClient([activePerson, incomplete], []);
    render(<HumanResourcesPage client={client as never} roles={['admin']} />);
    await screen.findByRole('button', { name: 'Afficher la fiche de Jean MARTIN' });
    expect(screen.queryByRole('button', { name: 'Afficher la fiche de Marie LEGRAND' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Recherche RH'), { target: { value: 'Legrand' } });
    fireEvent.click(screen.getByRole('button', { name: 'Rechercher dans tous les collaborateurs' }));
    fireEvent.click(screen.getByRole('button', { name: 'Afficher la fiche de Marie LEGRAND' }));
    const profile = screen.getByRole('complementary', { name: 'Fiche RH de Marie LEGRAND' });
    expect(within(profile).getByText('Fonction non renseignée')).toBeVisible();
    expect(within(profile).getByRole('button', { name: 'Modifier la fiche RH' })).toBeEnabled();
  });

  it('only hides verified aliases without separate HR documents or credentials', async () => {
    const legacy = { ...activePerson, user_id: null, deck_certificate_label: null, engine_certificate_label: null };
    const client = createClient([activePerson, { ...legacy, id: 2, last_name: 'ARCHIVE' },
      { ...legacy, id: 3, last_name: 'DOCUMENT' }, { ...legacy, id: 4, last_name: 'BREVET', deck_certificate_label: 'Pont' },
      { ...legacy, id: 5 }], [{ ...documents[0], person_id: 3 }], [], undefined,
      [2, 3, 4].map(id => ({ alias_person_id: id, canonical_person_id: 1 })));
    render(<HumanResourcesPage client={client as never} roles={['armement']} />);
    expect(await screen.findAllByRole('button', { name: 'Afficher la fiche de Jean MARTIN' })).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Afficher la fiche de Jean ARCHIVE' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Afficher la fiche de Jean DOCUMENT' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Afficher la fiche de Jean BREVET' })).toBeVisible();
  });

  it.each(['admin', 'direction', 'armement', 'capitaine', 'marin'] as const)('opens the connected person’s record by default for the %s profile', async (role) => {
    const ownPerson = { ...activePerson, id: 3, user_id: 'own-user', first_name: 'Lea', last_name: 'ZULU' };
    // The Marin fixture contains only the person allowed by the real read scope.
    const people = role === 'marin' ? [ownPerson] : [activePerson, ownPerson];
    const client = createClient(people, []);
    render(<HumanResourcesPage client={client as never} currentPersonId={3} roles={[role]} />);
    expect(await screen.findByRole('complementary', { name: 'Fiche RH de Lea ZULU' })).toBeInTheDocument();
    if (role === 'capitaine' || role === 'marin') {
      expect(client.from).not.toHaveBeenCalledWith('planning_boarding_certificate_aliases');
    }
    expect(screen.queryByRole('complementary', { name: 'Fiche RH de Jean MARTIN' })).not.toBeInTheDocument();
    if (role !== 'marin') expect(screen.getByRole('button', { name: 'Afficher la fiche de Jean MARTIN' })).toBeInTheDocument();
  });

  it('switches the automatic default when the connected identity arrives after the roster', async () => {
    const client = createClient([activePerson, yardManagerPerson]);
    const view = render(<HumanResourcesPage client={client as never} roles={['admin']} />);
    await screen.findByRole('complementary', { name: 'Fiche RH de Jean MARTIN' });
    view.rerender(<HumanResourcesPage client={client as never} currentPersonId={3} roles={['admin']} />);
    expect(await screen.findByRole('complementary', { name: 'Fiche RH de Lea BUREAU' })).toBeInTheDocument();
  });

  it.each(['select', 'close'] as const)('preserves an explicit %s when the connected identity loads late', async (action) => {
    const client = createClient([activePerson, yardManagerPerson]);
    const view = render(<HumanResourcesPage client={client as never} roles={['admin']} />);
    await screen.findByRole('complementary', { name: 'Fiche RH de Jean MARTIN' });
    fireEvent.click(screen.getByRole('button', { name: action === 'select' ? 'Afficher la fiche de Jean MARTIN' : 'Fermer la fiche RH' }));
    view.rerender(<HumanResourcesPage client={client as never} currentPersonId={3} roles={['admin']} />);
    expect(await screen.findByRole('complementary', { name: action === 'select' ? 'Fiche RH de Jean MARTIN' : 'Fiche RH' })).toBeInTheDocument();
    expect(screen.queryByRole('complementary', { name: 'Fiche RH de Lea BUREAU' })).not.toBeInTheDocument();
  });

  it.each([null, 999, 2])('keeps the visible roster fallback when the connected record is unavailable (%s)', async (currentPersonId) => {
    render(<HumanResourcesPage client={createClient() as never} currentPersonId={currentPersonId} roles={['admin']} />);
    expect(await screen.findByRole('complementary', { name: 'Fiche RH de Jean MARTIN' })).toBeInTheDocument();
    expect(screen.queryByRole('complementary', { name: 'Fiche RH de Paul DURAND' })).not.toBeInTheDocument();
  });

  it('returns to the connected record on each RH navigation and still allows other records afterwards', async () => {
    const client = createClient([activePerson, yardManagerPerson]);
    render(<MemoryRouter initialEntries={['/modules/humanResources']}><Link to="/modules/humanResources">RH / Brevets</Link><Routes><Route path="/modules/humanResources" element={<HumanResourcesRoute client={client as never} currentPersonId={3} roles={['admin']} />} /></Routes></MemoryRouter>);
    await screen.findByRole('complementary', { name: 'Fiche RH de Lea BUREAU' });
    fireEvent.click(screen.getByRole('button', { name: 'Afficher la fiche de Jean MARTIN' }));
    expect(screen.getByRole('complementary', { name: 'Fiche RH de Jean MARTIN' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'RH / Brevets' }));
    await screen.findByRole('complementary', { name: 'Fiche RH de Lea BUREAU' });
    fireEvent.click(screen.getByRole('button', { name: 'Fermer la fiche RH' }));
    expect(screen.getByRole('complementary', { name: 'Fiche RH' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'RH / Brevets' }));
    await screen.findByRole('complementary', { name: 'Fiche RH de Lea BUREAU' });
    fireEvent.click(screen.getByRole('button', { name: 'Afficher la fiche de Jean MARTIN' }));
    expect(screen.getByRole('complementary', { name: 'Fiche RH de Jean MARTIN' })).toBeInTheDocument();
  });

  it('shows the person deletion action only to Administrators', async () => {
    const user = userEvent.setup();
    const adminView = render(<HumanResourcesPage client={createClient() as never} roles={['admin']} />);
    await user.click(await screen.findByRole('button', { name: 'Autres actions' }));
    expect(screen.getByRole('menuitem', { name: 'Supprimer la personne' })).toBeInTheDocument();
    adminView.unmount();

    render(<HumanResourcesPage client={createClient() as never} roles={['armement']} />);
    await user.click(await screen.findByRole('button', { name: 'Autres actions' }));
    expect(screen.queryByRole('menuitem', { name: 'Supprimer la personne' })).not.toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Fiche Collaborateur' })).toBeInTheDocument();
  });

  it.each(['admin', 'armement', 'direction', 'marin', 'capitaine'] as const)('opens the collaborator PDF choices from the real %s fixture', async (role) => {
    const user = userEvent.setup();
    render(<HumanResourcesPage client={createClient([activePerson], documents) as never} currentPersonId={1} roles={[role]} />);
    await user.click(await screen.findByRole('button', { name: 'Autres actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Fiche Collaborateur' }));
    const dialog = screen.getByRole('dialog', { name: 'Fiche Collaborateur' });
    expect(within(dialog).getByRole('checkbox', { name: 'Identité et poste : Matricule' })).toBeChecked();
    expect(within(dialog).queryByRole('checkbox', { name: /signature/i })).not.toBeInTheDocument();
    expect(within(dialog).getByRole('table', { name: 'Liste des visites médicales' })).toHaveTextContent('Visite medicale');
    expect(within(dialog).getByRole('table', { name: 'Liste Brevets et visites médicales' })).toHaveTextContent('Capitaine 200');
    expect(dialog.closest('form')?.parentElement?.closest('form')).toBeNull();
    await user.click(within(dialog).getByText('Fermer', { selector: 'button' }));
    expect(screen.queryByRole('dialog', { name: 'Fiche Collaborateur' })).not.toBeInTheDocument();
  });

  it('exports the PDF without submitting the surrounding RH editor or writing person data', async () => {
    const client = createClient([activePerson], documents);
    const user = userEvent.setup();
    const originalCreateObjectURL = URL.createObjectURL;
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const originalSetTimeout = window.setTimeout.bind(window) as typeof window.setTimeout;
    const revokeTimers: ReturnType<typeof window.setTimeout>[] = [];
    const timer = vi.spyOn(window, 'setTimeout').mockImplementation((handler, timeout, ...args) => {
      // Vitest resolves the Node timer overload while this browser timer returns a number.
      const handle = originalSetTimeout(handler, timeout, ...args) as unknown as ReturnType<typeof window.setTimeout>;
      if (timeout === 30_000) revokeTimers.push(handle);
      return handle;
    });
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: () => 'blob:collaborator-pdf' });
    vi.mocked(buildCollaboratorSheetPdf).mockClear();
    try {
      render(<HumanResourcesPage client={client as never} roles={['admin']} />);
      await user.click(await screen.findByRole('button', { name: 'Autres actions' }));
      await user.click(screen.getByRole('menuitem', { name: 'Fiche Collaborateur' }));
      const queryCount = client.from.mock.calls.length;
      fireEvent.submit(screen.getByRole('dialog', { name: 'Fiche Collaborateur' }));
      expect(await screen.findByText('La fiche collaborateur PDF a été générée.')).toBeInTheDocument();
      expect(buildCollaboratorSheetPdf).toHaveBeenCalledOnce();
      expect(client.from).toHaveBeenCalledTimes(queryCount);
      expect(screen.queryByText('Impossible de modifier cette fiche RH.')).not.toBeInTheDocument();
    } finally {
      click.mockRestore();
      revokeTimers.forEach((handle) => window.clearTimeout(handle));
      timer.mockRestore();
      Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: originalCreateObjectURL });
    }
  });

  it('opens the appointments section inside the profile from the radar, keeping its form independent', async () => {
    const client = createClient([activePerson], documents);
    const user = userEvent.setup();
    render(<MemoryRouter initialEntries={['/modules/humanResources?person=1&document=1&actions=1']}>
      <HumanResourcesRoute client={client as never} roles={['admin']} />
    </MemoryRouter>);
    const profile = within(await screen.findByRole('complementary', { name: 'Fiche RH de Jean MARTIN' }));
    const actionTab = profile.getByRole('button', { name: 'Actions et rendez-vous' });
    expect(actionTab).toHaveAttribute('aria-current', 'page');
    await user.click(profile.getByRole('button', { name: 'Planifier une action' }));
    expect(profile.getByDisplayValue('Sophie HAMEL')).toBeVisible();
    expect(document.querySelector('form form')).toBeNull();
    await user.click(profile.getByRole('button', { name: 'Documents' }));
    expect(profile.queryByRole('button', { name: 'Planifier une action' })).toBeNull();
    await user.click(actionTab);
    expect(profile.getByDisplayValue('Sophie HAMEL')).toBeVisible();
  });

  it('keeps appointments hidden when the user has no access to the documents section', async () => {
    const client = createClient([activePerson], documents, [
      { scope: 'section', item_key: 'documents', item_label: 'Documents', visible_to_roles: ['admin'] },
    ]);
    render(<HumanResourcesPage client={client as never} currentPersonId={1} roles={['marin']} initialActions initialPersonId={1} />);
    const nav = await screen.findByRole('navigation', { name: 'Sections Fiche RH' });
    expect(within(nav).queryByRole('button', { name: 'Actions et rendez-vous' })).toBeNull();
    expect(client.from).not.toHaveBeenCalledWith('hr_action_plans');
  });

  it.each(['individual', 'bulk'] as const)('reuses the loaded catalog for full names in the %s PDF export without another query', async (mode) => {
    await withoutBrowserDownload(async () => {
      const user = userEvent.setup();
      const loadedDocuments = [{ ...documents[1], category_key: 'safety_training', title: 'Jean MARTIN - CFBS - 2026.pdf' }];
      const fullName = 'CFBS - Certificat de formation de base à la sécurité';
      const catalogRows = [{ id: 501, source_item_id: 501, name: fullName, category: 'Formation de Sécurité', file_name: 'CFBS' }];
      const client = createClient([activePerson], loadedDocuments, [], catalogRows);
      vi.mocked(buildCollaboratorSheetPdf).mockClear();
      vi.mocked(buildCollaboratorSheetsExport).mockClear();
      render(<HumanResourcesPage client={client as never} roles={['admin']} />);
      await screen.findByRole('button', { name: 'Afficher la fiche de Jean MARTIN' });
      await waitFor(() => {
        expect(client.from).toHaveBeenCalledWith('hr_action_plans');
        expect(client.from).toHaveBeenCalledWith('annual_reviews');
      });
      const queryCount = client.from.mock.calls.length;
      expect(client.from.mock.calls.filter(([table]) => table === 'stcw_certificates')).toHaveLength(1);
      if (mode === 'individual') {
        await user.click(screen.getByRole('button', { name: 'Autres actions' }));
        await user.click(screen.getByRole('menuitem', { name: 'Fiche Collaborateur' }));
      } else {
        await user.click(screen.getByRole('button', { name: 'Exporter les fiches' }));
      }
      const dialog = screen.getByRole('dialog', { name: mode === 'individual' ? 'Fiche Collaborateur' : 'Fiches collaborateurs' });
      if (mode === 'bulk') await user.click(within(dialog).getByRole('button', { name: 'Sélectionner tous les collaborateurs' }));
      const table = within(dialog).getByRole('table', { name: 'Liste Brevets et visites médicales' });
      expect(table).toHaveTextContent(fullName);
      expect(table).not.toHaveTextContent('Jean MARTIN - CFBS - 2026.pdf');
      expect(within(table).getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Document', 'Échéance', 'Statut']);
      await user.click(within(dialog).getByRole('checkbox', { name: 'Brevets et visites médicales : Échéance' }));
      fireEvent.submit(dialog);
      await within(dialog).findByText(mode === 'individual' ? 'La fiche collaborateur PDF a été générée.' : 'Les fiches collaborateurs ont été exportées.');
      if (mode === 'individual') {
        const [, sections, selection] = vi.mocked(buildCollaboratorSheetPdf).mock.calls[0];
        expect(sections.find((section) => section.key === 'documents')?.table?.rows[0].title).toBe(fullName);
        expect(selection.documents).not.toContain('expiresOn');
      } else {
        const [, , , selection, , , , exportedCatalog] = vi.mocked(buildCollaboratorSheetsExport).mock.calls[0];
        expect(exportedCatalog).toEqual([expect.objectContaining({ name: fullName, fileName: 'CFBS', categoryKey: 'safety_training' })]);
        expect(selection.documents).not.toContain('expiresOn');
      }
      expect(client.from).toHaveBeenCalledTimes(queryCount);
    });
  });

  it.each(['admin', 'direction', 'armement'] as const)('offers batch sheets for the real %s roster without including former collaborators by default', async (role) => {
    const user = userEvent.setup();
    render(<HumanResourcesPage client={createClient([activePerson, yardManagerPerson, formerPerson], documents) as never} roles={[role]} />);
    await screen.findByRole('button', { name: 'Afficher la fiche de Jean MARTIN' });
    await user.click(screen.getByRole('button', { name: 'Exporter les fiches' }));
    const dialog = screen.getByRole('dialog', { name: 'Fiches collaborateurs' });
    expect(within(dialog).getByRole('checkbox', { name: 'Sélectionner Jean MARTIN (n° 1)' })).not.toBeChecked();
    expect(within(dialog).getByRole('checkbox', { name: 'Sélectionner Lea BUREAU (n° 3)' })).not.toBeChecked();
    expect(within(dialog).queryByRole('checkbox', { name: /Sélectionner Paul DURAND/ })).not.toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: /^Fiches séparées \(ZIP\)/ })).toBeChecked();
    expect(within(dialog).getByRole('button', { name: 'Exporter les fiches' })).toBeDisabled();
  });

  it.each(['search', 'former', 'function'] as const)('limits batch sheet choices to the %s-filtered roster', async (filter) => {
    const user = userEvent.setup();
    render(<HumanResourcesPage client={createClient([activePerson, yardManagerPerson, formerPerson], documents) as never} roles={['admin']} />);
    await screen.findByRole('button', { name: 'Afficher la fiche de Jean MARTIN' });
    if (filter === 'search') {
      await user.type(screen.getByRole('textbox', { name: 'Recherche RH' }), 'BUREAU');
    } else {
      await user.click(screen.getByRole('button', { name: 'Afficher les filtres' }));
      if (filter === 'former') await user.selectOptions(screen.getByRole('combobox', { name: 'Population' }), 'former');
      else await user.selectOptions(screen.getByRole('combobox', { name: 'Fonction' }), 'yard-manager-le-havre');
    }
    await user.click(screen.getByRole('button', { name: 'Exporter les fiches' }));
    const dialog = screen.getByRole('dialog', { name: 'Fiches collaborateurs' });
    const personChoices = within(dialog).getAllByRole('checkbox', { name: /^Sélectionner .+ \(n° / });
    expect(personChoices).toHaveLength(1);
    expect(personChoices[0]).toHaveAccessibleName(filter === 'former' ? 'Sélectionner Paul DURAND (n° 2)' : 'Sélectionner Lea BUREAU (n° 3)');
    expect(within(dialog).queryByRole('checkbox', { name: /Sélectionner Jean MARTIN/ })).not.toBeInTheDocument();
  });

  it('disables the batch action when no collaborator matches the roster search', async () => {
    const user = userEvent.setup();
    render(<HumanResourcesPage client={createClient([activePerson], []) as never} roles={['admin']} />);
    await screen.findByRole('button', { name: 'Afficher la fiche de Jean MARTIN' });
    await user.type(screen.getByRole('textbox', { name: 'Recherche RH' }), 'NobodyMatches');
    expect(screen.getByRole('button', { name: 'Exporter les fiches' })).toBeDisabled();
    expect(screen.queryByRole('dialog', { name: 'Fiches collaborateurs' })).not.toBeInTheDocument();
  });

  it('exports only selected sheets in the chosen combined mode without new RH queries or writes', async () => {
    await withoutBrowserDownload(async () => {
      const user = userEvent.setup();
      const rpc = vi.fn();
      const client = { ...createClient([activePerson, yardManagerPerson, formerPerson], documents), rpc };
      vi.mocked(buildCollaboratorSheetsExport).mockClear();
      vi.mocked(buildCollaboratorSheetPdf).mockClear();
      render(<HumanResourcesPage client={client as never} roles={['admin']} />);
      await screen.findByRole('button', { name: 'Afficher la fiche de Jean MARTIN' });
      await waitFor(() => {
        expect(client.from).toHaveBeenCalledWith('hr_action_plans');
        expect(client.from).toHaveBeenCalledWith('annual_reviews');
      });
      const queryCount = client.from.mock.calls.length;
      await user.click(screen.getByRole('button', { name: 'Exporter les fiches' }));
      const dialog = screen.getByRole('dialog', { name: 'Fiches collaborateurs' });
      await user.click(within(dialog).getByRole('button', { name: 'Sélectionner tous les collaborateurs' }));
      await user.click(within(dialog).getByRole('checkbox', { name: 'Sélectionner Jean MARTIN (n° 1)' }));
      await user.click(within(dialog).getByRole('radio', { name: /^Fiches regroupées \(PDF\)/ }));
      await user.click(within(dialog).getByRole('button', { name: 'Exporter les fiches' }));
      expect(await within(dialog).findByText('Les fiches collaborateurs ont été exportées.')).toBeInTheDocument();
      expect(buildCollaboratorSheetsExport).toHaveBeenCalledOnce();
      const [exportPeople, exportDocuments, visibleSectionKeys, selection, mode] = vi.mocked(buildCollaboratorSheetsExport).mock.calls[0];
      expect(exportPeople.map((person) => person.id)).toEqual([3]);
      expect(exportDocuments.map((document) => document.id)).toEqual([10, 11]);
      expect(visibleSectionKeys.has('identity')).toBe(true);
      expect(selection.identity).toContain('employeeNumber');
      expect(mode).toBe('combined');
      expect(buildCollaboratorSheetPdf).not.toHaveBeenCalled();
      expect(client.from).toHaveBeenCalledTimes(queryCount);
      expect(rpc).not.toHaveBeenCalled();
    });
  });

  it('keeps the real Captain batch within its loaded watch and configured function, document and section visibility', async () => {
    await withoutBrowserDownload(async () => {
      const user = userEvent.setup();
      const watchMate = { ...activePerson, id: 7, user_id: 'watch-mate', first_name: 'Paul', last_name: 'DURAND', function_label: 'Matelot Qualifié' };
      const hiddenFunctionMate = { ...activePerson, id: 8, user_id: 'other-watch-mate', first_name: 'Luc', last_name: 'LEGRAND', function_label: 'Matelot Polyvalent' };
      // A real Capitaine receives only its own/watch records from RLS, never office-wide personnel.
      const watchDocuments = [...documents, { ...documents[0], id: 20, person_id: 7, person_name: 'Paul DURAND', title: 'Visite Paul' }];
      const visibilityRules: HrVisibilityRuleFixture[] = [
        { scope: 'function', item_key: 'matelot-polyvalent', item_label: 'Matelot polyvalent', visible_to_roles: ['admin', 'direction', 'armement'] },
        { scope: 'document_type', item_key: 'deck', item_label: 'Pont', visible_to_roles: ['admin', 'direction', 'armement'] },
        { scope: 'section', item_key: 'contact', item_label: 'Coordonnées', visible_to_roles: ['admin', 'direction', 'armement'] },
      ];
      const rpc = vi.fn();
      const client = { ...createClient([activePerson, watchMate, hiddenFunctionMate], watchDocuments, visibilityRules), rpc };
      vi.mocked(buildCollaboratorSheetsExport).mockClear();
      render(<HumanResourcesPage client={client as never} currentPersonId={1} roles={['capitaine']} />);
      await screen.findByText(/Ma bordée/);
      expect(screen.queryByRole('region', { name: /Pyramide des âges/ })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Exporter .+ en PNG$/ })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Rapport KPI' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Afficher la fiche de Luc LEGRAND' })).not.toBeInTheDocument();
      await waitFor(() => {
        expect(client.from).toHaveBeenCalledWith('hr_action_plans');
        expect(client.from).toHaveBeenCalledWith('annual_reviews');
      });
      const queryCount = client.from.mock.calls.length;
      await user.click(screen.getByRole('button', { name: 'Exporter les fiches' }));
      const dialog = screen.getByRole('dialog', { name: 'Fiches collaborateurs' });
      expect(within(dialog).getAllByRole('checkbox', { name: /^Sélectionner .+ \(n° / })).toHaveLength(2);
      expect(within(dialog).queryByRole('checkbox', { name: /Luc LEGRAND/ })).not.toBeInTheDocument();
      expect(within(dialog).queryByText('Coordonnées')).not.toBeInTheDocument();
      expect(within(dialog).queryByRole('checkbox', { name: /Coordonnées :/ })).not.toBeInTheDocument();
      expect(within(dialog).queryByText('Capitaine 200', { selector: 'td' })).not.toBeInTheDocument();
      await user.click(within(dialog).getByRole('button', { name: 'Sélectionner tous les collaborateurs' }));
      await user.click(within(dialog).getByRole('button', { name: 'Exporter les fiches' }));
      expect(await within(dialog).findByText('Les fiches collaborateurs ont été exportées.')).toBeInTheDocument();
      const [exportPeople, exportDocuments, visibleSectionKeys, selection, mode] = vi.mocked(buildCollaboratorSheetsExport).mock.calls[0];
      expect(exportPeople.map((person) => person.id).sort()).toEqual([1, 7]);
      expect(exportDocuments.map((document) => document.id)).toEqual([10, 20]);
      expect(visibleSectionKeys.has('contact')).toBe(false);
      expect(selection.contact).toBeUndefined();
      expect(mode).toBe('separate');
      expect(client.from).toHaveBeenCalledTimes(queryCount);
      expect(rpc).not.toHaveBeenCalled();
    });
  });

  it('keeps a real Marin on its individual sheet without exposing the batch roster', async () => {
    const user = userEvent.setup();
    // The self-service queries and RLS return only this real Marin's own record/documents.
    render(<HumanResourcesPage client={createClient([activePerson], documents) as never} currentPersonId={1} roles={['marin']} />);
    await screen.findByRole('complementary', { name: 'Fiche RH de Jean MARTIN' });
    expect(screen.queryByRole('button', { name: 'Exporter les fiches' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Pyramide des âges/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Exporter .+ en PNG$/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Rapport KPI' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Afficher la fiche de Jean MARTIN' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Autres actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Fiche Collaborateur' }));
    const dialog = screen.getByRole('dialog', { name: 'Fiche Collaborateur' });
    expect(within(dialog).getByRole('button', { name: 'Générer le PDF' })).toBeEnabled();
    expect(within(dialog).queryByRole('checkbox', { name: /^Sélectionner .+ \(n° / })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Fiches collaborateurs' })).not.toBeInTheDocument();
  });

  it('renders the RH dashboard with active collaborators, document metrics and category summaries', async () => {
    render(<HumanResourcesPage client={createClient() as never} roles={['admin']} />);

    expect(await screen.findByRole('heading', { name: 'Ressources humaines' })).toBeInTheDocument();
    expect(screen.getByText('Évolution des effectifs')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Exporter .+ en PNG$/ })).toHaveLength(7);
    expect(screen.getByLabelText('Effectif RH')).toHaveTextContent('1');
    expect(screen.getByLabelText('À revalider')).toHaveTextContent('2');
    expect(screen.getByLabelText('Certificats a revalider')).toHaveTextContent('1');
    expect(screen.getByLabelText('Visites medicales a revalider')).toHaveTextContent('1');
    expect(screen.getByLabelText('Urgent')).toHaveTextContent('1');
    expect(screen.getByLabelText('Documents echus')).toHaveTextContent('1');
    expect(screen.getByLabelText('Documents manquants')).toHaveTextContent('0');
    expect(screen.getByRole('button', { name: 'Plan de formation' })).toBeInTheDocument();
    expect(screen.getAllByText('Capitaine').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Afficher la fiche de Jean MARTIN' })).toBeInTheDocument();
    expect(screen.queryByText('Paul DURAND')).not.toBeInTheDocument();
    expect(screen.queryByText('N° marin 2009574')).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Actif' })).not.toBeInTheDocument();

    const profile = screen.getByRole('complementary', { name: 'Fiche RH de Jean MARTIN' });
    expect(within(profile).getByRole('button', { name: 'Identité et poste' })).toHaveAttribute('aria-current', 'page');
    expect(within(profile).getByRole('button', { name: 'Documents' })).toBeInTheDocument();
    expect(within(profile).getByText('Numéro de marin')).toBeInTheDocument();
    expect(within(profile).getAllByText('2009574').length).toBeGreaterThan(0);
  });

  it('updates the age pyramid with the roster search and omits former collaborators', async () => {
    const user = userEvent.setup();
    const woman = { ...yardManagerPerson, birth_date: '1990-11-22', sex: 'Femme' };
    render(<HumanResourcesPage client={createClient([activePerson, woman, formerPerson], documents) as never} roles={['admin']} />);

    const pyramid = await screen.findByRole('region', { name: /Pyramide des âges/ });
    expect(within(pyramid).getByText('Sur 2 personnes')).toBeInTheDocument();
    expect(within(pyramid).getAllByText(/50\s*%/)).toHaveLength(2);
    await user.type(screen.getByRole('textbox', { name: 'Recherche RH' }), 'Jean MARTIN');
    expect(within(pyramid).getByText('Sur 1 personne')).toBeInTheDocument();
    expect(within(pyramid).getByText(/100\s*%/)).toBeInTheDocument();
  });

  it('downloads the KPI report with only the requested indicators, active filters and chart period', async () => {
    await withoutBrowserDownload(async () => {
      const user = userEvent.setup();
      const buildReport = vi.mocked(buildHrKpiReportPdf);
      buildReport.mockResolvedValueOnce(new Blob(['%PDF'], { type: 'application/pdf' }));
      render(<HumanResourcesPage client={createClient() as never} roles={['admin']} />);

      const reportButton = await screen.findByRole('button', { name: 'Rapport KPI' });
      await user.selectOptions(screen.getByLabelText('Période du graphe des effectifs'), '2024');
      await user.type(screen.getByRole('textbox', { name: 'Recherche RH' }), 'Jean MARTIN');
      await user.click(reportButton);

      const dialog = screen.getByRole('dialog', { name: 'Rapport KPI RH' });
      expect(within(dialog).getAllByRole('checkbox')).toHaveLength(9);
      expect(within(dialog).queryByRole('checkbox', { name: 'Sorties tous contrats' })).not.toBeInTheDocument();
      await user.click(within(dialog).getByRole('button', { name: 'Tout désélectionner' }));
      const generate = within(dialog).getByRole('button', { name: 'Générer le PDF' });
      expect(generate).toBeDisabled();
      await user.click(within(dialog).getByRole('checkbox', { name: 'Conformité médicale' }));
      await user.click(within(dialog).getByRole('checkbox', { name: 'Turnover CDI' }));
      await user.click(within(dialog).getByRole('checkbox', { name: 'Évolution des effectifs' }));
      await user.click(generate);

      expect(await screen.findByText('Rapport KPI téléchargé au format PDF.')).toBeInTheDocument();
      expect(screen.queryByRole('dialog', { name: 'Rapport KPI RH' })).not.toBeInTheDocument();
      expect(buildReport).toHaveBeenCalledOnce();
      const [report] = buildReport.mock.calls[0];
      expect(report.scope).toEqual(['Collaborateurs en poste', 'Recherche RH active']);
      expect(report.sections).toEqual([
        expect.objectContaining({ title: 'Conformité médicale', kind: 'metrics' }),
        expect.objectContaining({ title: 'Turnover CDI', kind: 'metrics', items: [
          expect.objectContaining({ label: '12 derniers mois', detail: expect.stringMatching(/^\d+ départs? CDI · Effectif moyen [\d,]+$/) }),
          expect.objectContaining({ label: '2024', detail: expect.stringMatching(/^\d+ départs? CDI · Effectif moyen [\d,]+$/) }),
        ] }),
        expect.objectContaining({ title: 'Évolution des effectifs', kind: 'trend', periodLabel: expect.stringContaining('2024'), points: expect.any(Array) }),
      ]);
    });
  });

  it('exports only current non-trainee seafarers regardless of list filters', async () => {
    const user = userEvent.setup();
    const open = vi.mocked(openQualificationsMatrix).mockClear().mockResolvedValue(true);
    const formerCertificate = { ...documents[1], id: 20, person_id: formerPerson.id, person_name: 'Paul DURAND',
      category_key: 'safety_training', title: 'FORMER_CERTIFICATE_MUST_NOT_BE_EXPORTED' };
    const currentMate = { ...formerPerson, id: 5, departed_on: null };
    const trainee = { ...activePerson, id: 6, first_name: 'Camille', last_name: 'STAGE', function_label: 'Stagiaire' };
    const futureHire = { ...activePerson, id: 7, first_name: 'Marie', last_name: 'FUTURE', hired_on: '2999-01-01' };
    const currentCertificate = { ...documents[1], id: 21, person_id: currentMate.id,
      category_key: 'safety_training', title: 'CFBS', notes: 'PRIVATE_NOTE_MUST_NOT_BE_EXPORTED' };
    render(<HumanResourcesPage client={createClient([activePerson, formerPerson, yardManagerPerson, currentMate, trainee, futureHire, futureDeparturePerson], [...documents, formerCertificate, currentCertificate]) as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Ressources humaines' });
    await user.type(screen.getByRole('textbox', { name: 'Recherche RH' }), 'Aucun résultat');
    const ribbon = screen.getByRole('navigation', { name: 'Commandes du module Ressources humaines' });
    await user.click(within(ribbon).getByRole('button', { name: 'Matrice des Qualifications' }));
    await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    const matrix = open.mock.calls[0][0];
    expect(matrix.peopleCount).toBe(2);
    expect(matrix.groups.map(group => group.functionLabel)).toEqual(['Capitaine', 'Matelot polyvalent']);
    expect(matrix.categories.map(category => category.key)).toEqual(['deck', 'engine', 'safety_training', 'medical_visit', 'safety_induction', 'lifting']);
    expect(matrix.groups[1].people[0].categories.safety_training[0]).toMatchObject({ title: 'CFBS', status: 'expired' });
    expect(matrix.groups.flatMap(group => group.people.map(person => person.personId))).toEqual([1, 5]);
    expect(JSON.stringify(matrix)).not.toContain('FORMER_CERTIFICATE_MUST_NOT_BE_EXPORTED');
    expect(JSON.stringify(matrix)).not.toContain('PRIVATE_NOTE_MUST_NOT_BE_EXPORTED');
    expect(JSON.stringify(matrix)).not.toContain('Lea BUREAU');
    expect(await screen.findByText(/Matrice des Qualifications ouverte au format PDF : 2 marins en poste, hors stagiaires/)).toBeInTheDocument();
  });

  it('omits hidden qualification categories and functions from the matrix', async () => {
    const user = userEvent.setup();
    const open = vi.mocked(openQualificationsMatrix).mockClear().mockResolvedValue(true);
    const rules: HrVisibilityRuleFixture[] = [
      { scope: 'document_type', item_key: 'medical_visit', item_label: 'Visite Médicale', visible_to_roles: ['admin'] },
      { scope: 'function', item_key: 'matelot-polyvalent', item_label: 'Matelot polyvalent', visible_to_roles: ['admin'] },
    ];
    render(<HumanResourcesPage client={createClient([activePerson, { ...formerPerson, departed_on: null }], documents, rules) as never} roles={['armement']} />);
    await screen.findByRole('heading', { name: 'Ressources humaines' });
    await user.click(screen.getByRole('button', { name: 'Matrice des Qualifications' }));
    await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    const matrix = open.mock.calls[0][0];
    expect(matrix.peopleCount).toBe(1);
    expect(matrix.categories.map(category => category.key)).not.toContain('medical_visit');
    expect(matrix.groups[0].people[0].categories.medical_visit).toEqual([]);
    expect(JSON.stringify(matrix)).not.toContain('Visite medicale');
    expect(JSON.stringify(matrix)).not.toContain('Paul DURAND');
  });

  it.each(['marin', 'capitaine'] as const)('does not offer the fleet-wide qualification matrix to the restricted %s account fixture', async role => {
    render(<HumanResourcesPage client={createClient([activePerson], documents) as never} currentPersonId={1} roles={[role]} />);
    await screen.findByRole('heading', { name: 'Ressources humaines' });
    expect(screen.queryByRole('button', { name: 'Matrice des Qualifications' })).not.toBeInTheDocument();
  });

  it('keeps matrix generation locked until completion and reports a blocked PDF window', async () => {
    const user = userEvent.setup();
    let finish!: (opened: boolean) => void;
    const open = vi.mocked(openQualificationsMatrix).mockClear().mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    render(<HumanResourcesPage client={createClient([activePerson], documents) as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Ressources humaines' });
    const button = screen.getByRole('button', { name: 'Matrice des Qualifications' });
    await user.click(button);
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    await user.click(button);
    expect(open).toHaveBeenCalledTimes(1);
    finish(false);
    expect(await screen.findByText(/Le navigateur a bloqué l’ouverture du PDF/)).toBeInTheDocument();
    await waitFor(() => expect(button).toBeEnabled());
  });

  it('does not generate a misleading empty matrix when the roster contains only office personnel', async () => {
    const user = userEvent.setup();
    const open = vi.mocked(openQualificationsMatrix).mockClear();
    render(<HumanResourcesPage client={createClient([yardManagerPerson], []) as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Ressources humaines' });
    await user.click(screen.getByRole('button', { name: 'Matrice des Qualifications' }));
    expect(await screen.findByText('Aucun marin en poste, hors stagiaires, n’est accessible pour générer la matrice des qualifications.')).toBeInTheDocument();
    expect(open).not.toHaveBeenCalled();
  });

  it('uses the selected workforce year in the training plan PDF indicators', async () => {
    const user = userEvent.setup();
    const openReport = vi.mocked(openTrainingPlanReport);
    openReport.mockClear();

    const rpc = vi.fn().mockResolvedValue({ data: { costs: null, revision: 0 }, error: null });
    render(<HumanResourcesPage client={{ ...createClient(), rpc } as never} roles={['admin']} />);

    await screen.findByRole('heading', { name: 'Ressources humaines' });
    await user.selectOptions(screen.getByLabelText('Période du graphe des effectifs'), '2024');
    await user.click(screen.getByRole('button', { name: 'Plan de formation' }));

    await waitFor(() => expect(openReport).toHaveBeenCalledTimes(1));
    const report = await openReport.mock.results[0].value;
    expect(report.indicatorYear).toBe(2024);
    expect(report.annualIndicators.at(-1)?.year).toBe(2024);
  });

  it.each(['admin', 'direction', 'armement'] as const)('saves shared training prices and refreshes the PDF for %s', async role => {
    const user = userEvent.setup();
    const next = { ...DEFAULT_TRAINING_COSTS, cfbs: 155525 };
    const rpc = vi.fn(async (name: string) => {
      if (name === 'get_hr_training_costs') return { data: { costs: null, revision: 0 }, error: null };
      if (name === 'save_hr_training_costs') return { data: { costs: next, revision: 1 }, error: null };
      return { data: null, error: null };
    });
    const cfbs = { ...documents[1], title: 'CFBS', category_key: 'safety_training', expires_on: '2027-04-15', status: 'valid' };
    render(<HumanResourcesPage client={{ ...createClient([activePerson], [cfbs]), rpc } as never} roles={[role]} />);
    await user.click(await screen.findByRole('button', { name: 'Coûts des formations' }));
    const field = await screen.findByRole('textbox', { name: 'Coût unitaire CFBS en euros' });
    expect(field).toHaveValue('1400,00');
    fireEvent.change(field, { target: { value: '-1' } });
    const save = screen.getByRole('button', { name: 'Enregistrer' });
    await user.click(save);
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(rpc).not.toHaveBeenCalledWith('save_hr_training_costs', expect.anything());
    fireEvent.change(field, { target: { value: '1 555,25' } });
    await user.click(save);
    expect(rpc).toHaveBeenCalledWith('save_hr_training_costs', { p_costs: next, p_expected_revision: 0 });
    expect(await screen.findByText(/Coûts des formations enregistrés/)).toBeInTheDocument();

    // Another manager changes the price while this tab is open.
    rpc.mockResolvedValueOnce({ data: { costs: { ...next, cfbs: 155575 }, revision: 2 }, error: null });
    const open = vi.mocked(openTrainingPlanReport).mockClear();
    await user.click(screen.getByRole('button', { name: 'Plan de formation' }));
    expect(rpc).toHaveBeenLastCalledWith('get_hr_training_costs');
    expect(await open.mock.results[0].value).toMatchObject({ totalActions: 1, totalCost: 1555.75 });
  });

  it.each(['marin', 'capitaine'] as const)('does not expose plan prices to %s', async role => {
    render(<HumanResourcesPage client={createClient() as never} currentPersonId={1} roles={[role]} />);
    await screen.findByRole('heading', { name: 'Ressources humaines' });
    expect(screen.queryByRole('button', { name: 'Coûts des formations' })).not.toBeInTheDocument();
  });

  it('prevents a misleading default-priced export if the saved costs cannot be read', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { code: '42501' } });
    render(<HumanResourcesPage client={{ ...createClient(), rpc } as never} roles={['admin']} />);
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Plan de formation' }));
    expect(await screen.findByText(/Le plan n’a pas été généré/)).toBeInTheDocument();
  });

  it('filters the workforce curve by year and calculates turnover from departure dates', async () => {
    const user = userEvent.setup();
    const analyticsPeople = [
      { ...activePerson, hired_on: '2020-01-01', departed_on: null },
      {
        ...formerPerson,
        id: 20,
        hired_on: '2020-01-01',
        departed_on: '2024-06-15',
        active: false,
      },
      {
        ...activePerson,
        id: 21,
        first_name: 'Alice',
        last_name: 'NOUVELLE',
        hired_on: '2024-03-01',
        departed_on: null,
      },
    ];

    render(<HumanResourcesPage client={createClient(analyticsPeople, []) as never} roles={['admin']} />);

    const chart = await screen.findByRole('region', { name: 'Evolution des effectifs' });
    const periodFilter = within(chart).getByLabelText('Période du graphe des effectifs');
    expect(periodFilter).toHaveValue('all');
    expect(within(periodFilter).getByRole('option', { name: 'Toutes les années' })).toBeInTheDocument();

    await user.selectOptions(periodFilter, '2024');

    expect(within(chart).getByText('Janvier – Déc 2024')).toBeInTheDocument();
    const exitIndicators = within(chart).getByLabelText('Indicateurs de sorties');
    expect(exitIndicators).toHaveTextContent('Turnover CDI 2024');
    expect(exitIndicators).toHaveTextContent('43,7 %');
    expect(exitIndicators).toHaveTextContent('1 départ CDI · effectif moyen 2,29');
    expect(exitIndicators).toHaveTextContent('Sorties tous contrats 2024');
    expect(exitIndicators).toHaveTextContent('1 sortie · effectif moyen 2,29');
    await user.click(within(exitIndicators).getByText('Voir le détail'));
    expect(exitIndicators).toHaveTextContent('Par contrat');
    expect(exitIndicators).toHaveTextContent('Par cause');
    expect(within(chart).getAllByText('3').length).toBeGreaterThan(0);
  });

  it('groups sedentary functions into one distribution row', async () => {
    const sedentaryFunctions = [
      'Directeur QHSE / Chef de Projet',
      'Directrice Administrative et Financière',
      'Fleet Technical Manager',
      'Président',
      'Yard Manager - Le Havre',
    ];
    const sedentaryPeople = sedentaryFunctions.map((functionLabel, index) => ({
      ...activePerson,
      id: index + 10,
      first_name: `Sedentaire${index + 1}`,
      function_label: functionLabel,
      grade_label: functionLabel === 'Président' ? 'Capitaine' : 'Sédentaire',
      role_label: 'Navigant',
      user_id: null,
    }));

    const officeCaptain = { ...activePerson, id: 8, grade_label: 'Sédentaire', first_name: 'Marie' };
    render(<HumanResourcesPage client={createClient([activePerson, officeCaptain, ...sedentaryPeople], []) as never} roles={['admin']} />);

    const distribution = await screen.findByRole('region', { name: 'Effectifs par fonction' });
    expect(within(distribution).getByText('Sédentaires')).toBeInTheDocument();
    expect(within(distribution).getByText('6')).toBeInTheDocument();
    expect(within(screen.getByLabelText('Effectif RH')).getByText('6')).toBeInTheDocument();
    sedentaryFunctions.forEach((functionLabel) => {
      expect(within(distribution).queryByText(functionLabel)).not.toBeInTheDocument();
    });
  });

  it('shows the selected collaborator in the profile card and collapses document categories', async () => {
    const user = userEvent.setup();

    render(<HumanResourcesPage client={createClient() as never} roles={['admin']} />);

    await user.click(await screen.findByRole('button', { name: 'Afficher la fiche de Jean MARTIN' }));
    const profile = screen.getByRole('complementary', { name: 'Fiche RH de Jean MARTIN' });
    await user.click(within(profile).getByRole('button', { name: 'Documents' }));
    const categoryToggle = within(profile).getByRole('button', { name: 'Pont 1' });

    expect(categoryToggle).toHaveAttribute('aria-expanded', 'true');
    expect(within(profile).getByText('Capitaine 200')).toBeInTheDocument();

    await user.click(categoryToggle);

    expect(categoryToggle).toHaveAttribute('aria-expanded', 'false');
    expect(within(profile).queryByText('Capitaine 200')).not.toBeInTheDocument();
  });

  it('does not render the role visibility access controls', async () => {
    render(<HumanResourcesPage client={createClient() as never} roles={['admin']} />);

    await screen.findByRole('heading', { name: 'Ressources humaines' });
    expect(screen.queryByRole('button', { name: 'Paramétrer les accès' })).not.toBeInTheDocument();
    expect(screen.queryByText('Visibilité par rôle')).not.toBeInTheDocument();
    expect(screen.queryByText('Fonctions, documents et sections')).not.toBeInTheDocument();
  });

  it('filters the RH dashboard by collaborator, category, status and due state', async () => {
    const user = userEvent.setup();
    const leaDocument = {
      ...documents[0],
      id: 13,
      person_id: 3,
      person_name: 'Lea BUREAU',
      category_key: 'safety_training',
      title: 'CFBS',
      status: 'valid',
      expires_on: '2028-01-17',
    };

    render(
      <HumanResourcesPage client={createClient([activePerson, yardManagerPerson], [...documents, leaDocument]) as never} roles={['admin']} />,
    );

    expect(await screen.findByRole('button', { name: 'Afficher la fiche de Jean MARTIN' })).toBeInTheDocument();
    expect(screen.getByText('Lea BUREAU')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'S\u00e9dentaire, 1 collaborateur(s)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Yard Manager - Le Havre, niveau 2, 1 collaborateur(s)' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Afficher la fiche de Lea BUREAU' }));
    expect(screen.getByRole('complementary', { name: 'Fiche RH de Lea BUREAU' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Afficher les filtres' }));
    await user.selectOptions(screen.getByLabelText('Collaborateur'), '1');
    await user.selectOptions(screen.getByLabelText('Catégories'), 'medical_visit');
    await user.selectOptions(screen.getByLabelText('Statut'), 'renew_due');
    await user.selectOptions(screen.getByLabelText('Échéances'), 'renewal_due');

    expect(screen.getByRole('button', { name: 'Afficher la fiche de Jean MARTIN' })).toBeInTheDocument();
    expect(screen.queryByText('Lea BUREAU')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Effectif RH')).toHaveTextContent('1');
    await user.click(screen.getByRole('button', { name: 'Afficher la fiche de Jean MARTIN' }));
    const profile = screen.getByRole('complementary', { name: 'Fiche RH de Jean MARTIN' });
    await user.click(within(profile).getByRole('button', { name: 'Documents' }));
    expect(within(profile).getByText('Visite medicale')).toBeInTheDocument();
    expect(within(profile).getByText('Capitaine 200')).toBeInTheDocument();
  });

  it.each(['admin', 'armement'] as const)('shows a scheduled return once in the current roster without inflating KPIs for %s', async role => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-21T12:00:00Z'));
      const returning = {
        ...formerPerson, hired_on: '2027-01-12', departed_on: '2027-01-26',
        employment_periods: [
          { hiredOn: '2026-08-01', departedOn: '2026-12-01', contractType: 'CDD', departureReason: '' },
          { hiredOn: '2027-01-12', departedOn: '2027-01-26', contractType: 'CDD', departureReason: '' },
        ],
      };
      const firstHire = { ...activePerson, id: 8, last_name: 'NOUVEAU', hired_on: '2027-01-12' };
      const returningDocument = { ...documents[0], person_id: returning.id, person_name: 'Paul DURAND' };
      render(<HumanResourcesPage client={createClient([activePerson, returning, firstHire], [returningDocument]) as never} roles={[role]} />);
      const row = await screen.findByRole('button', { name: 'Afficher la fiche de Paul DURAND' });
      expect(row).toHaveAccessibleDescription(role === 'admin' ? 'Retour prévu le 12/01/2027' : 'Retour prévu');
      expect(screen.queryByText('Jean NOUVEAU')).not.toBeInTheDocument();
      expect(within(screen.getByRole('region', { name: 'Effectifs par fonction' })).queryByText(/Matelot/)).not.toBeInTheDocument();
      expect(screen.getByLabelText('Visites medicales a revalider')).toHaveTextContent('0');
      expect(row).toHaveTextContent('1Docs');
      fireEvent.click(screen.getByRole('button', { name: 'Afficher les filtres' }));
      expect(within(screen.getByLabelText('Collaborateur')).getByRole('option', { name: /Paul DURAND/ })).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText('Recherche RH'), { target: { value: 'durand' } });
      expect(screen.getByRole('complementary', { name: 'Fiche RH de Paul DURAND' })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Voir les anciens' }));
      expect(screen.queryByRole('button', { name: 'Afficher la fiche de Paul DURAND' })).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('uses departure dates for the roster and can switch to former collaborators', async () => {
    const user = userEvent.setup();

    render(<HumanResourcesPage client={createClient([activePerson, formerPerson, futureDeparturePerson]) as never} roles={['admin']} />);

    const currentPersonRow = await screen.findByRole('button', { name: 'Afficher la fiche de Jean MARTIN' });
    expect(screen.getByRole('button', { name: 'Afficher la fiche de Luc AVENIR' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Afficher la fiche de Paul DURAND' })).not.toBeInTheDocument();
    expect(within(currentPersonRow).queryByText('Actif')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Recherche RH'), { target: { value: 'durand' } });

    expect(screen.queryByText('Jean MARTIN')).not.toBeInTheDocument();
    expect(screen.queryByText('Paul DURAND')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Voir les anciens' }));

    expect(screen.getByRole('button', { name: 'Afficher la fiche de Paul DURAND' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Voir les personnes en poste' })).toBeInTheDocument();
  });

  it('opens a structured personnel file with Dashboard sections', async () => {
    const user = userEvent.setup();

    render(<HumanResourcesPage client={createClient() as never} roles={['admin']} />);

    const profile = await screen.findByRole('complementary', { name: 'Fiche RH de Jean MARTIN' });
    const identitySection = within(profile).getByRole('button', { name: 'Identité et poste' });
    expect(within(profile).queryByText('Actif', { exact: true })).not.toBeInTheDocument();
    expect(within(profile).queryByText('Inactif', { exact: true })).not.toBeInTheDocument();
    const contractSection = within(profile).getByRole('button', { name: 'Données contractuelles' });
    const contactSection = within(profile).getByRole('button', { name: 'Coordonnées' });
    const emergencySection = within(profile).getByRole('button', { name: 'Contact urgence' });
    const administrativeSection = within(profile).getByRole('button', { name: 'Documents administratifs' });
    const healthSection = within(profile).getByRole('button', { name: 'Santé et habilitations' });
    const clothingSection = within(profile).getByRole('button', { name: 'Tenues et mensurations' });

    expect(identitySection).toHaveAttribute('aria-current', 'page');
    expect(within(profile).getByText('Numéro de marin')).toBeInTheDocument();
    expect(within(profile).getAllByText('2009574').length).toBeGreaterThan(0);
    expect(within(profile).getAllByText('Matricule').length).toBeGreaterThan(0);
    expect(within(profile).getAllByText('00051').length).toBeGreaterThan(0);
    expect(within(profile).queryByText('Compte M365')).not.toBeInTheDocument();
    expect(within(profile).getByText('Date naissance')).toBeInTheDocument();
    expect(within(profile).getByText('1985-04-12')).toBeInTheDocument();
    expect(within(profile).getByText('Lieu naissance')).toBeInTheDocument();
    expect(within(profile).getByText('Rouen')).toBeInTheDocument();

    await user.click(contractSection);

    expect(contractSection).toHaveAttribute('aria-current', 'page');
    expect(within(profile).getByText('Code Fonction ENIM')).toBeInTheDocument();
    expect(within(profile).getByText('AA01A')).toBeInTheDocument();
    expect(within(profile).getByText('Catégorie')).toBeInTheDocument();
    expect(within(profile).getByText('15')).toBeInTheDocument();

    await user.click(contactSection);

    expect(within(profile).getByText('Adresse postale')).toBeInTheDocument();
    expect(within(profile).getByText('1 quai des pilotes, 76000 Rouen')).toBeInTheDocument();

    await user.click(emergencySection);

    expect(within(profile).getByText('Lien parente')).toBeInTheDocument();
    expect(within(profile).getByText('Conjointe')).toBeInTheDocument();
    expect(within(profile).getByText('Adresse urgence')).toBeInTheDocument();
    expect(within(profile).getByText('2 rue du Port, 76000 Rouen')).toBeInTheDocument();

    await user.click(administrativeSection);

    expect(within(profile).getByText('Type document identite')).toBeInTheDocument();
    expect(within(profile).getByText('Passeport')).toBeInTheDocument();
    expect(within(profile).getByText('Numero document identite')).toBeInTheDocument();
    expect(within(profile).getByText('ID-12345')).toBeInTheDocument();

    await user.click(healthSection);

    expect(within(profile).getByText('Brevet Pont')).toBeInTheDocument();
    expect(within(profile).getByText('Brevet Machine')).toBeInTheDocument();
    expect(within(profile).getByText('Mecanicien 250 kW')).toBeInTheDocument();
    expect(within(profile).getByText('Formation grutage')).toBeInTheDocument();
    expect(within(profile).getByText('2025-03-10')).toBeInTheDocument();

    await user.click(clothingSection);

    expect(within(profile).getByText('Tour de taille')).toBeInTheDocument();
    expect(within(profile).getByText('84')).toBeInTheDocument();
    expect(within(profile).getByText('Pointure')).toBeInTheDocument();
    expect(within(profile).getByText('43')).toBeInTheDocument();
    expect(within(profile).getByText('Combinaison')).toBeInTheDocument();
    expect(within(profile).getByText('Veste')).toBeInTheDocument();
  });

  it('shows linked HR documents in the Documents section', async () => {
    const user = userEvent.setup();

    render(<HumanResourcesPage client={createClient() as never} roles={['admin']} />);

    const profile = await screen.findByRole('complementary', { name: 'Fiche RH de Jean MARTIN' });
    await user.click(within(profile).getByRole('button', { name: 'Documents' }));

    expect(within(profile).getByText('Visite medicale')).toBeInTheDocument();
    expect(within(profile).getByText('Expire le 15/08/2026')).toBeInTheDocument();
    expect(within(profile).getByText('Capitaine 200')).toBeInTheDocument();
  });

  it('lets only Administrators and Direction edit an annual-review due date', async () => {
    const user = userEvent.setup();
    const annualReviewDocument: HrDocumentFixture = {
      ...documents[0], id: 91, category_key: 'annual_review', title: 'Entretien Professionnel et d’Evaluation 2026',
      issued_on: '2026-09-06', expires_on: '2027-12-31', status: 'valid', file_url: 'https://example.test/entretien-2026.pdf',
    };
    const adminView = render(<HumanResourcesPage client={createClient([activePerson], [...documents, annualReviewDocument]) as never} roles={['admin']} />);
    await user.click(await screen.findByRole('button', { name: 'Afficher la fiche de Jean MARTIN' }));
    let profile = screen.getByRole('complementary', { name: 'Fiche RH de Jean MARTIN' });
    await user.click(within(profile).getByRole('button', { name: 'Entretien Annuel' }));
    expect(within(profile).getByLabelText('Échéance de Entretien Professionnel et d’Evaluation 2026')).toHaveValue('2027-12-31');
    adminView.unmount();

    render(<HumanResourcesPage client={createClient([activePerson], [...documents, annualReviewDocument]) as never} roles={['armement']} />);
    await user.click(await screen.findByRole('button', { name: 'Afficher la fiche de Jean MARTIN' }));
    profile = screen.getByRole('complementary', { name: 'Fiche RH de Jean MARTIN' });
    await user.click(within(profile).getByRole('button', { name: 'Entretien Annuel' }));
    expect(within(profile).queryByLabelText('Échéance de Entretien Professionnel et d’Evaluation 2026')).not.toBeInTheDocument();
  });

  it.each([['armement', false, 1], ['armement', true, 1], ['capitaine', false, 1], ['capitaine', true, 7]] as const)('adds a catalog document as %s with noExpiry=%s for allowed person %s', async (role, noExpiry, personId) => {
    const user = userEvent.setup();
    const catalogRows = [
      {
        id: 25,
        source_item_id: 25,
        name: 'CFBS - Certificat de Formation de Base à la Sécurité',
        category: 'Formation de Sécurité',
        file_name: 'CFBS',
      },
      {
        id: 56,
        source_item_id: 56,
        name: 'Dérogation',
        category: 'Ressources Humaines',
        file_name: 'Dérogation',
      },
    ];
    catalogRows.push(...[{ id: 57, source_item_id: 57, name: 'Attestation de droits', category: 'Ressources Humaines', file_name: 'Attestation de droits' }, { id: 58, source_item_id: 58, name: 'Carte Vitale', category: 'Ressources Humaines', file_name: 'Carte Vitale' }]);
    const targetPerson = personId === 1 ? activePerson : { ...activePerson, id: 7, user_id: 'watch-mate', first_name: 'Paul', last_name: 'DURAND' };
    const personName = personId === 1 ? 'Jean MARTIN' : 'Paul DURAND';
    const file = new File(['certificate'], 'scan-cfbs.pdf', { type: 'application/pdf' });
    const title = `${personName} - CFBS${noExpiry ? '' : ' - 2030'}`;
    const expiresOn = noExpiry ? null : '2030-06-30';
    const storagePath = `people/${personId}/fixture-${title}.pdf`;
    const createdDocument = {
      ...documents[1],
      id: 42,
      person_id: personId,
      person_name: personName,
      category_key: 'safety_training',
      title,
      status: 'valid',
      issued_on: null,
      expires_on: expiresOn,
      source_label: 'seapilot_blob',
      notes: null,
      file_url: null,
      storage_bucket: 'hr-documents',
      storage_path: storagePath, drive_path: null, drive_sha256: null,
      file_size_bytes: file.size,
      mime_type: 'application/pdf',
    };
    const upload = vi.fn().mockResolvedValue({ error: null });
    const remove = vi.fn().mockResolvedValue({ error: null });
    const createdSingle = vi.fn().mockResolvedValue({ data: createdDocument, error: null });
    const insertedSelect = vi.fn().mockReturnValue({ single: createdSingle });
    const insert = vi.fn().mockReturnValue({ select: insertedSelect });
    const catalogueOrderByName = vi.fn().mockResolvedValue({ data: catalogRows, error: null });
    const catalogueOrderByCategory = vi.fn().mockReturnValue({ order: catalogueOrderByName });
    const catalogueEq = vi.fn().mockReturnValue({ order: catalogueOrderByCategory });
    const catalogueSelect = vi.fn().mockReturnValue({ eq: catalogueEq });
    const client = {
      from: vi.fn().mockImplementation((table: string) => {
        // Actual Captain RLS returns only their own record and authorized watch.
        if (table === 'people') return createOrderedSelect(personId === 1 ? [activePerson] : [activePerson, targetPerson]);
        if (table === 'hr_documents') return { ...createDocumentsSelect(documents), insert };
        if (table === 'stcw_certificates') return { select: catalogueSelect };
        throw new Error(`Unexpected table ${table}`);
      }),
      storage: {
        from: vi.fn().mockReturnValue({ upload, remove }),
      },
    };

    render(<HumanResourcesPage client={client as never} currentPersonId={1} roles={[role]} />);
    await screen.findByRole('complementary', { name: 'Fiche RH de Jean MARTIN' });
    if (personId !== 1) await user.click(screen.getByRole('button', { name: `Afficher la fiche de ${personName}` }));
    const profile = screen.getByRole('complementary', { name: `Fiche RH de ${personName}` });
    await user.click(within(profile).getByRole('button', { name: 'Documents' }));
    await user.click(within(profile).getByRole('button', { name: 'Ajouter un document' }));

    const dialog = screen.getByRole('dialog', { name: `Ajouter un document pour ${personName}` });
    const derogationOption = within(dialog).getByRole('option', { name: 'Dérogation' });
    expect(derogationOption.closest('optgroup')).toHaveAttribute('label', 'Documents administratifs');
    for (const name of ['Attestation de droits', 'Carte Vitale']) expect(within(dialog).getByRole('option', { name }).closest('optgroup')).toHaveAttribute('label', 'Documents administratifs');
    await user.selectOptions(within(dialog).getByLabelText('Brevet / document'), '25');
    fireEvent.change(within(dialog).getByLabelText("Date d'echeance"), { target: { value: '2030-06-30' } });
    if (noExpiry) {
      await user.click(within(dialog).getByLabelText('Sans date de péremption'));
      expect(within(dialog).getByLabelText("Date d'echeance")).toBeDisabled();
      expect(within(dialog).getByLabelText("Date d'echeance")).toHaveValue('');
    }
    await user.upload(within(dialog).getByLabelText('Fichier'), file);

    expect(within(dialog).getByLabelText('Nom genere')).toHaveValue(`${title}.pdf`);
    expect(within(dialog).getByRole('button', { name: 'Creer le document' })).toBeEnabled();
    fireEvent.submit(dialog.querySelector('form') as HTMLFormElement);

    await waitFor(() => expect(writeHrDriveFile).toHaveBeenCalledWith(expect.anything(), personId, `${title}.pdf`, file));
    expect(upload).not.toHaveBeenCalled();
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({
      category_key: 'safety_training',
      expires_on: expiresOn,
      storage_path: storagePath, drive_path: null, drive_sha256: null,
      title,
    }));
    expect(await screen.findByText('Document ajoute.')).toBeInTheDocument();
    expect(within(profile).getByText('CFBS')).toBeInTheDocument();
    if (noExpiry) expect(within(profile).getByText('Sans échéance')).toBeInTheDocument();
  });

  it.each([41, 42])('opens document creation by keyboard and submits the actual button for a distinct Captain fixture and authorized person %s', async (personId) => {
    const user = userEvent.setup();
    const captain = { ...activePerson, id: 41, user_id: 'captain-auth-account', first_name: 'Camille', last_name: 'CAPITAINE' };
    const watchMate = { ...activePerson, id: 42, user_id: 'watch-auth-account', first_name: 'Alex', last_name: 'BORDEE', function_label: 'Matelot Polyvalent' };
    const target = personId === captain.id ? captain : watchMate;
    const personName = `${target.first_name} ${target.last_name}`;
    const catalog = [{ id: 25, source_item_id: 25, name: 'CFBS - Certificat de Formation de Base à la Sécurité', category: 'Formation de Sécurité', file_name: 'CFBS' }];
    // This client contains only the authenticated Captain and the allowed watch;
    // the server SQL fixtures verify the real authorization behind this scope.
    const baseClient = createClient([captain, watchMate], [], [], catalog);
    const insert = vi.fn((payload: Record<string, unknown>) => ({ select: vi.fn().mockReturnValue({ single: vi.fn().mockResolvedValue({ data: { ...documents[1], id: 144, ...payload }, error: null }) }) }));
    const rpc = vi.fn().mockResolvedValue({ data: captain, error: null });
    const client = {
      ...baseClient,
      rpc,
      from: vi.fn((table: string) => table === 'hr_documents' ? { ...baseClient.from(table), insert } : baseClient.from(table)),
    };
    render(<HumanResourcesPage client={client as never} currentPersonId={captain.id} roles={['capitaine']} />);
    await screen.findByRole('complementary', { name: 'Fiche RH de Camille CAPITAINE' });
    if (personId !== captain.id) await user.click(screen.getByRole('button', { name: `Afficher la fiche de ${personName}` }));
    const profile = screen.getByRole('complementary', { name: `Fiche RH de ${personName}` });
    await user.click(within(profile).getByRole('button', { name: 'Documents' }));
    const add = within(profile).getByRole('button', { name: 'Ajouter un document' });
    expect(add).toBeEnabled();
    expect(add).toHaveAttribute('type', 'button');
    add.focus();
    await user.keyboard('{Enter}');
    let dialog = await screen.findByRole('dialog', { name: `Ajouter un document pour ${personName}` });
    await user.click(within(dialog).getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('dialog', { name: `Ajouter un document pour ${personName}` })).not.toBeInTheDocument();
    expect(insert).not.toHaveBeenCalled();
    await user.click(add);
    dialog = await screen.findByRole('dialog', { name: `Ajouter un document pour ${personName}` });
    fireEvent.change(within(dialog).getByLabelText("Date d'echeance"), { target: { value: '2030-06-30' } });
    const file = new File(['isolated Captain certificate'], 'cfbs-capitaine.pdf', { type: 'application/pdf' });
    const fileInput = within(dialog).getByLabelText('Fichier') as HTMLInputElement;
    await user.upload(fileInput, file);
    expect(fileInput.files?.[0]).toBe(file);
    // userEvent's synthetic FileList does not satisfy jsdom's native required
    // file constraint. Keep the real submit click and React's file validation.
    fileInput.required = false;
    const generatedFileName = `${personName} - CFBS - 2030.pdf`;
    expect(within(dialog).getByLabelText('Nom genere')).toHaveValue(generatedFileName);
    await user.click(within(dialog).getByRole('button', { name: 'Creer le document' }));
    expect(await screen.findByText('Document ajoute.')).toBeInTheDocument();
    expect(writeHrDriveFile).toHaveBeenCalledWith(client, personId, generatedFileName, file);
    expect(insert).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ person_id: personId, title: `${personName} - CFBS - 2030`, category_key: 'safety_training', expires_on: '2030-06-30' }));
    expect(rpc).not.toHaveBeenCalled();
    expect(within(profile).getByText('CFBS')).toBeInTheDocument();
    expect(within(profile).queryByRole('button', { name: /^Modifier CFBS/ })).not.toBeInTheDocument();
    expect(within(profile).queryByRole('button', { name: /^Supprimer CFBS/ })).not.toBeInTheDocument();
  });

  it('keeps Captain document creation available while saving its own unrelated HR details', async () => {
    const user = userEvent.setup();
    const captain = { ...activePerson, id: 41, user_id: 'captain-auth-account', first_name: 'Camille', last_name: 'CAPITAINE' };
    const catalog = [{ id: 25, source_item_id: 25, name: 'CFBS', category: 'Formation de Sécurité', file_name: 'CFBS' }];
    let resolveProfile!: (value: { data: typeof captain; error: null }) => void;
    const profileSave = new Promise<{ data: typeof captain; error: null }>((resolve) => { resolveProfile = resolve; });
    const rpc = vi.fn().mockReturnValue(profileSave);
    const client = { ...createClient([captain], [], [], catalog), rpc };
    render(<HumanResourcesPage client={client as never} currentPersonId={captain.id} roles={['capitaine']} />);
    const profile = await screen.findByRole('complementary', { name: 'Fiche RH de Camille CAPITAINE' });
    await user.click(within(profile).getByRole('button', { name: 'Modifier la fiche RH' }));
    await user.click(within(profile).getByRole('button', { name: 'Coordonnées' }));
    fireEvent.change(within(profile).getByLabelText('Telephone'), { target: { value: '+33 6 55 44 33 22' } });
    await user.click(within(profile).getByRole('button', { name: 'Enregistrer la fiche' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('update_own_hr_profile', {
      p_person_id: captain.id,
      p_details: expect.objectContaining({ phone: '+33 6 55 44 33 22' }),
    }));
    try {
      expect(within(profile).getByRole('button', { name: 'Enregistrement...' })).toBeDisabled();
      await user.click(within(profile).getByRole('button', { name: 'Documents' }));
      const add = within(profile).getByRole('button', { name: 'Ajouter un document' });
      expect(add).toBeEnabled();
      await user.click(add);
      const dialog = await screen.findByRole('dialog', { name: 'Ajouter un document pour Camille CAPITAINE' });
      expect(within(dialog).getByLabelText('Brevet / document')).toBeEnabled();
      expect(within(dialog).getByLabelText('Fichier')).toBeEnabled();
      expect(within(dialog).getByLabelText("Date d'echeance")).toBeEnabled();
      await user.click(within(dialog).getByRole('button', { name: 'Annuler' }));
      expect(screen.queryByRole('dialog', { name: 'Ajouter un document pour Camille CAPITAINE' })).not.toBeInTheDocument();
      expect(rpc).toHaveBeenCalledOnce();
    } finally {
      resolveProfile({ data: captain, error: null });
      await screen.findByText('Fiche collaborateur mise a jour.');
    }
  });

  it('keeps a Captain upload protected when profile saving finishes and enables retry after an upload failure', async () => {
    const user = userEvent.setup();
    const captain = { ...activePerson, id: 41, user_id: 'captain-auth-account', first_name: 'Camille', last_name: 'CAPITAINE' };
    const catalog = [{ id: 25, source_item_id: 25, name: 'CFBS', category: 'Formation de Sécurité', file_name: 'CFBS' }];
    const baseClient = createClient([captain], [], [], catalog);
    const insert = vi.fn((payload: Record<string, unknown>) => ({ select: vi.fn().mockReturnValue({ single: vi.fn().mockResolvedValue({ data: { ...documents[1], id: 144, ...payload }, error: null }) }) }));
    let resolveProfile!: (value: { data: typeof captain; error: null }) => void;
    const profileSave = new Promise<{ data: typeof captain; error: null }>((resolve) => { resolveProfile = resolve; });
    const rpc = vi.fn().mockReturnValue(profileSave);
    const client = { ...baseClient, rpc, from: vi.fn((table: string) => table === 'hr_documents' ? { ...baseClient.from(table), insert } : baseClient.from(table)) };
    let rejectUpload!: (reason: Error) => void;
    const pendingUpload = new Promise<Awaited<ReturnType<typeof writeHrDriveFile>>>((_, reject) => { rejectUpload = reject; });
    vi.mocked(writeHrDriveFile).mockClear();
    vi.mocked(writeHrDriveFile).mockImplementationOnce(() => pendingUpload);
    render(<HumanResourcesPage client={client as never} currentPersonId={captain.id} roles={['capitaine']} />);
    const profile = await screen.findByRole('complementary', { name: 'Fiche RH de Camille CAPITAINE' });
    await user.click(within(profile).getByRole('button', { name: 'Modifier la fiche RH' }));
    await user.click(within(profile).getByRole('button', { name: 'Enregistrer la fiche' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledOnce());
    await user.click(within(profile).getByRole('button', { name: 'Documents' }));
    await user.click(within(profile).getByRole('button', { name: 'Ajouter un document' }));
    const dialog = await screen.findByRole('dialog', { name: 'Ajouter un document pour Camille CAPITAINE' });
    fireEvent.change(within(dialog).getByLabelText("Date d'echeance"), { target: { value: '2030-06-30' } });
    const file = new File(['isolated Captain certificate'], 'cfbs-capitaine.pdf', { type: 'application/pdf' });
    await user.upload(within(dialog).getByLabelText('Fichier'), file);
    const form = dialog.querySelector('form') as HTMLFormElement;
    // A repeated submit event must not upload the same private file twice.
    fireEvent.submit(form);
    fireEvent.submit(form);
    await waitFor(() => expect(writeHrDriveFile).toHaveBeenCalledTimes(1));
    expect(within(dialog).getByRole('button', { name: 'Chargement...' })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Annuler' })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Fermer' })).toBeDisabled();
    expect(within(dialog).getByLabelText('Fichier')).toBeDisabled();
    expect(insert).not.toHaveBeenCalled();
    resolveProfile({ data: captain, error: null });
    await screen.findByText('Fiche collaborateur mise a jour.');
    expect(within(dialog).getByRole('button', { name: 'Chargement...' })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Annuler' })).toBeDisabled();
    rejectUpload(new Error('Upload temporairement indisponible'));
    expect(await within(dialog).findByText("Impossible d'ajouter le document.")).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Creer le document' })).toBeEnabled();
    expect(within(dialog).getByRole('button', { name: 'Annuler' })).toBeEnabled();
    expect(within(dialog).getByLabelText('Fichier')).toBeEnabled();
    fireEvent.submit(form);
    expect(await screen.findByText('Document ajoute.')).toBeInTheDocument();
    expect(writeHrDriveFile).toHaveBeenCalledTimes(2);
    expect(insert).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ person_id: captain.id, title: 'Camille CAPITAINE - CFBS - 2030' }));
  });

  it('edits metadata without a new file and refreshes the category, dates and alert counts', async () => {
    const user = userEvent.setup();
    const baseClient = createClient([activePerson]);
    const update = vi.fn().mockImplementation((payload) => ({
      eq: vi.fn().mockReturnValue({ select: vi.fn().mockReturnValue({
        single: vi.fn().mockResolvedValue({ data: { ...documents[1], ...payload }, error: null }),
      }) }),
    }));
    const client = { from: vi.fn((table: string) => table === 'hr_documents'
      ? { ...createDocumentsSelect(), update } : baseClient.from(table)) };
    render(<HumanResourcesPage client={client as never} roles={['direction']} />);
    const profile = await screen.findByRole('complementary', { name: 'Fiche RH de Jean MARTIN' });
    await user.click(within(profile).getByRole('button', { name: 'Documents' }));
    await user.click(within(profile).getByRole('button', { name: 'Modifier Capitaine 200' }));
    const dialog = screen.getByRole('dialog', { name: 'Modifier Capitaine 200' });
    expect(within(dialog).getByLabelText('Date de délivrance')).toHaveValue('2024-01-15');
    expect(within(dialog).queryByLabelText('Fichier')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('option', { name: 'Entretien Annuel' })).not.toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText('Nom du document'));
    await user.type(within(dialog).getByLabelText('Nom du document'), 'Contrat signé');
    await user.selectOptions(within(dialog).getByLabelText('Catégorie'), 'administrative');
    await user.click(within(dialog).getByLabelText('Sans date de péremption'));
    await user.type(within(dialog).getByLabelText('Notes'), 'Original reçu');
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Informations du document mises à jour.')).toBeInTheDocument();
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ title: 'Contrat signé', category_key: 'administrative', expires_on: null, status: 'valid', notes: 'Original reçu' }));
    expect(within(profile).getByText('Contrat signé')).toBeInTheDocument();
    expect(within(profile).getByText('Sans échéance')).toBeInTheDocument();
    expect(screen.getByLabelText('Documents echus')).toHaveTextContent('0');
  });

  it.each([false, true])('confirms deletion and keeps the document visible on failure=%s', async (shouldFail) => {
    const user = userEvent.setup();
    const baseClient = createClient([activePerson]);
    const deletedSingle = vi.fn().mockResolvedValue({ data: shouldFail ? null : { id: 11 }, error: shouldFail ? { message: 'Suppression refusée' } : null });
    const deleteRow = vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ select: vi.fn().mockReturnValue({ single: deletedSingle }) }) });
    const select = vi.fn().mockReturnValue({
      order: vi.fn().mockResolvedValue({ data: documents, error: null }),
      eq: vi.fn().mockReturnValue({ single: vi.fn().mockResolvedValue({ data: documents[1], error: null }) }),
    });
    const client = { from: vi.fn((table: string) => table === 'hr_documents' ? { select, delete: deleteRow } : baseClient.from(table)) };
    render(<HumanResourcesPage client={client as never} roles={['armement']} />);
    const profile = await screen.findByRole('complementary', { name: 'Fiche RH de Jean MARTIN' });
    await user.click(within(profile).getByRole('button', { name: 'Documents' }));
    await user.click(within(profile).getByRole('checkbox', { name: 'Sélectionner Capitaine 200' }));
    await user.click(within(profile).getByRole('button', { name: 'Supprimer Capitaine 200' }));
    let dialog = screen.getByRole('dialog', { name: 'Supprimer Capitaine 200' });
    await user.click(within(dialog).getByRole('button', { name: 'Annuler' }));
    expect(deleteRow).not.toHaveBeenCalled();
    await user.click(within(profile).getByRole('button', { name: 'Supprimer Capitaine 200' }));
    dialog = screen.getByRole('dialog', { name: 'Supprimer Capitaine 200' });
    await user.click(within(dialog).getByRole('button', { name: 'Supprimer le document' }));
    if (shouldFail) {
      expect(await within(dialog).findByRole('alert')).toHaveTextContent('Suppression refusée');
      expect(within(profile).getByText('Capitaine 200')).toBeInTheDocument();
    } else {
      expect(await screen.findByText('Document supprimé.')).toBeInTheDocument();
      expect(within(profile).queryByText('Capitaine 200')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Telecharger' })).not.toBeInTheDocument();
      expect(screen.getByLabelText('Documents echus')).toHaveTextContent('0');
    }
  });

  it.each(['marin', 'capitaine'] as const)('keeps edits and deletion hidden for a real %s role fixture', async (role) => {
    const user = userEvent.setup();
    render(<HumanResourcesPage client={createClient([activePerson]) as never} currentPersonId={1} roles={[role]} />);
    const profile = await screen.findByRole('complementary', { name: 'Fiche RH de Jean MARTIN' });
    await user.click(within(profile).getByRole('button', { name: 'Documents' }));
    expect(within(profile).getByText('Capitaine 200')).toBeInTheDocument();
    if (role === 'capitaine') expect(within(profile).getByRole('button', { name: 'Ajouter un document' })).toBeInTheDocument();
    else expect(within(profile).queryByRole('button', { name: 'Ajouter un document' })).not.toBeInTheDocument();
    expect(within(profile).queryByRole('button', { name: 'Modifier Capitaine 200' })).not.toBeInTheDocument();
    expect(within(profile).queryByRole('button', { name: 'Supprimer Capitaine 200' })).not.toBeInTheDocument();
    expect(within(profile).queryByRole('button', { name: 'Renouveler' })).not.toBeInTheDocument();
  });

  it('downloads one selected Drive document with its stored file extension', async () => {
    const user = userEvent.setup();
    const wordDocument: HrDocumentFixture = {
      ...documents[1],
      id: 43,
      category_key: 'administrative',
      title: 'Jean MARTIN - Contrat - 2030',
      file_url: 'https://sharepoint.test/documents/contrat-signe.docx?download=1',
      mime_type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      drive_path: 'Jean MARTIN - c1-p1/scan.docx',
      drive_sha256: 'a'.repeat(64),
      file_size_bytes: 8,
    };
    vi.mocked(readHrDriveFile).mockResolvedValue(new Blob(['document']));
    const fetchMock = vi.fn().mockResolvedValue({
      blob: () => Promise.resolve(new Blob(['document'])),
      ok: true, headers: new Headers(),
    });
    const originalFetch = globalThis.fetch;
    const originalCreateObjectUrl = URL.createObjectURL;
    const originalRevokeObjectUrl = URL.revokeObjectURL;
    const createObjectURL = vi.fn(() => 'blob:document-rh');
    const revokeObjectURL = vi.fn();
    let downloadedFileName = '';
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloadedFileName = this.download;
    });
    globalThis.fetch = fetchMock as typeof fetch;
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeObjectURL });

    try {
      render(<HumanResourcesPage client={createClient([activePerson], [wordDocument]) as never} roles={['admin']} />);

      const profile = await screen.findByRole('complementary', { name: 'Fiche RH de Jean MARTIN' });
      await user.click(within(profile).getByRole('button', { name: 'Documents' }));
      await user.click(within(profile).getByRole('checkbox', { name: 'Sélectionner Jean MARTIN - Contrat - 2030' }));
      await user.click(screen.getByRole('button', { name: 'Telecharger' }));

      await waitFor(() => expect(downloadedFileName).toBe('Jean MARTIN - Contrat - 2030.docx'));
      expect(readHrDriveFile).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ id: 43 }));
      expect(fetchMock).not.toHaveBeenCalled();
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:document-rh');
    } finally {
      globalThis.fetch = originalFetch;
      Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: originalCreateObjectUrl });
      Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: originalRevokeObjectUrl });
      clickSpy.mockRestore();
    }
  });

  it('downloads multiple selected historical Drive documents as a ZIP archive without a Windows launcher', async () => {
    const user = userEvent.setup();
    vi.mocked(readHrDriveFile).mockClear();
    vi.mocked(connectHrDrive).mockClear();
    const driveDocuments = documents.map((document) => ({ ...document, drive_path: `Jean MARTIN - c1-p1/${document.id}.pdf`, drive_sha256: 'a'.repeat(64), file_size_bytes: 8 }));
    vi.mocked(readHrDriveFile).mockResolvedValue(new Blob(['document'], { type: 'application/pdf' }));
    const fetchMock = vi.fn().mockResolvedValue({
      blob: () => Promise.resolve(new Blob(['document'], { type: 'application/pdf' })),
      ok: true, headers: new Headers(),
    });
    const originalFetch = globalThis.fetch;
    const originalCreateObjectUrl = URL.createObjectURL;
    const originalRevokeObjectUrl = URL.revokeObjectURL;
    const createObjectURL = vi.fn<(blob: Blob) => string>(() => 'blob:documents-rh');
    const revokeObjectURL = vi.fn();
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    globalThis.fetch = fetchMock as typeof fetch;
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeObjectURL });

    try {
      render(<HumanResourcesPage client={createClient([activePerson], driveDocuments) as never} roles={['admin']} />);

      const profile = await screen.findByRole('complementary', { name: 'Fiche RH de Jean MARTIN' });
      await user.click(within(profile).getByRole('button', { name: 'Documents' }));
      await user.click(within(profile).getByRole('checkbox', { name: 'Sélectionner Visite medicale' }));
      await user.click(within(profile).getByRole('checkbox', { name: 'Sélectionner Capitaine 200' }));

      const selectionBar = screen.getByRole('region', { name: 'Selection documentaire RH' });
      expect(selectionBar).toHaveTextContent('2 document(s) selectionne(s)');
      await user.click(within(selectionBar).getByRole('button', { name: 'Telecharger' }));

      await waitFor(() => expect(readHrDriveFile).toHaveBeenCalledTimes(2));
      expect(connectHrDrive).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
      await waitFor(() => expect(screen.queryByRole('region', { name: 'Selection documentaire RH' })).not.toBeInTheDocument());
      expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
      const { default: JSZip } = await import('jszip');
      const archive = await JSZip.loadAsync(await createObjectURL.mock.calls[0][0].arrayBuffer());
      expect(Object.keys(archive.files)).toHaveLength(2);
      for (const entry of Object.values(archive.files)) expect(await entry.async('string')).toBe('document');
      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:documents-rh');
    } finally {
      globalThis.fetch = originalFetch;
      Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: originalCreateObjectUrl });
      Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: originalRevokeObjectUrl });
      clickSpy.mockRestore();
    }
  });

  it('keeps the selection and shows the Drive error when a download fails', async () => {
    const user = userEvent.setup();
    vi.mocked(readHrDriveFile).mockRejectedValueOnce(new Error('Fichier absent du dossier Google Drive.'));
    const document = { ...documents[0], drive_path: 'Jean MARTIN - c1-p1/scan.pdf', drive_sha256: 'a'.repeat(64), file_size_bytes: 8 };
    render(<HumanResourcesPage client={createClient([activePerson], [document]) as never} roles={['admin']} />);
    const profile = await screen.findByRole('complementary', { name: 'Fiche RH de Jean MARTIN' });
    await user.click(within(profile).getByRole('button', { name: 'Documents' }));
    await user.click(within(profile).getByRole('checkbox', { name: `Sélectionner ${document.title}` }));
    await user.click(screen.getByRole('button', { name: 'Telecharger' }));
    expect(await screen.findByText('Fichier absent du dossier Google Drive.')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Selection documentaire RH' })).toHaveTextContent('1 document(s) selectionne(s)');
  });

  it('uses controlled dropdowns for structured personnel fields and departure reasons', async () => {
    const user = userEvent.setup();

    render(<HumanResourcesPage client={createClient() as never} roles={['admin']} />);

    const profile = await screen.findByRole('complementary', { name: 'Fiche RH de Jean MARTIN' });
    await user.click(within(profile).getByRole('button', { name: 'Modifier la fiche RH' }));
    await user.selectOptions(within(profile).getByLabelText('Fonction'), '2nd Mécanicien');
    await user.click(within(profile).getByRole('button', { name: 'Données contractuelles' }));

    expect(within(profile).getByLabelText('Code Fonction ENIM')).toHaveValue('EB01A');
    expect(within(profile).getByLabelText('Catégorie')).toHaveValue('12');
    const departureReason = within(profile).getByLabelText('Cause depart');
    expect(departureReason).toHaveRole('combobox');
    expect(within(departureReason).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Non renseigné',
      'Autres',
      'Décès',
      'Démission',
      'Fin de contrat',
      "Fin Période d'essai",
      'Licenciement économique',
      'Licenciement individuel',
      'Retraite',
      'Rupture conventionnelle',
    ]);
    await user.selectOptions(departureReason, 'Retraite');
    expect(departureReason).toHaveValue('Retraite');

    await user.click(within(profile).getByRole('button', { name: 'Documents administratifs' }));

    expect(within(profile).getByLabelText('Type document identite')).toHaveRole('combobox');
    expect(within(profile).getByLabelText('Type document identite')).toHaveValue('Passeport');
  });

  it('edits the medical visit statement directly from Sante et habilitations', async () => {
    const user = userEvent.setup();
    const updatedMedicalDocument = {
      ...documents[0],
      medical_restriction: null,
      medical_bridge_watch: true,
      medical_unfit: false,
    };
    const personSingle = vi.fn().mockResolvedValue({ data: activePerson, error: null });
    const personSelect = vi.fn().mockReturnValue({ single: personSingle });
    const personEq = vi.fn().mockReturnValue({ select: personSelect });
    const personUpdate = vi.fn().mockReturnValue({ eq: personEq });
    const documentSingle = vi.fn().mockResolvedValue({ data: updatedMedicalDocument, error: null });
    const documentUpdateSelect = vi.fn().mockReturnValue({ single: documentSingle });
    const documentEq = vi.fn().mockReturnValue({ select: documentUpdateSelect });
    const documentUpdate = vi.fn().mockReturnValue({ eq: documentEq });
    const client = createClient([activePerson], documents) as ReturnType<typeof createClient> & {
      from: ReturnType<typeof vi.fn>;
    };

    client.from.mockImplementation((table: string) => {
      if (table === 'people') {
        return {
          ...createOrderedSelect([activePerson]),
          update: personUpdate,
        };
      }

      if (table === 'hr_documents') {
        return {
          ...createDocumentsSelect(documents),
          update: documentUpdate,
        };
      }

      throw new Error(`Unexpected table ${table}`);
    });

    render(<HumanResourcesPage client={client as never} roles={['armement']} />);

    const profile = await screen.findByRole('complementary', { name: 'Fiche RH de Jean MARTIN' });
    await user.click(within(profile).getByRole('button', { name: 'Modifier la fiche RH' }));
    await user.click(within(profile).getByRole('button', { name: 'Santé et habilitations' }));

    const withoutBridgeWatch = within(profile).getByRole('checkbox', { name: /n'impliquant pas la veille/i });
    const withBridgeWatch = within(profile).getByRole('checkbox', { name: /y compris la veille/i });
    expect(withoutBridgeWatch).toBeChecked();

    await user.click(withBridgeWatch);
    await user.clear(within(profile).getByLabelText('Est apte avec les restrictions suivantes'));
    await user.click(within(profile).getByRole('button', { name: 'Enregistrer la fiche' }));

    await waitFor(() =>
      expect(documentUpdate).toHaveBeenCalledWith({
        medical_bridge_watch: true,
        medical_restriction: null,
        medical_unfit: false,
      }),
    );
    expect(documentEq).toHaveBeenCalledWith('id', documents[0].id);
    await user.click(within(profile).getByRole('button', { name: 'Santé et habilitations' }));
    expect(
      within(profile).getByText(
        'Remplit les conditions médicales requises pour toutes les fonctions à bord y compris la veille à la passerelle',
      ),
    ).toBeInTheDocument();
  });

  it('hides SharePoint Brevets library paths from RH document notes', async () => {
    const user = userEvent.setup();
    const documentsWithLibraryPath = [
      {
        ...documents[0],
        notes: '/sites/QHSE/Brevets et Visites Mdicales\r\nNote terrain conservee',
      },
      documents[1],
    ];

    render(<HumanResourcesPage client={createClient([activePerson], documentsWithLibraryPath) as never} roles={['admin']} />);

    const profile = await screen.findByRole('complementary', { name: 'Fiche RH de Jean MARTIN' });
    await user.click(within(profile).getByRole('button', { name: 'Documents' }));

    expect(within(profile).queryByText(/sites\/QHSE\/Brevets et Visites Mdicales/i)).not.toBeInTheDocument();
    expect(within(profile).getByText('Visite medicale')).toBeInTheDocument();
  });

  it('updates the structured personnel file including restricted contracts for Direction', async () => {
    const user = userEvent.setup();
    const updatedPerson = {
      ...activePerson,
      phone: '+33 6 11 22 33 44',
      postal_address: '3 quai BBTM, 76600 Le Havre',
      contract_type: 'CDD',
      departure_reason: 'Retraite',
      waist_size: 90,
    };
    const single = vi.fn().mockResolvedValue({ data: updatedPerson, error: null });
    const updateSelect = vi.fn().mockReturnValue({ single });
    const eq = vi.fn().mockReturnValue({ select: updateSelect });
    const update = vi.fn().mockReturnValue({ eq });
    const client = createClient([activePerson], documents) as ReturnType<typeof createClient> & {
      from: ReturnType<typeof vi.fn>;
    };

    client.from.mockImplementation((table: string) => {
      if (table === 'people') {
        return {
          ...createOrderedSelect([activePerson]),
          update,
        };
      }

      if (table === 'hr_documents') {
        return createDocumentsSelect(documents);
      }

      throw new Error(`Unexpected table ${table}`);
    });

    render(<HumanResourcesPage client={client as never} roles={['direction']} />);

    const profile = await screen.findByRole('complementary', { name: 'Fiche RH de Jean MARTIN' });
    await user.click(within(profile).getByRole('button', { name: 'Modifier la fiche RH' }));
    await user.click(within(profile).getByRole('button', { name: 'Coordonnées' }));
    fireEvent.change(within(profile).getByLabelText('Telephone'), { target: { value: '+33 6 11 22 33 44' } });
    fireEvent.change(within(profile).getByLabelText('Adresse postale'), {
      target: { value: '3 quai BBTM, 76600 Le Havre' },
    });
    await user.click(within(profile).getByRole('button', { name: 'Données contractuelles' }));
    fireEvent.change(within(profile).getByLabelText('Type de contrat'), { target: { value: 'CDD' } });
    await user.selectOptions(within(profile).getByLabelText('Cause depart'), 'Retraite');
    await user.click(within(profile).getByRole('button', { name: 'Tenues et mensurations' }));
    fireEvent.change(within(profile).getByLabelText('Tour de taille'), { target: { value: '90' } });
    await user.click(within(profile).getByRole('button', { name: 'Enregistrer la fiche' }));

    await waitFor(() =>
      expect(update).toHaveBeenCalledWith(
        expect.objectContaining({
          phone: '+33 6 11 22 33 44',
          postal_address: '3 quai BBTM, 76600 Le Havre',
          contract_type: 'CDD',
          departure_reason: 'Retraite',
          waist_size: 90,
        }),
      ),
    );
    expect(eq).toHaveBeenCalledWith('id', 1);
    expect(await screen.findByText('Fiche collaborateur mise a jour.')).toBeInTheDocument();
    await user.click(within(profile).getByRole('button', { name: 'Coordonnées' }));
    expect(within(profile).getByText('+33 6 11 22 33 44')).toBeInTheDocument();
    await user.click(within(profile).getByRole('button', { name: 'Données contractuelles' }));
    expect(within(profile).getByText('CDD')).toBeInTheDocument();
    expect(within(profile).getByText('Retraite')).toBeInTheDocument();
  });

  it('shows imported HR documents waiting for collaborator reconciliation to office roles', async () => {
    render(<HumanResourcesPage client={createClient([activePerson], [...documents, unassignedDocument]) as never} roles={['armement']} />);

    expect(await screen.findByRole('heading', { name: 'Ressources humaines' })).toBeInTheDocument();
    expect(screen.getByText('Pilotage RH analytique · 3 documents suivis')).toBeInTheDocument();
    expect(screen.getByLabelText('Visites medicales a revalider')).toHaveTextContent('1');
    expect(screen.getByLabelText('Documents manquants')).toHaveTextContent('0');
    expect(screen.queryByRole('region', { name: 'Documents RH a rattacher' })).not.toBeInTheDocument();
  });

  async function openPersonCreation({
    search = '',
    error = null,
    role = 'direction',
  }: {
    search?: string;
    error?: { code: string; message: string; details: string } | null;
    role?: 'direction' | 'armement';
  } = {}) {
    const user = userEvent.setup();
    const base = createClient([activePerson], []);
    const insert = vi.fn((row: Record<string, unknown>) => ({
      select: () => ({
        single: async () => ({ data: error ? null : { ...row, id: 3, user_id: null, active: true }, error }),
      }),
    }));
    const client = {
      from: (table: string) => table === 'people' ? { ...base.from(table), insert } : base.from(table),
    };

    render(<HumanResourcesPage client={client as never} roles={[role]} />);
    await screen.findByRole('button', { name: 'Afficher la fiche de Jean MARTIN' });
    if (search) fireEvent.change(screen.getByLabelText('Recherche RH'), { target: { value: search } });
    await user.click(screen.getByRole('button', { name: 'Ajouter un collaborateur' }));
    const dialog = screen.getByRole('dialog', { name: 'Nouveau collaborateur' });
    const fields = within(dialog);
    function fillName(firstName: string, lastName: string) {
      fireEvent.change(fields.getByLabelText('Prénom'), { target: { value: firstName } });
      fireEvent.change(fields.getByLabelText('Nom'), { target: { value: lastName } });
    }
    const save = () => user.click(fields.getByRole('button', { name: 'Enregistrer' }));
    return { user, dialog, fields, insert, fillName, save };
  }

  it('lists only missing names on save, focuses the first error and keeps values from other sections', async () => {
    const { user, fields, insert, save } = await openPersonCreation();
    expect(fields.getByLabelText('Prénom')).toBeRequired();
    expect(fields.getByLabelText('Nom')).toBeRequired();
    expect(fields.getByLabelText('Fonction')).not.toBeRequired();
    expect(fields.getByLabelText('Email')).not.toBeRequired();
    await user.click(fields.getByRole('button', { name: 'Coordonnées' }));
    fireEvent.change(fields.getByLabelText('Téléphone'), { target: { value: '01 23 45 67 89' } });
    await save();
    expect(await fields.findByRole('alert')).toHaveTextContent(/prénom.*nom|nom.*prénom/i);
    await waitFor(() => expect(fields.getByLabelText('Prénom')).toHaveFocus());

    fireEvent.change(fields.getByLabelText('Prénom'), { target: { value: 'Marie' } });
    await save();
    expect(fields.getByRole('alert')).toHaveTextContent(/nom/i);
    expect(fields.getByRole('alert')).not.toHaveTextContent(/prénom/i);
    await waitFor(() => expect(fields.getByLabelText('Nom')).toHaveFocus());
    expect(fields.getByLabelText('Prénom')).toHaveValue('Marie');
    await user.click(fields.getByRole('button', { name: 'Coordonnées' }));
    expect(fields.getByLabelText('Téléphone')).toHaveValue('01 23 45 67 89');
    expect(insert).not.toHaveBeenCalled();
  });

  it('reports an invalid email even after leaving the identity section', async () => {
    const { user, fields, fillName, insert, save } = await openPersonCreation();
    fillName('Marie', 'LEGRAND');
    fireEvent.change(fields.getByLabelText('Email'), { target: { value: 'adresse-incomplete' } });
    await user.click(fields.getByRole('button', { name: 'Documents' }));
    await save();
    expect(await fields.findByRole('alert')).toHaveTextContent(/e-?mail/i);
    await waitFor(() => expect(fields.getByLabelText('Email')).toHaveFocus());
    expect(fields.getByLabelText('Email')).toHaveValue('adresse-incomplete');
    expect(insert).not.toHaveBeenCalled();
  });

  it('shows the contract error before writing and keeps the dates for correction from another section', async () => {
    const { user, fields, fillName, insert, save } = await openPersonCreation();
    fillName('Marie', 'LEGRAND');
    await user.click(fields.getByRole('button', { name: 'Données contractuelles' }));
    fireEvent.change(fields.getByLabelText('Date embauche'), { target: { value: '2026-09-01' } });
    fireEvent.change(fields.getByLabelText('Date départ'), { target: { value: '2026-08-31' } });
    await user.click(fields.getByRole('button', { name: 'Documents' }));
    await save();
    expect(fields.getByRole('alert')).toHaveTextContent('La date de départ ne peut pas précéder la date d’embauche.');
    expect(fields.getByLabelText('Date départ')).toHaveFocus();
    expect(fields.getByLabelText('Date embauche')).toHaveValue('2026-09-01');
    expect(insert).not.toHaveBeenCalled();
    fireEvent.change(fields.getByLabelText('Date départ'), { target: { value: '2026-10-01' } });
    expect(fields.queryByRole('alert')).toBeNull();
    await save();
    expect(insert).toHaveBeenCalledOnce();
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ hired_on: '2026-09-01', departed_on: '2026-10-01' }));
  });

  it.each([
    ['Matricule', 'people_company_employee_identity_idx'],
    ['Numéro de marin', 'people_company_sailor_identity_idx'],
  ])('explains a conflicting %s inside the dialog without disclosing database details', async (label, index) => {
    const error = {
      code: '23505',
      message: `duplicate key value violates unique constraint "${index}"`,
      details: 'Key (company_id, identifier)=(42, private-value) already exists.',
    };
    const { dialog, fields, fillName, insert, save } = await openPersonCreation({ error });
    fillName('Marie', 'LEGRAND');
    fireEvent.change(fields.getByLabelText(label), { target: { value: '00888' } });
    await save();
    expect(await fields.findByRole('alert')).toHaveTextContent(new RegExp(label, 'i'));
    expect(dialog).not.toHaveTextContent(/duplicate key|people_company_|private-value|23505/);
    expect(fields.getByLabelText(label)).toHaveValue('00888');
    expect(insert).toHaveBeenCalledOnce();
  });

  it('opens a new record without a function or hire date in the full roster and clears the old search', async () => {
    const { fillName, insert, save } = await openPersonCreation({ role: 'armement', search: 'MARTIN' });
    fillName('Marie', 'LEGRAND');
    await save();
    expect(await screen.findByRole('complementary', { name: 'Fiche RH de Marie LEGRAND' })).toBeVisible();
    expect(screen.getByLabelText('Recherche RH')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Afficher les filtres' })).toHaveTextContent('Tous');
    expect(screen.getByRole('button', { name: 'Afficher la fiche de Marie LEGRAND' })).toBeInTheDocument();
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({
      first_name: 'Marie', last_name: 'LEGRAND', function_label: null, hired_on: null,
    }));
  });

  it('opens a matching record instead of inserting another copy', async () => {
    const { user, fields, fillName, insert, save } = await openPersonCreation({ search: 'LEGRAND' });
    fillName('Jean', 'MARTIN');
    await save();
    expect(await fields.findByRole('alert')).toBeVisible();
    await user.click(fields.getByRole('button', { name: 'Ouvrir la fiche de Jean MARTIN' }));
    expect(await screen.findByRole('complementary', { name: 'Fiche RH de Jean MARTIN' })).toBeVisible();
    expect(screen.queryByRole('dialog', { name: 'Nouveau collaborateur' })).not.toBeInTheDocument();
    expect(insert).not.toHaveBeenCalled();
  });

  it('allows a genuine namesake only after explicit confirmation', async () => {
    const { user, fields, fillName, insert, save } = await openPersonCreation();
    fillName('Jean', 'MARTIN');
    await save();
    expect(await fields.findByRole('alert')).toBeVisible();
    expect(insert).not.toHaveBeenCalled();
    await user.click(fields.getByRole('button', { name: 'Créer un homonyme' }));
    expect(await screen.findByText('Collaborateur ajouté.')).toBeInTheDocument();
    expect(insert).toHaveBeenCalledOnce();
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ first_name: 'Jean', last_name: 'MARTIN' }));
  });

  it('creates a complete Supabase personnel record from all RH sections', async () => {
    const { user, dialog, insert } = await openPersonCreation();
    expect(within(dialog).getAllByRole('button', { name: /Identité et poste|Données contractuelles|Coordonnées|Contact urgence|Documents administratifs|Santé et habilitations|Tenues et mensurations|Documents/ })).toHaveLength(8);
    fireEvent.change(within(dialog).getByLabelText('Prénom'), { target: { value: 'Marie' } });
    fireEvent.change(within(dialog).getByLabelText('Nom'), { target: { value: 'LEGRAND' } });
    fireEvent.change(within(dialog).getByLabelText('Email'), { target: { value: 'marie@example.test' } });
    fireEvent.change(within(dialog).getByLabelText('Fonction'), { target: { value: 'Matelot Polyvalent' } });
    fireEvent.change(within(dialog).getByLabelText('Grade'), { target: { value: 'Pont' } });
    fireEvent.change(within(dialog).getByLabelText('Date naissance'), { target: { value: '1990-05-12' } });
    await user.click(within(dialog).getByRole('button', { name: 'Données contractuelles' }));
    expect(within(dialog).getByLabelText('Code Fonction ENIM')).toHaveValue('PA01A');
    expect(within(dialog).getByLabelText('Catégorie')).toHaveValue('5');
    await user.selectOptions(within(dialog).getByLabelText('Type de contrat'), 'CDI');
    fireEvent.change(within(dialog).getByLabelText('Date embauche'), { target: { value: '2026-08-01' } });
    await user.click(within(dialog).getByRole('button', { name: 'Coordonnées' }));
    fireEvent.change(within(dialog).getByLabelText('Téléphone'), { target: { value: '+33 6 10 20 30 40' } });
    fireEvent.change(within(dialog).getByLabelText('Adresse postale'), { target: { value: '5 quai de France, Rouen' } });
    await user.click(within(dialog).getByRole('button', { name: 'Contact urgence' }));
    fireEvent.change(within(dialog).getByLabelText('Contact'), { target: { value: 'Paul LEGRAND' } });
    fireEvent.change(within(dialog).getByLabelText('Téléphone urgence'), { target: { value: '+33 6 99 88 77 66' } });
    await user.click(within(dialog).getByRole('button', { name: 'Documents administratifs' }));
    await user.selectOptions(within(dialog).getByLabelText('Type document identité'), 'Passeport');
    fireEvent.change(within(dialog).getByLabelText('Numéro document identité'), { target: { value: 'FR123456' } });
    await user.click(within(dialog).getByRole('button', { name: 'Santé et habilitations' }));
    fireEvent.change(within(dialog).getByLabelText('Brevet Pont'), { target: { value: 'Capitaine 200' } });
    fireEvent.change(within(dialog).getByLabelText('Formation grutage'), { target: { value: '2026-06-15' } });
    await user.click(within(dialog).getByRole('button', { name: 'Tenues et mensurations' }));
    fireEvent.change(within(dialog).getByLabelText('Combinaison'), { target: { value: 'M' } });
    fireEvent.change(within(dialog).getByLabelText('Pointure'), { target: { value: '39' } });
    await user.click(within(dialog).getByRole('button', { name: 'Documents' }));
    expect(within(dialog).getByText('Documents à rattacher après création')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    await waitFor(() =>
      expect(insert).toHaveBeenCalledWith(expect.objectContaining({
        first_name: 'Marie',
        last_name: 'LEGRAND',
        email: 'marie@example.test',
        function_label: 'Matelot Polyvalent',
        grade_label: 'Pont',
        contract_type: 'CDI',
        hired_on: '2026-08-01',
        birth_date: '1990-05-12',
        phone: '+33 6 10 20 30 40',
        postal_address: '5 quai de France, Rouen',
        emergency_contact_name: 'Paul LEGRAND',
        emergency_contact_phone: '+33 6 99 88 77 66',
        identity_document_type: 'Passeport',
        identity_document_number: 'FR123456',
        deck_certificate_label: 'Capitaine 200',
        crane_training_on: '2026-06-15',
        coverall_size: 'M',
        shoe_size: 39,
      })),
    );
    expect(await screen.findByRole('button', { name: 'Afficher la fiche de Marie LEGRAND' })).toBeInTheDocument();
    expect(screen.getByText('Collaborateur ajouté.')).toBeInTheDocument();
  });

  it('allows a Marin profile to edit its own HR record through the self-service RPC', async () => {
    const user = userEvent.setup();
    const rpc = vi.fn().mockResolvedValue({ data: activePerson, error: null });
    const client = { ...createClient([activePerson], [...documents, unassignedDocument]), rpc };

    render(<HumanResourcesPage client={client as never} currentPersonId={1} roles={['marin']} />);

    const profile = await screen.findByRole('complementary', { name: 'Fiche RH de Jean MARTIN' });
    await user.click(within(profile).getByRole('button', { name: 'Modifier la fiche RH' }));
    await user.click(within(profile).getByRole('button', { name: 'Coordonnées' }));
    fireEvent.change(within(profile).getByLabelText('Telephone'), { target: { value: '+33 6 55 44 33 22' } });
    await user.click(within(profile).getByRole('button', { name: 'Enregistrer la fiche' }));

    await waitFor(() => expect(rpc).toHaveBeenCalledWith('update_own_hr_profile', {
      p_person_id: 1,
      p_details: expect.objectContaining({ phone: '+33 6 55 44 33 22' }),
    }));
    expect(within(profile).queryByRole('button', { name: 'Données contractuelles' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Afficher la fiche de Jean MARTIN' })).not.toBeInTheDocument();
    expect(screen.queryByText('Marins par fonction')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Indicateurs RH')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Effectifs par fonction')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ajouter un collaborateur' })).not.toBeInTheDocument();
    expect(screen.getAllByText('Informations à jour').length).toBeGreaterThan(0);
    expect(screen.queryByLabelText('Documents a rattacher')).not.toBeInTheDocument();
    expect(screen.queryByText('Brevet pont a rattacher')).not.toBeInTheDocument();
  });

  it('allows a Captain profile to edit only its own HR record in the watch roster', async () => {
    const user = userEvent.setup();
    const watchMate = { ...activePerson, id: 2, user_id: 'user-2', first_name: 'Paul', last_name: 'DURAND' };

    render(<HumanResourcesPage client={createClient([activePerson, watchMate], documents) as never} currentPersonId={1} roles={['capitaine']} />);

    expect(await screen.findByText(/Ma bordée/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Afficher la fiche de Jean MARTIN' })).toBeInTheDocument();
    const profile = screen.getByRole('complementary', { name: 'Fiche RH de Jean MARTIN' });
    expect(within(profile).getByRole('button', { name: 'Modifier la fiche RH' })).toBeInTheDocument();
    expect(within(profile).queryByRole('button', { name: 'Données contractuelles' })).not.toBeInTheDocument();
    expect(screen.getByText('Marins par fonction')).toBeInTheDocument();
    expect(screen.queryByLabelText('Indicateurs RH')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Effectifs par fonction')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ajouter un collaborateur' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Afficher la fiche de Paul DURAND' }));
    const watchMateProfile = screen.getByRole('complementary', { name: 'Fiche RH de Paul DURAND' });
    expect(within(watchMateProfile).queryByRole('button', { name: 'Modifier la fiche RH' })).not.toBeInTheDocument();
    expect(within(watchMateProfile).getByText('Lecture seule')).toBeInTheDocument();
  });
});
