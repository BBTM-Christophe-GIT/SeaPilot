import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { RoleKey } from '../permissions/roles';
import { APP_MODULES } from '../permissions/moduleAccess';
import { previewSupabaseClient } from '../preview/previewSupabaseClient';
import type { AppShellOutletContext } from '../shell/AppShell';
import { HomePage } from './HomePage';
import SeaPilotBetaPage from './vessels/SeaPilotBetaPage';

function renderHome(role: RoleKey, policyHidden = false, page = <HomePage />, client = previewSupabaseClient) {
  const context: AppShellOutletContext = {
    roles: [role],
    client,
    previewMode: true,
    ...(policyHidden ? { visibleModules: APP_MODULES.filter((module) => module.key !== 'qhsePolicy') } : {}),
    currentPerson: {
      id: 9301,
      firstName: 'Arthur',
      lastName: 'DEMO',
      functionLabel: role === 'capitaine' ? 'Capitaine' : '',
      gradeLabel: '',
      active: true, hiredOn: '2020-01-01', departedOn: '',
    },
  };

  render(
    <MemoryRouter>
      <Routes>
        <Route element={<Outlet context={context} />}>
          <Route index element={page} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

async function waitForHomeData() {
  await waitFor(() => {
    expect(screen.queryByText('Chargement des échéances…')).not.toBeInTheDocument();
    expect(screen.queryByText('Chargement des objectifs…')).not.toBeInTheDocument();
  });
}

describe('HomePage', () => {
  it('keeps the vessel map and the dashboard on separate pages', async () => {
    renderHome('admin', false, <SeaPilotBetaPage />);
    expect(screen.getByRole('heading', { name: 'SeaPilot - beta' })).toBeVisible();
    expect(screen.queryByTestId('manager-home-dashboard')).not.toBeInTheDocument();
    const goury = await screen.findByRole('button', { name: /Ouvrir GOURY en plein écran/ });
    expect(goury).toBeVisible();
    const roster = screen.getByRole('group', { name: 'Équipage de GOURY' });
    expect(roster).toHaveTextContent(/Arthur DEMO.*Luc MARTIN.*Camille DURAND.*Hugo BERNARD/);
    expect(goury.closest('.hv-tile')).not.toHaveTextContent('à bord');
    expect(screen.getByRole('button', { name: /Ouvrir LANDEMER en plein écran/ }).closest('.hv-tile')).toHaveTextContent('0 à bord');
    expect(screen.getAllByRole('button', { name: /^Soutes de .*Gasoil.*Eau douce/ })).toHaveLength(9);
    expect(screen.getAllByRole('button', { name: /en plein écran/ })).toHaveLength(9);
    expect(screen.queryByText(/BR[ -]?71/i)).not.toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Lecture des alertes…')).not.toBeInTheDocument());
  });

  it('opens the two crew actions without activating the GOURY model and returns focus to the selected name', async () => {
    renderHome('admin', false, <SeaPilotBetaPage />);
    const roster = await screen.findByRole('group', { name: 'Équipage de GOURY' });
    const names = within(roster).getAllByRole('button');
    expect(names.map(button => button.title)).toEqual(['Capitaine', 'Chef mécanicien', '2nd Capitaine', 'Matelot']);
    fireEvent.click(names[1]);
    const menu = screen.getByRole('menu', { name: 'Luc MARTIN' });
    expect(within(menu).getAllByRole('menuitem').map(button => button.textContent))
      .toEqual(['Fiche RH', 'Suivi du temps de travail']);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(names[1]).toHaveFocus();
  });

  it('lists each vessel’s own crew in duty order with the same menu, including smaller vessels', async () => {
    const data = [
      { id: 5, name: 'LANDEMER', crew: [
        { personId: 9304, name: 'Hugo BERNARD', functionLabel: 'Matelot' },
        { personId: 9301, name: 'Arthur DEMO', functionLabel: 'Capitaine' },
      ] },
      { id: 14, name: 'BBTM TENDER 1', crew: [
        { personId: 9303, name: 'Luc MARTIN', functionLabel: 'Chef mécanicien' },
      ] },
    ];
    const client = {
      ...previewSupabaseClient,
      rpc: (name: string, args?: Record<string, unknown>) => name === 'home_vessel_roster'
        ? Promise.resolve({ data, error: null }) : previewSupabaseClient.rpc(name, args),
    } as typeof previewSupabaseClient;
    renderHome('admin', false, <SeaPilotBetaPage />, client);
    for (const [vessel, expected] of [['LANDEMER', ['Arthur DEMO', 'Hugo BERNARD']], ['BBTM TENDER 1', ['Luc MARTIN']]] as const) {
      const roster = await screen.findByRole('group', { name: 'Équipage de ' + vessel });
      const buttons = within(roster).getAllByRole('button');
      expect(buttons.map(button => button.textContent)).toEqual(expected);
      fireEvent.click(buttons[0]);
      const menu = screen.getByRole('menu', { name: expected[0] });
      expect(within(menu).getAllByRole('menuitem').map(item => item.textContent))
        .toEqual(['Fiche RH', 'Suivi du temps de travail']);
      fireEvent.keyDown(menu, { key: 'Escape' });
      expect(buttons[0]).toHaveFocus();
    }
    expect(screen.queryByText(/à bord/)).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('respects a disabled QHSE policy module on the home page', async () => {
    renderHome('marin', true);
    expect(screen.queryByRole('region', { name: 'Politique QHSE' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Bonjour Arthur' })).toBeInTheDocument();
    await waitForHomeData();
  });
  it.each(['admin', 'direction', 'armement', 'capitaine', 'marin'] as const)(
    'renders the consolidated dashboard for the %s role',
    async (role) => {
      renderHome(role);

      expect(screen.getByRole('heading', { name: 'Bonjour Arthur' })).toBeInTheDocument();
      expect(screen.queryByRole('region', { name: /Flotte en 3D|À bord/ })).not.toBeInTheDocument();
      const policy = screen.getByRole('region', { name: 'Politique QHSE' });
      expect(policy.compareDocumentPosition(screen.getByRole('heading', { name: 'Bonjour Arthur' })) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
      expect(screen.getByRole('heading', { name: 'Objectifs de la politique' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Consulter la politique' })).toHaveAttribute('href', '/modules/qhsePolicy#politique');
      expect(screen.getByRole('heading', { name: 'Priorités & échéances' })).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Tâches par catégorie' })).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Prochaines dates clés' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Consulter les indicateurs' })).toHaveAttribute('href', '/modules/kpi');
      expect(await screen.findByText(/DA-\d{4}-086/)).toBeInTheDocument();
      await waitForHomeData();
    },
  );

  it.each(['capitaine', 'marin'] as const)(
    'limits the %s dashboard to the active watch and assigned vessel',
    async (role) => {
      renderHome(role);

      expect(await screen.findByText('Périmètre : Bordée 1 · M/V Démonstration')).toBeInTheDocument();
      expect(screen.getByText(/Ampoule feu de navigation/)).toBeInTheDocument();
      expect(screen.queryByText(/Douilles inox M12/)).not.toBeInTheDocument();
      await waitForHomeData();
    },
  );
});
