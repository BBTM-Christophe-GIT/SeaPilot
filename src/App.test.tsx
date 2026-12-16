import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useOutletContext } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import App from './App';
import { AuthProvider } from './features/auth/AuthProvider';
import { APP_MODULES } from './features/permissions/moduleAccess';
import type { AppShellOutletContext } from './features/shell/AppShell';

const supabaseMock = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn().mockImplementation((name: string) => Promise.resolve({
    data: name === 'document_drive_lookup' || name === 'document_blob_lookup' ? null : [], error: null,
  })),
}));

const dprQueriesMock = vi.hoisted(() => ({
  fetchDashboard: vi.fn(), fetchDetail: vi.fn(), fetchDiagnostic: vi.fn(), save: vi.fn(),
  transition: vi.fn(), upload: vi.fn(), remove: vi.fn(), signedUrl: vi.fn(),
}));

vi.mock('./lib/supabaseClient', () => ({
  getSupabaseClient: vi.fn(() => supabaseMock),
  supabase: supabaseMock,
}));

vi.mock('./features/dpr/dprQueries.ts', () => ({
  fetchDprDashboard: dprQueriesMock.fetchDashboard,
  fetchDprDetail: dprQueriesMock.fetchDetail,
  fetchDprDiagnostic: dprQueriesMock.fetchDiagnostic,
  saveDprPayload: dprQueriesMock.save,
  runDprTransition: dprQueriesMock.transition,
  uploadDprFile: dprQueriesMock.upload,
  removeDprFile: dprQueriesMock.remove,
  createDprSignedUrl: dprQueriesMock.signedUrl,
}));

vi.mock('./features/medicalLogbook/MedicalLogbookPage', () => ({
  MedicalLogbookPage: () => <h1>Registre de soins embarqué</h1>,
}));

vi.mock('./features/towingPlan/TowingPlanPage', () => ({
  TowingPlanPage: () => {
    const { userId, client, previewMode, roles } = useOutletContext<AppShellOutletContext>();
    return <h1 data-authenticated={!previewMode && Object.is(client, supabaseMock)}>{userId} · {roles.join(',')}</h1>;
  },
}));

function createAuthClient(session: { user: { id: string } } | null = null) {
  return {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session }, error: null }),
      onAuthStateChange: vi.fn().mockReturnValue({
        data: { subscription: { unsubscribe: vi.fn() } },
      }),
      signInWithPassword: vi.fn(),
      resetPasswordForEmail: vi.fn(),
      updateUser: vi.fn(),
      signOut: vi.fn(),
    },
  };
}

function createNavigationPermissionsQuery() {
  return {
    select: vi.fn().mockReturnValue({
      in: vi.fn().mockResolvedValue({
        data: APP_MODULES.map((module) => ({
          module_key: module.key,
          role_key: 'admin',
          is_visible: true,
        })),
        error: null,
      }),
    }),
  };
}

function createIdPaginatedQuery(data: unknown[]) {
  return {
    select: vi.fn().mockReturnValue({
      order: vi.fn().mockReturnValue({
        gt: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue({ data, error: null }),
        }),
      }),
    }),
  };
}

describe('App', () => {
  it('requires a real login for the towing plan on a preview host and returns the signed-in admin to the plan', async () => {
    supabaseMock.from.mockReset().mockImplementation((table: string) => {
      if (table === 'user_roles') return { select: vi.fn().mockResolvedValue({ data: [{ role_key: 'admin' }], error: null }) };
      if (table === 'role_module_permissions') return createNavigationPermissionsQuery();
      throw new Error(`Unexpected table ${table}`);
    });
    const client = createAuthClient();
    client.auth.signInWithPassword.mockImplementation(async () => {
      const [notify] = client.auth.onAuthStateChange.mock.calls[0];
      notify('SIGNED_IN', { user: { id: 'towing-admin-fixture' } });
      return { error: null };
    });
    render(<AuthProvider client={client as never}><MemoryRouter initialEntries={['/modules/towingPlan?preview=1']}>
      <App previewModeOverride />
    </MemoryRouter></AuthProvider>);
    expect(await screen.findByRole('heading', { name: 'Connexion à SeaPilot' })).toBeVisible();
    expect(supabaseMock.from).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'towing@example.test' } });
    fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: 'fixture' } });
    fireEvent.click(screen.getByRole('button', { name: 'Se connecter' }));
    expect(await screen.findByRole('heading', { name: 'towing-admin-fixture · admin' })).toHaveAttribute('data-authenticated', 'true');
    expect(screen.getByRole('link', { name: 'Plan de remorquage' })).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByText('Préversion · données de démonstration')).not.toBeInTheDocument();
  });

  it('opens the dedicated medical register route within the authenticated application', async () => {
    vi.stubEnv('VITE_APP_BASE_URL', 'https://sea-pilot-ten.vercel.app');
    supabaseMock.from.mockReset();
    supabaseMock.from.mockImplementation((table: string) => {
      if (table === 'user_roles') return { select: vi.fn().mockResolvedValue({ data: [{ role_key: 'admin' }], error: null }) };
      if (table === 'role_module_permissions') return createNavigationPermissionsQuery();
      if (table === 'people') return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) };
      throw new Error(`Unexpected table ${table}`);
    });
    const client = createAuthClient({ user: { id: 'medical-admin-fixture' } });
    render(<AuthProvider client={client as never}><MemoryRouter initialEntries={['/modules/medicalLogbook']}><App /></MemoryRouter></AuthProvider>);
    expect(await screen.findByRole('heading', { name: 'Registre de soins embarqué' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Registre médical' })).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByText('Module pret pour migration depuis le Dashboard BBTM.')).not.toBeInTheDocument();
  });
  it('redirects private routes to the login page', async () => {
    const client = createAuthClient();

    render(
      <AuthProvider client={client as never}>
        <MemoryRouter initialEntries={['/modules/projects']}>
          <App />
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(await screen.findByRole('heading', { name: 'Connexion à SeaPilot' })).toBeInTheDocument();
  });

  it('opens the Planning application directly with safe demo data on a preview deployment', async () => {
    const client = createAuthClient();

    render(
      <AuthProvider client={client as never}>
        <MemoryRouter initialEntries={['/login']}>
          <App previewModeOverride />
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(await screen.findByText('Préversion · données de démonstration')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Plan de remorquage' })).not.toBeInTheDocument();
    const planningContent = within(screen.getByRole('main'));
    // Await the real lazy route before checking its ready-state controls.
    expect(await planningContent.findByRole('heading', { name: 'Planning' }, { timeout: 20_000 })).toHaveTextContent('Planning BBTM');
    expect(await planningContent.findByRole('button', { name: 'Nouveau projet' }, { timeout: 5_000 })).toBeInTheDocument();
    expect(screen.getAllByText('GOURY').length).toBeGreaterThan(0);
    expect(screen.queryByText('NAVIRES SANS EQUIPAGE')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Connexion à SeaPilot' })).not.toBeInTheDocument();
  }, 60_000);

  it('renders the fleet certificates module with imported certificate data', async () => {
    vi.stubEnv('VITE_APP_BASE_URL', 'https://sea-pilot-ten.vercel.app');
    supabaseMock.from.mockReset();
    supabaseMock.from.mockImplementation((table: string) => {
      if (table === 'user_roles') {
        return {
          select: vi.fn().mockResolvedValue({ data: [{ role_key: 'admin' }], error: null }),
        };
      }

      if (table === 'role_module_permissions') {
        return createNavigationPermissionsQuery();
      }

      if (table === 'vessels') {
        return { select: () => ({ order: () => ({ order: async () => ({ data: [
          { id: 1, company_id: 1, name: 'COTENTIN', acronym: 'CTN', active: true, asset_kind: 'vessel' },
        ], error: null }) }) }) };
      }
      if (table === 'fleet_vessel_layouts') {
        return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) };
      }
      if (table === 'fleet_certificate_categories') {
        return { select: async () => ({ data: [], error: null }) };
      }
      if (table === 'fleet_certificates') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnThis(),
            order: vi.fn().mockReturnValue({
              order: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: 42,
                    company_id: 1,
                    vessel_id: 1,
                    vessel_name: 'COTENTIN',
                    vessel: { acronym: 'CTN' },
                    category_key: 'navigation',
                    category_label: 'Navigation',
                    document_title: 'Permis de navigation COTENTIN',
                    title: 'Permis de navigation COTENTIN',
                    status: 'renew_due',
                    issued_on: '2025-01-10',
                    expires_on: '2026-09-15',
                    planned_on: null,
                    workflow_status: 'due',
                    original_file_name: 'CTN - Permis de navigation - 2026.pdf',
                    file_name: 'CTN - Permis de navigation - 2026.pdf',
                    source_label: 'SharePoint',
                    file_url: 'https://sharepoint.test/certificat.pdf',
                    storage_bucket: 'fleet-certificates',
                    storage_path: '1/CTN/legacy/certificat.pdf',
                    current_version_no: 1,
                    is_active_fleet: true,
                    updated_at: '2026-08-11T11:42:00Z',
                    notes: 'Archive flotte',
                  },
                ],
                error: null,
              }),
            }),
          }),
        };
      }

      if (table === 'fleet_certificate_findings' || table === 'fleet_certificate_finding_attachments' || table === 'fleet_certificate_finding_events') {
        return { select: vi.fn().mockResolvedValue({ data: [], error: null }) };
      }

      if (table === 'service_providers') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              is: vi.fn().mockReturnValue({
                order: vi.fn().mockResolvedValue({ data: [], error: null }),
              }),
            }),
          }),
        };
      }

      if (table === 'fleet_certificate_visits') {
        return {
          select: vi.fn().mockReturnValue({
            neq: vi.fn().mockReturnValue({
              order: vi.fn().mockResolvedValue({ data: [], error: null }),
            }),
          }),
        };
      }

      if (table === 'fleet_certificate_document_names') {
        return {
          select: vi.fn().mockReturnValue({
            order: vi.fn().mockResolvedValue({ data: [{ name: 'Permis de navigation' }], error: null }),
          }),
        };
      }

      if (table === 'people') {
        return { select: vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ data: [], error: null }) }) };
      }

      throw new Error(`Unexpected table ${table}`);
    });
    const client = createAuthClient({ user: { id: 'user-1' } });

    render(
      <AuthProvider client={client as never}>
        <MemoryRouter initialEntries={['/modules/fleet?certificate=42']}>
          <App />
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(await screen.findByRole('heading', { name: 'Certificats flotte' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Menu des certificats flotte' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Calendrier des Visites' })).toBeVisible();
    const library = within(screen.getByRole('region', { name: 'Navires et documents' }));
    expect(library.getByRole('heading', { name: 'Navires et documents' })).toBeVisible();
    const folder = within(await library.findByRole('treeitem', { name: 'Navire COTENTIN' }));
    expect(await folder.findByRole('button', { name: /Fiche navire.*COTENTIN/ })).toBeVisible();
    expect(await screen.findByRole('heading', { name: 'Informations du document' })).toBeVisible();
    expect(screen.getAllByText('COTENTIN').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole('button', { name: 'Gérer les catégories' })).toBeVisible();
    expect(screen.queryByText('Module pret pour migration depuis le Dashboard BBTM.')).not.toBeInTheDocument();
    fireEvent.click(folder.getByRole('button', { name: /^Navigation/ }));
    expect(await folder.findByRole('treeitem', { name: 'Document Permis de navigation COTENTIN' })).toBeVisible();
  });

  it('renders the procedures module with imported QHSE procedures and publications', async () => {
    vi.stubEnv('VITE_APP_BASE_URL', 'https://sea-pilot-ten.vercel.app');
    supabaseMock.from.mockReset();
    supabaseMock.from.mockImplementation((table: string) => {
      if (table === 'user_roles') {
        return {
          select: vi.fn().mockResolvedValue({ data: [{ role_key: 'admin' }], error: null }),
        };
      }

      if (table === 'role_module_permissions') {
        return createNavigationPermissionsQuery();
      }

      if (table === 'procedures') {
        return {
          select: vi.fn().mockReturnValue({
            order: vi.fn().mockReturnValue({
              order: vi.fn().mockReturnValue({
                order: vi.fn().mockResolvedValue({
                  data: [
                    {
                      id: 12,
                      procedure_code: 'QSMS-OPS-01',
                      title: 'Procedure embarquement ROZEL',
                      status: 'approved',
                      revision_label: 'Rev. 4',
                      published_on: '2026-03-15',
                      source_label: 'SharePoint',
                      file_url: 'https://sharepoint.test/procedure.docx',
                      notes: 'Document source QSMS',
                      ism_chapter: '08',
                      project_name: 'P144',
                      vessel_name: 'LE ROZEL',
                    },
                  ],
                  error: null,
                }),
              }),
            }),
          }),
        };
      }

      if (table === 'published_procedures') {
        const orderedPublicationResult = {
          order: vi.fn(),
        };
        orderedPublicationResult.order.mockReturnValueOnce(orderedPublicationResult)
          .mockReturnValueOnce(orderedPublicationResult)
          .mockResolvedValueOnce({
            data: [
              {
                id: 32,
                procedure_id: 12,
                procedure_sharepoint_item_id: '12',
                procedure_code: 'QSMS-OPS-01',
                title: 'Procedure embarquement ROZEL.pdf',
                status: 'published',
                revision_label: 'Rev. 4',
                published_on: '2026-03-20',
                source_label: 'BBTM',
                file_url: null,
                notes: 'Publication signee',
                ism_chapter: '08',
                project_name: 'P144',
                vessel_name: 'LE ROZEL',
                storage_bucket: 'procedure-documents',
                storage_path: 'published/12/procedure.pdf',
                file_name: 'procedure.pdf',
                mime_type: 'application/pdf',
                size_bytes: 4096,
              },
            ],
            error: null,
          });
        const filteredPublicationResult = {
          eq: vi.fn().mockReturnValueOnce({
            eq: vi.fn().mockReturnValue(orderedPublicationResult),
          }),
        };
        return {
          select: vi.fn().mockReturnValue(filteredPublicationResult),
        };
      }

      throw new Error(`Unexpected table ${table}`);
    });
    const client = createAuthClient({ user: { id: 'user-1' } });

    render(
      <AuthProvider client={client as never}>
        <MemoryRouter initialEntries={['/modules/procedures']}>
          <App />
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(await screen.findByRole('heading', { name: 'Procédures QHSE' })).toBeInTheDocument();
    expect(screen.getByText('Procedure embarquement ROZEL')).toBeInTheDocument();
    expect(screen.getAllByText('QSMS-OPS-01').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /PDF publiés/i }));
    expect(screen.getByText('Procedure embarquement ROZEL')).toBeInTheDocument();
    expect(screen.queryByText('Procedure embarquement ROZEL.pdf')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Télécharger Procedure embarquement ROZEL' })).toBeInTheDocument();
    expect(screen.queryByText('Module pret pour migration depuis le Dashboard BBTM.')).not.toBeInTheDocument();
  });

  it('renders the daily progress report module with imported DPR data', async () => {
    vi.stubEnv('VITE_APP_BASE_URL', 'https://sea-pilot-ten.vercel.app');
    dprQueriesMock.fetchDashboard.mockResolvedValue({
      currentUserId: 'user-1',
      currentUserName: 'Administrateur',
      references: {
        projects: [{ id: 880, code: 'P-2026-014', title: 'Campagne Atlantique 2026' }],
        activeProjects: [{ id: 880, code: 'P-2026-014', title: 'Campagne Atlantique 2026' }],
        vessels: [{ id: 12, name: 'COTENTIN' }],
        people: [], exerciseTypes: [], portReasons: [],
      },
      reports: [{
        id: 1200, number: 1200, status: 'validated', reportDate: '2026-07-01', projectId: 880,
        projectCode: 'P-2026-014', projectTitle: 'Campagne Atlantique 2026', unlistedProjectName: '',
        vesselId: 12, vesselName: 'COTENTIN', issuerName: 'Pierre LEPRETRE', description: 'Transit et mesures',
        qhseNote: 'RAS', createdBy: 'user-1', createdAt: '2026-07-01T08:00:00Z', updatedAt: '2026-07-01T18:30:00Z', fuelConsumedLiters: 1250.5,
        incidentCount: 0, files: [],
      }],
    });
    supabaseMock.from.mockReset();
    supabaseMock.from.mockImplementation((table: string) => {
      if (table === 'user_roles') {
        return {
          select: vi.fn().mockResolvedValue({ data: [{ role_key: 'admin' }], error: null }),
        };
      }

      if (table === 'role_module_permissions') {
        return createNavigationPermissionsQuery();
      }

      if (table === 'dpr_items') {
        return {
          select: vi.fn().mockReturnValue({
            order: vi.fn().mockReturnValue({
              order: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: 1200,
                    title: 'DPR 2026-07-01',
                    project_id: 880,
                    project_sharepoint_item_id: '880',
                    project_code: 'P-2026-014',
                    project_title: 'Campagne Atlantique 2026',
                    vessel_id: 12,
                    vessel_sharepoint_item_id: '12',
                    vessel_name: 'COTENTIN',
                    report_date: '2026-07-01',
                    report_time: '18:30',
                    description: 'Transit et mesures',
                    fuel_consumption_l: 1250.5,
                    mgo_refueling_m3: 12.5,
                    qhse_note: 'RAS',
                    radio_contact: true,
                    environment_incident_count: 1,
                    person_accident_count: 0,
                    dangerous_situation_count: 2,
                    source_label: 'SharePoint',
                  },
                ],
                error: null,
              }),
            }),
          }),
        };
      }

      if (table === 'dpr_archives') {
        return {
          select: vi.fn().mockReturnValue({
            order: vi.fn().mockReturnValue({
              order: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: 1201,
                    dpr_item_id: 1200,
                    dpr_sharepoint_item_id: '1200',
                    project_id: 880,
                    project_sharepoint_item_id: '880',
                    project_code: 'P-2026-014',
                    project_title: 'Campagne Atlantique 2026',
                    report_date: '2026-07-01',
                    title: 'DPR P-2026-014 2026-07-01.pdf',
                    source_label: 'SharePoint',
                    source_sharepoint_id: '1201',
                    file_url: 'https://sharepoint.test/dpr.pdf',
                    notes: '/sites/QHSE/DPR/P-2026-014/DPR-2026-07-01.pdf',
                  },
                ],
                error: null,
              }),
            }),
          }),
        };
      }

      if (table === 'mgo_prices') {
        return {
          select: vi.fn().mockReturnValue({
            order: vi.fn().mockResolvedValue({
              data: [
                {
                  id: 44,
                  price_date: '2026-07-01',
                  price_ht: 812.45,
                  currency: 'EUR',
                  supplier_name: 'TotalEnergies',
                  title: 'MGO juillet 2026',
                  notes: 'Prix mensuel',
                  source_label: 'SharePoint',
                },
              ],
              error: null,
            }),
          }),
        };
      }

      throw new Error(`Unexpected table ${table}`);
    });
    const client = createAuthClient({ user: { id: 'user-1' } });

    render(
      <AuthProvider client={client as never}>
        <MemoryRouter initialEntries={['/modules/dpr']}>
          <App />
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(await screen.findByRole('heading', { name: 'Daily Progress Report' })).toBeInTheDocument();
    expect(await screen.findByText('DPR-1200')).toBeInTheDocument();
    expect(screen.getByText(/DPR affiché/)).toHaveTextContent('1');
    expect(screen.getByRole('option', { name: 'P-2026-014 — Campagne Atlantique 2026' })).toBeInTheDocument();
    expect(screen.getByText('P-2026-014')).toBeInTheDocument();
    expect(screen.getByText(/sans stockage des PDF/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Télécharger le PDF/ })).toBeDisabled();
    expect(screen.queryByText('Module pret pour migration depuis le Dashboard BBTM.')).not.toBeInTheDocument();
  });

  it('renders the projects module with imported projects and documents', async () => {
    vi.stubEnv('VITE_APP_BASE_URL', 'https://sea-pilot-ten.vercel.app');
    supabaseMock.from.mockReset();
    supabaseMock.from.mockImplementation((table: string) => {
      if (table === 'user_roles') {
        return {
          select: vi.fn().mockResolvedValue({ data: [{ role_key: 'admin' }], error: null }),
        };
      }

      if (table === 'role_module_permissions') {
        return createNavigationPermissionsQuery();
      }

      if (table === 'projects') {
        return createIdPaginatedQuery([
          {
            id: 880,
            title: 'Campagne Atlantique 2026',
            project_code: 'P-2026-014',
            client_id: 50,
            client_sharepoint_item_id: '50',
            client_name: 'Ifremer',
            primary_vessel_id: 12,
            primary_vessel_sharepoint_item_id: '12',
            primary_vessel_name: 'COTENTIN',
            secondary_vessel_id: null,
            secondary_vessel_sharepoint_item_id: null,
            secondary_vessel_name: null,
            starts_on: '2026-07-01',
            ends_on: '2026-07-15',
            status: 'Contrat Signe',
            description: 'Campagne bathymetrie',
            source_label: 'SharePoint',
          },
        ]);
      }

      if (table === 'project_contracts') {
        return createIdPaginatedQuery([]);
      }

      if (table === 'project_drive_files') {
        return { select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }) };
      }

      if (table === 'project_documents') {
        return createIdPaginatedQuery([
          {
            id: 881,
            project_id: 880,
            project_sharepoint_item_id: '880',
            project_code: 'P-2026-014',
            project_title: 'Campagne Atlantique 2026',
            category_key: 'planning',
            title: 'Plan projet Atlantique.pdf',
            source_label: 'SharePoint',
            source_sharepoint_id: '881',
            file_url: 'https://bbtm668.sharepoint.com/sites/QHSE/Documents%20Projets/P-2026-014/plan.pdf',
            notes: '/sites/QHSE/Documents Projets/P-2026-014/plan.pdf',
          },
        ]);
      }

      if (table === 'contract_documents') {
        return createIdPaginatedQuery([
          {
            id: 882,
            project_id: 880,
            project_sharepoint_item_id: '880',
            project_code: 'P-2026-014',
            project_title: 'Campagne Atlantique 2026',
            category_key: 'contract',
            title: 'Contrat Atlantique signe.pdf',
            source_label: 'SharePoint',
            source_sharepoint_id: '882',
            file_url: 'https://bbtm668.sharepoint.com/sites/QHSE/Documents%20Contractuels/P-2026-014/contrat.pdf',
            notes: '/sites/QHSE/Documents Contractuels/P-2026-014/contrat.pdf',
          },
        ]);
      }

      if (table === 'clients') {
        return createIdPaginatedQuery([
          {
            id: 50,
            name: 'Ifremer',
            code: 'IFR',
            email: 'contact@ifremer.test',
            phone: '',
            address: '',
            city: 'Brest',
            country: 'France',
            active: true,
            source_label: 'SharePoint',
          },
        ]);
      }

      throw new Error(`Unexpected table ${table}`);
    });
    const client = createAuthClient({ user: { id: 'user-1' } });

    render(
      <AuthProvider client={client as never}>
        <MemoryRouter initialEntries={['/modules/projects']}>
          <App />
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(await screen.findByRole('heading', { name: 'Projets' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Tous les projets/ }));
    expect(screen.getByLabelText('Indicateurs des contrats')).toHaveTextContent(/1\s*actifs/);
    expect(screen.getByLabelText('Indicateurs des contrats')).toHaveTextContent(/1\s*contrats/);
    expect(screen.getByLabelText('Indicateurs des contrats')).toHaveTextContent(/1\s*documents projets/);
    expect(screen.getByRole('button', { name: /P-2026-014 Campagne Atlantique 2026/ })).toHaveTextContent('P-2026-014');
    expect(screen.getAllByText('Ifremer').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /P-2026-014 Campagne Atlantique 2026/ }));
    fireEvent.click(screen.getByRole('tab', { name: 'Documents' }));
    expect(await screen.findByText('Contrat Atlantique signe.pdf')).toBeInTheDocument();
    expect(await screen.findByText('Plan projet Atlantique.pdf')).toBeInTheDocument();
    const viewer = { location: { href: '' }, opener: null, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockReturnValue(viewer as unknown as Window);
    fireEvent.click(screen.getByRole('button', { name: /Ouvrir le document.*Plan projet Atlantique.pdf/ }));
    await waitFor(() => expect(viewer.location.href).toBe('https://bbtm668.sharepoint.com/sites/QHSE/Documents%20Projets/P-2026-014/plan.pdf'));
    open.mockRestore();
    expect(screen.queryByText('Module pret pour migration depuis le Dashboard BBTM.')).not.toBeInTheDocument();
  });

  it("renders the purchase requests module with imported requests", async () => {
    vi.stubEnv('VITE_APP_BASE_URL', 'https://sea-pilot-ten.vercel.app');
    supabaseMock.from.mockReset();
    supabaseMock.from.mockImplementation((table: string) => {
      if (table === 'user_roles') {
        return {
          select: vi.fn().mockResolvedValue({ data: [{ role_key: 'admin' }], error: null }),
        };
      }

      if (table === 'role_module_permissions') {
        return createNavigationPermissionsQuery();
      }

      if (table === 'purchase_requests') {
        return {
          select: vi.fn().mockReturnValue({
            order: vi.fn().mockReturnValue({
              order: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: 700,
                    request_number: 'DA-2026-001',
                    title: 'DA-2026-001',
                    requested_on: '2026-07-02',
                    requester_name: 'Julien LECOCQ',
                    supplier_name: 'Chantier Naval Manche',
                    project_id: 880,
                    project_sharepoint_item_id: '880',
                    project_code: 'P-2026-014',
                    project_title: 'Campagne Atlantique 2026',
                    vessel_id: 14,
                    vessel_sharepoint_item_id: '14',
                    vessel_name: 'GOURY',
                    reference: 'CT-400',
                    quantity: 2,
                    unit_label: 'Unité',
                    unit_price_ht: 6250.25,
                    amount_ht: 12500.5,
                    currency: 'EUR',
                    status: 'En cours',
                    description: 'Achat capteurs',
                    urgent: false,
                    ordered_on: '2026-07-03',
                    category_label: 'Approvisionnement',
                    source_label: 'SharePoint',
                    created_at: '2026-07-02T08:00:00Z',
                    updated_at: '2026-07-03T08:00:00Z',
                  },
                ],
                error: null,
              }),
            }),
          }),
        };
      }

      if (table === 'purchase_request_attachments' || table === 'purchase_request_events') {
        return {
          select: vi.fn().mockReturnValue({
            order: vi.fn().mockResolvedValue({ data: [], error: null }),
          }),
        };
      }

      if (table === 'vessels') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              order: vi.fn().mockResolvedValue({ data: [{ id: 14, name: 'GOURY' }], error: null }),
            }),
          }),
        };
      }

      throw new Error(`Unexpected table ${table}`);
    });
    const client = createAuthClient({ user: { id: 'user-1' } });

    render(
      <AuthProvider client={client as never}>
        <MemoryRouter initialEntries={['/modules/purchaseRequests']}>
          <App />
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(await screen.findByRole('heading', { name: /Demandes d.achat/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /En commande 1/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /En commande 1/i }));
    expect(await screen.findByRole('heading', { name: /#DA-2026-001/i })).toBeInTheDocument();
    expect(screen.getAllByText('DA-2026-001').length).toBeGreaterThan(0);
    expect(screen.getByText('Achat capteurs')).toBeInTheDocument();
    expect(screen.getAllByText('GOURY').length).toBeGreaterThan(0);
    expect(screen.queryByText('Module pret pour migration depuis le Dashboard BBTM.')).not.toBeInTheDocument();
  });

  it("renders the action plan module with imported audits and progress sheets", async () => {
    vi.stubEnv('VITE_APP_BASE_URL', 'https://sea-pilot-ten.vercel.app');
    supabaseMock.rpc.mockReset();
    supabaseMock.rpc.mockImplementation((functionName: string) => Promise.resolve({
      data: functionName === 'action_plan_followup_action_ids' ? [810] : [],
      error: null,
    }));
    supabaseMock.from.mockReset();
    supabaseMock.from.mockImplementation((table: string) => {
      if (table === 'user_roles') {
        return {
          select: vi.fn().mockResolvedValue({ data: [{ role_key: 'admin' }], error: null }),
        };
      }

      if (table === 'role_module_permissions') {
        return createNavigationPermissionsQuery();
      }

      if (table === 'action_items') {
        return {
          select: vi.fn().mockReturnValue({
            order: vi.fn().mockReturnValue({
              order: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: 810,
                    project_id: 880,
                    project_sharepoint_item_id: '880',
                    project_code: 'P-2026-014',
                    project_title: 'Campagne Atlantique 2026',
                    vessel_id: 12,
                    vessel_sharepoint_item_id: '12',
                    vessel_name: 'COTENTIN',
                    category_key: 'audit',
                    action_type: 'Audit',
                    audit_type: 'Interne',
                    title: 'Audit pont COTENTIN',
                    status: 'Ouvert',
                    priority_label: 'Haute',
                    opened_on: '2026-07-03',
                    due_on: '2026-07-31',
                    owner_name: 'Arthur MAREST',
                    auditor_name: 'Jean MARTIN',
                    description: 'Controle pont',
                    corrective_action: 'Remplacer garde-corps',
                    source_label: 'SharePoint',
                  },
                ],
                error: null,
              }),
            }),
          }),
        };
      }

      if (table === 'action_documents') {
        return {
          select: vi.fn().mockReturnValue({
            order: vi.fn().mockReturnValue({
              order: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: 811,
                    action_item_id: 810,
                    action_sharepoint_item_id: '810',
                    action_title: 'Audit pont COTENTIN',
                    category_key: 'progress_sheet',
                    title: 'FP Audit pont COTENTIN.pdf',
                    source_label: 'SharePoint',
                    source_sharepoint_id: '811',
                    file_url: 'https://sharepoint.test/fiche-progres/audit-pont.pdf',
                    notes: '/sites/QHSE/Fiche de Progres/FP Audit pont COTENTIN.pdf',
                  },
                ],
                error: null,
              }),
            }),
          }),
        };
      }

      throw new Error(`Unexpected table ${table}`);
    });
    const client = createAuthClient({ user: { id: 'user-1' } });

    render(
      <AuthProvider client={client as never}>
        <MemoryRouter initialEntries={['/modules/actionPlan']}>
          <App />
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(await screen.findByRole('heading', { name: "Plan d'action" })).toBeInTheDocument();
    expect(supabaseMock.rpc).toHaveBeenCalledWith('action_plan_followup_action_ids');
    expect(screen.getByRole('button', { name: 'Tout afficher · 1' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Afficher COTENTIN · 1 élément' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Audit pont COTENTIN' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Statut')).toHaveValue('open');
    fireEvent.click(screen.getByRole('button', { name: /Audit pont COTENTIN · COTENTIN/ }));
    expect(screen.getByRole('heading', { name: 'Audit pont COTENTIN' })).toBeInTheDocument();
    expect(screen.getByText('Controle pont')).toBeInTheDocument();
    expect(screen.getByText('Remplacer garde-corps')).toBeInTheDocument();
    expect(screen.getAllByText('COTENTIN').length).toBeGreaterThan(0);
    expect(screen.getByText('FP Audit pont COTENTIN.pdf')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ouvrir le fichier FP Audit pont COTENTIN.pdf' })).toHaveAttribute(
      'href',
      'https://sharepoint.test/fiche-progres/audit-pont.pdf',
    );
    expect(screen.queryByText('Module pret pour migration depuis le Dashboard BBTM.')).not.toBeInTheDocument();
  });

  it('renders the QHSE document module with imported document libraries', async () => {
    vi.stubEnv('VITE_APP_BASE_URL', 'https://sea-pilot-ten.vercel.app');
    supabaseMock.from.mockReset();
    supabaseMock.from.mockImplementation((table: string) => {
      if (table === 'user_roles') {
        return {
          select: vi.fn().mockResolvedValue({ data: [{ role_key: 'admin' }], error: null }),
        };
      }

      if (table === 'role_module_permissions') {
        return createNavigationPermissionsQuery();
      }

      const rowsByTable: Record<string, unknown[]> = {
        fleet_documents: [],
        lifting_reports: [],
        service_notes: [],
        shared_documents: [],
        safety_alerts: [
          {
            id: 1507,
            person_id: null,
            person_sharepoint_item_id: '',
            person_name: '',
            vessel_id: null,
            vessel_sharepoint_item_id: '',
            vessel_name: '',
            category_key: 'Pont',
            document_date: '2026-06-20',
            expires_on: '',
            revision_label: '',
            status: 'Publie',
            title: 'Alerte securite pont.pdf',
            source_label: 'SharePoint',
            source_sharepoint_id: '1507',
            file_url: 'https://sharepoint.test/alerte-securite.pdf',
            notes: '/sites/QHSE/Alerte Securite/alerte.pdf',
          },
        ],
        technical_documents: [
          {
            id: 1508,
            person_id: null,
            person_sharepoint_item_id: '',
            person_name: '',
            vessel_id: 12,
            vessel_sharepoint_item_id: '12',
            vessel_name: 'COTENTIN',
            category_key: 'Moteur',
            document_date: '2026-06-01',
            expires_on: '',
            revision_label: 'A',
            status: 'Valide',
            title: 'Notice moteur COTENTIN.pdf',
            source_label: 'SharePoint',
            source_sharepoint_id: '1508',
            file_url: 'https://sharepoint.test/notice-moteur.pdf',
            notes: '/sites/QHSE/Documentation Technique/COTENTIN/moteur.pdf',
          },
        ],
        vessel_equipment_documents: [],
        work_permits: [],
      };

      if (table in rowsByTable) {
        return {
          select: vi.fn().mockReturnValue({
            order: vi.fn().mockReturnValue({
              order: vi.fn().mockResolvedValue({ data: rowsByTable[table], error: null }),
            }),
          }),
        };
      }

      throw new Error(`Unexpected table ${table}`);
    });
    const client = createAuthClient({ user: { id: 'user-1' } });

    render(
      <AuthProvider client={client as never}>
        <MemoryRouter initialEntries={['/modules/qhse']}>
          <App />
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(await screen.findByRole('heading', { name: 'QHSE documentaire' })).toBeInTheDocument();
    expect(screen.getByLabelText('Documents QHSE')).toHaveTextContent('2');
    expect(screen.getByLabelText('Alertes securite')).toHaveTextContent('1');
    expect(screen.getByText('Alerte securite pont.pdf')).toBeInTheDocument();
    expect(screen.getByText('Notice moteur COTENTIN.pdf')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ouvrir le fichier Alerte securite pont.pdf' })).toHaveAttribute(
      'href',
      'https://sharepoint.test/alerte-securite.pdf',
    );
    expect(screen.queryByText('Module pret pour migration depuis le Dashboard BBTM.')).not.toBeInTheDocument();
  });
});
