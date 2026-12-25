import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import App from './App';

const loaded = vi.hoisted(() => ({ shell: vi.fn(), admin: vi.fn(), demo: vi.fn() }));
vi.mock('./features/auth/AuthProvider', () => ({ useAuth: () => ({ isLoading: false, session: null }) }));
vi.mock('./features/auth/LoginPage', () => ({ LoginPage: () => <h1>Connexion</h1> }));
vi.mock('./features/shell/AppShell', () => {
  loaded.shell();
  return { AppShell: () => <h1>Application</h1> };
});
vi.mock('./features/admin/AdminPage', () => {
  loaded.admin();
  return { AdminPage: () => <h1>Administration</h1> };
});
vi.mock('./features/preview/previewSupabaseClient', () => {
  loaded.demo();
  return { previewSupabaseClient: {}, previewQuoteSupabaseClient: {} };
});

it.each([
  ['/login', false],
  ['/modules/admin', false],
  ['/modules/towingPlan', true],
] as const)('diffère la démo, la navigation et l’administration avant connexion depuis %s', async (path, preview) => {
  render(<MemoryRouter initialEntries={[path]}><App previewModeOverride={preview} /></MemoryRouter>);
  expect(await screen.findByRole('heading', { name: 'Connexion' })).toBeVisible();
  expect(loaded.demo).not.toHaveBeenCalled();
  expect(loaded.shell).not.toHaveBeenCalled();
  expect(loaded.admin).not.toHaveBeenCalled();
});
