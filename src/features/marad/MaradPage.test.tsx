import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MaradPage } from './MaradPage';
import type { MaradSnapshot } from './maradData';
import { fetchMaradHistory } from './maradQueries';

vi.mock('./maradQueries', async (importOriginal) => ({
  ...await importOriginal<typeof import('./maradQueries')>(),
  fetchMaradHistory: vi.fn(async (_client: Parameters<typeof fetchMaradHistory>[0], year: number) => ({ status: 'ready', year, months: [] })),
}));

const portal = 'https://www.marad.online/';
const vesselLink = `${portal}main/vessel/12345678-1234-1234-1234-123456789abc/start/administration`;
const linkName = 'Ouvrir MARAD dans un nouvel onglet';
const settingsLabel = 'Navires suivis';
const directoryPath = '/api/marad-indicators';
const openingPath = `${directoryPath}?view=opening`;
const readingPath = (id: number) => `${directoryPath}?vesselId=${id}&view=dashboard`;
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

function reading(vesselId: number, overdue: number, criticalOverdue: number, sources: Partial<Pick<MaradSnapshot, 'jobs' | 'parts'>> = {}) {
  return Response.json({
    status: 'ready',
    vesselId,
    checkedAt: '2026-12-03T11:00:00.000Z',
    jobs: { status: 'ready', summary: { total: overdue, overdue, criticalOverdue, onSchedule: 0, aboutToExpire: 0, noInterval: 0 }, rows: [] },
    parts: { status: 'ready', summary: { total: 0, stockKnown: 0, stockCompliant: 0, outOfStock: 0, belowMinimum: 0, criticalShortages: 0 }, rows: [] },
    ...sources,
  });
}

function savedReading(vesselId: number, overdue: number) {
  return {
    vesselId,
    checkedAt: '2026-12-02T09:00:00.000Z',
    jobs: { total: overdue + 1, overdue, criticalOverdue: 0, onSchedule: 1, aboutToExpire: 0, noInterval: 0 },
    parts: { total: 1, stockKnown: 1, stockCompliant: 1, outOfStock: 0, belowMinimum: 0, criticalShortages: 0 },
  };
}

type StubReading = Response | Promise<Response> | (() => Response | Promise<Response>);

function stubReadings(responses: Record<number, StubReading>, snapshots?: ReturnType<typeof savedReading>[]) {
  const fetchMock = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>(async (path) => {
    if (path === openingPath) return Response.json({ status: 'ready', vessels, snapshots });
    const vesselId = Number(new URL(path, 'https://seapilot.example').searchParams.get('vesselId'));
    const response = responses[vesselId];
    return typeof response === 'function' ? response() : response ?? new Response(null, { status: 500 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function rowCells(row: RegExp) {
  const table = within(screen.getByRole('table', { name: 'Relevés par navire' }));
  return within(table.getByRole('row', { name: row })).getAllByRole('cell').map((cell) => cell.textContent);
}

function metric(label: string, panel = 'Tâches de maintenance') {
  const summary = within(screen.getByRole('region', { name: panel }));
  return summary.getByText(label, { exact: true }).closest('div')?.querySelector('dd')?.textContent;
}

afterEach(() => {
  vi.mocked(fetchMaradHistory).mockClear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('MaradPage', () => {
  it('uses the selected vessel scope for history and saved scores without restarting the automatic read', async () => {
    const user = userEvent.setup();
    const liveRequests = stubReadings({ 3: new Promise<Response>(() => {}) }, [savedReading(2, 4), savedReading(3, 5)]);
    const client = renderMarad();
    const filter = await screen.findByRole('combobox', { name: 'Navire' });
    const history = screen.getByRole('region', { name: 'Évolution mensuelle de la maintenance' });
    expect(await within(history).findByText('Aucun relevé enregistré pour ce périmètre et cette année.')).toBeVisible();
    expect(fetchMaradHistory).toHaveBeenLastCalledWith(client, expect.any(Number), null, expect.any(AbortSignal));
    await user.selectOptions(filter, '2');
    await waitFor(() => expect(fetchMaradHistory).toHaveBeenLastCalledWith(client, expect.any(Number), 2, expect.any(AbortSignal)));
    expect(screen.getByRole('region', { name: 'Évolution mensuelle de la maintenance' })).toHaveTextContent(/GOURY · \d{4}/);
    expect(metric('En retard')).toBe('4');
    expect(screen.queryByRole('row', { name: /Zéphyr|Alouette/ })).not.toBeInTheDocument();
    expect(liveRequests.mock.calls.map(([path]) => path)).toEqual([openingPath, readingPath(3)]);
  });

  it('displays saved indicators before refreshing the authorized fleet automatically in vessel order', async () => {
    let resolveFirstReading!: (result: Response) => void;
    const firstReading = new Promise<Response>((resolve) => { resolveFirstReading = resolve; });
    const fetchMock = stubReadings({ 3: firstReading, 2: reading(2, 0, 0), 1: reading(1, 2, 1) }, [
      savedReading(3, 12), savedReading(2, 5), savedReading(1, 3),
    ]);
    renderMarad();

    const filter = await screen.findByRole('combobox', { name: 'Navire' });
    expect(within(filter).getAllByRole('option').map((option) => option.textContent)).toEqual(['Flotte', 'Zéphyr', 'GOURY', 'Alouette']);
    expect(filter).toHaveValue('fleet');
    expect(screen.queryByRole('button', { name: settingsLabel })).not.toBeInTheDocument();
    const link = screen.getByRole('link', { name: linkName });
    await waitFor(() => expect(link).toHaveAttribute('href', vesselLink));
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(await screen.findByText('Actualisation des indicateurs de Zéphyr…')).toBeVisible();
    expect(filter).toBeEnabled();
    expect(metric('En retard')).toBe('20');
    expect(screen.getByText('Certaines valeurs proviennent de relevés sauvegardés.')).toBeVisible();
    expect(screen.getByRole('region', { name: 'Indicateurs de maintenance' }).querySelector('time')).toHaveAttribute('datetime', '2026-12-02T09:00:00.000Z');
    expect(screen.queryByRole('list', { name: 'Tâches par mois d’échéance' })).not.toBeInTheDocument();
    expect(screen.queryByRole('searchbox', { name: 'Rechercher une tâche' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^(Charger les indicateurs|Actualiser|Reprendre)$/ })).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual([openingPath, readingPath(3)]);
    expect(fetchMock).toHaveBeenLastCalledWith(readingPath(3), expect.objectContaining({
      headers: { Authorization: 'Bearer fixture-token' },
      cache: 'no-store',
    }));
    resolveFirstReading(reading(3, 5, 2));

    await waitFor(() => expect(metric('En retard')).toBe('7'));
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual([openingPath, ...[3, 2, 1].map(readingPath)]);
    expect(rowCells(/^GOURY/).slice(0, 2)).toEqual(['Relevé disponible', 'Relevé disponible']);
    expect(metric('En retard')).toBe('7');
    expect(metric('Critiques en retard')).toBe('3');
    expect(screen.queryByText('Certaines valeurs proviennent de relevés sauvegardés.')).not.toBeInTheDocument();
    expect(screen.getAllByText('3 / 3 navires relevés')).toHaveLength(2);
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
      if (path === openingPath) {
        return Response.json({
          status: 'ready',
          vessels: vessels.filter(({ id }) => enabledIds.includes(id)),
          settings: { vessels },
        });
      }
      if (path === readingPath(3)) return reading(3, enabledIds.includes(2) ? 5 : 6, 2);
      if (path === readingPath(1)) return reading(1, 1, 1);
      return pendingReading;
    });
    vi.stubGlobal('fetch', fetchMock);
    renderMarad();

    const filter = await screen.findByRole('combobox', { name: 'Navire' });
    expect(within(filter).getAllByRole('option').map((option) => option.textContent)).toEqual(['Flotte', 'Zéphyr', 'GOURY']);
    await waitFor(() => expect(fetchMaradHistory).toHaveBeenCalledOnce());
    expect(await screen.findByText('Actualisation des indicateurs de GOURY…')).toBeVisible();
    expect(metric('En retard')).toBe('5');
    expect(metric('Critiques en retard')).toBe('2');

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
    await waitFor(() => expect(fetchMaradHistory).toHaveBeenCalledTimes(2));
    expect(fetchMaradHistory).toHaveBeenLastCalledWith(expect.anything(), expect.any(Number), null, expect.any(AbortSignal));
    const [, save] = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT') ?? [];
    expect(JSON.parse(String(save?.body))).toEqual({ vesselIds: [3, 1] });
    expect(new Headers(save?.headers).get('Authorization')).toBe('Bearer fixture-token');
    const [, read] = fetchMock.mock.calls.find(([path]) => path === readingPath(2)) ?? [];
    expect(read?.signal?.aborted).toBe(true);

    await act(async () => { resolveReading(reading(2, 8, 3)); });
    await waitFor(() => expect(metric('En retard')).toBe('7'));
    expect(screen.queryByRole('row', { name: /GOURY/ })).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual([
      openingPath, readingPath(3), readingPath(2), directoryPath, openingPath, readingPath(3), readingPath(1),
    ]);
  });

  it('preserves the draft after a save error and supports a saved empty selection after a directory retry', async () => {
    const user = userEvent.setup();
    let enabledIds = [3];
    let saveAttempts = 0;
    let failDirectory = false;
    const fetchMock = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>(async (path, init) => {
      if (init?.method === 'PUT') {
        if (++saveAttempts === 1) return new Response(null, { status: 502 });
        enabledIds = JSON.parse(String(init.body)).vesselIds;
        failDirectory = true;
        return new Response(null, { status: 204 });
      }
      if (path !== openingPath) return new Response(null, { status: 502 });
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
    expect(screen.queryByRole('button', { name: 'Charger les indicateurs' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: settingsLabel }));
    expect(within(screen.getByRole('dialog')).queryByRole('checkbox', { checked: true })).not.toBeInTheDocument();
  });

  it('filters live maintenance totals to the selected vessel without fetching it twice', async () => {
    const user = userEvent.setup();
    const fetchMock = stubReadings({ 2: reading(2, 4, 1) });
    renderMarad();

    await user.selectOptions(await screen.findByRole('combobox', { name: 'Navire' }), '2');
    await waitFor(() => expect(metric('En retard')).toBe('4'));
    expect(metric('Critiques en retard')).toBe('1');
    expect(screen.queryByRole('row', { name: /Zéphyr|Alouette/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/certificat/i)).not.toBeInTheDocument();
    await waitFor(() => expect(fetchMock.mock.calls.map(([path]) => path)).toEqual([openingPath, ...[3, 2, 1].map(readingPath)]));
  });

  it('reports a partial total and keeps unavailable readings distinct from zero', async () => {
    const fetchMock = stubReadings({ 3: reading(3, 0, 0), 2: new Response(null, { status: 502 }), 1: reading(1, 2, 1) });
    renderMarad();

    await waitFor(() => expect(metric('En retard')).toBe('2'));
    expect(rowCells(/^Zéphyr/).slice(0, 2)).toEqual(['Relevé disponible', 'Relevé disponible']);
    expect(rowCells(/^GOURY/).slice(0, 2)).toEqual(['Relevé indisponible', 'Relevé indisponible']);
    expect(screen.getAllByText('2 / 3 navires relevés')).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('retains a saved reading after an upstream failure and clears one refused by authorization', async () => {
    const user = userEvent.setup();
    stubReadings({ 3: new Response(null, { status: 502 }), 2: new Response(null, { status: 403 }), 1: reading(1, 0, 0) }, [
      savedReading(3, 5), savedReading(2, 8),
    ]);
    renderMarad();
    await waitFor(() => expect(rowCells(/^GOURY/).slice(0, 2)).toEqual(['Accès refusé', 'Accès refusé']));
    expect(rowCells(/^Zéphyr/)[0]).toContain('Relevé sauvegardé affiché');
    expect(metric('En retard')).toBe('5');
    expect(screen.getByText(/Certaines valeurs proviennent de relevés sauvegardés/)).toBeVisible();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Navire' }), '2');
    expect(metric('En retard')).toBe('—');
    expect(screen.queryByText(/Relevé sauvegardé affiché/)).not.toBeInTheDocument();
  });

  it.each([
    ['numeric Retry-After', '2', 2_000],
    ['HTTP-date Retry-After', 'Thu, 03 Dec 2026 11:00:02 GMT', 2_000],
    ['invalid Retry-After', '-5', 60_000],
  ])('stops at a rate limit with %s and resumes only pending vessels', async (_label, retryAfter, waitMs) => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(new Date('2026-12-03T11:00:00.000Z'));
    let attempts = 0;
    const fetchMock = stubReadings({
      3: reading(3, 3, 1),
      2: () => (++attempts === 1
        ? new Response(null, { status: 429, headers: { 'Retry-After': retryAfter } })
        : reading(2, 4, 1)),
      1: reading(1, 2, 1),
    });
    await act(async () => { renderMarad(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });

    expect(screen.getByText(/Lecture suspendue par MARAD.*Reprise automatique/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Reprendre' })).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(rowCells(/^GOURY/).slice(0, 2)).toEqual(['Lecture en attente', 'Lecture en attente']);
    expect(rowCells(/^Alouette/).slice(0, 2)).toEqual(['Lecture en attente', 'Lecture en attente']);
    expect(metric('En retard')).toBe('3');
    expect(screen.getAllByText('1 / 3 navires relevés')).toHaveLength(2);

    await act(async () => { await vi.advanceTimersByTimeAsync(waitMs - 1); });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(fetchMock.mock.calls.slice(3).map(([path]) => path)).toEqual([readingPath(2), readingPath(1)]);
    expect(metric('En retard')).toBe('9');
    expect(metric('Critiques en retard')).toBe('3');
  });

  it('ends a repeatedly limited refresh and preserves the saved indicators', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    const fetchMock = stubReadings({
      3: () => new Response(null, { status: 429, headers: { 'Retry-After': '2' } }),
    }, [savedReading(3, 5), savedReading(1, 2)]);
    await act(async () => { renderMarad(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(screen.getByText(/Lecture suspendue par MARAD/)).toBeVisible();
    expect(metric('En retard')).toBe('7');

    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
    expect(screen.getByText('Actualisation des indicateurs interrompue.')).toBeVisible();
    expect(metric('En retard')).toBe('7');
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual([openingPath, readingPath(3), readingPath(3)]);
  });

  it('allows the failed directory to reload only after its Retry-After deadline', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'Retry-After': '2' } }))
      .mockResolvedValueOnce(Response.json({ status: 'ready', vessels: [] }));
    vi.stubGlobal('fetch', fetchMock);
    await act(async () => { renderMarad(); });
    const retry = screen.getByRole('button', { name: 'Recharger la liste' });
    expect(retry).toBeDisabled();
    await act(async () => { await vi.advanceTimersByTimeAsync(1_999); });
    expect(retry).toBeDisabled();
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(retry).toBeEnabled();

    await act(async () => { fireEvent.click(retry); });
    expect(screen.getByText('Aucun navire accessible pour le suivi MARAD.')).toBeVisible();
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual([openingPath, openingPath]);
  });

  it('keeps a successful source when another is limited, then displays recovered stock with its coverage', async () => {
    const user = userEvent.setup();
    let completeRetry!: (result: Response) => void;
    const retryReading = new Promise<Response>((resolve) => { completeRetry = resolve; });
    const jobs: MaradSnapshot['jobs'] = {
      status: 'ready',
      summary: { total: 1, overdue: 1, criticalOverdue: 1, onSchedule: 0, aboutToExpire: 0, noInterval: 0 },
      rows: [{ id: 'job-1', name: 'Révision moteur', status: 'Overdue', critical: true }],
    };
    let sourceAttempts = 0;
    const fetchMock = stubReadings({
      3: () => (++sourceAttempts === 1 ? reading(3, 0, 0, { jobs, parts: { status: 'rate_limited', retryAfter: '0' } }) : retryReading),
    });
    renderMarad();

    await user.selectOptions(await screen.findByRole('combobox', { name: 'Navire' }), '3');
    expect(await screen.findByRole('button', { name: 'Révision moteur' })).toBeVisible();
    expect(rowCells(/^Zéphyr/).slice(0, 2)).toEqual(['Relevé disponible', 'Limité par MARAD']);
    expect(metric('En retard')).toBe('1');
    expect(metric('Références', 'Stock de pièces')).toBe('—');
    expect(screen.getByText('Couverture partielle des relevés.')).toBeVisible();

    await act(async () => { completeRetry(reading(3, 0, 0, {
      jobs: { status: 'unavailable' },
      parts: {
        status: 'ready',
        summary: { total: 1, stockKnown: 1, stockCompliant: 1, outOfStock: 0, belowMinimum: 0, criticalShortages: 0 },
        rows: [{ id: 'part-1', name: 'Courroie', rob: 4, minimum: 2 }],
      },
    })); });
    expect(await screen.findByRole('button', { name: 'Courroie' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Révision moteur' })).toBeVisible();
    expect(metric('Références', 'Stock de pièces')).toBe('1');
    expect(screen.getByText('Relevé précédent affiché')).toBeVisible();
    expect(screen.getByText('Certaines valeurs proviennent d’un relevé précédent.')).toBeVisible();
    await waitFor(() => expect(fetchMock.mock.calls.map(([path]) => path)).toEqual([
      openingPath, readingPath(3), readingPath(3), readingPath(2), readingPath(1),
    ]));
  });

  it('paginates tasks and searches nested stock fields, with all detail values rendered as text', async () => {
    const user = userEvent.setup();
    const jobs = Array.from({ length: 22 }, (_, index) => ({
      id: `job-${index + 1}`, name: `Inspection ${index + 1}`, status: 'OnSchedule',
      jobCard: 'Contrôler la pression\nConsigner le relevé', ranks: ['Mécanicien'], maxInterval: 72,
    }));
    const parts = [{
      id: 'part-1', name: 'Adaptateur', ownNumber: 'SA-10', rob: 2.56, minimum: 1, maximum: 6,
      isHazardous: false, remarks: '<em>Texte MARAD</em>',
      category: { id: 'category-1', name: 'Hydraulique' },
      components: [{ id: 'component-1', name: 'Vérin bâbord' }],
      suppliers: [{ id: 'supplier-1', name: 'Équipement maritime', price: 39.125, currency: 'EUR', externalReferenceId: null }],
    }];
    stubReadings({
      3: reading(3, 0, 0, {
        jobs: { status: 'ready', summary: { total: 22, overdue: 0, criticalOverdue: 0, onSchedule: 22, aboutToExpire: 0, noInterval: 0 }, rows: jobs },
        parts: { status: 'ready', summary: { total: 1, stockKnown: 1, stockCompliant: 1, outOfStock: 0, belowMinimum: 0, criticalShortages: 0 }, rows: parts },
      }),
    });
    renderMarad();
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Navire' }), '3');

    expect(await screen.findByText('1–20 sur 22')).toBeVisible();
    const summary = within(screen.getByRole('region', { name: 'Indicateurs de maintenance' }));
    expect(summary.getByText('Score global').nextElementSibling).toHaveTextContent('100 %');
    await user.click(screen.getByRole('button', { name: 'Suivant' }));
    expect(screen.queryByRole('button', { name: /^Inspection 1$/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Inspection 22' }));
    let detail = await screen.findByRole('dialog', { name: 'Inspection 22' });
    expect(detail).toHaveTextContent('Consigner le relevé');
    expect(detail).toHaveTextContent('Mécanicien');
    await waitFor(() => expect(within(detail).getByRole('button', { name: 'Fermer' })).toHaveFocus());
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Inspection 22' })).toHaveFocus());

    const search = screen.getByRole('searchbox', { name: 'Rechercher une pièce' });
    await user.type(search, 'introuvable');
    expect(await screen.findByText('Aucun résultat pour cette recherche.')).toBeVisible();
    await user.clear(search);
    await user.type(search, 'equipement babord');
    await user.click(await screen.findByRole('button', { name: 'Adaptateur' }));
    detail = await screen.findByRole('dialog', { name: 'Adaptateur' });
    expect(detail).toHaveTextContent('Hydraulique');
    expect(detail).toHaveTextContent('Vérin bâbord');
    expect(detail).toHaveTextContent('Équipement maritime');
    expect(detail).toHaveTextContent('39.125');
    expect(detail).toHaveTextContent('Non renseigné');
    expect(within(detail).getByText('<em>Texte MARAD</em>')).toBeVisible();
    expect(detail.querySelector('em')).toBeNull();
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
    expect(screen.queryByRole('button', { name: 'Charger les indicateurs' })).not.toBeInTheDocument();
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
    expect(fetchMaradHistory).not.toHaveBeenCalled();
  });
});
