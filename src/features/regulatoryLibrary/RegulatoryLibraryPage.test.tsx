import type { SupabaseClient } from '@supabase/supabase-js';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useState } from 'react';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthProvider';
import { RequireAuth } from '../auth/RequireAuth';
import { APP_MODULES, type AppModule } from '../permissions/moduleAccess';
import type { RoleKey } from '../permissions/roles';
import { fetchCurrentUserRoles } from '../profiles/profileQueries';
import type { AppShellOutletContext } from '../shell/AppShell';
import { RegulatoryLibraryPage } from './RegulatoryLibraryPage';
import { REGULATORY_REFERENCE_TEXTS, RegulatoryDeletionConflictError, RegulatorySourceChangedError, type RegulatoryCategory, type RegulatoryReview, type RegulatoryText } from './regulatoryModel';
import { deleteRegulatoryPreviewText, previewRegulatoryFavorites, readRegulatoryPreview, writeRegulatoryPreview } from './regulatoryPreview';
import { fetchRegulatoryFavorites, fetchRegulatoryLibrary, recordRegulatoryReview, saveRegulatoryText, setRegulatoryFavorite } from './regulatoryQueries';

vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: {},
  getDocument: () => ({ promise: Promise.resolve({ numPages: 12 }), destroy: async () => {} }),
}));

vi.mock('./regulatoryQueries', () => ({
  fetchRegulatoryFavorites: vi.fn(),
  setRegulatoryFavorite: vi.fn(),
  fetchRegulatoryLibrary: vi.fn(),
  recordRegulatoryReview: vi.fn(),
  saveRegulatoryText: vi.fn(),
}));

const NOW = '2026-10-01T10:00:00.000Z';
const division160 = REGULATORY_REFERENCE_TEXTS.find((text) => text.sort_order === 160)!;
const division213 = REGULATORY_REFERENCE_TEXTS.find((text) => text.sort_order === 213)!;
const regulatoryModules = APP_MODULES.filter((module) => module.family === 'Bibliothèque Réglementaire');

function reviewFor(text: RegulatoryText, overrides: Partial<RegulatoryReview> = {}): RegulatoryReview {
  return {
    id: `review-${text.id}`, text_id: text.id, reviewed_at: '2026-09-15T10:00:00.000Z',
    reviewer_name: 'Équipe Armement', has_updates: false, updates: '', title_snapshot: text.title, url_snapshot: text.url, ...overrides,
  };
}

// Load roles from each authenticated account's user_roles fixture, like AppShell.
// No session role simulation or rolesOverride is used for the crew profiles.
function ProfileOutlet({ client, visibleModules, previewMode }: { client: SupabaseClient; visibleModules: AppModule[]; previewMode: boolean }) {
  const [roles, setRoles] = useState<RoleKey[] | null>(null);
  useEffect(() => { void fetchCurrentUserRoles(client).then(setRoles); }, [client]);
  return roles ? <Outlet context={{ roles, client, visibleModules, previewMode, currentPerson: null } satisfies AppShellOutletContext} /> : <p>Chargement du profil…</p>;
}

function renderProfile(role: RoleKey = 'armement', category?: RegulatoryCategory, visibleModules = regulatoryModules, previewMode = false) {
  const user = { id: `${role}-regulatory-page-fixture`, email: `${role}@example.test` };
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: { user } }, error: null }),
      onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
    },
    from: vi.fn((table: string) => {
      if (table === 'user_roles') return { select: vi.fn().mockResolvedValue({ data: [{ role_key: role }], error: null }) };
      throw new Error(`Unexpected profile fixture table: ${table}`);
    }),
  };
  render(<AuthProvider client={client as never}><MemoryRouter initialEntries={['/library']}><Routes>
    <Route element={<RequireAuth />}><Route element={<ProfileOutlet client={client as never} visibleModules={visibleModules} previewMode={previewMode} />}>
      <Route path="library" element={<RegulatoryLibraryPage category={category} />} />
    </Route></Route>
  </Routes></MemoryRouter></AuthProvider>);
  return client;
}

async function watchTable() { return screen.findByRole('table', { name: 'Suivi des revues des textes réglementaires' }); }
function rowFor(text: RegulatoryText) {
  return within(screen.getByRole('table', { name: 'Suivi des revues des textes réglementaires' })).getByRole('link', { name: `${text.title} (nouvel onglet)` }).closest('tr')!;
}

beforeEach(() => {
  vi.resetAllMocks();
  previewRegulatoryFavorites.clear();
  vi.mocked(fetchRegulatoryFavorites).mockResolvedValue(new Set());
  writeRegulatoryPreview({ texts: REGULATORY_REFERENCE_TEXTS, reviews: [] });
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
  vi.mocked(fetchRegulatoryLibrary).mockResolvedValue({ texts: REGULATORY_REFERENCE_TEXTS, reviews: [] });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

function mockPdfDownload() {
  const download = vi.fn().mockImplementation(async () => new Response('%PDF-1.7'));
  vi.stubGlobal('fetch', download);
  return download;
}

describe('regulatory library page', () => {
  it('opens the two categories from the overview and shows the review date, updates and monthly alarm', async () => {
    vi.mocked(fetchRegulatoryLibrary).mockResolvedValue({ texts: REGULATORY_REFERENCE_TEXTS, reviews: [
      reviewFor(division160, { reviewed_at: '2026-08-30T10:00:00.000Z', has_updates: true, updates: 'Article 3 : nouvelle procédure de sécurité.' }),
      reviewFor(division213),
    ] });
    renderProfile();
    await watchTable();
    const categories = within(screen.getByRole('navigation', { name: 'Rubriques réglementaires' }));
    expect(categories.getByRole('link', { name: /Sécurité Maritime/ })).toHaveAttribute('href', '/modules/regulatorySafety');
    expect(categories.getByRole('link', { name: /Code des Transports/ })).toHaveAttribute('href', '/modules/regulatoryTransport');
    expect(within(rowFor(division160)).getByText('30/08/2026')).toBeVisible();
    expect(within(rowFor(division160)).getByText('Article 3 : nouvelle procédure de sécurité.')).toBeVisible();
    expect(within(rowFor(division160)).getByText('En retard')).toBeVisible();
    expect(within(rowFor(division213)).getByText('À jour')).toBeVisible();
    expect(screen.getByText('5 revues à réaliser')).toBeVisible();
  });

  it('keeps the selected maritime sources and opens the Division 214 PDF reader', async () => {
    const download = mockPdfDownload();
    vi.mocked(fetchRegulatoryFavorites).mockResolvedValue(new Set(REGULATORY_REFERENCE_TEXTS.map((text) => text.id)));
    renderProfile('armement', 'safety');
    await watchTable();
    const sources = within(screen.getByRole('region', { name: 'Sources réglementaires' }));
    const primary = REGULATORY_REFERENCE_TEXTS.find((text) => text.category === 'safety' && text.is_primary)!;
    expect(sources.getByRole('link', { name: 'Ouvrir le site officiel' })).toHaveAttribute('href', primary.url);
    for (const text of REGULATORY_REFERENCE_TEXTS.filter((text) => text.category === 'safety' && !text.is_primary)) {
      const anchor = sources.getByRole('link', { name: `${text.title} (nouvel onglet)` });
      expect(anchor).toHaveAttribute('href', text.url);
      expect(anchor).toHaveAttribute('target', '_blank');
      expect(anchor).toHaveAttribute('rel', 'noopener noreferrer');
    }
    const division214 = REGULATORY_REFERENCE_TEXTS.find((text) => text.sort_order === 214)!;
    const directLink = sources.getByRole('link', { name: `${division214.title} (nouvel onglet)` });
    await userEvent.setup().click(within(directLink.closest('article')!).getByRole('button', { name: 'Lire le PDF dans SeaPilot' }));
    const reader = sources.getByRole('region', { name: `Lecteur PDF · ${division214.title}` });
    expect(await within(reader).findByText('Page 1 sur 12')).toBeVisible();
    expect(download).toHaveBeenCalledWith('/api/regulatory-pdf?division=214', expect.anything());
    expect(document.querySelector('iframe, object, embed')).toBeNull();
    expect(sources.getByRole('link', { name: 'Ouvrir le PDF' })).toHaveAttribute('href', division214.url);
    expect(screen.queryByRole('link', { name: /^Code des Transports \(nouvel onglet\)$/ })).not.toBeInTheDocument();
  });

  it('uses the supplied Legifrance href on the transport page', async () => {
    renderProfile('armement', 'transport');
    await watchTable();
    const sources = within(screen.getByRole('region', { name: 'Sources réglementaires' }));
    expect(sources.getByRole('link', { name: 'Ouvrir le site officiel' })).toHaveAttribute('href', 'https://www.legifrance.gouv.fr/loda/id/LEGISCTA000043341020');
    expect(screen.queryByRole('button', { name: 'Lire le PDF dans SeaPilot' })).not.toBeInTheDocument();
  });

  it.each(['marin', 'capitaine'] as const)('lets an authenticated %s star a PDF without modifying shared references', async (role) => {
    const download = mockPdfDownload();
    const user = userEvent.setup();
    const client = renderProfile(role, 'safety');
    await watchTable();
    const favorites = within(screen.getByRole('region', { name: 'Mes favoris' }));
    expect(favorites.queryByRole('article')).not.toBeInTheDocument();
    expect(screen.queryByText('Liens directs')).not.toBeInTheDocument();
    const row = within(rowFor(division160));
    await user.click(row.getByRole('button', { name: 'Lire le PDF dans SeaPilot' }));
    expect(await screen.findByText('Page 1 sur 12')).toBeVisible();
    expect(download).toHaveBeenCalledWith('/api/regulatory-pdf?division=160', expect.objectContaining({
      credentials: 'same-origin', referrerPolicy: 'no-referrer',
    }));
    expect(document.querySelector('iframe, object, embed')).toBeNull();
    await user.click(row.getByRole('button', { name: /Ajouter .* aux favoris/ }));
    expect(setRegulatoryFavorite).toHaveBeenCalledWith(client, division160.id, true);
    expect(favorites.getByRole('link')).toHaveAttribute('href', division160.url);
    expect(row.getByRole('button', { name: /Retirer .* des favoris/ })).toHaveAttribute('aria-pressed', 'true');
    await user.click(favorites.getByRole('button', { name: /Retirer .* des favoris/ }));
    expect(setRegulatoryFavorite).toHaveBeenLastCalledWith(client, division160.id, false);
    expect(favorites.queryByRole('article')).not.toBeInTheDocument();
    expect(row.getByRole('link', { name: /Division 160/ })).toBeVisible();
    expect(screen.getByText('5 revues à réaliser')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Ajouter un lien' })).not.toBeInTheDocument();
    expect(saveRegulatoryText).not.toHaveBeenCalled();
    expect(recordRegulatoryReview).not.toHaveBeenCalled();
  });

  it('keeps the updated PDF link distinct from the private attachment if the external host denies reading', async () => {
    const download = mockPdfDownload().mockRejectedValueOnce(new TypeError('Fetch failed'));
    const text = { ...division160, url: 'https://example.org/new.PDF?v=2', attachment_path: 'private/file.pdf', attachment_name: 'Copie.pdf' };
    vi.mocked(fetchRegulatoryLibrary).mockResolvedValue({ texts: [text], reviews: [] });
    vi.mocked(fetchRegulatoryFavorites).mockResolvedValue(new Set([text.id]));
    renderProfile('armement', 'safety');
    const card = within(await screen.findByRole('article', { name: text.title }));
    await userEvent.setup().click(card.getByRole('button', { name: 'Lire le PDF dans SeaPilot' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Ouvrir le PDF');
    expect(download).toHaveBeenCalledWith(text.url, expect.objectContaining({ credentials: 'omit', referrerPolicy: 'no-referrer' }));
    expect(card.getByRole('button', { name: 'Télécharger Copie.pdf' })).toBeVisible();
    const link = screen.getByRole('link', { name: 'Ouvrir le PDF' });
    expect(link).toHaveAttribute('href', text.url);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(document.querySelector('iframe, object, embed')).toBeNull();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText('Page 1 sur 12')).toBeVisible();
  });

  it('chooses a saved transport link independently of the watch search and preserves other categories', async () => {
    const user = userEvent.setup();
    const transport: RegulatoryText = { ...division160, id: 'attestation', category: 'transport', title: 'Attestation Remorquage', url: 'https://example.org/a' };
    vi.mocked(fetchRegulatoryFavorites).mockResolvedValue(new Set([division160.id]));
    vi.mocked(fetchRegulatoryLibrary).mockResolvedValue({ texts: [...REGULATORY_REFERENCE_TEXTS, transport], reviews: [] });
    const client = renderProfile('admin', 'transport');
    await watchTable();
    await user.type(screen.getByRole('textbox', { name: 'Rechercher un texte' }), 'absent');
    const favorites = within(screen.getByRole('region', { name: 'Mes favoris' }));
    expect(favorites.queryByRole('article')).not.toBeInTheDocument();
    await user.click(favorites.getByRole('button', { name: 'Choisir mes favoris' }));
    const chooser = within(screen.getByRole('dialog', { name: 'Choisir mes favoris' }));
    expect(chooser.queryByText(division160.title)).not.toBeInTheDocument();
    expect(chooser.getByRole('button', { name: 'Ajouter Code des Transports aux favoris' })).toBeVisible();
    await user.click(chooser.getByRole('button', { name: 'Ajouter Attestation Remorquage aux favoris' }));
    expect(setRegulatoryFavorite).toHaveBeenCalledExactlyOnceWith(client, transport.id, true);
    await user.click(chooser.getByRole('button', { name: 'Terminé' }));
    expect(favorites.getByRole('link')).toHaveAttribute('href', transport.url);
    expect(favorites.getByRole('link')).toHaveAttribute('title', transport.title);
    expect(screen.getByText('Aucun texte ne correspond à votre recherche.')).toBeVisible();
  });

  it('keeps the watch list usable on loading failure and does not lose a favorite if the write fails', async () => {
    vi.mocked(fetchRegulatoryFavorites).mockRejectedValueOnce(new Error()).mockResolvedValueOnce(new Set([division213.id]));
    vi.mocked(setRegulatoryFavorite).mockRejectedValueOnce(new Error());
    const user = userEvent.setup();
    renderProfile('direction', 'safety');
    await watchTable();
    expect(screen.getByRole('alert')).toHaveTextContent('Impossible de charger vos favoris');
    expect(rowFor(division160)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Réessayer' }));
    const favorites = within(screen.getByRole('region', { name: 'Mes favoris' }));
    await user.click(favorites.getByRole('button', { name: /Retirer .* des favoris/ }));
    expect(favorites.getByRole('alert')).toHaveTextContent('inchangée');
    expect(favorites.getByRole('link')).toHaveAttribute('href', division213.url);
  });

  it('keeps demonstration preferences local and drops removed references', async () => {
    renderProfile('admin', 'safety', regulatoryModules, true);
    await watchTable();
    await userEvent.setup().click(within(rowFor(division160)).getByRole('button', { name: /Ajouter .* aux favoris/ }));
    expect(previewRegulatoryFavorites.has(division160.id)).toBe(true);
    deleteRegulatoryPreviewText(division160);
    expect(previewRegulatoryFavorites.has(division160.id)).toBe(false);
    expect(fetchRegulatoryFavorites).not.toHaveBeenCalled();
    expect(setRegulatoryFavorite).not.toHaveBeenCalled();
  });

  it('persists a custom link in its category and edits the saved record without duplicating it', async () => {
    const client = renderProfile();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Ajouter un lien' }));
    await user.type(screen.getByLabelText('Titre du texte'), '  Nouvelle référence  ');
    await user.type(screen.getByLabelText('Adresse du lien'), 'https://example.org/nouvelle-reference');
    await user.selectOptions(screen.getByLabelText('Rubrique'), 'transport');
    const custom: RegulatoryText = { id: 'custom-text', title: 'Nouvelle référence', url: 'https://example.org/nouvelle-reference', category: 'transport', is_primary: false, sort_order: 100 };
    vi.mocked(saveRegulatoryText).mockResolvedValue(custom);
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Référence enregistrée dans la bibliothèque partagée.')).toBeVisible();
    expect(saveRegulatoryText).toHaveBeenCalledWith(client, { title: custom.title, url: custom.url, category: 'transport' }, undefined, undefined);
    expect(within(rowFor(custom)).getByText('À revoir')).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: `Modifier le lien ${custom.title}` }));
    await user.clear(screen.getByLabelText('Titre du texte'));
    await user.type(screen.getByLabelText('Titre du texte'), 'Référence actualisée');
    vi.mocked(saveRegulatoryText).mockResolvedValue({ ...custom, title: 'Référence actualisée' });
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await screen.findByRole('link', { name: 'Référence actualisée (nouvel onglet)' });
    expect(saveRegulatoryText).toHaveBeenLastCalledWith(client, { title: 'Référence actualisée', url: custom.url, category: 'transport', is_primary: false, sort_order: 100 }, custom.id, undefined);
    expect(screen.queryByRole('link', { name: 'Nouvelle référence (nouvel onglet)' })).not.toBeInTheDocument();
  });

  it.each(['transport', 'safety'] as const)('accepts a completely empty %s reference without creating empty links', async category => {
    renderProfile('admin', category, regulatoryModules, true);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Ajouter un lien' }));
    expect(screen.getByLabelText('Rubrique')).toHaveValue(category);
    expect(screen.getByRole('dialog').querySelector('[required]')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    const row = (await screen.findByText('Référence sans titre')).closest('tr')!;
    expect(within(row).queryByRole('link')).toBeNull();
    await user.click(within(row).getByRole('button', { name: /Ajouter .* aux favoris/ }));
    const favorites = within(screen.getByRole('region', { name: 'Mes favoris' }));
    expect(favorites.getByText('Référence sans titre')).toBeVisible();
    expect(favorites.queryByRole('link')).toBeNull();
    expect(readRegulatoryPreview().texts.at(-1)).toMatchObject({ title: 'Référence sans titre', category, url: '' });
  });

  it('adds a file without a link, reviews it and preserves the previous file when a replacement is saved', async () => {
    renderProfile('armement', 'safety', regulatoryModules, true);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Ajouter un lien' }));
    await user.upload(screen.getByLabelText('Pièce jointe'), new File(['report'], 'Attestation.pdf', { type: 'application/pdf' }));
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    const row = (await screen.findByRole('button', { name: 'Télécharger Attestation.pdf' })).closest('tr')!;
    expect(within(row).queryByRole('link')).toBeNull();
    await user.click(within(row).getByRole('button', { name: 'Faire la revue de Attestation.pdf' }));
    expect(within(screen.getByRole('dialog')).queryByRole('link')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Valider la revue' }));
    expect(within(row).getByText('À jour')).toBeVisible();
    await user.click(within(row).getByRole('button', { name: /Modifier le lien/ }));
    await user.upload(screen.getByLabelText('Pièce jointe'), new File(['new'], 'Modifiée.pdf', { type: 'application/pdf' }));
    await user.type(screen.getByLabelText('Adresse du lien'), 'https://example.org/');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(within(row).getByText('À revoir')).toBeVisible();
    expect(within(row).getByRole('button', { name: 'Télécharger Modifiée.pdf' })).toBeVisible();
    expect(within(row).getByRole('link')).toHaveAttribute('href', 'https://example.org/');
    await user.click(within(row).getByRole('button', { name: 'Historique (1)' }));
    const history = within(screen.getByRole('dialog'));
    expect(history.getByRole('button', { name: 'Télécharger Attestation.pdf' })).toBeVisible();
    expect(history.queryByRole('link')).toBeNull();
    expect(saveRegulatoryText).not.toHaveBeenCalled();
  });

  it.each(['marin', 'capitaine'] as const)('presents the file alone or alongside a link to %s without allowing edits', async role => {
    const file = { attachment_path: 'private-id', attachment_name: 'Rapport.pdf' };
    const texts = [{ ...division160, ...file, url: '' }, { ...division213, ...file, attachment_path: 'other' }];
    vi.mocked(fetchRegulatoryLibrary).mockResolvedValue({ texts, reviews: [] });
    vi.mocked(fetchRegulatoryFavorites).mockResolvedValue(new Set(texts.map(text => text.id)));
    renderProfile(role, 'safety');
    const table = await watchTable();
    expect(within(table).getAllByRole('button', { name: 'Télécharger Rapport.pdf' })).toHaveLength(2);
    expect(table.querySelector('a[href=""]')).toBeNull();
    const favorites = within(screen.getByRole('region', { name: 'Mes favoris' }));
    expect(favorites.getAllByRole('button', { name: 'Télécharger Rapport.pdf' })).toHaveLength(2);
    expect(favorites.getByRole('link')).toHaveAttribute('href', division213.url);
    expect(screen.queryByRole('button', { name: /Modifier|Ajouter un lien/ })).toBeNull();
  });

  it('preserves entered link values when the server rejects the save', async () => {
    renderProfile();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Ajouter un lien' }));
    await user.type(screen.getByLabelText('Titre du texte'), 'Référence à conserver');
    await user.type(screen.getByLabelText('Adresse du lien'), 'https://example.org/reference');
    await user.selectOptions(screen.getByLabelText('Rubrique'), 'transport');
    vi.mocked(saveRegulatoryText).mockRejectedValue(new Error('Accès révoqué'));
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Accès révoqué');
    expect(screen.getByRole('dialog', { name: 'Ajouter un lien' })).toBeVisible();
    expect(screen.getByLabelText('Titre du texte')).toHaveValue('Référence à conserver');
    expect(screen.getByLabelText('Adresse du lien')).toHaveValue('https://example.org/reference');
    expect(screen.getByLabelText('Rubrique')).toHaveValue('transport');
    expect(screen.queryByRole('link', { name: 'Référence à conserver (nouvel onglet)' })).not.toBeInTheDocument();
  });

  it('requires a new review after a source URL changes and keeps the original source in history', async () => {
    vi.mocked(fetchRegulatoryLibrary).mockResolvedValue({ texts: [division160], reviews: [reviewFor(division160, { has_updates: true, updates: 'Modification de la source précédente.' })] });
    renderProfile();
    await watchTable();
    expect(within(rowFor(division160)).getByText('À jour')).toBeVisible();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: `Modifier le lien ${division160.title}` }));
    await user.clear(screen.getByLabelText('Adresse du lien'));
    const changed = { ...division160, url: 'https://example.org/division-160-nouvelle-version.pdf' };
    await user.type(screen.getByLabelText('Adresse du lien'), changed.url);
    vi.mocked(saveRegulatoryText).mockResolvedValue(changed);
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await screen.findByText('Référence enregistrée dans la bibliothèque partagée.');
    const row = within(rowFor(changed));
    expect(row.getByRole('link', { name: `${changed.title} (nouvel onglet)` })).toHaveAttribute('href', changed.url);
    expect(row.getByText('À revoir')).toBeVisible();
    expect(row.getByText('Aucune revue enregistrée')).toBeVisible();
    expect(screen.getByText('1 revue à réaliser')).toBeVisible();
    await user.click(row.getByRole('button', { name: 'Historique (1)' }));
    const history = within(screen.getByRole('dialog', { name: 'Historique des revues' }));
    expect(history.getByRole('link', { name: division160.title })).toHaveAttribute('href', division160.url);
    expect(history.getByText('Modification de la source précédente.')).toBeVisible();
  });

  it('keeps the reviewed title and URL in preview history and requires a new review after editing its source', async () => {
    renderProfile('armement', undefined, regulatoryModules, true);
    await watchTable();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: `Faire la revue de ${division160.title}` }));
    await user.click(screen.getByRole('button', { name: 'Valider la revue' }));
    expect(await screen.findByText('Revue ajoutée à cette démonstration. Elle ne sera pas enregistrée en production.')).toBeVisible();
    expect(within(rowFor(division160)).getByText('À jour')).toBeVisible();
    await user.click(screen.getByRole('button', { name: `Modifier le lien ${division160.title}` }));
    const changed = { ...division160, title: 'Division 160 - Nouvelle référence', url: 'https://example.org/division-160-nouvelle-version.pdf' };
    await user.clear(screen.getByLabelText('Titre du texte'));
    await user.type(screen.getByLabelText('Titre du texte'), changed.title);
    await user.clear(screen.getByLabelText('Adresse du lien'));
    await user.type(screen.getByLabelText('Adresse du lien'), changed.url);
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Référence enregistrée dans cette démonstration uniquement.')).toBeVisible();
    const row = within(rowFor(changed));
    expect(row.getByText('À revoir')).toBeVisible();
    expect(row.getByText('Aucune revue enregistrée')).toBeVisible();
    expect(screen.getByText('6 revues à réaliser')).toBeVisible();
    await user.click(row.getByRole('button', { name: 'Historique (1)' }));
    const history = within(screen.getByRole('dialog', { name: 'Historique des revues' }));
    expect(history.getByRole('link', { name: division160.title })).toHaveAttribute('href', division160.url);
    expect(history.getByText('Aucune mise à jour constatée')).toBeVisible();
    expect(history.queryByRole('link', { name: changed.title })).not.toBeInTheDocument();
    expect(() => deleteRegulatoryPreviewText(division160)).toThrow(RegulatoryDeletionConflictError);
    expect(readRegulatoryPreview().texts).toContainEqual(changed);
    expect(readRegulatoryPreview().reviews).toMatchObject([{ text_id: division160.id, url_snapshot: division160.url }]);
    expect(fetchRegulatoryLibrary).not.toHaveBeenCalled();
    expect(recordRegulatoryReview).not.toHaveBeenCalled();
    expect(saveRegulatoryText).not.toHaveBeenCalled();
  });

  it('omits a deleted preview link from the maritime sources, watch list and monthly count', async () => {
    deleteRegulatoryPreviewText(division160);
    expect(() => deleteRegulatoryPreviewText(division160)).toThrow(RegulatoryDeletionConflictError);
    renderProfile('admin', 'safety', regulatoryModules, true);
    await watchTable();
    expect(screen.queryByRole('link', { name: `${division160.title} (nouvel onglet)` })).not.toBeInTheDocument();
    expect(rowFor(division213)).toBeVisible();
    expect(screen.getByText('4 revues à réaliser')).toBeVisible();
    expect(fetchRegulatoryLibrary).not.toHaveBeenCalled();
  });

  it('shows an empty category after its last preview link is removed and accepts a replacement', async () => {
    const transport = REGULATORY_REFERENCE_TEXTS.find((text) => text.category === 'transport')!;
    deleteRegulatoryPreviewText(transport);
    renderProfile('admin', 'transport', regulatoryModules, true);
    expect(await screen.findByText('Aucun texte disponible dans cette rubrique.')).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Ouvrir le site officiel' })).not.toBeInTheDocument();
    expect(screen.queryByText('Les revues sont à jour')).not.toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Ajouter un lien' }));
    await user.type(screen.getByLabelText('Titre du texte'), 'Nouveau code');
    await user.type(screen.getByLabelText('Adresse du lien'), 'https://example.org/code');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('1 revue à réaliser')).toBeVisible();
    expect(readRegulatoryPreview().texts.filter((text) => text.category === 'transport')).toMatchObject([
      { title: 'Nouveau code', url: 'https://example.org/code' },
    ]);
    expect(saveRegulatoryText).not.toHaveBeenCalled();
  });

  it('records changed text updates, clears its alarm and preserves the previous review in history', async () => {
    const previous = reviewFor(division160, { id: 'previous-review', reviewed_at: '2026-08-30T10:00:00.000Z', has_updates: true, updates: 'Ancienne modification.' });
    vi.mocked(fetchRegulatoryLibrary).mockResolvedValue({ texts: [division160], reviews: [previous] });
    const client = renderProfile();
    await watchTable();
    expect(within(rowFor(division160)).getByText('En retard')).toBeVisible();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: `Faire la revue de ${division160.title}` }));
    expect(screen.getByRole('link', { name: 'Consulter la source avant la revue' })).toHaveAttribute('href', division160.url);
    await user.click(screen.getByRole('radio', { name: 'Des mises à jour ont été constatées' }));
    await user.type(screen.getByLabelText('Mises à jour constatées'), '  Article 5 : nouvelle fréquence de contrôle.  ');
    vi.mocked(recordRegulatoryReview).mockResolvedValue(reviewFor(division160, { id: 'current-review', reviewed_at: NOW, reviewer_name: 'Claire Armement', has_updates: true, updates: 'Article 5 : nouvelle fréquence de contrôle.' }));
    await user.click(screen.getByRole('button', { name: 'Valider la revue' }));
    expect(await screen.findByText('Revue enregistrée. La prochaine revue est prévue dans un mois.')).toBeVisible();
    expect(recordRegulatoryReview).toHaveBeenCalledWith(client, division160.id, { has_updates: true, updates: 'Article 5 : nouvelle fréquence de contrôle.' }, division160.url, undefined);
    expect(within(rowFor(division160)).getByText('À jour')).toBeVisible();
    expect(within(rowFor(division160)).getByText('01/10/2026')).toBeVisible();
    expect(within(rowFor(division160)).getByText('À renouveler le 01/11/2026')).toBeVisible();
    expect(screen.getByText('Les revues sont à jour')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Historique (2)' }));
    const history = within(screen.getByRole('dialog', { name: 'Historique des revues' }));
    expect(history.getByText('Article 5 : nouvelle fréquence de contrôle.')).toBeVisible();
    expect(history.getByText('Ancienne modification.')).toBeVisible();
    expect(history.getAllByRole('listitem')).toHaveLength(2);
    expect(within(history.getAllByRole('listitem')[0]).getByText('Claire Armement')).toBeVisible();
  });

  it('records an unchanged review distinctly from a list of changes', async () => {
    vi.mocked(fetchRegulatoryLibrary).mockResolvedValue({ texts: [division160], reviews: [] });
    const client = renderProfile('direction');
    await watchTable();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: `Faire la revue de ${division160.title}` }));
    expect(screen.getByRole('radio', { name: 'Aucune mise à jour constatée' })).toBeChecked();
    expect(screen.queryByLabelText('Mises à jour constatées')).not.toBeInTheDocument();
    vi.mocked(recordRegulatoryReview).mockResolvedValue(reviewFor(division160, { reviewed_at: NOW }));
    await user.click(screen.getByRole('button', { name: 'Valider la revue' }));
    await screen.findByText('Revue enregistrée. La prochaine revue est prévue dans un mois.');
    expect(recordRegulatoryReview).toHaveBeenCalledWith(client, division160.id, { has_updates: false, updates: '' }, division160.url, undefined);
    expect(within(rowFor(division160)).getByText('Aucune mise à jour constatée')).toBeVisible();
    expect(within(rowFor(division160)).getByText('À jour')).toBeVisible();
  });

  it('keeps a failed review open with its updates and retains the prior alarm', async () => {
    vi.mocked(fetchRegulatoryLibrary).mockResolvedValue({ texts: [division160], reviews: [] });
    renderProfile();
    await watchTable();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: `Faire la revue de ${division160.title}` }));
    await user.click(screen.getByRole('radio', { name: 'Des mises à jour ont été constatées' }));
    await user.type(screen.getByLabelText('Mises à jour constatées'), 'Modification à conserver.');
    vi.mocked(recordRegulatoryReview).mockRejectedValue(new Error('Connexion indisponible'));
    await user.click(screen.getByRole('button', { name: 'Valider la revue' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Connexion indisponible');
    expect(screen.getByRole('dialog', { name: 'Faire la revue' })).toBeVisible();
    expect(screen.getByLabelText('Mises à jour constatées')).toHaveValue('Modification à conserver.');
    expect(within(rowFor(division160)).getByText('À revoir')).toBeVisible();
    expect(screen.getByText('1 revue à réaliser')).toBeVisible();
  });

  it('reloads a changed source after a rejected stale review and validates only its new URL', async () => {
    const changed = { ...division160, url: 'https://example.org/division-160-mise-a-jour.pdf' };
    const previous = reviewFor(division160);
    vi.mocked(fetchRegulatoryLibrary)
      .mockResolvedValueOnce({ texts: [division160], reviews: [previous] })
      .mockResolvedValueOnce({ texts: [changed], reviews: [previous] });
    const client = renderProfile();
    await watchTable();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: `Faire la revue de ${division160.title}` }));
    expect(screen.getByRole('link', { name: 'Consulter la source avant la revue' })).toHaveAttribute('href', division160.url);
    await user.click(screen.getByRole('radio', { name: 'Des mises à jour ont été constatées' }));
    await user.type(screen.getByLabelText('Mises à jour constatées'), 'Observation de la source précédente.');
    const changedError = new RegulatorySourceChangedError();
    vi.mocked(recordRegulatoryReview).mockRejectedValueOnce(changedError);
    await user.click(screen.getByRole('button', { name: 'Valider la revue' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(changedError.message);
    expect(recordRegulatoryReview).toHaveBeenCalledWith(client, division160.id, { has_updates: true, updates: 'Observation de la source précédente.' }, division160.url, undefined);
    expect(screen.getByRole('dialog', { name: 'Faire la revue' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Valider la revue' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Recharger la bibliothèque' }));
    await waitFor(() => expect(within(rowFor(changed)).getByRole('link', { name: `${changed.title} (nouvel onglet)` })).toHaveAttribute('href', changed.url));
    expect(fetchRegulatoryLibrary).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(rowFor(changed)).getByText('À revoir')).toBeVisible();
    expect(screen.getByText('1 revue à réaliser')).toBeVisible();
    await user.click(screen.getByRole('button', { name: `Faire la revue de ${changed.title}` }));
    expect(screen.getByRole('link', { name: 'Consulter la source avant la revue' })).toHaveAttribute('href', changed.url);
    expect(screen.getByRole('radio', { name: 'Aucune mise à jour constatée' })).toBeChecked();
    vi.mocked(recordRegulatoryReview).mockResolvedValueOnce(reviewFor(changed, { id: 'new-source-review', reviewed_at: NOW }));
    await user.click(screen.getByRole('button', { name: 'Valider la revue' }));
    await screen.findByText('Revue enregistrée. La prochaine revue est prévue dans un mois.');
    expect(recordRegulatoryReview).toHaveBeenLastCalledWith(client, changed.id, { has_updates: false, updates: '' }, changed.url, undefined);
    expect(within(rowFor(changed)).getByText('À jour')).toBeVisible();
  });

  it('filters by accent-insensitive search and due status, with a no-results message', async () => {
    vi.mocked(fetchRegulatoryLibrary).mockResolvedValue({ texts: [division160, division213], reviews: [reviewFor(division213)] });
    renderProfile();
    await watchTable();
    const user = userEvent.setup();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Filtrer les revues' }), 'due');
    expect(within(rowFor(division160)).getByText('À revoir')).toBeVisible();
    expect(screen.queryByRole('link', { name: `${division213.title} (nouvel onglet)` })).not.toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Rechercher un texte' }), 'securite');
    expect(rowFor(division160)).toBeVisible();
    await user.clear(screen.getByRole('textbox', { name: 'Rechercher un texte' }));
    await user.type(screen.getByRole('textbox', { name: 'Rechercher un texte' }), 'référence absente');
    expect(screen.getByText('Aucun texte ne correspond à votre recherche.')).toBeVisible();
  });

  it('shows a retry after a loading error and renders the empty library after recovery', async () => {
    vi.mocked(fetchRegulatoryLibrary).mockRejectedValueOnce(new Error('Bibliothèque indisponible')).mockResolvedValueOnce({ texts: [], reviews: [] });
    renderProfile();
    expect(await screen.findByRole('alert')).toHaveTextContent('Bibliothèque indisponible');
    expect(screen.queryByRole('button', { name: 'Ajouter un lien' })).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText('Aucun texte disponible dans cette rubrique.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Ajouter un lien' })).toBeVisible();
    expect(fetchRegulatoryLibrary).toHaveBeenCalledTimes(2);
  });

  it.each(['marin', 'capitaine'] as const)('lets a real authenticated %s fixture consult sources and history without editing or reviewing', async (role) => {
    vi.mocked(fetchRegulatoryLibrary).mockResolvedValue({ texts: [division160], reviews: [reviewFor(division160)] });
    const client = renderProfile(role);
    await watchTable();
    expect(client.auth.getSession).toHaveBeenCalled();
    expect(client.from).toHaveBeenCalledWith('user_roles');
    expect(fetchRegulatoryLibrary).toHaveBeenCalledWith(client);
    expect(screen.queryByRole('button', { name: 'Ajouter un lien' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Faire la revue/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Modifier le lien/ })).not.toBeInTheDocument();
    expect(within(rowFor(division160)).getByRole('link', { name: 'Consulter' })).toHaveAttribute('href', division160.url);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Historique (1)' }));
    expect(screen.getByRole('dialog', { name: 'Historique des revues' })).toBeVisible();
    expect(saveRegulatoryText).not.toHaveBeenCalled();
    expect(recordRegulatoryReview).not.toHaveBeenCalled();
  });

  it('omits a denied category from the overview and its review table', async () => {
    renderProfile('armement', undefined, regulatoryModules.filter((module) => module.key !== 'regulatoryTransport'));
    await watchTable();
    expect(screen.queryByRole('link', { name: /Code des Transports/ })).not.toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Rubriques réglementaires' })).getAllByRole('link')).toHaveLength(1);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Ajouter un lien' }));
    expect(screen.getByLabelText('Rubrique')).toHaveValue('safety');
    expect(within(screen.getByLabelText('Rubrique')).getAllByRole('option')).toHaveLength(1);
    await waitFor(() => expect(screen.getByText('5 revues à réaliser')).toBeVisible());
  });
});
