import type { SupabaseClient } from '@supabase/supabase-js';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ROLE_KEYS, ROLE_LABELS, type RoleKey } from '../permissions/roles';
import { DEFAULT_PLANNING_HOLIDAY_PERMISSIONS } from '../planning/planningHolidayPermissions';
import { previewSupabaseClient } from '../preview/previewSupabaseClient';
import { AdminPage } from './AdminPage';
import { AdminPlanningHolidaySettings } from './AdminPlanningHolidaySettings';

function renderPage(roles: RoleKey[]) {
  return render(
    <MemoryRouter initialEntries={['/modules/admin?section=planning']}>
      <Routes>
        <Route element={<Outlet context={{ roles }} />}>
          <Route path="/modules/admin" element={<AdminPage client={previewSupabaseClient} previewMode />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('Administration → Planning → Jours fériés', () => {
  it('exposes the panel to administrators and keeps demonstrations read-only', async () => {
    renderPage(['admin']);
    const panel = screen.getByRole('region', { name: 'Jours fériés' });
    expect(within(panel).getAllByRole('switch')).toHaveLength(5);
    for (const toggle of within(panel).getAllByRole('switch')) {
      expect(toggle).toBeChecked();
      expect(toggle).toBeDisabled();
    }
    await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Modification des datas du registre' })).toBeEnabled());
  });

  it('does not render administration switches for other profiles', async () => {
    renderPage(['direction', 'armement', 'capitaine', 'marin']);
    await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Modification des datas du registre' })).toBeEnabled());
    expect(screen.queryByRole('region', { name: 'Jours fériés' })).not.toBeInTheDocument();
  });

  it('saves each profile independently, including the admin profile itself', async () => {
    const user = userEvent.setup();
    const rpc = vi.fn().mockResolvedValueOnce({ data: { ...DEFAULT_PLANNING_HOLIDAY_PERMISSIONS, allowed: true }, error: null })
      .mockResolvedValue({ data: false, error: null });
    render(<AdminPlanningHolidaySettings client={{ rpc } as unknown as SupabaseClient} previewMode={false} />);
    const toggle = (role: RoleKey) => screen.getByRole('switch', { name: `Jours fériés pour ${ROLE_LABELS[role]}` });
    await waitFor(() => expect(toggle('admin')).toBeEnabled());
    for (const role of ROLE_KEYS) {
      expect(toggle(role)).toBeChecked();
      await user.click(toggle(role));
      expect(rpc).toHaveBeenLastCalledWith('planning_set_holiday_permission', { p_role_key: role, p_enabled: false });
      expect(toggle(role)).not.toBeChecked();
      expect(screen.getByRole('status')).toHaveTextContent(`désactivé pour le profil ${ROLE_LABELS[role]}`);
    }
    rpc.mockResolvedValueOnce({ data: true, error: null });
    await user.click(toggle('marin'));
    expect(toggle('marin')).toBeChecked();
    expect(toggle('capitaine')).not.toBeChecked();
  });

  it('can retry loading and preserves the saved value after a rejected write', async () => {
    const user = userEvent.setup();
    const rpc = vi.fn().mockResolvedValueOnce({ error: new Error('RPC') })
      .mockResolvedValueOnce({ data: { ...DEFAULT_PLANNING_HOLIDAY_PERMISSIONS, direction: false, allowed: true }, error: null })
      .mockResolvedValueOnce({ error: new Error('Denied') });
    render(<AdminPlanningHolidaySettings client={{ rpc } as unknown as SupabaseClient} previewMode={false} />);
    const toggle = screen.getByRole('switch', { name: 'Jours fériés pour Direction' });
    expect(toggle).toBeDisabled();
    await user.click(await screen.findByRole('button', { name: 'Réessayer' }));
    await waitFor(() => expect(toggle).toBeEnabled());
    expect(toggle).not.toBeChecked();
    await user.click(toggle);
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de modifier le profil Direction');
    expect(toggle).not.toBeChecked();
    expect(toggle).toBeEnabled();
  });
});
