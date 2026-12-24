import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HrActionPlanningPanel } from './HrActionPlanningPanel';
import { downloadHrActionAttachment, fetchHrActions, fetchHrReviewAppointments, saveHrAction } from './hrActionPlanning';

vi.mock('./hrActionPlanning', async () => {
  const actual = await vi.importActual<typeof import('./hrActionPlanning')>('./hrActionPlanning');
  return { ...actual, downloadHrActionAttachment: vi.fn(), fetchHrActions: vi.fn(), fetchHrReviewAppointments: vi.fn(), saveHrAction: vi.fn() };
});
const client = {} as SupabaseClient;

beforeEach(() => {
  vi.mocked(fetchHrActions).mockReset().mockResolvedValue([]);
  vi.mocked(fetchHrReviewAppointments).mockReset().mockResolvedValue([]);
  vi.mocked(downloadHrActionAttachment).mockReset();
  vi.mocked(saveHrAction).mockReset();
});

describe('RH action planning panel', () => {
  it('moves keyboard focus to the form below the appointments and back to the right trigger', async () => {
    const user = userEvent.setup();
    vi.mocked(fetchHrActions).mockResolvedValue([{ id: 5, personId: 2, documentId: null, kind: 'medical_visit', title: 'Visite annuelle',
      status: 'planned', dueOn: '', scheduledOn: '2026-12-10', completedOn: '', location: 'Le Havre', ownerName: '', notes: '' }]);
    render(<HrActionPlanningPanel client={client} personId={2} personName="Pierre" canEdit />);
    const edit = await screen.findByRole('button', { name: 'Modifier l’action Visite annuelle' });
    const create = screen.getByRole('button', { name: 'Planifier une action' });
    create.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByLabelText('Type d’action')).toHaveFocus();
    expect(screen.getByLabelText('Responsable du suivi')).toHaveValue('Sophie HAMEL');
    await user.tab({ shift: true });
    await user.keyboard('{Enter}');
    expect(create).toHaveFocus();
    await user.tab();
    expect(edit).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByLabelText('Type d’action')).toHaveFocus();
    expect(screen.getByLabelText('Intitulé')).toHaveValue('Visite annuelle');
    expect(screen.getByLabelText('Responsable du suivi')).toHaveValue('');
    await user.type(screen.getByLabelText('Intitulé'), ' de contrôle');
    await user.click(edit);
    expect(screen.getByLabelText('Type d’action')).toHaveFocus();
    expect(screen.getByLabelText('Intitulé')).toHaveValue('Visite annuelle de contrôle');
    await user.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(edit).toHaveFocus();
  });

  it('saves the appointment period, location, edited owner and optional attachment separately from the due date', async () => {
    const onChange = vi.fn();
    render(<HrActionPlanningPanel client={client} personId={2} personName="Pierre" canEdit onChange={onChange} />);
    await screen.findByText('Aucun rendez-vous renseigné');
    fireEvent.click(screen.getByRole('button', { name: 'Planifier une action' }));
    fireEvent.change(screen.getByLabelText('Intitulé'), { target: { value: 'Formation sécurité' } });
    fireEvent.change(screen.getByLabelText('Échéance à respecter'), { target: { value: '2026-12-20' } });
    fireEvent.change(screen.getByLabelText('Date de début du rendez-vous'), { target: { value: '2026-12-10' } });
    const end = screen.getByLabelText('Date de fin du rendez-vous');
    expect(end).not.toBeRequired();
    expect(end).toHaveAttribute('min', '2026-12-10');
    fireEvent.change(end, { target: { value: '2026-12-09' } });
    expect(end).toBeInvalid();
    fireEvent.change(end, { target: { value: '2026-12-12' } });
    fireEvent.change(screen.getByLabelText('Lieu / organisme'), { target: { value: 'CEPS Le Havre' } });
    fireEvent.change(screen.getByLabelText('Responsable du suivi'), { target: { value: 'Claire' } });
    const file = new File(['convocation'], 'formation.pdf', { type: 'application/pdf' });
    await userEvent.upload(screen.getByLabelText('Pièce jointe'), file);
    vi.mocked(saveHrAction).mockImplementation(async (_client, { attachment, ...input }) => ({
      ...input, id: 4, attachmentName: attachment?.name, attachmentPath: '2/formation',
    }));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer et partager' }));
    await screen.findByText('Action enregistrée et partagée avec l’équipe autorisée.');
    expect(screen.getByRole('button', { name: 'Planifier une action' })).toHaveFocus();
    expect(saveHrAction).toHaveBeenCalledWith(client, expect.objectContaining({
      personId: 2, scheduledOn: '2026-12-10', scheduledEndOn: '2026-12-12', dueOn: '2026-12-20',
      location: 'CEPS Le Havre', ownerName: 'Claire', attachment: file,
    }), undefined);
    expect(screen.getByText('Formation sécurité')).toBeVisible();
    expect(screen.getByText('Rendez-vous du 10/12/2026 au 12/12/2026')).toBeVisible();
    expect(screen.getByText('Échéance : 20/12/2026')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Télécharger formation.pdf' })).toBeVisible();
    expect(onChange).toHaveBeenCalledOnce();
  });

  it('accepts a booking without a venue and lets the manager add or clear it later', async () => {
    vi.mocked(saveHrAction).mockImplementation(async (_client, input) => ({ ...input, id: 9 }));
    render(<HrActionPlanningPanel client={client} personId={2} personName="Pierre" canEdit />);
    await screen.findByText('Aucun rendez-vous renseigné');
    fireEvent.click(screen.getByRole('button', { name: 'Planifier une action' }));
    const kind = screen.getByLabelText('Type d’action');
    const location = screen.getByLabelText('Lieu / organisme');
    expect(kind).toHaveValue('certificate');
    expect(location).not.toBeRequired();
    fireEvent.change(kind, { target: { value: 'medical_visit' } });
    expect(location).toBeRequired();
    fireEvent.change(kind, { target: { value: 'training' } });
    expect(location).not.toBeRequired();
    expect(location).toHaveAttribute('placeholder', expect.stringContaining('Facultatif'));
    fireEvent.change(screen.getByLabelText('Intitulé'), { target: { value: 'Stage radar' } });
    fireEvent.change(screen.getByLabelText('Date de début du rendez-vous'), { target: { value: '2027-01-04' } });
    const save = () => fireEvent.click(screen.getByRole('button', { name: 'Enregistrer et partager' }));
    const edit = () => fireEvent.click(screen.getByRole('button', { name: 'Modifier l’action Stage radar' }));
    save();
    expect(await screen.findByText('Lieu à préciser')).toBeVisible();
    expect(saveHrAction).toHaveBeenLastCalledWith(client, expect.objectContaining({ kind: 'training', location: '' }), undefined);
    edit();
    fireEvent.change(screen.getByLabelText('Lieu / organisme'), { target: { value: 'Cherbourg' } });
    save();
    expect(await screen.findByText('Cherbourg')).toBeVisible();
    edit();
    expect(screen.getByLabelText('Lieu / organisme')).toHaveValue('Cherbourg');
    fireEvent.change(screen.getByLabelText('Lieu / organisme'), { target: { value: '' } });
    save();
    expect(await screen.findByText('Lieu à préciser')).toBeVisible();
    expect(saveHrAction).toHaveBeenLastCalledWith(client, expect.objectContaining({ location: '' }), 9);
  });

  it('edits a saved period into a single day while retaining the actual completion date', async () => {
    vi.mocked(fetchHrActions).mockResolvedValue([{ id: 8, personId: 2, documentId: null, kind: 'training', title: 'Stage',
      status: 'completed', dueOn: '', scheduledOn: '2024-12-28', scheduledEndOn: '2025-01-02', completedOn: '2025-01-03',
      location: 'Dunkerque', ownerName: 'Claire', notes: '', attachmentName: 'stage.pdf', attachmentPath: '2/stage' }]);
    vi.mocked(saveHrAction).mockImplementation(async (_client, input) => ({ ...input, id: 8, attachmentName: '', attachmentPath: '' }));
    render(<HrActionPlanningPanel client={client} personId={2} personName="Pierre" canEdit />);
    expect(await screen.findByText('Rendez-vous du 28/12/2024 au 02/01/2025')).toBeVisible();
    expect(screen.getByText('Réalisé le 03/01/2025')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Modifier l’action Stage' }));
    const start = screen.getByLabelText('Date de début du rendez-vous');
    const end = screen.getByLabelText('Date de fin du rendez-vous');
    expect(start).toHaveValue('2024-12-28');
    expect(end).toHaveValue('2025-01-02');
    expect(screen.getByLabelText('Responsable du suivi')).toHaveValue('Claire');
    fireEvent.change(start, { target: { value: '' } });
    expect(start).toBeInvalid();
    fireEvent.change(start, { target: { value: '2025-01-01' } });
    fireEvent.change(end, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Retirer la pièce jointe' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer et partager' }));
    expect(await screen.findByText('Rendez-vous le 01/01/2025')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Télécharger stage.pdf' })).not.toBeInTheDocument();
    expect(saveHrAction).toHaveBeenCalledWith(client, expect.objectContaining({
      scheduledOn: '2025-01-01', scheduledEndOn: '', completedOn: '2025-01-03', ownerName: 'Claire',
      attachment: null, attachmentPath: '2/stage',
    }), 8);
  });

  it('allows a restricted profile to read appointments and retry a failed attachment download without editing controls', async () => {
    vi.mocked(fetchHrActions).mockResolvedValue([{ id: 5, personId: 2, documentId: null, kind: 'medical_visit', title: 'Visite annuelle',
      status: 'planned', dueOn: '', scheduledOn: '2026-12-10', completedOn: '', location: 'Le Havre', ownerName: '', notes: '',
      attachmentName: 'convocation.pdf', attachmentPath: '2/visite' }]);
    vi.mocked(downloadHrActionAttachment).mockRejectedValueOnce(new Error('unavailable'));
    render(<HrActionPlanningPanel client={client} personId={2} personName="Pierre" canEdit={false} />);
    await screen.findByText('Visite annuelle');
    expect(screen.getByText('Rendez-vous le 10/12/2026')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Planifier une action' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Modifier l’action/ })).not.toBeInTheDocument();
    const download = screen.getByRole('button', { name: 'Télécharger convocation.pdf' });
    await userEvent.click(download);
    expect(downloadHrActionAttachment).toHaveBeenCalledWith(client, '2/visite', 'convocation.pdf');
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de télécharger la pièce jointe');
    await userEvent.click(download);
    expect(downloadHrActionAttachment).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows actual interview evidence and uses the existing module as source of truth', async () => {
    vi.mocked(fetchHrReviewAppointments).mockResolvedValue([
      { id: 1, year: 2026, status: 'awaiting_signature', startsAt: '2026-09-17T12:00:00Z', location: 'Bureau', managerValidatedAt: '2026-09-28T16:50:00Z' },
      { id: 2, year: 2025, status: 'collaborator_submitted', startsAt: '2026-11-03T08:00:00Z', location: 'A bord du GOURY', managerValidatedAt: '' },
    ]);
    render(<HrActionPlanningPanel client={client} personId={2} personName="Pierre" canEdit />);
    expect(await screen.findByText('Réalisé · signature attendue')).toBeVisible();
    expect(screen.getByText('Planifié')).toBeVisible();
    expect(screen.getAllByRole('link', { name: /Ouvrir l’entretien/ })[0]).toHaveAttribute('href', '/modules/annualReviews?review=1');
    fireEvent.click(screen.getByRole('button', { name: 'Planifier une action' }));
    expect(screen.queryByRole('option', { name: 'Entretien annuel' })).not.toBeInTheDocument();
  });

  it('keeps failed saves editable and never claims that they are shared', async () => {
    render(<HrActionPlanningPanel client={client} personId={2} personName="Pierre" canEdit />);
    await screen.findByText('Aucun rendez-vous renseigné');
    fireEvent.click(screen.getByRole('button', { name: 'Planifier une action' }));
    fireEvent.change(screen.getByLabelText('Intitulé'), { target: { value: 'Formation' } });
    fireEvent.change(screen.getByLabelText('Date de début du rendez-vous'), { target: { value: '2026-12-10' } });
    fireEvent.change(screen.getByLabelText('Lieu / organisme'), { target: { value: 'Le Havre' } });
    vi.mocked(saveHrAction).mockRejectedValue(new Error('denied'));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer et partager' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('L’action n’a pas été enregistrée.');
    expect(screen.getByLabelText('Intitulé')).toHaveValue('Formation');
    expect(saveHrAction).toHaveBeenCalledWith(client, expect.objectContaining({ ownerName: 'Sophie HAMEL' }), undefined);
    expect(screen.queryByText('Action enregistrée et partagée avec l’équipe autorisée.')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Enregistrer et partager' })).toBeEnabled());
  });
});
