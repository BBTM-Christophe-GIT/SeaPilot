import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { QhsePolicySnapshot } from '../qhsePolicy/qhsePolicyModel';
import { KPI_INDICATOR_OPTIONS } from './kpiIndicatorCatalog';
import { defaultKpiMaturity } from './kpiMaturity';
import { defaultKpiOrganization } from './kpiOrganization';
import { KpiProcessCards } from './KpiProcessCards';
import { buildKpiProcessReport } from './kpiProcessReport';

const axis = '552e9bcc-589e-48da-b0b7-d15329df85e1';
const objective = 'fe42b96e-a63c-4c50-a870-0e22c2c769d0';

function setup(canEdit = true, taskEditor = true, indicatorIds?: string[]) {
  const policy: QhsePolicySnapshot = {
    settings: null, canEdit, updates: [], attachments: [],
    processes: [{ id: axis, name: 'RH', position: 0, description: '', archived: false, revision: 1, updatedAt: '' }],
    objectives: [{ id: objective, title: 'Former les équipages', processId: axis, progress: 10, revision: 4,
      indicatorId: 'brevet.urgent', indicatorIds, archived: false, description: '', createdAt: '', updatedAt: '', ownerKind: 'office',
      ownerLabel: 'Capitaines GOURY', ownerPersonId: null, ownerVesselId: null, dueOn: '2026-07-12' }],
  };
  const organization = defaultKpiOrganization();
  const task = { processId: 'safety', category: '', section: '', pilot: '', done: [], goals: ['level1'] };
  const readings = KPI_INDICATOR_OPTIONS.filter(({ id }) => indicatorIds?.includes(id))
    .map((item) => ({ ...item, value: item.id === 'brevet.urgent' ? '0' : '5', detail: '' }));
  const report = buildKpiProcessReport({ year: 2026, vesselId: null, vesselName: '' }, '2026-03-10', policy, undefined, readings, [], organization,
    { ...defaultKpiMaturity(), tasks: [
      { ...task, id: 'formation', objectiveId: objective, task: 'Former les équipages', goals: ['level3', 'level2'] },
      { ...task, id: 'exercice', task: 'Préparer un exercice' },
    ] });
  const rpc = vi.fn().mockResolvedValueOnce({ data: { vessels: [], people: [] }, error: null })
    .mockResolvedValueOnce({ data: objective, error: null });
  const onOpenTask = vi.fn();
  const onOpenProcess = vi.fn();
  const onSaved = vi.fn();
  const saveOrganization = vi.fn();
  render(<MemoryRouter><KpiProcessCards client={{ rpc } as never} policy={policy} report={report} currentYear={2026}
    organization={organization} onOpenTask={taskEditor ? onOpenTask : undefined} onOpenProcess={onOpenProcess} onSaved={onSaved} saveOrganization={saveOrganization} /></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: /^Sécurité ·/ }));
  return { onOpenTask, onOpenProcess, onSaved, saveOrganization, rpc };
}

describe('Objectifs des cartes de processus', () => {
  it('regroupe les tâches par secteur de la jauge et ouvre le suivi du processus courant', () => {
    const { onOpenProcess } = setup(false);
    expect(screen.getAllByRole('heading', { level: 5, name: /^Niveau/ }).map((node) => node.textContent))
      .toEqual(['Niveau 1', 'Niveau 2']);
    expect(screen.getByText('Former les équipages').closest('[data-maturity-band]')).toHaveAttribute('data-maturity-band', '2');
    expect(screen.getByText('Préparer un exercice').closest('[data-maturity-band]')).toHaveAttribute('data-maturity-band', '1');
    fireEvent.click(screen.getByRole('button', { name: 'Suivi et PDF · Sécurité' }));
    expect(onOpenProcess).toHaveBeenCalledWith('safety');
  });

  it('donne accès aux deux tâches en lecture seule et affiche le pilote et l’échéance de l’objectif lié', () => {
    const { onOpenTask } = setup(false);
    expect(screen.getByText(/Capitaines GOURY/)).toHaveTextContent('Échéance le 12/07/2026');
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir dans la matrice · Former les équipages' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir dans la matrice · Préparer un exercice' }));
    expect(onOpenTask.mock.calls).toEqual([['formation'], ['exercice']]);
    expect(screen.queryByRole('button', { name: /Modifier l’objectif/ })).not.toBeInTheDocument();
  });

  it('affiche toutes les valeurs liées dans une même fiche de tâche', () => {
    const { onOpenTask } = setup(true, true, ['brevet.urgent', 'brevet.revalidation']);
    const list = within(screen.getByRole('list', { name: 'Indicateurs liés' }));
    expect(list.getAllByRole('listitem').map((item) => item.textContent?.trim())).toEqual(['Urgent · 0', 'À revalider · 5']);
    expect(screen.getByRole('button', { name: /^Sécurité ·/ })).toHaveAccessibleName(/2 objectifs/);
    fireEvent.click(screen.getByRole('button', { name: 'Modifier la tâche · Former les équipages' }));
    expect(onOpenTask.mock.calls).toEqual([['formation']]);
  });

  it('ouvre directement la fiche unique qui regroupe la tâche et son indicateur', () => {
    const { onOpenTask } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Modifier la tâche · Former les équipages' }));
    expect(onOpenTask).toHaveBeenCalledWith('formation');
    expect(screen.queryByRole('button', { name: /Modifier l’objectif et son indicateur/ })).not.toBeInTheDocument();
  });

  it('modifie l’indicateur de l’objectif existant sans réécrire son affectation à la matrice', async () => {
    const { onSaved, saveOrganization, rpc } = setup(true, false);
    fireEvent.click(screen.getByRole('button', { name: /Modifier l’objectif et son indicateur · Former/ }));
    const save = screen.getByRole('button', { name: 'Enregistrer' });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.change(screen.getByRole('combobox', { name: /Indicateur lié/ }), { target: { value: 'brevet.revalidation' } });
    fireEvent.click(save);
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenLastCalledWith('qhse_policy_save_objective_indicator', expect.objectContaining({
      p_id: objective, p_process_id: axis, p_expected_revision: 4, p_indicator_id: 'brevet.revalidation',
    }));
    expect(saveOrganization).not.toHaveBeenCalled();
  });
});
