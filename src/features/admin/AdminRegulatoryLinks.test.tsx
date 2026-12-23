import type { SupabaseClient } from '@supabase/supabase-js';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { APP_MODULES, type ModuleKey } from '../permissions/moduleAccess';
import type { RoleKey } from '../permissions/roles';
import { previewSupabaseClient } from '../preview/previewSupabaseClient';
import { REGULATORY_REFERENCE_TEXTS, type RegulatoryText } from '../regulatoryLibrary/regulatoryModel';
import { readRegulatoryPreview, writeRegulatoryPreview } from '../regulatoryLibrary/regulatoryPreview';
import { AdminPage } from './AdminPage';

const division = REGULATORY_REFERENCE_TEXTS[1];
const transport = REGULATORY_REFERENCE_TEXTS.find((text) => text.category === 'transport')!;
const modules: ModuleKey[] = ['admin', 'regulatoryLibrary', 'regulatorySafety', 'regulatoryTransport'];

function renderLinks({ role = 'admin', hidden, preview = false, failLoad = false, texts = [division, transport] }: {
  role?: RoleKey; hidden?: ModuleKey; preview?: boolean; failLoad?: boolean; texts?: RegulatoryText[];
} = {}) {
  const range = vi.fn().mockResolvedValue({ data: texts, error: null });
  if (failLoad) range.mockResolvedValueOnce({ data: null, error: { message: 'Unavailable' } });
  const from = vi.fn((table: string) => {
    if (table !== 'regulatory_texts') return previewSupabaseClient.from(table);
    return { select: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), range };
  });
  const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
  const client = { from, rpc } as unknown as SupabaseClient;
  const visibleModules = APP_MODULES.filter(({ key }) => modules.includes(key) && key !== hidden);
  render(
    <MemoryRouter initialEntries={['/modules/admin?section=regulatory']}>
      <Routes>
        <Route element={<Outlet context={{ roles: [role], visibleModules }} />}>
          <Route path="/modules/admin" element={<AdminPage client={client} previewMode={preview} />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
  return { user: userEvent.setup(), from, range, rpc };
}

afterEach(() => writeRegulatoryPreview({ texts: REGULATORY_REFERENCE_TEXTS, reviews: [] }));

describe('Administration · Liens réglementaires', () => {
  it('only loads links, allows cancellation and waits for confirmation from the server', async () => {
    const { user, from, rpc } = renderLinks();
    const remove = await screen.findByRole('button', { name: /Supprimer le lien Division 160/ });
    expect(from.mock.calls).toEqual([['regulatory_texts']]);
    expect(screen.getByRole('link', { name: 'Liens réglementaires' })).toHaveAttribute('aria-current', 'page');
    await user.click(remove);
    const dialog = within(screen.getByRole('dialog', { name: 'Supprimer ce lien ?' }));
    expect(dialog.getByText(division.title)).toBeVisible();
    expect(dialog.getByText(division.url)).toBeVisible();
    expect(dialog.getByText(/revues passées seront conservées/)).toBeVisible();
    await waitFor(() => expect(dialog.getByRole('button', { name: 'Fermer' })).toHaveFocus());
    await user.keyboard('{Escape}');
    expect(remove).toHaveFocus();
    expect(rpc).not.toHaveBeenCalled();

    let finish!: () => void;
    rpc.mockReturnValueOnce(new Promise((resolve) => {
      finish = () => resolve({ data: true, error: null });
    }));
    await user.click(remove);
    await user.click(screen.getByRole('button', { name: 'Supprimer le lien' }));
    expect(rpc).toHaveBeenCalledExactlyOnceWith('delete_regulatory_text', {
      p_text_id: division.id, p_category: 'safety', p_title: division.title, p_url: division.url,
    });
    expect(screen.getByRole('button', { name: 'Suppression…' })).toBeDisabled();
    expect(remove).toBeInTheDocument();
    finish();
    await waitFor(() => expect(screen.getByText(/Lien « Division 160.*supprimé/)).toHaveFocus());
    expect(remove).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Code des Transports' }));
    expect(screen.getByRole('link', { name: transport.title })).toBeVisible();
  });

  it.each(['', division.url])('confirms the attachment and guards against a file replacement with URL "%s"', async (url) => {
    const text = { ...division, url, attachment_name: 'Avis.pdf', attachment_path: 'private/avis-v1.pdf' };
    const { user, rpc } = renderLinks({ texts: [text] });
    const row = within(await screen.findByRole('listitem'));
    expect(row.getByText(text.title)).toBeVisible();
    expect(row.getByText('Pièce jointe · Avis.pdf')).toBeVisible();
    if (url) expect(row.getByRole('link')).toHaveAttribute('href', url);
    else expect(row.queryByRole('link')).not.toBeInTheDocument();

    await user.click(row.getByRole('button', { name: /Supprimer le lien/ }));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByText('Pièce jointe · Avis.pdf')).toBeVisible();
    expect(dialog.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByText(text.attachment_path)).not.toBeInTheDocument();
    rpc.mockResolvedValueOnce({ data: false, error: null });
    await user.click(dialog.getByRole('button', { name: 'Supprimer le lien' }));
    expect(rpc).toHaveBeenCalledExactlyOnceWith('delete_regulatory_text', {
      p_text_id: text.id, p_category: text.category, p_title: text.title, p_url: url, p_attachment_path: text.attachment_path,
    });
    expect(await dialog.findByRole('button', { name: 'Actualiser la liste' })).toBeVisible();
    expect(row.getByText(text.title)).toBeVisible();
  });

  it('removes a reference with a default title and no address or file', async () => {
    const text = { ...transport, is_primary: false, title: 'Référence sans titre', url: '' };
    const { user, rpc } = renderLinks({ texts: [text], hidden: 'regulatorySafety' });
    const row = within(await screen.findByRole('listitem'));
    expect(row.getByText(text.title)).toBeVisible();
    expect(row.queryByRole('link')).not.toBeInTheDocument();
    await user.click(row.getByRole('button', { name: 'Supprimer le lien Référence sans titre' }));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByText(text.title)).toBeVisible();
    expect(dialog.queryByText(/Pièce jointe/)).not.toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'Supprimer le lien' }));
    expect(rpc).toHaveBeenCalledExactlyOnceWith('delete_regulatory_text', {
      p_text_id: text.id, p_category: text.category, p_title: text.title, p_url: '',
    });
    expect(await screen.findByText('Aucun lien dans cette rubrique.')).toBeVisible();
  });

  it('can remove the last primary link and respects category visibility', async () => {
    const { user, rpc } = renderLinks({ hidden: 'regulatorySafety' });
    expect(screen.queryByRole('button', { name: 'Sécurité Maritime' })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Supprimer le lien Code des Transports' }));
    await user.click(screen.getByRole('button', { name: 'Supprimer le lien' }));
    expect(rpc).toHaveBeenCalledWith('delete_regulatory_text', expect.objectContaining({ p_category: 'transport', p_text_id: transport.id }));
    expect(await screen.findByText('Aucun lien dans cette rubrique.')).toBeVisible();
  });

  it('keeps the row on refusal and reloads a changed link before a new confirmation', async () => {
    const { user, rpc, range } = renderLinks();
    rpc.mockResolvedValueOnce({ data: null, error: { code: '42501' } }).mockResolvedValueOnce({ data: false, error: null });
    await user.click(await screen.findByRole('button', { name: /Supprimer le lien Division 160/ }));
    await user.click(screen.getByRole('button', { name: 'Supprimer le lien' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Votre profil');
    expect(screen.getByRole('link', { name: division.title })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Supprimer le lien' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('modifié ou supprimé');
    expect(screen.queryByRole('button', { name: 'Supprimer le lien' })).not.toBeInTheDocument();
    range.mockResolvedValueOnce({ data: [{ ...division, title: 'Nouvelle référence' }], error: null });
    await user.click(screen.getByRole('button', { name: 'Actualiser la liste' }));
    expect(await screen.findByRole('link', { name: 'Nouvelle référence' })).toBeVisible();
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it.each([{ role: 'direction' }, { role: 'armement' }, { hidden: 'admin' }, { hidden: 'regulatoryLibrary' }] as const)(
    'hides the section even on direct navigation without the required grants %o', async (options) => {
      const { from } = renderLinks(options);
      expect(screen.queryByRole('link', { name: 'Liens réglementaires' })).not.toBeInTheDocument();
      expect(from).not.toHaveBeenCalledWith('regulatory_texts');
      await screen.findByRole('heading', { name: 'Gestion des utilisateurs' });
    },
  );

  it('allows a retry after a load failure without substituting demo data', async () => {
    const { user, range } = renderLinks({ failLoad: true });
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de charger');
    expect(screen.queryByRole('button', { name: /Supprimer le lien/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByRole('link', { name: division.title })).toBeVisible();
    expect(range).toHaveBeenCalledTimes(2);
  });

  it('updates only the demo library in preview', async () => {
    const { user, from, rpc } = renderLinks({ preview: true });
    await user.click(await screen.findByRole('button', { name: /Supprimer le lien Division 160/ }));
    await user.click(screen.getByRole('button', { name: 'Supprimer le lien' }));
    expect(readRegulatoryPreview().texts).not.toContain(division);
    expect(readRegulatoryPreview().texts).toContain(transport);
    expect(from).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });
});
