import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Outlet, Route, Routes, Link } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DisciplinaryPage } from './DisciplinaryPage';
import * as docx from './disciplinaryDocx';
import { buildDisciplinaryPdf } from './disciplinaryPdf';
import { fetchDisciplinaryData, fetchDisciplinaryDocuments, registerDisciplinaryDocument, saveDisciplinaryCase } from './disciplinaryQueries';
import { writeDisciplinaryBlobFile } from './disciplinaryDrive';
import { EMPTY_CASE_HISTORY, fetchCaseHistory, mutateDisciplinaryCase } from './disciplinaryWorkflow';
import { initialForm, generateLetter, todayParis, type DisciplinaryCase } from './disciplinaryModel';

vi.mock('./disciplinaryQueries', () => ({ fetchDisciplinaryData: vi.fn(), fetchDisciplinaryDocuments: vi.fn(), saveDisciplinaryCase: vi.fn(), registerDisciplinaryDocument: vi.fn() }));
vi.mock('./disciplinaryWorkflow', async (original) => ({ ...await original<typeof import('./disciplinaryWorkflow')>(), fetchCaseHistory: vi.fn(), mutateDisciplinaryCase: vi.fn() }));
vi.mock('./disciplinaryDocx', async (original) => ({ ...await original<typeof import('./disciplinaryDocx')>(), buildDisciplinaryDocx: vi.fn(), downloadBlob: vi.fn() }));
vi.mock('./disciplinaryPdf', () => ({ buildDisciplinaryPdf: vi.fn() }));
vi.mock('./disciplinaryDrive', async (original) => ({ ...await original<typeof import('./disciplinaryDrive')>(), writeDisciplinaryBlobFile: vi.fn() }));
const employee = { id: 1, companyId: 1, firstName: 'Luc', lastName: 'MARTIN', functionLabel: 'Matelot', postalAddress: '1 rue du Port', hiredOn: '2024-01-01', departedOn: '', contractType: 'CDI' };
const people = [employee, { ...employee, id: 2, firstName: 'Emma', lastName: 'DURAND' }, { ...employee, id: 3, firstName: 'Ancien', lastName: 'SALARIÉ', departedOn: '2025-01-01' }];
const reviewers = [{ id: 'issuer', name: 'Marie DIRECTION', function: 'Direction', personId: null }, { id: 'reviewer', name: 'Camille ADMINISTRATION', function: 'Administration', personId: null }, { id: 'third', name: 'Jean DIRECTION', function: 'Direction', personId: null }];
const form = { ...initialForm(employee), facts: '<p>Faits observés</p>', evidence: 'Témoin', rules: 'Consigne', factsOn: todayParis(), knownOn: todayParis() };
const base: DisciplinaryCase = { id: 'case-1', company_id: 1, person_id: 1, case_date: todayParis(), updated_at: '2026-09-15T10:00:00Z', data: form, issuer_id: 'issuer', workflow_status: 'draft', letter: { ...generateLetter(form, 'notification', { name: 'Marie DIRECTION', function: 'Direction', signature: 'data:image/png;base64,AA==' }), body: '<p>Courrier relu.</p>' } };
function page(actorId = 'issuer', rows = [base], route = '/') {
  vi.mocked(fetchDisciplinaryData).mockResolvedValue({ actorId, people, reviewers, cases: rows });
  return render(<MemoryRouter initialEntries={[route]}><Routes><Route element={<><Link to="/?case=case-1&tab=letter">Ouvrir la notification de test</Link><Outlet context={{ roles: [actorId === 'reviewer' ? 'admin' : 'direction'], client: {}, previewMode: false, currentPerson: null }} /></>}><Route path="*" element={<DisciplinaryPage />} /></Route></Routes></MemoryRouter>);
}
async function openDocuments(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('tab', { name: 'Pièces' }));
}
async function openNotification(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('tab', { name: 'Notification' }));
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.mocked(fetchDisciplinaryDocuments).mockResolvedValue([]);
  vi.mocked(fetchCaseHistory).mockResolvedValue(EMPTY_CASE_HISTORY);
  vi.mocked(saveDisciplinaryCase).mockImplementation(async (_client, record) => ({ ...record, updated_at: '2026-09-15T11:00:00Z' }));
  vi.mocked(mutateDisciplinaryCase).mockImplementation(async (_client, record, action, payload) => {
    const issuer = action === 'issuer' ? reviewers.find((person) => person.id === payload?.issuer_id) : undefined;
    return { ...record, issuer_id: issuer?.id || record.issuer_id, letter: action === 'new_letter' ? null : issuer && record.letter ? { ...record.letter, emitterName: issuer.name, emitterFunction: issuer.function, signatureDataUrl: '' } : record.letter, workflow_status: action === 'new_letter' ? 'draft' : record.workflow_status, updated_at: '2026-09-15T11:00:00Z' };
  });
});
describe('disciplinary follow-up', () => {
  const route = '/?case=case-1&tab=timeline';
  const draft = { id: 'december', kind: 'save', created_at: '2026-12-28T15:26:38Z', actor_name: 'Marie DIRECTION', detail: {} };
  const linked = { id: 'entry', kind: 'procedure', created_at: '2026-12-29T10:00:00Z', actor_name: 'Camille ADMINISTRATION', detail: { step: 'note', date: '2026-12-29', draft_id: draft.id, note: 'Rappel du dossier' } };
  it('reopens a dismissal at Notification and keeps notes from hidden sanction steps in the history', async () => {
    const user = userEvent.setup();
    const last = { ...linked, detail: { step: 'sanction_ended', date: '2026-12-29', note: 'Ancienne observation' } };
    vi.mocked(fetchCaseHistory).mockResolvedValue({ letters: [], events: [last] });
    page('issuer', [{ ...base, data: { ...form, sanction: 'licenciement' }, last_step: [{ step: last.detail.step }] }]);
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    const notification = screen.getByRole('tab', { name: 'Notification', selected: true });
    notification.focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Clôture', selected: true })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Pièces', selected: true })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Historique', selected: true })).toHaveFocus();
    const choices = within(await screen.findByLabelText('Étape réalisée'));
    expect(choices.queryByRole('option', { name: /^(Début|Fin) de la sanction$/ })).not.toBeInTheDocument();
    expect(choices.getByRole('option', { name: 'Sanction notifiée' })).toBeVisible();
    const history = screen.getByRole('list', { name: 'Historique du dossier' });
    expect(history).toHaveTextContent(last.detail.note);
    expect(history).not.toHaveTextContent('29/12/2026');
  });
  it('retries a failed history refresh without submitting the step twice', async () => {
    const user = userEvent.setup();
    const done = { ...linked, detail: { step: 'closed', date: todayParis(), note: 'Suivi terminé' } };
    const previous = { ...linked, id: 'previous', detail: { step: 'notification_sent', date: todayParis() } };
    vi.mocked(fetchCaseHistory).mockResolvedValueOnce({ letters: [], events: [previous] })
      .mockRejectedValueOnce(new Error('Lecture impossible'))
      .mockResolvedValue({ letters: [], events: [done, previous] });
    page('issuer', [{ ...base, last_step: [{ step: 'notification_sent' }] }]);
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    expect(await screen.findByRole('tab', { name: 'Notification', selected: true })).toBeVisible();
    await user.click(screen.getByRole('tab', { name: 'Clôture' }));
    fireEvent.change(await screen.findByLabelText('Note de suivi'), { target: { value: done.detail.note } });
    await user.click(screen.getByRole('button', { name: 'Enregistrer l’étape' }));
    const retry = await screen.findByRole('button', { name: 'Recharger le suivi' });
    expect(screen.getByText('Dossier clôturé')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Enregistrer l’étape' })).toBeNull();
    await user.click(retry);
    expect(await screen.findByText('Suivi terminé')).toBeVisible();
    expect(mutateDisciplinaryCase).toHaveBeenCalledTimes(1);
  });
  it('records a step without a note through Save, even with an incomplete letter', async () => {
    const user = userEvent.setup();
    const incomplete = { ...base, letter: { ...base.letter!, signatureDataUrl: '' } };
    page('issuer', [incomplete], '/?case=case-1&tab=letter');
    expect(await screen.findByText(/À vérifier avant envoi/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Valider le courrier|Classer dans SeaPilot/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Historique' }));
    const step = await screen.findByLabelText('Étape réalisée');
    expect(screen.getByRole('tab', { name: 'Historique', selected: true })).toHaveFocus();
    await user.selectOptions(step, 'summons_sent');
    await openNotification(user);
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(mutateDisciplinaryCase).toHaveBeenCalledWith(expect.anything(), expect.objectContaining(incomplete), 'procedure', {
      date: todayParis(), step: 'summons_sent', note: '',
    });
    expect(saveDisciplinaryCase).not.toHaveBeenCalled();
    expect(await screen.findByText('Convocation envoyée', { selector: '.disciplinary-status' })).toBeVisible();
    expect(screen.getByLabelText('Objet')).toBeEnabled();
    expect(screen.getByRole('tab', { name: 'Notification', selected: true })).toBeVisible();
    expect(screen.queryByLabelText('Courrier à préparer')).not.toBeInTheDocument();
  });
  it('dates the note on save and shows it under the earlier step without changing the closed status or exposing dates', async () => {
    const user = userEvent.setup();
    const facts = { ...draft, id: 'first', kind: 'procedure', detail: { step: 'facts', date: '2026-12-20', note: 'Constat initial' } };
    const closed = { ...facts, id: 'last', detail: { step: 'closed', date: '2026-12-21', note: 'Sans suite' } };
    const note = { ...linked, detail: { step: 'note', date: todayParis(), step_id: facts.id, note: 'Complément' } };
    vi.mocked(fetchCaseHistory).mockResolvedValue({ letters: [], events: [draft, closed, facts] });
    page('reviewer', [base], route);
    expect(await screen.findByRole('tab', { name: 'Historique', selected: true })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Historique' })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Ajouter une note à l’étape Faits constatés' }));
    expect(screen.getByLabelText('Étape réalisée')).toBeDisabled();
    const input = screen.getByRole('textbox', { name: 'Note de suivi' });
    expect(input).toHaveFocus();
    await user.type(input, note.detail.note);
    vi.mocked(fetchCaseHistory).mockResolvedValue({ letters: [], events: [note, draft, closed, facts] });
    await user.click(screen.getByRole('button', { name: 'Ajouter au suivi' }));
    expect(mutateDisciplinaryCase).toHaveBeenCalledWith(expect.anything(), base, 'procedure', note.detail);
    const entry = (await screen.findByText('Complément', { selector: 'p' })).closest('li');
    expect(entry).toHaveTextContent('Constat initial');
    expect(entry).toHaveTextContent('Note de Camille ADMINISTRATION');
    expect(screen.getByRole('list', { name: 'Historique du dossier' })).not.toHaveTextContent(/\d{2}\/\d{2}\/\d{4}/);
    expect(screen.getByText('Dossier clôturé', { selector: '.disciplinary-status' })).toBeVisible();
    expect(screen.getByRole('button', { name: /Dossier clôturé · 0 pièce/ })).toBeVisible();
    expect(saveDisciplinaryCase).not.toHaveBeenCalled();
  });
  it('opens the current letter from the last draft and shows a linked note only below the right event', async () => {
    vi.mocked(fetchCaseHistory).mockResolvedValue({ letters: [], events: [linked, draft, { ...draft, id: 'older', created_at: '2026-12-21T11:00:00Z' }] });
    const user = userEvent.setup();
    page('issuer', [base], route);
    const note = await screen.findByText('Rappel du dossier');
    const latest = screen.getByRole('button', { name: 'Ajouter une note au brouillon n° 2' }).closest('li');
    expect(note.closest('li')).toBe(latest);
    expect(latest).toHaveTextContent('Note de Camille ADMINISTRATION');
    expect(latest).not.toHaveTextContent(/\d{2}\/\d{2}\/\d{4}/);
    expect(screen.getByRole('button', { name: 'Ajouter une note au brouillon n° 1' }).closest('li')).not.toHaveTextContent('Rappel du dossier');
    await user.click(screen.getByRole('button', { name: 'Ouvrir le brouillon actuel' }));
    expect(screen.getByLabelText('Objet')).toHaveValue(base.letter!.subject);
  });
  it('keeps unsaved notes across tabs and failures, then links the note without overwriting the original draft', async () => {
    vi.mocked(fetchCaseHistory).mockResolvedValue({ letters: [], events: [draft] });
    vi.mocked(mutateDisciplinaryCase).mockRejectedValueOnce(new Error('Suivi indisponible'));
    const user = userEvent.setup();
    page('issuer', [base], route);
    await user.click(await screen.findByRole('button', { name: 'Ajouter une note au brouillon n° 1' }));
    const input = screen.getByRole('textbox', { name: 'Note de suivi' });
    expect(input).toHaveFocus();
    await user.type(input, 'Relance');
    await user.click(screen.getByRole('tab', { name: 'Notification' }));
    await user.click(screen.getByRole('tab', { name: 'Historique' }));
    const save = screen.getByRole('button', { name: 'Enregistrer' });
    await user.click(save);
    expect(await screen.findByRole('alert')).toHaveTextContent('Suivi indisponible');
    expect(screen.getByRole('textbox', { name: 'Note de suivi' })).toHaveValue('Relance');
    await user.click(save);
    expect(mutateDisciplinaryCase).toHaveBeenLastCalledWith(expect.anything(), base, 'procedure', {
      date: todayParis(), step: 'note', note: 'Relance', draft_id: draft.id,
    });
    expect(saveDisciplinaryCase).not.toHaveBeenCalled();
    expect(await screen.findByRole('textbox', { name: 'Note de suivi' })).toHaveValue('');
  });
  it('submits pending letter edits and a follow-up together when saving the draft', async () => {
    const user = userEvent.setup();
    page('issuer', [base], '/?case=case-1&tab=letter');
    fireEvent.change(await screen.findByLabelText('Objet'), { target: { value: 'Changement' } });
    await user.click(screen.getByRole('tab', { name: 'Historique' }));
    await user.selectOptions(await screen.findByLabelText('Étape réalisée'), 'facts');
    await user.type(screen.getByRole('textbox', { name: 'Note de suivi' }), 'Constat');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(saveDisciplinaryCase).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      letter: expect.objectContaining({ subject: 'Changement' }),
    }), { step: 'facts', date: todayParis(), note: 'Constat' });
    expect(mutateDisciplinaryCase).not.toHaveBeenCalled();
    expect(await screen.findByText('Dossier et suivi enregistrés.')).toBeInTheDocument();
  });
  it('does not transfer unsaved notes between cases or require a draft edit on a locked letter', async () => {
    const user = userEvent.setup();
    page('reviewer', [{ ...base, workflow_status: 'validated' }, { ...base, id: 'case-2', person_id: 2, data: { ...form, employeeName: 'Emma DURAND' } }], route);
    await user.type(await screen.findByRole('textbox', { name: 'Note de suivi' }), 'Première note');
    await user.click(screen.getByRole('button', { name: 'Ajouter au suivi' }));
    expect(mutateDisciplinaryCase).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ workflow_status: 'validated' }), 'procedure', expect.objectContaining({ note: 'Première note' }));
    await user.type(await screen.findByRole('textbox', { name: 'Note de suivi' }), 'Autre saisie');
    await user.click(screen.getByRole('button', { name: /Emma DURAND/ }));
    expect(window.confirm).toHaveBeenCalled();
    await user.click(screen.getByRole('tab', { name: 'Historique' }));
    expect(await screen.findByRole('textbox', { name: 'Note de suivi' })).toHaveValue('');
    expect(saveDisciplinaryCase).not.toHaveBeenCalled();
  });
});
describe('disciplinary letter downloads', () => {
  const pdf = new Blob(['PDF'], { type: 'application/pdf' });
  const route = '/?case=case-1&tab=letter';
  beforeEach(() => {
    vi.mocked(buildDisciplinaryPdf).mockResolvedValue(pdf);
  });
  it('exports the edited notification then the selected unsigned summons as separate drafts', async () => {
    const user = userEvent.setup();
    const data = { ...form, optionalInterview: true, interviewAt: '2099-01-20T14:00', interviewPlace: 'Siège' };
    const summons = generateLetter(data, 'convocation', reviewers[0]);
    page('issuer', [{ ...base, data, letter_drafts: { convocation: summons } }], route);
    fireEvent.change(await screen.findByLabelText('Objet'), { target: { value: 'Avertissement/retard' } });
    await user.click(screen.getByRole('button', { name: 'Télécharger PDF' }));
    expect(buildDisciplinaryPdf).toHaveBeenCalledWith({ ...base.letter, subject: 'Avertissement/retard' }, true);
    expect(docx.downloadBlob).toHaveBeenCalledWith(pdf, `${base.letter!.date} - PROJET - Avertissement-retard.pdf`);
    await openDocuments(user);
    await user.click(screen.getByRole('button', { name: /Convocation À compléter/ }));
    await user.click(screen.getByRole('button', { name: 'Télécharger PDF' }));
    expect(buildDisciplinaryPdf).toHaveBeenLastCalledWith(summons, true);
    expect(docx.downloadBlob).toHaveBeenLastCalledWith(pdf, `${summons.date} - PROJET - ${summons.subject}.pdf`);
    expect(saveDisciplinaryCase).not.toHaveBeenCalled();
    expect(mutateDisciplinaryCase).not.toHaveBeenCalled();
  });
  it('keeps the validated issuer signature when a reviewer downloads the final PDF', async () => {
    const user = userEvent.setup();
    page('reviewer', [{ ...base, workflow_status: 'validated', validated_at: base.updated_at }], route);
    await user.click(await screen.findByRole('button', { name: 'Télécharger PDF' }));
    expect(buildDisciplinaryPdf).toHaveBeenCalledWith(base.letter, false);
    expect(docx.downloadBlob).toHaveBeenCalledWith(pdf, `${base.letter!.date} - ${base.letter!.subject}.pdf`);
  });
  it('downloads the selected validated snapshot while a different draft is active', async () => {
    const user = userEvent.setup();
    const letter = generateLetter(form, 'convocation', { ...reviewers[2], signature: 'data:image/png;base64,AQ==' });
    vi.mocked(fetchCaseHistory).mockResolvedValue({ ...EMPTY_CASE_HISTORY, letters: [{ id: 'summons-1', letter, validated_at: base.updated_at }] });
    page();
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    await openDocuments(user);
    await user.click(await screen.findByText(/Convocation/, { selector: 'summary' }));
    await user.click(screen.getByRole('button', { name: 'Télécharger PDF' }));
    expect(buildDisciplinaryPdf).toHaveBeenCalledWith(letter, false);
    expect(docx.downloadBlob).toHaveBeenCalledWith(pdf, `${letter.date} - ${letter.subject}.pdf`);
  });
  it('reports a PDF error and still allows the saved signed Word letter to be downloaded', async () => {
    const user = userEvent.setup();
    const word = new Blob(['Word']);
    vi.mocked(buildDisciplinaryPdf).mockRejectedValueOnce(new Error('Signature PDF illisible.'));
    vi.mocked(docx.buildDisciplinaryDocx).mockResolvedValueOnce(word);
    page('issuer', [base], route);
    await user.click(await screen.findByRole('button', { name: 'Télécharger PDF' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Signature PDF illisible.');
    expect(docx.downloadBlob).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Télécharger PDF' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Télécharger Word' }));
    expect(docx.buildDisciplinaryDocx).toHaveBeenCalledWith(base.letter);
    expect(docx.downloadBlob).toHaveBeenCalledWith(word, `${base.letter!.date} - ${base.letter!.subject}.docx`);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
describe('disciplinary cases and workflow', () => {
  it('lists only people with cases and offers active employees in New case', async () => {
    const user = userEvent.setup(); page();
    await screen.findByRole('button', { name: /Luc MARTIN/ });
    expect(screen.queryByRole('button', { name: /Emma DURAND/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Nouveau dossier' }));
    const picker = screen.getByRole('dialog');
    expect(within(picker).getByRole('button', { name: /Emma DURAND/ })).toBeInTheDocument();
    expect(within(picker).queryByRole('button', { name: /Ancien SALARIÉ/ })).not.toBeInTheDocument();
    await user.click(within(picker).getByRole('button', { name: /Emma DURAND/ }));
    expect(screen.getByLabelText('Prénom et NOM du collaborateur')).toHaveValue('Emma DURAND');
  });
  it('opens each case at its last step and shows only its own attachments', async () => {
    vi.mocked(fetchDisciplinaryDocuments).mockResolvedValue([{ id: 'doc-1', case_id: base.id, file_name: 'Courrier du dossier.docx', drive_path: 'Luc MARTIN - c1-p1/2026-09-15/test.docx', drive_url: '', document_date: todayParis(), kind: 'attachment', created_at: base.updated_at, letter_snapshot: null }, { id: 'doc-2', case_id: 'case-2', file_name: 'Autre dossier.pdf', drive_path: 'Luc MARTIN - c1-p1/2026-09-15/autre.pdf', drive_url: '', document_date: todayParis(), kind: 'attachment', created_at: base.updated_at, letter_snapshot: null }]);
    const user = userEvent.setup(); page('issuer', [base, { ...base, id: 'case-2', case_date: '2026-09-14', last_step: [{ step: 'interview' }] }]);
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    expect(screen.getByRole('tab', { name: 'Faits', selected: true })).toBeVisible();
    await openDocuments(user);
    expect(screen.getByText('Courrier du dossier.docx')).toBeInTheDocument();
    expect(screen.queryByText('Autre dossier.pdf')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /14\/09\/2026/ }));
    expect(screen.getByRole('tab', { name: 'Entretien', selected: true })).toBeVisible();
    await openDocuments(user);
    expect(screen.getByText('Autre dossier.pdf')).toBeInTheDocument();
    expect(screen.queryByText('Courrier du dossier.docx')).not.toBeInTheDocument();
  });
  it('keeps the steps and letter read-only for a non-issuer but allows admin transfers and follow-up', async () => {
    const user = userEvent.setup(); page('reviewer');
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    expect(screen.getByRole('tab', { name: 'Faits', selected: true })).toBeVisible();
    expect(screen.getByLabelText('Adresse postale')).toBeDisabled();
    await user.click(screen.getByRole('tab', { name: 'Convocation' }));
    expect(screen.getByRole('checkbox', { name: /Entretien nécessaire ou choisi/ })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Générer le courrier' })).not.toBeInTheDocument();
    await openNotification(user);
    expect(screen.getByLabelText('Objet')).toBeDisabled();
    expect(screen.getByRole('textbox', { name: 'Corps du courrier modifiable' })).toHaveAttribute('contenteditable', 'false');
    expect(screen.getByRole('combobox', { name: 'Prénom et NOM de l’émetteur' })).toBeEnabled();
    expect(screen.getByLabelText('Fonction de l’émetteur')).toBeDisabled();
    expect(screen.getByLabelText('Signature de l’émetteur')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Valider le courrier' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^(Proposer les modifications|Enregistrer)$/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enregistrer l’étape' })).toBeEnabled();
    expect(saveDisciplinaryCase).not.toHaveBeenCalled();
    await user.click(screen.getByRole('tab', { name: 'Historique' }));
    expect(screen.getByRole('button', { name: 'Ajouter au suivi' })).toBeEnabled();
  });
  it('keeps historically validated letters locked and procedure follow-up available', async () => {
    const user = userEvent.setup(); page('issuer', [{ ...base, workflow_status: 'validated', validated_at: base.updated_at }]);
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    await openDocuments(user);
    await user.click(screen.getByRole('button', { name: 'Consulter le courrier validé' }));
    expect(screen.queryByRole('button', { name: 'Valider le courrier' })).not.toBeInTheDocument();
    expect(await screen.findByText(/La préparation et le courrier sont verrouillés/)).toBeInTheDocument();
    expect(screen.getByLabelText('Objet')).toBeDisabled();
    expect(screen.getByLabelText('Prénom et NOM de l’émetteur')).toBeDisabled();
    expect(screen.queryByRole('combobox', { name: 'Prénom et NOM de l’émetteur' })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Corps du courrier modifiable' })).toHaveAttribute('contenteditable', 'false');
    await user.click(screen.getByRole('tab', { name: 'Faits' }));
    expect(screen.getByLabelText('Adresse postale')).toBeDisabled();
    await user.click(screen.getByRole('tab', { name: 'Historique' }));
    expect(screen.getByRole('button', { name: 'Ajouter au suivi' })).toBeEnabled();
  });
  it('starts the following letter without making an earlier validated letter editable', async () => {
    vi.mocked(fetchCaseHistory).mockResolvedValue({ ...EMPTY_CASE_HISTORY, letters: [{ id: 'letter-1', letter: base.letter!, validated_at: base.updated_at }] });
    const user = userEvent.setup(); page('issuer', [{ ...base, workflow_status: 'validated', validated_at: base.updated_at }]);
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    await openDocuments(user);
    expect(await screen.findByRole('heading', { name: 'Courriers validés' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Préparer un autre courrier dans ce dossier' }));
    await waitFor(() => expect(mutateDisciplinaryCase).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ id: base.id }), 'new_letter', {}));
    expect(screen.getByLabelText('Adresse postale')).toBeEnabled();
    await openDocuments(user);
    expect(await screen.findByRole('heading', { name: 'Courriers validés' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Télécharger Word', hidden: true })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Télécharger PDF', hidden: true })).toBeInTheDocument();
  });
  it('opens the assigned letter directly and falls back to Faits when it does not exist', async () => {
    const view = page('issuer', [base], '/?case=case-1&tab=letter');
    expect(await screen.findByLabelText('Objet')).toHaveValue(base.letter!.subject);
    expect(screen.getByRole('tab', { name: 'Notification', selected: true })).toBeVisible();
    expect(screen.getByLabelText('Modalités de la sanction')).toBeVisible();
    expect(screen.getByLabelText('Note de suivi')).toBeEnabled();
    view.unmount();
    page('issuer', [{ ...base, letter: null }], '/?case=case-1&tab=letter');
    expect(await screen.findByLabelText('Adresse postale')).toHaveValue(form.address);
    expect(screen.getByRole('tab', { name: 'Faits', selected: true })).toBeVisible();
  });
  it('reloads the current case when opening the same bell link twice', async () => {
    const user = userEvent.setup(); page();
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    for (const subject of ['Objet actualisé une fois', 'Objet actualisé deux fois']) {
      vi.mocked(fetchDisciplinaryData).mockResolvedValue({ actorId: 'issuer', people, reviewers, cases: [{ ...base, letter: { ...base.letter!, subject } }] });
      await user.click(screen.getByRole('link', { name: 'Ouvrir la notification de test' }));
      await waitFor(() => expect(screen.getByLabelText('Objet')).toHaveValue(subject));
    }
  });
  it('opens a notification for a case created after the collaborator list was loaded', async () => {
    const user = userEvent.setup(); page('issuer', []);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Nouveau dossier' })).toBeEnabled());
    vi.mocked(fetchDisciplinaryData).mockResolvedValue({ actorId: 'issuer', people, reviewers, cases: [base] });
    await user.click(screen.getByRole('link', { name: 'Ouvrir la notification de test' }));
    expect(await screen.findByLabelText('Objet')).toHaveValue(base.letter!.subject);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
  it('treats a legacy review as a draft and provides keyboard access to the steps with no sharing tab', async () => {
    const user = userEvent.setup();
    page('issuer', [{ ...base, workflow_status: 'in_review' }], '/?case=case-1&tab=review');
    await screen.findByText('En préparation', { selector: '.disciplinary-status' });
    expect(screen.getAllByRole('tab')).toHaveLength(9);
    expect(screen.queryByRole('tab', { name: 'Relecture et partage' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Dossier et pièces' })).not.toBeInTheDocument();
    const documents = screen.getByRole('tab', { name: 'Pièces', selected: true });
    documents.focus();
    await user.keyboard('{Home}');
    expect(screen.getByRole('tab', { name: 'Faits', selected: true })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Convocation', selected: true })).toHaveFocus();
    expect(screen.getByLabelText<HTMLInputElement>('Objet').value).toMatch(/^Convocation/);
    await user.keyboard('{End}');
    expect(screen.getByRole('tab', { name: 'Historique', selected: true })).toHaveFocus();
    expect(screen.getByLabelText('Étape réalisée')).toBeVisible();
    await openNotification(user);
    expect(screen.queryByRole('button', { name: 'Valider le courrier' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Objet')).toBeEnabled();
  });
  it('hides only the sanction period for a dismissal and regenerates only the displayed notification after confirmation', async () => {
    const user = userEvent.setup(); page();
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    expect(screen.queryByLabelText('Courrier à préparer')).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(/^Sanction envisagée/), 'licenciement');
    expect(screen.getAllByRole('tab')).toHaveLength(7);
    expect(screen.queryByRole('tab', { name: /^(Début|Fin) de sanction$/ })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Pièces' })).toBeVisible();
    expect(screen.getByRole('tab', { name: 'Historique' })).toBeVisible();
    await user.click(screen.getByRole('tab', { name: 'Convocation' }));
    expect(screen.getByLabelText<HTMLInputElement>('Objet').value).toMatch(/Convocation.*licenciement/i);
    await openNotification(user);
    const regenerate = screen.getByRole('button', { name: /Régénérer le courrier.*Notification de licenciement/ });
    await user.click(regenerate);
    await user.keyboard('{Escape}');
    expect(screen.getByLabelText('Objet')).toHaveValue(base.letter!.subject);
    await user.click(regenerate);
    await user.click(screen.getByRole('button', { name: 'Remplacer ce brouillon' }));
    expect(screen.getByLabelText<HTMLInputElement>('Objet').value).toMatch(/Notification.*licenciement/i);
    expect(screen.queryByRole('button', { name: /Régénérer le courrier/ })).not.toBeInTheDocument();
    await openDocuments(user);
    await user.click(screen.getByRole('button', { name: /Convocation Préremplir/ }));
    expect(screen.getByLabelText<HTMLInputElement>('Objet').value).toMatch(/Convocation.*licenciement/i);
    expect(screen.getByRole('tab', { name: 'Convocation', selected: true })).toBeVisible();
    await openDocuments(user);
    expect(screen.getByRole('button', { name: /Notification de sanction À compléter/ })).toBeEnabled();
  });
  it('saves two personalized drafts together and reopens either after a reload without overwriting the other', async () => {
    const user = userEvent.setup();
    const view = page('issuer', [{ ...base, letter: null }]);
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    await openDocuments(user);
    const summons = screen.getByRole('button', { name: /Convocation Préremplir/ });
    summons.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByLabelText<HTMLInputElement>('Objet').value).toMatch(/^Convocation/);
    const editDraft = (subject: string) => {
      fireEvent.change(screen.getByLabelText('Objet'), { target: { value: subject } });
      const body = screen.getByLabelText('Corps du courrier modifiable');
      body.innerHTML = `<p><strong>${subject}</strong> personnalisé</p>`;
      fireEvent.input(body);
    };
    editDraft('Entretien');
    await openDocuments(user);
    await user.click(screen.getByRole('button', { name: /Notification de sanction Préremplir/ }));
    expect(screen.getByLabelText('Objet')).toHaveValue('Notification d’un avertissement');
    editDraft('Avertissement');
    await openDocuments(user);
    await user.click(screen.getByRole('button', { name: /Convocation À compléter/ }));
    expect(screen.getByLabelText('Objet')).toHaveValue('Entretien');
    expect(screen.getByLabelText('Corps du courrier modifiable')).toHaveTextContent('Entretien personnalisé');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Dossier enregistré');
    const saved = vi.mocked(saveDisciplinaryCase).mock.calls[0][1];
    expect(saved.data.optionalInterview).toBe(true);
    expect(saved.letter).toMatchObject({ kind: 'convocation', subject: 'Entretien' });
    expect(saved.letter_drafts).toEqual({ notification: expect.objectContaining({ subject: 'Avertissement' }) });
    expect(window.confirm).not.toHaveBeenCalled();
    view.unmount();
    page('issuer', [saved]);
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    await openDocuments(user);
    await user.click(screen.getByRole('button', { name: /Notification de sanction À compléter/ }));
    expect(screen.getByLabelText('Objet')).toHaveValue('Avertissement');
    expect(screen.getByLabelText('Corps du courrier modifiable').querySelector('strong')).toHaveTextContent('Avertissement');
    await user.click(screen.getByRole('tab', { name: 'Faits' }));
    await user.selectOptions(screen.getByLabelText(/^Motif/), 'vol');
    await openNotification(user);
    expect(screen.getByLabelText('Objet')).toHaveValue('Avertissement');
    await user.click(screen.getByRole('button', { name: /Régénérer le courrier/ }));
    await user.click(screen.getByRole('button', { name: 'Remplacer ce brouillon' }));
    expect(screen.getByLabelText('Objet')).toHaveValue('Notification d’un avertissement');
    await openDocuments(user);
    await user.click(screen.getByRole('button', { name: /Convocation À actualiser/ }));
    expect(screen.getByLabelText('Objet')).toHaveValue('Entretien');
    expect(screen.getByLabelText('Corps du courrier modifiable')).toHaveTextContent('Entretien personnalisé');
  });
  it('files the saved letter on screen without locking either letter or advancing the procedure', async () => {
    const user = userEvent.setup();
    const word = new Blob(['Word']);
    vi.mocked(docx.buildDisciplinaryDocx).mockResolvedValueOnce(word);
    vi.mocked(registerDisciplinaryDocument).mockImplementationOnce(async (_client, doc) => ({ ...doc, created_at: base.updated_at }));
    const data = { ...form, optionalInterview: true, interviewAt: '2099-01-20T14:00', interviewPlace: 'Siège' };
    const summons = generateLetter(data, 'convocation', { ...reviewers[0], signature: 'data:image/png;base64,AA==' });
    page('issuer', [{ ...base, data, letter_drafts: { convocation: summons } }]);
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    await openDocuments(user);
    await user.click(screen.getByRole('button', { name: /Convocation Prêt/ }));
    expect(screen.queryByRole('button', { name: 'Valider le courrier' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Classer dans SeaPilot' }));
    await screen.findByText('Copie du courrier classée dans SeaPilot.');
    expect(screen.getByRole('tab', { name: 'Pièces', selected: true })).toBeVisible();
    expect(writeDisciplinaryBlobFile).toHaveBeenCalledOnce();
    expect(registerDisciplinaryDocument).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      case_id: base.id, letter_snapshot: summons, kind: 'letter',
    }));
    expect(saveDisciplinaryCase).not.toHaveBeenCalled();
    expect(mutateDisciplinaryCase).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /Notification de sanction À actualiser/ }));
    expect(screen.getByLabelText('Objet')).toHaveValue(base.letter!.subject);
    expect(screen.getByLabelText('Corps du courrier modifiable')).toHaveTextContent('Courrier relu.');
    expect(screen.getByLabelText('Objet')).toBeEnabled();
    await openDocuments(user);
    expect(screen.getByRole('button', { name: /Convocation Prêt/ })).toBeEnabled();
  });
  it('keeps edits made during a signature upload and ignores a late upload from another draft', async () => {
    let finish!: (url: string) => void;
    const upload = vi.spyOn(docx, 'imageFileDataUrl').mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    try {
      const user = userEvent.setup();
      page('issuer', [base], '/?case=case-1&tab=letter');
      const file = new File(['image'], 'signature.png', { type: 'image/png' });
      await user.upload(await screen.findByLabelText('Signature de l’émetteur'), file);
      fireEvent.change(screen.getByLabelText('Objet'), { target: { value: 'Objet personnalisé' } });
      await act(async () => finish('data:image/png;base64,QQ=='));
      expect(screen.getByLabelText('Objet')).toHaveValue('Objet personnalisé');
      expect(screen.getByAltText('Signature de l’émetteur')).toHaveAttribute('src', 'data:image/png;base64,QQ==');
      await user.upload(screen.getByLabelText('Signature de l’émetteur'), new File(['other'], 'autre.png', { type: 'image/png' }));
      await openDocuments(user);
      await user.click(screen.getByRole('button', { name: /Convocation Préremplir/ }));
      await act(async () => finish('data:image/png;base64,Qg=='));
      expect(screen.getByLabelText<HTMLInputElement>('Objet').value).toMatch(/^Convocation/);
      expect(screen.queryByAltText('Signature de l’émetteur')).not.toBeInTheDocument();
    } finally { upload.mockRestore(); }
  });
  it('previews both letters without creating drafts and saves only the warning notification when requested', async () => {
    const user = userEvent.setup();
    page('issuer', [{ ...base, letter: null }]);
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    await user.click(screen.getByRole('tab', { name: 'Convocation' }));
    expect(screen.getByLabelText<HTMLInputElement>('Objet').value).toMatch(/^Convocation/);
    expect(screen.queryByRole('button', { name: /^(Ouvrir|Générer) le courrier$/ })).not.toBeInTheDocument();
    await openNotification(user);
    expect(screen.queryByRole('button', { name: /^(Ouvrir|Générer) le courrier$/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Objet')).toHaveValue('Notification d’un avertissement');
    expect(screen.queryByText(/Modifications non enregistrées/)).not.toBeInTheDocument();
    expect(saveDisciplinaryCase).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(saveDisciplinaryCase).toHaveBeenCalledTimes(1);
    const saved = vi.mocked(saveDisciplinaryCase).mock.calls[0][1];
    expect(saved.data.optionalInterview).toBe(false);
    expect(saved.letter).toMatchObject({ kind: 'notification', subject: 'Notification d’un avertissement' });
    expect(saved.letter_drafts?.convocation).toBeUndefined();
    expect(mutateDisciplinaryCase).not.toHaveBeenCalled();
  });
  it('keeps an edited summons when switching back to the existing warning notification', async () => {
    const user = userEvent.setup();
    page();
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    await user.click(screen.getByRole('tab', { name: 'Convocation' }));
    const subject = screen.getByLabelText('Objet');
    await user.clear(subject);
    await user.type(subject, 'Entretien au siège');
    expect(screen.getByRole('checkbox', { name: /Entretien nécessaire ou choisi/ })).toBeChecked();
    await openNotification(user);
    expect(screen.getByLabelText('Objet')).toHaveValue(base.letter!.subject);
    expect(saveDisciplinaryCase).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(saveDisciplinaryCase).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      data: expect.objectContaining({ optionalInterview: true }),
      letter: base.letter,
      letter_drafts: { convocation: expect.objectContaining({ subject: 'Entretien au siège' }) },
    }));
  });
  it('includes the interview when an unedited summons for a warning is explicitly saved', async () => {
    const user = userEvent.setup(); page('issuer', [{ ...base, letter: null }]);
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    await user.click(screen.getByRole('tab', { name: 'Convocation' }));
    expect(screen.getByRole('checkbox', { name: /Entretien nécessaire ou choisi/ })).not.toBeChecked();
    expect(screen.getByLabelText<HTMLInputElement>('Objet').value).toMatch(/^Convocation/);
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(saveDisciplinaryCase).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      data: expect.objectContaining({ optionalInterview: true, sanction: 'avertissement' }),
      letter: expect.objectContaining({ kind: 'convocation' }),
    }));
  });
  it('keeps the interview and notification when the sanction changes after a validated summons', async () => {
    const data = { ...form, sanction: 'licenciement' as const, interviewAt: '2026-09-11T09:00', interviewPlace: 'Le Rozel' };
    const letter = generateLetter(data, 'convocation', { name: 'Marie DIRECTION', function: 'Direction' });
    vi.mocked(fetchCaseHistory).mockResolvedValue({ ...EMPTY_CASE_HISTORY, letters: [{ id: 'summons-1', letter, validated_at: base.updated_at }] });
    const user = userEvent.setup(); page('issuer', [{ ...base, data, letter, workflow_status: 'validated' }]);
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    await user.click(screen.getByRole('button', { name: 'Préparer un autre courrier dans ce dossier' }));
    expect(await screen.findByRole('tab', { name: 'Notification', selected: true })).toBeVisible();
    for (const outcome of ['mise_a_pied', 'avertissement']) {
      await user.click(screen.getByRole('tab', { name: 'Faits' }));
      await user.selectOptions(screen.getByLabelText(/^Sanction envisagée/), outcome);
      expect(screen.getAllByRole('tab')).toHaveLength(9);
      await openNotification(user);
      expect(screen.getByLabelText('Objet')).toBeEnabled();
    }
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(saveDisciplinaryCase).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      data: expect.objectContaining({ optionalInterview: true, sanction: 'avertissement', interviewAt: data.interviewAt }),
      letter: expect.objectContaining({ kind: 'notification', subject: 'Notification d’un avertissement' }),
    }));
  });
  it('resumes the saved notification in its own step after a validated summons', async () => {
    const user = userEvent.setup();
    const data = { ...form, optionalInterview: true };
    const letter = generateLetter(data, 'convocation', reviewers[0]);
    const notification = { ...base.letter!, subject: 'Projet à conserver' };
    page('issuer', [{ ...base, data, letter, workflow_status: 'validated', letter_drafts: { notification } }], '/?case=case-1&tab=letter');
    expect(await screen.findByLabelText('Objet')).toBeDisabled();
    expect(screen.getByRole('tab', { name: 'Convocation', selected: true })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Reprendre le brouillon de notification' }));
    expect(await screen.findByRole('tab', { name: 'Notification', selected: true })).toBeVisible();
    expect(screen.getByLabelText('Objet')).toHaveValue(notification.subject);
    expect(screen.getByLabelText('Objet')).toBeEnabled();
    expect(screen.getByLabelText('Corps du courrier modifiable')).toHaveTextContent('Courrier relu.');
    expect(saveDisciplinaryCase).not.toHaveBeenCalled();
  });
  it('defaults to the dismissal notification after a validated summons in the same case', async () => {
    const data = { ...form, sanction: 'licenciement' as const };
    const letter = generateLetter(data, 'convocation', { name: 'Marie DIRECTION', function: 'Direction' });
    vi.mocked(fetchCaseHistory).mockResolvedValue({ ...EMPTY_CASE_HISTORY, letters: [{ id: 'summons-1', letter, validated_at: base.updated_at }] });
    const user = userEvent.setup(); page('issuer', [{ ...base, data, letter, workflow_status: 'validated' }]);
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    await user.click(screen.getByRole('button', { name: 'Préparer un autre courrier dans ce dossier' }));
    expect(await screen.findByRole('tab', { name: 'Notification', selected: true })).toBeVisible();
    expect(screen.getAllByRole('tab')).toHaveLength(7);
    expect(screen.getByLabelText<HTMLInputElement>('Objet').value).toMatch(/Notification.*licenciement/i);
    await openDocuments(user);
    expect(screen.getByText(/Convocation.*licenciement/i, { selector: 'summary' })).toBeInTheDocument();
  });
});
describe('emitter picker in the letter', () => {
  async function openLetter(actorId = 'issuer', rows = [base]) {
    const user = userEvent.setup(); page(actorId, rows);
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    await openNotification(user);
    return user;
  }
  it.each(['issuer', 'reviewer'])('lets %s select an eligible emitter and removes the previous signature', async (actorId) => {
    const user = await openLetter(actorId);
    const picker = screen.getByRole('combobox', { name: 'Prénom et NOM de l’émetteur' });
    expect(within(picker).getAllByRole('option').map((option) => option.textContent)).toEqual(reviewers.map((person) => person.name));
    await user.selectOptions(picker, 'reviewer');
    await user.click(screen.getByRole('button', { name: 'Confirmer le changement' }));
    await waitFor(() => expect(picker).toHaveDisplayValue('Camille ADMINISTRATION'));
    expect(mutateDisciplinaryCase).toHaveBeenCalledWith(expect.anything(), expect.objectContaining(base), 'issuer', { issuer_id: 'reviewer' });
    expect(screen.getByLabelText('Fonction de l’émetteur')).toHaveValue('Administration');
    expect(screen.queryByRole('img', { name: 'Signature de l’émetteur' })).not.toBeInTheDocument();
    expect(saveDisciplinaryCase).not.toHaveBeenCalled();
  });
  it('saves the edited draft before transferring with the returned version', async () => {
    const user = await openLetter();
    await user.clear(screen.getByLabelText('Objet')); await user.type(screen.getByLabelText('Objet'), 'Objet à conserver');
    await user.selectOptions(screen.getByLabelText('Prénom et NOM de l’émetteur'), 'reviewer');
    await user.click(screen.getByRole('button', { name: 'Confirmer le changement' }));
    await waitFor(() => expect(mutateDisciplinaryCase).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ issuer_id: 'issuer', updated_at: '2026-09-15T11:00:00Z', letter: expect.objectContaining({ subject: 'Objet à conserver' }) }), 'issuer', { issuer_id: 'reviewer' }));
    expect(screen.getByLabelText('Objet')).toHaveValue('Objet à conserver');
  });
  it('creates a new draft under its original emitter before transferring it', async () => {
    const user = userEvent.setup(); page('issuer', []);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Nouveau dossier' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'Nouveau dossier' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Luc MARTIN/ }));
    await openNotification(user);
    fireEvent.change(screen.getByLabelText('Objet'), { target: { value: 'Premier courrier' } });
    await user.selectOptions(screen.getByLabelText('Prénom et NOM de l’émetteur'), 'reviewer');
    await user.click(screen.getByRole('button', { name: 'Confirmer le changement' }));
    await waitFor(() => expect(mutateDisciplinaryCase).toHaveBeenCalled());
    expect(saveDisciplinaryCase).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      updated_at: '', issuer_id: 'issuer', letter: expect.objectContaining({ emitterName: 'Marie DIRECTION', subject: 'Premier courrier' }),
    }));
    expect(screen.getByLabelText('Prénom et NOM de l’émetteur')).toHaveDisplayValue('Camille ADMINISTRATION');
  });
  it('allows an administrator to reassign a draft before a letter exists', async () => {
    const user = userEvent.setup(); page('reviewer', [{ ...base, letter: null }]);
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Émetteur' }), 'third');
    await user.click(screen.getByRole('button', { name: 'Confirmer le changement' }));
    expect(mutateDisciplinaryCase).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ letter: null }), 'issuer', { issuer_id: 'third' });
    expect(saveDisciplinaryCase).not.toHaveBeenCalled();
  });
  it('keeps the old emitter and draft when a transfer fails', async () => {
    vi.mocked(mutateDisciplinaryCase).mockRejectedValueOnce(new Error('Version modifiée ailleurs'));
    const user = await openLetter();
    await user.selectOptions(screen.getByLabelText('Prénom et NOM de l’émetteur'), 'reviewer');
    await user.click(screen.getByRole('button', { name: 'Confirmer le changement' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Version modifiée ailleurs');
    expect(screen.getByLabelText('Prénom et NOM de l’émetteur')).toHaveDisplayValue('Marie DIRECTION');
    expect(screen.getByRole('img', { name: 'Signature de l’émetteur' })).toBeInTheDocument();
  });
  it('does not transfer if saving the current edits fails', async () => {
    vi.mocked(saveDisciplinaryCase).mockRejectedValueOnce(new Error('Enregistrement impossible'));
    const user = await openLetter();
    await user.clear(screen.getByLabelText('Objet')); await user.type(screen.getByLabelText('Objet'), 'Brouillon local');
    await user.selectOptions(screen.getByLabelText('Prénom et NOM de l’émetteur'), 'reviewer');
    await user.click(screen.getByRole('button', { name: 'Confirmer le changement' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Enregistrement impossible');
    expect(mutateDisciplinaryCase).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Objet')).toHaveValue('Brouillon local');
  });
  it('allows canceling without saving or changing the signature', async () => {
    // The application confirmation can be canceled without touching the draft.
    const user = await openLetter();
    await user.selectOptions(screen.getByLabelText('Prénom et NOM de l’émetteur'), 'reviewer');
    await user.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(mutateDisciplinaryCase).not.toHaveBeenCalled();
    expect(saveDisciplinaryCase).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Prénom et NOM de l’émetteur')).toHaveDisplayValue('Marie DIRECTION');
    expect(screen.getByRole('img', { name: 'Signature de l’émetteur' })).toBeInTheDocument();
  });
  it('prevents a non-emitter Direction profile from transferring the letter', async () => {
    await openLetter('third');
    expect(screen.getByLabelText('Prénom et NOM de l’émetteur')).toBeDisabled();
    expect(screen.getByLabelText('Objet')).toBeDisabled();
    expect(mutateDisciplinaryCase).not.toHaveBeenCalled();
  });
});
