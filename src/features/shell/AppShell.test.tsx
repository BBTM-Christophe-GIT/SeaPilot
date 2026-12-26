import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useOutletContext } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { APP_VERSION_LABEL } from '../../config/appVersion';
import { AuthProvider, useAuth } from '../auth/AuthProvider';
import { RequireAuth } from '../auth/RequireAuth';
import { ModulePage } from '../modules/ModulePage';
import { APP_MODULES } from '../permissions/moduleAccess';
import type { RoleKey } from '../permissions/roles';
import { RELEASE_NOTES } from '../releaseNotes/releaseNotesCatalog';
import { AppShell, type AppShellOutletContext } from './AppShell';

function RoleProbe() {
  const { roles } = useOutletContext<AppShellOutletContext>();
  return <div data-testid="effective-roles">{roles.join(',')}</div>;
}

function SessionProbe() {
  const { session } = useAuth();
  return <div data-testid="session-user">{session?.user.id || 'signed-out'}</div>;
}

function renderProtectedRoute(role: RoleKey, projectsVisible: boolean, path = '/modules/projects/devis') {
  const user = { id: `${role}-quote-fixture`, email: `${role}.quote@example.test` };
  const permissionsForRole = vi.fn().mockResolvedValue({
    data: APP_MODULES.map((module) => ({
      module_key: module.key,
      role_key: role,
      is_visible: module.key === 'projects' ? projectsVisible : module.allowedRoles.includes(role),
    })),
    error: null,
  });
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: { user } }, error: null }),
      getUser: vi.fn().mockResolvedValue({ data: { user }, error: null }),
      onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
    },
    from: vi.fn((table: string) => {
      if (table === 'user_roles') return { select: vi.fn().mockResolvedValue({ data: [{ role_key: role }], error: null }) };
      if (table === 'role_module_permissions') return { select: () => ({ in: permissionsForRole }) };
      if (table === 'people') return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) };
      if (table === 'user_release_note_states') return {
        select: () => ({ eq: async () => ({ data: RELEASE_NOTES.map(({ id }) => ({ note_id: id, read_at: '2026-01-01' })), error: null }) }),
        upsert: async () => ({ error: null }),
      };
      throw new Error(`Unexpected table: ${table}`);
    }),
  };
  render(<AuthProvider client={client as never}><MemoryRouter initialEntries={[path]}><Routes>
    <Route element={<RequireAuth />}><Route element={<AppShell client={client as never} />}>
      <Route path="modules/projects/devis" element={<RoleProbe />} />
      <Route path="modules/planning" element={<div>Module Planning</div>} />
      <Route path="modules/admin" element={<div>Module Administration</div>} />
    </Route></Route>
  </Routes></MemoryRouter></AuthProvider>);
  return permissionsForRole;
}

describe('AppShell', () => {
  it('lets the user review the opening layout with the keyboard and keeps each family accent separate', async () => {
    const user = userEvent.setup();
    renderProtectedRoute('admin', true);
    const account = await screen.findByRole('button', { name: /admin\.quote/i });
    const navigation = screen.getByRole('navigation', { name: 'Navigation principale' });
    const themes = Array.from(navigation.querySelectorAll('.navigation-family'), (item) => item.getAttribute('data-family-theme'));
    expect(themes).toEqual(expect.arrayContaining(['qhse', 'registers', 'audits', 'planning']));
    expect(new Set(themes).size).toBe(themes.length);
    expect(navigation.querySelector('.navigation-family-links [data-family-theme]')).toBeNull();
    account.focus();
    await user.keyboard('{Enter}');
    const options = within(screen.getByRole('group', { name: 'Menu par défaut' }));
    expect(options.getByRole('menuitemradio', { name: 'Tout déplier', checked: true })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(options.getByRole('menuitemradio', { name: 'Rubriques seules', checked: false })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(options.getByRole('menuitemradio', { name: 'Icônes seules sur ordinateur' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(account).toHaveFocus();
    expect(account).toHaveAttribute('aria-expanded', 'false');
    await user.click(account);
    await user.click(within(navigation).getByRole('button', { name: 'QHSE' }));
    expect(account).toHaveAttribute('aria-expanded', 'false');
  });

  it('keeps focus in the mobile menu and lets release notes handle their own Escape', async () => {
    const user = userEvent.setup();
    const visibleArea = [new DOMRect(0, 0, 44, 44)] as unknown as DOMRectList;
    const geometry = vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('sidebar-collapse-button') ? [] as unknown as DOMRectList : visibleArea;
    });
    try {
      renderProtectedRoute('admin', true);
      const opener = await screen.findByRole('button', { name: 'Ouvrir la navigation' });
      const close = screen.getByRole('button', { name: 'Fermer le menu' });
      const backdrop = screen.getByRole('button', { name: 'Fermer la navigation' });
      const sidebar = screen.getByRole('navigation', { name: 'Navigation principale' }).closest('aside');
      expect(sidebar).toHaveAttribute('id', opener.getAttribute('aria-controls'));
      expect(opener).toHaveAttribute('aria-expanded', 'false');
      expect(backdrop).toHaveAttribute('tabindex', '-1');

      opener.focus();
      await user.keyboard('{Enter}');
      await waitFor(() => expect(close).toHaveFocus());
      expect(opener).toHaveAttribute('aria-expanded', 'true');
      const notes = screen.getByRole('button', { name: /^Notes de mise à jour/ });
      expect(fireEvent.keyDown(close, { key: 'Tab', shiftKey: true })).toBe(false);
      const focusedControl = document.activeElement as HTMLElement;
      expect(sidebar).toContainElement(focusedControl);
      expect(close).not.toHaveFocus();
      expect(fireEvent.keyDown(focusedControl, { key: 'Tab' })).toBe(false);
      expect(close).toHaveFocus();

      await user.click(notes);
      const dialog = await screen.findByRole('dialog', { name: 'Note de mise à jour' });
      await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
      await user.keyboard('{Escape}');
      await waitFor(() => expect(dialog).not.toBeInTheDocument());
      expect(notes).toHaveFocus();
      expect(opener).toHaveAttribute('aria-expanded', 'true');

      await user.keyboard('{Escape}');
      expect(opener).toHaveFocus();
      expect(opener).toHaveAttribute('aria-expanded', 'false');
      await user.click(opener);
      await user.click(backdrop);
      expect(opener).toHaveFocus();
      expect(opener).toHaveAttribute('aria-expanded', 'false');

      await user.click(opener);
      await user.click(within(sidebar!).getByRole('link', { name: 'Planning' }));
      expect(await screen.findByText('Module Planning')).toBeInTheDocument();
      expect(opener).toHaveAttribute('aria-expanded', 'false');
    } finally {
      geometry.mockRestore();
    }
  });

  it.each(['admin', 'direction'] as const)('shows Devis under Opérations for %s with access to Projets', async (role) => {
    const permissionsForRole = renderProtectedRoute(role, true);
    expect(await screen.findByTestId('effective-roles')).toHaveTextContent(role);
    const navigation = within(screen.getByRole('navigation', { name: 'Navigation principale' }));
    const quote = navigation.getByRole('link', { name: 'Devis' });
    expect(navigation.getByRole('button', { name: 'Opérations' }).closest('section')).toContainElement(quote);
    expect(quote).toHaveAttribute('href', '/modules/projects/devis');
    expect(quote).toHaveAttribute('aria-current', 'page');
    expect(navigation.getByRole('link', { name: 'Projets' })).not.toHaveAttribute('aria-current');
    expect(permissionsForRole).toHaveBeenCalledWith('role_key', [role]);
  });

  it.each([
    ['direction', false],
    ['armement', true],
    ['marin', true],
    ['capitaine', true],
  ] as const)('denies Devis to %s with Projets permission %s', async (role, projectsVisible) => {
    renderProtectedRoute(role, projectsVisible);
    expect(await screen.findByText('Acces refuse pour ce module.')).toBeInTheDocument();
    expect(screen.queryByTestId('effective-roles')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Devis' })).not.toBeInTheDocument();
  });

  it('denies an encoded Devis URL to Armement even when Projets is visible', async () => {
    renderProtectedRoute('armement', true, '/modules/projects/%64evis');
    expect(await screen.findByText('Acces refuse pour ce module.')).toBeInTheDocument();
    expect(screen.queryByTestId('effective-roles')).not.toBeInTheDocument();
  });

  it('opens Administration from the gear immediately before the user menu, outside the sidebar', async () => {
    const user = userEvent.setup();
    renderProtectedRoute('admin', true, '/modules/planning');
    const link = await screen.findByRole('link', { name: 'Administration' });
    const navigation = screen.getByRole('navigation', { name: 'Navigation principale' });
    expect(navigation).not.toContainElement(link);
    expect(navigation).not.toHaveTextContent('Administration');
    expect(link).toHaveAttribute('href', '/modules/admin');
    expect(link).toHaveAttribute('title', 'Administration');
    expect(link).not.toHaveTextContent('Administration');
    expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(link.nextElementSibling).toHaveClass('user-menu');
    const help = screen.getByRole('link', { name: 'Manuel d’utilisation' });
    expect(help.nextElementSibling).toBe(link);
    help.focus();
    await user.tab();
    expect(link).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(await screen.findByText('Module Administration')).toBeVisible();
    expect(link).toHaveAttribute('aria-current', 'page');
  });

  it.each(['direction', 'armement', 'capitaine', 'marin'] as const)('keeps Administration inaccessible to %s', async role => {
    renderProtectedRoute(role, true, '/modules/admin');
    expect(await screen.findByText('Acces refuse pour ce module.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Administration' })).not.toBeInTheDocument();
  });

  it('renders the private application navigation', async () => {
    const client = {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: { user: { id: 'user-1' } } }, error: null }),
        onAuthStateChange: vi.fn().mockReturnValue({
          data: { subscription: { unsubscribe: vi.fn() } },
        }),
        signInWithPassword: vi.fn(),
        signOut: vi.fn(),
      },
    };

    render(
      <AuthProvider client={client as never}>
        <MemoryRouter>
          <Routes>
            <Route element={<AppShell rolesOverride={['admin']} />}>
              <Route index element={<div>Accueil prive</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(await screen.findByRole('img', { name: 'SeaPilot by BBTM' })).toBeInTheDocument();
    expect(screen.queryByText(/^SeaPilot$/i)).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'SeaPilot by BBTM' })).toHaveAttribute('src', '/seapilot-logo.png');
    expect(screen.getByText('Projets')).toBeInTheDocument();
    const qhseButton = screen.getByRole('button', { name: 'QHSE' });
    expect(qhseButton).toBeInTheDocument();
    expect(qhseButton.closest('section')).toHaveAttribute('data-family-theme', 'qhse');
    const registersButton = screen.getByRole('button', { name: 'Registres' });
    expect(registersButton.closest('section')).toHaveAttribute('data-family-theme', 'registers');
    expect(registersButton.closest('section')).toContainElement(screen.getByRole('link', { name: 'Produits Chimiques' }));
    expect(registersButton.closest('section')).toContainElement(screen.getByRole('link', { name: 'Registre médical' }));
    expect(screen.getByRole('link', { name: 'Registre médical' })).toHaveAttribute('href', '/modules/medicalLogbook');
    expect(qhseButton.closest('section')).not.toContainElement(screen.getByRole('link', { name: 'Produits Chimiques' }));
    expect(screen.getByRole('link', { name: 'KPI' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Planning' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Facturation' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Éléments de facturation' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Navires' })).not.toBeInTheDocument();
    const home = screen.getByRole('link', { name: 'Accueil' });
    const beta = screen.getByRole('link', { name: 'SeaPilot - beta' });
    expect(home.nextElementSibling).toBe(beta);
    expect(beta).toHaveAttribute('href', '/seapilot-beta');
    expect(qhseButton.closest('section')).toContainElement(screen.getByRole('link', { name: 'Certificats flotte' }));
    expect(screen.getByRole('link', { name: 'Suivi du Temps de travail' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Levage' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Levage' })).not.toBeInTheDocument();
    const registersSection = screen.getByRole('button', { name: 'Registres' }).closest('section');
    expect(registersSection).toContainElement(screen.getByRole('link', { name: 'Registre des Accessoires de Levage' }));
    expect(registersSection).toContainElement(screen.getByRole('link', { name: 'Registre des Remorques' }));
    expect(registersSection).toContainElement(screen.getByRole('link', { name: 'Examen à Fond - Grue' }));
    expect(screen.getByRole('link', { name: 'Registre des Accessoires de Levage' })).toHaveAttribute('href', '/modules/lifting/apparaux');
    expect(screen.getByRole('link', { name: 'Registre des Remorques' })).toHaveAttribute('href', '/modules/lifting/remorques');
    expect(screen.getByRole('link', { name: 'Examen à Fond - Grue' })).toHaveAttribute('href', '/modules/lifting/grue');
    expect(screen.getByText(APP_VERSION_LABEL)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Réduire le menu' })).toBeInTheDocument();

    const navigation = within(screen.getByRole('navigation', { name: 'Navigation principale' }));
    for (const button of navigation.getAllByRole('button')) {
      expect(button).toHaveAttribute('aria-expanded', 'true');
    }
    const user = userEvent.setup();
    await user.click(qhseButton);
    expect(qhseButton).toHaveAttribute('aria-expanded', 'false');
    expect(navigation.queryByRole('link', { name: 'KPI' })).not.toBeInTheDocument();
    expect(navigation.getByRole('link', { name: 'Registre des Exercices' })).toBeInTheDocument();
    await user.click(qhseButton);
    expect(navigation.getByRole('link', { name: 'KPI' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Réduire le menu' }));
    await user.click(screen.getByRole('button', { name: 'Agrandir le menu' }));
    expect(qhseButton).toHaveAttribute('aria-expanded', 'true');
  });

  it('keeps the administrator role active without exposing profile simulations', async () => {
    const client = {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: { user: { id: 'admin-1' } } }, error: null }),
        onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
        signInWithPassword: vi.fn(),
        signOut: vi.fn(),
      },
    };

    render(
      <AuthProvider client={client as never}>
        <MemoryRouter>
          <Routes>
            <Route element={<AppShell rolesOverride={['admin']} previewMode />}>
              <Route index element={<RoleProbe />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(await screen.findByTestId('effective-roles')).toHaveTextContent('admin');
    expect(screen.queryByRole('combobox', { name: 'Vue de profil' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Administration' })).toBeInTheDocument();
  });

  it('shows service-note, Action Plan and personal HR expiry notifications in separate groups', async () => {
    const user = userEvent.setup();
    const authClient = {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: { user: { id: 'user-1' } } }, error: null }),
        onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
        signInWithPassword: vi.fn(),
        signOut: vi.fn(),
      },
    };
    const maybeSingle = vi.fn().mockResolvedValue({
      data: { id: 42, first_name: 'Luc', last_name: 'MARTIN', function_label: 'Marin', grade_label: 'Matelot' },
      error: null,
    });
    const appClient = {
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null }) },
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ maybeSingle }) }),
      }),
    };

    render(
      <AuthProvider client={authClient as never}>
        <MemoryRouter>
          <Routes>
            <Route element={<AppShell client={appClient as never} rolesOverride={['admin']} previewMode />}>
              <Route index element={<div>Accueil prive</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    const notificationButton = await screen.findByRole('button', { name: /Notifications, 5 élément/ });
    await user.click(notificationButton);

    expect(screen.getByRole('heading', { name: 'Notes de service' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Demandes de congés' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Congés acceptés/ })).toHaveAttribute('href', '/modules/planning');
    expect(screen.getByRole('link', { name: /Congés refusés/ })).toHaveTextContent('effectif insuffisant');
    expect(screen.getByRole('heading', { name: 'RH / Brevets · échéance à 40 jours' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: "Plan d'action" })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Clôture à contre-valider/ })).toHaveAttribute('href', '/modules/actionPlan?action=9861');
    expect(screen.getByText('Visite médicale d’aptitude')).toBeInTheDocument();
    expect(screen.getByText('Expire dans 40 jours')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Visite médicale d’aptitude/ })).toHaveAttribute('href', '/modules/humanResources');
  });

  it('keeps the assigned role active for non administrators', async () => {
    const client = {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: { user: { id: 'captain-1' } } }, error: null }),
        onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
        signInWithPassword: vi.fn(),
        signOut: vi.fn(),
      },
    };

    render(
      <AuthProvider client={client as never}>
        <MemoryRouter>
          <Routes>
            <Route element={<AppShell rolesOverride={['capitaine']} />}>
              <Route index element={<RoleProbe />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(await screen.findByTestId('effective-roles')).toHaveTextContent('capitaine');
    expect(screen.queryByRole('combobox', { name: 'Vue de profil' })).not.toBeInTheDocument();
  });

  it('marks the current direct module as active', async () => {
    const client = {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: { user: { id: 'user-1' } } }, error: null }),
        onAuthStateChange: vi.fn().mockReturnValue({
          data: { subscription: { unsubscribe: vi.fn() } },
        }),
        signInWithPassword: vi.fn(),
        signOut: vi.fn(),
      },
    };
    const planningModule = APP_MODULES.find((module) => module.key === 'planning');

    if (!planningModule) {
      throw new Error('Planning module is missing');
    }

    render(
      <AuthProvider client={client as never}>
        <MemoryRouter initialEntries={['/modules/planning']}>
          <Routes>
            <Route element={<AppShell rolesOverride={['admin']} />}>
              <Route path="modules/planning" element={<ModulePage module={planningModule} />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(await screen.findByRole('link', { name: 'Planning' })).toHaveClass('active');
    expect(screen.getByRole('link', { name: 'Planning' }).closest('section')).toHaveAttribute(
      'data-family-theme',
      'planning',
    );
  });

  it('loads roles from Supabase when no override is provided', async () => {
    const authClient = {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: { user: { id: 'user-1' } } }, error: null }),
        onAuthStateChange: vi.fn().mockReturnValue({
          data: { subscription: { unsubscribe: vi.fn() } },
        }),
        signInWithPassword: vi.fn(),
        signOut: vi.fn(),
      },
    };
    const roleSelect = vi.fn().mockResolvedValue({ data: [{ role_key: 'direction' }], error: null });
    const permissionIn = vi.fn().mockResolvedValue({
      data: APP_MODULES.filter((module) => module.allowedRoles.includes('direction')).map((module) => ({
        role_key: 'direction',
        module_key: module.key,
        is_visible: true,
      })),
      error: null,
    });
    const roleClient = {
      from: vi.fn().mockImplementation((table: string) => {
        if (table === 'user_roles') {
          return { select: roleSelect };
        }

        if (table === 'role_module_permissions') {
          return { select: vi.fn().mockReturnValue({ in: permissionIn }) };
        }

        throw new Error(`Unexpected table ${table}`);
      }),
    };

    render(
      <AuthProvider client={authClient as never}>
        <MemoryRouter>
          <Routes>
            <Route element={<AppShell client={roleClient as never} />}>
              <Route index element={<div>Accueil prive</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(screen.getByText('Chargement des droits...')).toBeInTheDocument();
    expect(await screen.findByText('Projets')).toBeInTheDocument();
    expect(roleClient.from).toHaveBeenCalledWith('user_roles');
    expect(roleSelect).toHaveBeenCalledWith('role_key');
    expect(permissionIn).toHaveBeenCalledWith('role_key', ['direction']);
  });

  it('shows an empty access message when no modules are visible', async () => {
    const authClient = {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: { user: { id: 'user-1' } } }, error: null }),
        onAuthStateChange: vi.fn().mockReturnValue({
          data: { subscription: { unsubscribe: vi.fn() } },
        }),
        signInWithPassword: vi.fn(),
        signOut: vi.fn(),
      },
    };

    render(
      <AuthProvider client={authClient as never}>
        <MemoryRouter>
          <Routes>
            <Route element={<AppShell rolesOverride={[]} />}>
              <Route index element={<div>Accueil prive</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(await screen.findByText('Aucun module autorise pour ce compte.')).toBeInTheDocument();
  });

  it('blocks direct module URLs for unauthorized roles', async () => {
    const client = {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: { user: { id: 'user-1' } } }, error: null }),
        onAuthStateChange: vi.fn().mockReturnValue({
          data: { subscription: { unsubscribe: vi.fn() } },
        }),
        signInWithPassword: vi.fn(),
        signOut: vi.fn(),
      },
    };
    const projectsModule = APP_MODULES.find((module) => module.key === 'projects');

    if (!projectsModule) {
      throw new Error('Projects module is missing');
    }

    render(
      <AuthProvider client={client as never}>
        <MemoryRouter initialEntries={['/modules/projects']}>
          <Routes>
            <Route element={<AppShell rolesOverride={['marin']} />}>
              <Route path="modules/projects" element={<ModulePage module={projectsModule} />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(await screen.findByText('Acces refuse pour ce module.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Projets' })).not.toBeInTheDocument();
  });

  it('allows a Marin profile to open the DPR module directly', async () => {
    const client = {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: { user: { id: 'user-1' } } }, error: null }),
        onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
        signInWithPassword: vi.fn(),
        signOut: vi.fn(),
      },
    };

    render(
      <AuthProvider client={client as never}>
        <MemoryRouter initialEntries={['/modules/dpr']}>
          <Routes>
            <Route element={<AppShell rolesOverride={['marin']} />}>
              <Route path="modules/dpr" element={<div>Formulaire DPR marin</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(await screen.findByText('Formulaire DPR marin')).toBeInTheDocument();
    expect(screen.queryByText('Acces refuse pour ce module.')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Daily Progress Report' })).toBeInTheDocument();
  });

  it('allows a Capitaine profile to open the DPR module directly', async () => {
    const client = {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: { user: { id: 'captain-user' } } }, error: null }),
        onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
        signInWithPassword: vi.fn(),
        signOut: vi.fn(),
      },
    };

    render(
      <AuthProvider client={client as never}>
        <MemoryRouter initialEntries={['/modules/dpr']}>
          <Routes>
            <Route element={<AppShell rolesOverride={['capitaine']} />}>
              <Route path="modules/dpr" element={<div>Formulaire DPR capitaine</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(await screen.findByText('Formulaire DPR capitaine')).toBeInTheDocument();
    expect(screen.queryByText('Acces refuse pour ce module.')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Daily Progress Report' })).toBeInTheDocument();
  });

  it.each(['/modules/projects/', '/modules/PROJECTS'])(
    'blocks equivalent direct module URL %s for unauthorized roles',
    async (initialEntry) => {
      const client = {
        auth: {
          getSession: vi.fn().mockResolvedValue({ data: { session: { user: { id: 'user-1' } } }, error: null }),
          onAuthStateChange: vi.fn().mockReturnValue({
            data: { subscription: { unsubscribe: vi.fn() } },
          }),
          signInWithPassword: vi.fn(),
          signOut: vi.fn(),
        },
      };
      const projectsModule = APP_MODULES.find((module) => module.key === 'projects');

      if (!projectsModule) {
        throw new Error('Projects module is missing');
      }

      render(
        <AuthProvider client={client as never}>
          <MemoryRouter initialEntries={[initialEntry]}>
            <Routes>
              <Route element={<AppShell rolesOverride={['marin']} />}>
                <Route path="modules/projects" element={<ModulePage module={projectsModule} />} />
              </Route>
            </Routes>
          </MemoryRouter>
        </AuthProvider>,
      );

      expect(await screen.findByText('Acces refuse pour ce module.')).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Projets' })).not.toBeInTheDocument();
    },
  );

  it('shows a distinct error state when roles cannot be loaded', async () => {
    const authClient = {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: { user: { id: 'user-1' } } }, error: null }),
        onAuthStateChange: vi.fn().mockReturnValue({
          data: { subscription: { unsubscribe: vi.fn() } },
        }),
        signInWithPassword: vi.fn(),
        signOut: vi.fn(),
      },
    };
    const roleClient = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockResolvedValue({ data: null, error: new Error('RLS denied') }),
      }),
    };

    render(
      <AuthProvider client={authClient as never}>
        <MemoryRouter>
          <Routes>
            <Route element={<AppShell client={roleClient as never} />}>
              <Route index element={<div>Accueil prive</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(await screen.findByText("Impossible de charger vos droits d'acces.")).toBeInTheDocument();
    expect(screen.queryByText('Aucun module autorise pour ce compte.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Deconnexion/i })).toBeInTheDocument();
  });

  it.each(['user-menu', 'role-load-error'] as const)(
    'keeps the session and allows retry after a sign-out failure in %s',
    async (surface) => {
      const user = userEvent.setup();
      let failSignOut: ((error: Error) => void) | undefined;
      const signOut = vi.fn()
        .mockImplementationOnce(() => new Promise<{ error: Error | null }>((resolve, reject) => {
          failSignOut = surface === 'user-menu' ? reject : (error) => resolve({ error });
        }))
        .mockResolvedValueOnce({ error: null });
      const authClient = {
        auth: {
          getSession: vi.fn().mockResolvedValue({
            data: { session: { user: { id: 'user-1', email: 'mobile@example.test' } } }, error: null,
          }),
          onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
          signInWithPassword: vi.fn(),
          signOut,
        },
      };
      const appClient = {
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }) },
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockResolvedValue({ data: null, error: new Error('RLS denied') }),
        }),
      };

      render(
        <AuthProvider client={authClient as never}>
          <SessionProbe />
          <MemoryRouter>
            <Routes>
              <Route element={<AppShell client={appClient as never} rolesOverride={surface === 'user-menu' ? ['admin'] : undefined} />}>
                <Route index element={<div>Accueil prive</div>} />
              </Route>
            </Routes>
          </MemoryRouter>
        </AuthProvider>,
      );

      if (surface === 'user-menu') {
        await user.click(await screen.findByRole('button', { name: /mobile.*Admin/ }));
      } else {
        await screen.findByText("Impossible de charger vos droits d'acces.");
      }
      const buttonRole = surface === 'user-menu' ? 'menuitem' : 'button';
      const button = screen.getByRole(buttonRole, { name: 'Deconnexion' });
      await user.dblClick(button);

      expect(signOut).toHaveBeenCalledTimes(1);
      expect(button).toBeDisabled();
      expect(button).toHaveTextContent('Déconnexion en cours…');
      await act(async () => failSignOut?.(new Error('Network request failed')));

      expect(await screen.findByRole('alert')).toHaveTextContent('Déconnexion impossible. Vérifiez votre connexion puis réessayez.');
      expect(screen.getByTestId('session-user')).toHaveTextContent('user-1');
      expect(button).toBeEnabled();
      if (surface === 'user-menu') expect(screen.getByText('Accueil prive')).toBeInTheDocument();

      await user.click(button);
      expect(signOut).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(button).toBeEnabled();
    },
  );

  it('reloads roles when the authenticated user changes', async () => {
    let authStateChange: ((session: { user: { id: string } }) => void) | undefined;
    const authClient = {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: { user: { id: 'user-1' } } }, error: null }),
        onAuthStateChange: vi.fn().mockImplementation((callback) => {
          authStateChange = (session) => callback('SIGNED_IN', session);

          return {
            data: { subscription: { unsubscribe: vi.fn() } },
          };
        }),
        signInWithPassword: vi.fn(),
        signOut: vi.fn(),
      },
    };
    const roleSelect = vi
      .fn()
      .mockResolvedValueOnce({ data: [{ role_key: 'marin' }], error: null })
      .mockResolvedValueOnce({ data: [{ role_key: 'direction' }], error: null });
    const permissionIn = vi.fn().mockImplementation((_column: string, requestedRoles: string[]) => {
      const role = requestedRoles[0];

      return Promise.resolve({
        data: APP_MODULES.filter((module) => module.allowedRoles.includes(role as never)).map((module) => ({
          role_key: role,
          module_key: module.key,
          is_visible: true,
        })),
        error: null,
      });
    });
    const roleClient = {
      from: vi.fn().mockImplementation((table: string) => {
        if (table === 'user_roles') {
          return { select: roleSelect };
        }

        if (table === 'role_module_permissions') {
          return { select: vi.fn().mockReturnValue({ in: permissionIn }) };
        }

        throw new Error(`Unexpected table ${table}`);
      }),
    };

    render(
      <AuthProvider client={authClient as never}>
        <MemoryRouter>
          <Routes>
            <Route element={<AppShell client={roleClient as never} />}>
              <Route index element={<div>Accueil prive</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(await screen.findByRole('link', { name: 'Accueil' })).toBeInTheDocument();
    expect(screen.queryByText('Projets')).not.toBeInTheDocument();

    await act(async () => {
      authStateChange?.({ user: { id: 'user-2' } });
    });

    expect(await screen.findByText('Projets')).toBeInTheDocument();
    expect(roleSelect).toHaveBeenCalledTimes(2);
    expect(permissionIn).toHaveBeenCalledTimes(2);
  });
});
