import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { KpiMaturityDialog } from './KpiMaturityDialog';
import { defaultKpiMaturity, isKpiMaturity, type KpiMaturity } from './kpiMaturity';
import { defaultKpiOrganization } from './kpiOrganization';

function fixture(): KpiMaturity {
  return {
    ...defaultKpiMaturity(),
    tasks: [
      { id: 'a', processId: 'safety', section: 'Prévention', category: 'Exercice', task: 'Préparer le scénario',
        pilot: 'Aline', goals: ['level1'], done: [] },
      { id: 'b', processId: 'quality', section: 'Qualité', category: 'Revue', task: 'Planifier une réunion',
        pilot: 'Jules', goals: ['level3'], done: ['level3'] },
      { id: 'c', processId: 'safety', section: 'Prévention', category: 'Accueil', task: '', pilot: '', goals: [], done: [] },
    ],
    pilots: ['Aline', 'Jules'],
  };
}
function setup(config = fixture(), canEdit = true) {
  const onSave = vi.fn<(draft: KpiMaturity) => Promise<void>>().mockResolvedValue(undefined);
  const onClose = vi.fn();
  render(<KpiMaturityDialog year={2026} organization={defaultKpiOrganization()} config={config}
    canEdit={canEdit} onSave={onSave} onClose={onClose} />);
  return { config, onSave, onClose };
}
const button = (name: string) => screen.getByRole('button', { name });
const click = (name: string) => fireEvent.click(button(name));
const field = (name: string) => screen.getByLabelText(name);
const change = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });

describe('Matrice de maturité des processus', () => {
  it('garde Objectif et Réalisé indépendants et valide les niveaux dans l’ordre sans compter les cases hors objectif', async () => {
    const { config, onSave, onClose } = setup();
    expect(screen.getByRole('dialog', { name: 'Maturité des processus' })).toBeVisible();
    expect(screen.getByText('Campagne 2026')).toBeVisible();
    expect(screen.getByText('Niveau non atteint')).toBeVisible();
    expect(screen.getByText('1 / 2 objectifs réalisés')).toBeVisible();
    expect(screen.getAllByRole('checkbox')).toHaveLength(18);
    expect(field('Objectif · Niveau 1 · Accueil')).toBeDisabled();
    fireEvent.click(field('Réalisé · Niveau 2 · Préparer le scénario'));
    expect(field('Objectif · Niveau 2 · Préparer le scénario')).not.toBeChecked();
    expect(screen.getByText('1 / 2 objectifs réalisés')).toBeVisible();
    fireEvent.click(field('Réalisé · Niveau 1 · Préparer le scénario'));
    expect(screen.getByRole('progressbar', { name: 'Avancement Niveau 1' })).toHaveAttribute('value', '100');
    expect(screen.getByText('Niveau atteint').parentElement).toHaveTextContent('Niveau 3');
    fireEvent.click(field('Objectif · Niveau 1 · Préparer le scénario'));
    expect(field('Réalisé · Niveau 1 · Préparer le scénario')).toBeChecked();
    click('Enregistrer');
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    const saved = onSave.mock.calls[0][0];
    expect(isKpiMaturity(saved)).toBe(true);
    expect(saved.tasks[0]).toMatchObject({ goals: [], done: ['level2', 'level1'] });
    expect(saved.tasks[2]).toEqual(config.tasks[2]);
    expect(config).toEqual(fixture());
  });

  it('filtre sans perdre de lignes et modifie librement le pilote, les suggestions, les affectations et l’ordre', async () => {
    const { config, onSave, onClose } = setup();
    change('Processus', 'safety');
    change('Rechercher', 'SCENARIO');
    expect(screen.queryByText('Planifier une réunion')).toBeNull();
    expect(screen.getByText('Préparer le scénario')).toBeVisible();
    change('Rechercher', 'personne absente');
    expect(screen.getByRole('status')).toHaveTextContent('Aucune tâche ne correspond');
    click('Ajouter une tâche');
    expect(field('Processus de la tâche')).toHaveValue('safety');
    change('Section (feuille source)', 'Section libre');
    change('Catégorie', 'Suivi');
    change('Libellé de la tâche', 'Mettre à jour le journal');
    change('Pilote', 'Autre pilote');
    click('Terminer la saisie');
    fireEvent.click(field('Objectif · Niveau 2 · Mettre à jour le journal'));
    click('Monter Mettre à jour le journal');
    click('Modifier Préparer le scénario');
    change('Processus de la tâche', 'quality');
    click('Terminer la saisie');
    expect(screen.queryByText('Préparer le scénario')).toBeNull();
    click('Pilotes');
    change('Suggestion 1', 'Ariane');
    click('Retirer la suggestion 2');
    click('Ajouter une suggestion');
    change('Suggestion 2', 'Ariane');
    click('Enregistrer');
    expect(screen.getByRole('alert')).toHaveTextContent('nom distinct');
    change('Suggestion 2', 'Noa');
    click('Matrice');
    const pilot = field('Pilote de Mettre à jour le journal') as HTMLInputElement;
    expect(pilot).toHaveValue('Autre pilote');
    expect(Array.from(pilot.list!.options, (option) => option.value)).toEqual(['Ariane', 'Noa']);
    click('Enregistrer');
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    const saved = onSave.mock.calls[0][0];
    expect(saved.tasks.map((item) => item.task)).toEqual(['Préparer le scénario', 'Planifier une réunion', 'Mettre à jour le journal', '']);
    expect(saved.tasks[0]).toMatchObject({ processId: 'quality', pilot: 'Aline' });
    expect(saved.tasks[2]).toMatchObject({ section: 'Section libre', category: 'Suivi', pilot: 'Autre pilote', goals: ['level2'] });
    expect(isKpiMaturity(saved)).toBe(true);
    expect(config).toEqual(fixture());
  });

  it('crée et réordonne les niveaux par identifiant stable et retire toutes les cases du niveau supprimé', async () => {
    const { onSave, onClose } = setup();
    click('Niveaux');
    click('Ajouter un niveau');
    change('Nom du niveau 4', 'Autonome');
    change('Seuil du niveau 4', '101');
    click('Enregistrer');
    expect(screen.getByRole('alert')).toHaveTextContent('1 à 100');
    change('Seuil du niveau 4', '82.5');
    click('Monter Autonome');
    expect(field('Nom du niveau 3')).toHaveValue('Autonome');
    click('Supprimer Niveau 3');
    click('Retour');
    expect(field('Nom du niveau 4')).toHaveValue('Niveau 3');
    click('Supprimer Niveau 3');
    click('Supprimer');
    click('Matrice');
    expect(screen.getByText('Seuil 82,5 %')).toBeVisible();
    fireEvent.click(field('Objectif · Autonome · Planifier une réunion'));
    click('Enregistrer');
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    const saved = onSave.mock.calls[0][0];
    expect(saved.levels.map(({ label }) => label)).toEqual(['Niveau 1', 'Niveau 2', 'Autonome']);
    expect(saved.levels[2].threshold).toBe(82.5);
    expect(saved.tasks[1]).toMatchObject({ goals: [saved.levels[2].id], done: [] });
    expect(isKpiMaturity(saved)).toBe(true);
  });

  it('autorise une catégorie à compléter, mais rejette une ligne entièrement vide et confirme la suppression', async () => {
    const { onSave, onClose } = setup(defaultKpiMaturity());
    click('Ajouter une tâche');
    click('Enregistrer');
    expect(screen.getByRole('alert')).toHaveTextContent('Une catégorie sans tâche');
    change('Catégorie', 'À compléter');
    click('Terminer la saisie');
    click('Ajouter une tâche');
    change('Libellé de la tâche', 'Activité à retirer');
    click('Supprimer Activité à retirer');
    expect(screen.getByRole('dialog', { name: 'Supprimer cette tâche ?' })).toBeVisible();
    click('Supprimer');
    click('Enregistrer');
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(onSave.mock.calls[0][0].tasks).toMatchObject([{ category: 'À compléter', task: '', goals: [], done: [] }]);
  });

  it('laisse consulter et filtrer la matrice en lecture seule et fermer au clavier', async () => {
    const { onSave, onClose } = setup(fixture(), false);
    const user = userEvent.setup();
    expect(screen.getByText(/Lecture seule/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Enregistrer' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ajouter une tâche' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Niveaux' })).toBeNull();
    await user.selectOptions(field('Processus'), 'quality');
    const matrix = within(screen.getByRole('table', { name: 'Matrice de maturité' }));
    expect(matrix.getAllByRole('checkbox')).toHaveLength(6);
    for (const cell of matrix.getAllByRole('checkbox')) expect(cell).toBeDisabled();
    expect(matrix.getByText('Jules')).toBeVisible();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('conserve le brouillon en cas d’échec et empêche un deuxième enregistrement pendant la requête', async () => {
    const { onSave, onClose } = setup();
    onSave.mockRejectedValueOnce(new Error('Révision obsolète.'));
    change('Pilote de Préparer le scénario', 'Nouvelle affectation');
    click('Enregistrer');
    expect(await screen.findByRole('alert')).toHaveTextContent('Révision obsolète.');
    expect(field('Pilote de Préparer le scénario')).toHaveValue('Nouvelle affectation');
    expect(onClose).not.toHaveBeenCalled();
    click('Enregistrer');
    expect(button('Enregistrement…')).toBeDisabled();
    expect(button('Annuler')).toBeDisabled();
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(onSave).toHaveBeenCalledTimes(2);
  });
});
