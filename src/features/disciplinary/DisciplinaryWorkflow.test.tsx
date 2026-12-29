import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Outlet, Route, Routes, Link } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DisciplinaryPage } from './DisciplinaryPage';
import * as docx from './disciplinaryDocx';
import { buildDisciplinaryPdf } from './disciplinaryPdf';
import { fetchDisciplinaryData, fetchDisciplinaryDocuments, saveDisciplinaryCase } from './disciplinaryQueries';
import { EMPTY_CASE_HISTORY, fetchCaseHistory, mutateDisciplinaryCase } from './disciplinaryWorkflow';
import { initialForm, generateLetter, todayParis, type DisciplinaryCase } from './disciplinaryModel';

vi.mock('./disciplinaryQueries', () => ({ fetchDisciplinaryData: vi.fn(), fetchDisciplinaryDocuments: vi.fn(), saveDisciplinaryCase: vi.fn(), registerDisciplinaryDocument: vi.fn() }));
vi.mock('./disciplinaryWorkflow', async (original) => ({ ...await original<typeof import('./disciplinaryWorkflow')>(), fetchCaseHistory: vi.fn(), mutateDisciplinaryCase: vi.fn() }));
vi.mock('./disciplinaryDocx', async (original) => ({ ...await original<typeof import('./disciplinaryDocx')>(), buildDisciplinaryDocx: vi.fn(), downloadBlob: vi.fn() }));
vi.mock('./disciplinaryPdf', () => ({ buildDisciplinaryPdf: vi.fn() }));
const employee = { id: 1, companyId: 1, firstName: 'Luc', lastName: 'MARTIN', functionLabel: 'Matelot', postalAddress: '1 rue du Port', hiredOn: '2024-01-01', departedOn: '', contractType: 'CDI' };
const people = [employee, { ...employee, id: 2, firstName: 'Emma', lastName: 'DURAND' }, { ...employee, id: 3, firstName: 'Ancien', lastName: 'SALARIÉ', departedOn: '2025-01-01' }];
const reviewers = [{ id: 'issuer', name: 'Marie DIRECTION', function: 'Direction', personId: null }, { id: 'reviewer', name: 'Camille ADMINISTRATION', function: 'Administration', personId: null }, { id: 'third', name: 'Jean DIRECTION', function: 'Direction', personId: null }];
const form = { ...initialForm(employee), facts: '<p>Faits observés</p>', evidence: 'Témoin', rules: 'Consigne', factsOn: todayParis(), knownOn: todayParis() };
const base: DisciplinaryCase = { id: 'case-1', company_id: 1, person_id: 1, case_date: todayParis(), updated_at: '2026-09-15T10:00:00Z', data: form, issuer_id: 'issuer', workflow_status: 'draft', letter: { ...generateLetter(form, 'notification', { name: 'Marie DIRECTION', function: 'Direction', signature: 'data:image/png;base64,AA==' }), body: '<p>Courrier relu.</p>' } };
function page(actorId = 'issuer', rows = [base], route = '/') {
  vi.mocked(fetchDisciplinaryData).mockResolvedValue({ actorId, people, reviewers, cases: rows });
  return render(<MemoryRouter initialEntries={[route]}><Routes><Route element={<><Link to="/?case=case-1&tab=letter">Ouvrir la notification de test</Link><Outlet context={{ roles: [actorId === 'reviewer' ? 'admin' : 'direction'], client: {}, previewMode: false, currentPerson: null }} /></>}><Route path="*" element={<DisciplinaryPage />} /></Route></Routes></MemoryRouter>);
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.mocked(fetchDisciplinaryDocuments).mockResolvedValue([]);
  vi.mocked(fetchCaseHistory).mockResolvedValue(EMPTY_CASE_HISTORY);
  vi.mocked(saveDisciplinaryCase).mockImplementation(async (_client, record) => ({ ...record, updated_at: '2026-09-15T11:00:00Z' }));
  vi.mocked(mutateDisciplinaryCase).mockImplementation(async (_client, record, action, payload) => {
    const issuer = action === 'issuer' ? reviewers.find((person) => person.id === payload?.issuer_id) : undefined;
    return { ...record, issuer_id: issuer?.id || record.issuer_id, letter: action === 'new_letter' ? null : issuer && record.letter ? { ...record.letter, emitterName: issuer.name, emitterFunction: issuer.function, signatureDataUrl: '' } : record.letter, workflow_status: action === 'new_letter' ? 'draft' : action === 'validate' ? 'validated' : record.workflow_status, validated_at: '2026-09-15T11:00:00Z', updated_at: '2026-09-15T11:00:00Z' };
  });
});
describe('disciplinary follow-up', () => {
  const route = '/?case=case-1&tab=timeline';
  const draft = { id: 'december', kind: 'save', created_at: '2026-12-28T15:26:38Z', actor_name: 'Marie DIRECTION', detail: {} };
  const linked = { id: 'entry', kind: 'procedure', created_at: '2026-12-29T10:00:00Z', actor_name: 'Camille ADMINISTRATION', detail: { step: 'note', date: '2026-12-29', draft_id: draft.id, note: 'Rappel du dossier' } };
  it('opens the current letter from the last draft and shows a linked note only below the right event', async () => {
    vi.mocked(fetchCaseHistory).mockResolvedValue({ letters: [], events: [linked, draft, { ...draft, id: 'older', created_at: '2026-12-21T11:00:00Z' }] });
    const user = userEvent.setup();
    page('issuer', [base], route);
    const note = await screen.findByText('Rappel du dossier');
    expect(note.closest('li')).toHaveTextContent('28/12/2026');
    expect(note.closest('li')).toHaveTextContent('Note du 29/12/2026 · Camille ADMINISTRATION');
    expect(screen.getAllByText('Aucune note de suivi enregistrée pour ce brouillon.')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Ouvrir le brouillon actuel' }));
    expect(screen.getByLabelText('Objet')).toHaveValue(base.letter!.subject);
  });
  it('keeps unsaved notes across tabs and failures, then links the note without overwriting the original draft', async () => {
    vi.mocked(fetchCaseHistory).mockResolvedValue({ letters: [], events: [draft] });
    vi.mocked(mutateDisciplinaryCase).mockRejectedValueOnce(new Error('Suivi indisponible'));
    const user = userEvent.setup();
    page('issuer', [base], route);
    await user.click(await screen.findByRole('button', { name: /Ajouter une note au brouillon du 28/ }));
    const input = screen.getByRole('textbox', { name: 'Note de suivi' });
    expect(input).toHaveFocus();
    await user.type(input, 'Relance');
    await user.click(screen.getByRole('tab', { name: 'Courriers' }));
    await user.click(screen.getByRole('tab', { name: 'Suivi' }));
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
    await user.click(screen.getByRole('tab', { name: 'Suivi' }));
    await user.selectOptions(await screen.findByLabelText('Étape réalisée'), 'facts');
    await user.type(screen.getByRole('textbox', { name: 'Note de suivi' }), 'Constat');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(saveDisciplinaryCase).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      letter: expect.objectContaining({ subject: 'Changement' }),
    }), { step: 'facts', date: todayParis(), note: 'Constat' });
    expect(mutateDisciplinaryCase).not.toHaveBeenCalled();
    expect(await screen.findByText('Brouillon et suivi enregistrés.')).toBeInTheDocument();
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
    await user.click(screen.getByRole('tab', { name: 'Suivi' }));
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
    await user.click(screen.getByRole('button', { name: /Convocation Brouillon/ }));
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
    await user.click(await screen.findByText(/Convocation/, { selector: 'summary' }));
    await user.click(screen.getByRole('button', { name: 'Télécharger PDF' }));
    expect(buildDisciplinaryPdf).toHaveBeenCalledWith(letter, false);
    expect(docx.downloadBlob).toHaveBeenCalledWith(pdf, `${letter.date} - ${letter.subject}.pdf`);
  });
  it('reports a PDF error and still allows the Word draft to be downloaded', async () => {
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
    expect(docx.buildDisciplinaryDocx).toHaveBeenCalledWith({ ...base.letter, subject: `PROJET — ${base.letter!.subject}` });
    expect(docx.downloadBlob).toHaveBeenCalledWith(word, `${base.letter!.date} - PROJET - ${base.letter!.subject}.docx`);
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
  it('opens each case with only its own attachments', async () => {
    vi.mocked(fetchDisciplinaryDocuments).mockResolvedValue([{ id: 'doc-1', case_id: base.id, file_name: 'Courrier du dossier.docx', drive_path: 'Luc MARTIN - c1-p1/2026-09-15/test.docx', drive_url: '', document_date: todayParis(), kind: 'attachment', created_at: base.updated_at, letter_snapshot: null }, { id: 'doc-2', case_id: 'case-2', file_name: 'Autre dossier.pdf', drive_path: 'Luc MARTIN - c1-p1/2026-09-15/autre.pdf', drive_url: '', document_date: todayParis(), kind: 'attachment', created_at: base.updated_at, letter_snapshot: null }]);
    const user = userEvent.setup(); page('issuer', [base, { ...base, id: 'case-2', case_date: '2026-09-14' }]);
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    expect(screen.getByRole('tab', { name: 'Dossier et pièces' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Courrier du dossier.docx')).toBeInTheDocument();
    expect(screen.queryByText('Autre dossier.pdf')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /14\/09\/2026/ }));
    expect(screen.getByText('Autre dossier.pdf')).toBeInTheDocument();
    expect(screen.queryByText('Courrier du dossier.docx')).not.toBeInTheDocument();
  });
  it('keeps the preparation and letter read-only for a non-issuer but allows admin transfers and follow-up', async () => {
    const user = userEvent.setup(); page('reviewer');
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    await user.click(screen.getByRole('tab', { name: 'Préparation' }));
    expect(screen.getByLabelText('Adresse postale')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Ouvrir le brouillon' })).toBeDisabled();
    await user.click(screen.getByRole('tab', { name: 'Courriers' }));
    expect(screen.getByLabelText('Objet')).toBeDisabled();
    expect(screen.getByRole('textbox', { name: 'Corps du courrier modifiable' })).toHaveAttribute('contenteditable', 'false');
    expect(screen.getByRole('combobox', { name: 'Prénom et NOM de l’émetteur' })).toBeEnabled();
    expect(screen.getByLabelText('Fonction de l’émetteur')).toBeDisabled();
    expect(screen.getByLabelText('Signature de l’émetteur')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Valider le courrier' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Proposer les modifications|Enregistrer/ })).not.toBeInTheDocument();
    expect(saveDisciplinaryCase).not.toHaveBeenCalled();
    await user.click(screen.getByRole('tab', { name: 'Suivi' }));
    expect(screen.getByRole('button', { name: 'Ajouter au suivi' })).toBeEnabled();
  });
  it('locks fields after emitter validation and keeps procedure follow-up available', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const user = userEvent.setup(); page();
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    await user.click(screen.getByRole('tab', { name: 'Courriers' }));
    await user.click(screen.getByRole('button', { name: 'Valider le courrier' }));
    await waitFor(() => expect(mutateDisciplinaryCase).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ id: base.id }), 'validate', {}));
    expect(await screen.findByText(/La préparation et le courrier sont verrouillés/)).toBeInTheDocument();
    expect(screen.getByLabelText('Objet')).toBeDisabled();
    expect(screen.getByLabelText('Prénom et NOM de l’émetteur')).toBeDisabled();
    expect(screen.queryByRole('combobox', { name: 'Prénom et NOM de l’émetteur' })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Corps du courrier modifiable' })).toHaveAttribute('contenteditable', 'false');
    await user.click(screen.getByRole('tab', { name: 'Préparation' }));
    expect(screen.getByLabelText('Adresse postale')).toBeDisabled();
    await user.click(screen.getByRole('tab', { name: 'Suivi' }));
    expect(screen.getByRole('button', { name: 'Ajouter au suivi' })).toBeEnabled();
  });
  it('starts the following letter without making an earlier validated letter editable', async () => {
    vi.mocked(fetchCaseHistory).mockResolvedValue({ ...EMPTY_CASE_HISTORY, letters: [{ id: 'letter-1', letter: base.letter!, validated_at: base.updated_at }] });
    const user = userEvent.setup(); page('issuer', [{ ...base, workflow_status: 'validated', validated_at: base.updated_at }]);
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    expect(await screen.findByRole('heading', { name: 'Courriers validés' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Préparer un autre courrier dans ce dossier' }));
    await waitFor(() => expect(mutateDisciplinaryCase).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ id: base.id }), 'new_letter', {}));
    expect(screen.getByLabelText('Adresse postale')).toBeEnabled();
    await user.click(screen.getByRole('tab', { name: 'Dossier et pièces' }));
    expect(await screen.findByRole('heading', { name: 'Courriers validés' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Télécharger Word', hidden: true })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Télécharger PDF', hidden: true })).toBeInTheDocument();
  });
  it('opens the assigned letter directly and falls back to preparation when it does not exist', async () => {
    const view = page('issuer', [base], '/?case=case-1&tab=letter');
    expect(await screen.findByLabelText('Objet')).toHaveValue(base.letter!.subject);
    expect(screen.getByRole('tab', { name: 'Courriers' })).toHaveAttribute('aria-selected', 'true');
    view.unmount();
    page('issuer', [{ ...base, letter: null }], '/?case=case-1&tab=letter');
    expect(await screen.findByLabelText('Adresse postale')).toHaveValue(form.address);
    expect(screen.getByRole('tab', { name: 'Préparation' })).toHaveAttribute('aria-selected', 'true');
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
  it('treats a legacy review as a draft and provides keyboard access to follow-up with no sharing tab', async () => {
    const user = userEvent.setup();
    page('issuer', [{ ...base, workflow_status: 'in_review' }], '/?case=case-1&tab=review');
    await screen.findByText('Brouillon', { selector: '.disciplinary-status' });
    expect(screen.getAllByRole('tab')).toHaveLength(4);
    expect(screen.queryByRole('tab', { name: 'Relecture et partage' })).not.toBeInTheDocument();
    const documents = screen.getByRole('tab', { name: 'Dossier et pièces' });
    expect(documents).toHaveAttribute('aria-selected', 'true');
    documents.focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Suivi' })).toHaveFocus();
    await user.click(screen.getByRole('tab', { name: 'Courriers' }));
    expect(screen.getByRole('button', { name: 'Valider le courrier' })).toBeEnabled();
  });
  it('proposes a summons but regenerates only the displayed notification after confirmation', async () => {
    const user = userEvent.setup(); page();
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    await user.click(screen.getByRole('tab', { name: 'Préparation' }));
    const kind = screen.getByLabelText('Courrier à préparer');
    expect(kind).toHaveValue('notification');
    await user.selectOptions(screen.getByLabelText(/^Sanction envisagée/), 'licenciement');
    expect(kind).toHaveValue('convocation');
    expect(within(kind).getByRole('option', { name: /Notification de licenciement/ })).toHaveValue('notification');
    await user.click(screen.getByRole('tab', { name: 'Courriers' }));
    const regenerate = screen.getByRole('button', { name: /Régénérer le courrier.*Notification de licenciement/ });
    await user.click(regenerate);
    await user.keyboard('{Escape}');
    expect(screen.getByLabelText('Objet')).toHaveValue(base.letter!.subject);
    await user.click(regenerate);
    await user.click(screen.getByRole('button', { name: 'Remplacer ce brouillon' }));
    expect(screen.getByLabelText<HTMLInputElement>('Objet').value).toMatch(/Notification.*licenciement/i);
    expect(screen.queryByRole('button', { name: /Régénérer le courrier/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Convocation Préremplir/ }));
    expect(screen.getByLabelText<HTMLInputElement>('Objet').value).toMatch(/Convocation.*licenciement/i);
    expect(screen.getByRole('button', { name: /Notification de sanction Brouillon/ })).toHaveAttribute('aria-pressed', 'false');
  });
  it('saves two personalized drafts together and reopens either after a reload without overwriting the other', async () => {
    const user = userEvent.setup();
    const view = page('issuer', [{ ...base, letter: null }]);
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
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
    await user.click(screen.getByRole('button', { name: /Notification de sanction Préremplir/ }));
    expect(screen.getByLabelText('Objet')).toHaveValue('Notification d’un avertissement');
    editDraft('Avertissement');
    await user.click(screen.getByRole('button', { name: /Convocation Brouillon/ }));
    expect(screen.getByLabelText('Objet')).toHaveValue('Entretien');
    expect(screen.getByLabelText('Corps du courrier modifiable')).toHaveTextContent('Entretien personnalisé');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Dossier et brouillons enregistrés');
    const saved = vi.mocked(saveDisciplinaryCase).mock.calls[0][1];
    expect(saved.data.optionalInterview).toBe(true);
    expect(saved.letter).toMatchObject({ kind: 'convocation', subject: 'Entretien' });
    expect(saved.letter_drafts).toEqual({ notification: expect.objectContaining({ subject: 'Avertissement' }) });
    expect(window.confirm).not.toHaveBeenCalled();
    view.unmount();
    page('issuer', [saved]);
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    await user.click(screen.getByRole('button', { name: /Notification de sanction Brouillon/ }));
    expect(screen.getByLabelText('Objet')).toHaveValue('Avertissement');
    expect(screen.getByLabelText('Corps du courrier modifiable').querySelector('strong')).toHaveTextContent('Avertissement');
    await user.click(screen.getByRole('tab', { name: 'Préparation' }));
    await user.selectOptions(screen.getByLabelText(/^Motif/), 'vol');
    await user.click(screen.getByRole('button', { name: 'Ouvrir le brouillon' }));
    expect(screen.getByLabelText('Objet')).toHaveValue('Avertissement');
    await user.click(screen.getByRole('button', { name: /Régénérer le courrier/ }));
    await user.click(screen.getByRole('button', { name: 'Remplacer ce brouillon' }));
    expect(screen.getByLabelText('Objet')).toHaveValue('Notification d’un avertissement');
    await user.click(screen.getByRole('button', { name: /Convocation À actualiser/ }));
    expect(screen.getByLabelText('Objet')).toHaveValue('Entretien');
    expect(screen.getByLabelText('Corps du courrier modifiable')).toHaveTextContent('Entretien personnalisé');
  });
  it('validates the draft on screen using the saved version, then resumes the other draft', async () => {
    const user = userEvent.setup();
    const data = { ...form, optionalInterview: true, interviewAt: '2099-01-20T14:00', interviewPlace: 'Siège' };
    const summons = generateLetter(data, 'convocation', { ...reviewers[0], signature: 'data:image/png;base64,AA==' });
    page('issuer', [{ ...base, data, letter_drafts: { convocation: summons } }]);
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    await user.click(screen.getByRole('button', { name: /Convocation Brouillon/ }));
    expect(saveDisciplinaryCase).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Valider le courrier' }));
    await waitFor(() => expect(mutateDisciplinaryCase).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      letter: summons, letter_drafts: { notification: base.letter }, updated_at: '2026-09-15T11:00:00Z',
    }), 'validate', {}));
    expect(screen.queryByRole('group', { name: 'Courriers du dossier' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reprendre le brouillon de notification' }));
    expect(screen.getByLabelText('Objet')).toHaveValue(base.letter!.subject);
    expect(screen.getByLabelText('Corps du courrier modifiable')).toHaveTextContent('Courrier relu.');
    expect(screen.getByRole('button', { name: 'Valider le courrier' })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Convocation Préremplir/ })).toBeEnabled();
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
      await user.click(screen.getByRole('button', { name: /Convocation Préremplir/ }));
      await act(async () => finish('data:image/png;base64,Qg=='));
      expect(screen.getByLabelText<HTMLInputElement>('Objet').value).toMatch(/^Convocation/);
      expect(screen.queryByAltText('Signature de l’émetteur')).not.toBeInTheDocument();
    } finally { upload.mockRestore(); }
  });
  it('keeps the interview when a summons is chosen manually for a warning', async () => {
    const user = userEvent.setup(); page('issuer', [{ ...base, letter: null }]);
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    await user.click(screen.getByRole('tab', { name: 'Préparation' }));
    await user.selectOptions(screen.getByLabelText('Courrier à préparer'), 'convocation');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(saveDisciplinaryCase).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      data: expect.objectContaining({ optionalInterview: true, sanction: 'avertissement' }),
    }));
  });
  it('keeps the interview and notification when the sanction changes after a validated summons', async () => {
    const data = { ...form, sanction: 'licenciement' as const, interviewAt: '2026-09-11T09:00', interviewPlace: 'Le Rozel' };
    const letter = generateLetter(data, 'convocation', { name: 'Marie DIRECTION', function: 'Direction' });
    vi.mocked(fetchCaseHistory).mockResolvedValue({ ...EMPTY_CASE_HISTORY, letters: [{ id: 'summons-1', letter, validated_at: base.updated_at }] });
    const user = userEvent.setup(); page('issuer', [{ ...base, data, letter, workflow_status: 'validated' }]);
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    await user.click(screen.getByRole('button', { name: 'Préparer un autre courrier dans ce dossier' }));
    const sanction = await screen.findByLabelText(/^Sanction envisagée/);
    for (const outcome of ['mise_a_pied', 'avertissement']) {
      await user.selectOptions(sanction, outcome);
      expect(screen.getByLabelText('Courrier à préparer')).toHaveValue('notification');
    }
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(saveDisciplinaryCase).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      data: expect.objectContaining({ optionalInterview: true, sanction: 'avertissement', interviewAt: data.interviewAt }),
    }));
  });
  it('defaults to the dismissal notification after a validated summons in the same case', async () => {
    const data = { ...form, sanction: 'licenciement' as const };
    const letter = generateLetter(data, 'convocation', { name: 'Marie DIRECTION', function: 'Direction' });
    vi.mocked(fetchCaseHistory).mockResolvedValue({ ...EMPTY_CASE_HISTORY, letters: [{ id: 'summons-1', letter, validated_at: base.updated_at }] });
    const user = userEvent.setup(); page('issuer', [{ ...base, data, letter, workflow_status: 'validated' }]);
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    await user.click(screen.getByRole('button', { name: 'Préparer un autre courrier dans ce dossier' }));
    expect(await screen.findByLabelText('Courrier à préparer')).toHaveValue('notification');
    await user.click(screen.getByRole('button', { name: 'Générer le courrier' }));
    expect(screen.getByLabelText<HTMLInputElement>('Objet').value).toMatch(/Notification.*licenciement/i);
    await user.click(screen.getByRole('tab', { name: 'Dossier et pièces' }));
    expect(screen.getByText(/Convocation.*licenciement/i, { selector: 'summary' })).toBeInTheDocument();
  });
});
describe('emitter picker in the letter', () => {
  async function openLetter(actorId = 'issuer', rows = [base]) {
    const user = userEvent.setup(); page(actorId, rows);
    await user.click(await screen.findByRole('button', { name: /Luc MARTIN/ }));
    await user.click(screen.getByRole('tab', { name: 'Courriers' }));
    return user;
  }
  it.each(['issuer', 'reviewer'])('lets %s select an eligible emitter and removes the previous signature', async (actorId) => {
    const user = await openLetter(actorId);
    const picker = screen.getByRole('combobox', { name: 'Prénom et NOM de l’émetteur' });
    expect(within(picker).getAllByRole('option').map((option) => option.textContent)).toEqual(reviewers.map((person) => person.name));
    await user.selectOptions(picker, 'reviewer');
    await user.click(screen.getByRole('button', { name: 'Confirmer le changement' }));
    await waitFor(() => expect(picker).toHaveDisplayValue('Camille ADMINISTRATION'));
    expect(mutateDisciplinaryCase).toHaveBeenCalledWith(expect.anything(), base, 'issuer', { issuer_id: 'reviewer' });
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
    await user.click(screen.getByRole('button', { name: 'Générer le courrier' }));
    await user.selectOptions(screen.getByLabelText('Prénom et NOM de l’émetteur'), 'reviewer');
    await user.click(screen.getByRole('button', { name: 'Confirmer le changement' }));
    await waitFor(() => expect(mutateDisciplinaryCase).toHaveBeenCalled());
    expect(saveDisciplinaryCase).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ updated_at: '', issuer_id: 'issuer', letter: expect.objectContaining({ emitterName: 'Marie DIRECTION' }) }));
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
