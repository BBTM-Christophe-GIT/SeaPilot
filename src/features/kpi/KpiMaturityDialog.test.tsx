import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { KpiMaturityDialog } from './KpiMaturityDialog';
import * as directory from './kpiMaturityPilots';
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
function setup(config = fixture(), canEdit = true, vessels: { id: number; name: string }[] = []) {
  const onSave = vi.fn<(draft: KpiMaturity) => Promise<void>>().mockResolvedValue(undefined);
  const onClose = vi.fn();
  render(<KpiMaturityDialog year={2026} client={{} as never} vessels={vessels} organization={defaultKpiOrganization()} config={config}
    canEdit={canEdit} onSave={onSave} onClose={onClose} />);
  return { config, onSave, onClose };
}
const button = (name: string) => screen.getByRole('button', { name });
const click = (name: string) => fireEvent.click(button(name));
const field = (name: string) => screen.getByLabelText(name);
const change = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });

describe('Matrice de maturité des processus', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(directory, 'fetchKpiMaturityPeople').mockResolvedValue([]);
  });

  it('réunit les niveaux, le lien et le suivi dans une fiche avec un seul enregistrement', async () => {
    const { previewSupabaseClient: client } = await import('../preview/previewSupabaseClient');
    const { fetchQhsePolicySnapshot } = await import('../qhsePolicy/qhsePolicyQueries');
    const policy = await fetchQhsePolicySnapshot(client);
    const objective = policy.objectives[0];
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(<KpiMaturityDialog year={2026} cutoff="2026-12-24" client={client} vessels={[]} organization={defaultKpiOrganization()}
      canEdit config={fixture()} policy={policy} initialTask="a" onClose={onClose} onSave={onSave} />);
    change('Lier un objectif existant', objective.id);
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(field('Intitulé de la tâche')).toHaveValue(objective.title);
    expect(screen.queryByRole('button', { name: 'Modifier l’objectif' })).toBeNull();
    click('Ajouter un suivi');
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(field('Progression (%)')).toHaveValue(objective.progress);
    change('Progression (%)', '85');
    change('Note de suivi', 'Audit effectué');
    change('Intitulé de la tâche', 'Inspection annuelle');
    change('Indicateur lié (facultatif)', 'brevet.urgent');
    fireEvent.click(field('Réalisé · Niveau 1 · ' + objective.title));
    expect(field('Progression (%)')).toHaveValue(100);
    fireEvent.click(field('Réalisé · Niveau 1 · ' + objective.title));
    expect(field('Progression (%)')).toHaveValue(85);
    fireEvent.click(field('Réalisé · Niveau 1 · ' + objective.title));
    await waitFor(() => expect(button('Enregistrer')).toBeEnabled());
    click('Enregistrer');
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onClose).toHaveBeenCalledOnce();
    expect(onSave.mock.calls[0][0].tasks[0]).toMatchObject({
      task: 'Inspection annuelle', objectiveId: objective.id, pilot: objective.ownerLabel, done: ['level1'],
    });
    expect(onSave.mock.calls[0][1]).toMatchObject({
      taskId: 'a', draft: { id: objective.id, expectedRevision: objective.revision, indicatorId: 'brevet.urgent' },
      followup: { note: 'Audit effectué', progress: 100, files: [] },
    });
  });

  it('prévisualise la dernière case visée dans la matrice puis actualise la politique à la sauvegarde simple', async () => {
    const { previewSupabaseClient: client } = await import('../preview/previewSupabaseClient');
    const { fetchQhsePolicySnapshot } = await import('../qhsePolicy/qhsePolicyQueries');
    const policy = await fetchQhsePolicySnapshot(client);
    const objective = policy.objectives.find(({ progress }) => progress < 100)!;
    const config = fixture();
    config.tasks[0] = { ...config.tasks[0], objectiveId: objective.id, goals: ['level1', 'level3'] };
    const onSave = vi.fn().mockResolvedValue(undefined);
    const refresh = vi.fn();
    render(<KpiMaturityDialog year={2026} cutoff="2026-12-24" client={client} vessels={[]} organization={defaultKpiOrganization()}
      canEdit config={config} policy={policy} onPolicySaved={refresh} onClose={vi.fn()} onSave={onSave} />);
    const check = (n: number) => fireEvent.click(field('Réalisé · Niveau ' + n + ' · Préparer le scénario'));
    const row = screen.getByText(objective.title).closest('tr')!;
    check(1);
    expect(row).not.toHaveTextContent('100 %');
    check(3);
    expect(row).toHaveTextContent('100 %');
    expect(onSave).not.toHaveBeenCalled();
    click('Modifier ' + objective.title);
    expect(screen.getByText('Progression · 100 %')).toBeVisible();
    click('Annuler');
    check(3);
    expect(screen.getByText(objective.title).closest('tr')).not.toHaveTextContent('100 %');
    check(3);
    click('Enregistrer');
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(onSave.mock.calls[0]).toHaveLength(1);
    expect(onSave.mock.calls[0][0].tasks[0].done).toEqual(['level1', 'level3']);
    expect(config.tasks[0].done).toEqual([]);
  });

  it('prévisualise 100 % sans persister une saisie annulée et coche seulement les niveaux visés à l’enregistrement', async () => {
    const { previewSupabaseClient: client } = await import('../preview/previewSupabaseClient');
    const { fetchQhsePolicySnapshot } = await import('../qhsePolicy/qhsePolicyQueries');
    const policy = await fetchQhsePolicySnapshot(client);
    const objective = policy.objectives[0];
    const config = fixture();
    config.tasks[0] = { ...config.tasks[0], objectiveId: objective.id, task: objective.title, goals: ['level1', 'level2'] };
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<KpiMaturityDialog year={2026} cutoff="2026-12-24" client={client} vessels={[]} organization={defaultKpiOrganization()}
      canEdit config={config} policy={policy} initialTask="a" onClose={vi.fn()} onSave={onSave} />);
    const done = (i: number) => field('Réalisé · Niveau ' + i + ' · ' + objective.title);
    click('Ajouter un suivi');
    change('Progression (%)', '100');
    expect(done(1)).toBeChecked();
    expect(done(2)).toBeChecked();
    expect(done(3)).not.toBeChecked();
    click('Retirer le suivi');
    expect(done(1)).not.toBeChecked();
    click('Ajouter un suivi');
    change('Progression (%)', '99.99');
    expect(done(2)).not.toBeChecked();
    change('Progression (%)', '100');
    change('Note de suivi', 'Objectif atteint');
    await waitFor(() => expect(button('Enregistrer')).toBeEnabled());
    click('Enregistrer');
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onSave.mock.calls[0][0].tasks[0].done).toEqual(['level1', 'level2']);
    expect(config.tasks[0].done).toEqual([]);
  });

  it('revient à la matrice filtrée et abandonne les changements locaux quand on annule', async () => {
    const { previewSupabaseClient: client } = await import('../preview/previewSupabaseClient');
    const { fetchQhsePolicySnapshot } = await import('../qhsePolicy/qhsePolicyQueries');
    const policy = await fetchQhsePolicySnapshot(client);
    const objective = policy.objectives[0];
    const config = fixture();
    config.tasks[0].objectiveId = objective.id;
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(<KpiMaturityDialog year={2026} client={client} vessels={[]} organization={defaultKpiOrganization()}
      canEdit config={config} policy={policy} onClose={onClose} onSave={onSave} />);
    change('Processus', 'safety');
    click('Modifier ' + objective.title);
    change('Intitulé de la tâche', 'Changement annulé');
    click('Annuler');
    expect(field('Processus')).toHaveValue('safety');
    expect(screen.getByText(objective.title)).toBeVisible();
    expect(onSave).not.toHaveBeenCalled();
    click('Ajouter une tâche');
    click('Annuler');
    expect(screen.queryByText('Nouvelle tâche')).toBeNull();
    expect(button('Enregistrer')).toBeDisabled();
    click('Modifier ' + objective.title);
    await waitFor(() => expect(button('Enregistrer')).toBeEnabled());
    click('Enregistrer');
    await waitFor(() => expect(screen.getByRole('table')).toBeVisible());
    expect(onSave).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();
    expect(field('Processus')).toHaveValue('safety');
    expect(button('Enregistrer')).toBeDisabled();
  });

  it('affiche toutes les tâches une fois, par premier objectif dans l’ordre des niveaux, puis sans niveau', () => {
    const config = fixture();
    config.tasks[0].goals = ['level3', 'level1'];
    config.tasks.push(...Array.from({ length: 22 }, (_, i) => ({
      ...config.tasks[1], id: 'm' + i, task: 'Contrôle ' + i, goals: ['level2'], done: [],
    })));
    setup(config);
    const table = screen.getByRole('table', { name: 'Matrice de maturité' });
    const group = (name: string) => within(within(table).getByRole('rowgroup', { name }));
    const groupNames = () => Array.from(table.querySelectorAll('tbody'), (body) => body.getAttribute('aria-label'));
    expect(groupNames()).toEqual(['Niveau 1', 'Niveau 2', 'Niveau 3', 'Sans niveau']);
    expect(table.querySelectorAll('th[scope="row"]')).toHaveLength(25);
    expect(group('Niveau 1').getByText('Préparer le scénario')).toBeVisible();
    expect(group('Niveau 2').getByText('Contrôle 21')).toBeVisible();
    expect(group('Sans niveau').getByText(/Catégorie à compléter/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Suivant' })).toBeNull();
    fireEvent.click(field('Objectif · Niveau 1 · Préparer le scénario'));
    expect(groupNames()).toEqual(['Niveau 2', 'Niveau 3', 'Sans niveau']);
    expect(group('Niveau 3').getByText('Préparer le scénario')).toBeVisible();
    expect(field('Objectif · Niveau 3 · Préparer le scénario')).toBeChecked();
  });

  it('propose les personnes et les groupes dans les deux champs sans recopier l’annuaire dans la campagne', async () => {
    vi.mocked(directory.fetchKpiMaturityPeople).mockResolvedValue(['Élodie MARTIN']);
    const { config, onSave } = setup(fixture(), true, [{ id: 1, name: 'GOURY' }, { id: 2, name: 'LE ROZEL' }]);
    click('Pilotes');
    expect(await screen.findByText('Élodie MARTIN')).toBeVisible();
    expect(screen.getByText('Chefs Mécaniciens LE ROZEL')).toBeVisible();
    change('Rechercher un collaborateur ou un groupe', 'goury');
    expect(screen.getByText('Équipages GOURY')).toBeVisible();
    expect(screen.queryByText('Élodie MARTIN')).toBeNull();
    click('Matrice');
    click('Modifier Préparer le scénario');
    for (const name of ['Pilote', 'Pilote de Préparer le scénario']) {
      const input = field(name) as HTMLInputElement;
      expect(Array.from(input.list!.options, (option) => option.value)).toEqual(expect.arrayContaining([
        'Élodie MARTIN', 'Capitaines GOURY', 'Chefs Mécaniciens GOURY', 'Équipages GOURY', 'Équipages LE ROZEL', 'Jules',
      ]));
    }
    change('Pilote', 'Capitaines GOURY');
    change('Pilote de Planifier une réunion', 'Élodie MARTIN');
    click('Enregistrer');
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    const saved = onSave.mock.calls[0][0];
    expect(saved.pilots).toEqual(config.pilots);
    expect(saved.tasks.map((task) => task.pilot)).toEqual(['Capitaines GOURY', 'Élodie MARTIN', '']);
  });

  it('garde Objectif et Réalisé indépendants et valide les niveaux dans l’ordre sans compter les cases hors objectif', async () => {
    const { config, onSave, onClose } = setup();
    expect(screen.getByRole('dialog', { name: 'Maturité des processus' })).toBeVisible();
    expect(screen.getByText('Campagne 2026')).toBeVisible();
    expect(screen.getByText('Niveau non atteint')).toBeVisible();
    expect(screen.getByText('1 / 2 objectifs réalisés')).toBeVisible();
    expect(within(screen.getByRole('table', { name: 'Matrice de maturité' })).getAllByRole('checkbox')).toHaveLength(18);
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
    click('Monter Mettre à jour le journal');
    fireEvent.click(field('Objectif · Niveau 2 · Mettre à jour le journal'));
    expect(button('Monter Mettre à jour le journal')).toBeDisabled();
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
    expect(directory.fetchKpiMaturityPeople).not.toHaveBeenCalled();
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
