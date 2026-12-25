import { render, screen } from '@testing-library/react';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import type { LsaObject } from '../lsa/lsaEquipment';
import { QhsePlan } from './QhsePlan';

vi.mock('./VesselPlan', () => ({
  VesselPlan: ({ equipment }: { equipment?: LsaObject[] }) => <output data-testid="equipment">{JSON.stringify(equipment)}</output>,
}));

it('conserve les positions LSA dans QHSE quand les coffrets du LANDEMER sont indisponibles', async () => {
  const item = { deck: 'main', part: 'Cloison avant', height: 2, x: .6, y: .4 };
  const entry = { id: 45, vessel_id: 7, vessel_name: 'LANDEMER', designation_id: null, title: 'EPIRB', plan_positions: { item } };
  const query = {
    eq() { return this; }, is() { return this; }, order() { return this; },
    range: async () => ({ data: [entry] }),
  };
  const client = {
    from: (table: string) => ({
      select: () => table === 'lsa_plan_cabinets' ? { eq: async () => ({ error: new Error('indisponible') }) }
        : table === 'lsa_items' ? query : { data: [] },
    }),
  };
  const context = { client, visibleModules: [{ key: 'lsa' }], roles: ['capitaine'], previewMode: false };
  render(<MemoryRouter><Routes><Route element={<Outlet context={context} />}>
    <Route path="/" element={<QhsePlan name="LANDEMER" vesselId={7} records={[]} />} />
  </Route></Routes></MemoryRouter>);
  expect(await screen.findByText(/Positions des coffrets indisponibles/)).toBeVisible();
  expect(screen.queryByText(/Registre LSA indisponible/)).not.toBeInTheDocument();
  expect(JSON.parse(screen.getByTestId('equipment').textContent!)).toMatchObject([{ id: entry.id, target: item }]);
});
