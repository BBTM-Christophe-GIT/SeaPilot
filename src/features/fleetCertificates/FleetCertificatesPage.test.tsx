import { act, fireEvent, render as renderTestingLibrary, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FleetCertificatesPage } from './FleetCertificatesPage';
import { fleetCertificateTimelineToday } from './fleetCertificateTimelineModel';
import { FLEET_CERTIFICATE_CATEGORY_CATALOG } from './fleetCertificateCategories';
import { compareFleetFindingsByTypeDueYearAndTitle, compareFleetFindingTitles } from './fleetCertificateFindings';
import { resolveFleetCertificateReportSelection } from './FleetCertificateReportDialog';
import {
  buildFleetCertificateFileName,
  getDefaultFleetCertificateExpiryDate,
  mapFleetCertificateRows,
  normalizeFleetCertificateDocumentName,
} from './fleetCertificateQueries';

// Keep signed document requests out of page-level tests. The viewer has its own rendering tests.
vi.mock('./FleetCertificatePdfPreview', () => ({
  FleetCertificatePdfPreview: ({ title }: { title: string }) => <canvas aria-label={title} />,
}));

function render(ui: Parameters<typeof renderTestingLibrary>[0], initialEntry = '/modules/certificates') {
  return renderTestingLibrary(<MemoryRouter initialEntries={[initialEntry]}>{ui}</MemoryRouter>);
}

const certificates = [
  {
    id: 42, company_id: 1, vessel_id: 1, vessel_name: 'GOURY', vessel: { acronym: 'GRY' },
    category_key: '02-securite', category_label: '02 - Centre de Sécurité des Navires',
    document_title: 'Certificat de Franc-Bord', title: 'Certificat de Franc-Bord', status: 'renew_due',
    issued_on: '2025-09-15', expires_on: '2026-09-15', planned_on: null, alarm_on: '2026-06-17',
    provider_name: 'Bureau Veritas', visit_location: 'Cherbourg', workflow_status: 'due', renewal_notes: null,
    renaming_rule_key: 'vessel-title-expiry-year', original_file_name: 'GRY - Certificat de Franc-Bord.pdf',
    file_name: 'GRY - Certificat de Franc-Bord.pdf', source_label: 'sharepoint-iqy', file_url: null,
    storage_bucket: 'fleet-certificates', storage_path: '1/GRY/legacy/franc-bord.pdf', mime_type: 'application/pdf',
    file_size_bytes: 240000, current_version_no: 1, is_active_fleet: true, notes: null, updated_at: '2026-08-11T11:42:00Z',
  },
  {
    id: 43, company_id: 1, vessel_id: 4, vessel_name: 'SUROIT', vessel: { acronym: 'SUR' },
    category_key: '06-incendie', category_label: '06 - Incendie', document_title: 'Certificat extincteurs',
    title: 'Certificat extincteurs', status: 'expired', issued_on: '2025-08-01', expires_on: '2026-08-01',
    planned_on: null, alarm_on: '2026-05-03', provider_name: null, visit_location: null, workflow_status: 'due',
    renewal_notes: null, renaming_rule_key: 'vessel-title-expiry-year', original_file_name: 'SUR - Certificat extincteurs.pdf',
    file_name: 'SUR - Certificat extincteurs.pdf', source_label: 'sharepoint-iqy', file_url: null,
    storage_bucket: 'fleet-certificates', storage_path: '1/SUR/legacy/extincteurs.pdf', mime_type: 'application/pdf',
    file_size_bytes: 200000, current_version_no: 1, is_active_fleet: true, notes: null, updated_at: '2026-08-11T11:42:00Z',
  },
];

const findings = [{
  id: 81, company_id: 1, certificate_id: 42, reference: 'EC-2026-0012', finding_type: 'major_non_conformity',
  title: 'Corrosion du support bâbord', description: 'Corrosion perforante à reprendre avant validation.', detected_on: '2026-07-16',
  corrective_action: '<p><strong>Remplacer la tôle dégradée</strong> puis contrôler la réparation.</p>',
  treatment_delay_days: 21, treatment_due_on: '2026-08-06', status: 'in_progress', progress: 60,
  responsible_person_id: 9303, responsible_name: 'Luc MARTIN', created_at: '2026-07-16T09:14:00Z', updated_at: '2026-08-10T15:20:00Z',
}];

const vesselRows = [
  { id: 4, company_id: 1, name: 'SUROIT', acronym: 'SUR', overall_length_m: '18,6', vessel_type: 'maritime', asset_kind: 'vessel' },
  { id: 349, company_id: 1, name: "L'ILE DE FRANCE", acronym: 'IDF', overall_length_m: '16', vessel_type: 'fluvial', asset_kind: 'vessel' },
  { id: 1, company_id: 1, name: 'GOURY', acronym: 'GRY', overall_length_m: '30,62', vessel_type: 'maritime', asset_kind: 'vessel' },
];

const categoryRows = [
  ...FLEET_CERTIFICATE_CATEGORY_CATALOG.map((category, index) => ({
    id: index + 1, company_id: 1, vessel_type: 'maritime', category_key: category.key,
    category_label: category.label, parent_key: category.parentKey ?? null, is_active: true,
  })),
  { id: 31, company_id: 1, vessel_type: 'maritime', category_key: '02-securite',
    category_label: '02 - Centre de Sécurité des Navires', parent_key: null, is_active: true },
  { id: 32, company_id: 1, vessel_type: 'fluvial', category_key: 'fluvial-certificats-navigation',
    category_label: 'Certificats de navigation', parent_key: null, is_active: true },
];

const providers = [{
  id: 8, company_id: 1, name: 'SERVAUX', address: '5 Quai de Guinée', city: 'Le Havre', phone: '02 32 74 95 80', company_email: null,
  specialties: [{ id: 801, name: 'Visite Radeaux', active: true }, { id: 802, name: 'Visite Equipements Incendie', active: true }],
  contacts: [{ id: 811, full_name: 'Yann DUVAL', role_label: null, email: 'y.duval@servaux.com', phone: '02 32 74 95 80', active: true }],
}];

const visits = [{
  company_id: 1, updated_at: '2026-08-20T08:30:00.012345Z',
  id: 301, certificate_id: 42, scheduled_start: '2026-09-01T07:00:00Z', scheduled_end: '2026-09-01T09:00:00Z',
  location: 'Le Havre', purpose: 'Visite du certificat', notes: '', status: 'planned',
  certificate: { vessel_name: 'GOURY', category_label: '02 - Centre de Sécurité des Navires', document_title: 'Certificat de Franc-Bord' },
  assignments: [{ provider_id: 8, specialty_id: 801, contact_id: 811, scheduled_start: '2026-09-01T07:00:00Z', scheduled_end: '2026-09-01T09:00:00Z', provider: { id: 8, name: 'SERVAUX' }, specialty: { id: 801, name: 'Visite Radeaux' }, contact: { id: 811, full_name: 'Yann DUVAL' } }],
}];

function createClient(
  findingRows = findings,
  peopleRows: Array<{ id: number; first_name: string; last_name: string; function_label: string; departed_on: string | null; active: boolean }> = [
    { id: 9303, first_name: 'Luc', last_name: 'MARTIN', function_label: 'Chef mécanicien', departed_on: null, active: true },
  ],
  certificateRows: Array<Omit<(typeof certificates)[number], 'storage_path' | 'storage_bucket' | 'file_name'> & {
    storage_path: string | null; storage_bucket: string | null; file_name: string | null;
  }> = certificates,
  versionRows: Array<Record<string, unknown>> = [],
  providerRows = providers,
  visitRows = visits,
) {
  const rpc = vi.fn().mockImplementation(async (name: string) => ({
    data: name === 'list_fleet_certificate_vessels' ? vesselRows : 42, error: null,
  }));
  const catalog = categoryRows.map((row) => ({ ...row }));
  const categoryInsert = vi.fn((fields: Omit<(typeof catalog)[number], 'id'>) => {
    const row = { ...fields, id: 100 + catalog.length };
    catalog.push(row);
    return { select: () => ({ single: async () => ({ data: row, error: null }) }) };
  });
  const categoryUpdate = vi.fn((fields: Pick<(typeof catalog)[number], 'category_label' | 'parent_key' | 'is_active'>) => ({
    eq: (_idColumn: string, id: number) => ({
      eq: () => ({
        eq: () => ({
          select: () => ({
            single: async () => ({ data: Object.assign(catalog.find((row) => row.id === id)!, fields), error: null }),
          }),
        }),
      }),
    }),
  }));
  const findingUpdateEq = vi.fn().mockResolvedValue({ error: null });
  const findingUpdate = vi.fn().mockReturnValue({ eq: findingUpdateEq });
  const attachmentInsert = vi.fn().mockResolvedValue({ error: null });
  const certificateRead = vi.fn().mockImplementation(async () => ({ data: certificateRows, error: null }));
  const versionRead = vi.fn().mockImplementation(async () => ({ data: versionRows, error: null }));
  const storageApi = {
    createSignedUrl: vi.fn().mockResolvedValue({ data: { signedUrl: 'https://signed.test/document' }, error: null }),
    download: vi.fn().mockResolvedValue({ data: new Blob(['document']), error: null }),
    list: vi.fn().mockResolvedValue({ data: [], error: null }),
    upload: vi.fn().mockResolvedValue({ error: null }),
    remove: vi.fn().mockResolvedValue({ error: null }),
  };
  const client = {
    rpc, storage: { from: vi.fn().mockReturnValue(storageApi) },
    from: vi.fn().mockImplementation((table: string) => {
      if (table === 'vessels') return { select: () => ({ order: () => ({ order: async () => ({
        data: vesselRows.map(row => ({ ...row, active: true, length_overall: row.overall_length_m })), error: null,
      }) }) }) };
      if (table === 'fleet_vessel_layouts') return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) };
      if (table === 'fleet_certificates') return { select: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnValue({ order: certificateRead }) }) };
      if (table === 'fleet_certificate_versions') return { select: vi.fn().mockReturnValue({ eq: vi.fn().mockImplementation((_column: string, certificateId: number) => ({ order: vi.fn().mockImplementation(() => versionRead(certificateId)) })) }) };
      if (table === 'fleet_certificate_findings') return { select: vi.fn().mockResolvedValue({ data: findingRows, error: null }), insert: vi.fn(), update: findingUpdate };
      if (table === 'fleet_certificate_finding_attachments') return { select: vi.fn().mockResolvedValue({ data: [], error: null }), insert: attachmentInsert };
      if (table === 'fleet_certificate_finding_events') return { select: vi.fn().mockResolvedValue({ data: [{ id: 91, finding_id: 81, event_type: 'created', note: 'Écart créé', author: { display_name: 'Arthur DEMO' }, created_at: '2026-07-16T09:14:00Z' }], error: null }), insert: vi.fn().mockResolvedValue({ error: null }) };
      if (table === 'people') return { select: vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ data: peopleRows, error: null }) }) };
      if (table === 'service_providers') return { select: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ is: vi.fn().mockReturnValue({ order: vi.fn().mockResolvedValue({ data: providerRows, error: null }) }) }) }) };
      if (table === 'fleet_certificate_visits') return { select: vi.fn().mockReturnValue({ neq: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnThis(), order: vi.fn().mockResolvedValue({ data: visitRows, error: null }) }) }) };
      if (table === 'fleet_certificate_document_names') return { select: vi.fn().mockReturnValue({ order: vi.fn().mockResolvedValue({ data: [{ name: 'Permis de Navigation' }, { name: 'Certificat de Franc-Bord' }], error: null }) }) };
      if (table === 'fleet_certificate_categories') return { select: async () => ({ data: catalog, error: null }), insert: categoryInsert, update: categoryUpdate };
      throw new Error(`Unexpected table ${table}`);
    }),
  };
  return { attachmentInsert, client, certificateRead, versionRead, findingUpdate, findingUpdateEq, rpc, storageApi, categoryInsert, categoryUpdate };
}

function renewalFixture({ alreadyReceived = false, concurrent = false } = {}) {
  const current = { ...certificates[0] };
  const oldPath = current.storage_path;
  const versionRows: Array<Record<string, unknown>> = [{ id: 501, version_no: 1, status: 'active', is_current: true,
    original_file_name: 'ancien.pdf', normalized_file_name: current.file_name, storage_bucket: 'fleet-certificates', storage_path: oldPath,
    mime_type: 'application/pdf', file_size_bytes: 20, issued_on: current.issued_on, expires_on: current.expires_on,
    created_at: current.updated_at, validated_at: current.updated_at }];
  function receive(path: string, name = 'nouveau.pdf') {
    const received = { id: 7331, version_no: 2, status: 'active', is_current: true,
      original_file_name: name, normalized_file_name: 'GOURY - Certificat de Franc-Bord - 2026.pdf',
      storage_bucket: 'fleet-certificates', storage_path: path, mime_type: 'application/pdf', file_size_bytes: 30,
      issued_on: '2026-11-01', expires_on: '2027-11-01', created_at: '2026-11-04T10:00:00Z', validated_at: null };
    Object.assign(versionRows[0], { status: 'archived', is_current: false });
    versionRows.push(received);
    Object.assign(current, { status: 'valid', workflow_status: 'document_received', updated_at: received.created_at,
      issued_on: received.issued_on, expires_on: received.expires_on, storage_path: path,
      file_name: received.normalized_file_name, current_version_no: received.version_no });
    return received;
  }
  if (alreadyReceived) receive('1/GRY/42/renewals/already-received.pdf');
  const fixture = createClient(findings, [], [current, { ...certificates[1] }], versionRows);
  fixture.storageApi.createSignedUrl.mockImplementation(async (path: string) => ({ data: { signedUrl: `https://signed.test/${encodeURIComponent(path)}` }, error: null }));
  fixture.rpc.mockImplementation(async (name, args) => {
    if (name === 'list_fleet_certificate_vessels') return { data: vesselRows, error: null };
    if (name === 'submit_fleet_certificate_renewal') {
      const received = receive(args.p_storage_path, args.p_original_file_name);
      if (concurrent) {
        const newer = { ...received, id: 8999, version_no: 3, storage_path: '1/GRY/42/renewals/another-deposit.pdf' };
        Object.assign(received, { status: 'archived', is_current: false });
        versionRows.push(newer);
        Object.assign(current, { current_version_no: newer.version_no, storage_path: newer.storage_path });
      }
      return { data: 7331, error: null };
    }
    return { data: 42, error: null };
  });
  return { ...fixture, current, oldPath, versionRows };
}

async function openRenewal(user: ReturnType<typeof userEvent.setup>) {
  const library = (await screen.findByRole('heading', { name: 'Bibliothèque documentaire' })).closest('section')!;
  const vessel = within(library).getByRole('button', { name: /GOURY/ });
  if (vessel.getAttribute('aria-expanded') !== 'true') await user.click(vessel);
  const category = within(library).getByRole('button', { name: /02 - Centre de Sécurité des Navires/ });
  if (category.getAttribute('aria-expanded') !== 'true') await user.click(category);
  await user.click(within(library).getByRole('button', { name: 'Renouveler Certificat de Franc-Bord' }));
  const dialog = screen.getByRole('dialog', { name: 'Renouveler le certificat' });
  fireEvent.change(within(dialog).getByLabelText('Date d’émission'), { target: { value: '2026-11-01' } });
  await user.upload(within(dialog).getByLabelText('Nouveau certificat signé'), new File(['new certificate'], 'nouveau.pdf', { type: 'application/pdf' }));
  return dialog;
}

describe('received fleet certificate previews', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('previews and downloads its own deposit even if another upload immediately supersedes it', async () => {
    const user = userEvent.setup();
    const { client, rpc, storageApi, current, oldPath, versionRows } = renewalFixture({ concurrent: true });
    const revoke = vi.fn();
    vi.stubGlobal('URL', class extends URL { static createObjectURL = vi.fn(() => 'blob:certificate-download'); static revokeObjectURL = revoke; });
    const startDownload = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    render(<FleetCertificatesPage client={client as never} roles={['direction']} />, '/modules/certificates?certificate=42');
    expect(await screen.findByTitle('Aperçu de Certificat de Franc-Bord')).toHaveAttribute('href', `https://signed.test/${encodeURIComponent(oldPath)}`);
    const dialog = await openRenewal(user);
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer la nouvelle version' }));
    const receivedPath = String(versionRows[1].storage_path);
    await waitFor(() => expect(screen.getByTitle('Aperçu de Certificat de Franc-Bord')).toHaveAttribute('href', `https://signed.test/${encodeURIComponent(receivedPath)}`));
    expect(current.storage_path).toBe(versionRows[2].storage_path);
    expect(current.current_version_no).toBe(3);
    expect(screen.getByText('Informations de la version affichée')).toBeInTheDocument();
    expect(screen.getByText('v2 · Archivée', { selector: 'strong' })).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalledWith('validate_fleet_certificate_renewal', expect.anything());
    await user.click(screen.getByRole('button', { name: 'Télécharger Certificat de Franc-Bord' }));
    await waitFor(() => expect(storageApi.download).toHaveBeenCalledWith(receivedPath));
    const retry = await screen.findByRole('link', { name: 'Relancer le téléchargement' });
    expect(retry).toHaveAttribute('href', 'blob:certificate-download');
    expect(retry).toHaveAttribute('download', 'GOURY - Certificat de Franc-Bord - 2026.pdf');
    expect((startDownload.mock.contexts[0] as HTMLAnchorElement).download).toBe(retry.getAttribute('download'));
    expect(screen.getByText('Téléchargement demandé.')).toBeInTheDocument();
    expect(revoke).not.toHaveBeenCalled();
    const scheduleCleanup = vi.spyOn(window, 'setTimeout');
    fireEvent.click(screen.getByRole('button', { name: 'Fermer la notification' }));
    expect(retry).not.toBeInTheDocument();
    expect(scheduleCleanup).toHaveBeenCalledWith(expect.any(Function), 60_000);
    scheduleCleanup.mockRestore();
    expect(storageApi.createSignedUrl).not.toHaveBeenCalledWith('1/GRY/42/renewals/another-deposit.pdf', 300);
    expect(screen.getByText('v3 · Version actuelle', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Valider la version/ })).not.toBeInTheDocument();
    expect(storageApi.upload).toHaveBeenCalledOnce();
  });

  it('activates a renewal immediately and keeps the previous file available', async () => {
    const user = userEvent.setup();
    const { client, rpc, storageApi, current, versionRows, oldPath } = renewalFixture();
    render(<FleetCertificatesPage client={client as never} roles={['armement']} />);
    const dialog = await openRenewal(user);
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer la nouvelle version' }));
    expect(await screen.findByText('Nouvelle version enregistrée.')).toBeInTheDocument();
    expect(await screen.findByText('v2 · Version actuelle', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.getByText('v1 · Archivée')).toBeInTheDocument();
    expect(screen.queryByText(/À valider|en attente de validation/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Valider la version/ })).not.toBeInTheDocument();
    expect(current.storage_path).toBe(versionRows[1].storage_path);
    expect(rpc).not.toHaveBeenCalledWith('validate_fleet_certificate_renewal', expect.anything());
    await user.click(screen.getByRole('button', { name: 'Afficher la version v1' }));
    await waitFor(() => expect(storageApi.createSignedUrl).toHaveBeenCalledWith(oldPath, 300));
    expect(storageApi.upload).toHaveBeenCalledOnce();
  });

  it.each(['capitaine', 'marin'] as const)('opens the current file for %s and preserves an explicit historical choice', async (role) => {
    const user = userEvent.setup();
    const { client, rpc, storageApi, oldPath, versionRows, current } = renewalFixture({ alreadyReceived: true });
    render(<FleetCertificatesPage client={client as never} roles={[role]} />, '/modules/certificates?certificate=42');
    const receivedPath = String(versionRows[1].storage_path);
    expect(await screen.findByTitle('Aperçu de Certificat de Franc-Bord')).toHaveAttribute('href', `https://signed.test/${encodeURIComponent(receivedPath)}`);
    expect(current.storage_path).toBe(receivedPath);
    expect(screen.queryByRole('button', { name: 'Renouveler Certificat de Franc-Bord' })).not.toBeInTheDocument();
    expect(storageApi.upload).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalledWith('submit_fleet_certificate_renewal', expect.anything());
    expect(screen.queryByRole('button', { name: /Valider la version/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Afficher la version v1' }));
    await waitFor(() => expect(screen.getByTitle('Aperçu de Certificat de Franc-Bord')).toHaveAttribute('href', `https://signed.test/${encodeURIComponent(oldPath)}`));
    await user.click(screen.getByRole('tab', { name: 'Pilotage du traitement' }));
    await user.click(screen.getByRole('tab', { name: 'Aperçu du document' }));
    await waitFor(() => expect(screen.getByTitle('Aperçu de Certificat de Franc-Bord')).toHaveAttribute('href', `https://signed.test/${encodeURIComponent(oldPath)}`));
  });

  it('confirms a successful deposit when its version cannot be read, then retries only the read', async () => {
    const user = userEvent.setup();
    const { client, rpc, storageApi, versionRead, versionRows } = renewalFixture();
    let readsAvailable = false;
    versionRead.mockImplementation(async () => versionRows.length > 1 && !readsAvailable
      ? { data: null, error: { message: 'Lecture temporairement indisponible' } } : { data: versionRows, error: null });
    render(<FleetCertificatesPage client={client as never} roles={['direction']} />);
    const dialog = await openRenewal(user);
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer la nouvelle version' }));
    expect(await screen.findByText(/Le document a bien été reçu, mais sa version/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Renouveler le certificat' })).not.toBeInTheDocument();
    expect(screen.queryByTitle('Aperçu de Certificat de Franc-Bord')).not.toBeInTheDocument();
    expect(storageApi.upload).toHaveBeenCalledOnce();
    expect(storageApi.remove).not.toHaveBeenCalled();
    readsAvailable = true;
    await user.click(screen.getByRole('button', { name: 'Réessayer l’aperçu' }));
    expect(await screen.findByTitle('Aperçu de Certificat de Franc-Bord')).toHaveAttribute('href', `https://signed.test/${encodeURIComponent(String(versionRows[1].storage_path))}`);
    expect(rpc.mock.calls.filter(([name]) => name === 'submit_fleet_certificate_renewal')).toHaveLength(1);
    expect(storageApi.upload).toHaveBeenCalledOnce();
  });

  it('can show the committed version even if refreshing the surrounding certificate list fails', async () => {
    const user = userEvent.setup();
    const { client, rpc, storageApi, certificateRead, versionRows, current } = renewalFixture();
    certificateRead.mockImplementation(async () => versionRows.length > 1
      ? { data: null, error: { message: 'Liste indisponible' } } : { data: [current], error: null });
    render(<FleetCertificatesPage client={client as never} roles={['direction']} />);
    const dialog = await openRenewal(user);
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer la nouvelle version' }));
    expect(await screen.findByText('Le document a été reçu, mais la liste des certificats n’a pas pu être actualisée.')).toBeInTheDocument();
    expect(await screen.findByTitle('Aperçu de Certificat de Franc-Bord')).toBeInTheDocument();
    expect(await screen.findByText('v2 · Version actuelle', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(rpc.mock.calls.filter(([name]) => name === 'submit_fleet_certificate_renewal')).toHaveLength(1);
    expect(storageApi.upload).toHaveBeenCalledOnce();
  });

  it('never switches back to a certificate when its submitted version resolves after navigation', async () => {
    const user = userEvent.setup();
    const { client, storageApi, versionRows, versionRead } = renewalFixture();
    let finish!: (response: { data: Array<Record<string, unknown>>; error: null }) => void;
    const delayed = new Promise<{ data: Array<Record<string, unknown>>; error: null }>(resolve => { finish = resolve; });
    versionRead.mockImplementation(async (id: number) => id === 42 && versionRows.length > 1 ? delayed : { data: [], error: null });
    render(<><Link to="?certificate=43">Autre certificat</Link><FleetCertificatesPage client={client as never} roles={['direction']} /></>);
    const dialog = await openRenewal(user);
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer la nouvelle version' }));
    await screen.findByText('Document reçu. Chargement de sa nouvelle version…');
    await user.click(screen.getByRole('link', { name: 'Autre certificat' }));
    await screen.findByTitle('Aperçu de Certificat extincteurs');
    await act(async () => { finish({ data: versionRows, error: null }); });
    expect(screen.queryByTitle('Aperçu de Certificat de Franc-Bord')).not.toBeInTheDocument();
    expect(screen.getByTitle('Aperçu de Certificat extincteurs')).toBeInTheDocument();
    expect(storageApi.createSignedUrl).not.toHaveBeenCalledWith(String(versionRows[1].storage_path), 300);
  });

  it('refreshes a deposit completed after navigation without closing another form, then reopens its received version', async () => {
    const user = userEvent.setup();
    const { client, rpc, storageApi, certificateRead, versionRead, versionRows } = renewalFixture();
    const commit = rpc.getMockImplementation()!;
    let finish!: () => void;
    const delayed = new Promise<void>(resolve => { finish = resolve; });
    rpc.mockImplementation(async (name, args) => {
      if (name === 'submit_fleet_certificate_renewal') await delayed;
      return commit(name, args);
    });
    versionRead.mockImplementation(async (id: number) => ({ data: id === 42 ? versionRows : [], error: null }));
    render(<><Link to="?certificate=43">Autre certificat</Link><Link to="?certificate=42">Retour au certificat déposé</Link>
      <FleetCertificatesPage client={client as never} roles={['direction']} /></>);
    const firstDialog = await openRenewal(user);
    await user.click(within(firstDialog).getByRole('button', { name: 'Enregistrer la nouvelle version' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('submit_fleet_certificate_renewal', expect.anything()));
    await user.click(within(firstDialog).getByRole('button', { name: 'Annuler' }));
    await user.click(screen.getByRole('link', { name: 'Autre certificat' }));
    await screen.findByTitle('Aperçu de Certificat extincteurs');
    const library = screen.getByRole('heading', { name: 'Bibliothèque documentaire' }).closest('section')!;
    const vessel = within(library).getByRole('button', { name: /SUROIT/ });
    if (vessel.getAttribute('aria-expanded') !== 'true') await user.click(vessel);
    const category = within(library).getByRole('button', { name: /06 - Incendie/ });
    if (category.getAttribute('aria-expanded') !== 'true') await user.click(category);
    await user.click(within(library).getByRole('button', { name: 'Renouveler Certificat extincteurs' }));
    const otherDialog = screen.getByRole('dialog', { name: 'Renouveler le certificat' });
    fireEvent.change(within(otherDialog).getByLabelText('Date d’émission'), { target: { value: '2026-11-02' } });
    const reads = certificateRead.mock.calls.length;
    await act(async () => { finish(); });
    await waitFor(() => expect(certificateRead.mock.calls.length).toBeGreaterThan(reads));
    expect(screen.getByRole('dialog', { name: 'Renouveler le certificat' })).toBe(otherDialog);
    expect(within(otherDialog).getByLabelText('Date d’émission')).toHaveValue('2026-11-02');
    expect(within(otherDialog).getByText('SUROIT · Certificat extincteurs')).toBeInTheDocument();
    expect(screen.queryByTitle('Aperçu de Certificat de Franc-Bord')).not.toBeInTheDocument();
    await user.click(within(otherDialog).getByRole('button', { name: 'Annuler' }));
    await user.click(screen.getByRole('link', { name: 'Retour au certificat déposé' }));
    expect(await screen.findByTitle('Aperçu de Certificat de Franc-Bord')).toHaveAttribute('href', `https://signed.test/${encodeURIComponent(String(versionRows[1].storage_path))}`);
    expect(screen.getByText('v2 · Version actuelle', { selector: 'strong' })).toBeInTheDocument();
    expect(storageApi.upload).toHaveBeenCalledOnce();
    expect(rpc.mock.calls.filter(([name]) => name === 'submit_fleet_certificate_renewal')).toHaveLength(1);
  });
});

describe('FleetCertificatesPage', () => {
  it('signale la visite prestataire sur le seul certificat associé, même sans date dans la fiche', async ({ onTestFinished }) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    onTestFinished(() => { vi.useRealTimers(); });
    vi.setSystemTime(new Date('2026-08-31T12:00:00Z'));
    const prescription = { ...findings[0], finding_type: 'prescription' };
    const { client } = createClient([
      ...findings, { ...prescription, id: 82 }, { ...prescription, id: 83, status: 'pending_validation' },
      { ...prescription, id: 84, certificate_id: 43, status: 'closed' },
    ]);
    render(<FleetCertificatesPage client={client as never} roles={['direction']} showFleetRegistry />);
    const calendar = within(await screen.findByRole('region', { name: 'Calendrier des Visites' }));
    fireEvent.click(calendar.getByRole('button', { name: 'Par navire' }));
    const planned = await calendar.findByRole('button', { name: /Franc-Bord.*Visite planifiée/ });
    expect(planned).toHaveAttribute('data-deadline', 'renew_due');
    expect(planned.querySelector('[data-planned-visit]')).toBeInTheDocument();
    expect(planned.querySelectorAll('[data-open-prescription]')).toHaveLength(1);
    expect(planned).toHaveAccessibleName(/2 prescriptions non soldées/);
    const expired = calendar.getByRole('button', { name: /Certificat extincteurs/ });
    expect(expired.querySelector('[data-open-prescription]')).toBeNull();
    expect(expired).toHaveAttribute('data-deadline', 'expired');
    expect(expired.querySelector('[data-planned-visit]')).toBeNull();
  });

  it('confirme avant de retirer la visite et restitue le halo sans toucher aux prescriptions', async ({ onTestFinished }) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    onTestFinished(() => { vi.useRealTimers(); });
    vi.setSystemTime(new Date('2026-08-31T12:00:00Z'));
    const user = userEvent.setup();
    const rows = [...visits];
    const { client, rpc } = createClient([{ ...findings[0], finding_type: 'prescription' }], [], certificates, [], providers, rows);
    render(<FleetCertificatesPage client={client as never} roles={['armement']} showFleetRegistry />);
    const timeline = within(await screen.findByRole('region', { name: 'Calendrier des Visites' }));
    fireEvent.click(timeline.getByRole('button', { name: 'Par navire' }));
    const marker = () => timeline.getByRole('button', { name: /Franc-Bord/ });
    await timeline.findByRole('button', { name: /Franc-Bord.*Visite planifiée/ });
    expect(marker().querySelector('[data-deadline-halo="planned"]')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Visites prestataires' }));
    const cancel = { name: /Annuler la visite de Certificat de Franc-Bord/ };
    await user.click(await screen.findByRole('button', cancel));
    const confirmation = { name: 'Annuler la visite ?' };
    const dialog = screen.getByRole('dialog', confirmation);
    expect(dialog).toHaveTextContent('GOURY');
    // AppDialog transfers focus on the next animation frame. Send Escape to the open dialog.
    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
    await user.keyboard('{Escape}');
    expect(dialog).not.toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalledWith('cancel_fleet_certificate_visit', expect.anything());
    await user.click(await screen.findByRole('button', cancel));
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'FLEET_CERTIFICATE_VISIT_CONFLICT' } });
    const submit = { name: 'Confirmer l’annulation' };
    await user.click(screen.getByRole('button', submit));
    expect(within(screen.getByRole('dialog', confirmation)).getByRole('alert')).toHaveTextContent('Cette visite a changé');
    await user.click(screen.getByRole('button', { name: 'Conserver la visite' }));
    await user.click(await screen.findByRole('button', cancel));
    rows.length = 0;
    rpc.mockResolvedValueOnce({ data: 301, error: null });
    await user.click(screen.getByRole('button', submit));
    expect(rpc).toHaveBeenLastCalledWith('cancel_fleet_certificate_visit', {
      p_visit_id: 301, p_expected_updated_at: visits[0].updated_at,
    });
    expect(await screen.findByText('Aucune visite prestataire programmée.')).toBeInTheDocument();
    await user.click(within(screen.getByRole('dialog', { name: 'Visites prestataires' })).getByRole('button', { name: 'Fermer' }));
    expect(marker().querySelector('[data-planned-visit]')).toBeNull();
    expect(marker().querySelector('[data-deadline-halo="renew_due"]')).toBeInTheDocument();
    expect(marker().querySelector('[data-open-prescription]')).toBeInTheDocument();
  });

  it('réunit les navires et leurs catégories dans un seul arbre et limite la frise au navire choisi', async () => {
    const user = userEvent.setup();
    const { client } = createClient(findings, [], certificates.map(row => ({ ...row, expires_on: fleetCertificateTimelineToday() })));
    render(<FleetCertificatesPage client={client as never} roles={['direction']} showFleetRegistry />);
    const library = within(await screen.findByRole('region', { name: 'Navires et documents' }));
    const calendar = screen.getByRole('region', { name: 'Calendrier des Visites' });
    const controls = within(calendar);

    await library.findByRole('button', { name: "Fiche navire : L'ILE DE FRANCE" });
    expect(screen.queryByRole('complementary', { name: 'Référentiel des actifs' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /^(Navires|Documents)$/ })).not.toBeInTheDocument();
    expect(screen.getByRole('tree')).toBe(library.getByRole('tree'));
    expect(library.getAllByRole('treeitem', { name: /^Navire / }).map(item => item.getAttribute('aria-label')))
      .toEqual(['Navire GOURY', 'Navire SUROIT', "Navire L'ILE DE FRANCE"]);
    await user.click(library.getByRole('button', { name: 'Tout déplier' }));
    expect(library.getByRole('button', { name: 'Prévisualiser Certificat extincteurs' })).toBeVisible();
    await user.click(library.getByRole('button', { name: /^GOURY/ }));
    const goury = library.getByRole('treeitem', { name: 'Navire GOURY' });
    expect(goury).toHaveAttribute('aria-expanded', 'true');
    expect(within(goury).getByRole('treeitem', { name: /Centre de Sécurité des Navires/ })).toBeVisible();
    expect(library.getByRole('treeitem', { name: 'Navire SUROIT' })).toHaveAttribute('aria-expanded', 'false');
    expect(library.queryByRole('button', { name: 'Prévisualiser Certificat extincteurs' })).not.toBeInTheDocument();
    expect(controls.getByRole('button', { name: 'Réduire' })).toHaveAttribute('aria-expanded', 'true');
    expect(controls.getByRole('button', { name: 'GOURY' })).toHaveAttribute('aria-pressed', 'true');
    expect(controls.getByRole('button', { name: /Franc-Bord/ })).toBeVisible();
    expect(calendar.querySelectorAll('[data-timeline-track]')).toHaveLength(1);
    expect(calendar).not.toHaveTextContent('SUROIT');

    await user.click(controls.getByRole('button', { name: 'Réduire' }));
    expect(controls.getByRole('button', { name: 'Déployer' })).toHaveAttribute('aria-expanded', 'false');
    await user.click(library.getByRole('button', { name: /^GOURY/ }));
    expect(controls.getByRole('button', { name: 'GOURY' })).toBeVisible();
    await user.click(library.getByRole('button', { name: /^L'ILE DE FRANCE/ }));
    expect(library.getByRole('treeitem', { name: 'Navire GOURY' })).toHaveAttribute('aria-expanded', 'false');
    expect(library.getByRole('treeitem', { name: "Navire L'ILE DE FRANCE" })).toHaveTextContent(/Aucun document/);
    expect(controls.getByRole('button', { name: "L'ILE DE FRANCE" })).toHaveAttribute('aria-pressed', 'true');
    expect(controls.getByText(/Aucune échéance datée/)).toBeVisible();
    expect(controls.getByRole('button', { name: 'Exporter PNG' })).toBeDisabled();
    expect(calendar.querySelectorAll('[data-icon]')).toHaveLength(0);

    await user.click(library.getByRole('button', { name: 'Toute la flotte' }));
    expect(calendar).toHaveAttribute('data-summary', 'true');
    expect(controls.getByRole('button', { name: 'Par navire' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('conserve les échéances du navire et distingue la catégorie, ses enfants et le document choisi dans la frise', async () => {
    const user = userEvent.setup();
    const portable = { ...certificates[1], id: 44, category_key: '06-1-extincteurs-portatifs',
      category_label: '06.1 - Extincteurs portatifs', title: 'Contrôle portatif', document_title: 'Contrôle portatif' };
    const raft = { ...certificates[1], id: 45, category_key: '07-lsa', category_label: '07 - LSA',
      title: 'Radeau de survie', document_title: 'Radeau de survie' };
    const rows = [...certificates, portable, raft].map(row => ({ ...row, expires_on: fleetCertificateTimelineToday() }));
    const { client } = createClient([], [], rows);
    render(<FleetCertificatesPage client={client as never} roles={['direction']} showFleetRegistry />);
    const library = within(await screen.findByRole('region', { name: 'Navires et documents' }));
    const calendar = screen.getByRole('region', { name: 'Calendrier des Visites' });
    const controls = within(calendar);
    const expectMarkers = (...selected: string[]) => {
      expect(calendar.querySelectorAll('[data-icon]')).toHaveLength(3);
      for (const title of [certificates[1].document_title, portable.document_title, raft.document_title]) {
        const marker = controls.getByRole('button', { name: new RegExp('^' + title) });
        expect(marker).toBeVisible();
        expect(marker).toHaveAttribute('aria-pressed', String(selected.includes(title)));
        expect(marker.querySelectorAll('[data-marker-highlight]')).toHaveLength(selected.includes(title) ? 1 : 0);
      }
    };

    await user.click(await library.findByRole('button', { name: /^SUROIT/ }));
    expectMarkers();
    await user.click(library.getByRole('button', { name: /^06 - Incendie/ }));
    expectMarkers('Certificat extincteurs', 'Contrôle portatif');
    await user.click(library.getByRole('button', { name: 'Prévisualiser Certificat extincteurs' }));
    expectMarkers('Certificat extincteurs');
    await user.click(controls.getByRole('button', { name: /^Radeau de survie/ }));
    expectMarkers('Radeau de survie');
    expect(controls.getByRole('button', { name: 'SUROIT' })).toHaveAttribute('aria-pressed', 'true');
    expect(library.getByRole('treeitem', { name: 'Navire SUROIT' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('permet de consulter la fiche navire sans perdre la sélection ni la prévisualisation', async () => {
    const user = userEvent.setup();
    const { client } = createClient();
    render(<FleetCertificatesPage client={client as never} roles={['direction']} showFleetRegistry />);
    const library = within(await screen.findByRole('region', { name: 'Navires et documents' }));
    await library.findByRole('button', { name: 'Fiche navire : GOURY' });
    await user.click(library.getByRole('button', { name: /^GOURY/ }));
    await user.click(library.getByRole('checkbox', { name: 'Sélectionner la liste' }));
    expect(library.getByRole('button', { name: 'Télécharger (1)' })).toBeEnabled();
    await user.click(library.getByRole('button', { name: /^02 - Centre de Sécurité des Navires/ }));
    await user.click(library.getByRole('button', { name: 'Prévisualiser Certificat de Franc-Bord' }));
    const preview = within(screen.getByRole('heading', { name: 'Prévisualisation' }).closest('section')!);
    expect(await preview.findByTitle('Aperçu de Certificat de Franc-Bord')).toHaveAttribute('href', 'https://signed.test/document');
    expect(preview.queryByRole('button', { name: /Télécharger|Modifier/ })).toBeNull();
    expect(preview.getByRole('link', { name: /dans un nouvel onglet/ })).toHaveAttribute('rel', 'noopener noreferrer');

    await user.click(library.getByRole('button', { name: 'Fiche navire : GOURY' }));
    const profile = within(await screen.findByRole('dialog', { name: 'GOURY' }));
    expect(profile.getByRole('tab', { name: 'Vue d’ensemble' })).toHaveAttribute('aria-selected', 'true');
    await user.click(profile.getByRole('button', { name: 'Fermer' }));
    expect(library.getByRole('checkbox', { name: 'Sélectionner Certificat de Franc-Bord' })).toBeChecked();
    expect(preview.getByTitle('Aperçu de Certificat de Franc-Bord')).toBeVisible();
    await user.click(library.getByRole('button', { name: /^SUROIT/ }));
    expect(preview.queryByTitle('Aperçu de Certificat de Franc-Bord')).not.toBeInTheDocument();
    expect(library.getByRole('treeitem', { name: 'Catégorie 06 - Incendie' })).toBeVisible();
  });

  it('recherche dans les fiches et les documents avec un seul champ, puis ne garde que les documents échus', async () => {
    const user = userEvent.setup();
    const { client } = createClient(findings, [], [
      { ...certificates[0], expires_on: '2099-12-31' }, { ...certificates[1], expires_on: '2000-01-01' },
    ]);
    render(<FleetCertificatesPage client={client as never} roles={['direction']} showFleetRegistry />);
    const library = within(await screen.findByRole('region', { name: 'Navires et documents' }));
    await library.findByRole('button', { name: "Fiche navire : L'ILE DE FRANCE" });
    const search = library.getByRole('searchbox', { name: 'Rechercher un navire ou un document' });
    expect(library.queryByLabelText('Rechercher un actif')).not.toBeInTheDocument();
    expect(library.queryByLabelText('Rechercher dans la bibliothèque documentaire')).not.toBeInTheDocument();
    await user.type(search, 'idf');
    expect(library.getByRole('treeitem', { name: /^Navire / })).toHaveAccessibleName("Navire L'ILE DE FRANCE");
    await user.clear(search);
    await user.type(search, 'franc-bord');
    expect(library.getByRole('treeitem', { name: /^Navire / })).toHaveAccessibleName('Navire GOURY');
    expect(library.getByRole('button', { name: 'Prévisualiser Certificat de Franc-Bord' })).toBeVisible();
    await user.clear(search);
    await user.click(library.getByRole('button', { name: 'Échus' }));
    expect(library.getByRole('treeitem', { name: /^Navire / })).toHaveAccessibleName('Navire SUROIT');
    expect(library.getByRole('button', { name: 'Prévisualiser Certificat extincteurs' })).toBeVisible();
    await user.click(library.getByRole('button', { name: 'Tous' }));
    expect(library.getAllByRole('treeitem', { name: /^Navire / })).toHaveLength(3);
  });

  it('synchronise le choix d’une ligne de la frise au clavier ou à la souris avec le filtre navire', async () => {
    const user = userEvent.setup();
    const { client } = createClient();
    render(<FleetCertificatesPage client={client as never} roles={['direction']} unified />);
    const selector = await screen.findByRole('combobox', { name: 'Périmètre navire' });
    const calendar = screen.getByRole('region', { name: 'Calendrier des Visites' });
    const controls = within(calendar);

    await user.click(controls.getByRole('button', { name: 'Par navire' }));
    const goury = controls.getByRole('button', { name: 'GOURY' });
    goury.focus();
    await user.keyboard('{Enter}');
    expect(selector).toHaveValue('GOURY');
    expect(goury).toHaveFocus();
    expect(calendar.querySelectorAll('[data-timeline-track]')).toHaveLength(1);
    await user.click(controls.getByRole('button', { name: 'Réduire' }));
    await user.selectOptions(selector, 'SUROIT');
    expect(controls.getByRole('button', { name: 'SUROIT' })).toHaveAttribute('aria-pressed', 'true');
    expect(calendar).not.toHaveTextContent('GOURY');
    await user.selectOptions(selector, '');
    expect(calendar).toHaveAttribute('data-summary', 'true');

    await user.click(controls.getByRole('button', { name: 'Par navire' }));
    const row = controls.getByRole('button', { name: 'SUROIT' }).closest('[data-timeline-track]')!;
    fireEvent.click(row.querySelector('[data-track-background]')!);
    expect(selector).toHaveValue('SUROIT');
    expect(calendar.querySelectorAll('[data-timeline-track]')).toHaveLength(1);
    expect(controls.getByRole('button', { name: 'Réduire' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('affiche les catégories repliées au premier clic sur un navire dans Documents', async () => {
    const user = userEvent.setup();
    const { client } = createClient();
    render(<FleetCertificatesPage client={client as never} roles={['direction']} unified />);

    const library = within((await screen.findByRole('heading', { name: 'Documents' })).closest('section')!);
    const vessel = library.getByRole('treeitem', { name: 'Navire GOURY' });
    expect(vessel).toHaveAttribute('aria-expanded', 'false');
    await user.click(within(vessel).getByRole('button', { name: /^GOURY/ }));

    expect(library.getByRole('combobox', { name: 'Périmètre navire' })).toHaveValue('GOURY');
    const calendar = within(screen.getByRole('region', { name: 'Calendrier des Visites' }));
    expect(calendar.getByRole('button', { name: 'GOURY' })).toHaveAttribute('aria-pressed', 'true');
    expect(calendar.queryByRole('button', { name: 'SUROIT' })).not.toBeInTheDocument();
    const category = library.getByRole('treeitem', { name: 'Catégorie 02 - Centre de Sécurité des Navires' });
    expect(category).toHaveAttribute('aria-expanded', 'false');
    expect(library.queryByRole('treeitem', { name: 'Navire SUROIT' })).not.toBeInTheDocument();
    expect(library.queryByRole('button', { name: 'Prévisualiser Certificat de Franc-Bord' })).not.toBeInTheDocument();
    await user.click(within(category).getByRole('button', { name: /Centre de Sécurité des Navires.*document/ }));
    expect(library.getByRole('button', { name: 'Prévisualiser Certificat de Franc-Bord' })).toBeVisible();
  });

  it('replie les catégories au changement de navire après Tout déplier', async () => {
    const user = userEvent.setup();
    const lsa = { ...certificates[1], id: 44, category_key: '07-1-radeaux-hru',
      category_label: '07.1 - Radeaux / HRU', title: 'Radeau de survie', document_title: 'Radeau de survie' };
    const { client } = createClient(findings, undefined, [...certificates, lsa]);
    render(<FleetCertificatesPage client={client as never} roles={['direction']} unified />);

    const library = within((await screen.findByRole('heading', { name: 'Documents' })).closest('section')!);
    expect(library.getByRole('treeitem', { name: 'Navire GOURY' })).toHaveAttribute('aria-expanded', 'false');
    expect(library.getByRole('treeitem', { name: 'Navire SUROIT' })).toHaveAttribute('aria-expanded', 'false');
    await user.click(library.getByRole('button', { name: 'Tout déplier' }));
    expect(library.getByRole('button', { name: 'Prévisualiser Radeau de survie' })).toBeVisible();

    await user.selectOptions(library.getByRole('combobox', { name: 'Périmètre navire' }), 'SUROIT');
    const lsaCategory = library.getByRole('treeitem', { name: 'Catégorie 07 - LSA' });
    const fireCategory = library.getByRole('treeitem', { name: 'Catégorie 06 - Incendie' });
    expect(lsaCategory).toHaveAttribute('aria-expanded', 'false');
    expect(fireCategory).toHaveAttribute('aria-expanded', 'false');
    expect(library.queryByRole('treeitem', { name: 'Catégorie 08 - Levage' })).not.toBeInTheDocument();

    await user.click(within(lsaCategory).getByRole('button', { name: /^07 - LSA/ }));
    const child = within(lsaCategory).getByRole('treeitem', { name: 'Sous-catégorie 07.1 - Radeaux / HRU' });
    expect(child).toHaveAttribute('aria-expanded', 'false');
    expect(within(lsaCategory).queryByRole('treeitem', { name: 'Sous-catégorie 07.3 - Combinaison de survie' })).not.toBeInTheDocument();
    await user.click(within(child).getByRole('button', { name: /^07\.1 - Radeaux/ }));
    expect(within(child).getByRole('button', { name: 'Prévisualiser Radeau de survie' })).toBeVisible();
  });

  it('révèle les seuls résultats filtrés et replie les catégories après effacement', async () => {
    const user = userEvent.setup();
    const lsa = { ...certificates[1], id: 44, category_key: '07-1-radeaux-hru',
      category_label: '07.1 - Radeaux / HRU', title: 'Radeau de survie', document_title: 'Radeau de survie' };
    const { client } = createClient(findings, undefined, [...certificates, lsa]);
    render(<FleetCertificatesPage client={client as never} roles={['direction']} unified />);

    const library = within((await screen.findByRole('heading', { name: 'Documents' })).closest('section')!);
    await user.selectOptions(library.getByRole('combobox', { name: 'Périmètre navire' }), 'SUROIT');
    await user.click(library.getByText('Filtrer les documents', { exact: true }));
    const query = library.getByRole('textbox', { name: 'Rechercher dans la bibliothèque documentaire' });
    await user.type(query, 'radeau');
    expect(library.getByRole('treeitem', { name: 'Catégorie 07 - LSA' })).toHaveAttribute('aria-expanded', 'true');
    expect(library.getByRole('treeitem', { name: 'Sous-catégorie 07.1 - Radeaux / HRU' })).toHaveAttribute('aria-expanded', 'true');
    expect(library.getByRole('button', { name: 'Prévisualiser Radeau de survie' })).toBeVisible();
    expect(library.queryByRole('treeitem', { name: 'Catégorie 06 - Incendie' })).not.toBeInTheDocument();

    await user.clear(query);
    expect(library.getByRole('treeitem', { name: 'Catégorie 07 - LSA' })).toHaveAttribute('aria-expanded', 'false');
    expect(library.getByRole('treeitem', { name: 'Catégorie 06 - Incendie' })).toHaveAttribute('aria-expanded', 'false');
    await user.selectOptions(library.getByRole('combobox', { name: 'Périmètre navire' }), '');
    await user.click(library.getByRole('button', { name: 'Avec actions' }));
    expect(library.getByRole('button', { name: 'Prévisualiser Certificat de Franc-Bord' })).toBeVisible();
    expect(library.queryByRole('treeitem', { name: 'Navire SUROIT' })).not.toBeInTheDocument();
    await user.click(library.getByRole('button', { name: 'Tous' }));
    expect(library.getByRole('treeitem', { name: 'Navire GOURY' })).toHaveAttribute('aria-expanded', 'false');
    expect(library.getByRole('treeitem', { name: 'Navire SUROIT' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('ouvre le document d’un lien directement dans l’aperçu en gardant les catégories repliées', async () => {
    const { client } = createClient();
    render(<FleetCertificatesPage client={client as never} roles={['direction']} unified />, '/modules/certificates?certificate=42');

    expect(await screen.findByTitle('Aperçu de Certificat de Franc-Bord')).toHaveAttribute('href', 'https://signed.test/document');
    const library = within(screen.getByRole('heading', { name: 'Documents' }).closest('section')!);
    expect(library.getByRole('treeitem', { name: 'Catégorie 02 - Centre de Sécurité des Navires' })).toHaveAttribute('aria-expanded', 'false');
    expect(library.queryByRole('button', { name: 'Prévisualiser Certificat de Franc-Bord' })).not.toBeInTheDocument();
  });

  it('scopes the document library and prefill without opening or reading the fleet registry', async () => {
    const user = userEvent.setup(); const { client } = createClient();
    render(<FleetCertificatesPage client={client as never} roles={['direction']} unified />);

    const selector = await screen.findByRole('combobox', { name: 'Périmètre navire' });
    await user.selectOptions(selector, 'GOURY');
    expect(screen.getByRole('heading', { name: 'Calendrier des Visites' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Prévisualisation' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Référentiel des navires' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Navires et documents' })).not.toBeInTheDocument();
    expect(client.from).not.toHaveBeenCalledWith('vessels');
    const library = screen.getByRole('heading', { name: 'Documents' }).closest('section')!;
    expect(within(library).queryByText('Certificat extincteurs')).not.toBeInTheDocument();
    const category = within(library).getByRole('treeitem', { name: 'Catégorie 02 - Centre de Sécurité des Navires' });
    expect(category).toHaveAttribute('aria-expanded', 'false');
    await user.click(within(category).getByRole('button', { name: /Centre de Sécurité des Navires.*document/ }));
    await user.click(within(library).getByRole('button', { name: 'Prévisualiser Certificat de Franc-Bord' }));
    expect(await screen.findByTitle('Aperçu de Certificat de Franc-Bord')).toHaveAttribute('href', 'https://signed.test/document');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(within(library).getByRole('button', { name: 'Ajouter un document dans 02 - Centre de Sécurité des Navires' }));
    const add = within(screen.getByRole('dialog', { name: 'Ajouter un document' }));
    expect(add.getByRole('combobox', { name: 'Navire' })).toHaveValue('1');
    expect(add.getByRole('combobox', { name: 'Catégorie' })).toHaveValue('02-securite');
    await user.click(add.getByRole('button', { name: 'Annuler' }));
    expect(within(library).queryByRole('treeitem', { name: 'Catégorie 08 - Levage' })).not.toBeInTheDocument();
    const ribbon = within(screen.getByRole('navigation', { name: 'Menu des certificats flotte' }));
    await user.click(ribbon.getByRole('button', { name: 'Ajouter un document' }));
    const categorySelect = within(screen.getByRole('dialog', { name: 'Ajouter un document' })).getByRole('combobox', { name: 'Catégorie' });
    await user.selectOptions(categorySelect, '08-1-grue');
    expect(categorySelect).toHaveValue('08-1-grue');
  });

  it('opens a prescription from the document and requires a comment with optional treatment proof', async () => {
    const user = userEvent.setup(); const { attachmentInsert, client, rpc } = createClient();
    render(<FleetCertificatesPage client={client as never} roles={['direction']} unified />);

    await user.selectOptions(await screen.findByRole('combobox', { name: 'Périmètre navire' }), 'GOURY');
    const category = screen.getByRole('treeitem', { name: 'Catégorie 02 - Centre de Sécurité des Navires' });
    await user.click(within(category).getByRole('button', { name: /Centre de Sécurité des Navires.*document/ }));
    const documentButton = screen.getByRole('button', { name: 'Prévisualiser Certificat de Franc-Bord' });
    expect(documentButton).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('region', { name: 'Prescriptions de Certificat de Franc-Bord' })).not.toBeInTheDocument();
    await user.click(documentButton);
    expect(documentButton).toHaveAttribute('aria-expanded', 'true');
    expect(await screen.findByTitle('Aperçu de Certificat de Franc-Bord')).toBeInTheDocument();
    const prescriptions = screen.getByRole('region', { name: 'Prescriptions de Certificat de Franc-Bord' });
    await user.click(within(prescriptions).getByRole('button', { name: /Corrosion du support bâbord/ }));
    const treatment = within(screen.getByRole('dialog', { name: 'Prescriptions' }));
    await user.click(treatment.getByRole('button', { name: 'Commentaires' }));
    const comments = within(screen.getByRole('dialog', { name: 'Commentaires' }));
    const save = comments.getByRole('button', { name: 'Ajouter le commentaire' });
    expect(save).toBeDisabled();
    await user.type(comments.getByRole('textbox', { name: 'Commentaire' }), 'Les réparations ont été contrôlées.');
    await user.upload(comments.getByLabelText('Photos ou fichiers facultatifs'), new File(['preuve'], 'controle.pdf', { type: 'application/pdf' }));
    await user.click(save);

    await waitFor(() => expect(rpc).toHaveBeenCalledWith('save_fleet_certificate_finding_followup', {
      p_finding_id: 81, p_progress: 60, p_note: 'Les réparations ont été contrôlées.',
    }));
    expect(attachmentInsert).toHaveBeenCalledWith(expect.objectContaining({ finding_id: 81, attachment_kind: 'treatment', original_file_name: 'controle.pdf' }));
    expect(await screen.findByText('Suivi ajouté à l’historique.')).toBeInTheDocument();
    expect(screen.getByTitle('Aperçu de Certificat de Franc-Bord')).toBeInTheDocument();
  });

  it('opens the exact linked certificate preview and reacts to another certificate link', async () => {
    const user = userEvent.setup();
    const { client } = createClient();
    render(<><Link to="?certificate=42">Ouvrir le Franc-Bord</Link><FleetCertificatesPage client={client as never} roles={['direction']} /></>, '/modules/certificates?certificate=43');

    expect(await screen.findByRole('region', { name: 'Aperçu de Certificat extincteurs' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Aperçu du document' })).toHaveAttribute('aria-selected', 'true');
    await user.click(screen.getByRole('link', { name: 'Ouvrir le Franc-Bord' }));
    expect(await screen.findByRole('region', { name: 'Aperçu de Certificat de Franc-Bord' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Aperçu de Certificat extincteurs' })).not.toBeInTheDocument();
  });

  it('does not select a certificate absent from the authorized records', async () => {
    const { client } = createClient();
    render(<FleetCertificatesPage client={client as never} roles={['capitaine']} />, '/modules/certificates?certificate=999');

    await screen.findByText('2 document(s) affiché(s) · 0 sélectionné(s)');
    expect(screen.getByRole('heading', { name: 'Écarts & actions flotte' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Pilotage du traitement' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('region', { name: /^Aperçu de/ })).not.toBeInTheDocument();
  });

  it('sorts numbered finding titles in natural numeric order', () => {
    const sorted = [
      { title: '2. Relevés périodiques' },
      { title: '4. Ligne de mouillage' },
      { title: '3. Registre des procès verbaux' },
    ].sort(compareFleetFindingTitles);

    expect(sorted.map((finding) => finding.title)).toEqual([
      '2. Relevés périodiques',
      '3. Registre des procès verbaux',
      '4. Ligne de mouillage',
    ]);
  });

  it('sorts non-numbered finding titles alphabetically', () => {
    const sorted = [
      { title: 'Zinc à contrôler' },
      { title: 'Ancre de secours' },
      { title: 'Éclairage de pont' },
    ].sort(compareFleetFindingTitles);

    expect(sorted.map((finding) => finding.title)).toEqual([
      'Ancre de secours',
      'Éclairage de pont',
      'Zinc à contrôler',
    ]);
  });

  it('keeps the oldest due year and natural object order inside the same finding type', () => {
    const sorted = [
      { findingType: 'prescription' as const, treatmentDueOn: '2026-09-30', title: '2. Pompe de cale mécanique' },
      { findingType: 'prescription' as const, treatmentDueOn: '2025-04-24', title: '4. Ligne de mouillage (X1) - Dotation PV VMS' },
      { findingType: 'prescription' as const, treatmentDueOn: '2025-04-24', title: '1. Document unique de prévention' },
      { findingType: 'prescription' as const, treatmentDueOn: '2026-09-30', title: '1. Pompe de cale à bras' },
      { findingType: 'prescription' as const, treatmentDueOn: '2025-05-16', title: '5. TOILETTE' },
      { findingType: 'prescription' as const, treatmentDueOn: '2025-04-24', title: '2. Relevés périodiques des isolements' },
      { findingType: 'prescription' as const, treatmentDueOn: '2025-04-24', title: '3. Registre des procès verbaux de visite' },
      { findingType: 'prescription' as const, treatmentDueOn: '', title: '0. Absence de date' },
    ].sort(compareFleetFindingsByTypeDueYearAndTitle);

    expect(sorted.map((finding) => finding.title)).toEqual([
      '1. Document unique de prévention',
      '2. Relevés périodiques des isolements',
      '3. Registre des procès verbaux de visite',
      '4. Ligne de mouillage (X1) - Dotation PV VMS',
      '5. TOILETTE',
      '1. Pompe de cale à bras',
      '2. Pompe de cale mécanique',
      '0. Absence de date',
    ]);
  });

  it('sorts findings by type before due year and object', () => {
    const sorted = [
      { findingType: 'prescription' as const, treatmentDueOn: '2024-01-01', title: '1. Prescription' },
      { findingType: 'observation' as const, treatmentDueOn: '2026-01-01', title: '2. Observation récente' },
      { findingType: 'major_non_conformity' as const, treatmentDueOn: '2027-01-01', title: '1. Non-conformité majeure' },
      { findingType: 'remark' as const, treatmentDueOn: '2028-01-01', title: '1. Remarque' },
      { findingType: 'observation' as const, treatmentDueOn: '2025-01-01', title: '1. Observation ancienne' },
    ].sort(compareFleetFindingsByTypeDueYearAndTitle);

    expect(sorted.map((finding) => finding.title)).toEqual([
      '1. Non-conformité majeure',
      '1. Remarque',
      '1. Observation ancienne',
      '2. Observation récente',
      '1. Prescription',
    ]);
  });

  it('keeps the type order in the grouped fleet view', async () => {
    const { client } = createClient([
      { ...findings[0], id: 82, reference: 'EC-2026-0022', finding_type: 'prescription', title: '2. Prescription', treatment_due_on: '2024-09-30' },
      { ...findings[0], id: 84, reference: 'EC-2026-0024', finding_type: 'observation', title: '4. Observation', treatment_due_on: '2025-08-06' },
      { ...findings[0], id: 83, reference: 'EC-2026-0023', finding_type: 'remark', title: '3. Remarque', treatment_due_on: '2026-12-31' },
    ]);
    render(<FleetCertificatesPage client={client as never} roles={['direction']} />);

    const list = (await screen.findByRole('button', { name: /4\. Observation/ }))
      .closest('.fcx-global-finding-list') as HTMLElement;
    expect(within(list).getAllByRole('button').map((button) => button.querySelector('b')?.textContent)).toEqual([
      '3. Remarque',
      '4. Observation',
      '2. Prescription',
    ]);
  });

  it('excludes departed personnel from the responsible options', async () => {
    const user = userEvent.setup();
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' }).format(new Date());
    const { client } = createClient(findings, [
      { id: 9301, first_name: 'Alice', last_name: 'ACTUELLE', function_label: 'Capitaine', departed_on: null, active: true },
      { id: 9302, first_name: 'David', last_name: 'PARTI', function_label: 'Capitaine', departed_on: '2000-01-01', active: true },
      { id: 9303, first_name: 'Fanny', last_name: 'FUTURE', function_label: 'Matelot', departed_on: '2999-12-31', active: true },
      { id: 9304, first_name: 'Inès', last_name: 'INACTIVE', function_label: 'Matelot', departed_on: null, active: false },
      { id: 9305, first_name: 'Théo', last_name: 'AUJOURDHUI', function_label: 'Matelot', departed_on: today, active: true },
    ]);
    render(<FleetCertificatesPage client={client as never} roles={['direction']} />);
    const library = (await screen.findByRole('heading', { name: 'Bibliothèque documentaire' })).closest('section')!;
    await user.click(within(library).getByRole('button', { name: /GOURY/ }));
    await user.click(within(library).getByRole('button', { name: /02 - Centre de Sécurité des Navires/ }));
    await user.click(within(library).getByRole('button', { name: 'Prévisualiser Certificat de Franc-Bord' }));
    await user.click(screen.getByRole('tab', { name: 'Pilotage du traitement' }));
    await user.click(screen.getByRole('button', { name: 'Nouvel écart' }));

    const responsible = within(screen.getByRole('dialog', { name: 'Déclarer un écart' }))
      .getByRole('combobox', { name: 'Responsable' });
    expect(within(responsible).getByRole('option', { name: /Alice ACTUELLE/ })).toBeInTheDocument();
    expect(within(responsible).getByRole('option', { name: /Fanny FUTURE/ })).toBeInTheDocument();
    expect(within(responsible).getByRole('option', { name: /Théo AUJOURDHUI/ })).toBeInTheDocument();
    expect(within(responsible).queryByRole('option', { name: /David PARTI/ })).not.toBeInTheDocument();
    expect(within(responsible).queryByRole('option', { name: /Inès INACTIVE/ })).not.toBeInTheDocument();
  });

  it('modifie les créneaux de la visite existante et revient à la fenêtre Visites prestataires', async () => {
    const user = userEvent.setup();
    const { client, rpc } = createClient();
    render(<FleetCertificatesPage client={client as never} roles={['armement']} showFleetRegistry />);
    await user.click(await screen.findByRole('button', { name: 'Visites prestataires' }));
    const edit = { name: /Modifier la visite de Certificat de Franc-Bord/ };
    await user.click(await screen.findByRole('button', edit));
    const form = within(await screen.findByRole('dialog', { name: 'Modifier une visite prestataire' }));
    expect(form.getByRole('combobox', { name: 'Lieu de visite' })).toHaveValue('Le Havre');
    expect(form.getByRole('combobox', { name: 'Prestataire' })).toHaveValue('8');
    expect(form.getByRole('combobox', { name: 'Spécialité' })).toHaveValue('801');
    expect(form.getByRole('combobox', { name: 'Contact' })).toHaveValue('811');
    const start = form.getByLabelText('Début de l’intervention');
    expect(start).toHaveValue('2026-09-01T09:00');
    fireEvent.change(start, { target: { value: '2026-12-25T09:00' } });
    expect(form.getByLabelText('Fin de l’intervention')).toHaveValue('2026-12-25T11:00');
    await user.click(form.getByRole('button', { name: 'Ajouter un prestataire' }));
    await user.selectOptions(form.getAllByRole('combobox', { name: 'Prestataire' })[1], '8');
    await user.selectOptions(form.getAllByRole('combobox', { name: 'Spécialité' })[1], '802');
    fireEvent.change(form.getAllByLabelText('Début de l’intervention')[1], { target: { value: '2026-12-25T11:00' } });
    fireEvent.change(form.getByRole('textbox', { name: 'Notes' }), { target: { value: 'Accès quai' } });
    rpc.mockResolvedValueOnce({ data: 301, error: null });
    await user.click(form.getByRole('button', { name: 'Enregistrer les modifications' }));
    expect(rpc).toHaveBeenCalledWith('update_fleet_certificate_visit', expect.objectContaining({
      p_visit_id: 301, p_expected_updated_at: visits[0].updated_at, p_certificate_id: 42,
      p_scheduled_start: '2026-12-25T08:00:00.000Z', p_scheduled_end: '2026-12-25T12:00:00.000Z',
      p_notes: 'Accès quai', p_location: 'Le Havre', p_purpose: 'Visite du certificat',
      p_assignments: [
        expect.objectContaining({ providerId: 8, specialtyId: 801, contactId: 811 }),
        expect.objectContaining({ providerId: 8, specialtyId: 802, scheduledStart: '2026-12-25T10:00:00.000Z' }),
      ],
    }));
    expect(rpc).not.toHaveBeenCalledWith('save_fleet_certificate_visit', expect.anything());
    const calendar = within(await screen.findByRole('dialog', { name: 'Visites prestataires' }));
    expect(calendar.getAllByRole('button', edit)).toHaveLength(1);
  });

  it('signale un prestataire indisponible et conserve les saisies si une modification concurrente échoue', async () => {
    const user = userEvent.setup();
    const { client, rpc } = createClient(findings, [], certificates, [], [{ ...providers[0], id: 9, name: 'DNV' }]);
    render(<FleetCertificatesPage client={client as never} roles={['direction']} />);
    await user.click(await screen.findByRole('tab', { name: 'Visites prestataires' }));
    await user.click(await screen.findByRole('button', { name: /Modifier la visite de Certificat/ }));
    const form = within(await screen.findByRole('dialog', { name: 'Modifier une visite prestataire' }));
    expect(form.getByRole('option', { name: 'SERVAUX · Indisponible' })).toBeDisabled();
    await user.selectOptions(form.getByRole('combobox', { name: 'Prestataire' }), '9');
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'FLEET_CERTIFICATE_VISIT_CONFLICT' } });
    await user.click(form.getByRole('button', { name: 'Enregistrer les modifications' }));
    expect(await form.findByRole('alert')).toHaveTextContent('Une autre personne a modifié cette visite');
    expect(form.getByRole('combobox', { name: 'Prestataire' })).toHaveValue('9');
    await user.click(form.getByRole('button', { name: 'Annuler' }));
    expect(screen.getByText('SERVAUX · Visite Radeaux')).toBeInTheDocument();
  });

  it('groups the library, treatment, deadlines, visits and preview in one workspace', async () => {
    const user = userEvent.setup(); const { client } = createClient();
    render(<FleetCertificatesPage client={client as never} roles={['direction']} />);
    expect(await screen.findByRole('heading', { name: 'Certificats flotte' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /documents échus/ })).not.toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Menu des certificats flotte' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Pilotage du traitement' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Échéances à venir' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Visites prestataires' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Aperçu du document' })).toBeInTheDocument();

    const library = screen.getByRole('heading', { name: 'Bibliothèque documentaire' }).closest('section')!;
    await user.type(within(library).getByRole('textbox', { name: 'Rechercher dans la bibliothèque documentaire' }), 'extincteurs');
    expect(within(library).getByRole('treeitem', { name: 'Navire SUROIT' })).toBeInTheDocument();
    expect(within(library).getByText('Certificat extincteurs')).toBeInTheDocument();
    expect(within(library).queryByText('Certificat de Franc-Bord')).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Échéances à venir' }));
    expect(screen.getByRole('heading', { name: 'Documents à renouveler' })).toBeInTheDocument();
    expect(screen.getAllByText('Certificat extincteurs').length).toBeGreaterThanOrEqual(2);
    await user.click(screen.getByRole('tab', { name: 'Visites prestataires' }));
    expect(screen.getByText('SERVAUX · Visite Radeaux')).toBeInTheDocument();
  });

  it('organizes the document library by vessel, category and document', async () => {
    const user = userEvent.setup(); const { client } = createClient();
    render(<FleetCertificatesPage client={client as never} roles={['direction']} />);
    const library = (await screen.findByRole('heading', { name: 'Bibliothèque documentaire' })).closest('section')!;
    expect(within(library).getByText('Navire', { selector: 'b' })).toBeInTheDocument();
    expect(within(library).getByText('Catégorie', { selector: 'b' })).toBeInTheDocument();
    expect(within(library).getByRole('treeitem', { name: 'Navire GOURY' })).toHaveAttribute('aria-expanded', 'false');
    expect(within(library).queryByRole('treeitem', { name: 'Catégorie 02 - Centre de Sécurité des Navires' })).not.toBeInTheDocument();
    expect(within(library).queryByRole('treeitem', { name: 'Document Certificat de Franc-Bord' })).not.toBeInTheDocument();
    await user.click(within(library).getByRole('button', { name: /GOURY/ }));
    await user.click(within(library).getByRole('button', { name: /02 - Centre de Sécurité des Navires/ }));
    expect(within(library).getByRole('treeitem', { name: 'Document Certificat de Franc-Bord' })).toBeInTheDocument();
    expect(within(library).getByRole('button', { name: 'Programmer une visite pour Certificat de Franc-Bord' })).toBeInTheDocument();
    expect(within(library).getByRole('button', { name: 'Supprimer Certificat de Franc-Bord' })).toBeInTheDocument();
    expect(within(library).getByRole('button', { name: 'Renouveler Certificat de Franc-Bord' })).toBeInTheDocument();
    expect(within(library).getByRole('button', { name: 'Télécharger Certificat de Franc-Bord' })).toBeInTheDocument();
    expect(within(library).queryByRole('button', { name: /Gérer/ })).not.toBeInTheDocument();
    await user.click(within(library).getByRole('checkbox', { name: 'Sélectionner Certificat de Franc-Bord' }));
    expect(within(library).getByRole('button', { name: 'Télécharger (1)' })).toBeEnabled();
    expect(screen.getByRole('navigation', { name: 'Menu des certificats flotte' })).not.toHaveTextContent('Télécharger');
    expect(within(library).getAllByText('1 à traiter').length).toBeGreaterThanOrEqual(3);
    await user.click(within(library).getByRole('button', { name: /Tout déplier/ }));
    expect(within(library).getByRole('treeitem', { name: 'Navire SUROIT' })).toHaveAttribute('aria-expanded', 'true');
    expect(within(library).getByRole('treeitem', { name: 'Catégorie 06 - Incendie' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('opens a document preview from its row and keeps treatment actions in the tabbed workspace', async () => {
    const user = userEvent.setup(); const { client } = createClient();
    render(<FleetCertificatesPage client={client as never} roles={['armement']} />);
    const library = (await screen.findByRole('heading', { name: 'Bibliothèque documentaire' })).closest('section')!;
    await user.click(within(library).getByRole('button', { name: /GOURY/ }));
    await user.click(within(library).getByRole('button', { name: /02 - Centre de Sécurité des Navires/ }));
    await user.click(within(library).getByRole('button', { name: 'Prévisualiser Certificat de Franc-Bord' }));
    expect(screen.getByRole('tab', { name: 'Aperçu du document' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByRole('heading', { name: 'Informations du document' })).toBeInTheDocument();
    expect(screen.getByTitle('Aperçu de Certificat de Franc-Bord')).toHaveAttribute('href', 'https://signed.test/document');
    expect(screen.getByText('15 sept. 2025')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Pilotage du traitement' }));
    expect(screen.getByRole('heading', { name: 'Certificat de Franc-Bord' })).toBeInTheDocument();
    expect(screen.getByText('EC-2026-0012')).toBeInTheDocument();
    expect(screen.getByText('Constat & preuves')).toBeInTheDocument();
    expect(screen.getByText('Suivi du traitement')).toBeInTheDocument();
    expect(screen.getByText('Arthur DEMO')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Générer un rapport' }));
    const reportDialog = screen.getByRole('dialog', { name: 'Générer un rapport' });
    expect(within(reportDialog).getByRole('radio', { name: /^Toute la flotte/ })).toHaveAttribute('aria-checked', 'true');
    expect(within(reportDialog).getByRole('radio', { name: /^Liste des documents/ })).toBeInTheDocument();
    expect(within(reportDialog).getByRole('radio', { name: /^Un navire/ })).toBeInTheDocument();
    expect(within(reportDialog).getByRole('radio', { name: /^Une catégorie/ })).toBeInTheDocument();
    expect(within(reportDialog).getByRole('radio', { name: /^Un document/ })).toBeInTheDocument();
    await user.click(within(reportDialog).getByRole('radio', { name: /^Un écart/ }));
    expect(within(reportDialog).getByRole('combobox', { name: 'Navire' })).toHaveValue('GOURY');
    expect(within(reportDialog).getByRole('combobox', { name: 'Catégorie' })).toHaveValue('02-securite');
    expect(within(reportDialog).getByRole('combobox', { name: 'Document' })).toHaveValue('42');
    expect(within(reportDialog).getByRole('combobox', { name: 'Écart' })).toHaveValue('81');
    expect(within(reportDialog).getByLabelText('Récapitulatif du rapport')).toHaveTextContent('EC-2026-0012');
    expect(within(reportDialog).getByRole('checkbox', { name: /^Liste des documents/ })).toBeChecked();
    expect(within(reportDialog).getByRole('checkbox', { name: /^Liste des écarts/ })).toBeChecked();
    await user.click(within(reportDialog).getByRole('radio', { name: /^Liste des documents/ }));
    expect(within(reportDialog).getByRole('checkbox', { name: /^GOURY/ })).toBeChecked();
    expect(within(reportDialog).getByRole('checkbox', { name: /^SUROIT/ })).toBeChecked();
    await user.click(within(reportDialog).getByRole('checkbox', { name: /^SUROIT/ }));
    expect(within(reportDialog).getByLabelText('Récapitulatif du rapport')).toHaveTextContent('1 navire sélectionné');
    await user.click(within(reportDialog).getByRole('checkbox', { name: /^Liste des écarts/ }));
    expect(within(reportDialog).getByLabelText('Récapitulatif du rapport')).toHaveTextContent('liste des écarts exclue');
    await user.click(within(reportDialog).getByRole('checkbox', { name: /^Liste des documents/ }));
    expect(within(reportDialog).getByRole('button', { name: 'Générer le rapport' })).toBeDisabled();
    expect(within(reportDialog).getByText('Sélectionnez au moins une liste à éditer.')).toBeInTheDocument();
    await user.click(within(reportDialog).getByRole('button', { name: 'Fermer' }));
    await user.click(screen.getByRole('button', { name: 'Nouvel écart' }));
    expect(screen.getByRole('option', { name: 'Findings' })).toHaveValue('finding');
    expect(screen.getByRole('option', { name: 'Observation' })).toHaveValue('observation');
  });

  it('keeps progress as a draft and writes one follow-up only when Ajouter is clicked', async () => {
    const user = userEvent.setup(); const { client, rpc } = createClient();
    render(<FleetCertificatesPage client={client as never} roles={['direction']} />);
    const library = (await screen.findByRole('heading', { name: 'Bibliothèque documentaire' })).closest('section')!;
    await user.click(within(library).getByRole('button', { name: /GOURY/ }));
    await user.click(within(library).getByRole('button', { name: /02 - Centre de Sécurité des Navires/ }));
    await user.click(within(library).getByRole('button', { name: 'Prévisualiser Certificat de Franc-Bord' }));
    await user.click(screen.getByRole('tab', { name: 'Pilotage du traitement' }));

    const slider = screen.getByRole('slider', { name: 'Avancement' });
    expect(slider).toHaveValue('60');
    fireEvent.change(slider, { target: { value: '80' } });

    expect(slider).toHaveValue('80');
    expect(screen.getByText('À enregistrer avec « Ajouter »')).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalledWith('save_fleet_certificate_finding_followup', expect.anything());

    await user.type(screen.getByRole('textbox', { name: 'Note de suivi' }), 'Traitement réalisé à bord');
    await user.click(screen.getByRole('button', { name: 'Ajouter' }));

    expect(rpc.mock.calls.filter(([name]) => name === 'save_fleet_certificate_finding_followup')).toHaveLength(1);
    expect(rpc).toHaveBeenCalledWith('save_fleet_certificate_finding_followup', {
      p_finding_id: 81,
      p_progress: 80,
      p_note: 'Traitement réalisé à bord',
    });
    expect(await screen.findByText('Suivi ajouté à l’historique.')).toBeInTheDocument();
  });

  it('edits an existing finding in place and preserves its history', async () => {
    const user = userEvent.setup(); const { attachmentInsert, client, findingUpdate, findingUpdateEq, storageApi } = createClient();
    render(<FleetCertificatesPage client={client as never} roles={['direction']} />);
    const library = (await screen.findByRole('heading', { name: 'Bibliothèque documentaire' })).closest('section')!;
    await user.click(within(library).getByRole('button', { name: /GOURY/ }));
    await user.click(within(library).getByRole('button', { name: /02 - Centre de Sécurité des Navires/ }));
    await user.click(within(library).getByRole('button', { name: 'Prévisualiser Certificat de Franc-Bord' }));
    await user.click(screen.getByRole('tab', { name: 'Pilotage du traitement' }));

    const detail = screen.getByRole('heading', { name: 'Corrosion du support bâbord' }).closest('aside')!;
    expect(within(detail).getByRole('button', { name: 'Modifier' })).toBeInTheDocument();
    expect(within(detail).getByRole('button', { name: 'Supprimer l’écart' })).toBeInTheDocument();
    await user.click(within(detail).getByRole('button', { name: 'Modifier' }));

    const dialog = screen.getByRole('dialog', { name: 'Modifier l’écart' });
    expect(within(dialog).getByRole('combobox', { name: 'Type' })).toHaveValue('major_non_conformity');
    expect(within(dialog).getByRole('textbox', { name: 'Objet' })).toHaveValue('Corrosion du support bâbord');
    expect(within(dialog).getByRole('textbox', { name: 'Description' })).toHaveValue('Corrosion perforante à reprendre avant validation.');
    const correctiveAction = within(dialog).getByRole('textbox', { name: 'Action corrective' });
    expect(correctiveAction).toHaveTextContent('Remplacer la tôle dégradée puis contrôler la réparation.');
    expect(within(dialog).getByRole('toolbar', { name: 'Mise en forme de l’action corrective' })).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Échéance de traitement')).toHaveValue('2026-08-06');
    expect(within(dialog).getByRole('combobox', { name: 'Responsable' })).toHaveValue('9303');

    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Type' }), 'prescription');
    await user.clear(within(dialog).getByRole('textbox', { name: 'Objet' }));
    await user.type(within(dialog).getByRole('textbox', { name: 'Objet' }), 'Ancre de secours à embarquer');
    correctiveAction.innerHTML = '<p><strong>Commander l’ancre</strong> et contrôler son arrimage.</p>';
    fireEvent.input(correctiveAction);
    const correctiveFile = new File(['preuve'], 'preuve-action.pdf', { type: 'application/pdf' });
    await user.upload(within(dialog).getByLabelText('Pièces jointes de l’action corrective'), correctiveFile);
    expect(within(dialog).getByText('preuve-action.pdf')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer les modifications' }));

    expect(findingUpdate).toHaveBeenCalledWith(expect.objectContaining({
      finding_type: 'prescription',
      title: 'Ancre de secours à embarquer',
      description: 'Corrosion perforante à reprendre avant validation.',
      corrective_action: '<p><strong>Commander l’ancre</strong> et contrôler son arrimage.</p>',
      treatment_due_on: '2026-08-06',
      responsible_person_id: 9303,
      responsible_name: 'Luc MARTIN',
    }));
    expect(findingUpdateEq).toHaveBeenCalledWith('id', 81);
    expect(storageApi.upload).toHaveBeenCalledWith(
      expect.stringMatching(/^1\/GRY\/findings\/81\/treatment\/.+-preuve-action\.pdf$/),
      correctiveFile,
      { contentType: 'application/pdf', upsert: false },
    );
    expect(attachmentInsert).toHaveBeenCalledWith(expect.objectContaining({
      company_id: 1,
      finding_id: 81,
      attachment_kind: 'treatment',
      original_file_name: 'preuve-action.pdf',
    }));
    expect(await screen.findByText('Écart modifié. L’historique est conservé.')).toBeInTheDocument();
    expect(screen.getByText('Arthur DEMO')).toBeInTheDocument();
  });

  it('affiche une ancienne échéance erronée et exige sa correction avant enregistrement', async () => {
    const user = userEvent.setup();
    const { client, rpc } = createClient(undefined, undefined, [{ ...certificates[0], expires_on: '20232-09-15' }]);
    render(<FleetCertificatesPage client={client as never} roles={['direction']} />);
    const library = within((await screen.findByRole('heading', { name: 'Bibliothèque documentaire' })).closest('section')!);
    await user.click(library.getByRole('button', { name: /GOURY/ }));
    await user.click(library.getByRole('button', { name: /02 - Centre de Sécurité des Navires/ }));
    await user.click(library.getByRole('button', { name: 'Modifier Certificat de Franc-Bord' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Modifier les informations' }));
    const expiry = dialog.getByLabelText('Date d’échéance (facultative)');
    expect(dialog.getByRole('alert')).toHaveTextContent('20232-09-15');
    expect(dialog.getByLabelText('Date d’émission')).toHaveAttribute('max', '9999-12-31');
    expect(expiry).toHaveAttribute('min', '2025-09-15');
    expect(expiry).toHaveAttribute('max', '9999-12-31');
    expect(expiry).toBeInvalid();
    await user.click(dialog.getByRole('button', { name: 'Enregistrer' }));
    expect(rpc).not.toHaveBeenCalledWith('update_fleet_certificate_document_metadata', expect.anything());
    fireEvent.change(expiry, { target: { value: '2024-09-15' } });
    expect(dialog.getByRole('alert')).toHaveTextContent('antérieure');
    expect(expiry).toBeInvalid();
    fireEvent.change(expiry, { target: { value: '2032-09-15' } });
    expect(dialog.queryByRole('alert')).toBeNull();
    expect(expiry).toBeValid();
    await user.click(dialog.getByRole('button', { name: 'Enregistrer' }));
    expect(rpc).toHaveBeenCalledWith('update_fleet_certificate_document_metadata', expect.objectContaining({ p_expires_on: '2032-09-15' }));
  });

  it('lets fleet managers edit the selected document information', async () => {
    const user = userEvent.setup(); const { client, rpc } = createClient();
    render(<FleetCertificatesPage client={client as never} roles={['direction']} />);
    const library = (await screen.findByRole('heading', { name: 'Bibliothèque documentaire' })).closest('section')!;
    await user.click(within(library).getByRole('button', { name: /GOURY/ }));
    await user.click(within(library).getByRole('button', { name: /02 - Centre de Sécurité des Navires/ }));
    await user.click(within(library).getByRole('button', { name: 'Prévisualiser Certificat de Franc-Bord' }));
    expect(screen.queryByRole('button', { name: 'Modifier' })).not.toBeInTheDocument();
    await user.click(within(library).getByRole('button', { name: 'Modifier Certificat de Franc-Bord' }));

    const dialog = screen.getByRole('dialog', { name: 'Modifier les informations' });
    expect(within(dialog).getByRole('combobox', { name: 'Navire' })).toHaveValue('1');
    expect(within(dialog).getByRole('combobox', { name: 'Catégorie' })).toHaveValue('02-securite');
    expect(within(dialog).getByLabelText('Nom du document')).toHaveValue('Certificat de Franc-Bord');
    expect(within(dialog).getByLabelText('Date d’émission')).toHaveValue('2025-09-15');
    expect(within(dialog).getByLabelText('Date d’échéance (facultative)')).toHaveValue('2026-09-15');
    expect(within(dialog).getByText('Laissez vide pour une validité illimitée.')).toBeInTheDocument();

    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Navire' }), '4');
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Catégorie' }), '06-incendie');
    await user.clear(within(dialog).getByLabelText('Nom du document'));
    await user.type(within(dialog).getByLabelText('Nom du document'), 'Rapport incendie annuel');
    fireEvent.change(within(dialog).getByLabelText('Date d’émission'), { target: { value: '2026-08-19' } });
    fireEvent.change(within(dialog).getByLabelText('Date d’échéance (facultative)'), { target: { value: '2027-08-19' } });
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    expect(rpc).toHaveBeenCalledWith('update_fleet_certificate_document_metadata', {
      p_certificate_id: 42,
      p_vessel_id: 4,
      p_category_key: '06-incendie',
      p_category_label: '06 - Incendie',
      p_document_title: 'Rapport incendie annuel',
      p_issued_on: '2026-08-19',
      p_expires_on: '2027-08-19',
    });
    expect(await screen.findByText('Informations du document mises à jour.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Modifier les informations' })).not.toBeInTheDocument();
  });

  it('saves the document provider, preselects it for the next visit and allows removal', async () => {
    const user = userEvent.setup();
    const dnv = { ...providers[0], id: 9, name: 'DNV', specialties: [{ id: 901, name: 'Classification', active: true }],
      contacts: [{ ...providers[0].contacts[0], id: 911, full_name: 'Contact DNV' }] };
    const rows = certificates.map(item => ({ ...item, preferred_provider_id: null as number | null }));
    const { client, rpc } = createClient([], [], rows, [], [...providers, dnv, { ...dnv, company_id: 2, id: 10, name: 'Autre société' }]);
    const initialRpc = rpc.getMockImplementation()!;
    rpc.mockImplementation(async (name, args) => {
      if (name === 'update_fleet_certificate_document_metadata') rows[0].preferred_provider_id = args.p_preferred_provider_id;
      return initialRpc(name, args);
    });
    render(<FleetCertificatesPage client={client as never} roles={['armement']} showFleetRegistry />);
    const library = within(await screen.findByRole('region', { name: 'Navires et documents' }));
    await user.click(await library.findByRole('button', { name: /^GOURY/ }));
    await user.click(library.getByRole('button', { name: /^02 - Centre de Sécurité des Navires/ }));
    const edit = () => user.click(library.getByRole('button', { name: 'Modifier Certificat de Franc-Bord' }));
    await edit();
    const provider = screen.getByRole('combobox', { name: 'Prestataire' });
    expect(provider).toHaveValue('');
    expect(within(provider).queryByRole('option', { name: /Autre société/ })).not.toBeInTheDocument();
    await user.selectOptions(provider, '9');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(rpc).toHaveBeenCalledWith('update_fleet_certificate_document_metadata', expect.objectContaining({
      p_certificate_id: 42, p_preferred_provider_id: 9,
    }));
    await user.click(library.getByRole('button', { name: 'Programmer une visite pour Certificat de Franc-Bord' }));
    const visit = within(screen.getByRole('dialog', { name: 'Programmer une visite prestataire' }));
    expect(visit.getByRole('combobox', { name: 'Prestataire' })).toHaveValue('9');
    expect(visit.getByRole('combobox', { name: 'Spécialité' })).toHaveValue('901');
    expect(visit.getByRole('combobox', { name: 'Contact' })).toHaveValue('911');
    await user.selectOptions(visit.getByRole('combobox', { name: 'Prestataire' }), '8');
    expect(visit.getByRole('combobox', { name: 'Contact' })).toHaveValue('811');
    await user.click(visit.getByRole('button', { name: 'Annuler' }));
    await edit();
    const saved = screen.getByRole('combobox', { name: 'Prestataire' });
    expect(saved).toHaveValue('9');
    await user.selectOptions(saved, '');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(rpc).toHaveBeenCalledWith('update_fleet_certificate_document_metadata', expect.objectContaining({
      p_certificate_id: 42, p_preferred_provider_id: null,
    }));
  });

  it('does not silently replace an unavailable provider with a different company contact', async () => {
    const user = userEvent.setup();
    const rows = certificates.map(item => ({ ...item, preferred_provider_id: 999 }));
    const { client } = createClient([], [], rows);
    render(<FleetCertificatesPage client={client as never} roles={['direction']} unified />);
    const library = within((await screen.findByRole('heading', { name: 'Documents' })).closest('section')!);
    await user.click(library.getByRole('button', { name: /^GOURY/ }));
    await user.click(library.getByRole('button', { name: /^02 - Centre de Sécurité des Navires/ }));
    await user.click(library.getByRole('button', { name: 'Programmer une visite pour Certificat de Franc-Bord' }));
    const visit = within(screen.getByRole('dialog', { name: 'Programmer une visite prestataire' }));
    expect(visit.getByRole('combobox', { name: 'Prestataire' })).toHaveValue('');
    expect(visit.getByRole('combobox', { name: 'Spécialité' })).toHaveValue('');
    expect(visit.getByRole('combobox', { name: 'Contact' })).toHaveValue('');
  });

  it('keeps document editing hidden from non-manager profiles', async () => {
    const user = userEvent.setup(); const { client } = createClient();
    render(<FleetCertificatesPage client={client as never} roles={['capitaine']} />);
    const library = (await screen.findByRole('heading', { name: 'Bibliothèque documentaire' })).closest('section')!;
    await user.click(within(library).getByRole('button', { name: /GOURY/ }));
    await user.click(within(library).getByRole('button', { name: /02 - Centre de Sécurité des Navires/ }));
    await user.click(within(library).getByRole('button', { name: 'Prévisualiser Certificat de Franc-Bord' }));
    expect(await screen.findByRole('heading', { name: 'Informations du document' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Modifier' })).not.toBeInTheDocument();
    expect(within(library).queryByRole('button', { name: 'Modifier Certificat de Franc-Bord' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Gérer les catégories' })).not.toBeInTheDocument();
    expect(client.rpc).not.toHaveBeenCalledWith('list_fleet_certificate_vessels');
  });

  it('adds a first document line to the fluvial vessel with its own category list', async () => {
    const user = userEvent.setup(); const { client, rpc } = createClient();
    render(<FleetCertificatesPage client={client as never} roles={['direction']} />);
    await user.click(await screen.findByRole('button', { name: 'Ajouter un document' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Ajouter un document' }));
    const vessel = dialog.getByRole('combobox', { name: 'Navire' });
    const category = dialog.getByRole('combobox', { name: 'Catégorie' });
    expect(within(vessel).getAllByRole('option').map((option) => option.textContent)).toEqual(['GOURY', 'SUROIT', 'ILE DE FRANCE']);
    await user.selectOptions(category, '06-incendie');
    await user.selectOptions(vessel, within(vessel).getByRole('option', { name: 'ILE DE FRANCE' }));
    expect(category).toHaveValue('');
    expect(dialog.queryByRole('option', { name: '06 - Incendie' })).not.toBeInTheDocument();
    await user.selectOptions(category, 'fluvial-certificats-navigation');
    await user.type(dialog.getByLabelText('Nom du document'), 'Certificat de bateau');
    await user.click(dialog.getByRole('button', { name: 'Ajouter la ligne' }));
    expect(rpc).toHaveBeenCalledWith('create_fleet_certificate_line', expect.objectContaining({
      p_vessel_id: 349,
      p_category_key: 'fluvial-certificats-navigation',
      p_category_label: 'Certificats de navigation',
      p_document_title: 'Certificat de bateau',
    }));
    expect(await screen.findByText('Ligne de suivi ajoutée.')).toBeInTheDocument();
  });

  it('lets a manager create, rename and archive a fluvial category from the ribbon', async () => {
    const user = userEvent.setup(); const { client, categoryInsert } = createClient();
    render(<FleetCertificatesPage client={client as never} roles={['armement']} />);
    await user.click(await screen.findByRole('button', { name: 'Gérer les catégories' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Gérer les catégories' }));
    await user.selectOptions(dialog.getByLabelText('Type de navire'), 'fluvial');
    expect(dialog.queryByText('06 - Incendie')).not.toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'Ajouter une catégorie' }));
    await user.type(dialog.getByLabelText('Libellé'), 'Documents techniques');
    await user.click(dialog.getByRole('button', { name: 'Enregistrer' }));
    expect(await dialog.findByText('Catégorie ajoutée.')).toBeInTheDocument();
    expect(categoryInsert).toHaveBeenCalledWith(expect.objectContaining({ vessel_type: 'fluvial', category_label: 'Documents techniques' }));
    await user.click(dialog.getByRole('button', { name: 'Modifier Documents techniques' }));
    await user.clear(dialog.getByLabelText('Libellé'));
    await user.type(dialog.getByLabelText('Libellé'), 'Dossier technique');
    await user.click(dialog.getByRole('button', { name: 'Enregistrer' }));
    await user.click(await dialog.findByRole('button', { name: 'Archiver Dossier technique' }));
    expect(await dialog.findByText('Catégorie archivée.')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Ajouter un document' }));
    const documentForm = within(screen.getByRole('dialog', { name: 'Ajouter un document' }));
    await user.selectOptions(documentForm.getByRole('combobox', { name: 'Navire' }), '349');
    expect(documentForm.queryByRole('option', { name: 'Dossier technique' })).not.toBeInTheDocument();
    expect(documentForm.getByRole('option', { name: 'Certificats de navigation' })).toBeInTheDocument();
  });

  it('exposes the new document workflow to fleet managers', async () => {
    const user = userEvent.setup(); const { client } = createClient();
    render(<FleetCertificatesPage client={client as never} roles={['direction']} />);
    await user.click(await screen.findByRole('button', { name: 'Ajouter un document' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Ajouter un document');
    expect(screen.getByText('Pièce jointe facultative · PDF, image ou Excel · 50 Mo maximum')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Catégorie')).toHaveValue('');
    expect(within(dialog).getByRole('option', { name: '02 - Centre de Sécurité des Navires' })).toBeInTheDocument();
    expect(within(dialog).getByRole('option', { name: '06 - Incendie' })).toBeInTheDocument();
    expect(within(dialog).getByRole('option', { name: '08 - Levage' })).toBeInTheDocument();
    expect(within(dialog).getByRole('option', { name: '↳ 08.3 - Accessoires de levage' })).toBeInTheDocument();
    expect(within(dialog).getByRole('option', { name: '15 - Dotation Médicale' })).toBeInTheDocument();
    expect(within(dialog).getByRole('option', { name: '16 - Registre des produits dangereux' })).toBeInTheDocument();
    expect(document.querySelector('datalist option[value="Permis de Navigation"]')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Nom du document'), { target: { value: 'Rapport radio' } });
    await user.upload(within(dialog).getByLabelText('Pièce jointe facultative'), new File(['radio'], 'rapport-radio.pdf', { type: 'application/pdf' }));
    fireEvent.change(screen.getByLabelText('Date d’émission'), { target: { value: '2027-04-12' } });
    expect(screen.getByLabelText('Date d’échéance (facultative)')).toHaveValue('2028-04-12');
    expect(screen.getByText('GOURY - Rapport radio - 2027.pdf')).toBeInTheDocument();
    expect(screen.queryByText('Proposée à +1 an. Modifiable ou supprimable.')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Date d’échéance (facultative)'), { target: { value: '' } });
    expect(screen.getByLabelText('Date d’échéance (facultative)')).toHaveValue('');
  });

  it('creates a tracked line without requiring an uploaded document', async () => {
    const user = userEvent.setup(); const { client, rpc } = createClient();
    render(<FleetCertificatesPage client={client as never} roles={['direction']} />);
    await user.click(await screen.findByRole('button', { name: 'Ajouter un document' }));
    const dialog = screen.getByRole('dialog', { name: 'Ajouter un document' });
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Catégorie' }), '08-3-accessoires-levage');
    await user.type(within(dialog).getByLabelText('Nom du document'), 'Élingues et manilles');

    expect(within(dialog).getByLabelText('Pièce jointe facultative')).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/Date d’émission/)).not.toBeRequired();
    expect(within(dialog).getByText('Sans pièce jointe, une ligne « Manquant » sera créée et le fichier pourra être ajouté plus tard.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Ajouter la ligne' }));

    expect(rpc).toHaveBeenCalledWith('create_fleet_certificate_line', {
      p_vessel_id: 1,
      p_category_key: '08-3-accessoires-levage',
      p_category_label: '08.3 - Accessoires de levage',
      p_document_title: 'Élingues et manilles',
      p_issued_on: null,
      p_expires_on: null,
    });
    expect(await screen.findByText('Ligne de suivi ajoutée.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Ajouter un document' })).not.toBeInTheDocument();
  });

  it('creates the document when an optional attachment is selected', async () => {
    const user = userEvent.setup(); const { client, rpc, storageApi } = createClient();
    render(<FleetCertificatesPage client={client as never} roles={['direction']} />);
    await user.click(await screen.findByRole('button', { name: 'Ajouter un document' }));
    const dialog = screen.getByRole('dialog', { name: 'Ajouter un document' });
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Catégorie' }), '06-incendie');
    await user.type(within(dialog).getByLabelText('Nom du document'), 'Rapport extinction fixe');
    const file = new File(['rapport'], 'rapport-extinction.pdf', { type: 'application/pdf' });
    await user.upload(within(dialog).getByLabelText('Pièce jointe facultative'), file);
    const issue = within(dialog).getByLabelText('Date d’émission');
    expect(issue).toHaveAttribute('max', '9999-12-31');
    fireEvent.change(issue, { target: { value: '20232-08-19' } });
    expect(within(dialog).getByRole('alert')).toHaveTextContent('quatre chiffres');
    await user.click(within(dialog).getByRole('button', { name: 'Ajouter le document' }));
    expect(storageApi.upload).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText('Date d’émission'), { target: { value: '2026-08-19' } });
    expect(within(dialog).getByLabelText('Date d’échéance (facultative)')).toHaveAttribute('max', '9999-12-31');

    expect(within(dialog).getByLabelText('Date d’émission')).toBeRequired();
    expect(within(dialog).getByRole('button', { name: 'Ajouter le document' })).toBeInTheDocument();
    expect(within(dialog).getByText('GOURY - Rapport extinction fixe - 2026.pdf')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Ajouter le document' }));

    expect(storageApi.upload).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('create_fleet_certificate_document', expect.objectContaining({
      p_vessel_id: 1,
      p_category_key: '06-incendie',
      p_document_title: 'Rapport extinction fixe',
      p_original_file_name: 'rapport-extinction.pdf',
      p_issued_on: '2026-08-19',
      p_expires_on: '2027-08-19',
    }));
    expect(await screen.findByText('Document ajouté.')).toBeInTheDocument();
  });

  it('submits the new issue and expiry dates when renewing a certificate', async () => {
    const user = userEvent.setup(); const { client, rpc, storageApi } = createClient();
    render(<FleetCertificatesPage client={client as never} roles={['direction']} />);
    const library = (await screen.findByRole('heading', { name: 'Bibliothèque documentaire' })).closest('section')!;
    await user.click(within(library).getByRole('button', { name: /GOURY/ }));
    await user.click(within(library).getByRole('button', { name: /02 - Centre de Sécurité des Navires/ }));
    await user.click(within(library).getByRole('button', { name: 'Renouveler Certificat de Franc-Bord' }));

    const dialog = screen.getByRole('dialog', { name: 'Renouveler le certificat' });
    fireEvent.change(within(dialog).getByLabelText('Date d’émission'), { target: { value: '2026-08-20' } });
    expect(within(dialog).getByLabelText('Date d’émission')).toHaveAttribute('max', '9999-12-31');
    expect(within(dialog).getByLabelText('Nouvelle échéance (facultative)')).toHaveAttribute('min', '2026-08-20');
    expect(within(dialog).getByLabelText('Nouvelle échéance (facultative)')).toHaveAttribute('max', '9999-12-31');
    expect(within(dialog).getByLabelText('Nouvelle échéance (facultative)')).toHaveValue('2027-08-20');
    fireEvent.change(within(dialog).getByLabelText('Nouvelle échéance (facultative)'), { target: { value: '2028-08-20' } });
    await user.upload(
      within(dialog).getByLabelText('Nouveau certificat signé'),
      new File(['certificat'], 'franc-bord-signe.pdf', { type: 'application/pdf' }),
    );
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer la nouvelle version' }));

    expect(await screen.findByText('Nouvelle version enregistrée.')).toBeInTheDocument();
    expect(storageApi.upload).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('submit_fleet_certificate_renewal', expect.objectContaining({
      p_certificate_id: 42,
      p_original_file_name: 'franc-bord-signe.pdf',
      p_issued_on: '2026-08-20',
      p_expires_on: '2028-08-20',
    }));
  });

  it('makes the first upload available immediately in the library and preview', async () => {
    const user = userEvent.setup();
    const missing = { ...certificates[0], status: 'missing', workflow_status: 'not_started', storage_path: null,
      storage_bucket: null, file_name: null, current_version_no: 0 };
    const versionRows: Array<Record<string, unknown>> = [];
    const { client, rpc, storageApi } = createClient(findings, [], [missing], versionRows);
    rpc.mockImplementation(async (name, args) => {
      if (name === 'submit_fleet_certificate_renewal') {
        Object.assign(missing, { storage_bucket: 'fleet-certificates', storage_path: args.p_storage_path,
          file_name: args.p_normalized_file_name, current_version_no: 1, status: 'valid', issued_on: args.p_issued_on,
          expires_on: args.p_expires_on, workflow_status: 'document_received', updated_at: '2026-10-01T08:07:09Z' });
        versionRows.push({ id: 202, version_no: 1, status: 'active', is_current: true,
          original_file_name: args.p_original_file_name, normalized_file_name: args.p_normalized_file_name,
          storage_bucket: 'fleet-certificates', storage_path: args.p_storage_path, mime_type: args.p_mime_type,
          file_size_bytes: args.p_file_size_bytes, issued_on: args.p_issued_on, expires_on: args.p_expires_on,
          created_at: missing.updated_at, validated_at: null });
      }
      return { data: 202, error: null };
    });
    render(<FleetCertificatesPage client={client as never} roles={['direction']} />);
    const library = (await screen.findByRole('heading', { name: 'Bibliothèque documentaire' })).closest('section')!;
    await user.click(within(library).getByRole('button', { name: /GOURY/ }));
    await user.click(within(library).getByRole('button', { name: /02 - Centre de Sécurité des Navires/ }));
    await user.click(within(library).getByRole('button', { name: 'Prévisualiser Certificat de Franc-Bord' }));
    await user.click(screen.getByRole('button', { name: 'Ajouter un fichier' }));
    const dialog = screen.getByRole('dialog', { name: 'Ajouter le document' });
    fireEvent.change(within(dialog).getByLabelText('Date d’émission'), { target: { value: '2026-10-01' } });
    await user.upload(within(dialog).getByLabelText('Nouveau certificat signé'), new File(['certificat'], 'signe.pdf', { type: 'application/pdf' }));
    await user.click(within(dialog).getByRole('button', { name: 'Ajouter le document' }));

    expect(await screen.findByText('Document ajouté.')).toBeInTheDocument();
    expect(await screen.findByText('v1 · Version actuelle', { selector: 'strong' })).toBeInTheDocument();
    expect(within(library).getByText(String(versionRows[0].normalized_file_name))).toBeInTheDocument();
    expect(screen.queryByText(/À valider|en attente de validation/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Valider la version/ })).not.toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalledWith('validate_fleet_certificate_renewal', expect.anything());
    expect(await screen.findByTitle('Aperçu de Certificat de Franc-Bord')).toHaveAttribute('href', 'https://signed.test/document');
    expect(storageApi.createSignedUrl).toHaveBeenCalledWith(versionRows[0].storage_path, 300);
    expect(within(library).getByRole('button', { name: 'Télécharger Certificat de Franc-Bord' })).toBeEnabled();
  });

  it('keeps the previous file available when the renewal fails and cleans up the failed upload', async () => {
    const user = userEvent.setup();
    const { client, rpc, storageApi, oldPath } = renewalFixture();
    render(<FleetCertificatesPage client={client as never} roles={['direction']} />, '/modules/certificates?certificate=42');
    const dialog = await openRenewal(user);
    rpc.mockResolvedValueOnce({ data: null, error: new Error('Accès refusé.') });
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer la nouvelle version' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Accès refusé.');
    expect(storageApi.remove).toHaveBeenCalledWith([storageApi.upload.mock.calls[0][0]]);
    expect(storageApi.remove).not.toHaveBeenCalledWith([oldPath]);
    await user.click(within(dialog).getByRole('button', { name: 'Annuler' }));
    await user.click(screen.getByRole('button', { name: 'Prévisualiser Certificat de Franc-Bord' }));
    expect(await screen.findByText('v1 · Version actuelle', { selector: 'strong' })).toBeInTheDocument();
    expect(await screen.findByTitle('Aperçu de Certificat de Franc-Bord')).toHaveAttribute('href', 'https://signed.test/' + encodeURIComponent(oldPath));
  });

  it('opens the centered visit agenda from the Planning-style ribbon with searchable grouped ports', async () => {
    const user = userEvent.setup(); const { client } = createClient();
    render(<FleetCertificatesPage client={client as never} roles={['direction']} />);
    await user.click(await screen.findByRole('button', { name: 'Programmer une visite' }));
    const targetDialog = screen.getByRole('dialog');
    const vessel = within(targetDialog).getByRole('combobox', { name: 'Navire' });
    expect(within(vessel).getByRole('option', { selected: true })).toHaveTextContent('GOURY');
    expect(within(targetDialog).getByRole('combobox', { name: 'Catégorie' })).toHaveValue('02-securite');
    await user.selectOptions(within(targetDialog).getByRole('combobox', { name: 'Document' }), '42');
    await user.click(within(targetDialog).getByRole('button', { name: 'Continuer' }));
    const dialog = screen.getByRole('dialog', { name: 'Programmer une visite prestataire' });
    expect(dialog).toHaveClass('fcx-visit-dialog');
    expect(within(dialog).getByText('Planning des journées')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Début de l’intervention')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Fin de l’intervention')).toBeInTheDocument();
    const portInput = within(dialog).getByRole('combobox', { name: 'Lieu de visite' });
    await user.clear(portInput);
    await user.type(portInput, 'Cherbourg');
    expect(within(dialog).getByRole('option', {
      name: /^Port de CherbourgCherbourg-en-Cotentin – FR CER$/,
    })).toBeInTheDocument();
    expect(within(dialog).getByText('Manche', { selector: 'h3' })).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Inclure les sujets, constats, suivis et photos')).toBeChecked();
    expect(within(dialog).getByRole('button', { name: 'Exporter le PDF' })).toBeEnabled();
    await user.click(within(dialog).getByRole('button', { name: 'Fermer' }));

    const library = screen.getByRole('heading', { name: 'Bibliothèque documentaire' }).closest('section')!;
    await user.click(within(library).getByRole('button', { name: /GOURY/ }));
    await user.click(within(library).getByRole('button', { name: /02 - Centre de Sécurité des Navires/ }));
    await user.click(within(library).getByRole('button', { name: 'Programmer une visite pour Certificat de Franc-Bord' }));
    expect(screen.getByRole('dialog', { name: 'Programmer une visite prestataire' })).toBeInTheDocument();
  });

  it('lists ILE DE FRANCE for a visit and resumes scheduling after its first document is added', async () => {
    const user = userEvent.setup();
    const { client, rpc, certificateRead } = createClient();
    const initialRpc = rpc.getMockImplementation()!;
    rpc.mockImplementation(async (name, args) => {
      if (name === 'create_fleet_certificate_line') {
        certificateRead.mockResolvedValue({ data: [...certificates, {
          ...certificates[0], id: 44, vessel_id: 349, vessel_name: "L'ILE DE FRANCE",
          vessel: { acronym: 'IDF', navigation_category: 'FLUVIAL' },
          category_key: 'fluvial-certificats-navigation', category_label: 'Certificats de navigation',
          document_title: 'Certificat de bateau', title: 'Certificat de bateau',
          status: 'missing', storage_bucket: null, storage_path: null,
        }], error: null });
        return { data: 44, error: null };
      }
      return initialRpc(name, args);
    });
    render(<FleetCertificatesPage client={client as never} roles={['direction']} />);
    await user.click(await screen.findByRole('button', { name: 'Programmer une visite' }));
    const target = within(screen.getByRole('dialog', { name: 'Document de la visite' }));
    await user.selectOptions(target.getByLabelText('Navire'), target.getByRole('option', { name: 'ILE DE FRANCE' }));
    await user.click(target.getByRole('button', { name: 'Ajouter un document' }));

    const document = within(screen.getByRole('dialog', { name: 'Ajouter un document' }));
    expect(document.getByLabelText('Navire')).toHaveValue('349');
    expect(document.getByRole('option', { name: 'ILE DE FRANCE', selected: true })).toBeInTheDocument();
    await user.selectOptions(document.getByLabelText('Catégorie'), 'fluvial-certificats-navigation');
    await user.type(document.getByLabelText('Nom du document'), 'Certificat de bateau');
    await user.click(document.getByRole('button', { name: 'Ajouter la ligne' }));

    const resumedTarget = within(await screen.findByRole('dialog', { name: 'Document de la visite' }));
    expect(resumedTarget.getByRole('option', { name: 'ILE DE FRANCE', selected: true })).toBeInTheDocument();
    expect(resumedTarget.getByLabelText('Document')).toHaveValue('44');
    await user.click(resumedTarget.getByRole('button', { name: 'Continuer' }));
    const visit = within(screen.getByRole('dialog', { name: 'Programmer une visite prestataire' }));
    expect(visit.getByLabelText('Objet')).toHaveValue('Visite Certificat de bateau');
    expect(visit.getByText('ILE DE FRANCE · Certificats de navigation')).toBeInTheDocument();
    await user.click(visit.getByRole('button', { name: 'Enregistrer la visite' }));
    expect(rpc).toHaveBeenCalledWith('save_fleet_certificate_visit', expect.objectContaining({ p_certificate_id: 44 }));
    expect(await screen.findByText('Visite prestataire programmée.')).toBeInTheDocument();
  });

  it('resolves every report perimeter independently from the current workspace selection', () => {
    const records = mapFleetCertificateRows(certificates as never);
    const mappedFindings = [{ id: 81, certificateId: 42 }] as never;
    const sections = { includeDocuments: true, includeFindings: true };
    expect(resolveFleetCertificateReportSelection(records, mappedFindings, { scope: 'fleet', ...sections })).toMatchObject({ certificates: records, findings: mappedFindings });
    expect(resolveFleetCertificateReportSelection(records, mappedFindings, { scope: 'vessel-list', vesselNames: ['GOURY', 'SUROIT'], ...sections }).certificates.map((item) => item.id)).toEqual([42, 43]);
    expect(resolveFleetCertificateReportSelection(records, mappedFindings, { scope: 'vessel-list', vesselNames: ['SUROIT'], ...sections }).certificates.map((item) => item.id)).toEqual([43]);
    expect(resolveFleetCertificateReportSelection(records, mappedFindings, { scope: 'vessel', vesselName: 'SUROIT', ...sections }).certificates.map((item) => item.id)).toEqual([43]);
    expect(resolveFleetCertificateReportSelection(records, mappedFindings, { scope: 'category', categoryKey: '02-securite', ...sections }).certificates.map((item) => item.id)).toEqual([42]);
    expect(resolveFleetCertificateReportSelection(records, mappedFindings, { scope: 'document', certificateId: 43, ...sections })).toMatchObject({ certificates: [{ id: 43 }], findings: [] });
    expect(resolveFleetCertificateReportSelection(records, mappedFindings, { scope: 'finding', certificateId: 42, findingId: 81, ...sections })).toMatchObject({ certificates: [{ id: 42 }], findings: [{ id: 81 }] });
  });

  it('uses the issue date naming convention and a removable one-year default expiry', () => {
    const certificate = mapFleetCertificateRows([certificates[0] as never])[0];
    expect(buildFleetCertificateFileName(certificate, '2027-09-15', 'scan final.PDF')).toBe('GOURY - Certificat de Franc-Bord - 2027.pdf');
    expect(normalizeFleetCertificateDocumentName('GOURY - Permis de Navigation - 2027-09-15.pdf', ['GOURY', 'GRY'])).toBe('Permis de Navigation');
    expect(getDefaultFleetCertificateExpiryDate('2027-04-12')).toBe('2028-04-12');
    expect(getDefaultFleetCertificateExpiryDate('2028-02-29')).toBe('2029-02-28');
  });

  it('filters findings, deadlines and visits from vessel and category rows', async () => {
    const user = userEvent.setup(); const { client } = createClient();
    render(<FleetCertificatesPage client={client as never} roles={['direction']} />);
    const library = (await screen.findByRole('heading', { name: 'Bibliothèque documentaire' })).closest('section')!;
    expect(screen.getByText('Périmètre :', { exact: false }).closest('.fcx-workspace-scope')).toHaveTextContent('Toute la flotte');
    expect(screen.getByRole('heading', { name: 'GOURY' })).toBeInTheDocument();
    expect(screen.getByText('Corrosion du support bâbord')).toBeInTheDocument();

    await user.click(within(library).getByRole('button', { name: /SUROIT/ }));
    expect(screen.getByText('Périmètre :', { exact: false }).closest('.fcx-workspace-scope')).toHaveTextContent('SUROIT');
    expect(screen.queryByText('Corrosion du support bâbord')).not.toBeInTheDocument();
    await user.click(within(library).getByRole('button', { name: /06 - Incendie/ }));
    expect(screen.getByText('Périmètre :', { exact: false }).closest('.fcx-workspace-scope')).toHaveTextContent('SUROIT · 06 - Incendie');

    await user.click(screen.getByRole('tab', { name: 'Échéances à venir' }));
    const workspace = document.querySelector<HTMLElement>('.fcx-workspace-panel')!;
    expect(within(workspace).getByText('Certificat extincteurs')).toBeInTheDocument();
    expect(within(workspace).queryByText('Certificat de Franc-Bord')).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Visites prestataires' }));
    expect(screen.getByText('Aucune visite prestataire programmée.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Afficher toute la flotte' }));
    expect(screen.getByText('SERVAUX · Visite Radeaux')).toBeInTheDocument();
  });
});
