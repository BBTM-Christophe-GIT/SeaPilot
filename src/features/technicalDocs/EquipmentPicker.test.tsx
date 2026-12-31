import type { SupabaseClient } from '@supabase/supabase-js';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { Group } from 'three';
import { expect, it, vi } from 'vitest';
import { EquipmentPicker } from './EquipmentPicker';

vi.mock('../workPermits/vesselPlans', () => ({
  shipLoader: (name: string) => name === 'LANDEMER' ? () => import('../workPermits/models/landemer.js')
    : name !== 'GOURY' ? undefined : async () => ({
    levels: [{ key: 'main', label: 'Pont principal' }],
    buildShip() {
      const ship = new Group();
      for (const name of ['Bloc – moteur principal', 'Culasses – moteur principal', 'Treuil de pont bâbord', 'Coursive']) {
        const mesh = new Group();
        mesh.userData.part = { deck: 'main', name };
        ship.add(mesh);
      }
      return ship;
    },
  }),
}));

const gearId = 'c3b00286-ca77-40df-a812-953e8f9775c3';
function fixture() {
  const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
    if (name === 'sea_operation_fuel_tanks') return {
      data: { vesselId: args.p_vessel_id, date: args.p_date, time: null, reading: null, times: [], canSetBaseline: false,
        tanks: [{ key: 'main-2', name: 'Cuve tribord', capacityLiters: 500 }] }, error: null,
    };
    const gear = args.p_section === 'winch' ? [{ kind: 'winch', id: gearId, brand: 'Test', model: 'WT1' }] : [];
    return { data: { engine: 'Diesel', gensets: null, gear, documents: [], lines: [], canAssign: false }, error: null };
  });
  const props = { client: { rpc } as unknown as SupabaseClient, vesselId: 7, vesselName: 'GOURY',
    previewMode: false, disabled: false, onSelect: vi.fn() };
  return { props, rpc };
}

it('reprend les clés des fiches et des pièces de la maquette sans écriture ni doublon', async () => {
  const { props, rpc } = fixture();
  const user = userEvent.setup();
  const { rerender } = render(<EquipmentPicker {...props} />);
  const field = screen.getByRole('combobox', { name: 'Équipement · SeaPilot - beta' });
  expect(field).toBeDisabled();
  await screen.findByRole('option', { name: 'Treuil 1 · Fiche flotte · Test WT1' });
  expect(screen.getAllByRole('option', { name: /Moteur principal/ })).toHaveLength(1);
  for (const [section, element_key, element_name] of [
    ['machinery', 'Moteur principal', 'Moteur principal'],
    ['winch', 'Treuil de pont bâbord', 'Treuil de pont bâbord'],
    ['winch', gearId, 'Treuil 1 · Fiche flotte'],
    ['tank', 'main-2', 'Cuve tribord'],
    ['part', '3d-main/Coursive', 'Coursive · Pont principal'],
  ]) {
    await user.selectOptions(field, section + ':' + element_key);
    expect(props.onSelect).toHaveBeenLastCalledWith({ section, element_key, element_name });
  }
  expect(rpc.mock.calls.map(([name, args]) => [name, args.p_vessel_id, args.p_section])).toEqual([
    ['home_vessel_equipment', 7, 'machinery'], ['home_vessel_equipment', 7, 'winch'], ['sea_operation_fuel_tanks', 7, undefined],
  ]);
  rerender(<EquipmentPicker {...props} disabled />);
  expect(field).toBeDisabled();
  rerender(<EquipmentPicker {...props} vesselId={8} vesselName="SUROIT" />);
  expect(props.onSelect).toHaveBeenLastCalledWith(null);
  expect(screen.getByRole('combobox')).toHaveValue('');
  await screen.findByRole('option', { name: 'Cuve tribord' });
  expect(screen.queryByRole('option', { name: /Coursive/ })).toBeNull();
});

it('respecte les modules autorisés et masque les treuils même si la maquette les affiche', async () => {
  const { props, rpc } = fixture();
  render(<MemoryRouter><Routes><Route element={<Outlet context={{
    visibleModules: [{ key: 'home' }, { key: 'fleet' }], roles: ['armement'], client: props.client,
  }} />}>
    <Route index element={<EquipmentPicker {...props} />} />
  </Route></Routes></MemoryRouter>);
  await screen.findByRole('option', { name: /Moteur principal/ });
  expect(screen.queryByRole('option', { name: /Treuil|Cuve/ })).toBeNull();
  expect(rpc).toHaveBeenCalledExactlyOnceWith('home_vessel_equipment', { p_vessel_id: 7, p_section: 'machinery' });
});

it('utilise le repère du registre LSA pour le seul navire demandé', async () => {
  const { props, rpc } = fixture();
  const item = { id: 82, vessel_id: 7, vessel_name: 'GOURY', title: 'EPIRB', designation_id: null,
    plan_positions: { item: { deck: 'main', part: 'Coursive', x: .25, y: .5, height: 3 } } };
  const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(), range: vi.fn().mockResolvedValue({ data: [item] }) };
  const client = { rpc, from: (table: string) => table === 'lsa_items' ? query : { select: () => ({ data: [] }) } } as unknown as SupabaseClient;
  render(<MemoryRouter><Routes><Route element={<Outlet context={{
    visibleModules: [{ key: 'home' }, { key: 'fleet' }, { key: 'lsa' }], roles: ['armement'], client,
  }} />}>
    <Route index element={<EquipmentPicker {...props} client={client} />} />
  </Route></Routes></MemoryRouter>);
  const target = await screen.findByText('Balise de détresse · EPIRB · LSA n°82');
  expect(query.eq).toHaveBeenCalledWith('vessel_id', 7);
  expect(target).toHaveValue('lsa:82');
});

it('distingue les deux moteurs de la maquette LANDEMER sans consulter les registres en préversion', async () => {
  const { props, rpc } = fixture();
  const noop = () => {};
  const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    fillRect: noop, strokeRect: noop, fillText: noop, createLinearGradient: noop,
    beginPath: noop, moveTo: noop, lineTo: noop, stroke: noop, arc: noop, fill: noop,
  } as unknown as CanvasRenderingContext2D);
  try {
    render(<EquipmentPicker {...props} vesselName="LANDEMER" previewMode />);
    const port = await screen.findByText('Moteur principal bâbord', {}, { timeout: 5000 });
    expect(port).toHaveValue('machinery:Moteur principal bâbord');
    expect(screen.getByText('Moteur principal tribord')).toHaveValue('machinery:Moteur principal tribord');
    expect(screen.getByText('Treuil de remorquage')).toHaveValue('winch:Treuil de remorquage');
    expect(rpc).not.toHaveBeenCalled();
  } finally { canvas.mockRestore(); }
});

it('ne propose aucune cible après un refus, et permet de recharger', async () => {
  const { props, rpc } = fixture();
  rpc.mockRejectedValueOnce(new Error('Accès refusé'));
  render(<EquipmentPicker {...props} />);
  await screen.findByRole('alert');
  expect(screen.getByRole('combobox')).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
  await screen.findByRole('option', { name: /Moteur principal/ });
  expect(screen.getByRole('combobox')).toBeEnabled();
});
