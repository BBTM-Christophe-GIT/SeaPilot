import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { DisciplinaryPage } from './DisciplinaryPage';
import type { RoleKey } from '../permissions/roles';
import { getVisibleModulesForPermissions } from '../permissions/navigationPermissions';
import { canAccessModule } from '../permissions/moduleAccess';
import * as queries from './disciplinaryQueries';
import * as workflow from './disciplinaryWorkflow';
import * as launcher from '../documents/localDriveLauncher';
import { initialForm, type DisciplinaryCase } from './disciplinaryModel';

function renderPage(role: RoleKey, client = { rpc: vi.fn(), from: vi.fn() }, previewMode = false) {
  render(<MemoryRouter><Routes><Route element={<Outlet context={{ roles: [role], client, previewMode, currentPerson: { id: 9, firstName: 'Marie', lastName: 'DIRECTION', functionLabel: 'Directrice' } }} />}><Route index element={<DisciplinaryPage />} /></Route></Routes></MemoryRouter>);
  return client;
}
describe('disciplinary role and UI workflows', () => {
  it('uploads and opens a confidential attachment in SeaPilot without connecting to Windows', async () => {
    const person = { id: 9, companyId: 1, firstName: 'Luc', lastName: 'MARTIN', functionLabel: 'Matelot', postalAddress: '', hiredOn: '2024-01-01', departedOn: '', contractType: 'CDI' };
    const record = { id: '00000000-0000-4000-8000-000000000001', person_id: 9, company_id: 1, case_date: '2026-09-15',
      data: initialForm(person), letter: null, updated_at: '2026-09-15T12:00:00Z', issuer_id: 'fixture-user', workflow_status: 'draft' } as DisciplinaryCase;
    const load = vi.spyOn(queries, 'fetchDisciplinaryData').mockResolvedValue({ people: [person], cases: [record], reviewers: [], actorId: 'fixture-user' });
    const docs = vi.spyOn(queries, 'fetchDisciplinaryDocuments').mockResolvedValue([]);
    const history = vi.spyOn(workflow, 'fetchCaseHistory').mockResolvedValue(workflow.EMPTY_CASE_HISTORY);
    const register = vi.spyOn(queries, 'registerDisciplinaryDocument').mockImplementation(async (_client, metadata) => ({ ...metadata, created_at: '2026-09-15T12:00:00Z' }));
    const connect = vi.spyOn(launcher, 'connectLocalDrive');
    const upload = vi.fn().mockResolvedValue({ error: null });
    const createSignedUrl = vi.fn().mockResolvedValue({ data: { signedUrl: 'https://example/fresh' }, error: null });
    const client = { from: vi.fn(), rpc: vi.fn().mockResolvedValue({ data: { blob_pathname: 'documents/fixture', bytes: 3,
      sha256: 'a'.repeat(64), file_name: 'piece.pdf', mime_type: 'application/pdf' }, error: null }), storage: { from: () => ({ upload, createSignedUrl }) } };
    const popup = { opener: {}, location: { replace: vi.fn() }, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
    try {
      renderPage('direction', client);
      fireEvent.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
      fireEvent.click(screen.getByRole('tab', { name: 'Pièces' }));
      fireEvent.change(screen.getByLabelText('Ajouter des pièces jointes'), { target: { files: [new File(['PDF'], 'piece.pdf', { type: 'application/pdf' })] } });
      await screen.findByText(/pièce\(s\) enregistrée\(s\) dans SeaPilot/);
      expect(upload).toHaveBeenCalledWith(expect.any(String), expect.any(File), expect.objectContaining({ metadata: expect.objectContaining({ case_id: record.id }) }));
      expect(register).toHaveBeenCalledOnce();
      expect(upload.mock.invocationCallOrder[0]).toBeLessThan(register.mock.invocationCallOrder[0]);
      expect(connect).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le fichier' }));
      expect(open).toHaveBeenCalledWith('', '_blank');
      await waitFor(() => expect(popup.location.replace).toHaveBeenCalledWith('https://example/fresh'));
      expect(createSignedUrl).toHaveBeenCalledWith(expect.any(String), 120);
    } finally { [load, docs, history, register, connect, open].forEach(spy => spy.mockRestore()); }
  });
  it('reuses the registered attachment when a note fails, then reopens it from the correct history entry', async () => {
    const user = userEvent.setup();
    const person = { id: 1, companyId: 1, firstName: 'Luc', lastName: 'MARTIN', functionLabel: 'Matelot', postalAddress: '', hiredOn: '2024-01-01', departedOn: '', contractType: 'CDI' };
    const record: DisciplinaryCase = { id: 'case-1', company_id: 1, person_id: 1, data: initialForm(person),
      issuer_id: 'test', letter: null, case_date: '2026-03-10', updated_at: '2026-03-10T09:00:00Z', workflow_status: 'draft' };
    const step = { id: 'step-1', kind: 'procedure', actor_name: 'Marie', created_at: record.updated_at, detail: { step: 'facts' } };
    const load = vi.spyOn(queries, 'fetchDisciplinaryData').mockResolvedValue({ people: [person], cases: [record], reviewers: [], actorId: 'test' });
    const docs = vi.spyOn(queries, 'fetchDisciplinaryDocuments').mockResolvedValue([]);
    const history = vi.spyOn(workflow, 'fetchCaseHistory').mockResolvedValue({ letters: [], events: [step] });
    const mutate = vi.spyOn(workflow, 'mutateDisciplinaryCase').mockRejectedValueOnce(new Error('Suivi indisponible')).mockResolvedValue(record);
    const register = vi.spyOn(queries, 'registerDisciplinaryDocument').mockImplementation(async (_client, metadata) => ({ ...metadata, created_at: record.updated_at }));
    const upload = vi.fn().mockResolvedValue({ error: null });
    const createSignedUrl = vi.fn().mockResolvedValue({ data: { signedUrl: 'https://example/note' }, error: null });
    const client = { from: vi.fn(), rpc: vi.fn().mockResolvedValue({ data: { blob_pathname: 'documents/fixture', bytes: 3,
      sha256: 'a'.repeat(64), file_name: 'annexe.pdf', mime_type: 'application/pdf' }, error: null }), storage: { from: () => ({ upload, createSignedUrl }) } };
    const popup = { opener: {}, location: { replace: vi.fn() }, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
    try {
      renderPage('direction', client);
      await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
      await user.upload(await screen.findByLabelText('Joindre un fichier'), new File(['PDF'], 'annexe.pdf', { type: 'application/pdf' }));
      fireEvent.change(screen.getByLabelText('Note de suivi'), { target: { value: 'Justificatif' } });
      await user.click(screen.getByRole('button', { name: 'Ajouter une note' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Suivi indisponible');
      const { id } = register.mock.calls[0][1];
      const detail = { step: 'note', step_id: step.id, note: 'Justificatif', document_id: id };
      expect(mutate).toHaveBeenLastCalledWith(expect.anything(), record, 'procedure', expect.objectContaining(detail));
      history.mockResolvedValue({ letters: [], events: [{ ...step, id: 'new-note', detail }, step] });
      await user.click(screen.getByRole('button', { name: 'Ajouter une note' }));
      expect(await screen.findByText('Justificatif')).toBeVisible();
      expect(register).toHaveBeenCalledOnce();
      expect(upload).toHaveBeenCalledOnce();
      await user.click(screen.getByRole('tab', { name: 'Historique' }));
      const file = screen.getByRole('button', { name: /annexe.pdf/ });
      expect(file.closest('li')).toHaveTextContent('Justificatif');
      await user.click(file);
      await waitFor(() => expect(popup.location.replace).toHaveBeenCalledWith('https://example/note'));
      expect(createSignedUrl).toHaveBeenCalledWith(id, 120);
    } finally { [load, docs, history, register, mutate, open].forEach(spy => spy.mockRestore()); }
  });
  it.each(['armement', 'capitaine', 'marin'] as const)('blocks the real %s profile before loading any data', (role) => {
    const client = renderPage(role);
    expect(screen.getByRole('alert')).toHaveTextContent('Accès réservé'); expect(client.rpc).not.toHaveBeenCalled(); expect(client.from).not.toHaveBeenCalled();
    expect(canAccessModule([role], 'disciplinary')).toBe(false);
    expect(getVisibleModulesForPermissions([role], [{ roleKey: role, moduleKey: 'disciplinary', isVisible: true }])).toEqual([]);
  });
  it('selects a named active collaborator, explains choices and preserves editable letter text', async () => {
    const user = userEvent.setup();
    renderPage('direction', undefined, true);
    expect(screen.queryByRole('button', { name: /Luc MARTIN/ })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Nouveau dossier' }));
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    await user.selectOptions(screen.getByLabelText(/^Motif/), 'comportement_evocateur');
    for (const label of ['Faits observés', 'Éléments justificatifs', 'Obligations et consignes applicables']) {
      expect(screen.getByRole('textbox', { name: label })).toHaveAttribute('contenteditable', 'true');
      expect(screen.getByRole('toolbar', { name: `Mise en forme — ${label}` })).toBeInTheDocument();
    }
    const facts = screen.getByRole('textbox', { name: 'Faits observés' });
    facts.innerHTML = '<p><strong>Constat factuel de test.</strong></p><ul><li>Observation datée</li></ul>';
    fireEvent.input(facts);
    await user.click(screen.getByRole('tab', { name: 'Notification' }));
    expect(screen.getByRole('textbox', { name: 'Modalités de la sanction' })).toHaveAttribute('contenteditable', 'true');
    expect(screen.getByRole('toolbar', { name: 'Mise en forme — Modalités de la sanction' })).toBeVisible();
    expect(screen.queryByRole('button', { name: /Générer le courrier|Ouvrir le courrier/ })).toBeNull();
    const body = screen.getByRole('textbox', { name: 'Corps du courrier modifiable' });
    expect(body.querySelector('strong')).toHaveTextContent('Constat factuel de test.');
    expect(body.querySelector('li')).toHaveTextContent('Observation datée');
    expect(body).toHaveTextContent('Les signes observés ne permettent pas, à eux seuls, de conclure');
    expect(screen.getByLabelText('Prénom et NOM de l’émetteur')).toHaveDisplayValue('Marie DIRECTION');
    expect(screen.getByText(`Cherbourg-en-Cotentin, le ${new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris' }).format(new Date())}`)).toBeInTheDocument();
    await user.clear(body); await user.type(body, 'Texte modifié par la direction.');
    await user.click(screen.getByRole('tab', { name: 'Pièces' }));
    expect(screen.queryByText('Google Drive synchronisé')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Choisir le dossier Google Drive' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /installer le lanceur/i })).not.toBeInTheDocument();
    expect(screen.getByText(/Classement automatique : SeaPilot/)).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Notification' }));
    expect(screen.getByLabelText('Corps du courrier modifiable')).toHaveTextContent('Texte modifié par la direction.');
  });
  it('keeps form data and follow-up notes with their steps, independently of navigation and status', async () => {
    const user = userEvent.setup();
    renderPage('direction', undefined, true);
    const tab = (name: string) => user.click(screen.getByRole('tab', { name }));
    const action = (name: string) => user.click(screen.getByRole('button', { name }));
    const write = (value: string) => fireEvent.change(screen.getByLabelText('Note de suivi'), { target: { value } });
    await action('Nouveau dossier');
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    expect(screen.getAllByRole('tab').map(item => item.getAttribute('id'))).toEqual([
      ...workflow.STEP_TABS.map(item => `disciplinary-tab-${item.key}`), 'disciplinary-tab-documents', 'disciplinary-tab-timeline',
    ]);
    await tab('Convocation');
    await user.click(screen.getByLabelText(/Entretien nécessaire ou choisi/));
    fireEvent.change(screen.getByLabelText('Lieu de l’entretien'), { target: { value: 'Bureau 2' } });
    expect(screen.queryByLabelText(/Déroulement de l’entretien/)).toBeNull();
    await tab('Entretien');
    expect(screen.getByLabelText(/Déroulement de l’entretien/)).toBeVisible();
    expect(screen.queryByLabelText('Lieu de l’entretien')).toBeNull();
    await tab('Convocation');
    expect(screen.getByLabelText('Lieu de l’entretien')).toHaveValue('Bureau 2');
    write('À effacer');
    write('');
    await action('Enregistrer');
    expect(await screen.findByText('En préparation')).toBeVisible();
    await tab('Notification');
    fireEvent.change(screen.getByLabelText(/Date d’envoi \/ remise de la sanction/), { target: { value: '2026-12-17' } });
    expect(screen.getByLabelText('Date de réalisation')).toHaveValue('2026-12-17');
    write('Remise en main propre');
    await tab('Clôture');
    expect(screen.getByRole('button', { name: 'Reprendre le suivi' })).toBeVisible();
    await tab('Notification');
    expect(screen.getByLabelText('Note de suivi')).toHaveValue('Remise en main propre');
    await action('Enregistrer l’étape');
    expect(await screen.findByText('Sanction notifiée')).toBeVisible();
    await tab('Clôture');
    expect(screen.queryByText('Remise en main propre')).toBeNull();
    await action('Enregistrer l’étape');
    expect(await screen.findByText('Dossier clôturé')).toBeVisible();
    await tab('Notification');
    write('Justificatif reçu');
    await action('Ajouter une note');
    expect(await screen.findByText('Justificatif reçu')).toBeVisible();
    expect(screen.getByText('Dossier clôturé')).toBeVisible();
    await tab('Historique');
    const list = screen.getByRole('list', { name: 'Historique du dossier' });
    expect(list).not.toHaveTextContent(/\d{2}\/\d{2}\/\d{4}/);
    expect(screen.getByText('Remise en main propre').closest('li')).toHaveTextContent('Justificatif reçu');
    await tab('Notification');
    expect(screen.getByRole('list', { name: 'Notes de l’étape' })).toHaveTextContent('Remise en main propre');
    expect(screen.getByText('Justificatif reçu')).toBeVisible();
  });
  it('lets every tab accept files and keeps the file of each note in the right step', async () => {
    const user = userEvent.setup();
    renderPage('direction', undefined, true);
    const tab = (name: string) => user.click(screen.getByRole('tab', { name }));
    const action = (name: string) => user.click(screen.getByRole('button', { name }));
    const pick = (name: string) => user.upload(screen.getByLabelText('Joindre un fichier'), new File(['PDF'], name, { type: 'application/pdf' }));
    await action('Nouveau dossier');
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    for (const { label } of workflow.STEP_TABS) {
      await tab(label);
      expect(screen.getByLabelText('Joindre un fichier')).toBeEnabled();
      expect(screen.queryByRole('button', { name: /Dossier et pièces|Historique/ })).toBeNull();
    }
    await tab('Convocation');
    await pick('preuve.pdf');
    await action('Ajouter la pièce sans changer le statut');
    expect(await screen.findByRole('button', { name: /preuve.pdf/ })).toBeEnabled();
    expect(screen.getByText('En préparation')).toBeVisible();
    await tab('Faits');
    expect(screen.queryByRole('button', { name: /preuve.pdf/ })).toBeNull();
    await tab('Notification');
    fireEvent.change(screen.getByLabelText('Note de suivi'), { target: { value: 'Remis au salarié' } });
    await pick('recu.pdf');
    await action('Enregistrer l’étape');
    expect(await screen.findByText('Sanction notifiée')).toBeVisible();
    await tab('Historique');
    expect(screen.getByText('Remis au salarié').closest('li')).toHaveTextContent('recu.pdf');
    expect(screen.getByText('Pièce jointe · Convocation').closest('li')).toHaveTextContent('preuve.pdf');
    await action('Ajouter une note à l’étape Sanction notifiée');
    await pick('complement.pdf');
    fireEvent.change(screen.getByLabelText('Note de suivi'), { target: { value: 'Deuxième justificatif' } });
    await action('Ajouter au suivi');
    expect((await screen.findByText('Deuxième justificatif')).parentElement).toHaveTextContent('complement.pdf');
    await tab('Notification');
    expect(screen.getByRole('list', { name: 'Notes de l’étape' })).toHaveTextContent('complement.pdf');
    await tab('Pièces');
    expect(screen.getByLabelText('Ajouter des pièces jointes')).toBeEnabled();
    expect(screen.getAllByRole('button', { name: 'Ouvrir le fichier' })).toHaveLength(3);
  });
  it('retains the notification editor for a dismissal without the old advice or sanction dates', async () => {
    const user = userEvent.setup();
    renderPage('direction', undefined, true);
    await user.click(screen.getByRole('button', { name: 'Nouveau dossier' }));
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    await user.selectOptions(screen.getByLabelText(/^Sanction envisagée/), 'licenciement');
    await user.selectOptions(screen.getByLabelText(/^Qualification de la faute/), 'grave');
    await user.click(screen.getByLabelText(/Membre d’équipage/));
    await user.click(screen.getByRole('tab', { name: 'Notification' }));
    expect(screen.queryByRole('tab', { name: /Début de sanction|Fin de sanction/ })).toBeNull();
    expect(screen.queryByText(/Détaillez les circonstances|Prévoyez les modalités du rapatriement/)).toBeNull();
    expect(screen.getByLabelText('Objet')).toHaveValue('Notification de licenciement pour faute grave');
    await user.click(screen.getByRole('tab', { name: 'Historique' }));
    expect(screen.queryByRole('option', { name: /Début de la sanction|Fin de la sanction/ })).toBeNull();
  });
});
