import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClientCatalogDialog, ServiceCatalogDialog, TowedAssetCatalogDialog } from './ProjectCatalogDialogs';
import { schematicUrl, towedShape } from './towedSchematic';
import { previewSupabaseClient } from '../preview/previewSupabaseClient';
import type { ClientRecord, ProjectTowedAssetRecord } from './projectQueries';
import * as billing from './projectBilling';

const clients: ClientRecord[] = [
  {
    active: true,
    address: '1 quai de la Douane',
    archivedAt: '',
    city: 'Brest',
    code: 'ATL',
    country: 'France',
    email: 'contact@atlantique.example',
    id: 50,
    logoStoragePath: '',
    logoUrl: '',
    name: 'Compagnie Atlantique',
    phone: '02 98 00 00 00',
    postalCode: '',
    representedBy: 'Marie MARTIN',
    sharePointItemId: '',
    sharePointListTitle: '',
    sourceLabel: 'seapilot',
    sourceModifiedAt: '',
    updatedAt: '2026-08-28T05:00:00Z',
    website: '',
  },
  {
    active: true,
    address: '',
    archivedAt: '',
    city: 'Cherbourg',
    code: 'NSE',
    country: 'France',
    email: '',
    id: 51,
    logoStoragePath: '',
    logoUrl: '',
    name: 'Naval Services',
    phone: '',
    postalCode: '',
    representedBy: '',
    sharePointItemId: '',
    sharePointListTitle: '',
    sourceLabel: 'seapilot',
    sourceModifiedAt: '',
    updatedAt: '2026-08-28T05:00:00Z',
    website: '',
  },
];

const towedAssets: ProjectTowedAssetRecord[] = [{
  active: true,
  assetType: 'Ponton',
  breadthOverallM: 12,
  classificationSociety: 'DNV',
  flag: 'FR',
  hullMachineryInsurer: 'Assureur A',
  id: 8,
  lengthOverallM: 48,
  liabilityInsurer: 'Assureur B',
  lightDisplacementT: 520,
  hasBow: false,
  hasSpud: true,
  maxDraftM: 2.4,
  name: 'ARGO',
  ownerName: 'Armement Atlantique',
  photoStoragePath: '',
  photoUrl: '',
  registrationNumber: 'FR-001',
}];

function createClient() {
  const rpc = vi.fn(async (
    functionName: string,
    args?: Record<string, unknown>,
  ): Promise<{ data: unknown; error: { message: string } | null }> => {
    if (functionName === 'clients_save') return { data: { id: Number(args?.target_client_id || 52) }, error: null };
    if (functionName === 'projects_towed_drawing_sources') return { data: [], error: null };
    if (functionName === 'projects_save_towed_asset') return { data: Number(args?.target_towed_asset_id || 9), error: null };
    return { data: null, error: null };
  });
  const upload = vi.fn().mockResolvedValue({ data: {}, error: null });
  const remove = vi.fn().mockResolvedValue({ data: {}, error: null });
  const createSignedUrl = vi.fn().mockResolvedValue({ data: { signedUrl: '' }, error: null });
  return {
    client: {
      rpc,
      storage: { from: vi.fn(() => ({ createSignedUrl, remove, upload })) },
    },
    createSignedUrl,
    remove,
    rpc,
    upload,
  };
}

beforeEach(() => {
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:catalog-preview') });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
  vi.stubGlobal('crypto', { randomUUID: () => 'catalog-media' });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ features: [{ properties: { city: 'Brest', postcode: '29200', score: 0.9 } }] }),
  }));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('ProjectCatalogDialogs', () => {
  it('presents conventional client contact lines while retaining catalogue identity, website, status and read-only rights', async () => {
    const user = userEvent.setup(), { client, rpc } = createClient();
    const currentClients = [{ ...clients[0], postalCode: '29200', website: 'https://atlantique.example/' }, clients[1]], original = structuredClone(currentClients);
    render(<ClientCatalogDialog canManage={false} client={client as never} clients={currentClients} onChanged={vi.fn()} onClose={vi.fn()} />);
    await user.click(screen.getByRole('option', { name: /Compagnie Atlantique/ }));
    const detail = within(screen.getByRole('region', { name: 'Données du client' })), contact = within(detail.getByRole('region', { name: 'Coordonnées du client' }));
    expect(detail.getByRole('heading', { name: 'Compagnie Atlantique' })).toBeInTheDocument();
    expect(contact.getByText('Marie MARTIN')).toBeInTheDocument();
    expect(contact.getByText(/1 quai de la Douane/).closest('address')!.textContent).toBe('1 quai de la Douane\n29200 Brest\nFrance');
    expect(contact.getByText('02 98 00 00 00')).toBeInTheDocument(); expect(contact.getByText('contact@atlantique.example')).toBeInTheDocument();
    expect(detail.getByRole('link', { name: 'https://atlantique.example/' })).toHaveAttribute('href', 'https://atlantique.example/');
    expect(detail.getByText('Actif')).toBeInTheDocument(); expect(detail.queryByRole('button', { name: 'Modifier' })).not.toBeInTheDocument(); expect(detail.queryByRole('button', { name: 'Supprimer' })).not.toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalled(); expect(currentClients).toEqual(original);
  });

  it('shows the service catalogue and its vessel selector sorted by vessel length', async () => {
    const user = userEvent.setup();
    const vessels = [{ id: 1, name: 'PETIT', active: true, acronym: '', fleetExitOn: '', sharePointItemId: '', lengthOverall: '20' }, { id: 2, name: 'GRAND', active: true, acronym: '', fleetExitOn: '', sharePointItemId: '', lengthOverall: '50' }];
    const saved = { id: 91, companyId: 1, category: 'Assistance GRAND', unitAmountHt: 30, descriptionHtml: '', active: true, vesselId: 2, vesselName: 'GRAND', createdAt: '', updatedAt: '' };
    const save = vi.spyOn(billing, 'saveProjectServiceCatalogEntry').mockResolvedValue(saved);
    render(<ServiceCatalogDialog canManage client={previewSupabaseClient as never} vessels={vessels} onClose={vi.fn()} />);

    const serviceList = await screen.findByRole('listbox', { name: 'Prestations' });
    const spreadService = within(serviceList).getByRole('option', { name: /Spread Antipollution/ });
    expect(spreadService).toHaveTextContent(/1 250,00 € HT/u);
    await user.click(screen.getByRole('button', { name: 'Ajouter' }));
    expect(screen.getByLabelText('Catégorie *')).toBeInTheDocument();
    expect(screen.getByLabelText('Montant unitaire (€ HT) *')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Description de la prestation' })).toBeInTheDocument();
    const vesselSelect = screen.getByLabelText('Navire');
    expect(within(vesselSelect).getAllByRole('option').map((option) => option.textContent)).toEqual(['Sans navire', 'GRAND', 'PETIT']);
    await user.selectOptions(vesselSelect, '2');
    await user.type(screen.getByLabelText('Catégorie *'), 'Assistance GRAND');
    await user.clear(screen.getByLabelText('Montant unitaire (€ HT) *'));
    await user.type(screen.getByLabelText('Montant unitaire (€ HT) *'), '30');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(save).toHaveBeenCalledWith(previewSupabaseClient, expect.objectContaining({ vesselId: 2, vesselName: 'GRAND', category: 'Assistance GRAND', unitAmountHt: 30 })));
    expect(await screen.findByText('Prestation enregistrée dans le catalogue.')).toBeVisible();
    expect(screen.getByText('Navire').parentElement).toHaveTextContent('GRAND');
  });

  it('keeps the catalogue vessel snapshot visible while editing another field', async () => {
    const user = userEvent.setup();
    const entry = { id: 91, companyId: 1, category: 'Assistance', unitAmountHt: 30, descriptionHtml: '', active: true, vesselId: 2, vesselName: 'NOM HISTORIQUE', createdAt: '', updatedAt: '' };
    vi.spyOn(billing, 'fetchProjectServiceCatalog').mockResolvedValue([entry]);
    const save = vi.spyOn(billing, 'saveProjectServiceCatalogEntry').mockResolvedValue({ ...entry, unitAmountHt: 35 });
    render(<ServiceCatalogDialog canManage client={previewSupabaseClient as never} vessels={[{ id: 2, name: 'NOM ACTUEL', active: true, acronym: '', fleetExitOn: '', sharePointItemId: '' }]} onClose={vi.fn()} />);
    await user.click(await screen.findByRole('button', { name: 'Modifier' }));
    expect(screen.getByLabelText('Navire')).toHaveDisplayValue('NOM HISTORIQUE');
    await user.clear(screen.getByLabelText('Montant unitaire (€ HT) *'));
    await user.type(screen.getByLabelText('Montant unitaire (€ HT) *'), '35');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(save).toHaveBeenCalledWith(previewSupabaseClient, expect.objectContaining({ vesselId: 2, vesselName: 'NOM HISTORIQUE', unitAmountHt: 35 })));
  });

  it('filters client keywords and saves an automatically proposed, replaceable logo', async () => {
    const user = userEvent.setup();
    const { client, rpc } = createClient();
    render(
      <ClientCatalogDialog
        canManage
        client={client as never}
        clients={clients}
        onChanged={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    await user.type(screen.getByRole('searchbox', { name: 'Rechercher un client' }), 'Cherbourg');
    expect(screen.getByRole('option', { name: /Naval Services/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Compagnie Atlantique/ })).not.toBeInTheDocument();

    await user.clear(screen.getByRole('searchbox', { name: 'Rechercher un client' }));
    await user.click(screen.getByRole('option', { name: /Compagnie Atlantique/ }));
    await user.click(screen.getByRole('button', { name: 'Modifier' }));
    await user.type(screen.getByLabelText('Site internet'), 'atlantique.example');
    await user.click(screen.getByRole('button', { name: 'Trouver le logo' }));
    expect(screen.getByLabelText('URL du logo')).toHaveValue('https://atlantique.example/favicon.ico');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await waitFor(() => expect(rpc).toHaveBeenCalledWith('clients_save', expect.objectContaining({
      target_client_id: 50,
      target_logo_url: 'https://atlantique.example/favicon.ico',
      target_website: 'https://atlantique.example/',
    })));
    expect(await screen.findByText('Client enregistré dans Supabase.')).toBeInTheDocument();
  });

  it('sorts tows by French name and natural number, ignoring case, accents, length and input order', () => {
    const { client } = createClient();
    const assets = [
      { ...towedAssets[0], id: 1, name: 'ecluse 10', lengthOverallM: 75 },
      { ...towedAssets[0], id: 2, name: 'ZÉPHYR', lengthOverallM: 28 },
      { ...towedAssets[0], id: 3, name: 'BARGE', lengthOverallM: 42 },
      { ...towedAssets[0], id: 4, name: 'Écluse 2', lengthOverallM: 60 },
      { ...towedAssets[0], id: 5, name: 'albatros', lengthOverallM: 20 },
    ];
    render(<TowedAssetCatalogDialog canManage={false} client={client as never} onChanged={vi.fn()} onClose={vi.fn()} towedAssets={assets} />);
    const list = within(screen.getByRole('listbox', { name: 'Remorqués' }));
    expect(list.getByRole('option', { selected: true })).toHaveTextContent('albatros');
    expect(list.getAllByRole('option').map(row => row.querySelector('strong')?.textContent))
      .toEqual(['albatros', 'BARGE', 'Écluse 2', 'ecluse 10', 'ZÉPHYR']);
  });

  it('creates a towed asset with every captured field and a private photo upload', async () => {
    const user = userEvent.setup();
    const { client, rpc, upload } = createClient();
    render(
      <TowedAssetCatalogDialog
        canManage
        client={client as never}
        onChanged={vi.fn()}
        onClose={vi.fn()}
        towedAssets={towedAssets}
      />,
    );

    await user.type(screen.getByRole('searchbox', { name: 'Rechercher un remorqué' }), 'DNV');
    expect(screen.getByRole('option', { name: /ARGO/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ajouter' }));
    await user.type(screen.getByLabelText('Nom *'), 'BARGE 12');
    await user.type(screen.getByLabelText('Type d’engin, de navire ou de colis'), 'Barge de travaux');
    await user.type(screen.getByLabelText('Longueur hors tout (m)'), '32.5');
    expect(screen.queryByText('Schéma automatique')).not.toBeInTheDocument();
    expect(screen.getByText(/Pour générer les vues manquantes/)).toBeVisible();
    await user.type(screen.getByLabelText('Largeur hors tout (m)'), '9');
    expect(screen.getAllByText('Schéma automatique')).toHaveLength(2);
    expect(screen.getByLabelText('Étrave')).toHaveDisplayValue('Non renseigné');
    expect(screen.getByLabelText('Spud')).toHaveDisplayValue('Non renseigné');
    await user.selectOptions(screen.getByLabelText('Étrave'), 'Oui');
    await user.selectOptions(screen.getByLabelText('Spud'), 'Non');
    await user.upload(screen.getByLabelText('Ajouter une photo'), new File(['photo'], 'barge.webp', { type: 'image/webp' }));
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await waitFor(() => expect(upload).toHaveBeenCalledWith(
      'towed-assets/9/catalog-media.webp',
      expect.any(File),
      expect.objectContaining({ contentType: 'image/webp', upsert: false }),
    ));
    expect(rpc).toHaveBeenLastCalledWith('projects_save_towed_asset', expect.objectContaining({
      target_length_overall_m: 32.5,
      target_breadth_overall_m: 9,
      target_has_bow: true,
      target_has_spud: false,
      target_name: 'BARGE 12',
      target_photo_storage_path: 'towed-assets/9/catalog-media.webp',
    }));
    expect(await screen.findByText('Remorqué enregistré dans Supabase.')).toBeInTheDocument();
    expect(screen.getAllByText('Schéma automatique')).toHaveLength(2);
    expect(rpc).not.toHaveBeenCalledWith('projects_save_towed_drawings', expect.anything());
  });

  it('draws and exports both missing views from current dimensions, including unsaved edits and the saved record', async () => {
    const user = userEvent.setup();
    const { client, rpc, upload } = createClient();
    const asset = towedAssets[0];
    rpc.mockResolvedValueOnce({ data: [{
      id: asset.id, name: asset.name, path: '', lengthOverallM: asset.lengthOverallM, automatic: towedShape(asset),
    }], error: null });
    render(<TowedAssetCatalogDialog canManage client={client as never} onChanged={vi.fn()} onClose={vi.fn()} towedAssets={towedAssets} />);

    const thumbnail = () => screen.getByRole('option', { name: /ARGO/ }).querySelector('img');
    const plan = () => screen.getByAltText('Vue en plan du remorqué');
    const profile = () => screen.getByAltText('Vue de profil du remorqué');
    expect(await screen.findAllByText('Schéma automatique')).toHaveLength(2);
    expect(screen.getByText(/la hauteur émergée et la position des spuds/)).toHaveTextContent('Les caractéristiques non renseignées ne sont pas déduites.');
    expect(plan()).toHaveAttribute('src', schematicUrl(towedShape(asset)!, 'plan'));
    expect(profile()).toHaveAttribute('src', schematicUrl(towedShape(asset)!, 'profile'));
    expect(thumbnail()).toHaveAttribute('src', profile().getAttribute('src'));
    expect(thumbnail()).toHaveAttribute('data-source', 'automatic');
    for (const [view, image] of [['Vue en plan', plan()], ['Vue de profil', profile()]] as const) {
      const link = screen.getByRole('link', { name: 'Télécharger le SVG · ' + view });
      expect(link).toHaveAttribute('href', image.getAttribute('src'));
      expect(link).toHaveAttribute('download', 'ARGO - ' + view + '.svg');
    }

    await user.click(screen.getByRole('button', { name: 'Modifier' }));
    const length = screen.getByLabelText('Longueur hors tout (m)');
    await user.clear(length);
    expect(screen.queryByAltText('Vue de profil du remorqué')).not.toBeInTheDocument();
    expect(thumbnail()).toBeNull();
    await user.type(length, '36');
    await user.selectOptions(screen.getByLabelText('Étrave'), 'Oui');
    await user.selectOptions(screen.getByLabelText('Spud'), 'Non');
    const changed = towedShape({ ...asset, lengthOverallM: 36, hasBow: true, hasSpud: false })!;
    expect(plan()).toHaveAttribute('src', schematicUrl(changed, 'plan'));
    expect(thumbnail()).toHaveAttribute('src', schematicUrl(changed, 'profile'));
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Remorqué enregistré dans Supabase.')).toBeVisible();
    expect(plan()).toHaveAttribute('src', schematicUrl(changed, 'plan'));
    expect(profile()).toHaveAttribute('src', schematicUrl(changed, 'profile'));
    expect(thumbnail()).toHaveAttribute('src', schematicUrl(changed, 'profile'));
    expect(rpc).not.toHaveBeenCalledWith('projects_read_towed_drawing', expect.anything());
    expect(rpc).not.toHaveBeenCalledWith('projects_save_towed_drawings', expect.anything());
    expect(upload).not.toHaveBeenCalled();
  });

  it('keeps a failed drawing list visible as an error instead of assuming the files are missing', async () => {
    const user = userEvent.setup();
    const { client, rpc } = createClient();
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'Network' } });
    render(<TowedAssetCatalogDialog canManage client={client as never} onChanged={vi.fn()} onClose={vi.fn()} towedAssets={towedAssets} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Dessins enregistrés indisponibles');
    expect(screen.queryByText('Schéma automatique')).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: /ARGO/ }).querySelector('img')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Modifier' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Dessins enregistrés indisponibles');
    expect(screen.getByLabelText('Ajouter la vue de profil')).toBeEnabled();
    expect(screen.queryByText('Schéma automatique')).not.toBeInTheDocument();
  });

  it('indicates an unavailable uploaded plan and generates only the missing profile', async () => {
    const { client, rpc } = createClient();
    const path = '8/b6e99ea1-8c3f-4d9d-9891-b7b47584875a.png';
    rpc.mockResolvedValueOnce({ data: [{ id: 8, name: 'ARGO', path }], error: null })
      .mockResolvedValueOnce({ data: null, error: { message: 'Network' } });
    render(<TowedAssetCatalogDialog canManage client={client as never} onChanged={vi.fn()} onClose={vi.fn()} towedAssets={towedAssets} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Dessin indisponible');
    expect(screen.queryByAltText('Vue en plan du remorqué')).not.toBeInTheDocument();
    expect(screen.getByAltText('Vue de profil du remorqué')).toHaveAttribute('data-source', 'automatic');
    expect(screen.getAllByText('Schéma automatique')).toHaveLength(1);
  });

  it('keeps No and unknown distinct when clearing the bow or spud on an existing tow', async () => {
    const user = userEvent.setup();
    const { client, rpc } = createClient();
    render(<TowedAssetCatalogDialog canManage client={client as never} onChanged={vi.fn()} onClose={vi.fn()} towedAssets={towedAssets} />);
    expect(screen.getByText('Étrave').nextElementSibling).toHaveTextContent(/^Non$/);
    expect(screen.getByText('Spud').nextElementSibling).toHaveTextContent('Oui');
    await user.click(screen.getByRole('button', { name: 'Modifier' }));
    expect(screen.getByLabelText('Étrave')).toHaveDisplayValue('Non');
    await user.selectOptions(screen.getByLabelText('Spud'), 'Non renseigné');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Remorqué enregistré dans Supabase.')).toBeVisible();
    expect(rpc).toHaveBeenCalledWith('projects_save_towed_asset', expect.objectContaining({
      target_towed_asset_id: 8, target_has_bow: false, target_has_spud: null,
    }));
    expect(screen.getByText('Étrave').nextElementSibling).toHaveTextContent(/^Non$/);
    expect(screen.getByText('Spud').nextElementSibling).toHaveTextContent('Non renseigné');
  });

  it('prefers the saved profile in the tow list and falls back to the photo then the icon on image errors', async () => {
    const { client, rpc } = createClient();
    const profilePath = '8/b6e99ea1-8c3f-4d9d-9891-b7b47584875a.png';
    const photoUrl = 'https://photos.example/argo.jpg';
    rpc.mockImplementation(async (name, args) => {
      if (name === 'projects_towed_drawing_sources') return { data: [{ id: 8, name: 'ARGO', path: '', profilePath }], error: null };
      if (name === 'projects_read_towed_drawing' && args?.p_path === profilePath) {
        return { data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC', error: null };
      }
      return { data: null, error: null };
    });
    render(<TowedAssetCatalogDialog canManage client={client as never} onChanged={vi.fn()} onClose={vi.fn()}
      towedAssets={[{ ...towedAssets[0], id: 9, name: 'ALPHA BARGE' }, { ...towedAssets[0], photoUrl }]} />);

    const option = screen.getByRole('option', { name: /ARGO/ });
    const thumbnail = () => option.querySelector('img');
    await waitFor(() => expect(thumbnail()).toHaveAttribute('data-source', 'profile'));
    expect(thumbnail()).toHaveAttribute('alt', '');
    expect(option).toHaveAttribute('aria-selected', 'false');
    fireEvent.error(thumbnail()!);
    await waitFor(() => expect(thumbnail()).toHaveAttribute('data-source', 'photo'));
    expect(thumbnail()).toHaveAttribute('src', photoUrl);
    expect(thumbnail()).toHaveAttribute('alt', '');
    fireEvent.error(thumbnail()!);
    await waitFor(() => expect(thumbnail()).toBeNull());
    expect(option.querySelector('svg')).toBeInTheDocument();
  });

  it('prefers the private photo over a generated profile and keeps the icon without dimensions or media', async () => {
    const { client, rpc, createSignedUrl } = createClient();
    const path = '8/b6e99ea1-8c3f-4d9d-9891-b7b47584875a.png';
    const signedUrl = 'https://photos.example/argo.jpg?token=preview';
    createSignedUrl.mockResolvedValue({ data: { signedUrl }, error: null });
    rpc.mockImplementation(async name => ({
      data: name === 'projects_towed_drawing_sources' ? [{ id: 8, name: 'ARGO', path }] : null, error: null,
    }));
    render(<TowedAssetCatalogDialog canManage client={client as never} onChanged={vi.fn()} onClose={vi.fn()}
      towedAssets={[{ ...towedAssets[0], id: 9, name: 'ALPHA BARGE', breadthOverallM: null }, { ...towedAssets[0], photoStoragePath: 'towed-assets/8/photo.jpg' }]} />);

    const argo = screen.getByRole('option', { name: /ARGO/ });
    await waitFor(() => expect(argo.querySelector('img')).toHaveAttribute('src', signedUrl));
    expect(argo.querySelector('img')).toHaveAttribute('data-source', 'photo');
    fireEvent.error(argo.querySelector('img')!);
    await waitFor(() => expect(argo.querySelector('img')).toHaveAttribute('data-source', 'automatic'));
    expect(rpc).not.toHaveBeenCalledWith('projects_read_towed_drawing', { p_path: path });
    const barge = screen.getByRole('option', { name: /BARGE/ });
    expect(barge.querySelector('img')).toBeNull();
    expect(barge.querySelector('svg')).toBeInTheDocument();
  });

  it('replaces the plan view without touching the profile, photo or prior drawing', async () => {
    const user = userEvent.setup();
    const { client, rpc, remove, upload } = createClient();
    const original = '8/b6e99ea1-8c3f-4d9d-9891-b7b47584875a.png';
    const replacement = '8/b6e99ea1-8c3f-4d9d-9891-b7b47584875b.jpg';
    const profilePath = '8/b6e99ea1-8c3f-4d9d-9891-b7b47584875c.jpg';
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC';
    const jpg = new Uint8Array([255, 216, 255, 1, 2, 3, 4, 5, 6, 7]);
    rpc.mockImplementation(async (name, args) => {
      if (name === 'projects_towed_drawing_sources') return { data: [{ id: 8, name: 'ARGO', path: original, profilePath }], error: null };
      if (name === 'projects_read_towed_drawing') return {
        data: args?.p_path === original ? png : btoa(String.fromCharCode(...jpg)), error: null,
      };
      return { data: name === 'projects_save_towed_drawings' ? { path: replacement, profilePath } : 8, error: null };
    });
    const onChanged = vi.fn();
    render(<TowedAssetCatalogDialog canManage client={client as never} onChanged={onChanged} onClose={vi.fn()}
      towedAssets={[{ ...towedAssets[0], photoStoragePath: 'towed-assets/8/photo.jpg' }]} />);
    expect(await screen.findByAltText('Vue en plan du remorqué')).toBeVisible();
    expect(await screen.findByAltText('Vue de profil du remorqué')).toBeVisible();
    expect(screen.queryByText('Schéma automatique')).not.toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith('projects_read_towed_drawing', { p_path: original });
    expect(rpc).toHaveBeenCalledWith('projects_read_towed_drawing', { p_path: profilePath });
    await user.click(screen.getByRole('button', { name: 'Modifier' }));
    const input = screen.getByLabelText('Remplacer la vue en plan');
    const file = new File([jpg], 'pont.jpg', { type: 'image/jpeg' });
    await user.upload(input, file);
    await user.click(screen.getByRole('button', { name: 'Annuler le choix · Vue en plan' }));
    expect(screen.queryByText('pont.jpg')).not.toBeInTheDocument();
    await user.upload(input, file);
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledOnce());
    expect(rpc).toHaveBeenCalledWith('projects_save_towed_asset', expect.objectContaining({
      target_photo_storage_path: 'towed-assets/8/photo.jpg', target_has_bow: false, target_has_spud: true,
    }));
    expect(rpc).toHaveBeenCalledWith('projects_save_towed_drawings', {
      p_asset_id: 8, p_plan: btoa(String.fromCharCode(...jpg)), p_profile: null,
    });
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('projects_read_towed_drawing', { p_path: replacement }));
    expect(await screen.findByAltText('Vue de profil du remorqué')).toBeVisible();
    expect(upload).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it('accepts a profile on its own and lets the user cancel the plan upload independently', async () => {
    const user = userEvent.setup();
    const { client, rpc } = createClient();
    const profilePath = '8/b6e99ea1-8c3f-4d9d-9891-b7b47584875a.png';
    const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1]);
    const png = btoa(String.fromCharCode(...bytes));
    rpc.mockImplementation(async name => {
      if (name === 'projects_towed_drawing_sources') return { data: [], error: null };
      if (name === 'projects_save_towed_drawings') return { data: { path: '', profilePath }, error: null };
      if (name === 'projects_read_towed_drawing') return { data: png, error: null };
      return { data: 8, error: null };
    });
    render(<TowedAssetCatalogDialog canManage client={client as never} onChanged={vi.fn()} onClose={vi.fn()} towedAssets={towedAssets} />);
    await user.click(screen.getByRole('button', { name: 'Modifier' }));
    await user.upload(screen.getByLabelText('Ajouter la vue de profil'), new File([bytes], 'profil.png', { type: 'image/png' }));
    await user.upload(screen.getByLabelText('Ajouter la vue en plan'), new File([bytes], 'pont.png', { type: 'image/png' }));
    expect(screen.queryByText('Schéma automatique')).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: /ARGO/ }).querySelector('img')).toHaveAttribute('data-source', 'profile');
    await user.click(screen.getByRole('button', { name: 'Annuler le choix · Vue en plan' }));
    expect(screen.getByAltText('Vue en plan du remorqué')).toHaveAttribute('data-source', 'automatic');
    expect(screen.queryByText('pont.png')).not.toBeInTheDocument();
    expect(screen.getByText('profil.png')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Remorqué enregistré dans Supabase.')).toBeVisible();
    expect(rpc).toHaveBeenCalledWith('projects_save_towed_drawings', { p_asset_id: 8, p_plan: null, p_profile: png });
    expect(await screen.findByAltText('Vue de profil du remorqué')).toBeVisible();
    expect(screen.getByAltText('Vue de profil du remorqué')).not.toHaveAttribute('data-source', 'automatic');
    expect(screen.getByAltText('Vue en plan du remorqué')).toHaveAttribute('data-source', 'automatic');
    expect(rpc).toHaveBeenCalledWith('projects_read_towed_drawing', { p_path: profilePath });
    expect(rpc).not.toHaveBeenCalledWith('projects_read_towed_drawing', { p_path: '' });
    await user.click(screen.getByRole('button', { name: 'Modifier' }));
    expect(screen.getByLabelText('Remplacer la vue de profil')).toBeInTheDocument();
    expect(screen.getByLabelText('Ajouter la vue en plan')).toBeInTheDocument();
  });

  it('validates both images before writing the asset and clears a pending profile on cancellation', async () => {
    const user = userEvent.setup();
    const { client, rpc } = createClient();
    render(<TowedAssetCatalogDialog canManage client={client as never} onChanged={vi.fn()} onClose={vi.fn()} towedAssets={towedAssets} />);
    await user.click(screen.getByRole('button', { name: 'Modifier' }));
    await user.upload(screen.getByLabelText('Ajouter la vue de profil'), new File(['invalid'], 'profil.jpg', { type: 'image/jpeg' }));
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('PNG ou JPEG');
    expect(rpc).not.toHaveBeenCalledWith('projects_save_towed_asset', expect.anything());
    expect(rpc).not.toHaveBeenCalledWith('projects_save_towed_drawings', expect.anything());
    await user.click(screen.getByRole('button', { name: 'Annuler' }));
    await user.click(screen.getByRole('button', { name: 'Modifier' }));
    expect(screen.queryByText('profil.jpg')).not.toBeInTheDocument();
  });

  it('retains both drawing choices, saved id and photo if the upload fails, then retries without a duplicate', async () => {
    const user = userEvent.setup();
    const { client, rpc, remove, upload } = createClient();
    let fails = true;
    rpc.mockImplementation(async name => {
      if (name === 'projects_towed_drawing_sources') return { data: [], error: null };
      if (name === 'projects_save_towed_drawings') {
        if (fails) return { data: null, error: { message: 'Network' } };
        return { data: {
          path: '9/b6e99ea1-8c3f-4d9d-9891-b7b47584875b.png',
          profilePath: '9/b6e99ea1-8c3f-4d9d-9891-b7b47584875c.png',
        }, error: null };
      }
      if (name === 'projects_read_towed_drawing') return { data: btoa(String.fromCharCode(137, 80, 78, 71, 13, 10, 26, 10, 1)), error: null };
      return { data: 9, error: null };
    });
    render(<TowedAssetCatalogDialog canManage client={client as never} onChanged={vi.fn()} onClose={vi.fn()} towedAssets={towedAssets} />);
    await user.click(screen.getByRole('button', { name: 'Ajouter' }));
    await user.type(screen.getByLabelText('Nom *'), 'NEW');
    await user.upload(screen.getByLabelText('Ajouter une photo'), new File(['photo'], 'pont.webp', { type: 'image/webp' }));
    const plan = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1]);
    const profile = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 2]);
    await user.upload(screen.getByLabelText('Ajouter la vue en plan'), new File([plan], 'pont.png', { type: 'image/png' }));
    await user.upload(screen.getByLabelText('Ajouter la vue de profil'), new File([profile], 'profil.png', { type: 'image/png' }));
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Fiche enregistrée');
    expect(screen.getByText('pont.png')).toBeVisible();
    expect(screen.getByText('profil.png')).toBeVisible();
    fails = false;
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Remorqué enregistré dans Supabase.')).toBeVisible();
    const ids = rpc.mock.calls.filter(([name]) => name === 'projects_save_towed_asset').map(([, args]) => args?.target_towed_asset_id);
    expect(ids).toEqual([null, 9, 9]);
    const payload = { p_asset_id: 9, p_plan: btoa(String.fromCharCode(...plan)), p_profile: btoa(String.fromCharCode(...profile)) };
    expect(rpc.mock.calls.filter(([name]) => name === 'projects_save_towed_drawings').map(([, args]) => args)).toEqual([payload, payload]);
    expect(upload).toHaveBeenCalledTimes(1);
    expect(remove).not.toHaveBeenCalled();
  });

  it('does not request company drawings or expose drawing edits to a read-only profile', () => {
    const { client, rpc } = createClient();
    render(<TowedAssetCatalogDialog canManage={false} client={client as never} onChanged={vi.fn()} onClose={vi.fn()} towedAssets={towedAssets} />);
    expect(screen.queryByRole('button', { name: 'Modifier' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Ajouter la vue en plan')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Ajouter la vue de profil')).not.toBeInTheDocument();
    expect(screen.queryByText('Schéma automatique')).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: /ARGO/ }).querySelector('img')).toBeNull();
    expect(screen.queryByLabelText('Spud')).not.toBeInTheDocument();
    expect(screen.getByText('Étrave').nextElementSibling).toHaveTextContent(/^Non$/);
    expect(screen.getByText('Spud').nextElementSibling).toHaveTextContent('Oui');
    expect(rpc).not.toHaveBeenCalled();
  });

  it('uses controlled archive RPCs for deletion and keeps the dialog open on conflicts', async () => {
    const user = userEvent.setup();
    const { client, rpc } = createClient();
    rpc.mockImplementation(async (functionName: string) => (
      functionName === 'clients_archive'
        ? { data: null, error: { message: 'Ce client est utilisé par un projet actif et ne peut pas être supprimé.' } }
        : { data: null, error: null }
    ));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(
      <ClientCatalogDialog
        canManage
        client={client as never}
        clients={clients}
        onChanged={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    const detail = screen.getByRole('region', { name: 'Données du client' });
    await user.click(within(detail).getByRole('button', { name: 'Supprimer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('utilisé par un projet actif');
    expect(screen.getByRole('dialog', { name: 'Liste des clients' })).toBeInTheDocument();
  });
});
