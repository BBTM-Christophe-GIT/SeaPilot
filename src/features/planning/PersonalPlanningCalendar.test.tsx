import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PersonalPlanningCalendar } from './PersonalPlanningCalendar';
import * as queries from './personalCalendarQueries';

vi.mock('./personalCalendarQueries', () => ({
  fetchPlanningCalendarSubscription: vi.fn(),
  createPlanningCalendarSubscription: vi.fn(),
  revokePlanningCalendarSubscription: vi.fn(),
}));

const client = {} as never;
const url = `https://example.supabase.co/functions/v1/planning-calendar/${'a'.repeat(64)}/planning.ics`;
const current = { active: true, eligible: true, created_at: '2026-10-11T00:00:00Z' };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(queries.fetchPlanningCalendarSubscription).mockResolvedValue({ active: false, eligible: true, created_at: null });
  vi.mocked(queries.createPlanningCalendarSubscription).mockResolvedValue({ url, createdAt: current.created_at });
  vi.mocked(queries.revokePlanningCalendarSubscription).mockResolvedValue(undefined);
});

function renderDialog(previewMode = false) {
  return render(<PersonalPlanningCalendar client={client} isOpen onClose={vi.fn()} previewMode={previewMode} />);
}

async function createLink() {
  const user = userEvent.setup();
  const view = renderDialog();
  const create = screen.getByRole('button', { name: 'Créer mon lien d’abonnement' });
  await waitFor(() => expect(create).toBeEnabled());
  expect(queries.createPlanningCalendarSubscription).not.toHaveBeenCalled();
  await user.click(create);
  expect(await screen.findByLabelText('Lien personnel d’abonnement')).toHaveValue(url);
  function reopen(previewMode = false) {
    view.rerender(<PersonalPlanningCalendar client={client} isOpen={false} onClose={vi.fn()} previewMode={false} />);
    view.rerender(<PersonalPlanningCalendar client={client} isOpen onClose={vi.fn()} previewMode={previewMode} />);
  }
  return { user, reopen };
}

function expectHiddenLink() {
  expect(screen.queryByDisplayValue(url)).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Copier le lien d’abonnement' })).not.toBeInTheDocument();
}

describe('PersonalPlanningCalendar', () => {
  it('explains HTTPS subscriptions on iPhone and Mac and how to handle an insecure connection warning', () => {
    renderDialog(true);
    expect(screen.getByText('iPhone et iPad').closest('li')).toHaveTextContent('Calendriers → Nouv. calendrier → Ajouter un calendrier avec abonnement');
    expect(screen.getByText('Mac').closest('li')).toHaveTextContent('Fichier → Nouvel abonnement à un calendrier');
    expect(screen.getByText(/lien HTTPS complet/)).toHaveTextContent(/gardez-le privé/);
    expect(screen.getByText(/Connexion non sécurisée/)).toHaveTextContent(/annulez.*https:\/\/.*réessayez avec ce même lien/);
  });

  it('creates a link only on request and copies the full HTTPS URL without requesting the feed', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected request'));
    try {
      const { user, reopen } = await createLink();
      await user.click(screen.getByRole('button', { name: 'Copier le lien d’abonnement' }));
      expect(await navigator.clipboard.readText()).toBe(url);
      vi.mocked(queries.fetchPlanningCalendarSubscription).mockResolvedValue(current);
      reopen();
      expectHiddenLink();
      expect(await screen.findByLabelText('Lien personnel d’abonnement')).toHaveValue(url);
      expect(queries.createPlanningCalendarSubscription).toHaveBeenCalledTimes(1);
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      fetch.mockRestore();
    }
  });

  it('never exposes a cached link in preview, while loading, or after a failure, and can retry the same subscription', async () => {
    const { reopen } = await createLink();
    const read = vi.mocked(queries.fetchPlanningCalendarSubscription);
    reopen(true);
    expectHiddenLink();
    expect(read).toHaveBeenCalledTimes(1);
    read.mockReturnValueOnce(new Promise(() => {}));
    reopen();
    expect(screen.getByRole('status')).toHaveTextContent('Chargement');
    expectHiddenLink();
    read.mockRejectedValueOnce(new Error('Unavailable'));
    reopen();
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de charger');
    expectHiddenLink();
    read.mockResolvedValueOnce(current);
    reopen();
    expectHiddenLink();
    expect(await screen.findByLabelText('Lien personnel d’abonnement')).toHaveValue(url);
    expect(queries.createPlanningCalendarSubscription).toHaveBeenCalledTimes(1);
  });

  it.each([
    { ...current, active: false },
    { ...current, eligible: false },
    { ...current, created_at: null },
    { ...current, created_at: '2026-10-12T00:00:00Z' },
  ])('discards a link when the status changes to %o', async (status) => {
    const { reopen } = await createLink();
    vi.mocked(queries.fetchPlanningCalendarSubscription).mockResolvedValueOnce(status);
    reopen();
    expectHiddenLink();
    await waitFor(() => expect(screen.queryByText(/Chargement de votre calendrier/)).not.toBeInTheDocument());
    expectHiddenLink();
    if (!status.eligible) {
      expect(screen.queryByRole('button', { name: 'Désactiver l’abonnement' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Créer mon lien d’abonnement' })).toBeDisabled();
    }
    expect(queries.createPlanningCalendarSubscription).toHaveBeenCalledTimes(1);
  });

  it('allows manual copying if clipboard access fails but hides the link after an uncertain revocation', async () => {
    const { user } = await createLink();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('Denied'));
    await user.click(screen.getByRole('button', { name: 'Copier le lien d’abonnement' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Sélectionnez et copiez');
    expect(screen.getByLabelText('Lien personnel d’abonnement')).toHaveValue(url);
    vi.mocked(queries.revokePlanningCalendarSubscription).mockRejectedValueOnce(new Error('Désactivation non confirmée'));
    await user.click(screen.getByRole('button', { name: 'Désactiver l’abonnement' }));
    await user.click(screen.getByRole('button', { name: 'Confirmer la désactivation' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Désactivation non confirmée');
    expectHiddenLink();
    expect(screen.getByRole('button', { name: 'Créer mon lien d’abonnement' })).toBeDisabled();
  });

  it('keeps an existing subscription active without requesting another download or replacement', async () => {
    vi.mocked(queries.fetchPlanningCalendarSubscription).mockResolvedValue({ active: true, eligible: true, created_at: '2026-10-11T00:00:00Z' });
    renderDialog();
    await screen.findByRole('button', { name: 'Remplacer le lien d’abonnement' });
    expect(screen.getByText(/vous n’avez rien à refaire/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Télécharger/ })).not.toBeInTheDocument();
    expect(queries.createPlanningCalendarSubscription).not.toHaveBeenCalled();
  });

  it('requires explicit confirmation to replace or revoke an active subscription', async () => {
    const user = userEvent.setup();
    vi.mocked(queries.fetchPlanningCalendarSubscription).mockResolvedValue({ active: true, eligible: true, created_at: '2026-10-11T00:00:00Z' });
    renderDialog();
    await screen.findByRole('button', { name: 'Remplacer le lien d’abonnement' });
    await user.click(screen.getByRole('button', { name: 'Remplacer le lien d’abonnement' }));
    expect(queries.createPlanningCalendarSubscription).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Confirmer le remplacement' }));
    expect(await screen.findByLabelText('Lien personnel d’abonnement')).toHaveValue(url);
    await user.click(screen.getByRole('button', { name: 'Désactiver l’abonnement' }));
    expect(queries.revokePlanningCalendarSubscription).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Confirmer la désactivation' }));
    expect(await screen.findByText(/Abonnement désactivé/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Lien personnel d’abonnement')).not.toBeInTheDocument();
  });

  it('explains missing personnel access and prevents mutations in preview', async () => {
    vi.mocked(queries.fetchPlanningCalendarSubscription).mockResolvedValue({ active: false, eligible: false, created_at: null });
    const view = renderDialog();
    expect(await screen.findByText(/Ce compte doit être lié à une fiche/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Créer mon lien d’abonnement' })).toBeDisabled();
    view.unmount();
    vi.clearAllMocks();
    renderDialog(true);
    expect(screen.getByText(/La préversion utilise uniquement/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Créer mon lien d’abonnement' })).toBeDisabled();
    expect(queries.fetchPlanningCalendarSubscription).not.toHaveBeenCalled();
  });

  it('keeps actions unavailable if subscription access cannot be loaded', async () => {
    vi.mocked(queries.fetchPlanningCalendarSubscription).mockRejectedValue(new Error('Impossible de charger votre calendrier personnel. Réessayez.'));
    renderDialog();
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de charger');
    expect(screen.getByRole('button', { name: 'Créer mon lien d’abonnement' })).toBeDisabled();
    expect(queries.createPlanningCalendarSubscription).not.toHaveBeenCalled();
  });
});
