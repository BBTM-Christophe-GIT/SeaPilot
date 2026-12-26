import type { SupabaseClient } from '@supabase/supabase-js';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { downloadExercisePdf } from '../../../emergencyExercises/emergencyExercisesPdf';
import type { Activity } from '../vesselActivity';
import type { HomeCrewMember } from './roster';
import OnboardExercises from './OnboardExercises';

vi.mock('../../../emergencyExercises/emergencyExercisesPdf', () => ({ downloadExercisePdf: vi.fn() }));

const member: HomeCrewMember = { personId: 7, name: 'Lou MARTIN', station: 'aft', functionLabel: 'Matelot' };
const alert: Activity = {
  id: '2025-exercise-abandon-ship-7-1', layer: 'emergencyExercises', personId: 7,
  title: 'Évacuation et abandon du navire · 01/2025', detail: 'Lou MARTIN · En retard · 31/01/2025',
  to: '/modules/emergencyExercises?year=2025&person=7', tone: 'danger',
};
const counts = [
  { exercise_key: 'fire-protection', exercise_name: 'Protection contre l’incendie', month: 1, count: 2 },
  { exercise_key: 'abandon-ship', exercise_name: 'Évacuation et abandon du navire', month: 3, count: 1 },
  { exercise_key: 'tbt', exercise_name: 'TBT — thème libre', month: 4, count: 1 },
];
const response = (year = 2025, id = 7) => ({
  data: { person: { id, name: member.name }, year, vessel: null, counts: year === 2025 ? counts : [] }, error: null,
});
const db = (rpc: ReturnType<typeof vi.fn>) => ({ rpc }) as unknown as SupabaseClient;

describe('Registre individuel ouvert depuis la maquette', () => {
  it('ouvre le carnet du marin sur tous ses navires, déplie l’exercice et exporte uniquement la sélection', async () => {
    const rpc = vi.fn().mockResolvedValue(response());
    render(<OnboardExercises client={db(rpc)} member={member} alert={alert} />);
    expect(screen.getByRole('heading', { name: 'Registre des exercices' })).toHaveFocus();
    expect(await screen.findByText('4 exercices en 2025')).toBeVisible();
    expect(rpc).toHaveBeenCalledExactlyOnceWith('emergency_exercises_report', {
      target_person_id: 7, target_year: 2025, target_vessel_id: null, target_population: 'current',
    });
    expect(screen.getByText('En retard · 31/01/2025')).toBeVisible();
    expect(screen.getByText('Évacuation et abandon du navire').closest('details')).toHaveAttribute('open');
    expect(screen.getByText('TBT — thème libre').closest('details')).not.toHaveAttribute('open');
    expect(screen.getAllByText('Mar')[0].nextElementSibling).toHaveTextContent('1');
    fireEvent.click(screen.getByRole('button', { name: 'Exporter le PDF' }));
    await waitFor(() => expect(downloadExercisePdf).toHaveBeenCalledWith(expect.objectContaining({
      person: expect.objectContaining({ id: 7 }), vessel: null, year: 2025, total: 4,
    })));
  });

  it('refuse une alerte destinée à un autre équipier et rejette un carnet retourné pour une autre personne', async () => {
    const rpc = vi.fn().mockResolvedValue(response(2025, 9));
    const client = db(rpc);
    const { rerender } = render(<OnboardExercises client={client} member={{ ...member, personId: 8 }} alert={alert} />);
    expect(screen.getByRole('alert')).toHaveTextContent('ne correspond pas au carnet');
    expect(rpc).not.toHaveBeenCalled();
    rerender(<OnboardExercises client={client} member={member} alert={alert} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('ne correspond pas à votre sélection');
    expect(screen.getByRole('button', { name: 'Exporter le PDF' })).toBeDisabled();
  });

  it('respecte le refus du serveur sans se rabattre sur la flotte et permet de réessayer', async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ data: null, error: { message: 'Ce marin ne fait pas partie de votre périmètre.' } })
      .mockResolvedValueOnce(response());
    render(<OnboardExercises client={db(rpc)} member={member} alert={alert} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('périmètre');
    expect(screen.queryByText(/TBT/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText('4 exercices en 2025')).toBeVisible();
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it('masque l’alerte pour une autre année et écarte les réponses tardives', async () => {
    let finish!: (data: ReturnType<typeof response>) => void;
    const delayed = new Promise<ReturnType<typeof response>>(resolve => { finish = resolve; });
    const rpc = vi.fn().mockReturnValueOnce(delayed).mockResolvedValueOnce(response(2024));
    render(<OnboardExercises client={db(rpc)} member={member} alert={alert} />);
    expect(screen.getByRole('status')).toHaveTextContent('Chargement');
    fireEvent.change(screen.getByRole('combobox', { name: 'Année' }), { target: { value: '2024' } });
    expect(await screen.findByText('Aucun exercice déclaré pour cette année.')).toBeVisible();
    await act(async () => finish(response()));
    expect(screen.queryByText(/31\/01\/2025/)).not.toBeInTheDocument();
    expect(screen.queryByText('4 exercices en 2025')).not.toBeInTheDocument();
    expect(screen.getByText('0 exercice en 2024')).toBeVisible();
  });
});
