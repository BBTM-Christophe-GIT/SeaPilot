import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MaradPage } from './MaradPage';

const portal = 'https://www.marad.online/';
const vesselLink = `${portal}main/vessel/12345678-1234-1234-1234-123456789abc/start/administration`;
const linkName = 'Ouvrir MARAD dans un nouvel onglet';
const settingsLabel = 'Navires suivis';
const directoryPath = '/api/marad-indicators';
const vessels = [
  { id: 1, name: 'Alouette', lengthOverall: '8' },
  { id: 2, name: 'GOURY', lengthOverall: null },
  { id: 3, name: 'Zéphyr', lengthOverall: '34,1' },
];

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

function reading(vesselId: number, overdueTasks: number, overdueCriticalTasks: number) {
  return Response.json({
    status: 'ready',
    vesselId,
    checkedAt: '2026-12-03T11:00:00.000Z',
    indicators: { overdueTasks, overdueCriticalTasks },
  });
}

function stubReadings(responses: Record<number, Response | Promise<Response>>) {
  const fetchMock = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>(async (path) => {
    if (path === directoryPath) return Response.json({ status: 'ready', vessels });
    const vesselId = Number(new URL(path, 'https://seapilot.example').searchParams.get('vesselId'));
    return responses[vesselId] || new Response(null, { status: 500 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function rowCells(row: RegExp) {
  return within(screen.getByRole('row', { name: row })).getAllByRole('cell').map((cell) => cell.textContent);
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('MaradPage', () => {
  it('orders the authorized fleet by length and requests each vessel serially on demand', async () => {
    const user = userEvent.setup();
    let resolveFirstReading!: (result: Response) => void;
    const firstReading = new Promise<Response>((resolve) => { resolveFirstReading = resolve; });
    const fetchMock = stubReadings({ 3: firstReading, 2: reading(2, 0, 0), 1: reading(1, 2, 1) });
    renderMarad();

    const filter = await screen.findByRole('combobox', { name: 'Navire' });
    expect(within(filter).getAllByRole('option').map((option) => option.textContent)).toEqual(['Flotte', 'Zéphyr', 'GOURY', 'Alouette']);
    expect(filter).toHaveValue('fleet');
    expect(screen.queryByRole('button', { name: settingsLabel })).not.toBeInTheDocument();
    const link = screen.getByRole('link', { name: linkName });
    await waitFor(() => expect(link).toHaveAttribute('href', vesselLink));
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual([directoryPath]);

    await user.click(screen.getByRole('button', { name: 'Charger les indicateurs' }));
    expect(await screen.findByText('Lecture des indicateurs de Zéphyr…')).toBeVisible();
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual([directoryPath, `${directoryPath}?vesselId=3`]);
    expect(fetchMock).toHaveBeenLastCalledWith(`${directoryPath}?vesselId=3`, expect.objectContaining({
      headers: { Authorization: 'Bearer fixture-token' },
      cache: 'no-store',
    }));
    resolveFirstReading(reading(3, 5, 2));

    expect(await screen.findByRole('row', { name: /Total flotte/ })).toBeVisible();
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual([directoryPath, ...[3, 2, 1].map((id) => `${directoryPath}?vesselId=${id}`)]);
    expect(rowCells(/^GOURY/).slice(0, 2)).toEqual(['0', '0']);
    expect(rowCells(/^Total flotte/)).toEqual(['7', '3', '3 / 3 navires relevés']);
  });

  it('lets a manager save the shared selection and discards existing and in-flight readings', async () => {
    const user = userEvent.setup();
    let enabledIds = [2, 3];
    let resolveReading!: (result: Response) => void;
    const pendingReading = new Promise<Response>((resolve) => { resolveReading = resolve; });
    const fetchMock = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>(async (path, init) => {
      if (init?.method === 'PUT') {
        enabledIds = JSON.parse(String(init.body)).vesselIds;
        return new Response(null, { status: 204 });
      }
      if (path === directoryPath) {
        return Response.json({
          status: 'ready',
          vessels: vessels.filter(({ id }) => enabledIds.includes(id)),
          settings: { vessels },
        });
      }
      if (path.endsWith('vesselId=3')) return reading(3, 5, 2);
      return pendingReading;
    });
    vi.stubGlobal('fetch', fetchMock);
    renderMarad();

    const filter = await screen.findByRole('combobox', { name: 'Navire' });
    expect(within(filter).getAllByRole('option').map((option) => option.textContent)).toEqual(['Flotte', 'Zéphyr', 'GOURY']);
    await user.click(screen.getByRole('button', { name: 'Charger les indicateurs' }));
    expect(await screen.findByText('Lecture des indicateurs de GOURY…')).toBeVisible();
    expect(rowCells(/^Zéphyr/).slice(0, 2)).toEqual(['5', '2']);

    await user.click(screen.getByRole('button', { name: settingsLabel }));
    const dialog = within(screen.getByRole('dialog', { name: settingsLabel }));
    expect(dialog.getByText('Ce réglage s’applique à toute la société.')).toBeVisible();
    const checkboxes = dialog.getAllByRole('checkbox');
    expect(checkboxes[0]).toHaveAccessibleName('Zéphyr');
    expect(checkboxes[1]).toHaveAccessibleName('GOURY');
    expect(checkboxes[2]).toHaveAccessibleName('Alouette');
    expect(checkboxes[0]).toBeChecked();
    expect(checkboxes[1]).toBeChecked();
    expect(checkboxes[2]).not.toBeChecked();
    expect(dialog.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
    await user.click(checkboxes[1]);
    await user.click(checkboxes[2]);
    await user.click(dialog.getByRole('button', { name: 'Enregistrer' }));

    await waitFor(() => {
      const options = within(screen.getByRole('combobox', { name: 'Navire' })).getAllByRole('option');
      expect(options.map((option) => option.textContent)).toEqual(['Flotte', 'Zéphyr', 'Alouette']);
    });
    expect(screen.queryByRole('dialog', { name: settingsLabel })).not.toBeInTheDocument();
    const [, save] = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT') ?? [];
    expect(JSON.parse(String(save?.body))).toEqual({ vesselIds: [3, 1] });
    expect(new Headers(save?.headers).get('Authorization')).toBe('Bearer fixture-token');
    const [, read] = fetchMock.mock.calls.find(([path]) => path.endsWith('vesselId=2')) ?? [];
    expect(read?.signal?.aborted).toBe(true);

    await act(async () => { resolveReading(reading(2, 8, 3)); });
    expect(rowCells(/^Zéphyr/)).toEqual(['—', '—', 'Non relevé']);
    expect(rowCells(/^Alouette/)).toEqual(['—', '—', 'Non relevé']);
    expect(screen.queryByRole('row', { name: /GOURY|Total (?:flotte|partiel)/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Charger les indicateurs' })).toBeEnabled();
  });

  it('preserves the draft after a save error and supports a saved empty selection after a directory retry', async () => {
    const user = userEvent.setup();
    let enabledIds = [3];
    let saveAttempts = 0;
    let failDirectory = false;
    const fetchMock = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>(async (_path, init) => {
      if (init?.method === 'PUT') {
        if (++saveAttempts === 1) return new Response(null, { status: 502 });
        enabledIds = JSON.parse(String(init.body)).vesselIds;
        failDirectory = true;
        return new Response(null, { status: 204 });
      }
      if (failDirectory) {
        failDirectory = false;
        return new Response(null, { status: 502 });
      }
      return Response.json({
        status: 'ready',
        vessels: vessels.filter(({ id }) => enabledIds.includes(id)),
        settings: { vessels },
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    renderMarad();

    await user.click(await screen.findByRole('button', { name: settingsLabel }));
    const dialog = within(screen.getByRole('dialog', { name: settingsLabel }));
    const vessel = dialog.getByRole('checkbox', { name: 'Zéphyr' });
    await user.click(vessel);
    await user.click(dialog.getByRole('button', { name: 'Enregistrer' }));

    expect(await dialog.findByRole('alert')).toHaveTextContent('L’enregistrement a échoué. Réessayez.');
    expect(vessel).not.toBeChecked();
    await user.click(dialog.getByRole('button', { name: 'Enregistrer' }));
    await user.click(await screen.findByRole('button', { name: 'Recharger la liste' }));

    expect(await screen.findByText('Aucun navire sélectionné pour le suivi MARAD.')).toBeVisible();
    expect(screen.queryByRole('combobox', { name: 'Navire' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Charger les indicateurs' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: settingsLabel }));
    expect(within(screen.getByRole('dialog')).queryByRole('checkbox', { checked: true })).not.toBeInTheDocument();
  });

  it('filters the table and loads maintenance for the selected vessel only', async () => {
    const user = userEvent.setup();
    const fetchMock = stubReadings({ 2: reading(2, 4, 1) });
    renderMarad();

    await user.selectOptions(await screen.findByRole('combobox', { name: 'Navire' }), '2');
    await user.click(screen.getByRole('button', { name: 'Charger les indicateurs' }));
    expect(await screen.findByRole('button', { name: 'Actualiser' })).toBeEnabled();
    expect(rowCells(/^GOURY/).slice(0, 2)).toEqual(['4', '1']);
    expect(screen.queryByRole('row', { name: /Zéphyr|Alouette|Total flotte/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/certificat/i)).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual([directoryPath, `${directoryPath}?vesselId=2`]);
  });

  it('reports a partial total and keeps unread and unavailable readings distinct from zero', async () => {
    const user = userEvent.setup();
    const fetchMock = stubReadings({ 3: reading(3, 0, 0), 2: new Response(null, { status: 502 }), 1: reading(1, 2, 1) });
    renderMarad();

    await screen.findByRole('combobox', { name: 'Navire' });
    expect(rowCells(/^GOURY/)).toEqual(['—', '—', 'Non relevé']);
    await user.click(screen.getByRole('button', { name: 'Charger les indicateurs' }));
    expect(await screen.findByRole('button', { name: 'Reprendre' })).toBeEnabled();
    expect(rowCells(/^Zéphyr/).slice(0, 2)).toEqual(['0', '0']);
    expect(rowCells(/^GOURY/)).toEqual(['—', '—', 'Relevé indisponible']);
    expect(rowCells(/^Total partiel/)).toEqual(['2', '1', '2 / 3 navires relevés']);

    fetchMock.mockResolvedValueOnce(reading(2, 3, 0));
    await user.click(screen.getByRole('button', { name: 'Reprendre' }));
    expect(await screen.findByRole('row', { name: /Total flotte/ })).toBeVisible();
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(fetchMock).toHaveBeenLastCalledWith(`${directoryPath}?vesselId=2`, expect.anything());
    expect(rowCells(/^Total flotte/)).toEqual(['5', '1', '3 / 3 navires relevés']);
  });

  it.each([
    ['numeric Retry-After', '2', 2_000],
    ['HTTP-date Retry-After', 'Thu, 03 Dec 2026 11:00:02 GMT', 2_000],
    ['invalid Retry-After', '-5', 60_000],
  ])('stops at a rate limit with %s and resumes only pending vessels', async (_label, retryAfter, waitMs) => {
    const fetchMock = stubReadings({
      3: reading(3, 3, 1),
      2: new Response(null, { status: 429, headers: { 'Retry-After': retryAfter } }),
      1: reading(1, 2, 1),
    });
    renderMarad();

    await screen.findByRole('combobox', { name: 'Navire' });
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(new Date('2026-12-03T11:00:00.000Z'));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Charger les indicateurs' })); });
    expect(screen.getByText(/Lecture suspendue par MARAD/)).toBeVisible();
    const resume = screen.getByRole('button', { name: 'Reprendre' });
    expect(resume).toBeDisabled();
    fireEvent.click(resume);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(rowCells(/^GOURY/)).toEqual(['—', '—', 'Lecture en attente']);
    expect(rowCells(/^Alouette/)).toEqual(['—', '—', 'Lecture en attente']);
    expect(rowCells(/^Total partiel/)).toEqual(['3', '1', '1 / 3 navires relevés']);

    act(() => vi.advanceTimersByTime(waitMs - 1));
    expect(resume).toBeDisabled();
    act(() => vi.advanceTimersByTime(1));
    expect(resume).toBeEnabled();
    fetchMock.mockResolvedValueOnce(reading(2, 4, 1));
    await act(async () => { fireEvent.click(resume); });
    expect(screen.getByRole('row', { name: /Total flotte/ })).toBeVisible();
    expect(fetchMock.mock.calls.slice(3).map(([path]) => path)).toEqual([`${directoryPath}?vesselId=2`, `${directoryPath}?vesselId=1`]);
    expect(rowCells(/^Total flotte/)).toEqual(['9', '3', '3 / 3 navires relevés']);
  });

  it.each([
    ['unconfigured', () => Response.json({ status: 'unconfigured' }), 'Les indicateurs MARAD seront disponibles après configuration de l’accès API.'],
    ['forbidden', () => new Response(null, { status: 403 }), 'Les indicateurs MARAD ne sont pas accessibles avec votre compte.'],
  ])('keeps the portal available when directory access is %s', async (_status, response, message) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response()));
    renderMarad({ urls: [] });

    expect(await screen.findByText(message)).toBeVisible();
    expect(screen.getByRole('link', { name: linkName })).toHaveAttribute('href', portal);
    expect(screen.queryByRole('combobox', { name: 'Navire' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Charger les indicateurs' })).toBeDisabled();
  });

  it('provides the public portal in preview without requesting private data', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const client = renderMarad({ previewMode: true });

    expect(screen.getByRole('link', { name: linkName })).toHaveAttribute('href', portal);
    expect(screen.queryByRole('button', { name: 'Charger les indicateurs' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: settingsLabel })).not.toBeInTheDocument();
    expect(client.from).not.toHaveBeenCalled();
    expect(client.auth.getSession).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
