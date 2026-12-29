import type { SupabaseClient } from '@supabase/supabase-js';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { AppDialog } from '../../../../components/AppDialog';
import { EquipmentPanel } from '../equipment/EquipmentPanel';
import { VesselPlansButton } from './VesselPlansButton';
import { VesselPlansPanel } from './VesselPlansDialog';
import type { PlanCatalogue } from './vesselPlanQueries';
import { tankElement } from './planElements';

const engine = { section: 'machinery' as const, element_key: 'Moteur principal', element_name: 'Moteur principal' };
const tank = tankElement({ key: 'main-2', name: 'Cuve tribord' });
const power = { plan_key: 'pl_1', title: 'Schéma électrique', category: 'Électricité', revision: 'B',
  technical_reference: 'ELE-123', file_name: 'schema.pdf', drive_file_id: 'abcdefg12345' };
const cooling = { ...power, plan_key: 'pl_2', title: 'Circuit de refroidissement', category: 'Machines',
  technical_reference: 'M-42', file_name: 'circuit.dwg', drive_file_id: 'abcdefg67890' };
const vessel = { p_vessel_id: 7 };
const success = { data: true, error: null };
function catalogue(assignments: PlanCatalogue['assignments'] = [], can_manage = true, schematics: PlanCatalogue['schematics'] = []) {
  return { data: { plans: [power, cooling], can_manage, assignments, schematics }, error: null };
}
function fixture() {
  const rpc = vi.fn();
  return { client: { rpc } as unknown as SupabaseClient, rpc };
}

it('affiche le catalogue dans le volet, sans dialogue supplémentaire, et permet la recherche en lecture seule', async () => {
  const { client, rpc } = fixture();
  rpc.mockResolvedValue(catalogue([{ ...tank, plan_key: cooling.plan_key }], false));
  render(<AppDialog title="GOURY" onClose={vi.fn()}>
    <VesselPlansPanel client={client} vesselId={7} elements={[engine, tank]} />
  </AppDialog>);
  await screen.findByText(/Lecture seule/);
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
  expect(screen.getByRole('group', { name: 'Plans du navire' })).toBeVisible();
  expect(rpc).toHaveBeenCalledWith('list_vessel_plans', vessel);
  expect(screen.getByRole('link', { name: power.title })).toHaveAttribute('href', 'https://drive.google.com/file/d/abcdefg12345/view');
  const query = screen.getByRole('searchbox', { name: 'Rechercher un plan' });
  fireEvent.change(query, { target: { value: 'ele-123 electrique' } });
  expect(screen.queryByRole('link', { name: cooling.title })).toBeNull();
  expect(screen.getByRole('link', { name: power.title })).toBeVisible();
  fireEvent.change(query, { target: { value: '' } });
  fireEvent.change(screen.getByLabelText('Catégorie de plan'), { target: { value: cooling.category } });
  expect(screen.queryByRole('link', { name: power.title })).toBeNull();
  expect(screen.getByRole('link', { name: cooling.title })).toBeVisible();
  fireEvent.change(screen.getByLabelText('Élément du navire'), { target: { value: 'tank:main-2' } });
  expect(screen.getByText('Associé à Cuve tribord')).toBeVisible();
  expect(screen.queryByRole('button', { name: /affecter|schématiser/i })).toBeNull();
  expect(rpc).toHaveBeenCalledTimes(1);
});

it('intègre les éléments chargés après le catalogue et réinitialise le volet au changement de navire', async () => {
  const { client, rpc } = fixture();
  rpc.mockResolvedValueOnce(catalogue()).mockResolvedValueOnce(success)
    .mockResolvedValueOnce(catalogue([{ ...engine, plan_key: power.plan_key }]))
    .mockResolvedValueOnce({ data: { ...catalogue().data, plans: [] }, error: null });
  const { rerender } = render(<VesselPlansPanel client={client} vesselId={7} elements={[]} />);
  const search = await screen.findByRole('searchbox');
  fireEvent.change(search, { target: { value: 'ELE-123' } });
  rerender(<VesselPlansPanel client={client} vesselId={7} elements={[engine]} />);
  expect(screen.getByRole('searchbox')).toHaveValue('ELE-123');
  expect(rpc).toHaveBeenCalledTimes(1);
  fireEvent.change(screen.getByLabelText('Élément du navire'), { target: { value: 'machinery:Moteur principal' } });
  fireEvent.click(screen.getByRole('button', { name: 'Affecter ' + power.title }));
  expect(await screen.findByText('Associé à Moteur principal')).toBeVisible();
  expect(rpc).toHaveBeenCalledWith('set_vessel_plan_assignment', expect.objectContaining({
    ...vessel, p_plan_key: power.plan_key, p_section: 'machinery', p_element_key: engine.element_key,
  }));
  rerender(<VesselPlansPanel client={client} vesselId={8} elements={[]} />);
  expect(screen.queryByRole('link', { name: power.title })).toBeNull();
  expect(await screen.findByText('Aucun plan disponible pour ce navire.')).toBeVisible();
  expect(rpc).toHaveBeenLastCalledWith('list_vessel_plans', { p_vessel_id: 8 });
});

it('lie deux plans au repère de la fiche du moteur et en retire un après confirmation du serveur', async () => {
  const { client, rpc } = fixture();
  const first = { ...engine, plan_key: power.plan_key };
  const second = { ...engine, plan_key: cooling.plan_key };
  rpc.mockResolvedValueOnce({ data: { gear: [], documents: [], lines: [] }, error: null })
    .mockResolvedValueOnce(catalogue()).mockResolvedValueOnce(success).mockResolvedValueOnce(catalogue([first]))
    .mockResolvedValueOnce(success).mockResolvedValueOnce(catalogue([first, second]))
    .mockResolvedValueOnce(success).mockResolvedValueOnce(catalogue([second]));
  const close = vi.fn();
  render(<AppDialog title="GOURY" onClose={close}>
    <EquipmentPanel client={client} vesselId={7} section="machinery" pickedName="Bloc – moteur principal" showPlans />
  </AppDialog>);
  fireEvent.click(await screen.findByRole('button', { name: 'Plans de Moteur principal' }));
  for (const plan of [power, cooling]) {
    fireEvent.click(await screen.findByRole('button', { name: 'Affecter ' + plan.title }));
    await screen.findByRole('button', { name: 'Désaffecter ' + plan.title });
    expect(rpc).toHaveBeenCalledWith('set_vessel_plan_assignment', {
      ...vessel, p_plan_key: plan.plan_key, p_section: 'machinery', p_element_key: engine.element_key,
      p_element_name: engine.element_name, p_assigned: true,
    });
  }
  fireEvent.click(screen.getByRole('button', { name: 'Désaffecter ' + power.title }));
  await screen.findByRole('button', { name: 'Affecter ' + power.title });
  expect(rpc).toHaveBeenCalledWith('set_vessel_plan_assignment', expect.objectContaining({ p_plan_key: power.plan_key, p_assigned: false }));
  fireEvent.click(screen.getByRole('checkbox', { name: /Plans associés uniquement \(1\)/ }));
  expect(screen.getByRole('link', { name: cooling.title })).toBeVisible();
  expect(screen.queryByRole('link', { name: power.title })).toBeNull();
  fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Escape' });
  expect(close).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog', { name: 'Plans du navire' })).toBeNull();
});

it('schématise sur demande un équipement absent et demande confirmation avant de retirer son dernier plan', async () => {
  const { client, rpc } = fixture();
  const diagram = { element_key: 'sc_123', element_name: 'Pompe P3', schematic_type: 'pump' };
  const link = { ...diagram, section: 'schematic' as const, plan_key: power.plan_key };
  rpc.mockResolvedValueOnce(catalogue()).mockResolvedValueOnce({ data: diagram.element_key, error: null })
    .mockResolvedValueOnce(catalogue([link], true, [diagram])).mockResolvedValueOnce(success).mockResolvedValueOnce(catalogue());
  render(<VesselPlansPanel client={client} vesselId={7} elements={[]} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Schématiser un équipement à partir de ' + power.title }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('heading', { name: 'Schématiser un équipement' })).toBeVisible();
  const create = screen.getByRole('button', { name: 'Créer le schéma' });
  expect(create).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Équipement absent de la maquette'), { target: { value: ' Pompe P3 ' } });
  fireEvent.change(screen.getByLabelText('Type de schéma'), { target: { value: 'pump' } });
  expect(rpc).toHaveBeenCalledTimes(1);
  fireEvent.click(create);
  await screen.findByRole('button', { name: 'Désaffecter ' + power.title });
  expect(rpc).toHaveBeenCalledWith('create_vessel_plan_schematic', {
    ...vessel, p_element_name: 'Pompe P3', p_schematic_type: 'pump', p_plan_key: power.plan_key,
  });
  expect(screen.getByLabelText('Équipement schématisé')).toHaveValue('sc_123');
  expect(screen.getByRole('link', { name: power.title })).toBeVisible();
  expect(screen.queryByRole('link', { name: cooling.title })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Catalogue' }));
  fireEvent.click(screen.getByRole('button', { name: 'Voir le schéma de Pompe P3' }));
  expect(screen.getByRole('img', { name: 'Schéma indicatif de Pompe P3' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Désaffecter ' + power.title }));
  fireEvent.keyDown(screen.getByRole('button', { name: 'Annuler' }), { key: 'Escape' });
  expect(screen.queryByRole('button', { name: 'Retirer le plan' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Désaffecter ' + power.title }));
  expect(rpc).toHaveBeenCalledTimes(3);
  fireEvent.click(screen.getByRole('button', { name: 'Retirer le plan' }));
  await screen.findByRole('button', { name: 'Schémas (0)' });
  expect(rpc).toHaveBeenCalledWith('set_vessel_plan_assignment', expect.objectContaining({
    p_plan_key: power.plan_key, p_section: 'schematic', p_element_key: diagram.element_key, p_assigned: false,
  }));
});

it('ignore une ancienne réponse lors du changement de navire et ne présente pas une mutation refusée comme acquise', async () => {
  const { client, rpc } = fixture();
  let resolve!: (value: ReturnType<typeof catalogue>) => void;
  const pending = new Promise<ReturnType<typeof catalogue>>(done => { resolve = done; });
  rpc.mockReturnValueOnce(pending).mockResolvedValueOnce(catalogue())
    .mockResolvedValueOnce({ data: null, error: { code: '42501' } });
  const button = (vesselId: number) => <VesselPlansButton client={client} vesselId={vesselId} element={tank} />;
  const { rerender } = render(button(7));
  fireEvent.click(screen.getByRole('button', { name: 'Plans de Cuve tribord' }));
  await waitFor(() => expect(rpc).toHaveBeenCalledTimes(1));
  rerender(button(8));
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Plans de Cuve tribord' }));
  const assign = await screen.findByRole('button', { name: 'Affecter ' + power.title });
  resolve(catalogue([], false));
  fireEvent.click(assign);
  expect(await screen.findByRole('alert')).toHaveTextContent(/non confirmé/);
  expect(rpc).toHaveBeenLastCalledWith('set_vessel_plan_assignment', expect.objectContaining({
    p_vessel_id: 8, p_section: 'tank', p_element_key: 'main-2', p_assigned: true,
  }));
  expect(assign).toBeEnabled();
  expect(screen.queryByText(/Plan affecté/)).toBeNull();
});
