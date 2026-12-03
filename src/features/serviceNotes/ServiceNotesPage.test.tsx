import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { previewSupabaseClient } from '../preview/previewSupabaseClient';
import type { AppShellOutletContext } from '../shell/AppShell';
import { buildServiceNoteLinkGroups, groupServiceNotesByYear, resolveServiceNoteAudiencePeople, ServiceNotesPage } from './ServiceNotesPage';
import type { ServiceNote, ServiceNoteLinkOption } from './serviceNoteQueries';
import * as serviceNoteQueries from './serviceNoteQueries';

function renderPage(roles: AppShellOutletContext['roles'] = ['admin']) {
  const context: AppShellOutletContext = {
    roles, client: previewSupabaseClient, previewMode: true,
    currentPerson: { id: 9301, firstName: 'Arthur', lastName: 'DEMO', functionLabel: 'Capitaine', gradeLabel: 'Capitaine 500', active: true, hiredOn: '2020-01-01', departedOn: '' },
  };
  render(<MemoryRouter initialEntries={['/modules/serviceNotes']}><Routes><Route element={<Outlet context={context} />}><Route path="modules/serviceNotes" element={<ServiceNotesPage />} /></Route></Routes></MemoryRouter>);
}

describe('ServiceNotesPage', () => {
  it.each(['source', 'attachment'] as const)('opens the %s popup during the click and navigates only after fresh authorization', async (kind) => {
    const notes = await serviceNoteQueries.fetchServiceNotes(previewSupabaseClient);
    const note = { ...notes.find((item) => item.status === 'published')!, id: 990, chronologyCode: 'NS CLOUD',
      sourceKind: 'sharepoint' as const, sourceWebUrl: 'https://fixture.sharepoint.com/Note.docx', sourceFileName: 'Note.docx',
      attachments: [{ id: 991, noteId: 990, kind: 'file' as const, displayName: 'Annexe cloud', storageBucket: '', storagePath: '',
        externalUrl: 'https://fixture.sharepoint.com/Annexe.pdf', linkedRecordId: null, mimeType: 'application/pdf', fileSizeBytes: 4, sortOrder: 0 }],
    };
    const fetch = vi.spyOn(serviceNoteQueries, 'fetchServiceNotes').mockResolvedValue([note]);
    let resolve!: (value: string) => void;
    const pending = new Promise<string>((done) => { resolve = done; });
    const read = kind === 'source' ? vi.spyOn(serviceNoteQueries, 'createServiceNoteSourceUrl').mockReturnValue(pending)
      : vi.spyOn(serviceNoteQueries, 'createServiceNoteAttachmentUrl').mockReturnValue(pending);
    const tab = { opener: window, location: { replace: vi.fn() }, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    try {
      renderPage();
      fireEvent.click(await screen.findByText('NS CLOUD'));
      fireEvent.click(await screen.findByRole('button', { name: kind === 'source' ? 'Ouvrir source' : 'Annexe cloud' }));
      expect(open).toHaveBeenCalledExactlyOnceWith('about:blank', '_blank');
      expect(tab.opener).toBeNull();
      expect(read).toHaveBeenCalledOnce();
      expect(open.mock.invocationCallOrder[0]).toBeLessThan(read.mock.invocationCallOrder[0]);
      expect(tab.location.replace).not.toHaveBeenCalled();
      const url = 'https://fixture.private.blob.vercel-storage.com/documents/source?signed=fresh';
      await act(async () => { resolve(url); });
      expect(tab.location.replace).toHaveBeenCalledExactlyOnceWith(url);
      expect(tab.close).not.toHaveBeenCalled();
    } finally { fetch.mockRestore(); read.mockRestore(); open.mockRestore(); }
  });

  it.each([
    { value: new Error('Document inaccessible.'), message: 'Document inaccessible.' },
    { value: 'javascript:void(0)', message: 'Le lien du document est invalide.' },
  ])('closes the pending source popup for $message without opening the old SharePoint source', async ({ value, message }) => {
    const notes = await serviceNoteQueries.fetchServiceNotes(previewSupabaseClient);
    const note = { ...notes.find((item) => item.status === 'published')!, sourceWebUrl: 'https://fixture.sharepoint.com/Note.docx' };
    const fetch = vi.spyOn(serviceNoteQueries, 'fetchServiceNotes').mockResolvedValue([note]);
    const read = vi.spyOn(serviceNoteQueries, 'createServiceNoteSourceUrl');
    if (typeof value === 'string') read.mockResolvedValue(value);
    else read.mockRejectedValue(value);
    const tab = { opener: window, location: { replace: vi.fn() }, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    try {
      renderPage();
      fireEvent.click(await screen.findByText(note.chronologyCode));
      fireEvent.click(await screen.findByRole('button', { name: 'Ouvrir source' }));
      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(tab.close).toHaveBeenCalledOnce();
      expect(tab.location.replace).not.toHaveBeenCalled();
    } finally { fetch.mockRestore(); read.mockRestore(); open.mockRestore(); }
  });

  it('shows the corrected issue date in the library even when published later', async () => {
    const notes = await serviceNoteQueries.fetchServiceNotes(previewSupabaseClient);
    const fetchNotes = vi.spyOn(serviceNoteQueries, 'fetchServiceNotes').mockResolvedValueOnce(notes.map((note) => (
      note.chronologyCode === 'NS 08-26'
        ? { ...note, authoredOn: '2026-09-22', publishedAt: '2026-09-24T05:32:40Z', updatedAt: '2026-09-24T06:00:00Z' }
        : note
    )));
    try {
      renderPage();
      const row = (await screen.findByText('NS 08-26')).closest('[role="listitem"]');
      expect(row).toHaveTextContent('22/09/2026');
      expect(row).not.toHaveTextContent('24/09/2026');
    } finally {
      fetchNotes.mockRestore();
    }
  });

  it('keeps focus in the message when clicking and typing in a draft', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: /Brouillons/ }));
    await user.click(screen.getByText('Organisation des exercices trimestriels'));
    await user.click(await screen.findByRole('button', { name: 'Modifier' }));
    const editor = await screen.findByRole('textbox', { name: 'Contenu' });

    await user.click(editor);
    expect(editor).toHaveFocus();
    await user.keyboard('Bonjour, voici la note de service.');
    expect(editor).toHaveTextContent('Bonjour, voici la note de service.');
    expect(editor).toHaveFocus();
    expect(screen.getByRole('combobox', { name: 'Style de paragraphe' })).not.toHaveFocus();
  });

  it('shows the QHSE library and one common signing document', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Notes de Service' })).toBeInTheDocument();
    expect(screen.getByText('Couverture signatures')).toBeInTheDocument();
    expect(screen.getByRole('list').querySelector('.service-note-vessel-heading')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('NS 08-26'));
    expect(await screen.findByText('Registre de signatures')).toBeInTheDocument();
    expect(screen.getByText('1 signature manquante')).toBeInTheDocument();
    expect(screen.getAllByText(/Luc MARTIN/).length).toBeGreaterThan(0);
    expect(screen.queryByText('Signer après lecture')).not.toBeInTheDocument();
    expect(await screen.findByAltText('Signature de Camille DURAND')).toBeInTheDocument();
    expect(screen.getByText('Signé le : 01/09/2026')).toBeInTheDocument();
    expect(screen.queryByText(/Signé le\s*Non renseignée/)).not.toBeInTheDocument();
    expect(screen.queryByText('Lecture et signature obligatoires')).not.toBeInTheDocument();
    expect(screen.queryByText(/Document généré par SeaPilot/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger' }));
    expect(screen.getByRole('menuitem', { name: /Note de service uniquement/ })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Pièces jointes uniquement/ })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Note et pièces jointes/ })).toBeInTheDocument();
  });

  it('hides the temporary correction entry on published notes without changing workflow actions', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'Notes de Service' });
    fireEvent.click(screen.getByText('NS 08-26'));
    expect(await screen.findByRole('button', { name: 'Rappeler' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Modifier' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Télécharger' })).toBeInTheDocument();
  });

  it('keeps drafts in a dedicated manager-only view', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'Notes de Service' });
    fireEvent.click(screen.getByRole('button', { name: /Brouillons/ }));
    expect(await screen.findByText('Organisation des exercices trimestriels')).toBeInTheDocument();
    expect(screen.getByText('Mise à jour du DUP de KROKDUR')).toBeInTheDocument();
    expect(screen.getAllByText('Numéro à la diffusion')).toHaveLength(2);
    expect(screen.queryByText('NS 08-26')).not.toBeInTheDocument();
  });

  it('groups internal references by their requested business hierarchy', () => {
    const options: ServiceNoteLinkOption[] = [
      { id: 1, kind: 'procedure', label: 'GEN 01-A - Manuel QHSE', description: 'Procédure QHSE', href: '/procedures/1', groupPath: ['01 - Généralités'] },
      { id: 2, kind: 'action_item', label: 'Contrôler le garde-corps', description: 'Plan d’action', href: '/actions/2', groupPath: ['GOURY', 'Non Conformité Majeure'] },
      { id: 3, kind: 'fleet_certificate', label: 'Radeau bâbord', description: 'Certificat flotte', href: '/certificates/3', groupPath: ['GOURY', '07 - LSA', '07.1 - Radeaux / HRU'] },
    ];
    const groups = buildServiceNoteLinkGroups(options);
    expect(groups.map((group) => group.label)).toEqual(['01 - Généralités', 'GOURY']);
    expect(groups[1].children.map((group) => group.label)).toEqual(['07 - LSA', 'Non Conformité Majeure']);
    expect(groups[1].children[0].children[0].options[0].label).toBe('Radeau bâbord');
  });

  it('offers an explicit draft save and full vessel or location names', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'Notes de Service' });
    fireEvent.click(screen.getByRole('button', { name: /Brouillons/ }));
    fireEvent.click(screen.getByText('Organisation des exercices trimestriels'));
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier' }));
    expect(await screen.findByRole('button', { name: 'Enregistrer le brouillon' })).toBeInTheDocument();
    expect(screen.getAllByText('Attribué lors de la diffusion')).toHaveLength(2);
    expect(screen.getByRole('toolbar', { name: 'Mise en forme du message' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Police' })).toHaveValue('Aptos');
    expect(screen.getByRole('button', { name: 'Gras' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Liste à puces' })).toBeInTheDocument();
    expect(await screen.findByRole('radio', { name: /Un ou plusieurs navires/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: /Un ou plusieurs navires/ }));
    expect(await screen.findByText('Armement - Cherbourg')).toBeInTheDocument();
    expect(screen.getByText('YARD - Le Havre')).toBeInTheDocument();
    expect(screen.getByText('Personne(s) ajoutée(s)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: /GOURY/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Camille DURAND/ }));
    expect(screen.getByText('3 destinataires')).toBeInTheDocument();
    expect(screen.getByText('GOURY + 1 personne ajoutée')).toBeInTheDocument();
  });

  it('unites vessel planning recipients with explicitly selected people', () => {
    const people = [
      { id: 1, firstName: 'Luc', lastName: 'MARTIN', functionLabel: 'Marin', hiredOn: '2022-01-01', departedOn: '', vesselIds: [10], hasAccount: true, isAuthor: false },
      { id: 2, firstName: 'Hugo', lastName: 'BERNARD', functionLabel: 'Marin', hiredOn: '2022-01-01', departedOn: '', vesselIds: [10], hasAccount: true, isAuthor: false },
      { id: 3, firstName: 'Camille', lastName: 'DURAND', functionLabel: 'Direction', hiredOn: '2020-01-01', departedOn: '', vesselIds: [20], hasAccount: true, isAuthor: false },
      { id: 4, firstName: 'Clément', lastName: 'DEROBERT', functionLabel: 'Marin', hiredOn: '2024-01-01', departedOn: '', vesselIds: [10], hasAccount: false, isAuthor: false },
      { id: 5, firstName: 'Arthur', lastName: 'DEMO', functionLabel: 'Capitaine', hiredOn: '2020-01-01', departedOn: '', vesselIds: [10], hasAccount: true, isAuthor: true },
    ];
    expect(resolveServiceNoteAudiencePeople('vessels', people, [10], [1, 3]).map((person) => person.id)).toEqual([1, 2, 3]);
  });

  it('shows only active account holders in the nominative selector', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'Notes de Service' });
    fireEvent.click(screen.getByRole('button', { name: /Brouillons/ }));
    fireEvent.click(screen.getByText('Organisation des exercices trimestriels'));
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier' }));
    expect(await screen.findByText('4 comptes éligibles')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: /Liste de personnes/ }));
    expect(screen.getByText('Camille DURAND')).toBeInTheDocument();
    expect(screen.getByText('Sophie HAMEL')).toBeInTheDocument();
    expect(screen.queryByText('Clément DEROBERT')).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /Arthur DEMO/ })).not.toBeInTheDocument();
  });

  it('shows manager-only recall, re-publication and draft deletion actions', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'Notes de Service' });

    fireEvent.click(screen.getByText('NS 08-26'));
    expect(await screen.findByRole('button', { name: 'Rappeler' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Rappelées/ }));
    fireEvent.click(screen.getByText('Politique d’accès aux zones techniques'));
    expect(await screen.findByRole('heading', { name: 'Numéro supprimé' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Modifier' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Diffuser à nouveau' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Brouillons/ }));
    fireEvent.click(screen.getByText('Organisation des exercices trimestriels'));
    expect(await screen.findByRole('button', { name: 'Diffuser' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Modifier' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Supprimer le brouillon' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Télécharger' })).toBeInTheDocument();
  });

  it.each(['admin', 'direction'] as const)('saves edits to a recalled note without publishing it as %s', async (role) => {
    const notes = await serviceNoteQueries.fetchServiceNotes(previewSupabaseClient);
    const recalled = notes.find((item) => item.status === 'recalled')!;
    const load = vi.spyOn(serviceNoteQueries, 'fetchServiceNotes').mockResolvedValue([recalled]);
    const update = vi.spyOn(serviceNoteQueries, 'updateRecalledServiceNoteInformation').mockImplementation(async (_client, _id, _version, input) => {
      load.mockResolvedValue([{ ...recalled, subject: input.subject, body: input.body, authoredOn: input.authoredOn,
        authorIdentitySnapshot: { ...recalled.authorIdentitySnapshot, display_name: input.authorDisplayName } }]);
    });
    const publish = vi.spyOn(serviceNoteQueries, 'publishServiceNote').mockResolvedValue(undefined);
    try {
      renderPage([role]);
      fireEvent.click(await screen.findByRole('button', { name: /Rappelées/ }));
      await act(async () => { fireEvent.click(screen.getByText(recalled.subject)); });
      fireEvent.click(await screen.findByRole('button', { name: 'Modifier' }));
      expect(screen.getByRole('textbox', { name: 'Objet' })).toHaveValue(recalled.subject);
      expect(screen.getByRole('textbox', { name: 'Contenu' })).not.toBeEmptyDOMElement();

      fireEvent.change(screen.getByRole('textbox', { name: 'Objet' }), { target: { value: 'Consignes de sécurité corrigées' } });
      fireEvent.change(screen.getByLabelText('Date', { exact: true }), { target: { value: '2026-09-10' } });
      fireEvent.change(screen.getByPlaceholderText('Prénom NOM'), { target: { value: 'Camille DURAND' } });
      const body = screen.getByRole('textbox', { name: 'Contenu' });
      body.innerHTML = '<p>La consigne corrigée figure dans cette note.</p>';
      fireEvent.input(body);
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les informations' })); });

      await screen.findByRole('heading', { name: 'Bibliothèque' });
      expect(update).toHaveBeenCalledExactlyOnceWith(previewSupabaseClient, recalled.id, recalled.updatedAt, {
        subject: 'Consignes de sécurité corrigées', body: expect.stringContaining('La consigne corrigée figure dans cette note.'),
        authoredOn: '2026-09-10', authorDisplayName: 'Camille DURAND',
      });
      expect(publish).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: /Rappelées/ })).toHaveClass('is-active');
      expect(screen.getByRole('heading', { name: 'Numéro supprimé' })).toBeInTheDocument();
      expect(screen.getAllByText('Consignes de sécurité corrigées').length).toBeGreaterThan(0);
      expect(screen.getByRole('button', { name: 'Diffuser à nouveau' })).toBeInTheDocument();
    } finally { load.mockRestore(); update.mockRestore(); publish.mockRestore(); }
  });

  it('sorts notes by emission date from newest to oldest regardless of chronology number or vessel', () => {
    const note = (chronologyCode: string, publishedAt: string, vesselName: string): ServiceNote => ({
      id: Number(chronologyCode.match(/\d+/u)?.[0] || 1), companyId: 1, chronologyCode, subject: chronologyCode,
      body: '', vesselId: null, vesselName, scope: 'vessels', targetVessels: [{ id: 1, name: vesselName }], targetPersonIds: [],
      status: 'archived', authorPersonId: null, authorIdentitySnapshot: {}, authorSignatureSnapshot: null,
      authoredOn: publishedAt.slice(0, 10), publishedAt, sourceKind: 'sharepoint', sourceFileName: '', sourceWebUrl: '',
      sourceModifiedAt: '', createdBy: '', createdAt: publishedAt, updatedAt: publishedAt,
      lastRecalledChronologyCode: '', attachments: [], recipients: [], signatures: [],
    });
    const groups = groupServiceNotesByYear([
      { ...note('NS 99-25', '2026-01-02T10:00:00Z', 'SUROÎT'), authoredOn: '2025-12-31' },
      { ...note('NS 02-26', '2026-09-23T10:00:00Z', 'KROKDUR'), authoredOn: '2026-09-23' },
      { ...note('NS 09-26', '2026-09-24T10:00:00Z', 'GOURY'), authoredOn: '2026-09-22' },
    ]);
    expect(groups.map((group) => group.year)).toEqual([2026, 2025]);
    expect(groups[0].notes.map((item) => item.chronologyCode)).toEqual(['NS 02-26', 'NS 09-26']);
  });

  it('keeps management controls and private drafts out of a non-manager view', async () => {
    renderPage(['marin']);
    await screen.findByRole('heading', { name: 'Notes de Service' });

    expect(screen.queryByRole('button', { name: 'Nouvelle note' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Brouillons/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Rappelées/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Toutes' }));
    expect(screen.queryByText('Organisation des exercices trimestriels')).not.toBeInTheDocument();
    expect(screen.queryByText('Mise à jour du DUP de KROKDUR')).not.toBeInTheDocument();
    expect(screen.queryByText('Politique d’accès aux zones techniques')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('NS 08-26'));
    expect(await screen.findByRole('button', { name: 'Télécharger' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Modifier' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Rappeler' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Supprimer le brouillon' })).not.toBeInTheDocument();
  });

  it('opens an attached procedure file directly without navigating to the Procedures module', async () => {
    const tab = { opener: window, location: { replace: vi.fn() }, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    try {
      renderPage(['marin']);
      await screen.findByRole('heading', { name: 'Notes de Service' });
      fireEvent.click(screen.getByText('NS 08-26'));
      fireEvent.click(await screen.findByRole('button', { name: /GEN 01-A/ }));
      expect(open).toHaveBeenCalledWith('about:blank', '_blank');
      await waitFor(() => expect(tab.location.replace).toHaveBeenCalledWith('/templates/attestation-embarquement.pdf'));
      expect(window.location.pathname).not.toContain('/modules/procedures');
    } finally { open.mockRestore(); }
  });

  it('returns to the published library and reveals a note immediately after diffusion', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'Notes de Service' });
    fireEvent.click(screen.getByRole('button', { name: /Brouillons/ }));
    fireEvent.click(screen.getByText('Organisation des exercices trimestriels'));
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier' }));
    fireEvent.click(await screen.findByRole('button', { name: /Diffuser à 4 destinataires/ }));

    await screen.findByRole('heading', { name: 'Bibliothèque' });
    expect(screen.getByRole('button', { name: 'Diffusées' })).toHaveClass('is-active');
    expect(screen.getAllByText('Organisation des exercices trimestriels').length).toBeGreaterThan(0);
  });
});
