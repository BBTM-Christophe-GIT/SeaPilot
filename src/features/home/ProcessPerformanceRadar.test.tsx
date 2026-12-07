import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ProcessPerformancePanel, ProcessPerformanceRadar } from './ProcessPerformanceRadar';
import type { ProcessPerformance } from './processPerformance';
import { fetchProcessPerformanceDashboard, type ProcessPerformanceEntity } from './processPerformanceQueries';
import type { MaradSnapshot } from '../marad/maradData';
import { fetchMaradDirectory, fetchMaradSnapshot } from '../marad/maradQueries';

vi.mock('./processPerformanceQueries', () => ({ fetchProcessPerformanceDashboard: vi.fn(), invalidateProcessPerformanceCache: vi.fn() }));
vi.mock('../marad/maradQueries', async (importOriginal) => ({
  ...await importOriginal<typeof import('../marad/maradQueries')>(),
  fetchMaradDirectory: vi.fn(), fetchMaradSnapshot: vi.fn(),
}));

function process(overrides: Partial<ProcessPerformance> = {}): ProcessPerformance {
  return { key: 'humanResources', label: 'Ressources humaines', shortLabel: 'RH', to: '/modules/humanResources', score: 60,
    summary: '1 entretien réalisé · 2 planifiés', unavailableSources: [],
    criteria: [{ id: 'medical', label: 'Conformité médicale', score: 100, weight: 30, detail: 'Visite valide.' }],
    tasks: [{ id: '1', title: 'Certificat sécurité', context: 'ADAM DEBORDEAUX', state: 'unplanned', dueOn: '2026-11-20', scheduledOn: '', location: '', to: '/modules/humanResources?person=32&document=1&actions=1' }], ...overrides };
}

const maradClient = {} as SupabaseClient;
const radarCatalogue: ProcessPerformanceEntity[] = [
  { id: 1, name: 'GOURY', assetKind: 'vessel', processes: [process()] },
  { id: 2, name: 'LANDEMER', assetKind: 'vessel', processes: [process()] },
  { id: 3, name: 'Bureau Cherbourg', assetKind: 'office', processes: [process()] },
];

function maradVessel(id: number) {
  return { id, name: `Navire ${id}`, lengthOverall: null };
}

function maradSnapshot(vesselId: number): MaradSnapshot {
  return {
    status: 'ready', vesselId, checkedAt: '2026-12-07T10:00:00Z',
    jobs: { status: 'ready', summary: { total: 15, overdue: 2, criticalOverdue: 1, onSchedule: 7, aboutToExpire: 1, noInterval: 5 } },
    parts: { status: 'ready', summary: { total: 14, stockKnown: 10, stockCompliant: 4, outOfStock: 3, belowMinimum: 3, criticalShortages: 1 } },
  };
}

function renderMaradRadar() {
  return render(<MemoryRouter><ProcessPerformancePanel processes={[process()]} entities={[...radarCatalogue]} maradClient={maradClient} /></MemoryRouter>);
}

describe('interactive process radar', () => {
  it('removes previously privileged data immediately when the real profile or permissions change', async () => {
    const client = {} as SupabaseClient;
    const oldProcess = process({ summary: 'SECRET compagnie', tasks: [{ ...process().tasks[0], title: 'SECRET collaborateur' }] });
    vi.mocked(fetchProcessPerformanceDashboard).mockResolvedValueOnce({ processes: [oldProcess], scopeLabel: 'Périmètre compagnie', entities: [{ id: 9, name: 'SECRET navire', assetKind: 'vessel', processes: [oldProcess] }] }).mockImplementationOnce(() => new Promise(() => {}));
    const { rerender } = render(<MemoryRouter><ProcessPerformanceRadar client={client} roles={['admin']} personId={1} moduleKeys={['humanResources']} /></MemoryRouter>);
    expect(await screen.findByRole('link', { name: /SECRET collaborateur/ })).toBeVisible();
    rerender(<MemoryRouter><ProcessPerformanceRadar client={client} roles={['marin']} personId={2} moduleKeys={['humanResources']} /></MemoryRouter>);
    expect(screen.queryByRole('link', { name: /SECRET collaborateur/ })).toBeNull();
    expect(screen.queryByText('SECRET compagnie')).toBeNull();
    expect(screen.queryByText('SECRET navire')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('Lecture des processus');
  });

  it('selects the priority process then opens a keyboard-accessible breakdown and precise task links', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><ProcessPerformancePanel today="2026-11-01" processes={[process(), process({ key: 'internalAudits', label: 'Audits ISM internes', shortLabel: 'Audits ISM', score: 0, summary: 'Aucun audit planifié', to: '/modules/internalAudits', tasks: [] })]} /></MemoryRouter>);
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('Audits ISM internes');
    await user.click(within(screen.getByRole('group', { name: 'Sélectionner un processus' })).getByRole('button', { name: /Ressources humaines/ }));
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('Ressources humaines');
    expect(within(screen.getByRole('group', { name: 'Sélectionner un processus' })).getByRole('button', { name: /Ressources humaines/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('progressbar', { name: 'Conformité médicale' })).toHaveAttribute('value', '100');
    expect(screen.getByRole('link', { name: /Certificat sécurité/ })).toHaveAttribute('href', '/modules/humanResources?person=32&document=1&actions=1');
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByRole('group', { name: 'Composition du score Ressources humaines' })).toHaveClass('process-criterion-bars');
    await user.click(within(screen.getByRole('group', { name: 'Sélectionner un processus' })).getByRole('button', { name: /Ressources humaines/ }));
    expect(within(screen.getByRole('group', { name: 'Sélectionner un processus' })).getByRole('button', { name: /Ressources humaines/ })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('img')).toHaveAccessibleName(/Performance des processus sur 100/);
  });

  it('shows explicit unknown state and never draws unavailable axes as zero compliance', () => {
    render(<MemoryRouter><ProcessPerformancePanel today="2026-11-01" processes={[process({ score: null, unavailableSources: ['Planification RH'], tasks: [] })]} /></MemoryRouter>);
    expect(screen.getByRole('status')).toHaveTextContent('Sources indisponibles : Planification RH');
    expect(screen.getByRole('img')).toHaveAccessibleName(/Ressources humaines : indisponible/);
    expect(screen.getByRole('img')).toHaveAccessibleName(/indisponible/);
  });

  it('reveals more tasks without losing the selected process', async () => {
    const user = userEvent.setup();
    const base = process();
    const tasks = Array.from({ length: 12 }, (_, index) => ({ ...base.tasks[0], id: String(index), title: `Certificat ${index}` }));
    render(<MemoryRouter><ProcessPerformancePanel today="2026-11-01" processes={[process({ tasks })]} /></MemoryRouter>);
    expect(screen.getAllByRole('link', { name: /Certificat/ })).toHaveLength(5);
    await user.click(screen.getByRole('button', { name: /Voir 7 actions de plus/ }));
    expect(screen.getAllByRole('link', { name: /Certificat/ })).toHaveLength(12);
    const details = screen.getByText('Comment lire ces scores ?').closest('details')!;
    await user.click(within(details).getByText('Comment lire ces scores ?'));
    expect(details).toHaveAttribute('open');
  });

  it('filters scores and actions by unit then restores the complete company scope', async () => {
    const user = userEvent.setup();
    const vessel = process({ score: 20, summary: 'Brevet GOURY à traiter', tasks: [{ ...process().tasks[0], title: 'Action GOURY' }] });
    render(<MemoryRouter><ProcessPerformancePanel today="2026-11-01" processes={[process()]} entities={[
      { id: 1, name: 'GOURY', assetKind: 'vessel', processes: [vessel] },
      { id: 2, name: 'Bureau Cherbourg', assetKind: 'office', processes: [process({ score: null, tasks: [] })] },
    ]} /></MemoryRouter>);
    await user.click(screen.getByRole('button', { name: /Périmètre compagnie/ }));
    await user.click(screen.getByRole('menuitem', { name: /GOURY/ }));
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('20 %');
    expect(screen.getByRole('link', { name: /Action GOURY/ })).toBeVisible();
    expect(screen.queryByRole('link', { name: /Certificat sécurité/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Périmètre du radar : GOURY' }));
    await user.click(screen.getByRole('menuitem', { name: /Périmètre compagnie/ }));
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('60 %');
    expect(screen.getByRole('link', { name: /Certificat sécurité/ })).toBeVisible();
  });

  it('drills from unit scores into process radar and horizontal criterion bars', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><ProcessPerformancePanel today="2026-11-01" processes={[process()]} scopeLabel="Votre périmètre" entities={[
      { id: 1, name: 'GOURY', assetKind: 'vessel', processes: [process({ score: 20, criteria: [{ id: 'medical', label: 'Conformité médicale', weight: 30, score: 40, detail: 'À traiter' }] })] },
      { id: 2, name: 'Quai Le Havre', assetKind: 'quay', processes: [process({ score: 80 })] },
    ]} /></MemoryRouter>);
    await user.click(screen.getByRole('button', { name: 'Comparer les unités' }));
    expect(screen.getByRole('group', { name: 'Sélectionner une unité' })).toBeVisible();
    expect(screen.getByRole('img')).toHaveAccessibleName(/Performance globale des unités/);
    expect(screen.getByRole('img')).toHaveAccessibleName(/GOURY/);
    expect(screen.getByRole('img')).toHaveAccessibleName(/Quai Le Havre/);
    await user.click(within(screen.getByRole('group', { name: 'Sélectionner une unité' })).getByRole('button', { name: /GOURY/ }));
    expect(screen.getByRole('img')).toHaveAccessibleName(/Performance des processus/);
    expect(screen.getByRole('img')).toHaveAccessibleName(/20 %/);
    await user.click(within(screen.getByRole('group', { name: 'Sélectionner un processus' })).getByRole('button', { name: /Ressources humaines/ }));
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByRole('progressbar', { name: 'Conformité médicale' })).toHaveAttribute('value', '40');
    await user.click(screen.getByRole('button', { name: 'Vue globale' }));
    expect(screen.getByRole('img')).toHaveAccessibleName(/Performance des processus/);
    await user.click(screen.getByRole('button', { name: 'Toutes les unités' }));
    expect(screen.getByRole('img')).toHaveAccessibleName(/Performance globale des unités/);
    expect(screen.queryByText('Périmètre compagnie')).toBeNull();
  });

  it('does not expose the medical logbook even if an older snapshot still contains it', () => {
    render(<MemoryRouter><ProcessPerformancePanel processes={[process(), process({ key: 'medicalLogbook', label: 'Registre médical', shortLabel: 'Médical' })]} /></MemoryRouter>);
    expect(screen.queryByText('Registre médical')).toBeNull();
    expect(screen.getByRole('img')).not.toHaveAccessibleName(/Registre médical/);
  });

  it('loads only global scores at entry and requests a unit only when selected', async () => {
    const user = userEvent.setup();
    const client = {} as SupabaseClient;
    vi.mocked(fetchProcessPerformanceDashboard).mockResolvedValueOnce({ processes: [process()], scopeLabel: 'Périmètre compagnie', entities: [
      { id: 1, name: 'GOURY', assetKind: 'vessel', processes: [], processesLoaded: false },
    ] }).mockResolvedValueOnce({ processes: [process()], scopeLabel: 'Périmètre compagnie', entities: [
      { id: 1, name: 'GOURY', assetKind: 'vessel', processes: [process({ score: 20 })], processesLoaded: true },
    ] });
    render(<MemoryRouter><ProcessPerformanceRadar client={client} roles={['admin']} personId={1} moduleKeys={['humanResources']} /></MemoryRouter>);
    await screen.findByRole('img');
    expect(vi.mocked(fetchProcessPerformanceDashboard).mock.calls.at(-1)?.[5]).toEqual({ includeEntities: false });
    await user.click(screen.getByRole('button', { name: 'Périmètre du radar : Périmètre compagnie' }));
    await user.click(screen.getByRole('menuitem', { name: 'GOURY' }));
    await screen.findByRole('img', { name: /20 %/ });
    expect(vi.mocked(fetchProcessPerformanceDashboard).mock.calls.at(-1)?.[5]).toEqual({ includeEntities: true, entityIds: [1] });
  });
});

describe('MARAD on the Home radar', () => {
  it('only exposes Maintenance to the current account with MARAD module access', async () => {
    vi.mocked(fetchProcessPerformanceDashboard).mockReset().mockResolvedValue({ processes: [process()], scopeLabel: 'Périmètre compagnie', entities: [...radarCatalogue] });
    vi.mocked(fetchMaradDirectory).mockReset();
    render(<MemoryRouter><ProcessPerformanceRadar client={maradClient} roles={['marin']} personId={1} moduleKeys={['humanResources']} /></MemoryRouter>);
    expect(await screen.findByRole('button', { name: 'Détailler Ressources humaines' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Détailler Maintenance' })).toBeNull();
    expect(fetchMaradDirectory).not.toHaveBeenCalled();
  });

  it('only loads live maintenance at the user’s request and intersects the enabled directory with the radar scope', async () => {
    const user = userEvent.setup();
    vi.mocked(fetchMaradDirectory).mockReset().mockResolvedValue({ status: 'ready', vessels: [maradVessel(1), maradVessel(3), maradVessel(9)] });
    vi.mocked(fetchMaradSnapshot).mockReset().mockResolvedValue(maradSnapshot(1));
    renderMaradRadar();

    expect(screen.getByRole('button', { name: 'Détailler Maintenance' })).toHaveTextContent('N/D');
    await user.click(screen.getByRole('button', { name: 'Détailler Maintenance' }));
    expect(screen.getByText('Poids : 75 %')).toBeVisible();
    expect(screen.getByText('Poids : 25 %')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Ouvrir le module' })).toHaveAttribute('href', '/modules/marad');
    expect(fetchMaradDirectory).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Charger les données MARAD' }));

    expect(await screen.findByRole('heading', { name: 'Maintenance 70 %' })).toBeVisible();
    expect(screen.getByRole('progressbar', { name: 'Tâches de maintenance' })).toHaveAttribute('value', '80');
    expect(screen.getByRole('progressbar', { name: 'Pièces en stock' })).toHaveAttribute('value', '40');
    expect(fetchMaradSnapshot).toHaveBeenCalledExactlyOnceWith(maradClient, 1, expect.any(AbortSignal), 'maintenance');
    await user.click(screen.getByRole('button', { name: 'Vue globale' }));
    expect(screen.getByRole('button', { name: 'Détailler Maintenance' })).toHaveTextContent('70 %');
    expect(screen.getByRole('button', { name: 'Détailler Ressources humaines' })).toHaveTextContent('60 %');
  });

  it('isolates a selected vessel and never calls MARAD for an office or a vessel with no enabled link', async () => {
    const user = userEvent.setup();
    vi.mocked(fetchMaradDirectory).mockReset().mockResolvedValue({ status: 'ready', vessels: [maradVessel(1), maradVessel(9)] });
    vi.mocked(fetchMaradSnapshot).mockReset();
    renderMaradRadar();

    await user.click(screen.getByRole('button', { name: 'Périmètre du radar : Périmètre compagnie' }));
    await user.click(screen.getByRole('menuitem', { name: 'Bureau Cherbourg' }));
    await user.click(screen.getByRole('button', { name: 'Détailler Maintenance' }));
    expect(screen.getByRole('button', { name: 'Charger les données MARAD' })).toBeDisabled();
    expect(fetchMaradDirectory).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Périmètre du radar : Bureau Cherbourg' }));
    await user.click(screen.getByRole('menuitem', { name: 'LANDEMER' }));
    await user.click(screen.getByRole('button', { name: 'Détailler Maintenance' }));
    await user.click(screen.getByRole('button', { name: 'Charger les données MARAD' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Aucun navire avec un accès MARAD actif');
    expect(fetchMaradDirectory).toHaveBeenCalledTimes(1);
    expect(fetchMaradSnapshot).not.toHaveBeenCalled();
  });

  it('keeps N/D during a partial read and resumes only at the throttled vessel', async () => {
    const user = userEvent.setup();
    vi.mocked(fetchMaradDirectory).mockReset().mockResolvedValue({ status: 'ready', vessels: [maradVessel(1), maradVessel(2)] });
    vi.mocked(fetchMaradSnapshot).mockReset()
      .mockResolvedValueOnce(maradSnapshot(1))
      .mockResolvedValueOnce({ ...maradSnapshot(2), parts: { status: 'rate_limited', retryAfter: '2' } })
      .mockResolvedValueOnce(maradSnapshot(2));
    renderMaradRadar();
    await user.click(screen.getByRole('button', { name: 'Détailler Maintenance' }));

    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    try {
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Charger les données MARAD' })); });
      expect(screen.getByRole('heading', { name: 'Maintenance N/D' })).toBeVisible();
      expect(screen.getByRole('status')).toHaveTextContent('Lecture suspendue par MARAD');
      const resume = screen.getByRole('button', { name: 'Reprendre la lecture MARAD' });
      expect(resume).toBeDisabled();
      act(() => vi.advanceTimersByTime(2_000));
      expect(resume).toBeEnabled();
      await act(async () => { fireEvent.click(resume); });
      expect(screen.getByRole('heading', { name: 'Maintenance 70 %' })).toBeVisible();
      expect(vi.mocked(fetchMaradSnapshot).mock.calls.map(([, id]) => id)).toEqual([1, 2, 2]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('cancels the old scope before reading another vessel', async () => {
    const user = userEvent.setup();
    vi.mocked(fetchMaradDirectory).mockReset().mockResolvedValue({ status: 'ready', vessels: [maradVessel(1), maradVessel(2)] });
    let finishFirst!: (result: MaradSnapshot) => void;
    vi.mocked(fetchMaradSnapshot).mockReset().mockImplementationOnce(() => new Promise(resolve => { finishFirst = resolve; }))
      .mockResolvedValueOnce(maradSnapshot(2));
    renderMaradRadar();
    await user.click(screen.getByRole('button', { name: 'Détailler Maintenance' }));
    await user.click(screen.getByRole('button', { name: 'Charger les données MARAD' }));
    const firstSignal = vi.mocked(fetchMaradSnapshot).mock.calls[0][2];
    await user.click(screen.getByRole('button', { name: 'Périmètre du radar : Périmètre compagnie' }));
    await user.click(screen.getByRole('menuitem', { name: 'LANDEMER' }));
    expect(firstSignal.aborted).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Détailler Maintenance' }));
    await user.click(screen.getByRole('button', { name: 'Charger les données MARAD' }));
    expect(await screen.findByRole('heading', { name: 'Maintenance 70 %' })).toBeVisible();
    await act(async () => { finishFirst(maradSnapshot(1)); });
    expect(vi.mocked(fetchMaradSnapshot).mock.calls.map(([, id]) => id)).toEqual([1, 2]);
    expect(screen.getByRole('status')).toHaveTextContent('1 / 1 navire avec les deux relevés');
  });
});
