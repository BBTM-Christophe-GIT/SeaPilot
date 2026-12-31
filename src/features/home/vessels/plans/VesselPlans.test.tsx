import type { SupabaseClient } from '@supabase/supabase-js';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
  fireEvent.click(screen.getByRole('button', { name: 'Filtres des plans' }));
  fireEvent.change(screen.getByLabelText('Catégorie de plan'), { target: { value: cooling.category } });
  expect(screen.queryByRole('link', { name: power.title })).toBeNull();
  expect(screen.getByRole('link', { name: cooling.title })).toBeVisible();
  fireEvent.change(screen.getByLabelText('Élément du navire'), { target: { value: 'tank:main-2' } });
  expect(screen.getByText('Associé à Cuve tribord')).toBeVisible();
  expect(screen.queryByRole('button', { name: /affecter|schématiser/i })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Ajouter des plans' })).toBeNull();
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
  fireEvent.click(screen.getByRole('button', { name: 'Filtres des plans' }));
  fireEvent.change(screen.getByLabelText('Élément du navire'), { target: { value: 'machinery:Moteur principal' } });
  fireEvent.click(screen.getByRole('button', { name: 'Affecter ' + power.title }));
  expect(await screen.findByText('Associé à Moteur principal')).toBeVisible();
  expect(rpc).toHaveBeenCalledWith('set_vessel_plan_assignment', expect.objectContaining({
    ...vessel, p_plan_key: power.plan_key, p_section: 'machinery', p_element_key: engine.element_key,
  }));
  rerender(<VesselPlansPanel client={client} vesselId={8} elements={[]} />);
  expect(screen.queryByRole('link', { name: power.title })).toBeNull();
  expect(await screen.findByText('Aucun plan disponible pour ce navire.')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Ajouter des plans' })).toBeEnabled();
  expect(rpc).toHaveBeenLastCalledWith('list_vessel_plans', { p_vessel_id: 8 });
});

it('déplie chaque catégorie indépendamment au clavier et révèle un résultat masqué lors de la recherche', async () => {
  const { client, rpc } = fixture();
  const user = userEvent.setup();
  const extra = { ...cooling, title: 'Pompe de cale', plan_key: 'pl_3' };
  rpc.mockResolvedValue({ data: { ...catalogue().data, plans: [
    { ...power, plan_key: 'pl_4', title: 'Libre', category: 'Sans catégorie' }, cooling, power, extra,
  ] } });
  render(<VesselPlansPanel client={client} vesselId={7} elements={[]} />);
  const tree = within(await screen.findByRole('list', { name: 'Plans par catégorie' }));
  await user.click(screen.getByRole('button', { name: 'Tout replier' }));
  expect(tree.queryByRole('link')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Tout déplier' }));
  const branches = tree.getAllByRole('button', { expanded: true });
  expect(branches.map(node => node.textContent)).toEqual(['Électricité1', 'Machines2', 'Sans catégorie1']);
  const machines = tree.getByRole('list', { name: 'Machines' });
  expect(within(machines).getAllByRole('link')).toHaveLength(2);
  branches[1].focus();
  await user.keyboard('{Enter}');
  expect(branches[1]).toHaveAttribute('aria-expanded', 'false');
  expect(tree.queryByRole('link', { name: extra.title })).toBeNull();
  expect(tree.getByRole('link', { name: power.title })).toBeVisible();
  await user.type(screen.getByRole('searchbox'), 'cale');
  expect(screen.getByRole('link', { name: extra.title })).toBeVisible();
  expect(screen.queryByRole('link', { name: power.title })).toBeNull();
  expect(rpc).toHaveBeenCalledTimes(1);
});

it('affiche toutes les catégories même si la première contient plus de 40 plans', async () => {
  const { client, rpc } = fixture();
  const plans = Array.from({ length: 42 }, (_, i) => ({ ...power, plan_key: 'p' + i, title: 'Plan ' + i }));
  rpc.mockResolvedValue({ data: { ...catalogue().data, plans: [...plans, cooling] } });
  render(<VesselPlansPanel client={client} vesselId={7} elements={[]} />);
  expect(await screen.findByRole('link', { name: cooling.title })).toBeVisible();
  expect(screen.queryByRole('link', { name: 'Plan 41' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Afficher plus de plans (2)' }));
  expect(screen.getByRole('link', { name: 'Plan 41' })).toBeVisible();
});

it('ajoute au premier dépôt les fichiers valides sous une nouvelle catégorie et signale les refus', async () => {
  const { client, rpc } = fixture();
  const user = userEvent.setup();
  const bridge = await import('../../../documents/localDriveLauncher');
  const drive = vi.spyOn(bridge, 'localDriveRequest').mockResolvedValue({
    drive_file_id: 'new_drive_12345', path: 'GOURY/Ponts/Pont A - abcdef123456.pdf', bytes: 8, sha256: '00'.repeat(32),
  });
  const session = vi.spyOn(bridge, 'connectLocalDrive').mockResolvedValue({ version: '2.9.0', url: '', expiresAt: 0 });
  vi.stubGlobal('crypto', { subtle: { digest: vi.fn().mockResolvedValue(new Uint8Array(32)) } });
  const firstFile = new File(['%PDF-1.6'], 'Pont A.pdf', { type: 'application/pdf' });
  Object.defineProperty(firstFile, 'arrayBuffer', { value: () => Promise.resolve(new ArrayBuffer(8)) });
  const key = 'pl_' + 'a'.repeat(32);
  const plan = { ...power, plan_key: key, title: 'Pont A', file_name: 'Pont A.pdf', category: 'Ponts',
    drive_file_id: 'new_drive_12345' };
  rpc.mockResolvedValueOnce({ data: { ...catalogue().data, plans: [] } })
    .mockResolvedValueOnce({ data: key, error: null })
    .mockResolvedValueOnce({ data: { ...catalogue().data, plans: [plan] } });
  render(<VesselPlansPanel client={client} vesselId={7} elements={[engine]} />);
  await user.click(await screen.findByRole('button', { name: 'Ajouter des plans' }));
  const submit = screen.getByRole('button', { name: 'Ajouter le plan' });
  expect(submit).toBeDisabled();
  await user.selectOptions(screen.getByLabelText('Catégorie à l’ajout'), '');
  await user.type(screen.getByLabelText('Nom de la catégorie'), ' Ponts ');
  await user.upload(screen.getByLabelText('Fichiers à ajouter'), [
    firstFile,
    new File([], 'Invalide.pdf', { type: 'application/pdf' }),
  ]);
  await user.click(screen.getByRole('button', { name: 'Ajouter 2 plans' }));
  expect(await screen.findByText('1 plan ajouté dans « Ponts ».')).toBeVisible();
  expect(screen.getByRole('alert')).toHaveTextContent('Invalide.pdf');
  expect(rpc).toHaveBeenCalledWith('change_technical_document', expect.objectContaining({
    p_vessel_id: 7, p_category: 'Ponts', p_title: 'Pont A', p_file: expect.objectContaining({ name: 'Pont A.pdf' }),
  }));
  expect(drive).toHaveBeenCalledTimes(1);
  drive.mockRestore();
  session.mockRestore();
  vi.unstubAllGlobals();
  const branch = within(screen.getByRole('list', { name: 'Ponts' }));
  expect(branch.getByRole('link', { name: 'Pont A' })).toHaveAttribute('href', 'https://drive.google.com/file/d/new_drive_12345/view');
  await user.click(screen.getByRole('button', { name: 'Filtres des plans' }));
  await user.selectOptions(screen.getByLabelText('Élément du navire'), 'machinery:Moteur principal');
  expect(screen.getByRole('button', { name: 'Affecter Pont A' })).toBeEnabled();
});

it('ne propose aucun fichier stocké pour un autre navire', async () => {
  const { client, rpc } = fixture();
  const wrong = { ...power, drive_file_id: null, storage_path: '8/12345678-1234-1234-1234-123456789012.pdf' };
  rpc.mockResolvedValue({ data: { ...catalogue().data, plans: [wrong] } });
  render(<VesselPlansPanel client={client} vesselId={7} elements={[]} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de consulter les plans');
  expect(screen.queryByRole('button', { name: /Télécharger/ })).toBeNull();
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
