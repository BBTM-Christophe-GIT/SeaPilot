import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MaradPage } from './MaradPage';

const portal = 'https://www.marad.online/';
const vesselLink = `${portal}main/vessel/12345678-1234-1234-1234-123456789abc/start/administration`;
const linkName = 'Ouvrir MARAD dans un nouvel onglet';

function renderMarad({ urls = [vesselLink], previewMode = false }: { urls?: string[]; previewMode?: boolean } = {}) {
  const abortSignal = vi.fn().mockResolvedValue({ data: urls.map((url) => ({ url })), error: null });
  const from = vi.fn().mockReturnValue({ select: () => ({ or: () => ({ abortSignal }) }) });
  const getSession = vi.fn().mockResolvedValue({ data: { session: { access_token: 'fixture-token' } }, error: null });
  const client = { from, auth: { getSession } };

  render(
    <MemoryRouter initialEntries={['/modules/marad']}>
      <Routes>
        <Route element={<Outlet context={{ client, previewMode, userId: 'fixture-user' }} />}>
          <Route path="/modules/marad" element={<MaradPage />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );

  return client;
}

afterEach(() => vi.unstubAllGlobals());

describe('MaradPage', () => {
  it('opens the configured vessel page in a separate tab and loads the indicators on demand', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue(Response.json({
      status: 'ready',
      vesselName: 'Navire pilote',
      checkedAt: '2026-12-03T11:00:00.000Z',
      indicators: {
        overdueTasks: 5,
        overdueCriticalTasks: 0,
        expiredCertificates: 2,
        certificatesDueIn30Days: 3,
      },
    }));
    vi.stubGlobal('fetch', fetchMock);
    const client = renderMarad();

    const link = screen.getByRole('link', { name: linkName });
    await waitFor(() => expect(link).toHaveAttribute('href', vesselLink));
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(client.auth.getSession).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Charger les indicateurs' }));
    expect(await screen.findByText('Navire pilote')).toBeVisible();
    expect(fetchMock).toHaveBeenCalledWith('/api/marad-indicators', expect.objectContaining({
      headers: { Authorization: 'Bearer fixture-token' },
      cache: 'no-store',
    }));

    const counts = [
      ['Tâches de maintenance en retard', '5'],
      ['Dont tâches critiques', '0'],
      ['Certificats expirés', '2'],
      ['Certificats à échéance sous 30 jours', '3'],
    ];
    for (const [label, count] of counts) {
      expect(screen.getByText(label).nextElementSibling?.textContent).toBe(count);
    }
    expect(screen.getByRole('button', { name: 'Actualiser' })).toBeVisible();
  });

  it('keeps the portal available when API access is unconfigured', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ status: 'unconfigured' })));
    renderMarad({ urls: [] });

    await user.click(screen.getByRole('button', { name: 'Charger les indicateurs' }));
    expect(await screen.findByText('Les indicateurs MARAD seront disponibles après configuration de l’accès API.')).toBeVisible();
    expect(screen.getByRole('link', { name: linkName })).toHaveAttribute('href', portal);
    expect(screen.queryByText('Tâches de maintenance en retard')).not.toBeInTheDocument();
  });

  it('shows the access message on denial and preserves the vessel link', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 403 })));
    renderMarad();

    await user.click(screen.getByRole('button', { name: 'Charger les indicateurs' }));
    expect(await screen.findByText('Les indicateurs du navire pilote ne sont pas accessibles avec votre compte.')).toBeVisible();
    expect(screen.getByRole('link', { name: linkName })).toHaveAttribute('href', vesselLink);
    expect(screen.queryByText('Tâches de maintenance en retard')).not.toBeInTheDocument();
  });

  it('provides the public portal in preview without requesting private data', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const client = renderMarad({ previewMode: true });

    expect(screen.getByRole('link', { name: linkName })).toHaveAttribute('href', portal);
    expect(screen.queryByRole('button', { name: 'Charger les indicateurs' })).not.toBeInTheDocument();
    expect(client.from).not.toHaveBeenCalled();
    expect(client.auth.getSession).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
