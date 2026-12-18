import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { TowingBridleCard } from './TowingBridleCard';
import { junctionConnector, junctionParts, junctionShackle } from './towingJunction';
import { TowingJunctionDialog } from './TowingJunctionDialog';
import { TowingTrain } from './TowingTrain';
import { TowingMarkerDialog } from './TowingMarkerDialog';
import { equipmentSnapshot, marker, newTowingPlan, readTowingPlan, type Marker } from './towingPlanModel';
import type { TowingPlanItem } from './towingPlanQueries';

const connector = 'Connexion entre les brins';
const select = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
const button = (name: string) => screen.getByRole('button', { name });
const bridle = { ...marker('bridle'), bridle: { port: 12, starboard: 12, spacing: 12 } };
const winch = marker('winch');
const material = (id: number, description: string): TowingPlanItem => ({
  id, company_id: 1, vessel_id: 2, kind: 'lifting', reference: 'R' + id, description, active: true,
  material_type: description, swl_tonnes: id, mbl_tonnes: id + 10, serial_number: '', service_version: 1,
  assignment_version: 1, location: '', notes: '', source_label: '', updated_at: '', latestEntry: null, certificates: [],
});

function open(rows: Marker[], inventory: TowingPlanItem[] = []) {
  const save = vi.fn<(updated: Marker[]) => void>();
  const view = render(<TowingJunctionDialog rows={rows} maximum={10} taken={[]} inventory={inventory} settings={{}}
    onSave={save} onClose={vi.fn()}/>);
  return { ...view, apply: () => {
    fireEvent.click(button('Appliquer l’assemblage'));
    return save.mock.calls[0][0];
  } };
}

it('choisit une manille au clavier sans inventaire sur le train du remorqueur générique', async () => {
  const user = userEvent.setup();
  const { apply, unmount } = open([bridle, winch]);
  const selectConnector = screen.getByLabelText(connector);
  expect(selectConnector).toHaveValue('plate');
  selectConnector.focus();
  await user.selectOptions(selectConnector, 'shackle');
  expect(screen.queryByLabelText('Identifier la plaque')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Matériel · Manille de jonction')).not.toBeInTheDocument();
  expect(screen.getByText(/Sélectionnez une manille du registre de levage/)).toBeVisible();
  const secondTrain = apply();
  expect(secondTrain).toEqual([expect.objectContaining(bridle), junctionConnector('shackle'), winch]);
  const plan = { ...newTowingPlan('LE ROZEL'), secondTrain,
    secondTug: { kind: 'generic', name: 'Assistance', lengthM: 25, beamM: 10, side: 'port', offset: 0 } };
  const saved = readTowingPlan(JSON.parse(JSON.stringify(plan)), plan.vessel);
  expect(saved.secondTrain).toEqual(secondTrain);
  expect(saved.markers).toEqual(plan.markers);
  unmount();
  open(saved.secondTrain!);
  expect(screen.getByLabelText(connector)).toHaveValue('shackle');
  expect(screen.getByLabelText('Manille de sortie')).not.toBeChecked();
});

it('remplace la pièce centrale sans transférer ses charges et conserve les manilles des brins et de sortie', () => {
  const inventory = [material(1, 'Plaque'), material(2, 'Manille'), material(3, 'Manille')];
  const plate = { ...junctionConnector('plate'), items: [equipmentSnapshot(inventory[0])], breaking: '12 tf', capacity: '5 t' };
  const outlet = { ...junctionShackle(), items: [equipmentSnapshot(inventory[2])] };
  const pins = [junctionShackle('port'), junctionShackle('starboard')];
  const { apply, unmount } = open([bridle, ...pins, plate, outlet, marker('wire'), winch], inventory);
  select(connector, 'shackle');
  const field = 'Matériel · Manille de jonction';
  expect(screen.getByLabelText(field)).toHaveValue('');
  expect(within(screen.getByLabelText(field)).queryByText(/R3 ·/)).not.toBeInTheDocument();
  select(field, '2');
  const result = apply();
  const parts = junctionParts(result);
  expect(parts.plate).toEqual({ ...junctionConnector('shackle'), items: [equipmentSnapshot(inventory[1])] });
  expect(parts.outlet).toEqual(outlet);
  expect(result.slice(1, 3)).toEqual(pins);
  unmount();
  const back = open(result, inventory);
  select(connector, 'plate');
  expect(back.apply()[3]).toEqual(junctionConnector('plate'));
  back.unmount();
  render(<TowingBridleCard rows={result} angle={60} onAngle={vi.fn()} onBridle={vi.fn()}/>);
  const summary = screen.getByRole('group', { name: 'Composition de la patte d’oie' });
  expect(summary).toHaveTextContent('Manille de jonction · R2 · 3 × Manille · R3');
  expect(summary).not.toHaveTextContent('Plaque');
});

it('conserve les anciennes manilles de sortie derrière la plaque implicite', () => {
  const outlet = junctionShackle();
  const { apply } = open([bridle, outlet, winch]);
  expect(screen.getByLabelText(connector)).toHaveValue('plate');
  expect(screen.getByLabelText('Identifier la plaque')).not.toBeChecked();
  expect(screen.getByLabelText('Manille de sortie')).toBeChecked();
  select(connector, 'shackle');
  expect(apply().slice(1)).toEqual([junctionConnector('shackle'), outlet, winch]);
});

it.each(['plate', 'shackle'] as const)('empêche de déplacer un repère devant la jonction %s', type => {
  const rows = [bridle, junctionConnector(type), marker('wire'), winch];
  const props = { rows, offset: 0, taken: [], settings: {}, inventory: [], vessel: 'SUROIT', onClose: vi.fn(), onSave: vi.fn() };
  const view = render(<TowingMarkerDialog {...props} index={2} adding/>);
  expect(button('Avancer le repère')).toBeDisabled();
  view.unmount();
  render(<TowingMarkerDialog {...props} index={1} adding={false}/>);
  expect(screen.getByLabelText('Symbole')).toBeDisabled();
  expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  if (type === 'shackle') expect(screen.getByText(/Vérifiez la résistance de cette manille/)).toBeVisible();
  else expect(screen.getByLabelText('CRM / MBL')).toBeEnabled();
  expect(screen.queryByRole('button', { name: 'Retirer du plan' })).not.toBeInTheDocument();
});

it('reprend la charge à deux brins lors de la sélection, la conserve et explique les dépassements', () => {
  const shackle = { ...material(2, 'Manille'), bridle_mbl_tonnes: 8.25, bridle_mbl_angle_deg: 60 };
  const inventory = [shackle, { ...material(3, 'Câble'), kind: 'towing' as const }];
  const { apply, unmount } = open([bridle, winch], inventory);
  select(connector, 'shackle');
  const field = 'Matériel · Manille de jonction';
  expect(within(screen.getByLabelText(field)).queryByText(/R3 ·/)).not.toBeInTheDocument();
  select(field, '2');
  expect(screen.getByText(/Manille de jonction · 8,25 tf/)).toBeVisible();
  const plan = { ...newTowingPlan('SUROIT'), markers: apply() };
  unmount();
  const saved = readTowingPlan(JSON.parse(JSON.stringify(plan)), plan.vessel);
  expect(saved.markers[1].items[0]).toMatchObject({ bridleMbl: 8.25, bridleMblAngle: 60 });
  saved.markers[0].bridle!.spacing = 13;
  open(saved.markers, inventory);
  expect(screen.getByText(/dépasse la limite fabricant de 60°/)).toBeVisible();
});

it('actualise une ancienne version pour la même manille, jamais après un remplacement', () => {
  const item = material(2, 'Manille');
  const row = { ...junctionConnector('shackle'), items: [equipmentSnapshot(item)] };
  const plan = { ...newTowingPlan('SUROIT'), markers: [bridle, row, winch] };
  const updated = { ...item, bridle_mbl_tonnes: 8.25 };
  const change = vi.fn();
  const train = (current: TowingPlanItem) => <TowingTrain plan={plan} items={[current]} settings={{}} disabled={false} change={change}/>;
  const view = render(train(updated));
  fireEvent.click(button('Actualiser la manille de jonction · 8,25 tf'));
  expect(change.mock.calls[0][0].markers[1].items[0].bridleMbl).toBe(8.25);
  expect(row.items[0].bridleMbl).toBeUndefined();
  view.rerender(train({ ...updated, service_version: 2 }));
  expect(screen.queryByText(/Actualiser la manille/)).not.toBeInTheDocument();
  view.rerender(train({ ...updated, assignment_version: 2 }));
  expect(screen.queryByText(/Actualiser la manille/)).not.toBeInTheDocument();
});
