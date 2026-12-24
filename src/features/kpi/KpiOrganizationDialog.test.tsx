import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { QhsePolicySnapshot } from '../qhsePolicy/qhsePolicyModel';
import { KpiOrganizationDialog } from './KpiOrganizationDialog';
import { defaultKpiOrganization, isKpiOrganization, type KpiOrganization } from './kpiOrganization';

const objectiveId = 'c03a1810-a958-4942-9f2d-c0c685213233';
const policy: QhsePolicySnapshot = {
  settings: null, canEdit: true, updates: [], attachments: [],
  processes: [{ id: 'axis', name: 'RH', position: 0, description: '', archived: false, revision: 1, updatedAt: '' }],
  objectives: [{ id: objectiveId, title: 'Former les équipages', processId: 'axis', progress: 10, revision: 1,
    indicatorId: 'training.month', archived: false, description: '', createdAt: '', updatedAt: '', ownerKind: null,
    ownerLabel: '', ownerPersonId: null, ownerVesselId: null, dueOn: null }],
};

function setup() {
  const organization = defaultKpiOrganization();
  const onSave = vi.fn<(config: KpiOrganization) => Promise<void>>().mockResolvedValue(undefined);
  const onClose = vi.fn();
  render(<KpiOrganizationDialog organization={organization} policy={policy} onSave={onSave} onClose={onClose} />);
  return { organization, onSave, onClose };
}
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('Fenêtre Organiser les processus', () => {
  it('enregistre ensemble l’ordre, la répartition des objectifs et les transferts de catégories et indicateurs', async () => {
    const { organization, onSave, onClose } = setup();
    click('Ajouter un processus');
    change('Nom du processus 8', 'Prévention');
    click('Monter Prévention');
    click('Objectifs');
    const id = (screen.getByRole('option', { name: 'Prévention' }) as HTMLOptionElement).value;
    change('Processus de Former les équipages', id);
    click('Catégories');
    click('Ajouter une catégorie');
    change('Catégorie 1 · Prévention', 'Vigilance');
    change('Filtrer par processus', 'humanResources');
    change('Processus de Brevets et certificats', id);
    click('Indicateurs');
    change('Filtrer par processus', id);
    click('Monter Urgent');
    const category = screen.getAllByRole('option', { name: 'Vigilance' })[0] as HTMLOptionElement;
    change('Catégorie de À revalider', category.value);
    click('Enregistrer');
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    const config = onSave.mock.calls[0][0];
    expect(isKpiOrganization(config)).toBe(true);
    expect(config.processes[6]).toEqual({ id, label: 'Prévention' });
    expect(config.objectiveProcesses[objectiveId]).toBe(id);
    expect(config.categories.find((item) => item.id === 'certificates')?.processId).toBe(id);
    expect(config.indicatorCategories['brevet.revalidation']).toBe(category.value);
    expect(config.indicatorOrder.indexOf('brevet.urgent')).toBeLessThan(config.indicatorOrder.indexOf('brevet.revalidation'));
    expect(organization).toEqual(defaultKpiOrganization());
  }, 20000);

  it('refuse les doublons et conserve les saisies si la révision a changé', async () => {
    const { onSave, onClose } = setup();
    change('Nom du processus 1', 'qualité');
    click('Enregistrer');
    expect(screen.getByRole('alert')).toHaveTextContent('uniques');
    expect(onSave).not.toHaveBeenCalled();
    onSave.mockRejectedValueOnce(new Error('Actualisez la page.'));
    change('Nom du processus 1', 'Personnel');
    click('Enregistrer');
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Actualisez'));
    expect(screen.getByLabelText('Nom du processus 1')).toHaveValue('Personnel');
    expect(onClose).not.toHaveBeenCalled();
    click('Annuler');
    expect(onClose).toHaveBeenCalledOnce();
  });
});
