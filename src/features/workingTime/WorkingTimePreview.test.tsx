import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { previewSupabaseClient } from '../preview/previewSupabaseClient';
import type { AppShellOutletContext } from '../shell/AppShell';
import { WorkingTimePage } from './WorkingTimePage';

function openPreview(path = '/modules/workingTime') {
  const context: AppShellOutletContext = {
    client: previewSupabaseClient,
    previewMode: true,
    roles: ['admin'],
    currentPerson: {
      id: 9301, firstName: 'Arthur', lastName: 'DEMO', functionLabel: 'Capitaine', gradeLabel: '',
      active: true, hiredOn: '2020-01-01', departedOn: '',
    },
  };
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<Outlet context={context} />}>
          <Route
            element={<WorkingTimePage initialRange={{ start: '2026-08-01', end: '2026-08-31' }} />}
            path="modules/workingTime"
          />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

it('opens the December link on Luc and feeds the same shift to the simulator', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-14T11:00:00Z'));
  try {
    openPreview('/modules/workingTime?person=9303&date=2026-12-14');
    await screen.findByRole('heading', { name: /^Luc MARTIN ·/ });
    const grid = await screen.findByRole('grid', { name: /2026-12-14/ });
    // The grid uses the viewer's time zone, the simulator runs in Paris time.
    expect(within(grid).getAllByLabelText(/travail enregistré/)).toHaveLength(10);
    fireEvent.click(screen.getByRole('button', { name: 'Organiser aujourd’hui' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Organiser aujourd’hui' }));
    expect(dialog.getByRole('figure')).toHaveTextContent('06:00–11:00');
    fireEvent.click(dialog.getByLabelText(/Simuler 66 h/));
    expect(dialog.getByRole('figure')).toHaveTextContent('13:00–14:00');
    fireEvent.click(dialog.getByLabelText(/Simuler 66 h/));
    expect(dialog.getByRole('figure')).toHaveTextContent('06:00–11:00');
  } finally {
    vi.useRealTimers();
  }
});

it('opens each demo crew member’s monthly register and keeps it available after changing month', async () => {
  const user = userEvent.setup();
  openPreview();
  const roster = within(await screen.findByRole('navigation', { name: 'Registres accessibles' }));
  const search = roster.getByRole('searchbox', { name: 'Rechercher un marin' });
  for (const name of ['Luc MARTIN', 'Camille DURAND', 'Hugo BERNARD', 'Arthur DEMO']) {
    fireEvent.change(search, { target: { value: name } });
    await user.click(await roster.findByRole('button', { name: new RegExp(`^${name}`, 'i') }));
    await screen.findByRole('heading', { name: new RegExp(`^${name} ·`, 'i') });
    await user.click(screen.getByRole('button', { name: 'Mois' }));
    expect(await screen.findByRole('heading', { name: 'Détail des heures du registre' })).toBeVisible();
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(32);
    expect(screen.queryByText(/en cours de création automatique/i)).not.toBeInTheDocument();
  }

  await user.click(screen.getByRole('button', { name: 'Mois suivant' }));
  expect(await screen.findByRole('button', { name: /septembre 2026/i })).toBeVisible();
  expect(screen.getByRole('heading', { name: /^Arthur DEMO ·/i })).toBeVisible();
  expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(31);
  expect(screen.queryByText(/en cours de création automatique/i)).not.toBeInTheDocument();
});
